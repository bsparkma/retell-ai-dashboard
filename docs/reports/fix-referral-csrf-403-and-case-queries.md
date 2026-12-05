# Fix: referral CSRF byte-length answers 403 (not 503); TC case reads stop overlapping on one pg client

Branch `fix/referral-csrf-403-and-case-queries`, cut from `origin/develop` `e6b579a`. Committed locally. **Not pushed, no PR.** No migration, route, package, lockfile, `.github` or `.claude` change.

**Lane: RED.** This slice changes the assertions of two existing tests. Both are listed below with the old and new versions. Under CLAUDE.md §8.3, an edit that changes an existing test's assertions is RED, so this needs PM review and Beau's merge.

## Part 1: CSRF compare, `backend/services/secureAccess/primitives.js`

**Before.** `csrfMatches` compared **character** lengths, then called `crypto.timingSafeEqual(Buffer.from(presented), Buffer.from(expected))`. Take a value with the right number of characters but a different number of bytes, for example a leading `é`. The character check passed, the two Buffers had different lengths, and `timingSafeEqual` **threw**. On both callers the route's catch turned the throw into **503 UNAVAILABLE_PAGE**. Those callers are `POST /p/signout|received|scheduled` (`routes/referralPageWebhooks.js:814`) and `POST /p/findings` (`:1056`). Any other wrong value gets **403 EXPIRED_FORM_PAGE** plus an `UNAUTHORIZED` audit row.

**After.** Both values become UTF-8 Buffers. If the byte lengths differ, the result is `false`. If they are equal, the compare is still `timingSafeEqual`, so it stays constant time. A missing value is `false`, as before. The route's normal CSRF refusal now applies: 403, "This page has expired", an `UNAUTHORIZED` audit row, and nothing changed. **This is the only change in behaviour.** The `index.js` JSDoc that said "Can throw" was corrected. The routes were not touched.

### Existing tests whose assertions changed (old → new)

1. `backend/routes/tc/tcReferralSecurePageCharacterization.test.js`, K3 byte-length test. The test was retitled from "(existing quirk, pinned) … answers 503 and revokes nothing" to "… is refused like any wrong value — 403, revokes nothing".
   - Old: `assert.equal(r.status, 503)`, no cookie change, one session left.
   - New: `assert.equal(r.status, 403)` and `assert.match(r.html, /This page has expired/)`, no cookie change, one session left, plus exactly one `['UPDATE','UNAUTHORIZED',SPECIALIST]` `tc_referral.page_signout` audit row. These are the same assertions the existing K3 "wrong"/"short" cases make for any other wrong value.
   - The K3 line in the file header was updated to match.
2. `backend/services/secureAccess/secureAccess.test.js`, "P: CSRF is SHA-256(label:secret)…". The brief did not name this test, but it pinned the throw directly, so it had to change.
   - Old: `assert.throws(() => p.csrfMatches(\`é${v.slice(1)}\`, v))`
   - New: `assert.equal(p.csrfMatches(\`é${v.slice(1)}\`, v), false)`

### Added test

`backend/routes/tc/tcReferralPageFindings.test.js`: "G: a CSRF value of the right length in characters but not in bytes is refused 403 like any wrong value, nothing stored". It checks for 403, "This page has expired", no findings event, no blob put, and an `UNAUTHORIZED` / `prior_state = 'csrf'` audit row. These are the same checks as the existing G wrong-CSRF test.

**I checked that the three tests catch the bug:** with the old `primitives.js` restored, the K3 test failed `expected 403, actual 503`, the findings test failed `expected 403, actual 503`, and the P test failed. With the fix, all three pass. All other referral and engine tests pass unchanged.

## Part 2: overlapping queries on one pg client

pg 8.21 warns `Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0`.

**I audited every `Promise.all` / `allSettled` in `backend/routes/tc` and `backend/services/tc*`:**

| Site | What overlaps | Verdict |
| --- | --- | --- |
| `routes/tc/caseStore.js:239` `loadCaseAggregate` | 6 `q.query` reads. `q` is a **single transaction client** at `cases.js:457, 654, 745, 884` and `hygiene.js:423, 590`. It is a pool at `cases.js:474`, `hygiene.js:105` and `odSync.js:234`. | **Fixed**: the six reads are now sequential, with the same SQL in the same order and the same result objects. |
| `routes/tc/notifications.js:56` | 2 `pool.query` | Unchanged: a `pg.Pool` from `withTenantDb` gives each query its own connection. |
| `routes/tc/odSync.js:99` | 4 engine reads on `pool` | Unchanged: same reason, it is a pool. |
| `routes/tc/odReads.js:170, 1156`, `routes/tc/checkoutAppointments.js:49`, `services/tc/autoCheckout.js:189` | Open Dental HTTP GETs | Not pg. |
| `routes/tc/odSync.js:241`, `services/tc/autoCheckout.js:470` | waiting on in-flight runs | Not pg queries. |
| `routes/tc/funnel.js:494` | already sequential, with a comment | — |

I also grepped for un-awaited `client|tx|q.query(` calls in the same directories. Every hit was the `withTenantDb(req, (pool) => pool.query(…))` pool form. **There is one single-client site, and it is fixed.**

### Proof the warning is gone (grep before and after)

The unit suite uses in-memory fake DBs, so **the warning never appears in `node --test` output**: the grep count is 0 both before and after. A clean grep on its own would therefore prove nothing.

To get real evidence, I wrote a throwaway script, kept outside the repo and not committed. It ran `loadCaseAggregate` on **one real `pg.Client`** against a temporary local Postgres 16, using stand-in tables built from the exported `*_COLS`:

```
before: (node) DeprecationWarning: Calling client.query() when the client is already executing a query is deprecated …
        {"queries":[tc_cases, tc_case_phases, tc_case_items, tc_case_objections, tc_followups, tc_case_events, tc_hygiene_intakes], "overlapWarnings":1}
after:  {"queries":[ …same 7, same order… ], "overlapWarnings":0}
```

## Gates (`backend/`, on the branch at `origin/develop` e6b579a)

| Gate | Result |
| --- | --- |
| `npm ci` | exit 0 |
| `node --check server.js` | OK |
| `node --test` baseline (before any change) | 5762 tests · 5759 pass · 0 fail · 3 skipped · warning grep 0 |
| `node --test` after | **5763 tests · 5760 pass · 0 fail · 3 skipped** (+1 = the new findings test) · warning grep 0 |
| `node scripts/shard-runner.mjs` | **4 shards, all green: 5763 tests · 5760 pass · 0 fail · 3 skipped** · warning grep 0 |

There were no flakes and no re-runs.
