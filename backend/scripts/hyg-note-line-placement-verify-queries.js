#!/usr/bin/env node
'use strict';

/**
 * hyg_note_lines.placement (HN-1b, tenant migration 1796400000000) against REAL
 * Postgres.
 *
 * The unit suite's database is a statement-dispatch fake (hygTestUtils.js
 * FakeHygDb). This runs the SAME statements services/hyg/noteLineStore.js runs,
 * through the store itself, against the real migrated schema:
 *
 *   Part A — one transaction, ROLLED BACK:
 *     · store: save each of the four placements → read back; listForOffice and
 *       onLinesFor carry it; another office's row is untouched
 *     · a row written WITHOUT naming the column (every row HN-1 wrote) reads
 *       back as 'under_assessment' — the default keeps today's note
 *     · the CHECK refuses an unknown / empty / wrong-case placement; NOT NULL
 *       refuses NULL
 *     · the live CHECK literals equal the contract's HYG_NOTE_LINE_PLACEMENTS,
 *       and the live column default is 'under_assessment'
 *     · the rendered note from the stored lines, per placement, through the
 *       contract's renderVisitNote
 *     · carein_app: HN-1's TABLE grant covers the new column (SELECT / INSERT /
 *       UPDATE on `placement`), the store saves a placement as the app, and
 *       DELETE is still refused
 *   Part B — when 1796400000000 is the newest applied migration and the table
 *     is empty: the REAL down() (column and CHECK gone); then, NESTED while it
 *     is down, SP-1b's part B (1796300000000 down → up), which nests HN-1
 *     (1796200000000) → requested items (1796100000000) → the secure page
 *     parts F (1795900000000) and B (1795800000000) — so adding HN-1b makes
 *     none of them SKIP; then the REAL up() (column back with its default and
 *     CHECK). Leaves the schema as it found it.
 *
 * Synthetic wording only; no patient data is involved anywhere.
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { Client } = require('pg');

const contract = require('../hyg/contract.gen.cjs');
const store = require('../services/hyg/noteLineStore');
// The migration directly below this one. Its verifier's down/up (which nests
// HN-1's, which nests requested items', which nests the secure page parts F
// and B) runs NESTED inside this one's, so none of them SKIPs now that HN-1b
// is the newest.
const pageFindings = require('./referral-page-findings-verify-queries');

const SELF = '1796400000000_hyg_note_line_placement';
const ACTOR = 'verify@fixture.invalid';
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const FLUORIDE = '5% sodium fluoride varnish applied.';

const PG_CHECK_VIOLATION = '23514';
const PG_NOT_NULL_VIOLATION = '23502';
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

/** An INSERT that names `placement` explicitly (to test the CHECK / NOT NULL). */
const withPlacement = (client, placement, trigger = 'sealants') =>
  client.query(
    'INSERT INTO hyg_note_lines (office_id, trigger, line_text, enabled, updated_by, placement) VALUES ($1, $2, $3, $4, $5, $6)',
    ['roland', trigger, 'Synthetic.', true, ACTOR, placement]
  );

/** HN-1's own INSERT shape: no `placement` column named at all. */
const hn1Shape = (client, office, trigger) =>
  client.query(
    'INSERT INTO hyg_note_lines (office_id, trigger, line_text, enabled, updated_by) VALUES ($1, $2, $3, $4, $5)',
    [office, trigger, 'Written the HN-1 way.', true, ACTOR]
  );

function note(lines) {
  return contract.renderVisitNote({
    visitType: 'adult_prophy_recall',
    fields: {},
    chiefComplaint: '',
    findings: 'Synthetic finding.',
    rtc: '',
    doneToday: ['prophy', 'fluoride'],
    xrayTypes: [],
    productsDispensed: [],
    recallMonths: 6,
    perioChartUpdated: null,
    officeNoteLines: lines,
  });
}

async function partA(client) {
  const results = [];
  const step = async (name, fn) => {
    await fn();
    results.push(name);
    console.log(`  ok  ${name}`);
  };

  await client.query('BEGIN');
  try {
    await step('store: each of the four placements saves and reads back; offices never cross', async () => {
      await store.save(client, { office: 'valley', trigger: 'fluoride', text: 'Valley wording.', enabled: true, placement: 'above_plan', actor: ACTOR });
      for (const placement of contract.HYG_NOTE_LINE_PLACEMENTS) {
        const { after } = await store.save(client, { office: 'roland', trigger: 'fluoride', text: FLUORIDE, enabled: true, placement, actor: ACTOR });
        assert.equal(after.placement, placement);
        const listed = (await store.listForOffice(client, 'roland')).find((l) => l.trigger === 'fluoride');
        assert.equal(listed.placement, placement);
        assert.deepEqual(await store.onLinesFor(client, 'roland'), [{ trigger: 'fluoride', text: FLUORIDE, placement }]);
        assert.deepEqual(await store.onLinesFor(client, 'valley'), [{ trigger: 'fluoride', text: 'Valley wording.', placement: 'above_plan' }]);
      }
      // Omitted → the contract default, through the real UPSERT.
      const { after } = await store.save(client, { office: 'roland', trigger: 'fluoride', text: FLUORIDE, enabled: true, actor: ACTOR });
      assert.equal(after.placement, 'under_assessment');
    });

    await step("a row written HN-1's way (no placement named) reads back under_assessment", async () => {
      await hn1Shape(client, 'roland', 'ofi');
      const row = await store.rowFor(client, 'roland', 'ofi');
      assert.equal(row.placement, 'under_assessment');
      // And a DB-level UPDATE that does not name the column leaves it alone.
      await store.save(client, { office: 'roland', trigger: 'ofi', text: 'Moved.', enabled: true, placement: 'same_line', actor: ACTOR });
      await client.query("UPDATE hyg_note_lines SET line_text = 'Retyped.' WHERE office_id = 'roland' AND trigger = 'ofi'");
      assert.equal((await store.rowFor(client, 'roland', 'ofi')).placement, 'same_line');
    });

    await step('CHECK: an unknown, empty or wrong-case placement is refused; NOT NULL refuses NULL', async () => {
      for (const bad of ['top', '', 'UNDER_ASSESSMENT', 'under_assessment ', 'same-line']) {
        await mustRefuse(client, PG_CHECK_VIOLATION, () => withPlacement(client, bad));
      }
      await mustRefuse(client, PG_NOT_NULL_VIOLATION, () => withPlacement(client, null));
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query("UPDATE hyg_note_lines SET placement = 'nowhere' WHERE office_id = 'roland' AND trigger = 'fluoride'")
      );
    });

    await step('the live CHECK literals are the contract list; the live default is under_assessment', async () => {
      const { rows } = await client.query(
        "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'hyg_note_lines_placement_check'"
      );
      assert.equal(rows.length, 1);
      const literals = [...rows[0].def.matchAll(/'([^']+)'/g)].map((m) => m[1]);
      assert.deepEqual(literals, [...contract.HYG_NOTE_LINE_PLACEMENTS]);
      const col = await client.query(
        "SELECT is_nullable, column_default FROM information_schema.columns WHERE table_name = 'hyg_note_lines' AND column_name = 'placement'"
      );
      assert.equal(col.rows[0].is_nullable, 'NO');
      assert.match(col.rows[0].column_default, /^'under_assessment'::text$/);
    });

    await step('the note the stored lines render, per placement (adult prophy recall)', async () => {
      for (const placement of contract.HYG_NOTE_LINE_PLACEMENTS) {
        await store.save(client, { office: 'roland', trigger: 'fluoride', text: FLUORIDE, enabled: true, placement, actor: ACTOR });
        await store.save(client, { office: 'roland', trigger: 'ofi', text: 'Moved.', enabled: false, placement: 'same_line', actor: ACTOR });
        const lines = note(await store.onLinesFor(client, 'roland'));
        const a = lines.findIndex((l) => l.startsWith('A:'));
        const ok = {
          under_assessment: lines[a + 1] === '    ' + FLUORIDE,
          under_assessment_spaced: lines[a + 1] === '' && lines[a + 2] === '    ' + FLUORIDE,
          same_line: lines[a].endsWith('Findings: Synthetic finding.  ' + FLUORIDE),
          above_plan: lines[a + 2] === '    ' + FLUORIDE && lines[a + 3].startsWith('P:'),
        }[placement];
        assert.ok(ok, `${placement}:\n${lines.join('\n')}`);
      }
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: HN-1's table grant covers placement; the store saves one as the app; DELETE is refused`, async () => {
        for (const priv of ['SELECT', 'INSERT', 'UPDATE']) {
          const { rows } = await client.query("SELECT has_column_privilege($1, 'hyg_note_lines', 'placement', $2) AS ok", [APP_ROLE, priv]);
          assert.equal(rows[0].ok, true, `${APP_ROLE} ${priv} on placement`);
        }
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        const saved = await store.save(client, { office: 'roland', trigger: 'irrigation', text: 'As the app.', enabled: true, placement: 'under_assessment_spaced', actor: ACTOR });
        assert.equal(saved.after.placement, 'under_assessment_spaced');
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("DELETE FROM hyg_note_lines WHERE office_id = 'roland' AND trigger = 'irrigation'")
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

async function newest(client) {
  const r = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
  return r.rows[0] ? r.rows[0].name : null;
}

async function columnExists(client) {
  const r = await client.query(
    "SELECT 1 FROM information_schema.columns WHERE table_name = 'hyg_note_lines' AND column_name = 'placement'"
  );
  return r.rows.length > 0;
}

async function checkExists(client) {
  const r = await client.query("SELECT 1 FROM pg_constraint WHERE conname = 'hyg_note_lines_placement_check'");
  return r.rows.length > 0;
}

async function partB(client, databaseUrl) {
  const top = await newest(client);
  if (top !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${top}, not ${SELF}`);
    return false;
  }
  const rows = await client.query('SELECT count(*)::int AS n FROM hyg_note_lines');
  if (rows.rows[0].n > 0) {
    console.log('  SKIP down/up: this database already holds office note lines; refusing to drop their placements');
    return false;
  }
  let nested = { p: false, h: false, r: false, f: false, b: false };
  try {
    await migrate(databaseUrl, 'down');
    assert.equal(await columnExists(client), false);
    assert.equal(await checkExists(client), false);
    console.log('  ok  down(): the column and its CHECK are removed');

    // Nested: the older migrations' own down/up, while this one is down.
    assert.equal(await newest(client), pageFindings.SELF, `with ${SELF} down, ${pageFindings.SELF} is the newest`);
    console.log(`  nested, page findings part B (${pageFindings.SELF} down → up, with HN-1 → requested items → secure page F → B inside):`);
    const p = await pageFindings.partB(client, databaseUrl);
    nested = { p: Boolean(p), h: Boolean(p && p.h), r: Boolean(p && p.r), f: Boolean(p && p.f), b: Boolean(p && p.b) };
    assert.equal(await newest(client), pageFindings.SELF, `the nested parts left ${pageFindings.SELF} applied and newest`);
  } catch (err) {
    // Never leave the schema half-migrated: bring everything back up.
    await runner()({
      databaseUrl, dir: path.join(__dirname, '..', 'migrations-tenant'), migrationsTable: 'pgmigrations',
      direction: 'up', singleTransaction: true, log: () => {},
    }).catch(() => {});
    throw err;
  }
  await migrate(databaseUrl, 'up');
  assert.equal(await columnExists(client), true);
  assert.equal(await checkExists(client), true);
  await client.query('BEGIN');
  try {
    await hn1Shape(client, 'roland', 'fluoride');
    assert.equal((await store.rowFor(client, 'roland', 'fluoride')).placement, 'under_assessment');
  } finally {
    await client.query('ROLLBACK');
  }
  console.log('  ok  up() again: the column is back, defaulting under_assessment');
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
      `hyg note line placement verification passed: ${a.length} part-A checks; down/up ${word(b)}` +
        `; nested page findings (1796300000000) ${word(b && b.p)}; nested hyg note lines (1796200000000) ${word(b && b.h)}` +
        `; nested requested items (1796100000000) ${word(b && b.r)}` +
        `; nested secure page part F (1795900000000) ${word(b && b.f)}; nested part B (1795800000000) ${word(b && b.b)}`
    );
  } finally {
    await client.end();
  }
}

// A LATER tenant migration's verifier nests this part B inside its own down/up,
// as this one nests SP-1b's. Run directly, this script runs A and B.
module.exports = { SELF, partB };

if (require.main === module) {
  main().catch((err) => {
    console.error('hyg note line placement verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
