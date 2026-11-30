'use strict';

/**
 * Referral forms + "sent another way" (feature/referral-forms-nudge).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * PART 1 — tc_referral_directory_forms (RF-1)
 * ═════════════════════════════════════════════════════════════════════════════
 * A specialist's own BLANK referral form or card, uploaded against their
 * directory entry, so whoever drafts a referral can see what that office asks
 * for. The bytes live in R4's private Blob container (tc-referrals), served
 * only through the authenticated, audited backend route; this table is the
 * metadata.
 *
 *   form_id       uuid, the row
 *   office_id     whose directory (server-derived; the MT-2b2 format check)
 *   entry_id      which specialist — FK to tc_referral_directory(office_id,
 *                 entry_id), so a form can never point at another office's
 *                 entry
 *   version       1, 2, 3 … per entry. The CURRENT form is the highest one.
 *   file_name     sanitized display name, 1–150 characters
 *   content_type  application/pdf | image/png | image/jpeg (sniffed from the
 *                 bytes), equal to TC_REFERRAL_DIRECTORY_FORM_TYPES
 *   size_bytes    1 … 10 MB, equal to TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES
 *   blob_key      where the bytes are; never leaves the server
 *   uploaded_by, uploaded_at
 *
 * VERSIONED, NEVER DELETED. Replacing a form inserts the next version; the old
 * row stays exactly as it was. The app role gets SELECT and INSERT ONLY — no
 * UPDATE, no DELETE — so "never deleted, never rewritten" is a property of the
 * grant, not of the code. UNIQUE (office_id, entry_id, version) makes two
 * replacements racing for the same version number fail rather than both land.
 * The FK has no ON DELETE: a specialist with a form on file cannot be deleted
 * from the directory (mark them inactive), and the route says so first.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * PART 2 — tc_referral_events.sent_method (RF-1b)
 * ═════════════════════════════════════════════════════════════════════════════
 * When staff mark a referral sent by hand, they may say HOW: their_website |
 * fax | phone | hand_delivered | other (equal to TC_REFERRAL_SENT_METHODS).
 * Nullable, no backfill: NULL on every row before this and on every row that
 * is not a mark_sent. The note (the existing `note` column) carries the free
 * text, as it always has.
 *
 *   tc_referral_events_sent_method_check — NULL, or one of the five on a
 *   `mark_sent` row. WRITTEN NULL-SAFE (the #359 lesson: a CHECK that
 *   evaluates to NULL PASSES): `verb IS NOT NULL AND verb = 'mark_sent'` is
 *   two-valued, so a method on a row with a NULL verb is REFUSED, not waved
 *   through.
 *
 * No new verb, no new status, so the verb and status CHECKs are untouched.
 *
 * CHECK LITERALS INLINE (house rule). No CHECK names an office key: the office
 * CHECK is the MT-2b2 format check (1795000000000).
 *
 * GRANTS: carein_app gets SELECT, INSERT on the new table in this migration.
 * tc_referral_events' existing table grant covers the new column.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time
 * was 1795600000000_tc_messages_scheduled.js (PR #360); 1795700000000 sorts
 * after it. Re-checked at push (see docs/reports/feature-referral-forms-nudge.md).
 *
 * Proven against real Postgres by scripts/referral-forms-nudge-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const FORMS = 'tc_referral_directory_forms';
const EVENTS = 'tc_referral_events';
const VERSION_UNIQUE = 'tc_referral_directory_forms_entry_version_unique';
const ENTRY_FK = 'tc_referral_directory_forms_entry_fk';
const SENT_METHOD_CHECK = 'tc_referral_events_sent_method_check';

const FORM_CHECKS = {
  tc_referral_directory_forms_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
  tc_referral_directory_forms_version_check: 'version >= 1',
  tc_referral_directory_forms_file_name_check: 'char_length(btrim(file_name)) BETWEEN 1 AND 150',
  tc_referral_directory_forms_content_type_check:
    "content_type IN ('application/pdf', 'image/png', 'image/jpeg')",
  tc_referral_directory_forms_size_check: 'size_bytes BETWEEN 1 AND 10485760',
  tc_referral_directory_forms_blob_key_check: 'char_length(blob_key) > 0',
  tc_referral_directory_forms_uploaded_by_check: 'char_length(uploaded_by) > 0',
};

const SENT_METHOD_RULE =
  "sent_method IS NULL OR (verb IS NOT NULL AND verb = 'mark_sent' AND sent_method IN ('their_website', 'fax', 'phone', 'hand_delivered', 'other'))";

exports.APP_ROLE = APP_ROLE;
exports.FORMS = FORMS;
exports.EVENTS = EVENTS;
exports.VERSION_UNIQUE = VERSION_UNIQUE;
exports.ENTRY_FK = ENTRY_FK;
exports.SENT_METHOD_CHECK = SENT_METHOD_CHECK;
exports.FORM_CHECKS = FORM_CHECKS;
exports.SENT_METHOD_RULE = SENT_METHOD_RULE;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  // ── Part 1 ────────────────────────────────────────────────────────────────
  pgm.createTable(FORMS, {
    form_id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    office_id: { type: 'text', notNull: true },
    entry_id: { type: 'uuid', notNull: true },
    version: { type: 'integer', notNull: true },
    file_name: { type: 'text', notNull: true },
    content_type: { type: 'text', notNull: true },
    size_bytes: { type: 'integer', notNull: true },
    blob_key: { type: 'text', notNull: true },
    uploaded_by: { type: 'text', notNull: true },
    uploaded_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint(FORMS, ENTRY_FK, {
    foreignKeys: {
      columns: ['office_id', 'entry_id'],
      references: 'tc_referral_directory(office_id, entry_id)',
    },
  });
  pgm.addConstraint(FORMS, VERSION_UNIQUE, { unique: ['office_id', 'entry_id', 'version'] });
  for (const [name, check] of Object.entries(FORM_CHECKS)) {
    pgm.addConstraint(FORMS, name, { check });
  }
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${FORMS} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${FORMS} TO %I', r);
      ELSE
        RAISE NOTICE '${FORMS}: app role % absent; grant SKIPPED', r;
      END IF;
    END $$;
  `);

  // ── Part 2 ────────────────────────────────────────────────────────────────
  pgm.addColumns(EVENTS, { sent_method: { type: 'text' } });
  pgm.addConstraint(EVENTS, SENT_METHOD_CHECK, { check: SENT_METHOD_RULE });
};

/**
 * Part 2 comes off cleanly: the method's label is also in the row's note
 * ("Sent outside the app (Fax): …"), so nothing a person reads is lost.
 *
 * Part 1 REFUSES while any form is on file: each row points at a stored file,
 * and dropping the table would orphan every one of them with no record of
 * whose it was. Empty, it is removed.
 *
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.dropConstraint(EVENTS, SENT_METHOD_CHECK, { ifExists: true });
  pgm.dropColumns(EVENTS, ['sent_method'], { ifExists: true });
  pgm.sql(`
    DO $$
    BEGIN
      IF to_regclass('public.${FORMS}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${FORMS}) THEN
        RAISE EXCEPTION '${FORMS} still holds specialist forms; refusing to drop it (each row points at a stored file)';
      END IF;
    END $$;
  `);
  pgm.dropTable(FORMS, { ifExists: true });
};
