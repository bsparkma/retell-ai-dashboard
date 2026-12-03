'use strict';

/**
 * HM-1 — the private "Message to checkout", checkout side, end to end.
 *
 *   origins  a message sent BEFORE any card exists is shown by the card that
 *            appears later, by each of the three origins — the hygiene
 *            handoff (POST /api/tc/hygiene-intakes), a card added by hand
 *            (POST /manual) that the visit then merges onto, and a card made
 *            from today's schedule (the engine's own insert, origin_apt_num);
 *            a message sent AFTER the card exists shows on the next read.
 *   list     GET /api/tc/checkout carries per card { unacknowledged, total }
 *            — counts only, no words.
 *   detail   GET /api/tc/checkout/:id carries the card's messages, newest
 *            first, with the author's roster name; their disclosure is audited.
 *   Got it   POST /:id/hygiene-messages/acknowledge { messageIds } marks seen
 *            (who, when) ONLY the named messages that are this card's, in this
 *            office, and unseen — idempotently; the hygiene side then reads
 *            "Seen by checkout" for those and only those. A message that
 *            committed after the page's read stays unseen. Ids from another
 *            card or office change nothing; a bad body is a 400.
 *   roles    a non-checkout role (hygiene) can neither read nor acknowledge.
 *   offices  a message for one office never shows on, or is acknowledged by,
 *            the other office's card — both directions, same AptNum.
 *   never    routing the card into a case writes none of the words into the
 *            case, its timeline, a message, a communication or an audit row;
 *            no Open Dental call is made by any of these routes.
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

// ── the three origins, message first ───────────────────────────────────────

test('origin 1, the hygiene handoff: a message sent before the card exists shows on the card once it appears', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  const sent = await hygSend(db);
  assert.equal(sent.cardExists, false, 'no card yet, and the hygienist is told so');

  const { baseUrl } = await tcApp(t, db);
  const filed = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  assert.ok([200, 201].includes(filed.status), JSON.stringify(filed.body));
  const handoffId = filed.body.handoff.handoffId;

  const l = await list(baseUrl);
  assert.deepEqual(l.hygieneMessages, { [handoffId]: { unacknowledged: 1, total: 1 } });
  assertNoWords(l, 'the list');

  const d = await detail(baseUrl, handoffId);
  assert.equal(d.status, 200, JSON.stringify(d.body));
  const [m] = d.body.hygieneMessages.map((x) => contract.HygCheckoutMessage.parse(x));
  assert.equal(m.body, WORDS);
  assert.equal(m.acknowledgedAt, null);
  assert.equal(m.createdAt, SENT_AT.toISOString());
  assert.deepEqual(
    auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'READ').map((a) => [a.office, a.source_ref]),
    [['roland', `checkout:${handoffId}`]]
  );
  assertNoWords(auditRows(db), 'the audit trail');
});

test('origin 2, added by hand then merged: no messages until the visit merges, then the same card shows them', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  await hygSend(db);

  const { baseUrl } = await tcApp(t, db);
  const added = await api(baseUrl, 'POST', '/api/tc/checkout/manual?office=roland', { patNum: 12827 });
  assert.ok([200, 201].includes(added.status), JSON.stringify(added.body));
  const manualId = added.body.handoff.handoffId;
  // A card added by hand carries no visit yet: nothing to show, nothing to acknowledge.
  assert.deepEqual((await detail(baseUrl, manualId)).body.hygieneMessages, []);
  assert.deepEqual((await list(baseUrl)).hygieneMessages, {});
  // Even naming the visit's real message: it is not this card's yet, so nothing changes.
  assert.equal((await ack(baseUrl, manualId, 'roland', shown(msgIds(db)))).body.acknowledged, 0);
  assert.equal(db.table('hyg_checkout_messages')[0].acknowledged_at ?? null, null);

  const merged = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  assert.ok([200, 201].includes(merged.status), JSON.stringify(merged.body));
  assert.equal(merged.body.handoff.handoffId, manualId, 'the visit merged onto the manual card');
  assert.deepEqual((await detail(baseUrl, manualId)).body.hygieneMessages.map((x) => x.body), [WORDS]);
  assert.deepEqual((await list(baseUrl)).hygieneMessages, { [manualId]: { unacknowledged: 1, total: 1 } });
});

test("origin 3, today's schedule: the card made from the appointment shows the visit's message, before and after the visit merges", async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db, { aptNum: 900003 });
  await hygSend(db, { aptNum: 900003 });
  const cardId = await scheduleCard(db, { aptNum: 900003 });

  const { baseUrl } = await tcApp(t, db);
  assert.deepEqual((await detail(baseUrl, cardId)).body.hygieneMessages.map((x) => x.body), [WORDS]);
  assert.deepEqual((await list(baseUrl)).hygieneMessages, { [cardId]: { unacknowledged: 1, total: 1 } });

  // The visit's handoff then merges onto the schedule card: still one message, not two.
  const merged = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  assert.ok([200, 201].includes(merged.status), JSON.stringify(merged.body));
  assert.equal(merged.body.handoff.handoffId, cardId);
  assert.equal((await detail(baseUrl, cardId)).body.hygieneMessages.length, 1);
  assert.deepEqual((await list(baseUrl)).hygieneMessages, { [cardId]: { unacknowledged: 1, total: 1 } });
});

test('sent after the card exists: shows on the next list and detail read; newest first; the roster name is used', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  db.table('hyg_staff').push({ id: randomUUID(), office: 'roland', full_name: 'Synthetic Hygienist', sign_in_ids: ['hygienist@carein.ai'], active: true });
  const { baseUrl, close } = await bootTcApp({ db });
  const filed = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  const handoffId = filed.body.handoff.handoffId;
  assert.deepEqual((await list(baseUrl)).hygieneMessages, {});
  await close();

  await hygSend(db, { words: 'HM1TC first', at: new Date(SENT_AT.getTime() - 60000) });
  await hygSend(db, { words: 'HM1TC second' });

  const app = await tcApp(t, db);
  assert.deepEqual((await list(app.baseUrl)).hygieneMessages, { [handoffId]: { unacknowledged: 2, total: 2 } });
  const d = (await detail(app.baseUrl, handoffId)).body.hygieneMessages;
  assert.deepEqual(d.map((m) => m.body), ['HM1TC second', 'HM1TC first']);
  assert.deepEqual([...new Set(d.map((m) => m.authorName))], ['Synthetic Hygienist']);
  assert.deepEqual([...new Set(d.map((m) => m.authorEmail))], ['hygienist@carein.ai']);
});

// ── "Got it" ───────────────────────────────────────────────────────────────

test('"Got it": every unacknowledged message is seen (who, when), once; idempotent; the hygiene side reads it back', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  await hygSend(db, { words: 'HM1TC one', at: new Date(SENT_AT.getTime() - 60000) });
  await hygSend(db, { words: 'HM1TC two' });
  const app = await tcApp(t, db);
  const filed = await api(app.baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  const handoffId = filed.body.handoff.handoffId;

  const both = msgIds(db);
  assert.equal(both.length, 2);
  const first = await ack(app.baseUrl, handoffId, 'roland', shown(both));
  assert.equal(first.status, 200, JSON.stringify(first.body));
  const parsed = contract.TcHygieneMessagesAckResponse.parse(first.body);
  assert.equal(parsed.acknowledged, 2);
  for (const m of parsed.messages) {
    assert.equal(m.acknowledgedBy, 'tc@carein.ai');
    assert.equal(m.acknowledgedAt, NOW.toISOString());
  }
  const second = await ack(app.baseUrl, handoffId, 'roland', shown(both));
  assert.equal(second.status, 200);
  assert.equal(second.body.acknowledged, 0, 'a second press with the same ids acknowledges nothing');
  assert.deepEqual(second.body.messages, parsed.messages, 'and keeps the first time and person');

  // Audited once, with ids and a count — never the words.
  const updates = auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'UPDATE');
  assert.deepEqual(updates.map((a) => [a.resource_id, a.office, a.source_ref]), [[handoffId, 'roland', 'checkout_hygiene_messages_acknowledged:2']]);
  assertNoWords(auditRows(db), 'the audit trail');

  // Acknowledged messages stay on the card, calmer: the pill is muted, the block still lists them.
  assert.deepEqual((await list(app.baseUrl)).hygieneMessages, { [handoffId]: { unacknowledged: 0, total: 2 } });
  assert.equal((await detail(app.baseUrl, handoffId)).body.hygieneMessages.length, 2);
  assert.deepEqual(contract.hygieneMessagePill({ unacknowledged: 0, total: 2 }), { label: 'Message from hygiene (2)', unacknowledged: false });
  await app.close();

  // The hygienist's side: "Seen by checkout".
  const hyg = await hygRead(db);
  assert.equal(hyg.cardExists, true);
  assert.ok(hyg.messages.every((m) => m.acknowledgedBy === 'tc@carein.ai' && m.acknowledgedAt === NOW.toISOString()));
});

test('"Got it" refuses a bad body with a named reason — empty, bad id, duplicates, extra keys, over 50, none — and a bad or unknown card; nothing changes', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { aptNum: 900003 });
  await hygSend(db, { aptNum: 900003 });
  const cardId = await scheduleCard(db, { aptNum: 900003 });
  const [real] = msgIds(db);
  const { baseUrl } = await tcApp(t, db);
  const many = Array.from({ length: 51 }, () => randomUUID());
  for (const [label, body, reason] of [
    ['no body at all', {}, /^messageIds: /],
    ['an empty list', shown([]), /^messageIds: Name at least one message$/],
    ['a non-uuid', shown([real, 'x']), /^messageIds\.1: Each message id must be a UUID$/],
    ['a duplicate', shown([real, real]), /^messageIds: A message id may appear only once$/],
    ['a duplicate in another case', shown([real, real.toUpperCase()]), /^messageIds: A message id may appear only once$/],
    ['an extra key', { messageIds: [real], all: true }, /Unrecognized key/],
    ['more than 50', shown([real, ...many.slice(1)]), /^messageIds: Name at most 50 messages$/],
    ['not a list', { messageIds: real }, /^messageIds: /],
  ]) {
    const res = await ack(baseUrl, cardId, 'roland', body);
    assert.equal(res.status, 400, `${label}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.code, 'VALIDATION_FAILED', label);
    assert.match(res.body.error, reason, label);
  }
  assert.equal(many.length, 51);
  assert.equal((await ack(baseUrl, 'not-a-uuid', 'roland', shown([real]))).status, 400);
  assert.equal((await ack(baseUrl, randomUUID(), 'roland', shown([real]))).status, 404);
  assert.equal(db.table('hyg_checkout_messages')[0].acknowledged_at ?? null, null);
  assert.equal(auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'UPDATE').length, 0);
});

test('"Got it" ignores ids from another card and from the other office: nothing changes there, and the answer does not tell them apart', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { office: 'roland', aptNum: 900001 });
  seedVisit(db, { office: 'roland', aptNum: 900002 });
  seedVisit(db, { office: 'valley', aptNum: 900001, patNum: 7115 });
  await hygSend(db, { office: 'roland', aptNum: 900001, words: 'HM1TC this card' });
  await hygSend(db, { office: 'roland', aptNum: 900002, words: 'HM1TC another card' });
  await hygSend(db, { office: 'valley', aptNum: 900001, words: 'HM1TC the other office' });
  const mine = await scheduleCard(db, { office: 'roland', aptNum: 900001 });
  const other = await scheduleCard(db, { office: 'roland', aptNum: 900002 });
  const valley = await scheduleCard(db, { office: 'valley', aptNum: 900001, patNum: 7115 });
  const [thisId] = msgIds(db, 'roland', 'HM1TC this card');
  const [otherCardId] = msgIds(db, 'roland', 'HM1TC another card');
  const [valleyId] = msgIds(db, 'valley');
  const { baseUrl } = await tcApp(t, db);

  // Only foreign ids (and one that exists nowhere): 200, nothing acknowledged, no audit.
  const foreign = await ack(baseUrl, mine, 'roland', shown([otherCardId, valleyId, randomUUID()]));
  const nowhere = await ack(baseUrl, mine, 'roland', shown([randomUUID()]));
  assert.equal(foreign.status, 200, JSON.stringify(foreign.body));
  assert.deepEqual(foreign.body, nowhere.body, 'a foreign id answers exactly as an id that exists nowhere');
  assert.equal(foreign.body.acknowledged, 0);
  assert.deepEqual(foreign.body.messages.map((m) => [m.body, m.acknowledgedAt]), [['HM1TC this card', null]], "only this card's messages come back");
  assert.equal(auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'UPDATE').length, 0);

  // Mixed with this card's own id: only that one is seen.
  const mixed = await ack(baseUrl, mine, 'roland', shown([otherCardId, thisId, valleyId]));
  assert.equal(mixed.status, 200, JSON.stringify(mixed.body));
  assert.equal(mixed.body.acknowledged, 1);
  assert.deepEqual(
    db.table('hyg_checkout_messages').map((r) => [r.office_id, r.body, r.acknowledged_at != null]).sort(),
    [
      ['roland', 'HM1TC another card', false],
      ['roland', 'HM1TC this card', true],
      ['valley', 'HM1TC the other office', false],
    ]
  );
  assert.deepEqual((await list(baseUrl, 'roland')).hygieneMessages, {
    [mine]: { unacknowledged: 0, total: 1 },
    [other]: { unacknowledged: 1, total: 1 },
  });
  assert.deepEqual((await list(baseUrl, 'valley')).hygieneMessages, { [valley]: { unacknowledged: 1, total: 1 } });
  const updates = auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'UPDATE');
  assert.deepEqual(updates.map((a) => [a.resource_id, a.office, a.source_ref]), [[mine, 'roland', 'checkout_hygiene_messages_acknowledged:1']]);
  assertNoWords(auditRows(db), 'the audit trail');
});

// ── roles ──────────────────────────────────────────────────────────────────

test('a non-checkout role (hygiene) can neither read the messages nor acknowledge them', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { aptNum: 900003 });
  await hygSend(db, { aptNum: 900003 });
  const cardId = await scheduleCard(db, { aptNum: 900003 });
  const { baseUrl } = await tcApp(t, db, 'hygiene');
  assert.equal((await api(baseUrl, 'GET', '/api/tc/checkout?office=roland&view=waiting')).status, 403);
  assert.equal((await detail(baseUrl, cardId)).status, 403);
  assert.equal((await ack(baseUrl, cardId, 'roland', shown(msgIds(db)))).status, 403);
  assert.equal(db.table('hyg_checkout_messages')[0].acknowledged_at ?? null, null);
});

test('the tc role reads and acknowledges', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { aptNum: 900003 });
  await hygSend(db, { aptNum: 900003 });
  const cardId = await scheduleCard(db, { aptNum: 900003 });
  const { baseUrl } = await tcApp(t, db, 'tc');
  assert.equal((await detail(baseUrl, cardId)).body.hygieneMessages.length, 1);
  assert.equal((await ack(baseUrl, cardId, 'roland', shown(msgIds(db)))).body.acknowledged, 1);
});

// ── offices ────────────────────────────────────────────────────────────────

test('cross-office, both directions: the same AptNum in each office — each card shows only its own office\'s message', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { office: 'roland', aptNum: 900001 });
  seedVisit(db, { office: 'valley', aptNum: 900001, patNum: 7115 });
  await hygSend(db, { office: 'roland', words: 'HM1TC roland words' });
  await hygSend(db, { office: 'valley', words: 'HM1TC valley words' });
  // A row mis-filed under the other office never shows for this card.
  const rolandVisit = db.table('hyg_visit').find((v) => v.office === 'roland').visit_id;
  db.table('hyg_checkout_messages').push({
    message_id: randomUUID(), office_id: 'valley', visit_id: rolandVisit, apt_num: 900001,
    author_email: 'hygienist@carein.ai', body: 'HM1TC misfiled', created_at: SENT_AT, acknowledged_at: null, acknowledged_by: null,
  });
  const roland = await scheduleCard(db, { office: 'roland', aptNum: 900001 });
  const valley = await scheduleCard(db, { office: 'valley', aptNum: 900001, patNum: 7115 });

  const { baseUrl } = await tcApp(t, db);
  assert.deepEqual((await detail(baseUrl, roland, 'roland')).body.hygieneMessages.map((m) => m.body), ['HM1TC roland words']);
  assert.deepEqual((await detail(baseUrl, valley, 'valley')).body.hygieneMessages.map((m) => m.body), ['HM1TC valley words']);
  assert.deepEqual((await list(baseUrl, 'roland')).hygieneMessages, { [roland]: { unacknowledged: 1, total: 1 } });
  assert.deepEqual((await list(baseUrl, 'valley')).hygieneMessages, { [valley]: { unacknowledged: 1, total: 1 } });

  // Another office's card id is a 404 under this office, and acknowledges nothing.
  assert.equal((await detail(baseUrl, valley, 'roland')).status, 404);
  assert.equal((await ack(baseUrl, valley, 'roland', shown(msgIds(db, 'valley')))).status, 404);
  assert.equal((await ack(baseUrl, roland, 'valley', shown(msgIds(db, 'roland')))).status, 404);

  // Acknowledging roland's card leaves valley's (and the misfiled row) unseen.
  assert.equal((await ack(baseUrl, roland, 'roland', shown(msgIds(db, 'roland')))).body.acknowledged, 1);
  const rows = db.table('hyg_checkout_messages');
  assert.deepEqual(
    rows.map((r) => [r.office_id, r.body, r.acknowledged_at != null]).sort(),
    [
      ['roland', 'HM1TC roland words', true],
      ['valley', 'HM1TC misfiled', false],
      ['valley', 'HM1TC valley words', false],
    ]
  );
});

test('a card with no hygiene visit (a schedule card whose appointment no visit was opened for) has none', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { aptNum: 900001 });
  await hygSend(db, { aptNum: 900001 });
  const other = await scheduleCard(db, { aptNum: 900002 });
  const { baseUrl } = await tcApp(t, db);
  assert.deepEqual((await detail(baseUrl, other)).body.hygieneMessages, []);
  assert.deepEqual((await list(baseUrl)).hygieneMessages, {});
});

// ── never ──────────────────────────────────────────────────────────────────

test('NEVER: routing the card into a case writes none of the words into the case, its timeline, a message or an audit row; no Open Dental call', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db);
  await hygSend(db);
  const { baseUrl } = await tcApp(t, db);
  const filed = await api(baseUrl, 'POST', '/api/tc/hygiene-intakes?office=roland', hygieneSubmit(visitId));
  const handoffId = filed.body.handoff.handoffId;
  odCalls = [];

  assert.equal((await detail(baseUrl, handoffId)).body.hygieneMessages.length, 1, 'the words were in play');
  const routed = await api(baseUrl, 'POST', `/api/tc/checkout/${handoffId}/route?office=roland`, { destination: 'pipeline', status: 'presented', note: '' });
  assert.equal(routed.status, 200, JSON.stringify(routed.body));
  assert.equal((await ack(baseUrl, handoffId, 'roland', shown(msgIds(db)))).status, 200);
  const answered = await api(baseUrl, 'POST', `/api/tc/checkout/${handoffId}/outcome?office=roland`, { outcome: 'not_scheduled', note: '' });
  assert.ok([200, 400].includes(answered.status), JSON.stringify(answered.body));

  assert.ok(db.table('tc_cases').length >= 1, 'a case was made');
  assert.ok(db.table('tc_case_events').length >= 1, 'and its timeline written');
  for (const table of ['tc_cases', 'tc_case_events', 'tc_case_phases', 'tc_case_items', 'tc_messages', 'tc_communications', 'tc_followups', 'tc_checkout_handoffs', 'tc_hygiene_intakes', 'audit_log']) {
    assertNoWords(db.table(table), table);
  }
  assert.deepEqual(odCalls, [], 'no Open Dental call');
});

// ── the block's own read ───────────────────────────────────────────────────

test("GET /:id/hygiene-messages: the detail's list exactly; audited without the words; office-scoped; not for the hygiene role", async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { office: 'roland', aptNum: 900003 });
  seedVisit(db, { office: 'valley', aptNum: 900003, patNum: 7115 });
  await hygSend(db, { office: 'roland', aptNum: 900003 });
  const roland = await scheduleCard(db, { office: 'roland', aptNum: 900003 });
  const valley = await scheduleCard(db, { office: 'valley', aptNum: 900003, patNum: 7115 });
  const read = (baseUrl, id, office = 'roland') => api(baseUrl, 'GET', `/api/tc/checkout/${id}/hygiene-messages?office=${office}`);

  const app = await tcApp(t, db);
  const before = auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'READ').length;
  const res = await read(app.baseUrl, roland);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const parsed = contract.TcHygieneMessagesResponse.parse(res.body);
  assert.deepEqual(parsed.messages, (await detail(app.baseUrl, roland)).body.hygieneMessages);
  assert.deepEqual(parsed.messages.map((m) => m.body), [WORDS]);
  const reads = auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'READ');
  assert.equal(reads.length, before + 2, 'one READ for this route, one for the detail');
  assert.deepEqual([...new Set(reads.map((a) => a.source_ref))], [`checkout:${roland}`]);
  assertNoWords(auditRows(db), 'the audit trail');

  // Valley's card for the same AptNum: its own (empty) list, and no READ row.
  assert.deepEqual((await read(app.baseUrl, valley, 'valley')).body.messages, []);
  assert.equal(auditRows(db).filter((a) => a.resource_type === 'hyg_checkout_message' && a.action === 'READ').length, before + 2);
  // Another office's card id is a 404, both directions.
  assert.equal((await read(app.baseUrl, valley, 'roland')).status, 404);
  assert.equal((await read(app.baseUrl, roland, 'valley')).status, 404);
  assert.equal((await read(app.baseUrl, 'not-a-uuid')).status, 400);
  await app.close();

  const hyg = await tcApp(t, db, 'hygiene');
  assert.equal((await read(hyg.baseUrl, roland)).status, 403);
});

// ── review round 1 ─────────────────────────────────────────────────────────

test('a message committed after the page read, before the press: stays unseen, comes back unseen, and the hygiene side never says "Seen by checkout" for it', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { aptNum: 900003 });
  await hygSend(db, { aptNum: 900003, words: 'HM1TC on screen' });
  const cardId = await scheduleCard(db, { aptNum: 900003 });
  let app = await tcApp(t, db);
  // The page's read: what the person is shown.
  const read = await api(app.baseUrl, 'GET', `/api/tc/checkout/${cardId}/hygiene-messages?office=roland`);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const onScreen = read.body.messages.filter((m) => m.acknowledgedAt === null).map((m) => m.messageId);
  assert.equal(onScreen.length, 1);
  await app.close();

  // The hygienist sends another before the press; it was never on screen.
  await hygSend(db, { aptNum: 900003, words: 'HM1TC arrived after the read', at: new Date(SENT_AT.getTime() + 60000) });
  app = await tcApp(t, db);
  const res = await ack(app.baseUrl, cardId, 'roland', shown(onScreen));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.acknowledged, 1);
  const byBody = Object.fromEntries(res.body.messages.map((m) => [m.body, m.acknowledgedAt]));
  assert.equal(byBody['HM1TC on screen'], NOW.toISOString());
  assert.equal(byBody['HM1TC arrived after the read'], null, 'a message the person was never shown is not marked seen');
  assert.deepEqual((await list(app.baseUrl)).hygieneMessages, { [cardId]: { unacknowledged: 1, total: 2 } }, 'the pill stays prominent');

  // The same press again changes nothing.
  const again = await ack(app.baseUrl, cardId, 'roland', shown(onScreen));
  assert.equal(again.body.acknowledged, 0);
  assert.deepEqual(again.body.messages, res.body.messages);
  await app.close();

  // The hygienist's side: "Seen by checkout" only for the one that was shown.
  const hyg = await hygRead(db, { aptNum: 900003 });
  const seen = Object.fromEntries(hyg.messages.map((m) => [m.body, m.acknowledgedAt]));
  assert.equal(seen['HM1TC on screen'], NOW.toISOString());
  assert.equal(seen['HM1TC arrived after the read'], null);
});

test('"Got it" while a message commits mid-press (after the UPDATE ran): no false 500; the new one waits unseen', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  const visitId = seedVisit(db, { aptNum: 900003 });
  await hygSend(db, { aptNum: 900003, words: 'HM1TC pressed on' });
  const cardId = await scheduleCard(db, { aptNum: 900003 });
  const onScreen = msgIds(db);
  const { baseUrl } = await tcApp(t, db);
  let landed = false;
  db.onQuery(/^COMMIT$/, () => {
    if (!landed) {
      landed = true;
      db.table('hyg_checkout_messages').push({
        message_id: randomUUID(), office_id: 'roland', visit_id: visitId, apt_num: 900003,
        author_email: 'hygienist@carein.ai', body: 'HM1TC mid-press', created_at: new Date(SENT_AT.getTime() + 60000),
        acknowledged_at: null, acknowledged_by: null,
      });
    }
    return { rows: [], rowCount: 0 };
  });
  const res = await ack(baseUrl, cardId, 'roland', shown(onScreen));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.acknowledged, 1);
  const byBody = Object.fromEntries(res.body.messages.map((m) => [m.body, m.acknowledgedAt]));
  assert.equal(byBody['HM1TC pressed on'], NOW.toISOString());
  assert.equal(byBody['HM1TC mid-press'], null, 'a message the press never saw is not marked seen');
  assert.deepEqual((await list(baseUrl)).hygieneMessages, { [cardId]: { unacknowledged: 1, total: 2 } });
});

test('a malformed roster row costs only its name (the email shows), never the card read', async (t) => {
  switchCheckout(t);
  const db = new FakeTenantDb();
  seedVisit(db, { aptNum: 900003 });
  await hygSend(db, { aptNum: 900003 });
  db.table('hyg_staff').push({ id: randomUUID(), office: 'roland', full_name: 'Synthetic Broken', sign_in_ids: '{not json', active: true });
  const cardId = await scheduleCard(db, { aptNum: 900003 });
  const { baseUrl } = await tcApp(t, db);
  const d = await detail(baseUrl, cardId);
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.deepEqual(d.body.hygieneMessages.map((m) => m.authorName), ['hygienist@carein.ai']);
});
