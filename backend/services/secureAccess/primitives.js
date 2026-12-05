'use strict';

/**
 * (SA-1) The subject-agnostic PRIMITIVES of a secure external page: the
 * crypto, the shapes, the cookie, the CSRF value, the headers and the pure
 * code-list arithmetic. Extracted byte for byte from the secure referral page
 * (routes/referralPageWebhooks.js, routes/tc/referralPageStore.js, SP-1a), so
 * a second subject — a patient's treatment-plan page — uses the same
 * mechanics instead of a copy of them.
 *
 * Nothing here knows what a subject is, which table holds it, which tenant or
 * office it belongs to, or what a page says. No I/O, no logging, no request
 * state: every function is pure or reads only `node:crypto`.
 *
 *   LINK TOKEN    32 crypto-random bytes, base64url (43 chars). Only SHA-256
 *                 hex of it is ever stored or looked up.
 *   CODE          6 decimal digits, crypto-random, stored as scrypt(code,
 *                 per-row 16-byte hex salt, 32 bytes) hex.
 *   SESSION       an opaque cookie `<uuid>.<32-byte base64url secret>`; only
 *                 SHA-256(salt ‖ secret) hex is stored.
 *   CSRF          SHA-256(`<label>:<secret>`) base64url — derived from the
 *                 browser's own session secret, never stored, no signing key.
 *   HEADERS       no-store, no-referrer, noindex, nosniff, DENY framing and a
 *                 default-src 'none' CSP.
 *
 * PHI: none. Never log a token, a code, a secret or a cookie.
 */

const crypto = require('node:crypto');

/** A presented link token: 43 base64url characters (32 bytes). */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
/** An entered code: exactly six digits (whitespace is removed by the caller first). */
const CODE_RE = /^\d{6}$/;
/** A session cookie VALUE: a lower-case UUID, a dot, a 43-char base64url secret. */
const SESSION_COOKIE_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

// ── hashing ─────────────────────────────────────────────────────────────────

/** SHA-256 hex of a UTF-8 string. @param {string} s */
function sha256hex(s) {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

/** A fresh link token: 32 crypto-random bytes, base64url. Only its hash is ever stored. */
function mintToken() {
  return crypto.randomBytes(32).toString('base64url');
}

/** SHA-256 hex of a link token — how a token is looked up. @param {string} token */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

/** Is this a token-shaped string? Says nothing about whether it is live. @param {unknown} token */
function isTokenShape(token) {
  return typeof token === 'string' && TOKEN_RE.test(token);
}

/** A fresh 6-digit code, crypto-random, zero-padded. */
function newCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

/** A fresh per-row salt: 16 random bytes as hex. */
function newSalt() {
  return crypto.randomBytes(16).toString('hex');
}

/** scrypt(code, salt) as hex (32-byte key). @param {string} code @param {string} salt @returns {Promise<string>} */
function hashCode(code, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(code, salt, 32, (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
  });
}

/** A fresh session secret: 32 random bytes, base64url. Goes into the cookie only. */
function newSessionSecret() {
  return crypto.randomBytes(32).toString('base64url');
}

/** What is stored for a session secret: SHA-256(salt ‖ secret) hex. */
function sessionSecretHash(salt, secret) {
  return sha256hex(`${salt}${secret}`);
}

// ── constant-time comparisons ───────────────────────────────────────────────

/** Constant-time compare of two hex strings of the same expected length. Empty never matches. */
function constantTimeEqualHex(a, b) {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

// ── CSRF ────────────────────────────────────────────────────────────────────

/**
 * A session's CSRF value: derived from its secret under a fixed per-subject
 * label, never stored. @param {string} label @param {string} secret
 */
function csrfFor(label, secret) {
  return crypto.createHash('sha256').update(`${label}:${secret}`, 'utf8').digest('base64url');
}

/**
 * Does a presented CSRF value match the session's? Missing, or a different
 * length in BYTES, is false; equal byte lengths are compared in constant
 * time. The comparison is over Buffers, so a value of the right CHARACTER
 * length but a different BYTE length (a non-ASCII character) is a plain
 * mismatch — it used to make timingSafeEqual throw, which callers' catch-alls
 * answered with 503 instead of their normal CSRF refusal (403). A string
 * presented value never makes it throw.
 * @param {string} presented @param {string} expected
 */
function csrfMatches(presented, expected) {
  if (typeof presented !== 'string' || !presented) return false;
  const x = Buffer.from(presented, 'utf8');
  const y = Buffer.from(expected, 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ── the session cookie ──────────────────────────────────────────────────────

/**
 * The session cookie named `name` from the request, or null. The FIRST cookie
 * of that name decides; a value not shaped `<uuid>.<secret>` is null. Never
 * logged. @param {import('express').Request} req @param {string} name
 * @returns {{ id: string, secret: string } | null}
 */
function readSessionCookie(req, name) {
  const header = req.headers && typeof req.headers.cookie === 'string' ? req.headers.cookie : '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() !== name) continue;
    const m = SESSION_COOKIE_RE.exec(part.slice(i + 1).trim());
    return m ? { id: m[1].toLowerCase(), secret: m[2] } : null;
  }
  return null;
}

/** The cookie value a session is handed back as. @param {string} sessionId @param {string} secret */
function sessionCookieValue(sessionId, secret) {
  return `${sessionId}.${secret}`;
}

/**
 * Set the session cookie: HttpOnly, Secure, SameSite=Lax, scoped to `path`.
 * @param {import('express').Response} res @param {{ name: string, path: string }} cookie
 * @param {string} value @param {number} maxAgeMs
 */
function setSessionCookie(res, { name, path }, value, maxAgeMs) {
  res.append('Set-Cookie', `${name}=${value}; Path=${path}; Max-Age=${Math.floor(maxAgeMs / 1000)}; HttpOnly; Secure; SameSite=Lax`);
}

/** Clear the session cookie (same attributes, Max-Age=0). @param {import('express').Response} res @param {{ name: string, path: string }} cookie */
function clearSessionCookie(res, { name, path }) {
  res.append('Set-Cookie', `${name}=; Path=${path}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
}

// ── headers ─────────────────────────────────────────────────────────────────

/**
 * The strict CSP, as ordered directives. A subject may ADD a source (for
 * example img-src for its own image route) by passing overrides to buildCsp;
 * the defaults are what the secure referral page sends.
 */
const STRICT_CSP_DIRECTIVES = Object.freeze([
  ['default-src', "'none'"],
  ['style-src', "'unsafe-inline'"],
  ['img-src', "'self'"],
  ['form-action', "'self'"],
  ['frame-ancestors', "'none'"],
]);

/**
 * The directive names an override may use. Valueless directives
 * (upgrade-insecure-requests, block-all-mixed-content) are deliberately absent.
 */
const CSP_DIRECTIVE_NAMES = Object.freeze([
  'default-src',
  'script-src',
  'script-src-elem',
  'script-src-attr',
  'style-src',
  'style-src-elem',
  'style-src-attr',
  'img-src',
  'font-src',
  'connect-src',
  'media-src',
  'object-src',
  'frame-src',
  'child-src',
  'worker-src',
  'manifest-src',
  'form-action',
  'frame-ancestors',
  'base-uri',
  'sandbox',
  'report-to',
  'report-uri',
]);

/**
 * The CSP header value. Throws on an unknown directive name, or a value that
 * is not a non-empty string or contains ';' or a line break (a header
 * injection or a smuggled directive).
 * @param {Record<string, string>} [overrides] directive → value (replaces, keeps order; new ones appended)
 */
function buildCsp(overrides = {}) {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw new TypeError('buildCsp: overrides must be an object');
  for (const [k, v] of Object.entries(overrides)) {
    if (!CSP_DIRECTIVE_NAMES.includes(k)) throw new TypeError(`buildCsp: unknown directive ${JSON.stringify(k)}`);
    if (typeof v !== 'string' || !v.trim() || /[;\r\n]/.test(v)) throw new TypeError(`buildCsp: invalid value for ${k}`);
  }
  const seen = new Set();
  const parts = STRICT_CSP_DIRECTIVES.map(([k, v]) => {
    seen.add(k);
    return `${k} ${Object.prototype.hasOwnProperty.call(overrides, k) ? overrides[k] : v}`;
  });
  for (const [k, v] of Object.entries(overrides)) if (!seen.has(k)) parts.push(`${k} ${v}`);
  return parts.join('; ');
}

/**
 * The security headers for every response of a secure page (pages, redirects,
 * files, 429s). Frozen; header order as SP-1a sent it.
 * @param {{ csp?: Record<string, string> }} [opts]
 */
function buildSecurityHeaders({ csp = {} } = {}) {
  return Object.freeze({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': buildCsp(csp),
  });
}

// ── time and code-list arithmetic (pure) ────────────────────────────────────

/** An instant as epoch ms (a Date from pg, an ISO string from the in-memory store), or NaN. @param {unknown} v */
function msOf(v) {
  if (v == null) return Number.NaN;
  return v instanceof Date ? v.getTime() : Date.parse(String(v));
}

/** The newest code that can still be entered at `now`, or null. Rows carry used_at, killed_at, expires_at. */
function liveCode(codes, now) {
  for (let i = codes.length - 1; i >= 0; i -= 1) {
    const c = codes[i];
    if (c.used_at == null && c.killed_at == null && msOf(c.expires_at) > now.getTime()) return c;
  }
  return null;
}

/** How many codes were issued since `sinceMs` (epoch ms). Rows carry created_at. */
function issuedSince(codes, sinceMs) {
  return codes.filter((c) => msOf(c.created_at) > sinceMs).length;
}

/** How many codes were killed (too many wrong tries) since `sinceMs`. Rows carry killed_at. */
function killedSince(codes, sinceMs) {
  return codes.filter((c) => c.killed_at != null && msOf(c.killed_at) > sinceMs).length;
}

/**
 * An in-process sliding-window counter: true when `key` already used `max`
 * hits inside `windowMs` (and this hit is then NOT recorded), else the hit is
 * recorded. Lost on a restart, like the express-rate-limit buckets.
 * @param {number} windowMs @param {number} max
 * @returns {(key: string, now: number) => boolean}
 */
function slidingCounter(windowMs, max) {
  const hits = new Map();
  return (key, now) => {
    const live = (hits.get(key) || []).filter((t) => t > now - windowMs);
    if (live.length >= max) {
      hits.set(key, live);
      return true;
    }
    live.push(now);
    hits.set(key, live);
    if (hits.size > 5000) {
      for (const [k, list] of hits) if (!list.some((t) => t > now - windowMs)) hits.delete(k);
    }
    return false;
  };
}

module.exports = {
  TOKEN_RE,
  CODE_RE,
  SESSION_COOKIE_RE,
  sha256hex,
  mintToken,
  hashToken,
  isTokenShape,
  newCode,
  newSalt,
  hashCode,
  newSessionSecret,
  sessionSecretHash,
  constantTimeEqualHex,
  csrfFor,
  csrfMatches,
  readSessionCookie,
  sessionCookieValue,
  setSessionCookie,
  clearSessionCookie,
  STRICT_CSP_DIRECTIVES,
  CSP_DIRECTIVE_NAMES,
  buildCsp,
  buildSecurityHeaders,
  msOf,
  liveCode,
  issuedSince,
  killedSince,
  slidingCounter,
};
