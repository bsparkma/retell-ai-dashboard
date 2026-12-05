# TE-3a: fill-ins and typed boxes in the note template editor — add, remove, rename

Branch `feature/hyg-template-fill-ins` off `origin/develop` 8fa654e (contains #389, TE-2).
RED lane (it changes existing test assertions). Committed locally. **Not pushed, no PR.**

**Nothing here was walked in a real browser against a backend.** It is proven by jsdom page
tests, model tests, and backend route tests through the real composer. The staging walk
below is still owed.

## Step 0 (read-only inventory)

**a) Are renamed labels covered by the server's wording rules? Yes, already. No change made.**
- In `shared/hyg/noteTemplateData.ts`, `NoteLineSchema` gives `control.label` (optional) and
  `free.label` (required) the same `TemplateTextSchema` as every other piece of wording: not
  blank (after trim), at most 500 characters, one line of plain keyboard ASCII
  (`plainOneLineProblem`).
- `templateWording()` already returns both labels (a control's only when present), and the
  save route (`routes/hyg/noteTemplates.js:231`) runs `sanitizeForOd` over every one of them
  and refuses any it would rewrite (`NOTE_TEMPLATE_NOT_OD_SAFE`).
- So **no change to the shared rules and no regeneration of `backend/hyg/contract.gen.cjs`.**
  The bundle is untouched. A new backend test pins every bad-label case through both the
  shared schema the route parses with and the route itself (400, nothing stored).
- One consequence of the shared rule: an empty-string control label is refused. The editor
  therefore never sends one. Clearing a fill-in's label REMOVES the `label` property.

**b) A fill-in ADDED to a visit type whose shipped template lacks it: nothing on the server strips or refuses it. Did not stop.**
- Visit page: `VisitNoteFields` renders `controlsFor(visitType, lines)` from the office's
  effective lines, so the added row shows, under its template label (`controlLabel`).
- Slip: `noteFields` is `z.record(z.string(), NoteFieldSchema)` (`shared/hyg/contract.ts:1116`).
  The comment there says an unknown id is "carried, not dropped". No server code validates,
  strips or defaults `noteFields` per visit type. The only other server reader is
  `signatureFor` (`routes/hyg/visit.js:268`), which reads only `drs`, and only when
  `controlsFor` (template-aware) says the note has an exam. `visitStore.saveSlip` does not
  touch `noteFields`.
- Staged note: `stagedWriteComposer.noteTemplateLines` → `renderVisitNote` with the office
  template prints every control line in the template from `slip.noteFields`.
- Proven through the real routes by `backend/routes/hyg/hygNoteTemplateFillIns.test.js`:
  1. Save a recall template with OH added (not in shipped recall) and relabelled "Oral hygiene".
  2. A hygienist PUTs a slip with `noteFields.oh`; it is stored and read back.
  3. Staging prints `Oral hygiene: Good synthetic detail` directly above the `Perio:` line.
  4. Preview equals the staged bytes, the ref is `adult_prophy_recall:v1`, and there are zero
     OD writes.

  A second test drives the composer directly: with the template it prints the answer, without
  it it does not.

**c) A fill-in or typed box REMOVED: every reader, and what happens.**

| Reader | What happens on removal |
| --- | --- |
| `renderVisitNote` control/free cases | Only lines in the template print; a stored answer is never read. Test: a slip holding `mallampati` and `rtc` answers stages 201 and prints neither. |
| `controlsFor` (visit form, `signatureFor`, `CONTROL_DUPLICATED`) | The row disappears from the visit form. `drs` comes only from the A: line, which can't be removed, so the signature's exam check is unaffected. |
| `freeFieldsFor` / `freeFieldPrintings` | No other runtime reader of `freeFieldsFor`. Duplicate counting is unaffected by fewer lines. |
| `PROMPT_ONLY_CONTROLS` | Only changes how a row is shown (no chips). Removing one changes nothing else. |
| `stopIndex` / `endOfBodyAt` / `placeOfficeLines` | **Dependency.** With no P: line (laser, fmd, d4346), the RTC typed box is where the office lines are anchored: `above_plan` and HN-1's end-of-body position. Without it, they move to the very end of the note. |
| Visit page boxes | The RTC box (`VisitNoteFields`) and the chief-complaint / findings boxes (`RouterSlip`) are always shown, whatever the template, and are read by the TC checkout handoff (`tcHandoffClient.js:619`) and TC concerns. Removing a typed box from the note does **not** remove the box from the visit. |
| Router/handoff composers | They don't read `noteFields`. They read `rtc`, `patientConcerns` and `hygieneFindings` from the slip directly, so a template removal doesn't affect them. |
| Tests | See d). |

**Decision on the RTC anchor: keep it locked, with a plain reason, only where it is the anchor.**
- On a visit type with no P: line (laser, fmd, d4346), the editor offers no Remove for the RTC
  box. It shows: "This note has no P: line, so the office's own note lines are placed by this
  line. It can be moved and renamed, not removed."
- Everywhere else, it can be removed.
- Why lock rather than only show it in the sample:
  - the Filled sample only shows the consequence when the office has an On office line whose
    trigger the sample ticks;
  - a silent move of the office lines to the end of a chart note is the kind of change the
    brief asked to avoid.
- This is a UI offer only, the same kind as TE-2's locks. It is **not** a new server rule.
  The server still accepts a template without RTC, as it did since TE-1. Adding it as a
  `templateProblems` rule would add a problem code (a vocabulary change) and could make an
  already-stored row fail closed. **PM call** if this should become a shared rule.
- A model test pins the consequence exactly: on laser the office line moves from above the
  blank/RTC to the last line.

**Typed-box removal confirm says the truth.** The box stays on the visit because other parts
of CareIN read it, and what she types there won't reach this note. It does not claim she
will "no longer be asked".

**d) Existing tests whose premise was "fill-ins / typed boxes cannot be added, removed or renamed".**

All are in `new-dashboard/tests/hyg-note-template-editor.test.tsx`. No other test had that
premise: grep found no backend test or other client test asserting the locks. Every edit:

| Test | Old | New |
| --- | --- | --- |
| title | `describes every NoteLine variant in plain words, with a lock on everything but text and blank` | `describes every NoteLine variant in plain words, with a lock on the smart blocks` |
| same test | `describeLine({ t: "control", id: "plaque" })` → `{ title: "Fill-in: Plaque", locked: true, removable: false }` | → `{ title: "Fill-in: Plaque", locked: false, removable: true }` |
| same test | `describeLine({ t: "free", field: "rtc", label: "RTC" })` → `{ title: "Typed box: RTC", locked: true, removable: false }` | → `{ ..., locked: false, removable: true }` |
| `offers only the plain-wording fields…` | `wordingFields(control plaque "Plaque")` → `[]` | → `[{ key: "label", label: "Label the note prints", value: "Plaque", emptyPrints: "Plaque" }]` |
| same test | `wordingFields(free rtc "RTC")` → `[]` | → `[{ key: "label", label: "Label the note prints", value: "RTC" }]` |
| same test | comment "A key the line has no slot for changes nothing — never a renamed fill-in." + `expect(setWording(c, "label", "Renamed")).toBe(c)` | comment "TE-3a: a fill-in's label is its wording; a key the line has no slot for still changes nothing." + `expect(setWording(c, "label", "Renamed")).toEqual({ t: "control", id: "plaque", label: "Renamed" })` **and** `expect(setWording(c, "text", "Renamed")).toBe(c)` (keeps the no-slot check) |
| title | `adds and removes only text and blank lines; moves any line` | `adds and removes text and blank lines, removes fill-ins, never smart blocks; moves any line` |
| same test | `expect(removeLine(draft, ctl)).toHaveLength(draft.length)` | `expect(removeLine(draft, ctl)).toHaveLength(draft.length - 1)` |

Unchanged, and still passing: the smart-block assertions in the same tests, the "re-typing
every wording field leaves every shipped template byte-identical" test (an unlabelled
fill-in's field value is `""`, and re-typing `""` removes nothing), the sample-parity test
against the old wording page, and every other test in the repo.

## What was built (client only)

`client/src/features/hyg/noteTemplates/editorModel.ts`
- `describeLine(line, lines?)`:
  - fill-ins and typed boxes are removable;
  - a fill-in carries a read-only note about its choices;
  - the RTC box is unremovable where there is no P: line.
- `wordingFields`:
  - a fill-in's label: value `""` when absent, with `emptyPrints` = the built-in label;
  - a typed box's label.
- `setWording`:
  - a fill-in label cleared, or spaces only, gives `{ t, id }` with no `label` key;
  - a typed-box label is kept as typed. Empty is a problem.
- `addableControls(visitType, lines)`: NOTE_CONTROLS ids minus `controlsFor(...)` minus
  ASSESSMENT_CONTROLS. Each entry carries its built-in label, options, multi and typed.
- `addableFreeFields(visitType, lines)`: `NoteFreeField` values not in
  `freeFieldsFor(visitType, lines)`. That is the same set as `templateProblems`'
  `freeFieldPrintings`: S: prints the chief complaint, an A: line with findings prints the
  findings, a free line prints its field. Tests pin the agreement for every visit type.
- `insertCatalogueLine(draft, at, pick)`: inserts at the gap. A fill-in gets no label; a
  typed box gets its default label ("Chief complaint", "Findings", "RTC").
- `draftProblems`: an empty typed-box label reads "A typed box needs a label: it prints before
  what she types." It is the schema's own blank rule, placed on that line.

`client/src/pages/hyg/HygNoteTemplates.tsx`
- Every gap gains "Fill-in here" and "Typed box here" beside "Fixed text here" and "Blank line
  here".
  - Each opens an inline catalogue at that gap, listing only what can be added.
  - A fill-in entry shows its built-in label and its choices as text ("Choices: Good, Fair,
    Poor"; typed ones say "No choices: she types what to print"), with an Add button. There
    are no inputs.
  - When nothing is left, it says so.
- Fill-in and typed-box rows:
  - a label input (a fill-in's placeholder is its built-in label, and the field says
    "leave empty for …");
  - Remove, with a confirm;
  - a fill-in row also shows its choices, read-only.
- Remove confirms:
  - **Fill-in:** "Once you save, hygienists will no longer be asked for <name> on <visit type>
    visits at <office>, and it will no longer print on the note. An answer already given on a
    visit is kept on that visit but not printed."
  - **Typed box:** "Once you save, the <visit type> note at <office> will no longer print
    <label>. The box itself stays on the visit, because other parts of CareIN read it, but what
    she types there will not reach this note."
- Read-only viewers: no add buttons, no catalogue, no Remove, no inputs. They see labels
  (the built-in label for an unlabelled fill-in) and choices as text.
- Everything from TE-2 is unchanged: reorder and drag, fixed text and blanks, the live
  Blank/Filled sample through `renderVisitNote`, problems beside the line, Save with confirm
  and `baseVersion`, the server read-back, history, Restore, Reset, Copy, the unsaved guard,
  and Discard (which also closes an open catalogue).

## Guardrails

- **Not touched:** any backend source file, `contract.gen.cjs`, any route, migration, permission or
  role, any package or lockfile, `.github/`, `.claude/`, or `CLAUDE.md`.
- **No change to how a note is staged, previewed or sent,** to `sendVisit`, or to any chart-write
  path. No change to the DefNums. Zero Open Dental calls.
- `hygNoOdWrites.test.js` and `hygNoteTemplatesReach.test.js` are unchanged and pass. They ran
  in the full suite.
- **The server stays the authority.** Every problem the editor shows comes from the shared schema
  and `templateProblems`. The catalogue filters and the RTC anchor lock decide only what the
  screen *offers*, as TE-2's locks did.
- No real patient data. Synthetic answers only ("synthetic detail", "6 mo synthetic recall").
- TypeScript strict, no `any`. Formatted by hand, no Prettier. Python edits used `newline=""`.
- No browser storage and no console logging.

## Tests added

**`backend/routes/hyg/hygNoteTemplateFillIns.test.js`** (6 tests):
1. The premise: OH is not in shipped recall, and adding it is accepted.
2. **ADDED,** through the real routes: the slip stores and reads back the answer; the staged
   preview prints it under the renamed label at the chosen position; preview equals the staged
   bytes; zero OD writes.
3. **ADDED,** through the composer directly.
4. **REMOVED:** a slip still holding answers for the removed fill-in and typed box stages 201 and
   prints neither.
5. **RENAMED:** 11 bad labels (curly quote, long dash, line break, tab, empty, spaces only, over
   500) are refused by `NoteTemplateSaveRequestSchema` and by the route with 400, and nothing is
   stored. A plain rename plus an unlabelled fill-in saves, with no `label` key read back.
6. Labels are in `templateWording`, which is what the route sanitizes.

**`new-dashboard/tests/hyg-note-template-fill-ins.test.tsx`** (22 tests).

The model:
- the catalogue never offers STE/HTE/Doctor or one already present, and offers everything else
  (every visit type);
- an offered fill-in passes `templateProblems`, and a present one is `CONTROL_DUPLICATED`;
- catalogue entries carry the label and choices;
- typed boxes are offered only when not printed, agreeing with `FREE_FIELD_DUPLICATED` for every
  visit type;
- insert position;
- fill-ins and typed boxes can be removed, smart blocks never;
- the RTC anchor lock on laser, fmd and d4346, and removable elsewhere;
- clearing a label removes the property;
- an empty typed-box label is a problem on its line;
- a non-ASCII label is a problem on its line;
- a stored answer for a removed fill-in is ignored by the real renderer;
- the exact laser office-line consequence that justifies the lock.

The page:
- add OH at gap 8: the catalogue excludes the assistant and present ids, shows choices
  read-only, the line lands at 8, the Filled sample prints `OH: ` directly above `Perio:`, and
  the save body equals exactly shipped + OH at 8;
- the typed-box catalogue is empty on recall; on laser, Findings is added at 1, prints, and is
  saved;
- remove Mallampati: the confirm wording, Cancel keeps it, OK removes it, and it is gone from
  the sample and the body;
- remove RTC: the confirm says the box stays, and it is gone from the sample and the body;
- laser RTC: no Remove, the reason is shown, and it is renamable;
- rename Plaque: shown in the sample and the title, saved with the label; cleared, it prints
  the built-in label and saves no `label` key;
- an empty RTC label: the problem shows on the line, Save is disabled, and it re-enables once
  fixed;
- smart blocks have no Remove; a fill-in row has exactly one textbox (its label), and its
  choices are text;
- read-only: no add, catalogue, Remove or textbox; labels and choices shown as text.

**Mutation checks** (run, then restored):
- dropping the RTC anchor rule fails 2 tests;
- letting the catalogue offer STE/HTE/Doctor fails 2 tests.

## Gates (local, Node 22.23.5, pnpm 10.4.1 via corepack — the pinned version; no file changed to get it)

| Gate | Result |
| --- | --- |
| backend `npm ci` | ok |
| `node --check server.js` | ok |
| backend `node --test` | 5594 tests: 5591 pass, 3 skipped, 0 fail (no flake this run) |
| dashboard `pnpm install --frozen-lockfile` | ok, lockfile unchanged |
| `pnpm run check` | clean |
| `pnpm run test` | 258 files passed, 50 skipped; 3765 tests passed, 288 skipped, 0 fail |

The merge-tree step was not needed: develop was still at 8fa654e at build time.

## Not done / for the PM

- **RTC anchor:** a UI lock only, not a server rule (see c). Decide whether it should become a
  shared `templateProblems` rule. That would mean a new problem code, and possibly fail-closed
  stored rows.
- **The Filled sample's answers are unchanged** (STE, HTE, plaque, calculus and bleeding filled).
  TE-2's parity test pins it to the old wording page. So an added fill-in like OH prints
  `OH: ` (blank) in the Filled sample, not a made-up grade.
- **Choices are TE-3b.** They are shown read-only here.
- No browser walk was done.

## Staging walk (owed, not done): Roland, test patient Stedi Test 2 (12827). STAGE ONLY, never Send.

1. **Add.** As an admin, open Administration → Hygiene note templates (Roland, Adult Prophy
   Recall).
   - Under the blank after `P:`, click **Fill-in here**. The list should not show STE, HTE,
     Doctor, Plaque, Calculus, Bleeding, Stain, Mallampati or Perio status. OH should show
     "Choices: Good, Fair, Poor".
   - Click **Add**. The Filled sample shows `OH: ` above `Perio:`.
   - Save, and confirm.
2. **See it on the visit.** Open today's Adult Prophy Recall visit for 12827 at Roland
   (reload if it was already open).
   - An **OH** row should appear. Pick **Good**.
   - **Stage** the note. The staged preview shows `OH: Good` above `Perio:`. **Do not send.**
3. **Rename.** In the editor, type `Oral hygiene` in OH's label and Save. Re-stage 12827's
   note: the preview shows `Oral hygiene: Good`.
   - Clear the label: the sample goes back to `OH:`. Don't save this one.
4. **Remove.** Click Remove on the OH row. The confirm should say hygienists will no longer be
   asked for it on Adult Prophy Recall visits at Roland. Confirm and Save.
   - Reload the visit: the OH row is gone.
   - Re-stage: no `OH`/`Oral hygiene` line, and no error, even though the slip still holds
     "Good".
5. **Reset.** Press **Reset to CareIN's template** for Adult Prophy Recall at Roland, and
   confirm.
   - Re-stage 12827's note. It should match the shipped layout.
   - Leave the staged row unsent (or discard it, as the tray allows).
6. (Optional) Open Laser in the editor. The RTC row has no Remove, and says why.
