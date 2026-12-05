# CB-T — Consult templates: case types, content blocks, the office content library

Branch `feature/tc-consult-templates`, cut from `origin/develop` 1b0cac0 (contains
CB-1, PR #397). **RED lane**: a tenant migration, a new permission, and new
shared vocabulary (table, columns, routes, section keys, case types, block
kinds, error codes, audit resource type). Committed locally in four stages; not
pushed, no PR.

Owner's brief: *"Easy beats flexible. TCs choose from templates and never
design pages."* A coordinator picks a CASE TYPE; the consult fills from the
office's APPROVED content blocks; her only typing is a short personal note.
Blocks are patient-facing wording, so an office must approve the CURRENT
wording of a block before anyone can use it, and only an admin or office
manager can approve, edit, reset, disable or add blocks.

## Step 0 — findings

**Section mapping (stored consults stay valid, no data rewrite).**
`CONSULT_SECTIONS` grows from 8 to 10 keys; nothing is renamed or removed, so
every stored `sections_on` still passes the replaced CHECK.

| Block kind | Section | Change |
|---|---|---|
| `intro` | `intro` — "Welcome" | **new**, first |
| `education` | `education` — "About your treatment" | **new**, after "What we found" |
| `if_we_wait` | `wait` — "If we wait" | CB-1's coming-soon section, **now built** |
| `next_steps` | `next_step` — "Next step" | unchanged section; the block shows above her own next-step line |

`CONSULT_SECTIONS_COMING_SOON` is now `images`, `new_smile` ("Your images"
stays coming soon, as asked). `intro`, `education` and `wait` hold only blocks,
so `CONSULT_DEFAULT_SECTIONS_ON` deliberately keeps them OFF on a fresh consult
(the default is the same five CB-1 sections); picking a case type switches on
the sections it fills. The personal note sits in the case-type card at the top
of the builder, labelled "shown to the patient" (the patient page, CB-3,
decides where it renders — the natural place is the Welcome section).

**Where the library page lives.** TC settings moved to `/admin/tc/settings`
(SC-1). The library is a new Settings section, **Consult content**
(`#consult_content`), shown only to `tc.consult_content` holders — and the same
component at **`/tc/consult-content`** for everyone with `tc.full`, read-only
unless the server says `canEdit`. Why two places: putting the section in the
Settings nav for every reader changes the nav list `tests/tc-settings.test.tsx`
pins ("lists all eight sections in the nav"), which is not one of the
existing-test premises this slice may edit, so the Settings entry is gated
(that test's user holds no permissions) and the read-only view is a page of its
own. No hub card was added (the `/admin` card order is pinned by
`sc1-settings-hub.test.tsx`). The builder links everyone to
`/tc/consult-content`; an unavailable block links `tc.consult_content` holders
to the Settings section.

**Permission mirrors (all grepped).** `tc.consult_content` = admin + office.
- `backend/config/permissions.js` — the map.
- `new-dashboard/client/src/lib/permissions.ts` — `ACTIONS` (sorted);
  `tests/role-permissions.test.ts` asserts it equals the server's list.
- Tests that enumerate permissions and still pass unchanged:
  `backend/config/permissions.test.js` (admin holds all; office holds all but
  the NOT_OFFICE list — `tc.consult_content` is office's, so no edit),
  `tests/role-permissions.test.ts` and `tests/role-nav.test.tsx` (office's
  list is derived from `ACTIONS`; tc's is explicit and correctly lacks it),
  `tests/sc1-settings-hub.test.tsx` (an explicit admin list used only for nav).
- New assertion: `permissions.test.js` "the consult content library is admin +
  office only".

**Pattern borrowed.** The hygiene note templates' "CareIN's shipped wording vs
the office's own, with Reset" (`shared/hyg/noteTemplateData.ts`,
`services/hyg/noteTemplateStore.js`): shipped data in shared code, office rows
only for what the office did, a merge function that is the one rule, fixed SQL
constants, fail closed on a stored row that no longer passes the rules. Unlike
TE-1 this table is NOT append-only — one row per (office, block) with a
version — because the approval state is the point and history was not asked
for; the audit trail records every write.

## Schema — `1796900000000_tc_consult_blocks.js`

`tc_consult_blocks` (new), PK `(office_id, block_key)`:

| Column | Type | Rule |
|---|---|---|
| `office_id` | text NOT NULL | format CHECK (no office list) |
| `block_key` | text NOT NULL | `^[a-z][a-z0-9_]{2,47}$` |
| `source` | text NOT NULL | `shipped` \| `custom` |
| `kind` | text NOT NULL | `intro` \| `education` \| `if_we_wait` \| `next_steps` |
| `case_types` | text[] NOT NULL `'{}'` | ⊆ the seven, no NULL; 1–7 for `custom`, exactly `'{}'` for `shipped` |
| `own_content` | jsonb NULL | object or NULL (= CareIN's wording); NOT NULL for `custom` |
| `disabled` | boolean NOT NULL false | |
| `approved` | boolean NOT NULL false | approved ⇔ `approved_hash` ⇔ `approved_by` ⇔ `approved_at` |
| `approved_hash` | text NULL | 64 lowercase hex (SHA-256 of the approved wording) |
| `approved_by` / `approved_at` | text / timestamptz NULL | by: 1–320 |
| `version` | integer NOT NULL | ≥ 1, optimistic concurrency |
| `created_at/by`, `updated_at/by` | NOT NULL | by: 1–320 |

`tc_consults` gains `case_type` (text NULL, one of the seven), `personal_note`
(text NOT NULL DEFAULT '', ≤ 600), `block_keys` (text[] NOT NULL DEFAULT '{}',
≤ 7, no NULL, every element a block-key slug, empty while `case_type` is
NULL). `tc_consults_sections_check` is dropped and re-added with the 10 keys.
Every CHECK is inline and two-valued (nullable columns only under `IS [NOT]
NULL` or an `OR` whose other side decides). Grants: `carein_app` SELECT,
INSERT, UPDATE on `tc_consult_blocks` (no DELETE). `down()` refuses while any
office block row exists or any consult has a case type, a note, blocks, or the
`intro`/`education`/`wait` section on (CB-1's contract would refuse to read
`wait`), then restores CB-1's sections CHECK byte for byte. Documented in
`docs/TC_SCHEMA.md` (new last section).

**Approval rule.** Approval stores the content hash
(`consultBlockContentHash`: SHA-256, pure TS so the browser and server share
it, over every field in a fixed order plus the fixed if-we-wait note). The
merge treats a block as approved only while the stored hash equals the hash of
the wording NOW, so a changed CareIN wording in a later release reads
**outdated** (unusable until approved again). Saving own wording = approval by
the saver. "Use CareIN's wording" = unapproved. "Approve as written" carries
the hash the approver was shown; anything else is a 409.

## Routes

| Route | Who | Effect / refusals |
|---|---|---|
| `GET /api/tc/consult-content` | tc.full | merged library, templates, `needsApproval`, `customCount/Max`, `canEdit` |
| `POST /api/tc/consult-content/blocks` | tc.consult_content | add a custom block (approved by the creator); 409 `CONSULT_CUSTOM_BLOCK_CAP` (30; per-office advisory lock) |
| `PUT /api/tc/consult-content/blocks/:key` | tc.consult_content | own wording (saving approves); 400 `CONSULT_BLOCK_KIND_MISMATCH`, 400 `CONSULT_BLOCK_NOT_CUSTOM` (case types on a CareIN block) |
| `POST …/blocks/:key/approve` | tc.consult_content | approve the shown wording; 409 on a different hash |
| `POST …/blocks/:key/reset` | tc.consult_content | CareIN's wording, unapproved; 400 `CONSULT_BLOCK_NOT_SHIPPED`; no row → no-op |
| `PUT …/blocks/:key/disabled` | tc.consult_content | disable / enable (approval kept) |
| `PUT /api/tc/cases/:caseId/consult` | tc.full | now also `caseType`, `personalNote`, `blocks`; 400 `CONSULT_BLOCK_UNKNOWN` / `_DISABLED` / `_NOT_APPROVED` / `_WRONG_CASE_TYPE` / `_KIND_LIMIT`; reads the chosen block rows `FOR SHARE` |
| `GET /api/tc/cases/:caseId/consult` | tc.full | drops blocks that became unusable and lists them in `droppedBlocks` |

All writes: stale `baseVersion` → 409 `CONSULT_CONTENT_VERSION_CONFLICT`, nothing
written; unknown key (incl. another office's custom block) → 404
`CONSULT_BLOCK_UNKNOWN`; body is strict (an `officeId` is a 400); the office is
only the gated `?office=`. Every write returns the whole library, read back.
Audit: `tc_consult_block`, resource id = block key, office stamped,
`prior_state` = slug like `enabled:not_approved` — never the wording. No Open
Dental, no AI, no video fetch.

## New vocabulary and its consumers (RED)

| Value | Kind | Consumers (grepped) |
|---|---|---|
| `tc_consult_blocks` + 16 columns | table | migration, `consultContentStore.js` (COLS, pinned to the replayed schema), `tcConsultBlocksMigration.test.js` |
| `tc_consults.case_type / personal_note / block_keys` | columns | migration, `consults.js` (COLS, INSERT, UPDATE, read), CB-1's column test (passes: replayed schema) |
| `intro`, `education` | section keys | contract `CONSULT_SECTIONS` + `CONSULT_SECTION_LABELS` (total `Record`), the replaced CHECK (pinned equal), builder nav, `CONSULT_BLOCK_KIND_SECTION` |
| `wait` built | coming-soon list | contract, builder, down guard |
| 7 case types | enum | contract (`ConsultCaseType`, labels), both CHECKs (pinned equal), builder radios, library filter/editor, templates |
| 4 block kinds | enum | contract, kind CHECK (pinned), `CONSULT_BLOCK_KIND_SECTION`, `CONSULT_BLOCK_KIND_MAX`, builder, library |
| `ConsultBlockKey`, shipped keys, `custom_<hex>` | slug | contract, key CHECK + element CHECK (pinned to the contract pattern), store, routes, audit resource id |
| `caseType`, `personalNote`, `blocks` | document fields | contract (+ `defaultConsultDocument`), `useConsultAutosave.documentOf`, builder, server save/read |
| `droppedBlocks` | TcConsult field (derived, never stored) | `consults.js`, builder notice |
| `tc.consult_content` | permission | server map, client `ACTIONS`, routes, settings section `requiresPermission`, `canEdit` |
| `/api/tc/consult-content…` (6 routes) | routes | `routes/tc/index.js`, client `api.ts` (6 functions); walked by `officeGateWiring.test.js` (passes) |
| `/tc/consult-content`, `#consult_content` | client routes | `App.tsx`, `TcConsultContent.tsx`, `sections.ts`, `TcSettings.tsx`, builder links |
| `tc_consult_block` | audit resource type | `consultContent.js` only (`audit_log.resource_type` has no CHECK) |
| 10 error codes (`CONSULT_BLOCK_UNKNOWN`, `_NOT_APPROVED`, `_DISABLED`, `_WRONG_CASE_TYPE`, `_KIND_LIMIT`, `CONSULT_CONTENT_VERSION_CONFLICT`, `CONSULT_BLOCK_KIND_MISMATCH`, `_NOT_SHIPPED`, `_NOT_CUSTOM`, `CONSULT_CUSTOM_BLOCK_CAP`) | codes | `TC_CONSULT_ERROR_CODES` + `TC_CONSULT_ERROR` (CB-1's test pins keys = list, passes), routes (constants only), client shows the server message via `tcErrorMessage`; `useConsultAutosave` still stops only on `CONSULT_VERSION_CONFLICT` (block refusals are ordinary "NOT saved" failures) |
| `consult_content` | TC settings section key | `TcSettingsSectionKey`, `TC_SETTINGS_SECTIONS`, `renderStaticSection`, `tcSettingsHref` |

`contract.gen.cjs` regenerated with the pinned toolchain
(`pnpm exec esbuild ../backend/tc/contract.entry.ts --bundle --platform=node
--format=cjs --alias:zod=./node_modules/zod --outfile=../backend/tc/contract.gen.cjs`
from `new-dashboard/`); `contract.entry.ts` gains `export * from
consultContent`; `tc-contract-bundle.test.ts` passes.

## Existing-test edits (two, both "the consult has these sections")

| File | Old | New |
|---|---|---|
| `backend/test/tcConsultsMigration.test.js` ("CHECKs: the section list IS the contract's…") | `assert.deepEqual(sections, [...contract.CONSULT_SECTIONS])` | CB-1's own CHECK literal compared to CB-1's explicit 8-key list; the current 10-key list is pinned to the contract by the new `tcConsultBlocksMigration.test.js` |
| `new-dashboard/tests/tc-consult-builder.test.tsx` ("lists all eight sections…") | 8 rows; `images`, `wait`, `new_smile` coming soon | 10 rows in the new order; `images`, `new_smile` coming soon; `intro`, `education`, `wait` off but switchable |

No other existing test was changed. `tests/tc-settings.test.tsx` failed once on
the first placement of the Settings section (its nav list); rather than edit
it, the section was gated on `tc.consult_content` and the read-only view moved
to its own page (see Step 0). The shared TC test harness is unchanged.

## Tests added

- `new-dashboard/tests/tc-consult-content.test.ts` (24): every shipped block
  passes the content schema and CareIN's house style (no "will", guarantees,
  numbers, prices, "you have", claims about others); keys; one
  intro/education/next per case type; the seven progressions; templates
  reference existing, fitting blocks of the right kinds in order within limits;
  smile makeover has no if-we-wait; SHA-256 test vectors; the hash changes on
  any field; plain-text rules; one-sentence stages; video host rule (incl.
  look-alike host, http, login part); personal note; document rules; the merge
  (unapproved default, approved by hash, outdated, disabled, own wording,
  invalid stored wording falls back, custom, retired key), `templateFill`,
  ordering.
- `backend/routes/tc/tcConsultContent.test.js` (12): library merge; approve
  (wrong hash and stale version 409, nothing written); edit approves by saver;
  reset unapproves; disable/enable; a changed CareIN wording reads outdated and
  the consult refuses it; permission (tc 403 on all five writes with
  `action: tc.consult_content`, reads with `canEdit: false`; office writes;
  hygiene cannot read); office isolation (approval, custom block, consult save
  at the other office → `CONSULT_BLOCK_UNKNOWN`, body `officeId` refused); kind
  mismatch, case types on a CareIN block, HTML/URL/video refusals, reset of a
  custom block, the 30 cap + advisory lock; audit rows (keys, slug prior
  states, no wording); consult save stores type/note/blocks and locks FOR
  SHARE; refuses unknown/unapproved/disabled/wrong-type/over-limit by name, and
  blocks without a type, a bad type, markup in the note; read drops an
  unusable block and the narrowed document re-saves.
- `backend/test/tcConsultBlocksMigration.test.js` (8): numbering; columns and
  NOT NULLs; PK; CHECK lists equal the contract; approval rule; nullable
  columns guarded; consult columns and caps; sections CHECK = contract and a
  superset of CB-1's, down restores CB-1's exactly; grants; down guard first;
  store columns exist; no `SELECT *`.
- `backend/config/permissions.test.js` (+1).
- `new-dashboard/tests/tc-consult-templates.test.tsx` (16): seven case types;
  Implant fills only approved template blocks and switches sections on;
  unavailable block wording and the library link only with `canEdit`; wording
  read-only; Swap; switch off; changing type asks (Keep my picks / Replace);
  personal note autosaves, markup flagged; dropped-block notice; block section
  without a type; no gallery title rendered (text or attributes); pure
  helpers; library: banner count, all status chips, read-only view, Read,
  Approve sends version + shown hash, Use CareIN's wording, Disable, Edit
  refuses markup then saves, Add a block (kind, case types, save), refusal
  shown as NOT saved; placement (Settings gate, `/tc/consult-content` on
  tc.full, route exists, builder link).

## Gates (Node 22.23.5, pnpm 10.4.1 via corepack)

| Gate | Result |
|---|---|
| `backend: npm ci` | ok |
| `node --check server.js` | ok |
| `node --test` | **5712 tests, 5709 pass, 0 fail, 3 skipped** |
| `node scripts/shard-runner.mjs` (what CI runs) | 4 shards all green, **5712 / 5709 pass / 0 fail / 3 skipped** |
| `new-dashboard: pnpm install --frozen-lockfile` | ok |
| `pnpm run check` | clean |
| `pnpm run test` | **268 files passed, 50 skipped; 3962 passed, 288 skipped** |

No Node 22 deserialize flake and no OOM kill occurred in any run. One earlier
full vitest run (before the library-page placement change) had a single
failure, `tests/tc-settings.test.tsx` "lists all eight sections in the nav" —
caused by this slice, fixed in the code (see Existing-test edits), not in the
test; the final run above is green.

**Real Postgres.** No docker, but Postgres 16 binaries: a throwaway cluster,
CI's role setup (`carein_app`, tenant DB, schema USAGE), then `migrate.js up`
and `migrate-tenant.js up` (every migration, including this one). As
`carein_app`, every CHECK refused its bad value: duplicate PK; approved without
a hash; a hash without approved; a bad hash; bad kind, source, key, office;
custom with no case types / no content / an unknown case type; a shipped
overlay with case types; non-object content; version 0; on `tc_consults`
blocks without a case type, an unknown case type, a non-slug key, a NULL
element, 8 blocks, a 601-character note, an unknown section. App-role DELETE on
`tc_consult_blocks` was denied; UPDATE allowed. A CB-1-shaped consult insert
(no new columns named) got the defaults (NULL type, '' note, no blocks). The
**real routers were driven over HTTP** against that database (as `carein_app`,
through the TC test harness with its tenant id mapped to a uuid for the real
`audit_log`): approve ×3, enable, stale version 409, add a custom block (real
advisory lock), consult save with approved blocks (the real `FOR SHARE`) 200,
an unapproved block 400 `CONSULT_BLOCK_NOT_APPROVED`, Roland's custom block at
Valley 400 `CONSULT_BLOCK_UNKNOWN`, reset then read drops the block and lists
it in `droppedBlocks`; the real `audit_log` rows were `CREATE/UPDATE` with the
block key and slug prior states. `migrate-tenant down` **refused** with office
rows present, and again with only a consult carrying `wait` in `sections_on`
("tc_consults holds case types, personal notes, content blocks or new
sections"); with only a CB-1-shaped consult left, down removed the table and
the three columns, kept the consult, and restored CB-1's sections CHECK; `up`
restored everything. The cluster was stopped afterwards. (Observed, not this
slice: `routes/tc/caseStore.js:242` `loadCaseAggregate` issues overlapping
queries on one pg client — pg prints a deprecation warning that this "will be
removed in pg@9.0". Worth a small follow-up before any pg upgrade.)

## Open questions

1. **Wording review.** Every word in Appendix A is a draft for the office's
   dentist. Nothing is usable in either office until someone with
   `tc.consult_content` approves it there, block by block.
2. **Sleep appliance has no default "If we wait".** None of the seven
   progressions is about sleep breathing; I did not attach "Worn teeth" to it
   because the appliance is not for grinding and the pairing reads as a
   clinical claim. Smile makeover also starts with none, as briefed. Want a
   sleep-specific progression, or leave it?
3. **"If we wait" fit lists** (which case types each progression can be
   swapped into) are my judgment — e.g. gum disease fits Implant and Gum
   health; worn teeth fits Clear aligners, Crown or bridge, Fillings and
   repairs and Smile makeover. Easy to change in one list.
4. **Personal note placement on the patient page** is CB-3's call; the
   builder says it is shown to the patient. Natural home: Welcome.
5. **Library location.** Settings → Consult content for admin/office, plus
   `/tc/consult-content` for everyone (read-only for tc). A hub card on
   `/admin` would make it more findable but changes a pinned card list — a
   later, deliberate edit if wanted.
6. **No history of wording.** One row per block with a version; the audit
   trail says who did what and when, but earlier wording is not kept. TE-1's
   append-only versions are the model if the dentist wants to see what was
   approved before.
7. **Video links** are validated and stored only; embedding (and a CSP for
   it) is a later slice.
8. **Carried from CB-1** and still open for CB-3: the patient payload must
   strip `presenterNotes`; the deck at `/tc/present` (untouched here) still
   ignores consent and does not read the consult.

## Staging walk for Beau (Roland, Stedi Test 2 = 12827)

Nothing here writes to Open Dental. Do steps 1–2 signed in as an admin or
office manager.

1. On staging.carein.ai pick **Roland**, open **Admin → Treatment Coordinator
   settings**, and choose **Consult content** in the left list. A yellow banner
   says how many blocks still need approval (28 at first). Every block says
   "CareIN's wording, not approved yet".
2. Click **Implant** in the case-type row to narrow the list. On "Thank you for
   meeting with us", "What is a dental implant?" and "A missing tooth", press
   **Read**, then **Approve as written**. Each now says "Approved by <you> on
   <today>" and the banner count drops by three.
3. Open the TC case for **Stedi Test 2** (or create one for 12827) and press
   **Consult builder**. At the top: "What kind of case is this?". Press
   **Implant**. Welcome, About your treatment and If we wait switch on and show
   the three approved blocks, word for word, with nothing to type in them. In
   **Next step**, "What happens next" is greyed out: "Waiting for an office
   manager to approve this wording", with a link to the library.
4. In **Personal note**, type a sentence. The top right goes Unsaved changes →
   Saving… → **Saved**.
5. **Reload the page.** Implant is still picked, the three blocks are still
   on, your note is still there, and the top right says **Saved**. (Optional:
   press **Gum health** — it asks before replacing your picks.)

## Review round 1

Independent review: PASS, RED, no blocking finding. Fix round on new commits
only. No pre-CB-T test was touched this round.

| Item | Change | Tests |
|---|---|---|
| **1** video link | `videoUrlProblem` (the shared rule the server enforces) now refuses any whitespace, control character, backslash or angle bracket in the RAW string before parsing (URL parsing would quietly strip a tab or turn `\` into `/`), then requires https, a host exactly in the allowlist (no look-alike, no trailing dot), no port, no login part, and **raw === parsed `href`**. Because the two must be equal, what is stored is the parsed href. | Shared: port, default `:443` (dropped by the parser → refused), tab inside, newline after, newline/space before, zero-width, backslash before `@`, `<script>` in the path, userinfo, two look-alike hosts, trailing dot, upper-case host, missing trailing slash, http, `javascript:`; four valid links stored as their href. Backend: a valid link stored as `new URL(x).href`; four probes refused over HTTP |
| **2** racing first approvals | `mutate` (and add-block) map Postgres `23505` to **409 `CONSULT_CONTENT_VERSION_CONFLICT`**. | Backend: the store's INSERT throws unique_violation once (the other approver committed in between) → 409, no audit row |
| **3** plain text | `plainTextProblem` also refuses C1 controls (U+0080–U+009F), bidi controls (U+202A–U+202E, U+2066–U+2069), zero-width (U+200B–U+200D, U+FEFF) and U+2028/U+2029. The web-address check no longer lists endings: it refuses `://`, `www.`, and a bare domain — word, dot, 2+ letters with no space after the dot, followed by `/`, space, punctuation or the end. "Dr. Smith", "e.g.", "The end." stay valid. **No shipped wording changed**: every shipped block passes, and the digest of every `key:hash` is unchanged (`0658e5f7…4b90`, pinned by a test). | Shared: each new character refused (block wording and the personal note); `yt.be/x`, `ourpractice.com`, `ourpractice.com today`, `…dentistry.`, `example://x`, `www.example` refused; six ordinary sentences accepted |
| **4** one-sentence stages | `isOneSentence`: exactly one closing mark, at the end, ignoring the full stops of Dr., Mr., Mrs., Ms., vs., e.g., i.e. | "Dr. Smith can help.", "Mrs. Lee and Mr. Day can help.", "…e.g. over months.", "…vs. fillings…" valid; "One. Two." and no ending refused |
| **5** save request case types | `ConsultBlockSaveRequest.caseTypes` refuses duplicates (no CHECK added). | Shared + backend (400 `VALIDATION_FAILED`) |
| **6** never discard office wording | The merge no longer falls back to CareIN's wording or drops a custom block. Stored office wording (or custom case types) that fails today's rules lists the block with **`attention: { problem, stored }`**, `content`/`contentHash` null, not usable ("This office's wording needs attention", the failing rule named, the stored text shown as plain text). Writes now read what they keep from the ROW, not the merged view, so Disable/Enable carry the stored wording and approval through byte for byte. **Approve is refused** for such a block (400 **`CONSULT_BLOCK_NEEDS_ATTENTION`**, new code) — approving wording that fails the rules cannot make it usable, so the honest answer is "fix it first"; it is untouched. Only Edit (which opens with the stored text) or "Use CareIN's wording" changes it. The builder never offers such a block. | Shared: flagged shipped and custom rows (bad wording, bad case type). Backend: approve refused; disable → enable keeps `own_content` and `approved_hash` exactly; a consult cannot use it; Edit fixes it; reset refused for a custom one. Client: chip, rule, stored text, no Approve, Edit prefilled; builder does not offer it |
| **7** builder before the library loads | The seven case types are disabled while the library is null, with "Loading this office's wording…"; on a failure, "Couldn't load this office's wording: …" and **Try again** (reloads the library). | Client: disabled + line + click saves nothing; failure + Try again calls the reload |
| **8** re-enable keeps approval | Recorded as intended in `routes/tc/consultContent.js` (`kept`) and `docs/TC_SCHEMA.md`: disabling hides a block without changing its wording, and an approval only counts while its stored hash equals the hash of the wording now. | (existing disable/enable test) |
| **9** FOR SHARE, two real sessions | Throwaway Postgres 16 (same cluster, restarted), as `carein_app`. Session A ran the store's exact `SELECT_KEYS_FOR_SHARE` statement in a transaction and held it 4 s. Session B, with `lock_timeout = 1s`: the **reset** UPDATE and the **disable** UPDATE each failed *canceling statement due to lock timeout*. B's disable without a timeout **waited**, and went through 2 ms after A committed (version 1 → 2). The cluster was stopped afterwards. | — |

**Vocabulary added this round (RED):** error code `CONSULT_BLOCK_NEEDS_ATTENTION`
(consumers: `consultContent.js`, `TC_CONSULT_ERROR_CODES` + `TC_CONSULT_ERROR`;
CB-1's key-equality test passes; the library page hides Approve for such a
block and shows the server message otherwise); `TcConsultBlock.attention`
(consumers: the shared merge, `consultBlockDisplayTitle`,
`consultEditableFromStored`, library card/editor, builder `slotsFor`);
`TcConsultBlock.content` / `contentHash` now nullable and `caseTypes` may be
empty (every reader updated — `tsc` is the check). `isOneSentence`,
`consultBlockDisplayTitle`, `consultEditableFromStored` exported.
`contract.gen.cjs` regenerated with the pinned toolchain.

**Test edits this round:** one CB-T test (added in this slice, not a pre-CB-T
test) changed its premise as item 6 asked:
`tests/tc-consult-content.test.ts` "the office's own wording replaces CareIN's;
stored wording that breaks the rules falls back, unapproved" → "…is KEPT and
flagged, never replaced" (old: `wording` "careIn"; new: `wording` "office",
`content` null, `attention` names the rule and holds the stored wording).

**Shipped wording:** unchanged. Appendix A stands as written.

**Gates this round (Node 22.23.5, pnpm 10.4.1):**

| Gate | Result |
|---|---|
| `node --check server.js` | ok |
| `node --test` | **5716 tests, 5713 pass, 0 fail, 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards green, **5716 / 5713 pass / 0 fail / 3 skipped** |
| `pnpm run check` | clean |
| `pnpm run test` | **268 files passed, 50 skipped; 3974 passed, 288 skipped** |

No Node 22 deserialize flake and no OOM kill this round.

## Appendix A — CareIN's shipped wording (for the dentist's review)

Every word a patient can read from CareIN's library, exactly as shipped in `new-dashboard/shared/tc/consultContent.ts`. Nothing here is usable in an office until that office approves it. "Fits" lists the case types a block can be used for; the template line shows what each case type starts with.

### Templates (what each case type starts with)

- **Implant**: `intro_implant` → `edu_implant` → `wait_missing_tooth` → `next_implant`
- **Clear aligners**: `intro_clear_aligners` → `edu_clear_aligners` → `wait_crowding` → `next_clear_aligners`
- **Crown or bridge**: `intro_crown_bridge` → `edu_crown_bridge` → `wait_cracked_tooth` → `wait_failing_filling` → `next_crown_bridge`
- **Gum health**: `intro_perio` → `edu_perio` → `wait_gum_disease` → `next_perio`
- **Sleep appliance**: `intro_sleep_appliance` → `edu_sleep_appliance` → `next_sleep_appliance`
- **Fillings and repairs**: `intro_general_restorative` → `edu_general_restorative` → `wait_decay` → `wait_failing_filling` → `next_general_restorative`
- **Smile makeover**: `intro_smile_makeover` → `edu_smile_makeover` → `next_smile_makeover`

### Implant

**Welcome** (`intro_implant`) — *Thank you for meeting with us*

> We put this page together so you can look over our visit at your own pace. It covers dental implants, an option many people choose to replace a missing tooth.
>
> Take your time. Write down any questions and bring them to us. There are no silly questions, and we are happy to go over anything again.

**About the treatment** (`edu_implant`) — *What is a dental implant?*

> A dental implant is a small post, usually made of titanium, that is placed in the jawbone where a tooth is missing. Over a few months, the bone can grow around the post and hold it firmly.
>
> Once it has healed, a crown that looks like a natural tooth is attached on top. An implant can often help you chew and smile with more confidence, and it does not lean on the teeth next to it for support.
>
> Implants are not right for everyone. Your dentist looks at your bone, gums and overall health to decide if an implant is a good fit for you.

**Next steps** (`next_implant`) — *What happens next*

> If you decide an implant is right for you, our team can help you schedule the first visit and explain each step along the way. Treatment usually happens over several visits, with time for healing in between.
>
> If you would like time to think, that is completely fine. Call or message us whenever questions come up.

### Clear aligners

**Welcome** (`intro_clear_aligners`) — *Thank you for meeting with us*

> This page sums up our talk about clear aligners, a way to gently move teeth into a new position using a series of clear, removable trays.
>
> Look it over whenever you like, and share it with anyone who helps you make decisions. If anything is unclear, just ask. We are glad to explain it again.

**About the treatment** (`edu_clear_aligners`) — *How clear aligners work*

> Clear aligners are thin plastic trays made to fit your teeth. Each set is shaped a little differently, so wearing them in order can slowly move teeth over time.
>
> Aligners are worn most of the day and night. They come out when you eat, drink anything other than water, and brush. Because they are removable, wearing them as directed makes a big difference in how well they work.
>
> After teeth move, a retainer is often used to help keep them in their new place. Your dentist can tell you if aligners are a good fit for your teeth.

**Next steps** (`next_clear_aligners`) — *What happens next*

> If you would like to move forward, the next step is often a set of scans or photos so your aligners can be planned. Our team can walk you through the timeline and answer your questions.
>
> If you need more time, that is fine. Reach out whenever you are ready.

### Crown or bridge

**Welcome** (`intro_crown_bridge`) — *Thank you for meeting with us*

> This page goes over what we talked about: protecting or replacing a tooth with a crown or a bridge.
>
> Read it at your own pace. If a question comes up later, write it down and ask us. We want you to feel comfortable with your choice.

**About the treatment** (`edu_crown_bridge`) — *Crowns and bridges*

> A crown is a cap that covers a tooth. It can help protect a tooth that is cracked, worn or weakened by a large filling, and it is shaped and colored to blend in with your other teeth.
>
> A bridge can fill the space left by a missing tooth. It is held in place by crowns on the teeth on each side of the space.
>
> A crown or bridge usually takes one or two visits. Your dentist can explain which choice may suit you and why.

**Next steps** (`next_crown_bridge`) — *What happens next*

> If you are ready to go ahead, our team can help you schedule your visit and explain what to expect that day.
>
> If you would like to think it over first, that is completely fine. Call or message us with any questions.

### Gum health

**Welcome** (`intro_perio`) — *Thank you for meeting with us*

> This page sums up our talk about gum health. Healthy gums help hold your teeth in place, so caring for them is an important part of caring for your smile.
>
> Take your time with it. If something is not clear, ask us. We are happy to go over it again.

**About the treatment** (`edu_perio`) — *About gum disease and deep cleaning*

> Gum disease is an infection of the gums and the bone that support the teeth. It often starts without pain, which is one reason regular checkups matter.
>
> A deep cleaning, sometimes called scaling and root planing, cleans below the gumline, where a regular cleaning does not reach. This can help the gums heal and fit more snugly around the teeth.
>
> After treatment, more frequent cleanings are often recommended to help keep the gums healthy. Your dentist and hygienist can explain what they see and what they suggest.

**Next steps** (`next_perio`) — *What happens next*

> If you decide to move forward, our team can help you schedule your treatment visits. Caring for your gums is ongoing, and we are here to help along the way.
>
> If questions come up first, we are glad to help. Call or message us whenever you like.

### Sleep appliance

**Welcome** (`intro_sleep_appliance`) — *Thank you for meeting with us*

> This page goes over our talk about a sleep appliance, a custom mouthpiece worn at night.
>
> Look it over at your own pace, and share it with anyone who helps you decide. If questions come up, write them down and ask us.

**About the treatment** (`edu_sleep_appliance`) — *How a sleep appliance works*

> A sleep appliance is a custom mouthpiece, a little like a sports guard, that is worn while you sleep. Some appliances gently hold the lower jaw slightly forward, which can help keep the airway more open.
>
> For some people, an appliance can help reduce snoring. It may also be one option for sleep apnea, alongside the care of your physician. Whether it is a good fit depends on what your physician and your dentist find.
>
> It can take a little time to get used to wearing one. Our team can help adjust it so it feels comfortable.

**Next steps** (`next_sleep_appliance`) — *What happens next*

> If you would like to move forward, the next step is often taking impressions or scans so your appliance can be made to fit. We may also work with your physician.
>
> If you would like time to think, that is fine. Reach out with any questions.

### Fillings and repairs

**Welcome** (`intro_general_restorative`) — *Thank you for meeting with us*

> This page sums up our talk about repairing teeth, such as fillings and other treatment that restores a tooth's shape and strength.
>
> Read it whenever you like. If anything is unclear, just ask. We are glad to explain.

**About the treatment** (`edu_general_restorative`) — *About fillings and tooth repairs*

> When part of a tooth is damaged by decay or wear, it can often be repaired. A filling replaces the damaged part with a material that can be shaped and colored to match the tooth.
>
> Small problems are usually easier to repair than large ones. Treating a tooth earlier can often mean a simpler visit.
>
> Your dentist can explain what they found and what kind of repair may work best.

**Next steps** (`next_general_restorative`) — *What happens next*

> If you are ready, our team can help you schedule a visit. Many repairs can be done in a single appointment.
>
> If you would like to think it over or have questions, call or message us whenever you like.

### Smile makeover

**Welcome** (`intro_smile_makeover`) — *Thank you for meeting with us*

> This page goes over our talk about ways to change how your smile looks. A smile makeover is planned around your goals, so your thoughts matter most here.
>
> Take your time looking it over. If questions or new ideas come up, bring them to us.

**About the treatment** (`edu_smile_makeover`) — *What a smile makeover can include*

> A smile makeover is a plan that can combine more than one treatment, such as whitening, bonding, veneers, crowns or straightening teeth.
>
> Before starting, your dentist talks with you about what you would like to change. Photos, scans or a preview may be used to help plan the look together.
>
> Every smile is different, and results vary from person to person. Your dentist can explain which options may fit your goals.

**Next steps** (`next_smile_makeover`) — *What happens next*

> If you would like to move forward, the next step is often a planning visit to talk through your goals in more detail. Our team can explain the steps and the timeline.
>
> If you need time to decide, that is perfectly fine. Reach out whenever you are ready.

### If we wait — progressions

Shown under every "If we wait" block (fixed, not editable): *This is a general example of how this kind of problem can change over time. It does not describe your own teeth. Your dentist can tell you what they see in your mouth.*

**A cracked tooth** (`wait_cracked_tooth`) — fits: Crown or bridge, Fillings and repairs

1. **Small crack.** A small crack may cause little or no pain at first.
2. **The crack grows.** Chewing can make a crack slowly grow deeper into the tooth.
3. **The nerve is reached.** If a crack reaches the nerve, the tooth can become sore and may need a root canal.
4. **The tooth splits.** A crack that keeps growing can split the tooth, and a split tooth sometimes cannot be saved.

**Worn teeth** (`wait_worn_teeth`) — fits: Clear aligners, Crown or bridge, Fillings and repairs, Smile makeover

1. **Early wear.** Early wear often makes the edges of teeth look a little flat or uneven.
2. **Thinner enamel.** As wear goes on, the hard outer layer can get thinner and teeth may feel sensitive.
3. **Chips and shorter teeth.** Worn teeth can chip more easily and may start to look shorter.
4. **Bigger repairs.** Heavy wear can lead to larger repairs to rebuild the shape of the teeth.

**A missing tooth** (`wait_missing_tooth`) — fits: Implant, Crown or bridge

1. **An open space.** Right after a tooth is lost, the space may not seem like a big problem.
2. **Teeth shift.** Over time, nearby teeth can tip or drift into the open space.
3. **Bone changes.** The jawbone where the tooth used to be can slowly shrink.
4. **The bite changes.** Shifting teeth and bone loss can change the bite and make replacing the tooth more involved later.

**Tooth decay** (`wait_decay`) — fits: Fillings and repairs, Crown or bridge

1. **Early decay.** Early decay is often small and may not hurt.
2. **Decay spreads.** Without treatment, decay can spread deeper into the softer layer of the tooth.
3. **The nerve is reached.** Decay that reaches the nerve can cause pain and may need a root canal.
4. **Infection or tooth loss.** Deep decay can lead to infection, and a badly damaged tooth sometimes needs to be removed.

**Gum disease** (`wait_gum_disease`) — fits: Gum health, Implant

1. **Inflamed gums.** Gums may look red or puffy and can bleed when brushing.
2. **Pockets form.** As gum disease goes on, spaces can form between the gums and teeth where germs collect.
3. **Bone loss.** The bone that supports the teeth can slowly be lost.
4. **Loose teeth.** With more bone loss, teeth can become loose and may eventually be lost.

**A large filling that is wearing out** (`wait_failing_filling`) — fits: Fillings and repairs, Crown or bridge

1. **Small gaps.** Over time, the edges of a large filling can wear and small gaps can form.
2. **Decay underneath.** Germs can get into these gaps and cause decay under the filling.
3. **The tooth weakens.** A tooth with a large, worn filling can crack or break more easily.
4. **Bigger treatment.** Waiting can mean a larger repair, such as a crown or a root canal, is needed later.

**Crowded teeth** (`wait_crowding`) — fits: Clear aligners, Smile makeover

1. **Hard to clean.** Teeth that overlap can be harder to brush and floss well.
2. **Plaque builds up.** Plaque can build up in tight spots and raise the chance of decay and gum problems.
3. **Uneven wear.** Crowded teeth can meet unevenly and wear down faster in some spots.
4. **More crowding.** Crowding can sometimes increase as teeth shift over the years.

