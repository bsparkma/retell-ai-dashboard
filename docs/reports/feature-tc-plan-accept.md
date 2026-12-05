# CB-A — "Accept this plan" on the patient plan page (`feature/tc-plan-accept`)

Cut from `origin/develop` 3bf463f7 (CB-P1, PR #405). **RED lane**: a patient
action on an internet-facing page that moves a case, two migrations, new shared
vocabulary, edits to existing tests' exact lists, and a chart-note path that
ends in an Open Dental write (through the existing human-approved route).
Committed locally in stages; **not pushed, no PR**.

A patient on a live plan page, verified with the emailed code for that exact
version, reads the office's financial consent, ticks "I accept this treatment
plan and estimate", types their full name and, optionally, picks times that
suit them and leaves a short note. CareIN records it once and for good, moves
the case to Accepted, puts "Schedule this patient" on the case and tells the TC
team. The TC can file a ready-made chart note through the existing "Log to
chart" dialog and print the accepted plan.

**Nothing writes to Open Dental on its own.** No new Open Dental write path was
made, and none was changed.

## What was built

### 1. Accept on the patient page

- `POST /api/webhooks/plan-page/p/accept` uses the shared engine and the CB-P1
  adapter, like the other routes.
  - It needs a session for **this exact version**. Without one it redirects to
    the code page.
  - It needs the session's CSRF value. Without it the answer is 403 "This page
    has expired".
  - The form is **strict** (`TcPlanAcceptForm`): `t`, `csrf`, `consent` (the
    hash of the wording shown), `agree=yes`, `name` (2–120 characters, plain
    text), `times` (any of `mornings`, `afternoons`, `early_week`,
    `late_week`) and `note` (up to 300 characters, plain text). Any other field
    is refused.
  - A bad form gets 422. The page is drawn again with one plain sentence and
    what they typed (escaped).
  - If the consent wording changed since the page was drawn, the answer is 409
    with the new wording to read.
- **The section** is drawn after the plan and before sign-out, in the
  renderer's existing trusted `after` slot. Its `<style>` block is scoped
  (`.accept …`), so CB-P1's stylesheet bytes do not change. The CSP is
  unchanged; it already allows inline style and self form actions.
- **When it is shown.** Only while the office's `tc_plan_accept_enabled` is ON:
  - with **approved** consent wording, the form;
  - once this version was accepted, the calm "Thank you … the office will call
    you to schedule".
  - Otherwise nothing. With the switch OFF, or without approved wording, the
    page is **byte for byte CB-P1's**. This is pinned by test B, which compares
    against `renderPlanPageDocument` with CB-P1's own sign-out form.
- **One acceptance per version, immutable to the app.** `page_id` is UNIQUE,
  and the app role has only SELECT and INSERT (no UPDATE, no DELETE grant). A
  second submit answers "already accepted" (303 to the thank-you) and writes
  nothing new. *Corrected in fix round 1:* the first build also let a **case
  delete cascade** the acceptance away (both foreign keys were ON DELETE
  CASCADE, and `DELETE /api/tc/cases/:id` is open to tc.full). Both keys are
  now ON DELETE RESTRICT and the route answers 409 `CASE_HAS_ACCEPTED_PLAN`.
  The database owner can still delete rows outside the app; "nothing may
  delete it" was never true of the owner.
- **Dead links.** A revoked, expired or superseded version, a locked link, or
  the page switch off all get the CB-P1 neutral page, byte for byte. This is
  checked both at resolve time and again inside the transaction.
- **What is stored:**
  - the version, the typed name, `accepted_at`;
  - a device **label** ("iPhone · Safari");
  - a SHA-256 of the user-agent, and a SHA-256 of the IP salted with the page
    id. Never the raw values;
  - the preferred times and the note;
  - the consent **text, version and hash shown**. They are copied, because the
    office may edit its wording later;
  - the case status found, whether the case moved, and the follow-up id.
- **The accepted snapshot** is not copied. It is the version row's own frozen
  `content`, referenced by `page_id`. CB-P1's grants already stop the app role
  from updating it.

### 2. The case moves through the existing transition

In the accept transaction, holding the case row `FOR UPDATE`:
`caseStatus.applyStatusChange(… 'accepted' …)` runs, the same function the TC's
status route uses. It writes its own `status_change` event, and its
`stopForTerminalCase` stops running nurture in the same transaction (test H
shows an active enrollment becoming `stopped` / `case_terminal`).

### 3. Alerts to the team (inside CareIN)

- **(a) "A patient accepted their treatment plan"** and **(c) "A patient opened
  their treatment plan"**:
  - The server feed is `GET /api/tc/plan-accept/activity?office=`. It returns
    the first verified view of each version (`first_viewed_at`, which CB-P1
    sets once) and each acceptance, from the last 24 hours. It carries ids and
    times only.
  - The client hook is `usePlanPageWatch`, mounted app-wide in the layout for
    `tc.full` holders (the TC role and admins), like Checkout. The first answer
    per office only records what happened. After that, each new
    `(pageId, kind)` is announced **once**, with an in-app toast (Open goes to
    the case) and a desktop pop-up through the existing `raiseDesktopAlert`.
  - A view is never repeated per view. A new version gets its own first-view
    alert.
- **(b) "Schedule this patient"** is a `tc_followups` row (the existing
  follow-up / next-touch queue):
  - kind `followup`, channel `phone_call`, source `auto`, due today (office
    time);
  - owner = the case's assigned TC;
  - talking point "Schedule this patient: they accepted their treatment plan
    online (plan version N). Preferred times: …. Patient's note: …".

### 4. Chart-note buttons (review-then-send)

- On the plan panel, each version offers **"Chart note: plan sent"**. An
  accepted version also offers **"Chart note: plan accepted"**. "Viewed" is
  never offered.
- The button calls `POST /api/tc/cases/:caseId/plan-pages/:pageId/chart-item
  {event}`. It makes, once per `(page, event)`, an ordinary **`note_added`
  case event by the TC who pressed**, with the ready-made wording
  (`planChartNoteText`). It is recorded in `tc_plan_page_chart_items`, so a
  second press opens the same item. **It touches no Open Dental code.**
- The panel then opens the **existing `LogToChartDialog`** on that item. The
  TC reads the text, may edit it, and only **Confirm** writes. The write goes
  through the unchanged AT-2 route (`routes/tc/activityChart.js`):
  - its own `OPENDENTAL_WRITE_DISABLED` check;
  - the office's "CareIN TC" DefNum (492 / 453, proven against that office's
    list);
  - the case's office and PatNum;
  - the read-back;
  - its once-per-item `tc_chart_writes` record.
- Test C drives this end to end with a fake Open Dental client. Making the item
  posts nothing. Confirm posts exactly one commlog: office roland, PatNum
  12827, CommType 492. A second Confirm gets `ALREADY_ON_CHART`. The status
  then shows the item "on the chart".
- **No OD write path was touched or added.** Reuse was possible without one,
  because a note by a person is already chartable under AT-2's rules.

### 5. The accepted-plan record (the v1 "PDF")

- `GET /api/tc/cases/:caseId/plan-pages/:pageId/record` returns a whole
  `text/html` document (`renderPlanAcceptRecordDocument`). It contains:
  - the frozen snapshot, drawn by the page's own renderer (photos as labelled
    boxes);
  - then the acceptance: version, sent, accepted, the typed name, the device,
    the preferred times, the note, and the consent wording shown with its
    version and fingerprint.
- Its own strict CSP is set both as a header and as a `<meta>` (no script, no
  images, no form actions), with `no-store`.
- It is audited as READ `tc_plan_page.acceptance`. Before an acceptance it
  answers 404 `PLAN_ACCEPT_NOT_ACCEPTED`.
- The panel fetches it with the usual auth and opens it in a new tab as an
  object URL (with a fallback link). The browser's Print / Save as PDF is the
  PDF.
- **No new dependency, no puppeteer. A server-generated PDF is a follow-up.**

### 6. Consent wording: a placeholder until approved

- **Storage choice: an office-level table with an approval, NOT a CB-T block
  kind.**
  - The CB-T library's blocks are consult *sections*: a closed kind list with
    per-consult limits, case types, templates, the builder's picker and a DB
    CHECK.
  - A fifth kind would have reached into every one of those, and into the
    builder and its tests.
  - So consent wording has its own one-row-per-office table
    (`tc_plan_accept_consent`), which reuses the library's **rules**: the
    shared `plainTextProblem`, a version the editor saves against, and an
    approval that names the exact content hash it approved.
- **Seeded: nothing.** The editor starts from `PLAN_ACCEPT_DRAFT_CONSENT`,
  which begins with `[DRAFT - NOT APPROVED]`. The server refuses to approve any
  wording carrying that marker (`PLAN_ACCEPT_CONSENT_DRAFT`).
- **Routes:**
  - `GET /api/tc/plan-accept/consent?office=` (tc.full reads);
  - `PUT` `{text, baseVersion}`;
  - `POST /consent/approve` `{version, contentHash}`.
  - Writes need `tc.consult_content` (admin + office), the same gate as the
    content library.
  - A save clears any approval. If the hash or version differs from what is
    stored, the answer is 409.
- **UI:** a "Financial consent for online acceptance" card under Settings →
  Consult content.
- **The switch** `tc_plan_accept_enabled` is a per-office `switch`, default
  OFF. It is wired exactly as `tc_plan_page_enabled`: the factory, both console
  doors (`/api/platform/tc-plan-accept-offices`,
  `/api/admin/office-settings/tc-plan-accept-offices`), and the panels on
  `/platform` and Admin → Office settings. Env fallback is
  `TC_PLAN_ACCEPT_ENABLED_<OFFICE>`, which counts only for tenant carein, and
  `=false` always wins.

## Decisions made (for Beau to confirm)

1. **PHI in alerts.**
   - Desktop pop-ups use fixed words only: title "CareIN", body "A patient
     opened their treatment plan" or "A patient accepted their treatment plan"
     (plus the office name when more than one is in scope). No name and no id;
     the pop-up key is hashed by the existing module.
   - This follows the Checkout desktop alerts (CO-8), which never name a
     patient on the desktop.
   - The in-app toast also says "A patient …", with Open going to the case.
     Checkout's in-app banner names the patient; this one does not, to keep
     the feed PHI-free.
2. **Status moves** (revised in fix round 1 — PM interim, awaiting Beau).
   - Forward only, from `PLAN_ACCEPT_MOVES_FROM`: `hygiene_review, diagnosed,
     pending_tc, pending_pt, presented, considering, nurture`.
   - **Not** from `financing_pending`: recorded, status kept
     (`case_kept:financing_pending`), follow-up "Patient accepted online —
     financing still pending".
   - Never from a terminal status (`accepted, partially_accepted, scheduled,
     started, completed`) or `lost`. There the acceptance is still recorded
     with `case_moved = false`, and the audit row says `case_kept:<status>`.
     The panel says "already …, so it was not moved".
3. **Consent storage:** its own table, not a CB-T block kind (see §6).
4. *(Superseded by the fix-round PM ruling (b) below.)* **The follow-up is created even when the case was not moved** (for example,
   already `scheduled`). Its wording still says "Schedule this patient"; the
   TC can skip it.
5. **IP hash** is SHA-256 of `pageId:ip`. It is salted per page, but an IPv4
   space is small, so treat it as "not stored in clear", not "irreversible".
   A keyed HMAC would need a new secret, which is out of bounds here.
6. **Alert preferences.** The plan alerts do **not** have their own entry in
   the notification preferences (`TcNotificationEvent` is unchanged). They are
   always "banner"; desktop pop-ups only when desktop alerts are on in that
   browser.

## New vocabulary and its consumers (all grepped)

| Value | Kind | Consumers |
|---|---|---|
| `tc_plan_accept_enabled` | office setting key | control 1790200000000 CHECK, `officeSettingKeys.KIND` (`switch`), `config/tcPlanAccept.js`, `officeSwitches.js`, `adminOfficeSettings.js` `TC_SWITCH_PATHS`, `platform.js` doc, client `TcOfficeSwitchPath` + `api.get/setTcPlanAcceptOffices`, `TcPlanAcceptPanel` on both pages, the four exact-list tests below, `tcPlanAcceptSwitch.test.js`, `planAcceptMigrations.test.js` |
| `/tc-plan-accept-offices[/:office]` | switch routes (both doors) | as above; `admin-office-settings.test.tsx` |
| `tc_plan_accept_consent`, `tc_plan_page_acceptances`, `tc_plan_page_chart_items` and their columns | tables | tenant 1797100000000, `routes/tc/planAcceptStore.js` (column lists pinned to the migration by `planAcceptMigrations.test.js`) |
| `mornings`, `afternoons`, `early_week`, `late_week` | preferred times (`PLAN_ACCEPT_TIMES`) | migration CHECK (pinned equal), `TcPlanAcceptForm`, the section, the record, the follow-up text, the panel labels |
| `sent`, `accepted` | chart events (`PLAN_CHART_EVENTS`) | migration CHECK (pinned equal), the chart-item route, the panel |
| `viewed`, `accepted` | activity kinds | `TcPlanActivity`, the activity route, `usePlanPageWatch` |
| `POST /api/webhooks/plan-page/p/accept` | public route | `planPageWebhooks.js` (under the CB-P1 mount; no new mount), the section's form action |
| `GET …/plan-pages/:pageId/record`, `POST …/plan-pages/:pageId/chart-item` | coordinator routes | `planPages.js` (requireOffice each; `officeGateWiring` walks them), client `openPlanAcceptRecord`, `makePlanChartItem` |
| `/api/tc/plan-accept/{activity,consent,consent/approve}` | coordinator routes | `routes/tc/index.js` mount (tc.full), `planAccept.js`, client `getPlanActivity`, `get/save/approvePlanAcceptConsent` |
| `TcPlanPageStatus.accept`, `TcPlanPageVersion` (`acceptance`, `chartItems`) | status shape | `planPages.js statusOf`, `PlanPagePanel` (reads them with `?? null`, so older fixtures without them still render) |
| `PLAN_ACCEPT_CONSENT_CONFLICT / _INVALID / _DRAFT / _CHANGED`, `PLAN_ACCEPT_NOT_ACCEPTED`, `PLAN_PAGE_SNAPSHOT_UNREADABLE` | error codes | `TC_PLAN_ACCEPT_ERROR_CODES` (the first five), `planAccept.js`, `planPages.js`; the client shows the server's sentence. `PLAN_PAGE_SNAPSHOT_UNREADABLE` (503, record route only) is not in a list |
| `tc_plan.page_accept`, `tc_plan_page.acceptance`, `tc_plan_page.activity`, `tc_plan_page.chart_item`, `tc_plan_accept_consent`, `tc_plan_accept_consent.approve` | audit resource types (no CHECK on the column) | the routes above |
| `case_moved`, `case_kept:<status>`, `already_accepted`, `no_session`, `csrf_mismatch`, `accept_unavailable`, `form_invalid`, `consent_changed`, `page_not_live`, `plan_sent`, `plan_accepted`, `plan_accept_consent_*`, `plan_accept_not_accepted`, `approved`, `unapproved` | audit prior_state slugs | all fit the CHECK (test A checks every row written) |
| `plan:<pageId>:<kind>` | desktop alert key | `usePlanPageWatch` |
| `TC_PLAN_ACCEPT_ENABLED_<OFFICE>` | env fallback | `config/tcPlanAccept.js` |

`CaseStatus`, `CaseEventType`, `TcNotificationEvent`, `public_link_index`
kinds, CommType DefNums, office keys and module names are **unchanged**.

## Existing-test edits (each premise is "the exact list of office setting keys / switch paths")

| File | Old | New |
|---|---|---|
| `backend/test/planPageMigrations.test.js` (control) | 1790100000000's key CHECK == `OFFICE_SETTING_KEYS` | == `OFFICE_SETTING_KEYS` minus `tc_plan_accept_enabled` (1790200000000 is now the newest) |
| `backend/platform/officeSettingsAddressParity.test.js` K | 13 keys, `[12]` plan page | 14 keys, `[13]` `tc_plan_accept_enabled` |
| `backend/platform/officeSettingsSeed.test.js` (closed vocabulary) | added-after-MT-2a = 3 keys; 1789900000000 / 1790000000000 literals exclude 2 / 1; newest = 1790100000000; 13 keys | added-after = 4; each earlier literal also excludes the accept key; 1790100000000 = all but it; newest = 1790200000000; 14 keys |
| `backend/test/referralSecurePageMigration.test.js` (control) | key list excludes nurture-send and plan-page | also excludes `tc_plan_accept_enabled` |
| `new-dashboard/tests/admin-office-settings.test.tsx` | 8 TC switch paths and prefixes; 10 / 10 / 9 GETs | + `tc-plan-accept-offices` / `tc-plan-accept`; 11 / 11 / 10 |

No other existing test was changed. The CB-P1 plan page suites, the referral
page, the engine, the AT-2 Log-to-chart suite and the nurture suites pass
unchanged.

**Two dashboard modules read their new api functions lazily.**
`PlanAcceptConsentCard` and the panel's two new calls do this, because several
existing suites mock `@/features/tc/api` with a closed factory. Reading the
binding at import time made those suites fail to load, so the code was changed
rather than the tests.

## Tests added

- **`backend/routes/tc/tcPlanAccept.test.js`** (15 top-level tests, 18 with
  subtests), over HTTP through the assembled routers:
  - B, byte-identity: switch off, and switch on but wording unapproved, saved
    or edited after approval;
  - H, the happy path: the row, the case moved by the transition and its
    event, nurture stopped, the follow-up, the thank-you, the feed, the status,
    and audit rows **after** the COMMIT in the statement log;
  - I, idempotent;
  - R, refusals: no session, CSRF missing or wrong, revoked, superseded, a
    wrong-version session, expired, the switch off after the page opened,
    no-tick / short name / unknown time / extra field / long note /
    `<script>`, and consent changed;
  - T, terminal and lost statuses are not moved;
  - A, no typed name, note or wording in any audit row or log line; every
    prior_state fits the CHECK;
  - V, one first-view event per version, the 24-hour window, office isolation;
  - C, the chart-note item, then the existing Log-to-chart preview and write
    (fake Open Dental);
  - P, the record;
  - K, consent: the draft is unapprovable; version, hash and plain text are
    checked; role gating;
  - Z, source pins.
- **`backend/test/planAcceptMigrations.test.js`** (7): tables, FKs, the
  unique version, CHECKs equal to the contract, grants (no UPDATE or DELETE on
  acceptances), down guards, numbering.
- **`backend/routes/tcPlanAcceptSwitch.test.js`** (5): both doors, default
  off, env=false supreme, super_admin only, audited. Derived from the plan page
  switch test.
- **`new-dashboard/tests/tc-plan-accept.test.tsx`** (19):
  - the section and record escaping, CSP and fields;
  - the strict form;
  - the device label;
  - the panel: accepted state, a case left alone, chart buttons opening the
    **existing** dialog with nothing written until Confirm then a reload, "on
    the chart", the record in a new tab;
  - the alert watch: the first answer records, each new event is announced
    once with fixed words and keys, a failing or off office raises nothing;
  - the consent card.
- **`backend/scripts/plan-accept-verify-queries.js`** runs against real
  Postgres 16. It is **not wired into CI**, because that needs a `.github`
  change. It ran on a throwaway cluster with CI's role setup, after
  `migrate.js up` and `migrate-tenant.js up`, as **`carein_app`** through the
  real routers:
  - approve wording → send → code → accept → idempotent re-accept → feed →
    chart item (same id twice) → status → record;
  - then the refusals:
    - a second acceptance of a version (23505);
    - a 1-letter name, an unknown time, a 301-character note, a non-hash, a
      non-slug status (23514);
    - an unknown page (23503);
    - UPDATE or DELETE of an acceptance, DELETE of consent or a chart item
      (42501);
    - an approval without a hash, a `viewed` chart item (23514);
  - then the guards: tenant down with an acceptance (23001), control down with
    the switch ON (P0001).
  - Also on that cluster:
    - `migrate-tenant.js down` was **refused** while an acceptance existed;
    - once the rows were cleared, down dropped the three tables (the CB-P1
      tables stayed) and up restored them;
    - `migrate.js down` restored 1790100000000's key CHECK, and up re-added the
      key.
  - The cluster is left for teardown (`/tmp/cba-pg2`, port 55433).

## Gates (Node 22.23.5, pnpm 10.4.1 via corepack), on the merge tree

`git fetch origin develop:refs/remotes/origin/develop && git merge --no-edit
origin/develop`: already up to date (develop is still 3bf463f7).

Backend (`npm ci`):

| Gate | Result |
|---|---|
| `node --check server.js` | ok |
| `node --test` | **5833 tests · 5830 pass · 0 fail · 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards all green: **5833 tests · 5830 pass · 0 fail · 3 skipped** (1406 / 1416 / 1478 / 1533) |

new-dashboard (`pnpm install --frozen-lockfile`):

| Gate | Result |
|---|---|
| `pnpm run check` | clean |
| `pnpm run test` | files: **270 passed, 50 skipped (320)**; tests: **4012 passed, 288 skipped (4300)** |

The contract was regenerated with the pinned command in CLAUDE.md §5, and the
bundle test passes.
No known flake fired (no Node 22 deserialize error, no vitest timeout), so no
isolation re-runs were needed.

## Open questions for Beau

1. **The consent wording itself.** Nothing is approved; the draft is a
   placeholder. Your approved text has to go into Settings → Consult content →
   Financial consent (office manager or admin), office by office. Should Roland
   and Riley share one wording? Today it is one per office.
2.–4. **Status moves and the follow-up** — answered for now by the PM's
   interim rulings in Fix round 1 below; Beau may revise them.
5. **Alert preferences.** Do you want "plan opened" and "plan accepted" as
   their own rows in Notifications (silent / banner / sound)? That needs a
   tenant CHECK change on `tc_notification_prefs`. Is "opened" too noisy to
   alert at all?
6. **The record.** Is Print to PDF enough for v1, or do you want a stored
   server PDF? That is a follow-up: a renderer, and deciding where the file
   lives.
7. **The typed name in the chart note** — removed for now (PM interim ruling,
   Fix round 1). Beau may ask for it back.
8. **CLAUDE.md** is not updated (out of bounds). Its mount table does not list
   the public plan page; `/api/tc/plan-accept` is under `/api/tc` and needs no
   row.

## Staging walk for Beau (Roland, Stedi Test 2 = 12827)

Only the last step writes to Open Dental, and only to the test patient.

1. **Turn it on.**
   - In Admin → Office settings, turn **TC patient plan page** and **TC plan
     acceptance (patient page)** on for **Roland**.
   - In TC Settings → Consult content, scroll to **Financial consent for online
     acceptance**. It says "Draft placeholder — not approved".
   - Replace the text with test wording, press **Save wording**, then
     **Approve this wording**. It should say "Approved by …".
2. **Send and open.** On the case for **Stedi Test 2 (12827)**, send the plan
   to an address you can read (as in the CB-P1 walk). Open it on your phone
   with the code. Under the plan you see **Accept this plan**, with your
   wording, the tick box, the name box and the four time choices. Within a
   minute the dashboard shows "A patient opened their treatment plan" (and a
   desktop pop-up, if desktop alerts are on).
3. **Accept.** Tick the box, type a name, pick "Mornings", and press
   **Accept this plan**. The page now says **Thank you … The office will call
   you to schedule**.
   - The dashboard alerts "A patient accepted their treatment plan".
   - The case is **Accepted**.
   - Follow-ups shows "Schedule this patient … Preferred times: Mornings".
   - In the builder's **Sent** list, version 1 shows the green "Accepted
     online" box.
4. **Record.** Press **Accepted plan record**. A new tab shows the plan, your
   wording, the name, the time and the device. Print → Save as PDF works.
5. **Chart note (writes to OD: test patient only).** Press **Chart note: plan
   accepted**. The usual **Log to chart** dialog opens with the note. Nothing
   is written until you press **Confirm**. After Confirm, the button reads "on
   the chart", and Stedi Test 2's chart in Open Dental has one "CareIN TC"
   commlog.
6. **Off means off.** Turn **TC plan acceptance** off for Roland and reload the
   phone page. The accept section is gone, and the page is exactly the CB-P1
   page.

## Fix round 1

### Commits

| Commit | Items |
|---|---|
| `b867154e` Keep a patient's acceptance when its case is deleted: RESTRICT keys and a 409 | F1 (migration, case-delete route, migration test, real-PG script) |
| `1a226f43` Harden acceptance: re-check consent in the transaction, refuse disguised drafts, gate the feed, deny framing | F2, F3 (server), F4, F5, the PM rulings, and the tests for F1–F5 and the rulings, `contract.gen.cjs` regenerated |
| `8904c1fb` Gate the plan alerts and chart-note buttons on the accept switch in the dashboard | F3 (client), F5 (stale CB-P1 fixture) |
| this report update | — |

### What changed

- **F1 (blocking). An acceptance can no longer be destroyed by deleting its
  case.**
  - `tc_plan_page_acceptances_page_fk` and `_case_fk` are now **ON DELETE
    RESTRICT**. Migration 1797100000000 was edited in place: it is this
    slice's own, unmerged and never deployed.
  - `DELETE /api/tc/cases/:caseId` checks for an acceptance **first** and
    answers 409 `CASE_HAS_ACCEPTED_PLAN`: "The patient accepted a treatment
    plan on this case online, so it cannot be deleted. Mark the case lost or
    closed instead."
  - It also maps a 23503 on **either** acceptance constraint to the same code,
    exactly as `CASE_HAS_REFERRALS` maps `tc_referrals_case_fk`.
  - On real Postgres the case delete fails on `tc_plan_page_acceptances_case_fk`.
  - The CB-P1 page→case cascade is now blocked for an accepted page, as
    intended.
  - **Consumers of the new code** (grepped as `CASE_HAS_REFERRALS` is):
    neither code is in any client union, chip map or `tcErrorMessage` branch.
    The client shows the server's sentence, so there was nothing to add.
- **F2. The draft guard is no longer a substring check.**
  `planAcceptConsentIsDraft` folds case, whitespace, dashes (‐ – — − and
  others), apostrophes and the spacing around dashes. It refuses wording that
  carries the marker **or** the placeholder's own instruction sentence
  ("Replace this text with your office's own approved financial consent").
  Tested:
  - the en-dash marker;
  - an em dash with no spaces;
  - the marker deleted with the body kept;
  - the body re-spaced with a curly apostrophe;
  - a lower-cased marker at the end;
  - real wording, and "This draft was approved…", are not flagged.
- **F3. Everything about "Accept this plan" is gated on
  `tc_plan_accept_enabled`.**
  - `GET /api/tc/plan-accept/activity` answers `{enabled: false, events: []}`
    unless the plan page **and** accept switches are on, for both opened and
    accepted.
  - It writes its READ audit row **only when it returns at least one event**.
  - The client watch reads each office once per scope (like
    `useReferralsOn`) and polls only offices that answered enabled. With none,
    no interval runs: no polling, toast or pop-up.
  - The panel draws no chart-note button while the switch is off.
  - The ids-only response is unchanged.
  - Pinned by server test `F3` and the vitest cases "(F3) accept OFF: one read,
    then NO polling…" and "(F3) … no chart-note button".
  - Disclosed: that one-shot read per scope is a request CB-P1 did not make.
    It audits nothing when empty. A switch turned on later is picked up on the
    next scope change or reload.
- **F4. The gates are re-checked inside the transaction.** After the case lock,
  the accept transaction:
  - re-reads `tc_plan_accept_consent` **FOR SHARE**, so a concurrent save or
    approval waits;
  - re-reads the accept switch;
  - requires the wording still approved, with its hash equal to the hash the
    page showed.

  Otherwise it returns `accept_unavailable`: it writes nothing (no acceptance,
  no move, no follow-up) and writes exactly one UNAUTHORIZED refusal row.
  Tested for three cases: wording unapproved, wording changed, and the switch
  turned off between the gate and the transaction.
- **F5.**
  - The record carries `frame-ancestors 'none'` in both the header CSP and the
    meta CSP (one constant), plus `X-Frame-Options: DENY`.
  - The `TC_PLAN_ACCEPT_ERROR_CODES` comment now says `PLAN_ACCEPT_NOT_ACCEPTED`
    answers 404 on the record route (and 409 on the chart-item route).
  - The stale `tc-plan-page.test.tsx` fixture is widened to the new status
    shape (below).

### PM interim rulings (PM interim, awaiting Beau)

- **(a)** Accept moves the case to Accepted from `nurture` and `considering`
  (with the other early open statuses). It does **not** move it from
  `financing_pending`. Instead it records the acceptance, keeps the status,
  writes prior_state `case_kept:financing_pending`, and creates the follow-up
  worded "Patient accepted online — financing still pending (plan version N).
  Preferred times: …". *PM interim, awaiting Beau.*
- **(b)** A case already `scheduled`, `started` (in treatment) or `completed`
  gets **no** follow-up. Only the acceptance and a case event are written. Any
  case not moved gets a `note_added` event by the verified viewer: "Patient
  accepted the treatment plan online (plan version N); the case was left at
  <status>." The audit slug is `case_kept:<status>`. *PM interim, awaiting
  Beau.*
- **The typed name is out of the ready-made chart note.** It now reads "…
  after reading the office's financial consent (typed signature on file in
  CareIN)." *PM interim, awaiting Beau.*

### New vocabulary (fix round 1)

| Value | Kind | Consumers |
|---|---|---|
| `CASE_HAS_ACCEPTED_PLAN` | error code (409) | `routes/tc/cases.js` only; the client shows the server sentence (no client union or `tcErrorMessage` branch, same as `CASE_HAS_REFERRALS`) |
| `PLAN_ACCEPT_NO_FOLLOWUP`, `planAcceptConsentIsDraft` | shared exports | `planPageWebhooks.js`, `planAccept.js`, tests |
| `PLAN_ACCEPT_MOVES_FROM` | **narrowed** (no `financing_pending`) | `planPageWebhooks.js`, tests |
| `CONSENT_FIND_FOR_SHARE` | statement | `planAcceptStore.findConsent({ forShare })` |

### Existing-test edits in this round

- **`new-dashboard/tests/tc-plan-page.test.tsx` (CB-P1, merged).** A
  fixture-shape update only, with no assertion changed:
  - `summary()` returns the widened `TcPlanPageVersion` (`acceptance: null`,
    `chartItems: {sent: null, accepted: null}`);
  - the 10 status literals gain `accept: ACCEPT_OFF` (`{enabled: false,
    consentApproved: false}`).
  - Old: `{ enabled, pages }` and the CB-P1 summary. New: `{ enabled, accept:
    ACCEPT_OFF, pages }` and the widened summary.
- This slice's own unmerged tests were updated to the rulings and RESTRICT:
  - `planAcceptMigrations.test.js`: FK `onDelete` CASCADE → RESTRICT;
  - `tcPlanAccept.test.js` `T`: + `financing_pending`; the moves-from premise
    changes from equal to `OPEN_CASE_STATUSES` to "minus financing_pending";
  - `tcPlanAccept.test.js` `C`: no typed name in the note;
  - `tc-plan-accept.test.tsx`: chart-note wording, moves-from list, and the
    watch's one-shot read.
- No other existing test was changed.

### Real Postgres (F1)

On a **fresh** throwaway Postgres 16 cluster, after `migrate.js up` and
`migrate-tenant.js up`, `scripts/plan-accept-verify-queries.js` printed **OK**.
New in section 2b:
- `carein_app` DELETE of the accepted case was refused with **23503**;
- the **owner's** DELETE of the accepted case was refused with **23503**
  (RESTRICT holds for the owner too);
- the owner's DELETE of the accepted page was refused with **23503**;
- `DELETE /api/tc/cases/:id` through the real router answered **409
  `CASE_HAS_ACCEPTED_PLAN`**;
- `pg_constraint` shows both acceptance FKs with `confdeltype = 'r'`
  (RESTRICT);
- the acceptance and page remain.

A direct app-role delete reports constraint `tc_plan_page_acceptances_case_fk`,
which the route maps. All earlier checks passed again, including the CHECKs,
the grants and both down guards.

The real-Postgres run also covers F4's `SELECT … FOR SHARE` as `carein_app`:
the accept succeeded through it. Both throwaway clusters are **stopped**
(`pg_ctl stop`); their data directories `/tmp/cba-pg2` and `/tmp/cba-pg3` are
left for removal.

### Gates (fix round 1, on the merge tree)

`git fetch origin develop:refs/remotes/origin/develop && git merge --no-edit
origin/develop`: already up to date (3bf463f7).

Backend (`npm ci`):

| Gate | Result |
|---|---|
| `node --check server.js` | ok |
| `node --test` | **5849 tests · 5846 pass · 0 fail · 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards all green, **5849 · 5846 pass · 0 fail · 3 skipped** (1406 / 1416 / 1494 / 1533) |

new-dashboard (`pnpm install --frozen-lockfile`):

| Gate | Result |
|---|---|
| `pnpm run check` | clean |
| `pnpm run test` | files: **270 passed, 50 skipped (320)**; tests: **4014 passed, 288 skipped (4302)** |

`contract.gen.cjs` was regenerated with the pinned command, and the bundle
test passes. No known flake fired, so no isolation re-runs were needed.
