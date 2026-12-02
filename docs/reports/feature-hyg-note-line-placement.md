# HN-1b — Placement for each office note line

Branch `feature/hyg-note-line-placement`, cut from `origin/develop` at `cd0df2d` and rebased onto `efd96e8` (#375, test-only) before push. **Lane: RED.** This PR adds a tenant migration, changes the shared hyg contract, changes where text sits inside the note that reaches Open Dental through the human-approved Send, and edits `.github/workflows/build-test.yml`.

**What it does.** Each office note line from HN-1 (#371) now has a **Placement** choice:

| Key | Label on the page |
| --- | --- |
| `under_assessment` (default — HN-1's position) | Under the assessment line |
| `under_assessment_spaced` | Under the assessment line, with a blank line above |
| `same_line` | Same line, after Findings |
| `above_plan` | Just above the plan line |

Nothing else about HN-1 changes. This PR adds no Open Dental call, and review-then-send is unchanged. An office line reaches the chart only inside the note a human previews, stages and Sends.

**Beau's chosen placement for Fluoride is `under_assessment_spaced`.** The examples below lead with it, and the staging plan ends with a Send using it. All four placements are built and tested.

---

## Step 0 — answers (nothing blocked)

**a) How the office lines are placed today, and how the assessment line is assembled.**

- **`officeLinesFor`** (`noteTemplates.ts`) walks `doneTodayTriggers(doneToday)` in DONE_TODAY_OPTIONS order. For each trigger it takes the office's ON line, trims it, and skips it if its sentence key (case-insensitive, whitespace collapsed, trailing period ignored) is already in the rendered note or was added by an earlier office line. Each surviving line is prefixed with the 4-space `CONTINUATION`.
- **`officeLinesAt`**:
  - With an `assessment` node, the lines go **directly after that line** (`lineEnds[assessment]`).
  - Without one, they go after the last non-blank template line before `plan` (or before the RTC line when there is no plan).
  - The lines are spliced in once, as one block.
- **The A: line** is one string, `parts.join("  ")` (two spaces):
  1. `A:   STE: <ste>` (no `A:` lead when `lead: false`, i.e. FMD/4346)
  2. `HTE: <hte>`
  3. the procedure sentence — `Polished, flossed, scaled as needed` on the prophy notes, with `, FL2TX` before the period when the template's `fluoride` flag is set and Fluoride is ticked (child templates only); a fixed sentence on FMD/4346; none on the SRP notes
  4. `Dr. <name> performed <comp|periodic> exam.` when the template has an exam (not perio maint / SRP / FMD)
  5. `Findings: <text>` when the template has a Findings slot — **with a trailing space when Findings is blank** (`labelled()`'s "question left open" rule)

  Per template:

  | Template | Ends with |
  | --- | --- |
  | Adult/Child NP and Recall | …`Dr. X performed comp/periodic exam.  Findings: <text>` |
  | Perio Maint | `…scaled as needed.` (Findings has its own line further down) |
  | SRP / SRP Quad 1–4 | `A:   STE: …  HTE: …` (no procedure, no exam, no Findings) |
  | FMD / 4346 | `STE: …  HTE: …  Cavitron and hand scaled full mouth, flossed and checked.` |
  | Sealant, Laser, Fl2 | no assessment node at all |

**b) Migration number, and the nested verify chain.**
- Newest tenant migration on develop: `1796300000000_tc_referral_page_findings` (SP-1b, #372). No open PR holds a higher one (re-checked at push: the only other open PR is the scheduling draft, with no tenant migration).
- **This PR uses `1796400000000_hyg_note_line_placement`.**
- The new verifier nests SP-1b's part B while 1796400000000 is down. SP-1b nests HN-1, which nests requested items, which nests the secure page parts F and B. So **adding this migration makes no existing down/up part skip**. Ran/skipped table below.

**c) The settings page's sample note.** It already rendered from the **unsaved** drafts on the page (`sampleNote(drafts)`), always as an Adult Prophy Recall. HN-1b keeps that and adds placement to the drafts, plus a visit-type picker.

**One decision I made at Step 0, not blocking but worth reading.** The brief describes `above_plan` as "immediately before the plan line (the position HN-1 already uses for templates that have no assessment line)". Those two descriptions disagree on the prophy notes:
- HN-1's no-assessment position is "after the last non-blank line before the plan".
- On the prophy and perio notes, that line *is* the A: line, so `above_plan` would print **the same bytes** as `under_assessment` and the option would do nothing on the most common notes.

So:
- **In a template with an assessment line**, `above_plan` prints on its own line **directly above the `P:` line**, or above `RTC:` on FMD/4346, which have no plan-kind P: line.
- **In a template without one** (Sealant, Laser, Fl2), all four placements print at HN-1's exact position. This is what makes "`under_assessment` is byte-identical to develop" and "they fall back to the above_plan position" both true there.
- The settings page says this for those three visit types.

---

## What changed

**Storage: tenant migration `1796400000000_hyg_note_line_placement.js`.**
- Adds `placement text NOT NULL DEFAULT 'under_assessment'` to `hyg_note_lines`, with `CHECK (placement IN ('under_assessment', 'under_assessment_spaced', 'same_line', 'above_plan'))`. The literals are inline.
- The CHECK is two-valued because the column is NOT NULL.
- Every existing row keeps today's note through the default.
- `down()` drops the CHECK, then the column.
- **Grants: none needed, none added.** HN-1 granted `carein_app` SELECT, INSERT, UPDATE on the **table**, and a table-level privilege covers every column, including one added later. The verifier proves it with `has_column_privilege` for each of the three, and DELETE is still refused.

**Shared contract (`shared/hyg/noteLines.ts`).**
- New: `HygNoteLinePlacementSchema` (zod enum), `HYG_NOTE_LINE_PLACEMENTS`, `DEFAULT_HYG_NOTE_LINE_PLACEMENT`, `HYG_NOTE_LINE_PLACEMENT_LABELS: Record<…>`, and `placementOf()` (absent → default).
- Changed types:
  - `OfficeNoteLine` carries `placement`. It is optional on input, so every pre-HN-1b caller and fixture renders exactly as before.
  - `HygNoteLineState` carries `placement`.
  - `HygNoteLineSaveRequest` accepts it, defaulting to `under_assessment` when omitted, so older clients keep working.
  - `onNoteLines` passes it through.
- I grepped every reader of `OfficeNoteLine` / `HygNoteLineState` / `onNoteLines`: renderer, composer, staging route, store, routes, fake DB, client API, page, and both verifiers. Each one is covered.
- The hyg bundle was regenerated with the pinned command from `new-dashboard/`. The drift test `hyg-contract-bundle.test.ts` passes.

**Rendering (`noteTemplates.ts`, the one shared renderer).**
- `officeLinesFor` now returns `{ text, placement }` after the **unchanged** skip rule. The skip rule runs before placement, so it applies identically to every placement.
- `placeOfficeLines` replaces the single splice:
  - **No assessment line:** every line, indented, at HN-1's end-of-body position.
  - **`above_plan`:** indented, directly above the plan line (or the RTC line).
  - **`under_assessment`, then `under_assessment_spaced`:** directly under the A: line, as `[...under, "", ...spaced]`. The `""` appears only when there are spaced lines. The A: line is never blank and the template's next line is a blank, so this never produces two blank lines in a row. A test pins that across every visit type.
  - **`same_line`:** `out[A] = [A, ...texts].join("  ")`. No punctuation is added. The A: line as develop renders it stays an exact prefix, and `, FL2TX` is unchanged.
  - Within each placement, lines keep DONE_TODAY_OPTIONS order.
- New export: `noteLinePlacementFallsBack(visitType)` returns true for `sealant`, `laser`, `fl2`.

**Store, routes, audit.**
- `noteLineStore.js`: both SELECTs name `placement` (no `SELECT *`), and the UPSERT writes it as `$6`.
- `PUT /api/hyg/admin/note-lines/:trigger`:
  - still admin-only (`admin.all`)
  - parses `placement` through the zod enum; an unknown value is refused 400 `INVALID_BODY` with `field: "placement"`
  - reads the row back and requires the placement to match (`SAVE_NOT_CONFIRMED` otherwise)
- **The audit slug gains the placement key only:** `'<was>:<now>_<len>_<placement>'`, for example `none:on_35_under_assessment_spaced`. It never holds the wording. The longest possible slug, `off_200_under_assessment_spaced`, is exactly 31 characters after the colon, the most `audit_log_prior_state_check` allows. A test pins every combination against that grammar.
- **No Open Dental:**
  - The placement route test asserts the OD client recorded zero calls and zero writes.
  - The existing HN-1 pin passes unchanged.
  - `hygNoOdWrites` still pins `noteLines.js` to `GET /` and `PUT /:trigger`.

**Settings page (`AdminHygNoteWording.tsx`).**
- A **Placement** dropdown on each row, next to the On/Off switch, saved with the line through the existing PUT. Changing it marks the row "Not saved yet"; after a save, the row shows the read-back value.
- **Show the sample as** — a picker over the 11 live visit types (retired SRP Quad types not offered), using the existing fake sample data. Laser gets one `laser-ur` chip and SRP one quad, so those notes can render.
- The sample updates **live from the unsaved** wording, switch and placement through the real `renderVisitNote`.
- The page states that Sealant, Laser and Fl2 have no assessment line, so every placement lands at the end of the body there. This shows as a permanent line and as an amber note when the picker is on one of them.

**Guardrails, as pinned.**
- **No automatic OD write.** Nothing reaches OD before the human Send (`client.writes` is `[]` until Send).
- **One note per Send.**
- **Office from the server.** The PUT takes no office in the body; the staging route loads lines for the office it derived.
- **Two offices never cross.** Roland on `same_line` and Valley on `spaced` + `above_plan` each render only their own lines, at their own positions.
- **preview == staged bytes == sent bytes**, pinned for **all four** placements.
- **A staged note is never re-rendered.** For each placement, the line is moved to another placement after staging; the staged preview is unchanged and the sent bytes equal the original preview.

---

## Rendered examples — Adult Prophy Recall, Fluoride ticked

Office line `5% sodium fluoride varnish applied.`, with Prophy and Fluoride ticked and made-up fields. Each placement is shown with Findings filled and with Findings blank. **Beau's choice is first.** These strings are the committed bundle's actual output.

### under_assessment_spaced — Findings filled

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: Synthetic finding: slight recession #24.

    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

### under_assessment_spaced — Findings blank

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: 

    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

### same_line — Findings filled

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: Synthetic finding: slight recession #24.  5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

### same_line — Findings blank

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings:   5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

### under_assessment — Findings filled

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: Synthetic finding: slight recession #24.
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

### under_assessment — Findings blank

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: 
    5% sodium fluoride varnish applied.

P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

### above_plan — Findings filled

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: Synthetic finding: slight recession #24.

    5% sodium fluoride varnish applied.
P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

### above_plan — Findings blank

```text
S:  Patient presents for recall appointment.  Chief complaint: None

O:  Reviewed medical history with patient.  Same

A:   STE: WNL  HTE: WNL  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: 

    5% sodium fluoride varnish applied.
P:  Return for Recall in 6 months

Perio: 
Plaque: Minimal
Calculus: Slight
Bleeding: Minimal
Stain: 
Mallampati: 
RTC: 
```

**Read this one (`same_line`, Findings blank).** Because the A: line keeps `Findings: ` with its trailing space when nothing was typed, the result reads `Findings:   5% sodium fluoride varnish applied.` A reader could take the varnish sentence for the finding. That is the brief's rule applied exactly ("after whatever the Findings text is"), and it does not affect the spaced placement Beau chose. If `same_line` is ever used, consider whether a blank Findings should print `Findings: none` or drop the label first. That would change the A: line, so it would be its own decision.

---

## Open Dental length and wrapping

- **Every line passes `sanitizeForOd` unchanged**, for every visit type × every placement (pinned). The composer's `compose()` still sanitizes and rebuilds `payload.text` from the sanitized preview, so nothing new lands between preview and write.
- **No length or wrapping rule exists on the path:**
  - The composer has no per-line or total cap.
  - `hyg_staged_write.preview` is `jsonb` with no length CHECK.
  - The note goes to Open Dental as a GroupNote (`POST /procedurelogs/GroupNote` → `procnote.Note`), a `text` column (64 KB). It is not wrapped by us; Open Dental's chart view wraps on display.
- **Longest realistic line: 366 characters.** That is an Adult Recall A: line with STE/HTE detail, the doctor, a 130-character Finding, and two office lines on `same_line`:

  ```text
  A:   STE: WNL no lesions noted  HTE: Slight inflammation lower anteriors  Polished, flossed, scaled as needed.  Dr. Synthetic performed periodic exam.  Findings: Slight recession #24 and #25, generalized light stain, recommend electric toothbrush and continued flossing; recheck at next recall.  Prophy completed with fine paste.  5% sodium fluoride varnish applied.
  ```

- **Theoretical worst case: 6,335 characters** — Findings at its 4,000 cap plus all 11 lines at 200 characters, all on `same_line`. That is still about a tenth of the column. Findings could already reach 4,000 on this one line before HN-1b.

---

## Real-Postgres verify: ran / skipped

Run locally against `postgres:16`, prepared and migrated exactly as `build-test.yml` does (every migration applied, file order). Each script was run in CI order. **CI repeats this on push.**

| Verify step (CI order) | Its own down/up | Nested parts |
| --- | --- | --- |
| AT-0, CO-6/CO-7, ref-templates + Rx, priority holding, office format, addendum, email library, nurture library, nurture approve, referral forms + nudge | SKIPPED (as on develop — not newest) | — |
| secure page (#365/#369) | tenant SKIPPED, fix-3 SKIPPED, control **verified** (as on develop) | — |
| requested items (1796100000000) | SKIPPED (as on develop) | F, B SKIPPED inside this step |
| HN-1 note lines (1796200000000) | SKIPPED (as on develop) | requested items, F, B SKIPPED inside this step |
| SP-1b page findings (1796300000000) | **SKIPPED — newly, because it is no longer the newest** | h, r, f, b SKIPPED inside this step |
| **HN-1b placement (1796400000000) — new** | **verified** | **page findings verified → HN-1 verified → requested items verified → secure page F verified → B verified** |

`hyg note line placement verification passed: 6 part-A checks; down/up verified; nested page findings (1796300000000) verified; nested hyg note lines (1796200000000) verified; nested requested items (1796100000000) verified; nested secure page part F (1795900000000) verified; nested part B (1795800000000) verified`

**Conclusion.** Every down/up that ran on develop still runs. SP-1b's down/up moved from its own step into this one, nested, exactly as HN-1's moved into SP-1b's. Nothing that was proven is now unproven. The ten long-standing SKIPs are unchanged from develop.

**The verifier caught two real bugs the fake could not.** My first store edit left the two SELECTs and the UPSERT without the `placement` column. The statement-dispatch fake answered anyway, because it matches on statement text and returns its own rows. Real Postgres refused: "bind message supplies 6 parameters, but prepared statement requires 5", and then the read-back showed the default instead of the saved value. Both are fixed. A new unit test now pins that every store statement names `placement`, so this cannot pass the unit suite again.

---

## Disclosed test edits (3) — each because the shape now carries the placement key

| File | Edit | Why |
| --- | --- | --- |
| `backend/routes/hyg/hygNoteLines.test.js` | The audit `prior_state` expectations `none:on_35` / `on:off_35` → `none:on_35_under_assessment` / `on:off_35_under_assessment` | The brief: "audit detail gains the placement key". This is that key, on a save that omitted placement |
| `backend/scripts/hyg-note-lines-verify-queries.js` (HN-1's real-PG verifier) | Two `onLinesFor` deepEquals gain `placement: 'under_assessment'` | `OfficeNoteLine` now carries placement; the store returns it |
| `new-dashboard/tests/admin-hyg-note-wording.test.tsx` | The Save body expectation gains `placement: "under_assessment"` | The page now sends the row's placement with every save |

**Also changed, not a test:** `backend/routes/hyg/hygTestUtils.js` (the fake DB harness) learns the 6th UPSERT parameter, the placement CHECK, and the column default. Untouched: the HN-1 renderer pins (including "no office lines → byte-identical"), the parity fixtures, and every other test.

---

## Counts

- **Backend** `node scripts/shard-runner.mjs`: **5,415 tests · 5,412 pass · 0 fail · 3 skipped** (4 shards, all green). `node --check server.js` OK.
  - New: `hygNoteLinePlacement.test.js` — **22 tests**, including the **600-case** develop-golden pin.
  - The goldens are sha256 hashes in `noteLinePlacement.golden.json`, generated from the develop bundle at `cd0df2d` before the renderer changed. They cover every visit type × 4 chip sets × Findings filled/blank × 5 line sets: none at all, one Fluoride line, a line for every trigger, duplicate wording, and Fl2's own sentence. Each case is checked with placement omitted **and** with `under_assessment`.
- **Dashboard** `pnpm run test`: **246 files passed, 47 skipped · 3,524 tests passed, 278 skipped · 0 failed.** None of the skips are in files this PR touches. New: `admin-hyg-note-line-placement.test.tsx` — **6 tests**.
- **`tsc --noEmit` (`pnpm run check`): clean, 0 errors.**
- **Real-PG verifiers:** all 21 in `build-test.yml` pass locally, including the new one (table above).

---

## Screenshots — settings page, made-up data

These show the real page component with a mocked API: Roland office; Fluoride saved On at **Under the assessment line, with a blank line above**; Irrigation On at the default; OFI saved Off at Just above the plan line. There is no patient anywhere. The sample note is the shared renderer's output.

| Light | Dark |
| --- | --- |
| ![Hygiene note wording — light](hn1b/settings-light.png) | ![Hygiene note wording — dark](hn1b/settings-dark.png) |

---

## Staging test plan (5 steps)

Staging only. The one real chart write is for **roland test patient Stedi Test 2, PatNum 12827** — nobody else.

1. **Deploy and migrate.** After merge to `develop`, confirm the staging migrate job applied `1796400000000_hyg_note_line_placement`. As a practice admin, `GET /api/hyg/admin/note-lines?office=roland` should still show Fluoride as it was, now with `placement: "under_assessment"`, and every row should carry a placement.
2. **Before changing anything, check the default is unchanged.** As a hygienist at roland, stage (do **not** send) a note for an Adult Prophy Recall visit for **12827** with Prophy + Fluoride ticked. The fluoride line should sit directly under `A:`, as it does today.
3. **Pick Beau's placement.** Go to `/admin` → Hygiene note wording → Roland. On the Fluoride row:
   - Set **Placement** to *Under the assessment line, with a blank line above*.
   - Before saving, the sample should show a blank line between `A:` and `    5% sodium fluoride varnish applied.`. Switch the sample to **Sealant** and see the "no assessment line" note.
   - **Save.** The audit row should read `roland:fluoride`, `on:on_35_under_assessment_spaced`, with no wording.
4. **Check the old note stayed, then re-stage.** Reload the visit: the note staged in step 2 must still show the old layout, because a setting change never re-renders a staged note. Then stage the note for 12827 again. Re-staging replaces a Staged row. The new preview should show `A: …`, a blank line, `    5% sodium fluoride varnish applied.`, a blank line, then `P: …`, with the fluoride sentence once.
5. **ONE human-approved Send, then check Roland's Open Dental.** Review that preview and press **Send** once for 12827 at roland. This is the only chart write in the plan. In **Roland's** Open Dental, today's hygiene group note for 12827 should be unsigned and match the staged preview line for line, including the blank line above the fluoride sentence.

---

## Not done / follow-ups

- **`same_line` with a blank Findings** reads as if the line were the finding (see the examples). It is built and tested as specified; whether to change how a blank Findings prints is a separate decision.
- **A save that omits `placement` resets the row to `under_assessment`**, as the brief specified, so older clients keep working. An old tab left open across the deploy could therefore move a line back to HN-1's position on its next Save. The window is one page reload, and the audit slug shows it.
- **The next tenant migration above 1796400000000** must nest this verifier's part B. It is already exported as `module.exports = { SELF, partB }`.
- **The ten long-standing verifier SKIPs** on develop are unchanged and outside this PR, as HN-1's report noted.
- **Housekeeping:** I removed the stale, empty `.git/packed-refs.lock` from the shared clone. It was dated 2026-11-19, and no git process was running. During this session one stray `pnpm run test` started in the PROD folder because of a shell `&` grouping mistake. It only read and ran that folder's existing tests; PROD's `git status` is unchanged and its log file was deleted. The real dashboard run above is from the worktree.
