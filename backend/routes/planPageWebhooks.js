'use strict';

/**
 * /api/webhooks/plan-page — the patient's TREATMENT PLAN PAGE (CB-P1).
 *
 * A coordinator sends the consult from the Consult Builder
 * (routes/tc/planPages.js). The patient's email carries one link; this router
 * is that link. Server-rendered HTML, mobile first; no script, no SPA, no
 * external font, stylesheet or image.
 *
 *   GET  /p?t=<token>                     no session → the "email me a code" page
 *                                         (the office's name and a masked address,
 *                                         nothing else). A verified session →
 *                                         the plan, drawn from its frozen snapshot.
 *   POST /p/code                          email a 6-digit code to the version's address
 *   POST /p/verify                        the code → a 2-hour session cookie
 *   GET  /p/img/<galleryId>/<side>?t=     one before/after photo of THIS snapshot
 *                                         (session; audited; private, no-store)
 *   POST /p/signout                       forget this browser's session (session + CSRF)
 *   POST /p/accept                        (CB-A) accept THIS version: session + CSRF,
 *                                         a strict form, the office's accept switch
 *                                         ON and approved consent wording on file
 *   GET  /p/logo?t=&v=                    (CB-P2) the office's CURRENT logo, for the
 *                                         page header: a live link AND its session
 *                                         (the photos' rule); the office is the
 *                                         version row's, never a parameter
 *
 * (CB-P2) THE OFFICE LOGO. When the version row's office has a logo
 * (tc_office_logos) and logo storage is set up, the header draws it from
 * /p/logo — same origin, so the CSP (img-src 'self') is unchanged. It is the
 * office's logo AT VIEW TIME, not frozen into the snapshot (a logo is the
 * office's identity, not part of the quote). Without a logo the page is byte
 * for byte what it was. The logo route answers only a LIVE link with a
 * session for that very version — a dead link, no session, or no logo is the
 * neutral page (404). It takes no office, case or key: `v` only busts the
 * browser's cache when the logo is replaced and selects nothing. Served with
 * the exact content type stored at upload, nosniff, and
 * `Cache-Control: private, max-age=300` — private because its URL carries the
 * link's token (no shared cache may keep it), short so a replaced logo shows
 * within minutes even without the new `v`. A logo is not PHI, so a served
 * logo is not audited; a refused one is (`tc_plan.page_logo_view`).
 *
 * (CB-A) "ACCEPT THIS PLAN". Drawn after the plan (the renderer's trusted
 * `after` slot) only while the office's tc_plan_accept_enabled switch is ON —
 * then the form when approved consent wording exists, or the calm thank-you
 * once this version was accepted. With the switch OFF the page is byte for
 * byte CB-P1's. An acceptance is ONE immutable row per version
 * (routes/tc/planAcceptStore.js); in the same transaction the case moves to
 * Accepted through the existing transition (routes/tc/caseStatus.js — which
 * stops nurture), only FORWARD from an open status, and a "Schedule this
 * patient" follow-up goes on the case. Its audit rows are written after the
 * commit. NOTHING is written to Open Dental.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SECURITY (the mechanics are the shared engine's: services/secureAccess)
 * ═════════════════════════════════════════════════════════════════════════════
 *   - THE TOKEN names the tenant (control-plane public_link_index, kind
 *     'plan_page', NO legacy fallback) and then its own version row in that
 *     tenant's database, which names the office, the case, the snapshot and
 *     the address the link went to. Nothing in a request selects an office, a
 *     case, a patient, a version or a recipient. The only request inputs are
 *     the token, a code, a CSRF field and (for a photo) a gallery id and a side
 *     — checked against THIS snapshot's own gallery list.
 *   - EVERY BAD TOKEN — unknown, malformed, missing, expired, revoked,
 *     superseded by a re-send, locked, or its office's switch OFF — gets ONE
 *     calm page (NEUTRAL_PAGE): "this link is no longer active, please call
 *     the office". No PHI, no office name, byte for byte the same.
 *   - THE CODE goes only to the version row's address
 *     (services/messaging/referralPageCode.js sendPlanCode — the very
 *     transactional path the referral code uses, under the BAA). 6 digits, scrypt-stored, 10 minutes,
 *     the fifth wrong try kills it; 1 a minute and 5 an hour; three kills in 24
 *     hours lock the link for 24 hours.
 *   - THE SESSION is an opaque cookie; it opens exactly ONE version
 *     (routes/planPageAccess.js sessionOpensToken): never another version, case
 *     or office, nor a family member's plan sent to the same address. 2 hours,
 *     never extended, no "remember this device".
 *   - CSRF on sign-out; HEADERS on every response (no-store, no-referrer,
 *     noindex, nosniff, DENY framing, CSP default-src 'none' with inline style
 *     and same-origin images only).
 *   - AUDITED before anything is served: every page view, code prompt, code
 *     request, verify, photo view, sign-out and refusal, with the page id and
 *     office only (resource types tc_plan.page_*). No address, no name, no
 *     wording, no token. A failed audit write answers 503 and serves nothing.
 *   - RATE LIMITED per client and for all clients together.
 *
 * NO Open Dental call of any kind, read or write. No AI. PHI: no log line
 * carries a token, a code, an address or any of the page's words.
 */

const express = require('express');

const tenantDb = require('../platform/tenantDb');
const { audit } = require('../platform/audit');
const secureAccess = require('../services/secureAccess/primitives');
const pageAccess = require('./planPageAccess');
const acsConfig = require('../config/acsEmail');
const odOffices = require('../config/odOffices');
const product = require('../config/product');
const { sessionTenantSlug } = require('../platform/sessionTenant');
const referralPageCode = require('../services/messaging/referralPageCode');
const mediaStore = require('../services/tcMediaStore');
const pageStore = require('./tc/planPageStore');
const contract = require('../tc/contract.gen.cjs');
const tcPlanAccept = require('../config/tcPlanAccept');
const acceptStore = require('./tc/planAcceptStore');
const caseStore = require('./tc/caseStore');
const caseStatus = require('./tc/caseStatus');
const logoAssets = require('../services/tc/printAssetStore');
const logoStore = require('./tc/officeLogoStore');
const { createHash, randomUUID } = require('node:crypto');

const { access } = pageAccess;
const { planPageShell, planPageEscape: esc, renderPlanPageDocument, TcPlanPageContent, officeLogoInspect } = contract;
const {
  TcPlanAcceptForm,
  PLAN_ACCEPT_MOVES_FROM,
  PLAN_ACCEPT_NO_FOLLOWUP,
  renderPlanAcceptSection,
  planAcceptDeviceLabel,
  planAcceptTimesInOrder,
  planAcceptTimesText,
} = contract;

const LOG = pageAccess.LOG;
const COOKIE_PATH = pageAccess.COOKIE_PATH;
const VIEWER_ACTOR = pageAccess.VIEWER_ACTOR;
const CODE_RE = secureAccess.CODE_RE;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WRONG_TRIES_MAX = pageAccess.POLICY.wrongTriesMax;

const MIN = 60 * 1000;
const WINDOW_MS = 15 * MIN;
/** Per client: a visit is a few GETs, a code, a verify, up to twelve photos and a sign-out. */
const PER_CLIENT_MAX = 120;
/** All clients together: misses only (a live page is handed back), a ceiling on guessing. */
const ALL_CLIENTS_MAX = 600;

/** no-store, no-referrer, noindex, nosniff, DENY framing and the strict CSP (services/secureAccess). */
const SECURITY_HEADERS = secureAccess.buildSecurityHeaders();

/** The clock (a seam for the tests). */
let clock = () => new Date();
function setClockForTests(fn) {
  clock = fn || (() => new Date());
}

// ── pages ───────────────────────────────────────────────────────────────────

/** "Sent with CareIN" — config only, no query parameters, no referrer. */
function footer() {
  return `<footer>Sent with <a href="${esc(product.productUrl())}" rel="noreferrer noopener">${esc(product.productName())}</a></footer>`;
}

/** Every bad token, and a sign-out: calm, no PHI, no office. Byte for byte the same. */
const NEUTRAL_PAGE = planPageShell(
  'Treatment plan',
  '<h1>This link is no longer active</h1>' +
    '<p>This treatment plan link has expired, was replaced by a newer one, or can no longer be opened.</p>' +
    '<p>Please call the office, and we will be glad to send you an up-to-date plan.</p>'
);
const UNAVAILABLE_PAGE = planPageShell(
  'Treatment plan',
  '<h1>This page cannot be opened right now</h1><p>Please try again in a few minutes, or call the office.</p>'
);
const BUSY_PAGE = planPageShell(
  'Treatment plan',
  '<h1>Too many requests</h1><p>Please wait a few minutes and try again, or call the office.</p>'
);
const EXPIRED_FORM_PAGE = planPageShell(
  'Treatment plan',
  '<h1>This page has expired</h1><p>Open the link in your email again, then try once more. Nothing was changed.</p>'
);

/** p•••@example.com: the first character and the domain. @param {string} address */
function maskAddress(address) {
  const a = String(address || '');
  const at = a.lastIndexOf('@');
  if (at < 1) return '•••';
  return `${a[0]}•••${a.slice(at)}`;
}

/** @param {string} token */
function hidden(token) {
  return `<input type="hidden" name="t" value="${esc(token)}">`;
}

/** The office's display name, as the plan's emails name it. */
function officeNameOf(tenantSlug, office) {
  return acsConfig.practiceNameFor(tenantSlug, office) || odOffices.describeOffice(office).officeName;
}

/** The page for this token (same origin, relative). */
function pageUrl(token) {
  return `${COOKIE_PATH}/p?t=${encodeURIComponent(token)}`;
}

/**
 * The page a valid link shows before a code: the office's name and the masked
 * address — nothing about the patient or the plan.
 */
function codePage({ token, officeName, recipient, sent = false, notice = '', error = '' }) {
  const masked = esc(maskAddress(recipient));
  const msg = [error ? `<p class="err" role="alert">${esc(error)}</p>` : '', notice ? `<p class="ok">${esc(notice)}</p>` : ''].join('');
  const request =
    `<form method="post" action="${COOKIE_PATH}/p/code">${hidden(token)}` +
    `<button type="submit"${sent ? ' class="secondary"' : ''}>${sent ? 'Send me a new code' : 'Email me a code'}</button></form>`;
  const verify =
    `<form method="post" action="${COOKIE_PATH}/p/verify">${hidden(token)}` +
    '<label for="code">6-digit code</label>' +
    '<input type="text" id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>' +
    '<button type="submit">Open my plan</button></form>';
  return planPageShell(
    `Treatment plan from ${officeName}`,
    `<p class="office">${esc(officeName)}</p><h1>Your treatment plan</h1>` +
      `<p>To keep your plan private, we will email a one-time code to <strong>${masked}</strong>, the address this plan was sent to.</p>` +
      msg +
      (sent ? `${verify}<p class="muted">Didn't get it? Check your spam folder, or:</p>${request}` : `${request}<p class="muted">Already have a code?</p>${verify}`) +
      footer()
  );
}

/** @param {import('express').Response} res @param {number} status @param {string} html */
function send(res, status, html) {
  return res.status(status).type('text/html; charset=utf-8').send(html);
}

function backToPage(res, token) {
  return res.redirect(303, pageUrl(token));
}

// ── token, session, audit ───────────────────────────────────────────────────

/** The token from the form body, else the query string. Never logged. */
function tokenOf(req) {
  const b = req.body && typeof req.body === 'object' ? req.body.t : undefined;
  if (typeof b === 'string' && b) return b;
  const q = req.query && req.query.t;
  return typeof q === 'string' ? q : '';
}

function field(req, name) {
  const v = req.body && typeof req.body === 'object' ? req.body[name] : undefined;
  return typeof v === 'string' ? v : '';
}

/** The same request, audited as the verified viewer (never an address). */
function asViewer(req) {
  return access.withActor(req, VIEWER_ACTOR);
}

/** A token that is not live: audited when a tenant is attached, logged otherwise. Always NEUTRAL_PAGE. */
async function neutral(req, res, r, action, resourceType, status = 200) {
  if (r.state === 'neutral' && r.tenant) {
    try {
      await access.auditHit(req, { action, resourceType, result: 'UNAUTHORIZED' });
    } catch {
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  } else {
    console.log(`${LOG} ${resourceType} unresolved: no tenant for this link`);
  }
  return send(res, status, NEUTRAL_PAGE);
}

/** Resolve or answer: the live link, or null after the answer was sent. */
async function resolveOrAnswer(req, res, { token, at, action, resourceType, label }) {
  let r;
  try {
    r = await access.resolve(req, token, at);
  } catch (err) {
    console.error(`${LOG} ${label} FAILED (503):`, err && err.message ? err.message : err);
    send(res, 503, UNAVAILABLE_PAGE);
    return null;
  }
  if (r.state === 'unavailable') {
    send(res, 503, UNAVAILABLE_PAGE);
    return null;
  }
  if (r.state !== 'live') {
    await neutral(req, res, r, action, resourceType);
    return null;
  }
  return r.live;
}

// ── the router ──────────────────────────────────────────────────────────────

/**
 * Build the router. A factory so each test gets clean rate-limit buckets.
 * @param {{ perClientMax?: number, allClientsMax?: number }} [opts]
 */
function createPlanPageRouter({ perClientMax = PER_CLIENT_MAX, allClientsMax = ALL_CLIENTS_MAX } = {}) {
  const router = express.Router();

  // Every response, whatever answers it — pages, redirects, photos, 429s.
  router.use((_req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
  });
  for (const limiter of access.rateLimiters({
    windowMs: WINDOW_MS,
    perClientMax,
    allClientsMax,
    throttledResourceType: 'tc_plan.page_throttled',
    tokenOf,
    respond: (res) => send(res, 429, BUSY_PAGE),
  })) {
    router.use(limiter);
  }

  // ── GET /p: the code page, or the plan ────────────────────────────────────
  router.get('/p', async (req, res) => {
    const at = clock();
    const token = tokenOf(req);
    const live = await resolveOrAnswer(req, res, { token, at, action: 'READ', resourceType: 'tc_plan.page_view', label: 'view' });
    if (!live) return undefined;
    try {
      access.markLive(res);
      const session = await access.sessionFor(req, live, at);
      if (!session) {
        await access.auditHit(req, { action: 'READ', resourceType: 'tc_plan.page_code_prompt', result: 'SUCCESS', live });
        const officeName = officeNameOf(sessionTenantSlug(req), live.row.office_id);
        return send(res, 200, codePage({ token, officeName, recipient: String(live.row.recipient_address) }));
      }
      return await renderPlan(req, res, { live, session, token, at });
    } catch (err) {
      console.error(`${LOG} view FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── POST /p/code: email a code to the version's address ───────────────────
  router.post('/p/code', async (req, res) => {
    const at = clock();
    const token = tokenOf(req);
    const live = await resolveOrAnswer(req, res, { token, at, action: 'UPDATE', resourceType: 'tc_plan.page_code_request', label: 'code' });
    if (!live) return undefined;
    access.markLive(res);
    const tenantSlug = sessionTenantSlug(req);
    const office = live.row.office_id;
    const recipient = String(live.row.recipient_address);
    const officeName = officeNameOf(tenantSlug, office);
    const again = (status, extra) => send(res, status, codePage({ token, officeName, recipient, ...extra }));
    const refused = () => access.auditHit(req, { action: 'UPDATE', resourceType: 'tc_plan.page_code_request', result: 'ERROR', live });

    try {
      // A browser already verified for THIS version goes to the page: no code.
      if (await access.sessionFor(req, live, at)) {
        await access.auditHit(asViewer(req), {
          action: 'UPDATE',
          resourceType: 'tc_plan.page_code_request',
          result: 'SUCCESS',
          live,
          priorState: 'already_verified',
        });
        return backToPage(res, token);
      }
      const limited = await access.codeRequestRefusal(req, live, at);
      if (limited === 'resend') {
        await refused();
        return again(429, { sent: true, error: 'A code was sent less than a minute ago. Check your inbox, or wait a minute and ask again.' });
      }
      if (limited === 'hourly') {
        await refused();
        return again(429, { sent: true, error: 'Too many codes were sent in the last hour. Please try again later, or call the office.' });
      }
      if ((await referralPageCode.codeMaySend({ tenantSlug, office })) !== 'ok') {
        await refused();
        return again(503, { error: 'We could not send a code right now. Please try again later, or call the office.' });
      }
      // The request is on the record before a code exists or an email leaves.
      await access.auditHit(req, { action: 'UPDATE', resourceType: 'tc_plan.page_code_request', result: 'SUCCESS', live });
      const { code, codeId } = await access.issueCode(req, live, at);
      try {
        await referralPageCode.sendPlanCode({ tenantSlug, office, recipient, code });
      } catch (err) {
        // Not accepted: it was never delivered, so it does not count.
        await access.discardCode(req, codeId);
        console.error(`${LOG} code email not accepted office=${office}:`, err && err.code ? err.code : 'SEND_FAILED');
        return again(502, { error: 'We could not send a code right now. Please try again in a few minutes, or call the office.' });
      }
      console.log(`${LOG} code sent office=${office}`);
      return again(200, { sent: true, notice: `We emailed a 6-digit code to ${maskAddress(recipient)}. It expires in 10 minutes.` });
    } catch (err) {
      console.error(`${LOG} code FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── POST /p/verify: the code → a session ──────────────────────────────────
  router.post('/p/verify', async (req, res) => {
    const at = clock();
    const token = tokenOf(req);
    const live = await resolveOrAnswer(req, res, { token, at, action: 'UPDATE', resourceType: 'tc_plan.page_verify', label: 'verify' });
    if (!live) return undefined;
    // NOT marked live here: a wrong, expired or unclaimed try counts toward
    // the all-clients ceiling. Only a verified code is handed back.
    const office = live.row.office_id;
    const recipient = String(live.row.recipient_address);
    const officeName = officeNameOf(sessionTenantSlug(req), office);
    const again = (status, extra) => send(res, status, codePage({ token, officeName, recipient, sent: true, ...extra }));
    const entered = field(req, 'code').replace(/\s+/g, '');

    try {
      if (await access.sessionFor(req, live, at)) {
        await access.auditHit(asViewer(req), {
          action: 'UPDATE',
          resourceType: 'tc_plan.page_verify',
          result: 'SUCCESS',
          live,
          priorState: 'already_verified',
        });
        access.markLive(res);
        return backToPage(res, token);
      }
      if (!CODE_RE.test(entered)) {
        await access.auditHit(req, { action: 'UPDATE', resourceType: 'tc_plan.page_verify', result: 'ERROR', live });
        return again(422, { error: 'Enter the 6-digit code from the email.' });
      }
      const v = await access.verifyCode(req, {
        live,
        at,
        entered,
        trusted: false,
        onVerified: () =>
          access.auditHit(asViewer(req), {
            action: 'UPDATE',
            resourceType: 'tc_plan.page_verify',
            result: 'SUCCESS',
            live,
            priorState: 'session_2h',
          }),
      });
      if (v.outcome === 'gone') {
        await access.auditHit(req, { action: 'UPDATE', resourceType: 'tc_plan.page_verify', result: 'UNAUTHORIZED', live });
        return again(401, { error: 'That code has expired or can no longer be used. Send a new one.' });
      }
      if (v.outcome === 'wrong') {
        await access.auditHit(req, { action: 'UPDATE', resourceType: 'tc_plan.page_verify', result: 'UNAUTHORIZED', live });
        if (v.locked) {
          console.warn(`${LOG} link locked for 24 hours office=${office}`);
          return send(res, 200, NEUTRAL_PAGE);
        }
        if (v.killed) return again(401, { error: 'That code is no longer valid after too many tries. Send a new one.' });
        const left = WRONG_TRIES_MAX - v.attempts;
        return again(401, { error: `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` });
      }
      access.markLive(res);
      access.setCookie(res, v.cookieValue, v.ttlMs);
      return backToPage(res, token);
    } catch (err) {
      console.error(`${LOG} verify FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── GET /p/img/:galleryId/:side: one photo of THIS snapshot ───────────────
  router.get('/p/img/:galleryId/:side', async (req, res) => {
    const at = clock();
    const token = tokenOf(req);
    const resourceType = 'tc_plan.page_image_view';
    const live = await resolveOrAnswer(req, res, { token, at, action: 'READ', resourceType, label: 'image' });
    if (!live) return undefined;
    try {
      const session = await access.sessionFor(req, live, at);
      const galleryId = String(req.params.galleryId || '').toLowerCase();
      const side = String(req.params.side || '');
      let content = null;
      try {
        content = TcPlanPageContent.parse(pageStore.contentOf(live.row));
      } catch {
        content = null;
      }
      // Only a gallery id IN THIS SNAPSHOT, and only a before or after side.
      const inSnapshot =
        content && UUID_RE.test(galleryId) && (side === 'before' || side === 'after') && content.gallery.some((g) => g.galleryId === galleryId);
      const row = session && inSnapshot ? await presentableGalleryRow(req, live.row.office_id, galleryId) : null;
      if (!session || !row) {
        await access.auditHit(req, { action: 'READ', resourceType, result: 'UNAUTHORIZED', live });
        return send(res, 404, NEUTRAL_PAGE);
      }
      access.markLive(res);
      const key = side === 'before' ? String(row.before_blob_key) : String(row.after_blob_key);
      if (!mediaStore.isConfigured()) return send(res, 503, UNAVAILABLE_PAGE);
      let blob;
      try {
        blob = await mediaStore.openBlob(key);
      } catch {
        blob = null;
      }
      const contentType = blob && typeof blob.contentType === 'string' ? blob.contentType : '';
      if (!blob || !/^image\/(png|jpeg|webp|gif)$/i.test(contentType)) {
        await access.auditHit(asViewer(req), { action: 'READ', resourceType, result: 'ERROR', live }).catch(() => {});
        console.error(`${LOG} image unreadable office=${live.row.office_id}`);
        return send(res, 502, UNAVAILABLE_PAGE);
      }
      // The trail precedes the bytes. A failed audit serves nothing.
      await audit(asViewer(req), {
        action: 'READ',
        resourceType,
        resourceId: galleryId,
        result: 'SUCCESS',
        office: live.row.office_id,
        sourceRef: `plan_page:${String(live.row.page_id)}`,
        endpoint: req.baseUrl + req.path,
      });
      res.status(200);
      res.setHeader('Content-Type', contentType);
      if (blob.contentLength != null) res.setHeader('Content-Length', String(blob.contentLength));
      res.setHeader('Cache-Control', 'private, no-store');
      blob.stream.on('error', () => res.destroy());
      return blob.stream.pipe(res);
    } catch (err) {
      console.error(`${LOG} image FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── GET /p/logo (CB-P2): the office's current logo, for THIS live link ────
  router.get('/p/logo', async (req, res) => {
    const at = clock();
    const token = tokenOf(req);
    const resourceType = 'tc_plan.page_logo_view';
    const live = await resolveOrAnswer(req, res, { token, at, action: 'READ', resourceType, label: 'logo' });
    if (!live) return undefined;
    try {
      const session = await access.sessionFor(req, live, at);
      if (!session) {
        await access.auditHit(req, { action: 'READ', resourceType, result: 'UNAUTHORIZED', live });
        return send(res, 404, NEUTRAL_PAGE);
      }
      access.markLive(res);
      // The office is the VERSION ROW's: nothing in the request can name another.
      const office = live.row.office_id;
      const row = logoAssets.isConfigured() ? await tenantDb.withTenantDb(req, (pool) => logoStore.rowFor(pool, office)) : null;
      if (!row) return send(res, 404, NEUTRAL_PAGE);
      let bytes;
      try {
        bytes = await logoAssets.getLogo(String(row.blob_key));
      } catch {
        bytes = null;
      }
      const contentType = String(row.content_type);
      // The bytes must still be what was stored: the type the upload found.
      const found = bytes ? officeLogoInspect(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length)) : null;
      if (!found || found.contentType !== contentType) {
        console.error(`${LOG} logo unreadable office=${office}`);
        return send(res, 502, UNAVAILABLE_PAGE);
      }
      res.status(200);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(bytes.length));
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.end(bytes);
    } catch (err) {
      console.error(`${LOG} logo FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── POST /p/signout: session + CSRF ───────────────────────────────────────
  router.post('/p/signout', async (req, res) => {
    const at = clock();
    const token = tokenOf(req);
    const resourceType = 'tc_plan.page_signout';
    const live = await resolveOrAnswer(req, res, { token, at, action: 'UPDATE', resourceType, label: 'signout' });
    if (!live) return undefined;
    access.markLive(res);
    try {
      const session = await access.sessionFor(req, live, at);
      if (!session) {
        await access.auditHit(req, { action: 'UPDATE', resourceType, result: 'UNAUTHORIZED', live });
        return backToPage(res, token);
      }
      if (!access.csrfMatches(field(req, 'csrf'), session)) {
        await access.auditHit(asViewer(req), { action: 'UPDATE', resourceType, result: 'UNAUTHORIZED', live });
        return send(res, 403, EXPIRED_FORM_PAGE);
      }
      await access.revokeSession(req, session);
      await access.auditHit(asViewer(req), { action: 'DELETE', resourceType, result: 'SUCCESS', live });
      access.clearCookie(res);
      return backToPage(res, token);
    } catch (err) {
      console.error(`${LOG} signout FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── POST /p/accept (CB-A): accept THIS version ───────────────────────────
  router.post('/p/accept', async (req, res) => {
    const at = clock();
    const token = tokenOf(req);
    const resourceType = 'tc_plan.page_accept';
    const live = await resolveOrAnswer(req, res, { token, at, action: 'CREATE', resourceType, label: 'accept' });
    if (!live) return undefined;
    access.markLive(res);
    const office = live.row.office_id;
    const pageId = String(live.row.page_id);
    const refused = (who, result, slug) => access.auditHit(who, { action: 'CREATE', resourceType, result, live, priorState: slug });
    try {
      const session = await access.sessionFor(req, live, at);
      if (!session) {
        await refused(req, 'UNAUTHORIZED', ACCEPT_REFUSED.NO_SESSION);
        return backToPage(res, token);
      }
      const viewer = asViewer(req);
      if (!access.csrfMatches(field(req, 'csrf'), session)) {
        await refused(viewer, 'UNAUTHORIZED', ACCEPT_REFUSED.CSRF);
        return send(res, 403, EXPIRED_FORM_PAGE);
      }
      const state = await acceptStateOf(req, live);
      if (state.on && state.acceptance) {
        // Idempotent: this version was accepted already. Nothing new is written.
        await refused(viewer, 'SUCCESS', 'already_accepted');
        return backToPage(res, token);
      }
      if (!state.on || !state.consent) {
        await refused(viewer, 'UNAUTHORIZED', ACCEPT_REFUSED.UNAVAILABLE);
        return backToPage(res, token);
      }
      const redraw = async (status, error) => {
        let content;
        try {
          content = TcPlanPageContent.parse(pageStore.contentOf(live.row));
        } catch {
          return send(res, 503, UNAVAILABLE_PAGE);
        }
        const acceptHtml = acceptSectionHtml(state, { token, session, error, values: typedValues(req.body) });
        const logoSrc = await logoSrcFor(req, live, token);
        return send(res, status, planDocument(content, { token, session, acceptHtml, logoSrc }));
      };
      const parsed = TcPlanAcceptForm.safeParse(req.body);
      if (!parsed.success) {
        await refused(viewer, 'ERROR', ACCEPT_REFUSED.INVALID);
        return await redraw(422, formError(parsed.error.issues));
      }
      const form = parsed.data;
      if (form.t !== token || form.consent !== state.consent.hash) {
        await refused(viewer, 'ERROR', ACCEPT_REFUSED.CONSENT_CHANGED);
        return await redraw(409, 'The office updated its wording since this page opened. Please read it again, then accept.');
      }

      const consent = state.consent;
      const times = planAcceptTimesInOrder(form.times);
      const ua = typeof req.get === 'function' ? req.get('user-agent') || '' : '';
      const acceptedAt = at.toISOString();
      const acceptanceId = randomUUID();
      const outcome = await access.adapter.withTx(req, async (client) => {
        // The case row first: two submits for one case are serialized here.
        const locked = await client.query(
          'SELECT case_id, status, assigned_tc FROM tc_cases WHERE office_id = $1 AND case_id = $2 FOR UPDATE',
          [office, String(live.row.case_id)]
        );
        if (locked.rows.length === 0) return { gone: true };
        const page = await client.query('SELECT page_id, revoked_at, expires_at FROM tc_plan_pages WHERE office_id = $1 AND page_id = $2', [
          office,
          pageId,
        ]);
        const row = page.rows[0];
        if (!row || row.revoked_at != null || !(new Date(row.expires_at).getTime() > at.getTime())) return { gone: true };
        if (await acceptStore.acceptanceFor(client, office, pageId)) return { already: true };

        // (Fix round 1, F4) The gates again, INSIDE the transaction: the
        // office's wording re-read FOR SHARE (a concurrent save or approval
        // waits for this commit), still approved, still the very wording the
        // page showed; and the accept switch still ON. Otherwise nothing is
        // written and the outcome is accept_unavailable.
        const consentNow = acceptStore.approvedConsentOf(await acceptStore.findConsent(client, office, { forShare: true }));
        let switchOn = false;
        try {
          switchOn = (await tcPlanAccept.isEnabled(sessionTenantSlug(req), office)) === true;
        } catch {
          switchOn = false;
        }
        if (!switchOn || !consentNow || consentNow.hash !== form.consent || consentNow.hash !== consent.hash) {
          return { unavailable: true };
        }

        const caseId = String(live.row.case_id);
        const fromStatus = String(locked.rows[0].status);
        // Forward only: an open status moves to Accepted through the existing
        // transition (which stops any running nurture in this transaction).
        // financing_pending, a terminal status or lost is left alone; the
        // acceptance is still kept, and the timeline says so.
        let moved = false;
        let stoppedEnrollments = [];
        if (PLAN_ACCEPT_MOVES_FROM.includes(fromStatus)) {
          const applied = await caseStatus.applyStatusChange(client, {
            office,
            caseId,
            status: 'accepted',
            lostReason: null,
            note: `Patient accepted the treatment plan online (plan version ${Number(live.row.version)})`,
            actor: VIEWER_ACTOR,
            now: acceptedAt,
          });
          moved = !applied.missing && !applied.unchanged;
          stoppedEnrollments = moved ? applied.stoppedEnrollments || [] : [];
        }

        if (!moved) {
          // The case keeps its status: one plain event on its timeline (by the
          // verified viewer, so never charted on its own).
          await caseStore.insertEventRow(client, {
            event_id: randomUUID(),
            case_id: caseId,
            office_id: office,
            ts: acceptedAt,
            type: 'note_added',
            description: `Patient accepted the treatment plan online (plan version ${Number(live.row.version)}); the case was left at ${fromStatus.replace(/_/g, ' ')}.`,
            actor: VIEWER_ACTOR,
            detail: null,
            legacy_id: null,
          });
        }

        // (PM interim ruling) Already scheduled, in treatment or completed: no
        // follow-up. financing_pending: a follow-up that says financing is open.
        let followupId = null;
        if (!PLAN_ACCEPT_NO_FOLLOWUP.includes(fromStatus)) {
          followupId = randomUUID();
          const assigned = locked.rows[0].assigned_tc;
          await caseStore.insertFollowupRow(client, {
            followup_id: followupId,
            case_id: caseId,
            office_id: office,
            kind: 'followup',
            due_date: officeToday(at),
            channel: 'phone_call',
            status: 'pending',
            talking_point: scheduleTalkingPoint(Number(live.row.version), times, form.note, fromStatus),
            outcome_note: '',
            completed_at: null,
            completed_by: null,
            source: 'auto',
            patient_responded: null,
            nurture_type: null,
            legacy_id: null,
            owner: assigned == null || String(assigned).trim() === '' ? null : String(assigned),
          });
        }

        await acceptStore.insertAcceptance(client, {
          acceptanceId,
          office,
          caseId,
          pageId,
          version: Number(live.row.version),
          typedName: form.name,
          acceptedAt,
          deviceLabel: planAcceptDeviceLabel(ua),
          userAgentHash: ua ? sha256(ua) : null,
          ipHash: req.ip ? sha256(`${pageId}:${req.ip}`) : null,
          preferredTimes: times,
          note: form.note,
          consentText: consent.text,
          consentVersion: consent.version,
          consentHash: consent.hash,
          caseStatusBefore: fromStatus,
          caseMoved: moved,
          followupId,
        });
        return { caseId, fromStatus, moved, stoppedEnrollments, followupId };
      });

      if (outcome.unavailable) {
        await refused(viewer, 'UNAUTHORIZED', ACCEPT_REFUSED.UNAVAILABLE);
        return backToPage(res, token);
      }
      if (outcome.gone) {
        await refused(viewer, 'UNAUTHORIZED', ACCEPT_REFUSED.GONE);
        return send(res, 200, NEUTRAL_PAGE);
      }
      if (outcome.already) {
        await refused(viewer, 'SUCCESS', 'already_accepted');
        return backToPage(res, token);
      }
      // Committed. Only now the success rows (audit() has its own connection):
      // ids, slugs and the office — never the typed name or the note.
      await audit(viewer, {
        action: 'CREATE',
        resourceType,
        resourceId: pageId,
        result: 'SUCCESS',
        office,
        sourceRef: `case:${outcome.caseId}`,
        priorState: outcome.moved ? 'case_moved' : `case_kept:${outcome.fromStatus}`,
        endpoint: req.baseUrl + req.path,
      });
      if (outcome.moved) {
        await audit(viewer, { action: 'UPDATE', resourceType: 'tc_case', resourceId: outcome.caseId, result: 'SUCCESS', office, priorState: outcome.fromStatus });
      }
      if (outcome.followupId) {
        await audit(viewer, { action: 'CREATE', resourceType: 'tc_followup', resourceId: outcome.followupId, result: 'SUCCESS', office, sourceRef: `plan_page:${pageId}` });
      }
      for (const id of outcome.stoppedEnrollments) {
        await audit(viewer, { action: 'UPDATE', resourceType: 'tc_nurture_enrollment.stopped', resourceId: id, result: 'SUCCESS', office });
      }
      console.log(`${LOG} accepted office=${office}${outcome.moved ? ' case moved' : ''}`);
      return backToPage(res, token);
    } catch (err) {
      console.error(`${LOG} accept FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  return router;
}

/**
 * The gallery row for a photo, only while it may still be presented: this
 * office's, a real result (not a smile simulation) and its consent still on
 * file. Consent withdrawn after the send stops the photo, not the page.
 */
async function presentableGalleryRow(req, office, galleryId) {
  return tenantDb.withTenantDb(req, async (pool) => {
    const g = await pool.query(
      'SELECT gallery_id, before_blob_key, after_blob_key, consent_on_file FROM tc_gallery_cases WHERE office_id = $1 AND gallery_id = $2',
      [office, galleryId]
    );
    const row = g.rows[0];
    if (!row || row.consent_on_file !== true) return null;
    const sim = await pool.query('SELECT gallery_id FROM tc_smile_simulations WHERE office_id = $1 AND gallery_id = $2', [office, galleryId]);
    return sim.rows.length ? null : row;
  });
}

/**
 * The verified page: audited as a disclosure FIRST (no trail, no page), the
 * view counted, then drawn from the frozen snapshot. A snapshot that does not
 * parse is never drawn half-way: 503.
 */
async function renderPlan(req, res, { live, session, token, at }) {
  let content;
  try {
    content = TcPlanPageContent.parse(pageStore.contentOf(live.row));
  } catch {
    console.error(`${LOG} snapshot unreadable office=${live.row.office_id}`);
    return send(res, 503, UNAVAILABLE_PAGE);
  }
  // (CB-A) Read BEFORE the disclosure is recorded, so a failed read serves nothing.
  const acceptHtml = acceptSectionHtml(await acceptStateOf(req, live), { token, session });
  // (CB-P2) The office's current logo, if it has one (else the header is unchanged).
  const logoSrc = await logoSrcFor(req, live, token);
  await access.auditHit(asViewer(req), { action: 'READ', resourceType: 'tc_plan.page_view', result: 'SUCCESS', live });
  const counted = await tenantDb.withTenantDb(req, (pool) => pageStore.markView(pool, { hash: live.hash, at: at.toISOString() }));
  if (counted === null) return send(res, 200, NEUTRAL_PAGE); // revoked between the resolve and now
  return send(res, 200, planDocument(content, { token, session, acceptHtml, logoSrc }));
}

/**
 * (CB-P2) The header logo's same-origin src for this live link, or null (no
 * logo, or logo storage not set up here — then the header is unchanged). The
 * office is the version row's. `v` is the logo id: it changes on a replace.
 */
async function logoSrcFor(req, live, token) {
  if (!logoAssets.isConfigured()) return null;
  // The logo is cosmetic and not part of the snapshot: a failed lookup (a DB
  // error, or this image running before its migration) must never cost the
  // patient their plan — it draws the header without a logo instead.
  let row;
  try {
    row = await tenantDb.withTenantDb(req, (pool) => logoStore.rowFor(pool, live.row.office_id));
  } catch {
    console.warn(`[plan-page] logo lookup failed office=${live.row.office_id}; drawing without a logo`);
    return null;
  }
  if (!row) return null;
  return `${COOKIE_PATH}/p/logo?t=${encodeURIComponent(token)}&v=${encodeURIComponent(String(row.logo_id))}`;
}

/**
 * The plan document: the snapshot, then (CB-A) the accept section when there
 * is one, then the sign-out form. With no accept section the bytes are
 * exactly CB-P1's (the `after` slot is the sign-out form alone).
 */
function planDocument(content, { token, session, acceptHtml, logoSrc = null }) {
  const t = encodeURIComponent(token);
  const signout =
    `<form method="post" action="${COOKIE_PATH}/p/signout">${hidden(token)}` +
    `<input type="hidden" name="csrf" value="${esc(session.csrf)}">` +
    '<button type="submit" class="secondary">Sign out of this device</button></form>' +
    footer();
  return renderPlanPageDocument(content, {
    imageSrc: (galleryId, side) => `${COOKIE_PATH}/p/img/${galleryId}/${side}?t=${t}`,
    after: acceptHtml + signout,
    ...(logoSrc ? { logoSrc } : {}),
  });
}

// ── (CB-A) accept ───────────────────────────────────────────────────────────

/**
 * Where "Accept this plan" stands for this live version:
 *   { on: false }                         the office's accept switch is OFF —
 *                                         the page is exactly CB-P1's
 *   { on: true, acceptance, consent }     the version's acceptance (or null)
 *                                         and the office's APPROVED consent
 *                                         wording (or null: not offered)
 * A tenant database failure throws (the caller answers 503).
 */
async function acceptStateOf(req, live) {
  let on = false;
  try {
    on = (await tcPlanAccept.isEnabled(sessionTenantSlug(req), live.row.office_id)) === true;
  } catch {
    on = false;
  }
  if (!on) return { on: false, acceptance: null, consent: null };
  return tenantDb.withTenantDb(req, async (pool) => {
    const acceptance = await acceptStore.acceptanceFor(pool, live.row.office_id, String(live.row.page_id));
    const consent = acceptStore.approvedConsentOf(await acceptStore.findConsent(pool, live.row.office_id));
    return { on: true, acceptance, consent };
  });
}

/** The section's HTML for a state ('' when nothing is offered or recorded). */
function acceptSectionHtml(state, { token, session, error, values }) {
  if (!state.on) return '';
  if (state.acceptance) {
    return renderPlanAcceptSection({ kind: 'accepted', acceptedAt: new Date(state.acceptance.accepted_at).toISOString() });
  }
  if (!state.consent) return '';
  return renderPlanAcceptSection({
    kind: 'form',
    token,
    csrf: session.csrf,
    consentText: state.consent.text,
    consentHash: state.consent.hash,
    ...(error ? { error } : {}),
    ...(values ? { values } : {}),
  });
}

/** SHA-256 hex. */
function sha256(s) {
  return createHash('sha256').update(String(s)).digest('hex');
}

/** "YYYY-MM-DD" today in the offices' time zone (a follow-up's due date). */
function officeToday(at) {
  const tz = String(process.env.OFFICE_TIMEZONE || '').trim() || 'America/Chicago';
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(at)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
}

/** The follow-up's talking point: what to do, and when the patient said suits them. */
function scheduleTalkingPoint(version, times, note, fromStatus) {
  // (PM interim ruling) financing still open: say so instead of "schedule".
  const lead =
    fromStatus === 'financing_pending'
      ? `Patient accepted online — financing still pending (plan version ${version}). `
      : `Schedule this patient: they accepted their treatment plan online (plan version ${version}). `;
  return (
    lead +
    `Preferred times: ${planAcceptTimesText(times)}.` +
    (note ? ` Patient's note: ${note}` : '')
  );
}

/** Why an accept was refused, as its audit slug (prior_state is slug-only by CHECK). */
const ACCEPT_REFUSED = Object.freeze({
  NO_SESSION: 'no_session',
  CSRF: 'csrf_mismatch',
  UNAVAILABLE: 'accept_unavailable',
  INVALID: 'form_invalid',
  CONSENT_CHANGED: 'consent_changed',
  GONE: 'page_not_live',
});

/** Turn a parsed failure into the patient's sentence. */
function formError(issues) {
  const paths = new Set(issues.map((i) => String(i.path[0] ?? '')));
  if (paths.has('agree')) return 'Tick the box to accept the plan and estimate.';
  if (paths.has('name')) return 'Type your full name (2 to 120 letters).';
  if (paths.has('note')) return 'The note can be up to 300 characters, plain text only.';
  return 'Something in the form was not right. Please check it and try again.';
}

/** What the patient typed, safe to draw back into the form (every value is escaped by the renderer). */
function typedValues(body) {
  const one = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const times = Array.isArray(body && body.times) ? body.times.map(String) : typeof (body && body.times) === 'string' ? [body.times] : [];
  return { name: one(body && body.name, 120), times: planAcceptTimesInOrder(times), note: one(body && body.note, 300) };
}

module.exports = createPlanPageRouter();
module.exports.createPlanPageRouter = createPlanPageRouter;
module.exports.setClockForTests = setClockForTests;
module.exports.NEUTRAL_PAGE = NEUTRAL_PAGE;
module.exports.UNAVAILABLE_PAGE = UNAVAILABLE_PAGE;
module.exports.BUSY_PAGE = BUSY_PAGE;
module.exports.SECURITY_HEADERS = SECURITY_HEADERS;
module.exports.maskAddress = maskAddress;
module.exports.PER_CLIENT_MAX = PER_CLIENT_MAX;
module.exports.ALL_CLIENTS_MAX = ALL_CLIENTS_MAX;
