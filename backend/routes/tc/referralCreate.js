'use strict';

/**
 * Creating a referral (queue items 53 + 54) — the ONE producer, used by:
 *   - TC:      POST /api/tc/referrals             (from a case or a checkout)
 *   - Hygiene: POST /api/hyg/visit/:aptNum/referral  (R3, chairside)
 *   - Voice:   POST /api/unified-calls/:id/referral  (R3, from a call)
 *
 * The CALLER derives the patient — office + PatNum + name — from its own
 * stored record (a case, a checkout, a hygiene visit, a call), never from a
 * request, and hands it here. This module then, in ONE transaction:
 *   1. checks the directory entry is this office's and active;
 *   2. inserts the draft;
 *   3. writes its creating event (null → draft);
 *   4. writes the audit row (a failed audit rolls the referral back).
 * `startReferral` adds the optional submit IN THE SAME transaction (item 54
 * review: a submit that failed after a committed create left a chairside draft
 * nobody without tc.full could finish), and answers with the referral as
 * stored.
 *
 * Gating every caller must have passed first: the practice is entitled to
 * `tc`, and referrals is switched on for THIS office. `referralsGate` checks
 * both, for the non-TC callers whose mount does not.
 *
 * NOTHING SENDS.
 */

const { auditTc, actorEmail } = require('./helpers');
const { withTenantTx } = require('./tx');
const { isEntitledModule } = require('../../middleware/tenantContext');
const tcReferrals = require('../../config/tcReferrals');
const { sessionTenantSlug } = require('../../platform/sessionTenant');
const store = require('./referralStore');
const transitions = require('./referralTransitions');

/** Entitled to TC? null when fine, else the refusal as [status, body]. */
function entitlementGate(req) {
  if (isEntitledModule(req, 'tc')) return null;
  return [
    403,
    {
      success: false,
      error: 'MODULE_NOT_ENTITLED',
      code: 'MODULE_NOT_ENTITLED',
      module: 'tc',
      message: "This account is not entitled to the 'tc' module.",
    },
  ];
}

/**
 * Entitled to TC, and referrals on for `office`? null when fine, else the
 * refusal as [status, body].
 */
async function referralsGate(req, office) {
  const notEntitled = entitlementGate(req);
  if (notEntitled) return notEntitled;
  if (!(await tcReferrals.isEnabled(sessionTenantSlug(req), office))) {
    return [
      403,
      { success: false, error: 'Referrals are not switched on for this office.', code: 'REFERRALS_DISABLED' },
    ];
  }
  return null;
}

/**
 * The directory entry a referral names must be this office's, and active.
 * null when fine, else [status, message, code].
 */
async function directoryProblem(q, office, entryId) {
  if (!entryId) return null;
  const entry = await store.findEntry(q, office, entryId);
  if (!entry) return [404, "That specialist is not in this office's directory", 'DIRECTORY_ENTRY_NOT_FOUND'];
  if (!entry.active) return [409, 'That specialist is marked inactive', 'DIRECTORY_ENTRY_INACTIVE'];
  return null;
}

/**
 * RF-2: the confirmed checklist a save sends, against the CHOSEN directory
 * entry as it stands now (read with `q`, so inside the caller's transaction,
 * office-scoped). Every key must be one that entry asks for; with no entry
 * chosen the list must be empty. null when fine, else [400, message, code].
 * Never a reason to refuse a SUBMIT: an unticked item is the client's warning,
 * not the server's refusal — this only checks what is ticked.
 *
 * @param {object} q
 * @param {string} office
 * @param {string|null} entryId
 * @param {string[]} confirmed
 */
async function confirmedItemsProblem(q, office, entryId, confirmed) {
  if (!confirmed || confirmed.length === 0) return null;
  if (!entryId) {
    return [400, 'Pick a specialist before ticking what they ask for', 'REQUESTED_ITEMS_WITHOUT_SPECIALIST'];
  }
  const entry = await store.findEntry(q, office, entryId);
  if (!entry) return [404, "That specialist is not in this office's directory", 'DIRECTORY_ENTRY_NOT_FOUND'];
  const asked = new Set(store.itemsOf(entry.requested_items));
  const stray = confirmed.filter((k) => !asked.has(k));
  if (stray.length > 0) {
    return [400, 'That specialist does not ask for one of the ticked items', 'REQUESTED_ITEM_NOT_ASKED'];
  }
  return null;
}

/**
 * RF-2: what a save KEEPS when it does not send a checklist (an older client,
 * or a specialist change through the field edit): the stored confirmations
 * the (new) entry still asks for. Read with `q`, office-scoped.
 */
async function keptConfirmedItems(q, office, entryId, stored) {
  if (!entryId) return [];
  const entry = await store.findEntry(q, office, entryId);
  if (!entry) return [];
  return store.itemsOf(stored).filter((k) => store.itemsOf(entry.requested_items).includes(k));
}

/**
 * Inside a transaction: the draft, its event, its audit row.
 *
 * @param {import('express').Request} req
 * @param {object} client  a transaction client
 * @param {{ office: string, patient: { odPatientId: number, patientName: string, tcCaseId: string|null,
 *           sourceKind: string, sourceRef: string }, input: object, at: string }} args
 * @returns {Promise<{ referralId: string } | { refusal: [number, string, string] }>}
 */
async function createDraft(req, client, { office, patient, input, at }) {
  const actor = actorEmail(req);
  const problem = await directoryProblem(client, office, input.directoryEntryId);
  if (problem) return { refusal: problem };
  const confirmed = store.itemsOf(input.requestedItemsConfirmed ?? []);
  const itemsProblem = await confirmedItemsProblem(client, office, input.directoryEntryId, input.requestedItemsConfirmed ?? []);
  if (itemsProblem) return { refusal: itemsProblem };
  const row = await store.insertReferral(client, {
    office,
    ...patient,
    input: { ...input, requestedItemsConfirmed: confirmed },
    actor,
    at,
  });
  if (!row) throw new Error('referral was not stored');
  const referralId = String(row.referral_id);
  await store.insertEvent(client, { office, referralId, from: null, to: 'draft', actor, at, note: '', verb: 'create' });
  // In the transaction: no referral exists without its audit row.
  await auditTc(req, 'CREATE', 'tc_referral', referralId, { office, sourceRef: `${patient.sourceKind}:${patient.sourceRef}` });
  return { referralId };
}

/**
 * Create (and optionally submit) a referral for a caller outside TC.
 * Answers like a route: { status, body }.
 */
async function startReferral(req, { office, patient, input, submit }) {
  const at = transitions.clock().toISOString();
  const created = await withTenantTx(req, async (client) => {
    const draft = await createDraft(req, client, { office, patient, input, at });
    if (draft.refusal || !submit) return draft;
    const moved = await transitions.moveInTx(req, client, { office, referralId: draft.referralId, verb: 'submit' });
    // A brand-new draft that cannot be submitted is a bug, not a state to keep:
    // throwing rolls the draft, its event and its audit row back together.
    if (!moved.moved) throw new Error('a new referral could not be submitted');
    return draft;
  });
  if (created.refusal) {
    const [status, error, code] = created.refusal;
    return { status, body: { success: false, error, code } };
  }
  return { status: 201, body: { success: true, referral: await transitions.readBack(req, created.referralId, office) } };
}

module.exports = {
  entitlementGate,
  referralsGate,
  directoryProblem,
  confirmedItemsProblem,
  keptConfirmedItems,
  createDraft,
  startReferral,
};
