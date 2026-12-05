'use strict';

/**
 * (CB-P1) The patient plan page's SQL: its sent versions (which are also its
 * link tokens), its emailed codes and its browser sessions (tenant migration
 * 1797000000000_tc_plan_pages.js).
 *
 * Two readers: the public page through the shared secure-access engine
 * (routes/planPageAccess.js adapter → services/secureAccess; the engine's
 * store contract is findToken … deleteSession + wrongTriesMax), and the
 * coordinator's routes (routes/tc/planPages.js: send, status, revoke).
 *
 * Every statement names its columns, is parameterized, and is a constant here.
 * The office is in the WHERE of every coordinator statement; the public side
 * finds a row only by its token's hash and reads office and case FROM it.
 *
 * PHI: `content` (the frozen page) and `recipient_address`. Neither is ever
 * logged or audited by the callers.
 */

const { liveCode, issuedSince, killedSince } = require('../../services/secureAccess/primitives');

/** Everything the public page and the engine read from a version (the token row). */
const PAGE_COLS = [
  'page_id',
  'office_id',
  'case_id',
  'version',
  'token_hash',
  'recipient_address',
  'content',
  'consult_version',
  'sent_by',
  'sent_at',
  'expires_at',
  'revoked_by',
  'revoked_at',
  'revoke_reason',
  'first_viewed_at',
  'last_viewed_at',
  'view_count',
  'locked_until',
];

/** What the coordinator's status list reads: no token hash, no snapshot. */
const SUMMARY_COLS = [
  'page_id',
  'office_id',
  'case_id',
  'version',
  'recipient_address',
  'sent_by',
  'sent_at',
  'expires_at',
  'revoked_by',
  'revoked_at',
  'revoke_reason',
  'first_viewed_at',
  'last_viewed_at',
  'view_count',
];

const INSERT_COLS = [
  'page_id',
  'office_id',
  'case_id',
  'version',
  'token_hash',
  'unsubscribe_token_hash',
  'recipient_address',
  'content',
  'consult_version',
  'sent_by',
  'sent_at',
  'expires_at',
  'view_count',
];

const CODE_COLS = ['code_id', 'token_hash', 'office_id', 'salt', 'code_hash', 'created_at', 'expires_at', 'attempts', 'killed_at', 'used_at'];

const SESSION_COLS = ['session_id', 'page_id', 'office_id', 'salt', 'secret_hash', 'trusted', 'created_at', 'expires_at'];

/**
 * The most tries one code may take: the `attempts < 5` bound in claimTry below
 * (and the table's attempts 0–5 CHECK). The shared engine refuses to start
 * unless the adapter's policy.wrongTriesMax equals this. Change BOTH or neither.
 */
const WRONG_TRIES_MAX = 5;

const STATEMENTS = Object.freeze({
  FIND_TOKEN: `SELECT ${PAGE_COLS.join(', ')} FROM tc_plan_pages WHERE token_hash = $1`,
  LOCK_TOKEN: 'UPDATE tc_plan_pages SET locked_until = $2 WHERE token_hash = $1',
  // ONE statement per verified view, so the view CHECK (count, first, last move
  // together) holds at every statement boundary. $3 is always true; it is the
  // CASE's guard parameter.
  MARK_VIEW:
    'UPDATE tc_plan_pages SET view_count = view_count + 1, last_viewed_at = $2, first_viewed_at = CASE WHEN $3 AND first_viewed_at IS NULL THEN $2::timestamptz ELSE first_viewed_at END WHERE token_hash = $1 AND revoked_at IS NULL RETURNING view_count',
  LIST_CODES: `SELECT ${CODE_COLS.join(', ')} FROM tc_plan_page_codes WHERE token_hash = $1 ORDER BY created_at ASC`,
  INSERT_CODE: `INSERT INTO tc_plan_page_codes (${CODE_COLS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
  DELETE_CODE: 'DELETE FROM tc_plan_page_codes WHERE code_id = $1',
  CLAIM_TRY:
    'UPDATE tc_plan_page_codes SET attempts = attempts + 1 WHERE code_id = $1 AND used_at IS NULL AND killed_at IS NULL AND attempts < 5 AND expires_at > $2 RETURNING attempts',
  KILL_CODE: 'UPDATE tc_plan_page_codes SET killed_at = $2 WHERE code_id = $1 AND killed_at IS NULL AND used_at IS NULL',
  USE_CODE: `UPDATE tc_plan_page_codes SET used_at = $2 WHERE code_id = $1 AND used_at IS NULL AND killed_at IS NULL RETURNING ${CODE_COLS.join(', ')}`,
  INSERT_SESSION: `INSERT INTO tc_plan_page_sessions (${SESSION_COLS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
  FIND_SESSION: `SELECT ${SESSION_COLS.join(', ')} FROM tc_plan_page_sessions WHERE session_id = $1`,
  DELETE_SESSION: 'DELETE FROM tc_plan_page_sessions WHERE session_id = $1',
  DELETE_SESSIONS_FOR_PAGES: 'DELETE FROM tc_plan_page_sessions WHERE office_id = $1 AND page_id = ANY($2)',
  // ── the coordinator's side ──
  LIST_FOR_CASE: `SELECT ${SUMMARY_COLS.join(', ')} FROM tc_plan_pages WHERE office_id = $1 AND case_id = $2 ORDER BY version DESC LIMIT 10`,
  LATEST_VERSION: 'SELECT version FROM tc_plan_pages WHERE office_id = $1 AND case_id = $2 ORDER BY version DESC LIMIT 1',
  INSERT_PAGE: `INSERT INTO tc_plan_pages (${INSERT_COLS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13)`,
  SUPERSEDE_LIVE:
    'UPDATE tc_plan_pages SET revoked_at = $3, revoked_by = $4, revoke_reason = $5 WHERE office_id = $1 AND case_id = $2 AND revoked_at IS NULL RETURNING page_id',
  REVOKE_ONE:
    'UPDATE tc_plan_pages SET revoked_at = $4, revoked_by = $5, revoke_reason = $6 WHERE office_id = $1 AND case_id = $2 AND page_id = $3 AND revoked_at IS NULL RETURNING page_id',
  FIND_SUMMARY: `SELECT ${SUMMARY_COLS.join(', ')} FROM tc_plan_pages WHERE office_id = $1 AND case_id = $2 AND page_id = $3`,
});

// ── the engine's store contract ─────────────────────────────────────────────

/** The version row for a token hash, whatever its state, or null. */
async function findToken(q, hash) {
  const res = await q.query(STATEMENTS.FIND_TOKEN, [hash]);
  return res.rows.length === 1 ? res.rows[0] : null;
}

/** Lock a token (three codes killed in 24 hours) until `until` (ISO). */
async function lockToken(q, { hash, until }) {
  await q.query(STATEMENTS.LOCK_TOKEN, [hash, until]);
}

/**
 * THE SESSION SCOPE, in one place. Pure. A session opens exactly the page
 * version it was made for — same page id, same office — and nothing else: not
 * an older or newer version of the same case, not another case, not a family
 * member's plan sent to the same address.
 * @param {{ page_id: string, office_id: string }} token
 * @param {{ page_id: string, office_id: string }} session
 * @returns {boolean}
 */
function sessionOpensToken(token, session) {
  return (
    String(token.page_id).toLowerCase() === String(session.page_id).toLowerCase() &&
    String(token.office_id) === String(session.office_id)
  );
}

async function listCodes(q, hash) {
  const res = await q.query(STATEMENTS.LIST_CODES, [hash]);
  return res.rows;
}

/** Store a code (its salted hash only) before its email can leave. */
async function insertCode(q, c) {
  await q.query(STATEMENTS.INSERT_CODE, [c.codeId, c.tokenHash, c.office, c.salt, c.codeHash, c.at, c.expiresAt, 0, null, null]);
}

/** Remove a code whose email the transport did not accept: it was never delivered. */
async function deleteCode(q, codeId) {
  await q.query(STATEMENTS.DELETE_CODE, [codeId]);
}

/**
 * CLAIM one try on a live code BEFORE it is compared: one statement, so of any
 * number of parallel guesses at most five get a row back. The attempt number,
 * or null when the code is used, killed, out of tries or expired.
 */
async function claimTry(q, { codeId, at }) {
  const res = await q.query(STATEMENTS.CLAIM_TRY, [codeId, at]);
  return res.rows.length === 1 ? Number(res.rows[0].attempts) : null;
}

async function killCode(q, { codeId, at }) {
  await q.query(STATEMENTS.KILL_CODE, [codeId, at]);
}

async function useCode(q, { codeId, at }) {
  const res = await q.query(STATEMENTS.USE_CODE, [codeId, at]);
  return res.rows[0] || null;
}

/** A session for ONE page version. `trusted` is always false here (no remember-device). */
async function insertSession(q, s) {
  await q.query(STATEMENTS.INSERT_SESSION, [s.sessionId, s.pageId, s.office, s.salt, s.secretHash, false, s.at, s.expiresAt]);
}

async function findSession(q, sessionId) {
  const res = await q.query(STATEMENTS.FIND_SESSION, [sessionId]);
  return res.rows.length === 1 ? res.rows[0] : null;
}

async function deleteSession(q, sessionId) {
  await q.query(STATEMENTS.DELETE_SESSION, [sessionId]);
}

/** One verified view: count, last, and (once) first. Returns the new count, or null (revoked meanwhile). */
async function markView(q, { hash, at }) {
  const res = await q.query(STATEMENTS.MARK_VIEW, [hash, at, true]);
  return res.rows.length === 1 ? Number(res.rows[0].view_count) : null;
}

/** The stored snapshot, parsed (jsonb from pg; a string from the in-memory test store). */
function contentOf(row) {
  const v = row && row.content;
  if (typeof v === 'string') return JSON.parse(v);
  return v;
}

// ── the coordinator's side ──────────────────────────────────────────────────

async function listForCase(q, office, caseId) {
  const res = await q.query(STATEMENTS.LIST_FOR_CASE, [office, caseId]);
  return res.rows;
}

/** The next version number for a case (1 for the first send). Call under the case lock. */
async function nextVersion(q, office, caseId) {
  const res = await q.query(STATEMENTS.LATEST_VERSION, [office, caseId]);
  return res.rows.length ? Number(res.rows[0].version) + 1 : 1;
}

async function insertPage(q, p) {
  await q.query(STATEMENTS.INSERT_PAGE, [
    p.pageId,
    p.office,
    p.caseId,
    p.version,
    p.tokenHash,
    p.unsubscribeHash,
    p.recipient,
    JSON.stringify(p.content),
    p.consultVersion,
    p.sentBy,
    p.sentAt,
    p.expiresAt,
    0,
  ]);
}

/** Every not-yet-revoked version of a case → superseded. The ids changed. */
async function supersedeLive(q, { office, caseId, by, at }) {
  const res = await q.query(STATEMENTS.SUPERSEDE_LIVE, [office, caseId, at, by, 'superseded']);
  return res.rows.map((r) => String(r.page_id));
}

/** Revoke one version (a person pressed Revoke). The id, or null when it was already revoked or is not this case's. */
async function revokeOne(q, { office, caseId, pageId, by, at }) {
  const res = await q.query(STATEMENTS.REVOKE_ONE, [office, caseId, pageId, at, by, 'revoked']);
  return res.rows.length ? String(res.rows[0].page_id) : null;
}

/** Sign every browser out of these versions. */
async function deleteSessionsFor(q, office, pageIds) {
  if (!pageIds.length) return 0;
  const res = await q.query(STATEMENTS.DELETE_SESSIONS_FOR_PAGES, [office, pageIds]);
  return res.rowCount || 0;
}

async function findSummary(q, office, caseId, pageId) {
  const res = await q.query(STATEMENTS.FIND_SUMMARY, [office, caseId, pageId]);
  return res.rows[0] || null;
}

module.exports = {
  wrongTriesMax: WRONG_TRIES_MAX,
  STATEMENTS,
  PAGE_COLS,
  SUMMARY_COLS,
  INSERT_COLS,
  CODE_COLS,
  SESSION_COLS,
  findToken,
  lockToken,
  sessionOpensToken,
  listCodes,
  insertCode,
  deleteCode,
  claimTry,
  killCode,
  useCode,
  insertSession,
  findSession,
  deleteSession,
  liveCode,
  issuedSince,
  killedSince,
  markView,
  contentOf,
  listForCase,
  nextVersion,
  insertPage,
  supersedeLive,
  revokeOne,
  deleteSessionsFor,
  findSummary,
};
