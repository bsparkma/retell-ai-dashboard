# Staged visit note: a slip answer edited after staging now marks it out of date

Branch `fix/hyg-staged-note-stale-edits`, off `origin/develop` ee3f1bd (#390 merged). **RED lane**: it adds a
value to a shared vocabulary (`StagedWrite.staleReason`), it touches the check that gates sending a note to a
chart, and it changes one existing test's assertion. Not pushed. No pull request.

**What changes for a hygienist.** She stages the visit note, then edits Patient concerns, Findings, RTC, a
graded answer or another answer the note prints. Before: nothing told her, the staged words were sent, and
the edit never reached the chart. Now: the note's card says **"Out of date — note answers changed. Stage
again"**, the Send is held, and a Send that is attempted anyway is refused with nothing written.

> **Start at "For the PR body" at the very end.** It is the current summary of the whole branch.
> The report is in build order: the first part, then Fix round 1 (renamed `note_fields` → `slip_answers`,
> added `treatment_items`, covered the treatment items and the Router, made Stage wait for her last edit),
> then Fix round 2 (merged develop a5ebef0, made Send wait too), then Fix round 3 (the client never stores an
> older slip over a newer one). Where an earlier part and a later one
> disagree — reason names, the words on screen, test file names, the open gaps, the staging walk — **the
> later one is current.** The earlier parts are kept as the record of what was built when.

**What cannot change.** Nothing in this slice writes to Open Dental, changes what is written, or lets a note
send without her confirm. It adds one refusal (`PREVIEW_CHANGED`) and one flag. No migration, route,
permission, package or lockfile change. No change to office or PatNum derivation or to CommType DefNums.

---

## Step 0 — read-only inventory

How I read the stop rule: the brief says to stop if (c) is true, and (c) itself says a test whose premise is
"editing a note field after staging leaves the note current" is expected to change, and to stop if any OTHER
test would need to. I found one premise test (below) and no other, so I built. Say so if you meant the
stricter reading.

### a) Every slip field the note reads

Line numbers are in this branch.

**The template note** (a visit type is picked): `stagedWriteComposer.noteSlipReads`, spread into
`contract.renderVisitNote` (`new-dashboard/shared/hyg/noteTemplates.ts:1224`).

| Slip field | Read at (`stagedWriteComposer.js`) | Printed by (`noteTemplates.ts`) | Currency check |
| --- | --- | --- | --- |
| `visitType` | 238; chooses the path at 787 | which template renders, 1225 | **new** `noteFieldsDigest` |
| `noteFields` (graded rows) | 239 | `control` lines 1311; STE, HTE and the doctor on the A: line 1276-1284 | **new** |
| `noteFields.drs` (again) | `routes/hyg/visit.js:265-269` `signatureFor` | the typed-name block's examining doctor | **new** (same record) |
| `patientConcerns` | 243 | S: line 1258, a `free` chief-complaint line 1323 | **new** |
| `hygieneFindings` | 244 | A: line 1286, a `free` findings line 1323 | **new** |
| `rtc` | 245 | `free` RTC line 1323 | **new** |
| `doneToday` | 246 | FL2TX on the A: line 1278; laser/SRP areas 1315; which office lines fire 1105 | **new** |
| `xrayTypes` | 247 | Radiographs taken 1265 | **new** |
| `paDetails` (only while PAs is picked) | 255 | PA details 1270 | **new** |
| `productsDispensed` | 248 | Products dispensed 1297 | **new** |
| `nextVisit.intervalMonths` | 249 | Return for Recall in N months 1293 | **new** |
| `perioChartUpdated` | 250 | Perio chart line 1305 | **new** |
| `srpQuads` | 253 | SRP sites 1327, quads scaled 1334 | **new** |
| `medicalHistory` | 793 | spliced in by the composer | existing `medicalHistoryDigest` |
| `additionalNotes` | 212, 798 | last block, 1243 | existing `additionalNotesDigest` |

**The generic note** (no visit type): `stagedWriteComposer.slipLines`, lines 343-388.

| Slip field | Line | Currency check |
| --- | --- | --- |
| `doneToday` | 347 | **new** |
| `doneTodayNote` | 351 | **new** |
| `xrayTypes` | 352 | **new** |
| `paDetails` (only while PAs is picked) | 356 | **new** |
| `examStatus` | 358 | **new** |
| `perioStage`, `perioGrade` | 361-363 | **new** |
| `patientConcerns` | 366 | **new** |
| `hygieneFindings` | 367 | **new** |
| `nextVisit.type`, `.intervalMonths`, `.lengthMin`, `.withDoctor` | 371-374 | **new** |
| `recareScheduled`, `txEnteredInOd` | 380-381 | **new** |
| `frontDeskNote`, `financialNote` | 383-384 | **new** |
| `productsDispensed` | 385 | **new** |
| `medicalHistory`, `additionalNotes` | 793, 798-801 | existing digests |

**Not slip fields, and what covers them.**

| What the note prints | From | Currency check |
| --- | --- | --- |
| Existing treatment reviewed | `hyg_existing_tx_disposition` | existing `existingTxDigest` |
| The office template's wording | `hyg_note_templates` | existing `noteTemplateRef` |
| The office's own note lines | `hyg_note_lines` | **deliberately none** (see below) |
| **Treatment identified today** | `hyg_treatment_item` rows, composer lines 808-812 | **none — a gap, see (b)** |
| The typed-name block's hygienist name and licence | the signed-in user and the staff roster | none (not an answer on the visit) |

**Deliberately excluded from the new digest.**

- `medicalHistory`, `additionalNotes`, existing treatment, the office template: each keeps its own digest or
  ref and its own reason.
- The office note-lines setting: a setting changed after staging does not re-render a staged note today, and
  still does not. Which lines a visit *fires* is covered, because the Done-today picks are.
- Slip fields the note does not print: `visitTypeSource`, `orthoScreening`, `collectAtCheckout`,
  `recordsStatus`. On a template note, also the generic note's own lines (`doneTodayNote`, `examStatus`,
  `perioStage`, `perioGrade`, `nextVisit.type/lengthMin/withDoctor`, `recareScheduled`, `txEnteredInOd`,
  `frontDeskNote`, `financialNote`) — the template renderer is never given them.

### b) The Router and the TC handoff

- **TC handoff: no gap.** `existingTxStale.staleReason` recomposes the whole handoff from what is stored now
  and compares the preview fingerprint. Items, existing answers, records and the collect list are all
  covered. Unchanged by this slice.
- **Router: the same gap, not fixed here.** It prints `slipLines`, the treatment identified today and the
  records (composer lines 748-756). Only its existing-treatment section is checked (`existingTxDigest`). A
  slip answer or a treatment item changed after the slip is staged leaves it "current", and the staged words
  are what is filed. The header of `existingTxStale.js` did not show it as covered, so I left it, and wrote
  the gap into that header. `hygNoteFieldsStale.test.js` pins today's behaviour so a later fix is a
  deliberate change.
- **The note has a second gap the brief did not list: treatment items.** The note prints "Treatment
  identified today (N)" and one line per item. An item added, edited or removed after the note is staged is
  not a slip edit, so this digest does not see it, and nothing else does either. **Not fixed**: the brief
  scopes the digest to the slip and names the reason "the note's answers". It is a small follow-up (hash the
  item lines the note prints, the way `existingTxDigest` hashes its lines) and needs its own decision on the
  reason and the wording. Until then a note staged before an item change still sends without it.

### c) Existing tests whose premise was "an edit after staging leaves the note current"

One. I found it by reading, then confirmed there is no other by running the whole backend suite with the fix
in and **no test touched**: 5,594 tests, 5,591 pass, 0 fail, 3 skipped — the same as the baseline.

| File | Line (origin/develop) | Old | New |
| --- | --- | --- | --- |
| `backend/services/hyg/checkoutV2.test.js` | 155 (title) | `…when the medical history changes — and ONLY that slip field` | `…when the medical history changes, with ITS OWN reason — another printed answer reports note_fields` |
| same | 177 | `assert.equal(existingTxStale.staleReason(note, ctx(otherField)), null);` | `assert.equal(existingTxStale.staleReason(note, ctx(otherField)), 'note_fields');` |
| same | after 177 (added) | — | `assert.equal(existingTxStale.staleReason(note, ctx(unprinted)), null);` — `frontDeskNote` alone, which a template note does not print |
| same | 85-92 (helper `stagedRow`) | built the row without the new digest | also carries `noteFieldsDigest` from the composed payload |

Note on that test: unedited, it would have **kept passing**, because its hand-built row dropped the new
digest and a row with no digest is treated as current. Its title and comment would then have asserted the
defect. I changed it so it tests the real row.

One comment-only edit, no assertion changed: `backend/routes/hyg/hygCheckoutV2.test.js:119` said "Another slip
field: nothing goes out of date (the general fix is separate)". The assertion under it is still true
(`frontDeskNote` on a template note), so the comment now says "A slip field the template note does not print".

No other existing test changed. `hygNoOdWrites.test.js`, `hygNoteTemplatesReach.test.js`,
`autonoteParity.test.js`, the #378 golden matrix and every preview-equals-sent test pass unchanged.

### d) Does anything write the slip after staging without her changing an answer?

- **Server: no.** The slip has one writer, `PUT /api/hyg/visit/:aptNum` → `visitStore.saveSlip`
  (`routes/hyg/visit.js:627`). `openVisit` inserts an empty slip and its `ON CONFLICT` branch does not touch
  it. The Send, the perio send, the ortho-screening send and the checkout alert do not write the slip. The
  one server-side rewrite inside `saveSlip` keeps the stored `orthoScreening` once it is sent; the digest does
  not read that field.
- **Client: only on a real edit.** `HygVisit.onSlipChange` is the only caller that schedules a save, and
  every action flushes a *pending* edit, never an untouched form. Each save sends the whole slip.
- **So the digest is built not to move on a re-save:** keys are sorted; free text is trimmed where the
  template renderer trims; a graded row that is present and empty is the same as an absent one; SRP quads are
  unique and ascending; fields the note does not print are not in it. Proven by tests (below).
- **One case that will surprise, and is a true positive.** The page shows a *suggested* visit type that is
  not stored until her first real edit (`HygVisit.withSuggestedType`). If she stages the note before any edit,
  the stored visit type is still empty and the staged note is the generic one. Her next edit of **any** slip
  field then stores the suggested type, and the note goes out of date. That is correct — staged again it
  prints the template note — but the edit that triggers it may be unrelated (a collect-at-checkout chip).

---

## What I built

1. **`stagedWriteComposer.noteFieldsDigest(slip)`**, beside its twins. One function, called by the composer
   at stage time and by `existingTxStale.staleReason` at read and at send.
   - With a visit type it hashes `noteSlipReads(slip)` — the exact object the template renderer is given. I
     moved those reads out of `noteTemplateLines` into `noteSlipReads` so the renderer's input and the
     digest's input are one definition. An answer the note is taught to print later is added there and is
     covered the same day. The rendered bytes are unchanged (goldens).
   - With no visit type it hashes `slipLines(visit)`, the generic note's own lines.
   - It is over the **answers**, not the rendered lines, so it does not depend on the office template or the
     office note lines. That keeps the five reasons independent.
2. **The staged note's payload carries `noteFieldsDigest`**, always (64 hex). Optional in the strict note
   schema in `sendVisit.js`, like its twins, so a note staged before this still sends.
3. **`existingTxStale.staleReason` returns `note_fields`** when the stored digest differs. A row with no
   digest is not compared and stays current. `staleKinds` selects the new column.
4. **`sendVisit.checkStagedCurrent` refuses `PREVIEW_CHANGED`**: "The note's answers changed after the note
   was staged. Nothing was sent. Stage it again so it says what is on the visit now." Both of its call sites
   (before the batch, and again once the row is claimed) go through the same function.
5. **The vocabulary value** in `new-dashboard/shared/hyg/contract.ts`, the two label maps in
   `StagedWritesTray.tsx`, and the regenerated `backend/hyg/contract.gen.cjs`.

### Where `note_fields` sits in the order, and why

`existing_tx`, `medical_history`, `additional_notes`, `note_template`, **`note_fields`** (last).

- Every case that had a reason before this slice reports the **same** reason now. The new reason only ever
  appears where the answer used to be "current".
- The five are independent: none of the other four changes this digest, and it changes none of theirs. So
  the order only decides which one is named when two changed at once.
- Whichever is named, the remedy is the same: stage the note again.

### One difference from the twins, stated plainly

The twins' digests are null when the note prints nothing for them, so a row with no digest reads as "printed
none" and goes out of date once there is something to print. `noteFieldsDigest` is never null, so a payload
without one can only be a row staged before this change, and it is **not compared** — current, whatever the
slip says. That is what the brief asked for. It means a note staged on the old build and edited afterwards
still sends its staged words, as it does today.

---

## Every reader of the vocabulary (`staleReason` / `StaleReason` and its values)

Found with a whole-repo grep for `staleReason`, `StaleReason`, `existingTxStale` and each existing value.

| Reader | What it does with the reason | Change |
| --- | --- | --- |
| `new-dashboard/shared/hyg/contract.ts` `StagedWriteSchema.staleReason` | the enum, and its doc comment | **added `note_fields`** |
| `backend/hyg/contract.gen.cjs` | the backend's bundle of the above | **regenerated** |
| `backend/services/hyg/existingTxStale.js` `staleReason`, `staleKinds`, `annotate` | produces the reason | **returns `note_fields`**; JSDoc union and header updated |
| `backend/services/hyg/sendVisit.js` `STALE_WORDS` | `STALE_WORDS[reason]` in the refusal | **added the entry** (a missing one would print "undefined after the note was staged") |
| `backend/services/hyg/sendVisit.js` `checkStagedCurrent` | passes the row's digests in | **passes `noteFieldsDigest`** |
| `new-dashboard/client/src/features/hyg/visit/StagedWritesTray.tsx` `STALE_LABELS` | the card's "Out of date — …" line | **added** `note answers changed` |
| same file, `STALE_SENTENCES` | the Send button's reason | **added** `the note's answers changed` |
| `new-dashboard/client/src/pages/hyg/HygVisit.tsx:443` | `staleReason === "note_template"` re-reads the templates | none needed: a slip edit does not change the templates |
| `new-dashboard/client/src/pages/hyg/HygVisit.tsx:600` | copies the flag and reason from a save's read-back | none needed: passes any value through |
| `backend/routes/hyg/visit.js` `getVisitView`, `viewPayload` | call `annotate` | none needed |
| `new-dashboard/client/src/features/hyg/api.ts` | zod-parses every visit response with the enum | none needed in code — **see the deploy note below** |
| `backend/routes/hyg/hygTestUtils.js` | the fake database's copy of the staleness SELECT | **updated** (below) |
| Tests that name a value: `checkoutV2.test.js`, `hygCheckoutV2.test.js`, `hygAdditionalNotes.test.js`, `hygNoteTemplates.test.js`, `hygExistingTxCompact.test.js`, `hyg-checkout-v2.test.tsx`, `hyg-note-templates.test.tsx`, `tc-checkout-v2-shots.test.tsx`, `hyg-existing-tx-compact*.test.tsx` | assert existing reasons | only `checkoutV2.test.js`, as listed in (c) |

Both client maps are `Record<StaleReason, string>`, so a missing entry is a compile error (`pnpm run check`).
There is no database CHECK constraint on the reason: it is computed, never stored. No doc outside
`docs/reports/` lists the values.

**Bundle command** (from `new-dashboard/tests/hyg-contract-bundle.test.ts`, run from `new-dashboard/` with the
pinned esbuild through pnpm 10.4.1, never npx):

```
pnpm exec esbuild ../backend/hyg/contract.entry.ts --bundle --platform=node --format=cjs \
  --alias:zod=./node_modules/zod --outfile=../backend/hyg/contract.gen.cjs
```

The bundle diff is 7 lines: the enum and its comment. `tests/hyg-contract-bundle.test.ts` passes.

## The helper change (`backend/routes/hyg/hygTestUtils.js`)

`FakeHygDb` matches the staleness SELECT verbatim. Exactly two things changed, both in that one branch:

- the regex now expects `…AS note_template_ref,` followed by `payload->>'noteFieldsDigest' AS note_fields_digest`;
- each returned row gains `note_fields_digest` (the payload's string, else null).

## The visit page (item 6)

Nothing on the page needed to change beyond the two labels.

- The slip autosave's response is already annotated (`viewPayload`) and adopted, so the card turns amber as
  soon as her edit is saved, without a reload.
- The card shows "Out of date — note answers changed. Stage again", the staged words struck through under
  "Out of date — not what will be sent", and the existing "Stage again" button.
- The Send button is held with: "Stage the visit note again first — the note's answers changed after it was
  staged."

---

## Tests added

| File | Tests | What it proves |
| --- | --- | --- |
| `backend/services/hyg/noteFieldsDigest.test.js` | 15 | One function for stage and check. For every visit type (and the generic note) × 32 edits: whenever the composed note prints differently, the digest differs and the reason is `note_fields` — 150+ printing edits, and every family prints differently on at least one note. No-ops: re-parsed, keys reversed, an empty graded row, trimmed spaces, fields the note does not print. The other digests and the office template/lines do not move it. The order of reasons, alone and in every pairing. A row with no digest. Router and handoff unchanged. |
| `backend/routes/hyg/hygNoteFieldsStale.test.js` | 23 | Through `/api/hyg`, one test per family (graded answer, patient concerns, findings, RTC, done today, x-rays, PA details, products, recall interval, perio chart updated, SRP quads, visit type, visit type picked on a generic note, a generic-only line): flagged `note_fields` in the save's response and on the GET; the Send refused `PREVIEW_CHANGED` alone and in a batch with **zero Open Dental writes** and the note left Staged; staged again it is current and sends exactly the re-staged words. Then: identical re-saves, re-open, and non-printed edits (ortho screening, collect, records, suggested/chosen) never flag, on both notes, and the note still sends. A send of another unit does not write the slip. A payload with the digest stripped is current and sends its staged words. Additional notes, medical history, existing treatment and the office template each report their own reason, alone and beside a changed answer. Router and handoff rows are not flagged and still send; the handoff still reports `handoff`. |
| `new-dashboard/tests/hyg-note-fields-stale.test.tsx` | 10 | The contract accepts `note_fields`. The tray renders the card line, the struck-through preview, the held Send and its sentence, and "Stage again" calls `onStage("note")`. A Failed and out-of-date note says "Retry, then stage again". **Every** reason the schema knows renders a label in both places and never "undefined". |

I checked the tests bite: with the comparison disabled, 22 of the 38 new backend tests fail; with `findings`
dropped from the digest, or the generic lines dropped, 4 fail each.

**Byte-identical notes.** The printed note is unchanged for the same slip. The existing goldens and parity
tests prove it and passed unchanged: `hygAdditionalNotes.test.js` and `hygNoteTemplates.test.js` (the #378
matrix, `additionalNotes.golden.json`), `hygNoteLinePlacement.test.js`, `autonoteParity.test.js`,
`stagedWriteComposer.test.js`, and every preview-equals-sent assertion. They hash `preview` and `payload.text`,
which this slice does not touch; the payload only gains one key.

---

## Gates

Node v22.23.5. pnpm **10.4.1**, the repo's pinned version, run through corepack; no file changed to get it.

| Gate | Result |
| --- | --- |
| `cd backend && npm ci` | exit 0 |
| `node --check server.js` | OK |
| `node --test` | **5,632 tests, 5,629 pass, 0 fail, 3 skipped** (exit 0) |
| `node scripts/shard-runner.mjs` (what CI runs) | 4 shards, all green: **5,632 tests, 5,629 pass, 0 fail, 3 skipped** — on the second run; see below |
| `cd new-dashboard && pnpm install --frozen-lockfile` | exit 0, lockfile unchanged |
| `pnpm run check` (`tsc --noEmit`) | exit 0 |
| `pnpm run test` (`vitest run`) | 259 files passed, 50 skipped; **3,775 tests passed, 288 skipped, 0 failed** |

- Baseline on `origin/develop` ee3f1bd, same machine: backend 5,594 tests, 5,591 pass, 0 fail, 3 skipped. The
  difference is the 38 new backend tests. (During that baseline run I applied a behaviour-preserving refactor
  to one file for about a minute and then set it aside; the later run with the whole fix and no test touched
  gave the same counts.)
- The 50 skipped dashboard files are all `*-shots.test.tsx` (screenshot tests, off unless asked for). I did
  not take a dashboard baseline.
- None of the four known flakes in CLAUDE.md §8.4 fired.
- **One run was red for a reason that is this machine's, and I re-ran it.** The first `shard-runner` run
  reported shard 4 as failed: `services/tcNurture/tcNurturePlan.test.js`, file-level, `signal: 'SIGKILL'`, no
  assertion, and the total dropped to 5,618. The kernel log shows why: the sandbox's memory limit killed that
  `node` process (`Memory cgroup out of memory: Killed process … (node)`). That file is not in this slice. In
  isolation it passes (`node --test services/tcNurture/tcNurturePlan.test.js`: 15 tests, 15 pass), and the
  whole shard runner, run again with nothing else running, is green with the full count. No test was edited
  for it.
- Not run here: migrations against an ephemeral Postgres and `scripts/smoke-spine.js` (CI steps, not in the
  brief's gates; this slice has no migration). `git fetch` / a merge of `origin/develop` was not done — the
  brief forbids network git — so these are the branch-tip results on ee3f1bd, not a fresher merge tree.
- `node .claude/scripts/classify-lane.mjs`: **`LANE: RED`** (exit 2), as expected: an enum in the shared
  contract, and lines changed in two existing test files.

---

## Things to know before this is promoted

1. **A browser tab left open across the deploy.** The page zod-parses every visit response against the enum
   (`features/hyg/api.ts` `parseVisit`). A tab still running the old JavaScript does not know `note_fields`.
   If its hygienist stages a note after the deploy and then edits an answer, the save's response fails to
   parse and the page shows "CareIN saved something this page could not read back" until she reloads. The
   save itself succeeded. This is from reading the code; I did not reproduce it. The two reasons added
   before this one had the same exposure, but this one is reached by ordinary editing. **Promote outside
   clinic hours, or have hygienists reload the visit page after the deploy.**
2. **Rollback.** A note staged on this build carries a key the previous build's strict schema does not
   know. After a rollback, sending it fails with "This write was staged by a different version of CareIN…
   Stage it again", writing nothing. Safe, but worth knowing.
3. **A later change to the digest's shape** makes every note staged before that deploy read out of date
   once. That is the safe direction; the remedy is one tap.
4. **Done-today order.** The digest keeps the stored order of the Done-today, X-ray and product picks,
   because the note prints them in that order. Un-ticking and re-ticking a chip moves it to the end, so the
   note reads out of date even when this visit type prints nothing for that chip. A false "out of date", by
   the brief's stated preference.
5. **The two gaps in (b)** — treatment items on the note, and the Router's slip and items — are still open.

## What I could not do

- Push, open a pull request, or run the gates on a fresh merge with `origin/develop` (forbidden here).
- Reproduce the open-tab case in item 1 in a browser.
- Click through staging. The walk below is for you.

---

## Staging walk

Superseded: the words on screen changed in Fix round 1. The current walk is at the end of this report.

---

# Fix round 1

Four new commits on the same branch, on top of the two above. Nothing amended. Not pushed.

| Commit | What |
| --- | --- |
| `ac3ae322` | Items 1 and 3: the treatment items a staged **note** prints; `note_fields` renamed `slip_answers` |
| `6865126e` | Item 2: the **Router** |
| `c7cf3aae` | Item 4: Stage stores her pending edit first |
| (this one) | This section |

The Router is its own commit on purpose: it carries one edit to an existing assertion that the brief's letter
did not pre-approve (see "Existing-test edits"). If you do not want that edit, `git revert 6865126e` drops
the Router work and nothing else.

## What a hygienist sees now

- She stages the note or the routing slip, then changes an answer it prints. Its card says **"Out of date —
  an answer it prints changed. Stage again"**.
- She adds, edits or removes a treatment item. Each staged unit that prints the treatment says **"Out of
  date — treatment identified today changed. Stage again"**.
- She types in Findings and presses Stage straight away. The edit is saved first, then staged. The note
  is current.
- In every out-of-date case the Send is held, and a Send attempted anyway is refused with nothing written.

## 1. Treatment items on the note

- `stagedWriteComposer.treatmentItemLines(items)` is the one function that says what is printed from the
  items: "Treatment identified today (N):" and one line per item, in the order the visit holds them. The
  note and the Router both print from it. The printed bytes are unchanged (goldens).
- `treatmentItemsDigest(kind, items)` hashes `treatmentItemReads(kind, items)`, the same object the composer
  prints from. The note's payload always carries `treatmentItemsDigest`; it is optional in the strict
  schema.
- `existingTxStale.staleReason` reports `treatment_items` on a mismatch. A row without the digest is not
  compared.
- **No-ops do not flag.** The digest is over the printed lines. Saving an item again unchanged, or changing
  a field no line prints (its note, the motivation, schedule-next, a photo), leaves it where it was. Order
  is the stored order, which is the printed order; a reorder would print differently and does flag.
- **Nothing writes items on its own.** The only writers are the three item routes
  (`routes/hyg/visit.js:753, 794, 844`). No send changes an item's status.

## 2. The Router: digests, not recomposition

**What the Router prints**, in four blocks (`stagedWriteComposer.js`, the `router` branch):

| Block | From | Covered by |
| --- | --- | --- |
| The slip's own lines (`slipLines`), whatever the visit type | the slip | `slipAnswersDigest('router', slip)` |
| Treatment identified today | the treatment items | `treatmentItemsDigest('router', items)` |
| Existing treatment | the stored answers | `existingTxDigest` (already there) |
| Records for the planned treatment | which records the items need × the slip's record statuses | the needed list in the items digest; the statuses in the slip digest |

**What the Router reads is not what the note reads**, and I did not assume it was. It prints the generic
lines even when a visit type is picked. So a graded row, RTC, the perio-chart line, the SRP quads and the
visit type itself do not move it; the exam status, the front-desk fields and the record statuses do. A test
pins both directions with one save.

**Why digests.** Recompose-and-compare (how the TC handoff is checked) would be as complete. I chose the
two digests because:

- Recomposition cannot say *which* thing changed. Naming `slip_answers` or `treatment_items` needs the
  digests anyway.
- Recomposition would judge every Router staged before this change — a row with no record of what it was
  composed from. You asked for legacy rows to stay current and send; an absent digest is simply not
  compared, the rule every other reason follows.
- The composer now prints the Router from the same two objects the digests hash
  (`slipReads('router', …)`, `treatmentItemReads('router', …)`), so the check cannot drift from the print.

**Is it provably complete?** Yes, by the table: every block has a digest over a superset of what it prints,
and there is no fifth block. A unit test also checks it: across every visit type and 32 slip edits, the
Router reads out of date *exactly* when its composed preview differs.

**Volatility (your stop condition): none found.** The Router's words depend on the slip, the items and the
stored existing-treatment answers. No time of day, no actor, no counter. The date appears only in the
summary line, which is not part of the preview or the PDF's lines. I did not stop.

**One deliberate over-approximation.** The Router's slip digest holds the whole record-status map, not only
the statuses of records today's treatment needs. Reading the items there would make an added item report
"an answer changed". The cost: a status saved for a record that is *not* needed reads as a change although
the Router prints the same words. The form only offers statuses for needed records
(`RouterSlip.tsx:328-352`), so only a hand-made request gets there. Pinned by a test.

## 3. Naming

| Was | Now |
| --- | --- |
| reason `note_fields` | `slip_answers` |
| — | `treatment_items` |
| payload key `noteFieldsDigest` | `slipAnswersDigest` (note and Router) |
| — | `treatmentItemsDigest` (note and Router) |
| `noteFieldsDigest(slip)` | `slipAnswersDigest(kind, slip)` |
| — | `treatmentItemsDigest(kind, items)`, `treatmentItemLines(items)` |

**Order:** `existing_tx`, `medical_history`, `additional_notes`, `note_template`, `slip_answers`,
`treatment_items`. The Router has no note-only reasons: `existing_tx`, `slip_answers`, `treatment_items`.
The TC handoff is unchanged (`handoff`, by recomposition).

**Words.**

| Reason | Send refusal (server) | Card | Send button's reason |
| --- | --- | --- | --- |
| `slip_answers` | "An answer it prints changed after the note/slip was staged. Nothing was sent. …" | "Out of date — an answer it prints changed. Stage again" | "an answer it prints changed" |
| `treatment_items` | "The treatment identified today changed after the note/slip was staged. …" | "Out of date — treatment identified today changed. Stage again" | "the treatment identified today changed" |

I did not use your example card words "answers changed" and "treatment changed". The existing-treatment
reason's card already says exactly **"answers changed"**, so the first would have been identical to it, and
"treatment changed" reads like existing treatment. A client test asserts the three (`existing_tx`,
`slip_answers`, `treatment_items`) read differently on the card and in the Send's reason.

### Every reader, again

| Reader | Change this round |
| --- | --- |
| `new-dashboard/shared/hyg/contract.ts` `StagedWriteSchema.staleReason` | enum: `note_fields` out; `slip_answers`, `treatment_items` in; comment rewritten for note and slip |
| `backend/hyg/contract.gen.cjs` | regenerated with the pinned esbuild (same command); bundle test passes |
| `backend/services/hyg/existingTxStale.js` | `staleReason` returns both; JSDoc union; header rewritten (the reasons, the order, why the Router is checked by digest, what is still not covered); `staleKinds` selects `slip_answers_digest` and `treatment_items_digest`; `SLIP_AND_ITEM_KINDS = ['note', 'router']` |
| `backend/services/hyg/sendVisit.js` `STALE_WORDS` | `note_fields` out; both in |
| same, `PAYLOAD_SCHEMAS.note` | `noteFieldsDigest` out; `slipAnswersDigest`, `treatmentItemsDigest` optional |
| same, `PAYLOAD_SCHEMAS.router` | `slipAnswersDigest`, `treatmentItemsDigest` optional (it is strict, so they had to be named) |
| same, `checkStagedCurrent` | passes both digests to `staleReason` |
| `StagedWritesTray.tsx` `STALE_LABELS`, `STALE_SENTENCES` | `note_fields` out; both in (both maps are `Record<StaleReason, string>`, so a missing word is a compile error) |
| `HygVisit.tsx:443` (`note_template` re-reads templates), `:600` (copies the reason) | none needed |
| `routes/hyg/visit.js` `getVisitView`, `viewPayload` | none needed; the item routes already answer through them, so an item change flags in its own response |
| `features/hyg/api.ts` (zod-parses every visit response) | none in code; see the release notes below |
| `backend/routes/hyg/hygTestUtils.js` | the staleness SELECT regex expects `…AS note_template_ref,` then `payload->>'slipAnswersDigest' AS slip_answers_digest,` then `payload->>'treatmentItemsDigest' AS treatment_items_digest`; each returned row carries those two columns. Nothing else. |

No other file reads a reason value. `grep -rn "note_fields"` over `backend/` and `new-dashboard/` finds only
the client test that asserts the old word is refused, and two unrelated TC-referral files that contain the
substring.

## 4. Stage waits for her last edit

**Step 0.** `run()` (every tray action except Stage and Send), `onOrthoSend` and `onCheckoutAlert` share one
sequence: cancel the debounce timer, await `saveInFlight`, take `pendingSlip`, `openVisit` if there is no
visit, `saveSlip` the pending slip, then act. `onStage` did none of it. **`onSend` does none of it either**
(see open items).

**What changed** (`HygVisit.tsx`, `onStage`): the same sequence, step for step, before `stageWrite`.

- If that save fails, the stage is **refused**: the save's own error goes to the page's existing error
  banner (`hyg-visit-inline-error`), nothing is staged, and the edit is kept pending. No new wording.
  `run()` carries on after a failed save; Stage does not, because staging words that lack what is on her
  screen is this defect.
- A debounced save that had *already* failed left nothing pending, so Stage could not have known. A small
  ref (`unstoredSlip`) remembers that slip until a later edit or save replaces it, and Stage retries it.
- `run()`, the ortho send and the checkout alert are not touched.

**No existing test pinned "Stage does not wait".** The full dashboard suite passed with no existing test
changed.

## Existing-test edits this round (old → new)

| File | Old | New | Why |
| --- | --- | --- | --- |
| `backend/services/hyg/checkoutV2.test.js` (the same premise edit as before; line 177 on origin/develop) | origin/develop: `…staleReason(note, ctx(otherField)), null);` — after my first commit: `…, 'note_fields');` | `…, 'slip_answers');` | the rename. Title and the `stagedRow` helper's key renamed to match. |
| `backend/routes/hyg/hygCheckoutV2.test.js` line 122 on origin/develop | `assert.equal(byKind(visit, 'router').existingTxStale, false);` (after saving `frontDeskNote`) | `assert.equal(byKind(visit, 'router').existingTxStale, true);` and `assert.equal(byKind(visit, 'router').staleReason, 'slip_answers');`, then `visit = await stage(app, 'router');` and `assert.equal(byKind(visit, 'router').existingTxStale, false);` | **the Router's premise.** The Router prints the front-desk note, so this assertion pinned the defect item 2 closes. The re-stage is there so the test's later assertions (the Router is not marked by a medical-history change) run unchanged. |

**The second row needs your eyes.** Your message expected one existing-test edit; closing the Router gap
needed this one too. It is the same kind of edit — an assertion that the staged unit stays current after an
answer it prints was changed — but for the Router, and the brief's letter says to stop for any other test.
I read item 2 as authorising it, did it, and isolated it in `6865126e`. It was the only existing test that
failed: I ran the whole backend suite with the Router change in and no test touched, and it was the one
existing failure (the other 11 were my own tests from this slice).

My own tests from the first commit changed too: the three files are renamed
(`stagedUnitDigests.test.js`, `hygStagedStaleEdits.test.js`, `hyg-staged-stale-edits.test.tsx`), and the two
that pinned "Router rows are not flagged" are replaced by Router tests.

`hygNoOdWrites.test.js`, `hygNoteTemplatesReach.test.js`, `autonoteParity.test.js`, the #378 goldens and
every preview-equals-sent test pass unchanged. The printed note and the printed Router are byte-identical
for the same visit.

## Tests

| File | Tests | Adds this round |
| --- | --- | --- |
| `backend/services/hyg/stagedUnitDigests.test.js` | 27 (was 15) | Note items: added, edited (priority, teeth, code, surfaces, diagnosis, status, category), removed, reordered → `treatment_items`; unchanged re-save, key order, and non-printed fields → current. Router: carries both digests; out of date exactly when its preview differs, every visit type × 32 edits; record status vs records needed; no-ops; order of reasons; legacy row; items. The two new reasons are independent and ordered. Each digest missing on its own. Handoff unchanged. |
| `backend/routes/hyg/hygStagedStaleEdits.test.js` | 36 (was 23) | Through `/api/hyg`: item added / edited / removed after staging the **note**, and again after staging the **Router** — flagged in the item route's own response and on the GET, Send refused `PREVIEW_CHANGED` with zero Open Dental writes, staged again it sends. A Router answer changed: refused alone and in a batch with the handoff, nothing filed, nothing to TC; staged again it files. A record status marks the Router, not the note. One save read by each unit. Legacy note without the items digest, and legacy Router without either, stay current and send. Older reasons still named first. Item no-ops. |
| `new-dashboard/tests/hyg-staged-stale-edits.test.tsx` | 14 (was 10) | Both words accepted, `note_fields` refused; the treatment card and Send sentence; the Router's card; two units with different reasons; the three confusable reasons read differently. |
| `new-dashboard/tests/hyg-stage-after-edit.test.tsx` | 6 (new) | On the real visit page: edit then Stage → `saveSlip` then `stageWrite`, the staged words include the edit, no "Out of date", and the cancelled debounce does not save again; a save in flight is waited for; a failed save refuses the stage and keeps the edit; an earlier failed autosave is retried; nothing pending → no save; "Stage again" takes the same path. |

The tests bite: with the Router left out of the check, 21 backend tests fail; with the items comparison
disabled, 15; with the Stage change reverted, 5 of the 6 page tests.

## Gates (on the final tree, `c7cf3aae` plus this report)

Node v22.23.5. pnpm 10.4.1 through corepack, no file changed to get it.

| Gate | Result |
| --- | --- |
| `cd backend && npm ci` | exit 0 |
| `node --check server.js` | OK |
| `node --test` | **5,657 tests, 5,654 pass, 0 fail, 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards, all green: **5,657 tests, 5,654 pass, 0 fail, 3 skipped** |
| `cd new-dashboard && pnpm install --frozen-lockfile` | exit 0, lockfile unchanged |
| `pnpm run check` | exit 0 |
| `pnpm run test` | 260 files passed, 50 skipped; **3,785 tests passed, 288 skipped, 0 failed** |

- Backend is the 5,594 baseline plus 63 tests of mine. Dashboard is the earlier 3,775 plus 10.
- The 50 skipped dashboard files are the `*-shots.test.tsx` files, as before.
- No sandbox memory kill this round (the kernel log shows only the one from the first round). No known
  flake fired. Nothing was re-run in isolation.
- `classify-lane.mjs`: `LANE: RED`.
- Still not run: a merge with a fresh `origin/develop` (no network git here), migrations, the smoke script.

## Open items — not in this round

1. **A save that lands during a send (reviewer F2).** The send's second check, after a row is claimed,
   reuses the visit loaded when the request began. A slip or item save that lands mid-send is not seen.
   Pre-existing for `medical_history` and `additional_notes`; now true of the two new reasons too.
2. **The staff roster (reviewer F3).** The typed-name block's roster is not re-checked after staging.
3. **The suggested visit type.** Staging before any edit composes the generic note, because the suggested
   type is on screen but not stored. Pre-existing. The next slip edit stores it and marks the note out of
   date, correctly.
4. **Rollback.** A note or Router staged on this build carries keys the previous build's strict schemas do
   not know. After a rollback, sending it fails closed ("staged by a different version… Stage it again").
5. **An old browser tab.** The page zod-parses visit responses. A tab still on the old JavaScript cannot
   read a visit carrying `slip_answers` or `treatment_items` and shows "CareIN saved something this page
   could not read back" until reloaded. Promote outside clinic hours, or have hygienists reload.
6. **Send does not flush a pending edit either** (found in item 4's Step 0, not asked for). An edit typed
   and followed within 800 ms by Send and its confirm is not stored before the send; the units go with their
   staged words and the edit saves afterwards. Narrow, because the confirm dialog sits between. Same family
   as item 1.
7. **A held SRP edit.** Picking SRP with no quad yet is held on screen and not stored (existing behaviour).
   Stage then stages the stored slip. Picking the quad saves it and marks the note out of date, correctly.
8. **Done-today order**, from the first round: un-ticking and re-ticking a chip moves it to the end and can
   flag a unit that prints nothing different.

## Staging walk — Stedi Test 2 (12827) at Roland. STAGE ONLY. Do not press Send.

Needs an appointment on today's Roland hygiene schedule for the test patient **Test 2, Stedi (12827)**.
Reload the page once after the deploy before you start.

**A. An answer, on the note**

1. Open staging.carein.ai → Hygiene → Roland → that appointment. Pick **Adult Prophy Recall**. In
   **Findings** type `Test findings one`. Wait for "Saved".
2. On **Visit note** press **Stage**. Expect the preview to show `Findings: Test findings one`, no amber line.
3. Change **Findings** to `Test findings two` and wait for the save. Expect, without reloading:
   - amber on the note's card: **"Out of date — an answer it prints changed. Stage again"**;
   - the staged words struck through under "Out of date — not what will be sent";
   - the Send button greyed out, with "Stage the visit note again first — an answer it prints changed after
     it was staged."
4. Press **Stage again**. Expect the amber line gone and `Findings: Test findings two` in the preview.

**B. The note and the routing slip, and a treatment item**

5. On **Routing slip** press **Stage**. Both cards are now staged and current.
6. Under **Treatment identified today** add an item (for example a crown on #30). Expect **both** cards to
   turn amber: **"Out of date — treatment identified today changed. Stage again"**, and under the Send
   button "Stage the routing slip and visit note again first — the treatment identified today changed after
   it was staged." (The two names may be in either order.)
7. Press **Stage again** on each. Expect both current, and the new item listed in both previews.
8. Type in the **For the front desk** box. Expect the **routing slip** to go amber ("an answer it prints changed")
   and the **visit note** to stay current — the note does not print that line. Stage the slip again.

**C. Stage straight after typing**

9. Take the staged note off the list (the red trash-can button on its card). Type something new in **Findings** and, without waiting for
   "Saved", press **Stage** on the visit note at once.
   - Expect the preview to contain what you just typed, and **no** amber line — then or a few seconds later.

**D. Leave it clean**

10. **Do not press Send.** Take the staged note and the staged routing slip off the list (the red
    trash-can button on each card).

---

# Fix round 2

Your rulings on round 1 are recorded: the second existing-test edit is approved and the Router commit stays;
the wording table ships as written; digests for the Router stand.

New commits, nothing amended, not pushed:

| Commit | What |
| --- | --- |
| `32ce7b9a` | Merge `origin/develop` (a5ebef0, #392 TE-3b) |
| `da7e8210` | Use real fill-in choices in my digest test matrix after TE-3b |
| `0399c7a0` | Item 2: Send stores her pending edit before the confirm opens |
| (this one) | This section and "For the PR body" |

## 1. The merge

`git merge --no-edit origin/develop`, no fetch. **Nothing conflicted.**

- `backend/hyg/contract.gen.cjs`: git merged it without a conflict (my enum change and #392's changes are
  in different regions). I did not trust that: I regenerated it with the pinned esbuild
  (`pnpm exec esbuild ../backend/hyg/contract.entry.ts --bundle --platform=node --format=cjs
  --alias:zod=./node_modules/zod --outfile=../backend/hyg/contract.gen.cjs`, from `new-dashboard/`, pnpm
  10.4.1). The regenerated file is **byte-identical** to the merged one, and
  `tests/hyg-contract-bundle.test.ts` passes.
- `noteTemplates.ts`, `noteTemplateData.ts`, `VisitNoteFields.tsx`: #392's only; this branch does not touch
  them.

**The interaction you asked about (`droppedGrades` / `printedField`).**

- Confirmed by reading: the slip digest is over the STORED graded rows (`answeredNoteFields`: the picks and
  the trimmed detail). It never asks which picks are current choices, so it does not depend on #392's rule.
- The property test holds on the merge tree: for every visit type and 32 slip edits, whenever the composed
  template note prints differently, the digest differs and the reason is `slip_answers`.
- **One thing did fail after the merge, in my own test, and it was the test's fault.** My fixture used picks
  that are not real choices ("Mod", "II", "Abnormal"). Since #392 those are not printed, so one family in the
  matrix ("a graded answer cleared") stopped printing anything and its vacuity guard ("every family prints
  differently on at least one note") failed. The property itself never failed. The fixture now uses real
  choices (`da7e8210`).
- A new test pins the interaction itself:
  - a stored pick that is not a choice is not printed, and her typed detail still is;
  - swapping one such pick for another prints the same words and still moves the digest — a false "out of
    date", never a missed change;
  - making it a choice in an office template prints it, moves `noteTemplateRef`, reports `note_template`,
    and leaves the slip digest where it was.
- So: a template or choices change is covered by `noteTemplateRef`, a visit-type change by the slip digest,
  and a stored-answer change by the slip digest.

## 2. Send waits for her last edit

**Step 0 — the Send flow.** Pressing "Send N to Open Dental" in the tray captured the ready rows and opened
the confirm (`setConfirming(ready)`). Accepting it built the confirmations and called the page's `onSend`,
which called the API. Neither step looked at the slip's pending save.

- No existing test pinned "Send does not wait for a pending save". Every existing page test that drives Send
  does so on an untouched slip. The whole dashboard suite passed with no existing test changed.
- Flushing before the dialog did not need the send flow restructured: one optional tray prop, one small
  state flag. The confirm's content, `onConfirm`, the request and the server are untouched. I did not stop.

**What changed.**

- `HygVisit.storePendingSlip` is the one helper Stage and Send now share (Stage's inline sequence moved into
  it, unchanged): cancel the debounce, wait for a save in flight, store the pending slip or an autosave that
  already failed. A failed save answers `failed`, shows the page's existing error banner, and keeps the edit
  pending.
- **When Send is pressed** the tray calls the new optional `onBeforeSend` prop.
  - Nothing waiting (the usual case): the page answers `true` at once, not as a promise, and the confirm
    opens in the same tick it always did.
  - A save waiting: the page stores it. The confirm then opens from the rows the tray is rendered with
    *after* that save, through the same gate the button applies. If the edit put a unit out of date, no
    confirm opens: its card says "Out of date", the Send is held, and no send request is made.
  - The save failed: no confirm, the banner, nothing sent.
- **At the confirm** `onSend` stores again before the request, skipped entirely when nothing is waiting. A
  failed save sends nothing. If an edit that landed while the dialog was open made a confirmed unit out of
  date, the server refuses the send (`PREVIEW_CHANGED`) as it does today, and the page shows that refusal.

**It only adds a refusal.** An untouched page makes the same request with the same body; a test asserts the
whole argument list.

## Tests added this round

| File | Tests | What |
| --- | --- | --- |
| `backend/services/hyg/stagedUnitDigests.test.js` | 28 (was 27) | The TE-3b interaction test above. Fixture picks are now real choices. |
| `new-dashboard/tests/hyg-stage-send-after-edit.test.tsx` (was `hyg-stage-after-edit`) | 13 (was 6) | On the real visit page. Untouched page: the confirm opens in the same tick, no save, the request unchanged. Edit then Send: stored first, the note shows out of date, no confirm, no send request, and the cancelled debounce does nothing later. Edit that leaves the unit current: stored, then the confirm, the untouched request. Failed save: banner, no confirm, nothing sent, edit kept. A save in flight is waited for. At the confirm: an edit that arrived late is stored before the send and the server's refusal is shown; a failed save there sends nothing. |

With the Send change reverted, 6 of the 7 Send tests fail (the untouched-page test passes either way, which
is its point).

## Gates on the merge tree (`0399c7a0`; this report is the only later change)

Node v22.23.5. pnpm 10.4.1 through corepack.

| Gate | Result |
| --- | --- |
| `cd backend && npm ci` | exit 0 |
| `node --check server.js` | OK |
| `node --test` | **5,669 tests, 5,666 pass, 0 fail, 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards, all green: **5,669 tests, 5,666 pass, 0 fail, 3 skipped** |
| `cd new-dashboard && pnpm install --frozen-lockfile` | exit 0, lockfile unchanged |
| `pnpm run check` | exit 0 |
| `pnpm run test` | 261 files passed, 50 skipped; **3,826 tests passed, 288 skipped, 0 failed** |

- Backend: 5,657 before the merge, plus #392's 11, plus my 1. Dashboard: 3,785, plus #392's 34, plus my 7.
- No sandbox memory kill, no known flake, nothing re-run in isolation. The 50 skipped files are the
  `*-shots.test.tsx` files.
- Whitespace: `git diff --shortstat origin/develop...HEAD` is 15 files, 3,888 insertions, 50 deletions
  before this report commit, and identical with `--ignore-all-space --ignore-blank-lines`. No file in the
  diff has a carriage return.
- `classify-lane.mjs`: `LANE: RED`.
- Not run: migrations and the smoke script (no migration in this branch).

---

# Fix round 3

Client only. One commit, `c1f6aa7a`, plus this section. No server change, no change to what is sent, no
existing test changed. Not pushed.

## F1 — an older failed autosave could be stored over a newer slip (blocking)

**The finding is right, and I introduced it.** In rounds 1 and 2 a debounced save that failed was remembered
(`unstoredSlip`) whenever nothing was pending at that moment. But the debounce does not wait for a save in
flight, so two saves can be out at once: A slow, B typed and stored, A then fails with nothing pending — and
A was remembered. Stage or Send then saved A over B. The server held A, the unit was staged from A with
digests that matched A, and her screen showed B.

**I reproduced it before fixing it.** On `5b0723b2`, with the tests written first:

| Test | On `5b0723b2` | After |
| --- | --- | --- |
| (a) A in flight, B stored, A fails, Stage | **fails**: saves asked for were `A, B, A` | passes: `A, B`; server holds B; staged words are B's |
| (b) the same, then Send | **fails**: a third save, of A | passes: no save; the confirm opens for B's rows; the request is the untouched one |
| (a2) B's save fails too, then A fails, Stage | **fails**: Stage stored A | passes: Stage stores B |
| (c) one failed autosave, nothing newer, Stage | passes | passes (still retried) |
| (d) failed autosave, send refusal reloads the page, Stage | **fails**: the old words were saved over the reloaded screen | passes: nothing saved |
| (e) a tray action's own slip save fails late, B stored meanwhile, Stage | **fails**: A saved again | passes |

**The design: one guarded ref, and no memory of failures.** I considered keeping `unstoredSlip` with a
sequence number guard, and chose instead to remove it. `unsavedEdit` holds *the newest slip she has typed
that no save has been acknowledged for*:

- **Set** only by `onSlipChange`, to the edit just typed. So it is never anything but the latest edit. (A
  held SRP edit, which cannot be stored, sets it to null — nothing older may stand in for it.)
- **Cleared** when a save of that same slip object is acknowledged, by any path (`slipStored`), or when the
  draft is replaced from the server (`forgetUnsavedEdits`).
- **A failed save never writes it.** If the slip that failed is still the newest, it is still there; if she
  has typed since, the newer one is.

`storePendingSlip` saves `unsavedEdit` and nothing else, reading it after the wait for a save in flight.

**The invariant, as implemented:** `storePendingSlip` never sends a slip older than the newest one the page
has sent or the server has acknowledged. The proof is one line: it only ever sends the newest slip she has
typed, and every slip the page has sent or the server has acknowledged is that one or an older one. It does
not rely on `pendingSlip` being null, and it does not need a sequence number — "the newest edit" is held by
identity, and nothing but a new edit can replace it. The invariant is written on the ref and on the function.

Why this over a guarded `unstoredSlip`: a "remember what failed" ref has to be defended at every place a
failure can be observed and every place something newer can happen. A "newest unsaved edit" ref has one
writer. It is the simpler of the two and the one whose correctness can be read off its three rules.

**Every place the draft is replaced from the server** now also clears the pending slip, the unsaved edit and
the debounce, so a later Stage cannot re-save over what the screen shows:

| Place | Was | Now |
| --- | --- | --- |
| `load()` (first load, the reload button, a send refusal) | cleared only the held edit | also `forgetUnsavedEdits()` |
| `run()` when it adopts an action's slip as the draft | nothing | `forgetUnsavedEdits()` |
| `onOrthoSend` after the send's answer | nothing | `forgetUnsavedEdits()` |

Those are the only three (`setDraft` has four callers; the fourth is her own edit).

**One adjacent fix, same defect, found while proving the invariant.** `run()` put its own failed slip back in
line unconditionally (`pendingSlip.current = unsaved`). If she had typed and stored something newer while
that save was out, the older slip went back in line and the next flush saved it over the newer one — test
(e). It now goes back only while it is still the newest edit. This is `run()`'s own code from before this
branch; I changed that one condition and nothing else in it.

`run()`, the ortho send and the checkout alert also call `slipStored` after their own successful slip save,
so the page knows that edit is stored.

## F2 — the timer handle was never cleared

Right. The debounce callback now sets `saveTimer.current = null` as its first act, and `forgetUnsavedEdits`
clears it too. `slipWaiting()` is false on a page whose edits are all stored, so Send answers in the same
tick, as the comments claimed. Tests: edit, let the autosave finish, press Send → the confirm is there
synchronously, with no extra save (this failed on `5b0723b2`); the same for Stage.

## F3 — a rejected flush was unhandled

Right, and worse than reported: on `5b0723b2`, when starting the visit failed, the pending edit had already
been taken out of line, so the **next Stage staged without it**. My test for it failed there with
`['stageWrite']` where `['saveSlip', 'stageWrite']` was expected.

- `storePendingSlip` never rejects now. Starting the visit is inside its `try`; any failure shows the page's
  error banner, answers `failed`, and leaves the edit unsaved for the next try.
- `onBeforeSend` turns any rejection into `false`.
- The tray treats a rejected `onBeforeSend` as a refusal: no confirm, nothing sent, the button still
  answers. With the old tray the same test ends with vitest's "Unhandled Rejection".

## Tests this round

| File | Tests | Adds |
| --- | --- | --- |
| `new-dashboard/tests/hyg-stage-send-after-edit.test.tsx` | 21 (was 13) | (a), (b), (a2), (e), (d) above; F2 for Send and for Stage; F3 on the page (the visit cannot be started). The mock server can now hold one save open while a later one lands, hold and refuse a send, and start with no visit. |
| `new-dashboard/tests/hyg-staged-stale-edits.test.tsx` | 18 (was 14) | The tray's `onBeforeSend`: `true` and no prop open at once; `false` never; a promise of either; a rejection is a refusal with nothing stuck. |

(c) is the existing test "an autosave that already failed is stored by Stage, not forgotten", unchanged.

## Gates on the current tree (`c1f6aa7a`; develop still a5ebef0)

Node v22.23.5. pnpm 10.4.1 through corepack.

| Gate | Result |
| --- | --- |
| `cd backend && npm ci` | exit 0 |
| `node --check server.js` | OK |
| `node --test` | **5,669 tests, 5,666 pass, 0 fail, 3 skipped** |
| `node scripts/shard-runner.mjs` | 4 shards, all green: **5,669 tests, 5,666 pass, 0 fail, 3 skipped** |
| `cd new-dashboard && pnpm install --frozen-lockfile` | exit 0, lockfile unchanged |
| `pnpm run check` | exit 0 |
| `pnpm run test` | 261 files passed, 50 skipped; **3,838 tests passed, 288 skipped, 0 failed**, no unhandled errors |

- Backend is unchanged from round 2. Dashboard is round 2's 3,826 plus 12.
- No sandbox memory kill, no known flake, nothing re-run in isolation.
- Whitespace: 15 files, 4,573 insertions, 59 deletions against develop before this report commit;
  identical with whitespace ignored.
- `classify-lane.mjs`: `LANE: RED`.

## Open items added this round (not fixed)

- **Two overlapping saves reaching the server out of order.** The server keeps whichever arrives last. If
  an older save lands after a newer one, the server holds the older slip while the page believes the newer
  one is stored. Pre-existing; not this slice. The client fix above stops the page from *causing* that by
  re-sending; it does not detect it.
- **The slip PDF's subtitle** (office name and visit date) is added at send time. It is not in the preview
  and no digest covers it. Pre-existing.
- **A held SRP edit** (already listed): Stage and Send act on the stored slip while the screen shows the
  held change. Pre-existing.

---

# For the PR body

## What this does

A hygienist stages the visit note or the routing slip — the words that will go to the chart are composed and
stored — and then changes something those words print. Before this, nothing told her. The staged words were
sent, and her later edit never reached the chart.

Now a staged note or routing slip is checked against the visit every time the visit is read and again at
the send:

- If an answer it prints changed, or the treatment identified today changed, its card says **"Out of
  date"** and why, the staged words are struck through, and the Send is held until she stages it again.
- A Send attempted anyway is refused (`PREVIEW_CHANGED`) with nothing written.
- Stage and Send both store her newest edit first, so a unit is never staged, confirmed or sent from words
  one edit behind the screen. If that save fails, nothing is staged or sent and the page says so.
- The page only ever stores the newest thing she has typed. A slow save that fails late is never sent again
  over a newer one, and nothing typed before the screen was reloaded from the server is saved afterwards.

## The two new reasons

`StagedWrite.staleReason` gains two values, checked after the four that already existed
(`existing_tx`, `medical_history`, `additional_notes`, `note_template`, then these, in this order):

| Reason | Means | Card | Send button's reason | Send refusal (server) |
| --- | --- | --- | --- | --- |
| `slip_answers` | an answer this unit prints from the slip changed | "Out of date — an answer it prints changed. Stage again" | "an answer it prints changed" | "An answer it prints changed after the note/slip was staged. Nothing was sent. Stage it again so it says what is on the visit now." |
| `treatment_items` | a treatment item was added, edited or removed | "Out of date — treatment identified today changed. Stage again" | "the treatment identified today changed" | "The treatment identified today changed after the note/slip was staged. Nothing was sent. …" |

How it works:

- The staged payload carries two digests, `slipAnswersDigest` and `treatmentItemsDigest`. One function
  computes each, at stage time and at check time (`stagedWriteComposer.js`), and the composer prints from the
  same objects the digests hash.
- What the note reads and what the routing slip reads are different, and each has its own. The note: the
  visit type, the graded rows, patient concerns, findings, RTC, Done today, X-rays and PA details, products,
  the recall interval, perio chart updated, SRP quads (or, with no visit type, every line of the slip). The
  routing slip: every line of the slip whatever the visit type, and the record statuses.
- The medical history, the Additional notes box, existing treatment and the office template keep their own
  check and their own reason. The TC handoff is unchanged (it is recomposed whole).
- A unit staged before this change carries no digest and is not compared: it stays current and sends.
- Saving the same answers again, or changing something the unit does not print, does not flag it.

## Guardrails

- **Review-then-send is untouched.** Nothing here causes a write to Open Dental, changes what is written, or
  lets anything send without her confirm. The change can only add a refusal and an "Out of date" flag.
- No Open Dental call added or changed. No change to office or PatNum derivation or to CommType DefNums.
- The printed note and the printed routing slip are byte-identical for the same visit. The #378 goldens,
  `autonoteParity.test.js` and every preview-equals-sent test pass unchanged, as do `hygNoOdWrites.test.js`
  and `hygNoteTemplatesReach.test.js`.
- No migration (the digests live in the staged row's existing jsonb payload), no new route, permission, npm
  package or lockfile change. Nothing under `.github/`, `.claude/` or `CLAUDE.md`.
- RED lane: a new value in a shared vocabulary, the check that gates a chart send, and two existing
  assertions changed. `backend/hyg/contract.gen.cjs` is regenerated with the pinned toolchain.
- Synthetic fixtures only.

## Existing tests changed (two, both the premise this PR changes)

**`backend/services/hyg/checkoutV2.test.js`** — a staged note after a slip answer it prints is edited.

- Old title: `1: a staged note goes out of date when the medical history changes — and ONLY that slip field`
- New title: `1: a staged note goes out of date when the medical history changes, with ITS OWN reason — another printed answer reports slip_answers`
- Old: `assert.equal(existingTxStale.staleReason(note, ctx(otherField)), null);`
- New: `assert.equal(existingTxStale.staleReason(note, ctx(otherField)), 'slip_answers');`
- Added after it: `assert.equal(existingTxStale.staleReason(note, ctx(unprinted)), null);` (`frontDeskNote`
  alone, which a template note does not print).
- Its `stagedRow` helper now also carries `slipAnswersDigest` from the composed payload. Without that the
  hand-built row had no digest and the old assertion would have kept passing.

**`backend/routes/hyg/hygCheckoutV2.test.js`** — a staged routing slip after `frontDeskNote`, which it prints,
is saved (in `medical history: it reaches the note; …`).

- Old, straight after the save: `assert.equal(byKind(visit, 'router').existingTxStale, false);`
- New, straight after the save: `assert.equal(byKind(visit, 'router').existingTxStale, true);` and
  `assert.equal(byKind(visit, 'router').staleReason, 'slip_answers');`
- Then `visit = await stage(app, 'router');` and `assert.equal(byKind(visit, 'router').existingTxStale, false);`
  so the test's later assertions (a medical-history change does not mark the routing slip) run unchanged.
- The comment above it changed from "Another slip field: nothing goes out of date (the general fix is
  separate)" to say the note stays current and the routing slip does not.

No other existing test changed.

## Known open items (not in this PR)

1. **A save that lands during a send.** The send's second check, after a row is claimed, reuses the visit
   loaded when the request began, so a slip or item save landing mid-send is not seen. Pre-existing for the
   medical history and Additional notes; true of the two new reasons too.
2. **The staff roster** behind the note's typed-name block is not re-checked after staging.
3. **The suggested visit type** is on screen but not stored until her first edit, so staging before any edit
   composes the generic note. The next slip edit stores it and marks the note out of date, correctly.
4. **A held SRP edit** (SRP picked, no quad yet) is not stored, so Stage and Send act on the stored slip
   while the screen shows the held change. Picking the quad saves it and marks the note out of date,
   correctly. Pre-existing.
5. **Done-today order.** Un-ticking and re-ticking a chip moves it to the end and can mark a unit out of
   date although it prints the same words.
6. **A fill-in pick that is not a current choice** (TE-3b) is not printed; changing it still marks the note
   out of date. A false "out of date", by design.
7. **Record statuses.** The routing slip's digest holds every record status, not only those today's
   treatment needs. The form only offers statuses for needed records.
8. **Two overlapping slip saves reaching the server out of order.** The server keeps whichever arrives last,
   so an older save landing after a newer one leaves the server with the older slip. Pre-existing. The page
   no longer causes it by re-sending an old slip, but does not detect it.
9. **The routing slip PDF's subtitle** (office name and visit date) is added at send time; it is not in the
   preview and no digest covers it. Pre-existing.

## Verified

On the merge with develop a5ebef0: backend `node --test` and the CI shard runner, 5,669 tests, 5,666 pass,
0 fail, 3 skipped; dashboard `pnpm run check` clean and `pnpm run test`, 3,838 passed, 288 skipped, 0 failed.
New tests: 64 backend, 39 dashboard. Not click-tested on staging — the walk below is for that.

## Release notes

- **Reload after the deploy.** The visit page checks every server response against the list of reasons it
  knows. A browser tab still running the old JavaScript cannot read a visit that carries `slip_answers` or
  `treatment_items`, and shows "CareIN saved something this page could not read back" until it is reloaded.
  The save itself succeeded. Promote outside clinic hours, or have hygienists reload the visit page.
- **Rollback.** A note or routing slip staged on this build carries payload keys the previous build's strict
  schemas do not know. After a rollback, sending one fails closed ("This write was staged by a different
  version of CareIN… Stage it again"), writing nothing. Staging it again on the old build clears it.
- **Units staged before the deploy** carry no digest and behave exactly as they do today.

## Staging walk — Stedi Test 2 (12827) at Roland. STAGE ONLY. Nothing is sent.

Needs an appointment on today's Roland hygiene schedule for the test patient **Test 2, Stedi (12827)**.
Reload the page once after the deploy before you start.

**A. An answer, on the note**

1. Open staging.carein.ai → Hygiene → Roland → that appointment. Pick **Adult Prophy Recall**. In
   **Findings** type `Test findings one`. Wait for "Saved".
2. On **Visit note** press **Stage**. Expect the preview to show `Findings: Test findings one`, no amber line.
3. Change **Findings** to `Test findings two` and wait for the save. Expect, without reloading:
   - amber on the note's card: **"Out of date — an answer it prints changed. Stage again"**;
   - the staged words struck through under "Out of date — not what will be sent";
   - the Send button greyed out, with "Stage the visit note again first — an answer it prints changed after
     it was staged."
4. Press **Stage again**. Expect the amber line gone and `Findings: Test findings two` in the preview.

**B. The note and the routing slip, and a treatment item**

5. On **Routing slip** press **Stage**. Both cards are now staged and current.
6. Under **Treatment identified today** add an item (for example a crown on #30). Expect **both** cards to
   turn amber: **"Out of date — treatment identified today changed. Stage again"**, and under the Send
   button "Stage the visit note and routing slip again first — the treatment identified today changed after
   it was staged."
7. Press **Stage again** on each. Expect both current, and the new item listed in both previews.
8. Type in the **For the front desk** box and wait for the save. Expect the **routing slip** to go amber
   ("an answer it prints changed") and the **visit note** to stay current — the note does not print that
   line. Stage the slip again.

**C. Stage straight after typing**

9. Take the staged note off the list (the red trash-can button on its card). Type something new in
   **Findings** and, without waiting for "Saved", press **Stage** on the visit note at once.
   - Expect the preview to contain what you just typed, and **no** amber line — then or a few seconds later.

**D. Send straight after typing — still nothing is sent**

10. With the note and the slip staged and current, type something new in **Findings** and at once press
    **Send … to Open Dental**.
    - Expect: **no confirm window opens.** The note's card turns amber ("an answer it prints changed"), and
      the Send button greys out.
    - If a confirm window does open, press **Cancel** and tell me — that would be this change not working.

**E. Leave it clean**

11. **Do not confirm a Send.** Take the staged note and the staged routing slip off the list (the red
    trash-can button on each card).

