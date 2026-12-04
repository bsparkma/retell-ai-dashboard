'use strict';

/**
 * CO-9 — every place Checkout changes signals the office's open windows, only
 * AFTER its transaction committed, and a rolled-back transaction signals
 * nothing:
 *
 *   1. hygiene "headed to checkout"   POST /api/tc/hygiene-intakes kind checkout (created)
 *   2. a hygiene handoff landing on a hand-added card (merged; reopens an answered one)
 *   3. "Add patient"                  POST /api/tc/checkout/manual (created)
 *   4. cards from today's schedule    services/tc/autoCheckout.js sweepOffice
 *   5. a message from hygiene         POST /api/hyg/visit/:aptNum/checkout-messages
 *   6. "Got it" on those messages     POST /api/tc/checkout/:id/hygiene-messages/acknowledge
 *
 * The spy records, at the moment of each signal, the LAST transaction
 * statement the database saw: it must be COMMIT. A signal is also delivered
 * end to end once (an open stream hears the hygiene send), and a throwing
 * subscriber never fails the request that caused the signal.
 *
 * Test patients only (roland 12827, 12828); names synthetic.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { before, after, afterEach } = test;
const { randomUUID } = require('node:crypto');

const registry = require('../../platform/registry');
require('../../platform/officeSettingsTestUtils').mirrorPlatformStubIntoOfficeSettings(registry);
const tcCheckout = require('../../config/tcCheckout');
const tcAutoCheckout = require('../../config/tcAutoCheckout');
const odOffices = require('../../config/odOffices');
const odConfigCache = require('../../services/odConfigCache');
const odPatientCache = require('../../services/odPatientCache');
const engine = require('../../services/tc/autoCheckout');
const checkoutSignal = require('../../services/tc/checkoutSignal');
const checkoutEvents = require('./checkoutEvents');
const checkoutRoute = require('./checkout');
const checkoutStore = require('./checkoutStore');
const contract = require('../../tc/contract.gen.cjs');
const { bootTcApp, api, FakeTenantDb } = require('./tcTestUtils');
const { bootHygApp, api: hygApi } = require('../hyg/hygTestUtils');

// 2026-10-30 10:00 in America/Chicago.
const NOW = new Date('2026-10-30T15:00:00.000Z');
const TODAY = '2026-10-30';

const OD_PATIENTS = {
  roland: {
    12827: { PatNum: 12827, LName: 'Test 2', FName: 'Stedi', Birthdate: '1980-01-01', PatStatus: 'Patient' },
    12828: { PatNum: 12828, LName: 'Test', FName: 'MangoTest', Birthdate: '1981-01-01', PatStatus: 'Patient' },
  },
  valley: {},
};

const ENV = ['OPENDENTAL_CUSTOMER_KEY', 'OPENDENTAL_CUSTOMER_KEY_VALLEY', 'OPENDENTAL_ALLOW_MOCK'];
const savedEnv = {};
let patched = [];

before(() => {
  for (const k of ENV) savedEnv[k] = process.env[k];
});
after(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  odOffices.resetOdOfficeCache();
});
afterEach(async () => {
  checkoutEvents.closeAllForTests();
  await engine.waitForSweepsForTests();
  engine.resetForTests();
  for (const { client, original } of patched) client.apiGetRaw = original;
  patched = [];
  checkoutSignal.resetForTests();
});

/** Stub each office's Open Dental patient read (the manual add's re-read). Reads only. */
function stubOd() {
  process.env.OPENDENTAL_CUSTOMER_KEY = 'test-roland-customer-key';
  process.env.OPENDENTAL_CUSTOMER_KEY_VALLEY = 'test-valley-customer-key';
  delete process.env.OPENDENTAL_ALLOW_MOCK;
  for (const { client, original } of patched) client.apiGetRaw = original;
  patched = [];
  odOffices.resetOdOfficeCache();
  for (const officeKey of ['roland', 'valley']) {
    const { client } = odOffices.getOdOffice(officeKey);
    patched.push({ client, original: client.apiGetRaw });
    client.apiGetRaw = async (p) => {
      const m = /^\/patients\/(\d+)$/.exec(p);
      const row = m ? OD_PATIENTS[officeKey][m[1]] : null;
      return row ? { ok: true, status: 200, data: row } : { ok: false, status: 404, data: null };
    };
  }
}

function switches(t, { auto = null } = {}) {
  const rows = { tc_checkout_enabled: { roland: true, valley: true }, tc_auto_checkout_enabled: auto };
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) => (rows[key] ? { key, value: rows[key], updated_at: new Date(), updated_by: null } : null);
  tcCheckout.resetCacheForTests();
  tcAutoCheckout.resetCacheForTests();
  checkoutRoute.setClockForTests(() => NOW);
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcCheckout.resetCacheForTests();
    tcAutoCheckout.resetCacheForTests();
    checkoutRoute.setClockForTests(null);
  });
}

/** The last BEGIN / COMMIT / ROLLBACK the database saw, or null. */
function lastTx(db) {
  const tx = db.log.filter((q) => /^(BEGIN|COMMIT|ROLLBACK)$/i.test(q.sql));
  return tx.length ? tx[tx.length - 1].sql.toUpperCase() : null;
}

/** Record each signal with the transaction state at that instant; still delivers. */
function spy(t, db) {
  const calls = [];
  const orig = checkoutSignal.signal;
  checkoutSignal.signal = (tenant, office) => {
    calls.push({ tenant, office, tx: lastTx(db) });
    return orig(tenant, office);
  };
  t.after(() => {
    checkoutSignal.signal = orig;
  });
  return calls;
}

/** Make the first statement matching `re` fail, as a database error would. */
function failOnce(db, re, code) {
  let done = false;
  const handler = { regex: re, fn: null };
  handler.fn = () => {
    if (done) return undefined;
    done = true;
    const err = new Error('synthetic failure inside the transaction');
    if (code) err.code = code;
    throw err;
  };
  // Put it first, and step aside after it fired so the real handling resumes.
  db.overrides.unshift({
    regex: re,
    fn: (text, params) => {
      if (!done) return handler.fn();
      db.overrides = db.overrides.filter((o) => o.regex !== re);
      return db.query(text, params);
    },
  });
}

function hygieneSubmit(over = {}) {
  return {
    kind: 'checkout',
    sourceKey: `hyg-visit:${randomUUID()}:checkout`,
    final: false,
    patientName: 'Test 2, Stedi',
    odPatientId: 12827,
    provider: 'DOC1',
    providerSeen: 'HYG1',
    operatory: 'Hyg 1',
    visitDate: TODAY,
    snapshot: {
      procedures: [
        { teeth: [3], code: 'Crown', category: 'Restorative', priority: 'urgent', status: 'proposed', surfaces: ['O'], scheduleNext: false, note: '' },
      ],
      priority: 'urgent',
      nextVisit: { type: 'Prophy', intervalMonths: 6, lengthMin: 60, withDoctor: false, rtc: '6 mo' },
      notesPending: true,
      frontDeskNote: '',
      financialNote: '',
    },
    ...over,
  };
}

const INTAKE = (office = 'roland') => `/api/tc/hygiene-intakes?office=${office}`;

async function tcBoot(t, db, role = 'admin') {
  const app = await bootTcApp({ db, role });
  t.after(async () => {
    checkoutEvents.closeAllForTests();
    await app.close();
  });
  return app;
}

async function until(pred, ms = 2000, what = 'condition') {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

// ── 1. hygiene "headed to checkout" ──────────────────────────────────────────

test('1. hygiene send: one signal for the office, after COMMIT; a replay or a snapshot update signals nothing', async (t) => {
  switches(t);
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  const { baseUrl } = await tcBoot(t, db);
  const body = hygieneSubmit();
  const res = await api(baseUrl, 'POST', INTAKE(), body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(calls, [{ tenant: 'carein', office: 'roland', tx: 'COMMIT' }]);

  // The same card again: a resend and the visit Send's final snapshot update
  // it in place (no new card), and a non-final after the final is a replay.
  const again = await api(baseUrl, 'POST', INTAKE(), body);
  assert.equal(again.status, 200, JSON.stringify(again.body));
  const update = await api(baseUrl, 'POST', INTAKE(), { ...body, final: true });
  assert.equal(update.status, 200, JSON.stringify(update.body));
  const replay = await api(baseUrl, 'POST', INTAKE(), body);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(again.body.handoff.handoffId, res.body.handoff.handoffId);
  assert.equal(calls.length, 1, 'no new card, no signal');
});

test('1. hygiene send, end to end: an open stream for the office hears it; another office\'s stream does not', async (t) => {
  switches(t);
  const db = new FakeTenantDb();
  const { baseUrl } = await tcBoot(t, db);
  const open = async (office) => {
    const ctrl = new AbortController();
    const res = await fetch(`${baseUrl}/api/tc/checkout/events?office=${office}`, { signal: ctrl.signal });
    const s = { text: '', close: () => ctrl.abort() };
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          s.text += dec.decode(value, { stream: true });
        }
      } catch {
        // aborted
      }
    })();
    return s;
  };
  const roland = await open('roland');
  const valley = await open('valley');
  await until(() => roland.text && valley.text, 2000, 'open');
  const res = await api(baseUrl, 'POST', INTAKE(), hygieneSubmit());
  assert.equal(res.status, 201);
  await until(() => roland.text.includes('data: roland'), 2000, 'the signal');
  assert.equal(roland.text, ': open\n\nevent: checkout\ndata: roland\n\n');
  assert.equal(valley.text, ': open\n\n');
  assert.ok(!roland.text.includes('12827') && !roland.text.includes('Stedi') && !roland.text.includes(res.body.handoff.handoffId));
  roland.close();
  valley.close();
});

test('1. hygiene send: a rolled-back transaction signals nothing', async (t) => {
  switches(t);
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  const { baseUrl } = await tcBoot(t, db);
  failOnce(db, /^INSERT INTO tc_checkout_handoffs \(/);
  const quiet = console.error;
  console.error = () => {};
  try {
    const res = await api(baseUrl, 'POST', INTAKE(), hygieneSubmit());
    assert.equal(res.status, 500);
  } finally {
    console.error = quiet;
  }
  assert.equal(lastTx(db), 'ROLLBACK');
  assert.deepEqual(calls, []);
});

test('1. a throwing subscriber never fails the request that signalled', async (t) => {
  switches(t);
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  const { baseUrl } = await tcBoot(t, db);
  const warn = console.warn;
  console.warn = () => {};
  t.after(() => {
    console.warn = warn;
  });
  checkoutSignal.subscribe('carein', 'roland', () => {
    throw new Error('a dead connection');
  });
  const res = await api(baseUrl, 'POST', INTAKE(), hygieneSubmit());
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(calls.length, 1);
});

// ── 2 + 3. "Add patient", and a hygiene handoff merging onto it ──────────────

test('3 + 2. Add patient signals after COMMIT; the hygiene handoff that merges onto it (and reopens it) signals again', async (t) => {
  switches(t);
  stubOd();
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  const { baseUrl } = await tcBoot(t, db);

  const add = await api(baseUrl, 'POST', '/api/tc/checkout/manual?office=roland', { patNum: 12827 });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  assert.deepEqual(calls, [{ tenant: 'carein', office: 'roland', tx: 'COMMIT' }]);

  // The same patient again opens the same card: nothing new, no signal.
  const again = await api(baseUrl, 'POST', '/api/tc/checkout/manual?office=roland', { patNum: 12827 });
  assert.equal(again.status, 200);
  assert.equal(calls.length, 1);

  // The desk answers it; then the visit's handoff lands on it and reopens it.
  const id = add.body.handoff.handoffId;
  const answered = await api(baseUrl, 'POST', `/api/tc/checkout/${id}/outcome?office=roland`, { outcome: 'nothing_needed' });
  assert.equal(answered.status, 200, JSON.stringify(answered.body));
  const merged = await api(baseUrl, 'POST', INTAKE(), hygieneSubmit());
  assert.equal(merged.status, 200, JSON.stringify(merged.body));
  assert.equal(merged.body.handoff.handoffId, id, 'merged onto the hand-added card');
  assert.equal(merged.body.handoff.status, 'open', 'and reopened');
  assert.deepEqual(calls[1], { tenant: 'carein', office: 'roland', tx: 'COMMIT' });
  assert.equal(calls.length, 2);
});

test('3. Add patient: a rolled-back transaction signals nothing', async (t) => {
  switches(t);
  stubOd();
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  const { baseUrl } = await tcBoot(t, db);
  failOnce(db, /^INSERT INTO tc_checkout_handoffs \(/);
  const quiet = console.error;
  console.error = () => {};
  try {
    const res = await api(baseUrl, 'POST', '/api/tc/checkout/manual?office=roland', { patNum: 12827 });
    assert.equal(res.status, 500);
  } finally {
    console.error = quiet;
  }
  assert.equal(lastTx(db), 'ROLLBACK');
  assert.deepEqual(calls, []);
});

test('2. a merge that rolls back signals nothing', async (t) => {
  switches(t);
  stubOd();
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  const { baseUrl } = await tcBoot(t, db);
  const add = await api(baseUrl, 'POST', '/api/tc/checkout/manual?office=roland', { patNum: 12827 });
  assert.equal(add.status, 201);
  calls.length = 0;
  failOnce(db, /^UPDATE tc_checkout_handoffs /);
  const quiet = console.error;
  console.error = () => {};
  try {
    const res = await api(baseUrl, 'POST', INTAKE(), hygieneSubmit());
    assert.equal(res.status, 500, JSON.stringify(res.body));
  } finally {
    console.error = quiet;
  }
  assert.equal(lastTx(db), 'ROLLBACK');
  assert.deepEqual(calls, []);
});

// ── 4. cards from today's schedule ───────────────────────────────────────────

function apt(over) {
  return {
    AptNum: 5001,
    PatNum: 12827,
    AptStatus: 'Complete',
    IsHygiene: false,
    AptDateTime: `${TODAY} 09:00:00`,
    ProvNum: 1,
    Op: 3,
    AppointmentTypeNum: 7,
    ...over,
  };
}

/** A schedule-only Open Dental, reads only. */
function odGetFor(schedule) {
  return async (p, params = {}) => {
    if (p === '/appointments') return { ok: true, status: 200, data: schedule.filter((r) => String(r.AptDateTime).startsWith(params.date)) };
    if (p === '/appointmenttypes') return { ok: true, status: 200, data: [] };
    if (p === '/providers') return { ok: true, status: 200, data: [] };
    if (p === '/operatories') return { ok: true, status: 200, data: [] };
    const m = /^\/patients\/(\d+)$/.exec(p);
    const row = m ? OD_PATIENTS.roland[m[1]] : null;
    return row ? { ok: true, status: 200, data: row } : { ok: false, status: 404, data: null };
  };
}

test('4. schedule sweep: each committed card signals (coalesced on delivery); a card whose transaction rolls back does not', async (t) => {
  switches(t, { auto: { roland: true } });
  odConfigCache.resetOdConfigCache();
  odPatientCache.resetOdPatientCache();
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  let delivered = 0;
  checkoutSignal.subscribe('carein', 'roland', () => (delivered += 1));

  // Two patients; the first card's insert fails with a per-row refusal (pg class 23).
  failOnce(db, /^INSERT INTO tc_checkout_handoffs \(/, '23514');
  const quiet = console.error;
  console.error = () => {};
  let out;
  try {
    out = await engine.sweepOffice({
      tenantSlug: 'carein',
      office: 'roland',
      today: TODAY,
      pool: db,
      audit: async () => {},
      odGet: odGetFor([apt({}), apt({ AptNum: 5002, PatNum: 12828, AptDateTime: `${TODAY} 10:00:00` })]),
    });
  } finally {
    console.error = quiet;
  }
  assert.equal(out.status, 'ok', JSON.stringify(out));
  assert.equal(out.summary.created, 1, JSON.stringify(out.summary));
  assert.deepEqual(calls, [{ tenant: 'carein', office: 'roland', tx: 'COMMIT' }], 'only the committed card signalled');
  assert.equal(delivered, 1);
});

// ── 5 + 6. messages from hygiene, and "Got it" ───────────────────────────────

function seedVisit(db, { office = 'roland', aptNum = 900001, patNum = 12827 } = {}) {
  const visitId = randomUUID();
  db.table('hyg_visit').push({ visit_id: visitId, office, apt_num: aptNum, pat_num: patNum, visit_date: TODAY });
  return visitId;
}

async function hygBoot(t, db) {
  const app = await bootHygApp({ db, hygOffices: ['roland', 'valley'] });
  t.after(() => app.close());
  return app;
}

const MSG = (office = 'roland', aptNum = 900001) => `/api/hyg/visit/${aptNum}/checkout-messages?office=${office}`;

test('5. a message from hygiene signals the office after COMMIT; a rolled-back one does not', async (t) => {
  switches(t);
  const db = new FakeTenantDb();
  const calls = spy(t, db);
  seedVisit(db);
  const app = await hygBoot(t, db);
  const sent = await hygApi(app.baseUrl, 'POST', MSG(), { body: { body: 'CO9 synthetic heads-up' } });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.deepEqual(calls, [{ tenant: 'carein', office: 'roland', tx: 'COMMIT' }]);

  failOnce(db, /^INSERT INTO hyg_checkout_messages/);
  const quiet = console.error;
  console.error = () => {};
  try {
    const res = await hygApi(app.baseUrl, 'POST', MSG(), { body: { body: 'CO9 never stored' } });
    assert.equal(res.status, 500);
  } finally {
    console.error = quiet;
  }
  assert.equal(lastTx(db), 'ROLLBACK');
  assert.equal(calls.length, 1);
});

test('6. "Got it" signals after COMMIT when something was acknowledged; nothing new, or a rollback, signals nothing', async (t) => {
  switches(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  const handoffId = randomUUID();
  await checkoutStore.insertHandoff(db, {
    handoff_id: handoffId,
    office_id: 'roland',
    source_key: `hyg-visit:${visitId}:checkout`,
    od_patient_id: 12827,
    patient_name: 'Test 2, Stedi',
    provider: 'DOC1',
    provider_seen: 'HYG1',
    operatory: 'Hyg 1',
    visit_date: TODAY,
    payload: contract.emptyCheckoutSnapshot(),
    is_final: false,
    revision: 1,
    submitted_by: 'hygienist@carein.ai',
    updated_by: 'hygienist@carein.ai',
    status: 'open',
    source: 'hygiene',
  });
  const mk = (words) => ({
    message_id: randomUUID(),
    office_id: 'roland',
    visit_id: visitId,
    apt_num: 900001,
    author_email: 'hygienist@carein.ai',
    body: words,
    created_at: new Date(NOW.getTime() - 60000),
    acknowledged_at: null,
    acknowledged_by: null,
  });
  const first = mk('CO9 synthetic one');
  const second = mk('CO9 synthetic two');
  db.table('hyg_checkout_messages').push(first, second);
  const calls = spy(t, db);
  const { baseUrl } = await tcBoot(t, db);
  const ack = (ids) => api(baseUrl, 'POST', `/api/tc/checkout/${handoffId}/hygiene-messages/acknowledge?office=roland`, { messageIds: ids });

  const quiet = console.error;
  console.error = () => {};
  try {
    failOnce(db, /^UPDATE hyg_checkout_messages /);
    const failed = await ack([first.message_id]);
    assert.equal(failed.status, 500, JSON.stringify(failed.body));
  } finally {
    console.error = quiet;
  }
  assert.equal(lastTx(db), 'ROLLBACK');
  assert.deepEqual(calls, []);

  const ok = await ack([first.message_id]);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.acknowledged, 1);
  assert.deepEqual(calls, [{ tenant: 'carein', office: 'roland', tx: 'COMMIT' }]);

  const none = await ack([first.message_id]);
  assert.equal(none.status, 200);
  assert.equal(none.body.acknowledged, 0);
  assert.equal(calls.length, 1, 'nothing acknowledged, nothing to tell');
});
