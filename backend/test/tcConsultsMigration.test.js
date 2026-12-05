'use strict';

/**
 * 1796800000000_tc_consults (CB-1, feature/tc-consult-builder-cb1):
 *
 *   - tc_consults: one row per (office_id, case_id), the composite FK to
 *     tc_cases(office_id, case_id) ON DELETE CASCADE, every CHECK inline and
 *     two-valued, the section list equal to the contract's CONSULT_SECTIONS,
 *     the caps equal to the contract's, the office FORMAT check (no list)
 *   - tc_gallery_cases: consent_on_file NOT NULL DEFAULT false, consent_by,
 *     consent_at, and marked ⇔ who ⇔ when
 *   - grants: SELECT, INSERT, UPDATE for the app role, no DELETE
 *   - down(): the guard runs FIRST and refuses (RAISE) rather than deleting
 *   - numbered above develop's newest (1796700000000), unique, in order
 *   - the columns the routes name exist once every migration has run
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const { buildTenantSchema, MIGRATIONS_DIR } = require('../scripts/lib/tenantSchemaReplay');
const migration = require('../migrations-tenant/1796800000000_tc_consults.js');
const contract = require('../tc/contract.gen.cjs');

const FILE = '1796800000000_tc_consults.js';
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

test("numbered above develop's newest at authoring (1796700000000); unique; numeric order = filename order", () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_.*\.js$/.test(f)).sort();
  const numbers = files.map((f) => Number(f.split('_')[0]));
  assert.ok(files.includes('1796700000000_hyg_note_templates.js'));
  assert.ok(files.includes(FILE));
  assert.ok(1796800000000 > 1796700000000);
  assert.equal(new Set(numbers).size, numbers.length);
  assert.deepEqual([...numbers].sort((a, b) => a - b), numbers);
});

test('tc_consults: columns, types and NOT NULLs', () => {
  const calls = capture('up');
  const create = calls.find((c) => c.op === 'createTable' && c.args[0] === migration.TABLE);
  assert.ok(create);
  const cols = create.args[1];
  assert.deepEqual(Object.keys(cols), [
    'consult_id',
    'office_id',
    'case_id',
    'version',
    'sections_on',
    'findings',
    'gallery_picks',
    'financing_choices',
    'show_pay_in_full',
    'next_step',
    'presenter_notes',
    'created_at',
    'created_by',
    'updated_at',
    'updated_by',
  ]);
  assert.equal(cols.sections_on.type, 'text[]');
  assert.equal(cols.gallery_picks.type, 'uuid[]');
  assert.equal(cols.findings.type, 'jsonb');
  assert.equal(cols.financing_choices.type, 'jsonb');
  for (const [name, spec] of Object.entries(cols)) {
    if (name === 'consult_id') continue;
    assert.equal(spec.notNull, true, `${name} is NOT NULL (every CHECK reads it, so none can evaluate to NULL)`);
  }
  assert.ok(!('plan' in cols) && !('phases' in cols), 'the plan is read live from the case, never stored');
});

test('tc_consults: one per case, composite FK to the case IN ITS OFFICE, cascading', () => {
  const calls = capture('up');
  const unique = calls.find((c) => c.op === 'addConstraint' && c.args[1] === migration.CASE_UNIQUE);
  assert.deepEqual(unique.args[2], { unique: ['office_id', 'case_id'] });
  const fk = calls.find((c) => c.op === 'addConstraint' && c.args[1] === migration.CASE_FK);
  assert.deepEqual(fk.args[2], {
    foreignKeys: {
      columns: ['office_id', 'case_id'],
      references: 'tc_cases(office_id, case_id)',
      onDelete: 'CASCADE',
    },
  });
  // The FK's target exists: tc_cases_office_case_unique (1791800000000).
  assert.match(
    fs.readFileSync(path.join(MIGRATIONS_DIR, '1791800000000_tc_referrals.js'), 'utf8'),
    /addConstraint\('tc_cases', 'tc_cases_office_case_unique', \{ unique: \['office_id', 'case_id'\] \}\)/
  );
});

test('CHECKs: the section list IS the contract\'s; caps equal the contract\'s; office is a FORMAT check', () => {
  const calls = capture('up');
  const check = (name) => String(calls.find((c) => c.op === 'addConstraint' && c.args[1] === name).args[2].check);
  for (const name of Object.keys(migration.CHECKS)) {
    assert.equal(check(name), migration.CHECKS[name]);
  }
  const sections = /ARRAY\[([^\]]+)\]::text\[\]/.exec(check('tc_consults_sections_check'))[1]
    .split(',')
    .map((s) => s.trim().replace(/^'|'$/g, ''));
  // CB-T widened CONSULT_SECTIONS (Welcome, About your treatment) and replaced
  // this CHECK in 1796900000000; THIS migration's literal is CB-1's list, and
  // the current list is pinned to the contract by tcConsultBlocksMigration.test.js.
  assert.deepEqual(sections, ['images', 'found', 'wait', 'new_smile', 'patients_like_you', 'plan', 'investment', 'next_step']);
  assert.match(check('tc_consults_findings_check'), new RegExp(`<= ${contract.CONSULT_FINDINGS_MAX} `));
  assert.match(check('tc_consults_gallery_picks_check'), new RegExp(`<= ${contract.CONSULT_GALLERY_PICKS_MAX} `));
  assert.match(check('tc_consults_financing_check'), new RegExp(`<= ${contract.CONSULT_FINANCING_MAX} `));
  assert.match(check('tc_consults_next_step_check'), new RegExp(`<= ${contract.CONSULT_NEXT_STEP_MAX}$`));
  assert.match(check('tc_consults_presenter_notes_check'), new RegExp(`<= ${contract.CONSULT_PRESENTER_NOTES_MAX}$`));
  assert.equal(check('tc_consults_office_check'), "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'");
  assert.doesNotMatch(SOURCE, /'roland'|'valley'/, 'no office key is named');
  // jsonb lengths are read under a CASE: jsonb_array_length RAISES on a non-array.
  for (const name of ['tc_consults_findings_check', 'tc_consults_financing_check']) {
    assert.match(check(name), /^CASE WHEN jsonb_typeof\(\w+\) = 'array' THEN .* ELSE false END$/);
  }
});

test('tc_gallery_cases: the consent mark, defaulting to unmarked; marked ⇔ who ⇔ when', () => {
  const calls = capture('up');
  const add = calls.find((c) => c.op === 'addColumns' && c.args[0] === migration.GALLERY);
  assert.deepEqual(add.args[1], {
    consent_on_file: { type: 'boolean', notNull: true, default: false },
    consent_by: { type: 'text' },
    consent_at: { type: 'timestamptz' },
  });
  const rule = calls.find((c) => c.op === 'addConstraint' && c.args[1] === migration.CONSENT_CHECK);
  assert.equal(rule.args[0], migration.GALLERY);
  assert.equal(
    rule.args[2].check,
    'consent_on_file = (consent_by IS NOT NULL) AND consent_on_file = (consent_at IS NOT NULL)'
  );
});

test('grants: SELECT, INSERT, UPDATE on tc_consults only; PUBLIC revoked first', () => {
  const grant = capture('up').filter((c) => c.op === 'sql').map((c) => String(c.args[0])).join('\n');
  assert.match(grant, /REVOKE ALL ON TABLE tc_consults FROM PUBLIC/);
  assert.match(grant, /GRANT SELECT, INSERT, UPDATE ON TABLE tc_consults TO %I/);
  assert.doesNotMatch(grant, /DELETE/);
});

test('down(): the guard runs FIRST and refuses rather than deleting; then the slice is removed', () => {
  const calls = capture('down');
  assert.deepEqual(calls[0], { op: 'sql', args: [migration.DOWN_GUARD] });
  assert.match(migration.DOWN_GUARD, /RAISE EXCEPTION '\w+ holds saved consults/);
  assert.match(migration.DOWN_GUARD, /consent_on_file/);
  assert.doesNotMatch(migration.DOWN_GUARD, /\b(DELETE|UPDATE)\b/);
  assert.deepEqual(
    calls.slice(1).map((c) => [c.op, c.args[0]]),
    [
      ['dropConstraint', migration.GALLERY],
      ['dropColumns', migration.GALLERY],
      ['dropTable', migration.TABLE],
    ]
  );
});

test('every column the consult and gallery routes name exists after every migration', () => {
  const schema = buildTenantSchema();
  const consults = schema.get('tc_consults');
  assert.ok(consults);
  const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'routes', 'tc', 'consults.js'), 'utf8');
  const cols = /const COLS = \[([^\]]+)\]/.exec(routeSrc)[1].match(/'(\w+)'/g).map((s) => s.slice(1, -1));
  for (const c of cols) assert.ok(consults.has(c), `tc_consults.${c}`);
  const gallery = schema.get('tc_gallery_cases');
  for (const c of ['consent_on_file', 'consent_by', 'consent_at']) assert.ok(gallery.has(c), c);
});
