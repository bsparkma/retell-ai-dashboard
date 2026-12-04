# HM-1: private message from hygiene to checkout

Branch `feature/hyg-checkout-message`, cut from `origin/develop` at `d4fc62b`. RED lane. **Pushed, not merged.**

## What it does

A hygienist can send checkout a short private message from the visit's **Ready to send** area. It is for things that do not belong on the Router or in the note. The front desk sees it in two places:

- A highlighted **From hygiene** block at the top of the patient's Checkout page, with a **Got it** button.
- A **Message from hygiene** pill on the patient's card in the Checkout list and in the workup rail.

The message never goes into the chart, the Router, the TC handoff, a case, a commlog, an email or a text.

## Step 0 (read-only)

**(a) Visit ↔ card mapping, all three card origins.**

| Origin | Card → visit | Visit → card |
| --- | --- | --- |
| Hygiene handoff (Alert checkout / Send → `POST /api/tc/hygiene-intakes`) | `source_key = hyg-visit:<visitId>:checkout` | The same source key (CO-7 `cardsForAptNums`) |
| Added by hand (`POST /api/tc/checkout/manual`), then merged | No visit until a hygiene handoff merges onto it. `mergeHygieneOntoManual` then gives it the same `hyg-visit:<visitId>:checkout` key | The source key, once merged |
| Today's schedule (CO-5b `autoCheckout` → `checkoutStore.insertHandoff`, `source_key schedule:<apt>`) | `origin_apt_num` → `hyg_visit(office, apt_num)`, which is unique per office | `apt_num` → the card's `origin_apt_num` |

A message sent before any card exists still reaches the card, because messages are keyed by visit. That premise holds, so I did not need to stop.

**(b) Can a visit exist before any card?** Yes. `POST /api/hyg/visit/:aptNum/open` creates the visit from the Open Dental day. Cards are made later, by Alert checkout or Send, by the schedule sweep, or by hand.

**(c) Where each output is built:**
- **Note, Router lines and tc-handoff text:** `services/hyg/stagedWriteComposer.js` (`composeRaw`).
- **Router PDF:** `services/hyg/slipPdf.js`, called from `services/hyg/sendVisit.js`. Open Dental writes go through `services/hyg/odWriter.js`.
- **Handoff payload:** `services/hyg/tcHandoffClient.js`.
- **TC case and timeline:** `routes/tc/checkout.js` (outcome) and `routes/tc/checkoutRouting.js`, both built from the card's snapshot, plus `caseStore` / `caseStatus`.
- **Email and SMS:** `services/messaging`.

None of these read the new table. A static test pins that (see "Tests added").

**(d) Migration number.** At start, the newest tenant migration on develop was `1796500000000_tc_messages_send_claim.js`. **Push-time check:** after `git fetch`, `origin/develop` had not moved and its newest is still `1796500000000`. This migration is **`1796600000000_hyg_checkout_messages`**.

## Design choices

- **Keyed by visit, not card.** This is what makes "send before the card exists" work for all three origins. The card side works out its visit ids on the server, scoped to the office on both sides. A card with no visit (added by hand and never merged, or a schedule card with no visit opened) has no messages.
- **Reused CO-7 pieces.** The visit → card check uses CO-7's `cardsForAptNums` (`services/hyg/checkoutQuestions.js`). The routes follow the CO-7 hygiene and checkout route patterns (`withTenantTx`, `auditTc`, `parseBody`, `enter`). The messages themselves needed their own table: CO-7's `tc_checkout_questions` is keyed by card (`handoff_id` NOT NULL, FK to the card), so it cannot hold a message sent before the card exists.
- **Append-only, enforced by the database:**
  - `carein_app` has SELECT and INSERT, and may UPDATE only `(acknowledged_at, acknowledged_by)`.
  - No DELETE. A message's body, author, time, office and visit cannot be rewritten.
  - A `BEFORE UPDATE` trigger makes the acknowledgement write-once: once seen, the time and person stay.
  - The composite FK `(visit_id, office_id) → hyg_visit(visit_id, office)` refuses a cross-office row at the database.
  - `down()` refuses while rows exist.
- **Counts, not words, on the list.** `GET /api/tc/checkout` carries `hygieneMessages: { [handoffId]: { unacknowledged, total } }`. The pill counts the unseen messages while any are unseen, then the total, muted. The words come only from the detail and the block's own read.
- **The block has its own read.** I added `GET /api/tc/checkout/:id/hygiene-messages`, and the detail `GET /:id` carries the same list as the spec asks. The workup page reads through the new route so its existing card read stays untouched; existing tests pin that read's call count. Trade-off: one page open writes **two** READ audit rows for one disclosure. Both are honest disclosures; folding them into one would mean changing the card read those tests pin.
- **Author display name** comes from the office's `hyg_staff` roster (matched by sign-in id, ignoring case, active rows first). Without a match it falls back to the email. A malformed roster row costs only the name.
- **Office switch.** Both hygiene routes answer 403 `CHECKOUT_DISABLED` when checkout is switched off for the office, the same as CO-7. The UI hides the row in that case. **Your call:** whether a hygienist at a switched-off office should be able to send anyway.
- **Refresh.** No new poll, banner, sound or pop-up on the checkout side. Counts ride every list load: open, tab switch, "Check again", and the schedule check reloading after it makes cards. The block loads with the page and on its reload. A message sent while checkout is just watching the list therefore appears on the next list load, not live. On the hygiene side, while anything is unseen, the row re-reads once a minute when the tab is visible, so "Seen by checkout" appears without a reload.
- **Audit.** These rows carry ids, office, actor and time, never the words:
  - **Send:** `CREATE hyg_checkout_message` (`resourceId` = message id, `sourceRef` `hyg_visit:<apt>`), in the same transaction as the insert. If the audit fails, the insert rolls back.
  - **Got it:** `UPDATE hyg_checkout_message` (`resourceId` = card id, `sourceRef` `checkout_hygiene_messages_acknowledged:<n>`), inside the transaction, and only when something changed.
  - **Reads:** a READ row when words are actually disclosed (none for an empty list).
- **Got it read-back.** It checks, by id, the messages the press saw. A message committed mid-press stays unseen and does not cause a false 500. This came from review round 1.

## Readers of the new shared value

The new audit resource type is `hyg_checkout_message`. Every reader of `audit_log.resource_type`:

| Reader | How it treats the value |
| --- | --- |
| `backend/platform/audit.js` | Writer; free text |
| `backend/routes/platform.js:479-512` | The audit viewer's equality filter; free text |
| `new-dashboard/client/src/lib/api.ts:255,275` | `resourceType: string` |
| `new-dashboard/client/src/pages/platform/PracticeAuditPanel.tsx` | Free-text filter box and a display column |
| `backend/scripts/smoke-spine.js` | Reads only `'smoke'` |

There is no enum, no closed list and no DB CHECK on `resource_type`, so nothing needed changing. The other grep hits are comments naming their own types.

No other shared list gained a value. The office keys and the module namespaces are untouched.

## Migration verification (real Postgres)

`backend/scripts/hyg-checkout-messages-verify-queries.js` has a CI step in `build-test.yml` right after EL-2d's. I ran it locally against an ephemeral `postgres:16` with CI's role setup.

- **Part A** (one transaction, rolled back) runs the real store against the real schema:
  - `= ANY($2)` type inference works for both uuid and bigint, and both mappings are exercised.
  - Names come from the roster.
  - Ack is idempotent, and the other office acknowledges nothing.
  - Every CHECK holds: empty, blank and 1001 characters are refused, as are a bad office and a half-set ack; 1000 characters is accepted.
  - The FK refuses a missing visit and a visit under the other office.
  - The trigger refuses re-stamping, reassigning or clearing an acknowledgement.
  - As `carein_app`: INSERT, SELECT and ack work. UPDATE of body, author_email, created_at, office_id, visit_id or apt_num gets **42501**, as does any DELETE.
  - `DOWN_GUARD` RAISES while a row exists.
- **Part B** runs the real `down()` and `up()`, with EL-2d's part B **nested**. All seven earlier verifiers report **verified**, not SKIPPED:

```
hyg checkout messages verification passed: 9 checks; tenant down/up verified; nested tc nurture send claim (1796500000000) verified; nested hyg note line placement (1796400000000) verified; nested page findings (1796300000000) verified; nested hyg note lines (1796200000000) verified; nested requested items (1796100000000) verified; nested secure page part F (1795900000000) verified; nested part B (1795800000000) verified
```

EL-2d's own script still passes. Its tenant part B now SKIPs standalone because it is no longer the newest; it runs nested inside this one instead.

## Tests added

**Backend:**
- `routes/hyg/hygCheckoutMessages.test.js` (13 tests):
  - Send before any card.
  - GET is newest first, reads back "seen", and is audited.
  - No visit → 404.
  - Empty, blank and 1001 characters → 400 with a named reason, and 1000 is accepted.
  - Extra body keys are refused: office, visitId, authorEmail, handoffId, aptNum.
  - No `hyg.write` → 403, for roles tc, reviewer, doctor and rcm_biller.
  - Checkout off → 403.
  - Cross-office in both directions.
  - Insert and audit share one transaction, and a failed audit rolls back (fail closed).
- `routes/hyg/hygCheckoutMessagesNever.test.js` (4 tests):
  - The slip draft, items, staged writes and their **fingerprints** are untouched, with no hyg-table writes.
  - A staged or sent note never blocks a message.
  - **PIN:** a full visit with a message, then alert, stage note and Router, the composer for note, Router and tc-handoff, then send. The words appear in no Open Dental request or write, no decoded PDF bytes, no TC handoff payload and no audit row, with a positive control.
  - **Static PIN:** only the feature's own files name the table or its store, and a named list of chart, case and messaging files must not.
- `routes/tc/tcCheckoutHygieneMessages.test.js` (14 tests):
  - Send before the card, then the card appears by **each of the three origins** (hygiene intake, added by hand then merged, schedule) and shows it.
  - Send after the card exists shows on the next list and detail read.
  - Newest first, with the roster name.
  - "Got it" is idempotent: the second press acknowledges 0 and one audit row is written. The hygiene side then reads the acknowledgement.
  - Got it refuses a body, a bad id and an unknown card.
  - The hygiene role cannot list, read or acknowledge.
  - Cross-office in both directions with the same AptNum, including a misfiled row.
  - A card with no visit has no messages.
  - **NEVER:** routing to the pipeline plus an outcome writes no words into `tc_cases`, `tc_case_events`, `tc_case_phases`, `tc_case_items`, `tc_messages`, `tc_communications`, `tc_followups`, the card, the intake or `audit_log`, and makes no Open Dental call.
  - The new GET route.
  - Review regressions: a mid-press commit, and a malformed roster row.
- `test/hygCheckoutMessagesMigration.test.js` (9 tests): columns, CHECK literals (office as a format, not a list), the cap shared by the migration, contract and CHECK, the FK and index, the trigger, the grants (no DELETE, no body UPDATE), down's guard order, numbering, and the store's columns in the replayed schema.

**Dashboard:**
- `tests/hyg-checkout-message.test.tsx` (9 tests):
  - Exact helper text and the no-card line.
  - "Sent 3:41 PM" and "Seen by checkout" read back from the server.
  - With no visit, Send opens the visit **before** posting; with a visit, there is no second open.
  - The trimmed words are sent, and the box clears only on success.
  - Empty or over 1000 cannot be sent.
  - A refusal shows the server's words and keeps the typed text.
  - In the tray it sits after the note and the Router, and neither a staged nor a sent note blocks it.
- `tests/tc-checkout-hygiene-messages.test.tsx` (8 tests):
  - Pill wording and counts, prominent versus muted.
  - The list-card pill.
  - The block sits **above** the workup's "No hygiene visit data", newest first.
  - The rail pill.
  - Got it shows the server's read-back and mutes the rail pill, with no toast.
  - A refused Got it is said in words.
  - A late answer for another card is never shown. I confirmed this test fails with the guard removed.
- `tests/tc-checkout-hygiene-messages-shots.test.tsx`: screenshot dumps, gated on `TC_SHOTS=1`.

No existing test was edited.

## Suite counts

- **Backend:** `npm ci && node --check server.js && node --test` gives **5497 tests, 5493 pass, 3 skipped**.
  - One run had 1 failure, `routes/sendToTc.test.js`. It passes 18/18 in isolation (twice), the next full run was clean, and no file it tests was changed. I'm recording it as a whole-suite runner flake and did not edit it.
- **Dashboard:** `pnpm install --frozen-lockfile && pnpm run check && pnpm run test` gives a clean tsc, **252 files passed, 49 skipped; 3618 tests passed, 283 skipped**.
- `tc-contract-bundle` passes after regenerating `backend/tc/contract.gen.cjs` with the pinned esbuild command.

## Review

A fresh-context reviewer read the full diff (one round) and found no blocking defects: no cross-office leak, no body in logs, audit rows or URLs, and no Open Dental call. Fixed in `Check "Got it" by message id, guard late reads, tolerate a bad roster row`:

1. Got it's read-back compared times, so a message stamped earlier but committed mid-press caused a false 500. It now compares ids. A regression test reproduces the old failure.
2. A late hygiene-messages answer could show under another card. The screen is already keyed per card in the layout, and there is now a guard as well, with a test.
3. A malformed roster row would have caused a 500 on card reads. It now falls back to the email.
4. The block is keyed by card.

Left as noted:
- The double READ audit on page open (see design choices).
- `created_at` is stamped by the app clock (`hygNow`), not the database's `now()`. That is the house pattern, and it keeps the test clock seam.
- The 403 when checkout is switched off (your call, above).

## Screenshots (synthetic data, light and dark)

In `docs/screenshots/tc/`:

- `tccheckout-hm1-01-list-1280x900-{light,dark}.png`: an unseen pill with a count, a muted (seen) pill, and a card with none.
- `tccheckout-hm1-02-workup-1280x1100-{light,dark}.png`: "From hygiene" above "No hygiene visit data", with Got it, and the rail pill.
- `tccheckout-hm1-03-workup-seen-1280x1100-{light,dark}.png`: after Got it, calmer and still listed.
- `tccheckout-hm1-04-hyg-tray-1180x1300-{light,dark}.png`: the row beside a sent note and Router, showing Sent times and "Seen by checkout".
- `tccheckout-hm1-05-hyg-no-card-1180x1100-{light,dark}.png`: "Checkout will see this when the patient's card appears."

## Staging walk (roland, Stedi Test 2 = 12827) — NOT DONE

Staging deploys from `develop`, and this branch is unmerged, so the walk waits for the merge. Steps once it is on staging:

1. Hygiene → today → 12827's appointment. With no card yet, type a synthetic heads-up and Send. It shows "Sent h:mm" and "Checkout will see this when the patient's card appears."
2. Press Alert checkout. Open Checkout: the card shows "Message from hygiene" (prominent). Open it: "From hygiene" is at the top.
3. Send a second message from hygiene. Press "Check again" on Checkout: the pill reads "(2)", and the block lists both, newest first.
4. Press Got it. The block calms, the pill mutes, and the hygiene row shows "Seen by checkout" within a minute.
4a. With the Checkout page open, send another message from hygiene and do not reload. Press Got it. Only the first message turns "Seen". The new one shows **New**, highlighted, with Got it still offered. The pill stays prominent, and the hygiene row does not say "Seen by checkout" for it until checkout presses again.
5. Confirm the note, the Router and its PDF, and the TC case do not contain the words. Confirm there is no new commlog. In the audit viewer, filter on `hyg_checkout_message` and check the rows carry no words.

## Fix round 1 (PM review)

**Defect.** "Got it" posted `{}` and acknowledged every unseen message on the card. A message that committed after the page loaded was never on screen, but it was still marked seen, and the hygienist was told "Seen by checkout" for it.

**What changed** (commits `Acknowledge only the hygiene messages that were on screen` and `Cap one Got it at the newest 50 on screen`):

1. **Contract** (`shared/tc/checkoutMessages.ts`, bundle regenerated):
   - `TcHygieneMessagesAckRequest` is now `{ messageIds: uuid[] }`, `.strict()`, with 1 to 50 ids and no duplicates. Duplicates are compared case-insensitively.
   - Each refusal is a 400 `VALIDATION_FAILED` with a named reason:
     - "Name at least one message"
     - "Each message id must be a UUID"
     - "A message id may appear only once"
     - "Name at most 50 messages"
     - `Unrecognized key` for an extra key
   - New constant: `HYG_CHECKOUT_ACK_MAX = 50`.
2. **Server:**
   - `acknowledgeForVisits` is one UPDATE with `office_id = $1 AND visit_id = ANY($2) AND message_id = ANY($5) AND acknowledged_at IS NULL`. The visit ids come from the card, server-side.
   - Ids from another card, the other office, or nowhere match no row. The answer is the same shape and the same body either way, and is built only from this card's messages.
   - No audit row is written when nothing changed.
   - The read-back now checks the ids that were sent, so the earlier "pre-read the card" step is gone. The audit row is unchanged: card id and count only, no words.
3. **Client:**
   - "Got it" sends exactly the ids of the unseen messages rendered in the block, newest first and at most 50 per press.
   - After the answer, an unseen message that was not on screen at the press shows a **New** badge, stays highlighted, and keeps "Got it".
   - The rail and list pill now take their counts from the read-back (`adoptHygieneMessageCounts` replaces `markHygieneMessagesSeen`), so the pill stays prominent while anything is unseen.
4. **Tests.** Only this PR's own HM-1 files changed, and no earlier test was edited.

   Backend (`tcCheckoutHygieneMessages.test.js`, now 16 tests):
   - A message committed after the page's read but before the press stays unseen, reads back unseen, and the hygiene side has no acknowledgement for it.
   - The same press twice: the second acknowledges 0 and returns the same body.
   - Foreign ids from another card and the other office, plus one from nowhere: 200, acknowledged 0, and a body identical to the nowhere case. Nothing changes on the other card or office, and no audit row is written. Mixed with this card's own id, only that one is seen.
   - The 400 matrix: no body, empty list, a non-uuid, a duplicate, a case-variant duplicate, an extra key, 51 ids, and not a list. Each carries its named reason, nothing changes, and no audit row is written.
   - The earlier tests now name their ids. The COMMIT-time mid-press regression is kept.

   Dashboard (`tc-checkout-hygiene-messages.test.tsx`):
   - The press names only the unseen id on screen (not a seen one, not the late one). The late message shows New and stays unseen, and the pill stays prominent. A second press names only the late one.
   - With 52 unseen messages, each press names the newest 50 on screen, then the remaining 2.

   Verifier (real Postgres 16): the ack step now proves `message_id = ANY($5)` typed by Postgres, and that these acknowledge nothing:
   - another office's id, an id from nowhere, this office's ids under the other office, and an empty list.

   It also proves one named id stamps one row and leaves the unnamed row unseen, a repeat is a no-op, a mixed list stamps only this card's unseen row, and the valley row is untouched. The `carein_app` step acknowledges by id.
5. **Mutation check.** Dropping `message_id = ANY($5)` from the UPDATE fails 2 of the new backend tests: the late-message test and the foreign-ids test.

**Review** (fresh context, one round): no blockers. What happened to each finding:
- **Fixed:** more than 50 unseen messages on one card made every press a 400. The client now sends the newest 50, and a second press clears the rest; a test was added.
- **Left as is (cosmetic):** the New badge lives in component state. After a reload, a late message is still unseen and highlighted with "Got it", but without the New badge.
- **Left as is (your call):** the ack response carries the card's message words, as before. It writes an `UPDATE` audit row only when something changed, and no `READ` row. To make every disclosure carry a `READ` row, add one on the ack route as well.

**Gates:**
- Backend `node --test`: 5515 tests, 5512 pass, 0 fail, 3 skipped.
- Dashboard: tsc is clean; 3620 tests pass after the cap fix.
- The real-Postgres verifier passes, with every nested verifier verified.
- CI result: see the PR checks.

- The staging walk (above).
- Live push of new messages to a Checkout page that is just sitting open. Per the spec, it rides the existing refresh.
- The quick-look sidebar on the Checkout list does not show the block. The spec puts it on the patient's Checkout page.
