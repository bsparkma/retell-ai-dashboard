'use strict';

/**
 * RF-2 on the hygiene visit (feature/referral-requested-items):
 *
 *   - the chairside picker's directory carries each entry's requestedItems
 *   - POST /api/hyg/visit/:aptNum/referral takes requestedItemsConfirmed: kept
 *     when it is the chosen entry's, a 400 (nothing created) when it is not
 *   - it warns, never blocks: create + submit with everything unticked lands
 *     pending_signoff
 *   - the visit's referral list carries requestedItems (live) and
 *     requestedItemsConfirmed
 *   - zero Open Dental on these calls (the visit's own open/read is the
 *     harness, before the count is taken)
 *
 * The composite fake is hygReferral.test.js's (hyg SQL → FakeHygDb, TC SQL →
 * FakeTenantDb). Test patient 12827 (roland) only; practices invented.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');

const registry = require('../../platform/registry');
const tcReferrals = require('../../config/tcReferrals');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');
const { FakeTenantDb } = require('../tc/tcTestUtils');

const DATE = '2026-09-08';
const Q = `?office=roland&date=${DATE}`;
const REF = '/api/hyg/visit/900001/referral?office=roland';

class CompositeDb extends FakeHygDb {
  constructor() {
    super();
    this.tc = new FakeTenantDb();
  }

  async query(sql, params = []) {
    const text = String(sql).trim();
    if (/^BEGIN$/i.test(text)) {
      this.snapshot = new Map([...this.tc.tables].map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
      return { rows: [], rowCount: 0 };
    }
    if (/^ROLLBACK$/i.test(text)) {
      for (const [k, live] of this.tc.tables) {
        const before = (this.snapshot && this.snapshot.get(k)) || [];
        live.length = 0;
        live.push(...before);
      }
      return { rows: [], rowCount: 0 };
    }
    if (/^COMMIT$/i.test(text) || /\btc_(referral|cases|provider_directory)/i.test(text)) {
      return this.tc.query(sql, params);
    }
    return super.query(sql, params);
  }

  async connect() {
    return { query: (sql, params) => this.query(sql, params), release() {} };
  }
}

function od() {
  return new FakeOd(
    {
      '/appointments': [apptRow({ AptNum: 900001, PatNum: 12827, AptDateTime: `${DATE} 08:00:00` })],
      '/operatories': [operatoryRow()],
      '/appointmenttypes': [{ AppointmentTypeNum: 3, AppointmentTypeName: 'Prophy Adult' }],
      '/providers': [
        { ProvNum: 1, Abbr: 'DOC1' },
        { ProvNum: 7, Abbr: 'HYG1' },
      ],
      '/patients/12827': patientRow(),
      '/procedurelogs': [],
      '/procedurelogs/GroupNotes': [],
    },
    { writes: {} }
  );
}

function switchReferrals(t) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_referrals_enabled' ? { key, value: { roland: true }, updated_at: new Date(), updated_by: null } : null;
  tcReferrals.resetCacheForTests();
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcReferrals.resetCacheForTests();
  });
}

async function boot(t) {
  const db = new CompositeDb();
  const client = od();
  const app = await bootHygApp({ modules: ['hyg', 'tc'], db, od: client });
  t.after(() => app.close());
  return { ...app, db, client };
}

async function openVisit(app) {
  assert.equal((await api(app.baseUrl, 'POST', `/api/hyg/visit/900001/open${Q}`)).status, 200);
  assert.equal((await api(app.baseUrl, 'GET', `/api/hyg/visit/900001${Q}`)).status, 200);
}

function seedEntry(db, requestedItems) {
  const row = {
    entry_id: randomUUID(),
    office_id: 'roland',
    practice_name: 'Sample Lakeside Periodontics',
    specialist_name: '',
    specialty: 'Periodontics',
    active: true,
    requested_items: requestedItems,
  };
  db.tc.table('tc_referral_directory').push(row);
  return row;
}

const BODY = { reason: 'Deep pockets #30, perio evaluation', teeth: [30], urgency: 'soon' };

test('hyg: the picker, the create, the 400, the warning-not-block, and the visit list — zero Open Dental', async (t) => {
  switchReferrals(t);
  const app = await boot(t);
  await openVisit(app);
  const entry = seedEntry(app.db, ['bitewings', 'perio_chart', 'panoramic']);
  const odBefore = app.client.calls.length;

  const dir = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001/referral-directory?office=roland');
  assert.equal(dir.status, 200, JSON.stringify(dir.body));
  assert.deepEqual(dir.body.entries[0].requestedItems, ['bitewings', 'panoramic', 'perio_chart'], 'the fixed order');

  const stray = await api(app.baseUrl, 'POST', REF, {
    body: { ...BODY, directoryEntryId: entry.entry_id, requestedItemsConfirmed: ['cbct'] },
  });
  assert.equal(stray.status, 400);
  assert.equal(stray.body.code, 'REQUESTED_ITEM_NOT_ASKED');
  assert.equal(app.db.tc.table('tc_referrals').length, 0, 'nothing created');

  const ok = await api(app.baseUrl, 'POST', REF, {
    body: { ...BODY, directoryEntryId: entry.entry_id, requestedItemsConfirmed: ['perio_chart'] },
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.referral.status, 'pending_signoff', 'submitted with two items unticked');
  assert.deepEqual(ok.body.referral.requestedItemsConfirmed, ['perio_chart']);
  assert.deepEqual(ok.body.referral.requestedItems, ['bitewings', 'panoramic', 'perio_chart']);

  // Nothing ticked at all: still lands for sign-off.
  const none = await api(app.baseUrl, 'POST', REF, { body: { ...BODY, directoryEntryId: entry.entry_id } });
  assert.equal(none.status, 201);
  assert.equal(none.body.referral.status, 'pending_signoff');

  const list = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001/referrals?office=roland');
  const mine = list.body.referrals.find((r) => r.referralId === ok.body.referral.referralId);
  assert.deepEqual(mine.requestedItems, ['bitewings', 'panoramic', 'perio_chart']);
  assert.deepEqual(mine.requestedItemsConfirmed, ['perio_chart']);

  assert.equal(app.client.calls.length, odBefore, 'no Open Dental request on any RF-2 call');
});
