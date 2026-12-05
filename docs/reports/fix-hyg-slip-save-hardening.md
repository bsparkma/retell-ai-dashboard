# Visit page: slip saves go one at a time, and nothing unsaved is dropped

Branch `fix/hyg-slip-save-hardening`, cut from `origin/develop` `d24487c` (includes PR #393). **RED lane**
(it changes existing tests' assertions, and it is the save path of a page whose staged words reach a chart).
Client only: `new-dashboard/client/src/pages/hyg/HygVisit.tsx` and tests. No server, route, migration,
permission, package or lockfile change. Not pushed.

## Step 0 — every slip-save call site on `d24487c`, and who waited for it

| # | Call site | What it sent | Registered as "in flight"? | Waited for |
| --- | --- | --- | --- | --- |
| 1 | Debounce in `onSlipChange` (800 ms) | the slip captured when typed | yes: it **replaced** `saveInFlight` | nothing — fired even while another save was out |
| 2 | `storePendingSlip` (Stage; Send before the confirm; Send at the confirm) | `unsavedEdit` | no | the single `saveInFlight` (the newest debounce save only) |
| 3 | `run()` (every tray/treatment/addendum action) | `pendingSlip` only | no | the single `saveInFlight` |
| 4 | `onOrthoSend` | `pendingSlip` only | no | the single `saveInFlight` |
| 5 | `onCheckoutAlert` | `pendingSlip` only | no | the single `saveInFlight` |

So: (a) two debounce saves could be out together, and the second overwrote `saveInFlight`, so later
waiters waited for only one of them; (b) sites 2–5 were never waited for by anyone; (c) sites 3–4 read
`pendingSlip`, which a *failed* autosave had already emptied, so a failed edit was skipped and `run()`'s
answer then replaced the draft and forgot it.

## The design

**One queue.** `enqueueSlipSave()` is now the only way a slip save leaves the page. Each save is chained
behind the previous one (`saveInFlight` is the queue's tail, null when idle), and **reads `unsavedEdit` at
the moment it starts** — so it sends the newest slip she has typed, or nothing if the server already holds
it. Starting the visit (when the row does not exist) is part of the same step. It never rejects; it returns
`nothing | stored | failed(phase open|save) | superseded`, and the caller decides where a failure is said.

`flushSlip()` = cancel the debounce + enqueue. Stage, Send (before the confirm and at the confirm), `run()`,
the ortho send and the checkout alert all call it **only when `slipWaiting()`** (a debounce pending, a save
queued/out, or an unsaved edit). `pendingSlip` is gone — with every save reading `unsavedEdit` at start, it
had no remaining job.

**Invariant, one sentence:** slip saves leave the page one at a time, in order, each sending the newest slip
she has typed — so the last slip the server processes is never older than one it processed before.

Per item:

1. **Serial + coalescing** — above. `saveInFlight` covers every queued save, so Stage/Send wait for all.
2. **`run()` and the ortho send** store the newest unsaved edit (including one whose autosave failed) through
   the queue first, and **refuse** when that store fails: `run()` shows the page banner; the ortho send says
   it beside its button (where a failed save was always said); the checkout alert likewise. Nothing runs.
3. **Held SRP edit** (`heldSlip` set): Stage refuses on the card — *"Pick the SRP quadrants first, then
   stage"*; Send (pressed, and again at the confirm) refuses beside Send — *"Pick the SRP quadrants first,
   then send"*. The first quad tap clears that refusal and saves as before.
4. **Switching visits** (`office|aptNum` changes on the mounted page): page state (page, draft, error,
   refusal, busy/saving/sending, ortho/checkout flags, the marker) is reset **during the render that sees
   the new key**, so visit 1's form is never shown or acted on under visit 2's address; the save refs
   (debounce, unsaved, held, queue, visit-open, error ref) are reset in the layout effect of that commit and
   a generation counter is bumped. A save already out finishes against visit 1 (its office/aptNum were
   captured when queued) and its answer is dropped; a save queued but not started does nothing. Stage, Send,
   `run()`, ortho and checkout also drop their own answers if the visit changed while they were out.
5. **Banner/marker** — a successful slip save takes down the banner a failed save put up (identity check, so
   another error is left alone). A small amber **"Not saved yet"** sits beside the save status while the last
   save failed and an edit is still unsaved; the status then says nothing rather than "Saved".
6. **`openVisit` 409/422 on Stage** — said on the card (`hyg-stage-refused-<kind>`), as before #393, whether
   it came from Stage's own open or from the open inside the store step. Other failures stay in the banner.

**Only refusals and waiting were added.** A page with nothing pending does not enter any new path: Send still
returns `true` synchronously, and Stage / `run()` / ortho / checkout issue the same request with the same
arguments, now with zero awaits before it (pinned by tests). Nothing about what is sent changed.

## Tests

New file `new-dashboard/tests/hyg-slip-save-hardening.test.tsx` — 22 tests, written first. On `d24487c`:
**15 failed, 7 passed**; on this branch all 22 pass.

| Test | On d24487c |
| --- | --- |
| 1 a newer autosave waits for the older one (server would otherwise end on the older slip) | **fails** — B sent while A was out |
| 1 coalesces: a queued save sends the newest slip | **fails** — `A, B, C` sent |
| 1 a debounced save and Stage's store never overlap | passes (coverage) |
| 1 the checkout alert waits for every queued save | passes (coverage) |
| 2 run(): a failed autosave's edit is stored before the action | **fails** — skipped, then rewound off screen |
| 2 run(): that store failing too refuses the action | **fails** |
| 2 ortho send: failed autosave stored before the send | **fails** |
| 2 ortho send: that store failing too sends nothing | **fails** |
| 3 held SRP: Stage refuses; a quad then allows it | **fails** — staged the older stored slip |
| 3 held SRP: Send refuses; a quad then allows it | **fails** |
| 4 a visit-1 save in flight is not adopted into visit 2 | **fails** — visit 1's form stayed on screen under visit 2 |
| 4 an unsaved visit-1 edit is never stored into visit 2 | **fails** |
| 5 failed autosave → banner + marker; later store clears both | **fails** |
| 5 the next autosave succeeding clears them | **fails** |
| 5 a different error does not hide that the edit is unsaved | **fails** |
| 6 openVisit 409, nothing pending → card refusal | **fails** — banner |
| 6 openVisit 422 while storing an edit → card refusal | **fails** — banner |
| 7 clean page: Stage / tray action / ortho / checkout / Send — same requests, same args, no save, no macrotask | pass (no-regression) |

## Existing-test edits (old → new) — every one is item 1 or item 2's premise

`new-dashboard/tests/hyg-stage-send-after-edit.test.tsx` — four tests built on **two saves out at once**
(item 1). Each waited for B to be stored *while A was still out*, which the queue now forbids, so the
wait moved after A settles. Every assertion after that is unchanged.

| Test | Old | New |
| --- | --- | --- |
| (a) Stage | `waitFor(stored === "B")` **then** `a.fail()` | `a.fail()` **then** `waitFor(stored === "B")` |
| (b) Send | `waitFor(concerns === "B")` then `a.fail()` | `a.fail()` then `waitFor(concerns === "B")` |
| (a2) newer fails too | `waitFor(two saves)` then `a.fail()` | `a.fail()` then `waitFor(two saves)` |
| (e) action's own save fails late | title "...does not put the old slip back in line"; `a.fail()` then `waitFor(unstageWrite called)` | title adds "— and the action is refused"; `a.fail()` then `waitFor(stored === "B")` and `expect(calls).not.toContain("unstageWrite")` (item 2) |

`new-dashboard/tests/hyg-notes-dictation.test.tsx` — one test whose premise item 2 reverses:

| Test | Old | New |
| --- | --- | --- |
| "a slip save that fails before an action…" | "…does not block the action"; waited for `unstageWrite` | "…REFUSES the action"; waits for `saveSlip`, asserts `unstageWrite` was **not** called; box keeps the words (unchanged) |

No other existing test needed a change.

## Gates

Node v22.23.5, pnpm 10.4.1 via corepack.

| Gate | Result |
| --- | --- |
| `cd backend && npm ci` | exit 0 |
| `node --check server.js` | OK |
| `node --test` | **5,669 tests, 5,666 pass, 0 fail, 3 skipped** (backend unchanged) |
| `cd new-dashboard && pnpm install --frozen-lockfile` | exit 0, lockfile unchanged |
| `pnpm run check` | exit 0 |
| `pnpm run test` | 262 files passed, 50 skipped; **3,860 tests passed, 288 skipped, 0 failed** (22 new), no unhandled errors |

No sandbox memory kill, no known flake, nothing re-run in isolation.

## Open items (not fixed here)

1. **A save queued but not started when she switches visits is dropped**, as is a debounce not yet fired —
   the same as leaving the page today (the unmount already cleared the debounce). A save already out
   completes against its own visit.
2. **Other adopters are not generation-guarded**: `onSendAddendum`, `onRetryPerio`, the perio step loop,
   `onStartExistingTx`, the checkout retry and `CheckoutMessage.ensureVisit` still `adopt` whatever comes
   back. Only the slip-save paths and the five store-first actions drop a visit-1 answer. Pre-existing.
3. **The ortho send and checkout alert with a held SRP edit** still act on the stored slip (the spec named
   Stage and Send only). The screening and checkout snapshot do not print the visit type, but the stored
   slip is still one edit behind the screen.
4. **Server ordering is still last-write-wins.** The page no longer causes out-of-order saves, but two tabs
   or two devices can. Detecting it needs a server-side version check — not this slice.
5. From #393's list, still open: the save landing mid-send, the PDF subtitle, the suggested visit type stored
   only with the first edit.

## Staging walk — Stedi Test 2 (12827) at Roland. STAGE ONLY. Never confirm a Send.

Needs an appointment on today's Roland hygiene schedule for **Test 2, Stedi (12827)**. Reload once after
the deploy. At no point press the confirm button in the Send dialog — if a dialog opens, press **Cancel**.

**A. Held SRP**

1. Open staging.carein.ai → Hygiene → Roland → that appointment. Pick visit type **SRP** and do not pick a
   quadrant. Press **Stage** on the visit note. Expect, on the note's card: *"Pick the SRP quadrants first,
   then stage"*, and nothing staged.
2. Tap quadrant **UR**. Expect the refusal to disappear. Press **Stage**. Expect the note staged, its preview
   mentioning SRP.
3. Tap **SRP** off and on again (no quad). Press **Send** (the button under the tray). Expect *"Pick the SRP
   quadrants first, then send"* beside it and **no dialog**. Tap a quadrant; the line disappears. If you press
   Send now and a dialog opens, press **Cancel**.

4a. *(Fix round 1)* With SRP picked and **no** quadrant, open the **Ortho screening** tab, tap any answer,
   and press **Send to TC**. Expect *"Pick the SRP quadrants first, then send to TC"* beside the button, no
   "Sent", and the status top-right not saying "Saved" (an amber "Not saved yet" instead). Go back, pick a
   quadrant: the refusal disappears. **Do not press Send to TC again unless you mean to file a TC case for
   the test patient.**
4b. *(Fix round 2, only where checkout is switched on for Roland)* With SRP picked and no quadrant, press
   **Alert checkout**. Expect *"Pick the SRP quadrants first, then alert checkout"* beside it and no
   "Checkout alerted". Pick a quadrant: the line disappears. **Do not press Alert checkout again unless you
   mean to alert the checkout desk for the test patient.**

**B. Stage straight after typing (the queue)**

4. Remove the staged note (trash-can on its card). Type a sentence in **Findings**, wait ~1 s, type a second
   sentence, and press **Stage** at once. Expect the preview to contain **both** sentences and no amber
   "Out of date" line — now or a few seconds later. The top-right status goes "Saving…" then "Saved".

**C. Switching visits**

5. Type in Findings and, within a second, go back to the day and open a **different** appointment. Expect
   that visit's own words in Findings, and its own tray. Go back to the first appointment: expect your typed
   words there only if "Saved" had shown before you left.

The failure paths (a save that fails, the "Not saved yet" marker, a refused visit start) cannot be produced
from the UI on a healthy staging; they are covered by the tests above.

---

# Fix round 1

Independent review: PASS, RED, one should-fix (F1) plus the PM's ruling on `run()`. Same worktree, new
commit on top of `8a414d85`, client only, not pushed.

## What changed

| Finding | Change |
| --- | --- |
| **F1** (introduced) — after an ortho send the draft was replaced but `heldSlip` was not cleared, so Stage/Send refused over an SRP no longer on screen; and the ortho send sent the stored screening while an SRP edit (and screening taps after it, held with it) was held | The ortho send **refuses while held**, beside its button: *"Pick the SRP quadrants first, then send to TC"* — before its store and again after it. Every path that replaces the draft from the server goes through `forgetUnsavedEdits()`, which now also clears the hold (`load()`, `run()`, the ortho send — the only three). |
| **PM ruling on `run()`** | See below. |
| **F2** (pre-existing) — `run()` captured the edit count after its store step, so an edit typed while that store was out, and stored by its own autosave before the action answered, was replaced by the action's older slip (the box kept showing it — it is uncontrolled — but the next edit's save carried the old findings back over it) | The count is captured when she taps, before the store. |
| **F3** — the queue tail could in principle reject | The job runs inside a guard that turns any throw into a `failed` outcome and settles the tail in `finally`; the tail itself is `.then(noop, noop)`. `saveInFlight` can no longer stick. |
| **F4a** — entering the SRP hold cleared "Not saved yet"; a held edit showed "Saved" | Entering the hold leaves the marker alone. A `held` state mirrors `heldSlip`; the amber marker shows while a save failed **or** an edit is held, and the status never says "Saved" then. Inside the 800 ms debounce it still says "Saved", as before — that window is a pause, not a failure, and is unchanged. |
| **F6** | Stage, Send-pressed and Send-at-confirm (and the ortho send) re-check the hold **after** the store as well as before. |

## The `run()` rule (PM ruling)

`run()`'s actions — unstage, retry a failed write, addenda, treatment items — do not read the slip. So:

- `run()` still stores her newest edit first, through the queue.
- If that store **fails**, the action **still runs**, but its answer does **not** replace the draft: her edit
  stays on screen and in `unsavedEdit`, and the banner and "Not saved yet" stay up. The next save, Stage or
  Send stores it.
- If the store succeeds, behaviour is as in round 0.
- The ortho send and the checkout alert **do** read the slip and keep refusing on a failed store.

## Existing-test edits — final list against `origin/develop` (old → new)

`new-dashboard/tests/hyg-notes-dictation.test.tsx` — **restored to the original.** No edit remains.

`new-dashboard/tests/hyg-stage-send-after-edit.test.tsx` — four edits remain, all item 1's premise (two saves
out at once, which the queue forbids):

| Test | Old | New |
| --- | --- | --- |
| (a) Stage | `waitFor(stored === "B")` then `a.fail()` | `a.fail()` then `waitFor(stored === "B")`; the rest unchanged |
| (b) Send | `waitFor(concerns === "B")` then `a.fail()` | `a.fail()` then `waitFor(concerns === "B")`; the rest unchanged |
| (a2) newer fails too | `waitFor(two saves)` then `a.fail()` | `a.fail()` then `waitFor(two saves)`; the rest unchanged |
| (e) action's own save fails late | `waitFor(stored === "B")`, `a.fail()`, `waitFor(unstageWrite)` | **title and the action-runs assertion are the original's again**; `a.fail()`, `waitFor(unstageWrite)`, then `waitFor(stored === "B")`; and at the end, added: a later concerns edit is saved with findings still `B` ("the draft is not replaced") |

## Tests this round

`new-dashboard/tests/hyg-slip-save-hardening.test.tsx` now has 30 tests (was 22). Run against `8a414d85`
(round 0's page) with this round's tests:

| Test | On 8a414d85 |
| --- | --- |
| run(): store fails → action STILL runs, draft kept, banner + marker stay, next Stage stores it (replaces round 0's "action does NOT run") | **fails** |
| F2 run(): an edit typed during the action's store is never replaced by the slower answer | **fails** (the next save carried `A words` back) |
| F1 ortho send refuses while held; sends once a quad is picked | **fails** |
| F1 the ortho send's answer clears a hold made while it was out; Stage is not refused | **fails** |
| F6 Stage re-checks the hold after its store | **fails** |
| F6 Send at the confirm re-checks the hold after its store | **fails** |
| F4a holding SRP keeps "Not saved yet" after a failed save | **fails** |
| F4a a held edit alone is not "Saved" | **fails** |
| F3 a save that throws a non-API error leaves nothing stuck | passes (regression guard: the job's own catch already handled this one; the new guard covers what it would not) |

The restored dictation test and test (e) also fail on `8a414d85` and pass now.

## Gates (this round, final tree)

Node v22.23.5, pnpm 10.4.1 via corepack.

| Gate | Result |
| --- | --- |
| `cd backend && npm ci` | exit 0 |
| `node --check server.js` | OK |
| `node --test` | **5,669 tests, 5,666 pass, 0 fail, 3 skipped** (backend unchanged) |
| `pnpm install --frozen-lockfile` | exit 0, lockfile unchanged |
| `pnpm run check` | exit 0 |
| `pnpm run test` | 262 files passed, 50 skipped; **3,868 tests passed, 288 skipped, 0 failed** (round 0's 3,860 + 8), no unhandled errors |

No sandbox memory kill, no known flake, nothing re-run in isolation.

## Open items (updated)

1. **F5 — an edit within 800 ms of leaving the page or switching visits is dropped** (a debounce not yet
   fired, or a save queued but not started). Same as leaving the page today. Product decision later.
2. **Unguarded openVisit adopts** in `onStartExistingTx` and `CheckoutMessage.ensureVisit` (and the other
   adopters listed in round 0: addendum send, perio retry and steps, checkout retry) still adopt whatever
   comes back after a visit switch.
3. ~~The checkout alert with a held SRP edit still acts on the stored slip~~ (closed in fix round 2).
4. Server ordering is still last-write-wins across tabs/devices.
5. From #393: a save landing mid-send, the PDF subtitle, the suggested visit type stored only with the first
   edit.

---

# Fix round 2

Re-review: PASS, RED, three small items. New commit on top of `567c4a1c`, client only, no existing-test edits.

| Item | Change |
| --- | --- |
| **N2** | The checkout alert refuses while an SRP edit is held, before its store and again after it, beside its button: *"Pick the SRP quadrants first, then alert checkout"*. |
| **N1** | The ortho send gets `run()`'s guard: the edit count is taken at the tap, and its answer replaces the draft only if that count is unchanged, nothing is unsaved and nothing is held. The rest of the answer ("Sent") is adopted either way. **Not done for the `load()` after Send's 409 refusal**: `load()` is also the first load and the error page's retry, so guarding its draft replacement is not a one-line change. Listed below. |
| **N3** | One `clearHoldRefusals()` takes down every "pick the quadrants first" refusal on the page (Stage's, Send's, the ortho send's, the checkout alert's). It runs when any edit ends the hold (a quad tap included), and inside `forgetUnsavedEdits()`, so a server answer that replaces the draft and clears the hold clears its refusals too. |

**One of round 1's own tests changed meaning with N1** (it is in this branch's new file, not an existing test):
"F1 the ortho send's answer replaces the draft — and clears a hold made while it was out" became "N1 a hold
made while the ortho send was out SURVIVES its answer; Stage refuses until a quad". Under N1 the answer no
longer replaces the draft over a held SRP pick, so the pick stays on screen, which is the point of N1.

## Tests this round

`hyg-slip-save-hardening.test.tsx`: 35 tests (was 30). Against `567c4a1c`, **6 fail** and 29 pass:

| Test | On 567c4a1c |
| --- | --- |
| N1 a hold made during the ortho send survives its answer; Stage refuses until a quad (replaces round 1's F1 test above) | **fails** |
| N1 an edit typed during the ortho send is not replaced by its answer; "Sent" still shown | **fails**: the next save carried the old findings back |
| N2 checkout alert refuses while held; a quad then allows it | **fails** |
| N2 checkout alert re-checks the hold after its store | **fails** |
| N3 a quad tap clears the ortho and checkout hold refusals | **fails** |
| N3 the reload after a refused Send clears the hold and its refusals | **fails** |

## Gates (this round)

| Gate | Result |
| --- | --- |
| `pnpm run check` | exit 0 |
| `vitest run` on hyg-slip-save-hardening, hyg-stage-send-after-edit, hyg-notes-dictation, hyg-checkout-alert, hyg-ortho-screening-ui, hyg-ortho-screening | **6 files, 178 tests passed, 0 failed** (35 + 21 + 69 + 7 + 13 + 33) |

The full suites were not re-run this round, as instructed. Round 1's full runs: backend 5,669 / 5,666 pass /
0 fail / 3 skipped; dashboard 3,868 passed / 288 skipped / 0 failed. With this round's 5 new tests the
dashboard total should be 3,873; that number is expected, not measured.

## Open items (final)

1. **F5**: an edit made within 800 ms of leaving the page or switching visits is dropped (a debounce not yet
   fired, or a save queued but not started). Product decision later.
2. **The `load()` after Send's 409 refusal** replaces the draft unconditionally (it clears the hold and its
   refusals honestly, but an edit typed while the refused send was out is replaced by the server's slip).
   Guarding it is not a one-line change.
3. **Unguarded adopts** in `onStartExistingTx` and `CheckoutMessage.ensureVisit`, plus addendum send, perio
   retry and steps, and the checkout retry, still take in whatever comes back after a visit switch.
4. Server ordering is still last-write-wins across tabs and devices.
5. From #393: a save landing mid-send, the PDF subtitle, the suggested visit type stored only with the first
   edit.
