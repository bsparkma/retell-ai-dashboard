'use strict';

/**
 * 1795700000000_tc_referral_forms_nudge (feature/referral-forms-nudge):
 *
 *   - tc_referral_directory_forms: columns, the FK to the directory pair, the
 *     per-entry version UNIQUE, every CHECK inline and equal to the contract
 *     (types, 10 MB), the MT-2b2 office FORMAT check (no office key named),
 *     and carein_app granted SELECT, INSERT only — no UPDATE, no DELETE
 *   - tc_referral_events.sent_method: one nullable column, its CHECK inline,
 *     NULL-SAFE (a NULL verb cannot carry a method) and equal to the contract
 *   - no new verb, no new status (those CHECKs untouched)
 *   - down(): drops the column and CHECK; refuses while a form is on file
 *   - numbered above develop's newest (1795600000000), unique, in order
 *   - every column the stores name exists once every migration has run
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');

const { buildTenantSchema, MIGRATIONS_DIR } = require('../scripts/lib/tenantSchemaReplay');
const migration = require('../migrations-tenant/1795700000000_tc_referral_forms_nudge.js');
const contract = require('../tc/contract.gen.cjs');
const formStore = require('../routes/tc/referralDirectoryFormStore');

const FILE = '1795700000000_tc_referral_forms_nudge.js';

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

const constraint = (calls, name) => calls.find((c) => c.op === 'addConstraint' && c.args[1] === name);
const check = (calls, name) => String(constraint(calls, name).args[2].check);
const inList = (sql) => /IN \(([^)]+)\)/.exec(sql)[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));

test('the forms table: its columns, NOT NULL throughout, uuid key', () => {
  const calls = capture(migration);
  const created = calls.filter((c) => c.op === 'createTable');
  assert.equal(created.length, 1);
  assert.equal(created[0].args[0], 'tc_referral_directory_forms');
  const cols = created[0].args[1];
  assert.deepEqual(Object.keys(cols), formStore.FORM_COLS, 'the store names exactly these columns');
  assert.equal(cols.form_id.primaryKey, true);
  for (const [name, def] of Object.entries(cols)) {
    if (name !== 'form_id') assert.equal(def.notNull, true, name);
  }
});

test('a form can only point at THIS office’s entry (FK on the pair), one row per version', () => {
  const calls = capture(migration);
  assert.deepEqual(constraint(calls, migration.ENTRY_FK).args[2], {
    foreignKeys: { columns: ['office_id', 'entry_id'], references: 'tc_referral_directory(office_id, entry_id)' },
  });
  assert.deepEqual(constraint(calls, migration.VERSION_UNIQUE).args[2], { unique: ['office_id', 'entry_id', 'version'] });
  assert.doesNotMatch(JSON.stringify(constraint(calls, migration.ENTRY_FK).args[2]), /onDelete/i, 'no cascade: forms are never deleted');
});

test('every forms CHECK is inline and equal to the contract; the office check is the format check', () => {
  const calls = capture(migration);
  const t = 'tc_referral_directory_forms';
  assert.deepEqual(inList(check(calls, `${t}_content_type_check`)), [...contract.TC_REFERRAL_DIRECTORY_FORM_TYPES]);
  assert.equal(check(calls, `${t}_size_check`), `size_bytes BETWEEN 1 AND ${contract.TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES}`);
  assert.equal(contract.TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES, 10 * 1024 * 1024);
  assert.equal(check(calls, `${t}_office_check`), "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'");
  assert.equal(check(calls, `${t}_version_check`), 'version >= 1');
  assert.equal(check(calls, `${t}_file_name_check`), 'char_length(btrim(file_name)) BETWEEN 1 AND 150');
  const src = fs.readFileSync(`${MIGRATIONS_DIR}/${FILE}`, 'utf8').replace(/^\s*\*.*$/gm, '');
  assert.doesNotMatch(src, /'roland'|'valley'/, 'no CHECK names an office key (MT-2b2)');
});

test('carein_app gets SELECT, INSERT on the forms table — no UPDATE, no DELETE — in this migration', () => {
  const calls = capture(migration);
  const grants = calls.filter((c) => c.op === 'sql').map((c) => String(c.args[0])).join('\n');
  assert.match(grants, /REVOKE ALL ON TABLE tc_referral_directory_forms FROM PUBLIC/);
  assert.match(grants, /GRANT SELECT, INSERT ON TABLE tc_referral_directory_forms TO %I/);
  assert.doesNotMatch(grants, /GRANT[^']*(UPDATE|DELETE)[^']*tc_referral_directory_forms/);
});

test('sent_method: one nullable column; its CHECK is inline, NULL-safe and equal to the contract', () => {
  const calls = capture(migration);
  const adds = calls.filter((c) => c.op === 'addColumns');
  assert.deepEqual(adds.map((c) => [c.args[0], c.args[1]]), [['tc_referral_events', { sent_method: { type: 'text' } }]]);
  const rule = check(calls, 'tc_referral_events_sent_method_check');
  assert.equal(
    rule,
    "sent_method IS NULL OR (verb IS NOT NULL AND verb = 'mark_sent' AND sent_method IN ('their_website', 'fax', 'phone', 'hand_delivered', 'other'))"
  );
  assert.deepEqual(inList(rule), [...contract.TC_REFERRAL_SENT_METHODS]);
  // Every key of the label map, and nothing else: a new value is a compile error there AND a red test here.
  assert.deepEqual(Object.keys(contract.TC_REFERRAL_SENT_METHOD_LABELS), [...contract.TC_REFERRAL_SENT_METHODS]);
});

test('no new verb and no new status: those CHECKs are untouched', () => {
  const calls = capture(migration);
  const names = calls.filter((c) => c.op === 'addConstraint' || c.op === 'dropConstraint').map((c) => c.args[1]);
  assert.ok(!names.some((n) => /verb_check|status_check/.test(n) && n !== 'tc_referral_events_sent_method_check'));
  assert.equal(contract.TcReferralStatus.options.length, 9);
  assert.ok(!contract.TC_REFERRAL_ALL_EVENT_VERBS.includes('mark_sent_other'));
});

test('down() drops the column and its CHECK, and refuses while any form is on file before dropping the table', () => {
  const calls = capture(migration, 'down');
  const dropCheck = calls.findIndex((c) => c.op === 'dropConstraint' && c.args[1] === 'tc_referral_events_sent_method_check');
  const dropCol = calls.findIndex((c) => c.op === 'dropColumns' && c.args[1][0] === 'sent_method');
  const guard = calls.findIndex((c) => c.op === 'sql' && /RAISE EXCEPTION/.test(String(c.args[0])));
  const dropTable = calls.findIndex((c) => c.op === 'dropTable' && c.args[0] === 'tc_referral_directory_forms');
  assert.ok(dropCheck > -1 && dropCol > dropCheck, 'CHECK, then column');
  assert.ok(guard > -1 && dropTable > guard, 'the refusal runs before the drop');
});

test("numbered above develop's newest (1795600000000); unique; filename order = numeric order", () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_/.test(f)).sort();
  assert.ok(files.includes(FILE));
  assert.ok(files.includes('1795600000000_tc_messages_scheduled.js'));
  const nums = files.map((f) => Number(f.split('_')[0]));
  assert.equal(new Set(nums).size, nums.length, 'unique numbers');
  assert.deepEqual([...nums].sort((a, b) => a - b), nums, 'filename order = numeric order');
  assert.ok(Number(FILE.split('_')[0]) > 1795600000000);
});

test('every column the stores name exists once every migration has run', () => {
  const schema = buildTenantSchema();
  for (const c of formStore.FORM_COLS) assert.ok(schema.get('tc_referral_directory_forms').has(c), c);
  assert.ok(schema.get('tc_referral_events').has('sent_method'));
  const store = require('../routes/tc/referralStore');
  for (const c of store.EVENT_COLS) assert.ok(schema.get('tc_referral_events').has(c), `event column ${c}`);
});
