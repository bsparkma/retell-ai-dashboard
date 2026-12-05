'use strict';

/**
 * CB-P1's two migrations, by what they hand node-pg-migrate (the real-Postgres
 * half is the throwaway-cluster run in docs/reports/feature-tc-plan-page.md):
 *
 *   tenant 1797000000000_tc_plan_pages
 *     - three tables: the sent versions (also the token rows), codes, sessions
 *     - the version FK to tc_cases(office_id, case_id) ON DELETE CASCADE; the
 *       code FK to the version's token, the session FK to the version's id,
 *       both cascading; (office, case, version) unique; token and unsubscribe
 *       hashes unique
 *     - every CHECK inline; office by format only; the revoke reasons equal the
 *       contract; sessions can never be trusted nor outlive 2 hours; codes
 *       never outlive 10 minutes; expiry 7–90 days after the send
 *     - grants: no DELETE on the versions; UPDATE only of named columns
 *     - down refuses while a version exists, before it changes anything
 *   control 1790100000000_tc_plan_page_control
 *     - the office_setting key CHECK = officeSettingKeys minus CB-A's accept
 *       switch (thirteen; 1790200000000 is the newest since CB-A)
 *     - the public_link_index kind CHECK = publicLinkIndex.KINDS; 'plan_page'
 *       must expire
 *     - down refuses while a plan_page link was issued or a switch is ON, then
 *       restores 1790000000000's key CHECK and 1789900000000's kind/expiry CHECKs
 *   numbering: each sorts directly after develop's newest at authoring time
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const tenantMig = require('../migrations-tenant/1797000000000_tc_plan_pages.js');
const controlMig = require('../migrations/1790100000000_tc_plan_page_control.js');
const el2d = require('../migrations/1790000000000_tc_nurture_send_control.js');
const sp1a = require('../migrations/1789900000000_referral_secure_page_control.js');
const contract = require('../tc/contract.gen.cjs');
const keys = require('../platform/officeSettingKeys');
const publicLinkIndex = require('../platform/publicLinkIndex');
const pageStore = require('../routes/tc/planPageStore');

function capture(mig, direction = 'up') {
  const calls = [];
  const rec = (op) => (...args) => calls.push({ op, args });
  const pgm = {
    func: (s) => ({ func: s }),
    createTable: rec('createTable'),
    dropTable: rec('dropTable'),
    addColumns: rec('addColumns'),
    addConstraint: rec('addConstraint'),
    dropConstraint: rec('dropConstraint'),
    createIndex: rec('createIndex'),
    sql: rec('sql'),
  };
  mig[direction](pgm);
  return calls;
}
const inList = (sql) => [...String(sql).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
const checks = (calls, name) => calls.filter((c) => c.op === 'addConstraint' && c.args[1] === name).map((c) => String(c.args[2].check));

test('tenant: three tables, cascading FKs, the unique version and hashes', () => {
  const up = capture(tenantMig);
  const tables = up.filter((c) => c.op === 'createTable');
  assert.deepEqual(tables.map((c) => c.args[0]), ['tc_plan_pages', 'tc_plan_page_codes', 'tc_plan_page_sessions']);
  const fk = (name) => up.find((c) => c.op === 'addConstraint' && c.args[1] === name).args[2].foreignKeys;
  assert.deepEqual(fk('tc_plan_pages_case_fk'), { columns: ['office_id', 'case_id'], references: 'tc_cases(office_id, case_id)', onDelete: 'CASCADE' });
  assert.deepEqual(fk('tc_plan_page_codes_token_fk'), { columns: ['token_hash'], references: 'tc_plan_pages(token_hash)', onDelete: 'CASCADE' });
  assert.deepEqual(fk('tc_plan_page_sessions_page_fk'), { columns: ['page_id'], references: 'tc_plan_pages(page_id)', onDelete: 'CASCADE' });
  const unique = up.find((c) => c.op === 'addConstraint' && c.args[1] === 'tc_plan_pages_version_unique').args[2];
  assert.deepEqual(unique, { unique: ['office_id', 'case_id', 'version'] });
  const pages = tables[0].args[1];
  assert.equal(pages.token_hash.unique, true);
  assert.equal(pages.unsubscribe_token_hash.unique, true);
  // No column stores a token, a code, a secret, a name or presenter notes in clear.
  const cols = tables.flatMap((c) => Object.keys(c.args[1]));
  for (const bad of ['token', 'code', 'secret', 'patient_name', 'presenter_notes', 'title']) assert.ok(!cols.includes(bad), bad);
  // The store's column lists name only columns that exist.
  const byTable = Object.fromEntries(tables.map((c) => [c.args[0], Object.keys(c.args[1])]));
  for (const c of [...pageStore.PAGE_COLS, ...pageStore.SUMMARY_COLS, ...pageStore.INSERT_COLS]) assert.ok(byTable.tc_plan_pages.includes(c), c);
  for (const c of pageStore.CODE_COLS) assert.ok(byTable.tc_plan_page_codes.includes(c), c);
  for (const c of pageStore.SESSION_COLS) assert.ok(byTable.tc_plan_page_sessions.includes(c), c);
});

test('tenant: every CHECK inline, office by format, the vocabularies equal the contract, the lifetimes held', () => {
  const up = capture(tenantMig);
  for (const [table, list] of Object.entries(tenantMig.CHECKS)) {
    for (const [name, check] of Object.entries(list)) {
      assert.deepEqual(checks(up, name), [check], name);
      assert.ok(name.startsWith(table), name);
    }
    assert.match(list[`${table}_office_check`], /^office_id ~ '/);
    assert.doesNotMatch(Object.values(list).join(' '), /'roland'|'valley'/, `${table}: no office list`);
  }
  const c = tenantMig.CHECKS;
  assert.deepEqual(tenantMig.REVOKE_REASONS, [...contract.PLAN_PAGE_REVOKE_REASONS]);
  assert.deepEqual(inList(c.tc_plan_pages.tc_plan_pages_revoke_check).filter((w) => tenantMig.REVOKE_REASONS.includes(w)), tenantMig.REVOKE_REASONS);
  assert.match(c.tc_plan_pages.tc_plan_pages_expiry_check, /interval '7 days'.*interval '90 days'/);
  assert.equal(contract.PLAN_PAGE_EXPIRY_DAYS_MIN, 7);
  assert.equal(contract.PLAN_PAGE_EXPIRY_DAYS_MAX, 90);
  assert.match(c.tc_plan_page_sessions.tc_plan_page_sessions_lifetime_check, /^trusted = false AND .*interval '2 hours'$/);
  assert.match(c.tc_plan_page_codes.tc_plan_page_codes_expiry_check, /interval '10 minutes'/);
  assert.match(c.tc_plan_page_codes.tc_plan_page_codes_attempts_check, /BETWEEN 0 AND 5/);
  assert.equal(pageStore.wrongTriesMax, 5);
  assert.match(c.tc_plan_pages.tc_plan_pages_content_check, /jsonb_typeof\(content\) = 'object'/);
});

test('tenant: grants — no DELETE on a sent version; UPDATE only of named columns', () => {
  const sql = capture(tenantMig)
    .filter((c) => c.op === 'sql')
    .map((c) => String(c.args[0]))
    .join('\n');
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE tc_plan_pages TO/);
  assert.match(sql, /GRANT UPDATE \(revoked_by, revoked_at, revoke_reason, first_viewed_at, last_viewed_at, view_count, locked_until\) ON TABLE tc_plan_pages/);
  assert.doesNotMatch(sql, /DELETE ON TABLE tc_plan_pages /);
  assert.match(sql, /GRANT SELECT, INSERT, DELETE ON TABLE tc_plan_page_codes/);
  assert.match(sql, /GRANT UPDATE \(attempts, killed_at, used_at\) ON TABLE tc_plan_page_codes/);
  assert.match(sql, /GRANT SELECT, INSERT, DELETE ON TABLE tc_plan_page_sessions/);
  assert.doesNotMatch(sql, /GRANT [^;(]*UPDATE ON TABLE/);
});

test('tenant: down refuses while a version exists, before anything changes', () => {
  const down = capture(tenantMig, 'down');
  assert.equal(down[0].op, 'sql');
  assert.match(String(down[0].args[0]), /EXISTS \(SELECT 1 FROM tc_plan_pages\)[\s\S]*RAISE EXCEPTION/);
  assert.deepEqual(down.filter((c) => c.op === 'dropTable').map((c) => c.args[0]), ['tc_plan_page_sessions', 'tc_plan_page_codes', 'tc_plan_pages']);
});

test('control: the key CHECK is officeSettingKeys (the newest); the kind CHECK is KINDS and plan_page must expire', () => {
  const up = capture(controlMig);
  // (CB-A) 1790200000000 is now the newest key CHECK: this one is every key but the accept switch.
  assert.deepEqual(
    inList(checks(up, 'office_setting_key_vocabulary')[0]).sort(),
    keys.OFFICE_SETTING_KEYS.filter((k) => k !== 'tc_plan_accept_enabled').sort()
  );
  assert.equal(keys.KIND.tc_plan_page_enabled, 'switch');
  assert.deepEqual(inList(checks(up, 'public_link_index_kind_check')[0]), [...publicLinkIndex.KINDS]);
  assert.deepEqual([...publicLinkIndex.EXPIRING_KINDS], ['referral_link', 'referral_page', 'plan_page']);
  assert.match(checks(up, 'public_link_index_expiry_check')[0], /kind IN \('referral_link', 'referral_page', 'plan_page'\) AND expires_at IS NOT NULL/);
});

test('control: down refuses while a plan link was issued or a switch is ON, then restores the previous CHECKs exactly', () => {
  const down = capture(controlMig, 'down');
  const guard = String(down[0].args[0]);
  assert.match(guard, /kind = 'plan_page'[\s\S]*RAISE EXCEPTION/);
  assert.match(guard, /setting_key = 'tc_plan_page_enabled' AND value = 'true'::jsonb[\s\S]*RAISE EXCEPTION/);
  assert.equal(checks(down, 'office_setting_key_vocabulary')[0], el2d.KEY_CHECK);
  assert.equal(checks(down, 'public_link_index_kind_check')[0], sp1a.KIND_CHECK);
  assert.equal(checks(down, 'public_link_index_expiry_check')[0], sp1a.EXPIRY_CHECK);
});

test("numbering: each sorts directly after develop's newest at authoring time", () => {
  for (const [dir, self, before] of [
    ['migrations-tenant', '1797000000000_tc_plan_pages.js', '1796900000000_tc_consult_blocks.js'],
    ['migrations', '1790100000000_tc_plan_page_control.js', '1790000000000_tc_nurture_send_control.js'],
  ]) {
    const files = fs.readdirSync(path.join(__dirname, '..', dir)).filter((f) => /^\d+_.*\.js$/.test(f)).sort();
    assert.ok(files.includes(self) && files.includes(before), self);
    assert.equal(files.indexOf(self), files.indexOf(before) + 1, `${self} sorts directly after ${before}`);
    const numbers = files.map((f) => f.split('_')[0]);
    assert.equal(new Set(numbers).size, numbers.length, `${dir}: unique numbers`);
  }
});
