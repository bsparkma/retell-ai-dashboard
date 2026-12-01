'use strict';

/**
 * What a specialist asks for, and the referral's checklist
 * (feature/referral-requested-items, RF-2).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * PART 1 — tc_referral_directory.requested_items
 * ═════════════════════════════════════════════════════════════════════════════
 * Per specialist: which of a FIXED list of ten things they ask to receive with
 * a referral (PA X-rays, bitewings, a CBCT, a medication list …). Ticked in
 * Administration → Referrals.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * PART 2 — tc_referrals.requested_items_confirmed
 * ═════════════════════════════════════════════════════════════════════════════
 * Per referral: which of the chosen specialist's asked-for items whoever
 * drafted it confirmed are going. The SERVER keeps only keys in the chosen
 * entry's requested_items at save time; that rule needs a second table, so it
 * lives in the route, not in a CHECK. A reminder, never a gate: submitting with
 * items unticked is allowed.
 *
 * Both columns: text[] NOT NULL DEFAULT '{}' — additive; every existing row
 * reads as "asks for nothing" / "nothing confirmed", which is the truth.
 *
 * THE CHECK (both columns, the same ten literals INLINE, house rule):
 *   col <@ ARRAY['pa_xrays', …]::text[] — every element is one of the ten.
 *   NULL-SAFE: the column is NOT NULL, and a NULL ELEMENT is refused too
 *   (`ARRAY[NULL]::text[] <@ ARRAY['pa_xrays']` is false, not NULL — proven
 *   against real Postgres by the verify script).
 *   COALESCE(array_ndims(col), 1) = 1 — one-dimensional ('{}' has no
 *   dimensions, so it reads as 1). Without it '{{pa_xrays}}' would pass `<@`,
 *   which compares elements and ignores shape.
 * Duplicates are refused by the zod contract (a 400), not here.
 *
 * NEVER SENT. Neither column is read by the email send, the letter, the secure
 * referral page or any audit detail.
 *
 * GRANTS: none added. Both tables got TABLE-level SELECT, INSERT, UPDATE,
 * DELETE to the app role in 1791800000000_tc_referrals.js, and a table-level
 * grant covers columns added later; the verify script proves the app role can
 * read and write both new columns.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time is
 * 1795800000000_tc_referral_secure_page.js. 1795900000000 and 1796000000000 are
 * reserved for fix/referral-code-email-transactional and
 * feature/hyg-office-note-lines, which merge first; this one sorts after both.
 *
 * Proven against real Postgres by scripts/referral-requested-items-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const DIRECTORY = 'tc_referral_directory';
const REFERRALS = 'tc_referrals';
const DIRECTORY_COLUMN = 'requested_items';
const REFERRAL_COLUMN = 'requested_items_confirmed';
const DIRECTORY_CHECK = 'tc_referral_directory_requested_items_check';
const REFERRAL_CHECK = 'tc_referrals_requested_items_confirmed_check';

const ITEMS_SQL =
  "ARRAY['pa_xrays', 'bitewings', 'panoramic', 'full_mouth_xrays', 'cbct', 'perio_chart', 'photos', 'medical_history', 'medication_list', 'treatment_plan']::text[]";

const DIRECTORY_RULE = `${DIRECTORY_COLUMN} <@ ${ITEMS_SQL} AND COALESCE(array_ndims(${DIRECTORY_COLUMN}), 1) = 1`;
const REFERRAL_RULE = `${REFERRAL_COLUMN} <@ ${ITEMS_SQL} AND COALESCE(array_ndims(${REFERRAL_COLUMN}), 1) = 1`;

exports.DIRECTORY = DIRECTORY;
exports.REFERRALS = REFERRALS;
exports.DIRECTORY_COLUMN = DIRECTORY_COLUMN;
exports.REFERRAL_COLUMN = REFERRAL_COLUMN;
exports.DIRECTORY_CHECK = DIRECTORY_CHECK;
exports.REFERRAL_CHECK = REFERRAL_CHECK;
exports.DIRECTORY_RULE = DIRECTORY_RULE;
exports.REFERRAL_RULE = REFERRAL_RULE;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.addColumns(DIRECTORY, {
    [DIRECTORY_COLUMN]: { type: 'text[]', notNull: true, default: pgm.func("'{}'::text[]") },
  });
  pgm.addConstraint(DIRECTORY, DIRECTORY_CHECK, { check: DIRECTORY_RULE });

  pgm.addColumns(REFERRALS, {
    [REFERRAL_COLUMN]: { type: 'text[]', notNull: true, default: pgm.func("'{}'::text[]") },
  });
  pgm.addConstraint(REFERRALS, REFERRAL_CHECK, { check: REFERRAL_RULE });
};

/**
 * Drops both columns and their CHECKs. What is lost is a reminder list, never
 * something sent or charted: nothing outside these two columns ever held it.
 *
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.dropConstraint(REFERRALS, REFERRAL_CHECK, { ifExists: true });
  pgm.dropColumns(REFERRALS, [REFERRAL_COLUMN], { ifExists: true });
  pgm.dropConstraint(DIRECTORY, DIRECTORY_CHECK, { ifExists: true });
  pgm.dropColumns(DIRECTORY, [DIRECTORY_COLUMN], { ifExists: true });
};
