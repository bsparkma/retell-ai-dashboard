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

const { access } = pageAccess;
const { planPageShell, planPageEscape: esc, renderPlanPageDocument, TcPlanPageContent } = contract;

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
  await access.auditHit(asViewer(req), { action: 'READ', resourceType: 'tc_plan.page_view', result: 'SUCCESS', live });
  const counted = await tenantDb.withTenantDb(req, (pool) => pageStore.markView(pool, { hash: live.hash, at: at.toISOString() }));
  if (counted === null) return send(res, 200, NEUTRAL_PAGE); // revoked between the resolve and now
  const t = encodeURIComponent(token);
  const signout =
    `<form method="post" action="${COOKIE_PATH}/p/signout">${hidden(token)}` +
    `<input type="hidden" name="csrf" value="${esc(session.csrf)}">` +
    '<button type="submit" class="secondary">Sign out of this device</button></form>' +
    footer();
  return send(
    res,
    200,
    renderPlanPageDocument(content, {
      imageSrc: (galleryId, side) => `${COOKIE_PATH}/p/img/${galleryId}/${side}?t=${t}`,
      after: signout,
    })
  );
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
