'use strict';

/**
 * RF-1: a specialist's blank referral form on the directory — data access.
 * Table: tc_referral_directory_forms (1795700000000).
 *
 * Every query is office-scoped, names its columns and takes its values as
 * parameters. There is NO update and NO delete here, and the app role holds
 * neither: a replacement is the next version, and every earlier version stays.
 * The current form is the highest version.
 */

const { randomUUID } = require('node:crypto');

const { iso } = require('./helpers');

const FORM_COLS = [
  'form_id',
  'office_id',
  'entry_id',
  'version',
  'file_name',
  'content_type',
  'size_bytes',
  'blob_key',
  'uploaded_by',
  'uploaded_at',
];

/** A row → the contract's TcReferralDirectoryForm. The blob key never leaves the server. */
function toForm(r) {
  return {
    formId: String(r.form_id),
    version: Number(r.version),
    fileName: r.file_name,
    contentType: r.content_type,
    sizeBytes: Number(r.size_bytes),
    uploadedBy: r.uploaded_by,
    uploadedAt: iso(r.uploaded_at),
  };
}

/** Every version of one entry's form, newest first. */
async function listVersions(q, office, entryId) {
  const res = await q.query(
    `SELECT ${FORM_COLS.join(', ')} FROM tc_referral_directory_forms WHERE office_id = $1 AND entry_id = $2 ORDER BY version DESC`,
    [office, entryId]
  );
  return res.rows;
}

/** The current form row for one entry, or null. */
async function currentForm(q, office, entryId) {
  const res = await q.query(
    `SELECT ${FORM_COLS.join(', ')} FROM tc_referral_directory_forms WHERE office_id = $1 AND entry_id = $2 ORDER BY version DESC LIMIT 1`,
    [office, entryId]
  );
  return res.rows[0] || null;
}

/**
 * entry id → its current form (contract shape), for one office. ONE query
 * over the office's forms, reduced here (no GROUP BY / DISTINCT ON), so the
 * directory reads stay a couple of plain statements.
 */
async function currentForms(q, office) {
  const res = await q.query(
    `SELECT ${FORM_COLS.join(', ')} FROM tc_referral_directory_forms WHERE office_id = $1 ORDER BY version DESC`,
    [office]
  );
  const out = new Map();
  for (const r of res.rows) {
    const k = String(r.entry_id);
    if (!out.has(k)) out.set(k, toForm(r));
  }
  return out;
}

/**
 * Directory entries (contract shape) with their current form attached where
 * one is on file. An entry without one is returned exactly as before.
 */
function withForms(entries, forms) {
  return entries.map((e) => {
    const form = forms.get(String(e.entryId));
    return form ? { ...e, form } : e;
  });
}

/**
 * Lock the entry row (the version counter's guard) and return it, or null when
 * it is not this office's. Inside a transaction.
 */
async function lockEntry(q, office, entryId) {
  const res = await q.query(
    'SELECT entry_id, office_id, practice_name FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2 FOR UPDATE',
    [office, entryId]
  );
  return res.rows[0] || null;
}

/**
 * Insert the next version, then READ IT BACK: what is reported is what
 * persisted. The caller holds lockEntry's lock; the UNIQUE (office, entry,
 * version) refuses a racing twin regardless.
 *
 * @returns {Promise<Record<string, unknown>|null>} the stored row
 */
async function insertForm(q, { office, entryId, version, fileName, contentType, sizeBytes, blobKey, actor }) {
  const formId = randomUUID();
  await q.query(
    'INSERT INTO tc_referral_directory_forms (form_id, office_id, entry_id, version, file_name, content_type, size_bytes, blob_key, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
    [formId, office, entryId, version, fileName, contentType, sizeBytes, blobKey, actor]
  );
  const res = await q.query(
    `SELECT ${FORM_COLS.join(', ')} FROM tc_referral_directory_forms WHERE office_id = $1 AND form_id = $2`,
    [office, formId]
  );
  return res.rows[0] || null;
}

/** Does this entry have any form on file? (Then it cannot be deleted from the directory.) */
async function entryHasForm(q, office, entryId) {
  const res = await q.query(
    'SELECT form_id FROM tc_referral_directory_forms WHERE office_id = $1 AND entry_id = $2 LIMIT 1',
    [office, entryId]
  );
  return res.rows.length > 0;
}

module.exports = {
  FORM_COLS,
  toForm,
  listVersions,
  currentForm,
  currentForms,
  withForms,
  lockEntry,
  insertForm,
  entryHasForm,
};
