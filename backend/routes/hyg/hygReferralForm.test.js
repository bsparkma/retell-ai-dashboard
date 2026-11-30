'use strict';

/**
 * RF-1 chairside: GET /api/hyg/visit/:aptNum/referral-directory[/:entryId/form].
 *
 *   H1  the hygiene directory read carries each specialist's current form
 *   H2  the form's bytes, through TC's shared handler: audited READ, no-store
 *   H3  office-scoped: a valley entry's form is a 404 from roland
 *   H4  dark: referrals off for the office → refused before anything is read
 *   H5  zero Open Dental: none of it makes an OD request
 *
 * Hyg statements go to FakeHygDb, the TC referral statements to the TC
 * FakeTenantDb (one tenant database in production; see hygReferral.test.js).
 * No patient is involved: a blank form is office configuration.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');

const registry = require('../../platform/registry');
const tcReferrals = require('../../config/tcReferrals');
const blob = require('../../services/tc/referralAttachmentStore');
const { FakeOd, FakeHygDb, bootHygApp, api } = require('./hygTestUtils');
const { FakeTenantDb } = require('../tc/tcTestUtils');

/** The hyg harness's bearer (see hygTestUtils.api). */
const AUTH = { Authorization: 'Bearer test-token' };
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 3)]);

class CompositeDb extends FakeHygDb {
  constructor() {
    super();
    this.tc = new FakeTenantDb();
  }

  async query(sql, params = []) {
    const text = String(sql).trim();
    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text) || /\btc_referral/i.test(text)) return this.tc.query(sql, params);
    return super.query(sql, params);
  }

  async connect() {
    return { query: (sql, params) => this.query(sql, params), release() {} };
  }
}

function switchReferrals(t, byOffice) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_referrals_enabled' && byOffice ? { key, value: byOffice, updated_at: new Date(), updated_by: null } : null;
  tcReferrals.resetCacheForTests();
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcReferrals.resetCacheForTests();
  });
}

function fakeStore(t) {
  const saved = Object.fromEntries(['isConfigured', 'getAttachment'].map((k) => [k, blob[k]]));
  const objects = new Map();
  blob.isConfigured = () => true;
  blob.getAttachment = async (key) => {
    if (!objects.has(key)) throw new Error('BlobNotFound');
    return objects.get(key);
  };
  t.after(() => Object.assign(blob, saved));
  return objects;
}

async function boot(t) {
  const db = new CompositeDb();
  const client = new FakeOd({}, { writes: {} });
  const app = await bootHygApp({ modules: ['hyg', 'tc'], db, od: client });
  t.after(() => app.close());
  return { ...app, db, client };
}

/** One specialist and (optionally) two versions of its form, stored as the TC route would. */
function seed(db, objects, office, { withForm = true } = {}) {
  const entryId = randomUUID();
  db.tc.table('tc_referral_directory').push({
    entry_id: entryId,
    office_id: office,
    practice_name: office === 'valley' ? 'Valley Oral Surgery' : 'River Endodontics',
    active: true,
  });
  if (withForm) {
    for (const version of [1, 2]) {
      const key = `tenant/carein/tc/referral-form/${randomUUID()}.pdf`;
      objects.set(key, Buffer.concat([PDF, Buffer.from(`v${version}`)]));
      db.tc.table('tc_referral_directory_forms').push({
        form_id: randomUUID(),
        office_id: office,
        entry_id: entryId,
        version,
        file_name: `form v${version}.pdf`,
        content_type: 'application/pdf',
        size_bytes: PDF.length + 2,
        blob_key: key,
        uploaded_by: 'tc@carein.ai',
        uploaded_at: new Date(`2026-11-2${version}T15:00:00.000Z`),
      });
    }
  }
  return entryId;
}

const formUrl = (entryId, office = 'roland') => `/api/hyg/visit/900001/referral-directory/${entryId}/form?office=${office}`;

test('H1 + H2 + H5: the chairside list carries the current form; its bytes are served audited, no-store; no Open Dental', async (t) => {
  switchReferrals(t, { roland: true });
  const objects = fakeStore(t);
  const app = await boot(t);
  const entryId = seed(app.db, objects, 'roland');
  const callsBefore = app.client.calls.length;

  const list = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001/referral-directory?office=roland');
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.entries.length, 1);
  assert.equal(list.body.entries[0].form.version, 2, 'the current version');
  assert.equal(list.body.entries[0].form.fileName, 'form v2.pdf');
  assert.ok(!JSON.stringify(list.body).includes('tenant/'), 'no blob key');

  const res = await fetch(`${app.baseUrl}${formUrl(entryId)}`, { headers: AUTH });
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.ok(bytes.subarray(-2).equals(Buffer.from('v2')));
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  const reads = app.db.audit.filter((a) => a.resource_type === 'tc_referral_directory_form' && a.action === 'READ');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].office, 'roland');

  assert.equal(app.client.calls.length, callsBefore, 'no Open Dental request');
});

test('H3: a valley specialist’s form is a 404 from a roland visit', async (t) => {
  switchReferrals(t, { roland: true, valley: true });
  const objects = fakeStore(t);
  const app = await boot(t);
  const valleyEntry = seed(app.db, objects, 'valley');
  const r = await fetch(`${app.baseUrl}${formUrl(valleyEntry, 'roland')}`, { headers: AUTH });
  assert.equal(r.status, 404);
});

test('H4: dark — referrals off for the office refuses the form before anything is read', async (t) => {
  switchReferrals(t, { valley: true });
  const objects = fakeStore(t);
  const app = await boot(t);
  const entryId = seed(app.db, objects, 'roland');
  const r = await api(app.baseUrl, 'GET', formUrl(entryId));
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'REFERRALS_DISABLED');
  assert.ok(!app.db.tc.log.some((l) => /tc_referral_directory_forms/.test(l.sql)), 'nothing read');
});
