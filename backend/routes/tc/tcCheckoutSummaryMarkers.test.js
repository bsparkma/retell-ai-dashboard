'use strict';

/**
 * CO-8 — GET /api/tc/checkout/summary's per-card hygiene-message markers.
 *
 *   shape     handoffId → { unacknowledged, total, newestAt, patientName } for
 *             the WAITING cards that have a message; absent otherwise.
 *   no words  the summary never carries a message's words or its author.
 *   offices   a message for one office never shows in, or counts toward, the
 *             other office's summary — both directions, same AptNum.
 *   moves     a new message moves newestAt and the count; "Got it" drops the
 *             unacknowledged count; the switched-off answer is unchanged.
 *   quiet     reading the summary writes no audit row for the messages and
 *             makes no Open Dental call.
 *
 * Test patients only: roland 12827 ("Test 2, Stedi"), valley 7115. Synthetic text.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { before, after, beforeEach, afterEach } = test;
const { randomUUID } = require('node:crypto');

const registry = require('../../platform/registry');
const tcCheckout = require('../../config/tcCheckout');
const odOffices = require('../../config/odOffices');
const checkoutRoute = require('./checkout');
const checkoutStore = require('./checkoutStore');
const contract = require('../../tc/contract.gen.cjs');
const { bootTcApp, api, auditRows, FakeTenantDb } = require('./tcTestUtils');
const { bootHygApp, api: hygApi } = require('../hyg/hygTestUtils');

// 2026-10-30 10:00 in America/Chicago; the hygienist sends at 09:30.
const NOW = new Date('2026-10-30T15:00:00.000Z');
const SENT_AT = new Date('2026-10-30T14:30:00.000Z');
const TODAY = '2026-10-30';
const WORDS = 'HM1TC synthetic heads-up: prefers a call, not a text';

const OD_PATIENTS = {
  roland: { 12827: { PatNum: 12827, LName: 'Test 2', FName: 'Stedi', Birthdate: '1980-01-01', PatStatus: 'Patient' } },
  valley: { 7115: { PatNum: 7115, LName: 'TestValley', FName: 'Stedi', Birthdate: '1985-02-02', PatStatus: 'Patient' } },
};

// POST /manual reads the picked patient from THIS office's Open Dental (CO-5a);
// stubbed and RECORDED, so "no Open Dental call" is checkable for the rest.
const savedEnv = {};
let odCalls = [];
let patched = [];
before(() => {
  for (const k of ['OPENDENTAL_CUSTOMER_KEY', 'OPENDENTAL_CUSTOMER_KEY_VALLEY', 'OPENDENTAL_ALLOW_MOCK']) savedEnv[k] = process.env[k];
  process.env.OPENDENTAL_CUSTOMER_KEY = 'test-roland-customer-key';
  process.env.OPENDENTAL_CUSTOMER_KEY_VALLEY = 'test-valley-customer-key';
  delete process.env.OPENDENTAL_ALLOW_MOCK;
  odOffices.resetOdOfficeCache();
});
after(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  odOffices.resetOdOfficeCache();
});
// bootHygApp resets the office-client cache, so the stub is (re)installed on
// the CURRENT clients each time the TC app boots, and restored after each test.
function stubOd() {
  for (const { client, original } of patched) client.apiGetRaw = original;
  patched = [];
  odOffices.resetOdOfficeCache();
  for (const officeKey of ['roland', 'valley']) {
    const { client } = odOffices.getOdOffice(officeKey);
    patched.push({ client, original: client.apiGetRaw });
    client.apiGetRaw = async (p, params) => {
      odCalls.push({ office: officeKey, path: p, params });
      const m = /^\/patients\/(\d+)$/.exec(p);
      const row = m ? OD_PATIENTS[officeKey][m[1]] : null;
      return row ? { ok: true, status: 200, data: row } : { ok: false, status: 404, data: null };
    };
  }
}
beforeEach(() => {
  odCalls = [];
  patched = [];
});
afterEach(() => {
  for (const { client, original } of patched) client.apiGetRaw = original;
  patched = [];
});

function switchCheckout(t) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_checkout_enabled' ? { key, value: { roland: true, valley: true }, updated_at: new Date(), updated_by: null } : null;
  tcCheckout.resetCacheForTests();
  checkoutRoute.setClockForTests(() => NOW);
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcCheckout.resetCacheForTests();
    checkoutRoute.setClockForTests(null);
  });
}

/** A hygiene visit, as POST /open stores it (keys only). */
function seedVisit(db, { office = 'roland', aptNum = 900001, patNum = 12827 } = {}) {
  const visitId = randomUUID();
  db.table('hyg_visit').push({ visit_id: visitId, office, apt_num: aptNum, pat_num: patNum, visit_date: TODAY });
  return visitId;
}

/** The hygienist sends a message through the REAL hygiene route, on the same database. */
async function hygSend(db, { office = 'roland', aptNum = 900001, words = WORDS, at = SENT_AT } = {}) {
  const app = await bootHygApp({ db, hygOffices: ['roland', 'valley'] });
  app.app.set('hygClock', () => at);
  try {
    const res = await hygApi(app.baseUrl, 'POST', `/api/hyg/visit/${aptNum}/checkout-messages?office=${office}`, { body: { body: words } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  } finally {
    await app.close();
  }
}

/** The hygiene side's own read (for "Seen by checkout"). */
async function hygRead(db, { office = 'roland', aptNum = 900001 } = {}) {
  const app = await bootHygApp({ db, hygOffices: ['roland', 'valley'] });
  try {
    const res = await hygApi(app.baseUrl, 'GET', `/api/hyg/visit/${aptNum}/checkout-messages?office=${office}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return contract.HygCheckoutMessagesResponse.parse(res.body);
  } finally {
    await app.close();
  }
}

/** The TC app on the same database, booted AFTER the hygiene app closed (they share module stubs). */
async function tcApp(t, db, role = 'admin') {
  // The hygiene app's env is restored on close; this test's keys win again here.
  process.env.OPENDENTAL_CUSTOMER_KEY = 'test-roland-customer-key';
  process.env.OPENDENTAL_CUSTOMER_KEY_VALLEY = 'test-valley-customer-key';
  stubOd();
  const app = await bootTcApp({ db, role });
  t.after(() => app.close());
  return app;
}

/** A hygiene checkout handoff for a visit, as the visit Send files it. */
function hygieneSubmit(visitId, over = {}) {
  return {
    kind: 'checkout',
    sourceKey: `hyg-visit:${visitId}:checkout`,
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
      collectAtCheckout: [],
    },
    ...over,
  };
}

/** A card made from today's schedule, by the engine's own insert (services/tc/autoCheckout.js). */
async function scheduleCard(db, { office = 'roland', aptNum = 900001, patNum = 12827 } = {}) {
  const handoffId = randomUUID();
  const origin = { aptNum, dateTime: `${TODAY} 09:00:00`, appointmentType: 'Prophy Adult', provider: 'HYG1', operatory: 'Hyg 1' };
  await checkoutStore.insertHandoff(db, {
    handoff_id: handoffId,
    office_id: office,
    source_key: `schedule:${aptNum}`,
    od_patient_id: patNum,
    patient_name: 'Test 2, Stedi',
    provider: '',
    provider_seen: origin.provider,
    operatory: origin.operatory,
    visit_date: TODAY,
    payload: contract.emptyCheckoutSnapshot(),
    is_final: false,
    revision: 1,
    submitted_by: 'system:auto_checkout',
    updated_by: 'system:auto_checkout',
    status: 'open',
    source: 'schedule',
    origin_apt_num: aptNum,
    origin_appt: origin,
  });
  return handoffId;
}

const list = async (baseUrl, office = 'roland') => {
  const res = await api(baseUrl, 'GET', `/api/tc/checkout?office=${office}&view=waiting`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const detail = (baseUrl, id, office = 'roland') => api(baseUrl, 'GET', `/api/tc/checkout/${id}?office=${office}`);
/** "Got it", naming the messages that were on screen. */
const ack = (baseUrl, id, office, body) => {
  assert.ok(office && body, 'every press names its office and its body');
  return api(baseUrl, 'POST', `/api/tc/checkout/${id}/hygiene-messages/acknowledge?office=${office}`, body);
};
/** The message ids stored for an office (optionally only the ones whose words match). */
const msgIds = (db, office = 'roland', words = null) =>
  db
    .table('hyg_checkout_messages')
    .filter((r) => r.office_id === office && (words === null || r.body === words))
    .map((r) => String(r.message_id));
const shown = (messageIds) => ({ messageIds });

function assertNoWords(value, where) {
  assert.ok(!JSON.stringify(value).includes('HM1TC'), `${where} must not carry the words`);
}


const summary = async (baseUrl, office = 'roland') => {
  const res = await api(baseUrl, 'GET', `/api/tc/checkout/summary?office=${office}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return contract.TcCheckoutSummary.parse(res.body);
};
const LATER = new Date('2026-10-30T14:45:00.000Z');

test('summary: a waiting card with a message carries its marker — counts, newest time, the card name; no words, no author', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  await hygSend(db);
  const { baseUrl } = await tcApp(t, db);
  const filed = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  assert.ok([200, 201].includes(filed.status), JSON.stringify(filed.body));
  const handoffId = filed.body.handoff.handoffId;
  // A second waiting card with no visit: absent from the markers.
  const other = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(randomUUID(), { odPatientId: 12828, patientName: 'Test, MangoTest' }));
  assert.ok([200, 201].includes(other.status), JSON.stringify(other.body));

  const auditBefore = auditRows(db).length;
  const s = await summary(baseUrl);
  assert.deepEqual(s.hygieneMessages, {
    [handoffId]: { unacknowledged: 1, total: 1, newestAt: SENT_AT.toISOString(), patientName: 'Test 2, Stedi' },
  });
  assertNoWords(s, 'the summary');
  assert.ok(!JSON.stringify(s).includes('hygienist@'), 'never the author');
  assert.ok(!JSON.stringify(s).toLowerCase().includes('author'), 'never an author field');
  assert.equal(
    auditRows(db).slice(auditBefore).filter((a) => a.resource_type === 'hyg_checkout_message').length,
    0,
    'reading markers discloses no words, so it audits nothing for them'
  );
  assert.equal(odCalls.length, 0, 'no Open Dental call');
  // The SQL the marker read ran never names the words or the author.
  const reads = db.log.filter((l) => /^SELECT visit_id, created_at, acknowledged_at FROM hyg_checkout_messages /.test(l.sql));
  assert.ok(reads.length >= 1, 'the marker read ran');
  for (const r of reads) {
    assert.ok(!/\bbody\b|author_email|\*/.test(r.sql), `marker SELECT names only keys and times: ${r.sql}`);
    assert.match(r.sql, /office_id = \$1/);
  }
});

test('summary: a later message moves newestAt and the count; Got it drops the unacknowledged count', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  const { baseUrl: firstUrl } = await tcApp(t, db);
  const filed = await api(firstUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  const handoffId = filed.body.handoff.handoffId;
  assert.deepEqual((await summary(firstUrl)).hygieneMessages, {}, 'no message yet: no marker');

  await hygSend(db);
  await hygSend(db, { words: 'HM1TC synthetic second note', at: LATER });
  const { baseUrl } = await tcApp(t, db);
  let s = await summary(baseUrl);
  assert.deepEqual(s.hygieneMessages[handoffId], { unacknowledged: 2, total: 2, newestAt: LATER.toISOString(), patientName: 'Test 2, Stedi' });

  const acked = await ack(baseUrl, handoffId, 'roland', shown(msgIds(db)));
  assert.equal(acked.status, 200, JSON.stringify(acked.body));
  s = await summary(baseUrl);
  assert.deepEqual(s.hygieneMessages[handoffId], { unacknowledged: 0, total: 2, newestAt: LATER.toISOString(), patientName: 'Test 2, Stedi' });
});

test('summary: office-scoped both ways — same AptNum, a message in each office, each summary sees only its own', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const rolandVisit = seedVisit(db, { office: 'roland', aptNum: 900001, patNum: 12827 });
  const valleyVisit = seedVisit(db, { office: 'valley', aptNum: 900001, patNum: 7115 });
  await hygSend(db, { office: 'roland', words: 'HM1TC roland words' });
  await hygSend(db, { office: 'valley', words: 'HM1TC valley words', at: LATER });
  await hygSend(db, { office: 'valley', words: 'HM1TC valley words two', at: LATER });
  const { baseUrl } = await tcApp(t, db);
  const r = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(rolandVisit));
  const v = await api(
    baseUrl,
    'POST',
    '/api/tc/hygiene-intakes?office=valley',
    hygieneSubmit(valleyVisit, { odPatientId: 7115, patientName: 'Stedi TestValley' })
  );
  assert.ok([200, 201].includes(r.status) && [200, 201].includes(v.status), JSON.stringify([r.body, v.body]));
  const rId = r.body.handoff.handoffId;
  const vId = v.body.handoff.handoffId;

  const rs = await summary(baseUrl, 'roland');
  const vs = await summary(baseUrl, 'valley');
  assert.deepEqual(Object.keys(rs.hygieneMessages), [rId]);
  assert.deepEqual(Object.keys(vs.hygieneMessages), [vId]);
  assert.equal(rs.hygieneMessages[rId].total, 1, "roland never counts valley's messages");
  assert.equal(vs.hygieneMessages[vId].total, 2, "valley never counts roland's");
  assert.equal(rs.hygieneMessages[rId].newestAt, SENT_AT.toISOString());
  assert.equal(vs.hygieneMessages[vId].newestAt, LATER.toISOString());
  assert.equal(vs.hygieneMessages[vId].patientName, 'Stedi TestValley');
  assertNoWords(rs, 'roland summary');
  assertNoWords(vs, 'valley summary');
  for (const l of db.log.filter((x) => /^SELECT visit_id, created_at, acknowledged_at FROM hyg_checkout_messages /.test(x.sql))) {
    assert.ok(['roland', 'valley'].includes(l.params[0]), 'the office is always the first bound parameter');
  }
});

test('summary: a role without checkout (hygiene) cannot read the markers', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db);
  await hygSend(db);
  const { baseUrl } = await tcApp(t, db, 'hygiene');
  const res = await api(baseUrl, 'GET', '/api/tc/checkout/summary?office=roland');
  assert.equal(res.status, 403);
  assertNoWords(res.body, 'the refusal');
});
