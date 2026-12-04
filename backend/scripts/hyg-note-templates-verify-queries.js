'use strict';

/**
 * TE-1 — hygiene note templates as versioned data, proven against REAL
 * Postgres, for tenant migration 1796700000000_hyg_note_templates.
 *
 * The unit suite's FakeHygDb runs the store's SQL, but it cannot prove a
 * CHECK, a column grant, a trigger, a UNIQUE index or a race. This does.
 *
 * PART A — one transaction, rolled back. The REAL store
 *   (services/hyg/noteTemplateStore.js) and grant store
 *   (services/hyg/noteTemplateEditors.js) against the migrated schema:
 *     - save → restore → reset → copyToOffice each insert the NEXT version and
 *       read it back; effectiveTemplate / effectiveTemplates / listVersions
 *       answer from the real rows; listVersions carries no wording;
 *     - FAIL CLOSED: a stored row that passes the CHECKs but not the contract
 *       answers ok: false, never the shipped lines;
 *     - CHECKs, both ways: a reset WITH lines and a save WITHOUT lines are
 *       refused; non-array, empty and 81-line lines; an unknown or RETIRED
 *       visit type; a bad office; restore/copy pairings; a copy to itself;
 *     - UNIQUE (office_id, visit_type, version): a second row with one version
 *       is refused;
 *     - the write-once trigger: UPDATE and DELETE are refused, even as owner;
 *     - AS THE APP ROLE (carein_app): SELECT and INSERT work; UPDATE and DELETE
 *       of a template are refused 42501; the grant UPSERT works, and DELETE of
 *       a grant or UPDATE of its email is refused 42501;
 *     - DOWN_GUARD, run verbatim, RAISES while a row exists.
 *
 * PART R — the race, COMMITTED on two connections: connection 1 saves inside
 *   an open transaction; connection 2's save blocks on the UNIQUE index; 1
 *   commits; 2 lands version N+1 (not N, not lost). Rows live under a
 *   synthetic office and are removed afterwards with the trigger switched off
 *   by the owner for exactly that DELETE, so part B still finds the table empty.
 *
 * PART R2 — TE-2's base-version guard (INSERT_NEXT_IF_BASE), COMMITTED on two
 *   connections: both editors loaded CareIN's template (baseVersion null);
 *   connection 1 saves inside an open transaction; connection 2's guarded save
 *   blocks on the UNIQUE index; 1 commits; 2 is REFUSED NOTE_TEMPLATE_CHANGED
 *   with currentVersion 1 and writes nothing — one row, not two. Then the
 *   statement itself, with the store's pre-check bypassed: a stale $8 inserts
 *   no row (the HAVING refuses), a current one inserts the next version.
 *   Removed afterwards exactly as part R's rows are.
 *
 * PART B — this migration's REAL down() and up(), via node-pg-migrate. RUNS
 *   ONLY when it is the newest applied one. NESTED, the #370–#382 way: while
 *   it is DOWN, 1796600000000 (HM-1) is the newest again, so HM-1's part B
 *   runs inside — which nests EL-2d, HN-1b, SP-1b, HN-1, requested items and
 *   the secure page parts F and B — so none of them SKIPs now that TE-1 is the
 *   newest. Each reports verified / SKIPPED below.
 *
 * NO OPEN DENTAL. Every value is a synthetic literal.
 *
 * Usage (CI runs it after both migrations, beside the other verifiers):
 *   MIGRATE_TENANT_DB_URL=postgres://... node scripts/hyg-note-templates-verify-queries.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { Client } = require('pg');

const contract = require('../hyg/contract.gen.cjs');
const migration = require('../migrations-tenant/1796700000000_hyg_note_templates');
const store = require('../services/hyg/noteTemplateStore');
const editors = require('../services/hyg/noteTemplateEditors');
// The tenant migration directly below this one (HM-1, 1796600000000). Its
// part B (which nests EL-2d → HN-1b → SP-1b → HN-1 → requested items → secure
// page F → B) runs NESTED inside this one's.
const checkoutMessages = require('./hyg-checkout-messages-verify-queries');

const SELF = '1796700000000_hyg_note_templates';
const TABLE = migration.TABLE;
const EDITORS = migration.EDITORS;
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const ACTOR = 'verify.admin@fixture.invalid';
const VT = 'adult_prophy_recall';
const RACE_OFFICE = 'verify_race';
const BASE_OFFICE = 'verify_base';
const MARK = 'Verify synthetic recall wording.';

const PG_CHECK_VIOLATION = '23514';
const PG_UNIQUE_VIOLATION = '23505';
const PG_INSUFFICIENT_PRIVILEGE = '42501';
const PG_RESTRICT_VIOLATION = '23001';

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

async function checkDef(client, name) {
  const r = await client.query('SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = $1', [name]);
  return r.rows[0] ? r.rows[0].def : null;
}

/** The shipped recall template with this verifier's own opening sentence. */
function customLines() {
  return contract.NOTE_TEMPLATES[VT].lines.map((l) => (l.t === 'subjective' ? { ...l, text: MARK } : { ...l }));
}

/** A raw INSERT with every column named, for the CHECK probes. */
function rawInsert(client, over = {}) {
  const row = {
    office_id: 'roland',
    visit_type: VT,
    version: 900,
    action: 'save',
    lines: JSON.stringify([{ t: 'blank' }]),
    restored_from_version: null,
    copied_from_office: null,
    created_by: ACTOR,
    ...over,
  };
  return client.query(
    `INSERT INTO ${TABLE} (office_id, visit_type, version, action, lines, restored_from_version, copied_from_office, created_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)`,
    [row.office_id, row.visit_type, row.version, row.action, row.lines, row.restored_from_version, row.copied_from_office, row.created_by]
  );
}

// ── PART A ──────────────────────────────────────────────────────────────────

async function partA(client) {
  const results = [];
  const step = async (name, fn) => {
    await fn();
    results.push(name);
    console.log('  ok  ' + name);
  };

  await step('every named CHECK is in the schema; the visit-type list is the contract\'s live list', async () => {
    for (const name of [...Object.keys(migration.CHECKS), ...Object.keys(migration.EDITOR_CHECKS)]) {
      assert.ok(await checkDef(client, name), name);
    }
    assert.deepEqual(
      [...migration.EDITABLE_VISIT_TYPES],
      contract.VISIT_TYPES.filter((t) => !contract.RETIRED_VISIT_TYPES.has(t))
    );
  });

  await client.query('BEGIN');
  try {
    await step('save → restore → reset → copy: each the NEXT version, read back; versions carry no wording', async () => {
      const saved = await store.save(client, { office: 'roland', visitType: VT, lines: customLines(), actor: ACTOR });
      assert.equal(saved.ok, true, JSON.stringify(saved));
      assert.equal(saved.version, 1);
      assert.deepEqual(saved.prior, { source: 'shipped', version: null });
      const eff1 = await store.effectiveTemplate(client, 'roland', VT);
      assert.equal(eff1.source, 'office');
      assert.equal(eff1.lines[0].text, MARK);
      assert.equal(store.templateRef(eff1), `${VT}:v1`);

      const reset = await store.reset(client, { office: 'roland', visitType: VT, actor: ACTOR });
      assert.equal(reset.version, 2);
      const eff2 = await store.effectiveTemplate(client, 'roland', VT);
      assert.equal(eff2.source, 'shipped');
      assert.deepEqual(eff2.lines, contract.NOTE_TEMPLATES[VT].lines);
      assert.equal(store.templateRef(eff2), null);

      const restored = await store.restore(client, { office: 'roland', visitType: VT, version: 1, actor: ACTOR });
      assert.equal(restored.version, 3, JSON.stringify(restored));
      assert.equal((await store.effectiveTemplate(client, 'roland', VT)).lines[0].text, MARK);
      assert.equal((await store.restore(client, { office: 'roland', visitType: VT, version: 2, actor: ACTOR })).code, 'VERSION_IS_RESET');
      assert.equal((await store.restore(client, { office: 'roland', visitType: VT, version: 99, actor: ACTOR })).code, 'VERSION_NOT_FOUND');

      const copied = await store.copyToOffice(client, { office: 'roland', target: 'valley', visitType: VT, actor: ACTOR });
      assert.equal(copied.ok, true, JSON.stringify(copied));
      assert.equal(copied.version, 1);
      assert.equal(copied.sourceVersion, 3);
      assert.equal((await store.effectiveTemplate(client, 'valley', VT)).lines[0].text, MARK);
      assert.equal(
        (await store.copyToOffice(client, { office: 'roland', target: 'valley', visitType: 'perio_maint', actor: ACTOR })).code,
        'NOTHING_TO_COPY'
      );

      const all = await store.effectiveTemplates(client, 'roland');
      assert.deepEqual(all.map((t) => t.visitType), [...contract.VISIT_TYPES]);
      assert.equal(all.find((t) => t.visitType === VT).version, 3);
      assert.equal(all.find((t) => t.visitType === 'perio_maint').source, 'shipped');

      const versions = await store.listVersions(client, 'roland', VT);
      assert.deepEqual(versions.map((v) => [v.version, v.action, v.restoredFromVersion]), [
        [3, 'restore', 1],
        [2, 'reset', null],
        [1, 'save', null],
      ]);
      assert.ok(!JSON.stringify(versions).includes(MARK), 'versions carry no wording');
      const valley = await store.listVersions(client, 'valley', VT);
      assert.deepEqual(valley.map((v) => [v.action, v.copiedFromOffice]), [['copy', 'roland']]);
    });

    await step('FAIL CLOSED: a row that passes the CHECKs but not the contract answers ok:false, never shipped', async () => {
      await rawInsert(client, { office_id: 'roland', visit_type: 'perio_maint', version: 1, lines: JSON.stringify([{ t: 'plan' }]) });
      const eff = await store.effectiveTemplate(client, 'roland', 'perio_maint');
      assert.equal(eff.ok, false);
      assert.equal(eff.code, 'NOTE_TEMPLATE_INVALID');
      assert.ok(eff.reasons.length > 0);
      assert.equal('lines' in eff, false);
      assert.equal(store.templateRef(eff), 'perio_maint:invalid');
    });

    await step('CHECKs refuse: reset WITH lines, save WITHOUT, bad shapes, unknown/retired types, bad office, pairings', async () => {
      const bad = [
        { action: 'reset' },
        { action: 'save', lines: null },
        { lines: JSON.stringify({ t: 'blank' }) },
        { lines: JSON.stringify([]) },
        { lines: JSON.stringify(Array.from({ length: 81 }, () => ({ t: 'blank' }))) },
        { visit_type: 'not_a_type' },
        { visit_type: 'srp_quad_1' },
        { office_id: 'Roland' },
        { office_id: 'r' },
        { version: 0 },
        { action: 'restore' },
        { action: 'save', restored_from_version: 1 },
        { action: 'restore', restored_from_version: 900 },
        { action: 'restore', restored_from_version: 901 },
        { action: 'copy' },
        { action: 'copy', copied_from_office: 'roland' },
        { action: 'save', copied_from_office: 'valley' },
        { action: 'nonsense' },
        { created_by: '   ' },
      ];
      for (const over of bad) {
        await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, over));
      }
      // The accepted twins, so the refusals above are not refusing everything.
      await client.query('SAVEPOINT ok_rows');
      await rawInsert(client, { action: 'reset', lines: null, version: 901 });
      await rawInsert(client, { lines: JSON.stringify(Array.from({ length: 80 }, () => ({ t: 'blank' }))), version: 902 });
      await rawInsert(client, { action: 'restore', restored_from_version: 1, version: 903 });
      await rawInsert(client, { action: 'copy', copied_from_office: 'valley', version: 904 });
      await client.query('ROLLBACK TO SAVEPOINT ok_rows');
    });

    await step('UNIQUE (office_id, visit_type, version): one version is one row', async () => {
      await mustRefuse(client, PG_UNIQUE_VIOLATION, () => rawInsert(client, { version: 1 }));
    });

    await step('the write-once trigger refuses UPDATE and DELETE, even as the owner', async () => {
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query(`UPDATE ${TABLE} SET created_by = 'someone@fixture.invalid' WHERE office_id = 'roland' AND visit_type = $1`, [VT])
      );
      await mustRefuse(client, PG_CHECK_VIOLATION, () => client.query(`DELETE FROM ${TABLE} WHERE office_id = 'roland'`));
    });

    await step('the grant store: UPSERT, read back, revoke; the email CHECK', async () => {
      const on = await editors.set(client, { email: 'Avery.Example@fixture.invalid', granted: true, actor: ACTOR });
      assert.equal(on.ok, true);
      assert.equal(on.prior, null);
      const off = await editors.set(client, { email: 'avery.example@fixture.invalid', granted: false, actor: ACTOR });
      assert.equal(off.prior, true);
      assert.equal(off.row.granted, false);
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query(`INSERT INTO ${EDITORS} (email, granted, updated_by) VALUES ('Mixed@Fixture.invalid', true, $1)`, [ACTOR])
      );
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query(`INSERT INTO ${EDITORS} (email, granted, updated_by) VALUES ('no-at-sign', true, $1)`, [ACTOR])
      );
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: SELECT and INSERT work; UPDATE/DELETE of a template and DELETE of a grant are refused 42501`, async () => {
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        const saved = await store.save(client, { office: 'roland', visitType: 'child_prophy_recall', lines: contract.NOTE_TEMPLATES.child_prophy_recall.lines, actor: ACTOR });
        assert.equal(saved.ok, true, JSON.stringify(saved));
        assert.equal((await store.effectiveTemplate(client, 'roland', 'child_prophy_recall')).version, saved.version);
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query(`UPDATE ${TABLE} SET created_by = 'x@fixture.invalid' WHERE office_id = 'roland'`)
        );
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () => client.query(`DELETE FROM ${TABLE} WHERE office_id = 'roland'`));
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () => client.query(`TRUNCATE ${TABLE}`));
        const granted = await editors.set(client, { email: 'app.example@fixture.invalid', granted: true, actor: ACTOR });
        assert.equal(granted.ok, true);
        const regranted = await editors.set(client, { email: 'app.example@fixture.invalid', granted: false, actor: ACTOR });
        assert.equal(regranted.ok, true, 'the UPSERT\'s UPDATE path works under the column grant');
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () => client.query(`DELETE FROM ${EDITORS}`));
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query(`UPDATE ${EDITORS} SET email = 'moved@fixture.invalid' WHERE email = 'app.example@fixture.invalid'`)
        );
        await client.query('ROLLBACK TO SAVEPOINT as_app');
      });
    } else {
      console.log(`  SKIP app-role grants: role ${APP_ROLE} absent`);
    }

    await step("down()'s guard, run verbatim, RAISES while a row exists", async () => {
      await mustRefuse(client, PG_RESTRICT_VIOLATION, () => client.query(migration.DOWN_GUARD));
    });
  } finally {
    await client.query('ROLLBACK');
  }
  return results;
}

// ── PART R: the race, committed ─────────────────────────────────────────────

async function partR(databaseUrl, owner) {
  const one = new Client({ connectionString: databaseUrl });
  const two = new Client({ connectionString: databaseUrl });
  await one.connect();
  await two.connect();
  try {
    await one.query('BEGIN');
    const first = await store.save(one, { office: RACE_OFFICE, visitType: VT, lines: customLines(), actor: 'one@fixture.invalid' });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.version, 1);
    // Connection 2 reads N = 0 and tries version 1: the UNIQUE index makes it WAIT for connection 1.
    const racing = store.save(two, { office: RACE_OFFICE, visitType: VT, lines: customLines(), actor: 'two@fixture.invalid' });
    await waitUntilBlocked(owner, two, 'connection 2 waited on the UNIQUE index');
    await one.query('COMMIT');
    const second = await racing;
    assert.equal(second.ok, true, JSON.stringify(second));
    assert.equal(second.version, 2, 'the loser of the race lands N+1, not N, and is not lost');
    const rows = await owner.query(`SELECT version, created_by FROM ${TABLE} WHERE office_id = $1 ORDER BY version`, [RACE_OFFICE]);
    assert.deepEqual(rows.rows.map((r) => [r.version, r.created_by]), [
      [1, 'one@fixture.invalid'],
      [2, 'two@fixture.invalid'],
    ]);
    console.log('  ok  two committed saves at once: versions 1 and 2, one row each');
  } finally {
    await one.query('ROLLBACK').catch(() => {});
    await one.end();
    await two.end();
    await removeCommitted(owner, RACE_OFFICE);
  }
  return true;
}

/**
 * Remove a part's committed rows. The trigger refuses every DELETE, so the
 * OWNER switches it off for exactly this statement, inside one transaction,
 * and proves it is back on.
 */
async function removeCommitted(owner, office) {
  await owner.query('BEGIN');
  try {
    await owner.query(`ALTER TABLE ${TABLE} DISABLE TRIGGER ${'hyg_note_templates_write_once'}`);
    await owner.query(`DELETE FROM ${TABLE} WHERE office_id = $1`, [office]);
    await owner.query(`ALTER TABLE ${TABLE} ENABLE TRIGGER ${'hyg_note_templates_write_once'}`);
    await owner.query('COMMIT');
  } catch (err) {
    await owner.query('ROLLBACK');
    throw err;
  }
  const left = await owner.query(`SELECT count(*)::int AS n FROM ${TABLE} WHERE office_id = $1`, [office]);
  assert.equal(left.rows[0].n, 0, `the ${office} rows are gone`);
  const trig = await owner.query("SELECT tgenabled FROM pg_trigger WHERE tgname = 'hyg_note_templates_write_once'");
  assert.equal(trig.rows[0].tgenabled, 'O', 'the trigger is back on');
}

/** Wait until `client`'s backend is blocked on a lock, or fail. */
async function waitUntilBlocked(owner, client, what) {
  for (let i = 0; i < 50; i += 1) {
    const r = await owner.query("SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'", [client.processID]);
    if (r.rows.length > 0) return;
    await new Promise((res) => setTimeout(res, 50));
  }
  assert.fail(what);
}

// ── PART R2: TE-2's base-version guard, committed ───────────────────────────

async function partR2(databaseUrl, owner) {
  const one = new Client({ connectionString: databaseUrl });
  const two = new Client({ connectionString: databaseUrl });
  await one.connect();
  await two.connect();
  try {
    // Both editors loaded CareIN's template: baseVersion null.
    await one.query('BEGIN');
    const first = await store.save(one, { office: BASE_OFFICE, visitType: VT, lines: customLines(), actor: 'one@fixture.invalid', baseVersion: null });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.version, 1);
    // Connection 2 cannot see the uncommitted row, so its pre-check passes and
    // its guarded INSERT waits on the UNIQUE index for version 1.
    const racing = store.save(two, { office: BASE_OFFICE, visitType: VT, lines: customLines(), actor: 'two@fixture.invalid', baseVersion: null });
    await waitUntilBlocked(owner, two, 'connection 2 waited on the UNIQUE index');
    await one.query('COMMIT');
    const second = await racing;
    assert.equal(second.ok, false, JSON.stringify(second));
    assert.equal(second.code, 'NOTE_TEMPLATE_CHANGED');
    assert.equal(second.currentVersion, 1);
    const rows = await owner.query(`SELECT version, created_by FROM ${TABLE} WHERE office_id = $1 ORDER BY version`, [BASE_OFFICE]);
    assert.deepEqual(rows.rows.map((r) => [r.version, r.created_by]), [[1, 'one@fixture.invalid']]);
    console.log('  ok  two committed guarded saves from one base: the second is refused NOTE_TEMPLATE_CHANGED, one row');

    // The statement alone, the store's pre-check bypassed: the HAVING decides.
    const params = (base) => [BASE_OFFICE, VT, 'save', JSON.stringify(customLines()), null, null, 'raw@fixture.invalid', base];
    for (const stale of [null, 2]) {
      const r = await owner.query(store.STATEMENTS.INSERT_NEXT_IF_BASE, params(stale));
      assert.equal(r.rows.length, 0, `a stale base (${stale}) inserts no row`);
    }
    const landed = await owner.query(store.STATEMENTS.INSERT_NEXT_IF_BASE, params(1));
    assert.deepEqual(landed.rows.map((r) => Number(r.version)), [2], 'the current base inserts the next version');
    // A reset makes the effective version NULL again: null is then current, 2 is stale.
    const reset = await store.reset(owner, { office: BASE_OFFICE, visitType: VT, actor: 'raw@fixture.invalid' });
    assert.equal(reset.ok, true, JSON.stringify(reset));
    assert.equal((await owner.query(store.STATEMENTS.INSERT_NEXT_IF_BASE, params(2))).rows.length, 0, 'after a reset, 2 is stale');
    assert.equal((await owner.query(store.STATEMENTS.INSERT_NEXT_IF_BASE, params(null))).rows.length, 1, 'after a reset, null is current');
    console.log('  ok  INSERT_NEXT_IF_BASE alone: stale bases insert nothing; the current one (null after a reset) inserts');
  } finally {
    await one.query('ROLLBACK').catch(() => {});
    await one.end();
    await two.end();
    await removeCommitted(owner, BASE_OFFICE);
  }
  return true;
}

// ── PART B: down / up ───────────────────────────────────────────────────────

function runner() {
  const mod = require('node-pg-migrate');
  return typeof mod === 'function' ? mod : mod.default;
}

async function migrate(databaseUrl, direction, count) {
  await runner()({
    databaseUrl,
    dir: path.join(__dirname, '..', 'migrations-tenant'),
    migrationsTable: 'pgmigrations',
    direction,
    ...(count ? { count } : {}),
    singleTransaction: true,
    log: () => {},
  });
}

async function newest(client) {
  const r = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
  return r.rows[0] ? r.rows[0].name : null;
}

async function tableExists(client, table) {
  return (await client.query('SELECT to_regclass($1) AS t', [`public.${table}`])).rows[0].t !== null;
}

/** @returns {Promise<false | { m: boolean, c: boolean, l: boolean, s: boolean, h: boolean, r: boolean, f: boolean, b: boolean }>} */
async function partB(client, databaseUrl) {
  const top = await newest(client);
  if (top !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${top}, not ${SELF}`);
    return false;
  }
  for (const t of [TABLE, EDITORS]) {
    if ((await client.query(`SELECT 1 FROM ${t} LIMIT 1`)).rows.length > 0) {
      console.log(`  SKIP down/up: ${t} holds rows (down() refuses by design)`);
      return false;
    }
  }
  let nested = { m: false, c: false, l: false, s: false, h: false, r: false, f: false, b: false };
  try {
    await migrate(databaseUrl, 'down', 1);
    assert.equal(await tableExists(client, TABLE), false, 'down() drops the templates table');
    assert.equal(await tableExists(client, EDITORS), false, 'down() drops the editors table');
    const fn = await client.query("SELECT 1 FROM pg_proc WHERE proname = 'hyg_note_templates_write_once'");
    assert.equal(fn.rows.length, 0, 'down() drops the trigger function');
    console.log('  ok  down(): both tables, the trigger and its function are gone');

    assert.equal(await newest(client), checkoutMessages.SELF, `with ${SELF} down, ${checkoutMessages.SELF} is the newest`);
    console.log(`  nested, hyg checkout messages part B (${checkoutMessages.SELF} down → up, with EL-2d → HN-1b → page findings → HN-1 → requested items → secure page F → B inside):`);
    const m = await checkoutMessages.partB(client, databaseUrl);
    // HM-1's part B reports its own nested parts as { c, l, s, h, r, f, b }.
    nested = {
      m: Boolean(m),
      c: Boolean(m && m.c),
      l: Boolean(m && m.l),
      s: Boolean(m && m.s),
      h: Boolean(m && m.h),
      r: Boolean(m && m.r),
      f: Boolean(m && m.f),
      b: Boolean(m && m.b),
    };
    assert.equal(await newest(client), checkoutMessages.SELF, `the nested parts left ${checkoutMessages.SELF} applied and newest`);
  } catch (err) {
    await migrate(databaseUrl, 'up').catch(() => {});
    throw err;
  }
  await migrate(databaseUrl, 'up', 1);
  assert.equal(await tableExists(client, TABLE), true);
  assert.equal(await tableExists(client, EDITORS), true);
  for (const name of [...Object.keys(migration.CHECKS), ...Object.keys(migration.EDITOR_CHECKS)]) {
    assert.ok(await checkDef(client, name), `${name} back`);
  }
  console.log('  ok  up() again: both tables, their CHECKs, the UNIQUE index, the trigger and the grants are back');
  return nested;
}

async function main() {
  const tenantUrl = process.env.MIGRATE_TENANT_DB_URL;
  if (!tenantUrl) {
    console.error('MIGRATE_TENANT_DB_URL is required');
    process.exit(2);
  }
  const tenant = new Client({ connectionString: tenantUrl });
  await tenant.connect();
  try {
    console.log('Tenant, part A (one transaction, rolled back):');
    const a = await partA(tenant);
    console.log('Tenant, part R (the version race, two connections, committed then removed):');
    const r = await partR(tenantUrl, tenant);
    console.log('Tenant, part R2 (TE-2 base-version guard, two connections, committed then removed):');
    const r2 = await partR2(tenantUrl, tenant);
    console.log(`Tenant, part B (${SELF} down → up):`);
    const b = await partB(tenant, tenantUrl);
    const word = (ran) => (ran ? 'verified' : 'SKIPPED');
    console.log(
      `hyg note templates verification passed: ${a.length} checks; race ${word(r)}; base-version guard ${word(r2)}; tenant down/up ${word(b)}` +
        `; nested hyg checkout messages (1796600000000) ${word(b && b.m)}` +
        `; nested tc nurture send claim (1796500000000) ${word(b && b.c)}` +
        `; nested hyg note line placement (1796400000000) ${word(b && b.l)}` +
        `; nested page findings (1796300000000) ${word(b && b.s)}; nested hyg note lines (1796200000000) ${word(b && b.h)}` +
        `; nested requested items (1796100000000) ${word(b && b.r)}; nested secure page part F (1795900000000) ${word(b && b.f)}` +
        `; nested part B (1795800000000) ${word(b && b.b)}`
    );
  } finally {
    await tenant.end();
  }
}

// A LATER migration's verifier nests this part inside its own down/up.
module.exports = { SELF, partB };

if (require.main === module) {
  main().catch((err) => {
    console.error('hyg note templates verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
