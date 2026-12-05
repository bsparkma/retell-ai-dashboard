'use strict';

/**
 * tc_consult_blocks + the consult's case type, personal note and blocks —
 * the Consult Builder's templates (CB-T).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_consult_blocks — what ONE office has done to a content block
 * ═════════════════════════════════════════════════════════════════════════════
 * CareIN ships a library of patient-facing content blocks in code
 * (shared/tc/consultContent.ts SHIPPED_CONSULT_BLOCKS). This table holds only
 * what an office has DONE: approved CareIN's wording as-is, saved its own
 * wording, added a block of its own, or disabled one. No row = the office has
 * not acted on that block: CareIN's wording, NOT approved, so not usable.
 *
 *   office_id      the office (MT-2b2 FORMAT check, never a list)
 *   block_key      the block (slug). PRIMARY KEY (office_id, block_key).
 *   source         'shipped' (an overlay on one of CareIN's blocks) or
 *                  'custom' (a block this office added; key custom_<12 hex>)
 *   kind           intro | education | if_we_wait | next_steps (equal to
 *                  CONSULT_BLOCK_KINDS; pinned by the migration test)
 *   case_types     the case types a CUSTOM block fits (1..7 of the seven,
 *                  no NULL). A shipped overlay stores '{}': its case types
 *                  are CareIN's, from code.
 *   own_content    the office's own wording (jsonb object, PHI-free by
 *                  design: patient-facing education, not about any patient).
 *                  NULL = CareIN's wording. Required for a custom block.
 *   disabled       hidden from coordinators (boolean NOT NULL)
 *   approved       whether the office approved the wording it approved
 *   approved_hash  sha-256 hex of the wording that was approved
 *                  (consultBlockContentHash). The SERVER treats a block as
 *                  approved only while this equals the hash of the wording
 *                  NOW, so an approval of CareIN's old wording never carries
 *                  over to a changed release.
 *   approved_by/at who and when
 *   version        1, 2, 3 … — optimistic concurrency for the library page
 *   created_at/by, updated_at/by
 *
 * CHECK LITERALS ARE INLINE (house rule) and each is two-valued: the NOT NULL
 * columns cannot make one NULL, and every nullable column is read under
 * IS [NOT] NULL or with an OR whose other side decides.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_consults — three new columns
 * ═════════════════════════════════════════════════════════════════════════════
 *   case_type      NULL until the coordinator picks one; else one of the seven
 *   personal_note  text NOT NULL DEFAULT '' (0..600), shown to the patient
 *   block_keys     text[] NOT NULL DEFAULT '{}' (0..7), ordered, no NULL,
 *                  every element a block-key slug; empty while case_type is
 *                  NULL. An array cannot carry an FK: the route refuses an
 *                  unknown / unapproved / disabled / ill-fitting block and the
 *                  read drops one that has since become unusable.
 *
 * Existing consults stay valid with no rewrite: the defaults fill the new
 * columns (no case type, no note, no blocks).
 *
 * The sections CHECK is replaced: CONSULT_SECTIONS gains 'intro' (Welcome)
 * and 'education' (About your treatment). The new list is a superset, so
 * every stored sections_on still passes.
 *
 * GRANTS: carein_app gets SELECT, INSERT, UPDATE on tc_consult_blocks. No
 * DELETE: "Use CareIN's wording" and "Disable" are UPDATEs, and nothing in
 * this slice deletes a block.
 *
 * DOWN refuses (RAISE) while any office block row exists, or any consult uses
 * a column or section this migration added (case type, note, blocks, or the
 * Welcome / About your treatment / If we wait sections — the last because
 * CB-1's contract treats 'wait' as coming soon and would refuse to read it).
 *
 * NUMBERING: the newest tenant migration on origin/develop when this was
 * written was CB-1's 1796800000000; this sorts strictly after it.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[tc_consult_blocks migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const TABLE = 'tc_consult_blocks';
const CONSULTS = 'tc_consults';
const PK = 'tc_consult_blocks_pkey';
const SECTIONS_CHECK = 'tc_consults_sections_check';

/** Equal to CONSULT_CASE_TYPES / CONSULT_BLOCK_KINDS / caps in the contract (pinned by the test). */
const CASE_TYPES_SQL =
  "ARRAY['implant', 'clear_aligners', 'crown_bridge', 'perio', 'sleep_appliance', 'general_restorative', 'smile_makeover']::text[]";

const CHECKS = Object.freeze({
  tc_consult_blocks_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
  tc_consult_blocks_key_check: "block_key ~ '^[a-z][a-z0-9_]{2,47}$'",
  tc_consult_blocks_source_check: "source IN ('shipped', 'custom')",
  tc_consult_blocks_kind_check: "kind IN ('intro', 'education', 'if_we_wait', 'next_steps')",
  tc_consult_blocks_case_types_check: `case_types <@ ${CASE_TYPES_SQL} AND array_position(case_types, NULL) IS NULL AND CASE WHEN source = 'custom' THEN cardinality(case_types) BETWEEN 1 AND 7 ELSE cardinality(case_types) = 0 END`,
  tc_consult_blocks_content_check:
    "(own_content IS NULL OR jsonb_typeof(own_content) = 'object') AND (source <> 'custom' OR own_content IS NOT NULL)",
  tc_consult_blocks_approval_check:
    'approved = (approved_hash IS NOT NULL) AND approved = (approved_by IS NOT NULL) AND approved = (approved_at IS NOT NULL)',
  tc_consult_blocks_approved_hash_check: "approved_hash IS NULL OR approved_hash ~ '^[0-9a-f]{64}$'",
  tc_consult_blocks_approved_by_check: 'approved_by IS NULL OR char_length(btrim(approved_by)) BETWEEN 1 AND 320',
  tc_consult_blocks_version_check: 'version >= 1',
  tc_consult_blocks_created_by_check: 'char_length(btrim(created_by)) BETWEEN 1 AND 320',
  tc_consult_blocks_updated_by_check: 'char_length(btrim(updated_by)) BETWEEN 1 AND 320',
});

const CONSULT_CHECKS = Object.freeze({
  tc_consults_case_type_check: `case_type IS NULL OR case_type = ANY (${CASE_TYPES_SQL})`,
  tc_consults_personal_note_check: 'char_length(personal_note) <= 600',
  tc_consults_block_keys_check:
    "cardinality(block_keys) <= 7 AND array_position(block_keys, NULL) IS NULL AND array_to_string(block_keys, ',') ~ '^([a-z][a-z0-9_]{2,47}(,|$))*$' AND (case_type IS NOT NULL OR cardinality(block_keys) = 0)",
});

/** CB-1's list (restored by down) and the new one (equal to CONSULT_SECTIONS). */
const OLD_SECTIONS_RULE =
  "sections_on <@ ARRAY['images', 'found', 'wait', 'new_smile', 'patients_like_you', 'plan', 'investment', 'next_step']::text[] AND array_position(sections_on, NULL) IS NULL";
const NEW_SECTIONS_RULE =
  "sections_on <@ ARRAY['intro', 'images', 'found', 'education', 'wait', 'new_smile', 'patients_like_you', 'plan', 'investment', 'next_step']::text[] AND array_position(sections_on, NULL) IS NULL";

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  // ── tc_consult_blocks ─────────────────────────────────────────────────────
  pgm.createTable(TABLE, {
    office_id: { type: 'text', notNull: true },
    block_key: { type: 'text', notNull: true },
    source: { type: 'text', notNull: true },
    kind: { type: 'text', notNull: true },
    case_types: { type: 'text[]', notNull: true, default: pgm.func("'{}'::text[]") },
    own_content: { type: 'jsonb' },
    disabled: { type: 'boolean', notNull: true, default: false },
    approved: { type: 'boolean', notNull: true, default: false },
    approved_hash: { type: 'text' },
    approved_by: { type: 'text' },
    approved_at: { type: 'timestamptz' },
    version: { type: 'integer', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    created_by: { type: 'text', notNull: true },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_by: { type: 'text', notNull: true },
  });
  pgm.addConstraint(TABLE, PK, { primaryKey: ['office_id', 'block_key'] });
  for (const [name, check] of Object.entries(CHECKS)) {
    pgm.addConstraint(TABLE, name, { check });
  }

  // ── tc_consults: case type, personal note, blocks; the wider section list ──
  pgm.addColumns(CONSULTS, {
    case_type: { type: 'text' },
    personal_note: { type: 'text', notNull: true, default: '' },
    block_keys: { type: 'text[]', notNull: true, default: pgm.func("'{}'::text[]") },
  });
  for (const [name, check] of Object.entries(CONSULT_CHECKS)) {
    pgm.addConstraint(CONSULTS, name, { check });
  }
  pgm.dropConstraint(CONSULTS, SECTIONS_CHECK);
  pgm.addConstraint(CONSULTS, SECTIONS_CHECK, { check: NEW_SECTIONS_RULE });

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
        RAISE EXCEPTION '${TABLE} holds office content approvals and wording: a rollback will not drop them. Move the rows out by hand first.'
          USING ERRCODE = 'restrict_violation';
      END IF;
      IF EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = '${CONSULTS}' AND column_name = 'block_keys')
         AND EXISTS (SELECT 1 FROM ${CONSULTS}
                      WHERE case_type IS NOT NULL OR personal_note <> '' OR cardinality(block_keys) > 0
                         OR sections_on && ARRAY['intro', 'education', 'wait']::text[]) THEN
        RAISE EXCEPTION '${CONSULTS} holds case types, personal notes, content blocks or new sections: a rollback will not drop them.'
          USING ERRCODE = 'restrict_violation';
      END IF;
    END $$;
  `;

/**
 * Refuses while anything this slice added holds data, then removes the slice.
 *
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(DOWN_GUARD);
  pgm.dropConstraint(CONSULTS, SECTIONS_CHECK, { ifExists: true });
  pgm.addConstraint(CONSULTS, SECTIONS_CHECK, { check: OLD_SECTIONS_RULE });
  for (const name of Object.keys(CONSULT_CHECKS)) {
    pgm.dropConstraint(CONSULTS, name, { ifExists: true });
  }
  pgm.dropColumns(CONSULTS, ['block_keys', 'personal_note', 'case_type'], { ifExists: true });
  pgm.dropTable(TABLE, { ifExists: true });
};

exports.TABLE = TABLE;
exports.CONSULTS = CONSULTS;
exports.PK = PK;
exports.SECTIONS_CHECK = SECTIONS_CHECK;
exports.CHECKS = CHECKS;
exports.CONSULT_CHECKS = CONSULT_CHECKS;
exports.OLD_SECTIONS_RULE = OLD_SECTIONS_RULE;
exports.NEW_SECTIONS_RULE = NEW_SECTIONS_RULE;
exports.DOWN_GUARD = DOWN_GUARD;
