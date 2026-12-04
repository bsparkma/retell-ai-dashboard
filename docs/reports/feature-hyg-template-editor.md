# TE-2: the hygiene note template editor

Branch `feature/hyg-template-editor` off `origin/develop` 69d385f (TE-1, #388, merged).
RED lane. Develop had not moved past 69d385f at push time, so there was no merge.

## Status: pushed, PR open to develop (not merged, no auto-merge)

**This was NOT walked in a real browser against a backend.** It is proven by tests that render
the page without a browser or backend (jsdom), by the real-Postgres verifier, and by screenshots
of those renders. The staging walk below is still owed.

## Step 0 (read-only)

**a) TE-1's six routes** (`backend/routes/hyg/noteTemplates.js`, under `/api/hyg/note-templates`)

| Route | Body | Answer |
| --- | --- | --- |
| `GET /?office=` | — | `{office, canEdit, templates}` |
| `GET /:visitType/versions` | — | `{office, visitType, versions}` |
| `POST /:visitType` (save) | `{lines, baseVersion?}` (`baseVersion` is new in TE-2) | write shape |
| `POST /:visitType/restore` | `{version}` | write shape |
| `POST /:visitType/reset` | `{}` | write shape |
| `POST /:visitType/copy` | `{targetOffice}` | write shape |

- The write shape is `{office, version, template, targetOffice?}`.
- A template is either usable (`ok:true`: `source` shipped or office, `version`, `isDraft`,
  `lines`) or unusable (`ok:false`: `version`, `code: NOTE_TEMPLATE_INVALID`, `reasons`).

Which fields of each line are wording and which are logic:

| Line | Wording (editable in TE-2) | Logic (sent back exactly as loaded) |
| --- | --- | --- |
| text | `text` | — |
| subjective | `text`, `ccLabel` | — |
| assessment | `procedure`, only when not null | exam, fluoride, findings, lead, and whether `procedure` is null |
| doneAreas | `label` | `prefix` |
| control (fill-in) | — (renaming is TE-3) | `id`, `label` |
| free (typed box) | — (renaming is TE-3) | `field`, `label` |
| objective | — | `same` |
| blank, plan, srpSites, srpScaled, perioChart | — | no fields |

**b) The sample.** `AdminHygNoteWording` built its sample with a local `sampleNote()`:
- STE and HTE WNL, plaque Minimal, calculus Slight, bleeding Minimal;
- chief complaint "None", recall 6 months;
- every Done-today item with an On office line ticked;
- a quad for SRP and a quadrant for Laser.

Those inputs moved, unchanged, to `client/src/features/hyg/sampleNote.ts` as the **filled**
sample. The **blank** sample answers nothing and ticks nothing. The editor and the wording page
both call the real `renderVisitNote` with `template` and the office's HN-1 lines.

**c) Drag and drop.** Only `@dnd-kit/core` 6.3.1 is installed; there is no sortable package.
Drag is built from `useDraggable` and `useDroppable`, alongside the Move up and Move down buttons.
**No package was added.**

**d) Who can reach the page.** `ROUTE_PERMISSIONS` gives `/hyg` `hyg.read`, which admin, office
and hygiene hold; super_admin holds everything. So `/hyg/note-templates` is reachable by
hygienists and admins. Only who may SAVE is decided by the server (`canEdit`).

## What was built

**The page `/hyg/note-templates?office=&type=`** (`client/src/pages/hyg/HygNoteTemplates.tsx`):

- **Pickers.** An office picker and a visit-type picker, listing editable types only, with
  "(draft)" from `isDraftFor`. The chosen office and type are pinned into the URL, so the header
  office selector cannot switch the office under unsaved edits.
- **Lines.**
  - Each line is described in plain words.
  - Every line has Move up and Move down, and can be dragged.
  - Fixed-text and blank lines can be added between any two lines and removed.
  - Smart blocks, fill-ins and typed boxes show a lock and a one-line reason.
  - Only plain wording can be edited. An edit is `{...line, [field]: value}`, so no logic field
    can be lost.
- **Sample.** A live Blank/Filled sample through `renderVisitNote`, using the office's HN-1 lines.
- **Problems.** Problems are checked with the same schema and `templateProblems` the server runs,
  and shown beside the line that causes them; the rest are shown above. Save is disabled, with the
  reason, while any problem exists. Server refusals are shown word for word.
- **Saving.**
  - A confirm in plain words before saving.
  - After saving, the server's read-back is what is shown, not the local draft.
  - Saves always send `baseVersion`. A 409 `NOTE_TEMPLATE_CHANGED` shows the server's words and a
    "Load their version" button.
- **Versions.**
  - History marks the current version, and each other version has Restore.
  - Reset to CareIN's template.
  - Copy to the other office, offered only when another office exists and this office has its own
    saved template.
  - Each of these is confirmed first.
- **Unusable template (`ok:false`).** Its reasons are shown, with Restore and Reset offered.
- **Unsaved changes.** Changing the office or type, clicking a link, or closing the tab asks
  "Leave without saving?" first.
- **Read-only view** (no `canEdit`). One line points to the Users page. There is no Save, Add,
  Remove or Move control, and no editor-only lock reasons.

**Entry points** (no new sidebar tab), each shown only when the server says `canEdit`:
- an Administration hub card, "Hygiene note templates" (`settingsHub.ts`, module `hyg`,
  `checkRoute`);
- "Edit note templates" on the hygiene Today page (`HygDay.tsx`);
- "Edit this template" on the visit page (`VisitNoteFields.tsx`), which opens in a new tab.

**Backend: `baseVersion` on save.**
- `POST /:visitType` accepts an optional `baseVersion` (a positive integer or null).
- A stale one is refused with **409 `NOTE_TEMPLATE_CHANGED`**, the message "Someone else saved this
  template while you were editing. Reload to see their version.", and `currentVersion`. Nothing is
  stored and nothing is audited.
- The check and the insert are one statement (`INSERT_NEXT_IF_BASE`, with a `HAVING ... IS NOT
  DISTINCT FROM $8`), so two saves racing cannot both pass.
- A reset row counts as version null.
- Leaving `baseVersion` out is exactly today's behaviour, using the `INSERT_NEXT` statement.
- Restore, reset and copy are unchanged, and reject `baseVersion`.

**Fixes carried over from the TE-1 review**
- **Visit page:** when the templates can't load, it shows "This office's note template could not
  be loaded. The fields below may not match the note. Reload before staging." (`role=alert`).
- **Users page:** on each row, on both doors, there is now the "Can edit hygiene note templates"
  checkbox or a locked "(Admins always can)" state. All existing `template-edit-*` testids are
  kept, and TE-1's tests pass unchanged.

## Guardrail confirmations

- **No existing test file was edited.** Every file under a tests folder or ending `.test.*` that
  this branch touches is new (`git diff --name-status 69d385f..HEAD` shows `A`):
  - `backend/routes/hyg/hygNoteTemplateBaseVersion.test.js`
  - `new-dashboard/tests/hyg-note-template-editor.test.tsx`
  - `new-dashboard/tests/hyg-note-template-shots.test.tsx`
- **One shared test helper changed** (not a test file, disclosed anyway):
  `backend/routes/hyg/hygTestUtils.js`. The fake database learned the new statement:
  - the comment "the FIVE statements" became "the SIX statements";
  - `if (text === STATEMENTS.INSERT_NEXT)` became
    `if (text === STATEMENTS.INSERT_NEXT || text === STATEMENTS.INSERT_NEXT_IF_BASE)`;
  - a `base` parameter was added, plus a 6-line HAVING check for the new statement only.

  The existing `INSERT_NEXT` behaviour is unchanged.
- **No new package and no lockfile change.** No `package.json` or lockfile is in the diff.
- **No migration.** The guard is a new statement against TE-1's table.
- **The two pinned tests pass unchanged:** `hygNoteTemplatesReach.test.js` and
  `hygNoOdWrites.test.js` (25/25). The route file gained no require and no route.
- **Zero Open Dental calls.** Nothing in this slice touches the OD client. The backend tests assert
  `FakeOd.calls` is `[]` on the 409 path.
- **No change to staging, previewing or sending a note.** The visit page only gained a link and a
  warning.
- **The wording page still renders the same sample.** In
  `tests/hyg-note-template-editor.test.tsx`, the test "'filled' matches the wording page's old
  sample function for EVERY visit type, with and without a template" inlines the pre-TE-2 function
  verbatim and compares it with `sampleNote("filled", …)` for every visit type.
  - Mutation check: dropping the SRP quad from `sampleNote.ts` fails it.
  - `tests/admin-hyg-note-wording.test.tsx` passes unchanged.
- TypeScript strict, no `any`.

## Tests added

- **`backend/routes/hyg/hygNoteTemplateBaseVersion.test.js` (8 tests).**
  - A matching base saves.
  - A stale base answers 409 with the message and `currentVersion`, stores nothing, audits nothing
    and makes zero OD calls.
  - After a reset, the current version is null.
  - An unusable version counts as current.
  - An absent base uses `INSERT_NEXT` only.
  - Body validation, and restore, reset and copy refuse `baseVersion`.
  - A race at the store is refused, and the reset race retries.
  - The statement's shape is pinned.
- **`backend/scripts/hyg-note-templates-verify-queries.js` part R2 (real Postgres).**
  - Two connections race a guarded insert.
  - The raw statement's HAVING is checked for match, stale, none and reset.
  - It ran on an ephemeral postgres:16 with every nested older part passing and none skipped. The
    container was removed afterwards.
- **`new-dashboard/tests/hyg-note-template-editor.test.tsx` (31 tests)** covers:
  - the editing rules;
  - the sample;
  - the page: save confirm and read-back, `baseVersion` sent, the 409 conflict, refusals shown
    verbatim, problems beside a line, Restore, Reset and Copy confirms, the unusable template, the
    unsaved guard and read-only;
  - the three entry points, shown only on `canEdit`;
  - the visit-page warning;
  - the Users-page row grant on both doors.

  Mutation-checked: breaking `baseVersion`, or showing the local draft instead of the read-back,
  fails 3 tests.
- **`new-dashboard/tests/hyg-note-template-shots.test.tsx`.** Skipped unless `HYG_SHOTS=1`. It
  writes 5 screenshot sources. The PNGs (`docs/screenshots/hyg/hyg-te2-*`) are **not committed**.

## Suite counts (local, Node 22)

| Gate | Result |
| --- | --- |
| `pnpm run check` | clean |
| `pnpm run test` | 257 files and 3743 tests pass; 50 files skipped (baseline 49, plus the new screenshot file) |
| `node --check server.js` | ok |
| backend `node --test` (shard-runner) | 5588 tests: 5585 pass, 3 skipped, 0 fail |

## Staging walk (owed, not done)

Use staging only, and only roland test patient **Stedi Test 2, PatNum 12827**. Nothing in this walk
sends a note: the editor never writes to Open Dental.

1. **An admin edits at Roland.**
   - As a practice admin, open Administration → "Hygiene note templates". It should open
     `/hyg/note-templates?office=roland&type=adult_prophy_recall`.
   - Add a fixed-text line under `S:` reading "Template walk line.". Move the Plan block up one,
     then back.
   - The Filled sample should update as you type.
   - Clear the new line's text: its problem should appear beside it and Save should disable.
     Retype the text.
2. **Save.** Read the confirm and Save. The page should show version N, the server's read-back, and
   a new "current" row in the history.
3. **The visit picks it up.**
   - In a new tab, open today's Adult Prophy Recall visit for **12827** at roland, and stage the
     note. Do NOT send.
   - The staged preview should show "Template walk line." under `S:`.
   - "Edit this template" on that page should open the editor in a new tab.
4. **Conflict.**
   - Open the editor in two tabs. Save a wording change in tab A.
   - In tab B, make a different change and Save. It must be refused with "Someone else saved this
     template while you were editing. Reload to see their version."
   - "Load their version" should show tab A's change.
5. **Read-only.** Sign in as a hygienist without the grant. The page should be readable, with one
   line about the Users page and no Save button. Today and Visit should show no edit links.
6. **The grant.**
   - As an admin, on the Users page, tick "Can edit hygiene note templates" on that hygienist's row.
   - Admin rows should show "(Admins always can)".
   - The hygienist reloads and can now edit.
7. **Clean up.** Press **Reset to CareIN's template** for Adult Prophy Recall at roland, and
   confirm. Then re-stage 12827's note (re-staging replaces a Staged row). The preview should match
   the shipped layout with no walk line.
8. **Copy** (optional). Copy targets the other office's live template.
   - Only do this if staging valley is not in use. Copy roland → valley, check valley's editor shows
     it, then press Reset at valley at once.
   - Leave both offices on CareIN's template.

## Follow-ups (accepted by the PM, not done here)

- The browser's in-app Back button is not guarded against unsaved changes. Closing the tab and
  clicking links are.
- The Users page makes one grant request per row (N requests). A bulk read would make it one.

## Notes

- The page has its own office picker, pinned in the URL. It does not follow the header selector
  after it loads.
- `ccLabel` and the Done-areas `label` are editable. Fill-in and typed-box labels stay locked until
  TE-3.
- In the HygDay and HygVisit tests, the real `loadNoteTemplates` runs and its request fails
  harmlessly, the same precedent TE-1 set for HygVisit.
- No real patient names appear anywhere. Test fixtures use synthetic staff only.
