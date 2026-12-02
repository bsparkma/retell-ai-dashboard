# EL-2d — the scheduled nurture sender

Branch `feature/tc-nurture-scheduled-sender`, off `origin/develop` (rebased onto `efd96e8`, #375).
Lane: **RED**. This is the first code in the app that sends a patient email without a click at send time. It ships alone, and it ships dark.

**What the ruling (Beau, 2026-11-25) becomes in code:** an email a person approved word for word in EL-2c (`tc_messages.status = 'scheduled'`) sends on its planned date, through `messaging.sendMessage` and every gate it runs. Nothing else is sent. With `tc_nurture_send_enabled` off for an office, nothing changes for that office: no send, no skip, no status change.

---

## Step 0 — inventory (answers first)

**Nothing blocked.**

**(a) How a scheduled row is created, edited, un-approved, skipped and stopped.**
- *Created:* Start writes every library email as a `draft` with a planned `scheduled_for`. `approveNurtureEmail` / `approveAllNurtureEmails` move `draft → scheduled` and set `approved_by` / `approved_at` (conditional UPDATE on `status = 'draft'`).
- *Edited:* `editDraft` **refuses** a `scheduled` row (`MESSAGE_NOT_EDITABLE`: "Unapprove it first"). All three text-writing UPDATEs in the backend (`body`, `subject`, `email_blocks`) are conditional on `status = 'draft'`. `email_preheader` is never updated after insert. **No path edits an approved email's text while it stays `scheduled`.** Reschedule changes only `scheduled_for` and keeps the approval; that is by design, since the text did not change.
- *Un-approved:* `unapproveNurtureEmail`: `scheduled → draft`, approval cleared.
- *Skipped:* `skipNurtureDraft` (`draft|scheduled → skipped`, reason `manual`).
- *Stopped:* every stop (route, terminal case, opt-out, STOP text) runs `store.cancelWaiting`, which skips every `draft`/`scheduled` row with `case_terminal` / `opted_out` / `stopped_by_user`. A `sending` row is left to finish.

**(b) `messaging.sendMessage(req, office, messageId)`: gates, in order.**
1. Audit the attempt first (fail closed: `AuditError` means nothing is sent).
2. The row must be an outbound `draft`, attached to a case, with a `to_address`.
3. The case's current address must equal the row's (`ADDRESS_CHANGED`).
4. Consent: an opt-out row for (office, channel, address), or `tc_cases.nurture_unsubscribed`, gives `CONSENT_OPTED_OUT`. Email reads **no Open Dental**; the OD `TxtMsgOk` read is SMS-only.
5. The channel adapter must be connected for the office (kill switch, ACS account, this office's sender), else `FEATURE_DISABLED`.
6. A subject is required.
7. A one-time unsubscribe token is registered in `public_link_index` before the claim.
8. Conditional claim, `draft → sending`.
9. `adapter.send` with the stored row rendered by the one shared renderer (office footer, reply-to identity, unsubscribe link).
10. The row ends `sent`/`queued`, or `failed` with the error. Never retried.

From `req` it needs `req.tenant.id` (tenant pool, audit, link index), `req.tenant.slug` (identity and footer) and `req.user.email` (actor).

**How the job supplies these without weakening a gate:** `sender.systemRequest(tenant)` builds a frozen request. The tenant is the one the scheduler resolved from `registry.listTenants()` (exactly one active tc tenant, the generator's rule). The actor is `system:nurture-sender`. The office comes from the office loop and is re-scoped in every SQL statement. Every gate decides from the stored row and case, not from anything in the request, so no gate is bypassed.

**The one change to `sendMessage`:** an optional 4th argument, `{ approved: { approvedBy, approvedAt } }`.
- With it, the row must still be a `scheduled` outbound library email carrying **that same approval**, and the claim is `… AND status = 'scheduled' AND approved_by = $5 AND approved_at = $6`.
- Without it (every route), only a draft can be sent, exactly as before.
- Both claims now stamp `send_claimed_at = now()`.
- `messagingGuards.test.js` pins the sender as the only module that passes `approved`, with one call, and pins both routes to three-argument calls.

**(c) The nightly generator's shape** (`services/tcNurture/scheduler.js`): cron at 05:00 in the office zone; `TC_NURTURE_ENABLED=false` arms nothing; an in-process re-entrancy guard (maxReplicas = 1); runs only for exactly one active tc-entitled tenant (`AMBIGUOUS_TC_TENANT` otherwise); per-office switch read fresh from office_setting; no pass at boot. `services/tcNurtureSender/scheduler.js` copies that shape, every 15 minutes.

**(d) Adapter idempotency and stuck rows.** The ACS send carries `Operation-Id: <tc_messages.message_id>`, so a repeated request for the same message id does not become a second email at ACS (`acs/client.js`). Before this branch, a row stuck in `sending` stayed there forever: not sendable, editable or skippable, never retried, and it kept its campaign from completing. No screen called it out, and it carried **no timestamp**, so a crashed send could not be told from one in flight. That is why this slice adds `send_claimed_at`.

**(e) Hard caps** (`contract.NURTURE_CAPS`): at most 3 touches per rolling 7 days, at least 48h between touches, at most 12 per enrollment. `engine.capCheck` counts the gap in **local days**. Before EL-2d the caps counted one enrollment's own touches; hand-sent emails were not counted. The sender counts **every outbound message that went out on the case** (`queued`/`sent`/`delivered`, plus `sending` at its claim time), any channel, by hand or automatic, for the 7-day and gap rules. It counts this campaign's own for the per-enrollment maximum. A breach **defers**: the row is left alone and asked again next run.

**(f) Migration numbers.** Newest on develop at authoring and again at push: tenant `1796300000000`, control `1789900000000`. Another open branch holds tenant `1796400000000_hyg_note_line_placement`.

**This branch adds tenant `1796500000000_tc_messages_send_claim` and control `1790000000000_tc_nurture_send_control`.**

> ⚠ If `1796400000000` merges first, this branch's verifier part B asserts that the newest migration after its own `down()` is `1796300000000`. It will **fail loudly, not skip**: CI tests the merge ref. The fix is to nest that branch's part B instead (one line).

### Proposed honest states (Step 0's open question)

- **Address missing or changed after approval:** the row is **left exactly as approved** (`scheduled`) and never sent to either address. Every screen shows `sendProblem: 'address_changed'` (red: "will not be sent; skip it and start again"), derived at read time by the same function the sender uses (`sendProblemOf`). Nothing is silently skipped. A truly empty `to_address` cannot be approved at all (`assertApprovable`).
- **Incomplete email identity** (office name or phone unset): an **office-level** off state, `identity_incomplete`. Nothing is sent or skipped for that office, rows wait, and the screens say why.

---

## What was built

| Piece | File |
| --- | --- |
| Switch + constants (`*/15`, 25/run, 200/day, actor, needs-review 10 min) | `backend/config/tcNurtureSend.js` |
| Window: Mon–Fri 08:00–17:00 office time, federal holidays by rule, observed dates | `backend/services/tcNurtureSender/window.js` |
| "Is it running for this office?": one function, read by the sender and the screens | `backend/services/tcNurtureSender/state.js` |
| The pass | `backend/services/tcNurtureSender/sender.js` |
| The scheduler (no boot pass) | `backend/services/tcNurtureSender/scheduler.js`, wired in `server.js` |
| `sendMessage` approved mode; `resolveStuckNurtureEmail` | `backend/services/messaging/index.js` |
| Routes: `automaticSending` + reason, per-email `needsReview` / `sendProblem`, `POST /messages/:id/review` | `backend/routes/tc/nurture.js` |
| Activity feed: "Sent automatically · approved by <approver> on <date>" | `backend/routes/tc/activityFeed.js` |
| Admin → Office settings: "Scheduled sending", read-only beside "Nurture campaigns", with the one sentence | `routes/adminOfficeSettings.js`, `pages/AdminOfficeSettings.tsx` |
| Screens | `NurtureCampaignReview.tsx`, `NurtureOutbox.tsx`, `NurtureCampaignBar.tsx`, `campaignCopy.ts` |

**The switch.** `office_setting.tc_nurture_send_enabled` is per office, `on` kind (literal `true` only; no row = off), and written only by `registry.setOfficeSetting`. `TC_NURTURE_SEND_ENABLED=false` forces every office off. An office runs only when **all** of these hold: send switch, `tc_nurture_enabled`, email channel connected, and office identity complete.

The admin page shows the switch **read-only**, like the nurture switch it sits beside: neither has a write route today, and adding one would be a new writer this slice does not add. CareIN turns it on through the runbook.

**Case activity.** No `tc_case_events` type means "sent", and that vocabulary is a closed CHECK. Every sent message is already its own item on the AT-1 Activity feed, so the automatic send's item carries the brief's words in `actor.display` (a system actor, so AT-2 "Log to chart" never writes it into a chart note). No new event type was added. If you want a separate timeline event as well, that is a CHECK migration of its own.

---

## Decision table — the state at send time, and what happens to the row

Evaluated in this order, inside Mon–Fri 08:00–17:00 office time on a non-holiday. Outside the window nothing is read and due rows wait.

| State at send time | What happens | Row afterwards |
| --- | --- | --- |
| Office: send switch off / kill env / nurture off / email off / identity incomplete / switches unreadable | Office not run | unchanged (waits) |
| Per-day ceiling (200 automatic claims today) reached | Office stops; logged | unchanged (waits for tomorrow) |
| Per-run ceiling (25 attempts) reached | Pass stops; logged | unchanged (next run, 15 min) |
| Not `channel = 'email'` / not a library email (e.g. a scheduled SMS) | Left alone, counted `sms_untouched` | unchanged |
| Enrollment `paused` | Nothing sent | unchanged (`scheduled`) |
| Enrollment `stopped` | Existing stop rule (`cancelWaiting`) | `skipped` with `case_terminal` / `opted_out` / `stopped_by_user` |
| Enrollment `completed` (with a waiting row) or missing | Left alone, counted as a problem | unchanged |
| Case terminal | Existing rule (`hooks.stopForTerminalCase`): campaign stopped | `skipped` (`case_terminal`), timeline event |
| Case email changed or removed / no case | Not sent; shown as `sendProblem` | unchanged (`scheduled`) |
| A cap would break (7-day / 48h / 12 per enrollment) | **Deferred** | unchanged; asked again next run |
| Unapproved / edited / re-approved since selection, or another runner claimed it | `sendMessage` refuses or the claim matches nothing | whatever the person left it as; nothing sent |
| Consent opt-out row, or case `nurture_unsubscribed` | `sendMessage` refuses (audited `send_blocked`); campaign stopped | `skipped` (`opted_out`), enrollment `stopped (opted_out)` |
| `ADDRESS_CHANGED` / `NO_ADDRESS` / `SUBJECT_REQUIRED` from `sendMessage` | Not sent; surfaced | unchanged |
| `FEATURE_DISABLED` (email went off mid-run) | Office stops for this run | unchanged |
| Audit write fails | Nothing sent (audit comes first); office stops for this run | unchanged |
| Link registration fails before the claim | Nothing attempted; office stops for this run | unchanged (`scheduled`) |
| ACS refuses (transport failure) | Recorded, **never retried** | `failed` with the error |
| ACS accepts | Sent; audited `send_attempt`, `sent`, `auto_sent` (source_ref `approved_by:…\|approved_at:…`); campaign completed if it was the last | `sent`/`queued`, `sent_by = system:nurture-sender` |
| Process dies after the claim | **Never re-sent automatically** | stays `sending`; after 10 min shown **Needs review** with *It went out* (→ `sent`) / *Send again* (→ `draft`, approval and claim cleared) |
| An unexpected error on one row | Counted; the pass goes on to the next row | unchanged |

---

## Migrations

- **Control `1790000000000_tc_nurture_send_control`** grows the `office_setting_key_vocabulary` CHECK by one key, inline literal. No new grant (ALTER of a CHECK). `down()` RAISES while any office has the switch ON, deletes OFF rows, and restores `1789900000000`'s eleven keys exactly.
- **Tenant `1796500000000_tc_messages_send_claim`** adds `tc_messages.send_claimed_at timestamptz NULL`, CHECK `tc_messages_send_claim_check` (`send_claimed_at IS NULL OR status NOT IN ('draft','scheduled')`, null-safe), and partial index `tc_messages_sending_idx` (`WHERE status = 'sending'`). No new grant: the table-level grants cover the column, and the verifier proves `carein_app` can write it. `down()` drops index, CHECK and column.

### Real-Postgres verification — DISCLOSED

New CI step: `tc nurture scheduled sender verification` (`backend/scripts/tc-nurture-send-verify-queries.js`).

- **Part A (rolled back)** runs the real sender pass and the real `sendMessage` (only the email adapter is a recorder):
  - the claim on an approval read back from Postgres matches exactly once;
  - an approval stored with **microseconds** cannot be matched by a millisecond Date, so the claim matches nothing and it **fails closed** (no app path writes one);
  - the CHECK refuses a claim time on a draft or scheduled row;
  - both review UPDATEs type their parameters;
  - the app role writes the column.
- **Part B** is the real down/up with the prior tenant chain nested.
- **Part C** checks that the key is a boolean, and that a misspelling and a string are refused.
- **Part D** checks that the guard RAISES while ON, then runs the real control down/up with SP-1a's control part D nested.

Run locally on a fresh Postgres 17 (CI uses 16), every verifier in workflow order, all exit 0.

### Ran / skipped table

The "before" column is develop. "Own step" is that verifier's own step now. "Nested" is inside the EL-2d step.

| Verifier part | develop | own step now | nested in EL-2d |
| --- | --- | --- | --- |
| SP-1b page findings (1796300000000) down/up | ran | SKIP (not newest) | **verified** |
| ↳ HN-1 note lines (1796200000000) | ran (nested) | SKIP | **verified** |
| ↳ RF-2 requested items (1796100000000) | ran (nested) | SKIP | **verified** |
| ↳ SP-1a part F (1795900000000) | ran (nested) | SKIP | **verified** |
| ↳ SP-1a part B (1795800000000) | ran (nested) | SKIP | **verified** |
| SP-1a **control** part D (1789900000000) | ran | SKIP (not newest) | **verified** |
| EL-2d tenant down/up (1796500000000) | — | **verified** | — |
| EL-2d control down/up (1790000000000) | — | **verified** | — |
| AT-0, CO-6/7, ref templates, priority holding, office formats, addendum, email library, nurture library, nurture approve, forms nudge | already SKIP on develop | SKIP (unchanged) | — |
| Every part A / non-down-up check | ran | ran | — |

**Net: no part that ran on develop stops running.**

---

## Tests

**Counts**

| Suite | Result |
| --- | --- |
| Backend (`node scripts/shard-runner.mjs`, 4 shards) | **5,431 tests: 5,428 pass, 0 fail, 3 skipped** (pre-existing skips) |
| New backend tests | 38: `tcNurtureSenderWindow.test.js` 8, `tcNurtureSender.test.js` 30 |
| Dashboard (`pnpm run test`) | **3,528 passed, 282 skipped**; 246 files passed |
| New dashboard tests | `tc-nurture-scheduled-sender.test.tsx` 10; shots file 4 (skipped unless `TC_SHOTS=1`) |
| `pnpm run check` (`tsc --noEmit`) | **clean** |
| `node --check server.js` | clean |

**Covered (injected clock throughout):**
- **Window:** 07:59 / 08:00 / 16:59 / 17:00 in CST and CDT; Saturday and Sunday; Thanksgiving; observed July 3; both 2026 DST weeks; holiday rules against OPM's 2026–2028 observed dates.
- **Double run and two concurrent runners:** exactly one ACS POST.
- **Each re-check and refusal:** pause, stop, terminal case, unsubscribe (row and case flag), cap deferral (gap and 7-day), address changed or removed, incomplete identity, transport failure (never retried), crash after claim (never re-sent; needs review; both choices; a fresh claim cannot be settled; cross-office refused).
- **Approval races:** an unapprove + edit between selection and send, and a re-approval between `sendMessage`'s checks and its claim; neither sends.
- **Ceilings:** 25-per-run (30 due → 25 + 5) and 200-per-day (resets the next local day).
- **Isolation and containment:** cross-office (roland's sender address only on roland's run; valley only when on, under its own address); one row's failure does not stop the others; a failed office read fails only that office; scheduled SMS untouched.
- **Dark:** a full simulated week, every 15 minutes, with the switch absent, false, or nurture off, gives **zero sends, zero skips, zero row changes** (whole DB snapshot equal). The kill env and email-off states do the same.
- **No OD:** a full send never reaches `getOdOffice` or the OD consent reader.
- **Source pins:** no adapter, ACS, Twilio, OD, AI or call store in the sender. The modules that reach the email adapter are exactly the four messaging files, and the sender is not one of them. #369's transactional source pin (`emailAdapterTransactional.test.js`) is untouched and passes.

### Disclosed edits to existing tests and test-adjacent scripts

| File | Edit | Why |
| --- | --- | --- |
| `backend/services/messaging/messagingGuards.test.js` | Callers of `sendMessage` gain `services/tcNurtureSender/sender.js`; adds pins (one call, the only `approved` caller; both routes pass no options); header reworded | The ruling requires the sender to go through `sendMessage` |
| `backend/platform/officeSettingsSeed.test.js` | Newest vocabulary migration is now `1790000000000`; 12 keys | New closed-vocabulary key (the SP-1a precedent) |
| `backend/platform/officeSettingsAddressParity.test.js` | 12 keys, `[11]` is the new switch | Same |
| `backend/test/referralSecurePageMigration.test.js` | SP-1a's literal = vocabulary minus the new key | Same |
| `backend/routes/adminOfficeSettings.test.js` | Read-only switch list gains `tc_nurture_send_enabled` (both offices off) | New read-only switch |
| `new-dashboard/tests/tc-nurture-approve.test.tsx` | Chip text "Approved, sends Dec 1" → "Scheduled for Dec 1"; "Skipped: by a person" → "Skipped (by a person)" | The brief's wording |
| `backend/scripts/referral-secure-page-verify-queries.js` (CI script, not a test) | Exports `partD` / `CONTROL_SELF` | So EL-2d's verifier can nest it |

The "never sends" pins on `services/tcNurture/` (the generator) are **unchanged**. The sender lives in its own directory, so they stay true as written.

---

## Screenshots (fake data: the roland test fixture "Test 2, Stedi"; light and dark)

`docs/screenshots/tc/`:
- `tcnurture-20-review-sending-on-1280x2600-{light,dark}.png`: "Next email: …"; Scheduled for / Sent automatically / Skipped (the patient opted out) / Failed (…) / Needs review with *It went out* · *Send again* / an address-changed warning
- `tcnurture-21-review-sending-off-1280x1100-*.png`: "Scheduled sending is off for this office. Approved emails will NOT send by themselves yet…"
- `tcnurture-22-outbox-sending-on-1280x1100-*.png`: the outbox line, a Needs review chip, a "will not send" chip
- `tcnurture-23-strip-sending-on-1280x900-*.png`: the case strip's sentence

The Admin → Office settings entry has no shot (that page needs its panels' APIs mocked). It is covered by the route test and shows "Scheduled sending: Approved campaign emails send by themselves on their scheduled date." with per-office on/off badges.

---

## Threats and failures — what could send an unwanted email, and what stops it

| # | Threat | What prevents it |
| --- | --- | --- |
| 1 | Sending something no person approved | Selection is `status = 'scheduled'` only. `sendMessage` re-reads and requires the same `approved_by` + `approved_at`. The claim is conditional on both. Approval requires a click on that email (EL-2c). |
| 2 | Sending text other than what was approved | No path edits a `scheduled` row's text (Step 0 a). The sender renders and personalizes nothing; `sendMessage` wraps the stored blocks in the office footer only, as for a click. An edit requires an unapprove, which makes the claim match nothing (tested). |
| 3 | A stale approval surviving an edit-then-re-approve | `approved_at` changes on re-approval, so the selected snapshot no longer matches; the new approval is judged on its own at the next run (tested). |
| 4 | Sending twice (double run, two processes, crash) | In-process guard; conditional claim (one winner, tested with two runners); a crashed `sending` row is never touched again automatically; ACS `Operation-Id = message_id` dedups even a manual "send again". |
| 5 | Sending after an opt-out or unsubscribe | `sendMessage`'s consent gate (address opt-out and case flag); the refusal skips the row and stops the campaign; any opt-out already stops campaigns at record time (existing hooks). |
| 6 | Sending after the case closed, a stop, or a pause | Re-checked at send time from the stored enrollment and case: stop rules skip, pause waits. |
| 7 | Sending at night, on a weekend or a holiday | The window check comes before any read; DST-safe local time; tested at the edges. |
| 8 | Flooding a patient | Caps re-checked at send time against every message on the case, hand-sent included; a breach defers. |
| 9 | Flooding an office (bad data, big backlog) | 25 per run and 200 per local day per office, constants, logged. |
| 10 | Turning on by accident, or for the wrong office | Off by default; literal `true` per office only; no env turns it on; read-only on the admin page; requires nurture, email and identity too; kill env forces all off. |
| 11 | Wrong practice's identity or address | Office from the row; every statement office-scoped; `sendMessage` loads by `(office, message_id)`; the adapter sends from that office's sender (tested). |
| 12 | Sending to an address the patient no longer uses | `sendProblemOf` before the call; `ADDRESS_CHANGED` in `sendMessage`; the row waits and the screens say so. |
| 13 | Sending with no trail | The audit attempt comes first and fails closed (proven against real Postgres: an audit failure sent nothing). |
| 14 | PHI in logs or audit | Counts and ids only; source_ref holds the approver's staff email and the approval time; the test scans the audit rows for patient text. |
| 15 | Two tenants on one deployment | `AMBIGUOUS_TC_TENANT` refuses to run. |
| 16 | A future caller passing `approved` | `messagingGuards.test.js` allows exactly one such call, in `sender.js`. |
| 17 | Retry after a provider failure | `failed` is terminal; the sender never selects it (tested over four runs). |
| 18 | A boot or deploy that sends | No boot pass (tested). |

**Known limits, not hidden:**
- **Single replica.** The re-entrancy guard is in-process; the container runs at maxReplicas = 1. The conditional claim still allows one send per email if that ever changes.
- **Hand-entered approvals.** An approval timestamp with microseconds can never be sent automatically. No app path writes one; it fails closed.
- **Stuck hand-sent rows.** A row stuck in `sending` from a *hand* send also shows Needs review on the Nurture screens (it is the same state).

---

## Staging test plan (roland, test patient 12827, your own email address)

1. **Prepare the case.** On staging, open the case for PatNum **12827** (roland). Set its email to **your own address**. Confirm roland's office name and phone are set (Practice info & email identity) and email sending is connected.
2. **Start and approve one email.** Start a campaign from the patient email library. In Review campaign, Approve email 1. The top line must read "Scheduled sending is off for this office. Approved emails will NOT send by themselves yet…".
3. **Make it come due during the test.** Change date on email 1 to **today, at the next quarter hour** (Mon–Fri, between 9:00 AM and 4:00 PM office time). The approval is kept; the chip reads "Scheduled for <today>".
4. **Switch it on (runbook, single writer).** Write `registry.setOfficeSetting('carein', 'roland', 'tc_nurture_send_enabled', true, '<you>')`, as the MT-2d runbook does for `tc_nurture_enabled` (already on for roland on staging). Admin → Office settings shows "Scheduled sending: Roland: on"; the Review line now reads "Next email: …".
5. **Wait one tick.** After the next :00/:15/:30/:45, check your inbox: **exactly one** email, the approved subject and text, the office footer and an unsubscribe link. Review shows "Sent automatically <date time>". The case Activity shows "Sent automatically · approved by <you> on <date>". The container log has one `[tcNurtureSender] office=roland due=1 sent=1 …` line.
6. **Prove the safe direction.** Approve email 2, date it to the next quarter hour, then **Unapprove** it before that tick. After the tick nothing arrives and it is a draft. Optional: approve it again and press *Patient replied*; the campaign pauses and nothing arrives.
7. **Switch it off and clean up.** Write `setOfficeSetting(… 'tc_nurture_send_enabled', false …)`; the line returns to "off". Stop the campaign (its waiting emails are skipped) and restore the case's email.

---

**Not merged.** It ships alone in its own train.
