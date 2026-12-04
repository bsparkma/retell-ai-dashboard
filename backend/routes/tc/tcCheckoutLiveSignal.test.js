'use strict';

/**
 * CO-9 — GET /api/tc/checkout/events, the live "Checkout changed" stream.
 *
 *   gates      no session, a user with no tenant, a tenant without tc, a role
 *              without tc.full, an unknown office, a list with one bad office:
 *              each refused EXACTLY as GET /summary refuses the same request
 *              (status and bytes), and no stream opens (no subscriber, no
 *              live count)
 *   wire       the raw bytes are `: open`, `: hb` and `event: checkout` /
 *              `data: <office it asked for>` — nothing else, ever
 *   isolation  a stream hears only its own (tenant, office) pairs; one stream
 *              for two offices hears both; another tenant's office never
 *   lifetime   heartbeat at the interval; the server closes at the cap; a
 *              browser that goes away leaves no subscriber behind
 *   cap        PER_USER_CAP streams per person; one more is 429 and opens nothing
 *   safety     a closed connection does not break a signal or other streams
 *
 * No patient data: nothing here names a patient.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const registry = require('../../platform/registry');
const officeRegistry = require('../../platform/officeRegistry');
const userContext = require('../../platform/userContext');
const checkoutSignal = require('../../services/tc/checkoutSignal');
const checkoutEvents = require('./checkoutEvents');
const { bootTcApp } = require('./tcTestUtils');

const EVENTS = (q) => `/api/tc/checkout/events${q}`;
const SUMMARY = (q) => `/api/tc/checkout/summary${q}`;

test.beforeEach(() => {
  checkoutSignal.resetForTests();
  checkoutEvents.setLimitsForTests(null);
});
test.afterEach(() => {
  checkoutEvents.closeAllForTests();
  checkoutEvents.setLimitsForTests(null);
  checkoutSignal.resetForTests();
});

async function boot(t, opts) {
  const app = await bootTcApp(opts);
  t.after(async () => {
    checkoutEvents.closeAllForTests();
    await app.close();
  });
  return app;
}

/** Wait until `pred()` holds, or fail after `ms`. */
async function until(pred, ms = 2000, what = 'condition') {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** Open a stream; collect every byte it sends. */
async function openStream(baseUrl, query) {
  const ctrl = new AbortController();
  const res = await fetch(`${baseUrl}${EVENTS(query)}`, { signal: ctrl.signal });
  const out = { status: res.status, headers: res.headers, text: '', ended: false, body: null };
  if (res.status !== 200) {
    out.body = await res.text();
    out.ended = true;
    return { ...out, close: () => ctrl.abort() };
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const state = out;
  (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        state.text += dec.decode(value, { stream: true });
      }
    } catch {
      // aborted
    }
    state.ended = true;
  })();
  return Object.assign(state, { close: () => ctrl.abort() });
}

function officeRow(officeKey, sortOrder) {
  return {
    office_key: officeKey,
    display_name: officeKey,
    sort_order: sortOrder,
    retell_agent_ids: [],
    mango_dids: [],
    od_customer_key_secret: null,
    od_customer_key_env: null,
    commtype_defnums: {},
    od_enabled: false,
    hyg_od_enabled: false,
    status: 'active',
    updated_at: new Date(0),
    updated_by: null,
  };
}

async function raw(baseUrl, path) {
  const res = await fetch(`${baseUrl}${path}`);
  return { status: res.status, text: await res.text() };
}

// ── gates ────────────────────────────────────────────────────────────────────

/** The stream refuses `query` exactly as /summary refuses it, and opens nothing. */
async function assertRefusedLikeSummary(baseUrl, query, label) {
  const summary = await raw(baseUrl, SUMMARY(query));
  assert.notEqual(summary.status, 200, `${label}: the premise is that /summary refuses (${summary.text})`);
  const stream = await openStream(baseUrl, query);
  assert.equal(stream.status, summary.status, `${label}: same status as /summary`);
  assert.equal(stream.body, summary.text, `${label}: same bytes as /summary`);
  assert.equal(checkoutSignal.totalSubscribers(), 0, `${label}: no subscriber`);
  assert.equal(checkoutEvents.liveCountForUser('carein', 'tc@carein.ai'), 0, `${label}: no live stream`);
}

test('gate: no session is refused like /summary', async (t) => {
  const { baseUrl } = await boot(t, { user: null });
  await assertRefusedLikeSummary(baseUrl, '?office=roland', 'no session');
});

test('gate: a signed-in user with no tenant is refused like /summary', async (t) => {
  const { baseUrl } = await boot(t);
  registry.getUserByEmail = async () => null; // restored by app.close()
  userContext.clearCache();
  await assertRefusedLikeSummary(baseUrl, '?office=roland', 'no tenant');
});

test('gate: a user of ANOTHER tenant asking for this tenant\'s office is refused like /summary', async (t) => {
  // acme is a real tenant with one real office, 'main' (as officeGateWiring seeds it).
  const savedList = registry.listTenantOffices;
  registry.listTenantOffices = async (slug) => {
    if (slug === 'acme') return [officeRow('main', 1)];
    throw new Error(`no registry rows for ${slug}`);
  };
  officeRegistry.resetCacheForTests();
  await officeRegistry.refreshFromDb('acme');
  t.after(() => {
    registry.listTenantOffices = savedList;
    officeRegistry.resetCacheForTests();
  });
  const { baseUrl } = await boot(t);
  registry.getTenantById = async () => ({ tenant_id: 'T1', slug: 'acme', display_name: 'Acme', status: 'active' }); // restored by app.close()
  userContext.clearCache();
  await assertRefusedLikeSummary(baseUrl, '?office=roland', 'another tenant, roland');
  await assertRefusedLikeSummary(baseUrl, '?office=roland,valley', 'another tenant, both carein offices');
  // And its own office does open, keyed by ITS tenant: carein's signal never reaches it.
  const own = await openStream(baseUrl, '?office=main');
  assert.equal(own.status, 200, own.body);
  await until(() => own.text.length > 0, 2000, 'open');
  assert.equal(checkoutSignal.subscriberCount('acme', 'main'), 1);
  assert.equal(checkoutSignal.subscriberCount('carein', 'main'), 0);
  checkoutSignal.signal('carein', 'main');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(own.text, ': open\n\n');
  own.close();
});

test('gate: a tenant without the tc module is refused like /summary', async (t) => {
  const { baseUrl } = await boot(t, { modules: ['voice'] });
  await assertRefusedLikeSummary(baseUrl, '?office=roland', 'no tc module');
});

test('gate: a role without tc.full (hygiene) is refused like /summary', async (t) => {
  const { baseUrl } = await boot(t, { role: 'hygiene' });
  await assertRefusedLikeSummary(baseUrl, '?office=roland', 'hygiene role');
});

test('gate: unknown, missing and not-this-tenant offices are refused like /summary, byte for byte', async (t) => {
  const { baseUrl } = await boot(t);
  for (const q of [
    '',
    '?office=',
    '?office=fortsmith',
    '?office=unknown',
    '?office=Roland',
    '?office=main',
    '?office=roland,fortsmith',
    '?office=roland,',
    '?office=,roland',
    '?office=roland&office=valley',
    '?office=roland,valley,roland',
  ]) {
    await assertRefusedLikeSummary(baseUrl, q, q || '(no office)');
  }
  // The one refusal body every office gate sends.
  const r = await openStream(baseUrl, '?office=fortsmith');
  assert.equal(r.body, '{"success":false,"error":"office query param is required and must be one of: roland, valley","code":"INVALID_OFFICE"}');
});

// ── the wire ─────────────────────────────────────────────────────────────────

test('wire: the raw bytes are the open comment and `event: checkout` / `data: <its own office>`, nothing else', async (t) => {
  const { baseUrl } = await boot(t);
  const s = await openStream(baseUrl, '?office=roland');
  assert.equal(s.status, 200);
  assert.match(s.headers.get('content-type'), /^text\/event-stream/);
  assert.equal(s.headers.get('cache-control'), 'no-cache, no-transform');
  await until(() => s.text === ': open\n\n', 2000, 'the open comment');
  assert.equal(checkoutSignal.subscriberCount('carein', 'roland'), 1);

  checkoutSignal.signal('carein', 'roland');
  await until(() => s.text.length > ': open\n\n'.length, 2000, 'the signal');
  assert.equal(s.text, ': open\n\nevent: checkout\ndata: roland\n\n');
  s.close();
});

test('isolation over HTTP: a roland stream never hears valley or another tenant; one stream for both offices hears each', async (t) => {
  const { baseUrl } = await boot(t);
  const roland = await openStream(baseUrl, '?office=roland');
  const both = await openStream(baseUrl, '?office=roland,valley');
  await until(() => roland.text && both.text, 2000, 'both open');
  assert.equal(checkoutSignal.subscriberCount('carein', 'roland'), 2);
  assert.equal(checkoutSignal.subscriberCount('carein', 'valley'), 1);

  checkoutSignal.signal('carein', 'valley');
  checkoutSignal.signal('acme', 'roland');
  checkoutSignal.signal('acme', 'valley');
  await until(() => both.text.includes('data: valley'), 2000, 'valley on the two-office stream');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(roland.text, ': open\n\n', 'roland heard nothing');
  assert.equal(both.text, ': open\n\nevent: checkout\ndata: valley\n\n');

  checkoutSignal.signal('carein', 'roland');
  await until(() => roland.text.includes('data: roland') && both.text.includes('data: roland'), 2000, 'roland on both');
  assert.equal(roland.text, ': open\n\nevent: checkout\ndata: roland\n\n');
  roland.close();
  both.close();
});

// ── lifetime ─────────────────────────────────────────────────────────────────

test('heartbeat comment at the interval; no data line without a change', async (t) => {
  checkoutEvents.setLimitsForTests({ heartbeatMs: 40 });
  const { baseUrl } = await boot(t);
  const s = await openStream(baseUrl, '?office=roland');
  await until(() => (s.text.match(/: hb\n\n/g) || []).length >= 2, 2000, 'two heartbeats');
  assert.match(s.text, /^: open\n\n(: hb\n\n)+$/);
  s.close();
});

test('the server closes the stream at the lifetime cap, and nothing is left subscribed', async (t) => {
  checkoutEvents.setLimitsForTests({ maxLifetimeMs: 80 });
  const { baseUrl } = await boot(t);
  const s = await openStream(baseUrl, '?office=roland,valley');
  await until(() => s.text.length > 0, 2000, 'open');
  assert.equal(checkoutSignal.totalSubscribers(), 2);
  await until(() => s.ended, 2000, 'the server-side close');
  assert.equal(checkoutSignal.totalSubscribers(), 0);
  assert.equal(checkoutEvents.liveCountForUser('carein', 'tc@carein.ai'), 0);
});

test('the browser going away unsubscribes at once; a signal afterwards reaches nobody and breaks nothing', async (t) => {
  const { baseUrl } = await boot(t);
  const gone = await openStream(baseUrl, '?office=roland');
  const stays = await openStream(baseUrl, '?office=roland');
  await until(() => gone.text && stays.text, 2000, 'open');
  assert.equal(checkoutSignal.subscriberCount('carein', 'roland'), 2);
  gone.close();
  await until(() => checkoutSignal.subscriberCount('carein', 'roland') === 1, 2000, 'cleanup on disconnect');
  assert.equal(checkoutEvents.liveCountForUser('carein', 'tc@carein.ai'), 1);
  assert.doesNotThrow(() => checkoutSignal.signal('carein', 'roland'));
  await until(() => stays.text.includes('data: roland'), 2000, 'the other stream still hears');
  stays.close();
  await until(() => checkoutSignal.totalSubscribers() === 0, 2000, 'all clean');
});

test('per-user cap: PER_USER_CAP streams open; one more is 429 and opens nothing; closing one frees a slot', async (t) => {
  assert.equal(checkoutEvents.PER_USER_CAP, 5);
  assert.equal(checkoutEvents.HEARTBEAT_MS, 25_000);
  assert.equal(checkoutEvents.MAX_LIFETIME_MS, 600_000);
  checkoutEvents.setLimitsForTests({ perUserCap: 2 });
  const { baseUrl } = await boot(t);
  const a = await openStream(baseUrl, '?office=roland');
  const b = await openStream(baseUrl, '?office=valley');
  await until(() => a.text && b.text, 2000, 'two open');
  const c = await openStream(baseUrl, '?office=roland');
  assert.equal(c.status, 429);
  assert.equal(JSON.parse(c.body).code, 'CHECKOUT_STREAM_LIMIT');
  assert.equal(checkoutSignal.totalSubscribers(), 2, 'the refused one subscribed nothing');
  a.close();
  await until(() => checkoutEvents.liveCountForUser('carein', 'tc@carein.ai') === 1, 2000, 'a slot freed');
  const d = await openStream(baseUrl, '?office=roland');
  assert.equal(d.status, 200);
  b.close();
  d.close();
});
