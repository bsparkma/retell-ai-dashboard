'use strict';

/**
 * CO-9 — "something changed on Checkout", told to the open CareIN windows.
 *
 * The Checkout watch (new-dashboard/.../useCheckoutWatch.ts) polls
 * GET /api/tc/checkout/summary every 60 s. This module lets the server nudge
 * it at once instead: a route that just COMMITTED a change calls
 * signal(tenant, office), and every live stream subscribed to exactly that
 * (tenant, office) pair is told "check now". The watch then runs its ordinary
 * summary poll; the poll is still the only thing that reads, and it stays as
 * the fallback. Losing a signal costs latency, never an alert.
 *
 * THE SIGNAL CARRIES NOTHING. No patient, PatNum, card id, message id, words
 * or user: the subscriber is handed no argument at all. What it writes is its
 * own business (routes/tc/checkoutEvents.js writes the office key its own
 * connection asked for, and nothing else).
 *
 * ONE REPLICA ONLY. Fan-out is an in-memory Map in this process. That is
 * correct ONLY because the backend runs with maxReplicas = 1: a signal raised
 * in one replica would never reach a stream held by another. If the backend is
 * ever scaled out, this must move to a shared broker first (or every second
 * alert silently falls back to the 60 s poll). No Redis, no broker, no env
 * var, by design, for as long as that is true.
 *
 * ISOLATION. The key is (tenant slug, office key), both server-derived: the
 * tenant from the session (platform/sessionTenant.js) or the sweep's own
 * tenant, the office from the registry office gate or the stored row. A signal
 * for one pair never reaches a subscriber of another.
 *
 * COALESCING. A burst (a sweep carding ten patients, two messages a second
 * apart) becomes at most ONE delivery per (tenant, office) per second: the
 * first goes out at once, later ones inside the window collapse into one
 * trailing delivery at the window's end. Nothing is queued per event.
 *
 * NEVER IN THE WAY. signal() is synchronous, returns nothing, and never
 * throws; a subscriber that throws is dropped from that one delivery and the
 * rest still run. A caller can therefore call it after its commit without a
 * try/catch and without awaiting anything.
 */

/** At most one delivery per (tenant, office) per this many ms. */
const COALESCE_MS = 1000;

/** key → the subscribers' send functions */
/** @type {Map<string, Set<() => void>>} */
const subscribers = new Map();
/** key → when the last delivery went out (ms) */
/** @type {Map<string, number>} */
const lastDelivered = new Map();
/** key → the trailing delivery waiting out the window */
/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const trailing = new Map();

/** A key no tenant/office pair can forge: NUL never appears in either. */
function keyOf(tenant, office) {
  return `${tenant}\u0000${office}`;
}

function valid(v) {
  return typeof v === 'string' && v.length > 0 && !v.includes('\u0000');
}

/**
 * Listen for changes on one office of one tenant.
 * @param {string} tenant   the session tenant's slug
 * @param {string} office   an office key the gate already validated for that tenant
 * @param {() => void} send called with NO arguments on each (coalesced) change
 * @returns {() => void} unsubscribe (idempotent)
 */
function subscribe(tenant, office, send) {
  if (!valid(tenant) || !valid(office) || typeof send !== 'function') {
    throw new TypeError('checkoutSignal.subscribe needs a tenant, an office and a function');
  }
  const key = keyOf(tenant, office);
  let set = subscribers.get(key);
  if (!set) {
    set = new Set();
    subscribers.set(key, set);
  }
  // Each subscription is its own entry, even when the same function subscribes twice.
  const entry = () => send();
  set.add(entry);
  return () => {
    const s = subscribers.get(key);
    if (!s) return;
    s.delete(entry);
    if (s.size === 0) subscribers.delete(key);
  };
}

function deliver(key) {
  lastDelivered.set(key, Date.now());
  const set = subscribers.get(key);
  if (!set) return;
  for (const send of [...set]) {
    try {
      send();
    } catch (err) {
      // Never a request's problem, never another subscriber's. No detail: none is needed.
      console.warn(`[tc/checkout-signal] a subscriber failed (${(err && err.name) || 'error'})`);
    }
  }
}

/**
 * Tell every subscriber of (tenant, office) that Checkout changed. Call it
 * AFTER the transaction that made the change has committed. Never throws.
 * @param {unknown} tenant
 * @param {unknown} office
 */
function signal(tenant, office) {
  try {
    if (!valid(tenant) || !valid(office)) return;
    const key = /** @type {string} */ (keyOf(tenant, office));
    if (trailing.has(key)) return; // already collapsed into the window's trailing delivery
    const since = Date.now() - (lastDelivered.get(key) ?? -Infinity);
    if (since >= COALESCE_MS) {
      deliver(key);
      return;
    }
    const timer = setTimeout(() => {
      trailing.delete(key);
      deliver(key);
    }, COALESCE_MS - since);
    if (typeof timer.unref === 'function') timer.unref();
    trailing.set(key, timer);
  } catch (err) {
    console.warn(`[tc/checkout-signal] signal failed (${(err && err.name) || 'error'})`);
  }
}

/** How many subscribers (tenant, office) has. For tests and the leak check. */
function subscriberCount(tenant, office) {
  const set = subscribers.get(keyOf(tenant, office));
  return set ? set.size : 0;
}

/** Every subscriber across every pair. For tests and the leak check. */
function totalSubscribers() {
  let n = 0;
  for (const set of subscribers.values()) n += set.size;
  return n;
}

function resetForTests() {
  for (const t of trailing.values()) clearTimeout(t);
  trailing.clear();
  lastDelivered.clear();
  subscribers.clear();
}

module.exports = { COALESCE_MS, subscribe, signal, subscriberCount, totalSubscribers, resetForTests };
