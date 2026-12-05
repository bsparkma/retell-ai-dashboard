'use strict';

/**
 * CB-P2's tenant migration 1797200000000_tc_office_logos, by what it hands
 * node-pg-migrate:
 *   - one table, one row per office (office_id is the key), the logo id unique
 *   - every CHECK inline; office by format only; the content types and the
 *     byte cap EQUAL the shared contract; the blob key is office-scoped and
 *     matches what printAssetStore.putOfficeLogo builds
 *   - grants: SELECT, INSERT, DELETE, and UPDATE of the logo columns only
 *   - down refuses while any office has a logo, before anything is dropped
 *   - the store names only real columns
 *   - numbering: directly after develop's newest at authoring time
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const mig = require('../migrations-tenant/1797200000000_tc_office_logos.js');
const contract = require('../tc/contract.gen.cjs');
const store = require('../routes/tc/officeLogoStore');
const assets = require('../services/tc/printAssetStore');

function capture(direction = 'up') {
  const calls = [];
  const rec = (op) => (...args) => calls.push({ op, args });
  const pgm = {
    func: (s) => ({ func: s }),
    createTable: rec('createTable'),
    dropTable: rec('dropTable'),
    addConstraint: rec('addConstraint'),
    createIndex: rec('createIndex'),
    sql: rec('sql'),
  };
  mig[direction](pgm);
  return calls;
}

test('one table, one logo per office; the store names only real columns', () => {
  const up = capture();
  const tables = up.filter((c) => c.op === 'createTable');
  assert.deepEqual(tables.map((c) => c.args[0]), ['tc_office_logos']);
  const cols = tables[0].args[1];
  assert.equal(cols.office_id.primaryKey, true, 'at most one logo per office');
  assert.equal(cols.logo_id.unique, true);
  assert.deepEqual(Object.keys(cols), store.COLS);
  for (const bad of ['filename', 'file_name', 'original_name', 'url', 'bytes', 'data']) assert.ok(!(bad in cols), bad);
});

test('CHECKs: office by format; the types and the cap equal the contract; the key is office-scoped', () => {
  const up = capture();
  const added = Object.fromEntries(up.filter((c) => c.op === 'addConstraint').map((c) => [c.args[1], String(c.args[2].check)]));
  assert.deepEqual(added, { ...mig.CHECKS });
  assert.equal(added.tc_office_logos_office_check, "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'");
  assert.deepEqual(mig.CONTENT_TYPES, [...contract.OFFICE_LOGO_CONTENT_TYPES]);
  assert.deepEqual([...added.tc_office_logos_type_check.matchAll(/'([^']+)'/g)].map((m) => m[1]), [...contract.OFFICE_LOGO_CONTENT_TYPES]);
  assert.equal(mig.MAX_BYTES, contract.OFFICE_LOGO_MAX_BYTES);
  assert.match(added.tc_office_logos_size_check, new RegExp(`BETWEEN 1 AND ${contract.OFFICE_LOGO_MAX_BYTES}$`));
  assert.doesNotMatch(added.tc_office_logos_type_check, /svg/i, 'never SVG');
});

test('the key CHECK admits exactly what putOfficeLogo builds (png, jpg, webp), and nothing outside the office prefix', async (t) => {
  const keyRe = new RegExp(/blob_key ~ '(.+)'$/.exec(mig.CHECKS.tc_office_logos_key_check)[1]);
  const written = [];
  const prevUrl = process.env.TC_BLOB_ACCOUNT_URL;
  process.env.TC_BLOB_ACCOUNT_URL = 'https://blob.example.test';
  assets.setContainerClientForTests({
    getBlockBlobClient: (key) => ({ uploadData: async () => written.push(key) }),
  });
  t.after(() => {
    assets.resetForTests();
    if (prevUrl === undefined) delete process.env.TC_BLOB_ACCOUNT_URL;
    else process.env.TC_BLOB_ACCOUNT_URL = prevUrl;
  });
  for (const contentType of contract.OFFICE_LOGO_CONTENT_TYPES) {
    const { key } = await assets.putOfficeLogo({ tenantSlug: 'carein', office: 'roland', data: Buffer.from('x'), contentType });
    assert.match(key, keyRe, key);
    assert.match(key, /^tenant\/carein\/tc\/office-logo-roland\//);
  }
  await assert.rejects(() => assets.putOfficeLogo({ tenantSlug: 'carein', office: 'roland', data: Buffer.from('x'), contentType: 'image/svg+xml' }));
  assert.equal(written.length, 3);
  assert.doesNotMatch('tenant/carein/tc/print-logo-roland/00000000-0000-4000-8000-000000000000.png', keyRe);
  assert.doesNotMatch('tenant/carein/tc/office-logo-roland/00000000-0000-4000-8000-000000000000.svg', keyRe);
});

test('grants: SELECT, INSERT, DELETE and UPDATE of the logo columns only', () => {
  const sql = capture().filter((c) => c.op === 'sql').map((c) => String(c.args[0])).join('\n');
  assert.match(sql, /REVOKE ALL ON TABLE tc_office_logos FROM PUBLIC/);
  assert.match(sql, /GRANT SELECT, INSERT, DELETE ON TABLE tc_office_logos TO %I/);
  assert.match(sql, /GRANT UPDATE \(logo_id, blob_key, content_type, byte_size, updated_by, updated_at\) ON TABLE tc_office_logos TO %I/);
  assert.doesNotMatch(sql, /UPDATE \([^)]*office_id/, 'a row never moves to another office');
});

test('down refuses while any office has a logo, before dropping anything', () => {
  const down = capture('down');
  assert.equal(down[0].op, 'sql');
  assert.match(String(down[0].args[0]), /EXISTS \(SELECT 1 FROM tc_office_logos\)[\s\S]*RAISE EXCEPTION/);
  assert.equal(down[0].args[0], mig.DOWN_GUARD);
  assert.deepEqual(down[1], { op: 'dropTable', args: ['tc_office_logos', { ifExists: true }] });
});

test("numbering: directly after develop's newest at authoring time (CB-A's 1797100000000)", () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'migrations-tenant')).filter((f) => /^\d+_.*\.js$/.test(f)).sort();
  assert.equal(files.indexOf('1797200000000_tc_office_logos.js'), files.indexOf('1797100000000_tc_plan_accept.js') + 1);
  const numbers = files.map((f) => f.split('_')[0]);
  assert.equal(new Set(numbers).size, numbers.length);
});
