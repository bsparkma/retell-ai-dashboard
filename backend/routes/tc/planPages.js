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
 *   (CB-A)
 *   GET  /:caseId/plan-pages/:pageId/record  the printable "Accepted plan"
 *                                            record (text/html): the frozen
 *                                            snapshot, the consent wording
 *                                            shown, the typed name, when, the
 *                                            device. Print / Save as PDF is v1.
 *   POST /:caseId/plan-pages/:pageId/chart-item  { event: 'sent' | 'accepted' }
 *                                            → the activity item the existing
 *                                            "Log to chart" dialog (AT-2) opens
 *                                            with the ready-made note. Makes a
 *                                            note_added case event by the TC who
 *                                            pressed (once per page and event);
 *                                            writes NOTHING to Open Dental.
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
 *   7. the ONE link email goes (services/messaging/planPageEmail.js). If ACS
 *      does not take it, the transaction ROLLS BACK: no version, nothing
 *      superseded, no status move.
 *   8. it commits; only THEN are the success audit rows written (fix round 1:
 *      audit() has its own connection, so a row written inside would outlive
 *      a rollback).
 *   Every refusal — before or inside the transaction — writes exactly ONE
 *   audit row (`tc_plan_page.send`, the case id, the office, a slug), and no
 *   success row. (Fix round 1) The body also names the preview's content hash
 *   (409 PLAN_CHANGED_SINCE_PREVIEW when the snapshot differs) and, for an
 *   address other than the case's, confirmRecipient: true (409
 *   RECIPIENT_CONFIRM_REQUIRED otherwise; the CREATE row then carries the slug
 *   recipient_edited).
 *
 * Office and case are the server's: the office is the gated `?office=`; the
 * case must exist IN that office; the bodies are strict and name neither.
 * The address the coordinator may correct (a typo) is what is snapshotted.
 *
 * Audit (ids and slugs only — never the address, the snapshot or any wording):
 *   tc_plan_page          READ (status), CREATE (a send), UPDATE (revoke)
 *   tc_plan_page.send     CREATE ERROR / UNAUTHORIZED (a refused send; resource = the case)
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
const tcPlanAccept = require('../../config/tcPlanAccept');
const acceptStore = require('./planAcceptStore');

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
  planPageContentHash,
  planPageRecipientEdited,
  planPageRefusalSlug,
  TcPlanPageVersion,
  PlanChartEvent,
  planChartNoteText,
  renderPlanAcceptRecordDocument,
  PLAN_ACCEPT_RECORD_CSP,
  TcPlanPageContent,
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
  /** @param {number} status @param {string} code @param {string} error @param {string|null} [slug] the audit slug, when not the code's own */
  constructor(status, code, error, slug = null) {
    super(error);
    this.status = status;
    this.code = code;
    this.slug = slug;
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

/**
 * The status list for a case (the switches and the versions), each version
 * with (CB-A) its acceptance and its chart-note items.
 */
async function statusOf(q, req, office, caseId, now) {
  const rows = await pageStore.listForCase(q, office, caseId);
  const ids = rows.map((r) => String(r.page_id));
  const acceptances = new Map((await acceptStore.acceptancesFor(q, office, ids)).map((a) => [String(a.page_id), a]));
  const items = await acceptStore.chartItemsFor(q, office, ids);
  const itemIdOf = (i) => `case_event:${String(i.event_id)}`;
  const charted = await acceptStore.chartedItemIds(q, office, items.map(itemIdOf));
  const itemFor = (pageId, event) => {
    const i = items.find((x) => String(x.page_id) === pageId && x.event === event);
    return i ? { itemId: itemIdOf(i), onChart: charted.has(itemIdOf(i)) } : null;
  };
  const tenantSlug = sessionTenantSlug(req);
  const acceptOn = (await tcPlanAccept.isEnabled(tenantSlug, office)) === true;
  const consentApproved = acceptStore.approvedConsentOf(await acceptStore.findConsent(q, office)) !== null;
  return TcPlanPageStatus.parse({
    enabled: (await tcPlanPage.isEnabled(tenantSlug, office)) === true,
    accept: { enabled: acceptOn, consentApproved },
    pages: rows.map((r) => {
      const pageId = String(r.page_id);
      const a = acceptances.get(pageId);
      return TcPlanPageVersion.parse({
        ...toSummary(r, now),
        acceptance: a ? acceptStore.toAcceptanceSummary(a) : null,
        chartItems: { sent: itemFor(pageId, 'sent'), accepted: itemFor(pageId, 'accepted') },
      });
    }),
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
            // (CB-P2) "What we found" — the stored findings, as the builder saved them.
            findings: consults.jsonArray(row.findings),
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
    // (Fix round 1) The send names this hash; a different snapshot at send is refused.
    return res.json({ success: true, preview: { html, content, previewHash: planPageContentHash(content) } });
  })
);

// ── POST /:caseId/plan-pages/send ───────────────────────────────────────────

/** (Fix round 1) Refusals that are a gate saying no, rather than a fault: audited UNAUTHORIZED. */
const UNAUTHORIZED_REFUSALS = new Set([TC_PLAN_PAGE_ERROR.PLAN_PAGE_DISABLED, TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_OPTED_OUT]);

/**
 * (Fix round 1) ONE audit row for a refused send: the case id, the office and
 * a slug (planPageRefusalSlug, or the refusal's own) — never an address or
 * any typed text. Fail closed like every audit write.
 */
function auditRefusal(req, { office, caseId, refusal }) {
  return audit(req, {
    action: 'CREATE',
    resourceType: `${RESOURCE}.send`,
    resourceId: caseId,
    result: UNAUTHORIZED_REFUSALS.has(refusal.code) ? 'UNAUTHORIZED' : 'ERROR',
    office,
    priorState: refusal.slug || planPageRefusalSlug(refusal.code),
  });
}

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

    const pageId = randomUUID();
    let outcome;
    try {
      if ((await tcPlanPage.isEnabled(tenantSlug, office)) !== true) {
        throw new Refusal(
          409,
          TC_PLAN_PAGE_ERROR.PLAN_PAGE_DISABLED,
          'Sending plans to patients is switched off for this office. An admin can turn it on in Office settings.'
        );
      }
      const recipient = planPageEmail.recipientOf(body.recipient);
      if (!recipient) {
        throw new Refusal(400, TC_PLAN_PAGE_ERROR.PLAN_PAGE_NO_EMAIL, 'Enter the patient’s email address (one address, like name@example.com).');
      }
      if ((await planPageEmail.unavailableReason(tenantSlug, office)) !== null) {
        throw new Refusal(
          503,
          TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_UNAVAILABLE,
          'Email cannot go out from this office right now (it is switched off or not set up). Nothing was sent.'
        );
      }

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

        // (Fix round 1) What would be frozen must be what was previewed.
        if (planPageContentHash(content) !== body.previewHash) {
          throw new Refusal(
            409,
            TC_PLAN_PAGE_ERROR.PLAN_CHANGED_SINCE_PREVIEW,
            'Something in the plan changed since the preview. Look at the preview again, then send.'
          );
        }

        // (Fix round 1) An address that is not the one on the case needs a
        // human's confirmation. The answer never repeats either address.
        const edited = planPageRecipientEdited(recipient, gathered.tcCase.email);
        if (edited && body.confirmRecipient !== true) {
          throw new Refusal(
            409,
            TC_PLAN_PAGE_ERROR.RECIPIENT_CONFIRM_REQUIRED,
            'This is not the email address on the case. Confirm that the link and the code should go to the address you typed.'
          );
        }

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
          throw new Refusal(
            502,
            TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_FAILED,
            'The link could not be set up, so nothing was sent. Try again.',
            'link_not_registered'
          );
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

        try {
          await planPageEmail.sendLink({ tenantSlug, office, recipient, url: link.url, unsubscribeUrl: unsubscribe.url, expiresAt });
        } catch (err) {
          console.error(`[tc/plan-page] link email not accepted office=${office}:`, err && err.code ? err.code : 'SEND_FAILED');
          throw new Refusal(
            502,
            TC_PLAN_PAGE_ERROR.PLAN_PAGE_EMAIL_FAILED,
            'The email service did not take the email, so nothing was sent and nothing changed. Try again in a few minutes.',
            'email_not_accepted'
          );
        }
        return { missing: false, moved, superseded, fromStatus, edited };
      });
    } catch (err) {
      if (err instanceof Refusal) {
        // Rolled back (or never begun): ONE row says what was refused, and no
        // success row exists to contradict it.
        await auditRefusal(req, { office, caseId, refusal: err });
      }
      return answerRefusal(res, err);
    }
    if (outcome.missing) return notFound(res, 'case');

    // (Fix round 1) The success rows only AFTER the email was accepted and the
    // transaction committed: audit() writes through its own connection, so a
    // row written inside the transaction would survive a rollback and claim
    // what never happened. If a write here fails, the request answers 500
    // AUDIT_FAILED (h()) — the send itself has happened and is stored.
    await auditTc(req, 'CREATE', RESOURCE, pageId, {
      office,
      sourceRef: `case:${caseId}`,
      priorState: outcome.edited ? 'recipient_edited' : null,
    });
    for (const id of outcome.superseded) {
      await auditTc(req, 'UPDATE', `${RESOURCE}.superseded`, id, { office, sourceRef: `case:${caseId}`, priorState: 'live' });
    }
    if (outcome.moved) await auditTc(req, 'UPDATE', 'tc_case', caseId, { office, priorState: outcome.fromStatus });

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

// ── GET /:caseId/plan-pages/:pageId/record (CB-A) ───────────────────────────

/**
 * The printable "Accepted plan" record: the version's frozen snapshot (the
 * very content the patient accepted, never a copy), then the acceptance. A
 * whole HTML document with its own strict policy (no script, no images, no
 * external anything); the browser's Print / Save as PDF is the v1 "PDF".
 * Audited as a READ of the acceptance.
 */
router.get(
  '/:caseId/plan-pages/:pageId/record',
  requireOffice,
  h(async (req, res) => {
    const c = Uuid.safeParse(req.params.caseId);
    const p = Uuid.safeParse(req.params.pageId);
    if (!c.success || !p.success) return notFound(res, 'plan page');
    const office = req.tcOffice;
    const caseId = c.data;
    const pageId = p.data.toLowerCase();
    const found = await tenantDb.withTenantDb(req, async (pool) => {
      const res2 = await pool.query(
        'SELECT page_id, case_id, version, content, sent_at FROM tc_plan_pages WHERE office_id = $1 AND case_id = $2 AND page_id = $3',
        [office, caseId, pageId]
      );
      const page = res2.rows[0];
      if (!page) return null;
      const acceptance = await acceptStore.acceptanceFor(pool, office, pageId);
      return { page, acceptance };
    });
    if (!found) return notFound(res, 'plan page');
    if (!found.acceptance) {
      return refuse(res, 404, 'PLAN_ACCEPT_NOT_ACCEPTED', 'This version of the plan has not been accepted.');
    }
    let content;
    try {
      content = TcPlanPageContent.parse(pageStore.contentOf(found.page));
    } catch {
      console.error(`[tc/plan-page] record snapshot unreadable office=${office}`);
      return refuse(res, 503, 'PLAN_PAGE_SNAPSHOT_UNREADABLE', 'The stored plan could not be read.');
    }
    const a = found.acceptance;
    // The record is PHI (the plan, the typed name): on the record before it is served.
    await auditTc(req, 'READ', 'tc_plan_page.acceptance', String(a.acceptance_id), { office, sourceRef: `plan_page:${pageId}` });
    const html = renderPlanAcceptRecordDocument({
      content,
      version: Number(found.page.version),
      sentAt: iso(found.page.sent_at),
      acceptedAt: iso(a.accepted_at),
      typedName: String(a.typed_name),
      deviceLabel: String(a.device_label),
      preferredTimes: acceptStore.timesOf(a.preferred_times),
      note: String(a.note ?? ''),
      consentText: String(a.consent_text),
      consentVersion: Number(a.consent_version),
      consentHash: String(a.consent_hash),
    });
    res.set({
      'Content-Security-Policy': PLAN_ACCEPT_RECORD_CSP,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    return res.status(200).type('text/html; charset=utf-8').send(html);
  })
);

// ── POST /:caseId/plan-pages/:pageId/chart-item (CB-A) ──────────────────────

const ChartItemBody = z.object({ event: PlanChartEvent }).strict();

/**
 * The ready-made chart note for a plan event, as an ordinary activity item:
 * a note_added case event BY THE TC WHO PRESSED (so the existing AT-2 rule
 * charts it — a person's own note), made once per (page, event) and found
 * again after. The client then opens the existing "Log to chart" dialog on
 * it: the TC sees the text, may edit it, and only their Confirm writes,
 * through the existing path (routes/tc/activityChart.js — its per-office
 * "CareIN TC" type, the case's office and PatNum). NOTHING here touches Open
 * Dental. "Viewed" is never offered: it stays inside CareIN.
 */
router.post(
  '/:caseId/plan-pages/:pageId/chart-item',
  requireOffice,
  h(async (req, res) => {
    const c = Uuid.safeParse(req.params.caseId);
    const p = Uuid.safeParse(req.params.pageId);
    if (!c.success || !p.success) return notFound(res, 'plan page');
    const body = parseBody(res, ChartItemBody, req.body);
    if (!body) return undefined;
    const office = req.tcOffice;
    const caseId = c.data;
    const pageId = p.data.toLowerCase();
    const actor = actorEmail(req);
    const at = clock().toISOString();

    const out = await withTenantTx(req, async (client) => {
      const locked = await client.query('SELECT case_id FROM tc_cases WHERE office_id = $1 AND case_id = $2 FOR UPDATE', [office, caseId]);
      if (locked.rows.length === 0) return { missing: true };
      const page = await pageStore.findSummary(client, office, caseId, pageId);
      if (!page) return { missing: true };
      const existing = await acceptStore.findChartItem(client, office, pageId, body.event);
      if (existing) return { itemId: `case_event:${String(existing.event_id)}`, created: false };
      let text;
      if (body.event === 'sent') {
        text = planChartNoteText('sent', { version: Number(page.version), at: iso(page.sent_at), expiresAt: iso(page.expires_at) });
      } else {
        const a = await acceptStore.acceptanceFor(client, office, pageId);
        if (!a) return { notAccepted: true };
        text = planChartNoteText('accepted', {
          version: Number(page.version),
          at: iso(a.accepted_at),
          preferredTimes: acceptStore.timesOf(a.preferred_times),
        });
      }
      const eventId = randomUUID();
      await caseStore.insertEventRow(client, {
        event_id: eventId,
        case_id: caseId,
        office_id: office,
        ts: at,
        type: 'note_added',
        description: text,
        actor,
        detail: null,
        legacy_id: null,
      });
      await acceptStore.insertChartItem(client, { office, pageId, event: body.event, eventId, by: actor, at });
      return { itemId: `case_event:${eventId}`, created: true, eventId };
    });
    if (out.missing) return notFound(res, 'plan page');
    if (out.notAccepted) {
      await audit(req, {
        action: 'CREATE',
        resourceType: `${RESOURCE}.chart_item`,
        resourceId: pageId,
        result: 'ERROR',
        office,
        priorState: 'plan_accept_not_accepted',
      });
      return refuse(res, 409, 'PLAN_ACCEPT_NOT_ACCEPTED', 'This version of the plan has not been accepted, so there is nothing to chart.');
    }
    if (out.created) {
      await auditTc(req, 'CREATE', 'tc_case_event', out.eventId, { office, sourceRef: `plan_page:${pageId}`, priorState: `plan_${body.event}` });
    }
    return res.json({ success: true, itemId: out.itemId, created: out.created });
  })
);

module.exports = router;
module.exports.setClockForTests = setClockForTests;
module.exports.Refusal = Refusal;
