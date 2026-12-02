'use strict';

/**
 * hyg_note_lines — each office's own wording for a Done-today item (HN-1).
 *
 * One row per office and trigger, at most. When a hygienist ticks a Done-today
 * chip whose trigger has an ON row here, the visit note prints the row's line
 * (shared/hyg/noteTemplates.ts renderVisitNote). The line reaches Open Dental
 * only inside the note a human previews and Sends — this table is never read
 * by anything that writes to Open Dental on its own.
 *
 *   office_id    the office (MT-2b2 FORMAT check, never a list of offices)
 *   trigger      the Done-today item, from a CLOSED list spelled inline below;
 *                shared/hyg/noteLines.ts HYG_NOTE_LINE_TRIGGERS is the same
 *                list and hygNoteLinesMigration.test.js pins the two equal
 *   line_text    the wording: 1–200 characters, one line, no control chars
 *   enabled      prints only while true; DEFAULT false
 *   updated_at, updated_by
 *
 * NOTHING IS SEEDED: no office has a line until an admin saves one.
 *
 * carein_app gets SELECT, INSERT, UPDATE — no DELETE: a line is switched off,
 * or its text replaced, never removed.
 *
 * Not patient data: a line is the practice's own wording.
 *
 * CHECK literals are inline (house rule). Each CHECK is two-valued: every
 * column it reads is NOT NULL, so none can evaluate to NULL and slip through
 * (RCM_POSTING §15).
 *
 * NUMBERING (assigned): 1795900000000 is #369 (merged); 1796100000000 is
 * feature/referral-requested-items (#370), which merges first. This sorts
 * strictly above both: 1796200000000. The migrator refuses a lower number
 * applied after a higher one.
 *
 * Proven against real Postgres by scripts/hyg-note-lines-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[hyg_note_lines migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const TABLE = 'hyg_note_lines';
exports.TABLE = TABLE;

const CHECKS = {
  hyg_note_lines_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
  hyg_note_lines_trigger_check:
    "trigger IN ('prophy', 'srp', 'add-pmt', 'laser', 'fluoride', 'sealants', 'irrigation', 'ofi', 'd4346', 'fmd', 'fine-scale')",
  // char_length, not length: the cap is characters. The class is every C0
  // control (which includes CR, LF and tab) and DEL.
  hyg_note_lines_text_check:
    "char_length(line_text) BETWEEN 1 AND 200 AND btrim(line_text) <> '' AND line_text !~ '[\\x01-\\x1f\\x7f]'",
  hyg_note_lines_updated_by_check: "char_length(btrim(updated_by)) BETWEEN 1 AND 320",
};
exports.CHECKS = CHECKS;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.createTable(TABLE, {
    office_id: { type: 'text', notNull: true },
    trigger: { type: 'text', notNull: true },
    line_text: { type: 'text', notNull: true },
    enabled: { type: 'boolean', notNull: true, default: false },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_by: { type: 'text', notNull: true },
  });
  pgm.addConstraint(TABLE, 'hyg_note_lines_pkey', { primaryKey: ['office_id', 'trigger'] });
  for (const [name, check] of Object.entries(CHECKS)) {
    pgm.addConstraint(TABLE, name, { check });
  }

  // ── carein_app grant (tc_schema's mechanism; no DELETE) ──────────────────
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${TABLE} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE ${TABLE} TO %I', r);
      ELSE
        RAISE NOTICE '${TABLE}: app role % absent; grant SKIPPED', r;
      END IF;
    END $$;
  `);
};

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.dropTable(TABLE, { ifExists: true });
};
