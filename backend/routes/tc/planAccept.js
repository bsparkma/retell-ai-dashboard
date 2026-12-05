'use strict';

/**
 * /api/tc/plan-accept — the office-level side of "Accept this plan" (CB-A).
 *
 *   GET  /activity?office=           the alert watch's feed: the first verified
 *                                    view of each version, and each acceptance,
 *                                    in the last 24 hours. Ids and times only —
 *                                    no name, no address, no words. Empty
 *                                    (enabled: false) unless the office's plan
 *                                    page AND accept switches are on; audited
 *                                    only when it returns an event.
 *   GET  /consent?office=            the office's financial-consent wording (or
 *                                    the clearly marked draft placeholder when it
 *                                    has saved none), its approval and the switch.
 *   PUT  /consent?office=            { text, baseVersion } — save new wording.
 *                                    Clears any approval. (tc.consult_content)
 *   POST /consent/approve?office=    { version, contentHash } — approve exactly
 *                                    the wording the approver read; the draft
 *                                    placeholder can never be approved.
 *                                    (tc.consult_content)
 *
 * WHY HERE AND NOT THE CB-T CONTENT LIBRARY. The library's blocks are consult
 * SECTIONS (a closed kind list with per-consult limits, case types, templates
 * and the builder's picker, CHECKed in tc_consult_blocks). Consent wording is
 * one office-wide text the patient page shows beside the accept box; making it
 * a fifth block kind would have reached into every one of those. It reuses the
 * library's RULES instead: plain text (consultContent.plainTextProblem), a
 * version the editor saves against, and an approval that names the exact
 * content hash it approved (tc_plan_accept_consent, tenant 1797100000000).
 *
 * CareIN seeds NO approved wording. Until an office approves its own, the
 * patient page never offers "Accept this plan".
 *
 * Office: the gated ?office= (requireOffice) on every route. Audit: ids and
 * slugs only — never the wording.
 */

const express = require('express');

const { contract, requireOffice, actorEmail, parseBody, h, auditTc, iso } = require('./helpers');
const { audit } = require('../../platform/audit');
const { holdsPermission, requirePermission } = require('../../config/permissions');
const { withTenantTx } = require('./tx');
const tenantDb = require('../../platform/tenantDb');
const { sessionTenantSlug } = require('../../platform/sessionTenant');
const tcPlanPage = require('../../config/tcPlanPage');
const tcPlanAccept = require('../../config/tcPlanAccept');
const store = require('./planAcceptStore');

const {
  TcPlanAcceptConsentSaveRequest,
  TcPlanAcceptConsentApproveRequest,
  TcPlanAcceptConsentState,
  TcPlanActivity,
  PLAN_ACCEPT_DRAFT_CONSENT,
  PLAN_ACTIVITY_WINDOW_HOURS,
  PLAN_ACTIVITY_MAX,
  planAcceptConsentHash,
  planAcceptConsentProblem,
  planAcceptConsentIsDraft,
  planAcceptRefusalSlug,
} = contract;

const router = express.Router();
const canWrite = requirePermission('tc.consult_content');

let clock = () => new Date();
/** TESTS ONLY. */
function setClockForTests(fn) {
  clock = fn || (() => new Date());
}

function refuse(res, status, code, error) {
  return res.status(status).json({ success: false, error, code });
}

/** One audit row for a refused consent write (the office and a slug; never the wording). */
function auditRefusal(req, office, code) {
  return audit(req, {
    action: 'UPDATE',
    resourceType: 'tc_plan_accept_consent',
    resourceId: office,
    result: 'ERROR',
    office,
    priorState: planAcceptRefusalSlug(code),
  });
}

/** The editor's view of a row (or of the placeholder when there is none). */
async function consentState(req, row, office) {
  const text = row ? String(row.consent_text) : PLAN_ACCEPT_DRAFT_CONSENT;
  return TcPlanAcceptConsentState.parse({
    text,
    version: row ? Number(row.version) : 0,
    contentHash: planAcceptConsentHash(text),
    approved: store.approvedConsentOf(row) !== null,
    approvedBy: row && row.approved_by != null ? String(row.approved_by) : null,
    approvedAt: row ? iso(row.approved_at) : null,
    updatedBy: row ? String(row.updated_by) : null,
    updatedAt: row ? iso(row.updated_at) : null,
    isPlaceholder: !row,
    acceptEnabled: (await tcPlanAccept.isEnabled(sessionTenantSlug(req), office)) === true,
    canEdit: holdsPermission(req, 'tc.consult_content'),
  });
}

// ── GET /activity ───────────────────────────────────────────────────────────

router.get(
  '/activity',
  requireOffice,
  h(async (req, res) => {
    const office = req.tcOffice;
    // (Fix round 1, F3) The whole feed — opened AND accepted — is "Accept this
    // plan"'s: with the office's accept switch off (or the plan page off) it is
    // empty, so the dashboard behaves exactly as CB-P1 did.
    const tenantSlug = sessionTenantSlug(req);
    const enabled =
      (await tcPlanPage.isEnabled(tenantSlug, office)) === true && (await tcPlanAccept.isEnabled(tenantSlug, office)) === true;
    if (!enabled) return res.json({ success: true, activity: TcPlanActivity.parse({ enabled: false, events: [] }) });
    const since = new Date(clock().getTime() - PLAN_ACTIVITY_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
    const { viewed, accepted } = await tenantDb.withTenantDb(req, async (pool) => ({
      viewed: await store.firstViewedSince(pool, office, since),
      accepted: await store.acceptedSince(pool, office, since),
    }));
    const events = [
      ...viewed.map((r) => ({ kind: 'viewed', pageId: String(r.page_id), caseId: String(r.case_id), version: Number(r.version), at: iso(r.first_viewed_at) })),
      ...accepted.map((r) => ({ kind: 'accepted', pageId: String(r.page_id), caseId: String(r.case_id), version: Number(r.version), at: iso(r.accepted_at) })),
    ]
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
      .slice(-PLAN_ACTIVITY_MAX);
    // No PHI is served (ids and times), but who saw what is on the record —
    // only when something was served: an empty poll writes no row (F3).
    if (events.length > 0) await auditTc(req, 'READ', 'tc_plan_page.activity', null, { office });
    return res.json({ success: true, activity: TcPlanActivity.parse({ enabled: true, events }) });
  })
);

// ── GET /consent ────────────────────────────────────────────────────────────

router.get(
  '/consent',
  requireOffice,
  h(async (req, res) => {
    const office = req.tcOffice;
    const row = await tenantDb.withTenantDb(req, (pool) => store.findConsent(pool, office));
    await auditTc(req, 'READ', 'tc_plan_accept_consent', office, { office });
    return res.json({ success: true, consent: await consentState(req, row, office) });
  })
);

// ── PUT /consent ────────────────────────────────────────────────────────────

router.put(
  '/consent',
  requireOffice,
  canWrite,
  h(async (req, res) => {
    const office = req.tcOffice;
    const body = parseBody(res, TcPlanAcceptConsentSaveRequest, req.body);
    if (!body) return undefined;
    const problem = planAcceptConsentProblem(body.text);
    if (problem) {
      await auditRefusal(req, office, 'PLAN_ACCEPT_CONSENT_INVALID');
      return refuse(res, 400, 'PLAN_ACCEPT_CONSENT_INVALID', `${problem}.`);
    }
    const by = actorEmail(req);
    const at = clock().toISOString();
    const out = await withTenantTx(req, async (client) => {
      const row = await store.findConsent(client, office, { forUpdate: true });
      const current = row ? Number(row.version) : 0;
      if (current !== body.baseVersion) return { conflict: true };
      if (!row) {
        await store.insertConsent(client, { office, text: body.text, by, at });
        return { version: 1, wasApproved: false };
      }
      const version = await store.saveConsent(client, { office, baseVersion: current, text: body.text, by, at });
      return version === null ? { conflict: true } : { version, wasApproved: row.approved === true };
    });
    if (out.conflict) {
      await auditRefusal(req, office, 'PLAN_ACCEPT_CONSENT_CONFLICT');
      return refuse(res, 409, 'PLAN_ACCEPT_CONSENT_CONFLICT', 'The wording was saved by someone else since you opened it. Reload, then make your change again.');
    }
    await auditTc(req, 'UPDATE', 'tc_plan_accept_consent', office, { office, priorState: out.wasApproved ? 'approved' : 'unapproved' });
    const row = await tenantDb.withTenantDb(req, (pool) => store.findConsent(pool, office));
    return res.json({ success: true, consent: await consentState(req, row, office) });
  })
);

// ── POST /consent/approve ───────────────────────────────────────────────────

router.post(
  '/consent/approve',
  requireOffice,
  canWrite,
  h(async (req, res) => {
    const office = req.tcOffice;
    const body = parseBody(res, TcPlanAcceptConsentApproveRequest, req.body);
    if (!body) return undefined;
    const by = actorEmail(req);
    const at = clock().toISOString();
    const out = await withTenantTx(req, async (client) => {
      const row = await store.findConsent(client, office, { forUpdate: true });
      if (!row || Number(row.version) !== body.version) return { code: 'PLAN_ACCEPT_CONSENT_CONFLICT' };
      const text = String(row.consent_text);
      const hash = planAcceptConsentHash(text);
      if (hash !== body.contentHash) return { code: 'PLAN_ACCEPT_CONSENT_CHANGED' };
      // (F2) The marker or the placeholder's instruction sentence, folded for case, spacing and dashes.
      if (planAcceptConsentIsDraft(text)) return { code: 'PLAN_ACCEPT_CONSENT_DRAFT' };
      if (planAcceptConsentProblem(text)) return { code: 'PLAN_ACCEPT_CONSENT_INVALID' };
      const done = await store.approveConsent(client, { office, version: body.version, hash, by, at });
      return done === null ? { code: 'PLAN_ACCEPT_CONSENT_CONFLICT' } : { ok: true };
    });
    if (!out.ok) {
      await auditRefusal(req, office, out.code);
      const words = {
        PLAN_ACCEPT_CONSENT_CONFLICT: [409, 'The wording changed since you opened it. Reload and read it again before approving.'],
        PLAN_ACCEPT_CONSENT_CHANGED: [409, 'What you approved is not the wording on file. Reload and read it again before approving.'],
        PLAN_ACCEPT_CONSENT_DRAFT: [400, 'This is CareIN’s draft placeholder. Replace it with your office’s own wording, save it, then approve.'],
        PLAN_ACCEPT_CONSENT_INVALID: [400, 'The wording is not plain text. Edit it, save it, then approve.'],
      }[out.code];
      return refuse(res, words[0], out.code, words[1]);
    }
    await auditTc(req, 'UPDATE', 'tc_plan_accept_consent.approve', office, { office, priorState: 'unapproved' });
    const row = await tenantDb.withTenantDb(req, (pool) => store.findConsent(pool, office));
    return res.json({ success: true, consent: await consentState(req, row, office) });
  })
);

module.exports = router;
module.exports.setClockForTests = setClockForTests;
