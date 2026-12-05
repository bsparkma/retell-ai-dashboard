'use strict';

/**
 * 1796900000000_tc_consult_blocks (CB-T, feature/tc-consult-templates):
 *
 *   - tc_consult_blocks: PK (office_id, block_key); columns and NOT NULLs; the
 *     kind / case-type lists equal the contract's; approval ⇔ hash ⇔ who ⇔
 *     when; the office FORMAT check (no list); every CHECK two-valued
 *   - tc_consults: case_type (nullable, one of the seven), personal_note
 *     (capped), block_keys (capped, slug elements, empty without a case type);
 *     the sections CHECK replaced by the contract's current list, a superset
 *     of CB-1's
 *   - grants: SELECT, INSERT, UPDATE for the app role, no DELETE
 *   - down(): the guard runs FIRST and refuses (RAISE) rather than deleting
 *   - numbered above CB-1's 1796800000000; the store's columns exist
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const { buildTenantSchema, MIGRATIONS_DIR } = require('../scripts/lib/tenantSchemaReplay');
const migration = require('../migrations-tenant/1796900000000_tc_consult_blocks.js');
const cb1 = require('../migrations-tenant/1796800000000_tc_consults.js');
const contract = require('../tc/contract.gen.cjs');
const store = require('../routes/tc/consultContentStore');

const FILE = '1796900000000_tc_consult_blocks.js';
const SOURCE = fs.readFileSync(path.join(MIGRATIONS_DIR, FILE), 'utf8');

function capture(direction) {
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
    sql: rec('sql'),
  };
  migration[direction](pgm);
  return calls;
}

/** The quoted literals inside the first ARRAY[...] of a CHECK. */
function arrayLiteral(check) {
  return /ARRAY\[([^\]]+)\]::text\[\]/
    .exec(check)[1]
    .split(',')
    .map((s) => s.trim().replace(/^'|'$/g, ''));
}

test("numbered above CB-1's 1796800000000; unique; numeric order = filename order", () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_.*\.js$/.test(f)).sort();
  const numbers = files.map((f) => Number(f.split('_')[0]));
  assert.ok(files.includes('1796800000000_tc_consults.js'));
  assert.ok(files.includes(FILE));
  assert.equal(new Set(numbers).size, numbers.length);
  assert.deepEqual([...numbers].sort((a, b) => a - b), numbers);
});

test('tc_consult_blocks: columns, NOT NULLs, PK (office_id, block_key)', () => {
  const calls = capture('up');
  const create = calls.find((c) => c.op === 'createTable' && c.args[0] === migration.TABLE);
  const cols = create.args[1];
  assert.deepEqual(Object.keys(cols), [
    'office_id',
    'block_key',
    'source',
    'kind',
    'case_types',
    'own_content',
    'disabled',
    'approved',
    'approved_hash',
    'approved_by',
    'approved_at',
    'version',
    'created_at',
    'created_by',
    'updated_at',
    'updated_by',
  ]);
  const NULLABLE = ['own_content', 'approved_hash', 'approved_by', 'approved_at'];
  for (const [name, spec] of Object.entries(cols)) {
    assert.equal(spec.notNull === true, !NULLABLE.includes(name), `${name} NOT NULL = ${!NULLABLE.includes(name)}`);
  }
  assert.equal(cols.own_content.type, 'jsonb');
  assert.equal(cols.case_types.type, 'text[]');
  const pk = calls.find((c) => c.op === 'addConstraint' && c.args[1] === migration.PK);
  assert.deepEqual(pk.args[2], { primaryKey: ['office_id', 'block_key'] });
});

test('tc_consult_blocks CHECKs: lists equal the contract; approval ⇔ hash ⇔ who ⇔ when; nullable columns read safely', () => {
  const calls = capture('up');
  const check = (name) => String(calls.find((c) => c.op === 'addConstraint' && c.args[1] === name).args[2].check);
  for (const name of Object.keys(migration.CHECKS)) assert.equal(check(name), migration.CHECKS[name]);
  assert.deepEqual(arrayLiteral(check('tc_consult_blocks_case_types_check')), [...contract.CONSULT_CASE_TYPES]);
  const kinds = /kind IN \(([^)]+)\)/.exec(check('tc_consult_blocks_kind_check'))[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
  assert.deepEqual(kinds, [...contract.CONSULT_BLOCK_KINDS]);
  assert.equal(check('tc_consult_blocks_key_check'), `block_key ~ '${contract.CONSULT_BLOCK_KEY_PATTERN.source}'`);
  assert.match(check('tc_consult_blocks_case_types_check'), new RegExp(`BETWEEN 1 AND ${contract.CONSULT_CASE_TYPES.length}`));
  assert.equal(
    check('tc_consult_blocks_approval_check'),
    'approved = (approved_hash IS NOT NULL) AND approved = (approved_by IS NOT NULL) AND approved = (approved_at IS NOT NULL)'
  );
  // Every nullable column is read under IS [NOT] NULL, so no CHECK can be NULL.
  for (const [name, c] of Object.entries(migration.CHECKS)) {
    for (const col of ['own_content', 'approved_hash', 'approved_by']) {
      if (c.includes(col) && !c.startsWith('approved =')) {
        assert.match(c, new RegExp(`${col} IS (NOT )?NULL`), `${name} guards ${col}`);
      }
    }
  }
  assert.equal(check('tc_consult_blocks_office_check'), "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'");
  assert.doesNotMatch(SOURCE, /'roland'|'valley'/, 'no office key is named');
});

test('tc_consults: case type, personal note, blocks — defaults keep stored consults valid; caps equal the contract', () => {
  const calls = capture('up');
  const add = calls.find((c) => c.op === 'addColumns' && c.args[0] === migration.CONSULTS);
  assert.deepEqual(add.args[1], {
    case_type: { type: 'text' },
    personal_note: { type: 'text', notNull: true, default: '' },
    block_keys: { type: 'text[]', notNull: true, default: { func: "'{}'::text[]" } },
  });
  const check = (name) => String(calls.find((c) => c.op === 'addConstraint' && c.args[1] === name).args[2].check);
  assert.deepEqual(arrayLiteral(check('tc_consults_case_type_check')), [...contract.CONSULT_CASE_TYPES]);
  assert.match(check('tc_consults_case_type_check'), /^case_type IS NULL OR /);
  assert.equal(check('tc_consults_personal_note_check'), `char_length(personal_note) <= ${contract.CONSULT_PERSONAL_NOTE_MAX}`);
  assert.match(check('tc_consults_block_keys_check'), new RegExp(`^cardinality\\(block_keys\\) <= ${contract.CONSULT_BLOCKS_MAX} `));
  assert.match(check('tc_consults_block_keys_check'), /case_type IS NOT NULL OR cardinality\(block_keys\) = 0/);
  // The element pattern is the contract's block key pattern.
  assert.ok(check('tc_consults_block_keys_check').includes(contract.CONSULT_BLOCK_KEY_PATTERN.source.slice(1, -1)));
});

test("the sections CHECK is replaced by the contract's list, a superset of CB-1's", () => {
  const calls = capture('up');
  const drop = calls.findIndex((c) => c.op === 'dropConstraint' && c.args[1] === migration.SECTIONS_CHECK);
  const add = calls.findIndex((c) => c.op === 'addConstraint' && c.args[1] === migration.SECTIONS_CHECK);
  assert.ok(drop > -1 && add > drop);
  const now = arrayLiteral(calls[add].args[2].check);
  assert.deepEqual(now, [...contract.CONSULT_SECTIONS]);
  const old = arrayLiteral(cb1.CHECKS.tc_consults_sections_check);
  for (const k of old) assert.ok(now.includes(k), `${k} still allowed`);
  assert.equal(migration.OLD_SECTIONS_RULE, cb1.CHECKS.tc_consults_sections_check, 'down restores exactly CB-1\'s rule');
});

test('grants: SELECT, INSERT, UPDATE on tc_consult_blocks only; PUBLIC revoked first', () => {
  const grant = capture('up').filter((c) => c.op === 'sql').map((c) => String(c.args[0])).join('\n');
  assert.match(grant, /REVOKE ALL ON TABLE tc_consult_blocks FROM PUBLIC/);
  assert.match(grant, /GRANT SELECT, INSERT, UPDATE ON TABLE tc_consult_blocks TO %I/);
  assert.doesNotMatch(grant, /DELETE/);
});

test('down(): the guard runs FIRST and refuses rather than deleting; then CB-1\'s shape is restored', () => {
  const calls = capture('down');
  assert.deepEqual(calls[0], { op: 'sql', args: [migration.DOWN_GUARD] });
  assert.match(migration.DOWN_GUARD, /RAISE EXCEPTION 'tc_consult_blocks holds/);
  assert.match(migration.DOWN_GUARD, /sections_on && ARRAY\['intro', 'education', 'wait'\]/);
  assert.doesNotMatch(migration.DOWN_GUARD, /\b(DELETE|UPDATE)\b/);
  assert.deepEqual(
    calls.slice(1).map((c) => [c.op, c.args[0], c.args[1]]),
    [
      ['dropConstraint', migration.CONSULTS, migration.SECTIONS_CHECK],
      ['addConstraint', migration.CONSULTS, migration.SECTIONS_CHECK],
      ...Object.keys(migration.CONSULT_CHECKS).map((n) => ['dropConstraint', migration.CONSULTS, n]),
      ['dropColumns', migration.CONSULTS, ['block_keys', 'personal_note', 'case_type']],
      ['dropTable', migration.TABLE, { ifExists: true }],
    ]
  );
});

test('every column the content store and the consult route name exists after every migration', () => {
  const schema = buildTenantSchema();
  const blocks = schema.get('tc_consult_blocks');
  for (const c of store.COLS) assert.ok(blocks.has(c), `tc_consult_blocks.${c}`);
  const consults = schema.get('tc_consults');
  for (const c of ['case_type', 'personal_note', 'block_keys']) assert.ok(consults.has(c), `tc_consults.${c}`);
  for (const sql of Object.values(store.STATEMENTS)) assert.doesNotMatch(sql, /SELECT \*/);
});
