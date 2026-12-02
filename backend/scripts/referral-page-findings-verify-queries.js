#!/usr/bin/env node
'use strict';

/**
 * 1796300000000_tc_referral_page_findings (SP-1b) and the statements that use
 * it, EXECUTED against a real migrated tenant schema with synthetic data. The
 * unit suites' database is a statement-dispatch fake that accepts any value,
 * so it cannot prove a CHECK, a composite FK, a grant or a real down().
 *
 * PART A — one transaction, ALWAYS rolled back:
 *   the findings store (routes/tc/referralFindingsStore.js): insertFindingsEvent
 *   / insertSpecialistFile / countSpecialistFiles / listSubmissions, over real
 *   rows; the other office sees nothing
 *   the readers: R4's literal staff INSERT still works and defaults to
 *   'staff'; the page's file query (referralPageStore.attachments) carries the
 *   source; attachmentCounts counts staff only; responseSignals derives
 *   `findings` and a secure_page lastCorrespondence; listEvents → toEvent
 *   the CHECKs: the channel (+ 'secure_page', literals == the contract), the
 *   note (empty allowed on secure_page only; ≤ 2000), the secure_page rule
 *   (direction, party, actor, NULL-safe), source / source⇔event / specialist
 *   type / specialist actor; the composite FK (another referral's or another
 *   office's event is refused); an event with files cannot be deleted alone
 *   down()'s guard SQL, run against a row: it RAISES
 *   as the app role (when it exists): write and read a submission
 *
 * PART B — this migration's REAL down() and up(), via node-pg-migrate. RUNS
 *   ONLY when this migration is the newest applied one AND no findings exist
 *   (down() refuses then, by design). NESTED, the #370/#371 way: while this
 *   migration is DOWN, 1796200000000 is the newest again, so the HN-1
 *   verifier's part B runs — which nests requested items (1796100000000),
 *   which nests the secure page parts F (1795900000000) and B
 *   (1795800000000). Without this, adding 1796300000000 would make all four
 *   SKIP. Each reports ran / skipped below. If anything throws part-way, every
 *   pending migration is re-applied before the error propagates.
 *
 * NO OPEN DENTAL, NO BLOB, NO EMAIL. Every value is a synthetic literal; PatNum
 * 12827 is the roland test fixture.
 *
 * Usage (CI runs it after `migrate-tenant.js up`, beside the other verifiers):
 *   MIGRATE_TENANT_DB_URL=postgres://... node scripts/referral-page-findings-verify-queries.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const contract = require('../tc/contract.gen.cjs');
const store = require('../routes/tc/referralStore');
const pageStore = require('../routes/tc/referralPageStore');
const findingsStore = require('../routes/tc/referralFindingsStore');
const migration = require('../migrations-tenant/1796300000000_tc_referral_page_findings');
// The migration directly below this one. Its verifier's down/up (which itself
// nests requested items, and they the secure page parts F and B) runs NESTED
// inside this one's, so none of them SKIPs now that SP-1b is the newest.
const noteLines = require('./hyg-note-lines-verify-queries');

const SELF = '1796300000000_tc_referral_page_findings';
const ACTOR = 'verify@fixture.invalid';
const PAGE_ACTOR = contract.REFERRAL_PAGE_ACTOR;
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const PAT = 12827; // roland test fixture

const PG_CHECK_VIOLATION = '23514';
const PG_FK_VIOLATION = '23503';
const PG_RAISE = 'P0001';

async function mustRefuse(client, code, fn) {
  await client.query('SAVEPOINT must_refuse');
  try {
    await fn();
  } catch (err) {
    await client.query('ROLLBACK TO SAVEPOINT must_refuse');
    if (err.code !== code) throw new Error(`refused, but with ${err.code} (wanted ${code}): ${err.message}`);
    return;
  }
  await client.query('ROLLBACK TO SAVEPOINT must_refuse');
  throw new Error('the schema ACCEPTED a write it must refuse');
}

async function roleExists(client) {
  return (await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [APP_ROLE])).rows.length > 0;
}

const ENTRY_INPUT = {
  practiceName: 'Verify Endodontics (synthetic)',
  specialistName: '',
  specialty: 'Endodontics',
  contactPerson: '',
  email: '',
  phone: '',
  fax: '',
  notes: '',
  preferredFormatNotes: '',
  active: true,
  requestedItems: [],
};

/** A referral in `status` (synthetic), written through the real store, then moved by one UPDATE. */
async function seedReferral(client, office, status) {
  const entry = await store.insertEntry(client, office, ENTRY_INPUT, ACTOR);
  const row = await store.insertReferral(client, {
    office,
    odPatientId: PAT,
    patientName: 'Test 2, Stedi',
    tcCaseId: null,
    sourceKind: 'manual',
    sourceRef: '',
    input: {
      referringProvider: '',
      specialty: 'Endodontics',
      reason: 'Synthetic verify referral',
      teeth: [3],
      urgency: 'routine',
      narrative: '',
      directoryEntryId: String(entry.entry_id),
      requestedItemsConfirmed: [],
    },
    at: new Date().toISOString(),
    actor: ACTOR,
  });
  const id = String(row.referral_id);
  await client.query('UPDATE tc_referrals SET status = $3 WHERE office_id = $1 AND referral_id = $2', [office, id, status]);
  return id;
}

/** A raw tc_referral_events row (for the CHECK refusals). */
function rawEvent(client, over) {
  const e = {
    event_id: randomUUID(),
    office_id: 'roland',
    referral_id: null,
    from_status: 'sent',
    to_status: 'sent',
    actor: PAGE_ACTOR,
    at: new Date().toISOString(),
    note: 'Synthetic.',
    verb: 'correspondence',
    correspondence_direction: 'from',
    correspondence_party: 'specialist',
    correspondence_channel: 'secure_page',
    ...over,
  };
  return client.query(
    'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, correspondence_direction, correspondence_party, correspondence_channel) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
    [e.event_id, e.office_id, e.referral_id, e.from_status, e.to_status, e.actor, e.at, e.note, e.verb, e.correspondence_direction, e.correspondence_party, e.correspondence_channel]
  );
}

/** A raw tc_referral_attachments row (for the CHECK / FK refusals). */
function rawFile(client, over) {
  const f = {
    attachment_id: randomUUID(),
    office_id: 'roland',
    referral_id: null,
    file_name: 'synthetic.pdf',
    content_type: 'application/pdf',
    size_bytes: 10,
    blob_key: `tenant/carein/tc/referral-findings/${randomUUID()}.pdf`,
    uploaded_by: PAGE_ACTOR,
    source: 'specialist_page',
    correspondence_event_id: null,
    ...over,
  };
  return client.query(
    'INSERT INTO tc_referral_attachments (attachment_id, office_id, referral_id, file_name, content_type, size_bytes, blob_key, uploaded_by, source, correspondence_event_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
    [f.attachment_id, f.office_id, f.referral_id, f.file_name, f.content_type, f.size_bytes, f.blob_key, f.uploaded_by, f.source, f.correspondence_event_id]
  );
}

/** R4's own INSERT, byte for byte (routes/tc/referralAttachments.js): no source column named. */
function r4Insert(client, office, referralId, name) {
  return client.query(
    'INSERT INTO tc_referral_attachments (attachment_id, office_id, referral_id, file_name, content_type, size_bytes, blob_key, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [randomUUID(), office, referralId, name, 'image/png', 20, `tenant/carein/tc/referral/${randomUUID()}.png`, ACTOR]
  );
}

async function checkDef(client, name) {
  const { rows } = await client.query('SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = $1', [name]);
  return rows[0] ? String(rows[0].def) : null;
}
const literals = (def) => [...String(def).matchAll(/'([^']+)'::text/g)].map((m) => m[1]);

/** down()'s guard SQL, as the migration writes it. */
function downGuardSql() {
  const calls = [];
  const pgm = new Proxy({}, { get: (_t, op) => (...args) => calls.push({ op, args }) });
  migration.down(pgm);
  return String(calls.find((c) => c.op === 'sql').args[0]);
}

// ── PART A ──────────────────────────────────────────────────────────────────

async function partA(client) {
  const results = [];
  const step = async (name, fn) => {
    await fn();
    results.push(name);
    console.log(`  ok  ${name}`);
  };

  await client.query('BEGIN');
  try {
    let rid;
    let other;
    let valley;
    let eventId;

    await step('store: one event + two files; count, list, office-scoped; R4\'s INSERT defaults to staff', async () => {
      rid = await seedReferral(client, 'roland', 'sent');
      other = await seedReferral(client, 'roland', 'acknowledged');
      valley = await seedReferral(client, 'valley', 'sent');
      await r4Insert(client, 'roland', rid, 'bitewing.png');
      const at = new Date().toISOString();
      eventId = await findingsStore.insertFindingsEvent(client, { office: 'roland', referralId: rid, status: 'sent', at, note: 'Consult done (synthetic).' });
      for (const [name, type] of [['consult.pdf', 'application/pdf'], ['post-op.png', 'image/png']]) {
        await findingsStore.insertSpecialistFile(client, {
          office: 'roland',
          referralId: rid,
          eventId,
          fileName: name,
          contentType: type,
          sizeBytes: 42,
          blobKey: `tenant/carein/tc/referral-findings/${randomUUID()}.${type === 'image/png' ? 'png' : 'pdf'}`,
          at,
        });
      }
      assert.equal(await findingsStore.countSpecialistFiles(client, 'roland', rid), 2);
      assert.equal(await findingsStore.countSpecialistFiles(client, 'valley', rid), 0, 'another office sees none');
      const subs = await findingsStore.listSubmissions(client, 'roland', rid);
      assert.equal(subs.length, 1);
      assert.equal(subs[0].eventId, eventId);
      assert.equal(subs[0].note, 'Consult done (synthetic).');
      assert.deepEqual(subs[0].files.map((f) => [f.fileName, f.sizeBytes]), [['consult.pdf', 42], ['post-op.png', 42]]);
      assert.deepEqual(await findingsStore.listSubmissions(client, 'valley', rid), []);
      const ev = (await client.query('SELECT verb, from_status, to_status, actor, correspondence_direction, correspondence_party, correspondence_channel FROM tc_referral_events WHERE event_id = $1', [eventId])).rows[0];
      assert.deepEqual(ev, { verb: 'correspondence', from_status: 'sent', to_status: 'sent', actor: PAGE_ACTOR, correspondence_direction: 'from', correspondence_party: 'specialist', correspondence_channel: 'secure_page' });
    });

    await step('readers: the page query carries source; attachmentCounts counts staff only; responseSignals + toEvent', async () => {
      const files = await pageStore.attachments(client, 'roland', rid);
      assert.deepEqual(files.map((f) => f.source), ['staff', 'specialist_page', 'specialist_page']);
      const counts = await store.attachmentCounts(client, 'roland', [rid]);
      assert.equal(counts.get(rid), 1, 'staff files only');
      const rows = (await client.query(`SELECT ${store.REFERRAL_COLS.join(', ')} FROM tc_referrals WHERE office_id = 'roland' AND referral_id = $1`, [rid])).rows;
      const signals = await store.responseSignals(client, 'roland', rows, new Date());
      const s = signals.get(rid);
      assert.ok(s.findings && s.findings.at, 'findings derived');
      assert.equal(s.lastCorrespondence.channel, 'secure_page');
      const events = await store.listEvents(client, 'roland', rid);
      const e = events.find((x) => x.verb === 'correspondence');
      assert.deepEqual(e.correspondence, { direction: 'from', party: 'specialist', channel: 'secure_page' });
      assert.equal(contract.TcReferralEvent.safeParse(e).success, true, 'the contract parses the stored row');
    });

    await step('the note: empty is allowed on a secure_page row only; ≤ 2000; R6.9\'s rule unchanged', async () => {
      await findingsStore.insertFindingsEvent(client, { office: 'roland', referralId: rid, status: 'sent', at: new Date().toISOString(), note: '' });
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, { referral_id: rid, note: 'x'.repeat(2001) }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        store.insertCorrespondenceEvent(client, { office: 'roland', referralId: rid, status: 'sent', actor: ACTOR, at: new Date().toISOString(), note: '  ', direction: 'to', party: 'specialist', channel: 'phone' })
      );
      // Staff's own statement still works for its four channels.
      await store.insertCorrespondenceEvent(client, { office: 'roland', referralId: rid, status: 'sent', actor: ACTOR, at: new Date().toISOString(), note: 'Called (synthetic).', direction: 'to', party: 'specialist', channel: 'phone' });
    });

    await step('the secure_page rule: from the specialist, by the page, nobody else (NULL-safe)', async () => {
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, { referral_id: rid, actor: ACTOR }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, { referral_id: rid, correspondence_direction: 'to' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, { referral_id: rid, correspondence_party: 'patient' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, { referral_id: rid, verb: null }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, { referral_id: rid, correspondence_channel: 'portal' }));
    });

    await step('attachments: source / source⇔event / specialist type / specialist actor', async () => {
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawFile(client, { referral_id: rid, source: 'other', correspondence_event_id: eventId }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawFile(client, { referral_id: rid, correspondence_event_id: null }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawFile(client, { referral_id: rid, source: 'staff', uploaded_by: ACTOR, correspondence_event_id: eventId }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawFile(client, { referral_id: rid, correspondence_event_id: eventId, content_type: 'image/gif' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawFile(client, { referral_id: rid, correspondence_event_id: eventId, uploaded_by: ACTOR }));
      // A staff GIF is still R4's (five types).
      await rawFile(client, { referral_id: rid, source: 'staff', uploaded_by: ACTOR, content_type: 'image/gif', blob_key: `tenant/carein/tc/referral/${randomUUID()}.gif` });
    });

    await step('the composite FK: never another referral\'s or another office\'s event; an event with files is not deleted alone', async () => {
      await mustRefuse(client, PG_FK_VIOLATION, () => rawFile(client, { referral_id: other, correspondence_event_id: eventId }));
      const vEvent = await findingsStore.insertFindingsEvent(client, { office: 'valley', referralId: valley, status: 'sent', at: new Date().toISOString(), note: 'Valley (synthetic).' });
      await mustRefuse(client, PG_FK_VIOLATION, () => rawFile(client, { referral_id: rid, correspondence_event_id: vEvent }));
      await mustRefuse(client, PG_FK_VIOLATION, () => client.query('DELETE FROM tc_referral_events WHERE event_id = $1', [eventId]));
    });

    await step('the live CHECK literals are the contract\'s lists', async () => {
      assert.deepEqual(literals(await checkDef(client, migration.CHANNEL_CHECK)), [...contract.TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS]);
      assert.deepEqual(literals(await checkDef(client, migration.SOURCE_CHECK)), [...contract.TC_REFERRAL_ATTACHMENT_SOURCES]);
      const type = literals(await checkDef(client, migration.SPECIALIST_TYPE_CHECK)).filter((l) => l !== 'staff');
      assert.deepEqual(type, [...contract.TC_REFERRAL_FINDINGS_FILE_TYPES]);
    });

    await step('down()\'s guard RAISES while findings exist', async () => {
      await mustRefuse(client, PG_RAISE, () => client.query(downGuardSql()));
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: writes and reads a submission through the store (the table grants cover the new columns)`, async () => {
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        const id = await findingsStore.insertFindingsEvent(client, { office: 'roland', referralId: other, status: 'acknowledged', at: new Date().toISOString(), note: 'As the app.' });
        await findingsStore.insertSpecialistFile(client, {
          office: 'roland',
          referralId: other,
          eventId: id,
          fileName: 'app.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 5,
          blobKey: `tenant/carein/tc/referral-findings/${randomUUID()}.jpg`,
          at: new Date().toISOString(),
        });
        assert.equal((await findingsStore.listSubmissions(client, 'roland', other))[0].files[0].fileName, 'app.jpg');
        await client.query('ROLLBACK TO SAVEPOINT as_app');
      });
    } else {
      console.log(`  SKIP app-role grant: role ${APP_ROLE} absent`);
    }
  } finally {
    await client.query('ROLLBACK');
  }
  return results;
}

// ── PART B ──────────────────────────────────────────────────────────────────

function runner() {
  const mod = require('node-pg-migrate');
  return typeof mod === 'function' ? mod : mod.default;
}

async function migrate(databaseUrl, direction) {
  await runner()({
    databaseUrl,
    dir: path.join(__dirname, '..', 'migrations-tenant'),
    migrationsTable: 'pgmigrations',
    direction,
    count: 1,
    singleTransaction: true,
    log: () => {},
  });
}

async function upAll(databaseUrl) {
  await runner()({
    databaseUrl,
    dir: path.join(__dirname, '..', 'migrations-tenant'),
    migrationsTable: 'pgmigrations',
    direction: 'up',
    singleTransaction: true,
    log: () => {},
  });
}

async function newest(client) {
  const r = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
  return r.rows[0] ? r.rows[0].name : null;
}

async function newColumns(client) {
  const r = await client.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'tc_referral_attachments' AND column_name IN ('source', 'correspondence_event_id') ORDER BY column_name"
  );
  return r.rows.map((x) => x.column_name);
}

async function partB(client, databaseUrl) {
  const top = await newest(client);
  if (top !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${top}, not ${SELF}`);
    return false;
  }
  const held = await client.query(
    "SELECT (SELECT count(*) FROM tc_referral_attachments WHERE source = 'specialist_page')::int + (SELECT count(*) FROM tc_referral_events WHERE correspondence_channel = 'secure_page')::int AS n"
  );
  if (held.rows[0].n > 0) {
    console.log('  SKIP down/up: this database holds findings from a specialist; down() refuses by design');
    return false;
  }

  let nested = { h: false, r: false, f: false, b: false };
  try {
    await migrate(databaseUrl, 'down');
    assert.deepEqual(await newColumns(client), [], 'down() drops both columns');
    assert.equal(await checkDef(client, migration.SECURE_PAGE_CHECK), null);
    assert.equal(await checkDef(client, migration.EVENT_UNIQUE), null);
    assert.deepEqual(literals(await checkDef(client, migration.CHANNEL_CHECK)), [...contract.TC_REFERRAL_CORRESPONDENCE_CHANNELS], "R6.9's four again");
    console.log("  ok  down(): both columns, the FK, the UNIQUE and the new CHECKs are gone; R6.9's CHECKs are back");

    // Nested: the older migrations' own down/up, while this one is down.
    assert.equal(await newest(client), noteLines.SELF, `with ${SELF} down, ${noteLines.SELF} is the newest`);
    console.log(`  nested, hyg note lines part B (${noteLines.SELF} down → up, with requested items → secure page F → B inside):`);
    const h = await noteLines.partB(client, databaseUrl);
    nested = { h: Boolean(h), r: Boolean(h && h.r), f: Boolean(h && h.f), b: Boolean(h && h.b) };
    assert.equal(await newest(client), noteLines.SELF, `the nested parts left ${noteLines.SELF} applied and newest`);
  } catch (err) {
    await upAll(databaseUrl).catch(() => {});
    throw err;
  }

  await migrate(databaseUrl, 'up');
  assert.deepEqual(await newColumns(client), ['correspondence_event_id', 'source']);
  assert.deepEqual(literals(await checkDef(client, migration.CHANNEL_CHECK)), [...contract.TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS]);
  await client.query('BEGIN');
  try {
    const rid = await seedReferral(client, 'roland', 'patient_seen');
    const id = await findingsStore.insertFindingsEvent(client, { office: 'roland', referralId: rid, status: 'patient_seen', at: new Date().toISOString(), note: '' });
    await rawFile(client, { referral_id: rid, correspondence_event_id: id });
    await mustRefuse(client, PG_CHECK_VIOLATION, () => rawFile(client, { referral_id: rid, correspondence_event_id: null }));
  } finally {
    await client.query('ROLLBACK');
  }
  console.log('  ok  up() again: the columns, the FK and every CHECK are back and take a submission');
  return nested;
}

async function main() {
  const databaseUrl = process.env.MIGRATE_TENANT_DB_URL;
  if (!databaseUrl) {
    console.error('MIGRATE_TENANT_DB_URL is required');
    process.exit(2);
  }
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    console.log('Part A (one transaction, rolled back):');
    const a = await partA(client);
    console.log(`Part B (${SELF} down → up):`);
    const b = await partB(client, databaseUrl);
    const word = (ran) => (ran ? 'verified' : 'SKIPPED');
    console.log(
      `referral page findings verification passed: ${a.length} part-A checks; down/up ${word(b)}` +
        `; nested hyg note lines (1796200000000) ${word(b && b.h)}; nested requested items (1796100000000) ${word(b && b.r)}` +
        `; nested secure page part F (1795900000000) ${word(b && b.f)}; nested part B (1795800000000) ${word(b && b.b)}`
    );
  } finally {
    await client.end();
  }
}

// A LATER tenant migration's verifier nests this part B inside its own
// down/up, as this one nests HN-1's. Run directly, this script runs A and B.
module.exports = { SELF, partB };

if (require.main === module) {
  main().catch((err) => {
    console.error('referral page findings verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
