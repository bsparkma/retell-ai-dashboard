'use strict';

/**
 * hyg_note_lines.placement — WHERE in the visit note an office line prints (HN-1b).
 *
 *   placement   text NOT NULL DEFAULT 'under_assessment', one of a CLOSED list
 *               spelled inline below; shared/hyg/noteLines.ts
 *               HYG_NOTE_LINE_PLACEMENTS is the same list and
 *               routes/hyg/hygNoteLinePlacement.test.js pins the two equal
 *
 *     under_assessment         its own line directly under the A: line — HN-1's
 *                              position, so EVERY EXISTING ROW keeps today's
 *                              note through the default
 *     under_assessment_spaced  a blank line, then its own line, under the A: line
 *     same_line                appended to the end of the A: line
 *     above_plan               its own line directly above the plan / RTC line
 *
 * ADDITIVE: one column with a default and one CHECK. No row is rewritten by
 * hand, no other table is touched, nothing reaches Open Dental.
 *
 * GRANTS: none needed. HN-1 (1796200000000) granted carein_app SELECT, INSERT,
 * UPDATE on the TABLE, and a table-level privilege covers every column of the
 * table, including one added later. Still no DELETE.
 *
 * The CHECK is two-valued: the column is NOT NULL, so it can never evaluate to
 * NULL and slip through (RCM_POSTING §15). Literals inline (house rule).
 *
 * down() drops the CHECK and the column. A placement an admin picked is lost
 * with it; every row then prints at HN-1's position again, which is the
 * default's meaning — so no note changes shape in a way HN-1 did not already
 * render.
 *
 * NUMBERING: 1796300000000 (SP-1b, #372) is the newest tenant migration on
 * develop; no open PR holds a higher one. This sorts strictly above it.
 *
 * Proven against real Postgres by scripts/hyg-note-line-placement-verify-queries.js
 * (CI runs it after migrate), which nests SP-1b's down/up while this is down.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const TABLE = 'hyg_note_lines';
const COLUMN = 'placement';
const CHECK_NAME = 'hyg_note_lines_placement_check';
const CHECK = "placement IN ('under_assessment', 'under_assessment_spaced', 'same_line', 'above_plan')";

exports.TABLE = TABLE;
exports.COLUMN = COLUMN;
exports.CHECK_NAME = CHECK_NAME;
exports.CHECK = CHECK;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.addColumn(TABLE, {
    [COLUMN]: { type: 'text', notNull: true, default: 'under_assessment' },
  });
  pgm.addConstraint(TABLE, CHECK_NAME, { check: CHECK });
};

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.dropConstraint(TABLE, CHECK_NAME, { ifExists: true });
  pgm.dropColumn(TABLE, COLUMN, { ifExists: true });
};
