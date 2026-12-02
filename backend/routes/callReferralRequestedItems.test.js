'use strict';

/**
 * RF-2 on POST /api/unified-calls/:id/referral (feature/referral-requested-items):
 *
 *   - requestedItemsConfirmed rides the same strict TcReferralInput: kept when
 *     it is the chosen entry's; a key it does not ask for is a 400 and nothing
 *     is created; a duplicate is a 400
 *   - "Save & submit" with items unticked still submits (warns, never blocks)
 *   - the call record is unchanged (no call-store field; no normalizeCall)
 *   - zero Open Dental: no office handle, no outbound HTTP
 *
 * The harness is callReferral.test.js's. Test patient 12827 (roland) only.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { beforeEach, afterEach } = test;
const express = require('express');
const { randomUUID } = require('node:crypto');

const router = require('./unifiedCalls');
const unifiedCallStore = require('../services/unifiedCallStore');
const tenantDb = require('../platform/tenantDb');
const registry = require('../platform/registry');
const odOffices = require('../config/odOffices');
const tcReferrals = require('../config/tcReferrals');
const { FakeTenantDb } = require('./tc/tcTestUtils');
require('../platform/officeSettingsTestUtils').mirrorPlatformStubIntoOfficeSettings(registry);

let server;
let baseUrl;
let db;
let odCalls;
const original = {};

function clearStore() {
  unifiedCallStore.calls.clear();
  unifiedCallStore.bySource.retell.clear();
  unifiedCallStore.bySource.mango.clear();
  unifiedCallStore.byDate.clear();
  unifiedCallStore.byCallerNumber.clear();
}

beforeEach(async () => {
  original.requestPersist = unifiedCallStore.requestPersist;
  original.withTenantDb = tenantDb.withTenantDb;
  original.getPlatformSetting = registry.getPlatformSetting;
  original.getOdOffice = odOffices.getOdOffice;
  original.fetch = globalThis.fetch;
  unifiedCallStore.requestPersist = () => {};
  clearStore();
  db = new FakeTenantDb();
  tenantDb.withTenantDb = async (_req, fn) => fn(db);
  registry.getPlatformSetting = async (key) =>
    key === 'tc_referrals_enabled' ? { key, value: { roland: true }, updated_at: new Date(), updated_by: null } : null;
  tcReferrals.resetCacheForTests();

  odCalls = [];
  odOffices.getOdOffice = (...args) => {
    odCalls.push(['getOdOffice', ...args]);
    throw new Error('Open Dental must not be reached');
  };
  const passFetch = original.fetch;
  globalThis.fetch = (input, init) => {
    const url = String(typeof input === 'string' ? input : input && input.url);
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url)) odCalls.push(['fetch', url]);
    return passFetch(input, init);
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { name: 'Front Desk', email: 'front@carein.ai' };
    req.userRole = 'office';
    req.tenant = { id: 'tenant-test', slug: 'carein', modules: ['voice', 'tc'] };
    next();
  });
  app.use('/api/unified-calls', router);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

afterEach(async () => {
  unifiedCallStore.requestPersist = original.requestPersist;
  tenantDb.withTenantDb = original.withTenantDb;
  registry.getPlatformSetting = original.getPlatformSetting;
  odOffices.getOdOffice = original.getOdOffice;
  globalThis.fetch = original.fetch;
  tcReferrals.resetCacheForTests();
  await new Promise((resolve) => server.close(resolve));
});

function seedCall(id) {
  return unifiedCallStore.addRetellCall({
    call_id: id,
    from_number: '+14795551414',
    start_timestamp: '2026-10-16T15:00:00.000Z',
    od_patient_id: 12827,
    od_patient_name: 'Test 2, Stedi',
    od_patient_office: 'roland',
  });
}

function seedEntry(requestedItems) {
  const row = {
    entry_id: randomUUID(),
    office_id: 'roland',
    practice_name: 'Sample Ridge Oral Surgery',
    specialist_name: '',
    specialty: 'Oral surgery',
    active: true,
    requested_items: requestedItems,
  };
  db.table('tc_referral_directory').push(row);
  return row;
}

async function post(id, body) {
  const res = await globalThis.fetch(`${baseUrl}/api/unified-calls/${id}/referral`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const REFERRAL = { reason: 'Impacted #17, extraction eval', teeth: [17], urgency: 'routine' };

test('call: a confirmed subset is kept; a stray key or a duplicate is a 400 and nothing is created', async () => {
  seedCall('call-rf2-1');
  const before = JSON.stringify(unifiedCallStore.getCall('call-rf2-1'));
  const entry = seedEntry(['panoramic', 'cbct', 'medical_history']);

  for (const requestedItemsConfirmed of [['photos'], ['cbct', 'cbct']]) {
    const r = await post('call-rf2-1', { referral: { ...REFERRAL, directoryEntryId: entry.entry_id, requestedItemsConfirmed } });
    assert.equal(r.status, 400, JSON.stringify(r.body));
  }
  assert.equal(db.table('tc_referrals').length, 0);

  const ok = await post('call-rf2-1', {
    referral: { ...REFERRAL, directoryEntryId: entry.entry_id, requestedItemsConfirmed: ['cbct', 'panoramic'] },
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.referral.requestedItemsConfirmed, ['panoramic', 'cbct']);
  assert.deepEqual(ok.body.referral.requestedItems, ['panoramic', 'cbct', 'medical_history']);

  // Save & submit with medical history unticked: submitted all the same.
  const sub = await post('call-rf2-1', {
    referral: { ...REFERRAL, directoryEntryId: entry.entry_id, requestedItemsConfirmed: ['cbct'] },
    submit: true,
  });
  assert.equal(sub.status, 201, JSON.stringify(sub.body));
  assert.notEqual(sub.body.referral.status, 'draft');

  assert.equal(JSON.stringify(unifiedCallStore.getCall('call-rf2-1')), before, 'the call record is unchanged');
  assert.deepEqual(odCalls, [], 'zero Open Dental');
});
