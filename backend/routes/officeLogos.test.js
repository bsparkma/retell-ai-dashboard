'use strict';

/**
 * CB-P2 — Admin → Office settings → the office logo
 * (/api/admin/office-settings/office-logos), over HTTP through the same mount
 * server.js uses (requirePermission('admin.all') + adminOfficeSettings, whose
 * tc guard covers it):
 *
 *   U  upload (PNG) → stored, read back, audited CREATE logo_none; replace
 *      (WEBP) → UPDATE logo_set, a new logo id; the preview bytes; remove →
 *      DELETE; a second remove is a no-op
 *   T  the TYPE is the bytes': an SVG (whatever it claims), a GIF, HTML named
 *      .png, an unreadable or oversized image, an oversized file, a second
 *      file or a text field — all refused by name, nothing stored or written
 *   O  office isolation: an upload names its office only by ?office=, one of
 *      the session tenant's; valley's upload never touches roland's row
 *   R  roles: admin.all only (a tc user, an office user: 403); no tc module:
 *      403; storage not set up: 503 before a byte is read
 *
 * No patient data at all.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const express = require('express');

const registry = require('../platform/registry');
const { mirrorPlatformStubIntoOfficeSettings } = require('../platform/officeSettingsTestUtils');
const tenantDb = require('../platform/tenantDb');
const userContext = require('../platform/userContext');
const { tenantContext } = require('../middleware/tenantContext');
const { requirePermission } = require('../config/permissions');
const assets = require('../services/tc/printAssetStore');
const { FakeTenantDb, auditRows } = require('./tc/tcTestUtils');
const { png, jpeg, webp, SVG, GIF } = require('./tc/officeLogoTestBytes');
const contract = require('../tc/contract.gen.cjs');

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
const BASE = '/api/admin/office-settings/office-logos';

async function boot(t, { role = 'admin', modules = ['tc'], storage = true } = {}) {
  const originals = {
    registry: Object.fromEntries(REGISTRY_KEYS.map((k) => [k, registry[k]])),
    withTenantDb: tenantDb.withTenantDb,
    blobUrl: process.env.TC_BLOB_ACCOUNT_URL,
  };
  registry.getUserByEmail = async () => ({ user_id: 'U1', tenant_id: 'T1', email: 'manager@example.test', role, status: 'active' });
  registry.getTenantById = async () => ({ tenant_id: 'T1', slug: 'carein', display_name: 'CareIN', status: 'active' });
  registry.getTenantClinics = async () => [];
  registry.getEnabledModules = async () => modules;
  registry.getPlatformAdminByEmail = async () => null;
  registry.touchUserLogin = async () => {};
  registry.getPlatformSetting = async () => null;
  registry.setPlatformSetting = async () => {
    throw new Error('no setting is written by the logo routes');
  };
  userContext.clearCache();
  const restoreMirror = mirrorPlatformStubIntoOfficeSettings(registry);
  const db = new FakeTenantDb();
  tenantDb.withTenantDb = async (_req, fn) => fn(db);

  if (storage) process.env.TC_BLOB_ACCOUNT_URL = 'https://blob.example.test';
  else delete process.env.TC_BLOB_ACCOUNT_URL;
  const blobs = new Map();
  assets.setContainerClientForTests({
    getBlockBlobClient: (key) => ({
      uploadData: async (data, opts) => blobs.set(key, { data: Buffer.from(data), contentType: opts.blobHTTPHeaders.blobContentType }),
      downloadToBuffer: async () => blobs.get(key).data,
    }),
  });

  const app = express();
  app.use(express.json());
  app.use('/api', (req, _res, next) => {
    req.user = { email: 'manager@example.test', name: 'Manager', tenantId: 'T1' };
    next();
  });
  app.use('/api', tenantContext());
  app.use('/api/admin/office-settings', requirePermission('admin.all'), require('./adminOfficeSettings'));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(
    () =>
      new Promise((r) => {
        for (const k of REGISTRY_KEYS) registry[k] = originals.registry[k];
        restoreMirror();
        tenantDb.withTenantDb = originals.withTenantDb;
        assets.resetForTests();
        if (originals.blobUrl === undefined) delete process.env.TC_BLOB_ACCOUNT_URL;
        else process.env.TC_BLOB_ACCOUNT_URL = originals.blobUrl;
        server.close(r);
      })
  );
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, db, blobs };
}

async function call(baseUrl, method, path, body) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let json = null;
  try {
    json = JSON.parse(buf.toString('utf8'));
  } catch {
    json = null;
  }
  return { status: res.status, body: json, bytes: buf, headers: res.headers };
}

/** POST a multipart form: files [{ field, bytes, name, type }], fields { k: v }. */
async function uploadForm(baseUrl, office, { files = [], fields = {} } = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const f of files) form.append(f.field || 'file', new Blob([f.bytes], { type: f.type || 'application/octet-stream' }), f.name || 'logo.png');
  const res = await fetch(`${baseUrl}${BASE}?office=${office}`, { method: 'POST', body: form });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const one = (bytes, type, name) => ({ files: [{ bytes, type, name }] });
const logoAudits = (db) => auditRows(db).filter((a) => a.resource_type === 'tc_office_logo');

// ── U ───────────────────────────────────────────────────────────────────────

test('U: upload, read back, audit; replace; preview bytes; remove; remove again is a no-op', async (t) => {
  const { baseUrl, db, blobs } = await boot(t);
  const list0 = await call(baseUrl, 'GET', BASE);
  assert.equal(list0.status, 200);
  assert.deepEqual(contract.TcOfficeLogosResponse.parse(list0.body), {
    success: true,
    storageConfigured: true,
    offices: [
      { office: 'roland', logo: null },
      { office: 'valley', logo: null },
    ],
  });

  const bytes = png();
  const up = await uploadForm(baseUrl, 'roland', one(bytes, 'image/png', 'logo.png'));
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const saved = contract.TcOfficeLogoSaveResponse.parse(up.body);
  assert.equal(saved.logo.contentType, 'image/png');
  assert.equal(saved.logo.byteSize, bytes.length);
  assert.equal(saved.logo.updatedBy, 'manager@example.test');
  assert.equal(JSON.stringify(up.body).includes('tenant/'), false, 'no blob key leaves the server');
  const row = db.table('tc_office_logos')[0];
  assert.equal(row.office_id, 'roland');
  assert.match(row.blob_key, /^tenant\/carein\/tc\/office-logo-roland\/[0-9a-f-]{36}\.png$/);
  assert.deepEqual(blobs.get(row.blob_key), { data: bytes, contentType: 'image/png' });
  let audits = logoAudits(db);
  assert.equal(audits.length, 1);
  assert.deepEqual([audits[0].action, audits[0].resource_id, audits[0].office, audits[0].prior_state, audits[0].result], ['CREATE', saved.logo.logoId, 'roland', 'logo_none', 'SUCCESS']);

  const img = await call(baseUrl, 'GET', `${BASE}/image?office=roland`);
  assert.equal(img.status, 200);
  assert.deepEqual(img.bytes, bytes);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(img.headers.get('cache-control'), 'private, no-store');

  const replaced = await uploadForm(baseUrl, 'roland', one(webp(), 'image/webp', 'logo.webp'));
  assert.equal(replaced.status, 201);
  assert.notEqual(replaced.body.logo.logoId, saved.logo.logoId);
  assert.equal(replaced.body.logo.contentType, 'image/webp');
  assert.equal(db.table('tc_office_logos').length, 1, 'still one row for the office');
  audits = logoAudits(db);
  assert.deepEqual([audits[1].action, audits[1].prior_state, audits[1].resource_id], ['UPDATE', 'logo_set', replaced.body.logo.logoId]);
  const jpg = await uploadForm(baseUrl, 'roland', one(jpeg(), 'image/jpeg', 'x.jpg'));
  assert.equal(jpg.status, 201);
  assert.equal(jpg.body.logo.contentType, 'image/jpeg');

  const removed = await call(baseUrl, 'POST', `${BASE}/remove?office=roland`, {});
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body, { success: true, office: 'roland', logo: null });
  assert.equal(db.table('tc_office_logos').length, 0);
  audits = logoAudits(db);
  assert.deepEqual([audits[3].action, audits[3].prior_state, audits[3].resource_id], ['DELETE', 'logo_set', jpg.body.logo.logoId]);
  const again = await call(baseUrl, 'POST', `${BASE}/remove?office=roland`, {});
  assert.equal(again.status, 200);
  assert.equal(logoAudits(db).length, 4, 'nothing removed, nothing audited');
  assert.equal((await call(baseUrl, 'GET', `${BASE}/image?office=roland`)).body.code, 'NO_OFFICE_LOGO');
  assert.equal((await call(baseUrl, 'POST', `${BASE}/remove?office=roland`, { office: 'valley' })).status, 400, 'a strict, empty body');

  // Audit rows carry ids, slugs and the office only: no filename, no key.
  for (const a of logoAudits(db)) {
    assert.doesNotMatch(JSON.stringify(a), /logo\.png|logo\.webp|x\.jpg|tenant\//);
  }
});

// ── T ───────────────────────────────────────────────────────────────────────

test('T: the type is decided by the bytes — SVG, GIF, spoofed and unreadable images refused by name; nothing stored', async (t) => {
  const { baseUrl, db, blobs } = await boot(t);
  const cases = [
    [one(SVG, 'image/svg+xml', 'logo.svg'), 415, 'OFFICE_LOGO_TYPE_NOT_ALLOWED'],
    [one(SVG, 'image/png', 'logo.png'), 415, 'OFFICE_LOGO_TYPE_NOT_ALLOWED'], // an SVG claiming to be a PNG
    [one(Buffer.from('<html><body>hi</body></html>'), 'image/jpeg', 'logo.jpg'), 415, 'OFFICE_LOGO_TYPE_NOT_ALLOWED'],
    [one(GIF, 'image/gif', 'logo.gif'), 415, 'OFFICE_LOGO_TYPE_NOT_ALLOWED'],
    [one(png(5000, 40), 'image/png'), 415, 'OFFICE_LOGO_UNREADABLE'], // over 4096 px a side
    [one(png(0, 0), 'image/png'), 415, 'OFFICE_LOGO_UNREADABLE'],
    [one(Buffer.concat([png(), Buffer.alloc(contract.OFFICE_LOGO_MAX_BYTES)]), 'image/png'), 413, 'OFFICE_LOGO_TOO_LARGE'],
    [{ files: [{ bytes: png() }, { bytes: png() }] }, 400, 'OFFICE_LOGO_INVALID_UPLOAD'],
    [{ files: [{ field: 'logo', bytes: png() }] }, 400, 'OFFICE_LOGO_INVALID_UPLOAD'],
    [{ fields: { office: 'valley' }, files: [{ bytes: png() }] }, 400, 'OFFICE_LOGO_INVALID_UPLOAD'],
    [{ files: [] }, 400, 'OFFICE_LOGO_INVALID_UPLOAD'],
  ];
  for (const [form, status, code] of cases) {
    const r = await uploadForm(baseUrl, 'roland', form);
    assert.equal(r.status, status, `${code}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.code, code);
  }
  // A PNG renamed .svg with an SVG content type is still a PNG: the bytes decide.
  const renamed = await uploadForm(baseUrl, 'roland', one(png(), 'image/svg+xml', 'logo.svg'));
  assert.equal(renamed.status, 201);
  assert.equal(renamed.body.logo.contentType, 'image/png');
  assert.equal(db.table('tc_office_logos').length, 1);
  assert.equal(blobs.size, 1, 'only the accepted image reached storage');
  assert.equal(logoAudits(db).length, 1);
  // The JSON upload route is not a way in either.
  assert.equal((await call(baseUrl, 'POST', `${BASE}?office=roland`, { file: SVG.toString('base64') })).status, 400);
});

test('T: checkLogoBytes and the shared reader agree on every allowed type, and never on SVG', () => {
  const { checkLogoBytes } = require('./officeLogos');
  assert.deepEqual(checkLogoBytes(png()), { ok: true, contentType: 'image/png' });
  assert.deepEqual(checkLogoBytes(jpeg()), { ok: true, contentType: 'image/jpeg' });
  assert.deepEqual(checkLogoBytes(webp()), { ok: true, contentType: 'image/webp' });
  assert.equal(checkLogoBytes(SVG).code, 'OFFICE_LOGO_TYPE_NOT_ALLOWED');
  assert.equal(checkLogoBytes(Buffer.from('  <svg/>')).code, 'OFFICE_LOGO_TYPE_NOT_ALLOWED');
  assert.equal(checkLogoBytes(Buffer.alloc(0)).code, 'OFFICE_LOGO_INVALID_UPLOAD');
});

// ── O ───────────────────────────────────────────────────────────────────────

test('O: the office is ?office= and one of the session tenant’s; valley’s upload never touches roland’s logo', async (t) => {
  const { baseUrl, db } = await boot(t);
  const roland = await uploadForm(baseUrl, 'roland', one(png(100, 30), 'image/png'));
  const valley = await uploadForm(baseUrl, 'valley', one(png(200, 60), 'image/png'));
  assert.equal(roland.status, 201);
  assert.equal(valley.status, 201);
  const rows = db.table('tc_office_logos');
  assert.deepEqual(rows.map((r) => r.office_id).sort(), ['roland', 'valley']);
  assert.equal(rows.find((r) => r.office_id === 'roland').logo_id, roland.body.logo.logoId, 'roland unchanged by valley');
  assert.match(rows.find((r) => r.office_id === 'valley').blob_key, /office-logo-valley\//);

  await call(baseUrl, 'POST', `${BASE}/remove?office=valley`, {});
  assert.deepEqual(db.table('tc_office_logos').map((r) => r.office_id), ['roland']);
  const valleyImg = await call(baseUrl, 'GET', `${BASE}/image?office=valley`);
  assert.equal(valleyImg.status, 404, 'valley never falls back to roland’s logo');

  for (const office of ['unknown', 'ROLAND', 'other', '']) {
    const r = await uploadForm(baseUrl, office, one(png(), 'image/png'));
    assert.equal(r.status, 400, office);
    assert.equal(r.body.code, 'INVALID_OFFICE');
  }
  assert.equal((await call(baseUrl, 'GET', `${BASE}/image`)).status, 400);
});

// ── R ───────────────────────────────────────────────────────────────────────

for (const role of ['tc', 'office', 'hygiene']) {
  test(`R: admin.all only — a ${role} user is refused 403, nothing stored`, async (t) => {
    const { baseUrl, db } = await boot(t, { role });
    const up = await uploadForm(baseUrl, 'roland', one(png(), 'image/png'));
    assert.equal(up.status, 403, role);
    assert.equal((await call(baseUrl, 'GET', BASE)).status, 403, role);
    assert.equal((await call(baseUrl, 'GET', `${BASE}/image?office=roland`)).status, 403, role);
    assert.equal((await call(baseUrl, 'POST', `${BASE}/remove?office=roland`, {})).status, 403, role);
    assert.equal(db.table('tc_office_logos').length, 0);
  });
}

test('R: no tc module → 403 MODULE_NOT_ENTITLED', async (t) => {
  const noTc = await boot(t, { modules: ['voice'] });
  const r = await call(noTc.baseUrl, 'GET', BASE);
  assert.equal(r.status, 403);
  assert.equal(r.body.error, 'MODULE_NOT_ENTITLED');
  assert.equal((await uploadForm(noTc.baseUrl, 'roland', one(png(), 'image/png'))).status, 403);
});

test('R: storage not set up → the list says so, and an upload is 503 before a byte is read', async (t) => {
  const noStore = await boot(t, { storage: false });
  const list = await call(noStore.baseUrl, 'GET', BASE);
  assert.equal(list.body.storageConfigured, false);
  const up = await uploadForm(noStore.baseUrl, 'roland', one(png(), 'image/png'));
  assert.equal(up.status, 503);
  assert.equal(up.body.code, 'OFFICE_LOGO_STORAGE_UNAVAILABLE');
  assert.equal(noStore.db.table('tc_office_logos').length, 0);
});

test('R: the logo routes reach no Open Dental and no patient data, and name their columns', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['./officeLogos.js', './tc/officeLogoStore.js']) {
    const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
    assert.doesNotMatch(src, /openDental|getOdOffice|odWriter|commlog/i, f);
    assert.doesNotMatch(src, /SELECT \*/i, f);
    assert.doesNotMatch(src, /req\.body\.office|body\.office/, `${f}: the office never comes from a body`);
  }
});
