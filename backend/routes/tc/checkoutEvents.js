'use strict';

/**
 * GET /api/tc/checkout/events?office=roland[,valley] — CO-9, the live
 * "Checkout changed" stream (server-sent events).
 *
 * WHY. The Checkout watch polls GET /api/tc/checkout/summary every 60 s, and a
 * minimised window's timers are slowed by the browser, so desktop pop-ups
 * arrived 20–60 s late on the 12/03 staging walk. This stream lets the server
 * say "check now" the moment a card or a hygiene message changes; the watch
 * then runs the SAME summary poll at once. The poll stays as the fallback.
 *
 * GATES — the same as /summary, in the same order. server.js: dashboard auth →
 * tenantContext → requireModule('tc'); routes/tc/index.js: tc.full; here: the
 * registry office gate (platform/officeGate.js makeRequireOffices), which takes
 * one office or a comma-joined list so ONE connection per browser tab serves
 * every office in scope. Every key must be the session tenant's own, or the
 * request is refused with the byte-identical INVALID_OFFICE body /summary
 * sends. Nothing is read from the request but `office`; the tenant is the
 * session's (sessionTenantSlug), never a parameter.
 *
 * ON THE WIRE, nothing but:
 *   `: open`                         once, so the response starts at once
 *   `: hb`                           every HEARTBEAT_MS (an SSE comment)
 *   `event: checkout\ndata: <office>` a change in <office>, one of the keys
 *                                    this connection itself asked for
 * No patient, PatNum, card, message, words or user, ever. So there is no PHI
 * disclosure to audit, which is the same call /summary makes for its own reads
 * (it audits only the expiries its sweep writes).
 *
 * LIFETIME. Closed and cleaned up when the browser goes away; closed by the
 * server after MAX_LIFETIME_MS so the browser reconnects and every gate above
 * runs again (a revoked session or entitlement takes effect within that
 * window). At most PER_USER_CAP live streams per signed-in user per tenant;
 * one more is refused 429 CHECKOUT_STREAM_LIMIT and nothing opens.
 *
 * ONE REPLICA ONLY: the fan-out is in this process (services/tc/checkoutSignal.js),
 * correct only while the backend runs with maxReplicas = 1.
 *
 * PROXY. Caddy's reverse_proxy flushes text/event-stream responses
 * immediately, and nothing on the backend compresses; Azure Container Apps
 * ingress closes idle connections at about 240 s, which the heartbeat stays
 * well inside.
 */

const express = require('express');

const { makeRequireOffices } = require('../../platform/officeGate');
const { sessionTenantSlug } = require('../../platform/sessionTenant');
const checkoutSignal = require('../../services/tc/checkoutSignal');

/** An SSE comment this often: well inside the ~240 s idle close of Azure ingress. */
const HEARTBEAT_MS = 25 * 1000;
/** The server closes a stream after this long; the browser reconnects through every gate. */
const MAX_LIFETIME_MS = 10 * 60 * 1000;
/** Live streams per signed-in user (per tenant): a few tabs, never a runaway loop. */
const PER_USER_CAP = 5;

/** Overridable in tests only. */
const limits = { heartbeatMs: HEARTBEAT_MS, maxLifetimeMs: MAX_LIFETIME_MS, perUserCap: PER_USER_CAP };
function setLimitsForTests(next) {
  Object.assign(limits, { heartbeatMs: HEARTBEAT_MS, maxLifetimeMs: MAX_LIFETIME_MS, perUserCap: PER_USER_CAP }, next || {});
}

/** `${tenant}\0${email}` → live stream count */
/** @type {Map<string, number>} */
const perUser = new Map();
/** Every live stream's closer, so tests (and shutdown) can end them all. */
/** @type {Set<() => void>} */
const live = new Set();

const router = express.Router();
router.use(makeRequireOffices('tcOffices'));

router.get('/', (req, res) => {
  const tenant = sessionTenantSlug(req);
  const email = req.user && typeof req.user.email === 'string' ? req.user.email.trim().toLowerCase() : '';
  /** @type {readonly string[]} */
  const offices = /** @type {{ tcOffices: readonly string[] }} */ (/** @type {unknown} */ (req)).tcOffices;
  if (!tenant || !email) {
    // Unreachable under tenantContext (it fails closed first); refuse rather than guess.
    return res.status(403).json({ success: false, error: 'No tenant for this session', code: 'TENANT_REQUIRED' });
  }
  const userKey = `${tenant}\u0000${email}`;
  const open = perUser.get(userKey) || 0;
  if (open >= limits.perUserCap) {
    return res.status(429).json({
      success: false,
      error: `At most ${limits.perUserCap} live Checkout connections per person. Close a CareIN tab, or keep using it: alerts still arrive within a minute.`,
      code: 'CHECKOUT_STREAM_LIMIT',
    });
  }
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  let closed = false;
  /** @type {Array<() => void>} */
  const unsubscribes = [];
  /** @type {ReturnType<typeof setInterval> | null} */
  let heartbeat = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let lifetime = null;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    if (lifetime) clearTimeout(lifetime);
    for (const u of unsubscribes) u();
    const n = (perUser.get(userKey) || 1) - 1;
    if (n <= 0) perUser.delete(userKey);
    else perUser.set(userKey, n);
    live.delete(close);
  };
  const close = () => {
    cleanup();
    try {
      res.end();
    } catch {
      // Already gone.
    }
  };
  /** @param {string} chunk */
  const write = (chunk) => {
    if (closed) return;
    try {
      res.write(chunk);
    } catch {
      close();
    }
  };

  // Counted only once the response is committed, so nothing above can leak a slot.
  perUser.set(userKey, open + 1);
  live.add(close);
  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);

  for (const office of offices) {
    unsubscribes.push(checkoutSignal.subscribe(tenant, office, () => write(`event: checkout\ndata: ${office}\n\n`)));
  }
  heartbeat = setInterval(() => write(': hb\n\n'), limits.heartbeatMs);
  lifetime = setTimeout(close, limits.maxLifetimeMs);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();
  if (typeof lifetime.unref === 'function') lifetime.unref();
  write(': open\n\n');
  return undefined;
});

/** Live streams for this signed-in user. For tests. */
function liveCountForUser(tenant, email) {
  return perUser.get(`${tenant}\u0000${String(email).trim().toLowerCase()}`) || 0;
}

/** End every live stream (tests; never needed in normal running). */
function closeAllForTests() {
  for (const c of [...live]) c();
}

module.exports = router;
module.exports.HEARTBEAT_MS = HEARTBEAT_MS;
module.exports.MAX_LIFETIME_MS = MAX_LIFETIME_MS;
module.exports.PER_USER_CAP = PER_USER_CAP;
module.exports.setLimitsForTests = setLimitsForTests;
module.exports.liveCountForUser = liveCountForUser;
module.exports.closeAllForTests = closeAllForTests;
