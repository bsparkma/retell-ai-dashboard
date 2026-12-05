'use strict';

/**
 * (SA-1) SHARED SECURE ACCESS for public, tokenized pages — one engine, many
 * subjects.
 *
 * The secure referral page (SP-1a) proved a pattern: an emailed link carries
 * a token (only its hash stored); opening it asks for a short-lived code sent
 * to the address the link was sent to (scrypt-hashed, attempt-limited); the
 * right code makes an opaque session cookie (hash stored); every state change
 * carries a CSRF value derived from the session secret; every response carries
 * strict headers; everything is rate limited and audited before anything is
 * served. This module is those mechanics, lifted out of
 * routes/referralPageWebhooks.js WITHOUT A BEHAVIOUR CHANGE, so the next
 * subject (a patient's treatment-plan page) plugs in an adapter instead of
 * copying them.
 *
 * WHAT STAYS WITH THE SUBJECT (the adapter and its router): what the subject
 * is and how it is loaded, which tables hold its tokens / codes / sessions
 * (its own SQL), the cookie's name and path, the CSRF label, the audit actor
 * and resource types, the pages, the emails, the actions, and the office
 * switch that keeps it dark. Nothing here renders HTML or sends email.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE ADAPTER CONTRACT (see docs/reports/refactor-shared-secure-access.md)
 * ═════════════════════════════════════════════════════════════════════════════
 *   linkKind        the control-plane public_link_index kind the token must be
 *                   registered under (no legacy fallback, ever)
 *   anonActor       who an unverified hit is audited as (not a person)
 *   logTag          the log prefix, e.g. '[referral-page]'
 *   cookie          { name, path } — a name no app cookie uses, a path that
 *                   scopes it to this subject's router
 *   csrfLabel       the fixed label the CSRF value is derived under
 *   policy          { codeTtlMs, codeResendMs, codesPerHour, wrongTriesMax,
 *                     killsToLock, killWindowMs, lockMs, sessionTtlMs,
 *                     sessionTtlTrustedMs } — wrongTriesMax MUST equal
 *                   store.wrongTriesMax (refused at construction otherwise)
 *   store           the subject's own SQL (tokens / codes / sessions):
 *                     findToken(q, hash), lockToken(q, { hash, until }),
 *                     listCodes(q, hash), insertCode(q, row), deleteCode(q, id),
 *                     claimTry(q, { codeId, at }) → attempt | null,
 *                     killCode(q, { codeId, at }), useCode(q, { codeId, at }),
 *                     insertSession(q, row), findSession(q, id),
 *                     deleteSession(q, id)
 *                   and DECLARES store.wrongTriesMax: the bound its own
 *                   claimTry statement enforces (an integer)
 *                   Token rows carry expires_at and locked_until; code rows
 *                   code_id, salt, code_hash, created_at, expires_at,
 *                   killed_at, used_at; session rows session_id, salt,
 *                   secret_hash, expires_at.
 *   loadSubject     async (pool, tokenRow) → the subject, or null (gone)
 *   isEnabled       async (req, tokenRow) → true only when the subject's
 *                   switch is ON; a throw reads as OFF
 *   sessionOpensToken (tokenRow, sessionRow) → may this session open this
 *                   token; ONLY a synchronous boolean `true` opens it (a
 *                   Promise, an object or any other truthy value does not)
 *   codeFields      (live) → the subject's extra insertCode fields (a plain
 *                   object; naming a key the engine sets THROWS — fail closed)
 *   sessionFields   (live) → the subject's extra insertSession fields (same rule)
 *   auditTarget     (tokenRow) → { resourceId, office } for audit rows
 *   withTx          (req, fn(client)) → a transaction on the request's tenant
 *   liveLocal       the res.locals flag that hands a live hit back to the
 *                   all-clients ceiling
 *
 * PHI: no log line carries a token, a code, a secret or an address.
 */

const { randomUUID } = require('node:crypto');
const rateLimit = require('express-rate-limit');

const publicLinkIndex = require('../../platform/publicLinkIndex');
const tenantDb = require('../../platform/tenantDb');
const { audit } = require('../../platform/audit');
const { normalizeIp } = require('../../middleware/rateLimit');
const p = require('./primitives');

const REQUIRED_ADAPTER_KEYS = Object.freeze([
  'linkKind',
  'anonActor',
  'logTag',
  'cookie',
  'csrfLabel',
  'policy',
  'store',
  'loadSubject',
  'isEnabled',
  'sessionOpensToken',
  'codeFields',
  'sessionFields',
  'auditTarget',
  'withTx',
  'liveLocal',
]);
const REQUIRED_POLICY_KEYS = Object.freeze([
  'codeTtlMs',
  'codeResendMs',
  'codesPerHour',
  'wrongTriesMax',
  'killsToLock',
  'killWindowMs',
  'lockMs',
  'sessionTtlMs',
  'sessionTtlTrustedMs',
]);
/** Adapter keys that must be functions — checked at construction (boot), never first at a request. */
const FUNCTION_ADAPTER_KEYS = Object.freeze([
  'loadSubject',
  'isEnabled',
  'sessionOpensToken',
  'codeFields',
  'sessionFields',
  'auditTarget',
  'withTx',
]);
/** Adapter keys that must be non-empty strings. */
const STRING_ADAPTER_KEYS = Object.freeze(['linkKind', 'anonActor', 'logTag', 'csrfLabel', 'liveLocal']);
/** The insertCode fields the ENGINE sets; an adapter's codeFields may not name them. */
const RESERVED_CODE_FIELDS = Object.freeze(['codeId', 'tokenHash', 'salt', 'codeHash', 'at', 'expiresAt']);
/** The insertSession fields the ENGINE sets; an adapter's sessionFields may not name them. */
const RESERVED_SESSION_FIELDS = Object.freeze(['sessionId', 'salt', 'secretHash', 'trusted', 'at', 'expiresAt']);

const REQUIRED_STORE_KEYS = Object.freeze([
  'findToken',
  'lockToken',
  'listCodes',
  'insertCode',
  'deleteCode',
  'claimTry',
  'killCode',
  'useCode',
  'insertSession',
  'findSession',
  'deleteSession',
]);

const HOUR = 60 * 60 * 1000;

/** Refuse a half-built adapter at boot rather than at the first request. */
function assertAdapter(a) {
  if (!a || typeof a !== 'object') throw new TypeError('secureAccess: an adapter object is required');
  for (const k of REQUIRED_ADAPTER_KEYS) if (a[k] == null) throw new TypeError(`secureAccess: adapter.${k} is required`);
  for (const k of REQUIRED_POLICY_KEYS) {
    if (!Number.isFinite(a.policy[k]) || a.policy[k] <= 0) throw new TypeError(`secureAccess: adapter.policy.${k} must be a positive number`);
  }
  for (const k of FUNCTION_ADAPTER_KEYS) if (typeof a[k] !== 'function') throw new TypeError(`secureAccess: adapter.${k} must be a function`);
  for (const k of STRING_ADAPTER_KEYS) if (typeof a[k] !== 'string' || !a[k]) throw new TypeError(`secureAccess: adapter.${k} must be a non-empty string`);
  for (const k of REQUIRED_STORE_KEYS) if (typeof a.store[k] !== 'function') throw new TypeError(`secureAccess: adapter.store.${k} must be a function`);
  // The try bound lives in the store's own SQL; the engine's arithmetic must agree with it.
  if (!Number.isInteger(a.policy.wrongTriesMax)) throw new TypeError('secureAccess: adapter.policy.wrongTriesMax must be an integer');
  if (a.store.wrongTriesMax !== a.policy.wrongTriesMax) {
    throw new TypeError(
      `secureAccess: adapter.store.wrongTriesMax (${String(a.store.wrongTriesMax)}) must equal adapter.policy.wrongTriesMax (${a.policy.wrongTriesMax}) — the bound the store's claimTry enforces`
    );
  }
  if (typeof a.cookie.name !== 'string' || !a.cookie.name || typeof a.cookie.path !== 'string' || !a.cookie.path.startsWith('/')) {
    throw new TypeError('secureAccess: adapter.cookie needs a name and an absolute path');
  }
}

/**
 * An adapter's extra insert fields: a plain object naming none of the keys
 * the engine sets. Anything else THROWS — the caller fails closed (503) and
 * nothing is written. @param {string} which @param {unknown} fields @param {readonly string[]} reserved
 */
function extraFields(which, fields, reserved) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) || typeof fields.then === 'function') {
    throw new TypeError(`secureAccess: adapter.${which} must return a plain object`);
  }
  const clash = Object.keys(fields).filter((k) => reserved.includes(k));
  if (clash.length) throw new TypeError(`secureAccess: adapter.${which} may not set engine field(s): ${clash.join(', ')}`);
  return fields;
}

/**
 * Build the access engine for one subject.
 * @param {object} adapter see the header
 */
function createSecureAccess(adapter) {
  assertAdapter(adapter);
  const { store, policy, cookie, logTag } = adapter;

  /** Attach the token's tenant from the index ('attached' | 'neutral' | 'unavailable'). */
  function attachTenant(req, token) {
    return publicLinkIndex.attachLinkTenant(req, {
      token,
      kind: adapter.linkKind,
      actor: adapter.anonActor,
      logTag,
      legacyFallback: false,
    });
  }

  /**
   * Resolve a presented token to its live row and subject.
   *   { state: 'neutral', tenant: false }   no tenant (malformed, unknown to the
   *                                          index, expired there, refused tenant)
   *   { state: 'neutral', tenant: true }    the tenant is attached; the token is
   *                                          not live in it (expired, locked, its
   *                                          subject gone, its switch OFF)
   *   { state: 'unavailable' }               the control plane could not be reached
   *   { state: 'live', live: { hash, row, subject } }
   * A tenant database failure THROWS: the caller answers 503.
   * @param {import('express').Request} req @param {string} token @param {Date} at
   */
  async function resolve(req, token, at) {
    if (!p.TOKEN_RE.test(token)) return { state: 'neutral', tenant: false };
    const t = await attachTenant(req, token);
    if (t === 'unavailable') return { state: 'unavailable' };
    if (t !== 'attached') return { state: 'neutral', tenant: false };
    const hash = p.hashToken(token);
    const live = await tenantDb.withTenantDb(req, async (pool) => {
      const row = await store.findToken(pool, hash);
      if (!row || !(p.msOf(row.expires_at) > at.getTime())) return null;
      if (row.locked_until != null && p.msOf(row.locked_until) > at.getTime()) return null;
      const subject = await adapter.loadSubject(pool, row);
      if (!subject) return null;
      return { hash, row, subject };
    });
    if (!live) return { state: 'neutral', tenant: true };
    // Dark: with the subject's switch OFF every token answers neutral.
    let on = false;
    try {
      on = (await adapter.isEnabled(req, live.row)) === true;
    } catch {
      on = false;
    }
    if (!on) return { state: 'neutral', tenant: true };
    return { state: 'live', live };
  }

  /** The CSRF value for a session secret. @param {string} secret */
  function csrfFor(secret) {
    return p.csrfFor(adapter.csrfLabel, secret);
  }

  /**
   * The verified session this request carries FOR THIS TOKEN, or null:
   * present, unexpired, its secret matching, and opening the token.
   */
  async function sessionFor(req, live, at) {
    const c = p.readSessionCookie(req, cookie.name);
    if (!c) return null;
    const s = await tenantDb.withTenantDb(req, (pool) => store.findSession(pool, c.id));
    if (!s || !(p.msOf(s.expires_at) > at.getTime())) return null;
    if (!p.constantTimeEqualHex(p.sessionSecretHash(s.salt, c.secret), s.secret_hash)) return null;
    // Only a synchronous boolean true opens a token: a Promise or an object is truthy, never consent.
    if (adapter.sessionOpensToken(live.row, s) !== true) return null;
    return { row: s, secret: c.secret, csrf: csrfFor(c.secret) };
  }

  /** Does the presented CSRF value match the session's? (Never throws — see primitives.csrfMatches.) */
  function csrfMatches(presented, session) {
    return p.csrfMatches(presented, session.csrf);
  }

  /** The same request, audited as `email` (no case change). */
  function withActor(req, email) {
    return Object.create(req, { user: { value: { email }, enumerable: true } });
  }

  /** One audit row for a hit. Throws AuditError on a failed write. */
  function auditHit(req, { action, resourceType, result, live = null, priorState = undefined }) {
    const target = live ? adapter.auditTarget(live.row) : null;
    return audit(req, {
      action,
      resourceType,
      resourceId: target ? target.resourceId : null,
      result,
      office: target ? target.office : null,
      endpoint: req.baseUrl + req.path,
      ...(priorState ? { priorState } : {}),
    });
  }

  /**
   * May a code be issued for this token now? null, or the refusal:
   * 'resend' (one a minute) or 'hourly' (codesPerHour an hour).
   */
  async function codeRequestRefusal(req, live, at) {
    const codes = await tenantDb.withTenantDb(req, (pool) => store.listCodes(pool, live.hash));
    if (p.issuedSince(codes, at.getTime() - policy.codeResendMs) >= 1) return 'resend';
    if (p.issuedSince(codes, at.getTime() - HOUR) >= policy.codesPerHour) return 'hourly';
    return null;
  }

  /**
   * Make and store a code (its salted hash only) BEFORE its email can leave.
   * Returns the clear code (for the email only) and its id.
   */
  async function issueCode(req, live, at) {
    const code = p.newCode();
    const salt = p.newSalt();
    const codeId = randomUUID();
    // Checked BEFORE the database is touched; the engine's own keys are spread last as well.
    const fields = extraFields('codeFields', adapter.codeFields(live), RESERVED_CODE_FIELDS);
    await tenantDb.withTenantDb(req, async (pool) =>
      store.insertCode(pool, {
        ...fields,
        codeId,
        tokenHash: live.hash,
        salt,
        codeHash: await p.hashCode(code, salt),
        at: at.toISOString(),
        expiresAt: new Date(at.getTime() + policy.codeTtlMs).toISOString(),
      })
    );
    return { code, codeId };
  }

  /** Remove a code whose email was not accepted (it was never delivered). Never throws. */
  async function discardCode(req, codeId) {
    await tenantDb.withTenantDb(req, (pool) => store.deleteCode(pool, codeId)).catch(() => {});
  }

  /**
   * Check an entered code (already shape-checked by the caller) and, when it
   * is right, use it and make a session in ONE transaction with `onVerified`
   * (the caller's audit row): a failed audit leaves the code unused and no
   * session behind.
   *
   * A try is CLAIMED (one conditional UPDATE) BEFORE the code is compared, so
   * parallel guesses cannot exceed wrongTriesMax per code. The last wrong try
   * kills the code; killsToLock kills inside killWindowMs lock the token for
   * lockMs.
   *
   * @returns {Promise<
   *   { outcome: 'gone' } |
   *   { outcome: 'wrong', attempts: number, killed: boolean, locked: boolean } |
   *   { outcome: 'verified', cookieValue: string, ttlMs: number, sessionId: string }>}
   */
  async function verifyCode(req, { live, at, entered, trusted, onVerified }) {
    const codes = await tenantDb.withTenantDb(req, (pool) => store.listCodes(pool, live.hash));
    const current = p.liveCode(codes, at);
    if (!current) return { outcome: 'gone' };
    const attempts = await tenantDb.withTenantDb(req, (pool) => store.claimTry(pool, { codeId: current.code_id, at: at.toISOString() }));
    if (attempts == null) return { outcome: 'gone' };
    const right = p.constantTimeEqualHex(await p.hashCode(entered, String(current.salt)), String(current.code_hash));

    if (!right) {
      const killed = attempts >= policy.wrongTriesMax;
      let locked = false;
      if (killed) {
        await tenantDb.withTenantDb(req, async (pool) => {
          await store.killCode(pool, { codeId: current.code_id, at: at.toISOString() });
          const after = await store.listCodes(pool, live.hash);
          if (p.killedSince(after, at.getTime() - policy.killWindowMs) >= policy.killsToLock) {
            await store.lockToken(pool, { hash: live.hash, until: new Date(at.getTime() + policy.lockMs).toISOString() });
            locked = true;
          }
        });
      }
      return { outcome: 'wrong', attempts, killed, locked };
    }

    const sessionId = randomUUID();
    const secret = p.newSessionSecret();
    const salt = p.newSalt();
    const ttlMs = trusted ? policy.sessionTtlTrustedMs : policy.sessionTtlMs;
    // Checked BEFORE the transaction: a bad adapter cannot consume the code.
    const fields = extraFields('sessionFields', adapter.sessionFields(live), RESERVED_SESSION_FIELDS);
    const made = await adapter.withTx(req, async (client) => {
      const used = await store.useCode(client, { codeId: current.code_id, at: at.toISOString() });
      if (!used) return false;
      await store.insertSession(client, {
        ...fields,
        sessionId,
        salt,
        secretHash: p.sessionSecretHash(salt, secret),
        trusted,
        at: at.toISOString(),
        expiresAt: new Date(at.getTime() + ttlMs).toISOString(),
      });
      await onVerified(client);
      return true;
    });
    if (!made) return { outcome: 'gone' };
    return { outcome: 'verified', cookieValue: p.sessionCookieValue(sessionId, secret), ttlMs, sessionId };
  }

  /** Forget one session (sign-out). */
  async function revokeSession(req, session) {
    await tenantDb.withTenantDb(req, (pool) => store.deleteSession(pool, String(session.row.session_id)));
  }

  /** Set the session cookie. @param {import('express').Response} res @param {string} value @param {number} maxAgeMs */
  function setCookie(res, value, maxAgeMs) {
    p.setSessionCookie(res, cookie, value, maxAgeMs);
  }

  /** Clear the session cookie. @param {import('express').Response} res */
  function clearCookie(res) {
    p.clearSessionCookie(res, cookie);
  }

  /** Hand this hit back to the all-clients ceiling (a live page, not a miss). @param {import('express').Response} res */
  function markLive(res) {
    res.locals[adapter.liveLocal] = true;
  }

  /**
   * The two rate limiters every secure page mounts: per client (IPv6 by its
   * normalized key) and for all clients together, the latter counting misses
   * only (a hit marked live is handed back). `onLimited(scope)` builds the
   * 429 handler. The FIRST throttled hit per window whose token names a
   * tenant is audited as `throttledResourceType`.
   * @param {{ windowMs: number, perClientMax: number, allClientsMax: number, throttledResourceType: string,
   *   tokenOf: (req: import('express').Request) => string,
   *   respond: (res: import('express').Response, windowMs: number) => void }} opts
   */
  function rateLimiters({ windowMs, perClientMax, allClientsMax, throttledResourceType, tokenOf, respond }) {
    const throttled = (scope) => async (req, res, _next, options) => {
      const info = req.rateLimit;
      if (info && info.used === info.limit + 1) {
        try {
          const token = tokenOf(req);
          if (p.TOKEN_RE.test(token) && (await attachTenant(req, token)) === 'attached') {
            await audit(req, {
              action: 'READ',
              resourceType: throttledResourceType,
              resourceId: null,
              result: 'UNAUTHORIZED',
              office: null,
              endpoint: req.baseUrl + req.path,
            });
          }
        } catch (err) {
          console.error(`${logTag} could not audit a throttled client:`, err && err.message ? err.message : err);
        }
        console.warn(`${logTag} THROTTLED (${scope})`);
      }
      res.set('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      respond(res, options.windowMs);
    };
    return [
      rateLimit({
        windowMs,
        limit: perClientMax,
        keyGenerator: (req) => `ip:${normalizeIp(req.ip)}`,
        standardHeaders: true,
        legacyHeaders: false,
        handler: throttled('client'),
      }),
      rateLimit({
        windowMs,
        limit: allClientsMax,
        keyGenerator: () => 'all',
        standardHeaders: false,
        legacyHeaders: false,
        skipSuccessfulRequests: true,
        requestWasSuccessful: (_req, res) => res.locals[adapter.liveLocal] === true,
        handler: throttled('all'),
      }),
    ];
  }

  return Object.freeze({
    adapter,
    attachTenant,
    resolve,
    sessionFor,
    csrfFor,
    csrfMatches,
    withActor,
    auditHit,
    codeRequestRefusal,
    issueCode,
    discardCode,
    verifyCode,
    revokeSession,
    setCookie,
    clearCookie,
    markLive,
    rateLimiters,
  });
}

module.exports = {
  createSecureAccess,
  REQUIRED_ADAPTER_KEYS,
  REQUIRED_POLICY_KEYS,
  REQUIRED_STORE_KEYS,
  FUNCTION_ADAPTER_KEYS,
  STRING_ADAPTER_KEYS,
  RESERVED_CODE_FIELDS,
  RESERVED_SESSION_FIELDS,
  primitives: p,
};
