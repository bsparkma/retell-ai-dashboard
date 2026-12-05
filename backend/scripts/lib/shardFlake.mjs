/**
 * Recognise the Node 22 `node --test` IPC flake in ONE shard's TAP output, and
 * decide what a shard's final status is once a retry has (or has not) run.
 *
 * Pure functions only — no spawning, no filesystem — so the rules can be pinned
 * by `test/shardRunnerFlake.test.mjs` against captured output. The runner
 * (`scripts/shard-runner.mjs`) is the only caller.
 *
 * THE SIGNATURE, STATED STRICTLY. A shard's failure is the flake only when ALL
 * of these hold, and anything short of all of them is a real red:
 *
 *   1. the shard exited with a non-zero CODE (a signal kill has no code: no);
 *   2. its TAP has at least one `not ok` item, and EVERY `not ok` item (bar a
 *      `# TODO`, which never fails a run) is a TOP-LEVEL, FILE-LEVEL item —
 *      its name is a `.js`/`.cjs`/`.mjs` path — whose YAML block says
 *        failureType: 'uncaughtException'
 *        error: '...Unable to deserialize cloned data...'
 *      and, if it names a code at all, `code: 'ERR_TEST_FAILURE'`;
 *   3. the shard's own summary is present and agrees: `# fail` equals the
 *      number of flake items (so no failure is hiding where the parser did not
 *      look) and `# cancelled` is 0.
 *
 * Any failing subtest — an assertion, a thrown error, a cancellation, a parent's
 * `subtestsFailed` — is its own `not ok` item with some other error, and breaks
 * rule 2. That is the whole point: a retry may only ever paper over the flake.
 */

export const IPC_FLAKE_MESSAGE = 'Unable to deserialize cloned data';

/** Scalar off a TAP YAML line: strips '…' / "…" quoting; `~` is null. */
function scalar(raw) {
  const v = raw.trim();
  if (v === '~' || v === 'null') return null;
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1);
  return v;
}

/**
 * Every `not ok` item in a TAP stream, with the YAML fields that matter.
 * @param {string} output
 * @returns {{indent: number, name: string, todo: boolean, failureType: string|null, error: string|null, code: string|null}[]}
 */
export function parseTapFailures(output) {
  const lines = String(output ?? '').split(/\r?\n/);
  const items = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)not ok \d+(?: - (.*))?$/);
    if (!m) continue;
    const indent = m[1].length;
    let name = m[2] ?? '';
    // A directive is an unescaped ` # TODO` / ` # SKIP` at the end of the line.
    const directive = name.match(/\s#\s*(TODO|SKIP)\b.*$/i);
    const todo = Boolean(directive) && name[directive.index - 1] !== '\\';
    if (todo) name = name.slice(0, directive.index).trim();
    const item = { indent, name, todo, failureType: null, error: null, code: null };

    const fieldIndent = ' '.repeat(indent + 2);
    if (lines[i + 1] === `${fieldIndent}---`) {
      let j = i + 2;
      for (; j < lines.length && lines[j] !== `${fieldIndent}...`; j++) {
        const f = lines[j].match(/^(\s*)([A-Za-z_]+): ?(.*)$/);
        if (!f || f[1] !== fieldIndent) continue;
        const [, , key, rest] = f;
        if (key !== 'failureType' && key !== 'error' && key !== 'code') continue;
        if (/^[|>][-+]?$/.test(rest.trim())) {
          // Block scalar: the following lines indented deeper than the key.
          const body = [];
          while (j + 1 < lines.length && (lines[j + 1].startsWith(`${fieldIndent} `) || lines[j + 1].trim() === '')) {
            if (lines[j + 1] === `${fieldIndent}...`) break;
            body.push(lines[++j].trim());
          }
          item[key] = body.join('\n').trim();
        } else {
          item[key] = scalar(rest);
        }
      }
      i = j;
    }
    items.push(item);
  }
  return items;
}

/** `# fail 1` and friends, off a shard's own summary; null when absent. */
export function tapCounter(output, name) {
  const m = String(output ?? '').match(new RegExp(`^# ${name} (\\d+)$`, 'm'));
  return m ? Number(m[1]) : null;
}

/** @param {ReturnType<typeof parseTapFailures>[number]} item */
function isFlakeItem(item) {
  return (
    item.indent === 0 &&
    /\.(?:c|m)?js$/.test(item.name) &&
    item.failureType === 'uncaughtException' &&
    typeof item.error === 'string' &&
    item.error.includes(IPC_FLAKE_MESSAGE) &&
    (item.code === null || item.code === 'ERR_TEST_FAILURE')
  );
}

/**
 * Is this shard's failure EXACTLY the Node 22 IPC flake?
 * @param {{code: number|null, stdout: string}} run
 * @returns {{flake: boolean, files: string[], reason: string}}
 */
export function classifyShardFailure({ code, stdout }) {
  const no = (reason) => ({ flake: false, files: [], reason });
  if (code === 0) return no('shard exited 0');
  if (!Number.isInteger(code)) return no(`shard has no exit code (${code}); killed by a signal?`);

  const failing = parseTapFailures(stdout).filter((it) => !it.todo);
  if (failing.length === 0) return no('no failing item in the output');
  const other = failing.find((it) => !isFlakeItem(it));
  if (other) {
    return no(`a failure that is not the IPC flake: ${other.name || '(unnamed)'} (${other.failureType ?? '?'})`);
  }

  const fail = tapCounter(stdout, 'fail');
  if (fail === null) return no('no "# fail" summary to cross-check against');
  if (fail !== failing.length) return no(`"# fail ${fail}" but ${failing.length} flake item(s) found`);
  const cancelled = tapCounter(stdout, 'cancelled');
  if (cancelled !== null && cancelled !== 0) return no(`"# cancelled ${cancelled}"`);

  return { flake: true, files: failing.map((it) => it.name), reason: 'Node 22 IPC flake' };
}

/**
 * The same checks the runner has always made of a finished shard.
 * @param {{code: number|null, tests: number|null, fail: number|null}} s
 * @returns {string[]} empty when the shard is green
 */
export function shardProblems(s) {
  const problems = [];
  if (s.code !== 0) problems.push(`exited ${s.code}`);
  if (!s.tests) problems.push('reported no tests at all');
  if ((s.fail ?? 0) > 0) problems.push(`${s.fail} failing test(s)`);
  return problems;
}

/**
 * Should this first attempt be re-run? Only a red shard, and only the flake.
 * @param {{code: number|null, stdout: string, tests: number|null, fail: number|null}} first
 */
export function shouldRetry(first) {
  if (shardProblems(first).length === 0) return { retry: false, files: [], reason: 'green' };
  const c = classifyShardFailure(first);
  return { retry: c.flake, files: c.files, reason: c.reason };
}

/**
 * The shard's final status. A retry happens at most once; its result is final.
 * @param {{first: {code: number|null, stdout: string, tests: number|null, fail: number|null}, retry?: {code: number|null, stdout: string, tests: number|null, fail: number|null}|null, label: string}} args
 * @returns {{status: 'pass'|'fail', retried: boolean, line: string|null}}
 */
export function shardOutcome({ first, retry = null, label }) {
  if (!retry) {
    return { status: shardProblems(first).length === 0 ? 'pass' : 'fail', retried: false, line: null };
  }
  const files = classifyShardFailure(first).files;
  const head = `[shard-runner] shard ${label} hit the Node 22 IPC flake (${files.join(', ')}); re-ran once`;
  const problems = shardProblems(retry);
  if (problems.length === 0) return { status: 'pass', retried: true, line: `${head}: PASS` };
  const again = classifyShardFailure(retry);
  const same = again.flake && again.files.some((f) => files.includes(f));
  return {
    status: 'fail',
    retried: true,
    line:
      `${head}: FAIL (${problems.join('; ')})` +
      (again.flake ? ` — the retry hit the IPC flake again${same ? ' on the SAME file' : ''}` : ''),
  };
}
