# Staged visit note: a slip answer edited after staging now marks it out of date

Branch `fix/hyg-staged-note-stale-edits`, off `origin/develop` ee3f1bd (#390 merged). **RED lane**: it adds a
value to a shared vocabulary (`StagedWrite.staleReason`), it touches the check that gates sending a note to a
chart, and it changes one existing test's assertion. Not pushed. No pull request.

**What changes for a hygienist.** She stages the visit note, then edits Patient concerns, Findings, RTC, a
graded answer or another answer the note prints. Before: nothing told her, the staged words were sent, and
the edit never reached the chart. Now: the note's card says **"Out of date — note answers changed. Stage
again"**, the Send is held, and a Send that is attempted anyway is refused with nothing written.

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

## Staging walk — Stedi Test 2 (12827) at Roland. STAGE ONLY. Do not press Send.

Needs an appointment on today's Roland hygiene schedule for the test patient **Test 2, Stedi (12827)**.

1. Open staging.carein.ai → Hygiene → Roland → that appointment. Pick the visit type **Adult Prophy Recall**.
   In **Findings** type `Test findings one`. Wait for the page to say it is saved.
2. In the tray on the right, on **Visit note**, press **Stage**.
   - Expect: the preview shows `Findings: Test findings one`. No amber line.
3. Change **Findings** to `Test findings two`. Wait for the save.
   - Expect, without reloading: an amber line on the note's card, **"Out of date — note answers changed. Stage
     again"**; the staged words struck through under "Out of date — not what will be sent"; the Send button
     greyed out, with "Stage the visit note again first — the note's answers changed after it was staged."
4. Press **Stage again** on the note's card.
   - Expect: the amber line is gone and the preview shows `Findings: Test findings two`.
5. Tick a **Collect at checkout** chip, then reload the page.
   - Expect: the note is still current (no amber line). The note does not print that list.
6. Change **RTC** or a graded answer.
   - Expect: out of date again, the same words. Stage again clears it.
7. **Do not press Send.** To leave the visit clean, press **Remove** on the staged note.
