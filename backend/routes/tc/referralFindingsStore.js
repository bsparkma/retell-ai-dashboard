'use strict';

/**
 * (SP-1b) The SQL for findings a specialist sends back through the secure
 * referral page (routes/referralPageWebhooks.js, POST /p/findings). Schema:
 * migrations-tenant/1796300000000_tc_referral_page_findings.js.
 *
 * One submission is ONE correspondence event (direction 'from', party
 * 'specialist', channel 'secure_page', actor system:specialist-page) and 0–5
 * attachment rows (source 'specialist_page') that name it. The route writes
 * them in one transaction, after the bytes are stored.
 *
 * Every statement names its columns and is parameterized. Run against the
 * real migrated schema by scripts/referral-page-findings-verify-queries.js.
 */

const { randomUUID } = require('node:crypto');

const contract = require('../../tc/contract.gen.cjs');

const SOURCE = 'specialist_page';
const CHANNEL = contract.TC_REFERRAL_SECURE_PAGE_CHANNEL;
const ACTOR = contract.REFERRAL_PAGE_ACTOR;

/**
 * How many files the specialist has sent on this referral, in total. Call it
 * under the row lock the route takes, so two submissions at the cap cannot
 * both land.
 */
async function countSpecialistFiles(q, office, referralId) {
  const res = await q.query(
    'SELECT attachment_id FROM tc_referral_attachments WHERE office_id = $1 AND referral_id = $2 AND source = $3',
    [office, referralId, SOURCE]
  );
  return res.rows.length;
}

/**
 * The submission's event: a history row, never a move (from = to = the status
 * it had). Returns its event_id.
 * @param {{ office: string, referralId: string, status: string, at: string, note: string }} e
 */
async function insertFindingsEvent(q, { office, referralId, status, at, note }) {
  const eventId = randomUUID();
  await q.query(
    'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, correspondence_direction, correspondence_party, correspondence_channel) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
    [eventId, office, referralId, status, status, ACTOR, at, note, 'correspondence', 'from', 'specialist', CHANNEL]
  );
  return eventId;
}

/**
 * One file of a submission, after storage confirmed its bytes.
 * @param {{ office: string, referralId: string, eventId: string, fileName: string, contentType: string, sizeBytes: number, blobKey: string, at: string }} f
 */
async function insertSpecialistFile(q, { office, referralId, eventId, fileName, contentType, sizeBytes, blobKey, at }) {
  const attachmentId = randomUUID();
  await q.query(
    'INSERT INTO tc_referral_attachments (attachment_id, office_id, referral_id, file_name, content_type, size_bytes, blob_key, uploaded_by, uploaded_at, source, correspondence_event_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
    [attachmentId, office, referralId, fileName, contentType, sizeBytes, blobKey, ACTOR, at, SOURCE, eventId]
  );
  return attachmentId;
}

/** @param {unknown} v */
function iso(v) {
  if (v == null) return '';
  return v instanceof Date ? v.toISOString() : String(v);
}

/**
 * What the specialist sent, oldest first: each submission's time, note and
 * files (name, size, id). Two queries, joined here. The blob key never leaves
 * the server.
 * @returns {Promise<Array<{ eventId: string, at: string, note: string, files: Array<{ attachmentId: string, fileName: string, sizeBytes: number }> }>>}
 */
async function listSubmissions(q, office, referralId) {
  const events = await q.query(
    'SELECT event_id, at, note FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2 AND correspondence_channel = $3 ORDER BY at ASC',
    [office, referralId, CHANNEL]
  );
  if (events.rows.length === 0) return [];
  const files = await q.query(
    'SELECT attachment_id, file_name, size_bytes, correspondence_event_id, uploaded_at FROM tc_referral_attachments WHERE office_id = $1 AND referral_id = $2 AND source = $3 ORDER BY uploaded_at ASC',
    [office, referralId, SOURCE]
  );
  return events.rows.map((e) => ({
    eventId: String(e.event_id),
    at: iso(e.at),
    note: e.note == null ? '' : String(e.note),
    files: files.rows
      .filter((f) => String(f.correspondence_event_id) === String(e.event_id))
      .map((f) => ({ attachmentId: String(f.attachment_id), fileName: String(f.file_name), sizeBytes: Number(f.size_bytes) })),
  }));
}

module.exports = { SOURCE, CHANNEL, ACTOR, countSpecialistFiles, insertFindingsEvent, insertSpecialistFile, listSubmissions };
