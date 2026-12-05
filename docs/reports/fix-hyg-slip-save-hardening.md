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
