'use strict';

/**
 * (SP-1a) The secure referral page's SQL: its link tokens, its emailed codes
 * and its browser sessions (migrations-tenant/1795800000000_tc_referral_
 * secure_page.js). Read and written by routes/referralPageWebhooks.js and, for
 * "Sign out their devices", by routes/tc/referrals.js. The send writes a token
 * through referralStore.insertPageToken; cancel and delete drop tokens through
 * referralStore.deletePageTokens.
 *
 * Every statement names its columns and is parameterized. None of these rows
 * holds a patient's name, a letter or a file: they are credentials. The record
 * of what was viewed or done is the audit log.
 */

const TOKEN_COLS = [
  'token_hash',
  'office_id',
  'referral_id',
  'recipient_address',
  'created_at',
  'expires_at',
  'first_viewed_at',
  'locked_until',
];

const CODE_COLS = [
  'code_id',
  'token_hash',
  'office_id',
  'recipient_address',
  'salt',
  'code_hash',
  'unsubscribe_token_hash',
  'created_at',
  'expires_at',
  'attempts',
  'killed_at',
  'used_at',
];

const SESSION_COLS = ['session_id', 'office_id', 'recipient_address', 'salt', 'secret_hash', 'trusted', 'created_at', 'expires_at'];

/** An instant as epoch ms (a Date from pg, an ISO string from the in-memory store), or NaN. @param {unknown} v */
function ms(v) {
  if (v == null) return Number.NaN;
  return v instanceof Date ? v.getTime() : Date.parse(String(v));
}

// ── tokens ──────────────────────────────────────────────────────────────────

/** The token row for a hash, whatever its state, or null. */
async function findToken(q, hash) {
  const res = await q.query(`SELECT ${TOKEN_COLS.join(', ')} FROM tc_referral_page_tokens WHERE token_hash = $1`, [hash]);
  return res.rows.length === 1 ? res.rows[0] : null;
}

/**
 * Set first_viewed_at, ONLY if it was never set: of two first views exactly
 * one UPDATE matches. true = this view is the first (it writes the one
 * page_viewed history row).
 */
async function markFirstView(q, { hash, at }) {
  const res = await q.query(
    'UPDATE tc_referral_page_tokens SET first_viewed_at = $2 WHERE token_hash = $1 AND first_viewed_at IS NULL RETURNING token_hash',
    [hash, at]
  );
  return res.rows.length === 1;
}

/** Lock a token (three codes killed in 24 hours) until `until` (ISO). */
async function lockToken(q, { hash, until }) {
  await q.query('UPDATE tc_referral_page_tokens SET locked_until = $2 WHERE token_hash = $1', [hash, until]);
}

/**
 * The live tokens a session's scope opens are tokens of the same office and
 * address; this is the one check, in one place. Pure.
 * @param {{ office_id: string, recipient_address: string }} token
 * @param {{ office_id: string, recipient_address: string }} session
 */
function sessionOpensToken(token, session) {
  return (
    String(token.office_id) === String(session.office_id) &&
    String(token.recipient_address).toLowerCase() === String(session.recipient_address).toLowerCase()
  );
}

// ── codes ───────────────────────────────────────────────────────────────────

/** Every code issued for a token, oldest first. */
async function listCodes(q, hash) {
  const res = await q.query(`SELECT ${CODE_COLS.join(', ')} FROM tc_referral_page_codes WHERE token_hash = $1 ORDER BY created_at ASC`, [hash]);
  return res.rows;
}

/** Store a code (its salted hash only) before its email can leave. */
async function insertCode(q, c) {
  await q.query(
    `INSERT INTO tc_referral_page_codes (${CODE_COLS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      c.codeId,
      c.tokenHash,
      c.office,
      String(c.recipient).toLowerCase(),
      c.salt,
      c.codeHash,
      c.unsubscribeHash ?? null, // (Fix round 3) NULL for every code sent now; a hash only on rows sent before the fix
      c.at,
      c.expiresAt,
      0,
      null,
      null,
    ]
  );
}

/** Remove a code whose email the transport did not accept: it was never delivered. */
async function deleteCode(q, codeId) {
  await q.query('DELETE FROM tc_referral_page_codes WHERE code_id = $1', [codeId]);
}

/**
 * CLAIM one try on a live code, BEFORE the code is compared: one statement, so
 * of any number of parallel guesses at most five get a row back. Returns the
 * attempt number this request claimed (1–5), or null when the code is used,
 * killed, out of tries or expired — and then the caller must not compare.
 * The grant (UPDATE of attempts) and the attempts 0–5 CHECK already cover it.
 */
async function claimTry(q, { codeId, at }) {
  const res = await q.query(
    'UPDATE tc_referral_page_codes SET attempts = attempts + 1 WHERE code_id = $1 AND used_at IS NULL AND killed_at IS NULL AND attempts < 5 AND expires_at > $2 RETURNING attempts',
    [codeId, at]
  );
  return res.rows.length === 1 ? Number(res.rows[0].attempts) : null;
}

/** Kill a code whose fifth try was wrong. A no-op when it was used or killed meanwhile. */
async function killCode(q, { codeId, at }) {
  await q.query('UPDATE tc_referral_page_codes SET killed_at = $2 WHERE code_id = $1 AND killed_at IS NULL AND used_at IS NULL', [codeId, at]);
}

/** Use a live code, once. null = it was used or killed meanwhile. */
async function useCode(q, { codeId, at }) {
  const res = await q.query(
    `UPDATE tc_referral_page_codes SET used_at = $2 WHERE code_id = $1 AND used_at IS NULL AND killed_at IS NULL RETURNING ${CODE_COLS.join(', ')}`,
    [codeId, at]
  );
  return res.rows[0] || null;
}

/** The newest code that can still be entered at `now`, or null. Pure. */
function liveCode(codes, now) {
  for (let i = codes.length - 1; i >= 0; i -= 1) {
    const c = codes[i];
    if (c.used_at == null && c.killed_at == null && ms(c.expires_at) > now.getTime()) return c;
  }
  return null;
}

/** How many codes were issued since `sinceMs` (epoch ms). Pure. */
function issuedSince(codes, sinceMs) {
  return codes.filter((c) => ms(c.created_at) > sinceMs).length;
}

/** How many codes were killed (five wrong tries) since `sinceMs`. Pure. */
function killedSince(codes, sinceMs) {
  return codes.filter((c) => c.killed_at != null && ms(c.killed_at) > sinceMs).length;
}

// ── sessions ────────────────────────────────────────────────────────────────

async function insertSession(q, s) {
  await q.query(`INSERT INTO tc_referral_page_sessions (${SESSION_COLS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [
    s.sessionId,
    s.office,
    String(s.recipient).toLowerCase(),
    s.salt,
    s.secretHash,
    s.trusted === true,
    s.at,
    s.expiresAt,
  ]);
}

async function findSession(q, sessionId) {
  const res = await q.query(`SELECT ${SESSION_COLS.join(', ')} FROM tc_referral_page_sessions WHERE session_id = $1`, [sessionId]);
  return res.rows.length === 1 ? res.rows[0] : null;
}

async function deleteSession(q, sessionId) {
  await q.query('DELETE FROM tc_referral_page_sessions WHERE session_id = $1', [sessionId]);
}

/**
 * "Sign out their devices": every session of this office for this address.
 * Returns how many were removed.
 */
async function deleteSessionsFor(q, { office, recipient }) {
  const res = await q.query('DELETE FROM tc_referral_page_sessions WHERE office_id = $1 AND recipient_address = $2', [
    office,
    String(recipient).toLowerCase(),
  ]);
  return res.rowCount || 0;
}

// ── what the page shows ─────────────────────────────────────────────────────

/** The letter as sent: the newest `send` row's write-once snapshot, or null. */
async function sentLetter(q, office, referralId) {
  const res = await q.query(
    'SELECT event_id, at, letter_snapshot FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2 AND verb = $3 ORDER BY at DESC LIMIT 1',
    [office, referralId, 'send']
  );
  const row = res.rows[0];
  if (!row || row.letter_snapshot == null) return null;
  const snap = typeof row.letter_snapshot === 'string' ? JSON.parse(row.letter_snapshot) : row.letter_snapshot;
  return snap && typeof snap === 'object' && typeof snap.text === 'string' ? snap : null;
}

/** Was the patient recorded as scheduled (from any link, the page, or staff)? */
async function scheduledRecord(q, office, referralId) {
  const res = await q.query(
    'SELECT at, note FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2 AND verb = $3 ORDER BY at ASC',
    [office, referralId, 'patient_scheduled']
  );
  return res.rows[0] || null;
}

/**
 * The referral's current attachments, in upload order, with their `source`
 * (SP-1b): the page lists the staff files under "Files" and the specialist's
 * own under what they sent; /p/file serves either. The blob key never leaves
 * the server.
 */
async function attachments(q, office, referralId) {
  const res = await q.query(
    'SELECT attachment_id, file_name, content_type, size_bytes, blob_key, source FROM tc_referral_attachments WHERE office_id = $1 AND referral_id = $2 ORDER BY uploaded_at ASC',
    [office, referralId]
  );
  return res.rows;
}

module.exports = {
  TOKEN_COLS,
  CODE_COLS,
  SESSION_COLS,
  findToken,
  markFirstView,
  lockToken,
  sessionOpensToken,
  listCodes,
  insertCode,
  deleteCode,
  claimTry,
  killCode,
  useCode,
  liveCode,
  issuedSince,
  killedSince,
  insertSession,
  findSession,
  deleteSession,
  deleteSessionsFor,
  sentLetter,
  scheduledRecord,
  attachments,
};
