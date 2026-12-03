'use strict';

/**
 * hyg_checkout_messages — the private "Message to checkout" (HM-1).
 *
 * Every statement either side runs against the table, and the mapping between
 * a hygiene VISIT and a checkout CARD in both directions. Explicit columns,
 * parameterized, the office in every WHERE. The app role may INSERT a message
 * and UPDATE its acknowledgement only (migration 1796600000000), so nothing
 * here rewrites or deletes a message.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * VISIT ↔ CARD (server-derived; never named by a request)
 * ═════════════════════════════════════════════════════════════════════════════
 * A message belongs to the VISIT. A card finds its visit by one of two facts,
 * both office-scoped, covering the three card origins:
 *
 *   hygiene handoff   source_key = `hyg-visit:<visitId>:checkout`
 *                     (services/hyg/tcHandoffClient.sourceKeyFor)
 *   added by hand,    the merge (checkoutStore.mergeHygieneOntoManual) copies
 *   then merged       that same source key onto the manual card
 *   from today's      origin_apt_num = the appointment it was made from; the
 *   schedule          visit is hyg_visit(office, apt_num), unique per office
 *                     (and after a merge, the source key as well)
 *
 * A card added by hand that no visit merged onto has neither, so it has no
 * messages. The reverse (visit → card, for "has the card appeared yet") is
 * services/hyg/checkoutQuestions.cardsForAptNums, the CO-7 mapping, reused.
 *
 * ZERO OPEN DENTAL: CareIN's own tables only. Nothing on the chart-write,
 * Router, TC-handoff, case or messaging paths requires this file.
 */

const { randomUUID } = require('node:crypto');

const TABLE = 'hyg_checkout_messages';

const COLS = Object.freeze([
  'message_id',
  'office_id',
  'visit_id',
  'apt_num',
  'author_email',
  'body',
  'created_at',
  'acknowledged_at',
  'acknowledged_by',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** tcHandoffClient.sourceKeyFor(visit, 'checkout'), read back. */
const CHECKOUT_SOURCE_KEY_RE = /^hyg-visit:([A-Za-z0-9_-]{1,120}):checkout$/;

function iso(value) {
  if (value == null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/** Newest first; the time, then the id, so two in one instant keep one order. */
function newestFirst(a, b) {
  const ta = new Date(a.created_at).getTime();
  const tb = new Date(b.created_at).getTime();
  if (ta !== tb) return tb - ta;
  return String(b.message_id).localeCompare(String(a.message_id));
}

/**
 * One row → the contract's HygCheckoutMessage.
 * @param {Record<string, unknown>} row
 * @param {Map<string, string>} [names] lower-cased email → display name
 */
function toMessage(row, names = new Map()) {
  const email = String(row.author_email);
  return {
    messageId: String(row.message_id),
    body: String(row.body),
    createdAt: iso(row.created_at),
    authorEmail: email,
    authorName: names.get(email.toLowerCase()) || email,
    acknowledgedAt: iso(row.acknowledged_at),
    acknowledgedBy: row.acknowledged_by == null ? null : String(row.acknowledged_by),
  };
}

/**
 * The visit for an appointment in an office, or null. Just the keys: nothing
 * about the slip, the items or the staged writes is read.
 *
 * @returns {Promise<{ visitId: string, aptNum: number } | null>}
 */
async function findVisit(q, office, aptNum) {
  const res = await q.query('SELECT visit_id, apt_num FROM hyg_visit WHERE office = $1 AND apt_num = $2', [office, aptNum]);
  const row = res.rows[0];
  return row ? { visitId: String(row.visit_id), aptNum: Number(row.apt_num) } : null;
}

/**
 * Store one message. The office, visit and appointment are the STORED visit's
 * (the caller read it under the request's office); the author is the session's.
 *
 * @returns {Promise<string>} the new message id
 */
async function insertMessage(q, { office, visitId, aptNum, authorEmail, body, at }) {
  const messageId = randomUUID();
  await q.query(
    `INSERT INTO ${TABLE} (message_id, office_id, visit_id, apt_num, author_email, body, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [messageId, office, visitId, aptNum, authorEmail, body, at]
  );
  return messageId;
}

/** Every message on these visits in one office, newest first. One indexed read. */
async function listForVisits(q, office, visitIds) {
  const ids = [...new Set(visitIds.map(String))].filter((id) => UUID_RE.test(id));
  if (ids.length === 0) return [];
  const res = await q.query(`SELECT ${COLS.join(', ')} FROM ${TABLE} WHERE office_id = $1 AND visit_id = ANY($2)`, [
    office,
    ids,
  ]);
  return res.rows.slice().sort(newestFirst);
}

/**
 * Acknowledge the messages "Got it" was pressed on, and only those: a row is
 * stamped only when its message_id is one of `messageIds` AND it belongs to
 * one of this card's `visitIds` in this `office` AND it is still
 * unacknowledged — all three in the one UPDATE's WHERE. An id from another
 * card, another office or nowhere matches no row: it changes nothing and the
 * caller learns nothing from it. A message committed after the page was read
 * was never on screen, so its id was never sent and it stays unseen. A second
 * press acknowledges nothing, and an acknowledged message keeps its first
 * time and person (the trigger insists).
 *
 * @param {{ query: Function }} q
 * @param {{ office: string, visitIds: string[], messageIds: string[], actor: string, at: string }} args
 * @returns {Promise<number>} how many were acknowledged now
 */
async function acknowledgeForVisits(q, { office, visitIds, messageIds, actor, at }) {
  const visits = [...new Set(visitIds.map(String))].filter((id) => UUID_RE.test(id));
  const shown = [...new Set((messageIds || []).map(String))].filter((id) => UUID_RE.test(id));
  if (visits.length === 0 || shown.length === 0) return 0;
  const res = await q.query(
    `UPDATE ${TABLE} SET acknowledged_at = $3, acknowledged_by = $4
      WHERE office_id = $1 AND visit_id = ANY($2) AND message_id = ANY($5) AND acknowledged_at IS NULL
      RETURNING message_id`,
    [office, visits, at, actor, shown]
  );
  return res.rowCount;
}

/**
 * Card → its hygiene visit ids, for these card rows of ONE office. A card
 * carries at most one visit by source key; a schedule card also its origin
 * appointment's visit (the same one once merged — deduplicated).
 *
 * @param {{ query: Function }} q
 * @param {string} office
 * @param {Array<{ handoff_id: unknown, source_key?: unknown, origin_apt_num?: unknown }>} cards
 * @returns {Promise<Map<string, string[]>>} handoffId → visit ids (absent = none)
 */
async function visitIdsForCards(q, office, cards) {
  /** @type {Map<string, Set<string>>} */
  const out = new Map();
  const add = (handoffId, visitId) => {
    if (!UUID_RE.test(visitId)) return;
    if (!out.has(handoffId)) out.set(handoffId, new Set());
    out.get(handoffId).add(visitId);
  };
  /** @type {Map<number, string[]>} aptNum → handoff ids */
  const byApt = new Map();
  for (const card of cards) {
    const handoffId = String(card.handoff_id);
    const m = typeof card.source_key === 'string' ? card.source_key.match(CHECKOUT_SOURCE_KEY_RE) : null;
    if (m) add(handoffId, m[1]);
    if (card.origin_apt_num != null) {
      const apt = Number(card.origin_apt_num);
      if (Number.isSafeInteger(apt) && apt > 0) byApt.set(apt, [...(byApt.get(apt) || []), handoffId]);
    }
  }
  if (byApt.size > 0) {
    const res = await q.query('SELECT visit_id, apt_num FROM hyg_visit WHERE office = $1 AND apt_num = ANY($2)', [
      office,
      [...byApt.keys()],
    ]);
    for (const v of res.rows) {
      for (const handoffId of byApt.get(Number(v.apt_num)) || []) add(handoffId, String(v.visit_id));
    }
  }
  return new Map([...out].map(([k, v]) => [k, [...v]]));
}

/**
 * The Checkout list's counts: handoffId → { unacknowledged, total }, for the
 * cards (of ONE office) that have any message. Counts only — no text.
 */
async function countsForCards(q, office, cards) {
  const visitsByCard = await visitIdsForCards(q, office, cards);
  const rows = await listForVisits(q, office, [...visitsByCard.values()].flat());
  /** @type {Record<string, { unacknowledged: number, total: number }>} */
  const out = {};
  for (const [handoffId, visitIds] of visitsByCard) {
    const mine = rows.filter((r) => visitIds.includes(String(r.visit_id)));
    if (mine.length === 0) continue;
    out[handoffId] = { unacknowledged: mine.filter((r) => r.acknowledged_at == null).length, total: mine.length };
  }
  return out;
}

/**
 * CO-8: the checkout watch's per-card markers — handoffId → { unacknowledged,
 * total, newestAt } for the cards (of ONE office) that have any message. What
 * the desktop alert and the self-refreshing pill need to notice a change, and
 * nothing else: the read names only the visit, the time and the acknowledged
 * stamp, so neither the words nor the author ever leave the table here.
 * `newestAt` is the newest message's created time (ISO), acknowledged or not.
 *
 * @returns {Promise<Record<string, { unacknowledged: number, total: number, newestAt: string }>>}
 */
async function markersForCards(q, office, cards) {
  const visitsByCard = await visitIdsForCards(q, office, cards);
  const ids = [...new Set([...visitsByCard.values()].flat())].filter((id) => UUID_RE.test(id));
  /** @type {Record<string, { unacknowledged: number, total: number, newestAt: string }>} */
  const out = {};
  if (ids.length === 0) return out;
  const res = await q.query(
    `SELECT visit_id, created_at, acknowledged_at FROM ${TABLE} WHERE office_id = $1 AND visit_id = ANY($2)`,
    [office, ids]
  );
  for (const [handoffId, visitIds] of visitsByCard) {
    const mine = res.rows.filter((r) => visitIds.includes(String(r.visit_id)));
    if (mine.length === 0) continue;
    const newestAt = mine.map((r) => iso(r.created_at)).sort().pop();
    out[handoffId] = {
      unacknowledged: mine.filter((r) => r.acknowledged_at == null).length,
      total: mine.length,
      newestAt,
    };
  }
  return out;
}

/**
 * Display names for these author emails: the office's hygiene roster
 * (hyg_staff sign-in ids), else nothing (toMessage then shows the email).
 * Staff identity only.
 *
 * @returns {Promise<Map<string, string>>} lower-cased email → full name
 */
async function authorNames(q, office, emails) {
  const wanted = new Set(emails.map((e) => String(e).toLowerCase()));
  if (wanted.size === 0) return new Map();
  const res = await q.query('SELECT full_name, sign_in_ids, active FROM hyg_staff WHERE office = $1', [office]);
  /** @type {Map<string, string>} */
  const out = new Map();
  // Active rows win over inactive ones for the same sign-in.
  const rows = res.rows.slice().sort((a, b) => Number(b.active === true) - Number(a.active === true));
  for (const row of rows) {
    // A malformed roster row costs only its name (the email is shown), never the card read.
    let raw = row.sign_in_ids;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = [];
      }
    }
    for (const id of Array.isArray(raw) ? raw : []) {
      const key = String(id).toLowerCase();
      if (wanted.has(key) && !out.has(key) && row.full_name) out.set(key, String(row.full_name));
    }
  }
  return out;
}

/**
 * One card's messages in the contract's shape (newest first), with names.
 *
 * @returns {Promise<{ visitIds: string[], messages: object[] }>}
 */
async function messagesForCard(q, office, card) {
  const visitIds = (await visitIdsForCards(q, office, [card])).get(String(card.handoff_id)) || [];
  const rows = await listForVisits(q, office, visitIds);
  const names = await authorNames(q, office, rows.map((r) => r.author_email));
  return { visitIds, messages: rows.map((r) => toMessage(r, names)) };
}

module.exports = {
  TABLE,
  COLS,
  toMessage,
  findVisit,
  insertMessage,
  listForVisits,
  acknowledgeForVisits,
  visitIdsForCards,
  countsForCards,
  markersForCards,
  authorNames,
  messagesForCard,
};
