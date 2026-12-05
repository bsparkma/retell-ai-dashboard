'use strict';

/**
 * SP-1a's two migrations, by what they hand node-pg-migrate:
 *
 *   tenant 1795800000000_tc_referral_secure_page
 *     - the verb CHECK is R6.10's frozen list + `page_viewed`, equal to the
 *       contract; down() restores R6.10's exactly, and refuses while a
 *       page_viewed row exists
 *     - three credential tables, each with its CHECKs inline; the token FK to
 *       tc_referrals ON DELETE CASCADE, the code FK to the token ON DELETE
 *       CASCADE; office CHECKs are the format check, never a list of offices
 *     - grants: SELECT/INSERT/DELETE, and UPDATE only of named columns
 *     - numbered above develop's newest tenant migration (1795700000000)
 *   control 1789900000000_referral_secure_page_control
 *     - the office_setting key CHECK = officeSettingKeys (eleven); the
 *       public_link_index kind CHECK gains 'referral_page', which must expire
 *     - down() refuses while a referral_page link was issued or a switch is ON
 *     - numbered above develop's newest control migration (1789800000000)
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const tenantMig = require('../migrations-tenant/1795800000000_tc_referral_secure_page.js');
const controlMig = require('../migrations/1789900000000_referral_secure_page_control.js');
const contract = require('../tc/contract.gen.cjs');
const keys = require('../platform/officeSettingKeys');
const publicLinkIndex = require('../platform/publicLinkIndex');

function capture(mig, direction = 'up') {
  const calls = [];
  const rec = (op) => (...args) => calls.push({ op, args });
  const pgm = {
    func: (s) => ({ func: s }),
    createTable: rec('createTable'),
    dropTable: rec('dropTable'),
    addColumns: rec('addColumns'),
    dropColumns: rec('dropColumns'),
    addConstraint: rec('addConstraint'),
    dropConstraint: rec('dropConstraint'),
    createIndex: rec('createIndex'),
    dropIndex: rec('dropIndex'),
    sql: rec('sql'),
  };
  mig[direction](pgm);
  return calls;
}
const inList = (sql) => [...String(sql).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
const checks = (calls, name) => calls.filter((c) => c.op === 'addConstraint' && c.args[1] === name).map((c) => String(c.args[2].check));

test('tenant: the verb CHECK is R6.10 + page_viewed, equal to the contract; down restores R6.10 exactly', () => {
  const up = capture(tenantMig);
  const [verb] = checks(up, 'tc_referral_events_verb_check');
  assert.match(verb, /^verb IS NULL OR verb IN \(/);
  assert.deepEqual(inList(verb), [...contract.TC_REFERRAL_ALL_EVENT_VERBS]);
  assert.deepEqual([...contract.TC_REFERRAL_ALL_EVENT_VERBS], [...contract.TC_REFERRAL_R610_EVENT_VERBS, 'page_viewed']);
  assert.deepEqual([...contract.TC_REFERRAL_PAGE_EVENT_VERBS], ['page_viewed']);
  const down = capture(tenantMig, 'down');
  assert.deepEqual(inList(checks(down, 'tc_referral_events_verb_check')[0]), [...contract.TC_REFERRAL_R610_EVENT_VERBS]);
  const guard = down.find((c) => c.op === 'sql');
  assert.match(String(guard.args[0]), /verb = 'page_viewed'[\s\S]*RAISE EXCEPTION/);
  assert.ok(down.indexOf(guard) < down.findIndex((c) => c.op === 'dropConstraint'), 'refuses before it changes anything');
  // page_viewed is quiet (a view is not a reply), never a move, never a route verb.
  assert.ok(contract.REFERRAL_QUIET_IGNORED_VERBS.includes('page_viewed'));
  assert.equal(contract.TcReferralVerb.options.includes('page_viewed'), false);
});

test('tenant: three credential tables, FKs that cascade, inline CHECKs, office by format only', () => {
  const up = capture(tenantMig);
  const created = up.filter((c) => c.op === 'createTable').map((c) => c.args[0]);
  assert.deepEqual(created, ['tc_referral_page_tokens', 'tc_referral_page_codes', 'tc_referral_page_sessions']);
  const fk = (name) => up.find((c) => c.op === 'addConstraint' && c.args[1] === name).args[2].foreignKeys;
  assert.deepEqual(fk('tc_referral_page_tokens_referral_fk'), {
    columns: ['office_id', 'referral_id'],
    references: 'tc_referrals(office_id, referral_id)',
    onDelete: 'CASCADE',
  });
  assert.deepEqual(fk('tc_referral_page_codes_token_fk'), {
    columns: ['token_hash'],
    references: 'tc_referral_page_tokens(token_hash)',
    onDelete: 'CASCADE',
  });
  for (const [table, list] of Object.entries(tenantMig.CHECKS)) {
    for (const [name, check] of Object.entries(list)) {
      assert.deepEqual(checks(up, name), [check], name);
      assert.ok(name.startsWith(table), name);
    }
    assert.match(list[`${table}_office_check`], /^office_id ~ '/, `${table}: the format check`);
    assert.doesNotMatch(Object.values(list).join(' '), /'roland'|'valley'/, `${table}: no office list`);
  }
  // No column stores a name, a letter, a file or a code in the clear.
  const cols = up.filter((c) => c.op === 'createTable').flatMap((c) => Object.keys(c.args[1]));
  for (const bad of ['patient_name', 'letter', 'code', 'secret', 'token']) assert.ok(!cols.includes(bad), bad);
  assert.match(tenantMig.CHECKS.tc_referral_page_sessions.tc_referral_page_sessions_lifetime_check, /interval '30 days' ELSE interval '2 hours'/);
  assert.match(tenantMig.CHECKS.tc_referral_page_codes.tc_referral_page_codes_attempts_check, /BETWEEN 0 AND 5/);
});

test('tenant: grants — no blanket UPDATE; only the named columns', () => {
  const sql = capture(tenantMig)
    .filter((c) => c.op === 'sql')
    .map((c) => String(c.args[0]))
    .join('\n');
  assert.match(sql, /GRANT SELECT, INSERT, DELETE ON TABLE tc_referral_page_tokens/);
  assert.match(sql, /GRANT UPDATE \(first_viewed_at, locked_until\) ON TABLE tc_referral_page_tokens/);
  assert.match(sql, /GRANT SELECT, INSERT, DELETE ON TABLE tc_referral_page_codes/);
  assert.match(sql, /GRANT UPDATE \(attempts, killed_at, used_at\) ON TABLE tc_referral_page_codes/);
  assert.match(sql, /GRANT SELECT, INSERT, DELETE ON TABLE tc_referral_page_sessions/);
  assert.doesNotMatch(sql, /GRANT [^;]*UPDATE ON TABLE/);
  assert.doesNotMatch(sql, /tc_referral_page_sessions[^;]*UPDATE|UPDATE[^;(]*tc_referral_page_sessions/);
});

test('control: the office_setting key CHECK names officeSettingKeys; the index kind gains referral_page, which must expire', () => {
  const up = capture(controlMig);
  const [key] = checks(up, 'office_setting_key_vocabulary');
  // EL-2d (disclosed edit): 1790000000000 adds tc_nurture_send_enabled after
  // this migration, so THIS literal is the vocabulary minus that one key
  // (officeSettingsSeed.test.js pins the newest migration's literal == all of them).
  // CB-P1 (disclosed edit): 1790100000000 adds tc_plan_page_enabled after it too.
  // CB-A (disclosed edit): and 1790200000000 adds tc_plan_accept_enabled.
  assert.deepEqual(
    inList(key).sort(),
    keys.OFFICE_SETTING_KEYS.filter((k) => !['tc_nurture_send_enabled', 'tc_plan_page_enabled', 'tc_plan_accept_enabled'].includes(k)).sort()
  );
  assert.equal(keys.KIND.tc_referral_secure_page_enabled, 'switch');
  const [kind] = checks(up, 'public_link_index_kind_check');
  // CB-P1 (disclosed edit): 1790100000000 adds 'plan_page' after this
  // migration, so THIS literal is the live KINDS minus that one kind
  // (test/planPageMigrations.test.js pins the newest literal == all of them).
  assert.deepEqual(inList(kind), publicLinkIndex.KINDS.filter((k) => k !== 'plan_page'));
  const [expiry] = checks(up, 'public_link_index_expiry_check');
  assert.match(expiry, /kind IN \('referral_link', 'referral_page'\) AND expires_at IS NOT NULL/);
  assert.deepEqual(
    publicLinkIndex.EXPIRING_KINDS.filter((k) => k !== 'plan_page'),
    ['referral_link', 'referral_page']
  );
  const down = capture(controlMig, 'down');
  const guard = String(down[0].args[0]);
  assert.match(guard, /kind = 'referral_page'[\s\S]*RAISE EXCEPTION/);
  assert.match(guard, /value = 'true'::jsonb[\s\S]*RAISE EXCEPTION/);
  assert.deepEqual(inList(checks(down, 'office_setting_key_vocabulary')[0]).length, 10);
  assert.deepEqual(inList(checks(down, 'public_link_index_kind_check')[0]), ['referral_link', 'unsubscribe']);
});

// (SP-1a fix round 3, disclosed edit) This asserted that each file was the
// NEWEST on disk, which every later migration breaks (1795900000000 here;
// 1796000000000 / 1796100000000 are reserved by other branches). It now
// asserts what its title says — each sorts after develop's newest at
// authoring time — plus unique numbers in filename order, the same form as
// referralFormsNudgeMigration.test.js.
test('numbering: each sorts after develop\'s newest at authoring time', () => {
  for (const [dir, self, before] of [
    ['migrations-tenant', '1795800000000_tc_referral_secure_page.js', '1795700000000_tc_referral_forms_nudge.js'],
    ['migrations', '1789900000000_referral_secure_page_control.js', '1789800000000_public_link_index.js'],
  ]) {
    const files = fs.readdirSync(path.join(__dirname, '..', dir)).filter((f) => /^\d+_.*\.js$/.test(f)).sort();
    assert.ok(files.includes(self), self);
    assert.ok(files.includes(before), before);
    assert.equal(files.indexOf(self), files.indexOf(before) + 1, `${self} sorts directly after ${before}`);
    const nums = files.map((f) => Number(f.split('_')[0]));
    assert.equal(new Set(nums).size, nums.length, `${dir}: unique numbers`);
    assert.deepEqual([...nums].sort((a, b) => a - b), nums, `${dir}: filename order = numeric order`);
  }
});

test('register(): a referral_page link must expire; the memory index refuses an unknown kind like the CHECK', async () => {
  const mem = publicLinkIndex.createMemoryBackend({ tenants: () => ({ tenant_id: 'T1', slug: 'carein', status: 'active' }) });
  publicLinkIndex.setBackendForTests(mem);
  try {
    const req = { tenant: { id: 'T1' } };
    await assert.rejects(publicLinkIndex.register(req, [{ hash: 'a'.repeat(64), kind: 'referral_page', expiresAt: null }]));
    await publicLinkIndex.register(req, [{ hash: 'b'.repeat(64), kind: 'referral_page', expiresAt: new Date().toISOString() }]);
    assert.equal(mem.rows.get('b'.repeat(64)).kind, 'referral_page');
  } finally {
    publicLinkIndex.resetBackendForTests();
  }
});
