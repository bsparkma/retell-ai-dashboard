#!/usr/bin/env node
'use strict';

/**
 * 1795700000000_tc_referral_forms_nudge and the statements that use it,
 * EXECUTED against a real migrated tenant schema with synthetic data. The unit
 * suites' databases are fakes that accept any row, so they cannot prove a
 * CHECK, a foreign key, a grant or a real down().
 *
 * PART A — one transaction, ALWAYS rolled back:
 *   RF-1 forms (routes/tc/referralDirectoryFormStore.js)
 *     - lock the entry, insert v1 then v2 for real, read back; the current one
 *       is v2, v1 is kept unchanged; the other office sees nothing
 *     - the CHECKs refuse WebP, 0 bytes, 10 MB + 1, version 0, a blank name, a
 *       malformed office key; exactly 10 MB is accepted
 *     - the UNIQUE refuses a second v2; the FK refuses a form pointing at
 *       another office's entry, and a directory delete while a form points at it
 *     - as the app role: SELECT + INSERT work; UPDATE and DELETE are REFUSED
 *   RF-1b sent_method (routes/tc/referralStore.js insertEvent / listEvents)
 *     - a mark_sent row with a method stores and reads back as `sentMethod`;
 *       an ordinary mark_sent stores none
 *     - the CHECK refuses an unknown method, a method on any other verb, and —
 *       the NULL hole — a method on a row whose verb is NULL
 *   RF-1c quiet (routes/tc/referralStore.js responseSignals)
 *     - over the real events table: sent 8 days ago → quiet (days 8); a
 *       correspondence since → not quiet
 *
 * PART B — this migration's REAL down() and up(), via node-pg-migrate. RUNS
 *   ONLY when this migration is the newest applied one and the database holds
 *   no specialist form — it never rolls back somebody else's migration or
 *   touches real data. With a COMMITTED synthetic form present, down() must
 *   REFUSE (and leave everything in place); once that form is removed, down()
 *   drops the table and the column, and up() restores them with their CHECKs
 *   and the SELECT + INSERT grant. Seeded rows are deleted at the end, pass
 *   or fail.
 *
 * NO OPEN DENTAL, NO BLOB STORAGE. Every value is a synthetic literal; PatNum
 * 12827 is the roland test fixture.
 *
 * Usage (CI runs it after `migrate-tenant.js up`, beside the other verifiers):
 *   MIGRATE_TENANT_DB_URL=postgres://... node scripts/referral-forms-nudge-verify-queries.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const store = require('../routes/tc/referralStore');
const formStore = require('../routes/tc/referralDirectoryFormStore');

const SELF = '1795700000000_tc_referral_forms_nudge';
const ACTOR = 'verify@fixture.invalid';
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const PAT = 12827; // roland test fixture
const TEN_MB = 10 * 1024 * 1024;
const DAY = 86_400_000;

const PG_CHECK_VIOLATION = '23514';
const PG_UNIQUE_VIOLATION = '23505';
const PG_FK_VIOLATION = '23503';
const PG_INSUFFICIENT_PRIVILEGE = '42501';

/** Run `fn` inside a savepoint and require Postgres to refuse it with `code`. */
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
};

function formArgs(office, entryId, version, over = {}) {
  return {
    office,
    entryId,
    version,
    fileName: `verify form v${version}.pdf`,
    contentType: 'application/pdf',
    sizeBytes: 1234,
    blobKey: `tenant/verify/tc/referral-form/${randomUUID()}.pdf`,
    actor: ACTOR,
    ...over,
  };
}

const rawForm = (client, a) =>
  client.query(
    'INSERT INTO tc_referral_directory_forms (form_id, office_id, entry_id, version, file_name, content_type, size_bytes, blob_key, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
    [randomUUID(), a.office, a.entryId, a.version, a.fileName, a.contentType, a.sizeBytes, a.blobKey, a.actor]
  );

async function seedReferral(client, office, entryId) {
  return store.insertReferral(client, {
    office,
    odPatientId: PAT,
    patientName: 'Test 2, Stedi',
    tcCaseId: null,
    sourceKind: 'manual',
    sourceRef: '',
    input: {
      referringProvider: '',
      directoryEntryId: entryId,
      specialty: 'Endodontics',
      reason: 'Synthetic verify referral',
      teeth: [],
      urgency: 'routine',
      narrative: '',
    },
    at: new Date().toISOString(),
    actor: ACTOR,
  });
}

const rawEvent = (client, office, referralId, verb, sentMethod) =>
  client.query(
    'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, sent_method) VALUES ($1, $2, $3, $4, $5, $6, now(), $7, $8, $9)',
    [randomUUID(), office, referralId, 'approved', 'sent', ACTOR, 'x', verb, sentMethod]
  );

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
    const roland = await store.insertEntry(client, 'roland', ENTRY_INPUT, ACTOR);
    const valley = await store.insertEntry(client, 'valley', { ...ENTRY_INPUT, practiceName: 'Verify Valley OS (synthetic)' }, ACTOR);
    const rEntry = String(roland.entry_id);
    const vEntry = String(valley.entry_id);

    await step('forms: lock, v1, v2 for real; current is v2, v1 kept; the other office sees nothing', async () => {
      assert.ok(await formStore.lockEntry(client, 'roland', rEntry));
      assert.equal(await formStore.lockEntry(client, 'valley', rEntry), null, 'another office cannot lock it');
      assert.equal(await formStore.currentForm(client, 'roland', rEntry), null);
      const v1 = await formStore.insertForm(client, formArgs('roland', rEntry, 1));
      assert.equal(Number(v1.version), 1);
      const v2 = await formStore.insertForm(client, formArgs('roland', rEntry, 2, { contentType: 'image/png', fileName: 'card.png' }));
      assert.equal(String((await formStore.currentForm(client, 'roland', rEntry)).form_id), String(v2.form_id));
      const versions = await formStore.listVersions(client, 'roland', rEntry);
      assert.deepEqual(versions.map((r) => Number(r.version)), [2, 1]);
      assert.equal(versions[1].file_name, v1.file_name, 'v1 is unchanged');
      const map = await formStore.currentForms(client, 'roland');
      assert.equal(map.get(rEntry).version, 2);
      assert.equal(map.get(rEntry).contentType, 'image/png');
      assert.equal((await formStore.currentForms(client, 'valley')).size, 0);
      assert.equal(await formStore.entryHasForm(client, 'roland', rEntry), true);
      assert.equal(await formStore.entryHasForm(client, 'valley', vEntry), false);
    });

    await step('forms: the CHECKs refuse WebP, 0 bytes, 10 MB + 1, version 0, a blank name, a malformed office; 10 MB is fine', async () => {
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawForm(client, formArgs('roland', rEntry, 10, { contentType: 'image/webp' })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawForm(client, formArgs('roland', rEntry, 10, { sizeBytes: 0 })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawForm(client, formArgs('roland', rEntry, 10, { sizeBytes: TEN_MB + 1 })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawForm(client, formArgs('roland', rEntry, 0)));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawForm(client, formArgs('roland', rEntry, 10, { fileName: '   ' })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawForm(client, formArgs('Not An Office', rEntry, 10)));
      await rawForm(client, formArgs('roland', rEntry, 3, { sizeBytes: TEN_MB, contentType: 'image/jpeg' }));
    });

    await step('forms: the UNIQUE refuses a second v2; the FK refuses a cross-office form and a directory delete under a form', async () => {
      await mustRefuse(client, PG_UNIQUE_VIOLATION, () => rawForm(client, formArgs('roland', rEntry, 2)));
      await mustRefuse(client, PG_FK_VIOLATION, () => rawForm(client, formArgs('valley', rEntry, 1)));
      await mustRefuse(client, PG_FK_VIOLATION, () => store.deleteEntry(client, 'roland', rEntry));
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: forms SELECT + INSERT yes; UPDATE and DELETE refused`, async () => {
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        await formStore.currentForms(client, 'roland');
        const prior = await formStore.currentForm(client, 'roland', rEntry);
        await formStore.lockEntry(client, 'roland', rEntry);
        await formStore.insertForm(client, formArgs('roland', rEntry, Number(prior.version) + 1));
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("UPDATE tc_referral_directory_forms SET file_name = 'x.pdf' WHERE office_id = 'roland'")
        );
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("DELETE FROM tc_referral_directory_forms WHERE office_id = 'roland'")
        );
        await client.query('ROLLBACK TO SAVEPOINT as_app');
      });
    } else {
      console.log(`  SKIP app-role grants: role ${APP_ROLE} absent`);
    }

    const ref = await seedReferral(client, 'roland', rEntry);
    const refId = String(ref.referral_id);

    await step('sent_method: a mark_sent with a method stores and reads back; an ordinary one stores none', async () => {
      await store.insertEvent(client, {
        office: 'roland', referralId: refId, from: 'approved', to: 'sent', actor: ACTOR, at: new Date().toISOString(),
        note: 'Sent outside the app (Fax)', verb: 'mark_sent', sentMethod: 'fax',
      });
      await store.insertEvent(client, {
        office: 'roland', referralId: refId, from: 'approved', to: 'sent', actor: ACTOR, at: new Date().toISOString(),
        note: 'Sent outside the app: by hand', verb: 'mark_sent',
      });
      // listEvents names EVENT_COLS — sent_method included — on the real table, and maps through toEvent.
      const marks = (await store.listEvents(client, 'roland', refId)).filter((e) => e.verb === 'mark_sent');
      assert.equal(marks.length, 2);
      assert.equal(marks.filter((e) => e.sentMethod === 'fax').length, 1);
      assert.equal(marks.filter((e) => !('sentMethod' in e)).length, 1, 'an ordinary mark_sent carries none');
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: a mark_sent with a method inserts (the table grant covers the column)`, async () => {
        await client.query('SAVEPOINT as_app2');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        await store.insertEvent(client, {
          office: 'roland', referralId: refId, from: 'approved', to: 'sent', actor: ACTOR, at: new Date().toISOString(),
          note: 'Sent outside the app (Phone)', verb: 'mark_sent', sentMethod: 'phone',
        });
        await client.query('ROLLBACK TO SAVEPOINT as_app2');
      });
    }

    await step('sent_method: the CHECK refuses an unknown method, a method on another verb, and a method on a NULL verb', async () => {
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, 'roland', refId, 'mark_sent', 'carrier_pigeon'));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, 'roland', refId, 'send', 'fax'));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, 'roland', refId, 'mark_acknowledged', 'fax'));
      // The NULL hole: `verb = 'mark_sent'` alone is NULL for a NULL verb, and a NULL CHECK passes.
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawEvent(client, 'roland', refId, null, 'fax'));
      for (const m of ['their_website', 'fax', 'phone', 'hand_delivered', 'other']) {
        await rawEvent(client, 'roland', refId, 'mark_sent', m);
      }
    });

    await step('quiet: responseSignals over the real events table — 8 days sent is quiet; a contact since clears it', async () => {
      const sentAt = new Date(Date.now() - 8 * DAY);
      await client.query('UPDATE tc_referrals SET status = $3, status_changed_at = $4 WHERE office_id = $1 AND referral_id = $2', [
        'roland', refId, 'sent', sentAt,
      ]);
      // Push the seeded events to before the send, so only what follows counts.
      await client.query('UPDATE tc_referral_events SET at = $3 WHERE office_id = $1 AND referral_id = $2', ['roland', refId, new Date(sentAt.getTime() - 1000)]);
      const rows = [await store.findReferral(client, 'roland', refId)];
      const quiet = (await store.responseSignals(client, 'roland', rows, new Date())).get(refId).quiet;
      assert.equal(quiet.days, 8);
      await store.insertCorrespondenceEvent(client, {
        office: 'roland', referralId: refId, status: 'sent', actor: ACTOR, at: new Date(Date.now() - 2 * DAY).toISOString(),
        note: 'Called their front desk', direction: 'to', party: 'specialist', channel: 'phone',
      });
      const after = (await store.responseSignals(client, 'roland', rows, new Date())).get(refId);
      assert.equal(after.quiet, null);
    });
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

async function formsTableExists(client) {
  const r = await client.query("SELECT to_regclass('public.tc_referral_directory_forms') IS NOT NULL AS ok");
  return r.rows[0].ok;
}

async function sentMethodColumn(client) {
  const r = await client.query(
    "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'tc_referral_events' AND column_name = 'sent_method'"
  );
  return r.rows[0].n === 1;
}

async function partB(client, databaseUrl) {
  const newest = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
  if (!newest.rows[0] || newest.rows[0].name !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${newest.rows[0] && newest.rows[0].name}, not ${SELF}`);
    return false;
  }
  const forms = await client.query('SELECT count(*)::int AS n FROM tc_referral_directory_forms');
  if (forms.rows[0].n > 0) {
    console.log('  SKIP down/up: this database already holds specialist forms; refusing to migrate it down');
    return false;
  }

  let entryId = null;
  try {
    const entry = await store.insertEntry(client, 'roland', { ...ENTRY_INPUT, practiceName: 'Verify Part B (synthetic)' }, ACTOR);
    entryId = String(entry.entry_id);
    await formStore.insertForm(client, formArgs('roland', entryId, 1));

    await assert.rejects(migrate(databaseUrl, 'down'), /still holds specialist forms/);
    assert.equal(await formsTableExists(client), true, 'a refused down() leaves the table');
    assert.equal(await sentMethodColumn(client), true, 'a refused down() leaves the column (one transaction)');
    console.log('  ok  down() with a specialist form on file REFUSES and changes nothing');

    await client.query('DELETE FROM tc_referral_directory_forms WHERE office_id = $1 AND entry_id = $2', ['roland', entryId]);
    await migrate(databaseUrl, 'down');
    assert.equal(await formsTableExists(client), false, 'down() drops the forms table');
    assert.equal(await sentMethodColumn(client), false, 'down() drops sent_method');
    console.log('  ok  down() on an empty forms table drops it and sent_method');

    await migrate(databaseUrl, 'up');
    assert.equal(await formsTableExists(client), true);
    assert.equal(await sentMethodColumn(client), true);
    await assert.rejects(rawForm(client, formArgs('roland', entryId, 1, { contentType: 'image/gif' })), (err) => err.code === PG_CHECK_VIOLATION);
    if (await roleExists(client)) {
      const grants = await client.query(
        `SELECT privilege_type FROM information_schema.role_table_grants
          WHERE table_name = 'tc_referral_directory_forms' AND grantee = $1 ORDER BY privilege_type`,
        [APP_ROLE]
      );
      assert.deepEqual(grants.rows.map((r) => r.privilege_type), ['INSERT', 'SELECT']);
    }
    console.log('  ok  up() again restored the table, its CHECKs, sent_method and the SELECT + INSERT grant');
    return true;
  } finally {
    if (entryId && (await formsTableExists(client))) {
      await client.query('DELETE FROM tc_referral_directory_forms WHERE office_id = $1 AND entry_id = $2', ['roland', entryId]);
    }
    if (entryId) await client.query('DELETE FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2', ['roland', entryId]);
  }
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
    console.log(`referral forms + nudge verification passed: ${a.length} part-A checks; down/up ${b ? 'verified' : 'SKIPPED'}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('referral forms + nudge verification FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
