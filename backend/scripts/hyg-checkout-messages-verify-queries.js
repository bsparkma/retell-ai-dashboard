'use strict';

/**
 * HM-1 — the private "Message to checkout", proven against REAL Postgres, for
 * tenant migration 1796600000000_hyg_checkout_messages.
 *
 * The unit suite's FakeTenantDb runs the store's SQL, but it cannot prove a
 * CHECK, a column grant, a trigger, an FK or a parameter's inferred type. This
 * does.
 *
 * PART A — one transaction, rolled back. The REAL store
 *   (services/hyg/checkoutMessageStore.js) against the migrated schema:
 *     - a visit opened by the real visitStore; insertMessage, listForVisits
 *       (visit_id = ANY($2) typed by Postgres), countsForCards and
 *       messagesForCard for a hygiene card (source key) and a schedule card
 *       (origin_apt_num → hyg_visit, apt_num = ANY($2)), authorNames against
 *       the real hyg_staff roster;
 *     - acknowledgeForVisits stamps ONLY the named ids that are on these
 *       visits, in this office, and unseen (message_id = ANY($5) typed by
 *       Postgres): an id from the other office, from nowhere, or a message
 *       not named is left alone; a second call with the same ids
 *       acknowledges nothing;
 *     - CHECKs: empty, blank and 1001-character bodies, a bad office, ack
 *       half-set (either way) — all refused; 1000 characters accepted;
 *     - the FK: a message for a visit that does not exist, or for a real
 *       visit under the OTHER office, is refused;
 *     - the trigger: re-acknowledging (another person or time) or clearing an
 *       acknowledgement is refused;
 *     - AS THE APP ROLE (carein_app): INSERT, SELECT and the ack UPDATE work;
 *       UPDATE of body, author_email, created_at, office_id, visit_id, apt_num
 *       and any DELETE are refused 42501;
 *     - DOWN_GUARD, run verbatim, RAISES while a row exists.
 *
 * PART B — this migration's REAL down() and up(), via node-pg-migrate. RUNS
 *   ONLY when it is the newest applied one. NESTED, the #370–#377 way: while
 *   it is DOWN, 1796500000000 (EL-2d) is the newest again, so EL-2d's part B
 *   runs inside — which nests HN-1b, SP-1b, HN-1, requested items and the
 *   secure page parts F and B — so none of them SKIPs now that HM-1 is the
 *   newest. Each reports verified / SKIPPED below.
 *
 * NO OPEN DENTAL. Every value is a synthetic literal; PatNum 12827 is the
 * roland test fixture, 7115 the valley one.
 *
 * Usage (CI runs it after both migrations, beside the other verifiers):
 *   MIGRATE_TENANT_DB_URL=postgres://... node scripts/hyg-checkout-messages-verify-queries.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const migration = require('../migrations-tenant/1796600000000_hyg_checkout_messages');
const store = require('../services/hyg/checkoutMessageStore');
const visitStore = require('../services/hyg/visitStore');
// The tenant migration directly below this one (EL-2d, 1796500000000). Its
// part B (which nests HN-1b → SP-1b → HN-1 → requested items → secure page F
// → B) runs NESTED inside this one's.
const sendClaim = require('./tc-nurture-send-verify-queries');

const SELF = '1796600000000_hyg_checkout_messages';
const TABLE = migration.TABLE;
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const ACTOR = 'verify.hygienist@fixture.invalid';
const CHECKOUT = 'verify.checkout@fixture.invalid';
const APT = 990066001; // synthetic appointment number
const AT = '2026-12-01T15:30:00.000Z';
const ACK_AT = '2026-12-01T16:00:00.000Z';

const PG_CHECK_VIOLATION = '23514';
const PG_FK_VIOLATION = '23503';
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

const rawInsert = (client, over = {}) => {
  const row = {
    message_id: randomUUID(),
    office_id: 'roland',
    visit_id: null,
    apt_num: APT,
    author_email: ACTOR,
    body: 'Synthetic heads-up',
    created_at: AT,
    acknowledged_at: null,
    acknowledged_by: null,
    ...over,
  };
  return client.query(
    `INSERT INTO ${TABLE} (message_id, office_id, visit_id, apt_num, author_email, body, created_at, acknowledged_at, acknowledged_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [row.message_id, row.office_id, row.visit_id, row.apt_num, row.author_email, row.body, row.created_at, row.acknowledged_at, row.acknowledged_by]
  );
};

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
    const visitId = (await visitStore.openVisit(client, { office: 'roland', aptNum: APT, patNum: 12827, visitDate: '2026-12-01', actor: ACTOR }))
      .visitId;
    const valleyVisitId = (
      await visitStore.openVisit(client, { office: 'valley', aptNum: APT, patNum: 7115, visitDate: '2026-12-01', actor: ACTOR })
    ).visitId;
    assert.ok(visitId && valleyVisitId);

    let first;
    await step('the real store: findVisit, insertMessage, listForVisits (visit_id = ANY typed by Postgres), newest first', async () => {
      const v = await store.findVisit(client, 'roland', APT);
      assert.deepEqual(v, { visitId: String(visitId), aptNum: APT });
      assert.equal(await store.findVisit(client, 'valley', APT).then((x) => x.visitId), String(valleyVisitId), 'same AptNum, the other office: its own visit');
      first = await store.insertMessage(client, { office: 'roland', visitId, aptNum: APT, authorEmail: ACTOR, body: 'Synthetic one', at: AT });
      await store.insertMessage(client, {
        office: 'roland',
        visitId,
        aptNum: APT,
        authorEmail: ACTOR,
        body: 'Synthetic two',
        at: '2026-12-01T15:31:00.000Z',
      });
      const rows = await store.listForVisits(client, 'roland', [visitId]);
      assert.deepEqual(rows.map((r) => r.body), ['Synthetic two', 'Synthetic one']);
      assert.deepEqual(await store.listForVisits(client, 'valley', [visitId]), [], 'the other office reads none of them');
    });

    await step('card → visit, both mappings: a hygiene source key and a schedule origin_apt_num (apt_num = ANY typed by Postgres)', async () => {
      const hygieneCard = { handoff_id: randomUUID(), source_key: `hyg-visit:${visitId}:checkout`, origin_apt_num: null };
      const scheduleCard = { handoff_id: randomUUID(), source_key: `schedule:${APT}`, origin_apt_num: APT };
      const manualCard = { handoff_id: randomUUID(), source_key: 'manual:12827:2026-12-01', origin_apt_num: null };
      const counts = await store.countsForCards(client, 'roland', [hygieneCard, scheduleCard, manualCard]);
      assert.deepEqual(counts, {
        [hygieneCard.handoff_id]: { unacknowledged: 2, total: 2 },
        [scheduleCard.handoff_id]: { unacknowledged: 2, total: 2 },
      });
      // Valley's schedule card for the SAME AptNum maps to valley's visit, which has none.
      assert.deepEqual(await store.countsForCards(client, 'valley', [{ ...scheduleCard, handoff_id: randomUUID() }]), {});
    });

    await step('author names from the real hyg_staff roster; the email when no roster row matches', async () => {
      await client.query(
        `INSERT INTO hyg_staff (office, full_name, sign_in_ids, active, created_by, updated_by)
         VALUES ('roland', 'Synthetic Hygienist', $1::jsonb, true, $2, $2)`,
        [JSON.stringify([ACTOR.toUpperCase()]), ACTOR]
      );
      const card = { handoff_id: randomUUID(), source_key: `hyg-visit:${visitId}:checkout`, origin_apt_num: null };
      const { messages } = await store.messagesForCard(client, 'roland', card);
      assert.deepEqual([...new Set(messages.map((m) => m.authorName))], ['Synthetic Hygienist']);
      const names = await store.authorNames(client, 'roland', ['nobody@fixture.invalid']);
      assert.equal(names.size, 0);
    });

    await step('acknowledgeForVisits: only the named ids on these visits in this office, unseen (message_id = ANY typed by Postgres); a second call acknowledges nothing', async () => {
      const valleyMsg = await store.insertMessage(client, {
        office: 'valley',
        visitId: valleyVisitId,
        aptNum: APT,
        authorEmail: ACTOR,
        body: 'Synthetic valley',
        at: AT,
      });
      const [two, one] = (await store.listForVisits(client, 'roland', [visitId])).map((r) => String(r.message_id));
      assert.equal(one, String(first));
      const ackAs = (office, visitIds, messageIds, actor = CHECKOUT, at = ACK_AT) =>
        store.acknowledgeForVisits(client, { office, visitIds, messageIds, actor, at });
      // The other office's id, an id from nowhere, or this office's id under the other office: nothing.
      assert.equal(await ackAs('roland', [visitId], [valleyMsg, randomUUID()]), 0);
      assert.equal(await ackAs('valley', [visitId], [one, two]), 0);
      assert.equal(await ackAs('valley', [valleyVisitId], [one, two]), 0);
      assert.equal(await ackAs('roland', [visitId], []), 0, 'no ids, no update');
      // One named: one stamped; the unnamed one stays unseen.
      assert.equal(await ackAs('roland', [visitId], [one]), 1);
      const mid = Object.fromEntries((await store.listForVisits(client, 'roland', [visitId])).map((r) => [String(r.message_id), r.acknowledged_at]));
      assert.ok(mid[one] !== null && mid[two] === null, 'the message nobody named stays unseen');
      // The same ids again: nothing. Mixed with foreign ids: only this card's unseen one.
      assert.equal(await ackAs('roland', [visitId], [one]), 0);
      assert.equal(await ackAs('roland', [visitId], [valleyMsg, two, one, randomUUID()]), 1);
      assert.equal(await ackAs('roland', [visitId], [one, two], 'someone.else@fixture.invalid', AT), 0);
      const valleyRow = (await store.listForVisits(client, 'valley', [valleyVisitId]))[0];
      assert.equal(valleyRow.acknowledged_at, null, "the other office's message is untouched");
      const rows = await store.listForVisits(client, 'roland', [visitId]);
      for (const r of rows) {
        assert.equal(r.acknowledged_by, CHECKOUT);
        assert.equal(new Date(r.acknowledged_at).toISOString(), ACK_AT);
      }
    });

    await step('CHECKs: empty, blank, 1001 characters, a bad office, ack half-set either way — refused; 1000 accepted', async () => {
      for (const name of Object.keys(migration.CHECKS)) assert.ok(await checkDef(client, name), `${name} present`);
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, body: '' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, body: '   ' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, body: 'x'.repeat(1001) }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, author_email: ' ' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, apt_num: 0 }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, office_id: 'Roland!' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, acknowledged_at: ACK_AT }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => rawInsert(client, { visit_id: visitId, acknowledged_by: CHECKOUT }));
      await rawInsert(client, { visit_id: visitId, body: 'y'.repeat(1000) });
    });

    await step('the FK: a visit that does not exist, or a real visit under the OTHER office, is refused', async () => {
      await mustRefuse(client, PG_FK_VIOLATION, () => rawInsert(client, { visit_id: randomUUID() }));
      await mustRefuse(client, PG_FK_VIOLATION, () => rawInsert(client, { visit_id: visitId, office_id: 'valley' }));
      await mustRefuse(client, PG_FK_VIOLATION, () => rawInsert(client, { visit_id: valleyVisitId, office_id: 'roland' }));
    });

    await step('the trigger: an acknowledgement is write-once — not re-stamped, not reassigned, not cleared', async () => {
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query(`UPDATE ${TABLE} SET acknowledged_at = $2 WHERE message_id = $1`, [first, AT])
      );
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query(`UPDATE ${TABLE} SET acknowledged_by = 'someone.else@fixture.invalid' WHERE message_id = $1`, [first])
      );
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query(`UPDATE ${TABLE} SET acknowledged_at = NULL, acknowledged_by = NULL WHERE message_id = $1`, [first])
      );
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: INSERT, SELECT and the ack UPDATE work; editing a message or DELETE is refused 42501`, async () => {
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        const id = await store.insertMessage(client, { office: 'roland', visitId, aptNum: APT, authorEmail: ACTOR, body: 'Synthetic as app', at: AT });
        assert.equal((await store.listForVisits(client, 'roland', [visitId])).some((r) => String(r.message_id) === id), true);
        const unseen = (await store.listForVisits(client, 'roland', [visitId])).filter((r) => r.acknowledged_at === null).map((r) => String(r.message_id));
        assert.equal(unseen.length, 2, 'this one and the 1000-character row the CHECK step accepted');
        assert.equal(await store.acknowledgeForVisits(client, { office: 'roland', visitIds: [visitId], messageIds: [id], actor: CHECKOUT, at: ACK_AT }), 1);
        assert.equal(await store.acknowledgeForVisits(client, { office: 'roland', visitIds: [visitId], messageIds: unseen, actor: CHECKOUT, at: ACK_AT }), 1);
        for (const [col, val] of [
          ['body', 'rewritten'],
          ['author_email', 'other@fixture.invalid'],
          ['created_at', ACK_AT],
          ['office_id', 'valley'],
          ['visit_id', valleyVisitId],
          ['apt_num', APT + 1],
        ]) {
          await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
            client.query(`UPDATE ${TABLE} SET ${col} = $2 WHERE message_id = $1`, [id, val])
          );
        }
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () => client.query(`DELETE FROM ${TABLE} WHERE message_id = $1`, [id]));
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () => client.query(`DELETE FROM ${TABLE}`));
        await client.query('ROLLBACK TO SAVEPOINT as_app');
      });
    } else {
      console.log(`  SKIP app-role grants: role ${APP_ROLE} absent`);
    }

    await step("down()'s guard, run verbatim, RAISES while a message exists", async () => {
      await mustRefuse(client, PG_RESTRICT_VIOLATION, () => client.query(migration.DOWN_GUARD));
    });
  } finally {
    await client.query('ROLLBACK');
  }
  return results;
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

async function tableExists(client) {
  return (await client.query('SELECT to_regclass($1) AS t', [`public.${TABLE}`])).rows[0].t !== null;
}

/** @returns {Promise<false | { c: boolean, l: boolean, s: boolean, h: boolean, r: boolean, f: boolean, b: boolean }>} */
async function partB(client, databaseUrl) {
  const top = await newest(client);
  if (top !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${top}, not ${SELF}`);
    return false;
  }
  if ((await client.query(`SELECT 1 FROM ${TABLE} LIMIT 1`)).rows.length > 0) {
    console.log(`  SKIP down/up: ${TABLE} holds rows (down() refuses by design)`);
    return false;
  }
  let nested = { c: false, l: false, s: false, h: false, r: false, f: false, b: false };
  try {
    await migrate(databaseUrl, 'down', 1);
    assert.equal(await tableExists(client), false, 'down() drops the table');
    const fn = await client.query("SELECT 1 FROM pg_proc WHERE proname = 'hyg_checkout_messages_ack_once'");
    assert.equal(fn.rows.length, 0, 'down() drops the trigger function');
    console.log('  ok  down(): the table, its trigger and its function are gone');

    assert.equal(await newest(client), sendClaim.SELF, `with ${SELF} down, ${sendClaim.SELF} is the newest`);
    console.log(`  nested, tc nurture send claim part B (${sendClaim.SELF} down → up, with HN-1b → page findings → HN-1 → requested items → secure page F → B inside):`);
    const c = await sendClaim.partB(client, databaseUrl);
    // EL-2d's part B reports its own nested parts as { l, s, h, r, f, b }.
    nested = {
      c: Boolean(c),
      l: Boolean(c && c.l),
      s: Boolean(c && c.s),
      h: Boolean(c && c.h),
      r: Boolean(c && c.r),
      f: Boolean(c && c.f),
      b: Boolean(c && c.b),
    };
    assert.equal(await newest(client), sendClaim.SELF, `the nested parts left ${sendClaim.SELF} applied and newest`);
  } catch (err) {
    await migrate(databaseUrl, 'up').catch(() => {});
    throw err;
  }
  await migrate(databaseUrl, 'up', 1);
  assert.equal(await tableExists(client), true);
  for (const name of Object.keys(migration.CHECKS)) assert.ok(await checkDef(client, name), `${name} back`);
  console.log('  ok  up() again: the table, its CHECKs, FK, trigger and grants are back');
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
    console.log(`Tenant, part B (${SELF} down → up):`);
    const b = await partB(tenant, tenantUrl);
    const word = (ran) => (ran ? 'verified' : 'SKIPPED');
    console.log(
      `hyg checkout messages verification passed: ${a.length} checks; tenant down/up ${word(b)}` +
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
    console.error('hyg checkout messages verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
