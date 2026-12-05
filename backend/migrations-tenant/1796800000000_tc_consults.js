'use strict';

/**
 * tc_consults + the gallery consent mark — the Consult Builder (CB-1).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_consults — ONE saved consult per TC case
 * ═════════════════════════════════════════════════════════════════════════════
 * What the treatment coordinator builds in a few minutes and later presents on
 * the consult-room screen. It replaces Consult Prep, whose picks were never
 * saved. The plan itself is NOT stored here: it is read live from the case,
 * because phase and item ids are regenerated on every plan save and every
 * Open Dental pull — a stored reference to one would rot within the day.
 *
 *   consult_id         the row
 *   office_id          the office (MT-2b2 FORMAT check, never a list)
 *   case_id            the case. Composite FK (office_id, case_id) →
 *                      tc_cases(office_id, case_id) ON DELETE CASCADE, so a
 *                      consult can never point at another office's case, and
 *                      deleting the case takes its consult with it.
 *   version            1, 2, 3 … — the optimistic-concurrency token. A save
 *                      names the version it was built on; the route updates
 *                      WHERE version = that and 409s when nothing matched.
 *   sections_on        which sections are switched on, from the closed list
 *                      CONSULT_SECTIONS in shared/tc/contract.ts (inline
 *                      below). Whether a section is BUILT yet is the
 *                      contract's call, not the database's: CB-2 switching
 *                      "Your images" on needs no migration.
 *   findings           jsonb array (0..20) of { text, teeth[] } — short
 *                      plain-text findings in presenting order. PHI-capable.
 *   gallery_picks      uuid[] (0..6) of tc_gallery_cases ids, in order. An
 *                      array cannot carry an FK: the route refuses a pick that
 *                      is not this office's or not consented, and the read
 *                      drops one that has since been deleted or un-consented.
 *   financing_choices  jsonb array (0..4) of { providerKey, termMonths } — the
 *                      monthly options the coordinator chose to show. Amounts
 *                      are NOT stored: they are recomputed from the live
 *                      patient portion (TC_SCHEMA decision 4, the DOM-04 bug).
 *   show_pay_in_full   whether the pay-in-full card is shown
 *   next_step          short text shown to the patient (0..500)
 *   presenter_notes    PRIVATE notes for the presenter (0..2000) — never shown
 *                      to the patient. PHI-capable.
 *   created_at/by, updated_at/by   when and the SSO identity that did it
 *
 * No free-text column here is ever copied into audit_log (CLAUDE.md hard rule
 * 8): the routes audit ids only, under resource type tc_consult.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_gallery_cases — the consent mark
 * ═════════════════════════════════════════════════════════════════════════════
 * The office keeps the patient's consent on file, and only teeth are ever
 * shown, never faces. A gallery case may be picked into a consult only while
 * it is marked.
 *
 *   consent_on_file  boolean NOT NULL DEFAULT false — every existing row is
 *                    unmarked (the default fills it; no data is rewritten)
 *   consent_by       who marked it (NULL while unmarked)
 *   consent_at       when (NULL while unmarked)
 *
 * CHECK: marked ⇔ who ⇔ when, both ways. Two-valued: consent_on_file is NOT
 * NULL and IS NOT NULL never yields NULL. Removing the mark clears all three;
 * the audit row (tc_gallery_consent, DELETE) records who removed it.
 *
 * CHECK LITERALS ARE INLINE (house rule). Each CHECK is two-valued: every
 * column it reads is NOT NULL, and jsonb array lengths are read under a CASE
 * (jsonb_array_length RAISES on a non-array), so none evaluates to NULL and
 * slips through (RCM_POSTING §15).
 *
 * GRANTS: carein_app gets SELECT, INSERT, UPDATE on tc_consults. No DELETE:
 * no route deletes a consult; the case's cascade runs as the table owner.
 * The gallery columns ride tc_gallery_cases' existing table-level grant.
 *
 * DOWN refuses (RAISE) while any consult or any consent mark exists: dropping
 * them would lose what a coordinator built and the record that consent is on
 * file.
 *
 * NUMBERING: the newest tenant migration on origin/develop when this was
 * written was TE-1's 1796700000000; this sorts strictly after it.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[tc_consults migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const TABLE = 'tc_consults';
const GALLERY = 'tc_gallery_cases';

const CASE_FK = 'tc_consults_case_fk';
const CASE_UNIQUE = 'tc_consults_office_case_unique';
const CONSENT_CHECK = 'tc_gallery_cases_consent_check';

/** Equal to CONSULT_SECTIONS in shared/tc/contract.ts (pinned by the migration test). */
const CHECKS = Object.freeze({
  tc_consults_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
  tc_consults_version_check: 'version >= 1',
  tc_consults_sections_check:
    "sections_on <@ ARRAY['images', 'found', 'wait', 'new_smile', 'patients_like_you', 'plan', 'investment', 'next_step']::text[] AND array_position(sections_on, NULL) IS NULL",
  tc_consults_findings_check:
    "CASE WHEN jsonb_typeof(findings) = 'array' THEN jsonb_array_length(findings) <= 20 ELSE false END",
  tc_consults_gallery_picks_check: 'cardinality(gallery_picks) <= 6 AND array_position(gallery_picks, NULL) IS NULL',
  tc_consults_financing_check:
    "CASE WHEN jsonb_typeof(financing_choices) = 'array' THEN jsonb_array_length(financing_choices) <= 4 ELSE false END",
  tc_consults_next_step_check: 'char_length(next_step) <= 500',
  tc_consults_presenter_notes_check: 'char_length(presenter_notes) <= 2000',
  tc_consults_created_by_check: 'char_length(btrim(created_by)) BETWEEN 1 AND 320',
  tc_consults_updated_by_check: 'char_length(btrim(updated_by)) BETWEEN 1 AND 320',
});

const CONSENT_RULE =
  'consent_on_file = (consent_by IS NOT NULL) AND consent_on_file = (consent_at IS NOT NULL)';

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.sql('CREATE EXTENSION IF NOT EXISTS pgcrypto;');

  // ── tc_consults ───────────────────────────────────────────────────────────
  pgm.createTable(TABLE, {
    consult_id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    office_id: { type: 'text', notNull: true },
    case_id: { type: 'uuid', notNull: true },
    version: { type: 'integer', notNull: true },
    sections_on: { type: 'text[]', notNull: true },
    /** PHI-capable. Never copied into audit_log. */
    findings: { type: 'jsonb', notNull: true, default: pgm.func("'[]'::jsonb") },
    gallery_picks: { type: 'uuid[]', notNull: true, default: pgm.func("'{}'::uuid[]") },
    financing_choices: { type: 'jsonb', notNull: true, default: pgm.func("'[]'::jsonb") },
    show_pay_in_full: { type: 'boolean', notNull: true, default: true },
    next_step: { type: 'text', notNull: true, default: '' },
    /** PRIVATE to the presenter. PHI-capable. Never copied into audit_log. */
    presenter_notes: { type: 'text', notNull: true, default: '' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    created_by: { type: 'text', notNull: true },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_by: { type: 'text', notNull: true },
  });
  for (const [name, check] of Object.entries(CHECKS)) {
    pgm.addConstraint(TABLE, name, { check });
  }
  pgm.addConstraint(TABLE, CASE_UNIQUE, { unique: ['office_id', 'case_id'] });
  pgm.addConstraint(TABLE, CASE_FK, {
    foreignKeys: {
      columns: ['office_id', 'case_id'],
      references: 'tc_cases(office_id, case_id)',
      onDelete: 'CASCADE',
    },
  });

  // ── tc_gallery_cases: the consent mark ────────────────────────────────────
  pgm.addColumns(GALLERY, {
    consent_on_file: { type: 'boolean', notNull: true, default: false },
    consent_by: { type: 'text' },
    consent_at: { type: 'timestamptz' },
  });
  pgm.addConstraint(GALLERY, CONSENT_CHECK, { check: CONSENT_RULE });

  // ── App-role grants ───────────────────────────────────────────────────────
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${TABLE} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE ${TABLE} TO %I', r);
      ELSE
        RAISE NOTICE '${TABLE}: app role % absent; grants SKIPPED', r;
      END IF;
    END $$;
  `);
};

/** down()'s guard, as its own statement so a verifier can run it verbatim. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF to_regclass('public.${TABLE}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${TABLE}) THEN
        RAISE EXCEPTION '${TABLE} holds saved consults: a rollback will not drop them. Move the rows out by hand first.'
          USING ERRCODE = 'restrict_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = '${GALLERY}' AND column_name = 'consent_on_file')
         AND EXISTS (SELECT 1 FROM ${GALLERY} WHERE consent_on_file) THEN
        RAISE EXCEPTION '${GALLERY} holds consent marks: a rollback will not drop them. Record them elsewhere first.'
          USING ERRCODE = 'restrict_violation';
      END IF;
    END $$;
  `;

/**
 * Refuses while a consult or a consent mark exists, then removes the slice.
 *
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(DOWN_GUARD);
  pgm.dropConstraint(GALLERY, CONSENT_CHECK, { ifExists: true });
  pgm.dropColumns(GALLERY, ['consent_at', 'consent_by', 'consent_on_file'], { ifExists: true });
  pgm.dropTable(TABLE, { ifExists: true });
};

exports.TABLE = TABLE;
exports.GALLERY = GALLERY;
exports.CHECKS = CHECKS;
exports.CASE_FK = CASE_FK;
exports.CASE_UNIQUE = CASE_UNIQUE;
exports.CONSENT_CHECK = CONSENT_CHECK;
exports.CONSENT_RULE = CONSENT_RULE;
exports.DOWN_GUARD = DOWN_GUARD;
