'use strict';

/**
 * CB-A — "Accept this plan" on the patient's treatment plan page
 * (feature/tc-plan-accept). Three new tables; nothing existing changes.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_plan_accept_consent — the office's FINANCIAL-CONSENT wording
 * ═════════════════════════════════════════════════════════════════════════════
 *   One row per office, only once the office SAVES wording. CareIN seeds NO
 *   row and NO approved text: the editor starts from a clearly marked draft
 *   placeholder (shared/tc/planAccept.ts PLAN_ACCEPT_DRAFT_CONSENT) that can
 *   never be approved as it stands. A save bumps `version` and clears the
 *   approval; an approval names the version and the hash it approved
 *   (approved_hash = planAcceptConsentHash(consent_text)). Acceptance is
 *   offered only while approved AND the hash still matches the stored text.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_plan_page_acceptances — ONE IMMUTABLE ACCEPTANCE PER SENT VERSION
 * ═════════════════════════════════════════════════════════════════════════════
 *   page_id is UNIQUE (one acceptance per version; a re-submit finds it and
 *   answers "already accepted"). It carries what the patient was shown and
 *   did: the version, the typed name (PHI), accepted_at, a coarse device label
 *   ("iPhone · Safari"), a SHA-256 of the user-agent and of the IP salted with
 *   the page id (never the raw values), the preferred times (slugs CHECKed to
 *   PLAN_ACCEPT_TIMES), the patient's optional note (PHI, ≤ 300), and the
 *   consent wording shown — its text, version and hash — copied, because the
 *   office may edit its wording later. The accepted SNAPSHOT is not copied:
 *   it is the version row's own frozen content (tc_plan_pages.content), which
 *   the app role cannot UPDATE (CB-P1 grants), referenced by page_id.
 *   Also what the acceptance did to the case: the status it found and whether
 *   it moved it, and the "Schedule this patient" follow-up it created.
 *   The app role may SELECT and INSERT only: it cannot UPDATE or DELETE a row.
 *   Both foreign keys are ON DELETE RESTRICT (fix round 1): deleting the case
 *   or its sent page while an acceptance names it is refused, so a case delete
 *   cannot take the acceptance with it (the case route answers 409
 *   CASE_HAS_ACCEPTED_PLAN). Only the table owner, outside the app, can remove
 *   a row.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_plan_page_chart_items — the ready-made chart-note items
 * ═════════════════════════════════════════════════════════════════════════════
 *   (page_id, event) → the case event a TC's "Chart note" press made for a
 *   plan event ('sent' | 'accepted'), so a second press opens the same item
 *   (and the AT-2 "Log to chart" path's own once-per-item rule then holds).
 *   NOTHING HERE WRITES TO OPEN DENTAL: the item is an ordinary note_added
 *   case event by the TC who pressed; only their Confirm in the existing Log
 *   to chart dialog writes, through the existing path.
 *
 * CHECK LITERALS INLINE (house rule); every CHECK is two-valued. The office
 * CHECKs are the MT-2b2 format check, never a list of office keys.
 *
 * DOWN refuses while any acceptance or any consent wording exists (the record
 * of what a patient agreed to, and an office's own approved wording), then
 * drops the three tables.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time
 * (2026-12-05, 3bf463f7) was CB-P1's 1797000000000; this sorts after it.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[tc_plan_accept migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const CONSENT = 'tc_plan_accept_consent';
const ACCEPTANCES = 'tc_plan_page_acceptances';
const CHART_ITEMS = 'tc_plan_page_chart_items';

const OFFICE_FORMAT = "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'";

/** Equal to PLAN_ACCEPT_TIMES in shared/tc/planPage.ts (pinned by the migration test). */
const PREFERRED_TIMES = ['mornings', 'afternoons', 'early_week', 'late_week'];
/** Equal to PLAN_CHART_EVENTS in shared/tc/planPage.ts (pinned by the migration test). */
const CHART_EVENTS = ['sent', 'accepted'];

/** Every CHECK this migration adds, by table. Exported for the tests. */
const CHECKS = Object.freeze({
  [CONSENT]: Object.freeze({
    tc_plan_accept_consent_office_check: OFFICE_FORMAT,
    tc_plan_accept_consent_text_check: 'char_length(btrim(consent_text)) >= 1 AND char_length(consent_text) <= 4000',
    tc_plan_accept_consent_version_check: 'version >= 1',
    tc_plan_accept_consent_approval_check:
      "(approved = false AND approved_hash IS NULL AND approved_by IS NULL AND approved_at IS NULL) OR (approved = true AND approved_hash IS NOT NULL AND approved_hash ~ '^[0-9a-f]{64}$' AND approved_by IS NOT NULL AND approved_at IS NOT NULL)",
    tc_plan_accept_consent_actor_check: 'char_length(btrim(updated_by)) BETWEEN 1 AND 320',
  }),
  [ACCEPTANCES]: Object.freeze({
    tc_plan_page_acceptances_office_check: OFFICE_FORMAT,
    tc_plan_page_acceptances_version_check: 'version >= 1 AND consent_version >= 1',
    tc_plan_page_acceptances_name_check: 'char_length(btrim(typed_name)) BETWEEN 2 AND 120',
    tc_plan_page_acceptances_note_check: 'char_length(note) <= 300',
    tc_plan_page_acceptances_device_check: 'char_length(device_label) BETWEEN 1 AND 80',
    tc_plan_page_acceptances_hashes_check:
      "consent_hash ~ '^[0-9a-f]{64}$' AND (user_agent_hash IS NULL OR user_agent_hash ~ '^[0-9a-f]{64}$') AND (ip_hash IS NULL OR ip_hash ~ '^[0-9a-f]{64}$')",
    tc_plan_page_acceptances_consent_check: 'char_length(btrim(consent_text)) >= 1 AND char_length(consent_text) <= 4000',
    tc_plan_page_acceptances_times_check:
      "preferred_times <@ ARRAY['mornings', 'afternoons', 'early_week', 'late_week']::text[] AND cardinality(preferred_times) <= 4",
    tc_plan_page_acceptances_status_check: "case_status_before ~ '^[a-z_]{1,40}$'",
  }),
  [CHART_ITEMS]: Object.freeze({
    tc_plan_page_chart_items_office_check: OFFICE_FORMAT,
    tc_plan_page_chart_items_event_check: "event IN ('sent', 'accepted')",
    tc_plan_page_chart_items_actor_check: 'char_length(btrim(created_by)) BETWEEN 1 AND 320',
  }),
});

exports.APP_ROLE = APP_ROLE;
exports.CONSENT = CONSENT;
exports.ACCEPTANCES = ACCEPTANCES;
exports.CHART_ITEMS = CHART_ITEMS;
exports.CHECKS = CHECKS;
exports.PREFERRED_TIMES = PREFERRED_TIMES;
exports.CHART_EVENTS = CHART_EVENTS;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  // ── the office's consent wording ─────────────────────────────────────────
  pgm.createTable(CONSENT, {
    office_id: { type: 'text', primaryKey: true },
    consent_text: { type: 'text', notNull: true },
    version: { type: 'integer', notNull: true },
    approved: { type: 'boolean', notNull: true, default: false },
    approved_hash: { type: 'text' },
    approved_by: { type: 'text' },
    approved_at: { type: 'timestamptz' },
    updated_by: { type: 'text', notNull: true },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  // ── the acceptances ──────────────────────────────────────────────────────
  pgm.createTable(ACCEPTANCES, {
    acceptance_id: { type: 'uuid', primaryKey: true },
    office_id: { type: 'text', notNull: true },
    case_id: { type: 'uuid', notNull: true },
    /** ONE acceptance per sent version. */
    page_id: { type: 'uuid', notNull: true, unique: true },
    version: { type: 'integer', notNull: true },
    /** PHI: the patient's typed full name. Never copied into audit_log or a log line. */
    typed_name: { type: 'text', notNull: true },
    accepted_at: { type: 'timestamptz', notNull: true },
    device_label: { type: 'text', notNull: true },
    user_agent_hash: { type: 'text' },
    ip_hash: { type: 'text' },
    preferred_times: { type: 'text[]', notNull: true, default: pgm.func("'{}'::text[]") },
    /** PHI: the patient's optional note. Never copied into audit_log or a log line. */
    note: { type: 'text', notNull: true, default: '' },
    consent_text: { type: 'text', notNull: true },
    consent_version: { type: 'integer', notNull: true },
    consent_hash: { type: 'text', notNull: true },
    case_status_before: { type: 'text', notNull: true },
    case_moved: { type: 'boolean', notNull: true },
    followup_id: { type: 'uuid' },
  });
  // RESTRICT, not CASCADE (fix round 1, F1): the record of what a patient
  // agreed to must outlive any delete of its case or its sent page. The case
  // delete route refuses first (409 CASE_HAS_ACCEPTED_PLAN) and maps these.
  pgm.addConstraint(ACCEPTANCES, 'tc_plan_page_acceptances_page_fk', {
    foreignKeys: { columns: ['page_id'], references: 'tc_plan_pages(page_id)', onDelete: 'RESTRICT' },
  });
  pgm.addConstraint(ACCEPTANCES, 'tc_plan_page_acceptances_case_fk', {
    foreignKeys: { columns: ['office_id', 'case_id'], references: 'tc_cases(office_id, case_id)', onDelete: 'RESTRICT' },
  });
  pgm.createIndex(ACCEPTANCES, ['office_id', 'accepted_at'], { name: 'tc_plan_page_acceptances_office_at_idx' });

  // ── the chart-note items ─────────────────────────────────────────────────
  pgm.createTable(CHART_ITEMS, {
    office_id: { type: 'text', notNull: true },
    page_id: { type: 'uuid', notNull: true },
    event: { type: 'text', notNull: true },
    event_id: { type: 'uuid', notNull: true },
    created_by: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint(CHART_ITEMS, 'tc_plan_page_chart_items_pkey', { primaryKey: ['page_id', 'event'] });
  pgm.addConstraint(CHART_ITEMS, 'tc_plan_page_chart_items_page_fk', {
    foreignKeys: { columns: ['page_id'], references: 'tc_plan_pages(page_id)', onDelete: 'CASCADE' },
  });
  pgm.addConstraint(CHART_ITEMS, 'tc_plan_page_chart_items_event_fk', {
    foreignKeys: { columns: ['event_id'], references: 'tc_case_events(event_id)', onDelete: 'CASCADE' },
  });

  for (const [table, checks] of Object.entries(CHECKS)) {
    for (const [name, check] of Object.entries(checks)) pgm.addConstraint(table, name, { check });
  }

  // ── grants (see the header) ──────────────────────────────────────────────
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${CONSENT} FROM PUBLIC';
      EXECUTE 'REVOKE ALL ON TABLE ${ACCEPTANCES} FROM PUBLIC';
      EXECUTE 'REVOKE ALL ON TABLE ${CHART_ITEMS} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${CONSENT} TO %I', r);
        EXECUTE format('GRANT UPDATE (consent_text, version, approved, approved_hash, approved_by, approved_at, updated_by, updated_at) ON TABLE ${CONSENT} TO %I', r);
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${ACCEPTANCES} TO %I', r);
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${CHART_ITEMS} TO %I', r);
      ELSE
        RAISE NOTICE 'plan accept tables: app role % absent; grants SKIPPED', r;
      END IF;
    END $$;
  `);
};

/** down()'s guard, as its own statement so a verifier can run it verbatim. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF to_regclass('public.${ACCEPTANCES}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${ACCEPTANCES}) THEN
        RAISE EXCEPTION '${ACCEPTANCES} holds patient acceptances (the record of what a patient agreed to): a rollback will not drop them.'
          USING ERRCODE = 'restrict_violation';
      END IF;
      IF to_regclass('public.${CONSENT}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${CONSENT}) THEN
        RAISE EXCEPTION '${CONSENT} holds an office''s financial-consent wording: a rollback will not drop it.'
          USING ERRCODE = 'restrict_violation';
      END IF;
    END $$;
  `;
exports.DOWN_GUARD = DOWN_GUARD;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(DOWN_GUARD);
  pgm.dropTable(CHART_ITEMS, { ifExists: true });
  pgm.dropTable(ACCEPTANCES, { ifExists: true });
  pgm.dropTable(CONSENT, { ifExists: true });
};
