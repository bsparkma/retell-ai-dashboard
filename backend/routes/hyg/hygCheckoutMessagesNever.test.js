'use strict';

/**
 * HM-1 — the NEVERs. A "Message to checkout" is private to the checkout team:
 *
 *   - sending one leaves the slip draft, the treatment items, the staged writes
 *     and their preview fingerprints exactly as they were — it is its own
 *     action, never part of the note/Router confirm;
 *   - its words never reach the visit as served, the visit note or its
 *     preview, the Router lines or the Router PDF bytes, the TC handoff
 *     payload, or any Open Dental request (read or write) — proven on a full
 *     visit that is staged, previewed, checkout-alerted and SENT with a message
 *     on it;
 *   - STATICALLY: only the files that serve the feature name the table or its
 *     store, so nothing on the chart, Router, handoff, case, timeline, commlog,
 *     email or SMS path can read it.
 *
 * The hyg suite's database is a fake; this feature's SQL (and the CO-7 card
 * lookup) goes to the TC fake, the CompositeDb shape hygRxNeverToOd.test.js
 * uses, so no shared test utility is edited.
 *
 * Test patients only: roland 12827 ("Test 2, Stedi"). Synthetic text only.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const registry = require('../../platform/registry');
const tcCheckout = require('../../config/tcCheckout');
const composer = require('../../services/hyg/stagedWriteComposer');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');
const { FakeTenantDb } = require('../tc/tcTestUtils');
require('../../platform/officeSettingsTestUtils').mirrorPlatformStubIntoOfficeSettings(registry);

const DATE = '2026-12-02';
const Q = '?office=roland&date=' + DATE;
const MSG = '/api/hyg/visit/900001/checkout-messages?office=roland';
const HANDOFF_ID = '5d2a7e10-0000-4000-8000-0000000000e1';

// Distinctive, so a hit anywhere is unambiguous.
const WORDS = 'HM1NEVER synthetic: please ask about the ride home';
const NEEDLES = ['HM1NEVER', 'ride home'];

const CROWN = {
  teeth: [3],
  code: 'Crown',
  category: 'Restorative',
  surfaces: ['O'],
  dx: ['D'],
  priority: 'urgent',
  motivation: ['pain'],
  status: 'proposed',
  scheduleNext: true,
  photos: [],
};

/** Hyg SQL to the hyg fake; this feature's tables and the CO-7 card lookup to the TC fake. */
class MsgDb extends FakeHygDb {
  constructor() {
    super();
    this.tc = new FakeTenantDb();
  }

  /** hyg_visit.visit_id is a uuid in Postgres; the store refuses anything else, so mint real ones. */
  nextId(prefix) {
    if (prefix === 'visit') {
      this.seq += 1;
      return `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`;
    }
    return super.nextId(prefix);
  }

  async query(sql, params = []) {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text)) return { rows: [], rowCount: 0 };
    if (/\b(hyg_checkout_messages|tc_checkout_handoffs)\b/.test(text)) return this.tc.query(sql, params);
    // The CO-7 card lookup's visit read (services/hyg/checkoutQuestions.cardsForAptNums).
    if (/^SELECT visit_id, apt_num FROM hyg_visit WHERE office = \$1 AND apt_num = ANY\(\$2\)$/.test(text)) {
      const [office, apts] = params;
      const rows = this.hyg_visit
        .filter((v) => v.office === office && apts.map(Number).includes(Number(v.apt_num)))
        .map((v) => ({ visit_id: v.visit_id, apt_num: v.apt_num }));
      return { rows, rowCount: rows.length };
    }
    return super.query(sql, params);
  }

  async connect() {
    return { query: (sql, params) => this.query(sql, params), release() {} };
  }
}

function od() {
  const client = new FakeOd(
    {
      '/appointments': [apptRow({ AptNum: 900001, PatNum: 12827, AptDateTime: DATE + ' 08:00:00' })],
      '/operatories': [operatoryRow()],
      '/appointmenttypes': [{ AppointmentTypeNum: 3, AppointmentTypeName: 'Prophy Adult' }],
      '/providers': [
        { ProvNum: 1, Abbr: 'DOC1' },
        { ProvNum: 7, Abbr: 'HYG1' },
      ],
      '/patients/12827': patientRow(),
      '/procedurelogs': [{ ProcNum: 5001 }],
      '/procedurelogs/GroupNotes': [],
      '/definitions': [
        { DefNum: 401, ItemName: 'ODHQ' },
        { DefNum: 473, ItemName: 'Routers' },
      ],
    },
    { writes: {} }
  );
  let nextProcNum = 60001;
  client.writeRoutes = {
    '/procedurelogs/GroupNote': (body) => {
      const procNum = nextProcNum++;
      client.routes['/procedurelogs/GroupNotes'] = [
        ...client.routes['/procedurelogs/GroupNotes'],
        {
          ProcNum: procNum,
          PatNum: body.PatNum,
          ProcNums: body.ProcNums,
          ProvNum: body.ProvNum,
          isSigned: false,
          Note: String(body.Note).replace(/\n/g, '\r\n'),
        },
      ];
      return { ok: true, status: 200, data: { ProcNum: procNum } };
    },
    '/documents/Upload': { ok: true, status: 200, data: { DocNum: 4711 } },
  };
  return client;
}

function switchCheckout(t) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (k) =>
    k === 'tc_checkout_enabled' ? { key: k, value: { roland: true }, updated_at: new Date(), updated_by: null } : orig(k);
  tcCheckout.resetCacheForTests();
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcCheckout.resetCacheForTests();
  });
}

function recordingTc() {
  const calls = [];
  return {
    calls,
    submit: async (_req, { office, body }) => {
      calls.push({ office, body });
      return { ok: true, handoffId: HANDOFF_ID, replayed: calls.length > 1, final: body.final === true };
    },
  };
}

async function boot(t, opts = {}) {
  const db = new MsgDb();
  const client = opts.od || od();
  const app = await bootHygApp({ db, od: client, ...opts });
  t.after(() => app.close());
  return { ...app, db, client };
}

/** Open the visit and add a crown, as a hygienist would. */
async function openVisit(app) {
  const opened = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/open' + Q);
  assert.equal(opened.status, 200, JSON.stringify(opened.body));
  const added = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: CROWN });
  assert.equal(added.status, 201, JSON.stringify(added.body));
}

function assertNoNeedle(haystack, where) {
  const text = typeof haystack === 'string' ? haystack : JSON.stringify(haystack);
  for (const n of NEEDLES) assert.ok(!text.includes(n), `${where} must not carry "${n}"`);
}

test('sending a message leaves the slip draft, the items, the staged writes and their fingerprints untouched', async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  await openVisit(app);
  const page = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q);
  const slip = { ...page.body.visit.slip, frontDeskNote: 'Synthetic front desk note', financialNote: 'Synthetic estimate' };
  assert.equal((await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q, { body: { slip } })).status, 200);
  for (const kind of ['note', 'router']) {
    const staged = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q, { body: { kind } });
    assert.equal(staged.status, 201, `${kind}: ${JSON.stringify(staged.body)}`);
  }
  const before = (await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q)).body.visit;
  const rowsBefore = JSON.stringify({ v: app.db.hyg_visit, i: app.db.hyg_treatment_item, w: app.db.hyg_staged_write });
  const statementsBefore = app.db.statements.length;

  const sent = await api(app.baseUrl, 'POST', MSG, { body: { body: WORDS } });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));

  // Not one statement this send ran wrote to the visit's own tables.
  const ran = app.db.statements.slice(statementsBefore).join('\n');
  assert.ok(!/(INSERT INTO|UPDATE|DELETE FROM) hyg_(visit|treatment_item|staged_write)\b/i.test(ran), ran);
  assert.equal(JSON.stringify({ v: app.db.hyg_visit, i: app.db.hyg_treatment_item, w: app.db.hyg_staged_write }), rowsBefore);

  const after = (await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q)).body.visit;
  assert.deepEqual(after.slip, before.slip, 'the slip draft is the one before the message');
  assert.deepEqual(after.items, before.items);
  assert.deepEqual(
    after.stagedWrites.map((w) => [w.kind, w.state, w.previewFingerprint, JSON.stringify(w.preview)]),
    before.stagedWrites.map((w) => [w.kind, w.state, w.previewFingerprint, JSON.stringify(w.preview)]),
    'the staged writes and their fingerprints are the ones before the message'
  );
  assert.equal(after.updatedAt, before.updatedAt, 'the visit was not touched');
});

test('a staged or sent note never blocks a message', async (t) => {
  switchCheckout(t);
  const app = await boot(t);
  await openVisit(app);
  const staged = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q, { body: { kind: 'note' } });
  assert.equal(staged.status, 201);
  const whileStaged = await api(app.baseUrl, 'POST', MSG, { body: { body: 'while staged' } });
  assert.equal(whileStaged.status, 201, JSON.stringify(whileStaged.body));
  const confirm = staged.body.visit.stagedWrites.map((w) => ({ kind: w.kind, previewFingerprint: w.previewFingerprint }));
  assert.equal((await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/send' + Q, { body: { confirm } })).status, 200);
  assert.equal((await api(app.baseUrl, 'POST', MSG, { body: { body: 'after it was sent' } })).status, 201);
  const list = await api(app.baseUrl, 'GET', MSG);
  assert.deepEqual(list.body.messages.map((m) => m.body), ['after it was sent', 'while staged']);
});

test('PIN: a full visit with a message on it — the words reach no preview, no composer output, no handoff payload and no Open Dental request', async (t) => {
  switchCheckout(t);
  const tc = recordingTc();
  const client = od();
  const app = await boot(t, { od: client, checkoutSubmit: tc.submit });
  await openVisit(app);

  const page = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q);
  const slip = { ...page.body.visit.slip, frontDeskNote: 'Synthetic front desk note', financialNote: 'Synthetic estimate' };
  assert.equal((await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q, { body: { slip } })).status, 200);

  // The message, sent early (before any card).
  const msg = await api(app.baseUrl, 'POST', MSG, { body: { body: WORDS } });
  assert.equal(msg.status, 201, JSON.stringify(msg.body));
  assert.equal(msg.body.cardExists, false);

  // 1. The visit as served — what the composer and the Send read.
  const served = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q);
  assertNoNeedle(served.body, 'the visit page');

  // 2. The early checkout alert: the TC handoff payload.
  const alert = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/checkout/alert?office=roland', { body: {} });
  assert.equal(alert.status, 200, JSON.stringify(alert.body));
  assert.ok(tc.calls.length >= 1, 'the handoff really was sent');

  // 3. Every chart write this visit can stage, and the stored rows.
  let staged = null;
  for (const kind of ['note', 'router']) {
    staged = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q, { body: { kind } });
    assert.equal(staged.status, 201, `${kind}: ${JSON.stringify(staged.body)}`);
  }
  for (const w of staged.body.visit.stagedWrites) assertNoNeedle(w, `the ${w.kind} staged write (its preview)`);
  for (const row of app.db.hyg_staged_write) {
    assertNoNeedle({ preview: row.preview, payload: row.payload, summary: row.summary, title: row.title }, `the stored ${row.kind} row`);
  }

  // 4. The composer, run directly on the stored visit, for every kind it builds.
  for (const kind of ['note', 'router', 'tc-handoff']) {
    const out = composer.compose(kind, { visit: served.body.visit, items: served.body.visit.items, actor: 'hygienist@carein.ai' });
    assertNoNeedle(out, `composer(${kind})`);
  }

  // 5. Send it all, for real, through the fake Open Dental.
  const confirm = staged.body.visit.stagedWrites.map((w) => ({ kind: w.kind, previewFingerprint: w.previewFingerprint }));
  const sent = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/send' + Q, { body: { confirm } });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.ok(client.writes.length >= 2, 'the note and the router really were written');
  assertNoNeedle(client.writes, 'an Open Dental write');
  assertNoNeedle(client.calls, 'an Open Dental read');
  // The Router PDF goes up as base64: decode every long base64 string and look inside.
  let pdfs = 0;
  for (const w of client.writes) {
    for (const v of Object.values(w[3] || {})) {
      if (typeof v === 'string' && v.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(v)) {
        pdfs += 1;
        assertNoNeedle(Buffer.from(v, 'base64').toString('latin1'), 'the uploaded Router PDF');
      }
    }
  }
  assert.ok(pdfs >= 1, 'the Router PDF bytes were inspected');

  // 6. Every TC handoff this visit sent (the alert and the Send's final update).
  assertNoNeedle(tc.calls, 'the TC handoff payload');

  // 7. No audit row, no log line we control, carries the words.
  assertNoNeedle(app.db.audit, 'the audit trail');

  // Positive control: the words WERE in play — the message is stored and served to its own reader.
  const mine = await api(app.baseUrl, 'GET', MSG);
  assert.ok(JSON.stringify(mine.body).includes('HM1NEVER'));
});

test('PIN (static): only the files that serve the feature name the table or its store', () => {
  const root = path.join(__dirname, '..', '..');
  const allowed = new Set(
    [
      'migrations-tenant/1796600000000_hyg_checkout_messages.js',
      'services/hyg/checkoutMessageStore.js',
      'routes/hyg/visit.js',
      'routes/tc/checkout.js',
      'routes/tc/checkoutHygieneMessages.js',
      'scripts/hyg-checkout-messages-verify-queries.js',
    ].map((p) => path.join(root, p))
  );
  const hits = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(c?js|ts)$/.test(ent.name) && !/\.test\.js$/.test(ent.name)) {
        const src = fs.readFileSync(full, 'utf8');
        if (/hyg_checkout_messages|checkoutMessageStore|checkoutHygieneMessages/.test(src) && !allowed.has(full)) hits.push(path.relative(root, full));
      }
    }
  };
  walk(root);
  assert.deepEqual(hits, [], 'nothing else may read the messages');

  // And by name, the paths the brief lists: note, Router (lines and PDF), the
  // handoff, the case and its timeline, commlogs, email and SMS.
  for (const rel of [
    'services/hyg/stagedWriteComposer.js',
    'services/hyg/slipPdf.js',
    'services/hyg/sendVisit.js',
    'services/hyg/odWriter.js',
    'services/hyg/tcHandoffClient.js',
    'services/hyg/visitStore.js',
    'routes/tc/caseStore.js',
    'routes/tc/caseStatus.js',
    'routes/tc/checkoutRouting.js',
    'routes/tc/messages.js',
    'routes/tc/communications.js',
    'services/messaging/index.js',
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(!/hyg_checkout_messages|checkoutMessageStore|hygieneMessages/.test(src), `${rel} must not name the messages`);
  }
});
