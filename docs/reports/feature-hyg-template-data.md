# TE-1: hygiene note templates as versioned data per office

Branch `feature/hyg-template-data` off `origin/develop` b415eb1, which contains 14e10ce, #377, #378 and #382.
RED lane. No editor screen in this slice.

## Status: BLOCKED on one existing test (not edited)

`backend/routes/hyg/hygNoOdWrites.test.js:367` fails, in the test
"exactly ONE file registers non-GET hyg routes, and it is the named one". The allow-list is at line 390:

```js
const ALLOWED = ['visit.js', 'voice.js', 'noteLines.js'];
```

**Why the premise changed.** The brief requires `POST /api/hyg/note-templates/...`. That makes
`routes/hyg/noteTemplates.js` a fourth file that registers hyg mutations. This test exists to
make adding a new writer a deliberate act.

- HN-1 did exactly this when it added `noteLines.js`. It edited the list and added a companion
  test pinning that file to its one route and to no store or Open Dental reach.
- Per the brief, I did not edit the test. Nothing has been pushed and no PR is open.

**The change I'd make, if approved:**
- Add `'noteTemplates.js'` to `ALLOWED`, with a comment in the HN-1 style.
- Add a companion test pinning `noteTemplates.js` to:
  - exactly its five verbs: `get '/'`, `get '/:visitType/versions'` and the four `post`s;
  - naming no Open Dental client, `getOdOffice`, `resolveHygOd`, `odWriter`, `apiWriteRaw`,
    visit store or sender.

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

- `origin/develop` is still b415eb1 at the time of writing.
- Newest tenant migration there: `1796600000000_hyg_checkout_messages`. Newest control migration: `1790000000000_tc_nurture_send_control`.
- **TE-1 is tenant `1796700000000`. No control migration.**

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

Backend, `routes/hyg/hygNoteTemplates.test.js` (27, including two for the review fixes):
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

**No existing test was edited.** The goldens (#378 matrix, `autonoteParity`) pass unchanged.

## Suite counts

**Backend:** `node --check server.js` passes. `node --test` ran 5523 tests: 5517 pass, 3 skipped, 3 fail.
- `hygNoOdWrites.test.js:367` is the allow-list test above. It is the one real failure.
- `routes/platform.test.js` and `routes/sendToTc.test.js` are the known Node-22 "deserialize cloned data" crash. In isolation they pass 31/31 and 18/18.

**Dashboard:** `pnpm run check` is clean. `pnpm run test`: 255 files and 3701 tests pass, 283 skipped.

**Review.** One fresh-context reviewer round found no critical or high issues. I fixed these:
- **Visit page office switch.** The page could show the previous office's template until the new read finished. The map is now cleared when the office changes, and re-read when the server reports `note_template` stale.
- **Missing template read.** A slip that gained a visit type after the template read was composed as shipped. The composer now refuses when no template was loaded for a typed slip (fail closed).
- **Non-audit errors after a save.** Any audit failure after a write now answers `SAVED_AUDIT_FAILED`, not a generic 500 that invites a retry and a second version. This covers both templates and the grant.
- **Grant panel staleness.** The grant panel now re-reads when the person's role or status changes.

Not changed: on a write, a bad visit type answers 400 before the permission check. GET already lists the visit types to any reader, so the order reveals nothing.

## Not done / notes

- **The allow-list test above.** It needs your ruling before push.
- **`services/setupStatus.js` P8** still reads the shipped `DRAFT_VISIT_TYPES`. It does not yet treat an office's saved template as "no longer draft". This is a follow-up.
- **`NOTE_TEMPLATE_NOT_OD_SAFE` is defence in depth.** The schema's plain-ASCII rule rejects curly quotes and long dashes first (as 400 `INVALID_BODY`, naming the line). The sanitizer check stays in case the two ever diverge.
- **No editor screen**, by design. The API is complete for TE-2.
