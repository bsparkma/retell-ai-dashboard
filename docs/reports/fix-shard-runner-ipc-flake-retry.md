# fix/shard-runner-ipc-flake-retry — one automatic re-run for the Node 22 IPC flake

Branch `fix/shard-runner-ipc-flake-retry`, cut from `origin/develop` @ `c7f8e6c`.
Committed locally; **not pushed, no PR**.

## Why

The known Node 22 `node --test` parent-side IPC bug (`Unable to deserialize cloned data due to
invalid or unsupported version`, a file-level `not ok` with no assertion, and the shard's test
count drops) failed four CI runs and one staging deploy on 2026-12-04, every time in shard 4 on
`services/onDemandTranscription.test.js`. Each needed a person to re-run it.

## What changed

| File | Change |
| --- | --- |
| `backend/scripts/lib/shardFlake.mjs` (new) | Pure functions: `parseTapFailures`, `classifyShardFailure`, `shardProblems`, `shouldRetry`, `shardOutcome`. No spawning, no fs. |
| `backend/scripts/shard-runner.mjs` | Re-runs a shard **once** when, and only when, `shouldRetry` says its failure is exactly the flake. Header comment updated: the old "deliberately NO RETRY" paragraph is replaced by a section with the rules. |
| `backend/test/shardRunnerFlake.test.mjs` (new) | 18 tests built from captured TAP. |

### The signature (all of these must hold, or there is no retry)

1. The shard exited with a non-zero **code**. A signal kill has no code, so no retry.
2. It has at least one `not ok` item, and **every** `not ok` item (`# TODO` aside, since a TODO
   never fails a run) is **top-level and file-level** (the name is a `.js`/`.cjs`/`.mjs` path,
   with forward or back slashes) with `failureType: 'uncaughtException'`, an `error` containing
   `Unable to deserialize cloned data`, and `code: 'ERR_TEST_FAILURE'` if it gives a code at all.
3. The shard's own summary is present and agrees: `# fail` equals the number of flake items, and
   `# cancelled` is 0.

A failing assertion, a failing nested subtest (it is its own `not ok`, and its parent shows
`subtestsFailed`), a cancellation, or a test whose own code threw that message (Node reports
that as `testCodeFailure` / `'test failed'`) each break rule 2, and the shard is reported
exactly as before.

### Retry rules

- Same shard index and count, **at most once per shard**.
- If the retry is green, the shard passes. The log gets
  `[shard-runner] shard 4/4 hit the Node 22 IPC flake (services/onDemandTranscription.test.js); re-ran once: PASS`
  straight after the shard, again under the summary table, and in `GITHUB_STEP_SUMMARY`. The
  shard's row is marked `(re-run after the IPC flake)`, and the final line reads
  `all green — after 1 IPC-flake re-run(s), named above`.
- If the retry is red **in any way**, the run fails. The line reads `re-ran once: FAIL (...)`,
  and it adds `the retry hit the IPC flake again on the SAME file` when that is what happened.
  The FAILED block names both attempts' files.
- A notice is printed **before** the re-run starts, so a log that is cut off mid-retry still
  shows why the shard ran twice.
- `SHARD_OUTPUT_DIR` keeps both attempts: `shard-N-of-T.log` (first) and `shard-N-of-T.retry.log`.
  Both are streamed to the log in full and flushed, as before.
- No test file is skipped or excluded. A green run prints exactly what it printed before.
- Repeat-file note: within one run, the only possible repeat is the retry hitting the same file.
  That is named, as above. Across runs this script has no memory, so it notes nothing more.

## Tests

`node --test test/shardRunnerFlake.test.mjs` passes 18 of 18. It covers:

- a pure deserialize failure → retry
- an assertion failure → no retry
- a failing nested subtest → no retry
- the flake mixed with an assertion → no retry
- a test's own code throwing that text → no retry
- a test (not a file) named with that text → no retry
- the flake item at a nested indent → no retry
- the flake item with a different code → no retry
- a missing summary, or `# fail` / `# cancelled` that disagree → no retry
- signal kill or exit 0 → no retry
- a TODO failure is ignored
- Windows backslash paths still count as file-level
- retry PASS → shard passes, with the exact line text
- retry fails for a real reason → shard fails
- retry hits the flake again → shard fails, and the SAME file is named
- a retry that ran nothing → not a pass
- no retry → status unchanged

**The parser was also run against real TAP from Node 22.23.5** (an assertion, a nested subtest
failure, a TODO, and a file-level failure), not only against the hand-made samples.

**The whole runner was checked end to end in a throwaway harness.** The harness is not
committed. It used a `module.register` hook to swap `node:child_process` for a fake that returns
canned shard results, and ran five scenarios:

| Scenario | spawn calls (shard 4) | Exit | Result |
| --- | --- | --- | --- |
| all green | 1 | 0 | unchanged output |
| flake, then green | 2 | 0 | notice + `re-ran once: PASS`, `.retry.log` kept |
| flake twice | 2 | 1 | `re-ran once: FAIL ... again on the SAME file`, both files named |
| real assertion | 1 | 1 | no retry, reported as before |
| flake + assertion | 1 | 1 | no retry, reported as before |

## Gates (Node v22.23.5)

```
backend $ npm ci                          -> exit 0
backend $ node --check server.js          -> OK
backend $ node --test                     -> exit 0  # tests 5709  # pass 5706  # fail 0  # cancelled 0  # skipped 3
backend $ node scripts/shard-runner.mjs   -> exit 0
  shard 1/4: exit 0 · 1273 tests · 1273 pass · 0 fail · 0 skipped
  shard 2/4: exit 0 · 1743 tests · 1743 pass · 0 fail · 0 skipped
  shard 3/4: exit 0 · 1384 tests · 1384 pass · 0 fail · 0 skipped
  shard 4/4: exit 0 · 1309 tests · 1306 pass · 0 fail · 3 skipped
  TOTAL: 5709 tests · 5706 pass · 0 fail · 3 skipped
  [shard-runner] 4 shards, all green
```

The flake did not fire in either full run, so no live retry line was produced. The retry path
is covered by the unit tests and by the harness above.

## Not changed (as instructed), and what the PM needs to change

- No test file, workflow, package or lockfile was touched, and `CLAUDE.md` was not edited.
- **These docs now say the opposite of the code. They need the PM's doc pass:**
  - `.github/workflows/build-test.yml:119` still says *"There is deliberately no retry — see
    backend/scripts/shard-runner.mjs"*. It is a comment only, but it is now false. Editing it
    is a `.github/` change, so it is RED lane.
  - `CLAUDE.md` §5 *"Why CI shards the backend suite"* and the §8.4 flake table should mention
    the automatic single re-run and its `re-ran once:` line. The §8.4 rule (re-run in isolation
    and say so in the report) still holds for local `node --test` runs, which this does not
    change.
- **Lane:** this changes no app code, no vocabulary, no migration and no workflow, and no
  existing test's assertions. It does change the CI gate's own behaviour, because a red shard
  can now turn green. That is a judgment call for the PM and reviewer, and I would treat it as
  **RED (needs PM review)**.
