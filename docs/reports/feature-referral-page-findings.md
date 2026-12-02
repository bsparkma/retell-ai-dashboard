# SP-1b — Findings from the specialist, through the secure referral page

Branch `feature/referral-page-findings`, off `origin/develop` at `3a1346c` (#371 merged). Lane: **RED** (a public, PHI-gated route takes files from outside the practice; tenant migration; shared vocabulary). **Do not merge until reviewed.**

A verified specialist can now send findings back from the secure referral page: up to 5 files (PDF / PNG / JPEG) and an optional note. Each submission is recorded as **one correspondence event** from the specialist (channel `secure_page`), with its files linked to it, and staff see it on the referral. No email is sent, Open Dental is never touched, and the status never changes on its own.

---

## Step 0 — inventory (answers first)

Nothing blocked. One finding needed a decision, recorded in **(d)**.

**a) R4 attachments and R6.9 correspondence today**

- **Attachments.** The table is `tc_referral_attachments` (migration 1791800000000): `attachment_id, office_id, referral_id, file_name, content_type, size_bytes, blob_key, uploaded_by, uploaded_at`.
  - The type CHECK allows 5 types: png, jpeg, webp, gif, pdf.
  - Size is 1 byte to 10 MB. The FK to the referral is `ON DELETE CASCADE`.
  - The bytes live in Azure Blob (`services/tc/referralAttachmentStore.js`), in a private container with no SAS.
  - The key is `tenant/<slug>/tc/<entity>/<uuid>.<ext>`. The entity segment was `referral` or `referral-form`. The extension comes from the **sniffed** bytes, and it decides the served `Content-Type`.
  - `sniffContentType` reads magic numbers.
  - The 5-file cap is counted under a row lock on the referral (`UPDATE tc_referrals SET updated_at = now()`) inside `uploadHandler`.
  - `viewHandler` is fetch → audit → serve (`nosniff`, `inline`, `private, no-store`), and a failed audit serves nothing.
  - R4 leaves an orphan blob when the transaction fails after the write. It never deletes it.
- **Correspondence.** R6.9 (1793100000000) writes `tc_referral_events` with `verb='correspondence'` and `correspondence_direction/party/channel` (channel was `phone|email|fax|other`).
  - CHECKs: fields ⇔ verb, from = to, note 1–2000 characters.
  - There is **no** database link from a correspondence row to an attachment. The "optional attachment" is the client uploading through R4 separately.
  - The card's "Last contact" line comes from `referralLastContactLine(r.lastCorrespondence)`.
  - The response badges come from `referralResponseBadges` and `referralViewedBadge`, fed by `referralStore.responseSignals` on list reads.
  - **Reused, not forked:** R4's sniffer, `sanitizeFilename`, `contentDisposition`, the blob store, the row-lock pattern and the audit-before-serve rule. The correspondence row uses R6.9's columns and labels.

**b) Multipart parsing and the public route**

- Existing upload routes use multer with `memoryStorage`, `limits.fileSize = 10 MB + 1` and `files: 1`. On a limit, multer 2.2.0 stops and drains the rest of the request unread.
- `server.js` mounts only the JSON and urlencoded parsers globally, so a multipart body reaches the router untouched.
- **What had to change for a public route:**
  - Every check that needs no body runs first, from the **query-string token**, the cookie and the headers: the token, the referral's status, the verified session, the per-session and per-token limits, and the declared `Content-Length`.
  - The parser has tight limits: 5 files, 4 fields of 16 KB or less, a part count and a header-pair count.
  - The response sets `Connection: close`, so an early answer never reads the upload.
  - An unverified client can never make the server buffer a body. A verified one can make it hold at most 5 × 10 MB in memory, never on disk.

**c) Migration number.** Develop's newest tenant migration was `1796200000000_hyg_note_lines.js`. This branch adds **`1796300000000_tc_referral_page_findings.js`**. Re-checked at push: still the newest on `origin/develop` (`3a1346c`).

**d) Readers of the channel vocabulary and of attachment rows**

| Reader | Change |
| --- | --- |
| `shared/tc/referrals.ts`: zod enums, `CORRESPONDENCE_CHANNEL_NOUNS` (Record), `referralCorrespondenceLabel`, `referralLastContactLine` | `secure_page` added; its label is "From specialist · Secure page" |
| `LogCorrespondence.tsx`, the staff picker (its own `Record<>`) | retyped to the **staff** channels; staff cannot pick `secure_page` |
| `TcReferralCorrespondenceRequest`, the staff POST | staff channels only; `secure_page` is a 400 |
| `activityFeed.js`, the Activity timeline title | "(Secure page)", never the raw value; R6.9's words unchanged |
| `ReferralTimeline.tsx` | labelled through `referralCorrespondenceLabel` (no edit needed) |
| hub card and referral detail (`ReferralResponseSignals`) | "Findings received {date}" badge |
| `referralStore.attachmentCounts`, the card's paperclip and the cap shown to staff | counts staff files only |
| `referralAttachments.listHandler` / `viewHandler` | `sources` defaults to staff only; only the TC staff route opts into both |
| sign-off routes (`referralSignoff.js`) | staff only: never lists or serves a specialist file |
| hygiene upload (`hyg/visit.js`) | upload only; the cap now counts staff only |
| `referralPageStore.attachments`, the secure page's "Files" and `/p/file` | carries `source`; "Files" = staff only; `/p/file` serves either, the specialist's as a download |
| **`referralSend.js` `attachmentRows`** (the email) | **untouched (byte-pinned)** — see the decision below |
| letter composition, `referralLetterText.js` and the send's `letter_snapshot` | untouched; written only at send |

**Decision on the send path.**
- `referralSend.js` reads every row of `tc_referral_attachments` with no source filter, and it must stay byte-untouched. It still cannot pick up a specialist file.
- The send runs only on an `approved` referral (`row.status !== 'approved'` refuses it). Findings exist only at `sent`, `acknowledged` or `patient_seen`.
- No move in the transition table leads from those statuses (or `closed`) back to `approved`. Test X walks every verb and pins that.
- So specialist files cannot reach an email, the letter or its snapshot. If a future change adds a path back to `approved`, that test fails and names the reason.

---

## What changed

**Vocabulary (shared/tc/referrals.ts, contract.gen.cjs regenerated with the pinned esbuild)**
- `TC_REFERRAL_CORRESPONDENCE_CHANNELS` stays the R6.9 four. It is what staff may pick, and it is exactly 1793100000000's CHECK, which that test pins.
- New `TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS` = the four + `secure_page`. It is exactly the new CHECK. `TcReferralCorrespondenceChannel` uses it, and a new `TcReferralCorrespondenceStaffChannel` covers the staff four.
- `TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS` (`secure_page`: "Secure page").
- `TC_REFERRAL_ATTACHMENT_SOURCES` (`staff` | `specialist_page`). `TcReferralAttachment.source` defaults to staff.
- `TC_REFERRAL_FINDINGS_*`: types, 10 MB, 5 files, note 2000 characters, statuses `sent | acknowledged | patient_seen`.
- `referralFindings` (the latest submission since the last send), `referralCanReceiveFindings`, `referralFindingsBadge`, `staffAttachments` / `specialistAttachments`.
- `TcReferral.findings` on list reads.

**Storage.** One submission writes:
- **one** `correspondence` event: from, specialist, `secure_page`, actor `system:specialist-page`, the note (may be empty when there are files), from = to;
- 0–5 `tc_referral_attachments` rows with `source='specialist_page'` and `correspondence_event_id` pointing at that event;
- blobs under the new key segment `referral-findings`.

The SQL is in `routes/tc/referralFindingsStore.js`.

**The page (routes/referralPageWebhooks.js, same router)**
- A "Send our findings" section on the verified page: a multiple-file input, a note (`maxlength=2000`) and one button. It requires the verified session **and** the per-session CSRF value.
- The form is shown at sent, acknowledged and patient_seen. Elsewhere it is not shown, and a POST gets `NEUTRAL_PAGE`.
- With the switch OFF, the POST gets `NEUTRAL_PAGE` (through the same `resolve` as every page route).
- Server rules:
  - The type comes from the bytes (R4's sniffer), narrowed to PDF / PNG / JPEG.
  - 10 MB per file; exactly 10 MB passes.
  - 5 per referral in total, counted under the row lock.
  - File names are sanitized.
  - An empty submission (no file, no note) gets a plain "Your findings were not sent" page with the reason and a link back.
  - A note over 2000 characters is refused, never truncated.
- Limits:
  - 3 an hour per session and 10 a day per token, in-process sliding windows (reset on restart, like the express-rate-limit buckets).
  - Failed submissions count.
  - The existing per-client and all-clients limiters still apply.
- Order of writes: the bytes are stored first. Then the event, the rows and the audit row go in **one transaction**. If anything fails, nothing is recorded and every blob this request stored is removed.
- **Audit:**
  - Success: `UPDATE tc_referral.page_findings`, actor `system:specialist-page`, resource id = the referral, `source_ref=findings:<event id>`, prior state = the status.
  - Refusals: `ERROR` / `UNAUTHORIZED` with `source_ref=page_session:<session id>` and a reason slug.
  - No address, token, file name or note text in any of them.
- After success, the page shows "✓ Sent to {Office} on {date}" with the note, the files (name and size) and how many more files can be sent.
- The specialist's own files open through the existing `/p/file` (audit, then serve) as `Content-Disposition: attachment`.
- The page's "Files" list stays the office's files.
- Every specialist-written value is escaped on every surface.
- The POST handler reads no Open Dental. It redirects to `GET /p`, which renders as before.

**Office side**
- The hub card and the referral detail show "Findings received {date}" beside received / scheduled / viewed. The detail derives it from its own history.
- The history and the card line read "From specialist · Secure page", with the note.
- The specialist's files sit in their own group, "From the specialist's office", each tagged "External file", and **download** only:
  - The client saves them through `<a download>` and never `window.open`.
  - The server answers with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`.
  - The view is still fetch → audit → serve.
- They never appear on the sign-off routes, and they never fill the staff cap.
- A submission is a correspondence event, not in `REFERRAL_QUIET_IGNORED_VERBS`, so it clears "No reply 7+ days" (pinned).

---

## Migration 1796300000000_tc_referral_page_findings

**`tc_referral_events`**
- The channel CHECK gains `'secure_page'`.
- The note CHECK is R6.9's rule **or** a `secure_page` row with a note of 2000 characters or fewer (empty allowed).
- New `secure_page` CHECK: such a row is a correspondence row from the specialist, by `system:specialist-page`. It uses `IS NOT DISTINCT FROM` throughout, so a NULL cannot slip through.
- New `UNIQUE (office_id, referral_id, event_id)`, the FK's target.

**`tc_referral_attachments`**
- `source text NOT NULL DEFAULT 'staff'`, with its CHECK.
- `correspondence_event_id uuid`, with a composite FK `(office_id, referral_id, correspondence_event_id)` → events and **no** ON DELETE.
- `(source='specialist_page') = (correspondence_event_id IS NOT NULL)`.
- A specialist file is PDF / PNG / JPEG and is uploaded by `system:specialist-page`.

**Rules followed**
- Additive only.
- CHECK literals inline; no office key named.
- `down()` RAISES while any findings exist, then restores R6.9's CHECKs exactly.

**Grants: none, deliberately.** No table is created. The app role's table-level `SELECT, INSERT, UPDATE, DELETE` on both tables (1791800000000) already covers columns added later. The real-Postgres verifier proves `carein_app` can write and read a submission through the store.

**CI (disclosed).** A new step in `.github/workflows/build-test.yml`, "referral page findings verification", runs `scripts/referral-page-findings-verify-queries.js` after migrate:
- Part A, a rolled-back transaction, 9 checks: the store, the readers, every CHECK, the FK, down's guard and the app role.
- Part B: the real `down()` / `up()`, with the HN-1 part B **nested** while it is down. HN-1's verifier gained a `require.main` guard and `module.exports = { SELF, partB }`.

### Ran / skipped — every CI verify script on two fresh Postgres 16 databases (local Docker, CI's own prep and migrate steps)

| down/up part | develop (newest = 1796200000000) | this branch (newest = 1796300000000) |
| --- | --- | --- |
| 1796300000000 page findings | — | **verified** |
| 1796200000000 hyg note lines | verified | standalone SKIP → **verified nested** in 1796300000000 |
| 1796100000000 requested items | verified (nested in HN-1) | **verified** (nested) |
| 1795900000000 secure page F | verified (nested) | **verified** (nested) |
| 1795800000000 secure page B | verified (nested) | **verified** (nested) |
| ten older parts (AT-0 … RF-1, 1794300000000–1795700000000) | SKIPPED | SKIPPED (unchanged — they already skip on develop) |
| secure page control down/up | verified | verified |

Every verify script exited 0 on both databases. Adding this migration leaves no part that ran on develop unproven.

---

## Tests

- **Backend:** `node --test` → **5,393 tests, 5,390 pass, 0 fail, 3 skipped**. `node --check server.js` OK.
  - New: `routes/tc/tcReferralPageFindings.test.js`, **28 tests**, through the ASSEMBLED public router and the staff routes.
  - New: `test/referralPageFindingsMigration.test.js`, **7 tests**.
  - Coverage:
    - happy path; note-only and files-only; empty; note too long;
    - a PDF named `.png` and a PNG named `.pdf` land as what they are; HTML or GIF bytes are refused;
    - a declared over-ceiling body gets 413 **before the body is sent** (raw `http.request` writes 1 KB of a body that claims to be over 50 MB); 10 MB + 1 is refused and exactly 10 MB passes;
    - the sixth file; six files in one request; the staff and specialist caps are independent;
    - no session, another address's session, the other office's session, missing or wrong CSRF;
    - closed and cancelled are neutral; switch OFF is neutral;
    - 3/hour and 10/day limits (failures count), and the per-client limiter;
    - rollback on a failed audit and on a failed second blob (no row, no blob);
    - staff download carries the three headers, while staff files stay inline;
    - sign-off filters specialist files (not just by status);
    - the badge, Last contact and the quiet chip; staff cannot log `secure_page`;
    - escaping; no PHI in logs or audit rows; security headers on every answer;
    - specialist files are absent from email requests, the letter snapshot and sign-off (plus the transition-table walk);
    - `referralSend.js` / `referralLetterText.js` sha256 pins; the findings code names no Open Dental client;
    - the activity feed label.
  - No Open Dental call is made during any findings POST (the real per-office clients are patched to record calls, and any write throws).
- **Dashboard:** `pnpm run check` (tsc --noEmit) **clean**. `pnpm run test` → **245 files, 3,518 tests passed**, 278 skipped (shot dumps). New: `tests/referral-page-findings.test.tsx` (11 tests); `tests/referral-page-findings-shots.test.tsx` (screenshot dump, skipped unless `TC_SHOTS=1`). The contract-bundle byte compare passes.

### Disclosed edits to existing tests

1. **`backend/routes/tc/tcReferralRequestedItems.test.js`**, test "S: the email send, the letter, and the secure referral page files are byte-untouched…".
   - This was RF-2's own "this slice touches none of them" guard. SP-1b changes `referralPageWebhooks.js` and `referralPageStore.js` on purpose, so those **two** byte pins are retired.
   - The `referralSend.js` and `referralLetterText.js` byte pins stay, as does the "never names the checklist" check on all four files.
   - Both pins also appear in this branch's own test.

No other existing test was edited.

Related non-test changes, for the reviewer:
- `R6.9`'s source pin ("`referralAttachments.js` never mentions correspondence") still holds. `correspondence_event_id` lives only in the findings store and the migration.
- `activityFeed.js` now also exports `mapReferralEvent` (beside the other single-row mappers) for the label test.

---

## Screenshots (fake data: roland 12827 "Test 2, Stedi", invented practices)

- The page, with the form: `docs/screenshots/tc/sp1b-01-form-1280x2700-light.png`
- The "sent" state ("Sent to Roland Family Dental on Oct 22, 2026", note, files, "3 more files can be sent"): `docs/screenshots/tc/sp1b-02-sent-1280x2900-light.png`
- The hub card ("Findings received Nov 30", "Last contact: From specialist · Secure page") and the files with the "From the specialist's office" / "External file" group: `docs/screenshots/tc/sp1b-03-hub-findings-1280x900-light.png`

Reproduce with `new-dashboard/scripts/shoot-tc-page-findings.mjs` (steps in its header).

---

## Threat list (updated for SP-1b)

**A verified specialist** (holds the email link and the code sent to that inbox)

- **Can:**
  - send up to 5 PDF / PNG / JPEG files (10 MB each) and notes to **that referral's** office;
  - submit 3 times an hour per browser and 10 times a day per link;
  - download their own files back.
- **Cannot:**
  - choose the office, referral or recipient: all come from the token row and the session;
  - reach another office, even with the same address (the session is scoped to tenant, office and address);
  - submit after the referral is closed or cancelled;
  - change a status, send an email, or reach Open Dental;
  - get HTML or script rendered anywhere: notes and names are escaped, names are sanitized;
  - exceed the cap or the limits;
  - delete or edit what they sent: events are append-only, and the route has no update or delete.

**A forwarded-link holder** (has the link, not the inbox)

- **Can:** see the masked address and ask for a code. The code goes only to the original inbox.
- **Cannot:** submit anything without a verified session. A POST without one is redirected to the code page before the body is read, and nothing is stored.
- **Cannot** use a session from another address: it does not open this token.
- Cross-site POSTs carry no cookie (`SameSite=Lax`) and no CSRF value.

**A malicious file**

- **Files are NOT virus-scanned.** Nothing in this change inspects content beyond the magic bytes.
- **What limits the damage:**
  - Only PDF, PNG and JPEG signatures are accepted. HTML, SVG, scripts, Office documents and archives are refused by the bytes, whatever the name or declared type.
  - The served `Content-Type` comes from our key, never from the client.
  - To staff, a specialist file is **only ever a download**: `Content-Disposition: attachment`, `nosniff` and `CSP: sandbox` from the server, and an `<a download>` from the client (never `window.open`, never an iframe).
  - It is never attached to any email, never in the letter or its snapshot, never on the sign-off or a patient-facing surface. The app never renders it.
- **Residual risk:** a booby-trapped PDF or image targets the **viewer application** on the staff computer that opens it after download. The same is true of any emailed attachment today. Endpoint antivirus on office PCs is the control there. A server-side scanner (for example Defender for Storage on the container) is a possible follow-up and is **not** in this PR.
- **Storage abuse** is bounded by 5 files × 10 MB per referral and the rate limits.

---

## Staging test plan (roland, PatNum 12827 "Test 2, Stedi"; a test specialist entry whose inbox the tester controls)

1. Turn on `tc_referral_secure_page_enabled` for roland on staging. Create a referral for 12827 to the test specialist, approve it, and send it by email.
2. From the test inbox, open the link, request the code and verify. Confirm "Send our findings" is shown. Send one PDF, one PNG and a short note. Expect "Sent to {Office} on {today}" with both files, and **no email** in the inbox.
3. Rename a `.txt` or `.html` file to `.pdf` and send it: expect "Only PDF, PNG or JPEG…" and nothing new on the referral. Send three more real files: expect the cap message ("can take 3 more" / "already has the 5 files").
4. In the dashboard hub: expect "Findings received {date}", "Last contact: From specialist · Secure page", and the "From the specialist's office" group with "External file" tags. Click a file: it **downloads** and does not open in a tab. The status is unchanged, and no chart note or commlog was written to 12827.
5. Move the referral to closed (patient seen → close), reload the secure page: no form. Re-post the form from browser history: expect the neutral page.
6. Audit check (read-only): the `tc_referral.page_findings` rows carry the referral id, `findings:<event id>` / `page_session:<id>` and the page actor, with no address, file name or note. Turn the switch OFF and confirm a POST answers the neutral page.

---

## Guardrails checklist

- Zero Open Dental reads or writes added: pinned at runtime (no client call during the POST) and in the source (the handler and store name no Open Dental module).
- Office, referral and recipient come only from the token row and the session. roland and valley never cross (test G). DefNums untouched.
- `referralSend.js` and `referralLetterText.js` are byte-untouched, sha256-pinned in two tests. The switch-OFF golden email test (`tcReferralSecurePageOff.test.js`) passes unedited. Code-email and referral-email content is unchanged.
- Dark when switched off. No PHI, token, code, address, file name or note in logs or audit rows. Security headers unchanged on every page response.
- No AI. No `.env` read or modified; no new secrets.
- No `normalizeCall` / call-store change. No file deleted. TypeScript strict, no `any`, no `SELECT *`.
