#!/usr/bin/env node
'use strict';

/**
 * hyg_note_lines (HN-1, tenant migration 1796200000000) against REAL Postgres.
 *
 * The unit suite's database is a statement-dispatch fake (hygTestUtils.js
 * FakeHygDb). This runs the SAME three statements services/hyg/noteLineStore.js
 * runs, through the store itself, against the real migrated schema:
 *
 *   Part A — one transaction, ROLLED BACK:
 *     · store: save → read back → update → read back; another office sees none
 *     · onLinesFor returns ON lines only, for that office only
 *     · every CHECK: bad office, unknown trigger (incl. the retired 'polish' and
 *       a chip id 'srp-ur'), empty / blank / 201-char text, a line break, a tab,
 *       DEL; the PK refuses a second row for the same office + trigger
 *     · the CHECK's trigger literals equal the contract's HYG_NOTE_LINE_TRIGGERS
 *     · carein_app: SELECT / INSERT / UPDATE work, DELETE is refused
 *   Part B — when 1796200000000 is the newest applied migration and the table
 *     is empty: the REAL down() (table gone); then, NESTED while it is down,
 *     the requested-items verifier's part B (1796100000000 down → up), which
 *     itself nests the secure page parts F (1795900000000) and B
 *     (1795800000000) — so adding HN-1 makes none of them SKIP; then the REAL
 *     up() (table back, takes a row). Leaves the schema as it found it.
 *
 * Synthetic wording only; no patient data is involved anywhere.
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { Client } = require('pg');

const contract = require('../hyg/contract.gen.cjs');
const store = require('../services/hyg/noteLineStore');
// The migration directly below this one. Its verifier's down/up (which itself
// nests the secure page parts F and B) runs NESTED inside this one's, so none
// of them SKIPs now that HN-1 is the newest.
const requestedItems = require('./referral-requested-items-verify-queries');

const SELF = '1796200000000_hyg_note_lines';
const ACTOR = 'verify@fixture.invalid';
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();

const PG_CHECK_VIOLATION = '23514';
const PG_UNIQUE_VIOLATION = '23505';
const PG_INSUFFICIENT_PRIVILEGE = '42501';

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

const raw = (client, over = {}) => {
  const r = { office_id: 'roland', trigger: 'fluoride', line_text: 'Synthetic.', enabled: false, updated_by: ACTOR, ...over };
  return client.query(
    'INSERT INTO hyg_note_lines (office_id, trigger, line_text, enabled, updated_by) VALUES ($1, $2, $3, $4, $5)',
    [r.office_id, r.trigger, r.line_text, r.enabled, r.updated_by]
  );
};

async function partA(client) {
  const results = [];
  const step = async (name, fn) => {
    await fn();
    results.push(name);
    console.log(`  ok  ${name}`);
  };

  await client.query('BEGIN');
  try {
    await step('store: save → read back → update → read back; offices never cross', async () => {
      const first = await store.save(client, { office: 'roland', trigger: 'fluoride', text: '5% sodium fluoride varnish applied.', enabled: true, actor: ACTOR });
      assert.equal(first.prior, null);
      assert.equal(first.after.text, '5% sodium fluoride varnish applied.');
      assert.equal(first.after.enabled, true);
      assert.ok(first.after.updatedAt);
      const second = await store.save(client, { office: 'roland', trigger: 'fluoride', text: 'Varnish applied.', enabled: false, actor: ACTOR });
      assert.equal(second.prior.enabled, true);
      assert.equal(second.after.text, 'Varnish applied.');
      assert.equal(second.after.enabled, false);
      const valley = await store.listForOffice(client, 'valley');
      assert.ok(valley.every((l) => !l.saved), 'valley sees no roland row');
      const roland = await store.listForOffice(client, 'roland');
      assert.deepEqual(roland.map((l) => l.trigger), [...contract.HYG_NOTE_LINE_TRIGGERS]);
    });

    await step('onLinesFor: ON lines only, for that office only', async () => {
      await store.save(client, { office: 'roland', trigger: 'prophy', text: 'Roland prophy.', enabled: true, actor: ACTOR });
      await store.save(client, { office: 'valley', trigger: 'prophy', text: 'Valley prophy.', enabled: true, actor: ACTOR });
      // HN-1b (1796400000000): every line now carries its placement; saved
      // without one, it is the default — HN-1's position.
      assert.deepEqual(await store.onLinesFor(client, 'roland'), [{ trigger: 'prophy', text: 'Roland prophy.', placement: 'under_assessment' }]);
      assert.deepEqual(await store.onLinesFor(client, 'valley'), [{ trigger: 'prophy', text: 'Valley prophy.', placement: 'under_assessment' }]);
    });

    await step('CHECKs: office format, closed trigger list, text 1–200 with no line break or control char; PK', async () => {
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { office_id: 'Roland!' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'polish' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'srp-ur' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', line_text: '' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', line_text: '   ' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', line_text: 'x'.repeat(201) }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', line_text: 'one\ntwo' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', line_text: 'one\rtwo' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', line_text: 'tab\there' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', line_text: 'del\u007f' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => raw(client, { trigger: 'sealants', updated_by: ' ' }));
      // 200 characters exactly is allowed.
      await client.query('SAVEPOINT ok200');
      await raw(client, { trigger: 'sealants', line_text: 'x'.repeat(200) });
      await client.query('ROLLBACK TO SAVEPOINT ok200');
      await mustRefuse(client, PG_UNIQUE_VIOLATION, () => raw(client, { trigger: 'fluoride' }));
    });

    await step('the CHECK literals in the live schema are the contract list', async () => {
      const { rows } = await client.query(
        "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'hyg_note_lines_trigger_check'"
      );
      const literals = [...rows[0].def.matchAll(/'([^']+)'/g)].map((m) => m[1]);
      assert.deepEqual(literals, [...contract.HYG_NOTE_LINE_TRIGGERS]);
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: the store's statements work; DELETE is refused`, async () => {
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        const saved = await store.save(client, { office: 'roland', trigger: 'ofi', text: 'As the app.', enabled: true, actor: ACTOR });
        assert.equal(saved.after.text, 'As the app.');
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("DELETE FROM hyg_note_lines WHERE office_id = 'roland' AND trigger = 'ofi'")
        );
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

async function tableExists(client) {
  return (await client.query("SELECT to_regclass('public.hyg_note_lines') IS NOT NULL AS t")).rows[0].t;
}

async function partB(client, databaseUrl) {
  const newest = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
  if (!newest.rows[0] || newest.rows[0].name !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${newest.rows[0] && newest.rows[0].name}, not ${SELF}`);
    return false;
  }
  const rows = await client.query('SELECT count(*)::int AS n FROM hyg_note_lines');
  if (rows.rows[0].n > 0) {
    console.log('  SKIP down/up: this database already holds office note lines; refusing to migrate it down');
    return false;
  }
  let nested = { r: false, f: false, b: false };
  try {
    await migrate(databaseUrl, 'down');
    assert.equal(await tableExists(client), false);
    console.log('  ok  down(): the table is removed');

    // Nested: the older migrations' own down/up, while this one is down.
    const below = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
    assert.equal(below.rows[0].name, requestedItems.SELF, `with ${SELF} down, ${requestedItems.SELF} is the newest`);
    console.log(`  nested, requested items part B (${requestedItems.SELF} down → up, with secure page F → B inside):`);
    const r = await requestedItems.partB(client, databaseUrl);
    nested = { r: Boolean(r), f: Boolean(r && r.f), b: Boolean(r && r.b) };
    const after = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
    assert.equal(after.rows[0].name, requestedItems.SELF, `the nested parts left ${requestedItems.SELF} applied and newest`);
  } catch (err) {
    // Never leave the schema half-migrated: bring everything back up.
    await runner()({
      databaseUrl, dir: path.join(__dirname, '..', 'migrations-tenant'), migrationsTable: 'pgmigrations',
      direction: 'up', singleTransaction: true, log: () => {},
    }).catch(() => {});
    throw err;
  }
  await migrate(databaseUrl, 'up');
  assert.equal(await tableExists(client), true);
  await client.query('BEGIN');
  try {
    await raw(client);
  } finally {
    await client.query('ROLLBACK');
  }
  console.log('  ok  up() again: the table is back and takes a row');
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
      `hyg note lines verification passed: ${a.length} part-A checks; down/up ${word(b)}` +
        `; nested requested items (1796100000000) ${word(b && b.r)}` +
        `; nested secure page part F (1795900000000) ${word(b && b.f)}; nested part B (1795800000000) ${word(b && b.b)}`
    );
  } finally {
    await client.end();
  }
}

// (SP-1b) A LATER tenant migration's verifier nests this part B inside its own
// down/up — exactly as this part B nests requested items (and they the secure
// page parts F and B) — so none of them SKIPs because a newer migration
// landed. Run directly, this script behaves as before.
module.exports = { SELF, partB };

if (require.main === module) {
  main().catch((err) => {
    console.error('hyg note lines verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
