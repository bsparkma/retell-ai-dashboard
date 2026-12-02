'use strict';

/**
 * 1796300000000_tc_referral_page_findings (SP-1b, feature/referral-page-findings):
 *
 *   - tc_referral_events: the channel CHECK gains 'secure_page' (equal to the
 *     contract's RECORDED list, while R6.9's 1793100000000 CHECK stays equal to
 *     the STAFF list); the note CHECK lets a secure_page row's note be empty;
 *     the secure_page CHECK is NULL-SAFE; the (office, referral, event) UNIQUE
 *   - tc_referral_attachments: `source` NOT NULL DEFAULT 'staff', its CHECK
 *     equal to the contract; the event link and its composite FK (no ON
 *     DELETE); source ⇔ link, the specialist type and actor CHECKs
 *   - every CHECK literal inline; no office key named; no grant statement
 *   - down(): refuses while findings exist, then restores R6.9's CHECKs exactly
 *   - numbered above develop's newest (1796200000000), unique, in order
 *   - the columns the stores name exist once every migration has run
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const { buildTenantSchema, MIGRATIONS_DIR } = require('../scripts/lib/tenantSchemaReplay');
const migration = require('../migrations-tenant/1796300000000_tc_referral_page_findings.js');
const r69 = require('../migrations-tenant/1793100000000_tc_referral_correspondence.js');
const contract = require('../tc/contract.gen.cjs');

const FILE = '1796300000000_tc_referral_page_findings.js';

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

test('events: the channel CHECK is the RECORDED list; R6.9\'s stays the STAFF list; staff can never pick secure_page', () => {
  const calls = capture(migration);
  const rule = check(calls, migration.CHANNEL_CHECK);
  assert.equal(rule, "correspondence_channel IS NULL OR correspondence_channel IN ('phone', 'email', 'fax', 'other', 'secure_page')");
  assert.deepEqual(inList(rule), [...contract.TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS]);
  assert.deepEqual(inList(migration.R69_CHANNEL_CHECK), [...contract.TC_REFERRAL_CORRESPONDENCE_CHANNELS]);
  const old = capture(r69).find((c) => c.op === 'addConstraint' && c.args[1] === migration.CHANNEL_CHECK);
  assert.equal(String(old.args[2].check), migration.R69_CHANNEL_CHECK, "down() restores 1793100000000's CHECK exactly");
  assert.ok(!contract.TC_REFERRAL_CORRESPONDENCE_CHANNELS.includes('secure_page'));
  assert.equal(contract.TcReferralCorrespondenceRequest.safeParse({ direction: 'from', party: 'specialist', channel: 'secure_page', note: 'x' }).success, false);
  // Every Record<> map over the channel names all five.
  assert.deepEqual(Object.keys(contract.TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS), [...contract.TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS]);
  assert.equal(contract.TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS.secure_page, 'Secure page');
});

test('events: the note rule — R6.9\'s 1–2000, or a secure_page row\'s ≤ 2000 (may be empty); the secure_page CHECK is NULL-safe', () => {
  const calls = capture(migration);
  assert.equal(
    check(calls, migration.NOTE_CHECK),
    "verb IS DISTINCT FROM 'correspondence' OR char_length(btrim(note)) BETWEEN 1 AND 2000 OR (correspondence_channel IS NOT DISTINCT FROM 'secure_page' AND char_length(note) <= 2000)"
  );
  const old = capture(r69).find((c) => c.op === 'addConstraint' && c.args[1] === migration.NOTE_CHECK);
  assert.equal(String(old.args[2].check), migration.R69_NOTE_CHECK);
  const sp = check(calls, migration.SECURE_PAGE_CHECK);
  assert.equal(
    sp,
    "correspondence_channel IS DISTINCT FROM 'secure_page' OR (verb IS NOT DISTINCT FROM 'correspondence' AND correspondence_direction IS NOT DISTINCT FROM 'from' AND correspondence_party IS NOT DISTINCT FROM 'specialist' AND actor = 'system:specialist-page')"
  );
  assert.ok(sp.includes(`'${contract.REFERRAL_PAGE_ACTOR}'`));
  // No bare `col = 'x'` on a nullable column (actor is NOT NULL).
  assert.doesNotMatch(sp.replace(/actor = /, ''), /\b(verb|correspondence_direction|correspondence_party) = /);
  assert.deepEqual(constraint(calls, migration.EVENT_UNIQUE).args[2], { unique: ['office_id', 'referral_id', 'event_id'] });
});

test('attachments: source NOT NULL DEFAULT staff; the link + composite FK (no ON DELETE); every CHECK inline and equal to the contract', () => {
  const calls = capture(migration);
  const add = calls.find((c) => c.op === 'addColumns' && c.args[0] === 'tc_referral_attachments');
  assert.deepEqual(add.args[1], { source: { type: 'text', notNull: true, default: 'staff' }, correspondence_event_id: { type: 'uuid' } });
  const src = check(calls, migration.SOURCE_CHECK);
  assert.equal(src, "source IN ('staff', 'specialist_page')");
  assert.deepEqual(inList(src), [...contract.TC_REFERRAL_ATTACHMENT_SOURCES]);
  assert.equal(check(calls, migration.SOURCE_EVENT_CHECK), "(source = 'specialist_page') = (correspondence_event_id IS NOT NULL)");
  const type = check(calls, migration.SPECIALIST_TYPE_CHECK);
  assert.deepEqual(inList(type), [...contract.TC_REFERRAL_FINDINGS_FILE_TYPES]);
  assert.equal(check(calls, migration.SPECIALIST_ACTOR_CHECK), `source = 'staff' OR uploaded_by = '${contract.REFERRAL_PAGE_ACTOR}'`);
  const fk = constraint(calls, migration.EVENT_FK).args[2];
  assert.deepEqual(fk, {
    foreignKeys: {
      columns: ['office_id', 'referral_id', 'correspondence_event_id'],
      references: 'tc_referral_events(office_id, referral_id, event_id)',
    },
  });
  assert.doesNotMatch(JSON.stringify(fk), /onDelete/i);
});

test('no office key in any CHECK; no grant statement (the table grants cover new columns); additive only', () => {
  const up = capture(migration);
  const text = JSON.stringify(up);
  assert.doesNotMatch(text, /'roland'|'valley'|'unknown'/);
  assert.ok(!up.some((c) => c.op === 'sql'), 'up() runs no raw SQL (no GRANT, no data rewrite)');
  assert.ok(!up.some((c) => c.op === 'createTable' || c.op === 'dropTable' || c.op === 'dropColumns'));
  assert.match(fs.readFileSync(path.join(MIGRATIONS_DIR, FILE), 'utf8'), /GRANTS: none in this migration, deliberately/);
});

test('down() refuses while findings exist, BEFORE anything is dropped; then restores R6.9 exactly', () => {
  const calls = capture(migration, 'down');
  assert.equal(calls[0].op, 'sql');
  assert.match(String(calls[0].args[0]), /RAISE EXCEPTION/);
  assert.match(String(calls[0].args[0]), /source = 'specialist_page'/);
  assert.match(String(calls[0].args[0]), /correspondence_channel = 'secure_page'/);
  const dropCols = calls.find((c) => c.op === 'dropColumns');
  assert.deepEqual(dropCols.args[1], ['correspondence_event_id', 'source']);
  const fkDrop = calls.findIndex((c) => c.op === 'dropConstraint' && c.args[1] === migration.EVENT_FK);
  const uniqueDrop = calls.findIndex((c) => c.op === 'dropConstraint' && c.args[1] === migration.EVENT_UNIQUE);
  assert.ok(fkDrop > -1 && uniqueDrop > fkDrop, 'the FK goes before the UNIQUE it points at');
  assert.equal(check(calls, migration.CHANNEL_CHECK), migration.R69_CHANNEL_CHECK);
  assert.equal(check(calls, migration.NOTE_CHECK), migration.R69_NOTE_CHECK);
});

test("numbered above develop's newest (1796200000000); unique; filename order = numeric order", () => {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_/.test(f)).sort();
  assert.ok(files.includes(FILE));
  assert.ok(files.includes('1796200000000_hyg_note_lines.js'));
  const nums = files.map((f) => Number(f.split('_')[0]));
  assert.equal(new Set(nums).size, nums.length, 'unique numbers');
  assert.deepEqual([...nums].sort((a, b) => a - b), nums, 'filename order = numeric order');
  assert.ok(Number(FILE.split('_')[0]) > 1796200000000);
});

test('every column the stores name exists once every migration has run', () => {
  const schema = buildTenantSchema();
  const attachments = require('../routes/tc/referralAttachments');
  for (const c of attachments.ATTACHMENT_COLS) assert.ok(schema.get('tc_referral_attachments').has(c), c);
  assert.ok(schema.get('tc_referral_attachments').has('correspondence_event_id'));
  const store = require('../routes/tc/referralStore');
  for (const c of store.EVENT_COLS) assert.ok(schema.get('tc_referral_events').has(c), `event column ${c}`);
});
