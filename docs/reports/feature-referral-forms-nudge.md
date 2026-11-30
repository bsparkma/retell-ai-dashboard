# feature/referral-forms-nudge — report

Branch `feature/referral-forms-nudge`, cut from `origin/develop` at 9c448e2 (#362), worktree
`C:\Users\beau\carein-wt\feature-referral-forms-nudge`. Lane RED. **Not merged.**

Three referral additions inside TC. No emails, no texts, no Open Dental calls.

## Step 0 — inventory

**a) Is there already a hand "mark sent"?** Yes, from R6, and #346 put it in the "Move to…" menu.

- Route: `POST /api/tc/referrals/:id/mark-sent` (`backend/routes/tc/referrals.js`, the `MARKS` table). It moves a referral approved → sent through `transitions.applyVerb` with verb `mark_sent`.
- UI: `new-dashboard/client/src/features/tc/referrals/MoveMenu.tsx`. It appears on the hub panel and on each hub card (`TcReferralsHub.tsx`, `runHubMove`).

I did not rebuild it. RF-1b adds a field to that route and that menu.

**b) Where do R4 attachments live?**

- Blob: `services/tc/referralAttachmentStore.js`. The container is private, `TC_REFERRAL_BLOB_CONTAINER` (default `tc-referrals`) on `TC_BLOB_ACCOUNT_URL`. It uses managed identity and has no SAS.
- Upload: `uploadHandler` in `routes/tc/referralAttachments.js`. It uses multer in memory only, sniffs the magic bytes, caps size at 10 MB, sanitizes the filename, writes the blob first, then writes the row and the audit entry in one transaction.
- Serving: `viewHandler`, which fetches, then audits, then serves with `Content-Type` from our own key, `nosniff`, and `private, no-store`.
- Audit on view: an audit row is written on every view, and a failed audit refuses the view.

RF-1 reuses all of this. Nothing blocked.

**c) Newest tenant migration on develop:** 1795600000000 (`tc_messages_scheduled`). Mine is **1795700000000**. I re-checked at push: develop is still at 9c448e2, 1795600000000 is still its newest, and no open PR carries a tenant migration.

## What shipped

### RF-1 — the specialist's own referral form

- **New table `tc_referral_directory_forms`** (migration 1795700000000):
  - Each upload is a new **version** (`UNIQUE (office_id, entry_id, version)`), and the current form is the highest version.
  - The app role has **SELECT and INSERT only**, so a replaced form is kept: the database grant enforces "never deleted, never rewritten", not just the code.
  - An FK to `tc_referral_directory(office_id, entry_id)` means a form cannot point at another office's specialist.
  - CHECKs are written inline: PDF/PNG/JPEG only, 1 byte to 10 MB, the MT-2b2 office format check, a version of at least 1, and a filename of 1–150 characters.
- **Routes:**
  - TC: `POST` and `GET /api/tc/referrals/directory/:id/form`.
  - Hygiene: `GET /api/hyg/visit/:aptNum/referral-directory/:entryId/form`.
  - Both TC and hygiene directory reads now carry the current form as `form`, and only when one is on file.
  - These routes sit behind the existing referrals gate and the per-office `tc_referrals_enabled` switch.
- **Storage:** R4's container, under a separate key segment `referral-form`.
- **Audit:** the first upload writes `CREATE`, a replacement writes `UPDATE` with `prior_state version_<n>`, and every view writes `READ`. Resource type is `tc_referral_directory_form` and every row carries the office.
- **UI:**
  - Settings → Referrals → specialist directory has a new "Referral form" column with Upload, or View plus Replace.
  - On every drafting surface (TC case, checkout sidebar/workup, call detail, hygiene visit), when the picked specialist has a form, a **"View <practice>'s referral form"** link appears. It opens a **side panel** (Sheet) with the PDF in an iframe or the image inline. No new tab, no nav item.

### RF-1b — "sent another way"

- **New nullable column `tc_referral_events.sent_method`.** Allowed values are `their_website | fax | phone | hand_delivered | other`, and only on a `mark_sent` row. The CHECK is **NULL-safe**: a method on a row with a NULL verb is refused, which closes the #359-style hole.
- **Mark-sent body is now `{ method?, how? }`** and strict:
  - A choice alone, a note alone, or both is accepted. Sending neither is still refused, as before.
  - The history note keeps its old shape when no method is given (`Sent outside the app: <how>`).
  - With a method, the note reads `Sent outside the app (Fax): <how>` or `Sent outside the app (Fax)`.
- **Shared vocab.** `TC_REFERRAL_SENT_METHODS` (zod enum) and `TC_REFERRAL_SENT_METHOD_LABELS` (a `Record`, so a missing label is a compile error) are pinned equal to the CHECK by the migration test. I checked every other reader:
  - **Funnel `A → B` parser:** it reads case stage changes, not referral events, so it is untouched.
  - **Activity feed (`activityFeed.js` `mapReferralEvent`) and `ActivityTimeline`:** they render the note, which already names the method.
  - **ReferralTimeline:** keyed by verb. There is no new verb, so it is untouched.
  - **Verb and status CHECKs:** untouched.
- **Tracking and follow-up** treat it exactly like an emailed referral: same verb, same status, and the quiet rule counts `send` and `mark_sent` alike.

### RF-1c — the quiet-referral nudge (derived on read)

- **Rule:** `referralQuiet` in `shared/tc/referrals.ts`. A referral is quiet when its status is `sent` and **7 or more whole days** have passed since the later of:
  - when it entered `sent`, or
  - the newest event since then.
- **These events do not count as a reply:**
  - the patient email that is written with a send (`patient_email_*`);
  - our own `chart_note_written`.
- **These clear it:** any other event (a logged correspondence, the patient scheduled from a link) or any later status. If it then sits silent for another 7 days, it is quiet again.
- **Where it shows:**
  - a "No reply 7+ days" chip on hub cards and on the case/checkout referral list;
  - `GET /api/tc/referrals/waiting`, which is office-scoped, quietest first, audited as a list read, and refuses any filter;
  - the new "Referrals waiting on the specialist" bucket at the top of Follow-Ups. It fans out across the user's offices in scope and draws nothing when nothing is waiting or referrals is off.
- **No job, no table, nothing sent.**

## Guardrails — how each one is met

- **Zero Open Dental.** Tests `Z`/`F1`/`S1`/`Q1` replace `odOffices.getOdOffice` with a recorder that throws, and record every outbound `fetch` that isn't loopback. Both lists stay empty. The hygiene test `H1` asserts the fake OD client saw no calls.
- **Office and PatNum are server-derived.** The office comes from `requireOffice` or the hygiene office, and appears in every WHERE. A body naming an office is refused 400 (strict schema). Test `F5` checks valley ↔ roland isolation for upload, view and list, and `Q2` checks it for `/waiting`. CommType DefNums are untouched.
- **Dark.** Everything is behind `tc_referrals_enabled` (tests `F7` and `H4`).
- **Migration:**
  - Additive. CHECK literals are inline, and none names roland or valley (asserted).
  - The `carein_app` GRANT is in the same migration.
  - `down()` refuses while any form is on file.
- **Real schema.** Real-Postgres proof is `backend/scripts/referral-forms-nudge-verify-queries.js`, added to `build-test.yml` after the other verifiers. It runs the real stores' SQL with real CHECK, FK, UNIQUE, grant and NULL-hole refusals, plus the quiet rule over the real events table. It then runs the real `down()` (refused while a form exists, then a clean drop) and `up()`.
- **No `SELECT *`. TS strict, no `any`.**
- **No PHI.** Fixtures are 12827 "Test 2, Stedi" (roland) and 7115 "Stedi TestValley" (valley). Practice names are invented and the blank form is drawn.
- **Untouched:** `normalizeCall` and the call store. No files deleted. **No existing test was edited.**

## Decisions to look at

1. **"Optional choice + optional note" kept the old rule that you must say *something*.** Before, `how` was required. Now either the method or the note is enough, but sending neither is still a 400. In the UI, the note shows "*" only while no method is picked.
2. **A specialist with a form on file can't be deleted from the directory** (409 `DIRECTORY_ENTRY_HAS_FORM`, "mark inactive instead"). The alternatives were to cascade-delete the forms or orphan them, and both break "never deleted".
3. **What counts as "a reply" for the nudge.** The patient email and our own chart note are ignored. Everything else clears the chip, and the clock restarts from that event.
4. **The call-detail referral form also shows the link.** It's the same dialog, reading through TC's route. The sign-off (doctor) directory does not carry forms.
5. **A side effect for the next migration:** `tc-nurture-approve-verify` now prints "down/up SKIPPED" because 1795700000000 is the newest migration. That is the normal hand-off; this migration's own verifier runs the down/up.

## Results

| Check | Result |
|---|---|
| Migration number | `1795700000000_tc_referral_forms_nudge.js`, above develop's 1795600000000 (re-checked at push) |
| `pnpm run check` (tsc --noEmit) | clean, 0 errors |
| `pnpm run test` | 238 files passed, 44 skipped. **3,456 tests passed**, 271 skipped, 0 failed. The 20 tests in `tests/referral-forms-nudge.test.tsx` are new; the 5 screenshot dumps are skipped without `TC_SHOTS=1`. |
| `node --check server.js` | ok |
| backend `node scripts/shard-runner.mjs` | 4 shards, **5,272 tests: 5,269 pass, 0 fail, 3 skipped**. New: 13 TC route, 3 hygiene route, 9 migration. |
| Real Postgres 16 (local, CI's setup) | migrate up ok. `referral-forms-nudge-verify-queries.js`: 8 part-A checks, down/up **verified**. All 15 other CI verifiers and `smoke-spine` (16/16) pass on the same DB. |
| Contract bundle | regenerated with the pinned esbuild; `tc-contract-bundle` passes |

## Screenshots (fake data; light and dark each)

`docs/screenshots/tc/`:

- `tcrefforms-01-dialog-form-link-1280x1000-{light,dark}.png`: New referral with River Endodontics picked; the "View River Endodontics's referral form" link sits under the picker.
- `tcrefforms-02-form-panel-1280x1000-{light,dark}.png`: the side panel open over the form, showing the drawn blank form, version 2.
- `tcrefforms-03-mark-sent-method-1280x600-{light,dark}.png`: Move to… → Mark sent, with "How was it sent?" set to Fax and the note optional.
- `tcrefforms-04-followups-bucket-1280x600-{light,dark}.png`: Follow-ups → "Referrals waiting on the specialist", with two offices, the chip, and office badges.
- `tcrefforms-05-settings-forms-1280x1500-{light,dark}.png`: the specialist directory's Referral form column (View / Replace / Upload).

To regenerate: `pnpm exec vite build && TC_SHOTS=1 pnpm exec vitest run tests/referral-forms-nudge-shots.test.tsx && node scripts/shoot-tc-referral-forms.mjs` (from `new-dashboard/`).

## Staging test plan (roland, Test 2, Stedi = 12827)

1. **Upload, replace, view.** In Settings → Referrals (roland, referrals on), on one specialist: Upload a blank PDF, then Replace it with a PNG. The toast says "version 2; the old one is kept". View opens the PNG in a side panel. Expect `audit_log` rows `tc_referral_directory_form` CREATE, then UPDATE with `prior_state version_1`, then READ, all with office `roland`.
2. **Form link on a case.** On 12827's case, New referral, pick that specialist. The "View … referral form" link opens the same panel. Pick a specialist with no form and the link is gone.
3. **Mark sent with a method.** In the Referrals hub, on an approved referral for 12827: Move to… → Mark sent, choose **Fax**, leave the note blank, and submit. The history reads "Sent outside the app (Fax)". With neither a method nor a note, the button stays disabled.
4. **Quiet bucket.** On Follow-ups, the "Referrals waiting on the specialist" bucket lists roland's referrals sent 7+ days ago with nothing back (if none exist on staging, it is correctly absent). Log a correspondence on one; on refresh it leaves the bucket and loses its chip.
5. **Dark switch.** Switch `tc_referrals_enabled` off for roland. The form routes and `/waiting` answer 403 `REFERRALS_DISABLED`, the bucket is gone, and the Settings section is hidden. Switch it back on.
6. **No Open Dental.** Across steps 1–5, the container logs show no Open Dental request from these routes, and the valley office's directory lists none of roland's forms.

## Housekeeping

The shared clone has a stale, 0-byte `.git/packed-refs.lock` dated **2026-11-19**, and no git process is running. Every commit and branch update succeeded anyway; git only warns when it tries to rewrite packed refs. I left it in place. Deleting it is safe once you confirm nothing else is using that clone.
