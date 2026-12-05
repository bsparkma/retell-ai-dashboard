/**
 * The shard runner's one automatic retry: the flake detector and the retry
 * decision (scripts/lib/shardFlake.mjs). The samples are TAP as `node --test`
 * prints it on Node 22 — the flake item's shape is the one captured from CI
 * (staging-cd, sendToTc / platform / onDemandTranscription sightings); the
 * assertion and subtest shapes were captured from a real local run.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  IPC_FLAKE_MESSAGE,
  classifyShardFailure,
  parseTapFailures,
  shardOutcome,
  shouldRetry,
} from '../scripts/lib/shardFlake.mjs';

const OK = `# Subtest: passes
ok 1 - passes
  ---
  duration_ms: 0.7
  type: 'test'
  ...
`;

const FLAKE_ITEM = (file, n = 2) => `# Subtest: ${file}
not ok ${n} - ${file}
  ---
  duration_ms: 812.5
  type: 'test'
  location: '/repo/backend/${file}:1:1'
  failureType: 'uncaughtException'
  error: 'Unable to deserialize cloned data due to invalid or unsupported version.'
  code: 'ERR_TEST_FAILURE'
  stack: |-
    #processRawBuffer (node:internal/test_runner/runner:354:20)
    FileTest.parseMessage (node:internal/test_runner/runner:290:27)
  ...
`;

const ASSERTION_ITEM = `# Subtest: fails
not ok 3 - fails
  ---
  duration_ms: 1.5
  type: 'test'
  location: '/repo/backend/services/x.test.js:3:1'
  failureType: 'testCodeFailure'
  error: |-
    Expected values to be strictly equal:

    1 !== 2

  code: 'ERR_ASSERTION'
  name: 'AssertionError'
  expected: 2
  actual: 1
  operator: 'strictEqual'
  stack: |-
    TestContext.<anonymous> (/repo/backend/services/x.test.js:3:30)
  ...
`;

const NESTED_FAILURE = `# Subtest: group
    # Subtest: inner bad
    not ok 1 - inner bad
      ---
      duration_ms: 0.2
      type: 'test'
      failureType: 'testCodeFailure'
      error: 'boom'
      code: 'ERR_TEST_FAILURE'
      ...
    1..1
not ok 4 - group
  ---
  duration_ms: 1.1
  type: 'test'
  failureType: 'subtestsFailed'
  error: '1 subtest failed'
  code: 'ERR_TEST_FAILURE'
  ...
`;

const summary = ({ tests, pass, fail, cancelled = 0 }) =>
  `1..${tests}\n# tests ${tests}\n# suites 0\n# pass ${pass}\n# fail ${fail}\n# cancelled ${cancelled}\n# skipped 0\n# todo 0\n# duration_ms 1000\n`;

const FILE = 'services/onDemandTranscription.test.js';
const PURE_FLAKE = OK + FLAKE_ITEM(FILE) + summary({ tests: 573, pass: 572, fail: 1 });
const GREEN = OK + summary({ tests: 589, pass: 589, fail: 0 });

/** A shard result as the runner builds it. */
const run = (code, stdout) => {
  const read = (n) => {
    const m = stdout.match(new RegExp(`^# ${n} (\\d+)$`, 'm'));
    return m ? Number(m[1]) : null;
  };
  return { code, stdout, tests: read('tests'), fail: read('fail') };
};

test('parses the captured flake item, including the block-scalar stack', () => {
  const [item] = parseTapFailures(PURE_FLAKE);
  assert.equal(item.indent, 0);
  assert.equal(item.name, FILE);
  assert.equal(item.failureType, 'uncaughtException');
  assert.ok(item.error.includes(IPC_FLAKE_MESSAGE));
  assert.equal(item.code, 'ERR_TEST_FAILURE');
});

test('a pure deserialize failure is the flake, and is retried', () => {
  const c = classifyShardFailure(run(1, PURE_FLAKE));
  assert.equal(c.flake, true);
  assert.deepEqual(c.files, [FILE]);
  assert.equal(shouldRetry(run(1, PURE_FLAKE)).retry, true);
});

test('Windows-style file names (backslashes) still count as file-level', () => {
  const out = OK + FLAKE_ITEM('routes\\platform.test.js') + summary({ tests: 10, pass: 9, fail: 1 });
  assert.equal(classifyShardFailure(run(1, out)).flake, true);
});

test('an assertion failure is never retried', () => {
  const out = OK + ASSERTION_ITEM + summary({ tests: 2, pass: 1, fail: 1 });
  assert.equal(classifyShardFailure(run(1, out)).flake, false);
  assert.equal(shouldRetry(run(1, out)).retry, false);
});

test('a failing nested subtest is never retried', () => {
  const out = OK + NESTED_FAILURE + summary({ tests: 3, pass: 1, fail: 2 });
  assert.equal(shouldRetry(run(1, out)).retry, false);
});

test('a mix — the flake AND a real failure — is never retried', () => {
  const out = OK + FLAKE_ITEM(FILE) + ASSERTION_ITEM + summary({ tests: 600, pass: 598, fail: 2 });
  const c = classifyShardFailure(run(1, out));
  assert.equal(c.flake, false);
  assert.match(c.reason, /not the IPC flake: fails/);
});

test('the deserialize text in a test of its own making does not count', () => {
  // A test file whose CODE threw that message: Node reports testCodeFailure / 'test failed'.
  const own = `# Subtest: b.test.js
not ok 2 - b.test.js
  ---
  duration_ms: 52
  type: 'test'
  failureType: 'testCodeFailure'
  exitCode: 1
  error: 'test failed'
  code: 'ERR_TEST_FAILURE'
  ...
`;
  const out = `# Error: ... "Error: ${IPC_FLAKE_MESSAGE} due to invalid or unsupported version." ...\n` + own + summary({ tests: 1, pass: 0, fail: 1 });
  assert.equal(classifyShardFailure(run(1, out)).flake, false);
});

test('a named test (not a file) with the flake text is not file-level', () => {
  const out = FLAKE_ITEM('handles a deserialize error') + summary({ tests: 1, pass: 0, fail: 1 });
  assert.equal(classifyShardFailure(run(1, out)).flake, false);
});

test('the flake item at a nested indent is not file-level', () => {
  const nested = FLAKE_ITEM(FILE).split('\n').map((l) => (l ? `    ${l}` : l)).join('\n');
  const out = nested + summary({ tests: 1, pass: 0, fail: 1 });
  assert.equal(classifyShardFailure(run(1, out)).flake, false);
});

test('a different code on the flake item is not the flake', () => {
  const out = FLAKE_ITEM(FILE).replace("'ERR_TEST_FAILURE'", "'ERR_ASSERTION'") + summary({ tests: 2, pass: 1, fail: 1 });
  assert.equal(classifyShardFailure(run(1, out)).flake, false);
});

test('the summary must be present and agree with what was found', () => {
  const noSummary = OK + FLAKE_ITEM(FILE);
  assert.equal(classifyShardFailure(run(1, noSummary)).flake, false);
  const moreFails = OK + FLAKE_ITEM(FILE) + summary({ tests: 573, pass: 571, fail: 2 });
  assert.equal(classifyShardFailure(run(1, moreFails)).flake, false);
  const cancelled = OK + FLAKE_ITEM(FILE) + summary({ tests: 573, pass: 571, fail: 1, cancelled: 1 });
  assert.equal(classifyShardFailure(run(1, cancelled)).flake, false);
});

test('a signal kill (no exit code) or a zero exit is never retried', () => {
  assert.equal(classifyShardFailure(run(null, PURE_FLAKE)).flake, false);
  assert.equal(shouldRetry(run(0, GREEN)).retry, false);
});

test('a TODO failure is ignored when judging the signature', () => {
  const todo = `# Subtest: later
not ok 5 - later # TODO
  ---
  duration_ms: 0.1
  type: 'test'
  failureType: 'testCodeFailure'
  error: 'x'
  code: 'ERR_TEST_FAILURE'
  ...
`;
  const out = OK + todo + FLAKE_ITEM(FILE) + summary({ tests: 573, pass: 571, fail: 1 });
  assert.equal(classifyShardFailure(run(1, out)).flake, true);
});

test('retry passes → the shard passes, and says so loudly', () => {
  const o = shardOutcome({ first: run(1, PURE_FLAKE), retry: run(0, GREEN), label: '4/4' });
  assert.equal(o.status, 'pass');
  assert.equal(o.retried, true);
  assert.equal(
    o.line,
    `[shard-runner] shard 4/4 hit the Node 22 IPC flake (${FILE}); re-ran once: PASS`
  );
});

test('retry fails for a real reason → the shard fails', () => {
  const retry = run(1, OK + ASSERTION_ITEM + summary({ tests: 589, pass: 588, fail: 1 }));
  const o = shardOutcome({ first: run(1, PURE_FLAKE), retry, label: '4/4' });
  assert.equal(o.status, 'fail');
  assert.match(o.line, /re-ran once: FAIL \(exited 1; 1 failing test\(s\)\)$/);
});

test('retry hits the flake again → the shard fails, and the repeat file is named', () => {
  const o = shardOutcome({ first: run(1, PURE_FLAKE), retry: run(1, PURE_FLAKE), label: '4/4' });
  assert.equal(o.status, 'fail');
  assert.match(o.line, /the retry hit the IPC flake again on the SAME file$/);
});

test('a retry that ran nothing is not a pass', () => {
  const o = shardOutcome({ first: run(1, PURE_FLAKE), retry: run(0, ''), label: '1/4' });
  assert.equal(o.status, 'fail');
});

test('no retry → status is the first attempt as before', () => {
  assert.equal(shardOutcome({ first: run(0, GREEN), label: '1/4' }).status, 'pass');
  assert.equal(shardOutcome({ first: run(1, PURE_FLAKE), label: '1/4' }).status, 'fail');
});
