'use strict';

/**
 * CB-P2 — the OFFICE LOGO shown on the patient's treatment plan page
 * (feature/tc-plan-page-findings-logo). One new table; nothing existing
 * changes.
 *
 * tc_office_logos — at most ONE row per office: the office's CURRENT logo.
 *   The bytes live in the private print-assets Blob container
 *   (services/tc/printAssetStore.js putOfficeLogo); this row names them:
 *     blob_key      tenant/<slug>/tc/office-logo-<office>/<uuid>.<png|jpg|webp>
 *     content_type  the type the upload route found in the BYTES (PNG, JPEG or
 *                   WEBP only — never SVG), served back exactly
 *     byte_size     1 .. 500 KB
 *     logo_id       changes on every upload (the page's cache-busting version
 *                   and the audit row's resource id)
 *   A replace overwrites the row (a new logo_id and key); a remove deletes it.
 *   The old blob is left in the container (no delete permission is used —
 *   the print-template logos' rule), unreferenced.
 *
 *   A logo is not part of a sent plan's frozen snapshot: the public page reads
 *   this row for the VERSION ROW's office at view time, so a link for one
 *   office can never be handed another office's logo.
 *
 * CHECK LITERALS INLINE (house rule). The office CHECK is the MT-2b2 format
 * check, never a list of office keys. The content-type list is equal to
 * OFFICE_LOGO_CONTENT_TYPES (shared/tc/officeLogo.ts), pinned by the test.
 *
 * GRANTS: the app role may SELECT, INSERT, UPDATE the logo columns, and DELETE
 * (remove is a real delete of this one row).
 *
 * DOWN refuses while any office has a logo (an office's own uploaded asset),
 * then drops the table.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time
 * (2026-12-05, 83b40fd5) was CB-A's 1797100000000; this sorts after it.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[tc_office_logos migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const LOGOS = 'tc_office_logos';

/** Equal to OFFICE_LOGO_CONTENT_TYPES in shared/tc/officeLogo.ts (pinned by the migration test). */
const CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
/** Equal to OFFICE_LOGO_MAX_BYTES (pinned by the migration test). */
const MAX_BYTES = 512000;

/** Every CHECK this migration adds. Exported for the tests. */
const CHECKS = Object.freeze({
  tc_office_logos_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
  tc_office_logos_type_check: "content_type IN ('image/png', 'image/jpeg', 'image/webp')",
  tc_office_logos_size_check: 'byte_size BETWEEN 1 AND 512000',
  tc_office_logos_key_check: "blob_key ~ '^tenant/[a-z0-9][a-z0-9-]*/tc/office-logo-[a-z0-9-]+/[0-9a-f-]{36}[.](png|jpg|webp)$'",
  tc_office_logos_actor_check: 'char_length(btrim(updated_by)) BETWEEN 1 AND 320',
});

/** The columns the app role may UPDATE (a replace). */
const UPDATE_COLUMNS = ['logo_id', 'blob_key', 'content_type', 'byte_size', 'updated_by', 'updated_at'];

exports.APP_ROLE = APP_ROLE;
exports.LOGOS = LOGOS;
exports.CHECKS = CHECKS;
exports.CONTENT_TYPES = CONTENT_TYPES;
exports.MAX_BYTES = MAX_BYTES;
exports.UPDATE_COLUMNS = UPDATE_COLUMNS;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.createTable(LOGOS, {
    office_id: { type: 'text', primaryKey: true },
    logo_id: { type: 'uuid', notNull: true, unique: true },
    blob_key: { type: 'text', notNull: true },
    content_type: { type: 'text', notNull: true },
    byte_size: { type: 'integer', notNull: true },
    updated_by: { type: 'text', notNull: true },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  for (const [name, check] of Object.entries(CHECKS)) pgm.addConstraint(LOGOS, name, { check });

  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${LOGOS} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE ${LOGOS} TO %I', r);
        EXECUTE format('GRANT UPDATE (${UPDATE_COLUMNS.join(', ')}) ON TABLE ${LOGOS} TO %I', r);
      ELSE
        RAISE NOTICE 'tc_office_logos: app role % absent; grants SKIPPED', r;
      END IF;
    END $$;
  `);
};

/** down()'s guard, as its own statement so a verifier can run it verbatim. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF to_regclass('public.${LOGOS}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${LOGOS}) THEN
        RAISE EXCEPTION '${LOGOS} names an office''s uploaded logo: a rollback will not drop it. Remove the logos first.'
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
  pgm.dropTable(LOGOS, { ifExists: true });
};
