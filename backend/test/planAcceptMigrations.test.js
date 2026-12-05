'use strict';

/**
 * CB-A's two migrations, by what they hand node-pg-migrate:
 *
 *   tenant 1797100000000_tc_plan_accept
 *     - three tables: the office's consent wording, the acceptances (ONE per
 *       sent version: page_id unique), the chart-note items ((page, event) key)
 *     - FKs: an acceptance to its version and to tc_cases(office_id, case_id)
 *       ON DELETE RESTRICT (fix round 1); an item to its version and to its
 *       case event, cascading
 *     - every CHECK inline; office by format only; the preferred times and the
 *       chart events equal the contract; an approval names a hash, or nothing
 *     - grants: acceptances and items SELECT + INSERT only (immutable); consent
 *       UPDATE of named columns; no DELETE anywhere
 *     - no column holds a raw user-agent or IP
 *     - down refuses while an acceptance or consent wording exists, before
 *       anything changes
 *   control 1790200000000_tc_plan_accept_control
 *     - the office_setting key CHECK = officeSettingKeys (fourteen, the newest)
 *     - down refuses while a switch is ON, then restores 1790100000000's CHECK
 *   numbering: each sorts directly after develop's newest at authoring time
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const tenantMig = require('../migrations-tenant/1797100000000_tc_plan_accept.js');
const controlMig = require('../migrations/1790200000000_tc_plan_accept_control.js');
const cbp1 = require('../migrations/1790100000000_tc_plan_page_control.js');
const contract = require('../tc/contract.gen.cjs');
const keys = require('../platform/officeSettingKeys');
const store = require('../routes/tc/planAcceptStore');

function capture(mig, direction = 'up') {
  const calls = [];
  const rec = (op) => (...args) => calls.push({ op, args });
  const pgm = {
    func: (s) => ({ func: s }),
    createTable: rec('createTable'),
    dropTable: rec('dropTable'),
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

test('tenant: three tables; one acceptance per version; cascading FKs; the store names only real columns', () => {
  const up = capture(tenantMig);
  const tables = up.filter((c) => c.op === 'createTable');
  assert.deepEqual(tables.map((c) => c.args[0]), ['tc_plan_accept_consent', 'tc_plan_page_acceptances', 'tc_plan_page_chart_items']);
  const byTable = Object.fromEntries(tables.map((c) => [c.args[0], c.args[1]]));
  assert.equal(byTable.tc_plan_page_acceptances.page_id.unique, true, 'one acceptance per sent version');
  assert.equal(byTable.tc_plan_accept_consent.office_id.primaryKey, true, 'one wording per office');
  const fk = (name) => up.find((c) => c.op === 'addConstraint' && c.args[1] === name).args[2].foreignKeys;
  // (Fix round 1, F1) RESTRICT: a case or page delete can never take an acceptance with it.
  assert.deepEqual(fk('tc_plan_page_acceptances_page_fk'), { columns: ['page_id'], references: 'tc_plan_pages(page_id)', onDelete: 'RESTRICT' });
  assert.deepEqual(fk('tc_plan_page_acceptances_case_fk'), {
    columns: ['office_id', 'case_id'],
    references: 'tc_cases(office_id, case_id)',
    onDelete: 'RESTRICT',
  });
  assert.deepEqual(fk('tc_plan_page_chart_items_page_fk'), { columns: ['page_id'], references: 'tc_plan_pages(page_id)', onDelete: 'CASCADE' });
  assert.deepEqual(fk('tc_plan_page_chart_items_event_fk'), { columns: ['event_id'], references: 'tc_case_events(event_id)', onDelete: 'CASCADE' });
  const pk = up.find((c) => c.op === 'addConstraint' && c.args[1] === 'tc_plan_page_chart_items_pkey').args[2];
  assert.deepEqual(pk, { primaryKey: ['page_id', 'event'] });
  // No raw user-agent or IP, no snapshot copy.
  const cols = Object.keys(byTable.tc_plan_page_acceptances);
  for (const bad of ['user_agent', 'ip', 'ip_address', 'content', 'recipient_address']) assert.ok(!cols.includes(bad), bad);
  for (const c of store.CONSENT_COLS) assert.ok(Object.keys(byTable.tc_plan_accept_consent).includes(c), c);
  for (const c of store.ACCEPTANCE_COLS) assert.ok(cols.includes(c), c);
  for (const c of store.CHART_ITEM_COLS) assert.ok(Object.keys(byTable.tc_plan_page_chart_items).includes(c), c);
});

test('tenant: every CHECK inline; office by format; the vocabularies equal the contract', () => {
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
  assert.deepEqual(tenantMig.PREFERRED_TIMES, [...contract.PLAN_ACCEPT_TIMES]);
  assert.deepEqual(inList(c.tc_plan_page_acceptances.tc_plan_page_acceptances_times_check), tenantMig.PREFERRED_TIMES);
  assert.deepEqual(tenantMig.CHART_EVENTS, [...contract.PLAN_CHART_EVENTS]);
  assert.deepEqual(inList(c.tc_plan_page_chart_items.tc_plan_page_chart_items_event_check), tenantMig.CHART_EVENTS);
  assert.match(c.tc_plan_page_acceptances.tc_plan_page_acceptances_name_check, /BETWEEN 2 AND 120/);
  assert.equal(contract.PLAN_ACCEPT_NAME_MIN, 2);
  assert.equal(contract.PLAN_ACCEPT_NAME_MAX, 120);
  assert.match(c.tc_plan_page_acceptances.tc_plan_page_acceptances_note_check, /<= 300/);
  assert.equal(contract.PLAN_ACCEPT_NOTE_MAX, 300);
  assert.match(c.tc_plan_accept_consent.tc_plan_accept_consent_text_check, /<= 4000/);
  assert.equal(contract.PLAN_ACCEPT_CONSENT_MAX, 4000);
  assert.match(
    c.tc_plan_accept_consent.tc_plan_accept_consent_approval_check,
    /^\(approved = false AND approved_hash IS NULL .*\) OR \(approved = true AND approved_hash IS NOT NULL AND approved_hash ~ '\^\[0-9a-f\]\{64\}\$'/
  );
});

test('tenant: grants — acceptances and items are immutable (SELECT, INSERT); consent UPDATE of named columns; no DELETE', () => {
  const sql = capture(tenantMig)
    .filter((c) => c.op === 'sql')
    .map((c) => String(c.args[0]))
    .join('\n');
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE tc_plan_page_acceptances TO/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE tc_plan_page_chart_items TO/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE tc_plan_accept_consent TO/);
  assert.match(
    sql,
    /GRANT UPDATE \(consent_text, version, approved, approved_hash, approved_by, approved_at, updated_by, updated_at\) ON TABLE tc_plan_accept_consent/
  );
  assert.doesNotMatch(sql, /UPDATE[^;]*ON TABLE tc_plan_page_acceptances/);
  assert.doesNotMatch(sql, /DELETE/);
  assert.doesNotMatch(sql, /GRANT [^;(]*UPDATE ON TABLE/);
});

test('tenant: down refuses while an acceptance or consent wording exists, before anything changes', () => {
  const down = capture(tenantMig, 'down');
  assert.equal(down[0].op, 'sql');
  const guard = String(down[0].args[0]);
  assert.match(guard, /EXISTS \(SELECT 1 FROM tc_plan_page_acceptances\)[\s\S]*RAISE EXCEPTION/);
  assert.match(guard, /EXISTS \(SELECT 1 FROM tc_plan_accept_consent\)[\s\S]*RAISE EXCEPTION/);
  assert.deepEqual(
    down.filter((c) => c.op === 'dropTable').map((c) => c.args[0]),
    ['tc_plan_page_chart_items', 'tc_plan_page_acceptances', 'tc_plan_accept_consent']
  );
  // up/down are inverses on the tables they name.
  const upTables = capture(tenantMig).filter((c) => c.op === 'createTable').map((c) => c.args[0]);
  assert.deepEqual([...upTables].reverse(), down.filter((c) => c.op === 'dropTable').map((c) => c.args[0]));
});

test('control: the key CHECK is officeSettingKeys (the newest, fourteen); the accept switch is a switch', () => {
  const up = capture(controlMig);
  assert.deepEqual(inList(checks(up, 'office_setting_key_vocabulary')[0]).sort(), [...keys.OFFICE_SETTING_KEYS].sort());
  assert.equal(keys.OFFICE_SETTING_KEYS.length, 14);
  assert.equal(keys.KIND.tc_plan_accept_enabled, 'switch');
  assert.equal(up.filter((c) => c.op === 'addConstraint').length, 1, 'only the key CHECK changes');
});

test('control: down refuses while a switch is ON, then restores 1790100000000’s key CHECK exactly', () => {
  const down = capture(controlMig, 'down');
  const guard = String(down[0].args[0]);
  assert.match(guard, /setting_key = 'tc_plan_accept_enabled' AND value = 'true'::jsonb[\s\S]*RAISE EXCEPTION/);
  assert.match(String(down[1].args[0]), /^DELETE FROM office_setting WHERE setting_key = 'tc_plan_accept_enabled'$/);
  assert.equal(checks(down, 'office_setting_key_vocabulary')[0], cbp1.KEY_CHECK);
});

test("numbering: each sorts directly after develop's newest at authoring time", () => {
  for (const [dir, self, before] of [
    ['migrations-tenant', '1797100000000_tc_plan_accept.js', '1797000000000_tc_plan_pages.js'],
    ['migrations', '1790200000000_tc_plan_accept_control.js', '1790100000000_tc_plan_page_control.js'],
  ]) {
    const files = fs.readdirSync(path.join(__dirname, '..', dir)).filter((f) => /^\d+_.*\.js$/.test(f)).sort();
    assert.equal(files.indexOf(self), files.indexOf(before) + 1, `${self} sorts directly after ${before}`);
    const numbers = files.map((f) => f.split('_')[0]);
    assert.equal(new Set(numbers).size, numbers.length, `${dir}: unique numbers`);
  }
});
