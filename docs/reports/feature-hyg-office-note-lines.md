# HN-1 — Office note wording for Done-today items

Branch `feature/hyg-office-note-lines`, cut from `origin/develop` at `b98bcbe` and **rebased onto `23cf671`** (the #369 merge). **Lane: RED** — a tenant
migration, a change to the shared hyg contract, wording that reaches Open Dental inside the note a
human approves and Sends, and an edit to `.github/workflows/build-test.yml`.

**What it does.** Each office can save one optional line of wording per "Done today" item. When a
hygienist ticks that item, the office's line is added to the visit note. First use: Fluoride →
`5% sodium fluoride varnish applied.` Nothing is seeded, and nothing prints until an admin saves a
line **On**. This adds no Open Dental call of any kind. The line reaches the chart only inside the note
a human previews, stages and Sends, so review-then-send is unchanged.

---

## Step 0 — inventory (nothing blocked)

**a) Where `renderVisitNote` runs, and the preview == staged pin.**
- **Server.** Only one path composes the note:
  - `POST /api/hyg/visit/:aptNum/staged-writes` (`routes/hyg/visit.js`) calls `composer.compose('note', …)`.
  - That calls `composeRaw`, then `noteTemplateLines`, then `contract.renderVisitNote` (`stagedWriteComposer.js`), using the committed bundle `backend/hyg/contract.gen.cjs`.
  - `compose()` runs every line through `sanitizeForOd`, then **rebuilds** `payload.text` from the sanitized preview lines. Send posts `payload.text` as stored, so preview, staged bytes and sent bytes are the same string.
  - No other caller composes a note: retry re-sends the same words, and perio and the addendum have their own composers.
- **Client.** There is **no client-side note render.** The visit page shows the server's staged `preview` array (`StagedWritesTray.tsx`). The client imports `noteTemplates.ts` only for chip rows and labels.
  - So the office lines run through **one** renderer on the server, and the client shows exactly those bytes.
  - The brief asked for "the visit payload carries the same list so the client preview renders the identical text". That would have added a second render site with nothing to read it, so I **did not add it** (deviation 1 below).
  - The settings page's sample note *does* call the same shared `renderVisitNote`.
- **Pins.** These tests pin preview == payload == sent:
  - `autonoteParity.test.js` — "THE PREVIEW IS THE WRITE still holds for a templated note"
  - `hygSend.test.js` — the payload Open Dental saw
  - `hygAddendum.test.js`
  - New: `hygNoteLines.test.js` pins preview == `hyg_staged_write.payload.text` == the GroupNote body Open Dental received, **with an office line in it**.

**b) Visit types with and without an assessment line.**

| Has an `assessment` node → the line goes directly under it | No assessment node → the line goes at the end of the body, before the plan / RTC line |
| --- | --- |
| adult_prophy_np, adult_prophy_recall, child_prophy_np, child_prophy_recall, perio_maint, srp, srp_quad_1–4 (retired), fmd, d4346 | sealant (after `Findings:`, before `P:`), laser (after "No adverse reactions…", before `RTC:`), fl2 (after its `A:` text — but see the skip rule) |

- **FMD / 4346.** The template's `assessment` node is the unprefixed `STE: HTE: Cavitron and hand scaled…` line, *not* the literal `A:  FMD needed…` text line. The office line goes under the `STE/HTE` line, because that is the line the rule names.
- **Fl2.** Its template already says `A:  5% sodium fluoride varnish applied.`, so the Fluoride line is **skipped** there.
- One rendered example per visit type is in the section below.

**c) The CO-3 print-templates pattern, and what HN-1 copies.**
- **Storage.** `tc_print_templates` holds at most one row per (office, type). No row means the shipped default. Grants are SELECT/INSERT/UPDATE with no DELETE. HN-1 copies this; "no row" means "no line".
- **Gate.** CO-3 mounts `/api/platform/print-templates` behind `requirePermission('admin.all')` in `server.js`, for both GET and PUT. HN-1 follows the brief instead:
  - Routes live in the hyg namespace at `/api/hyg/admin/note-lines`, behind the mount's `requireModule('hyg')` and `requireReadWrite('hyg.read','hyg.write')`.
  - **GET** = hyg read access.
  - **PUT** additionally requires `requirePermission('admin.all')` inside the router, the same permission the print-templates PUT uses.
- **Audit.** CO-3 writes one row per change: `resource_type` + `'<office>:<type>'` + a `prior_state` slug, never the wording. HN-1 does the same: `hyg_note_line`, `'<office>:<trigger>'`, and `prior_state` `'<was>:<now>_<len>'` (for example `none:on_35`). That holds only trigger, on/off and length.
- **Hub.** CO-3 is a Practice-settings card. HN-1 is a Module-settings card under a new **Hygiene** sub-heading on `/admin`, shown only to practices entitled to `hyg`. There is no nav tab.

**d) The sanitizer.** `backend/utils/sanitizeForOd.js` maps smart quotes, en/em dashes, ellipsis, bullet/middot and exotic spaces to ASCII.
- The PUT refuses any text where `sanitizeForOd(text) !== text`, with **400 `HYG_NOTE_LINE_NOT_OD_SAFE`**. So an office line passes the sanitizer unchanged or is refused.
- On top of that, the contract refuses non-printable-ASCII with `HYG_NOTE_LINE_NOT_ASCII` (deviation 3).

**e) Migration number and bundle.**
- Newest tenant migration on `origin/develop`: **1795800000000** at authoring time. **At push: 1795900000000**_tc_referral_page_codes_transactional (#369, merged `23cf671`); this branch is rebased onto it.
- No remote branch carried 17959+ when the branch was cut. At push, open PRs #369 (1795900000000) and #370 (1796100000000) were the only other tenant migrations in flight; see Follow-ups.
- **This PR uses 1796200000000** (reassigned from 1796000000000). #370's 1796100000000 merges first, and the migrator refuses a lower number applied after a higher one.
- After the rebase, **both** bundles were regenerated with the pinned command from `new-dashboard/` (after `pnpm install --frozen-lockfile`): `backend/tc/contract.gen.cjs` (which #369 regenerated) and `backend/hyg/contract.gen.cjs`. Both came out **byte-identical** to what is committed, so neither needed a change. Neither was edited by hand.

---

## What changed

| Area | File(s) |
| --- | --- |
| Shared vocabulary | `new-dashboard/shared/hyg/noteLines.ts` (new): `HygNoteLineTriggerSchema` / `HYG_NOTE_LINE_TRIGGERS` (11, in DONE_TODAY_OPTIONS order), labels, the suggestion, **`doneTodayTrigger()` — the one chip→trigger mapping** (`srp-*`→srp, `laser-*`→laser, `polish`→none), text rules, and the route schemas |
| Renderer | `noteTemplates.ts`: `RenderNoteInput.officeNoteLines?` (**optional**, so every existing caller and fixture is untouched). Placement, ordering and the skip rule. With no lines, `out` is never touched |
| Migration | `backend/migrations-tenant/1796200000000_hyg_note_lines.js`: PK (office_id, trigger), inline CHECKs (office format; the 11 trigger literals; text 1–200, non-blank, no `\x01-\x1f\x7f`; updated_by), `enabled` NOT NULL DEFAULT false, carein_app SELECT/INSERT/UPDATE only, `down()` drops the table |
| Store | `backend/services/hyg/noteLineStore.js`: three fixed statements, office in every WHERE, no DELETE |
| Routes | `backend/routes/hyg/noteLines.js`, mounted at `/api/hyg/admin/note-lines` in `routes/hyg/index.js` |
| Note wiring | `routes/hyg/visit.js` stage route loads `noteLineStore.onLinesFor(pool, office)` for the **note kind only**. `office` is the router's validated `?office=`, and `loadForMutation` found this visit under that office. It is never read from a body. `stagedWriteComposer.js` passes the lines to the renderer |
| Client | `pages/AdminHygNoteWording.tsx`, route `/admin/hyg-note-wording` (inherits `/admin` → admin.all), hub card in `settingsHub.ts` plus a Hygiene block in `Admin.tsx`, `fetchNoteLines` / `saveNoteLine` in `features/hyg/api.ts` |
| CI | `build-test.yml`: new step **"hyg note lines verification (real CHECKs, grants, down/up)"** running `scripts/hyg-note-lines-verify-queries.js` (**.github edit — RED, disclosed**) |

**Guardrails, as checked.**
- **No Open Dental.** The settings routes ran against the harness's recording OD client: `client.calls` and `client.writes` were both `[]`. `hygNoOdWrites` now also pins that `noteLines.js` has exactly `GET /` and `PUT /:trigger` and names no visit store, writer or OD handle.
- **Offices never cross.** Two offices hold different lines; the roland note contains only roland's and the valley note only valley's (in the harness and in real Postgres).
- **Retired chip.** `polish` maps to no trigger.
- **Untouched areas.** CommType DefNums, `normalizeCall` and the call store are unchanged. No AI. No `.env`. No `SELECT *`.

**Shared-vocab readers — no behaviour change:**
- `DONE_TODAY_OPTIONS` itself is unchanged.
- Readers checked: `stagedWriteComposer.js` (labels only), `tcHandoffClient.js`, `RouterSlip.tsx`, `CheckoutAlert.tsx`, `CheckoutWorkup.tsx`, `addendum.js`. All have **zero diff** against develop.
- `RenderNoteInput` gained one optional field.
- The after-Send addendum path (`composeAddendum`) is untouched.

### Deviations from the brief

1. **No `officeNoteLines` on the visit payload.** The client never renders the note, as explained in Step 0 a.
2. **The generic note (visit type not chosen) prints no office lines.** It doesn't go through `renderVisitNote`, and the rule is a template rule.
3. **ASCII-only wording.**
   - The composer promises the note is ASCII, and `autonoteParity` asserts it. The sanitizer passes characters like `°` or `é` unchanged, so they would get past the sanitizer check alone.
   - These are refused with their own code, `HYG_NOTE_LINE_NOT_ASCII`.
   - Line breaks and tabs get `HYG_NOTE_LINE_CONTROL_CHAR`. Empty text gets `HYG_NOTE_LINE_EMPTY`. More than 200 characters is refused by the body schema as `INVALID_BODY`.
4. **The audit row is written after the save, not inside one transaction.** The hyg test harness and routes have no transaction helper, so this follows the hyg Practice-staff page's pattern: save, read back, then audit fail-closed. If the audit write fails after the save, the answer is **500 `SAVED_AUDIT_FAILED`**, which says the change *was* saved.
5. **The "same sentence" skip** splits each note line into sentences — after `.` or `:` followed by whitespace, and at the note's two-space separator — then compares them case-insensitively, ignoring a trailing period and surrounding spaces.
   - One side effect: a line whose whole text matches a sentence already in the note (for example `Same`, which the O: line already says) is skipped. That is the rule working as designed.
   - Two triggers with identical wording print it once.

### Disclosed edits to existing tests (each with its reason)

| File | Edit | Why |
| --- | --- | --- |
| `backend/routes/hyg/hygNoOdWrites.test.js` | Added `noteLines.js` to the one-mutating-file allow-list, **plus** a new companion pin (the item-35 precedent): exactly `get '/'` and `put '/:trigger'`, and no `visitStore` / `odWriter` / `odOffices` / `getOdOffice` / `resolveHygOd` / `api*Raw` | The guard's own comment says a second writer must be a deliberate, reviewed act. This is that act, and the pin is its price |
| `backend/test/referralSecurePageMigration.test.js` | **None in the final diff.** I relaxed its "is the newest" pin before rebasing; #369 had already rewritten it ("sorts directly after" per directory), so I took develop's version on rebase | — |
| `backend/scripts/referral-secure-page-verify-queries.js` (a CI verifier, not a unit test) | New **Part G**: when 1796200000000 is the newest and `hyg_note_lines` is empty, run its real `down()`, run Part F (and, through it, Part B) beneath it, then its real `up()`. Otherwise it SKIPs, says so, and runs F/B as before | Without this, adding HN-1 would make Parts F and B SKIP silently. This is the same nesting #369 used to keep B running under F |
| `backend/routes/hyg/hygTestUtils.js` (harness, not a test) | Taught `FakeHygDb` the three `hyg_note_lines` statements and their CHECKs | The fake throws on any SQL it hasn't been taught. The same three statements run against real Postgres in the verify script |

The parity fixtures (`autonoteParity.test.js`, `hygSrpMultiQuad.test.js`) are **untouched** and pass: with no lines, every visit type renders byte-identically.

---

## Rendered examples — Fluoride line ON, Fluoride chip ticked, one per visit type

Made-up input: every graded row blank, recall 6 months, Done today = Fluoride, office line `5% sodium fluoride varnish applied.` ON. This is the shared renderer's output.

### Adult Prophy NP (`adult_prophy_np`)

```text
S:  Patient presents for new pt appointment.  Chief complaint: 

O:  Reviewed medical history with patient.

A:   STE:   HTE:   Polished, flossed, scaled as needed.  Dr. performed comp exam.  Findings: 
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

OH: 
Perio status: 
Bone Loss: 
Plaque: 
Calculus: 
Bleeding: 
Stain: 
Mallampati: 
RTC: 
```

### Adult Prophy Recall (`adult_prophy_recall`)

```text
S:  Patient presents for recall appointment.  Chief complaint: 

O:  Reviewed medical history with patient.  Same

A:   STE:   HTE:   Polished, flossed, scaled as needed.  Dr. performed periodic exam.  Findings: 
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio: 
Plaque: 
Calculus: 
Bleeding: 
Stain: 
Mallampati: 
RTC: 
```

### Child Prophy NP (`child_prophy_np`) — the `, FL2TX` suffix is unchanged

```text
S:  Patient presents for new pt appointment.  Chief complaint: 

O:  Reviewed medical history with patient.

A:   STE:   HTE:   Polished, flossed, scaled as needed, FL2TX.  Dr. performed comp exam.  Findings: 
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

OH: 
Plaque: 
Calculus: 
Bleeding: 
Stain: 

Pediatric behavior: 

RTC: 
```

### Child Prophy Recall (`child_prophy_recall`)

```text
S:  Patient presents for recall appointment.  Chief complaint: 

O:  Reviewed medical history with patient.  Same

A:   STE:   HTE:   Polished, flossed, scaled as needed, FL2TX.  Dr. performed periodic exam.  Findings: 
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

OH: 
Plaque: 
Calculus: 
Bleeding: 
Stain: 

Pediatric behavior: 

RTC: 
```

### Perio Maint (`perio_maint`)

```text
S:  Patient presents for perio maintenance appointment.  CC: 

O:  Reviewed medical history with patient.  Same

A:   STE:   HTE:   Polished, flossed, scaled as needed.
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio Class: 
Perio chart updated: 
Plaque: 
Sub Calculus: 
Supra Calculus: 
Bone Loss: 
Bleeding: 
Stain: 
Mallampati class: 
Findings: 

RTC: 
```

### SRP (`srp`, quad 1 picked)

```text
S:  Patient presents for SRP appointment.  CC: 

O:  Reviewed medical history with patient.  Same
SRP needed due to bone loss: 

A:   STE:   HTE: 
    5% sodium fluoride varnish applied.

Perio class: 
Perio chart updated: 
Anesthetic sites: PSA, MSA, ASA, 30 short. Topical anesthetic gel benzocaine 20%.
Anesthetic: 
Total Carps: 
Cavitron and hand scaled Quad 1
Calculus: 
Plaque: 
Bleeding: 
Inflammation: 

P:  Return for Recall in 6 months

RTC: 
```

### SRP Quad 1–4 (retired types, still rendered for slips that hold them)

These are identical to SRP above, apart from the quad number and the upper/lower sites sentence. The office line sits directly under `A:   STE:   HTE: ` in all four. Example, Quad 3:

```text
S:  Patient presents for SRP appointment.  CC: 

O:  Reviewed medical history with patient.  Same
SRP needed due to bone loss: 

A:   STE:   HTE: 
    5% sodium fluoride varnish applied.

Perio class: 
Perio chart updated: 
Anesthetic sites: IA, LB, Mental, Anterior Infiltration, 30 short. Topical anesthetic gel benzocaine 20%.
Anesthetic: 
Total Carps: 
Cavitron and hand scaled Quad 3
Calculus: 
Plaque: 
Bleeding: 
Inflammation: 

P:  Return for Recall in 6 months

RTC: 
```

### Sealant (`sealant`) — no assessment node: end of body, before `P:`

```text
S:  Patient presents for sealant appointment.  Chief complaint: 

O:  Reviewed medical history with patient.  Same

A:  Teeth isolated, etched, rinsed and dried. Sealant placed and light cured. Occlusion checked.
Findings: 
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

RTC: 
```

### Laser (`laser`) — no assessment node and no plan: end of body, before `RTC:`

```text
Laser Periodontal Therapy, bacterial reduction with CO2 laser.
Quadrants: 
1.5/20 HZ @ .7 watts, PW 100mm handpiece, perio insert with perio tip, 30 sec or less per tooth.
No adverse reactions. Post op instructions given. Laser safety glasses worn.
    5% sodium fluoride varnish applied.

RTC: 
```

### FMD (`fmd`) — under the template's assessment node (the STE/HTE procedure line)

```text
S:  Patient has irritated gum tissues causing bleeding and sensitivity.

O:  Reviewed medical history with patient.  Same
Inflammation/bleeding: 

A:  FMD needed to get gums to ideal health.

P:  FMD

STE:   HTE:   Cavitron and hand scaled full mouth, flossed and checked.
    5% sodium fluoride varnish applied.

OH: 
Perio: 
Calculus: 
Plaque: 
Bleeding: 
Stain: 
Mallampati: 

Pediatric behavior: 

RTC: 
```

### 4346 (`d4346`)

```text
S:  Patient has irritated gum tissues causing bleeding and sensitivity.

O:  Reviewed medical history with patient.  Same
Inflammation/bleeding: 

A:  4346 needed to get gums to ideal health.

P:  4346

STE:   HTE:   Cavitron and hand scaled full mouth, flossed and checked.
    5% sodium fluoride varnish applied.

OH: 
Perio: 
Calculus: 
Plaque: 
Bleeding: 
Stain: 
Mallampati: 

Pediatric behavior: 

RTC: 
```

### Fl2 (`fl2`) — line SKIPPED: the note already says the sentence

```text
S:  Patient presents for fluoride application.  Chief complaint: 

O:  Reviewed medical history with patient.  Same

A:  5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

RTC: 
```

In a staged note, the medical-history line, the treatment block and the typed-name block are added by the composer exactly as before. The office line sits inside the template's lines, ahead of those.

---

## Tests and checks

| Check | Result |
| --- | --- |
| `pnpm run check` (tsc --noEmit, strict) | **clean, 0 errors** |
| `pnpm run test` (vitest, after rebase) | **243 files passed, 45 skipped; 3483 tests passed, 272 skipped, 0 failed** (includes both contract-bundle byte-compares) |
| Backend `node scripts/shard-runner.mjs` (after rebase) | **5338 tests: 5335 pass, 0 fail, 3 skipped** (4 shards) |
| `node --check server.js` | ok |
| New backend tests — `routes/hyg/hygNoteLines.test.js` | **15 / 15** |
| New dashboard tests — `tests/admin-hyg-note-wording.test.tsx` | **7 / 7** |
| `hygNoOdWrites.test.js` (with the new pin) | 21 / 21 |
| Every CI verify script, real Postgres 16, CI order (table below) | all exit 0; `hyg-note-lines-verify-queries.js`: **5 part-A checks, down/up verified** |

**What the new backend tests pin:**
- CHECK literals == `HYG_NOTE_LINE_TRIGGERS`; trigger order == DONE_TODAY_OPTIONS first-appearance; retired `polish` → none.
- Byte-identical output with no lines (or an unticked line) for **all 15** visit types.
- Placement under the assessment line; FL2TX unchanged; end-of-body placement for sealant and laser; the Fl2 skip (three spellings); print order.
- GET needs hyg read and seeds nothing; PUT refused for a hygienist (403).
- Admin save: read back, audit `[CREATE roland:fluoride none:on_35]`, `[UPDATE … on:off_35]`, and no wording in the trail.
- **Zero OD calls and zero writes** from the settings routes.
- 11 named refusals, plus a bad office (400); nothing stored on any refusal.
- SAVE_NOT_CONFIRMED.
- Two offices with different lines never cross; an OFF line does not print.
- Preview == staged `payload.text` == the GroupNote body Open Dental received. A setting changed after staging does **not** re-render the staged or sent note.

### Which verify parts ran and which skipped (real Postgres, after rebase)

Two fresh Postgres 16 databases were prepared and migrated exactly as `build-test.yml` does (carein_app role, `migrate.js up`, `migrate-tenant.js up --tenant carein`). Then every `*-verify-queries.js` step in the workflow was run in workflow order:

- **develop's state:** this branch's schema with HN-1 migrated down, **develop's** `build-test.yml` step list and **develop's** secure-page verifier — 17 scripts.
- **this branch:** everything migrated, this branch's step list — 18 scripts.

Every script exited 0 in both runs.

| Script — down/up part | develop's state | this branch |
| --- | --- | --- |
| referral-secure-page — **Part B** (1795800000000 down/up) | **ran** (nested in F) | **ran** (nested in F, nested in G) |
| referral-secure-page — **Part F** (1795900000000 down/up) | **ran** | **ran** (nested in G) |
| referral-secure-page — **Part G** (HN-1 peel) | n/a | **ran**: HN-1 down, F and B beneath it, HN-1 up |
| referral-secure-page — **Part D** (control 1789900000000 down/up) | **ran** | **ran** |
| **hyg-note-lines** — down/up (1796200000000) | n/a | **ran** |
| at0-note-history, checkout-questions, ref-templates-hyg-rx, hyg-priority-holding, office-format-checks, hyg-visit-addendum, tc-email-library, tc-nurture-library, tc-nurture-approve, referral-forms-nudge — each one's down/up | SKIPPED (not the newest) | SKIPPED (not the newest) |
| rcm, fees, checkout-anchor, od-sync, at1-activity, office-settings (no down/up part, or not migration-gated) | ran | ran |

**Conclusion.** Adding 1796200000000 causes **no** verify part to skip that ran before. The ten SKIPs in the second-to-last row were already skipping on develop, long before this PR, because each gates on its own migration being the newest. Re-gating those is outside HN-1; I've left them as found and flagged them below.

---

## Screenshots — settings page, made-up data

These are the real page component with a mocked API (Roland office; Fluoride and Irrigation saved On, OFI saved Off). There is no patient anywhere. The sample note on the right is the shared renderer's output.

| Light | Dark |
| --- | --- |
| ![Hygiene note wording — light](hn1/settings-light.png) | ![Hygiene note wording — dark](hn1/settings-dark.png) |

---

## Staging test plan (6 steps)

Staging only. Real chart write: **roland test patient Stedi Test 2, PatNum 12827** — nobody else.

1. **Deploy and migrate.** After merge to `develop`, confirm the staging migrate job applied `1796200000000_hyg_note_lines`. Then, signed in as a practice admin, `GET /api/hyg/admin/note-lines?office=roland` should return 11 rows, all `saved: false`.
2. **Admin page.** `/admin` → Module settings → Hygiene → **Hygiene note wording** → office Roland.
   - On the Fluoride row, click **Use suggested wording**. The box should read exactly `5% sodium fluoride varnish applied.`, the switch should still be Off, and nothing should be saved.
   - Switch it On and **Save**. You should see "Saved — prints when this item is ticked", and the sample note should show the line under `A:`.
   - Check the audit trail: one row `hyg_note_line`, `roland:fluoride`, `none:on_35`.
3. **Refusals.** On another row, type `“Polished”` (curly quotes). Save should stay disabled, with the plain-characters message. A direct PUT of the same text should come back **400 `HYG_NOTE_LINE_NOT_OD_SAFE`**. Valley's `GET` should still show nothing saved for Fluoride.
4. **The visit.** As a hygienist at roland, open an Adult Prophy Recall visit for **Stedi Test 2 (12827)**. Tick **Prophy** and **Fluoride** under Done today, and stage the **note**.
   - The staged preview should show `    5% sodium fluoride varnish applied.` directly under the `A:` line, once.
   - Untick Fluoride and re-stage: the line should be gone. Tick it again and re-stage, so the line is back for the Send.
5. **ONE human-approved Send.** Review the staged note preview and press **Send**, once, for 12827 at roland. This is the only chart write in the plan. The visit should report the note `Written` with its GroupNote reference.
6. **Check Roland's Open Dental.** Open patient 12827's chart in **Roland's** Open Dental and find today's hygiene group note. It should be unsigned, and its text should match the staged preview line for line, including `5% sodium fluoride varnish applied.` under the A: line, with no other change. Then switch the Fluoride line Off on the admin page and confirm the already-sent note is unchanged.

---

## Not done / follow-ups

- **Ten verifiers' down/up parts already SKIP on develop** (AT-0, CO-6/CO-7, ref-templates + hyg Rx, priority holding, office format, addendum, email library, nurture library, nurture approve, referral forms + nudge). Each gates on "my migration is the newest". Only the secure-page parts were being kept alive by nesting. A general fix (one shared "peel the newer, empty migrations" helper) would be its own PR.
- **REBASE PENDING on #370 (1796100000000), which merges first and sits directly below HN-1.** #370 exports the secure-page Parts B/F and nests them under its own down/up. After it merges, this branch will:
  - drop Part G from the secure-page verifier;
  - nest #370's requested-items down/up (and through it F→B) under HN-1's own down/up in `hyg-note-lines-verify-queries.js`, so none of them SKIPs;
  - regenerate both bundles with the pinned script;
  - re-run every verifier on real Postgres and update the ran/skipped table.

- The stale, empty `.git/packed-refs.lock` dated **2026-11-19** in the shared clone is still there. git warns on every ref update, but commits and pushes succeed. It isn't this PR's, so I left it alone.
- **Open PRs that touch the same files (checked at push time):**
  - **#369** `fix/referral-code-email-transactional` holds 1795900000000.
  - **#370** `feature/referral-requested-items` holds **1796100000000**, directly below this PR's 1796200000000, and merges first.
  - Neither touches `shared/hyg` or `backend/hyg/contract.gen.cjs`; they regenerate the *tc* bundle, so no hyg bundle conflict is expected.
  - #370's edit to `referralSecurePageMigration.test.js` is now moot against develop (#369 rewrote that test); this PR no longer touches it.
  - #370 also inserts its CI step after the same `referral-secure-page-verify-queries.js` anchor in `build-test.yml`.
  - So whichever of #370 and this PR merges second has a small textual conflict in both files. Keep both CI steps; either version of the test is fine.
