# TC Module — Schema & Contract (Slice 1)

The `tc_*` tenant-database schema and the strict shared contract for the
Treatment Coordinator module (port of the standalone TC-app / DentaFlow).
Migration: `backend/migrations-tenant/1785373200000_tc_schema.js`.
Contract: `new-dashboard/shared/tc/{contract,emailBlocks,legacy,rows}.ts`.

This slice is SCHEMA + CONTRACT ONLY. No routes (Slice 3), no importer
(Slice 2), no Blob storage (later slice).

## Design decisions (PM review targets)

### 1. Money = integer cents, everywhere
Every money column is `*_cents bigint`; every contract field is `*Cents`
(non-negative integer). The legacy app mixed float dollars. Conversion rule at
import: `Math.round(dollars * 100)`; non-finite and negative inputs clamp to 0
(legacy patient portions already clamp at 0 — a negative is corrupt data).
These are dollars read aloud to patients: no float money anywhere, ever.

### 2. Follow-up unification — three legacy lists → ONE queue
The legacy PatientCase carried **two parallel follow-up systems** plus a
third campaign list:

| Legacy list | What it was | Shape |
|---|---|---|
| `followUps[]` (system 1, oldest) | Free-form reminders | no ids, `completed` boolean, free-text note |
| `followUpSteps[]` (system 2, current) | Cadence-engine steps | ids, pending/completed/skipped, outcome note, auto/manual source, patientResponded |
| `nurtureTouchpoints[]` (system 3) | Long-tail nurture campaign | ids, campaign type, channel (`call`/text/email), scriptTemplate, completedBy |

**Unified model: `tc_followups`** — one outreach work-queue row type,
discriminated by `kind ('followup'|'nurture')`. One table = one "what's due"
query for the TC (index `(office_id, status, due_date)`), one completion
model, one place the future scheduler reads.

Mapping (implemented in `shared/tc/legacy.ts` → `unifyFollowups()`):
- **System 2** maps 1:1 (`kind='followup'`, source preserved, ids kept in `legacy_id`).
- **System 1** maps with `source='legacy'`: `note`→`talking_point`,
  `completed:true`→`status='completed'` with `completed_at=NULL`
  (completion time was never recorded — null is the honest value), no legacy id.
- **System 3** maps to `kind='nurture'`: `scriptTemplate`→`talking_point`,
  `note`→`outcome_note`, channel `call`→`phone_call`, `completed_by` kept,
  `source='auto'` (touchpoints were always cadence-generated), campaign type
  in `nurture_type`.
- Items with an unparseable due date are dropped (a queue item without a due
  date is unactionable); the Slice 2 importer must count and report drops.
- `contactAttempts[]` are NOT follow-ups — they are timeline facts → 
  `tc_case_events` with `type='contact_attempt'` and a typed
  `{channel, outcome}` payload in `detail`.

### 3. office_id on every table
`office_id text NOT NULL CHECK IN ('roland','valley')` — **frozen internal
keys**; display labels are config. The legacy app's location key **`riley`
means the Fort Smith office and maps to `valley`** at the legacy boundary
(`legacyLocationToOffice`). Sole exception: `tc_legacy_user_map` is
tenant-global (staff work across both offices).

### 4. Derived legacy state is not stored
- `financingOptions[]` (per-case payment snapshots) — **dropped**. They were
  stale-by-design (the legacy DOM-04 bug: quoted monthlies that no longer
  matched the edited patient portion). Financing options are recomputed from
  `tc_library_config` (`financing_providers` + `financing_config` +
  `financing_settings`) × the case's patient portion at render time.
- `nextFollowUpDate` — **dropped** (deprecated in legacy; derived from the
  followup queue).
- Safety net: `tc_cases.legacy_snapshot jsonb` archives the FULL original
  legacy JSON per case at import, so even dropped fields remain recoverable.

### 5. jsonb where the structure is author-owned and deep
`tc_email_templates.blocks` (closed 8-type block union) and
`tc_library_config.value` (12 config sections) are jsonb validated by the
shared contract at every edge. Normalizing them into tables buys nothing and
would freeze editor iteration into migrations.

### 6. tc_library_config absorbs the localStorage settings
One row per `(office_id, section)`. Sections: `stages, objections, motivators,
lost_reasons, referral_sources, treatment_categories, financing_providers,
crown_pricing, financing_config, cadence_config, financing_settings,
opportunities_config`.
`opportunities_config` (added by migration `1790900000000`) holds
`opportunitiesWindowMonths` (int 1..24, default 18): the per-office Opportunities
inbox DISPLAY window. It does not change the sync's 730-day capture.
`financing_settings` is the legacy **per-browser localStorage**
FinancingSettings promoted to server truth (fixes two TCs seeing different
financing math depending on the laptop). Crown pricing and financing provider
minimums are converted to cents (`*Cents` fields) in the contract section
schemas.

### 7. The voice → TC handoff lives on the timeline, not in a join
Migration `1786500000000_tc_voice_handoff` (additive only) supports
`POST /api/tc/cases/from-call`:

- **`tc_case_events.type` gains `voice_handoff`.** The voice module prunes call
  rows on its own schedule, so a foreign key or a lookup into voice data would
  rot. Everything TC needs — the summary text, the call id, the deep link — is
  **snapshot** into the event at handoff time, and nothing in TC dereferences a
  call row. `call_url` is stored knowing it may 404 later; the summary above it
  is what carries the meaning.
- **`tc_case_events.source_call_id`** — nullable text, `UNIQUE ... WHERE
  source_call_id IS NOT NULL`. This is the idempotency key: a second "Send to
  TC" on the same call returns the case the first one landed on, and the
  guarantee sits in the index rather than in a read-then-write, so two
  concurrent clicks cannot both open a case. Per-tenant, because this is a
  per-tenant database and a call belongs to exactly one office within it.
- **`audit_log.source_ref`** — nullable text, deliberately generic ("the
  external identifier that caused this action"). `tc_case_events` is normal
  CRUD for the app role; `audit_log` is append-only. Recording the call id
  there is the copy of "which call opened this case" that survives. No new
  grant — audit_log's append-only grant is table-level INSERT.

**Attach-or-create.** A handoff attaches to the patient's most recently active
OPEN case in that office (`tc_cases.updated_at DESC`, ties broken by
`created_at` then `case_id`), or opens a new one at `pending_tc` assigned to
the acting user. "Open" is `OPEN_CASE_STATUSES` in `shared/tc/contract.ts`,
where it is a **compile-time-total** partition of `CaseStatus`:

| | statuses |
|---|---|
| **Open** (attach) | `hygiene_review`, `diagnosed`, `pending_tc`, `pending_pt`, `presented`, `considering`, `financing_pending`, `nurture` |
| **Terminal** (do not attach) | `accepted`, `partially_accepted`, `scheduled`, `started`, `completed`, `lost` |

Terminal means the patient has decided or the case has left the TC's pursuit
queue — a new call there is new business, not the same conversation. `nurture`
is deliberately **open**: a long-tail case is still being worked, and an
inbound call is exactly the outcome the campaign exists to produce. Adding a
`CaseStatus` without classifying it fails `tsc --noEmit`.

## Table inventory

| Table | Purpose | PHI | Notes |
|---|---|---|---|
| `tc_cases` | Case master (patient, classification, value, nurture scalars) | **HIGH** — name, age, phone, email, notes, decision context, `legacy_snapshot` | `legacy_id` unique = import idempotency key; `od_patient_id` = OD PatNum |
| `tc_case_phases` | Treatment plan phases (ordered) | low (names/descriptions) | unique `(case_id, position)` |
| `tc_case_items` | Procedures within a phase | med — clinical procedures + fees | `od_proc_num` parsed from legacy `od_<n>` ids; money in cents |
| `tc_case_objections` | Logged patient objections | **HIGH** — `patient_words` is verbatim patient speech | |
| `tc_followups` | THE unified outreach queue (followups + nurture) | med — talking points/outcomes reference patient context | queue index `(office_id, status, due_date)` |
| `tc_case_events` | Case timeline (status changes, notes, contact attempts, voice handoffs) | med — a `voice_handoff` detail carries a call-summary snapshot | `detail` jsonb typed per event type; `source_call_id` UNIQUE where non-null (see §7) |
| `tc_hygiene_intakes` | Hygienist chairside handoff (1:0..1 per case) | **HIGH** — clinical findings | accommodates the in-flight hygiene-intake workstream |
| `tc_preauth_cases` | Insurance pre-authorization tracker | **HIGH** — patient identity + carrier | optional `case_id` link (legacy had none) |
| `tc_communications` | Outbound patient email log | **HIGH** — `to_email`, `subject` | `template_name` denormalized so template deletion keeps history |
| `tc_email_templates` | Block-based email templates | low (template content) | `blocks` jsonb = closed 8-type union |
| `tc_gallery_cases` | Before/after gallery metadata | **HIGH** — titles embed patient names; photos by reference | `*_blob_key` → Azure Blob (later slice); bytes never in Postgres |
| `tc_smile_simulations` | AI smile-sim runs | **HIGH** — face photos by reference | `treatment_type` open vocabulary (no CHECK) |
| `tc_library_config` | Server-owned per-office config | none | PK `(office_id, section)`; section CHECK |
| `tc_legacy_user_map` | Legacy user slug → platform email | none (staff only) | tenant-global (documented office_id exception) |

## Legacy-field mapping (complete)

Case-level (`LegacyPatientCase` → `TcCase` / rows):

| Legacy field | Destination | Notes |
|---|---|---|
| `id` | `tc_cases.legacy_id` | unique; import idempotency |
| `patientName, age, phone, email, odPatientId` | identity columns | `''` → NULL; age outside 1–130 → NULL |
| `caseType, category, status, urgency` | same-name columns | vocab CHECKs incl. new `hygiene_review`/`pending_pt`/`partially_accepted` |
| `doctor` | `doctor_name` | free display text |
| — (no legacy source) | `diagnosing_provider` | NEW (PR #23 review): identity of the doctor selected at case entry (hygiene handoff / TC creation); same identity convention as `assigned_tc` / `tc_legacy_user_map`. NULL on imported legacy cases; set by Slice 3+ entry flows |
| `tc` | `assigned_tc` | legacy slug/name; platform identity resolves via `tc_legacy_user_map` |
| `location` | `office_id` | **`riley` → `valley`** |
| `caseValue` | `case_value_cents` | ×100 rounded |
| `readinessScore` | `readiness_score` | clamped 0–100 |
| `financingStatus, preferredFinancingProvider` | same-name | |
| `decisionMakers, financialSituation, keyMotivators, contactPreference, bestTimeToReach, notes, referralSource, lostReason` | same-name | arrays as `text[]` |
| `diagnosedDate, statusChangedAt` | `diagnosed_date`, `status_changed_at` | normalized date / timestamptz |
| `nurtureCadence, inLongTailMode, nurtureEnrolledAt, nurturePhaseChangedAt, nurtureUnsubscribed` | same-name | |
| `nurtureCadenceOverride.{phase1Days,phase2Days}` | `nurture_phase1_days_override`, `…phase2…` | flattened |
| `phases[].{id,name,description}` | `tc_case_phases` | legacy numeric id → `position` |
| `phases[].items[]` | `tc_case_items` | money → cents; `od_<n>` id → `od_proc_num` + `legacy_item_id` |
| `objections[]` | `tc_case_objections` | `loggedAt` normalized to timestamptz |
| `followUps[], followUpSteps[], nurtureTouchpoints[]` | `tc_followups` | see decision 2 |
| `contactAttempts[]` | `tc_case_events` (`contact_attempt`) | typed `detail` |
| `caseEvents[]` | `tc_case_events` | |
| `hygieneIntake` | `tc_hygiene_intakes` | 1:0..1 |
| `financingOptions[]` | **DROPPED** (archived in `legacy_snapshot`) | stale derived data — recomputed at render (decision 4) |
| `nextFollowUpDate` | **DROPPED** (archived in `legacy_snapshot`) | deprecated + derived |

Other entities: `PreAuthCase` → `tc_preauth_cases` (all fields 1:1; missing
`location` defaults `roland`); `CommunicationLogEntry` → `tc_communications`
(`practiceId` dropped — tenant DB + `office_id` supersede it; `messageId` →
`provider_message_id`; `createdAt` → `sent_at`); `EmailTemplate` →
`tc_email_templates` (`practiceId` dropped, same reason); gallery entries →
`tc_gallery_cases` (`beforeImage`/`afterImage` file paths → `*_blob_key` at
import); `SmileSimulation` → `tc_smile_simulations` (same);
`library.json` sections + localStorage `FinancingSettings` →
`tc_library_config`; legacy users (`beau`,`holly`,`aarionna`,…) →
`tc_legacy_user_map`.

Deliberately NOT given tables: the COB calculator (pure functions over live OD
data — persists nothing) and the legacy `handoffs.json` (never implemented in
TC-app; the CareIN-handoff integration is its own future decision).

## PHI handling notes
- Blob-backed media (gallery, smile sims) stores **keys only**; bytes go to
  Azure Blob behind an entitlement-checked proxy in a later slice.
- `tc_cases.legacy_snapshot` is full-fidelity legacy JSON = PHI; it exists for
  auditability of the import. **Retention (PM decision, PR #23 review): KEEP
  through the port; purged as part of the Slice 7 decommission checklist,
  after the team signs off on the migrated data post-cutover.** Not forever,
  not now.
- Audit trail: PHI-touching TC routes will write `audit_log` rows (existing
  per-tenant table) when Slice 3 lands — no new audit machinery needed here.

## Review resolutions (PM, PR #23)
1. **App-role grants — RESOLVED IN THIS PR.** Investigation: the repo's only
   per-table grant mechanism is the explicit role-guarded GRANT inside a
   migration (audit_log pattern); there is no ALTER DEFAULT PRIVILEGES
   anywhere, and provisioning/CI grants schema USAGE only. The tc_schema
   migration now grants `carein_app` SELECT/INSERT/UPDATE/DELETE on all 14
   tc_* tables (REVOKE PUBLIC first; skip-with-NOTICE if the role is absent,
   same as audit_log). Note for the voice workstream: `call_record` itself
   has NO grants — `carein_app` cannot access it today; that will surface at
   the Slice 3b unified-calls cutover.
2. **`legacy_snapshot` retention: KEEP** — purge is a Slice 7 decommission
   checklist item after post-cutover data sign-off (see PHI notes above).
3. **Follow-up/nurture unification: APPROVED.** Visual separation later is a
   UI filter on `kind`, not a schema change.
4. **`patient_age` as stale age-at-entry: APPROVED.** Birthdate arrives with
   OD linking in Slice 5.
5. **Office keys `roland`/`valley`: CONFIRMED frozen**; `riley` → `valley` is
   the correct mapping.

## Consult Builder — `tc_consults` and the gallery consent mark (CB-1)

Migration `1796800000000_tc_consults.js`. Contract: the "Consult Builder"
block at the end of `shared/tc/contract.ts`. Routes: `routes/tc/consults.js`
and `PUT/DELETE /api/tc/gallery/:id/consent` in `routes/tc/gallery.js`.

**One saved consult per case.** `UNIQUE (office_id, case_id)`, composite FK
`(office_id, case_id) → tc_cases(office_id, case_id) ON DELETE CASCADE` (a
consult can never point at another office's case; deleting the case removes
its consult). It replaces Consult Prep, whose picks were never saved.

| Column | Type | Rule |
|---|---|---|
| `version` | integer ≥ 1 | Optimistic-concurrency token. `PUT` carries `baseVersion` (0 = first save); a stale one is **409 `CONSULT_VERSION_CONFLICT`**, nothing written |
| `sections_on` | text[] | Subset of `CONSULT_SECTIONS` (CHECK, inline). Whether a section is *built* is the contract's call (`CONSULT_SECTIONS_COMING_SOON`), not the database's — switching "Your images" on in CB-2 needs no migration |
| `findings` | jsonb array, ≤ 20 | `{ text (1–300), teeth[] }`, teeth in the `shared/hyg/teeth.ts` encoding. PHI-capable |
| `gallery_picks` | uuid[], ≤ 6 | No FK (arrays cannot carry one). `PUT` refuses a pick that is not this office's (**400 `GALLERY_PICK_UNKNOWN`**), is an AI smile simulation (**400 `GALLERY_PICK_SIMULATED`** — a gallery row linked from `tc_smile_simulations.gallery_id`; PM ruling: real results only), or has no consent mark (**400 `GALLERY_PICK_NOT_CONSENTED`**). The save reads the picked rows `FOR SHARE`, so an un-mark waits for it to commit. `GET` drops a stored pick that has since been deleted, un-marked, or is a simulation |
| `financing_choices` | jsonb array, ≤ 4 | `{ providerKey, termMonths }` only — amounts are recomputed from the live patient portion (decision 4) |
| `show_pay_in_full` | boolean | |
| `next_step` | text ≤ 500 | Shown to the patient |
| `presenter_notes` | text ≤ 2000 | **Private** — never shown to the patient. PHI-capable |

**The plan is not stored.** Phase and item ids are regenerated on every plan
save and every Open Dental pull, so the builder reads the plan live from the
case; nothing in `tc_consults` references a phase or item.

**Consent mark on `tc_gallery_cases`.** `consent_on_file boolean NOT NULL
DEFAULT false`, `consent_by`, `consent_at`; CHECK marked ⇔ who ⇔ when. Set only
by `PUT /:id/consent` (records the SSO user and time; the UPDATE only touches an
unmarked row, so a repeat or racing mark keeps the first who/when), cleared by `DELETE /:id/consent` (all three NULL; the audit
row records who). A gallery create can never arrive marked. The office keeps
the consent on file; only teeth are ever shown, never faces. A gallery case's
`title` is never shown in the builder (legacy titles carry other patients'
names) — category and description only. `TcGalleryCase.fromSimulation` is
derived on read (never stored, never accepted on a create) and marks a row
saved from a smile simulation; the builder shows it disabled, "AI simulation:
not a real result".

**Audit.** Resource types `tc_consult` (READ / CREATE / UPDATE, resource id =
the case id, office stamped) and `tc_gallery_consent` (UPDATE / DELETE,
resource id = the gallery id). Ids only: no finding, next step, note, title or
description is ever copied into `audit_log` (CLAUDE.md hard rule 8).

**Grants.** `carein_app`: SELECT, INSERT, UPDATE on `tc_consults` (no DELETE;
the case's cascade runs as the table owner — verified against Postgres 16 with
the app role). **down()** refuses while any consult or consent mark exists.

## Consult templates — `tc_consult_blocks` and the consult's content blocks (CB-T)

Migration `1796900000000_tc_consult_blocks.js`. Vocabulary, rules and CareIN's
shipped library: `shared/tc/consultContent.ts`. Routes:
`routes/tc/consultContent.js` (+ `consultContentStore.js`) and the consult save
in `routes/tc/consults.js`. Permission: **`tc.consult_content`** (admin +
office) for every library write; reading the library is `tc.full`.

**"Easy beats flexible."** A coordinator picks a CASE TYPE (`implant`,
`clear_aligners`, `crown_bridge`, `perio`, `sleep_appliance`,
`general_restorative`, `smile_makeover`); the consult fills from the office's
APPROVED template blocks (`SHIPPED_CONSULT_TEMPLATES`); her only typing is the
personal note. She chooses blocks (on/off, Swap); she never edits one.

**Block kinds and where they show.** `intro` → section `intro` ("Welcome"),
`education` → `education` ("About your treatment"), `if_we_wait` → `wait`
("If we wait", CB-1's coming-soon section, now built), `next_steps` →
`next_step` (above the coordinator's own next-step line). Per consult: one
intro, one education, up to four if-we-wait, one next steps (7 total).
`intro`, `education` and `wait` start OFF on a fresh consult; picking a case
type switches on the ones it fills. Stored CB-1 consults stay valid with no
data rewrite (the new section list is a superset; the new columns default).

**Content rules (plain text only, everywhere).** No HTML (`<` `>`), no markdown
(lists, headings, bold, links), no web addresses (any `://`, `www.`, or a bare
domain — a word, a dot, 2+ letters with no space after the dot — so
`yt.be/x` is refused and "Dr. Smith" is fine), no C0/C1 control characters,
bidi controls (U+202A–U+202E, U+2066–U+2069), zero-width characters
(U+200B–U+200D, U+FEFF) or U+2028/U+2029 (`plainTextProblem`). Caps: title 80, body 1200 in at most 4 paragraphs of 500;
if-we-wait condition 60, 3–4 stages, stage label 40, stage sentence 200 and ONE
sentence (one closing mark, at the end; the full stops of Dr., Mr., Mrs., Ms.,
vs., e.g. and i.e. do not count); personal note 600; custom blocks per office 30. An education block's
`videoUrl` must contain no whitespace, control character, backslash or angle
bracket; parse as a URL; be https; name exactly one of youtube.com /
www.youtube.com / youtu.be / vimeo.com / player.vimeo.com (no look-alike, no
trailing dot); carry no port and no login part; and equal its parsed `href`
(so what is stored IS the parsed href) — **stored only** in this slice. Every if-we-wait block is shown with the fixed, non-editable
`CONSULT_IF_WE_WAIT_NOTE` ("a general example … does not describe your own
teeth").

**Approval.** An office uses a block only once it approved the block's CURRENT
wording. CareIN's wording starts unapproved in every office. Approval stores
`approved_hash` = `consultBlockContentHash(content)` (SHA-256 of every field, in
order, plus the fixed if-we-wait note). The server treats a block as approved
only while that hash equals the hash of the wording NOW, so when CareIN changes
a block's wording in a later release, the old approval reads **outdated** and
the block is unusable until approved again — nothing carries over silently.
Saving the office's own wording approves it in the saver's name; "Use CareIN's
wording" returns it to CareIN's, unapproved. "Approve as written" names the
hash the approver was shown; a different current wording is a 409.

`tc_consult_blocks` — one row per `(office_id, block_key)` (PK), only once the
office acts on a block:

| Column | Rule |
|---|---|
| `source` | `shipped` (an overlay on a CareIN block) or `custom` (key `custom_<12 hex>`, made by the server) |
| `kind` | one of the four kinds |
| `case_types` | text[]: 1–7 of the seven for `custom`, `'{}'` for `shipped` (CareIN's are in code) |
| `own_content` | jsonb object or NULL (= CareIN's wording); required for `custom`. Patient education, not about a patient |
| `disabled` | hidden from coordinators |
| `approved`, `approved_hash`, `approved_by`, `approved_at` | approved ⇔ hash ⇔ who ⇔ when (CHECK); hash is 64 hex |
| `version` | ≥ 1; every write names `baseVersion` (0 = no row) — stale → **409 `CONSULT_CONTENT_VERSION_CONFLICT`** |

**An office's own wording is never discarded silently.** When stored office
wording (or a custom block's case types) no longer passes today's rules, the
block is listed as "This office's wording needs attention" — `content` null,
`attention = { problem, stored }`, not usable. Approve is refused (400
`CONSULT_BLOCK_NEEDS_ATTENTION`); Disable / Enable carry the stored wording and
approval through untouched (writes read the row, not the merged view). Only an
explicit Edit (fixing it) or "Use CareIN's wording" changes it. A row for a key
CareIN no longer ships is left out.

Re-enabling a disabled block keeps its approval, **by design**: disabling hides
a block without changing its wording, and an approval only counts while its
stored hash equals the hash of the wording now.

Two first writes to the same never-touched block (two people approving at
once) both find no row; the primary key refuses the second INSERT, which the
route answers as **409 `CONSULT_CONTENT_VERSION_CONFLICT`**, never a 500.

`tc_consults` gains `case_type` (NULL or one of the seven), `personal_note`
(text NOT NULL DEFAULT '', ≤ 600, shown to the patient) and `block_keys`
(text[] NOT NULL DEFAULT '{}', ≤ 7, slug elements, no NULL, empty while
`case_type` is NULL). A save refuses a block that is not this office's
(**400 `CONSULT_BLOCK_UNKNOWN`** — another office's custom block is unknown
here), disabled (**`CONSULT_BLOCK_DISABLED`**), not approved or outdated
(**`CONSULT_BLOCK_NOT_APPROVED`**), not fitting the case type
(**`CONSULT_BLOCK_WRONG_CASE_TYPE`**) or over a kind's limit
(**`CONSULT_BLOCK_KIND_LIMIT`**); it reads the chosen block rows `FOR SHARE`.
`GET` drops a stored block that has since become unusable and names it in
`droppedBlocks` (never stored); the next save stores the narrowed list.

Library routes (`/api/tc/consult-content`): `GET /` (tc.full; `canEdit` says
whether the caller holds `tc.consult_content`), `POST /blocks` (add; 409
`CONSULT_CUSTOM_BLOCK_CAP` at 30, serialized per office by an advisory lock),
`PUT /blocks/:key` (own wording; 400 `CONSULT_BLOCK_KIND_MISMATCH`, 400
`CONSULT_BLOCK_NOT_CUSTOM` for case types on a CareIN block), `POST
/blocks/:key/approve`, `POST /blocks/:key/reset` (400
`CONSULT_BLOCK_NOT_SHIPPED` on a custom block), `PUT /blocks/:key/disabled`.
Unknown key → 404 `CONSULT_BLOCK_UNKNOWN`. Every write returns the whole
library, read back.

**Screens.** The library is Settings → Consult content
(`/admin/tc/settings#consult_content`), shown to `tc.consult_content` holders,
and the same component at `/tc/consult-content` for everyone with `tc.full`
(read-only unless the server's `canEdit`). The builder links to it.

**Audit.** Resource type `tc_consult_block`, resource id = the block key (a
slug), office stamped, `prior_state` = the state before the write as a slug
(`enabled:not_approved`, `disabled:approved`, `enabled:outdated`; NULL for a
new custom block). The wording is never copied into `audit_log`.

**Grants.** `carein_app`: SELECT, INSERT, UPDATE on `tc_consult_blocks` (no
DELETE — reset and disable are UPDATEs). **down()** refuses while any office
block row exists, or any consult has a case type, a note, blocks, or the
`intro` / `education` / `wait` section on (CB-1's contract cannot read `wait`
on); otherwise it restores CB-1's sections CHECK exactly.

## The patient plan page (CB-P1, `1797000000000_tc_plan_pages`)

A coordinator sends the consult to the patient from the Consult Builder; the
patient opens a server-rendered page (`/api/webhooks/plan-page/p?t=…`) with a
one-time code emailed to the address the plan went to. Full design:
`docs/reports/feature-tc-plan-page.md`.

**`tc_plan_pages`** — one row per SENT VERSION (it is also the link's token row).
`page_id` (uuid PK); `office_id`, `case_id` (FK → `tc_cases(office_id,
case_id)` ON DELETE CASCADE); `version` (1, 2, … per case; UNIQUE with office
and case); `token_hash` and `unsubscribe_token_hash` (SHA-256 hex, UNIQUE —
the tokens themselves are in the email only); `recipient_address`
(lowercased; the case's email, corrected only for a typo); **`content`**
(jsonb object — the frozen snapshot, `TcPlanPageContent` in
`shared/tc/planPage.ts`; PHI; never presenter notes, never a gallery title;
since CB-P2 an OPTIONAL `findings` key — "What we found", the consult's
findings as the builder stores them, present only when the section is on and
has a finding, so a version sent earlier parses and draws unchanged);
`consult_version`; `sent_by`, `sent_at`; `expires_at` (7–90 days after
`sent_at`, CHECK); `revoked_by`, `revoked_at`, `revoke_reason` (`revoked` |
`superseded`, all three or none); `first_viewed_at`, `last_viewed_at`,
`view_count` (moved together by one statement); `locked_until`.

**`tc_plan_page_codes`** — the 6-digit codes: `code_hash` (scrypt) + `salt`,
10 minutes, `attempts` 0–5, `killed_at`, `used_at`; FK → the version's
`token_hash`. The code email is transactional: no unsubscribe hash.

**`tc_plan_page_sessions`** — `page_id` (FK, the scope: ONE version only),
`secret_hash` + `salt`, `trusted` (always false — CHECK), at most 2 hours.

**Grants.** `carein_app`: pages SELECT, INSERT, UPDATE of only the revoke,
view and lock columns (no DELETE — a sent page is the record of what a
patient was shown); codes SELECT, INSERT, DELETE, UPDATE of attempts /
killed_at / used_at; sessions SELECT, INSERT, DELETE. **down()** refuses while
any version exists.

**Control plane (`1790100000000_tc_plan_page_control`).** `public_link_index.kind`
gains `plan_page` (must expire); `office_setting.setting_key` gains
`tc_plan_page_enabled` (per office, default OFF). down() refuses while a
`plan_page` link was issued or any office has the switch ON.

**Audit.** Coordinator side: `tc_plan_page` (READ status, CREATE send — ERROR
with `prior_state` `email_not_accepted` when ACS refused and the send rolled
back — UPDATE revoke), `tc_plan_page.preview` (READ, resource = case),
`tc_plan_page.superseded` (UPDATE), `tc_plan_page.unsubscribe_link`. Public
side: `tc_plan.page_view`, `.page_code_prompt`, `.page_code_request`,
`.page_verify`, `.page_image_view`, `.page_signout`, `.page_throttled`, as
`system:plan-page` (unverified) or `system:plan-page-viewer` (verified) —
never the patient's address. Ids and slugs only.

## "Accept this plan" (CB-A, `1797100000000_tc_plan_accept`)

On a LIVE plan page with a verified session for that exact version, the
patient may accept the plan: read the office's financial-consent wording, tick
"I accept this treatment plan and estimate", type their full name and,
optionally, pick preferred times and leave a short note. Offered only while
the office's plan page switch AND `tc_plan_accept_enabled` are ON AND the
office has APPROVED consent wording; otherwise the page is byte for byte the
CB-P1 page. Full design: `docs/reports/feature-tc-plan-accept.md`.

**`tc_plan_accept_consent`** — one row per office, only once it saves wording
(CareIN seeds none; the editor starts from a marked draft placeholder that the
server refuses to approve). `consent_text` (plain text, ≤ 4000), `version`,
`approved` + `approved_hash` (= `planAcceptConsentHash(consent_text)`) +
`approved_by` + `approved_at` (all or none, CHECK), `updated_by`,
`updated_at`. A save bumps the version and clears the approval. Acceptance is
offered only while approved AND the hash matches the stored text.

**`tc_plan_page_acceptances`** — ONE IMMUTABLE row per sent version
(`page_id` UNIQUE, FK → `tc_plan_pages` ON DELETE RESTRICT; `office_id,
case_id` FK → `tc_cases` ON DELETE RESTRICT — a case or page with an
acceptance cannot be deleted; `DELETE /api/tc/cases/:id` answers 409
`CASE_HAS_ACCEPTED_PLAN`). `version`, `typed_name` (PHI), `accepted_at`,
`device_label` ("iPhone · Safari"), `user_agent_hash` and `ip_hash` (SHA-256;
the IP salted with the page id — never the raw values), `preferred_times`
(text[] ⊆ `mornings, afternoons, early_week, late_week`), `note` (PHI, ≤ 300),
`consent_text` + `consent_version` + `consent_hash` (what was SHOWN, copied:
the office may edit its wording later), `case_status_before`, `case_moved`,
`followup_id`. The accepted SNAPSHOT is the version row's own frozen
`content` (which the app role cannot UPDATE), referenced by `page_id`.

**`tc_plan_page_chart_items`** — `(page_id, event)` PK, `event` ∈ `sent,
accepted`, `event_id` (FK → `tc_case_events` CASCADE), `created_by`,
`created_at`: the `note_added` case event a TC's "Chart note" press made for a
plan event, so a second press opens the same item. Writing it to Open Dental
is the EXISTING AT-2 "Log to chart" path, on that item, by the TC's Confirm.

**What an acceptance does, in one transaction** (holding the case row `FOR
UPDATE`): re-checks the version is not revoked or expired; finds an existing
acceptance (idempotent "already accepted"); moves the case to `accepted`
re-reads the office's consent wording `FOR SHARE` and the accept switch and
refuses (`accept_unavailable`, nothing written) unless the wording is still
approved and is the very wording the page showed; moves the case to `accepted`
through `caseStatus.applyStatusChange` — only from `PLAN_ACCEPT_MOVES_FROM`
(the open statuses, nurture and considering included, NOT `financing_pending`),
never from a terminal status or `lost` (the acceptance is still recorded,
`case_moved = false`, plus a `note_added` event by the verified viewer); that
transition stops any running nurture; adds a follow-up (`tc_followups`, kind
followup, phone call, due today, source auto, owner = the case's assigned TC)
carrying the preferred times — "Schedule this patient", or "Patient accepted
online — financing still pending" from `financing_pending`, and NONE when the
case is already `scheduled`, `started` or `completed`; inserts the
acceptance.
The success audit rows are written after the commit.

**Grants.** `carein_app`: acceptances and chart items SELECT, INSERT only;
consent SELECT, INSERT, UPDATE of the wording / version / approval columns. No
DELETE grant on any of the three. (The table owner can still delete rows
outside the app; the RESTRICT keys stop a case or page delete from taking an
acceptance with it.) **down()** refuses while any acceptance or consent row exists.

**Control plane (`1790200000000_tc_plan_accept_control`).**
`office_setting.setting_key` gains `tc_plan_accept_enabled` (per office,
default OFF). down() refuses while any office has it ON.

**Audit.** Public side: `tc_plan.page_accept` as `system:plan-page-viewer` —
CREATE SUCCESS (`prior_state` `case_moved`, or `case_kept:<status>`),
`already_accepted`, and refusals `no_session`, `csrf_mismatch`,
`accept_unavailable`, `form_invalid`, `consent_changed`, `page_not_live`; then
`tc_case` UPDATE, `tc_followup` CREATE and `tc_nurture_enrollment.stopped`.
Coordinator side: `tc_plan_page.acceptance` (READ, the printable record),
`tc_case_event` CREATE (`plan_sent` / `plan_accepted`, a chart-note item),
`tc_plan_page.chart_item` (ERROR, `plan_accept_not_accepted`),
`tc_plan_page.activity` (READ, the alert feed), `tc_plan_accept_consent`
(READ, UPDATE, refusals by slug) and `tc_plan_accept_consent.approve`. Never
the typed name, the note or the wording.

## The office logo (CB-P2, `1797200000000_tc_office_logos`)

One image per office, uploaded in Admin → Office settings and shown at the top
of the patient plan page. Full design:
`docs/reports/feature-tc-plan-page-findings-logo.md`.

**`tc_office_logos`** — at most one row per office (`office_id` PK, format
CHECK): `logo_id` (uuid, UNIQUE, new on every upload — the page's cache
version and the audit resource id), `blob_key` (CHECK
`tenant/<slug>/tc/office-logo-<office>/<uuid>.<png|jpg|webp>`; the bytes live in
the private `print-assets` Blob container, `services/tc/printAssetStore.js`
`putOfficeLogo`), `content_type` (CHECK `image/png`, `image/jpeg`,
`image/webp` — the type found in the BYTES at upload, never SVG), `byte_size`
(1–512000), `updated_by`, `updated_at`. A replace overwrites the row; a
remove deletes it (the old blob stays in the container, unreferenced). Not
part of any snapshot: the page reads the VERSION ROW's office's row at view
time.

**Grants.** `carein_app`: SELECT, INSERT, DELETE, UPDATE of the logo columns
(never `office_id`). **down()** refuses while any office has a logo.

**Routes.** `/api/admin/office-settings/office-logos` (admin.all + tc):
`GET /`, `POST /?office=` (multipart `file`), `POST /remove?office=` `{}`,
`GET /image?office=`. Public: `GET /api/webhooks/plan-page/p/logo?t=&v=` —
a live link with its session; `Cache-Control: private, max-age=300`.

**Audit.** `tc_office_logo` — CREATE (`logo_none`), UPDATE (`logo_set`),
DELETE (`logo_set`), resource = the logo id, with the office. Public side:
`tc_plan.page_logo_view` UNAUTHORIZED for a request without a session (a
served logo is not PHI and is not audited). No filename, no key.
