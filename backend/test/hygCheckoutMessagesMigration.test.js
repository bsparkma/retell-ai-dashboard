'use strict';

/**
 * HM-1's tenant migration, 1796600000000_hyg_checkout_messages: one new table
 * keyed by the hygiene VISIT (not the card), its CHECKs (office format, body
 * 1..1000 and not blank, ack both-or-neither), the composite FK to hyg_visit,
 * the visit index, the write-once acknowledgement trigger, the column-scoped
 * grant (UPDATE of the two ack columns only — no DELETE, no body edit), a down
 * that refuses while rows exist, numbered above every migration before it, and
 * the store's columns all present once every migration has run.
 *
 * The REAL up/down, the CHECKs, the trigger and the grants executed against
 * Postgres are scripts/hyg-checkout-messages-verify-queries.js (a CI step).
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');

const { buildTenantSchema, MIGRATIONS_DIR } = require('../scripts/lib/tenantSchemaReplay');
const migration = require('../migrations-tenant/1796600000000_hyg_checkout_messages.js');
const messageStore = require('../services/hyg/checkoutMessageStore');
const contract = require('../tc/contract.gen.cjs');

const SELF = 1796600000000;
const TABLE = 'hyg_checkout_messages';

function capture(direction = 'up') {
  const calls = [];
  const rec = (op) => (...args) => calls.push({ op, args });
  const pgm = {
    func: (expr) => ({ __func: expr }),
    sql: rec('sql'),
    createTable: rec('createTable'),
    dropTable: rec('dropTable'),
    addConstraint: rec('addConstraint'),
    createIndex: rec('createIndex'),
    addColumns: rec('addColumns'),
    dropColumns: rec('dropColumns'),
    dropConstraint: rec('dropConstraint'),
  };
  migration[direction](pgm);
  return calls;
}

const upSql = () =>
  capture()
    .filter((c) => c.op === 'sql')
    .map((c) => String(c.args[0]))
    .join('\n');

test('one new table, exactly the specified columns; touches no existing table', () => {
  const calls = capture();
  const created = calls.filter((c) => c.op === 'createTable');
  assert.equal(created.length, 1);
  assert.equal(created[0].args[0], TABLE);
  const cols = created[0].args[1];
  assert.deepEqual(Object.keys(cols), [
    'message_id',
    'office_id',
    'visit_id',
    'apt_num',
    'author_email',
    'body',
    'created_at',
    'acknowledged_at',
    'acknowledged_by',
  ]);
  assert.equal(cols.message_id.type, 'uuid');
  assert.equal(cols.message_id.primaryKey, true);
  assert.equal(cols.visit_id.type, 'uuid');
  assert.equal(cols.apt_num.type, 'bigint');
  for (const c of ['office_id', 'visit_id', 'apt_num', 'author_email', 'body', 'created_at']) {
    assert.equal(cols[c].notNull, true, c);
  }
  for (const c of ['acknowledged_at', 'acknowledged_by']) {
    assert.notEqual(cols[c].notNull, true, `${c} is nullable: unseen until "Got it"`);
  }
  assert.equal(calls.filter((c) => ['addColumns', 'dropColumns', 'dropConstraint', 'dropTable'].includes(c.op)).length, 0);
  for (const c of calls.filter((x) => x.op === 'addConstraint' || x.op === 'createIndex')) {
    assert.equal(c.args[0], TABLE);
  }
});

test('the CHECKs: office FORMAT (never a list), body 1..1000 and not blank, ack both-or-neither', () => {
  const checks = Object.fromEntries(
    capture()
      .filter((c) => c.op === 'addConstraint' && c.args[2].check)
      .map((c) => [c.args[1], c.args[2].check])
  );
  assert.deepEqual(checks, {
    hyg_checkout_messages_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
    hyg_checkout_messages_apt_num_check: 'apt_num > 0',
    hyg_checkout_messages_body_check: "char_length(body) BETWEEN 1 AND 1000 AND btrim(body) <> ''",
    hyg_checkout_messages_author_check: 'char_length(btrim(author_email)) BETWEEN 1 AND 320',
    hyg_checkout_messages_ack_check: '(acknowledged_at IS NULL) = (acknowledged_by IS NULL)',
    hyg_checkout_messages_ack_by_check:
      'acknowledged_by IS NULL OR char_length(btrim(acknowledged_by)) BETWEEN 1 AND 320',
  });
  assert.doesNotMatch(Object.values(checks).join('\n'), /\bIN \(/, 'no office list');
});

test('the cap is one number: migration BODY_MAX == the contract cap == the CHECK literal', () => {
  assert.equal(migration.BODY_MAX, 1000);
  assert.equal(contract.HYG_CHECKOUT_MESSAGE_MAX, migration.BODY_MAX);
  assert.match(migration.CHECKS.hyg_checkout_messages_body_check, new RegExp(`BETWEEN 1 AND ${migration.BODY_MAX}\\b`));
});

test('the composite FK to hyg_visit(visit_id, office), NO ACTION; the visit index', () => {
  const calls = capture();
  const fk = calls.find((c) => c.op === 'addConstraint' && c.args[1] === 'hyg_checkout_messages_visit_fk');
  assert.ok(fk, 'FK present');
  assert.deepEqual(fk.args[2].foreignKeys.columns, ['visit_id', 'office_id']);
  assert.equal(fk.args[2].foreignKeys.references, 'hyg_visit(visit_id, office)');
  assert.equal(fk.args[2].foreignKeys.onDelete, 'NO ACTION');
  const idx = calls.filter((c) => c.op === 'createIndex');
  assert.deepEqual(idx.map((c) => [c.args[1], c.args[2].name]), [[['office_id', 'visit_id', 'created_at'], 'hyg_checkout_messages_visit_idx']]);
});

test('the acknowledgement is write-once: a BEFORE UPDATE trigger raises check_violation on a changed ack', () => {
  const sql = upSql();
  assert.match(sql, /CREATE FUNCTION hyg_checkout_messages_ack_once\(\) RETURNS trigger/);
  assert.match(sql, /IF OLD\.acknowledged_at IS NOT NULL/);
  assert.match(sql, /IS DISTINCT FROM \(OLD\.acknowledged_at, OLD\.acknowledged_by\)/);
  assert.match(sql, /ERRCODE = 'check_violation'/);
  assert.match(sql, /CREATE TRIGGER hyg_checkout_messages_ack_once\s+BEFORE UPDATE ON hyg_checkout_messages\s+FOR EACH ROW/);
});

test('grants: SELECT + INSERT, UPDATE of (acknowledged_at, acknowledged_by) ONLY; no DELETE, no table-wide UPDATE', () => {
  const sql = upSql();
  assert.match(sql, /REVOKE ALL ON TABLE hyg_checkout_messages FROM PUBLIC/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE hyg_checkout_messages TO %I/);
  assert.match(sql, /GRANT UPDATE \(acknowledged_at, acknowledged_by\) ON TABLE hyg_checkout_messages TO %I/);
  assert.doesNotMatch(sql, /GRANT[^;']*DELETE/);
  assert.doesNotMatch(sql, /GRANT (SELECT, INSERT, )?UPDATE ON/);
  assert.doesNotMatch(sql, /GRANT UPDATE \([^)]*\b(body|author_email|created_at|office_id|visit_id|apt_num)\b/);
});

test('down() runs its refusing guard FIRST, then drops the table and the trigger function — nothing else', () => {
  const calls = capture('down');
  assert.deepEqual(
    calls.map((c) => [c.op, c.op === 'sql' ? String(c.args[0]).trim().slice(0, 40) : c.args[0]]),
    [
      ['sql', migration.DOWN_GUARD.trim().slice(0, 40)],
      ['dropTable', TABLE],
      ['sql', 'DROP FUNCTION IF EXISTS hyg_checkout_mes'],
    ]
  );
  assert.equal(calls[0].args[0], migration.DOWN_GUARD);
  assert.match(migration.DOWN_GUARD, /EXISTS \(SELECT 1 FROM hyg_checkout_messages\)/);
  assert.match(migration.DOWN_GUARD, /RAISE EXCEPTION/);
  assert.match(migration.DOWN_GUARD, /ERRCODE = 'restrict_violation'/);
});

test('numbered above every earlier tenant migration; numeric order == filename order; unique; uniform width', () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_/.test(f));
  const numbers = files.map((f) => Number(f.split('_')[0]));
  assert.equal(new Set(numbers).size, numbers.length);
  assert.ok(files.every((f) => f.split('_')[0].length === 13));
  const byName = [...files].sort();
  const byNumber = [...files].sort((a, b) => Number(a.split('_')[0]) - Number(b.split('_')[0]));
  assert.deepEqual(byName, byNumber);
  assert.ok(numbers.includes(SELF));
  assert.ok(SELF > 1796500000000, "above develop's newest when this was written (EL-2d send claim)");
});

test('every column the store reads exists once every tenant migration has run', () => {
  const table = buildTenantSchema().get(TABLE);
  assert.ok(table, `${TABLE} exists in the replayed schema`);
  assert.deepEqual(messageStore.COLS.filter((c) => !table.has(c)), []);
});
