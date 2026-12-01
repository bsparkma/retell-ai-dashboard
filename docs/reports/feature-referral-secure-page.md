# SP-1a — the secure referral page (`feature/referral-secure-page`)

**Lane: RED.** It changes the live referral send path, adds new public routes and a new PHI disclosure surface, adds two migrations (tenant and control), extends a shared vocabulary, adds a new office switch, and edits `.github/workflows/build-test.yml`.

**Dark by default.** The new switch `tc_referral_secure_page_enabled` is OFF for every office. With it OFF the referral email is byte-for-byte unchanged (proven against `origin/develop`; see §5), and every page token answers the neutral page.

---

## 1. Step 0 — inventory

**a) How the patient-email switch works, which the new switch copies.**
- **Definition.** `tc_referral_patient_email_enabled` is built with `createOfficeSwitch` in `backend/config/tcReferralPatientEmail.js`.
- **Precedence** (`config/tcOfficeSwitch.js`):
  1. env `…_<OFFICE>=false` forces it OFF (break-glass);
  2. otherwise the `office_setting` row decides;
  3. otherwise env `=true` turns it on (fallback, `carein` tenant only);
  4. otherwise it is `false`.
- **Storage.** One `office_setting` row per office, written only by `registry.setOfficeSetting` (the MT-2d single writer).
- **Doors.** Read and written through `routes/officeSwitches.js`, which has two doors:
  - `/api/platform/*` (super admin);
  - `/api/admin/office-settings/*` (`admin.all` plus `requireModule('tc')`).
- **UI.** Shown in `TcReferralsPanel.tsx`, on the platform console's TC referrals tab and on Admin → Office settings.
- **Note:** no referral switch lives in Settings → Referrals; that page holds the specialist directory and policies. The new switch therefore sits beside the other referral switches on those two pages, which is where "the other referral switches" actually are.
- **What blocked a plain copy:** `office_setting` has a closed key CHECK (`office_setting_key_vocabulary`, migration 1789600000000). A new key therefore needs a **control** migration, and that migration is in this PR.

**b) How link tokens are minted, stored and dropped today.**
- **Mint.** `referralLetter.mintLinks` makes a 32-byte base64url token; only its SHA-256 is kept.
- **Tenant storage.** `tc_referral_link_tokens`: single-use, 60 days, unique per (office, referral, audience, purpose).
- **Index.** Registered in the control-plane `public_link_index` before the email leaves (`registerLinks`, fail closed). The index kind CHECK was `referral_link | unsubscribe`.
- **Drop paths.**
  - Cancel: `referralTransitions.js` → `store.deleteLinkTokens`.
  - Draft delete: `store.deleteDraftReferral` (plus FK cascade).
- **What a new token kind needed:**
  - a **tenant** migration for the new tables;
  - a **control** migration for kind `referral_page`, so the public route can refuse other kinds.

**c) Migration numbers.**
- Newest on `origin/develop` when I started: tenant `1795700000000_tc_referral_forms_nudge.js`, control `1789800000000_public_link_index.js`.
- This PR adds tenant **1795800000000** and control **1789900000000**.
- Re-checked at push against `origin/develop` @ `5d0c1a6`: both are still the newest.

**d) Pinned tests on who may require the email adapter, `referralSend`, `createCommLog`, or the letter text.**

| Pin | What it holds | Status after this PR |
| --- | --- | --- |
| `tcReferralHub.test.js` M | In `routes/tc`, only `referralSend.js` requires messaging | Still holds. The page router lives in `routes/`. The code-email module lives in `services/messaging/`. |
| `tcReferralBcc.test.js` | `bccAddress` appears only in three files | Still holds; no new file names it. |
| `emailGuards.test.js` | Only the adapter calls ACS `sendEmail`; ACS is the only provider | Still holds. |
| `tcReferralChartNotes.test.js` A | Who may call `createCommLog` | Still holds; this slice writes nothing to Open Dental. |
| `tcReferralLifecycle.test.js` | Callers of `sendReferral` / `sendAfterApproval` | Still holds. |
| `tcReferralLinks.test.js` N | The exact `notifyPatient(…, withFiles: packed.attached > 0, contact)` source line | **Kept verbatim.** The ON branch calls it on a separate line. |
| Verb and key pins | Listed in §3 | Disclosed edits. |

**e) How the existing public routes work** (`routes/referralLinkWebhooks.js`).
- **Rate limits:** per client (IPv6 by /64) and a global ceiling that counts only misses. The first throttled hit per window is audited.
- **Audit:** the endpoint is recorded as `req.baseUrl + req.path`, so the query string is never recorded.
- **Neutral page:** one `NEUTRAL_PAGE` constant answers every bad token.
- **Reuse:** the new router imports `NEUTRAL_PAGE` itself (byte-for-byte reuse), plus `UNAVAILABLE_PAGE`, `BUSY_PAGE`, `esc`, and the date rules (`readDate`, `dateWindow`, `longDate`). The link router gained additive exports only.

No STOP condition was hit. **No signing key was needed:** sessions and codes are hashed with per-row salts, and the CSRF value is derived from the browser's own session secret.

## 2. What it does

**Switch ON — the email** (still sent only by `referralSend.js`; steps 1–4 and 6–8 unchanged).
- Step 5 composes the minimal message, with one link: "View referral securely".
- There are no attachments and no emailed received/scheduled buttons.
- The BCC copy inbox gets the same message (one request).

**Switch ON — at send.**
- Files are still read at step 4. A file that cannot be read still stops the send (tested).
- The letter snapshot is stored in step 7 with the same three withheld markers as today.
- The letter's two Open Dental reads are **skipped**. The send history row's note says: "Open Dental was not read for the letter at send; the page reads it when the specialist opens it." When the patient-notice switch is also on, `notifyPatient` still reads the patient's email address from Open Dental right after, exactly as today. `audit_log` has no free-text column, so the send's audit row itself is unchanged.
- The page token is stored in step 7's transaction with:
  - the office;
  - the referral;
  - the recipient address, lowercased;
  - a 60-day expiry.

  It is multi-use, and it is dropped on cancel and on draft delete (codes cascade with it).

**Public page** (`/api/webhooks/referral-page`).
- `GET /p` shows the code page: the office name and a masked address (`r•••@domain`), nothing else.
- `POST /p/code` emails a 6-digit code (scrypt + per-row salt, 10 minutes) to the token row's address only.
  - Limits: 1 per minute and 5 per hour per token.
  - Five wrong tries kill a code.
  - Three killed codes in 24 hours lock the token, which then answers the neutral page for **24 hours** (fix round 1).
  - A try is **claimed** (one conditional UPDATE, `attempts < 5`) before the code is compared, so parallel guesses cannot exceed five per code (fix round 1).
- `POST /p/verify` creates a session.
  - Cookie: `__Secure-carein-referral-page`; HttpOnly, Secure, SameSite=Lax, path `/api/webhooks/referral-page`.
  - Lifetime: 2 hours, or 30 days when "Trust this computer for 30 days" is ticked.
  - Scope: tenant + office + address.
- The verified page shows:
  - the letter, with live Open Dental DOB, contact and insurance (each read audited; a block that cannot be read says "Not available right now — please call the office.");
  - the files;
  - "We received this referral" (the existing `mark_acknowledged`);
  - "The patient is scheduled" (the existing `patient_scheduled` row plus `scheduled_date`, with the same date rules);
  - "Sign out of this computer";
  - the footer "Sent with CareIN" (from `PRODUCT_NAME` / `PRODUCT_URL`).

  The actions need the session and a CSRF field, and repeating one changes nothing.
- `GET /p/file/:id` serves only this referral's files, audited before the bytes, with no-store.

**Office side.**
- **History:** one `page_viewed` row per send (on the first verified view). Later views are audit-only. The verb is quiet: it does not clear the "No reply 7+ days" chip.
- **Badge:** "Viewed {date}" on hub cards and the referral detail.
- **Settings → Referrals:** each specialist row with an email gets "Sign out their devices", behind a confirm dialog, audited.

**Not in this slice:** "Send our findings" upload.

## 3. Disclosed edits to existing tests (each extends a pin to cover the new verb or key; no assertion was loosened)

| File | Edit | Why |
| --- | --- | --- |
| `backend/routes/tc/tcReferralSend.test.js` (T) | Appended `'page_viewed'` to the pinned event-verb list | New verb, at the end of the vocabulary |
| `backend/routes/tc/tcReferralChartNotes.test.js` (V) | "chart_note_written is last" now checked on the frozen `TC_REFERRAL_R610_EVENT_VERBS`; live list = R610 + `page_viewed` | The live list moved on; R6.10's own list is frozen |
| `backend/test/referralChartNoteMigration.test.js` | That migration's CHECK compared to frozen R610, not the live list | The migration is history |
| `backend/platform/officeSettingsAddressParity.test.js` (K) | Key count 10 → 11, and the 11th is `tc_referral_secure_page_enabled` | New switch, not an address |
| `backend/platform/officeSettingsSeed.test.js` | 1789600000000's literal and the frozen backfill = the MT-2a ten; the newest CHECK (1789900000000) = all 11; count 11 | The new key was born in `office_setting` and never had a `platform_setting` map |
| `new-dashboard/tests/referrals-chart-notes.test.tsx` | Same as the backend V edit | Same reason |
| `new-dashboard/tests/admin-office-settings.test.tsx` | Added the new switch path and prefix; call counts 8 → 9 and 7 → 8 | One more TC switch on the page |

Test harnesses (not test files) changed additively: `routes/emailTestUtils.js` now also mounts the page router.

Two edits I avoided by changing the code instead:
- The `notifyPatient` source pin: the line is kept verbatim.
- The response-badge shapes: "viewed" lives in separate `referralViewed` / `referralViewedBadge` functions.

I also did **not** add `page_viewed` to the delete-blocking list. A view exists only after a `send`, which already blocks delete.

## 4. Results

| Gate | Result |
| --- | --- |
| Backend `node --test` | **5,298 pass, 0 fail**, 3 skipped (5,301) — before fix round 1; see §12 |
| Dashboard vitest | **3,474 pass, 0 fail**, 272 skipped (241 files) |
| `pnpm run check` (tsc `--noEmit`) | **clean** |
| `node --check server.js` | clean |
| New: `tcReferralSecurePage.test.js` | 22 tests, through the assembled public router |
| New: `tcReferralSecurePageOff.test.js` | 1 test (OFF byte equality vs develop) |
| New: `referralSecurePageMigration.test.js` | 6 tests |
| New dashboard tests | 18 tests (switch panel 5, office side 13) |
| Real Postgres 16, `scripts/referral-secure-page-verify-queries.js` | 9 checks passed; tenant down/up verified; control down/up verified |
| Existing verifiers re-run on the same DB | office-settings, office-format-checks, at0, at1, referral-forms-nudge, smoke-spine (16/16): all pass |

**Tested through the assembled router (`tcReferralSecurePage.test.js`):**
- neutral-page byte equality across: missing, malformed, unknown, wrong-kind (an R5b link token), switch OFF, expired, cancelled, and locked tokens; plus "no legacy fallback";
- cross-tenant session refusal (two tenant ids, two databases);
- cross-office refusal (same address, valley token);
- address scope;
- code lockout;
- 1-per-minute and 5-per-hour code limits;
- opted-out address, and a code whose email ACS refused (removed, doesn't count);
- cookie flags and lifetimes;
- CSRF refusal;
- received and scheduled idempotence;
- file from another referral refused, and a failed audit serves nothing;
- page view: audit, one `page_viewed` row, live reads, Open Dental unreadable;
- the security headers on every response;
- no token, code or address in any audit row or log line;
- "Sign out their devices";
- the code email's own unsubscribe link records the opt-out;
- switch-ON email contents (one link, none of: reason, teeth, DOB, phone, insurance words, file names; no attachments; no Open Dental read).

## 5. Switch OFF: byte-for-byte

`tcReferralSecurePageOff.test.js` sends one fixed referral with two files, a BCC and the full Open Dental reads. It compares the **whole request ACS received**: subject, text, HTML, both buttons, recipients, attachments' bytes and headers. It masks only the random tokens and UUIDs.

The golden file `routes/tc/__fixtures__/referralSendOff.golden.json` was recorded by running this same file, unchanged, on a detached `origin/develop` worktree (`5d0c1a6`) with `SP_WRITE_GOLDEN=1`. The branch matches it exactly.

## 6. The emails, as rendered (fake data; tokens masked)

**Switch-ON referral email**
```
Subject: New referral from Roland Family Dental

Hello River Endodontics,

Roland Family Dental has referred a patient to your care (Stedi T.).

View referral securely: https://dashboard.example.test/api/webhooks/referral-page/p?t=<token>

When you open it, we will email a one-time code to this address to confirm it is you. You can choose to trust your computer for 30 days, so you will not need a new code each time.

Questions: reply to this email.

You are receiving this email because Roland Family Dental sent your office a patient referral.
(918) 555-0100
Unsubscribe: https://dashboard.example.test/api/webhooks/email/unsubscribe?t=<token>
```

**Code email**
```
Subject: Your secure code from Roland Family Dental

Your code is 218726.

It expires in 10 minutes.

You are receiving this email because Roland Family Dental sent your office a patient referral.
(918) 555-0100
Unsubscribe: https://dashboard.example.test/api/webhooks/email/unsubscribe?t=<token>
```

**Disclosure — the footer and the unsubscribe link.** The email adapter refuses any email without a one-time unsubscribe link (`adapters/emailAdapter.js:204`), and the renderer adds the system footer. I did not weaken either. So:
- the referral email carries exactly **one link besides the mandatory unsubscribe link**;
- the code email carries **no link besides it**.

The code email's unsubscribe really works: its hash is on the code row, and `messaging.referralEmailByToken` now also looks there. That is an additive lookup; it is tested.

Opt-out applies to codes too: an address that unsubscribed gets no code, and the page tells them to call the office.

## 7. Screenshots (fake data, light)

- `docs/screenshots/tc/tcsecpage-01-code-page-1280x900-light.png` (also `-390x844`, phone width)
- `docs/screenshots/tc/tcsecpage-02-referral-page-1280x1900-light.png` (also `-390x2400`)
- `docs/screenshots/tc/tcsecpage-03-hub-viewed-1280x900-light.png`
- `docs/screenshots/tc/tcsecpage-00-secure-email-1280x1000-light.png` (the switch-ON email's HTML)

How they were produced:
- **Server pages:** `SP_SHOTS_DIR=… node --test routes/tc/tcReferralSecurePage.test.js`, then headless Chrome.
- **Hub card:** `vite build`, then `TC_SHOTS=1 vitest run tests/referral-secure-page-shots.test.tsx`, then `node scripts/shoot-tc-secure-page.mjs`.

## 8. Threat list

**Forwarded email** (someone else gets the "View referral securely" link).
- **Can:**
  - see the office's name and a masked address;
  - press "Email me a code", which goes only to the original recipient (1 per minute, 5 codes per hour);
  - follow the unsubscribe link.
- **Cannot:**
  - receive the code;
  - see the patient, the letter or the files;
  - redirect the code (any address in the request body is ignored; tested).
- The email itself holds only "{First} {Last initial}." and the office name.

**Guessed or brute-forced token.**
- 256-bit tokens. Every miss gets the same neutral page; the index is checked first.
- The global ceiling counts misses only, and the per-client limiter applies.
- Codes: 10⁶ space. **5 tries per code**, enforced by claiming a try before comparing (holds under concurrency). **5 codes per hour**. **3 killed codes within 24 hours lock the token for 24 hours.** That allows at most 15 guesses before a 24-hour lock, behind a token that must itself be guessed.

**Stolen session cookie** (shared or stolen computer).
- **Can:** open the live page tokens of that same office + address, until expiry (2 hours, or 30 days if trusted).
- **Cannot:**
  - open another address's referrals;
  - open another office's or another tenant's;
  - act without the CSRF field.
- Mitigations:
  - "Sign out of this computer" on the page;
  - "Sign out their devices" in Settings;
  - cancelling a referral kills its token.
- HttpOnly + Secure + SameSite=Lax + path scope keep it from page scripts and from cross-site POSTs.

**Database read access.**
- **Tenant DB:** token hashes (SHA-256 of 256-bit secrets, not reversible), salted session-secret hashes, and scrypt'd codes. A 6-digit code can be brute-forced offline in principle, but it is useless without the token and expires in 10 minutes.
- **Control DB:** `public_link_index` holds hashes, a tenant id, a kind and timestamps. No PHI.
- **Never stored by this slice:** the live Open Dental values (DOB, contact, insurance).

**Database write access as `carein_app`.**
- Grants are SELECT/INSERT/DELETE, plus UPDATE of only `first_viewed_at`, `locked_until`, `attempts`, `killed_at` and `used_at`. Proven on real Postgres.
- It cannot retarget a token's recipient, extend an expiry, or extend a session.

**Mail scanners prefetching the link.** A GET shows the code page and sends nothing.

## 9. Migrations

**Tenant 1795800000000** (additive; CHECK literals inline; office CHECKs are format checks).
- `tc_referral_page_tokens`: FK to `tc_referrals`, ON DELETE CASCADE.
  Grants: SELECT, INSERT, DELETE, and UPDATE(`first_viewed_at`, `locked_until`).
- `tc_referral_page_codes`: FK to the token, ON DELETE CASCADE.
  Grants: SELECT, INSERT, DELETE (a code whose email ACS refused is removed), and UPDATE(`attempts`, `killed_at`, `used_at`).
- `tc_referral_page_sessions`.
  Grants: SELECT, INSERT, DELETE (sign-out). No UPDATE: a session is never extended.
- Verb CHECK: R6.10's list + `page_viewed`.
- `down()`: refuses while any `page_viewed` row exists. Otherwise it drops the three tables and restores R6.10's verb CHECK.

These three tables hold credentials, not records. The record of every view and action is the append-only `audit_log`.

**Control 1789900000000.**
- `office_setting_key_vocabulary` gains `tc_referral_secure_page_enabled`.
- `public_link_index` kind gains `referral_page`, which must expire. The append-only trigger is untouched.
- `down()`: refuses while any `referral_page` link exists or any office has the switch ON. Otherwise it deletes the OFF rows and restores both CHECKs.

## 10. Staging test plan (≤ 7 steps)

1. Deploy. In Admin → Office settings, confirm **TC secure referral page** shows OFF for roland and valley. Send a roland referral for PatNum **12827** to a directory test specialist whose email is an inbox you control. Confirm the email is today's full letter with its files.
2. Turn the switch **ON** for roland. Approve and send another referral for 12827 to the same test specialist. Confirm the email has the "New referral from …" subject, "(Stedi T.)", one "View referral securely" button, no attachments, and no reason or teeth. The hub shows it as Sent.
3. Open the link in a private window. Confirm you see only the office name and `x•••@domain`. Click "Email me a code". Confirm the code email arrives with only the code and "expires in 10 minutes". Enter a wrong code once and see "4 tries left", then enter the right code.
4. Check the page shows the letter with DOB, contact and insurance filled live, and the files open. Click "We received this referral". In the hub, the card shows **Viewed {today}**, and the history shows "Specialist viewed…" and the acknowledgement.
5. Reload the link page. Confirm no second "viewed" history row appears. Enter a date and click "The patient is scheduled". Confirm the hub shows "Patient scheduled {date}".
6. In Settings → Referrals, click **Sign out their devices** on the test specialist and confirm. Reload the page in the browser and confirm it asks for a code again.
7. Cancel the referral from the hub. Reopen the link and confirm "This link is no longer active". Turn the switch **OFF** again.

## 11. Notes

- The new `PRODUCT_NAME` / `PRODUCT_URL` env vars are optional. They default to "CareIN" and `https://carein.ai`. They are not secrets.
- Chrome's built-in PDF viewer under the required CSP (`default-src 'none'`) should be checked in staging step 4. If inline PDFs do not render, the file still downloads.
- No Open Dental writes. No `normalizeCall` or call-store change. No `.env` read. No new secrets.

## 12. Fix round 1 (PM review of `fd9bb43`)

**What changed**

| # | Change | Where |
| --- | --- | --- |
| 1 (blocker) | **Claim, then compare.** `POST /p/verify` finds the live code and then calls `claimTry` — one statement: `UPDATE tc_referral_page_codes SET attempts = attempts + 1 WHERE code_id = $1 AND used_at IS NULL AND killed_at IS NULL AND attempts < 5 AND expires_at > $2 RETURNING attempts`. No row back means "That code has expired or can no longer be used" (audited UNAUTHORIZED), and **no comparison happens**. A wrong guess whose claim returned 5 kills the code (`killCode`: `… SET killed_at = $2 WHERE code_id = $1 AND killed_at IS NULL AND used_at IS NULL`), then the existing lock check runs. A right guess goes through the existing `useCode` transaction. `recordWrongTry` is removed. The in-memory test store (`tcTestUtils.js` FakeTenantDb) gained `col = col + n` and `col < <number>`; each query runs to completion before the next, so it is atomic like Postgres. | `routes/referralPageWebhooks.js`, `routes/tc/referralPageStore.js`, `routes/tc/tcTestUtils.js` |
| 2 | **Failed verifies count toward the all-clients ceiling.** `res.locals.referralPageLive` is set only after a verify SUCCEEDS. GET `/p`, `/p/code`, the file route and the actions are unchanged. | `routes/referralPageWebhooks.js` |
| 3 | **24-hour lock.** `LOCK_MS = 24 * HOUR` after three killed codes within 24 hours; the log line now says "locked for 24 hours". | `routes/referralPageWebhooks.js` |
| 4 | **Honest history note.** The switch-ON `send` note now reads "Open Dental was not read for the letter at send; the page reads it when the specialist opens it." This report's §2 says the same (the patient notice, when its own switch is on, still reads the email address). | `routes/tc/referralSend.js` |

**No migration change, and none was needed.** The `attempts` column grant (`UPDATE (attempts, killed_at, used_at)`) and the `attempts BETWEEN 0 AND 5` CHECK already cover `claimTry` and `killCode`. Real Postgres proves it: the app-role step now runs `claimTry` as `carein_app`.

**New tests**
- `tcReferralSecurePage.test.js`, through the assembled public router:
  - **20 concurrent wrong verifies** on one fresh code: exactly 5 are answered as wrong tries and 15 as "can no longer be used". The code ends killed with `attempts = 5`, and no session exists.
  - **5 wrong + 1 right fired together**, 4 rounds with the right one in a different place each time: at most one session; never a session from a killed code; never both used and killed; `attempts` never above 5.
  - **The limiter:** with an all-clients ceiling of 2, the sequence wrong → right → wrong passes and the next wrong gets 429. Had the success counted, the second wrong would already have been 429.
- `scripts/referral-secure-page-verify-queries.js`:
  - **Part E**, on real Postgres 16: 20 `claimTry` calls on one committed code over 20 separate connections. Exactly 5 succeed (1..5), and `attempts` ends at 5.
  - Part A now drives `claimTry` / `killCode`: 5 claims, no sixth, and an expired code takes no try.
- **Mutation check:** with the `attempts < 5` guard removed, the 20-concurrent test fails; restored, it passes.

**Edits to this PR's own tests (disclosed)**

| Test | Edit |
| --- | --- |
| "C: five wrong tries kill a code…" | Renamed to "…lock the token for 24 hours". It now asserts the neutral page at +23h and the live page at +24h 1m (was: live after 1h). |
| "E: switch ON — the email is the minimal one…" | The `send` note assertion uses the new wording. |

No test that predates this PR was edited in this round. The OFF golden test passes untouched.

**Results**
- Backend: **5,301 pass, 0 fail**, 3 skipped (5,304).
- New-page tests: **25** (was 22).
- Real-Postgres verifier: **10 checks** passed; tenant and control down/up verified.
- tsc: clean.
- Dashboard: not touched in this round; its earlier result (3,474 pass, 0 fail) stands.

**Threat list, "attacker with a forwarded email", restated with the real numbers.** They can make the original recipient receive codes: 1 a minute, 5 codes per hour. They cannot receive a code. Even an attacker who also had the token and guessed codes gets **5 tries per code**, enforced atomically before any comparison. **3 killed codes within 24 hours lock the token for 24 hours.**

**Migration numbers at push:** `origin/develop` is still `5d0c1a6`. Its newest tenant migration is `1795700000000` and its newest control migration is `1789800000000`, so this PR's `1795800000000` and `1789900000000` still sort last. **No renumber is needed.**

## 13. Fix round 2 (staging test, 2026-11-30)

**Why.** On staging at 22:48 UTC, `POST /p/verify` succeeded: the code was used, a session was made and the server answered 303. The page render then waited on the two Open Dental reads. 2.4 s later the same browser, already holding the session cookie, posted the same form again and got 401 "That code has expired or can no longer be used." A third identical post got the same answer. The user was verified the whole time but saw a dead end. The server logs and audit rows showed no failure: the second post simply carried a code that the first one had already used.

**What changed** (only `backend/routes/referralPageWebhooks.js`, its tests and this report)

| # | Change |
| --- | --- |
| 1 | **A verified browser goes to the page.** In `POST /p/verify`, once the token resolves live and before any code is read or claimed, `sessionFor(req, live, at)` is checked. If it returns a valid session that opens THIS token (the existing `sessionOpensToken` rule: same office, same address), the hit is audited (UPDATE, `tc_referral.page_verify`, SUCCESS, `prior_state = 'already_verified'`, as the viewer), marked live for the all-clients limiter, and answered with a 303 to the page. No code is read, no try is claimed, no session is made and no cookie is set. A session that does not open this token is `null` there, and the request is handled exactly as before. |
| 2 | **The same shortcut on `POST /p/code`.** With a valid session for this token: audited (`tc_referral.page_code_request`, SUCCESS, `already_verified`) and a 303 to the page. No code row is made and no email is sent. |
| 3 | **No dead end.** Under "That code has expired or can no longer be used" and "That code is no longer valid after too many tries" there is one line: "Already entered your code on this device? Open the referral". It links to the same relative `GET /p?t=…` URL the forms use. It grants nothing: without a session, `GET /p` is the code prompt. The neutral and lock pages are unchanged. |
| 4 | **Files open in a new tab.** File links carry `target="_blank" rel="noopener noreferrer"`. Viewing a file no longer navigates away and re-renders the page, and each render costs two audited Open Dental reads. |

**Unchanged:**
- `claimTry` / `killCode` / `useCode` and their order;
- 1 code a minute and 5 an hour; 5 tries; the 24-hour lock;
- session lifetimes and scope; cookie attributes; CSRF on received, scheduled and sign-out;
- security headers; neutral-page behavior;
- the send path; every migration.

The shortcut adds no Open Dental read: a session lookup reads only the tenant database. `already_verified` fits the existing `audit_log_prior_state_check` slug shape, so no migration was needed.

**New tests** (`tcReferralSecurePage.test.js`, through the assembled public router):
- The same verify form posted again **with** the cookie, twice: each gets 303 to the page and sets no cookie. The code's `attempts` and `used_at` are unchanged, exactly one session exists, and the audit shows SUCCESS/`already_verified` with no UNAUTHORIZED row.
- The same repeat **without** the cookie: still 401 "can no longer be used", now with the "Open the referral" link (relative, the forms' URL). Following it shows the code prompt and no letter.
- The "too many tries" page and a later refused try both carry the link, and `NEUTRAL_PAGE` does not.
- A session for **another address**, for the same address at the **other office**, and an **expired** session do not shortcut. In each case a code is still sent, a wrong code counts as a wrong try ("4 tries left", `attempts = 1`), and no session is made.
- `POST /p/code` with a valid session (past the 1-a-minute rule): 303, no code row, no email, one SUCCESS/`already_verified` audit row.
- Both file links carry exactly `target="_blank" rel="noopener noreferrer"`.
- **Mutation check:** with both shortcuts disabled, the repeat-verify and code-shortcut tests fail; the four guard tests still pass, as they should. Restored, all pass.

No existing test was edited. **One disclosed edit outside the named files:** `backend/scripts/referral-secure-page-verify-queries.js` (the CI real-Postgres verifier from SP-1a). The first CI run of this PR failed there with `tc_referral_page_codes_expiry_check`. The cause was a latent race in the verifier, not in this change: its `codeRow`/`sessionRow` helpers called `Date.now()` twice, once for `created_at` and once for `expires_at`. The CHECKs allow at most exactly `created_at + 10 minutes` (and `+ 2 hours` / `+ 30 days` for sessions), so a millisecond tick between the two calls put the row 1 ms over the limit. Each row now takes one instant. No assertion changed, and the route is not affected, because it derives both values from one `at`. The verifier passed 3 of 3 runs on a local Postgres 16. The switch-OFF golden test and all 25 earlier secure-page tests pass unedited.

**Results:**
- Backend `node --test`: **5,307 pass, 0 fail**, 3 skipped (5,310), up from 5,301 by the six new tests.
- Secure-page tests: **31** (was 25).
- `node --check server.js`: clean.
- The dashboard and the TypeScript sources were not touched in this round.

## 14. Fix round 3 — transactional code email (branch `fix/referral-code-email-transactional`)

**Why.** The page's one-time code email (`services/messaging/referralPageCode.js`) carried the standard unsubscribe link because the email adapter refuses any email without one. A specialist who clicked it was then refused every later code ("This address unsubscribed…") and locked out of the page. Each code email also minted a permanent `unsubscribe` row in the control-plane `public_link_index`.

**PM ruling.** A one-time security code the recipient just requested on the page is a TRANSACTIONAL message. It carries no unsubscribe link and is sent whatever the address's unsubscribe state. Every other email is unchanged.

### 14.1 Step 0 answers

**a) Where "no email without an unsubscribe link" is enforced.**
- `backend/services/messaging/adapters/emailAdapter.js` `send()` refuses a message missing `html`, `unsubscribeUrl` or `subject` (`SEND_FAILED` / `EMAIL_CONTENT_MISSING`).
- `payloadFor()` (shared by `send()` and `requestBytes()`) always added `List-Unsubscribe` and `List-Unsubscribe-Post`.

Callers of the email adapter:
- `services/messaging/index.js` (`adapters.getAdapter(channel).send`): patient email, TC messages and nurture.
- `services/messaging/referralLetter.js` `transport()` (and `emailAdapter.requestBytes`). `transport()` is called by `routes/tc/referralSend.js` (letter and patient notice) and by `services/messaging/referralPageCode.js` `sendCode` (the code email).
- `routes/tc/nurture.js` only reads readiness (`isChannelEnabled` / `channelUnavailableReason`).

**b) `tc_referral_page_codes.unsubscribe_token_hash`.**
- It was `NOT NULL UNIQUE`. Its CHECK (`~ '^[0-9a-f]{64}$'`) would pass a NULL, but the `NOT NULL` would not, so a migration was needed.
- I stopped and asked. The migration was approved, with **1795900000000 reserved** for this branch.
- `UNIQUE` allows many NULLs.
- The old-link lookup `referralPageCodeEmailByToken` (`= $1`) never matches a NULL, and still resolves rows that carry a hash.

**c) Pinned tests touching this.**
- `emailAdapter.test.js` "send refuses an email without html, subject or unsubscribe link". Kept unedited, and re-asserted.
- Four tests in `tcReferralSecurePage.test.js` (edits disclosed in 14.4).
- The real-Postgres verifier `scripts/referral-secure-page-verify-queries.js`.
- No existing test listed adapter callers by source.

### 14.2 What changed

| # | Change |
| --- | --- |
| 1 | **One named transactional path in the adapter.** `emailAdapter.js` exports `TRANSACTIONAL_REFERRAL_PAGE_CODE`, a plain `Symbol()` (not `Symbol.for`), so nothing built from a request, a DB row or JSON can equal it. A message opts in only when `message.transactional` is that exact Symbol. Then: no unsubscribe link is required, and `payloadFor()` builds the request **without** a `headers` object, so there is no `List-Unsubscribe` / `List-Unsubscribe-Post`. Any other `transactional` value (a string, `true`, a lookalike Symbol, `Symbol.for(...)`, `null`) is refused `EMAIL_TRANSACTIONAL_INVALID`, and so is the constant together with an unsubscribe link. Every other email is refused without an unsubscribe link exactly as before (`EMAIL_CONTENT_MISSING`). |
| 2 | **Source pin.** The only non-test backend module outside `emailAdapter.js` that names the constant is `services/messaging/referralPageCode.js`. `referralSend.js`, `referralLetter.js`, `messaging/index.js` and `nurture.js` never mention "transactional". |
| 3 | **The code email.** `referralPageCode.codeMessage` renders through the new `emailContent.renderReferralPageCode`, which is the shared renderer with a new footer audience `code_request`. The footer keeps the office's name, postal address and phone, replaces the unsubscribe line with the ruling's sentence, and draws no unsubscribe line at all (not even the preview placeholder). The message carries `unsubscribeUrl: null` and the constant. No unsubscribe token is minted, nothing is registered in `public_link_index`, and `unsubscribe_token_hash` is stored NULL. It still has no patient, no referral detail and no link of any kind. It still goes out the same way: the ACS adapter under the BAA, `referralLetter.transport` → `assertAvailable` (the office's own sender and reply-to, and the kill switch). |
| 4 | **`POST /p/code` no longer refuses an unsubscribed address.** The `opted_out` branch (409 "This address unsubscribed…") is removed on the code path only. `codeMaySend` now checks only the transport's availability. The audit row for the request is unchanged (SUCCESS before the code exists). |
| 5 | **Old links keep working.** `messaging/index.js` `referralPageCodeEmailByToken` is untouched, so a code email sent before this fix still unsubscribes its address. |
| 6 | **Shared renderer.** `new-dashboard/shared/tc/emailRender.ts` gains `audience: "code_request"`. The patient, referral and preview footers are byte-identical. `backend/tc/contract.gen.cjs` was regenerated with the pinned esbuild from `new-dashboard/` (`--alias:zod`); the diff is three hunks in the footer functions only, and `tc-contract-bundle.test.ts` passes. |
| 7 | **Migration `1795900000000_tc_referral_page_codes_transactional`** (tenant). **up:** `unsubscribe_token_hash` DROP NOT NULL, and the CHECK becomes `unsubscribe_token_hash IS NULL OR unsubscribe_token_hash ~ '^[0-9a-f]{64}$'`. **down:** RAISES while any code row has a NULL hash; otherwise it restores the original CHECK and NOT NULL. Grants are unchanged, and the hash stays write-once for the app role. |

**Unchanged, and each one pinned (all by existing, unedited tests unless noted):**
- **The referral email to the specialist** still carries its unsubscribe link (body, plain text and `List-Unsubscribe` headers, registered as `unsubscribe`). Pinned more strictly now in `tcReferralSecurePage.test.js` E (disclosed edit 1), and by `tcReferralSend.test.js:376`.
- **A send to an unsubscribed specialist** is still 403 `CONSENT_OPTED_OUT`: `tcReferralSend.test.js` G, plus the new secure-page test C.
- **The patient notice:** `tcReferralLinks.test.js` N (unsubscribed → skipped; its own link opts the patient out) and M (it registers its unsubscribe link).
- **Nurture/library emails:** `tcEmailSend.test.js` (one-time unsubscribe link and header to ACS; the legacy nurture unsubscribe blocks email), and `tcNurtureApprove.test.js` (an opt-out stops it).
- **The switch-OFF golden:** `routes/tc/__fixtures__/referralSendOff.golden.json` is untouched and its test passes.
- **Code limits** (1 a minute, 5 an hour), 5 tries, the 24-hour lock, and the session rules: the secure-page C and S tests, all unedited.
- **`routes/tc/referralSend.js`:** `git diff origin/develop -- backend/routes/tc/referralSend.js backend/routes/tc/__fixtures__/` is empty.

No Open Dental read or write was added. The office, referral and recipient still come only from the token row. No log or audit row carries a code, token, address or PHI (the route's log lines are unchanged: `code sent office=…` and the error code only).

### 14.3 The code email as rendered

Fake data: an invented address, the real fixture office name, the code masked.

```
To:      referrals@endo.example.test   (only the token row's address; never BCC'd)
From:    the office's own ACS sender
Subject: Your secure code from Roland Family Dental
Headers: (none — the ACS request has no `headers` object)

Your code is 123456.

It expires in 10 minutes.

You are receiving this because a code was requested to open a referral from Roland Family Dental. If that was not you, you can ignore this email.
1 Example Street, Testville, OK 00000
(918) 555-0100
```

The HTML part has the same two body paragraphs and the same three footer lines. It contains no `<a>` element, the word "unsubscribe" appears nowhere in the HTML, the text or the raw request bytes, and there is no URL of any kind.

### 14.4 Disclosed test edits

All four are in `backend/routes/tc/tcReferralSecurePage.test.js` and were accepted in review.

1. **E (was line 332), made STRICTER.** It still asserts exactly one non-unsubscribe link (the page link). It now also asserts:
   - exactly one unsubscribe link, with exactly two links in total;
   - the plain text carries `Unsubscribe: <url>`;
   - `List-Unsubscribe` equals `<url>` and `List-Unsubscribe-Post` is `List-Unsubscribe=One-Click`;
   - the link is registered in the index as `unsubscribe`.
2. **C, the code email (was line 466).** The old check, "only the transport's unsubscribe link", becomes:
   - no link and no `<a>` at all;
   - no "unsubscribe" and no URL in the HTML, the text or the **raw request bytes**;
   - no `headers` object, and no `List-Unsubscribe` in the bytes;
   - the exact footer text, with the postal address and phone present;
   - the `public_link_index` row count unchanged by the request;
   - the stored code row's `unsubscribe_token_hash === null`.

   To support this, the test sets `TC_EMAIL_PRACTICE_ADDRESS_ROLAND` (added to that file's restored-env list).
3. **Test C, "an address that unsubscribed gets no code…", split in two.**
   - Its transport-refused half is unchanged, as `C: a code the transport refused does not count`.
   - The unsubscribed half now pins the opposite, per the ruling: an address that unsubscribed **still receives a code** (no unsubscribe text in the bytes) **and can verify** (the page opens). The request's audit row is still written (SUCCESS). The opt-out row is untouched. A **NEW referral send** to that address is still 403 `CONSENT_OPTED_OUT`, with nothing sent.
4. **Test O.** A code email no longer has a link to click, so it now seeds a **pre-fix** code row with a hash, registered as `unsubscribe` exactly as SP-1a registered it. It asserts that the old link still records the opt-out for that office and address.

**One helper edit, additive.** `backend/routes/emailTestUtils.js` now records each ACS request's exact body string as `raw` beside the parsed `body`, so assertions run on the actual bytes. No existing field or behavior changed.

**Verifier extended**, not a new CI step: the existing `build-test.yml` step already runs `scripts/referral-secure-page-verify-queries.js`.
- **Part A** adds:
  - a NULL-hash code row is accepted, as the owner and as `carein_app`;
  - two NULLs coexist under UNIQUE;
  - the CHECK text names `IS NULL`, and the column is nullable;
  - a malformed or empty hash is still refused;
  - an old row with a hash still resolves by it;
  - `carein_app` still cannot UPDATE the hash.
- **New Part F** runs 1795900000000's real down/up:
  - with a committed NULL-hash row, down() REFUSES and changes nothing;
  - without one, down() restores NOT NULL and the original CHECK;
  - **Part B runs in between**, while 1795900000000 is down, so 1795800000000's own down/up is still proven instead of SKIPping now that it is no longer the newest;
  - up() makes the column nullable again.

### 14.5 New tests

- `backend/services/messaging/adapters/emailAdapterTransactional.test.js`, 8 tests, through the **real adapter** with a fake ACS that records the exact request string:
  - **PIN:** the source pin.
  - **T:** the code email, with no unsubscribe link and no `List-Unsubscribe` / `-Post` in the bytes. `requestBytes` equals the byte length of what was sent.
  - **S:** a standard email still has both headers in its bytes.
  - **R:**
    - without the constant, no link means `EMAIL_CONTENT_MISSING` (re-asserted for `null`, `undefined` and `''`);
    - seven lookalike markers, each with and without a link, are `EMAIL_TRANSACTIONAL_INVALID`;
    - the constant with a link is refused;
    - a code message round-tripped through JSON (as a stored row would be) loses the Symbol and is refused;
    - another caller through `referralLetter.transport` without a link is refused.
- `new-dashboard/tests/tc-email-footer-code-request.test.ts`, 2 tests: the `code_request` footer (with or without a URL passed), and the patient, referral and preview footers unchanged.
- `tcReferralSecurePage.test.js`: the split C test (+1).

**A fifth disclosed edit, beyond the four accepted ones.** `backend/test/referralSecurePageMigration.test.js` "numbering: each sorts after develop's newest at authoring time" asserted that 1795800000000 was the **newest** file on disk. Any later migration breaks that, and two other branches have reserved 1796000000000 and 1796100000000. Following its own title, it now asserts, for both the tenant and the control directory:
- each file sorts **directly after** the one it was authored over (stricter than "after");
- numbers are unique;
- filename order equals numeric order.

This is the same form `referralFormsNudgeMigration.test.js` already uses. The new `backend/test/referralPageCodesTransactionalMigration.test.js` (3 tests) pins:
- up's three statements;
- down's guard running before any change;
- down's restored CHECK, equal to `1795800000000.CHECKS` exactly;
- this file sitting directly after 1795800000000.

### 14.6 Results

| Check | Result |
| --- | --- |
| Backend `node --test` | **5,319 pass, 0 fail**, 3 skipped (5,322), 12 of them new (8 adapter + 3 migration + 1 from the split secure-page test) |
| Secure-page tests | **32** (was 31) |
| `node --check server.js` | clean |
| Dashboard `pnpm run check` (tsc) | clean |
| Dashboard `pnpm run test` | **3,476 pass**, 0 fail, 272 skipped; 2 new in `tc-email-footer-code-request.test.ts` |
| `tc-contract-bundle.test.ts` | pass with the regenerated `contract.gen.cjs` |
| Real Postgres 16 (local, migrated exactly as CI does) | `referral-secure-page-verify-queries.js` passed: Part A (+1 step), **Part F** NULL-row refusal, clean down and up, Part B run inside Part F and verified, Parts C, D and E unchanged |
| Mutation check | Headers always on → 3 tests fail (adapter T, secure-page C ×2). Any truthy marker accepted → the lookalike test fails. Restored → all pass. |
| `git diff origin/develop -- backend/routes/tc/referralSend.js backend/routes/tc/__fixtures__/` | empty |

**Migration numbers re-checked at push (2026-12-01):**
- `origin/develop`'s newest are still tenant **1795800000000** and control **1789900000000**. This branch adds tenant **1795900000000** (reserved), and no control migration.
- No remote branch carries 1795900000000, 1796000000000 or 1796100000000 yet.
