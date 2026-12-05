'use strict';

/**
 * /api/tc/cases/:caseId/plan-pages — the coordinator's side of the patient's
 * TREATMENT PLAN PAGE (CB-P1).
 *
 *   GET  /:caseId/plan-pages                 the office's switch and the case's
 *                                            sent versions (newest first): sent,
 *                                            first / last viewed, views, state.
 *   POST /:caseId/plan-pages/preview         { expiryDays, consultVersion } →
 *                                            exactly what a send would freeze,
 *                                            drawn by the page's own renderer.
 *   POST /:caseId/plan-pages/send            { recipient, expiryDays, consultVersion }
 *   POST /:caseId/plan-pages/:pageId/revoke  the link stops working now.
 *
 * THE SEND, in ONE transaction on the case row (FOR UPDATE):
 *   1. the office's tc_plan_page_enabled switch must be ON (409), the address
 *      usable (400), email able to leave this office (503);
 *   2. the consult AS STORED must be the version the coordinator previewed
 *      (409 PLAN_PAGE_CONSULT_CHANGED) and pass buildPlanPageContent's
 *      refusals (400: no consult, an unusable block, an unpresentable pick, an
 *      unpriced item, a monthly option no longer offered);
 *   3. the address must not have opted out of the office's email (409);
 *   4. the link and its unsubscribe link are minted (hashes only stored) and
 *      registered in the control-plane index (fail closed);
 *   5. the new version is written with its snapshot; every older version of
 *      the case is SUPERSEDED (revoked) and its browsers signed out;
 *   6. a case at an EARLIER stage (PLAN_PAGE_PRESENTS_FROM) moves to Presented
 *      through the existing status transition (routes/tc/caseStatus.js) —
 *      never backwards, never from Presented or later;
 *   7. the audit rows are written (fail closed: no trail, no email);
 *   8. the ONE link email goes (services/messaging/planPageEmail.js). If ACS
 *      does not take it, the transaction ROLLS BACK: no version, nothing
 *      superseded, no status move — and an ERROR audit row says so.
 *   Only then does it commit and answer.
 *
 * Office and case are the server's: the office is the gated `?office=`; the
 * case must exist IN that office; the bodies are strict and name neither.
 * The address the coordinator may correct (a typo) is what is snapshotted.
 *
 * Audit (ids and slugs only — never the address, the snapshot or any wording):
 *   tc_plan_page          READ (status), CREATE (a send), UPDATE (revoke)
 *   tc_plan_page.preview  READ (a preview; resource = the case)
 *   tc_plan_page.superseded  UPDATE (each older version a re-send replaced)
 *   tc_case               UPDATE (the move to Presented)
 *
 * NO Open Dental call, read or write. No AI.
 */

const express = require('express');
const { randomUUID } = require('node:crypto');

const { contract, requireOffice, actorEmail, parseBody, h, auditTc, iso, notFound } = require('./helpers');
const { audit } = require('../../platform/audit');
const { withTenantTx } = require('./tx');
const tenantDb = require('../../platform/tenantDb');
const { sessionTenantSlug } = require('../../platform/sessionTenant');
const caseStore = require('./caseStore');
const caseStatus = require('./caseStatus');
const consults = require('./consults');
const contentStore = require('./consultContentStore');
const pageStore = require('./planPageStore');
const tcPlanPage = require('../../config/tcPlanPage');
const acsConfig = require('../../config/acsEmail');
const odOffices = require('../../config/odOffices');
const planPageEmail = require('../../services/messaging/planPageEmail');

const {
  z,
  Uuid,
  LibrarySectionSchemas,
  TcPlanPageSendRequest,
  TcPlanPagePreviewRequest,
  TcPlanPageSummary,
  TcPlanPageStatus,
  TC_PLAN_PAGE_ERROR,
  PLAN_PAGE_PRESENTS_FROM,
  buildPlanPageContent,
  renderPlanPageDocument,
  planPageExpiresAt,
  planPageStateOf,
} = contract;

// Mounted at /cases (before the case router), the gate on each route.
const router = express.Router();

const RESOURCE = 'tc_plan_page';
const FINANCING_SECTIONS = ['financing_providers', 'financing_settings', 'financing_config'];
const RevokeBody = z.object({}).strict();

/** The clock (a seam for the tests). */
let clock = () => new Date();
function setClockForTests(fn) {
  clock = fn || (() => new Date());
}

/** A refusal the handlers answer with. */
class Refusal extends Error {
  /** @param {number} status @param {string} code @param {string} error */
  constructor(status, code, error) {
    super(error);
    this.status = status;
    this.code = code;
  }
}

function refuse(res, status, code, error) {
  return res.status(status).json({ success: false, error, code });
}

/** A stored row → the coordinator's summary of one version. */
function toSummary(r, now) {
  const revokeReason = r.revoke_reason == null ? null : String(r.revoke_reason);
  const expiresAt = iso(r.expires_at);
  return TcPlanPageSummary.parse({
    pageId: String(r.page_id),
    version: Number(r.version),
    recipient: String(r.recipient_address),
    sentAt: iso(r.sent_at),
    sentBy: String(r.sent_by),
    expiresAt,
    revokedAt: iso(r.revoked_at),
    revokedBy: r.revoked_by == null ? null : String(r.revoked_by),
    revokeReason,
    firstViewedAt: iso(r.first_viewed_at),
    lastViewedAt: iso(r.last_viewed_at),
    viewCount: Number(r.view_count) || 0,
    state: planPageStateOf({ revokeReason, expiresAt }, now),
  });
}

/** The status list for a case (the switch and the versions). */
async function statusOf(q, req, office, caseId, now) {
  const rows = await pageStore.listForCase(q, office, caseId);
  return TcPlanPageStatus.parse({
    enabled: (await tcPlanPage.isEnabled(sessionTenantSlug(req), office)) === true,
    pages: rows.map((r) => toSummary(r, now)),
  });
}

/** One library section, parsed, or null when absent or no longer valid. */
function section(rows, name) {
  const row = rows.find((r) => r.section === name);
  if (!row) return null;
  const value = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
  const parsed = LibrarySectionSchemas[name].safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Everything the snapshot is built from, read from THIS office: the case, the
 * consult as stored, the merged content library, the picked gallery cases and
 * the office's financing setup and identity.
 * @returns {Promise<null | { tcCase: object, consultRow: object|null, input: object }>}
 */
async function gather(q, req, office, caseId) {
  const tcCase = await caseStore.loadCaseAggregate(q, office, caseId);
  if (!tcCase) return null;
  const row = await consults.loadConsultRow(q, office, caseId);
  const picks = row ? (row.gallery_picks || []).map(String) : [];
  const { presentable } = await consults.galleryStatus(q, office, picks, false);
  const galleryRows = picks.length
    ? (
        await q.query('SELECT gallery_id, category, description FROM tc_gallery_cases WHERE office_id = $1 AND gallery_id = ANY($2)', [
          office,
          picks,
        ])
      ).rows
    : [];
  const library = row && (row.block_keys || []).length ? await contentStore.loadBlocks(q, office) : [];
  const lib = (
    await q.query('SELECT section, value FROM tc_library_config WHERE office_id = $1 AND section = ANY($2)', [office, FINANCING_SECTIONS])
  ).rows;
  const tenantSlug = sessionTenantSlug(req);
  const details = acsConfig.practiceDetailsFor(tenantSlug, office);
  return {
    tcCase,
    consultRow: row,
    input: {
      consult: row
        ? {
            version: Number(row.version),
            sectionsOn: (row.sections_on || []).map(String),
            caseType: row.case_type == null ? null : String(row.case_type),
            personalNote: String(row.personal_note ?? ''),
            blocks: (row.block_keys || []).map(String),
            galleryPicks: picks,
            financingChoices: consults.jsonArray(row.financing_choices),
            showPayInFull: row.show_pay_in_full !== false,
            nextStep: String(row.next_step ?? ''),
          }
        : null,
      tcCase,
      library,
      gallery: galleryRows.map((g) => ({
        galleryId: String(g.gallery_id),
        category: String(g.category ?? ''),
        description: String(g.description ?? ''),
        presentable: presentable.has(String(g.gallery_id)),
      })),
      financing: {
        providers: section(lib, 'financing_providers') || [],
        settings: section(lib, 'financing_settings'),
        config: section(lib, 'financing_config'),
      },
      office: {
        name: acsConfig.practiceNameFor(tenantSlug, office) || odOffices.describeOffice(office).officeName,
        phone: details.phone || null,
      },
    },
  };
}

/**
 * The snapshot for a send or a preview, or a Refusal. The consult must be the
 * version the coordinator is looking at.
 */
function snapshotOf(gathered, consultVersion, expiresAt) {
  const stored = gathered.consultRow ? Number(gathered.consultRow.version) : 0;
  if (stored >= 1 && stored !== consultVersion) {
    throw new Refusal(
      409,
      TC_PLAN_PAGE_ERROR.PLAN_PAGE_CONSULT_CHANGED,
      'The consult was saved since this was opened. Look at the preview again, then send.'
    );
  }
  const built = buildPlanPageContent({ ...gathered.input, expiresAt });
  if (!built.ok) throw new Refusal(400, built.code, built.error);
  return built.content;
}

/** Answer a Refusal; rethrow anything else. */
function answerRefusal(res, err) {
  if (err instanceof Refusal) return refuse(res, err.status, err.code, err.message);
  throw err;
}

// ── GET /:caseId/plan-pages ─────────────────────────────────────────────────

router.get(
  '/:caseId/plan-pages',
  requireOffice,
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.caseId);
    if (!parsed.success) return notFound(res, 'case');
    const office = req.tcOffice;
    const caseId = parsed.data;
    const now = clock();
    const status = await tenantDb.withTenantDb(req, async (pool) => {
      if (!(await caseStore.getCaseHeader(pool, office, caseId))) return null;
      return statusOf(pool, req, office, caseId, now);
    });
    if (!status) return notFound(res, 'case');
    await auditTc(req, 'READ', RESOURCE, caseId, { office });
    return res.json({ success: true, status });
  })
);

// ── POST /:caseId/plan-pages/preview ────────────────────────────────────────

router.post(
  '/:caseId/plan-pages/preview',
  requireOffice,
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.caseId);
    if (!parsed.success) return notFound(res, 'case');
    const body = parseBody(res, TcPlanPagePreviewRequest, req.body);
    if (!body) return undefined;
    const office = req.tcOffice;
    const caseId = parsed.data;
    let content;
    try {
      content = await tenantDb.withTenantDb(req, async (pool) => {
        const gathered = await gather(pool, req, office, caseId);
        if (!gathered) return null;
        return snapshotOf(gathered, body.consultVersion, planPageExpiresAt(clock(), body.expiryDays));
      });
    } catch (err) {
      return answerRefusal(res, err);
    }
    if (!content) return notFound(res, 'case');
    // The plan is PHI: reading it here is on the record, like any read of the case.
    await auditTc(req, 'READ', `${RESOURCE}.preview`, caseId, { office });
    // The page's own renderer; photos are labelled boxes (no patient session here).
    const html = renderPlanPageDocument(content, { imageSrc: () => null });
    return res.json({ success: true, preview: { html, content } });
  })
);

// ── POST /:caseId/plan-pages/send ───────────────────────────────────────────

router.post(
  '/:caseId/plan-pages/send',
  requireOffice,
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.caseId);
    if (!parsed.success) return notFound(res, 'case');
    const body = parseBody(res, TcPlanPageSendRequest, req.body);
    if (!body) return undefined;
    const office = req.tcOffice;
    const caseId = parsed.data;
    const actor = actorEmail(req);
    const tenantSlug = sessionTenantSlug(req);
    const at = clock();
    const sentAt = at.toISOString();
    const expiresAt = planPageExpiresAt(at, body.expiryDays);

    if ((await tcPlanPage.isEnabled(tenantSlug, office)) !== true) {
      return refuse(
        res,
        409,
        TC_PLAN_PAGE_ERROR.PLAN_PAGE_DISABLED,
        'Sending plans to patients is switched off for this office. An admin can turn it on in Office settings.'
      );
    }
    const recipient = planPageEmail.recipientOf(body.recipient);
    if (!recipient) {
      return refuse(res, 400, TC_PLAN_PAGE_ERROR.PLAN_PAGE_NO_EMAIL, 'Enter the patient’s email address (one address, like name@example.com).');
    }
    if ((await planPageEmail.unavailableReason(tenantSlug, office)) !== null) {
      return refuse(
        res,
        503,
        TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_UNAVAILABLE,
        'Email cannot go out from this office right now (it is switched off or not set up). Nothing was sent.'
      );
    }

    const pageId = randomUUID();
    let outcome;
    try {
      outcome = await withTenantTx(req, async (client) => {
        const locked = await client.query(
          'SELECT case_id, status FROM tc_cases WHERE office_id = $1 AND case_id = $2 FOR UPDATE',
          [office, caseId]
        );
        if (locked.rows.length === 0) return { missing: true };
        const fromStatus = String(locked.rows[0].status);

        const gathered = await gather(client, req, office, caseId);
        if (!gathered) return { missing: true };
        const content = snapshotOf(gathered, body.consultVersion, expiresAt);

        if (!(await planPageEmail.patientMayEmail(client, { office, address: recipient }))) {
          throw new Refusal(
            409,
            TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_OPTED_OUT,
            'This address unsubscribed from the office’s email, so the plan was not sent. Share it another way.'
          );
        }

        // The links: hashes only stored; both registered before the email can leave.
        const link = planPageEmail.mintPageLink();
        const unsubscribe = planPageEmail.mintUnsubscribe();
        try {
          await planPageEmail.registerLinks(req, { page: link, unsubscribe, expiresAt });
        } catch {
          throw new Refusal(502, TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_FAILED, 'The link could not be set up, so nothing was sent. Try again.');
        }

        // A re-send replaces every older version: those links stop working,
        // and their browsers are signed out.
        const superseded = await pageStore.supersedeLive(client, { office, caseId, by: actor, at: sentAt });
        await pageStore.deleteSessionsFor(client, office, superseded);
        const version = await pageStore.nextVersion(client, office, caseId);
        await pageStore.insertPage(client, {
          pageId,
          office,
          caseId,
          version,
          tokenHash: link.hash,
          unsubscribeHash: unsubscribe.hash,
          recipient,
          content,
          consultVersion: Number(gathered.consultRow.version),
          sentBy: actor,
          sentAt,
          expiresAt,
        });

        // Forward only: an earlier stage moves to Presented through the
        // existing transition; Presented and later are never touched.
        let moved = false;
        if (PLAN_PAGE_PRESENTS_FROM.includes(fromStatus)) {
          const applied = await caseStatus.applyStatusChange(client, {
            office,
            caseId,
            status: 'presented',
            lostReason: null,
            note: 'Treatment plan sent to the patient',
            actor,
            now: sentAt,
          });
          moved = !applied.missing && !applied.unchanged;
        }

        // The trail before the email (fail closed: no trail, no send).
        await auditTc(req, 'CREATE', RESOURCE, pageId, { office, sourceRef: `case:${caseId}` });
        for (const id of superseded) {
          await auditTc(req, 'UPDATE', `${RESOURCE}.superseded`, id, { office, sourceRef: `case:${caseId}`, priorState: 'live' });
        }
        if (moved) await auditTc(req, 'UPDATE', 'tc_case', caseId, { office, priorState: fromStatus });

        try {
          await planPageEmail.sendLink({ tenantSlug, office, recipient, url: link.url, unsubscribeUrl: unsubscribe.url, expiresAt });
        } catch (err) {
          console.error(`[tc/plan-page] link email not accepted office=${office}:`, err && err.code ? err.code : 'SEND_FAILED');
          throw new Refusal(
            502,
            TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_FAILED,
            'The email service did not take the email, so nothing was sent and nothing changed. Try again in a few minutes.'
          );
        }
        return { missing: false, moved };
      });
    } catch (err) {
      if (err instanceof Refusal && err.code === TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_FAILED) {
        // Rolled back. The attempt's rows above stay in the append-only trail;
        // this one says it did not happen.
        await audit(req, {
          action: 'CREATE',
          resourceType: RESOURCE,
          resourceId: pageId,
          result: 'ERROR',
          office,
          sourceRef: `case:${caseId}`,
          priorState: 'email_not_accepted',
        });
      }
      return answerRefusal(res, err);
    }
    if (outcome.missing) return notFound(res, 'case');

    console.log(`[tc/plan-page] sent office=${office}`);
    const status = await tenantDb.withTenantDb(req, (pool) => statusOf(pool, req, office, caseId, clock()));
    const page = status.pages.find((p) => p.pageId === pageId);
    return res.json({ success: true, page, movedToPresented: outcome.moved, status });
  })
);

// ── POST /:caseId/plan-pages/:pageId/revoke ─────────────────────────────────

router.post(
  '/:caseId/plan-pages/:pageId/revoke',
  requireOffice,
  h(async (req, res) => {
    const c = Uuid.safeParse(req.params.caseId);
    const p = Uuid.safeParse(req.params.pageId);
    if (!c.success || !p.success) return notFound(res, 'plan page');
    if (!parseBody(res, RevokeBody, req.body || {})) return undefined;
    const office = req.tcOffice;
    const caseId = c.data;
    const pageId = p.data.toLowerCase();
    const actor = actorEmail(req);
    const now = clock();

    const result = await withTenantTx(req, async (client) => {
      const before = await pageStore.findSummary(client, office, caseId, pageId);
      if (!before) return { missing: true };
      const revoked = await pageStore.revokeOne(client, { office, caseId, pageId, by: actor, at: now.toISOString() });
      if (!revoked) return { missing: false, changed: false };
      await pageStore.deleteSessionsFor(client, office, [pageId]);
      const prior = planPageStateOf({ revokeReason: null, expiresAt: iso(before.expires_at) }, now);
      await auditTc(req, 'UPDATE', RESOURCE, pageId, { office, sourceRef: `case:${caseId}`, priorState: prior });
      return { missing: false, changed: true };
    });
    if (result.missing) return notFound(res, 'plan page');
    const status = await tenantDb.withTenantDb(req, (pool) => statusOf(pool, req, office, caseId, clock()));
    return res.json({ success: true, revoked: result.changed, status });
  })
);

module.exports = router;
module.exports.setClockForTests = setClockForTests;
module.exports.Refusal = Refusal;
