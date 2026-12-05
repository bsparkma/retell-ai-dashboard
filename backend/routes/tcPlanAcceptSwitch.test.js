'use strict';

/**
 * CB-A — the "Accept this plan" switch's console routes: the platform console
 * writes `tc_plan_accept_enabled` per office, default OFF, env=false supreme,
 * super_admin only, audited — and it touches no other switch. Derived from
 * routes/tcPlanPageSwitch.test.js. That the page obeys it (off = no accept
 * section, the CB-P1 bytes, a posted accept refused) is pinned end to end in
 * routes/tc/tcPlanAccept.test.js (B, R).
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const express = require('express');

const registry = require('../platform/registry');
const { mirrorPlatformStubIntoOfficeSettings } = require('../platform/officeSettingsTestUtils');
const tenantDb = require('../platform/tenantDb');
const userContext = require('../platform/userContext');
const tcPlanAccept = require('../config/tcPlanAccept');
const { tenantContext } = require('../middleware/tenantContext');
const { requireSuperAdmin, requirePermission } = require('../config/permissions');
const { FakeTenantDb, api, auditRows } = require('./tc/tcTestUtils');

const REGISTRY_KEYS = [
  'getUserByEmail',
  'getTenantById',
  'getTenantClinics',
  'getEnabledModules',
  'getPlatformAdminByEmail',
  'touchUserLogin',
  'getPlatformSetting',
  'setPlatformSetting',
];

const SWITCH = '/api/platform/tc-plan-accept-offices';
const ENV_KEYS = ['TC_PLAN_ACCEPT_ENABLED_ROLAND', 'TC_PLAN_ACCEPT_ENABLED_VALLEY'];

async function boot(t, { superAdmin = true } = {}) {
  const originals = {
    registry: Object.fromEntries(REGISTRY_KEYS.map((k) => [k, registry[k]])),
    withTenantDb: tenantDb.withTenantDb,
    env: Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]])),
  };
  for (const k of ENV_KEYS) delete process.env[k];
  tcPlanAccept.resetCacheForTests();

  // Another switch is ON for roland; the plan accept switch is not chosen.
  const store = new Map([
    ['tc_referral_secure_page_enabled', { key: 'tc_referral_secure_page_enabled', value: { roland: true }, updated_at: new Date(), updated_by: null }],
  ]);
  registry.getUserByEmail = async () => ({ user_id: 'U1', tenant_id: 'T1', email: 'boss@carein.ai', role: 'admin', status: 'active' });
  registry.getTenantById = async () => ({ tenant_id: 'T1', slug: 'carein', display_name: 'CareIN', status: 'active' });
  registry.getTenantClinics = async () => [];
  registry.getEnabledModules = async () => ['tc'];
  registry.getPlatformAdminByEmail = async () =>
    superAdmin ? { email: 'boss@carein.ai', status: 'active', created_at: new Date() } : null;
  registry.touchUserLogin = async () => {};
  registry.getPlatformSetting = async (key) => store.get(key) || null;
  registry.setPlatformSetting = async (key, value, updatedBy) => {
    const row = { key, value, updated_at: new Date('2026-10-22T12:00:00Z'), updated_by: updatedBy };
    store.set(key, row);
    return row;
  };
  userContext.clearCache();
  // MT-2b: office_setting is served; derive it from the stub above (test infra).
  const restoreOfficeSettingsMirror = mirrorPlatformStubIntoOfficeSettings(registry);
  const db = new FakeTenantDb();
  tenantDb.withTenantDb = async (_req, fn) => fn(db);

  const app = express();
  app.use(express.json());
  app.use('/api', (req, _res, next) => {
    req.user = { email: 'boss@carein.ai', name: 'Boss', tenantId: 'T1' };
    next();
  });
  app.use('/api', tenantContext());
  app.use('/api/platform', requireSuperAdmin(), require('./platform'));
  // The practice's own door (MT-2c): the same handlers behind admin.all and the tc module guard.
  app.use('/api/admin/office-settings', requirePermission('admin.all'), require('./adminOfficeSettings'));

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(
    () =>
      new Promise((r) => {
        for (const k of REGISTRY_KEYS) registry[k] = originals.registry[k];
        restoreOfficeSettingsMirror();
        tenantDb.withTenantDb = originals.withTenantDb;
        for (const [k, v] of Object.entries(originals.env)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
        tcPlanAccept.resetCacheForTests();
        server.close(r);
      })
  );
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, db, store };
}

test('default OFF for every office; ON then OFF from the console is stored, read back and audited', async (t) => {
  const { baseUrl, db, store } = await boot(t);
  const first = await api(baseUrl, 'GET', SWITCH);
  assert.equal(first.status, 200);
  assert.equal(first.body.settingKey, 'tc_plan_accept_enabled');
  assert.deepEqual(first.body.offices.map((o) => [o.office, o.enabled, o.source]), [
    ['roland', false, 'default'],
    ['valley', false, 'default'],
  ]);
  assert.equal(await tcPlanAccept.isEnabled('carein', 'roland'), false);

  const on = await api(baseUrl, 'PUT', `${SWITCH}/roland`, { enabled: true });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.deepEqual(store.get('tc_plan_accept_enabled').value, { roland: true });
  assert.deepEqual(store.get('tc_referral_secure_page_enabled').value, { roland: true }, 'the secure referral page switch is untouched');
  assert.equal(store.has('tc_referrals_enabled'), false, 'the referrals switch is untouched');
  assert.equal(await tcPlanAccept.isEnabled('carein', 'roland'), true);
  assert.equal(await tcPlanAccept.isEnabled('carein', 'valley'), false);

  const off = await api(baseUrl, 'PUT', `${SWITCH}/roland`, { enabled: false });
  assert.equal(off.status, 200);
  assert.equal(await tcPlanAccept.isEnabled('carein', 'roland'), false);
  assert.deepEqual(
    auditRows(db).filter((a) => a.resource_type === 'platform_setting').map((a) => [a.resource_id, a.office, a.prior_state]),
    [
      ['tc_plan_accept_enabled', 'roland', 'off'],
      ['tc_plan_accept_enabled', 'roland', 'on'],
    ]
  );
});

test('the env break-glass =false wins over a console ON', async (t) => {
  const { baseUrl } = await boot(t);
  process.env.TC_PLAN_ACCEPT_ENABLED_ROLAND = 'false';
  const on = await api(baseUrl, 'PUT', `${SWITCH}/roland`, { enabled: true });
  const roland = on.body.offices.find((o) => o.office === 'roland');
  assert.deepEqual([roland.enabled, roland.source], [false, 'env']);
  assert.equal(await tcPlanAccept.isEnabled('carein', 'roland'), false);
});

test('only a super_admin can flip it; a bad body or office is refused and nothing is stored', async (t) => {
  const denied = await boot(t, { superAdmin: false });
  assert.equal((await api(denied.baseUrl, 'PUT', `${SWITCH}/roland`, { enabled: true })).status, 403);
  assert.equal(denied.store.has('tc_plan_accept_enabled'), false);
});

test('a bad body or an unknown office is refused', async (t) => {
  const { baseUrl, store } = await boot(t);
  assert.equal((await api(baseUrl, 'PUT', `${SWITCH}/roland`, { enabled: 'yes' })).status, 400);
  assert.equal((await api(baseUrl, 'PUT', `${SWITCH}/nowhere`, { enabled: true })).status, 404);
  assert.equal((await api(baseUrl, 'PUT', `${SWITCH}/unknown`, { enabled: true })).status, 404);
  assert.equal(store.has('tc_plan_accept_enabled'), false);
});

test('the practice door (/api/admin/office-settings) serves the same switch, behind the tc module guard', async (t) => {
  const { baseUrl, store } = await boot(t, { superAdmin: false });
  const read = await api(baseUrl, 'GET', '/api/admin/office-settings/tc-plan-accept-offices');
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(read.body.settingKey, 'tc_plan_accept_enabled');
  const on = await api(baseUrl, 'PUT', '/api/admin/office-settings/tc-plan-accept-offices/valley', { enabled: true });
  assert.equal(on.status, 200, JSON.stringify(on.body));
  assert.deepEqual(store.get('tc_plan_accept_enabled').value, { valley: true });
  assert.equal(await tcPlanAccept.isEnabled('carein', 'valley'), true);
  assert.equal(await tcPlanAccept.isEnabled('carein', 'roland'), false);
});
