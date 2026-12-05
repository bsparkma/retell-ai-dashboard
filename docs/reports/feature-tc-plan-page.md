# CB-P1 — the patient's treatment plan page (`feature/tc-plan-page`)

Cut from `origin/develop` e6b579a (CB-1 #397, SA-1 #402, CB-T #403).
**RED lane**: a new internet-facing page that shows a patient their own
treatment plan (PHI). It adds a tenant migration and a control-plane
migration, and new shared vocabulary. It is committed locally in stages. It is
not pushed and has no PR.

A coordinator builds the consult, presses **Send to patient**, and the patient
gets one email with a secure link. On a phone the patient asks for a one-time
code (also emailed), enters it, and reads the plan, with the monthly payment as
the headline. Nothing in this slice writes to Open Dental, calls AI, or adds a
package or provider.

## Step 0 — design choices

**1. Own tables, not a `subject_kind` on the referral tables.** The referral
tables carry `referral_id` and a referral session scope: one session opens any
link sent to the same office and address. A patient's scope has to be **one
sent version**. Generalising the live referral tables would migrate a security
surface the referral page depends on, which is a behaviour risk with no gain.
The engine needs only a `store`, so the plan page has its own three tables
(SA-1 §5.1 recommended the same).

The version row **is** the token row:
- `tc_plan_pages.token_hash` is what the engine's `findToken` reads;
- the codes hang off `token_hash`;
- the sessions hang off `page_id`.

**2. Snapshot shape.** `TcPlanPageContent` in `shared/tc/planPage.ts` is
strict and versioned (`schemaVersion: 1`). It holds:
- office name and phone;
- the personal note;
- welcome and education (title and paragraphs, plus a video `{url, host}`
  only for an allowed https YouTube or Vimeo link);
- plan phases and lines (patient wording, tooth, fee, insurance estimate,
  patient portion) with totals;
- investment (patient portion, the chosen options with their computed monthly
  amounts, and pay-in-full);
- if-we-wait (condition, stages, and the fixed general-example note);
- gallery (`galleryId`, category, description);
- next steps (block and line);
- `expiresAt`.

Only sections switched on in the builder enter it. It **cannot** hold:
- presenter notes;
- a gallery `title`;
- a name, a PatNum, or a phone or address.

Being strict, any extra key fails to parse. "What we found" is not on the
approved page list, so findings are not in the snapshot (see open items).

**3. One builder, one renderer, shared money.**
- `buildPlanPageContent` is pure and gives named refusals.
- `renderPlanPageDocument` is pure and escapes every value.
- Both live in `shared/tc` and are bundled into `contract.gen.cjs`. The server's
  send, the server's preview and the public page all call the same two
  functions.
- The deck's money math moved **unchanged** to `shared/tc/planMoney.ts`:
  `financingOptionsCents`, `cashDiscountCents`, `amortizeMonthlyCents`,
  `casePatientPortionCents`, `itemPatientText` and `pickPresentationOptions`.
  `features/tc/lib/financing.ts` and `present/slides.tsx` re-export them, so
  every existing caller is unchanged.

**4. Email transport.** Both emails go through the path the secure referral
page already uses: the ACS adapter under the BAA, via
`referralLetter.transport`, with the office's own sender and reply-to and the
transport kill switch. No new provider and no new client.

- **Link email** (`services/messaging/planPageEmail.js`): a patient email.
  - It honours the consent opt-out (refused with `PLAN_PAGE_EMAIL_OPTED_OUT`).
  - It carries a one-time unsubscribe link, whose hash is stored on the version
    row and resolved by `messaging.recordUnsubscribeLink`.
  - It registers the `plan_page` link and the unsubscribe link in
    `public_link_index` before it leaves.
  - Its content: subject "Your treatment plan from {office}", two sentences,
    one button, and the valid-until date. No name, procedure or amount.
- **Code email**: the referral code's transactional email. It is composed by
  the **same module** (`referralPageCode.planCodeMessage` / `sendPlanCode`)
  with the same named constant. Only the footer sentence differs (new audience
  `plan_code_request`: "…to open a treatment plan from {office}").
  - **Why there:** a second module naming the adapter, or a second transactional
    Symbol, would have changed `tcNurtureSender.test.js`'s exact list of
    email-adapter callers. That premise is not one this slice may edit, so it
    would have been a STOP.
  - In this design `referralPageCode.js` stays the only module that can mark an
    email transactional, and only for these two fixed code emails.
  - The referral code email is byte for byte unchanged (pinned by
    `emailAdapterTransactional.test.js` T).

**5. Session scope (the SA-1 §5.7 question).** `sessionOpensToken` = same
`page_id` and same `office_id`. A session never opens:
- another version (a re-send makes a new one);
- another case, including a family member's plan sent to the same address;
- another office.

Sessions last 2 hours, are never extended, and are never "trusted" (a CHECK
holds `trusted = false`).

## Schema

**Tenant `1797000000000_tc_plan_pages`.** Full table in `docs/TC_SCHEMA.md`
(new last section).
- `tc_plan_pages`:
  - `page_id`, `office_id`, `case_id` (FK to `tc_cases`, cascade);
  - `version` (unique per office and case);
  - `token_hash` and `unsubscribe_token_hash` (unique, hex);
  - `recipient_address` (lowercase);
  - `content` (jsonb object);
  - `consult_version`, `sent_by`, `sent_at`;
  - `expires_at` (7–90 days after the send, CHECK);
  - `revoked_by`, `revoked_at`, `revoke_reason` (`revoked` | `superseded`; all
    three or none);
  - `first_viewed_at`, `last_viewed_at`, `view_count` (move together);
  - `locked_until`.
- `tc_plan_page_codes`: scrypt hash and salt, 10 minutes maximum, attempts
  0–5.
- `tc_plan_page_sessions`: `page_id` FK, not trusted, 2 hours maximum.
- Grants:
  - pages: no DELETE; UPDATE only of the revoke, view and lock columns;
  - codes: SELECT, INSERT, DELETE, and UPDATE only of `attempts`, `killed_at`,
    `used_at`;
  - sessions: SELECT, INSERT, DELETE.
- `down()` refuses while any version exists.

**Control `1790100000000_tc_plan_page_control`.**
- `public_link_index.kind` gains `plan_page`, which must expire.
- `office_setting.setting_key` gains `tc_plan_page_enabled`.
- `down()` refuses while a `plan_page` link was issued or a switch is ON. It
  then restores 1790000000000's key CHECK and 1789900000000's kind and expiry
  CHECKs exactly.

## Routes

**Coordinator** (`/api/tc`, `tc.full`, office from the gated `?office=`, strict bodies):

| Route | Effect | Refusals |
|---|---|---|
| `GET /cases/:caseId/plan-pages` | the office switch + up to 10 versions (state, sent, first/last viewed, views) | 404 case not in office |
| `POST /cases/:caseId/plan-pages/preview` `{expiryDays, consultVersion}` | `{html, content, previewHash}`: the same snapshot, drawn by the same renderer; photos as labelled boxes; writes nothing | 400 builder refusals, 409 `PLAN_PAGE_CONSULT_CHANGED` |
| `POST /cases/:caseId/plan-pages/send` `{recipient, expiryDays, consultVersion, previewHash, confirmRecipient?}` | one transaction (below) | 409 `PLAN_CHANGED_SINCE_PREVIEW`, 409 `RECIPIENT_CONFIRM_REQUIRED`, 409 `PLAN_PAGE_DISABLED`, 400 `PLAN_PAGE_NO_EMAIL`, 503 `PLAN_PAGE_EMAIL_UNAVAILABLE`, 409 `PLAN_PAGE_CONSULT_CHANGED`, 400 `PLAN_PAGE_NO_CONSULT` / `_BLOCK_UNUSABLE` / `_GALLERY_UNUSABLE` / `_UNPRICED_ITEM` / `_FINANCING_UNAVAILABLE`, 409 `PLAN_PAGE_EMAIL_OPTED_OUT`, 502 `PLAN_PAGE_EMAIL_FAILED` |
| `POST /cases/:caseId/plan-pages/:pageId/revoke` `{}` | the link stops now, its sessions are deleted; idempotent | 404 |

**What a send does, in one transaction** (holding the case row `FOR UPDATE`):
1. Build the snapshot; refuse if its hash is not the preview's.
2. Refuse an address that differs from the case's unless `confirmRecipient`.
3. Check consent.
4. Mint and register the links.
5. Supersede the older versions and sign out their sessions.
6. Insert the new version.
7. Move the case to **Presented** with `caseStatus.applyStatusChange`, only
   from `hygiene_review`, `diagnosed`, `pending_tc` or `pending_pt`. It is never
   moved backwards, and the move adds the existing `status_change` event.
8. Send the link email.

The success audit rows (CREATE, superseded, case moved) are written only
**after** the commit (fix round 1, item 1). `audit()` writes on its own
connection, so a row written inside the transaction would have survived its
rollback.

**If ACS refuses, everything rolls back:** no version, nothing superseded, no
move. Exactly one `tc_plan_page.send` `ERROR` row with prior state
`email_not_accepted` is written, and no success row.

**Edge:** if the commit itself failed after ACS accepted the email, the patient
would hold a link that answers the calm page, and the coordinator would see a
500.

**Office switch routes:** `GET/PUT /tc-plan-page-offices[/:office]` on both
doors (`/api/platform`, `/api/admin/office-settings`).

**Public** (`/api/webhooks/plan-page`, mounted beside the referral page, no
module guard, own rate limiter):
- `GET /p?t=` shows the code page or the plan.
- `POST /p/code`
- `POST /p/verify`
- `GET /p/img/:galleryId/:side?t=`
- `POST /p/signout`

## New vocabulary and its consumers (all grepped)

| Value | Kind | Consumers |
|---|---|---|
| `tc_plan_pages`, `tc_plan_page_codes`, `tc_plan_page_sessions` and their columns | tables | migration, `routes/tc/planPageStore.js` (column lists pinned to the migration by `planPageMigrations.test.js`), messaging `planPageEmailByToken` |
| `plan_page` | `public_link_index` kind | control migration CHECK, `publicLinkIndex.KINDS` / `EXPIRING_KINDS`, `planPageEmail.registerLinks`, the adapter's `linkKind`, `referralSecurePageMigration.test.js` (edited), `planPageMigrations.test.js` |
| `tc_plan_page_enabled` | office setting key | control migration CHECK, `officeSettingKeys.KIND` (`switch`), `config/tcPlanPage.js`, `officeSwitches.js`, `adminOfficeSettings.js` `TC_SWITCH_PATHS`, client `TcOfficeSwitchPath` + `api.get/setTcPlanPageOffices`, `TcPlanPagePanel` on `/platform` and `/admin/office-settings`, seed and parity tests (edited) |
| `/api/webhooks/plan-page/*` | public routes | `server.js` mount, `planPageEmail.PAGE_PATH` / `contract.PLAN_PAGE_PUBLIC_PATH`, cookie path |
| `/api/tc/cases/:caseId/plan-pages…` | coordinator routes | `routes/tc/index.js` (mounted at `/cases` before the case router, gate per route; `officeGateWiring` walks them and passes), client `getPlanPages` / `previewPlanPage` / `sendPlanPage` / `revokePlanPage` |
| `tc_plan_page`, `tc_plan_page.preview`, `tc_plan_page.superseded`, `tc_plan_page.unsubscribe_link`, `tc_plan.page_view` / `_code_prompt` / `_code_request` / `_verify` / `_image_view` / `_signout` / `_throttled` | audit resource types | `planPages.js`, `planPageWebhooks.js`, messaging index (`audit_log.resource_type` has no CHECK) |
| `system:plan-page`, `system:plan-page-viewer` | audit actors | `planPageAccess.js` |
| 11 `PLAN_PAGE_*` codes | error codes | `TC_PLAN_PAGE_ERROR_CODES` / `TC_PLAN_PAGE_ERROR` (keys pinned equal), `planPages.js` (constants only); the client shows the server's sentence |
| `plan_code_request` | email footer audience | `shared/tc/emailRender.ts`, `emailContent.renderPlanPageCode` |
| `planPageLive` (res.locals), `__Secure-carein-plan-page` cookie, `carein-plan-page-csrf` label | engine adapter values | `planPageAccess.js` only; a test pins that each differs from the referral adapter's |
| `savedVersion` | `useConsultAutosave` return field | `TcConsultBuilder` → `PlanPagePanel` |

## Security notes

- **Tokens, codes and sessions.** These are the shared engine's mechanics
  (SA-1), not a copy.
  - Token: SHA-256 only, and must be registered in the index (no legacy
    fallback).
  - Code: scrypt, 10 minutes. 1 a minute and 5 an hour. The fifth wrong try
    kills the code, and three kills in 24 hours lock the link for 24 hours.
  - Session: an opaque cookie, HttpOnly, Secure, SameSite=Lax, path
    `/api/webhooks/plan-page`, `Max-Age=7200`.
- **CSRF** on sign-out.
- **Dead links.** One calm page, byte for byte the same, covers every dead
  link: unknown, malformed, expired, revoked, superseded, locked, or the switch
  off. It contains no PHI and no office name.
- **Headers and CSP** on every response class: the engine's strict set.
  `default-src 'none'`, inline style, `img-src 'self'` and `frame-ancestors
  'none'`. No script, no external font, stylesheet or image. The only outbound
  links are `tel:` and an allowed video host.
- **Photos.**
  - Only the session's version, and only a gallery id in its own snapshot.
  - Re-checked at serve time: this office's, consent still on file, and not a
    smile simulation.
  - Audited before the bytes: `tc_plan.page_image_view`, resource = gallery id,
    `source_ref` = `plan_page:<id>`.
  - Sent with `Cache-Control: private, no-store`.
- **No patient identifier in any URL.** Only the random token and a gallery
  uuid.
- **Audit and logs.** Audit rows carry ids, slugs and office only. A verified
  viewer is `system:plan-page-viewer`, never the address. Log lines carry the
  office key only. Test A checks every audit row and every log line for the
  address, token, token hash, code, name, note and wording.
- **Coordinator preview** is audited as a READ. It is shown in
  `<iframe sandbox="" srcdoc>`: no scripts and no same-origin.

## Existing-test edits (each premise is "the exact list of office setting keys, link kinds or switches")

| File | Old | New |
|---|---|---|
| `backend/platform/officeSettingsAddressParity.test.js` K | 12 keys, `[11]` nurture-send | 13 keys, `[12]` `tc_plan_page_enabled` |
| `backend/platform/officeSettingsSeed.test.js` (closed vocabulary) | the newest literal is 1790000000000's; 12 keys | 1789900000000 = all but the 12th and 13th; 1790000000000 = all but the 13th; the newest = 1790100000000; 13 keys |
| `backend/test/referralSecurePageMigration.test.js` (control) | 1789900000000's kind list == `KINDS`; `EXPIRING_KINDS` == `[referral_link, referral_page]` | == `KINDS` minus `plan_page`, and the same for `EXPIRING_KINDS`; its key list also excludes the new key |
| `new-dashboard/tests/admin-office-settings.test.tsx` | 8 TC switch paths; 9 / 9 / 8 GETs | + `tc-plan-page-offices`; 10 / 10 / 9 |

No other existing test was changed. The referral page suites, the 11
characterization tests and the engine tests all pass unchanged.

## Tests added

**`backend/routes/tc/tcPlanPage.test.js`** — 22 tests, over HTTP, through the
assembled routers:
- send: snapshot, email, hashes, index, move to Presented, audit;
- the frozen snapshot;
- every refusal by name, with nothing written or sent;
- switch off, transport not set up, opted out;
- re-send supersedes;
- the move is forward only, across 8 statuses;
- ACS refusal rolls back, with an ERROR audit row;
- revoke: idempotent, case- and office-scoped;
- office isolation;
- preview == the stored snapshot == the renderer's output;
- the code: transactional bytes, 1 a minute, tries, kill, lock and its lapse,
  a malformed code, expiry;
- the page: every section and the order, the money, no presenter notes or
  title, a 2-hour cookie whatever the trust box says, views counted, session
  expiry;
- sign-out CSRF;
- session scope: family member at the same address, another office;
- neutral byte-identity;
- photos;
- headers on 200 / 303 / 403 / 422 / 429;
- no PHI in audit or logs;
- the link email's unsubscribe;
- adapter values;
- source pins: no OD, AI or SMS, no `SELECT *`, never marks an email
  transactional itself.

**Other new tests:**
- `backend/routes/tcPlanPageSwitch.test.js` (5): both doors, default off,
  env=false supreme, super_admin only.
- `backend/test/planPageMigrations.test.js` (7): tables, FKs, uniques, CHECKs
  vs contract, grants, down guards, numbering.
- `new-dashboard/tests/tc-plan-page.test.tsx` (16):
  - builder sections, money and refusals;
  - video hosts;
  - strict snapshot;
  - renderer escaping, order and boxes;
  - states;
  - panel: email prefilled and editable, 30-day default, Send waits for a
    preview, the preview frame's `srcdoc` **equals** `renderPlanPageDocument`
    of the snapshot with `sandbox=""`, changing the expiry clears it, send
    arguments, status / views / Revoke / Send again, switched off, waits for a
    saved consult, a refusal shown and no send claimed.

**Real Postgres 16** — a throwaway cluster, CI's role setup, `migrate.js up` +
`migrate-tenant.js up`, all migrations. Then `scripts/plan-page-verify-queries.js`
ran as **`carein_app`** through the real routers (fake ACS and media). It is
**not wired into CI**: that needs a `.github` change.
- **The flow:** send → case Presented → code → verify → two views (the
  one-statement `MARK_VIEW` CASE ran, count 2, first kept, last moved) → photo
  → re-send (v1 superseded, sessions gone) → revoke.
- **Every CHECK refused its bad value:**
  - expiry of 6 and of 91 days;
  - an upper-case address;
  - a token that is not a hash;
  - a duplicate version (23505);
  - a `[]` snapshot;
  - a revoke reason outside the list;
  - views without a first view;
  - a trusted session;
  - a 3-hour session;
  - an 11-minute code;
  - a sixth attempt;
  - a valley row on a roland case (FK 23503).
- **The app role** was refused DELETE of a version and UPDATE of `content` or
  `recipient_address` (42501).
- **A case delete cascaded** the versions away.
- **Control plane:** `plan_page` without an expiry was refused, an unknown kind
  was refused, and a non-boolean switch was refused.
- **Down and up:**
  - tenant `down` **refused** while a version existed; once empty, down dropped
    the tables and up restored them;
  - control `down` **refused** with the switch ON and again with a `plan_page`
    link issued;
  - on a fresh control database, down restored the old kind CHECK and up
    re-added `plan_page`.

The cluster ran as the local `postgres` user and was left for teardown.

**320 px check:** a headless Chrome screenshot of the renderer at 320 × 2600
showed every section readable, no horizontal scroll, the money grid aligned,
and the monthly figure as the largest text. The image is not committed.

## Gates (Node 22.23.5, pnpm 10.4.1 via corepack)

| Gate | Result |
|---|---|
| `backend: npm ci` | ok |
| `node --check server.js` | ok |
| `node --test` | **5796 tests · 5793 pass · 0 fail · 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards all green, **5796 · 5793 pass · 0 fail · 3 skipped** (1343 / 1588 / 1483 / 1382) |
| `new-dashboard: pnpm install --frozen-lockfile` | ok |
| `pnpm run check` | clean |
| `pnpm run test` | **269 files passed, 50 skipped (319) · 3989 passed, 288 skipped (4277)** |

The Node 22 deserialize flake did not occur. After the final commit (a
one-line copy fix in the renderer), the contract was regenerated with the
pinned toolchain, tsc was clean, and the plan page, referral page,
characterization, engine, contract-bundle and plan page vitest suites were
re-run green (82 and 16 tests). The whitespace check matched with and without
`--ignore-all-space` (6572 / 197 both).

## Open items (for CB-A and the PM)

1. **CB-A:**
   - acceptance and e-sign;
   - the "patient opened it" alert (`first_viewed_at` and `view_count` are
     ready);
   - pipeline and nurture sync on accept;
   - the human one-click chart-note button.
2. **Findings ("What we found") are not on the page.** They were not in the
   approved section list. Add them only on a ruling, because findings are
   free-text clinical wording.
3. **Office logo.** No office-wide logo exists; only print-template logos exist,
   per template type. The page shows the office name only.
4. **Link email gate.** It uses the referral transport's office gate, which
   requires the office's **own** sender **and** a reply-to. An office without a
   reply-to gets 503 `PLAN_PAGE_EMAIL_UNAVAILABLE`.
5. **Env fallback.** The switch is a `switch`-kind office switch, so
   `TC_PLAN_PAGE_ENABLED_<OFFICE>=true` turns it on for tenant `carein` only as
   a fallback (as the secure referral page does). The default is off.
6. **The transactional constant's name** (`TRANSACTIONAL_REFERRAL_PAGE_CODE`)
   now also marks the plan code. Renaming it is a separate tidy-up, because the
   PIN test names it.
7. **Not wired into CI:** `scripts/plan-page-verify-queries.js`. Wiring it
   needs a `build-test.yml` step.
8. **The send gathers the case inside its transaction.**
   `caseStore.loadCaseAggregate` runs its six reads with `Promise.all` on one
   client, so pg prints a deprecation warning. This is the existing pattern
   (the phase save does the same).
9. **CLAUDE.md is not updated** (out of bounds for this slice): its mount table
   should gain `/api/webhooks/plan-page`. The commits for the tables before the
   page code are not individually runnable: `planPageMigrations.test.js`
   requires the store, which arrives two commits later. The branch tip is green.
10. **A double send is not deduplicated.** Two coordinators sending at once are
    serialized by the case lock. The second still emails and supersedes the
    first.

## Staging walk for Beau (Roland, Stedi Test 2 = 12827)

Nothing here writes to Open Dental.

1. **Switch on.** In the Developer Console (or Admin → Office settings), find
   **TC patient plan page** and turn **Roland** on.
2. **Build the consult.** Open the TC case for **Stedi Test 2 (12827)**. On the
   case, set the email to an address **you** can read. Open **Consult
   builder**. Pick a case type, write a personal note, check that the plan has
   prices on every line, and tick a monthly option. Wait for **Saved**.
3. **Preview.** Scroll to **Send to patient**. Your address is in the email box
   and the estimate is valid for **30 days**. Press **Preview what the patient
   sees**: a phone-sized preview appears. Your presenter notes are not in it.
4. **Send.** Press **Send to patient**. A green line says it was sent. If the
   case was before Presented, it says so. Version 1 shows **Link works**,
   Views **0**.
5. **Open it on your phone.** Open the email ("Your treatment plan from …"),
   tap **View your plan securely**, then tap **Email me a code**. A second email
   brings a 6-digit code. Enter it.
6. **Check each section.** You should see:
   - the note;
   - Welcome;
   - About your treatment;
   - Your plan, with fee, insurance estimate and your portion;
   - Your investment, with "about $…/month" big and the total below;
   - If we wait;
   - Patients like you (photos);
   - Next steps;
   - "valid until" and the office phone.

   Back on the builder, refresh: **Views 1** and a first-viewed time.
7. **Revoke.** Press **Revoke**, then reload the page on your phone. It says
   **"This link is no longer active … please call the office"**, with nothing
   about you on it. **Send again** makes Version 2 with a fresh link.

## Fix round 1

### Commits

| Commit | Items |
|---|---|
| `d749f154` Audit plan sends honestly; refuse drift, unconfirmed recipients and bad video links | 1, 2, 3, 4, 5 (server, shared contract, `contract.gen.cjs` regenerated with the pinned toolchain) |
| `92c07040` Confirm an edited recipient and re-preview on drift in the plan panel | 3, 5 (client); 2 (vitest) |
| `6ee9231a` Pin the secure-page webhook mounts and fix a migration test comment | 7, 8 |
| this report update | — |

Item 6: the email call stays inside the transaction, not restructured.

### What changed

- **1 — audit honesty.** The success rows moved after the commit. The test
  (`E`) runs a real-transaction simulation in which `audit_log` is NOT rolled
  back:
  - a refused send leaves zero success rows and exactly one `ERROR` row;
  - a successful send leaves the same rows as before.
- **2 — video URL at render.** `PlanVideo.url` carries the `videoUrlProblem`
  allow-list, so a stored `javascript:` url fails to parse, and the page
  answers 503 like any unparseable snapshot. The renderer re-checks before it
  emits an href. Tested on the server (`L`, a stored row) and in vitest
  (schema refusal, and the renderer handed the cast content).
- **3 — edited recipient.** A trimmed, case-insensitive difference from the
  case's email needs `confirmRecipient: true`.
  - Without it: 409 `RECIPIENT_CONFIRM_REQUIRED`, nothing sent, and no address
    in the body.
  - With it: the send goes, and the CREATE row's prior_state is
    `recipient_edited`.
  - No address is written to the audit.
  - UI: a confirm step reading "The link and its code will go to <typed>, not
    to the address on file", with Send / Cancel.
- **4 — audited refusals.** Every coordinator refusal writes exactly one
  `CREATE tc_plan_page.send` row:
  - the case id and office;
  - `UNAUTHORIZED` for disabled and opted out, `ERROR` otherwise;
  - prior_state = the code lowercased without `PLAN_PAGE_`, or
    `email_not_accepted` / `link_not_registered`.

  Test `Q` covers disabled, no email, email unavailable, consult changed,
  changed since preview, recipient confirm, a builder refusal (unpriced item),
  opted out and no consult. It also pins that every code's slug fits the
  prior_state CHECK.
- **5 — preview/send drift.** The preview returns `previewHash`: the sha256 of
  the canonical JSON of the content, without `expiresAt`, so the clock does not
  move it. The send requires `previewHash` (64 hex). A mismatch gives 409
  `PLAN_CHANGED_SINCE_PREVIEW`, nothing is sent, and it is audited. The panel
  drops the preview and says "The plan changed after your preview. Preview it
  again, then send." It does the same for `PLAN_PAGE_CONSULT_CHANGED`.
  `consultVersion` is kept.
- **7.** `moduleGateWiring.test.js` gained one new test for
  `/api/webhooks/referral-page` and `/api/webhooks/plan-page`: no guard, mounted
  before `/api/webhooks`, and the `/webhooks` exemption still on both gates. No
  existing assertion changed.
- **8.** Comment only: it now names `test/planPageMigrations.test.js`.

### New vocabulary (RED)

| Value | Kind | Consumers |
|---|---|---|
| `RECIPIENT_CONFIRM_REQUIRED`, `PLAN_CHANGED_SINCE_PREVIEW` | error codes | `TC_PLAN_PAGE_ERROR_CODES` / `TC_PLAN_PAGE_ERROR`, `planPages.js`, `PlanPagePanel.tsx` (switches on both) |
| `tc_plan_page.send` | audit resource type (no CHECK on the column) | `planPages.js` `auditRefusal` only |
| `disabled`, `no_email`, `email_unavailable`, `email_opted_out`, `consult_changed`, `no_consult`, `block_unusable`, `gallery_unusable`, `unpriced_item`, `financing_unavailable`, `recipient_confirm_required`, `plan_changed_since_preview`, `email_not_accepted`, `link_not_registered`, `recipient_edited` | audit prior_state slugs | `planPageRefusalSlug` and `planPages.js`; all fit the CHECK (tested) |
| `previewHash` (required), `confirmRecipient` (optional) | send request fields | `TcPlanPageSendRequest`, `planPages.js`, client `sendPlanPage` / `PlanPagePanel`, `planPageTestUtils.sendPlan` |
| `previewHash` | preview response field | `planPages.js`, client `previewPlanPage`, `PlanPagePanel` |
| `planPageContentHash`, `planPageRecipientEdited`, `planPageRefusalSlug` | shared functions | `planPages.js`, `PlanPagePanel.tsx`, tests |

### Existing-test edits in this round

- **`tc-plan-page.test.tsx`** ("sends the corrected address…"):
  - The expected `send` arguments gained `previewHash`.
  - The fake api's preview now returns a `previewHash`.
  - The premise is item 5's required field.
- **`tcPlanPage.test.js` `E`** (rewritten to the honest-audit expectations).
- **`tcPlanPage.test.js` `O`** (the body adds `previewHash`).
  - Both are this slice's own unmerged tests.
  - `planPageTestUtils.sendPlan` now previews first and carries the hash.
  - `NO_PREVIEW_HASH` is used when the preview itself is refused.
- **Referral page, `services/secureAccess/*`, messaging adapters:** untouched.
  - Their tests pass unchanged.

### A new trade-off to know

Success rows are written after the commit. If that audit write fails, the
send has happened (email accepted, version stored), but the coordinator sees a
500 `AUDIT_FAILED`. It fails loud rather than quietly unaudited. The status
panel shows the version on reload.

### Gates (fix round 1, on the merge tree)

`git fetch origin && git merge --no-edit origin/develop`: already up to date.
The branch contains origin/develop `e6b579a`.

Backend (`npm ci`):
- `node --check server.js`: ok.
- `node --test`: 5802 tests, 5799 pass, 0 fail, 3 skipped.
- `node scripts/shard-runner.mjs`: 4 shards all green.
  - 1343 / 1588 / 1489 / 1382 tests.
  - 0 fail, 3 skipped.

new-dashboard (`pnpm install --frozen-lockfile`):
- `pnpm run check`: clean.
- `pnpm run test`:
  - files: 269 passed, 50 skipped;
  - tests: 3993 passed, 288 skipped.
- The contract bundle test passes after the regeneration.

No known flake fired, so no isolation re-runs were needed.

