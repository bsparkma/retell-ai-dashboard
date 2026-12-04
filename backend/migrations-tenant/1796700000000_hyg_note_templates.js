'use strict';

/**
 * hyg_note_templates + hyg_note_template_editors — hygiene note templates as
 * versioned data per office (TE-1).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * hyg_note_templates — every kept version of one office's template
 * ═════════════════════════════════════════════════════════════════════════════
 * The shipped templates live in code (new-dashboard/shared/hyg/noteTemplates.ts
 * NOTE_TEMPLATES) and stay the default. An office that changes the wording,
 * order or spacing of a visit type's note gets a ROW here; the NEWEST row for
 * (office, visit type) is what that office's note is made from. Saving goes
 * live — there is no approval step — and every save is a kept version.
 *
 *   template_id            the row
 *   office_id              the office (MT-2b2 FORMAT check, never a list)
 *   visit_type             a LIVE visit type (inline list below; the retired
 *                          per-quad SRP types keep their shipped template)
 *   version                1, 2, 3 … per (office, visit type); UNIQUE together.
 *                          The store inserts COALESCE(MAX)+1 with ON CONFLICT
 *                          DO NOTHING and retries, so two saves cannot both
 *                          become version N.
 *   action                 save | restore | reset | copy
 *   lines                  the template's NoteLine[] as jsonb — NULL ONLY for
 *                          a reset, which means "use the shipped template"
 *                          (CHECK, both ways)
 *   restored_from_version  set ONLY on a restore: the earlier version copied
 *   copied_from_office     set ONLY on a copy: the office it came from (never
 *                          this office)
 *   created_at, created_by when, and the SSO identity that did it
 *
 * APPEND-ONLY, BY THE DATABASE:
 *   - carein_app gets SELECT and INSERT only. No UPDATE, no DELETE.
 *   - a trigger refuses UPDATE and DELETE outright for every role, so even the
 *     owner cannot rewrite a version a note was made from (cf. the #352
 *     addendum table's write-once trigger).
 *   - down() REFUSES while any row exists.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * hyg_note_template_editors — the per-user "Can edit hygiene note templates"
 * ═════════════════════════════════════════════════════════════════════════════
 * Practice admins may always edit. Anyone else needs this grant, which an
 * admin sets on the Users page (both doors, the #304 signature pattern: the
 * person is the app_user row's own email, read server-side). TENANT-side, so it
 * needs no control-plane migration: a practice's grant lives in the practice's
 * own database beside the templates it governs.
 *
 *   email       the app_user email, lower-cased and trimmed (CHECK)
 *   granted     true / false. There is no delete: revoking sets false.
 *   updated_at, updated_by  when and who
 *
 * carein_app gets SELECT, INSERT and UPDATE of (granted, updated_at,
 * updated_by) only — a column grant. No DELETE, and the email cannot be
 * rewritten into someone else's.
 *
 * A disabled user's grant is IGNORED at use: tenantContext resolves a disabled
 * account to no role, so it is refused before the grant is ever read.
 *
 * CHECK LITERALS ARE INLINE (house rule). Each CHECK is two-valued: every
 * column it reads is NOT NULL or tested with IS NULL first, and the jsonb
 * array length is read under a CASE (jsonb_array_length RAISES on a
 * non-array), so none can evaluate to NULL and slip through (RCM_POSTING §15).
 *
 * NUMBERING: the newest tenant migration on origin/develop when this was
 * written was HM-1's 1796600000000 (#382); this sorts strictly after it.
 *
 * PHI: none. Template wording is the practice's own boilerplate, never a
 * patient's; emails are staff identities. Audit rows never carry the wording.
 *
 * Proven against real Postgres by scripts/hyg-note-templates-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[hyg_note_templates migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const TABLE = 'hyg_note_templates';
const EDITORS = 'hyg_note_template_editors';

/**
 * The LIVE visit types (contract VISIT_TYPES minus RETIRED_VISIT_TYPES), inline.
 * The verifier pins this list to the contract's.
 */
const EDITABLE_VISIT_TYPES = Object.freeze([
  'adult_prophy_np',
  'adult_prophy_recall',
  'child_prophy_np',
  'child_prophy_recall',
  'perio_maint',
  'srp',
  'sealant',
  'laser',
  'fmd',
  'd4346',
  'fl2',
]);

const CHECKS = Object.freeze({
  hyg_note_templates_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
  hyg_note_templates_visit_type_check:
    "visit_type IN ('adult_prophy_np', 'adult_prophy_recall', 'child_prophy_np', 'child_prophy_recall', " +
    "'perio_maint', 'srp', 'sealant', 'laser', 'fmd', 'd4346', 'fl2')",
  hyg_note_templates_version_check: 'version >= 1',
  hyg_note_templates_action_check: "action IN ('save', 'restore', 'reset', 'copy')",
  // NULL lines <=> a reset. Both sides are two-valued (IS NULL is never NULL).
  hyg_note_templates_lines_reset_check: "(action = 'reset') = (lines IS NULL)",
  hyg_note_templates_lines_shape_check:
    "lines IS NULL OR (CASE WHEN jsonb_typeof(lines) = 'array' THEN jsonb_array_length(lines) BETWEEN 1 AND 80 ELSE false END)",
  hyg_note_templates_restore_check: "(action = 'restore') = (restored_from_version IS NOT NULL)",
  hyg_note_templates_restore_version_check:
    'restored_from_version IS NULL OR (restored_from_version >= 1 AND restored_from_version < version)',
  hyg_note_templates_copy_check: "(action = 'copy') = (copied_from_office IS NOT NULL)",
  hyg_note_templates_copy_office_check:
    "copied_from_office IS NULL OR (copied_from_office ~ '^[a-z][a-z0-9_-]{1,31}$' AND copied_from_office <> office_id)",
  hyg_note_templates_created_by_check: 'char_length(btrim(created_by)) BETWEEN 1 AND 320',
});

const EDITOR_CHECKS = Object.freeze({
  hyg_note_template_editors_email_check:
    "email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 320 AND position('@' in email) > 1",
  hyg_note_template_editors_updated_by_check: 'char_length(btrim(updated_by)) BETWEEN 1 AND 320',
});

const WRITE_ONCE_FN = 'hyg_note_templates_write_once';

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.sql('CREATE EXTENSION IF NOT EXISTS pgcrypto;');

  // ── hyg_note_templates ────────────────────────────────────────────────────
  pgm.createTable(TABLE, {
    template_id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    office_id: { type: 'text', notNull: true },
    visit_type: { type: 'text', notNull: true },
    version: { type: 'integer', notNull: true },
    action: { type: 'text', notNull: true },
    /** The practice's own wording. Never PHI. NULL only for a reset. */
    lines: { type: 'jsonb' },
    restored_from_version: { type: 'integer' },
    copied_from_office: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    /** Staff identity, never patient identity. */
    created_by: { type: 'text', notNull: true },
  });
  for (const [name, check] of Object.entries(CHECKS)) {
    pgm.addConstraint(TABLE, name, { check });
  }
  pgm.addConstraint(TABLE, 'hyg_note_templates_version_unique', {
    unique: ['office_id', 'visit_type', 'version'],
  });

  // ── Every version is final ────────────────────────────────────────────────
  pgm.sql(`
    CREATE FUNCTION ${WRITE_ONCE_FN}() RETURNS trigger
    LANGUAGE plpgsql AS $fn$
    BEGIN
      RAISE EXCEPTION 'hyg_note_templates: a template version is final - save a new version instead'
        USING ERRCODE = 'check_violation';
    END
    $fn$;
  `);
  pgm.sql(`
    CREATE TRIGGER ${WRITE_ONCE_FN}
      BEFORE UPDATE OR DELETE ON ${TABLE}
      FOR EACH ROW EXECUTE FUNCTION ${WRITE_ONCE_FN}();
  `);

  // ── hyg_note_template_editors ─────────────────────────────────────────────
  pgm.createTable(EDITORS, {
    email: { type: 'text', primaryKey: true },
    granted: { type: 'boolean', notNull: true },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_by: { type: 'text', notNull: true },
  });
  for (const [name, check] of Object.entries(EDITOR_CHECKS)) {
    pgm.addConstraint(EDITORS, name, { check });
  }

  // ── App-role grants ───────────────────────────────────────────────────────
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${TABLE} FROM PUBLIC';
      EXECUTE 'REVOKE ALL ON TABLE ${EDITORS} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${TABLE} TO %I', r);
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${EDITORS} TO %I', r);
        EXECUTE format('GRANT UPDATE (granted, updated_at, updated_by) ON TABLE ${EDITORS} TO %I', r);
      ELSE
        RAISE NOTICE '${TABLE}: app role % absent; grants SKIPPED', r;
      END IF;
    END $$;
  `);
};

/** down()'s guard, as its own statement so the verifier can run it verbatim. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF to_regclass('public.${TABLE}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${TABLE}) THEN
        RAISE EXCEPTION '${TABLE} holds template versions: a rollback will not drop them. Move the rows out by hand first.'
          USING ERRCODE = 'restrict_violation';
      END IF;
      IF to_regclass('public.${EDITORS}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${EDITORS}) THEN
        RAISE EXCEPTION '${EDITORS} holds grants: a rollback will not drop them. Move the rows out by hand first.'
          USING ERRCODE = 'restrict_violation';
      END IF;
    END $$;
  `;

/**
 * Refuses while any row exists in either table, then removes the slice.
 *
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(DOWN_GUARD);
  pgm.dropTable(EDITORS, { ifExists: true });
  // The trigger leaves with its table; then the function it called.
  pgm.dropTable(TABLE, { ifExists: true });
  pgm.sql(`DROP FUNCTION IF EXISTS ${WRITE_ONCE_FN}();`);
};

exports.TABLE = TABLE;
exports.EDITORS = EDITORS;
exports.CHECKS = CHECKS;
exports.EDITOR_CHECKS = EDITOR_CHECKS;
exports.EDITABLE_VISIT_TYPES = EDITABLE_VISIT_TYPES;
exports.DOWN_GUARD = DOWN_GUARD;
