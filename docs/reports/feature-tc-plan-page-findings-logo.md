# CB-P2 — "What we found" and the office logo on the patient plan page (`feature/tc-plan-page-findings-logo`)

Cut from `origin/develop` 83b40fd5 (CB-P1 #405, CB-A #406). **RED lane**: a
tenant migration, new shared vocabulary (a snapshot key, routes, error codes,
audit types), a new public route on an internet-facing page, and one existing
test's exact counts changed. Committed locally in stages. **Not pushed, no PR.**

Beau ruled on 12/05: (1) the patient sees "What we found" on the plan page;
(2) an office logo upload, shown on the patient page.

Nothing here touches Open Dental, AI, SMS, the referral page,
`services/secureAccess/*` or the messaging adapters. No new dependency.

## What was built

### 1. "What we found" on the patient page

- **Snapshot.** `TcPlanPageContent` (still `.strict()`, still `schemaVersion: 1`)
  gains an OPTIONAL `findings`: an array of the builder's own `TcConsultFinding`
  (`{ text, teeth }` — 1–300 characters trimmed, teeth 1–32 / 101–120), 1 to 20
  items. It is the same data the Consult Builder's "What we found" editor stores
  in `tc_consults.findings` (labelled "Shown to the patient" there).
- **Built** by `buildPlanPageContent` only when the builder's `found` section is
  on AND there is at least one finding. Otherwise the key is absent — never an
  empty list (the schema refuses `[]`). `routes/tc/planPages.js gather` now passes
  the stored findings.
- **Nothing else enters**: no presenter notes, no internal field, no name, no
  PatNum. A stray key inside a finding fails to parse.
- **Rules.** The builder enforces only trim + length + tooth range on findings
  (no `plainTextProblem`), so the snapshot enforces exactly that; every value is
  escaped by the renderer.
- **Drawn** as `<section data-section="found"><h2>What we found</h2><ul><li>…`
  after the welcome and before "About your treatment", the plan and the fees
  (the consult's own section order). Teeth print with the shared `teethText`
  ("(tooth #30)", "(teeth #3, #14)", a primary tooth as its letter). No new CSS
  in `PLAN_PAGE_CSS`.
- **Preview** shows it (same builder, same renderer). `previewHash` covers it
  automatically; an edit after the preview is refused 409
  `PLAN_CHANGED_SINCE_PREVIEW`.
- **Old versions.** A snapshot without the key parses and draws byte for byte as
  before, pinned against the sha256 of develop 83b40fd5's renderer output for a
  fixed CB-P1 snapshot (backend and vitest), and its `planPageContentHash` is
  unchanged.
- The CB-A "Accepted plan" record draws the snapshot with the same renderer, so a
  version that carries findings shows them there too.

### 2. Office logo

- **Storage.** Reuses the print-template logos' store
  (`services/tc/printAssetStore.js`, private `print-assets` container, managed
  identity, no SAS): new `putOfficeLogo` with an office-scoped key
  `tenant/<slug>/tc/office-logo-<office>/<uuid>.<png|jpg|webp>`; reads use the
  existing `getLogo`.
- **Metadata** in a new tenant table `tc_office_logos` (migration
  `1797200000000_tc_office_logos`): one row per office — `logo_id` (new on every
  upload), `blob_key`, `content_type`, `byte_size`, `updated_by/at`. CHECKs: office
  format, type ∈ png/jpeg/webp, size 1–512000, key shape (office-scoped, no
  `.svg`), actor. App role: SELECT, INSERT, DELETE, UPDATE of the logo columns
  only (never `office_id`). `down()` refuses while any office has a logo.
  A migration was needed: no per-office image record existed (print logos are
  per template type).
- **Routes** (`routes/officeLogos.js`, mounted by `adminOfficeSettings.js` at
  `/api/admin/office-settings/office-logos`): the existing Office settings gate —
  `requirePermission('admin.all')` at the server.js mount — plus `requireModule('tc')`.
  - `GET /` — every office of the session tenant, logo summary or null,
    `storageConfigured`.
  - `POST /?office=` — multipart, exactly one field `file`; any other field or a
    second file is 400. Office from `?office=` via `requireOffice` (session
    tenant's offices). Replace = same route.
  - `POST /remove?office=` — strict `{}`.
  - `GET /image?office=` — the bytes for the card (`private, no-store`, nosniff).
  - The answer is the logo **as read back** (500 `SAVE_NOT_CONFIRMED` otherwise).
- **Validation.** Type from MAGIC BYTES only (`officeLogoInspect` in
  `shared/tc/officeLogo.ts`, bundled into the contract): PNG signature, JPEG
  `FFD8FF`, `RIFF…WEBP`. SVG, GIF, HTML, a spoofed content type or extension are
  refused 415; the stored type is the one found. Width/height read from the
  image header (PNG IHDR, JPEG SOF, WEBP VP8/VP8L/VP8X) — 0 or over 4096 px a
  side is refused 415. Over 500 KB is 413 (multer limit + re-check). No
  re-encoding, no dependency. The page also caps the image by CSS
  (220 × 80 px).
- **Audit** inside the save transaction (failed audit = nothing saved):
  `tc_office_logo`, resource = logo id, office, `prior_state` `logo_none` |
  `logo_set`; CREATE / UPDATE (replace) / DELETE (remove). No filename, no key.
- **UI.** A new "Office logo" card on Admin → Office settings
  (`pages/admin/OfficeLogoPanel.tsx`), one row per office: preview (fetched with
  auth as an object URL), Upload / Replace, Remove, the server's refusal sentence,
  and a note when storage is not set up (upload disabled). Client helpers:
  `features/tc/officeLogoApi.ts` and `api.getOfficeLogos()`.
- **On the plan page.** When the version row's office has a logo and storage is
  configured, the header becomes
  `<header><style>.logo{…}</style><img class="logo" src="/api/webhooks/plan-page/p/logo?t=…&v=<logoId>" alt=""><p class="office">…`.
  The office name stays (alt is empty because the name follows). No logo → the
  header is byte for byte as before (pinned).

## Choices

1. **Logo route: option (b)** — `GET /api/webhooks/plan-page/p/logo?t=&v=` under
   the plan page router, needing a **live link AND its session for that version**
   (the photos' rule). Reasons: no new pre-session surface on a PHI page, and
   "revoked / expired / no session → no logo" falls out of the existing engine.
   Consequence: the code page (before the code) shows the office name only, as
   today. The office comes **only** from the token's version row; `v` busts the
   cache and selects nothing; any `office`/`key` query is ignored (tested).
   Before serving, the stored bytes are re-inspected and must still be the stored
   type (else 502). Served with the exact stored `Content-Type`, nosniff, and the
   engine's strict headers/CSP (unchanged: `img-src 'self'`).
2. **Caching: `Cache-Control: private, max-age=300`.** Private because the URL
   carries the link token (no shared cache may keep it); short so a replaced logo
   shows within five minutes even where `v` did not change in a cached page. The
   page itself stays `no-store`.
3. **Current logo at view time, not frozen.** A logo is the office's identity,
   not part of the quote, and a re-brand should show on live links. Each office
   can only ever see its own row, so freezing bought no safety.
4. **Auditing the public logo fetch:** refusals (no session) are audited
   `tc_plan.page_logo_view` UNAUTHORIZED; a served logo is not (not PHI; avoids a
   second row per page view). Dead links are audited by the existing resolve path.
5. **Emails and the printable record:** the logo is **not** added to the link
   email, the code email or the "Accepted plan" record. Email would need a hosted
   public image or CID attachments through the messaging adapters (not trivial,
   and those files are out of bounds); the record has its own `img-src`-free CSP.
6. **Replace/remove leave the old blob** in the container (no delete permission
   is used — the print-logo rule). Unreferenced bytes only.

## New vocabulary and consumers (grepped)

| Value | Kind | Consumers |
|---|---|---|
| `findings` (optional) | `TcPlanPageContent` key | `buildPlanPageContent`, `renderPlanPageDocument`, `planPages.js gather`, `planPageContentHash` (generic), the accept record (via the renderer), tests; `docs/TC_SCHEMA.md` |
| `found` | `data-section` on the page | renderer only (tests read it) |
| `logoSrc` option, `PLAN_PAGE_LOGO_CSS` | renderer API | `planPageWebhooks.js planDocument`, tests |
| `tc_office_logos` + columns | tenant table | migration, `routes/tc/officeLogoStore.js` (`COLS` pinned equal to the migration), `officeLogos.js`, `planPageWebhooks.js`, docs |
| `image/png`, `image/jpeg`, `image/webp` | `OFFICE_LOGO_CONTENT_TYPES` | migration CHECK (pinned equal), `officeLogoInspect`, `printAssetStore.putOfficeLogo`, card `accept=` |
| `/api/admin/office-settings/office-logos[/remove\|/image]` | routes | `adminOfficeSettings.js` (mount + header), `lib/api.ts getOfficeLogos`, `officeLogoApi.ts`, `admin-office-settings.test.tsx` stub |
| `GET /api/webhooks/plan-page/p/logo` | public route | `planPageWebhooks.js` (under the existing mount — no `server.js` change), the renderer's src |
| `OFFICE_LOGO_INVALID_UPLOAD`, `_TOO_LARGE`, `_TYPE_NOT_ALLOWED`, `_UNREADABLE`, `_STORAGE_UNAVAILABLE`, `NO_OFFICE_LOGO` | error codes | `TC_OFFICE_LOGO_ERROR_CODES` / `TC_OFFICE_LOGO_ERROR`, `officeLogos.js`; the client shows the server's sentence |
| `tc_office_logo`, `tc_plan.page_logo_view` | audit resource types (no CHECK) | `officeLogos.js`, `planPageWebhooks.js` |
| `logo_none`, `logo_set` | prior_state slugs | already used by print templates; fit the CHECK |
| `office-logo-<office>` | blob key entity | `putOfficeLogo`, migration key CHECK (pinned by test) |

`CaseStatus`, office keys, module names, office setting keys, link kinds,
CommType DefNums: unchanged. `server.js` mount table: unchanged.

## Existing-test edits (exact-list premise: the Office settings page's requests)

`new-dashboard/tests/admin-office-settings.test.tsx`:
- The stubbed fetch answers `GET …/office-logos` (new branch).
- "draws every per-office switch…": `calls.length` **11 → 12**; the expected GET
  list gains `office-logos`.
- "does not show the global settings…": **11 → 12**.
- "follows the practice's modules" (TC only): **10 → 11**. Voice-only stays `[]`.

`new-dashboard/tests/tc-plan-page.test.tsx`: new `describe` appended; **no
existing assertion changed**. No backend test changed.

## Tests added

- `backend/routes/tc/tcPlanPageFindingsLogo.test.js` (11, through the CB-P1
  harness): findings frozen + escaped (XSS probe) + placed before treatment/fees;
  preview hash covers findings (409 after an edit); section off / empty → no
  key; strict schema refusals; **old snapshot byte-identical** (golden hash from
  83b40fd5); **no-logo page byte-identical** header; logo header + route (type,
  nosniff, `private, max-age=300`, CSP unchanged, replace → new `v` and current
  bytes); bad stored bytes → 502; **office B never gets office A's logo** (query
  params ignored); no session / expired / revoked → neutral, no blob read.
- `backend/routes/officeLogos.test.js` (10): upload/read-back/audit, replace,
  preview bytes, remove, idempotent remove, strict remove body; **SVG** (as SVG and
  claimed as PNG), HTML-as-JPEG, GIF, oversize dimensions, zero dimensions,
  **oversize file**, two files, wrong field, extra text field, no file — all
  refused by name with nothing stored; office isolation and `INVALID_OFFICE`;
  **wrong roles** (`tc`, `office`, `hygiene` → 403); no tc module → 403; storage
  unset → 503; no OD / no `SELECT *` / no body office.
- `backend/test/officeLogoMigration.test.js` (6): table, CHECKs equal the
  contract, key CHECK admits exactly `putOfficeLogo`'s keys, grants, down guard,
  numbering.
- `new-dashboard/tests/admin-office-logo.test.tsx` (5): list through the
  practice's door; **upload (one multipart `file` to `?office=`), replace, remove**;
  refusal shown; >500 KB stopped client-side; storage unset.
- `new-dashboard/tests/tc-plan-page.test.tsx` (+5): builder, renderer escaping
  and order, golden hash, strict refusals, **the preview frame shows "What we
  found"**.

**Real Postgres 16** (throwaway cluster on port 55432, CI's role setup,
`migrate.js up` + `migrate-tenant.js up`, all migrations): as `carein_app` a
valid row inserted; duplicate office, `image/svg+xml`, a `.svg` key, 512001
bytes and `Valley` were each refused by their CHECK; the store's exact upsert
ran; `UPDATE … SET office_id` was refused (42501); the store's SELECT ran.
`migrate-tenant.js down` **refused** while a logo existed; after the app role
deleted it, down dropped the table and up restored it. Cluster stopped and its
directory deleted. Not wired into CI.

## Gates (Node 22.23.5, pnpm 10.4.1 via corepack; merge tree = HEAD, origin/develop 83b40fd5 already contained)

| Gate | Result |
|---|---|
| `git fetch origin develop:… && git merge --no-edit origin/develop` | Already up to date |
| backend `npm ci` | ok |
| `node --check server.js` | ok |
| `node --test` | **5876 tests · 5873 pass · 0 fail · 3 skipped** |
| `node scripts/shard-runner.mjs` | run 1: shard 1 hit the Node 22 IPC flake (`Unable to deserialize cloned data`, `routes/platform.test.js`) on the first attempt and its retry → exit 1. Isolation: `node --test routes/platform.test.js` **31/31 pass**. Run 2: **4 shards green, 5876 · 5873 pass · 0 fail · 3 skipped** (shard 1 needed its built-in one re-run on the same file) |
| new-dashboard `pnpm install --frozen-lockfile` | ok |
| `pnpm run check` | clean |
| `pnpm run test` | **271 files passed, 50 skipped (321) · 4024 passed, 288 skipped (4312)** — includes `tc-contract-bundle` |

`contract.gen.cjs` regenerated with the pinned command from `new-dashboard/`.
Whitespace check: `git diff --shortstat 83b40fd5...HEAD` vs `--ignore-all-space
--ignore-blank-lines`: 2368/48 vs 2367/47 (the CRLF `lib/api.ts` lines were
written CRLF).

## Staging walk for Beau (Roland, Stedi Test 2 = 12827)

Nothing here writes to Open Dental. Needs the plan page switch ON for Roland.

1. **Logo.** Admin → **Office settings** → **Office logo**. Next to **Roland**,
   press **Upload logo** and pick a PNG or JPEG under 500 KB. The preview shows
   it. Try an `.svg` file: a red line says "A logo must be a PNG, JPEG or WEBP
   image (not SVG)" and nothing changes. (If it says logo storage is not set up,
   see Needs-Beau below.)
2. **Findings.** Open the TC case for **Stedi Test 2 (12827)** → **Consult
   builder** → **What we found**. Add two findings (one with teeth, e.g. "3, 14").
   Wait for **Saved**. Under **Send to patient**, press **Preview**: "What we
   found" appears after the welcome and before the plan, with "(teeth #3, #14)".
3. **Send and open.** Send to your own address, open it on your phone, enter the
   code. The top of the page shows the Roland logo above the office name, and
   "What we found" is there. Then remove the logo in Office settings and reload
   the page: just the office name, as before. Riley's link never shows Roland's
   logo.

## Needs Beau / open questions

1. **Logo storage must exist in the environment.** The `print-assets` container
   (`TC_PRINT_ASSETS_BLOB_CONTAINER`, default `print-assets`, on
   `TC_BLOB_ACCOUNT_URL`) — the CO-3 notes said it did not exist yet anywhere.
   Without it, upload answers 503 "Logo storage is not set up" and the page just
   shows the name. Creating it (and giving the app's identity write on it) is an
   Azure step, out of this slice.
2. **Pre-deploy previews.** A preview opened before this deploys and sent after
   it will be refused once with "The plan changed after your preview" if the
   consult has findings (they now enter the snapshot). Previewing again fixes it.
   Versions already sent are unchanged.
3. **"What we found" is on by default in new consults** (CB-1's default
   sections), so any consult with findings will now show them to the patient on
   its next send. That is the ruling; flagging it for the TCs.
4. **Findings wording rules.** The builder allows any plain text (no
   `plainTextProblem` check on findings, unlike the personal note). It is
   escaped, so safe, but a TC could still type internal wording. Adding the
   plain-text rule to the builder is a separate, small slice if wanted.
5. **Developer Console door.** The logo card is on the practice's Admin →
   Office settings only, not on `/platform`.
6. **Emails / printable record** carry no logo (choice 5).
7. **CLAUDE.md** is not updated (out of bounds); its mount table has no
   `/api/webhooks/plan-page` row (open since CB-P1).
8. **Old logo blobs** are not deleted on replace/remove.
