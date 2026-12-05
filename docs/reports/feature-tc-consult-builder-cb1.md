# CB-1 — Consult Builder: saved consult, builder page, Consult Prep retired

Branch `feature/tc-consult-builder-cb1`, cut from `origin/develop` d24487c.
**RED lane**: a tenant migration, new shared vocabulary (table, columns, routes,
audit resource types, error codes, section keys). Committed locally; not pushed,
no PR.

## Step 0 — what was reused, what Prep links changed

Reused:

- `features/tc/lib/financing.ts` `financingOptionsCents` (unchanged) and the
  deck's `pickPresentationOptions` (unchanged) as the default financing pick
  for a never-saved consult; `cashDiscountCents` for the pay-in-full line.
- `features/tc/present/slides.tsx` `casePatientPortionCents` (unchanged) and
  `itemPatientText` — **now exported** (was module-private; behaviour
  unchanged) so "Start from the plan" uses the deck's exact patient wording.
- `features/tc/consult/galleryMap.ts` `suggestedGalleryCases` (unchanged).
- `features/tc/consult/GalleryPicker.tsx` — **rewritten**: its only caller was
  Consult Prep. It no longer shows, searches or alt-texts a gallery `title`;
  it shows category + description, a Pick/Remove action only on consented
  cases, and "Mark consent on file (teeth only)" on the rest.
- `@shared/tc/checkout` `unpricedCheckoutPhases` for the item-50b guard (same
  wording as the deck's).
- `@shared/hyg/teeth` for the tooth encoding.
- The TC route plumbing (`requireOffice`, `parseBody`, `h`, `auditTc`,
  `withTenantTx`) and the TC test harness (`bootTcApp`, `FakeTenantDb`) —
  **unchanged**.

Prep links changed:

| Where | Before | After |
|---|---|---|
| `client/src/App.tsx` route `/tc/cases/:id/prep` | `TcPrepConsult` | `TcPrepRedirect` → `/tc/cases/:id/consult` (replace) |
| `client/src/App.tsx` | — | new route `/tc/cases/:id/consult` → `TcConsultBuilder` |
| `client/src/pages/tc/TcCaseView.tsx` header button | "Prep" → `/prep` | "Consult builder" → `/consult` |
| `client/src/pages/tc/TcPrepConsult.tsx` | — | **deleted** after the import check: the only importer was `App.tsx`. `casePatientPortionCents` never lived there (it is in `slides.tsx`), so `tests/tc-checkout-case-treatment.test.tsx` needed nothing |

No other link to `/prep` exists in client, shared, backend or tests. Left as
they are: `/tc/present/:caseId`, its "Present Case" button and the deck.

## Schema — `1796800000000_tc_consults.js`

`tc_consults` (new):

| Column | Type | Rule |
|---|---|---|
| `consult_id` | uuid PK | `gen_random_uuid()` |
| `office_id` | text NOT NULL | format CHECK (no office list) |
| `case_id` | uuid NOT NULL | composite FK `(office_id, case_id)` → `tc_cases(office_id, case_id)` ON DELETE CASCADE; `UNIQUE (office_id, case_id)` |
| `version` | integer NOT NULL | ≥ 1; the optimistic-concurrency token |
| `sections_on` | text[] NOT NULL | ⊆ the 8 section keys, no NULL element |
| `findings` | jsonb NOT NULL `[]` | array, ≤ 20 (read under a CASE) |
| `gallery_picks` | uuid[] NOT NULL `{}` | ≤ 6, no NULL element |
| `financing_choices` | jsonb NOT NULL `[]` | array, ≤ 4 |
| `show_pay_in_full` | boolean NOT NULL true | |
| `next_step` | text NOT NULL '' | ≤ 500 |
| `presenter_notes` | text NOT NULL '' | ≤ 2000, private |
| `created_at/by`, `updated_at/by` | timestamptz / text NOT NULL | by: 1–320 chars |

Every CHECK is inline and two-valued (all columns NOT NULL). Plan lines are not
stored. `tc_gallery_cases` gains `consent_on_file boolean NOT NULL DEFAULT
false`, `consent_by text`, `consent_at timestamptz`, CHECK marked ⇔ who ⇔ when.
Grants: `carein_app` SELECT, INSERT, UPDATE on `tc_consults` (no DELETE).
`down()` refuses while any consult or any consent mark exists.
Documented in `docs/TC_SCHEMA.md` (new last section).

## Routes

All under `/api/tc`, `tc.full`, office from the gated `?office=`; the body never
names an office or case (strict schema refuses one).

| Route | Effect | Refusals |
|---|---|---|
| `GET /cases/:caseId/consult` | the consult; version 0 = default document, nothing written. Drops stored picks since deleted/un-marked | 404 case not in this office, 400 bad office |
| `PUT /cases/:caseId/consult` | whole-document save; body = document + `baseVersion`. Locks the case row, inserts (v1) or updates `WHERE version = baseVersion`, reads back, returns the stored row | 400 `VALIDATION_FAILED`, 400 `GALLERY_PICK_UNKNOWN`, 400 `GALLERY_PICK_NOT_CONSENTED`, 404, 409 `CONSULT_VERSION_CONFLICT` (stale version, or a unique-violation race) |
| `PUT /gallery/:id/consent` | mark consent on file; records SSO user + time; idempotent (first who/when kept) | 404 |
| `DELETE /gallery/:id/consent` | clear the mark (all three NULL) | 404 |

Audit: `tc_consult` READ/CREATE/UPDATE (resource id = case id, office stamped);
`tc_gallery_consent` UPDATE/DELETE (resource id = gallery id). No prior_state,
no free text.

## New vocabulary and its consumers (RED)

| Value | Kind | Consumers (grepped whole repo) |
|---|---|---|
| `tc_consults` + its 15 columns | table | migration, `routes/tc/consults.js`, `tcConsultsMigration.test.js` (route columns pinned to the replayed schema) |
| `tc_gallery_cases.consent_on_file / consent_by / consent_at` | columns | migration, `routes/tc/gallery.js` (read via `COLS`; the INSERT list `INSERT_COLS` deliberately excludes them, so `smileSim.js`'s `insertGalleryRow` is unchanged), `TcGalleryCase` contract |
| `TcGalleryCase.consentOnFile / consentBy / consentAt` | contract fields (defaulted) | `gallery.js toContract`, `GalleryCreate` (omitted — cannot be set by a create), client `api.ts TcGalleryCreate` (omitted), `GalleryPicker`, `consultBuilder.canPick/togglePick`, builder page. Other readers of `TcGalleryCase` (`legacy.ts`, `rows.ts`, `GalleryGrid`, `TcPresentation`, `slides.tsx`) compile unchanged — defaults fill the fields |
| `GET/PUT /api/tc/cases/:caseId/consult` | routes | `index.js` (mounted at `/cases` before the case router), client `getConsult`/`saveConsult`; walked by `officeGateWiring.test.js` |
| `PUT/DELETE /api/tc/gallery/:id/consent` | routes | `gallery.js`, client `markGalleryConsent`/`clearGalleryConsent` |
| `tc_consult`, `tc_gallery_consent` | audit resource types | the two routers only; `audit_log.resource_type` has no CHECK |
| `CONSULT_VERSION_CONFLICT`, `GALLERY_PICK_UNKNOWN`, `GALLERY_PICK_NOT_CONSENTED` | error codes | `consults.js`, `TC_CONSULT_ERROR_CODES` in the contract, `useConsultAutosave` (conflict), builder (message via `tcErrorMessage`) |
| `CONSULT_SECTIONS` (8 keys), `CONSULT_SECTIONS_COMING_SOON`, `CONSULT_SECTION_LABELS` | enum + maps | the CHECK literal (pinned equal by the migration test), contract schemas, builder list. `Record<ConsultSectionKey, string>` makes the label map total at compile time |
| `TcConsult*` schemas, caps, `defaultConsultDocument` | contract exports | backend via `contract.gen.cjs` (regenerated: `pnpm exec esbuild ../backend/tc/contract.entry.ts --bundle --platform=node --format=cjs --alias:zod=./node_modules/zod --outfile=../backend/tc/contract.gen.cjs`; `tc-contract-bundle.test.ts` passes), client |

## Existing-test edits

**None.** No existing test file was changed. `tests/tc-office-scope.test.ts:211`
(`isTcSharedRoute("/tc/cases/case-1/prep")` is false) is a pure path check and
still passes unchanged. The TC test harness (`tcTestUtils.js`) is unchanged.

## Tests added

- `backend/routes/tc/tcConsults.test.js` (10): default at v0 with no write;
  create → read → update with versions and whole-document replace; 409 on stale
  and invented versions and a second first-save, nothing written; office
  isolation (other office's case 404 both ways; strict body refuses
  `officeId`/`office`/`caseId`; missing office 400); contract refusals
  (coming-soon section, 5th option, duplicates, non-tooth, blank finding, notes
  > 2000); picks — unconsented / other office / unknown refused by name,
  consented accepted, un-marked pick dropped on read; consent mark who/when,
  idempotent, office-scoped, cannot be pre-set by a create, audited by id;
  audit rows carry none of the free text; deleted case leaves no readable
  consult; a hygienist gets 403.
- `backend/test/tcConsultsMigration.test.js` (8): numbering; columns, types,
  NOT NULLs, no plan column; unique + composite cascading FK (and its target
  exists); CHECKs inline, section list = contract, caps = contract, office
  format check, no office key named, CASE-guarded jsonb; consent columns and
  rule; grants (no DELETE); down guard first, refuses, never deletes; route
  columns exist in the replayed schema.
- `new-dashboard/tests/tc-consult-builder.test.tsx` (17): section list order,
  coming-soon switches disabled, switch-off saves in order; autosave
  unsaved → pending → saving → saved only after the server answers; failure
  banner + Try again on the same version; conflict stops autosave; next save
  rides the returned version; Start from the plan (patient wording, teeth) and
  the replace confirmation; no gallery `title` anywhere (text or alt);
  unconsented not pickable; consent asks first then calls the API; plan view
  keeps the unpriced guard and both links; financing default = deck pick, not
  saved until an edit, 5th tick disabled; next step + private notes saved;
  `/prep` redirects to `/consult`; pure helpers.

## Gates (Node 22.23.5, pnpm 10.4.1 via corepack)

| Gate | Result |
|---|---|
| `backend: npm ci` | ok |
| `node --check server.js` | ok |
| `node --test` | **5687 tests, 5684 pass, 0 fail, 3 skipped** |
| `node scripts/shard-runner.mjs` (what CI runs) | 4 shards all green, **5687 / 5684 pass / 0 fail / 3 skipped** |
| `new-dashboard: pnpm install --frozen-lockfile` | ok |
| `pnpm run check` | clean |
| `pnpm run test` | **262 files passed, 50 skipped; 3855 tests passed, 288 skipped** |

First full backend run had one failure, mine: `officeGateWiring.test.js` —
`routeWalk` cannot read an Express mount path with a `:param`, and I had first
mounted the router at `/cases/:caseId/consult`. Fixed in the route code (mounted
at `/cases`, the gate on each of the two routes), not in the test. No Node 22
deserialize flake and no OOM kill occurred.

**Real Postgres.** No docker daemon, but Postgres 16 binaries were present: a
throwaway cluster, CI's role setup, `migrate.js up` + `migrate-tenant.js up`
(all migrations, including this one). Then, as `carein_app`: every CHECK
refused its bad value (bad/NULL section, version 0, 21 findings, non-array,
5 financing, 7 picks, notes 2001, consent without who), the unique and the
cross-office FK refused, app-role DELETE on `tc_consults` was denied, and an
**app-role delete of the case cascaded the consult away**. The real routers
were also driven over HTTP against that database (create, pick refusal, mark,
save v1/v2, stale 409, un-mark drops the pick, other office 404, case delete →
0 consults). `migrate-tenant down` **refused** with a consent mark present;
after clearing it, down removed the table and columns; up restored them. The
cluster was stopped afterwards.

## Open questions

0. **Open items for CB-3** (from review round 1):
   - The existing deck (`/tc/present`) ignores consent — and simulations: it
     shows the office's first gallery pairs. CB-3 must present only the
     consult's `galleryPicks`, which the server guarantees are real, consented
     and this office's.
   - Any TV / patient-facing endpoint or payload must **strip
     `presenterNotes`** (private to the presenter). Today `GET /consult` is
     coordinator-only (`tc.full`) and returns it on purpose.
   - `galleryMap.suggestedGalleryCases` still reads a gallery case's `title`
     for **ranking** (regex match). It never renders it; the builder shows
     category + description only.
1. **The current deck ignores consent.** `/tc/present/:caseId` still pulls the
   first gallery pairs of the office with no consent check (left as is, per
   scope). CB-3 should present only the consult's `galleryPicks`, which the
   server guarantees are consented. Until then, the deck can show an unmarked
   case.
2. **Where else consent is marked.** In CB-1 the mark is set only from the
   builder. The Gallery page (`/tc/gallery`) shows neither the mark nor an
   un-mark action, and still shows titles. Worth a small follow-up?
3. **Un-marking** has an API (`DELETE /gallery/:id/consent`) but no button in
   CB-1. Fine to leave until someone needs it?
4. **"Pull from Open Dental"** links to the case view (whose default tab is
   Treatment, where the pull button lives) — there is no deep link to open the
   dialog directly.

## Staging walk for Beau (Roland, Stedi Test 2 = 12827)

Nothing here writes to Open Dental.

1. On staging.carein.ai, pick **Roland**, open the TC case for **Stedi Test 2**
   (or create one for 12827), and press **Consult builder** at the top right
   (where "Prep" used to be). You land on a page with eight sections down the
   left; "Your images", "If we wait" and "Your new smile" say Coming soon and
   their switches don't move. The top right says **Not saved yet**.
2. In **What we found**, press **Start from the plan**. One line per planned
   procedure appears in patient wording. Change one, add one, move one up. The
   top right goes Unsaved changes → Saving… → **Saved**.
3. Open **Patients like you**, press **Browse gallery**. No case shows a
   patient's name — only its category and description. On a case, press
   **Mark consent on file (teeth only)**, confirm, then press **Pick**.
4. Open **Your investment**: up to four monthly options are already ticked;
   once four are ticked the rest are greyed out. Untick one and tick another.
   Type something in **Next step** and in **Presenter notes** (marked private).
5. **Reload the page.** Everything you did is still there and the top right
   says **Saved**. Also try the old address `…/cases/<id>/prep` — it lands on
   the builder.

## Review round 1

Independent review: PASS, RED. Fix round, new commits only.

| Item | Change | Test |
|---|---|---|
| **N1** lock what the save validates | The consult PUT's gallery read inside the save transaction is now `... WHERE office_id = $1 AND gallery_id = ANY($2) FOR SHARE`. A concurrent un-mark (an UPDATE) waits for the save to commit, so the check and the commit see the same mark and the response (read back in the same transaction) never names a just-unmarked case. `GET` takes no lock. | Harness: the in-memory store accepts only `FOR UPDATE`, so `tcConsults.test.js` registers a per-test override (records the statement in `db.log`, runs it without the clause; the shared harness is unchanged) and asserts the FOR SHARE statement is issued by the save and not by a read. It cannot simulate a second transaction. **Real Postgres 16** (throwaway cluster, as `carein_app`): session A `BEGIN; SELECT … FOR SHARE; pg_sleep(3)`; session B's un-mark UPDATE with `lock_timeout = 1s` failed *canceling statement due to lock timeout*; after A committed, the same UPDATE went through. `carein_app` holds UPDATE on `tc_gallery_cases`, which FOR SHARE requires. |
| **N2** a mark never overwrites a mark | `PUT /gallery/:id/consent` no longer pre-checks in JS; the UPDATE itself carries the guard: `WHERE office_id = $1 AND gallery_id = $2 AND consent_on_file = $5` with `$5 = false` — the column is NOT NULL, so this is exactly `AND NOT consent_on_file`. (Written as a bound comparison because the in-memory store has no `NOT col` term.) A repeat or racing second mark updates nothing and returns the existing who/when, 200. To make that guard hold in the in-memory store too, a gallery create now writes `consent_on_file = false` explicitly (equal to the column default; who/when stay NULL) — `insertGalleryRow` gains one column, shared with smile-sim's save-to-gallery. | New test seeds a row marked by another user, re-marks, asserts the who/when are unchanged and the UPDATE carries the guard with `false`. Real Postgres: repeat mark kept `consentAt` unchanged. |
| **PM ruling** real results only | A gallery row linked from `tc_smile_simulations.gallery_id` is an AI simulation. Server: the save refuses it with **400 `GALLERY_PICK_SIMULATED`** (checked after "unknown", before "not consented"); `GET /consult` drops one already stored. The consent mark may still be set on it. Contract: new code in `TC_CONSULT_ERROR_CODES`; new derived field `TcGalleryCase.fromSimulation` (default false; computed on read by `routes/tc/gallery.js` list and get — never stored, omitted from the create schema, so a create cannot claim it). Client: `canPick` refuses it; the picker tile shows a disabled **"AI simulation: not a real result"** (no Pick, no consent button); it is filtered out of "Suggested for this case". | Server: sim saved to gallery → `fromSimulation: true` in list and get, consent mark 200, pick → `GALLERY_PICK_SIMULATED` and nothing written, stored sim pick dropped on read, create claiming `fromSimulation` → 400. Client: disabled tile, not suggested, click does not save, `togglePick` refuses it but still removes a stale pick. Real Postgres: same, through the real routes. |
| **N7** constants, not literals | Contract adds `TC_CONSULT_ERROR` (name → same code, typed over `TcConsultErrorCode`); `consults.js` uses it for every code. | New test: `TC_CONSULT_ERROR` keys = `TC_CONSULT_ERROR_CODES`, and `consults.js` spells no code as a string literal. |

New vocabulary this round: `GALLERY_PICK_SIMULATED` (consumers: `consults.js`,
contract list + map, the new tests; the client shows the server message via
`tcErrorMessage`), `TcGalleryCase.fromSimulation` (consumers: `gallery.js`,
`GalleryCreate` omit, client `TcGalleryCreate` omit, `canPick`, `GalleryPicker`
tile, builder suggestions; other `TcGalleryCase` readers compile unchanged
behind the default), `TC_CONSULT_ERROR`. `contract.gen.cjs` regenerated with the
pinned toolchain. No existing test edited.

Gates this round:

| Gate | Result |
|---|---|
| `node --check server.js` | ok |
| `node --test` tcConsults + tcConsultsMigration + officeGateWiring + tcGalleryMedia | **34 tests, 34 pass, 0 fail** (tcConsults now 14) |
| `node scripts/shard-runner.mjs` | first run: shard 3 dropped 16 tests with `routes/sendToTc.test.js` *Unable to deserialize cloned data* (no assertion) — the known Node 22 flake; isolation re-run `node --test routes/sendToTc.test.js` **18/18 pass**; full re-run **5691 tests, 5688 pass, 0 fail, 3 skipped**, all 4 shards green |
| vitest tc-consult-builder + tc-contract-bundle | **20 tests pass** (builder now 19) |
| `pnpm run check` | clean |
| `pnpm run test` (full) | **262 files passed, 50 skipped; 3857 passed, 288 skipped** |
