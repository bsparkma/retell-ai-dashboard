# SA-1 — shared secure access (`refactor/shared-secure-access`)

**Lane: RED.** This touches the code behind a public, security-sensitive page: the secure referral page, which discloses PHI to people outside the practice. The change is code only and does not change behaviour, but it still moves the token, code, session and CSRF mechanics, so it needs PM review before merge.

**What it is.** The secure referral page (SP-1a/SP-1b) gives an outside reader access through:
- a tokenized link (only the hash is stored);
- a short-lived emailed code (stored with scrypt);
- an opaque session cookie;
- CSRF protection;
- strict headers and CSP;
- rate limits;
- audit-before-serve.

SA-1 lifts the parts that do not depend on the subject out of `routes/referralPageWebhooks.js` into one shared engine, `backend/services/secureAccess/`. The referral page becomes the engine's first **subject adapter**. The next subject, the Consult Builder's patient treatment-plan page, can plug in an adapter instead of copying the mechanics a second time.

**What it does not change:**
- no migration and no schema change;
- no new route, setting, office switch or `public_link_index` kind;
- no Open Dental call changes;
- no package or lockfile change;
- nothing under `.github` or `.claude`.

The referral page keeps exactly the same URLs, cookie name and path, headers, HTML, emails, audit rows (actor, resource types, verbs, slugs), rate limits, timings, error codes and DB statements.

---

## 1. What moved where

| Mechanic | Was | Now |
| --- | --- | --- |
| Token shape (`TOKEN_RE`), token hash (SHA-256 hex), token mint | `referralPageWebhooks.js`, `referralLetter.hashLinkToken` | `services/secureAccess/primitives.js` — `TOKEN_RE`, `hashToken`, `mintToken`, `isTokenShape`. **`referralLetter.mintPageLink` / `hashLinkToken` are untouched**: the send path still mints with them, and the two hash functions are byte-identical (`secureAccess.test.js` P). |
| Token resolve: index lookup (`legacyFallback: false`), tenant row, expiry, lock, subject load, switch check | `resolve()` in the route | `createSecureAccess(adapter).resolve`. The route's `resolve()` is now a one-line delegate. |
| Code: 6 digits, salt, scrypt(code, salt, 32) hex, 10-minute expiry | inline in `POST /p/code` | `primitives.newCode / newSalt / hashCode`, `engine.issueCode / discardCode` |
| Code request limits (1 a minute, 5 an hour) | inline | `engine.codeRequestRefusal` → `null` \| `'resend'` \| `'hourly'` |
| Verify: claim a try before comparing, kill on the 5th wrong try, lock after 3 kills in 24 h for 24 h, use the code and create the session and audit row in **one** transaction | inline in `POST /p/verify` | `engine.verifyCode` → `gone` \| `wrong {attempts, killed, locked}` \| `verified {cookieValue, ttlMs}`. The caller's audit row is passed in as `onVerified(client)` and still runs inside the transaction. |
| Session lookup: cookie, row, expiry, SHA-256(salt ‖ secret) constant-time match, scope check | `sessionFor()` | `engine.sessionFor` (delegate kept in the route) |
| Cookie read / set / clear | `readCookie`, `setCookie`, `clearCookie` | `primitives.readSessionCookie / setSessionCookie / clearSessionCookie`; `engine.setCookie / clearCookie`. Name and path come from the adapter. |
| CSRF value and check | `csrfFor`, two inline `timingSafeEqual` blocks | `primitives.csrfFor(label, secret)`, `primitives.csrfMatches`; `engine.csrfFor / csrfMatches`. `module.exports.csrfFor` on the route is kept. |
| Security headers and CSP | `SECURITY_HEADERS` literal | `primitives.buildSecurityHeaders()` / `buildCsp()` (an ordered directive list). `module.exports.SECURITY_HEADERS` is kept, with the same values. |
| Per-client and all-clients limiters, plus the first-throttled-hit audit | `throttled()` and two `rateLimit()` calls | `engine.rateLimiters({ … })`. The route still supplies `tokenOf`, the 429 page and the resource type. |
| Sign-out (delete the session row) | inline | `engine.revokeSession` |
| Audit row for a hit (`resourceId` and `office` from the token row) | `auditHit()` | `engine.auditHit`, with the target taken from `adapter.auditTarget` |
| Constant-time hex compare | `sameHex` | `primitives.constantTimeEqualHex` |
| Sliding-window counter (findings limits) | `slidingCounter` | `primitives.slidingCounter` |
| Code-list arithmetic (`liveCode`, `issuedSince`, `killedSince`, `ms`) | `routes/tc/referralPageStore.js` | `primitives.js`. **Re-exported by `referralPageStore` under the old names**, so the verify-queries scripts are unaffected. |

**What stayed in `routes/referralPageWebhooks.js` (subject-specific):**
- every page and string;
- the code email (`services/messaging/referralPageCode.js`, untouched);
- the "already verified" shortcuts;
- received / scheduled / findings;
- `renderReferral` and the live Open Dental reads;
- the neutral and unavailable handling;
- every audit resource type and slug.

**The referral SQL** (`referralPageStore.js`) is unchanged statement for statement. It is now the adapter's `store`.

**New adapter file:** `backend/routes/referralPageAccess.js`. It lives in `routes/`, next to the page router, and not in `routes/tc/`, because `tcReferralHub.test.js` M pins that in `routes/tc` only `referralSend.js` may require `services/messaging`, and the adapter reads `referralPageCode.CODE_TTL_MS`.

## 2. The adapter contract

`createSecureAccess(adapter)` refuses a half-built adapter when it is constructed, not on the first request.

| Key | Referral page value | Meaning |
| --- | --- | --- |
| `linkKind` | `'referral_page'` | The `public_link_index` kind the token must carry. There is never a legacy fallback. |
| `anonActor` | `'system:referral-page'` | Who an unverified hit is audited as |
| `logTag` | `'[referral-page]'` | Log prefix |
| `cookie` | `{ name: '__Secure-carein-referral-page', path: '/api/webhooks/referral-page' }` | Cookie scope |
| `csrfLabel` | `'carein-referral-page-csrf'` | CSRF derivation label. A different label keeps subjects apart. |
| `policy` | `codeTtlMs` 10 min, `codeResendMs` 1 min, `codesPerHour` 5, `wrongTriesMax` 5, `killsToLock` 3, `killWindowMs` 24 h, `lockMs` 24 h, `sessionTtlMs` 2 h, `sessionTtlTrustedMs` 30 d | Every timing and limit, in one place |
| `store` | `referralPageStore` | The subject's own SQL: `findToken`, `lockToken`, `listCodes`, `insertCode`, `deleteCode`, `claimTry`, `killCode`, `useCode`, `insertSession`, `findSession`, `deleteSession` |
| `loadSubject(pool, tokenRow)` | `referralStore.findReferral(pool, row.office_id, row.referral_id)` | `null` means the subject is gone, and the request gets the neutral page |
| `isEnabled(req, tokenRow)` | `tcReferralSecurePage.isEnabled(tenantSlug, row.office_id)` | The subject's dark switch. A throw reads as OFF. |
| `sessionOpensToken(tokenRow, sessionRow)` | `referralPageStore.sessionOpensToken` (same office and address) | Session scope |
| `codeFields(live)` / `sessionFields(live)` | `{ office, recipient, unsubscribeHash: null }` / `{ office, recipient }` | The subject's extra insert columns |
| `auditTarget(tokenRow)` | `{ resourceId: referral_id, office: office_id }` | What audit rows name |
| `withTx` | `routes/tc/tx.withTenantTx` | Tenant transaction |
| `liveLocal` | `'referralPageLive'` | The `res.locals` flag that hands a live hit back to the all-clients ceiling |

**Contract rule written down:** `policy.wrongTriesMax` **must equal** the bound the store's `claimTry` statement enforces. The referral store hard-codes `attempts < 5` in SQL, and the table has an attempts 0–5 CHECK. The engine cannot see that bound. A future store must keep the two equal.

## 3. Proving no behaviour change

1. **Characterization tests were written first** (commit 1, `f572af1`, before any production file changed): `backend/routes/tc/tcReferralSecurePageCharacterization.test.js`, 11 tests. They passed on the original code. They pass unchanged after the move.

   | Test | What it pins |
   | --- | --- |
   | K1 | **Code expiry:** a code opens until 10 minutes, exclusive. At exactly 10 minutes it is "expired or can no longer be used", with no try claimed and no session. |
   | K1 | **Code storage:** stored as scrypt(code, salt, 32) hex with a 32-hex salt, never in clear; `unsubscribe_token_hash` is NULL. |
   | K1 | **Malformed codes:** answer 422 with no try claimed; whitespace inside a code is removed before the check. |
   | K2 | **Session storage:** the row is SHA-256(salt ‖ secret); the expiry is 2 h or 30 d. |
   | K2 | **CSRF:** the value is SHA-256(`carein-referral-page-csrf:` + secret), base64url. |
   | K3 | **Sign-out refusals:** missing, wrong or short CSRF → 403 "This page has expired"; nothing is revoked, no cookie change, an UNAUTHORIZED row as the viewer. |
   | K3 | **Sign-out success:** the row is deleted, the exact clear-cookie string is sent, a DELETE audit row is written with resource, office and endpoint, and the old cookie opens nothing. |
   | K3 | **Sign-out with no session:** 303, plus an anonymous UNAUTHORIZED row. |
   | K3 | **Existing quirk** (see §4) |
   | K4 | **Scheduled:** a bad CSRF value → 403, nothing recorded |
   | K5 | **Headers:** all six security headers, exactly, on the code page, the neutral page, a 303 redirect, a file response and a 429. The file response's own `Cache-Control: private, no-store` is pinned too. |
   | K6 | **Cookie parsing:** among other cookies; the first cookie of the name decides; a tampered or short secret, an upper-case id or a foreign name is no session. |
   | K7 | **Audit sequence:** the exact rows for code → wrong verify → right verify (action, type, result, resource, office, endpoint, slug, actor) |
   | K8 | **Throttling:** 429, `Retry-After: 900`, `BUSY_PAGE`; the first throttled hit is audited once as `page_throttled`. |
   | K9 | **Lockout:** the third kill answers `NEUTRAL_PAGE` with **200**, and `locked_until` = kill + 24 h. |

2. **Every existing test is unchanged.** `git diff origin/develop...HEAD -- '*.test.js'` shows only the two new files. No assertion was edited anywhere, so the STOP condition was never reached. The existing coverage is:
   - `tcReferralSecurePage.test.js`;
   - `tcReferralPageFindings.test.js`;
   - `tcReferralHub.test.js` (the messaging-gateway pin);
   - `emailAdapterTransactional.test.js` (the only-module-that-names-the-constant pin);
   - `referralSecurePageMigration.test.js`;
   - the referral-page scripts.

   All pass.

3. **Engine tests:** `backend/services/secureAccess/secureAccess.test.js`, 10 tests.
   - **Primitives:** byte-equivalence with SP-1a's hashes, CSRF, cookie strings, headers and CSP, plus the code-list arithmetic and the sliding counter.
   - **Adapter validation:** every required key is checked.
   - **A toy second subject:** an in-memory "plan" store with nothing referral-shaped in it runs the whole flow through the engine:
     - code → 5 wrong tries → kill → lock on the third kill;
     - verify → session under its own cookie and CSRF label;
     - scope refusal for another subject;
     - expiry;
     - sign-out.

## 4. Findings for the PM (not fixed: behaviour-neutral slice)

- **CSRF byte-length quirk (pre-existing, now pinned).** The check is `csrf.length !== session.csrf.length || !timingSafeEqual(Buffer.from(csrf), …)`. A posted value with the right number of *characters* but more UTF-8 *bytes* makes `timingSafeEqual` throw, and the route's catch-all then answers **503** instead of 403. Nothing changes, so it is not a security hole. It is an untidy status code and an alertable 503.
  - SA-1 keeps it byte for byte (K3 pins it; `primitives.csrfMatches` documents it).
  - Fixing it is a one-line change (compare buffer lengths), but it would change a response code, so it belongs in its own small slice.
- **`claimTry`'s bound of 5 lives in SQL and in the policy.** Recorded as a contract rule (§2). A patient-page store must keep the two equal.
- **The findings limits and the express-rate-limit buckets are per process.** This is unchanged and was already so. It holds only while `maxReplicas` stays 1, which it must anyway.
- **`publicLinkIndex.attachLinkTenant` requires the tenant to hold module `tc`** (`REQUIRED_MODULE`). A patient plan page under the Consult Builder (TC) fits that. A subject outside TC would need that seam widened.

## 5. What a patient treatment-plan page will still need (deliberately not in SA-1)

Each item below is its own decision, and most of them are RED by §8.3:

1. **Storage for its tokens, codes and sessions.** There are two options:
   - new tables (`tc_plan_page_tokens / _codes / _sessions`) mirroring the SP-1a shape; or
   - generalizing the referral tables with a `subject_kind` column and a nullable subject id.

   Either way it is a **tenant migration**. The engine only needs a `store` that honours §2. Recommendation: separate tables, because the referral tables carry `referral_id` and a referral-specific session scope (office + address).
2. **A new `public_link_index` kind** (for example `plan_page`). This needs a **control migration** on the kind CHECK, plus `KINDS` / `EXPIRING_KINDS` in `platform/publicLinkIndex.js` and its tests. It adds a value to a shared vocabulary.
3. **An office switch** to keep it dark (for example `tc_plan_page_enabled`). This means:
   - a new `office_setting` key, behind a control migration on `office_setting_key_vocabulary`;
   - a `createOfficeSwitch` config;
   - wiring into `routes/officeSwitches.js` and the platform and admin UI.

   The adapter's `isEnabled` would then read it.
4. **A verified patient contact.** The referral code goes to the address the email was sent to, a directory entry chosen by staff. A patient page needs:
   - a rule for which address or phone is trusted (Open Dental `Email` / `WirelessPhone`? a TC-confirmed contact?);
   - how that contact is snapshotted onto the token row at send;
   - consent and opt-out handling for patient messaging. The referral code email is transactional by PM ruling. That would need its own ruling for patients, and `TRANSACTIONAL_REFERRAL_PAGE_CODE` is pinned to one module.
5. **Text-message code delivery.** The engine is delivery-agnostic: `issueCode` returns the code and the caller sends it. A patient page will want SMS through Twilio under the BAA, which brings A2P 10DLC, quiet hours, consent and STOP handling, and its own code-message wording. None of that exists for this path yet.
6. **Longer "remember this device" sessions.** The policy only offers 2 h or 30 d trusted. A patient page may want a different policy, a per-device list, and patient-initiated "sign out everywhere". The office-side "Sign out their devices" exists today only for directory entries.
7. **A session scope rule for patients**, `sessionOpensToken`. The referral rule is same office + same address. For a patient it is probably same office + same PatNum (a PatNum always paired with its office) + same verified contact, and it should never open another patient's plan sharing a family email or phone. That rule must be designed and tested, including the shared-family-contact case (compare fixture 11373's shared phone).
8. **The page itself and its audit vocabulary.** This covers:
   - the routes and mount, plus `moduleGateWiring` coverage;
   - the pages, the CSP adjustments if images are inlined (the engine's `buildCsp` overrides);
   - new audit resource types (`tc_plan.page_*`);
   - a neutral page;
   - an all-clients ceiling tuned for patients.
9. **Behaviour the review found still unpinned.** No test covers these yet. The reviewer's list:
   - a lapsed `locked_until` reopening the token: K9 pins the stamp and the existing C test checks +24 h 1 m from a view, but there is no direct test of "lock lapsed → code flow works again";
   - the all-clients ceiling: only the verify path is covered (L, fix 2), not code requests, files or actions;
   - CSRF byte-quirk parity on `POST /p/findings`: K3 pins the 503 on sign-out only, and findings uses the same check after multer.
10. **An adapter-generic `withTx`.** The engine takes it from the adapter. A non-TC subject would need a non-`routes/tc` transaction helper, and `platform/` would be the natural home.

## 6. Gates (exact counts, on `refactor/shared-secure-access`, Node 22.23.5, pnpm 10.4.1 via corepack)

| Gate | Result |
| --- | --- |
| `cd backend && npm ci` | ok |
| `node --check server.js` | ok |
| `node --test` | **5712 tests · 5709 pass · 0 fail · 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards, all green. **TOTAL 5712 · 5709 pass · 0 fail · 3 skipped** (1322 / 1453 / 1440 / 1497) |
| `cd new-dashboard && pnpm install --frozen-lockfile` | ok |
| `pnpm run check` | ok (tsc clean) |
| `pnpm run test` | **266 files passed, 50 skipped (316) · 3922 tests passed, 288 skipped (4210)** |

The Node 22 deserialize flake (`Unable to deserialize cloned data`) did not occur in either backend run, so no isolation re-run was needed. The new tests account for +21 backend tests (11 characterization + 10 engine).

**Whitespace check (code commits, before this report was added):** `git diff --shortstat origin/develop...HEAD` is 1736 insertions / 324 deletions. With `--ignore-all-space --ignore-blank-lines` it is 1734 / 322. All files are LF.

## 7. Review round 1 (security review: PASS, lane RED, zero behaviour difference found)

The reviewer asked for four weak spots in the contract to be closed before a second adapter arrives. Each is closed in one commit with no change to referral page behaviour and no edit to any existing test.

1. **`sessionOpensToken` must return exactly `true`.**
   - `engine.sessionFor` now checks `!== true`. A Promise, `{}`, `1` or `'yes'` opens nothing (R1).
   - The referral rule already returns a boolean.
2. **Engine fields win, and a clash is refused.**
   - The engine's insert fields are fixed lists:
     - `RESERVED_CODE_FIELDS`: codeId, tokenHash, salt, codeHash, at, expiresAt;
     - `RESERVED_SESSION_FIELDS`: sessionId, salt, secretHash, trusted, at, expiresAt.
   - If `codeFields` / `sessionFields` return one of them, or anything that is not a plain object (a Promise, null, an array), it **throws at the call**.
   - The check runs before the database is touched (code) and before the transaction (session), so a bad adapter writes nothing and cannot use up a code (R2).
   - The engine's keys are also spread last.
   - The referral adapter's fields (office, recipient, unsubscribeHash) do not clash.
3. **The try bound is declared by the store and checked at boot.**
   - `referralPageStore.wrongTriesMax = 5` sits beside `claimTry`, with a comment tying it to the `attempts < 5` SQL literal. The SQL is unchanged.
   - The referral adapter's `POLICY.wrongTriesMax` now reads from that value.
   - `assertAdapter` refuses construction unless `store.wrongTriesMax === policy.wrongTriesMax`, as an integer. Mismatch, undeclared and `'5'` are all refused (R3).
   - A source-pin test checks that the SQL contains exactly one `AND attempts < N AND` and that N equals the declared bound.
4. **Construction checks every function key, and `buildCsp` is strict.**
   - `FUNCTION_ADAPTER_KEYS` (loadSubject, isEnabled, sessionOpensToken, codeFields, sessionFields, auditTarget, withTx) must be `typeof 'function'`.
   - `STRING_ADAPTER_KEYS` (linkKind, anonActor, logTag, csrfLabel, liveLocal) must be non-empty strings.
   - Both checks run at construction (R4).
   - `buildCsp` overrides accept only known directive names (`CSP_DIRECTIVE_NAMES`; valueless directives excluded) and non-blank string values without `;`, CR or LF. Anything else throws, directly or through `buildSecurityHeaders` (R4).

**Re-run counts:**

| Suite | Result |
| --- | --- |
| characterization | 11/11 |
| `secureAccess.test.js` | 17/17 (10 → 17) |
| `tcReferralSecurePage` | 32/32 |
| `tcReferralPageFindings` | 28/28 |
| `tcReferralHub` | 35/35 |
| `moduleGateWiring` | 14/14 |
| full `node --test` | **5719 tests: 5716 pass, 0 fail, 3 skipped** (+7, all R tests) |

No deserialize flake.
