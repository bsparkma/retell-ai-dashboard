# HN-2 — Additional notes box on the hygiene visit

Branch `feature/hyg-additional-notes`, off `origin/develop` 3fc6813 (#377 already merged). RED lane: no auto-merge.

## Step 0 — read-only findings

### a) How patientConcerns / hygieneFindings / rtc flow end to end

1. **Schema.** [`new-dashboard/shared/hyg/contract.ts`](../../new-dashboard/shared/hyg/contract.ts) `HygSlipSchema`.
   - `patientConcerns` and `hygieneFindings` are `z.string().max(4000)`, with no default; they are original fields.
   - `rtc` is `z.string().max(4000).default("")`.
   - The slip is one jsonb column (`hyg_visit.slip`).
2. **UI.**
   - [`VisitNoteFields.tsx`](../../new-dashboard/client/src/features/hyg/visit/VisitNoteFields.tsx) holds the template rows, `rtc` and medical history.
   - [`RouterSlip.tsx`](../../new-dashboard/client/src/features/hyg/visit/RouterSlip.tsx) holds `patientConcerns`, `hygieneFindings` and `paDetails`. These are `defaultValue` + `onBlur` boxes.
   - Both are mounted by [`HygVisit.tsx`](../../new-dashboard/client/src/pages/hyg/HygVisit.tsx).
3. **Autosave.** `HygVisit.onSlipChange` waits 800 ms, then sends `PUT /api/hyg/visit/:aptNum` with the **whole slip**.
   - [`routes/hyg/visit.js`](../../backend/routes/hyg/visit.js) `parseBody(VisitUpsertRequestSchema)` returns 400 `INVALID_BODY` with `field` on a bad body.
   - `visitStore.saveSlip` then replaces the slip; it is not merged.
4. **Compose.** [`stagedWriteComposer.noteTemplateLines`](../../backend/services/hyg/stagedWriteComposer.js) maps `patientConcerns → chiefComplaint`, `hygieneFindings → findings` and `rtc`, each behind a `typeof === 'string'` guard.
   - It then calls `contract.renderVisitNote` ([`shared/hyg/noteTemplates.ts`](../../new-dashboard/shared/hyg/noteTemplates.ts)).
   - With `visitType: null`, the note uses `slipLines()` instead. **That is also the Router's content.**
5. **Preview and fingerprint.** `compose()` runs every line through `line()`, which is `sanitizeForOd`. It then rebuilds `payload.text` from the sanitised lines.
   - `visitStore.stageWrite` stores the preview and `fingerprintPreview(preview)`.
6. **Send.** `sendVisit.checkConfirmations` compares the confirmed fingerprint and refuses `PREVIEW_CHANGED` on a mismatch.
   - `checkStagedCurrent` → `existingTxStale.staleReason` checks the stored digests. Before this branch, the only slip field it checked was medical history.
   - `sendNote` → `odWriter.writeGroupNote` sends `POST /procedurelogs/GroupNote` with `payload.text`, unsigned.

### b) Open Dental text safety those boxes get today

There is one sanitiser: [`backend/utils/sanitizeForOd.js`](../../backend/utils/sanitizeForOd.js), applied in the composer by `line()`.

- It maps smart quotes, en/em dashes, the ellipsis, bullet and middot, and exotic spaces to ASCII. It removes the zero-width space.
- **Nothing is refused.** Control characters, tabs and emoji are left as they are.
- The only other limit is each field's zod `.max()` at the PUT.

The new box reuses this same path. No new sanitiser was written.

### c) What the docs say about the maximum procedure note / GroupNote length

**It is undocumented.**

- [`docs/HYG_SPIKE_H0_OD_COVERAGE.md`](../HYG_SPIKE_H0_OD_COVERAGE.md) documents the `GroupNote` and `procnotes` fields: required `PatNum` and `Note`, optional `ProcNums[]`, `ProvNum`, `isSigned` and `doAppendNote`. It also says notes are append-only. It gives **no** maximum length. The only size limits it records are for document upload (B6, "undocumented") and the 100-row `/scheduleops` page.
- [`docs/OD_API_CONTRACT.md`](../OD_API_CONTRACT.md) documents `Note` as a string, for commlogs and appointments, with no length limit.
- The only ceiling anywhere is **CareIN's own**: `sendVisit.PAYLOAD_SCHEMAS.note.text` is `.max(60000)`, checked at send.

Nothing was written to Open Dental to find out.

### d) The longest note the composer can produce today

I measured this by composing a slip with every bounded field at its schema maximum: the 4,000-character boxes, 14 graded rows of 8×80 grades plus 200 detail, PA details 1,000, medical history 1,000, every office line at 200, and every chip.

| Note | Characters |
| --- | --- |
| Worst case, `adult_prophy_np` | **26,178** |
| Generic note | 22,588 |
| Worst case + 20,000 Additional notes + heading | ~46,200, under the 60,000 send check |

Some arrays have no count cap in the schema: treatment items, existing treatment, `productsDispensed`, `xrayTypes` and `doneToday`. So there is no hard ceiling from the slip alone. A note over 60,000 characters is refused at send with `PAYLOAD_INVALID`; that is existing behaviour and is unchanged.

## What was built

1. **Slip field.**
   - `additionalNotes: z.string().max(ADDITIONAL_NOTES_MAX, "Additional notes can be at most 20,000 characters").default("")`, with `ADDITIONAL_NOTES_MAX = 20000` exported from `contract.ts`.
   - It is in `emptySlip()`. No migration was needed.
   - The bundle was regenerated with the pinned esbuild and `--alias:zod`.
2. **Line shaping.** It lives in the new [`shared/hyg/additionalNotes.ts`](../../new-dashboard/shared/hyg/additionalNotes.ts) (`additionalNotesBody` / `additionalNotesLines`), so `noteTemplates.ts` gets only an import, one optional field and one `push`.
   - `\r\n` and `\r` become `\n`, and trailing whitespace is trimmed per line.
   - A run of 3 or more blank lines becomes one blank line. One or two blank lines are kept as typed (the spec read literally).
   - Leading and trailing blank lines are dropped, and indentation is kept.
   - **Exactly one** blank line sits above `Additional notes:`.
3. **Renderer.** `RenderNoteInput.additionalNotes?` is appended after the template **and** after the office lines are placed.
4. **Composer.** `noteTemplateLines` passes the field with the same string guard as the other boxes.
   - The generic note (no visit type) appends the same lines in the `note` branch, never in `slipLines`, so the Router can't get it.
   - With her notes printed, the treatment block and existing treatment get a section break, so they don't read as her next paragraph. With the box empty this reduces to `slip.visitType`, so the output is byte-identical.
5. **Currency (PREVIEW_CHANGED).** The note payload carries `additionalNotesDigest` when the note prints the box. This mirrors medical history's digest.
   - `existingTxStale.staleReason` returns `'additional_notes'`, so the tray shows "Out of date", and `sendVisit.checkStagedCurrent` refuses `PREVIEW_CHANGED` with nothing written.
   - The strict send schema accepts the optional key.
   - The stale query selects it. Its in-memory fake in `hygTestUtils.js` was updated to match that SQL; that is test support, not an assertion.
6. **UI.** [`AdditionalNotesField.tsx`](../../new-dashboard/client/src/features/hyg/visit/AdditionalNotesField.tsx) has exactly `value` / `onChange` / `disabled`, so a mic button can sit beside it.
   - It is mounted between `VisitNoteFields` and `RouterSlip` for every visit type.
   - It is labelled "Additional notes", with helper text "Prints at the end of the chart note."
   - The counter appears only past 16,000 characters.
   - **There is no `maxLength`**, because a browser silently drops the tail of an over-long paste. A change past the cap is refused whole, and the box says so.
   - For the iPad: 16px text, auto-grow to 70vh then internal scroll, and native capitalisation and spell-check.
   - Locked, the box is `readOnly`, so a long note can still be scrolled, and the handler ignores input.
   - The tray's preview lines gained `break-words`, so a long unbroken run wraps.

### A premise that did not hold

The brief said the new box should have "locked-once-staged behaviour as the other boxes". **The other boxes have none.**

- `patientConcerns`, `hygieneFindings`, `rtc` and `paDetails` stay editable after the note is staged or sent.
- Only Existing Treatment locks (`Sending/Written/Failed/Amending`), and the ortho sheet locks once it is sent.
- The server never blocks a slip PUT.

I built what the proof list asks for: the new box is read-only once a note is `Staged/Sending/Written/Failed`. The server-side digest above backs it, so a PUT that bypasses the screen still can't send stale words. I left the other boxes alone because changing them is out of scope.

## Guardrails

- **Open Dental.** Zero new Open Dental calls and no new write path; `odWriter` is untouched. The text reaches a chart only inside the note she previews and sends. The send test asserts exactly one `GroupNote` write.
- **Office, PatNum and DefNums.** Office and PatNum are unchanged and server-derived. Nothing new is read from a request body except the slip field. DefNums are untouched.
- **Logs and audit.** The text is never logged, and audit rows never carry it. Both are asserted on the 20,000-character test.
- **Untouched areas.** No `normalizeCall`, call store, `maxReplicas`, breaker or secrets changes.
- **Code standards.** No `any`, no `SELECT *`. No real patient names: the test patient is 12827 (roland), and the names are synthetic.

## Files changed

| File | Change |
| --- | --- |
| `new-dashboard/shared/hyg/additionalNotes.ts` | **new**: line shaping |
| `new-dashboard/shared/hyg/contract.ts` | cap, field, emptySlip, `additional_notes` stale reason |
| `new-dashboard/shared/hyg/noteTemplates.ts` | +import, +optional input, +1 push (additive only) |
| `backend/hyg/contract.entry.ts`, `contract.gen.cjs` | re-export + regenerated bundle |
| `backend/services/hyg/stagedWriteComposer.js` | pass-through, generic append, section breaks, digest |
| `backend/services/hyg/existingTxStale.js`, `sendVisit.js` | the `additional_notes` reason, payload key, refusal words |
| `backend/routes/hyg/hygTestUtils.js` | fake SQL for the new selected column |
| `new-dashboard/client/src/features/hyg/visit/AdditionalNotesField.tsx` | **new**: the box |
| `new-dashboard/client/src/pages/hyg/HygVisit.tsx` | mount + lock |
| `new-dashboard/client/src/features/hyg/visit/StagedWritesTray.tsx` | stale labels, `break-words` |

## Tests added

### `backend/routes/hyg/hygAdditionalNotes.test.js` (15 tests)

These use `additionalNotes.cases.js` and `additionalNotes.golden.json`. The golden was hashed from develop 3fc6813's committed bundle **before** any code change.

- **Byte-identical, renderer.** Absent, `""` and whitespace-only, across 3,000 render cases: every visit type × HN-1b's matrix × every placement, including "no placement key".
- **Byte-identical, composer.** The same three values across 32 compose cases: every visit type plus the generic note, bare and with everything. These also assert no digest key is staged.
- **Placement.** A multi-paragraph note goes after the office lines in every placement × every visit type. It has one blank line above, keeps its paragraphs, and comes before the treatment block, existing treatment and name block. This is checked on templated and generic notes.
- **Shaping and sanitiser.** The shaping rules hold, and the OD sanitiser is applied to her text in both the preview and the write.
- **The cap, end to end.** 20,000 characters go into the GroupNote, identical to the preview. 20,001 returns 400 `INVALID_BODY` with `field: slip.additionalNotes` and the named message, and the stored text is not shortened. Audit and console are clean.
- **Old slips.** A stored slip with no key loads, keeps its other fields and saves.
- **PREVIEW_CHANGED.** It fires when the box is changed after staging, and when it is emptied. An old fingerprint after a re-stage is refused too. Zero Open Dental writes in each case.
- **No leaks.** Router lines, the Router **PDF bytes** (with a positive control that other slip text is in the PDF), the TC handoff payload and the checkout alert don't contain the text. The direct builders `buildIntake` and `buildCheckoutIntake` are asserted to be real payloads, not refusals.

### `new-dashboard/tests/hyg-additional-notes.test.tsx` (20 tests)

- **The box.** Label and helper; no `maxlength`; counter only past 80%; refused at the cap; an over-long paste adds nothing; locked means `readOnly` plus a message; iPad classes.
- **The contract.** 20,000 is accepted and 20,001 refused by name. An old slip gains `""`.
- **The page.** The box is between the note fields and the Router for null and four visit types, and it autosaves.
- **The lock.** The box is read-only for each of Staged, Sending, Written and Failed, and a change event while locked saves nothing. It stays editable with only the Router staged.
- **The tray.** It shows the staged lines exactly, with blank lines keeping their height and long runs wrapping.

Existing tests: none edited. `autonoteParity.test.js`, `hygNoteLinePlacement.test.js`, `stagedWriteComposer.test.js` and `hygNoOdWrites.test.js` all pass unchanged.

## Gates (local, Node 22, pnpm 10.4.1)

- `node --check server.js`: OK.
- `node --test`: 5,474 tests, **5,470 pass**, 3 skipped, 1 fail.
  - The failure is `routes/platform.test.js`, the known Node-22 "Unable to deserialize cloned data" crash.
  - Re-run on its own, it passes 31/31.
- `pnpm install --frozen-lockfile` and `pnpm run check` (tsc): clean.
- `pnpm run test`: 3,836 tests, **3,553 pass**, 282 skipped, 1 fail.
  - The failure is `tests/rcm-shell.test.tsx`, a 5-second timeout under full-suite load, in a file this branch doesn't touch.
  - Re-run on its own, it passes 36/36.
- `hyg-contract-bundle` (the byte-compare of the regenerated bundle): passes.

## Review

One round with a fresh-context reviewer over the full diff. **Verdict: approve**, with no HIGH or CRITICAL findings.

LOW items, left as they are:

1. A last line made only of zero-width spaces becomes a blank after sanitising. That leaves a cosmetic double blank line before the treatment block.
2. Refusing input at the cap during iPad dictation or IME composition can stutter the keyboard.
3. The `height=auto` reflow on every keystroke could cause a small scroll jump on very long text in iOS Safari.

## Not done / for a human

- No live iPad walk. The iPad behaviour was proven only by the component tests and classes. A real-device check on staging is still worth doing.
- The other free-text boxes still don't lock once staged (see "A premise that did not hold"). That's a separate decision.
- Open Dental's real maximum `Note` length is still unknown. Finding it would need a probe against the staging database, which this slice was told not to do.
