'use strict';

/**
 * (CB-A) "Accept this plan" — the SQL (tenant migration 1797100000000):
 * the office's financial-consent wording, the patients' acceptances (one per
 * sent version, immutable) and the ready-made chart-note items.
 *
 * Every statement names its columns, is parameterized and is a constant here.
 * The office is in the WHERE (or the VALUES) of every statement.
 *
 * PHI: an acceptance's typed_name and note (and the consent wording is the
 * office's, not PHI). Neither is ever logged or audited by the callers.
 */

const { iso } = require('./helpers');
const contract = require('../../tc/contract.gen.cjs');

const CONSENT_COLS = [
  'office_id',
  'consent_text',
  'version',
  'approved',
  'approved_hash',
  'approved_by',
  'approved_at',
  'updated_by',
  'updated_at',
];

const ACCEPTANCE_COLS = [
  'acceptance_id',
  'office_id',
  'case_id',
  'page_id',
  'version',
  'typed_name',
  'accepted_at',
  'device_label',
  'user_agent_hash',
  'ip_hash',
  'preferred_times',
  'note',
  'consent_text',
  'consent_version',
  'consent_hash',
  'case_status_before',
  'case_moved',
  'followup_id',
];

const CHART_ITEM_COLS = ['office_id', 'page_id', 'event', 'event_id', 'created_by', 'created_at'];

const STATEMENTS = Object.freeze({
  CONSENT_FIND: `SELECT ${CONSENT_COLS.join(', ')} FROM tc_plan_accept_consent WHERE office_id = $1`,
  CONSENT_FIND_FOR_UPDATE: `SELECT ${CONSENT_COLS.join(', ')} FROM tc_plan_accept_consent WHERE office_id = $1 FOR UPDATE`,
  // (F4) The accept transaction's re-read: a concurrent save or approval waits for its commit.
  CONSENT_FIND_FOR_SHARE: `SELECT ${CONSENT_COLS.join(', ')} FROM tc_plan_accept_consent WHERE office_id = $1 FOR SHARE`,
  CONSENT_INSERT:
    'INSERT INTO tc_plan_accept_consent (office_id, consent_text, version, approved, approved_hash, approved_by, approved_at, updated_by, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
  CONSENT_SAVE:
    'UPDATE tc_plan_accept_consent SET consent_text = $3, version = $4, approved = $5, approved_hash = $6, approved_by = $7, approved_at = $8, updated_by = $9, updated_at = $10 WHERE office_id = $1 AND version = $2 RETURNING version',
  CONSENT_APPROVE:
    'UPDATE tc_plan_accept_consent SET approved = $3, approved_hash = $4, approved_by = $5, approved_at = $6 WHERE office_id = $1 AND version = $2 RETURNING version',
  ACCEPTANCE_FOR_PAGE: `SELECT ${ACCEPTANCE_COLS.join(', ')} FROM tc_plan_page_acceptances WHERE office_id = $1 AND page_id = $2`,
  ACCEPTANCES_FOR_PAGES: `SELECT ${ACCEPTANCE_COLS.join(', ')} FROM tc_plan_page_acceptances WHERE office_id = $1 AND page_id = ANY($2)`,
  ACCEPTANCE_INSERT: `INSERT INTO tc_plan_page_acceptances (${ACCEPTANCE_COLS.join(', ')}) VALUES (${ACCEPTANCE_COLS.map((_c, i) => `$${i + 1}`).join(', ')})`,
  ACCEPTED_SINCE:
    'SELECT page_id, case_id, version, accepted_at FROM tc_plan_page_acceptances WHERE office_id = $1 AND accepted_at > $2 ORDER BY accepted_at DESC LIMIT 20',
  FIRST_VIEWED_SINCE:
    'SELECT page_id, case_id, version, first_viewed_at FROM tc_plan_pages WHERE office_id = $1 AND first_viewed_at > $2 ORDER BY first_viewed_at DESC LIMIT 20',
  CHART_ITEMS_FOR_PAGES: `SELECT ${CHART_ITEM_COLS.join(', ')} FROM tc_plan_page_chart_items WHERE office_id = $1 AND page_id = ANY($2)`,
  CHART_ITEM_FIND: `SELECT ${CHART_ITEM_COLS.join(', ')} FROM tc_plan_page_chart_items WHERE office_id = $1 AND page_id = $2 AND event = $3`,
  CHART_ITEM_INSERT: `INSERT INTO tc_plan_page_chart_items (${CHART_ITEM_COLS.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6)`,
  CHART_WRITES_FOR_ITEMS: 'SELECT feed_item_id FROM tc_chart_writes WHERE office_id = $1 AND feed_item_id = ANY($2)',
});

// ── consent ─────────────────────────────────────────────────────────────────

/** The office's stored wording row, or null (nothing saved: the placeholder applies). */
async function findConsent(q, office, { forUpdate = false, forShare = false } = {}) {
  const sql = forUpdate ? STATEMENTS.CONSENT_FIND_FOR_UPDATE : forShare ? STATEMENTS.CONSENT_FIND_FOR_SHARE : STATEMENTS.CONSENT_FIND;
  const res = await q.query(sql, [office]);
  return res.rows[0] || null;
}

/**
 * The wording acceptance may be offered with: approved, and its approval
 * names the stored text's own hash. Null otherwise.
 * @returns {{ text: string, version: number, hash: string } | null}
 */
function approvedConsentOf(row) {
  if (!row || row.approved !== true) return null;
  const text = String(row.consent_text);
  const hash = contract.planAcceptConsentHash(text);
  if (String(row.approved_hash) !== hash) return null;
  return { text, version: Number(row.version), hash };
}

async function insertConsent(q, { office, text, by, at }) {
  await q.query(STATEMENTS.CONSENT_INSERT, [office, text, 1, false, null, null, null, by, at]);
}

/** Save new wording over `baseVersion` (clears any approval). The new version, or null on a conflict. */
async function saveConsent(q, { office, baseVersion, text, by, at }) {
  const res = await q.query(STATEMENTS.CONSENT_SAVE, [office, baseVersion, text, baseVersion + 1, false, null, null, null, by, at]);
  return res.rows.length ? Number(res.rows[0].version) : null;
}

/** Approve `version` with the hash its text has. The version, or null on a conflict. */
async function approveConsent(q, { office, version, hash, by, at }) {
  const res = await q.query(STATEMENTS.CONSENT_APPROVE, [office, version, true, hash, by, at]);
  return res.rows.length ? Number(res.rows[0].version) : null;
}

// ── acceptances ─────────────────────────────────────────────────────────────

async function acceptanceFor(q, office, pageId) {
  const res = await q.query(STATEMENTS.ACCEPTANCE_FOR_PAGE, [office, pageId]);
  return res.rows[0] || null;
}

async function acceptancesFor(q, office, pageIds) {
  if (!pageIds.length) return [];
  const res = await q.query(STATEMENTS.ACCEPTANCES_FOR_PAGES, [office, pageIds]);
  return res.rows;
}

async function insertAcceptance(q, a) {
  await q.query(STATEMENTS.ACCEPTANCE_INSERT, [
    a.acceptanceId,
    a.office,
    a.caseId,
    a.pageId,
    a.version,
    a.typedName,
    a.acceptedAt,
    a.deviceLabel,
    a.userAgentHash,
    a.ipHash,
    a.preferredTimes,
    a.note,
    a.consentText,
    a.consentVersion,
    a.consentHash,
    a.caseStatusBefore,
    a.caseMoved,
    a.followupId,
  ]);
}

/** A stored preferred_times value (a text[] from pg) as a list of known slugs. */
function timesOf(v) {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.replace(/^\{|\}$/g, '').split(',').filter(Boolean) : [];
  return contract.planAcceptTimesInOrder(list.map(String));
}

/** A row → the coordinator's acceptance summary. */
function toAcceptanceSummary(r) {
  return contract.TcPlanPageAcceptanceSummary.parse({
    acceptanceId: String(r.acceptance_id),
    version: Number(r.version),
    acceptedAt: iso(r.accepted_at),
    typedName: String(r.typed_name),
    deviceLabel: String(r.device_label),
    preferredTimes: timesOf(r.preferred_times),
    note: String(r.note ?? ''),
    consentVersion: Number(r.consent_version),
    caseStatusBefore: String(r.case_status_before),
    caseMoved: r.case_moved === true,
  });
}

// ── the alerts' activity ────────────────────────────────────────────────────

async function acceptedSince(q, office, sinceIso) {
  const res = await q.query(STATEMENTS.ACCEPTED_SINCE, [office, sinceIso]);
  return res.rows;
}

async function firstViewedSince(q, office, sinceIso) {
  const res = await q.query(STATEMENTS.FIRST_VIEWED_SINCE, [office, sinceIso]);
  return res.rows;
}

// ── chart-note items ────────────────────────────────────────────────────────

async function chartItemsFor(q, office, pageIds) {
  if (!pageIds.length) return [];
  const res = await q.query(STATEMENTS.CHART_ITEMS_FOR_PAGES, [office, pageIds]);
  return res.rows;
}

async function findChartItem(q, office, pageId, event) {
  const res = await q.query(STATEMENTS.CHART_ITEM_FIND, [office, pageId, event]);
  return res.rows[0] || null;
}

async function insertChartItem(q, { office, pageId, event, eventId, by, at }) {
  await q.query(STATEMENTS.CHART_ITEM_INSERT, [office, pageId, event, eventId, by, at]);
}

/** Which of these feed item ids are already on the chart (AT-2's own record, tc_chart_writes). */
async function chartedItemIds(q, office, itemIds) {
  if (!itemIds.length) return new Set();
  const res = await q.query(STATEMENTS.CHART_WRITES_FOR_ITEMS, [office, itemIds]);
  return new Set(res.rows.map((r) => String(r.feed_item_id)));
}

module.exports = {
  STATEMENTS,
  CONSENT_COLS,
  ACCEPTANCE_COLS,
  CHART_ITEM_COLS,
  findConsent,
  approvedConsentOf,
  insertConsent,
  saveConsent,
  approveConsent,
  acceptanceFor,
  acceptancesFor,
  insertAcceptance,
  toAcceptanceSummary,
  timesOf,
  acceptedSince,
  firstViewedSince,
  chartItemsFor,
  findChartItem,
  insertChartItem,
  chartedItemIds,
};
