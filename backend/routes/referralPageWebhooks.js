'use strict';

/**
 * /api/webhooks/referral-page — the SECURE REFERRAL PAGE (SP-1a).
 *
 * When an office's tc_referral_secure_page_enabled switch is on, the
 * specialist's referral email carries only a "View referral securely" link
 * (routes/tc/referralSend.js). This router is that link. Server-rendered HTML;
 * no script, no SPA.
 *
 *   GET  /p?t=<token>              no session → the "send me a code" page (the
 *                                  office's name and a masked address, nothing
 *                                  else). A verified session → the referral.
 *   POST /p/code                   email a 6-digit code to the token's address
 *   POST /p/verify                 the code (+ "Trust this computer for 30
 *                                  days") → a session cookie
 *   GET  /p/file/<id>?t=<token>    one attachment of THIS referral (session)
 *   POST /p/received               "We received this referral" (session + CSRF)
 *   POST /p/scheduled              "The patient is scheduled" (session + CSRF)
 *   POST /p/signout                forget this browser's session (session + CSRF)
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SECURITY
 * ═════════════════════════════════════════════════════════════════════════════
 *   - THE TOKEN names the tenant (control-plane public_link_index, kind
 *     'referral_page', NO legacy fallback) and then its own row in that
 *     tenant's database, which names the office, the referral and the address
 *     the email went to. Nothing in a request selects an office, a referral,
 *     a patient or a recipient. The only request inputs are the token, a code,
 *     the trust box, a CSRF field, a date and an attachment id (checked against
 *     the token's own referral).
 *   - EVERY BAD TOKEN — unknown, malformed, missing, expired, dropped (cancel /
 *     delete), locked, its referral gone, or its office's switch OFF — gets
 *     NEUTRAL_PAGE from routes/referralLinkWebhooks.js, byte for byte.
 *   - THE CODE goes only to the token row's address (services/messaging/
 *     referralPageCode.js). 6 digits, crypto-random, stored as scrypt(code,
 *     per-row salt), 10 minutes, the fifth wrong try kills it. 1 code a minute
 *     and 5 an hour per token; three codes killed in 24 hours lock the token
 *     (the neutral page) for 24 hours. A try is CLAIMED (one conditional
 *     UPDATE, attempts < 5) before the code is compared, so parallel guesses
 *     cannot exceed five per code.
 *   - THE SESSION is an opaque cookie `<id>.<32-byte secret>`; only
 *     SHA-256(salt ‖ secret) is stored. HttpOnly, Secure, SameSite=Lax, scoped
 *     to this path, a name no app cookie uses. It opens any LIVE page token of
 *     the same tenant (it lives in that tenant's database), the same office
 *     and the same address — nothing else. 30 days when trusted, else 2 hours.
 *   - CSRF: every state-changing form carries SHA-256 of the session secret
 *     under a fixed label; a POST without the matching value changes nothing.
 *     No signing key exists or is needed: the secret is the browser's own.
 *   - HEADERS on every response: no-store, no-referrer, nosniff, DENY framing,
 *     and the CSP default-src 'none'; style-src 'unsafe-inline'; img-src
 *     'self'; form-action 'self'; frame-ancestors 'none'.
 *   - AUDITED: every hit that is not throttled. A page view is a PHI disclosure
 *     and is recorded with the referral id and, as the actor, the verified
 *     address. The endpoint is recorded without its query string. A failed
 *     audit write answers 503 and serves or changes nothing.
 *   - RATE LIMITED per client and for all clients together, like the R5b links.
 *
 * THE PAGE. The letter is the write-once snapshot stored at send. Its three
 * withheld blocks (date of birth, patient contact, insurance on file) are
 * filled from a LIVE, read-only read of THAT office's Open Dental with the
 * existing services (referralPatientContact, referralPatientInsurance — SSN
 * never read, SSN-shaped subscriber ids withheld, "not on file" wording), one
 * read of each per page load, each audited first. A block that cannot be read
 * says "Not available right now — please call the office." Those values are
 * never stored.
 *
 * OFFICE SIDE. The first verified view after a send writes ONE page_viewed
 * history row (no status change, actor system:specialist-page). Later views
 * are audit-only. "Received" is the existing mark_acknowledged move;
 * "Scheduled" is the existing patient_scheduled row and scheduled_date.
 *
 * NO Open Dental WRITE anywhere. PHI: no log line carries a token, a code, an
 * address or a name.
 */

const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');

const publicLinkIndex = require('../platform/publicLinkIndex');
const tenantDb = require('../platform/tenantDb');
const { audit } = require('../platform/audit');
const { normalizeIp } = require('../middleware/rateLimit');
const acsConfig = require('../config/acsEmail');
const odOffices = require('../config/odOffices');
const product = require('../config/product');
const tcReferralSecurePage = require('../config/tcReferralSecurePage');
const { sessionTenantSlug } = require('../platform/sessionTenant');
const referralLetter = require('../services/messaging/referralLetter');
const referralPageCode = require('../services/messaging/referralPageCode');
const patientContact = require('../services/tc/referralPatientContact');
const patientInsurance = require('../services/tc/referralPatientInsurance');
const blob = require('../services/tc/referralAttachmentStore');
const { withTenantTx } = require('./tc/tx');
const store = require('./tc/referralStore');
const pageStore = require('./tc/referralPageStore');
const transitions = require('./tc/referralTransitions');
const letterText = require('./tc/referralLetterText');
const attachments = require('./tc/referralAttachments');
const linkPages = require('./referralLinkWebhooks');
const contract = require('../tc/contract.gen.cjs');

const { NEUTRAL_PAGE, UNAVAILABLE_PAGE, BUSY_PAGE, esc } = linkPages;

/** Who a hit is attributed to before a code is verified. Not a person. */
const ANON_ACTOR = 'system:referral-page';
/** Who the history rows the page writes are attributed to (shared/tc/referrals.ts). */
const PAGE_ACTOR = contract.REFERRAL_PAGE_ACTOR;

const LOG = '[referral-page]';
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^\d{6}$/;

const COOKIE_NAME = '__Secure-carein-referral-page';
const COOKIE_PATH = '/api/webhooks/referral-page';
const COOKIE_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const SESSION_TTL_TRUSTED_MS = 30 * DAY;
const SESSION_TTL_MS = 2 * HOUR;
const CODE_RESEND_MS = MIN;
const CODES_PER_HOUR = 5;
const WRONG_TRIES_MAX = 5;
const KILLS_TO_LOCK = 3;
const KILL_WINDOW_MS = DAY;
/** Three codes killed within KILL_WINDOW_MS lock the token for this long (PM ruling: 24 hours). */
const LOCK_MS = 24 * HOUR;

const WINDOW_MS = 15 * MIN;
/** Per client: a visit is a few GETs, a code, a verify, file views and a button or two. */
const PER_CLIENT_MAX = 60;
/** All clients together: misses only (a live page is handed back), a ceiling on guessing. */
const ALL_CLIENTS_MAX = 600;

const SECURITY_HEADERS = Object.freeze({
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
});

/** The block a live read could not fill. */
const NOT_AVAILABLE = 'Not available right now — please call the office.';

/** Under a refused code (fix round 2): a browser that already verified is not at a dead end. */
const REOPEN_TEXT = 'Already entered your code on this device?';

const RECEIVED_NOTE = "The specialist's office confirmed it received the referral, from the secure referral page.";
const VIEWED_NOTE = "The specialist's office opened the referral on the secure page (after the emailed code).";

// ── pages ───────────────────────────────────────────────────────────────────

const CSS =
  'body{margin:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#0f172a}' +
  'main{max-width:720px;margin:40px auto;padding:32px;background:#fff;border-radius:8px}' +
  '@media (max-width:760px){main{margin:0;border-radius:0;padding:20px 16px}}' +
  'h1{font-size:20px;margin:0 0 12px}h2{font-size:16px;margin:28px 0 10px}p{font-size:15px;line-height:1.6;margin:0 0 14px}' +
  'label{display:block;font-size:14px;margin:0 0 6px}input[type=text],input[type=date]{font-size:16px;padding:8px;margin:0 0 14px;border:1px solid #cbd5e1;border-radius:6px}' +
  '.check{display:flex;gap:8px;align-items:center;margin:0 0 16px;font-size:14px}.err{color:#b91c1c}.ok{color:#166534}.muted{color:#475569;font-size:13px}' +
  'button{font-size:15px;padding:10px 20px;border:0;border-radius:6px;background:#0f172a;color:#fff;cursor:pointer}' +
  'button.secondary{background:#e2e8f0;color:#0f172a}' +
  '.letter{white-space:pre-wrap;font-size:14px;line-height:1.6;border:1px solid #e2e8f0;border-radius:6px;padding:16px;background:#f8fafc;overflow-wrap:anywhere}' +
  'ul.files{padding-left:18px}ul.files li{margin:0 0 6px;font-size:14px}' +
  '.actions form{margin:0 0 16px}.head{border-bottom:1px solid #e2e8f0;margin:0 0 16px;padding:0 0 12px}' +
  'footer{margin-top:32px;font-size:12px;color:#64748b}a{color:#1d4ed8}';

/** @param {string} title @param {string} inner */
function shell(title, inner) {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow">' +
    `<title>${esc(title)}</title><style>${CSS}</style></head><body><main>${inner}${footer()}</main></body></html>`
  );
}

/** "Sent with CareIN" — config only, no query parameters, no referrer. */
function footer() {
  return `<footer>Sent with <a href="${esc(product.productUrl())}" rel="noreferrer noopener">${esc(product.productName())}</a></footer>`;
}

/** b•••@example.com: the first character and the domain. @param {string} address */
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

/** The office's display name, phone and reply-to, as the referral email names them. */
function officeOf(tenantSlug, office) {
  const details = acsConfig.practiceDetailsFor(tenantSlug, office);
  return {
    name: acsConfig.practiceNameFor(tenantSlug, office) || odOffices.describeOffice(office).officeName,
    phone: details.phone || null,
    replyTo: acsConfig.replyToFor(tenantSlug, office) || null,
  };
}

/**
 * The page a valid token shows before a code is verified: the office's name and
 * the masked address — nothing about the patient or the referral.
 * `reopen` (fix round 2) adds a link back to GET /p for a browser that already
 * entered its code: it grants nothing — without a session GET /p is this page.
 * @param {{ token: string, officeName: string, recipient: string, sent?: boolean, notice?: string, error?: string, reopen?: boolean, status?: number }} v
 */
function codePage({ token, officeName, recipient, sent = false, notice = '', error = '', reopen = false }) {
  const masked = esc(maskAddress(recipient));
  const msg = [
    error ? `<p class="err" role="alert">${esc(error)}</p>` : '',
    error && reopen ? `<p class="muted">${REOPEN_TEXT} <a href="${esc(pageUrl(token))}">Open the referral</a></p>` : '',
    notice ? `<p class="ok">${esc(notice)}</p>` : '',
  ].join('');
  const request =
    `<form method="post" action="${COOKIE_PATH}/p/code">${hidden(token)}` +
    `<button type="submit"${sent ? ' class="secondary"' : ''}>${sent ? 'Send a new code' : 'Email me a code'}</button></form>`;
  const verify =
    `<form method="post" action="${COOKIE_PATH}/p/verify">${hidden(token)}` +
    '<label for="code">6-digit code</label>' +
    '<input type="text" id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>' +
    '<label class="check"><input type="checkbox" name="trust" value="1"> Trust this computer for 30 days</label>' +
    '<button type="submit">Open the referral</button></form>';
  return shell(
    `Referral from ${officeName}`,
    `<h1>Referral from ${esc(officeName)}</h1>` +
      `<p>To open it, we will email a one-time code to <strong>${masked}</strong>, the address this referral was sent to.</p>` +
      msg +
      (sent ? `${verify}<p class="muted">Didn't get it? Check spam, or:</p>${request}` : `${request}<p class="muted">Already have a code?</p>${verify}`)
  );
}

/** "1.2 MB" @param {number} n */
function sizeText(n) {
  const b = Number(n) || 0;
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} bytes`;
}

/**
 * The letter as sent, with the withheld blocks filled from the live reads.
 * @param {{ text: string }} snap
 * @param {{ contact: { status: string } & Record<string, unknown>, insurance: { status: string } & Record<string, unknown> }} live
 */
function filledLetter(snap, { contact, insurance }) {
  const found = contact && contact.status === 'found';
  const { dobLine, section } = found
    ? letterText.contactLines(/** @type {any} */ (contact))
    : { dobLine: `Date of birth: ${NOT_AVAILABLE}`, section: `Patient contact: ${NOT_AVAILABLE}` };
  const ins =
    insurance && (insurance.status === 'found' || insurance.status === 'none')
      ? letterText.insuranceSection(/** @type {any} */ (insurance))
      : `Insurance on file: ${NOT_AVAILABLE}`;
  return String(snap.text)
    .split(letterText.WITHHELD_DOB)
    .join(dobLine)
    .split(letterText.WITHHELD_CONTACT)
    .join(section)
    .split(letterText.WITHHELD_INSURANCE)
    .join(ins);
}

/**
 * The verified referral page.
 * @param {{ token: string, csrf: string, office: { name: string, phone: string|null, replyTo: string|null },
 *   letter: string|null, files: Array<{ attachment_id: string, file_name: string, size_bytes: number }>,
 *   received: boolean, scheduled: { at: string, date: string|null } | null, dateMin: string, dateMax: string, error?: string }} v
 */
function referralPage(v) {
  const t = encodeURIComponent(v.token);
  const head =
    `<div class="head"><h1>Referral from ${esc(v.office.name)}</h1>` +
    `<p class="muted">${[v.office.phone ? `Phone: ${esc(v.office.phone)}` : '', v.office.replyTo ? `Reply to: ${esc(v.office.replyTo)}` : '']
      .filter(Boolean)
      .join(' · ')}</p></div>`;
  const letter = v.letter
    ? `<h2>Referral letter</h2><div class="letter">${esc(v.letter)}</div>`
    : '<h2>Referral letter</h2><p>The letter could not be shown here. Please call the office.</p>';
  const files = v.files.length
    ? `<h2>Files</h2><ul class="files">${v.files
        .map(
          (f) =>
            `<li><a href="${COOKIE_PATH}/p/file/${esc(f.attachment_id)}?t=${esc(t)}" target="_blank" rel="noopener noreferrer">${esc(f.file_name)}</a> <span class="muted">(${esc(sizeText(f.size_bytes))})</span></li>`
        )
        .join('')}</ul>`
    : '<h2>Files</h2><p>No files came with this referral.</p>';
  const csrf = `<input type="hidden" name="csrf" value="${esc(v.csrf)}">`;
  const err = v.error ? `<p class="err" role="alert">${esc(v.error)}</p>` : '';
  const received = v.received
    ? '<p class="ok">✓ Marked as received.</p>'
    : `<form method="post" action="${COOKIE_PATH}/p/received">${hidden(v.token)}${csrf}<button type="submit">${esc(letterText.SPECIALIST_LINK_LABELS.received)}</button></form>`;
  const scheduled = v.scheduled
    ? `<p class="ok">✓ Patient marked as scheduled${v.scheduled.date ? ` for ${esc(linkPages.longDate(v.scheduled.date))}` : ''}.</p>`
    : `<form method="post" action="${COOKIE_PATH}/p/scheduled">${hidden(v.token)}${csrf}` +
      `<label for="date">Appointment date (optional)</label><input type="date" id="date" name="date" min="${v.dateMin}" max="${v.dateMax}">` +
      `<div><button type="submit">${esc(letterText.SPECIALIST_LINK_LABELS.scheduled)}</button></div></form>`;
  const signout =
    `<form method="post" action="${COOKIE_PATH}/p/signout">${hidden(v.token)}${csrf}<button type="submit" class="secondary">Sign out of this computer</button></form>`;
  return shell(
    `Referral from ${v.office.name}`,
    head + letter + files + `<h2>Let ${esc(v.office.name)} know</h2><div class="actions">${err}${received}${scheduled}</div>` + `<h2></h2>${signout}`
  );
}

const EXPIRED_FORM_PAGE = shell(
  'Referral',
  '<h1>This page has expired</h1><p>Open the link in the referral email again, then try once more. Nothing was changed.</p>'
);

/** @param {import('express').Response} res @param {number} status @param {string} html */
function send(res, status, html) {
  return res.status(status).type('text/html; charset=utf-8').send(html);
}

/** The page for this token (same origin, relative): what the forms and the redirects use. */
function pageUrl(token) {
  return `${COOKIE_PATH}/p?t=${encodeURIComponent(token)}`;
}

/** 303 back to the page for this token (same origin, relative). */
function backToPage(res, token) {
  return res.redirect(303, pageUrl(token));
}

// ── crypto ──────────────────────────────────────────────────────────────────

/** @param {string} s */
function sha256hex(s) {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

/** scrypt(code, salt) as hex. @param {string} code @param {string} salt */
function hashCode(code, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(code, salt, 32, (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
  });
}

/** Constant-time compare of two hex strings of the same expected length. */
function sameHex(a, b) {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/** The session's CSRF value: derived from its secret, never stored. @param {string} secret */
function csrfFor(secret) {
  return crypto.createHash('sha256').update(`carein-referral-page-csrf:${secret}`, 'utf8').digest('base64url');
}

/** The session cookie from the request, or null. Never logged. @param {import('express').Request} req */
function readCookie(req) {
  const header = req.headers && typeof req.headers.cookie === 'string' ? req.headers.cookie : '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() !== COOKIE_NAME) continue;
    const m = COOKIE_RE.exec(part.slice(i + 1).trim());
    return m ? { id: m[1].toLowerCase(), secret: m[2] } : null;
  }
  return null;
}

/** @param {import('express').Response} res @param {string} value @param {number} maxAgeMs */
function setCookie(res, value, maxAgeMs) {
  res.append(
    'Set-Cookie',
    `${COOKIE_NAME}=${value}; Path=${COOKIE_PATH}; Max-Age=${Math.floor(maxAgeMs / 1000)}; HttpOnly; Secure; SameSite=Lax`
  );
}

/** @param {import('express').Response} res */
function clearCookie(res) {
  res.append('Set-Cookie', `${COOKIE_NAME}=; Path=${COOKIE_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
}

/** An instant as epoch ms. @param {unknown} v */
function ms(v) {
  if (v == null) return Number.NaN;
  return v instanceof Date ? v.getTime() : Date.parse(String(v));
}

// ── tenant, token, session, audit ───────────────────────────────────────────

/** The token from the form body, else the query string. Never logged. @param {import('express').Request} req */
function tokenOf(req) {
  const b = req.body && typeof req.body === 'object' ? req.body.t : undefined;
  if (typeof b === 'string' && b) return b;
  const q = req.query && req.query.t;
  return typeof q === 'string' ? q : '';
}

/** A form field as a string, or ''. @param {import('express').Request} req @param {string} name */
function field(req, name) {
  const v = req.body && typeof req.body === 'object' ? req.body[name] : undefined;
  return typeof v === 'string' ? v : '';
}

/**
 * Resolve a presented token to its live row and referral.
 *   { state: 'neutral', tenant: false }   no tenant (malformed, unknown to the
 *                                          index, expired there, refused tenant)
 *   { state: 'neutral', tenant: true }    the tenant is attached; the token is
 *                                          not live in it (audit, then neutral)
 *   { state: 'unavailable' }               the control plane or the tenant
 *                                          database could not be reached
 *   { state: 'live', live }
 * @param {import('express').Request} req @param {string} token @param {Date} at
 */
async function resolve(req, token, at) {
  if (!TOKEN_RE.test(token)) return { state: 'neutral', tenant: false };
  const t = await publicLinkIndex.attachLinkTenant(req, {
    token,
    kind: 'referral_page',
    actor: ANON_ACTOR,
    logTag: LOG,
    legacyFallback: false,
  });
  if (t === 'unavailable') return { state: 'unavailable' };
  if (t !== 'attached') return { state: 'neutral', tenant: false };
  const hash = referralLetter.hashLinkToken(token);
  const live = await tenantDb.withTenantDb(req, async (pool) => {
    const row = await pageStore.findToken(pool, hash);
    if (!row || !(ms(row.expires_at) > at.getTime())) return null;
    if (row.locked_until != null && ms(row.locked_until) > at.getTime()) return null;
    const referral = await store.findReferral(pool, row.office_id, String(row.referral_id));
    if (!referral) return null;
    return { hash, row, referral };
  });
  if (!live) return { state: 'neutral', tenant: true };
  // Dark: with the office's switch OFF every token answers the neutral page.
  let on = false;
  try {
    on = (await tcReferralSecurePage.isEnabled(sessionTenantSlug(req), live.row.office_id)) === true;
  } catch {
    on = false;
  }
  if (!on) return { state: 'neutral', tenant: true };
  return { state: 'live', live };
}

/**
 * The verified session this request carries FOR THIS TOKEN, or null: present,
 * unexpired, its secret matching, and scoped to the token's office and address.
 */
async function sessionFor(req, live, at) {
  const c = readCookie(req);
  if (!c) return null;
  const s = await tenantDb.withTenantDb(req, (pool) => pageStore.findSession(pool, c.id));
  if (!s || !(ms(s.expires_at) > at.getTime())) return null;
  if (!sameHex(sha256hex(`${s.salt}${c.secret}`), s.secret_hash)) return null;
  if (!pageStore.sessionOpensToken(live.row, s)) return null;
  return { row: s, secret: c.secret, csrf: csrfFor(c.secret) };
}

/** The same request, audited as the verified address. @param {import('express').Request} req @param {string} address */
function asViewer(req, address) {
  return Object.create(req, { user: { value: { email: String(address).toLowerCase() }, enumerable: true } });
}

/** One audit row for a hit. Throws AuditError on a failed write. */
function auditHit(req, { action, resourceType, result, live = null, priorState = undefined }) {
  return audit(req, {
    action,
    resourceType,
    resourceId: live ? String(live.row.referral_id) : null,
    result,
    office: live ? live.row.office_id : null,
    endpoint: req.baseUrl + req.path,
    ...(priorState ? { priorState } : {}),
  });
}

/**
 * Answer a token that is not live: audited when a tenant is attached (there
 * is somewhere to write it), logged otherwise. Always NEUTRAL_PAGE.
 */
async function neutral(req, res, r, action, resourceType) {
  if (r.state === 'neutral' && r.tenant) {
    try {
      await auditHit(req, { action, resourceType, result: 'UNAUTHORIZED' });
    } catch {
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  } else {
    console.log(`${LOG} ${resourceType} unresolved: no tenant for this link`);
  }
  return send(res, 200, NEUTRAL_PAGE);
}

// ── the router ──────────────────────────────────────────────────────────────

function throttled(scope) {
  return async (req, res, _next, options) => {
    const info = req.rateLimit;
    if (info && info.used === info.limit + 1) {
      try {
        const token = tokenOf(req);
        if (
          TOKEN_RE.test(token) &&
          (await publicLinkIndex.attachLinkTenant(req, { token, kind: 'referral_page', actor: ANON_ACTOR, logTag: LOG, legacyFallback: false })) ===
            'attached'
        ) {
          await audit(req, {
            action: 'READ',
            resourceType: 'tc_referral.page_throttled',
            resourceId: null,
            result: 'UNAUTHORIZED',
            office: null,
            endpoint: req.baseUrl + req.path,
          });
        }
      } catch (err) {
        console.error(`${LOG} could not audit a throttled client:`, err && err.message ? err.message : err);
      }
      console.warn(`${LOG} THROTTLED (${scope})`);
    }
    res.set('Retry-After', String(Math.ceil(options.windowMs / 1000)));
    send(res, 429, BUSY_PAGE);
  };
}

/**
 * Build the router. A factory so each test gets clean rate-limit buckets.
 * @param {{ perClientMax?: number, allClientsMax?: number }} [opts]
 */
function createReferralPageRouter({ perClientMax = PER_CLIENT_MAX, allClientsMax = ALL_CLIENTS_MAX } = {}) {
  const router = express.Router();

  // Every response, whatever answers it — pages, redirects, files, 429s.
  router.use((_req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
  });
  router.use(
    rateLimit({
      windowMs: WINDOW_MS,
      limit: perClientMax,
      keyGenerator: (req) => `ip:${normalizeIp(req.ip)}`,
      standardHeaders: true,
      legacyHeaders: false,
      handler: throttled('client'),
    })
  );
  router.use(
    rateLimit({
      windowMs: WINDOW_MS,
      limit: allClientsMax,
      keyGenerator: () => 'all',
      standardHeaders: false,
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      requestWasSuccessful: (_req, res) => res.locals.referralPageLive === true,
      handler: throttled('all'),
    })
  );

  // ── GET /p: the code page, or the referral ────────────────────────────────
  router.get('/p', async (req, res) => {
    const at = transitions.clock();
    const token = tokenOf(req);
    try {
      const r = await resolve(req, token, at);
      if (r.state === 'unavailable') return send(res, 503, UNAVAILABLE_PAGE);
      if (r.state !== 'live') return neutral(req, res, r, 'READ', 'tc_referral.page_view');
      res.locals.referralPageLive = true;
      const session = await sessionFor(req, r.live, at);
      if (!session) {
        await auditHit(req, { action: 'READ', resourceType: 'tc_referral.page_code_prompt', result: 'SUCCESS', live: r.live });
        const officeName = officeOf(sessionTenantSlug(req), r.live.row.office_id).name;
        return send(res, 200, codePage({ token, officeName, recipient: r.live.row.recipient_address }));
      }
      return send(res, 200, await renderReferral(req, r.live, session, token, at));
    } catch (err) {
      console.error(`${LOG} view FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── POST /p/code: email a code to the token's address ─────────────────────
  router.post('/p/code', async (req, res) => {
    const at = transitions.clock();
    const token = tokenOf(req);
    let r;
    try {
      r = await resolve(req, token, at);
    } catch (err) {
      console.error(`${LOG} code FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
    if (r.state === 'unavailable') return send(res, 503, UNAVAILABLE_PAGE);
    if (r.state !== 'live') return neutral(req, res, r, 'UPDATE', 'tc_referral.page_code_request');
    res.locals.referralPageLive = true;
    const { live } = r;
    const tenantSlug = sessionTenantSlug(req);
    const office = live.row.office_id;
    const recipient = String(live.row.recipient_address);
    const officeName = officeOf(tenantSlug, office).name;
    const again = (status, extra) => send(res, status, codePage({ token, officeName, recipient, ...extra }));

    try {
      // (Fix round 2) A browser already verified for THIS token goes to the
      // page: no code is made and no email is sent.
      if (await sessionFor(req, live, at)) {
        await auditHit(asViewer(req, recipient), {
          action: 'UPDATE',
          resourceType: 'tc_referral.page_code_request',
          result: 'SUCCESS',
          live,
          priorState: 'already_verified',
        });
        return backToPage(res, token);
      }
      const codes = await tenantDb.withTenantDb(req, (pool) => pageStore.listCodes(pool, live.hash));
      if (pageStore.issuedSince(codes, at.getTime() - CODE_RESEND_MS) >= 1) {
        await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_code_request', result: 'ERROR', live });
        return again(429, { sent: true, error: 'A code was sent less than a minute ago. Check your inbox, or wait a minute and ask again.' });
      }
      if (pageStore.issuedSince(codes, at.getTime() - HOUR) >= CODES_PER_HOUR) {
        await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_code_request', result: 'ERROR', live });
        return again(429, { sent: true, error: 'Too many codes were sent in the last hour. Please try again later, or call the office.' });
      }
      const may = await tenantDb.withTenantDb(req, (pool) => referralPageCode.codeMaySend(req, pool, { tenantSlug, office, recipient }));
      if (may === 'opted_out') {
        await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_code_request', result: 'ERROR', live });
        return again(409, { error: 'This address unsubscribed from our emails, so we cannot send it a code. Please call the office.' });
      }
      if (may !== 'ok') {
        await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_code_request', result: 'ERROR', live });
        return again(503, { error: 'We could not send a code right now. Please try again later, or call the office.' });
      }

      // The request is on the record before a code exists or an email leaves.
      await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_code_request', result: 'SUCCESS', live });
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      const salt = crypto.randomBytes(16).toString('hex');
      const codeId = crypto.randomUUID();
      const unsubscribe = await referralPageCode.mintUnsubscribe(req, at);
      await tenantDb.withTenantDb(req, async (pool) =>
        pageStore.insertCode(pool, {
          codeId,
          tokenHash: live.hash,
          office,
          recipient,
          salt,
          codeHash: await hashCode(code, salt),
          unsubscribeHash: unsubscribe.hash,
          at: at.toISOString(),
          expiresAt: new Date(at.getTime() + referralPageCode.CODE_TTL_MS).toISOString(),
        })
      );
      try {
        await referralPageCode.sendCode({ tenantSlug, office, recipient, code, unsubscribeUrl: unsubscribe.url });
      } catch (err) {
        // Not accepted: it was never delivered, so it does not count.
        await tenantDb.withTenantDb(req, (pool) => pageStore.deleteCode(pool, codeId)).catch(() => {});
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
    const at = transitions.clock();
    const token = tokenOf(req);
    let r;
    try {
      r = await resolve(req, token, at);
    } catch (err) {
      console.error(`${LOG} verify FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
    if (r.state === 'unavailable') return send(res, 503, UNAVAILABLE_PAGE);
    if (r.state !== 'live') return neutral(req, res, r, 'UPDATE', 'tc_referral.page_verify');
    // (Fix round 1) NOT marked live here: a wrong, expired or unclaimed try
    // counts toward the all-clients ceiling. Only a verified code is handed back.
    const { live } = r;
    const office = live.row.office_id;
    const recipient = String(live.row.recipient_address);
    const officeName = officeOf(sessionTenantSlug(req), office).name;
    const again = (status, extra) => send(res, status, codePage({ token, officeName, recipient, sent: true, ...extra }));
    const gone = async () => {
      await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_verify', result: 'UNAUTHORIZED', live });
      return again(401, { error: 'That code has expired or can no longer be used. Send a new one.', reopen: true });
    };
    const entered = field(req, 'code').replace(/\s+/g, '');
    const trusted = field(req, 'trust') === '1';

    try {
      // (Fix round 2) A browser already verified for THIS token (a second tap
      // while the page renders) goes to the page. No code is read, no try is
      // claimed, no session is made, no cookie is set. A session that does not
      // open this token is null here and changes nothing below.
      if (await sessionFor(req, live, at)) {
        await auditHit(asViewer(req, recipient), {
          action: 'UPDATE',
          resourceType: 'tc_referral.page_verify',
          result: 'SUCCESS',
          live,
          priorState: 'already_verified',
        });
        res.locals.referralPageLive = true;
        return backToPage(res, token);
      }
      if (!CODE_RE.test(entered)) {
        await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_verify', result: 'ERROR', live });
        return again(422, { error: 'Enter the 6-digit code from the email.' });
      }
      const codes = await tenantDb.withTenantDb(req, (pool) => pageStore.listCodes(pool, live.hash));
      const current = pageStore.liveCode(codes, at);
      if (!current) return await gone();
      // CLAIM a try BEFORE comparing (one conditional UPDATE): of any number of
      // parallel guesses, at most WRONG_TRIES_MAX get a row back. A request that
      // claimed nothing never compares.
      const attempts = await tenantDb.withTenantDb(req, (pool) => pageStore.claimTry(pool, { codeId: current.code_id, at: at.toISOString() }));
      if (attempts == null) return await gone();
      const right = sameHex(await hashCode(entered, String(current.salt)), String(current.code_hash));

      if (!right) {
        const killed = attempts >= WRONG_TRIES_MAX;
        let locked = false;
        if (killed) {
          await tenantDb.withTenantDb(req, async (pool) => {
            await pageStore.killCode(pool, { codeId: current.code_id, at: at.toISOString() });
            const after = await pageStore.listCodes(pool, live.hash);
            if (pageStore.killedSince(after, at.getTime() - KILL_WINDOW_MS) >= KILLS_TO_LOCK) {
              await pageStore.lockToken(pool, { hash: live.hash, until: new Date(at.getTime() + LOCK_MS).toISOString() });
              locked = true;
            }
          });
        }
        await auditHit(req, { action: 'UPDATE', resourceType: 'tc_referral.page_verify', result: 'UNAUTHORIZED', live });
        if (locked) {
          console.warn(`${LOG} token locked for 24 hours office=${office}`);
          return send(res, 200, NEUTRAL_PAGE);
        }
        if (killed) return again(401, { error: 'That code is no longer valid after too many tries. Send a new one.', reopen: true });
        const left = WRONG_TRIES_MAX - attempts;
        return again(401, { error: `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` });
      }

      // Right: use the code, make the session and audit it — one transaction,
      // so a failed audit leaves the code unused and no session behind.
      const sessionId = crypto.randomUUID();
      const secret = crypto.randomBytes(32).toString('base64url');
      const salt = crypto.randomBytes(16).toString('hex');
      const ttl = trusted ? SESSION_TTL_TRUSTED_MS : SESSION_TTL_MS;
      const made = await withTenantTx(req, async (client) => {
        const used = await pageStore.useCode(client, { codeId: current.code_id, at: at.toISOString() });
        if (!used) return false;
        await pageStore.insertSession(client, {
          sessionId,
          office,
          recipient,
          salt,
          secretHash: sha256hex(`${salt}${secret}`),
          trusted,
          at: at.toISOString(),
          expiresAt: new Date(at.getTime() + ttl).toISOString(),
        });
        await auditHit(asViewer(req, recipient), {
          action: 'UPDATE',
          resourceType: 'tc_referral.page_verify',
          result: 'SUCCESS',
          live,
          priorState: trusted ? 'trusted_30d' : 'session_2h',
        });
        return true;
      });
      if (!made) return await gone();
      // Only a verified code is handed back to the all-clients ceiling.
      res.locals.referralPageLive = true;
      setCookie(res, `${sessionId}.${secret}`, ttl);
      return backToPage(res, token);
    } catch (err) {
      console.error(`${LOG} verify FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── GET /p/file/:attachmentId: one file of THIS referral ──────────────────
  router.get('/p/file/:attachmentId', async (req, res) => {
    const at = transitions.clock();
    const token = tokenOf(req);
    try {
      const r = await resolve(req, token, at);
      if (r.state === 'unavailable') return send(res, 503, UNAVAILABLE_PAGE);
      if (r.state !== 'live') return neutral(req, res, r, 'READ', 'tc_referral.page_file_view');
      const { live } = r;
      const session = await sessionFor(req, live, at);
      const attachmentId = String(req.params.attachmentId || '');
      const office = live.row.office_id;
      const referralId = String(live.row.referral_id);
      const row = session && UUID_RE.test(attachmentId)
        ? (await tenantDb.withTenantDb(req, (pool) => pageStore.attachments(pool, office, referralId))).find(
            (a) => String(a.attachment_id) === attachmentId.toLowerCase()
          )
        : null;
      if (!session || !row) {
        await auditHit(req, { action: 'READ', resourceType: 'tc_referral.page_file_view', result: 'UNAUTHORIZED', live });
        return send(res, 200, NEUTRAL_PAGE);
      }
      res.locals.referralPageLive = true;
      const contentType = blob.contentTypeForKey(row.blob_key);
      if (!blob.isConfigured() || !contentType) return send(res, 503, UNAVAILABLE_PAGE);
      let bytes;
      try {
        bytes = await blob.getAttachment(String(row.blob_key));
      } catch {
        console.error(`${LOG} file read failed office=${office}`);
        await auditHit(asViewer(req, session.row.recipient_address), {
          action: 'READ',
          resourceType: 'tc_referral.page_file_view',
          result: 'ERROR',
          live,
        }).catch(() => {});
        return send(res, 502, UNAVAILABLE_PAGE);
      }
      // R4: the trail precedes the bytes. A failed audit serves nothing.
      await audit(asViewer(req, session.row.recipient_address), {
        action: 'READ',
        resourceType: 'tc_referral_attachment',
        resourceId: attachmentId.toLowerCase(),
        result: 'SUCCESS',
        office,
        sourceRef: `referral:${referralId}`,
        endpoint: req.baseUrl + req.path,
      });
      res.status(200);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', attachments.contentDisposition(String(row.file_name)));
      res.setHeader('Content-Length', String(bytes.length));
      res.setHeader('Cache-Control', 'private, no-store');
      return res.end(bytes);
    } catch (err) {
      console.error(`${LOG} file FAILED (503):`, err && err.message ? err.message : err);
      return send(res, 503, UNAVAILABLE_PAGE);
    }
  });

  // ── POST /p/received, /p/scheduled, /p/signout: session + CSRF ────────────
  for (const action of ['received', 'scheduled', 'signout']) {
    router.post(`/p/${action}`, async (req, res) => {
      const at = transitions.clock();
      const token = tokenOf(req);
      const resourceType = `tc_referral.page_${action}`;
      let r;
      try {
        r = await resolve(req, token, at);
      } catch (err) {
        console.error(`${LOG} ${action} FAILED (503):`, err && err.message ? err.message : err);
        return send(res, 503, UNAVAILABLE_PAGE);
      }
      if (r.state === 'unavailable') return send(res, 503, UNAVAILABLE_PAGE);
      if (r.state !== 'live') return neutral(req, res, r, 'UPDATE', resourceType);
      res.locals.referralPageLive = true;
      const { live } = r;
      try {
        const session = await sessionFor(req, live, at);
        if (!session) {
          await auditHit(req, { action: 'UPDATE', resourceType, result: 'UNAUTHORIZED', live });
          return backToPage(res, token);
        }
        const viewer = asViewer(req, session.row.recipient_address);
        const csrf = field(req, 'csrf');
        if (!csrf || csrf.length !== session.csrf.length || !crypto.timingSafeEqual(Buffer.from(csrf), Buffer.from(session.csrf))) {
          await auditHit(viewer, { action: 'UPDATE', resourceType, result: 'UNAUTHORIZED', live });
          return send(res, 403, EXPIRED_FORM_PAGE);
        }
        if (action === 'signout') {
          await tenantDb.withTenantDb(req, (pool) => pageStore.deleteSession(pool, String(session.row.session_id)));
          await auditHit(viewer, { action: 'DELETE', resourceType, result: 'SUCCESS', live });
          clearCookie(res);
          return backToPage(res, token);
        }
        if (action === 'received') return await markReceived(req, res, { live, viewer, token, at });
        return await markScheduled(req, res, { live, viewer, session, token, at });
      } catch (err) {
        console.error(`${LOG} ${action} FAILED (503):`, err && err.message ? err.message : err);
        return send(res, 503, UNAVAILABLE_PAGE);
      }
    });
  }

  return router;
}

// ── the actions ─────────────────────────────────────────────────────────────

/** "We received this referral": the existing mark_acknowledged move, once. */
async function markReceived(req, res, { live, viewer, token }) {
  const office = live.row.office_id;
  const referralId = String(live.row.referral_id);
  // The history row is the page's, never a person's.
  req.user = { email: PAGE_ACTOR };
  await withTenantTx(req, async (client) => {
    const now = await store.findReferral(client, office, referralId);
    if (!now) return;
    if (now.status === 'sent') {
      await transitions.moveInTx(req, client, { office, referralId, verb: 'mark_acknowledged', note: RECEIVED_NOTE });
    }
    // Already acknowledged or further along: nothing moves; still on the record.
    await auditHit(viewer, { action: 'UPDATE', resourceType: 'tc_referral.page_received', result: 'SUCCESS', live, priorState: now.status });
  });
  console.log(`${LOG} received office=${office}`);
  return backToPage(res, token);
}

/** "The patient is scheduled": the existing patient_scheduled row + date, once. */
async function markScheduled(req, res, { live, viewer, session, token, at }) {
  const office = live.row.office_id;
  const referralId = String(live.row.referral_id);
  const date = linkPages.readDate(field(req, 'date') || undefined, at);
  if (date === 'invalid') {
    await auditHit(viewer, { action: 'UPDATE', resourceType: 'tc_referral.page_scheduled', result: 'ERROR', live });
    const { min, max } = linkPages.dateWindow(at);
    return send(
      res,
      422,
      await renderReferral(req, live, session, token, at, {
        error: `Please enter a date between ${linkPages.longDate(min)} and ${linkPages.longDate(max)}, or leave it blank.`,
        audited: true,
      })
    );
  }
  req.user = { email: PAGE_ACTOR };
  await withTenantTx(req, async (client) => {
    const now = await store.findReferral(client, office, referralId);
    if (!now) return;
    const already = await pageStore.scheduledRecord(client, office, referralId);
    if (!already) {
      await store.insertEvent(client, {
        office,
        referralId,
        from: now.status,
        to: now.status,
        actor: PAGE_ACTOR,
        at: at.toISOString(),
        note: `The specialist's office said the patient is scheduled${date ? ` for ${linkPages.longDate(date)}` : ''}, from the secure referral page.`,
        verb: 'patient_scheduled',
      });
      if (date) await store.setScheduledDate(client, { office, referralId, date });
    }
    await auditHit(viewer, {
      action: 'UPDATE',
      resourceType: 'tc_referral.page_scheduled',
      result: 'SUCCESS',
      live,
      priorState: already ? 'already_scheduled' : now.status,
    });
  });
  console.log(`${LOG} scheduled office=${office}`);
  return backToPage(res, token);
}

// ── the verified page ───────────────────────────────────────────────────────

/**
 * Audit the view (a PHI disclosure), write the once-per-send page_viewed row,
 * make the two live Open Dental reads, and render. Throws on a failed audit or
 * database write: the caller answers 503 and nothing is shown.
 */
async function renderReferral(req, live, session, token, at, { error = '', audited = false } = {}) {
  const tenantSlug = sessionTenantSlug(req);
  const office = live.row.office_id;
  const referralId = String(live.row.referral_id);
  const viewer = asViewer(req, session.row.recipient_address);

  if (!audited) {
    await auditHit(viewer, { action: 'READ', resourceType: 'tc_referral.page_view', result: 'SUCCESS', live });
    // The FIRST verified view of this send's page: ONE history row. Later
    // views are the audit row above, nothing more.
    req.user = { email: PAGE_ACTOR };
    await withTenantTx(req, async (client) => {
      if (!(await pageStore.markFirstView(client, { hash: live.hash, at: at.toISOString() }))) return;
      const now = await store.findReferral(client, office, referralId);
      const status = now ? now.status : live.referral.status;
      await store.insertEvent(client, {
        office,
        referralId,
        from: status,
        to: status,
        actor: PAGE_ACTOR,
        at: at.toISOString(),
        note: VIEWED_NOTE,
        verb: 'page_viewed',
      });
    });
  }

  const page = await tenantDb.withTenantDb(req, async (pool) => ({
    referral: await store.findReferral(pool, office, referralId),
    letter: await pageStore.sentLetter(pool, office, referralId),
    files: await pageStore.attachments(pool, office, referralId),
    scheduled: await pageStore.scheduledRecord(pool, office, referralId),
  }));
  const referral = page.referral || live.referral;

  // The live reads: THIS office's Open Dental, read only, each audited first.
  const patNum = Number(referral.od_patient_id);
  const usable = Number.isSafeInteger(patNum) && patNum > 0;
  const contact = usable ? await liveRead(viewer, { live, resourceType: 'tc_referral.page_contact_lookup' }, () => patientContact.patientContactFor(office, patNum)) : { status: 'not_found' };
  const insurance = usable ? await liveRead(viewer, { live, resourceType: 'tc_referral.page_insurance_lookup' }, () => patientInsurance.patientInsuranceFor(office, patNum)) : { status: 'not_found' };

  const { min, max } = linkPages.dateWindow(at);
  // The stored date as every referral read formats it ('YYYY-MM-DD', no zone shift).
  const scheduledDate = store.toReferral(referral).scheduledDate || null;
  return referralPage({
    token,
    csrf: session.csrf,
    office: officeOf(tenantSlug, office),
    letter: page.letter ? filledLetter(page.letter, { contact, insurance }) : null,
    files: page.files.map((f) => ({ attachment_id: String(f.attachment_id), file_name: String(f.file_name), size_bytes: Number(f.size_bytes) })),
    received: ['acknowledged', 'patient_seen', 'closed'].includes(String(referral.status)),
    scheduled: page.scheduled ? { at: String(page.scheduled.at), date: scheduledDate } : null,
    dateMin: min,
    dateMax: max,
    error,
  });
}

/**
 * One live Open Dental read for the page, audited first: no trail, no read
 * (the block then says it is not available). Never throws.
 */
async function liveRead(viewer, { live, resourceType }, read) {
  try {
    await auditHit(viewer, { action: 'READ', resourceType, result: 'SUCCESS', live });
  } catch {
    return { status: 'unaudited' };
  }
  try {
    return await read();
  } catch {
    return { status: 'unreadable' };
  }
}

module.exports = createReferralPageRouter();
module.exports.createReferralPageRouter = createReferralPageRouter;
module.exports.COOKIE_NAME = COOKIE_NAME;
module.exports.COOKIE_PATH = COOKIE_PATH;
module.exports.ANON_ACTOR = ANON_ACTOR;
module.exports.PAGE_ACTOR = PAGE_ACTOR;
module.exports.NOT_AVAILABLE = NOT_AVAILABLE;
module.exports.SECURITY_HEADERS = SECURITY_HEADERS;
module.exports.csrfFor = csrfFor;
module.exports.maskAddress = maskAddress;
module.exports.filledLetter = filledLetter;
module.exports.PER_CLIENT_MAX = PER_CLIENT_MAX;
module.exports.ALL_CLIENTS_MAX = ALL_CLIENTS_MAX;
