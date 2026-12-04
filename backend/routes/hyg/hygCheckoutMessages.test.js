'use strict';

/**
 * HM-1 — the private "Message to checkout", hygiene side.
 *
 *   GET  /api/hyg/visit/:aptNum/checkout-messages   this visit's messages,
 *        newest first, whether its checkout card exists yet, and "seen";
 *        audited; works before the visit or the card exists.
 *   POST /api/hyg/visit/:aptNum/checkout-messages   { body } only, .strict():
 *        stored with the STORED visit's office, visit and appointment and the
 *        SSO author; empty / blank / over 1000 / extra keys are 400s that name
 *        the reason; no visit yet is a 404; the row and its audit share one
 *        transaction; the audit carries ids, office, actor, time — never words.
 *   roles    a role without hyg.write is refused (403) and nothing is stored.
 *   offices  the office is the request's, checked by the module gate; another
 *            office's visit with the same AptNum is never this one's.
 *   no OD    the fake Open Dental client is never called.
 *
 * The NEVERs on the chart / Router / handoff path are
 * hygCheckoutMessagesNever.test.js. Synthetic text only; test patients only.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');

const registry = require('../../platform/registry');
const tcCheckout = require('../../config/tcCheckout');
const contract = require('../../tc/contract.gen.cjs');
const { bootHygApp, api } = require('./hygTestUtils');
const { FakeTenantDb } = require('../tc/tcTestUtils');

const DATE = '2026-12-02';
const BODY = 'HM1PIN synthetic heads-up: running ten minutes behind';

function switchCheckout(t, byOffice = { roland: true, valley: true }) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_checkout_enabled' ? { key, value: byOffice, updated_at: new Date(), updated_by: null } : null;
  tcCheckout.resetCacheForTests();
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcCheckout.resetCacheForTests();
  });
}

async function boot(t, opts = {}) {
  const db = opts.db || new FakeTenantDb();
  const app = await bootHygApp({ hygOffices: ['roland', 'valley'], ...opts, db });
  t.after(() => app.close());
  return { ...app, db };
}

function seedVisit(db, { office = 'roland', aptNum = 900001, patNum = 12827 } = {}) {
  const visitId = randomUUID();
  db.table('hyg_visit').push({ visit_id: visitId, office, apt_num: aptNum, pat_num: patNum, visit_date: DATE });
  return visitId;
}

const url = (aptNum = 900001, office = 'roland') => `/api/hyg/visit/${aptNum}/checkout-messages?office=${office}`;
const send = (app, body, aptNum, office) => api(app.baseUrl, 'POST', url(aptNum, office), { body });
const read = (app, aptNum, office) => api(app.baseUrl, 'GET', url(aptNum, office));
const messages = (db) => db.table('hyg_checkout_messages');
const audits = (db) => db.table('audit_log').filter((r) => r.resource_type === 'hyg_checkout_message');

test('send before any checkout card exists: stored with the visit\'s keys and the SSO author; the answer says no card yet', async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  const visitId = seedVisit(app.db);

  const res = await send(app, { body: `  ${BODY}  ` });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const parsed = contract.HygCheckoutMessagesResponse.parse(res.body);
  assert.equal(parsed.cardExists, false);
  assert.equal(parsed.messages.length, 1);
  assert.equal(parsed.messages[0].body, BODY, 'trimmed, otherwise the words as typed');
  assert.equal(parsed.messages[0].acknowledgedAt, null);

  const [row] = messages(app.db);
  assert.equal(row.office_id, 'roland');
  assert.equal(row.visit_id, visitId);
  assert.equal(row.apt_num, 900001);
  assert.equal(row.author_email, 'hygienist@carein.ai');
  assert.equal(row.body, BODY);
  assert.equal(row.acknowledged_at ?? null, null);
  assert.equal(row.acknowledged_by ?? null, null);

  // The audit: ids, office, actor, time — the words appear nowhere in it.
  const created = audits(app.db).filter((a) => a.action === 'CREATE');
  assert.equal(created.length, 1);
  assert.equal(created[0].resource_id, row.message_id);
  assert.equal(created[0].office, 'roland');
  assert.equal(created[0].source_ref, 'hyg_visit:900001');
  assert.ok(!JSON.stringify(app.db.table('audit_log')).includes('HM1PIN'), 'no audit row carries the words');

  assert.equal(app.od.calls.length, 0, 'no Open Dental read');
  assert.equal(app.od.writes.length, 0, 'no Open Dental write');
});

test('GET: newest first, "seen" read back, card state, audited; works before the visit exists', async (t) => {
  switchCheckout(t);
  const app = await boot(t);

  // No visit yet: nothing to show, nothing invented.
  let res = await read(app);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.messages, []);
  assert.equal(res.body.cardExists, false);

  const visitId = seedVisit(app.db);
  messages(app.db).push(
    { message_id: randomUUID(), office_id: 'roland', visit_id: visitId, apt_num: 900001, author_email: 'hygienist@carein.ai', body: 'Older', created_at: new Date(Date.now() - 120000), acknowledged_at: new Date(Date.now() - 60000), acknowledged_by: 'tc@carein.ai' },
    { message_id: randomUUID(), office_id: 'roland', visit_id: visitId, apt_num: 900001, author_email: 'hygienist@carein.ai', body: 'Newer', created_at: new Date(Date.now() - 30000), acknowledged_at: null, acknowledged_by: null }
  );
  // The visit's own checkout card (the hygiene handoff's key).
  app.db.table('tc_checkout_handoffs').push({ handoff_id: randomUUID(), office_id: 'roland', source_key: `hyg-visit:${visitId}:checkout`, origin_apt_num: null, visit_date: DATE, status: 'open' });

  res = await read(app);
  const parsed = contract.HygCheckoutMessagesResponse.parse(res.body);
  assert.deepEqual(parsed.messages.map((m) => m.body), ['Newer', 'Older']);
  assert.equal(parsed.messages[1].acknowledgedBy, 'tc@carein.ai', '"Seen by checkout" is the stored acknowledgement');
  assert.ok(parsed.messages[1].acknowledgedAt);
  assert.equal(parsed.messages[0].acknowledgedAt, null);
  assert.equal(parsed.cardExists, true);
  assert.equal(audits(app.db).filter((a) => a.action === 'READ').length, 2, 'every read is audited, even an empty one');
  assert.equal(app.od.calls.length, 0);
});

test('no visit yet: POST is a 404 VISIT_NOT_FOUND and stores nothing (the page opens the visit first)', async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  const res = await send(app, { body: BODY });
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'VISIT_NOT_FOUND');
  assert.equal(messages(app.db).length, 0);
  assert.equal(audits(app.db).length, 0);
});

test('400 with a named reason: empty, blank, over 1000, extra keys (office, visit, author, card) — nothing stored', async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  seedVisit(app.db);

  const cases = [
    [{ body: '' }, 'body', contract.HYG_CHECKOUT_MESSAGE_EMPTY],
    [{ body: '    ' }, 'body', contract.HYG_CHECKOUT_MESSAGE_EMPTY],
    [{ body: 'x'.repeat(1001) }, 'body', contract.HYG_CHECKOUT_MESSAGE_TOO_LONG],
    [{}, 'body', null],
    [{ body: 'x', office: 'valley' }, 'office', null],
    [{ body: 'x', visitId: randomUUID() }, 'visitId', null],
    [{ body: 'x', authorEmail: 'someone@else' }, 'authorEmail', null],
    [{ body: 'x', handoffId: randomUUID() }, 'handoffId', null],
    [{ body: 'x', aptNum: 900002 }, 'aptNum', null],
  ];
  for (const [body, field, message] of cases) {
    const res = await send(app, body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(res.body.code, 'INVALID_BODY');
    assert.equal(res.body.field, field, JSON.stringify(res.body));
    if (message) assert.match(res.body.error, new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.equal(messages(app.db).length, 0);

  // Exactly 1000 is accepted.
  const max = await send(app, { body: 'y'.repeat(1000) });
  assert.equal(max.status, 201, JSON.stringify(max.body));
});

for (const role of ['tc', 'reviewer', 'doctor', 'rcm_biller']) {
  test(`role ${role} (no hyg.write) is refused 403 and stores nothing`, async (t) => {
    switchCheckout(t);
    const app = await boot(t, { role });
    seedVisit(app.db);
    const res = await send(app, { body: BODY });
    assert.equal(res.status, 403, JSON.stringify(res.body));
    assert.equal(messages(app.db).length, 0);
  });
}

test('the hygiene role holds hyg.write and may send', async (t) => {
  switchCheckout(t);
  const app = await boot(t, { role: 'hygiene' });
  seedVisit(app.db);
  assert.equal((await send(app, { body: BODY })).status, 201);
});

test('checkout switched off for the office: 403 CHECKOUT_DISABLED, nothing stored', async (t) => {
  switchCheckout(t, { roland: false, valley: true });
  const app = await boot(t);
  seedVisit(app.db);
  const res = await send(app, { body: BODY });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'CHECKOUT_DISABLED');
  assert.equal((await read(app)).status, 403);
  assert.equal(messages(app.db).length, 0);
});

test("cross-office: valley's request never reaches roland's visit with the same AptNum, and the reverse", async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  const rolandVisit = seedVisit(app.db, { office: 'roland' });

  // Valley has no visit for 900001: a 404, and roland's visit is untouched.
  const cross = await send(app, { body: 'valley words' }, 900001, 'valley');
  assert.equal(cross.status, 404);
  assert.equal(messages(app.db).length, 0);

  // Each office's message lands on its own visit and reads back only there.
  const valleyVisit = seedVisit(app.db, { office: 'valley', patNum: 7115 });
  assert.equal((await send(app, { body: 'roland words' }, 900001, 'roland')).status, 201);
  assert.equal((await send(app, { body: 'valley words' }, 900001, 'valley')).status, 201);
  const byOffice = Object.fromEntries(messages(app.db).map((r) => [r.office_id, r.visit_id]));
  assert.deepEqual(byOffice, { roland: rolandVisit, valley: valleyVisit });
  assert.deepEqual((await read(app, 900001, 'roland')).body.messages.map((m) => m.body), ['roland words']);
  assert.deepEqual((await read(app, 900001, 'valley')).body.messages.map((m) => m.body), ['valley words']);
});

test('the message and its audit share ONE transaction: a failed audit rolls the insert back (fail closed)', async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  seedVisit(app.db);
  app.db.onQuery(/^INSERT INTO audit_log/i, () => {
    throw new Error('audit store unreachable');
  });
  const res = await send(app, { body: BODY });
  assert.equal(res.status, 500);
  assert.equal(res.body.code, 'AUDIT_FAILED');
  // The fake's BEGIN/ROLLBACK are no-ops, so prove the order Postgres would
  // honour: the insert ran inside BEGIN, and the transaction ROLLED BACK — no COMMIT.
  const order = app.db.log.map((l) => l.sql).filter((s) => /^(BEGIN|COMMIT|ROLLBACK)$|^INSERT INTO (hyg_checkout_messages|audit_log)/.test(s));
  assert.deepEqual(
    order.map((s) => s.split(' (')[0]),
    ['BEGIN', 'INSERT INTO hyg_checkout_messages', 'INSERT INTO audit_log', 'ROLLBACK']
  );
});

test('a bad AptNum is a 400; the words never appear in a URL the client builds', async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  assert.equal((await api(app.baseUrl, 'GET', '/api/hyg/visit/abc/checkout-messages?office=roland')).status, 400);
  assert.equal((await api(app.baseUrl, 'POST', '/api/hyg/visit/0/checkout-messages?office=roland', { body: { body: 'x' } })).status, 400);
});
