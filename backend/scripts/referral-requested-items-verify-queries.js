#!/usr/bin/env node
'use strict';

/**
 * 1796100000000_tc_referral_requested_items and the statements that use it,
 * EXECUTED against a real migrated tenant schema with synthetic data. The unit
 * suites' databases are fakes that accept any value, so they cannot prove a
 * CHECK, a text[] round-trip, a grant or a real down().
 *
 * PART A — one transaction, ALWAYS rolled back:
 *   directory (routes/tc/referralStore.js insertEntry / updateEntry / findEntry
 *   / listDirectory / toEntry)
 *     - a text[] goes in as a JS array and reads back in the fixed order; an
 *       entry that says nothing reads []; the column default is '{}'
 *   referral (insertReferral / updateDraft / updateFields / findReferral /
 *   directoryDisplay / toReferralWithDirectory)
 *     - confirmed items round-trip through all three writers; the display
 *       read returns the entry's live list; the other office sees nothing
 *   the route rule (routes/tc/referralCreate.js confirmedItemsProblem /
 *   keptConfirmedItems), over the real rows
 *   the CHECKs, on BOTH columns: an unknown key, a NULL element, a 2-D array
 *     are refused; NULL is refused by NOT NULL
 *   as the app role (when it exists): read and write both new columns
 *
 * PART B — this migration's REAL down() and up(), via node-pg-migrate. RUNS
 *   ONLY when this migration is the newest applied one AND no row holds a
 *   non-empty list (down() drops the columns, and this never discards real
 *   data). down() drops both columns and CHECKs; up() restores them, their
 *   defaults and their CHECKs.
 *
 *   NESTED, the way #369's part F nests part B: while this migration is DOWN,
 *   1795900000000 is the newest again, so the secure page verifier's part F
 *   (1795900000000 down → up) runs, and inside it part B (1795800000000 down →
 *   up). Without this, adding 1796100000000 would make both of them SKIP. Each
 *   reports ran / skipped below; a refusal to run (their own data guards) is
 *   reported, never hidden. If anything throws part-way, every pending
 *   migration is re-applied before the error propagates.
 *
 * NO OPEN DENTAL, NO BLOB, NO EMAIL. Every value is a synthetic literal; PatNum
 * 12827 is the roland test fixture.
 *
 * Usage (CI runs it after `migrate-tenant.js up`, beside the other verifiers):
 *   MIGRATE_TENANT_DB_URL=postgres://... node scripts/referral-requested-items-verify-queries.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const store = require('../routes/tc/referralStore');
// The secure page verifier's own down/up parts (1795900000000's part F, which
// nests 1795800000000's part B). Run while THIS migration is down, they stay
// proven instead of SKIPping because a newer migration landed (see part B).
const securePage = require('./referral-secure-page-verify-queries');
const { confirmedItemsProblem, keptConfirmedItems } = require('../routes/tc/referralCreate');

const SELF = '1796100000000_tc_referral_requested_items';
const ACTOR = 'verify@fixture.invalid';
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const PAT = 12827; // roland test fixture

const PG_CHECK_VIOLATION = '23514';
const PG_NOT_NULL_VIOLATION = '23502';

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
  requestedItems: [],
};

const REFERRAL_INPUT = {
  referringProvider: '',
  specialty: 'Endodontics',
  reason: 'Synthetic verify referral',
  teeth: [3],
  urgency: 'routine',
  narrative: '',
};

function seedReferral(client, office, entryId, requestedItemsConfirmed) {
  return store.insertReferral(client, {
    office,
    odPatientId: PAT,
    patientName: 'Test 2, Stedi',
    tcCaseId: null,
    sourceKind: 'manual',
    sourceRef: '',
    input: { ...REFERRAL_INPUT, directoryEntryId: entryId, requestedItemsConfirmed },
    at: new Date().toISOString(),
    actor: ACTOR,
  });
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
    let endo;
    let perio;
    let referral;

    await step('directory: a JS array goes in as text[], reads back in the fixed order; default is {}', async () => {
      endo = await store.insertEntry(client, 'roland', { ...ENTRY_INPUT, requestedItems: ['cbct', 'pa_xrays', 'photos'] }, ACTOR);
      assert.deepEqual(endo.requested_items, ['cbct', 'pa_xrays', 'photos'], 'stored as given');
      assert.deepEqual(store.toEntry(endo).requestedItems, ['pa_xrays', 'cbct', 'photos'], 'read in the fixed order');
      perio = await store.insertEntry(client, 'roland', { ...ENTRY_INPUT, practiceName: 'Verify Perio (synthetic)', requestedItems: ['photos'] }, ACTOR);
      const updated = await store.updateEntry(client, 'roland', String(endo.entry_id), { ...ENTRY_INPUT, requestedItems: ['pa_xrays', 'cbct', 'photos', 'medication_list'] }, ACTOR);
      assert.deepEqual(store.toEntry(updated).requestedItems, ['pa_xrays', 'cbct', 'photos', 'medication_list']);
      // A caller that predates the field: insert means [], update leaves it alone.
      const { requestedItems: _omit, ...older } = ENTRY_INPUT;
      const olderRow = await store.insertEntry(client, 'roland', { ...older, practiceName: 'Verify Older Caller (synthetic)' }, ACTOR);
      assert.deepEqual(olderRow.requested_items, []);
      const kept = await store.updateEntry(client, 'roland', String(endo.entry_id), { ...older, notes: 'older caller' }, ACTOR);
      assert.deepEqual(kept.requested_items, ['pa_xrays', 'cbct', 'photos', 'medication_list'], 'an older update keeps the list');
      const listed = (await store.listDirectory(client, 'roland', { includeInactive: true })).map(store.toEntry);
      assert.ok(listed.some((e) => e.entryId === String(endo.entry_id) && e.requestedItems.length === 4));
      // A raw insert that never names the column gets the default.
      const raw = randomUUID();
      await client.query(
        "INSERT INTO tc_referral_directory (entry_id, office_id, practice_name, created_by, updated_by) VALUES ($1, 'roland', 'Verify Default (synthetic)', $2, $2)",
        [raw, ACTOR]
      );
      const d = await store.findEntry(client, 'roland', raw);
      assert.deepEqual(d.requested_items, []);
      assert.deepEqual(store.toEntry(d).requestedItems, []);
    });

    await step('referral: confirmed items round-trip through insert, draft update and field update', async () => {
      referral = await seedReferral(client, 'roland', String(endo.entry_id), ['photos', 'pa_xrays']);
      assert.deepEqual(referral.requested_items_confirmed, ['photos', 'pa_xrays']);
      assert.deepEqual(store.toReferral(referral).requestedItemsConfirmed, ['pa_xrays', 'photos']);
      const plain = await seedReferral(client, 'roland', null, undefined);
      assert.deepEqual(plain.requested_items_confirmed, [], 'absent = {}');

      const drafted = await store.updateDraft(client, 'roland', String(referral.referral_id), {
        ...REFERRAL_INPUT,
        directoryEntryId: String(endo.entry_id),
        requestedItemsConfirmed: ['cbct'],
      });
      assert.deepEqual(drafted.requested_items_confirmed, ['cbct']);
      const fielded = await store.updateFields(client, {
        office: 'roland',
        referralId: String(referral.referral_id),
        status: 'draft',
        fields: { directoryEntryId: String(perio.entry_id), requestedItemsConfirmed: [] },
      });
      assert.deepEqual(fielded.requested_items_confirmed, []);
      await store.updateDraft(client, 'roland', String(referral.referral_id), {
        ...REFERRAL_INPUT,
        directoryEntryId: String(endo.entry_id),
        requestedItemsConfirmed: ['pa_xrays', 'medication_list'],
      });
    });

    await step('display read: the entry LIVE list in one office-scoped query; the other office sees nothing', async () => {
      const row = await store.findReferral(client, 'roland', String(referral.referral_id));
      const display = await store.directoryDisplay(client, 'roland', [row]);
      const out = store.toReferralWithDirectory(row, display);
      assert.equal(out.practiceName, 'Verify Endodontics (synthetic)');
      assert.deepEqual(out.requestedItems, ['pa_xrays', 'cbct', 'photos', 'medication_list']);
      assert.deepEqual(out.requestedItemsConfirmed, ['pa_xrays', 'medication_list']);
      assert.equal((await store.directoryDisplay(client, 'valley', [row])).size, 0, 'valley cannot read roland entries');
      const noEntry = store.toReferralWithDirectory({ ...row, directory_entry_id: null }, display);
      assert.deepEqual(noEntry.requestedItems, []);
    });

    await step('the route rule over real rows: subset kept, stray refused, no entry refused; prune on change', async () => {
      const e = String(endo.entry_id);
      assert.equal(await confirmedItemsProblem(client, 'roland', e, ['pa_xrays', 'cbct']), null);
      assert.equal((await confirmedItemsProblem(client, 'roland', e, ['perio_chart']))[2], 'REQUESTED_ITEM_NOT_ASKED');
      assert.equal((await confirmedItemsProblem(client, 'roland', null, ['cbct']))[2], 'REQUESTED_ITEMS_WITHOUT_SPECIALIST');
      assert.equal((await confirmedItemsProblem(client, 'valley', e, ['cbct']))[2], 'DIRECTORY_ENTRY_NOT_FOUND');
      assert.deepEqual(await keptConfirmedItems(client, 'roland', String(perio.entry_id), ['pa_xrays', 'photos']), ['photos']);
      assert.deepEqual(await keptConfirmedItems(client, 'roland', null, ['photos']), []);
    });

    await step('the CHECKs, both columns: unknown key, NULL element, 2-D array refused; NULL refused by NOT NULL', async () => {
      const targets = [
        ['tc_referral_directory', 'requested_items', 'entry_id', String(endo.entry_id)],
        ['tc_referrals', 'requested_items_confirmed', 'referral_id', String(referral.referral_id)],
      ];
      for (const [table, col, key, id] of targets) {
        const set = (sqlValue, params = []) =>
          client.query(`UPDATE ${table} SET ${col} = ${sqlValue} WHERE office_id = 'roland' AND ${key} = $1`, [id, ...params]);
        await mustRefuse(client, PG_CHECK_VIOLATION, () => set('$2::text[]', [['pa_xrays', 'x_rays']]));
        await mustRefuse(client, PG_CHECK_VIOLATION, () => set('$2::text[]', [['PA_XRAYS']]));
        await mustRefuse(client, PG_CHECK_VIOLATION, () => set("ARRAY[NULL]::text[]"));
        await mustRefuse(client, PG_CHECK_VIOLATION, () => set("ARRAY['pa_xrays', NULL]::text[]"));
        await mustRefuse(client, PG_CHECK_VIOLATION, () => set("'{{pa_xrays},{cbct}}'::text[]"));
        await mustRefuse(client, PG_NOT_NULL_VIOLATION, () => set('NULL'));
        // Every one of the ten, and none, are accepted.
        await set('$2::text[]', [['pa_xrays', 'bitewings', 'panoramic', 'full_mouth_xrays', 'cbct', 'perio_chart', 'photos', 'medical_history', 'medication_list', 'treatment_plan']]);
        await set("'{}'::text[]");
      }
    });

    await step('as the app role: read and write both new columns (the table grants cover them)', async () => {
      if (!(await roleExists(client))) {
        console.log(`      (role ${APP_ROLE} absent here; skipped)`);
        return;
      }
      await client.query('SAVEPOINT as_app');
      try {
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        await client.query("UPDATE tc_referral_directory SET requested_items = '{cbct}' WHERE office_id = 'roland' AND entry_id = $1", [String(endo.entry_id)]);
        await client.query("UPDATE tc_referrals SET requested_items_confirmed = '{cbct}' WHERE office_id = 'roland' AND referral_id = $1", [String(referral.referral_id)]);
        const r = await client.query('SELECT requested_items_confirmed FROM tc_referrals WHERE office_id = $1 AND referral_id = $2', ['roland', String(referral.referral_id)]);
        assert.deepEqual(r.rows[0].requested_items_confirmed, ['cbct']);
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT as_app');
      }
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

async function migrate(databaseUrl, direction, count = 1) {
  await runner()({
    databaseUrl,
    dir: path.join(__dirname, '..', 'migrations-tenant'),
    migrationsTable: 'pgmigrations',
    direction,
    count,
    singleTransaction: true,
    log: () => {},
  });
}

/** Re-apply every pending tenant migration (the failure path's restore). */
async function upAll(databaseUrl) {
  await migrate(databaseUrl, 'up', Infinity);
}

async function columns(client) {
  const r = await client.query(
    `SELECT table_name, column_name, column_default, is_nullable FROM information_schema.columns
      WHERE (table_name, column_name) IN (('tc_referral_directory', 'requested_items'), ('tc_referrals', 'requested_items_confirmed'))
      ORDER BY table_name`
  );
  return r.rows;
}

async function checks(client) {
  const r = await client.query(
    `SELECT conname FROM pg_constraint
      WHERE conname IN ('tc_referral_directory_requested_items_check', 'tc_referrals_requested_items_confirmed_check')
      ORDER BY conname`
  );
  return r.rows.map((x) => x.conname);
}

async function partB(client, databaseUrl) {
  const newest = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
  if (!newest.rows[0] || newest.rows[0].name !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${newest.rows[0] && newest.rows[0].name}, not ${SELF}`);
    return false;
  }
  const held = await client.query(
    "SELECT (SELECT count(*) FROM tc_referral_directory WHERE requested_items <> '{}')::int + (SELECT count(*) FROM tc_referrals WHERE requested_items_confirmed <> '{}')::int AS n"
  );
  if (held.rows[0].n > 0) {
    console.log('  SKIP down/up: this database holds requested-item lists; refusing to drop them');
    return false;
  }

  const nested = { f: false, b: false };
  try {
    await migrate(databaseUrl, 'down');
    assert.deepEqual(await columns(client), [], 'down() drops both columns');
    assert.deepEqual(await checks(client), [], 'down() drops both CHECKs');
    console.log('  ok  down() drops both columns and both CHECKs');

    // Nested: the older migrations' own down/up, while this one is down.
    assert.equal(await securePage.newest(client), securePage.TENANT_FIX3, `with ${SELF} down, ${securePage.TENANT_FIX3} is the newest`);
    const runB = async () => {
      console.log(`  nested, secure page part B (${securePage.TENANT_SELF} down → up):`);
      nested.b = await securePage.partB(client, databaseUrl);
    };
    console.log(`  nested, secure page part F (${securePage.TENANT_FIX3} down → up):`);
    nested.f = await securePage.partF(client, databaseUrl, runB);
    if (!nested.f) await runB();
    assert.equal(await securePage.newest(client), securePage.TENANT_FIX3, 'the nested parts left 1795900000000 applied and newest');
  } catch (err) {
    await upAll(databaseUrl).catch(() => {});
    throw err;
  }

  await migrate(databaseUrl, 'up');
  const cols = await columns(client);
  assert.equal(cols.length, 2);
  for (const c of cols) {
    assert.equal(c.is_nullable, 'NO');
    assert.match(String(c.column_default), /'\{\}'::text\[\]/);
  }
  assert.deepEqual(await checks(client), ['tc_referral_directory_requested_items_check', 'tc_referrals_requested_items_confirmed_check']);
  await client.query('BEGIN');
  try {
    const e = await store.insertEntry(client, 'roland', { ...ENTRY_INPUT, practiceName: 'Verify Part B (synthetic)' }, ACTOR);
    await mustRefuse(client, PG_CHECK_VIOLATION, () =>
      client.query("UPDATE tc_referral_directory SET requested_items = '{x_rays}' WHERE office_id = 'roland' AND entry_id = $1", [String(e.entry_id)])
    );
  } finally {
    await client.query('ROLLBACK');
  }
  console.log('  ok  up() again restored both columns (NOT NULL, default {}) and both CHECKs');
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
      `referral requested items verification passed: ${a.length} part-A checks; down/up ${word(b)}` +
        `; nested secure page part F (1795900000000) ${word(b && b.f)}; nested part B (1795800000000) ${word(b && b.b)}`
    );
  } finally {
    await client.end();
  }
}

// (HN-1) A LATER tenant migration's verifier nests this part B inside its own
// down/up — exactly as this part B nests the secure page parts F and B — so
// none of them SKIPs because a newer migration landed. Run directly, this
// script behaves as before.
module.exports = { SELF, partB };

if (require.main === module) {
  main().catch((err) => {
    console.error('referral requested items verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
