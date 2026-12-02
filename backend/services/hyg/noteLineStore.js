'use strict';

/**
 * hyg_note_lines — each office's own Done-today wording (HN-1), and where in
 * the note it prints (HN-1b, `placement`).
 *
 * Three FIXED statements, each with the office in its WHERE clause (or its
 * VALUES), so routes/hyg/hygTestUtils.js can dispatch on them and
 * scripts/hyg-note-lines-verify-queries.js can run them against the real
 * migrated schema. No Open Dental, no patient data — and no DELETE: a line is
 * switched off or its text replaced.
 *
 * The office is ALWAYS the caller's server-derived office (req.hygOffice from
 * the validated `?office=`, or the visit's own office at staging). Nothing
 * here accepts an office from a request body.
 */

const contract = require('../../hyg/contract.gen.cjs');

const SELECT_FOR_OFFICE =
  'SELECT office_id, trigger, line_text, enabled, placement, updated_at, updated_by\n' +
  '  FROM hyg_note_lines\n' +
  ' WHERE office_id = $1';

const SELECT_ONE =
  'SELECT office_id, trigger, line_text, enabled, placement, updated_at, updated_by\n' +
  '  FROM hyg_note_lines\n' +
  ' WHERE office_id = $1 AND trigger = $2';

const UPSERT =
  'INSERT INTO hyg_note_lines (office_id, trigger, line_text, enabled, updated_by, placement)\n' +
  'VALUES ($1, $2, $3, $4, $5, $6)\n' +
  'ON CONFLICT (office_id, trigger) DO UPDATE\n' +
  '   SET line_text = EXCLUDED.line_text, enabled = EXCLUDED.enabled,\n' +
  '       placement = EXCLUDED.placement,\n' +
  '       updated_by = EXCLUDED.updated_by, updated_at = now()';

/** @param {unknown} v */
function iso(v) {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * A row as the settings page's state. Rows whose trigger is not on the
 * contract's list (impossible past the CHECK) are dropped rather than shown.
 * @param {Record<string, any>} row
 */
function stateOf(row) {
  return {
    trigger: row.trigger,
    text: row.line_text,
    enabled: row.enabled === true,
    // HN-1b. NOT NULL with a CHECK past 1796400000000; read through the
    // contract's one default so a row can never surface without a placement.
    placement: contract.placementOf({ placement: row.placement ?? undefined }),
    saved: true,
    updatedAt: iso(row.updated_at),
    updatedBy: row.updated_by ?? null,
  };
}

/** @param {string} trigger */
function unsaved(trigger) {
  return {
    trigger,
    text: '',
    enabled: false,
    placement: contract.DEFAULT_HYG_NOTE_LINE_PLACEMENT,
    saved: false,
    updatedAt: null,
    updatedBy: null,
  };
}

/**
 * Every trigger for the office, in trigger order: the saved row, or an empty
 * unsaved one.
 * @param {{ query: Function }} pool
 * @param {string} office
 */
async function listForOffice(pool, office) {
  const { rows } = await pool.query(SELECT_FOR_OFFICE, [office]);
  const byTrigger = new Map(rows.filter((r) => r.office_id === office).map((r) => [r.trigger, r]));
  return contract.HYG_NOTE_LINE_TRIGGERS.map((t) => (byTrigger.has(t) ? stateOf(byTrigger.get(t)) : unsaved(t)));
}

/**
 * The office's ON lines, as renderVisitNote takes them. What the staging route
 * passes into the composer for THIS office — never another's.
 * @param {{ query: Function }} pool
 * @param {string} office
 * @returns {Promise<Array<{ trigger: string, text: string, placement: string }>>}
 */
async function onLinesFor(pool, office) {
  const lines = await listForOffice(pool, office);
  return contract.onNoteLines(lines);
}

/**
 * One row, or null.
 * @param {{ query: Function }} pool
 */
async function rowFor(pool, office, trigger) {
  const { rows } = await pool.query(SELECT_ONE, [office, trigger]);
  const row = rows.find((r) => r.office_id === office && r.trigger === trigger);
  return row ? stateOf(row) : null;
}

/**
 * Save one trigger's wording, switch and placement. Answers what was there
 * before (for the audit slug) and what is there now, READ BACK. `placement`
 * omitted is the contract default — HN-1's position.
 * @param {{ query: Function }} pool
 * @param {{ office: string, trigger: string, text: string, enabled: boolean, placement?: string, actor: string }} input
 */
async function save(pool, { office, trigger, text, enabled, placement, actor }) {
  const prior = await rowFor(pool, office, trigger);
  const where = placement === undefined ? contract.DEFAULT_HYG_NOTE_LINE_PLACEMENT : placement;
  await pool.query(UPSERT, [office, trigger, text, enabled, actor, where]);
  const after = await rowFor(pool, office, trigger);
  return { prior, after };
}

module.exports = {
  listForOffice,
  onLinesFor,
  rowFor,
  save,
  // For the fake and the verify script.
  STATEMENTS: Object.freeze({ SELECT_FOR_OFFICE, SELECT_ONE, UPSERT }),
};
