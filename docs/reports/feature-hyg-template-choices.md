# TE-3b: a fill-in's choices, save-time label rules, catalogue fixes

Branch `feature/hyg-template-choices` off `origin/develop` ee3f1bd (contains #388 TE-1, #389 TE-2,
#390 TE-3a). RED lane: it changes a shared schema, adds four values to a shared vocabulary, and
changes one existing test assertion. Committed locally. **Not pushed, no PR.**

**Nothing here was walked in a real browser against a backend.** It is proven by jsdom page tests,
model tests, and backend route tests through the real composer. The staging walk below is still owed.

## Step 0 (read-only inventory)

**a) How a fill-in's answer is stored and printed.**
- `noteFields` on the slip is `z.record(z.string(), NoteFieldSchema)`
  (`shared/hyg/contract.ts:1116`).
- `NoteFieldSchema` is `{ grades: string[] (each 1-80 chars, at most 8), detail: string (max 200) }`,
  strict.
- `renderVisitNote`'s `control` case printed `Label: ` + `fieldText(field)`, which is the grades joined
  with ", " then the trimmed detail.
- **Stored strings are printed verbatim.** Nothing in the renderer, the slip schema, `visitStore` or the
  composer validates or maps a grade against the control's options.

**b) Every reader of `NOTE_CONTROLS[...].options` / `.multi` / the option constants.**
Grep across `backend/`, `new-dashboard/client`, `new-dashboard/shared`, `new-dashboard/server` and tests.

| Reader | Decides | Has the effective template? | TE-3b |
| --- | --- | --- | --- |
| `client/.../visit/VisitNoteFields.tsx:421-422` | chips offered; single vs multi | Yes: `lines = effectiveLines(templates[visitType])`, already passed to `controlsFor` / `controlLabel` | `effectiveOptions(visitType, id, lines)`; multi stays `NOTE_CONTROLS[id].multi` |
| `shared/hyg/noteTemplates.ts` `renderVisitNote` (control case) | what prints | Yes: `input.template` (server: `stagedWriteComposer.noteTemplateLines` passes the office's effective lines) | prints `printedField(...)` (below) |
| `client/.../noteTemplates/editorModel.ts` `addableControls` | catalogue entries (built-in choices of a fill-in NOT yet in the template) | n/a: an added line has no `options`, so built-in is the truth | unchanged |
| `client/.../noteTemplates/editorModel.ts` `describeLine` / `wordingFields` | labels only | n/a | lock reason text only |
| `client/src/pages/hyg/HygNoteTemplates.tsx` `ControlChoices` | the choices shown on a row | Yes: the draft line itself | `choicesOf(line)` (= the line's `options` or built-in) |
| `client/src/features/hyg/sampleNote.ts` | sample inputs (hard-coded grades, not options) | renders through `renderVisitNote` with the draft | unchanged inputs |
| `backend/services/hyg/autonoteParity.test.js`, `hygSrpMultiQuad.test.js` | built-in parity with the export | n/a (built-ins only) | unchanged, pass |
| `new-dashboard/tests/hyg-note-template-fill-ins.test.tsx:189` | catalogue shape | n/a | unchanged, passes |

Other places checked and found NOT to read grades or options:
- `routes/hyg/visit.js:268` `signatureFor` reads only `noteFields.drs.grades`. The doctor is the A: line's
  and can never carry `options`.
- `tcHandoffClient.js` / `routes/tc/*` "perioStatus" is the slip's `perioStage`, not the control.
- `slipPdf.js`, `voice.js` and dictation do not read `noteFields`.
- The checkout / TC handoff composers read `rtc`, `patientConcerns` and `hygieneFindings` directly
  (as TE-3a found).

Result: every place that decides what is picked, shown or printed has the effective template. **Did not stop.**

**c) Today, a stored answer that is not a valid built-in option.**
- **Form:** no chip is active for it. It stays in `grades` unseen. A single-pick tap replaces it; a
  multi-pick tap rebuilds `grades` from `options` and drops it.
- **Note:** printed verbatim.

**Conflict with the brief, and what I did.**
- Today's rule (print verbatim) contradicts "must never be printed as if it were current".
- I kept today's rule exactly where the guardrail requires byte-identity: a line **without** `options`
  still prints every stored pick verbatim.
- On a line **with** its own `options`, a pick that is not among them is **not printed**.
  - The row then prints like an unanswered one: `Plaque: `, plus any detail she typed (`Plaque: lower ant`).
  - The form names it on the row: "The earlier answer "Minimal" is no longer one of this office's
    choices, so the note does not print it. Pick again." It also offers **Clear it**.
- One shared helper decides both: `droppedGrades` / `printedField`. So the form's notice and the note
  cannot disagree.
- Never a crash: proven by stage 201 with a stale pick.
- **PM call:** should the detail still print when its grade is dropped?

**d) Rollback hazard. Confirmed as the only consequence; did not stop.**
- An older build's `NoteLineSchema` control object is `.strict()` without `options`. So it reads a stored
  row with `options` as schema-invalid.
- `effectiveFrom` then answers `ok: false, NOTE_TEMPLATE_INVALID` for **that office and visit type only**:
  - the visit form shows the existing "can't be used" banner;
  - staging that visit type's note is refused;
  - the shipped template is never used in its place.
- Other visit types and the other office are unaffected. No slip data is touched: slips never carry `options`.
- **The fix after a rollback** (on the older build): Reset to CareIN's template inserts a reset row
  (`lines NULL`, so it is shipped), or Restore an earlier version without `options`. Both are proven on
  this build by the rollback test.
- Restoring a version that HAS `options` on the older build would be refused by that build's restore
  (`checkLines` fails closed), which is safe.
- Nothing worse found.

**e) Existing tests whose premise changes.**
- grep for tests that pin "choices cannot be edited", the control line's exact schema keys, or the exact
  problem-code list.
- **Only one assertion needed changing.** No test pins the code list or the control keys.

| Test (`new-dashboard/tests/hyg-note-template-fill-ins.test.tsx`) | Old | New |
| --- | --- | --- |
| title | `smart blocks still cannot be removed or have their logic changed; dropdown choices are read-only text` | `smart blocks still cannot be removed or have their logic changed; a fill-in's choices are shown as text` |
| comment | `// The only input on a fill-in row is its label: no input for a choice.` | `// TE-3b: a fill-in row's inputs are its label plus one per choice (Plaque has four).` |
| assertion | `expect(within(row).getAllByRole("textbox")).toHaveLength(1);` | `expect(within(row).getAllByRole("textbox")).toHaveLength(1 + NOTE_CONTROLS.plaque.options.length);` |

Everything else in that test (smart blocks have no Remove; the choices text still reads
"Minimal, Moderate, Heavy, none") is unchanged and passes. No other existing test was edited.

## What was built

### Shared (`shared/hyg/`, bundled into `backend/hyg/contract.gen.cjs`)

`noteTemplates.ts`
- `NoteLine` control: `options?: string[]`.
- `effectiveOptions(visitType, id, template?)` returns the line's own `options`, else
  `NOTE_CONTROLS[id].options`.
- `droppedGrades(...)` and `printedField(...)` give the picks not printed (only on a line carrying
  `options`) and the field as printed.
- `renderVisitNote`'s control case prints `printedField`.
- `NOTE_FIELD_MAX_GRADES = 8` names the slip's existing cap. The value is unchanged.

`noteTemplateData.ts`
- `ControlOptionsSchema` on the control object:
  - 1-12 choices;
  - each at most 60 characters, not blank, and plain one-line (`plainOneLineProblem`, the same rule as
    all template wording);
  - no two equal by `choiceKey` (trim + lower case).
- `templateWording` adds every choice, so the route's `sanitizeForOd` check covers them.
- `templateProblems` adds **`CONTROL_OPTIONS_NOT_ALLOWED`**: `options` on a `PROMPT_ONLY_CONTROLS` id, or
  on one with no built-in options. It runs on load and save; no stored row can have it.
- **`templateSaveProblems(visitType, lines)`**, used at SAVE only:
  - **`LABEL_SPACES`**: a typed label on a fill-in, typed box or Done-areas line starts or ends with a space.
  - **`LABEL_TRAILING_COLON`**: it ends with a colon.
  - **`LABEL_DUPLICATED`**: two lines print the same EFFECTIVE label, ignoring case and surrounding
    spaces. A fill-in's effective label is its typed label, else the built-in one.
- `TemplateProblem` gains optional `lines` (indexes), so the editor shows these beside the right rows.
- `cleanLabel(label)`: trim, strip trailing colons, trim.

### Backend
- `routes/hyg/noteTemplates.js` (save): problems = `templateProblems` + `templateSaveProblems`, giving the
  same 400 `NOTE_TEMPLATE_INVALID` with `problems` codes.
- `services/hyg/noteTemplateStore.js` `save()`: also refuses on `templateSaveProblems`, as a guard for a
  direct caller.
- `checkLines` (load, restore and copy) is **unchanged**: no stored row can become unusable because of
  the label rules.
- No new route, permission, migration or Open Dental path.

### Editor (`editorModel.ts`, `HygNoteTemplates.tsx`)

On a picked fill-in row (edit rights only), choices are editable:
- rename (an input per choice, trimmed on leaving);
- **Add a choice** (up to 12);
- remove (not the last one);
- move up / down;
- **Use CareIN's choices** (`withCareInChoices` removes `options` and keeps the label).

The row also shows the choices as text, with "(this office's own)" when they are.

Problems and the Save button:
- Problems show beside the row, e.g. "Choice 5: A choice cannot be empty…", "Two choices are the same…".
- Save is disabled while any problem exists.

Labels are tidied as she leaves the field (`cleanLabel`):
- `tidyLines(draft)` is what problems are judged on and what Save sends. So she never sees the
  spaces or colon refusal; the server still makes it.
- Duplicate labels show on both rows and disable Save.

Clearing a fill-in's label keeps its `options` (a fix in `setWording`; it used to rebuild `{ t, id }`).

The Save confirm adds one line when any fill-in's choices changed: a visit that already picked a removed
or renamed choice will say so, and the note will not print it until she picks again.

Typed fill-ins get no choice editing. Read-only viewers see the choices as text only.

`describeLine`: a picked fill-in no longer carries "Its choices are CareIN's…" (lockReason null). A typed
one keeps its reason.

### Visit form (`VisitNoteFields.tsx`)
- The chips come from `effectiveOptions(visitType, id, lines)`, using the same `lines` the rows already
  came from.
- A stale pick (`droppedGrades`) shows the plain-words notice and **Clear it** on that row.
- **Multi-pick cap.** An office can give a multi-pick fill-in up to 12 choices, but a slip stores at most
  8 picks per row (unchanged schema). Once 8 are picked, the other chips are disabled and the row says
  "At most 8 can be picked on one row."
  - Without this, a 9th pick would make the slip save fail.
  - Raising the slip cap would be a slip-schema change with its own rollback hazard, so I did not.
- No built-in multi-pick fill-in has more than 5 choices, so nothing changes for CareIN's choices.

### Catalogue (TE-3a review)
- Add buttons have accessible names: "Add OH fill-in", "Add Findings typed box".
- Moving a line (up/down or drag) closes an open catalogue.

## Reader list for the new problem codes (shared vocabulary)

New values: `CONTROL_OPTIONS_NOT_ALLOWED`, `LABEL_SPACES`, `LABEL_TRAILING_COLON`, `LABEL_DUPLICATED`.
grep for `TemplateProblemCode`, every existing code, and `.problems` / `problems:` across the repo:

| Reader | How it reads codes | Updated? |
| --- | --- | --- |
| `shared/hyg/noteTemplateData.ts` `TemplateProblemCodeSchema` | the enum | yes (the four added) |
| `backend/routes/hyg/noteTemplates.js` save | passes `problems.map(p => p.code)` through as data | yes (now includes the save rules); no switch on codes |
| `backend/services/hyg/noteTemplateStore.js` | `codes` passed through (`checkLines`, `save`) | yes (`save` adds save codes); no switch |
| `client/.../editorModel.ts` `draftProblems` | switches on 4 old codes to place problems | yes: any problem carrying `lines` is placed by them **before** the switch, so the new codes land on their rows; an unknown code without `lines` still falls to `general` (no crash) |
| `client/src/pages/hyg/HygNoteTemplates.tsx` | shows `reasons` (messages) verbatim; never reads codes | no change needed |
| `client/src/features/hyg/api.ts` | none (grep: no code reader) | n/a |
| Tests: `backend/routes/hyg/hygNoteTemplates.test.js:236-247`, `tests/hyg-note-template-editor.test.tsx:239`, `tests/hyg-note-template-fill-ins.test.tsx:181,208` | assert specific old codes | unchanged, pass |
| No DB CHECK, no migration, no audit slug | codes are never stored | n/a |

A new test pins the full enum list.

## The sample for an edited fill-in

The Filled sample's inputs are unchanged: plaque "Minimal", calculus "Slight", bleeding "Minimal",
STE/HTE "WNL"; the TE-2 parity test still passes. It renders through the real `renderVisitNote`, so it
follows the same rule as a staged note:
- If the office's choices for a fill-in no longer include the sample's made-up answer (e.g. "Minimal"
  renamed "Light"), the sample prints `Plaque: ` (the label and a blank), never the removed choice.
- If the choice is kept, it prints as before.
- Other fill-ins sharing the word (Bleeding: Minimal) are unaffected.

## Tests added

**`backend/routes/hyg/hygNoteTemplateChoices.test.js`** (8 tests)
1. Each choice rule is refused by the shared save schema and by the route (400, nothing stored): too many,
   none, empty, spaces only, duplicate ignoring case/spaces, over 60, curly quote, line break, tab.
   Typed fill-in → `CONTROL_OPTIONS_NOT_ALLOWED`.
2. Open Dental-safe:
   - `templateWording` carries the choices.
   - Every character `sanitizeForOd` rewrites, put in a choice, is refused 400 by the route, and nothing
     is stored.
   - Every printable-ASCII character passes the sanitizer unchanged.
   - Note: as with TE-3a's labels, the schema's plain-one-line rule answers first (`INVALID_BODY`). The
     route's own `NOTE_TEMPLATE_NOT_OD_SAFE` step is not reachable over HTTP, because no schema-valid
     wording is rewritten by the sanitizer.
3. End to end:
   - a save with edited choices is read back exactly;
   - `GET` gives the effective lines, and `effectiveOptions` on them is exactly the edited list;
   - the slip stores a pick from them;
   - the staged preview prints `Plaque: Heavy build-up synthetic detail`;
   - preview == staged bytes; ref `adult_prophy_recall:v1`; zero OD writes.
4. A stale stored pick stages 201 and is not printed; Calculus (CareIN's choices) prints as before.
5. Label rules are refused at save by the route (with codes) and by `store.save`; none is a load-path
   problem.
6. Every shipped template passes `templateProblems` and `templateSaveProblems`.
7. A **stored** template breaking the label rules (planted row: `Plaque:` and a duplicate `plaque`):
   - loads `ok: true`;
   - stages 201, printing `Plaque:: Slight` exactly as stored;
   - preview == bytes; zero OD writes;
   - it can still be restored.
8. Rollback: Restore of an earlier version without `options`, and Reset, both leave no `options`.

**`new-dashboard/tests/hyg-note-template-choices.test.tsx`** (26 tests)
- Schema and rules: validity and refusals; typed fill-in; `templateWording`; `effectiveOptions`; the full
  code enum.
- Renderer:
  - without `options` every pick prints verbatim (byte rule);
  - with them, stale picks drop and current ones print;
  - the detail is kept;
  - the sample stays truthful.
- Label rules: each code; the effective-label duplicate (renamed Calculus "plaque" vs built-in Plaque; a
  typed box "PLAQUE"); shipped templates pass; the load path never reports them.
- Model: `tidyLines`; clearing a label keeps `options`; `withCareInChoices`; never on a typed fill-in.
- Page:
  - rename / add / remove / reorder choices, and the exact save body;
  - the empty and duplicate choice problems disable Save;
  - a trimmed choice saves trimmed;
  - **Use CareIN's choices** removes `options` from the save body;
  - a typed fill-in has no choice editor;
  - read-only viewers see the office's choices as text with no inputs;
  - a label tidies on blur and saves tidy, with no refusal shown while typing;
  - duplicate labels on both rows disable Save;
  - Add buttons' accessible names;
  - moving a line closes the catalogue.
- Visit form:
  - CareIN's choices are unchanged;
  - the office's choices exactly;
  - the stale notice wording;
  - picking replaces the stale pick; **Clear it**;
  - no notice for a current pick;
  - the 8-pick cap.

**Mutation checks** (run, then restored; restore confirmed):
- printing raw `field(l.id)` instead of `printedField` fails 4 client tests;
- judging problems on the raw draft instead of `tidyLines` fails the label-tidy test.

## Guardrails
- With no office template, or a template with no `options`, every note prints byte-identically.
  - The #378 golden matrix (`noteLinePlacement.golden.json`, `additionalNotes.golden.json`) and
    `autonoteParity.test.js` pass **unchanged**.
  - The visit form's "no templates renders exactly the shipped form" innerHTML test passes.
- `hygNoOdWrites.test.js` and `hygNoteTemplatesReach.test.js` are unchanged and pass.
- **Not touched:**
  - how a note is staged, previewed or sent, `sendVisit`, the staleness checks, or any chart-write path;
  - DefNums;
  - migrations, routes, permissions, roles, packages or the lockfile;
  - `.github/`, `.claude/` or `CLAUDE.md`.
- The server stays the authority. Every editor rule is the shared schema, `templateProblems` or
  `templateSaveProblems`, which the save route runs. `tidyLines` only tidies what Save sends.
- Bundle regenerated with the repo's command, from `new-dashboard/` with the pinned esbuild:
  `pnpm exec esbuild ../backend/hyg/contract.entry.ts --bundle --platform=node --format=cjs --alias:zod=./node_modules/zod --outfile=../backend/hyg/contract.gen.cjs`.
  `tests/hyg-contract-bundle.test.ts` passes.
- Synthetic data only. TypeScript strict, no `any`. No Prettier. Python edits used `newline=""`. The diff
  shortstat matches with and without whitespace ignored (1589/39 both).
- No browser storage, no console logging.

## Gates (local; Node 22.23.5; pnpm 10.4.1 via corepack, the pinned version, no file changed)

| Gate | Result |
| --- | --- |
| backend `npm ci` | ok |
| `node --check server.js` | ok |
| backend `node --test` | 5602 tests: 5599 pass, 3 skipped, 0 fail (no flake this run) |
| dashboard `pnpm install --frozen-lockfile` | ok, lockfile unchanged |
| `pnpm run check` | clean |
| `pnpm run test` | 259 files passed, 50 skipped; 3791 tests passed, 288 skipped, 0 failed |

The merge-tree step was not run: no network git here by instruction. The branch is at develop ee3f1bd.

## Not done / for the PM
1. **Stale picks.**
   - Not printed only where the line carries `options`; still verbatim with CareIN's choices, per the
     byte-identity guardrail. The brief's own model (Step 0 c) printed verbatim, so this is a deliberate
     departure, scoped to edited lines.
   - The typed detail still prints when its grade is dropped. Your call whether the detail should drop too.
2. **Multi-pick cap of 8** on the form, because the slip schema caps picks at 8 while an office list can
   be 12. Your call whether to raise the slip cap instead. That is a slip-schema change with its own
   rollback note.
3. **Restore of a stored version that breaks the label rules is allowed** (restore uses the load rules),
   so an office is never locked out of its history. Copy likewise.
4. **`NOTE_TEMPLATE_NOT_OD_SAFE` is unreachable over HTTP** for choices, as for labels: the schema refuses
   every character the sanitizer would rewrite first. It is a second layer, kept and now fed the choices.
5. **Commit attribution.** The commit ends with `Co-Authored-By: Claude Opus 5.5` (the model that did the
   work, per this session's attribution instruction), not the `Claude Fable 5.2` line in the brief. Amend
   if the PM wants the brief's line.
6. No browser walk was done.
7. **After a Reset (or Use CareIN's choices), a pick made from the office's own list prints verbatim
   again,** because the byte-identity guardrail keeps CareIN's choices on the verbatim rule.
   - Example: "Trace" prints as `Plaque: Trace` although CareIN has no such choice, and the form shows no
     notice.
   - Applying the drop rule to CareIN's choices too would close this. It would change bytes only for a
     slip holding a non-CareIN pick, but it is a departure from "byte-identical with no options". Your call.

## Staging walk (owed, not done): Roland, test patient Stedi Test 2 (12827). STAGE ONLY, never Send.
1. **Edit the choices.**
   - As an admin, open Administration → Hygiene note templates (Roland, Adult Prophy Recall).
   - On the **Plaque** row, rename `Minimal` to `Light`, then **Add a choice**: `Trace`.
   - The Filled sample now shows `Plaque: ` (blank, because the sample's "Minimal" is no longer a choice).
   - Save. The confirm mentions changed choices. Confirm.
2. **See them on the visit.**
   - Open today's Adult Prophy Recall visit for 12827 at Roland (reload if it was open).
   - The Plaque row offers exactly `Light, Moderate, Heavy, none, Trace`.
   - If Plaque was already "Minimal" on this visit, the row says the earlier answer is no longer a choice.
3. **Pick and stage.**
   - Pick **Trace**. **Stage** the note.
   - The staged preview shows `Plaque: Trace`. **Do not send.**
4. **Labels.**
   - In the editor, type `Plaque:` as Plaque's label and click elsewhere. The field shows `Plaque`, with
     no error.
   - Type `Calculus` as Plaque's label. Both rows say two lines print the same label, and Save is
     disabled. Discard.
5. **Reset.**
   - Press **Reset to CareIN's template** for Adult Prophy Recall at Roland, and confirm.
   - Reload the visit: the Plaque row is back to `Minimal, Moderate, Heavy, none`. No notice shows for
     "Trace": with CareIN's choices, a stored pick prints verbatim (today's rule).
   - Re-stage: the preview prints `Plaque: Trace`. That is expected (see "Not done" item 7).
   - Pick a CareIN choice to tidy it. Leave the staged row unsent (or discard it, as the tray allows).
