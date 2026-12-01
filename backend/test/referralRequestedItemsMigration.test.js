'use strict';

/**
 * 1796100000000_tc_referral_requested_items (feature/referral-requested-items, RF-2):
 *
 *   - tc_referral_directory.requested_items and
 *     tc_referrals.requested_items_confirmed: text[] NOT NULL DEFAULT '{}'
 *   - each column's CHECK names exactly the contract's ten keys, INLINE, in the
 *     contract's order (TC_REFERRAL_REQUESTED_ITEMS), and is one-dimensional
 *   - additive: no table created, no other column or CHECK touched, no GRANT
 *     (the tables' table-level grants cover new columns)
 *   - down(): drops both columns and both CHECKs, and nothing else
 *   - numbered after develop's newest (1795800000000) and the two reserved
 *     numbers; unique; filename order = numeric order
 *   - every column the stores name exists once every migration has run
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');

const { buildTenantSchema, MIGRATIONS_DIR } = require('../scripts/lib/tenantSchemaReplay');
const migration = require('../migrations-tenant/1796100000000_tc_referral_requested_items.js');
const contract = require('../tc/contract.gen.cjs');
const store = require('../routes/tc/referralStore');

const FILE = '1796100000000_tc_referral_requested_items.js';

function capture(direction = 'up') {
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
  migration[direction](pgm);
  return calls;
}

/** The quoted literals inside ARRAY[...] of a CHECK, in order. */
function arrayLiterals(check) {
  const m = /ARRAY\[([^\]]+)\]::text\[\]/.exec(check);
  assert.ok(m, `no ARRAY[...]::text[] in ${check}`);
  return m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
}

test('up(): two text[] NOT NULL DEFAULT {} columns, one per table, nothing else', () => {
  const calls = capture('up');
  const ops = calls.map((c) => c.op);
  assert.deepEqual(ops, ['addColumns', 'addConstraint', 'addColumns', 'addConstraint']);
  const [dir, ref] = calls.filter((c) => c.op === 'addColumns');
  assert.equal(dir.args[0], 'tc_referral_directory');
  assert.deepEqual(Object.keys(dir.args[1]), ['requested_items']);
  assert.equal(ref.args[0], 'tc_referrals');
  assert.deepEqual(Object.keys(ref.args[1]), ['requested_items_confirmed']);
  for (const def of [dir.args[1].requested_items, ref.args[1].requested_items_confirmed]) {
    assert.equal(def.type, 'text[]');
    assert.equal(def.notNull, true);
    assert.deepEqual(def.default, { func: "'{}'::text[]" });
  }
  assert.ok(!calls.some((c) => c.op === 'sql'), 'no GRANT, no raw SQL');
});

test('both CHECKs name exactly TC_REFERRAL_REQUESTED_ITEMS, inline and in order, and are one-dimensional', () => {
  const calls = capture('up');
  const checks = calls.filter((c) => c.op === 'addConstraint');
  assert.deepEqual(
    checks.map((c) => [c.args[0], c.args[1]]),
    [
      ['tc_referral_directory', 'tc_referral_directory_requested_items_check'],
      ['tc_referrals', 'tc_referrals_requested_items_confirmed_check'],
    ]
  );
  assert.equal(contract.TC_REFERRAL_REQUESTED_ITEMS.length, 10);
  for (const c of checks) {
    const sql = String(c.args[2].check);
    assert.deepEqual(arrayLiterals(sql), [...contract.TC_REFERRAL_REQUESTED_ITEMS]);
    assert.match(sql, /<@ ARRAY\[/);
    assert.match(sql, /COALESCE\(array_ndims\(\w+\), 1\) = 1/);
    // Inline literals: no function, no subquery, no office key.
    assert.doesNotMatch(sql, /SELECT|roland|valley/i);
  }
  // The labels map covers every key and only those.
  assert.deepEqual(Object.keys(contract.TC_REFERRAL_REQUESTED_ITEM_LABELS), [...contract.TC_REFERRAL_REQUESTED_ITEMS]);
});

test('down(): drops both CHECKs and both columns, and nothing else', () => {
  const calls = capture('down');
  assert.deepEqual(
    calls.map((c) => [c.op, c.args[0], c.args[1]]),
    [
      ['dropConstraint', 'tc_referrals', 'tc_referrals_requested_items_confirmed_check'],
      ['dropColumns', 'tc_referrals', ['requested_items_confirmed']],
      ['dropConstraint', 'tc_referral_directory', 'tc_referral_directory_requested_items_check'],
      ['dropColumns', 'tc_referral_directory', ['requested_items']],
    ]
  );
});

test("numbered after develop's newest (1795800000000) and the two reserved numbers; unique; in order", () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_/.test(f)).sort();
  assert.ok(files.includes(FILE));
  assert.ok(files.includes('1795800000000_tc_referral_secure_page.js'));
  const nums = files.map((f) => Number(f.split('_')[0]));
  assert.equal(new Set(nums).size, nums.length, 'unique numbers');
  assert.deepEqual([...nums].sort((a, b) => a - b), nums, 'filename order = numeric order');
  const mine = Number(FILE.split('_')[0]);
  // 1795900000000 and 1796000000000 are reserved for two branches that merge first.
  assert.ok(mine > 1796000000000);
});

test('every column the stores name exists once every migration has run', () => {
  const schema = buildTenantSchema();
  for (const c of store.DIRECTORY_COLS) assert.ok(schema.get('tc_referral_directory').has(c), `directory column ${c}`);
  for (const c of store.REFERRAL_COLS) assert.ok(schema.get('tc_referrals').has(c), `referral column ${c}`);
});
