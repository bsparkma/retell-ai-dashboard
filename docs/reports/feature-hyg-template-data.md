# TE-1: hygiene note templates as versioned data per office

Branch `feature/hyg-template-data` off `origin/develop` b415eb1, which contains 14e10ce, #377, #378 and #382.
RED lane. No editor screen in this slice.

## Status: pushed, PR open to develop (not merged, no auto-merge)

## The one existing-test edit (approved by the PM ruling)

`backend/routes/hyg/hygNoOdWrites.test.js:367` failed, in the test
"exactly ONE file registers non-GET hyg routes, and it is the named one". The brief requires
`POST /api/hyg/note-templates/...`, which makes `routes/hyg/noteTemplates.js` a fourth file that
registers hyg mutations. The PM approved one array entry and nothing else. The edit, at line 390:

```js
// old
const ALLOWED = ['visit.js', 'voice.js', 'noteLines.js'];
// new
const ALLOWED = ['visit.js', 'voice.js', 'noteLines.js', 'noteTemplates.js'];
```

No comment, message or other line of that file changed. **No other existing test was edited.**

**The companion test** is a new file, `backend/routes/hyg/hygNoteTemplatesReach.test.js` (4 tests),
following the HN-1 pattern for `noteLines.js`:
- **Routes:** exactly six, by verb and path: `get '/'`, `get '/:visitType/versions'`,
  `post '/:visitType'`, `post '/:visitType/restore'`, `post '/:visitType/reset'`,
  `post '/:visitType/copy'` (two GET, four POST).
- **Requires:** the exact direct list (express, the contract bundle, `platform/tenantDb`,
  `platform/audit`, `platform/officeGate`, `utils/sanitizeForOd`, `./helpers`,
  `services/hyg/noteTemplateStore`, `services/hyg/noteTemplateEditors`). From `./helpers` it takes
  only `actorEmail`; that file also exports `resolveHygOd`, the OD handle, and taking it fails the pin.
- **No reach:** the route and the two feature modules it owns name no Open Dental client or office
  handle (`odOffices`, `getOdOffice`, `assertOfficeMatch`, `resolveHygOd`, `openDental`, the raw OD
  transport), no visit store or other hyg store, no composer, no `sendVisit`, `perioSend`,
  `tcHandoffClient` or other sender, and no messaging module (`services/messaging`, ACS, Twilio,
  `sendMessage`/`sendEmail`/`sendSms`). The two owned modules' own requires are pinned too: the
  store requires only the contract bundle, the editors module only `config/permissions`.
- **Not vacuous:** planted violations of each kind fail it: a seventh route, a PUT in place of a
  POST, a new require, a wider helpers import, `odOffices`, `getOdOffice`, `visitStore`, `sendVisit`,
  `services/messaging` and the raw write transport. Prose in a comment does not trip it. I also
  appended a real `require('../../config/odOffices')` to `noteTemplates.js` and ran it: two tests
  failed. The file was then restored.
- **The limit, stated plainly:** shared platform modules (`tenantDb`, `audit`, `officeGate`) are
  pinned by the exact require list, not scanned transitively. `tenantDb` loads the office registry,
  which loads `config/odOffices`, for every tenant route in the app. A transitive scan would flag
  that infrastructure rather than this feature.

## Step 0: inventory (read-only)

**a) Readers of `NOTE_TEMPLATES` and its helpers**

Server:
- `routes/hyg/visit.js` `signatureFor` reads `controlsFor`.
- `services/hyg/stagedWriteComposer.js` reads `renderVisitNote`. It also appends `additionalNotesLines` itself for the generic note.
- `services/setupStatus.js` reads `DRAFT_VISIT_TYPES` for setup item P8. Unchanged; see "Not done".
- `services/hyg/noteLineStore.js`.
- `scripts/hyg-note-line-placement-verify-queries.js`.

Server tests:
- `autonoteParity`, `feedbackRound1`, `hygSrpMultiQuad`, `hygNoteLines`, `hygNoteLinePlacement`.
  `hygNoteLinePlacement` passes a helper to `.filter`, which passes the index as a second argument.
- `hygAdditionalNotes` (the #378 golden matrix), `paDetailsAddendum`, `setupStatus`.

Client:
- `VisitNoteFields.tsx` reads `controlsFor`, `controlLabel`, `hasPerioChartLine` and `DRAFT_VISIT_TYPES`.
- `HygVisit.tsx`.
- `AdminHygNoteWording.tsx` reads `renderVisitNote` and `noteLinePlacementFallsBack`.
- Client tests: `hyg-feedback-round-1`, `hyg-checkout-v2`, `hyg-srp-multiquad-chips`.

#378 Additional notes:
- `renderVisitNote` appends `additionalNotesLines(...)` after the template and office lines.
  The composer does the same for the generic (no visit type) note.
- Which digests cover the staged note:
  - `existingTxDigest`, `medicalHistoryDigest` and `additionalNotesDigest`;
  - compared by `existingTxStale.staleReason`, which both the tray and `sendVisit.checkStagedCurrent` use;
  - TE-1 adds `noteTemplateRef` beside them.

**b) The per-user attribute pattern (#304 signature).**
- The signature is stored in the TENANT table `hyg_staff`, keyed by the app_user email.
- It is served on both doors (`/api/users/:email/signature` and `/api/platform/practices/:tenantId/users/:email/signature`) by one service (`services/userSignature.js`).
- **The grant fits the same shape in a tenant table, so no control-DB migration is needed and I did not stop.**

**c) The HN-1 OD-safe text check.**
- `sanitizeForOd(text) === text` (`utils/sanitizeForOd.js`), plus the contract's `noteLineTextProblem`.
- I reused both:
  - `noteLineTextProblem`'s one-line/ASCII core is now the exported `plainOneLineProblem`, with unchanged behaviour. The template schema uses it.
  - The save route runs `sanitizeForOd` over every wording field.

**d) Newest migrations at push time.** See "Migration number" below.

## Design choices

**The grant.**
- Storage: tenant table `hyg_note_template_editors (email PK, granted, updated_at, updated_by)`, written only from the Users page.
- Who may edit (`services/hyg/noteTemplateEditors.js` `canEditTemplates`):
  - anyone holding `admin.all`, i.e. a practice admin, a super_admin, or the machine token;
  - OR a user with an active role that holds `hyg.write` and has a granted row.
- A disabled account resolves to no role in `tenantContext`, so its grant is ignored. The `/api/hyg` mount's `hyg.write` gate refuses it before the handler runs.
- **No new role-map entry.** The gate is named `hyg.template_edit` (the 403 body says so), but I did not add it to `config/permissions.js`. Two reasons:
  1. `config/permissions.test.js:86` pins that `office` holds every action except a fixed list. Adding the entry would have meant editing that test.
  2. The map's role lists would claim "admin only" when the real answer depends on a per-user row.
- No lead-hygienist role was added.
- Only an admin can change the grant, because both doors are admin-only at their mounts: `/api/users` is behind `admin.all`, and `/api/platform` is super_admin only.
- **Server-side on every write.** All four POSTs go through one `write()` wrapper in `routes/hyg/noteTemplates.js`. It calls `editors.canEditTemplates(req, pool)` before the body is parsed, and answers `403 FORBIDDEN { action: 'hyg.template_edit' }`. The two GETs only read; GET reports `canEdit` for the UI.

**Every place the name `hyg.template_edit` appears** (`git grep`, excluding this report):
- `backend/routes/hyg/noteTemplates.js:25` and `:28`, in the header comment;
- `backend/routes/hyg/noteTemplates.js:112`, the `action` in the 403 body (`forbid`);
- `backend/services/hyg/noteTemplateEditors.js:14`, in the header comment;
- `backend/routes/hyg/hygNoteTemplates.test.js:406`, which asserts the 403 body's `action`.

It is in neither `config/permissions.js` nor the client's `lib/permissions.ts`.

**Gate coverage** (`hygNoteTemplates.test.js`):
- no grant = 403 on all four writes, and a revoked grant is the same; nothing stored or audited;
- with the grant = all four writes allowed;
- admin and super admin = allowed without a grant;
- a disabled user holding the grant = 403, and nothing is stored;
- only an admin can change the grant: a new test drives `PUT /api/users/:email/template-edit`, mounted as `server.js` mounts it. As hygiene (holding the grant, for another user and for themself), office and doctor, each call gets `403 { action: 'admin.all' }`, no grant changes and nothing is audited. As admin it is 200. A source pin also covers both doors' mounts.
- `PUT` on an admin answers `409 ADMIN_ALWAYS_EDITS`. Granting to a disabled account answers `409 USER_DISABLED`. Revoking from one is allowed.

**Versions.**
- Every save, restore, reset and copy inserts the next version. The race guard is a single statement:
  `INSERT … SELECT COALESCE(MAX(version),0)+1 … ON CONFLICT (office_id, visit_type, version) DO NOTHING RETURNING version`.
  - On a lost race it retries, up to 5 times.
  - Then it reads the row back. If that fails, the answer is `SAVE_NOT_CONFIRMED`.
- A reset stores NULL lines, so the effective template is shipped again.
- A restore of a reset version is refused (`VERSION_IS_RESET`); Reset is the way back to shipped.
- Copying the shipped template is refused (`NOTHING_TO_COPY`).

**Fail closed.**
- A stored row that fails the schema or `templateProblems` makes `effectiveTemplate` answer `ok:false` with reasons, never the shipped lines.
- Staging that visit type's note answers `422 NOTE_TEMPLATE_INVALID`.
- Its ref (`<vt>:invalid`) never equals a stored ref, so a note staged earlier reads out of date and its send is refused.

**Preview fingerprint.**
- The staged note payload gains an optional `noteTemplateRef` (`<vt>:v<N>`). It is absent for the shipped template.
- `staleReason` gains `note_template`. It is compared only when the caller passes the current ref; both callers do.
- `PREVIEW_CHANGED` fires on a save, restore, reset or copy between preview and send.
- Notes staged before TE-1 carry no ref, so they stay current while the office has no saved version.

**Audit.**
- One row per write, action `CREATE`. The `audit_log.action` CHECK admits no new verb, and none was added.
- `resource_type 'hyg_note_template'`, `resource_id '<office>:<vt>:v<N>'`.
- `office` is the target office. `origin_office` is the source office, on a copy.
- `prior_state` follows the grammar `'<shipped|vN|invalid_vN>:<save|reset|copy|restore_vN>'`.
- The grant writes `hyg_template_editor`, with `prior_state '<none|granted|not_granted>:<...>'`.
- No wording ever goes into the audit. A failed audit after a write answers `500 SAVED_AUDIT_FAILED`.

**Client.**
- Effective templates load through `loadNoteTemplateMap`. A failed read returns null.
- On null, the form and the wording sample show the shipped template **for display only**. The server always composes from the real template and refuses an unusable one.
- An unusable template shows a named `role=alert` on the visit form.
- "(draft)" follows `isDraft` on the effective payload.
- The Users page gets a collapsed "Note templates" toggle per row, holding one checkbox "Can edit hygiene note templates":
  - admin: on and locked;
  - disabled account: cannot be turned on;
  - the server's refusal is shown inline.
- **Zero new Open Dental calls.** Office and user are always server-derived. DefNums 486/451 are untouched.

## Migration number (push-time check)

- Before push, `git fetch` showed develop had moved from b415eb1 to 6b2fe95 (#387, CO-9 live Checkout signal).
- I merged `origin/develop` into the branch (no rebase). It merged cleanly; `routes/hyg/visit.js` was the only file both sides touched, and it auto-merged.
- #387 adds no migration. Newest tenant migration on develop is still `1796600000000_hyg_checkout_messages`; newest control migration is still `1790000000000_tc_nurture_send_control`.
- **TE-1 is tenant `1796700000000`, still above develop's newest. No control migration.**

## Readers grep

Readers of the permission map (`PERMISSIONS` / `holdsPermission` / `roleHasPermission` / `permissionsForRole`), backend, non-test:
- `config/permissions.js`
- `routes/auth.js`
- `routes/rcm/{claims,posting,remittances}.js`
- `routes/tc/{checkout,emailIdentity,emailLibrary,notifications,providers,referrals}.js`
- `routes/unifiedCalls.js`
- `services/setupStatus.js`
- new in TE-1: `services/hyg/noteTemplateEditors.js` and `services/userTemplateEdit.js`

Client readers of the permission list:
- `lib/permissions.ts`, `lib/auth.ts`, `App.tsx`, `DashboardLayout.tsx`, the admin cards and `settingsHub.ts`.

**The map and the client list are unchanged.**

Audit verbs: the `audit_log.action` CHECK (`READ`/`CREATE`/`UPDATE`/`DELETE`) is unchanged. No registry of resource types exists.

## Tests added

Backend, `routes/hyg/hygNoteTemplatesReach.test.js` (4): the companion pin described at the top.

Backend, `routes/hyg/hygNoteTemplates.test.js` (28: two for the review fixes, one for the Users door):
- **Byte-identical:**
  - the shipped lines passed explicitly reproduce #378's golden hashes for every render case and placement;
  - with Additional notes absent, empty or filled, the output is identical with and without the template input;
  - the composer reproduces the compose goldens and stages no ref;
  - the helpers are identical, including when passed as `.filter` callbacks.
- **A saved template:** it renders its own wording, order and blanks, and the helpers list its controls. Office lines land per placement and Additional notes prints last.
- **`templateProblems`:** every code. Schema limits: strict, 80 lines, 500 characters, ASCII.
- **Routes:**
  - save, restore, copy and reset each make a new version;
  - versions and audit carry no wording;
  - zero Open Dental calls;
  - append-only.
- **Permissions:**
  - a hygienist without the grant gets 403 on every write;
  - a revoked grant also gets 403;
  - with the grant, the write is allowed;
  - a disabled user with a grant gets 403;
  - admin and super admin are allowed.
- **Refusals:**
  - an office or user in the body is refused 400 `INVALID_BODY`;
  - a retired or unknown visit type is refused 400;
  - not OD-safe, invalid, bad version and nothing to copy are each refused by name;
  - a failed audit answers `SAVED_AUDIT_FAILED`.
- **Fail closed:** a corrupt row refuses staging with no fallback.
- **The visit's office:** the template is applied for the visit's own office only; roland's template never reaches valley.
- **PREVIEW_CHANGED:** on a save between preview and send, and on a reset.
- **`staleReason`:** the truth table.
- **Race:** the store retries to N+1.
- **Grant service:**
  - slugs, admin 409, disabled 409, `USER_NOT_FOUND`, strict body, a failed audit;
  - both doors admin-gated.

Real Postgres, `scripts/hyg-note-templates-verify-queries.js`, plus a `build-test.yml` step after HM-1:
- **Part A:**
  - the store end to end and fail-closed;
  - every CHECK both ways, with accepted twins;
  - UNIQUE, and the write-once trigger even as owner;
  - `carein_app`: INSERT and SELECT work, UPDATE, DELETE and TRUNCATE get 42501, grant DELETE and email UPDATE get 42501;
  - DOWN_GUARD raises.
- **Part R:** two committed connections give versions 1 and 2; the second connection is proven to wait on the lock.
- **Part B:** the real down() and up(), with HM-1's part B nested, and through it the whole existing chain.
- Run locally against a throwaway `postgres:16` set up as CI does:
  **9 checks; race verified; down/up verified; all eight nested parts verified.** `smoke-spine` 16/16.

Dashboard, `tests/hyg-note-templates.test.tsx` (10):
- With no templates, the form is identical, including with a shipped-only map.
- A saved template's controls and labels show; "(draft)" follows the office.
- An unusable template shows an alert.
- The checkbox: grant sends `{granted}` only, admin is locked, a disabled account is locked, a refusal is shown inline, and a door without the grant functions shows no toggle.
- The contract accepts `note_template`.

**One existing test was edited:** the single approved `ALLOWED` entry above. The goldens (#378 matrix, `autonoteParity`) pass unchanged.

## Suite counts

After the ruling's changes and the merge of develop 6b2fe95:

**Backend:** `node --check server.js` passes. `node --test` ran 5572 tests: 5568 pass, 3 skipped, 1 fail.
- The one failure is `routes/platform.test.js`, the known Node-22 "Unable to deserialize cloned data" runner crash. In isolation it passes 31/31.
- `hygNoOdWrites.test.js` now passes, all 21 tests, with the one approved entry.

**Dashboard:** `pnpm run check` is clean. `pnpm run test`: 256 files and 3712 tests pass, 283 skipped (develop's CO-9 tests included).

**Review.** One fresh-context reviewer round found no critical or high issues. I fixed these:
- **Visit page office switch.** The page could show the previous office's template until the new read finished. The map is now cleared when the office changes, and re-read when the server reports `note_template` stale.
- **Missing template read.** A slip that gained a visit type after the template read was composed as shipped. The composer now refuses when no template was loaded for a typed slip (fail closed).
- **Non-audit errors after a save.** Any audit failure after a write now answers `SAVED_AUDIT_FAILED`, not a generic 500 that invites a retry and a second version. This covers both templates and the grant.
- **Grant panel staleness.** The grant panel now re-reads when the person's role or status changes.

Not changed: on a write, a bad visit type answers 400 before the permission check. GET already lists the visit types to any reader, so the order reveals nothing.

## Not done / notes

- **Follow-up (accepted by the PM): `services/setupStatus.js` P8** still reads the shipped `DRAFT_VISIT_TYPES`. It does not yet treat an office's saved template as "no longer draft".
- **`NOTE_TEMPLATE_NOT_OD_SAFE` is defence in depth (kept, per the ruling).** The schema's plain-ASCII rule rejects curly quotes and long dashes first (as 400 `INVALID_BODY`, naming the line). The sanitizer check stays in case the two ever diverge.
- **No editor screen**, by design. The API is complete for TE-2.
