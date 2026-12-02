'use strict';

/**
 * EL-2d — the scheduled nurture sender, proven against REAL Postgres.
 *
 * The unit suite's FakeTenantDb runs the sender's SQL, but it cannot prove a
 * CHECK, a timestamptz round trip, a parameter's inferred type or a real
 * down(). This does, for tenant migration 1796500000000_tc_messages_send_claim
 * and control migration 1790000000000_tc_nurture_send_control.
 *
 * TENANT, PART A — one transaction, rolled back. The REAL sender pass
 *   (services/tcNurtureSender/sender.runForOffice) and the REAL
 *   messaging.sendMessage run against the migrated schema; only the email
 *   adapter is a fake that records what it was handed (nothing reaches ACS):
 *     - the due-row selection, the day-ceiling count, the cap read, the
 *       enrollment / case reads — parsed and answered by the real schema;
 *     - the claim `approved_by = $5 AND approved_at = $6`, with the approval
 *       READ BACK from Postgres as a Date, matches the row exactly once and
 *       stamps send_claimed_at; the sent row passes every CHECK;
 *     - an approval stored with MICROSECONDS (no app path writes one) cannot
 *       be matched by a millisecond Date: the claim matches nothing and the
 *       email is NOT sent — it fails closed;
 *     - tc_messages_send_claim_check refuses a claim time on a draft or a
 *       scheduled row;
 *     - "send again" / "it went out" (messaging.resolveStuckNurtureEmail) run
 *       their real UPDATEs — one parameter per column, so Postgres types each;
 *     - the app role (carein_app) can write send_claimed_at (the table grant
 *       covers the new column).
 *
 * TENANT, PART B — this migration's REAL down() and up(), via node-pg-migrate.
 *   RUNS ONLY when it is the newest applied one. NESTED, the #370–#376 way:
 *   while it is DOWN, 1796400000000 is the newest again, so the HN-1b
 *   verifier's part B runs inside — which nests SP-1b's page findings, HN-1,
 *   requested items, and the secure page parts F and B — so none of them
 *   SKIPs now that EL-2d is the newest. Each reports ran / skipped below.
 *
 * CONTROL, PART C — one transaction, rolled back: office_setting accepts the
 *   new key as a boolean, refuses a misspelling and a non-boolean.
 * CONTROL, PART D — down()'s guard RAISES while an office has the switch ON
 *   (rolled back); then the REAL down() and up() when 1790000000000 is the
 *   newest control migration, with SP-1a's control part D (1789900000000)
 *   NESTED while it is down, so it does not SKIP either.
 *
 * NO OPEN DENTAL, NO EMAIL LEAVES. Every value is a synthetic literal; PatNum
 * 12827 is the roland test fixture.
 *
 * Usage (CI runs it after both migrations, beside the other verifiers):
 *   MIGRATE_TENANT_DB_URL=postgres://... CONTROL_DB_URL=postgres://... \
 *     node scripts/tc-nurture-send-verify-queries.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

// The unsubscribe link sendMessage builds needs a public base and the tenant
// slug (config/acsEmail.js); synthetic values, nothing is served from them.
process.env.TC_EMAIL_PUBLIC_BASE_URL = process.env.TC_EMAIL_PUBLIC_BASE_URL || 'https://verify.invalid';
process.env.TC_EMAIL_TENANT_SLUG = process.env.TC_EMAIL_TENANT_SLUG || 'carein';

const contract = require('../tc/contract.gen.cjs');
const tenantDb = require('../platform/tenantDb');
const publicLinkIndex = require('../platform/publicLinkIndex');
const messaging = require('../services/messaging');
const adapters = require('../services/messaging/adapters');
const library = require('../services/tcEmailLibrary');
const sender = require('../services/tcNurtureSender/sender');
const migration = require('../migrations-tenant/1796500000000_tc_messages_send_claim');
const controlMigration = require('../migrations/1790000000000_tc_nurture_send_control');
// The tenant migration directly below this one (HN-1b, 1796400000000). Its
// part B (which nests SP-1b's page findings, HN-1, requested items and the
// secure page F and B) runs NESTED inside this one's.
const placement = require('./hyg-note-line-placement-verify-queries');
// SP-1a's control part D (1789900000000) runs NESTED inside this one's part D.
const securePage = require('./referral-secure-page-verify-queries');

const SELF = '1796500000000_tc_messages_send_claim';
const CONTROL_SELF = '1790000000000_tc_nurture_send_control';
const ACTOR = contract.NURTURE_SENDER_ACTOR;
const APPROVER = 'verify-approver@fixture.invalid';
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const TZ = 'America/Chicago';
const STEPS = library.sequenceFor('reactivation', 'crown');
/** Tuesday 2026-12-01 10:00 CST: inside the send window. */
const NOW = new Date('2026-12-01T16:00:00.000Z');

const PG_CHECK_VIOLATION = '23514';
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

async function checkDef(client, name) {
  const r = await client.query('SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = $1', [name]);
  return r.rows[0] ? r.rows[0].def : null;
}

async function roleExists(client) {
  return (await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [APP_ROLE])).rows.length > 0;
}

/** A library campaign: one roland case, its enrollment, one approved email due now. */
async function seedCampaign(client, { approvedAt = '2026-11-21T16:00:00.000Z', email = 'verify.stedi@fixture.invalid' } = {}) {
  const caseId = randomUUID();
  const enrollmentId = randomUUID();
  const messageId = randomUUID();
  await client.query(
    `INSERT INTO tc_cases (case_id, office_id, patient_name, email, category, status, urgency, od_patient_id, assigned_tc)
     VALUES ($1, 'roland', 'Test 2, Stedi', $2, 'single_tooth', 'presented', 'medium', 12827, 'Test Coordinator')`,
    [caseId, email]
  );
  await client.query(
    `INSERT INTO tc_nurture_enrollments (enrollment_id, case_id, office_id, track_key, intensity_at_enroll, status,
       next_touch_index, next_touch_due_at, created_by, library_procedure_id, library_variant)
     VALUES ($1, $2, 'roland', 'reactivation', $3, 'active', $4, NULL, 'verify@fixture.invalid', 'crown', 'A')`,
    [enrollmentId, caseId, contract.NurtureIntensity.options[0], STEPS.length]
  );
  await client.query(
    `INSERT INTO tc_messages (message_id, office_id, case_id, direction, channel, to_address, body, subject, template_id,
       status, created_by, email_preheader, scheduled_for, approved_by, approved_at, enrollment_id, touch_key)
     VALUES ($1, 'roland', $2, 'outbound', 'email', $3, 'Hi Stedi, a synthetic verify note.', 'A synthetic subject', $4,
       'scheduled', 'verify@fixture.invalid', 'Synthetic', $5, $6, $7::timestamptz, $8, $9)`,
    [
      messageId,
      caseId,
      email,
      contract.libraryTemplateId('crown', STEPS[0].stage, 'A'),
      '2026-12-01T15:00:00.000Z',
      APPROVER,
      approvedAt,
      enrollmentId,
      STEPS[0].stage,
    ]
  );
  return { caseId, enrollmentId, messageId };
}

async function messageRow(client, messageId) {
  const r = await client.query(
    'SELECT status, sent_by, approved_by, approved_at, send_claimed_at, sent_at FROM tc_messages WHERE message_id = $1',
    [messageId]
  );
  return r.rows[0];
}

/**
 * Point the sender and the messaging layer at THIS transaction, and the email
 * adapter at a recorder. The handle has no connect(), so every
 * BEGIN/COMMIT-wrapping helper runs its statements inline in our transaction.
 */
function wire(client) {
  /** @type {{ beforeClaim: null | (() => Promise<void>), claims: number[] }} */
  const probe = { beforeClaim: null, claims: [] };
  const handle = {
    // (fix round 1) The claim (`UPDATE tc_messages SET status = 'sending'`)
    // can be preceded by a probe action — a pause committed at that instant —
    // and how many rows each claim took is recorded.
    query: async (sql, params) => {
      const isClaim = /^\s*UPDATE tc_messages SET status = 'sending'/.test(sql);
      if (isClaim && probe.beforeClaim) {
        const act = probe.beforeClaim;
        probe.beforeClaim = null;
        await act();
      }
      const res = await client.query(sql, params);
      if (isClaim) probe.claims.push(res.rows.length);
      return res;
    },
  };
  const sent = [];
  const saved = { withTenantDb: tenantDb.withTenantDb };
  tenantDb.withTenantDb = async (_req, fn) => fn(handle);
  publicLinkIndex.setBackendForTests(
    publicLinkIndex.createMemoryBackend({
      tenants: (id) => (id === TENANT_ID ? { tenant_id: TENANT_ID, slug: 'carein', status: 'active' } : null),
      modules: () => ['tc'],
    })
  );
  adapters.setAdapterForTests('email', {
    enabled: () => true,
    enabledFor: () => true,
    unavailableReason: () => null,
    async send(message) {
      sent.push({ messageId: message.messageId, subject: message.subject, to: message.toAddress, unsubscribe: Boolean(message.unsubscribeUrl) });
      return { provider: 'verify', providerMessageId: `verify-${message.messageId}`, status: 'sent', fromAddress: 'from@fixture.invalid' };
    },
  });
  messaging.setClockForTests(() => NOW);
  return {
    sent,
    probe,
    restore() {
      tenantDb.withTenantDb = saved.withTenantDb;
      publicLinkIndex.resetBackendForTests();
      adapters.resetAdapters();
      messaging.resetClock();
    },
  };
}

const TENANT_ID = randomUUID();
const TENANT = { tenant_id: TENANT_ID, slug: 'carein' };

async function partA(client) {
  const results = [];
  const step = async (name, fn) => {
    await fn();
    results.push(name);
    console.log(`  ok  ${name}`);
  };
  const w = wire(client);
  await client.query('BEGIN');
  try {
    await step('send_claimed_at is a nullable timestamptz; the claim CHECK and the sending index exist', async () => {
      const c = await client.query(
        "SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name = 'tc_messages' AND column_name = 'send_claimed_at'"
      );
      assert.deepEqual(c.rows[0], { data_type: 'timestamp with time zone', is_nullable: 'YES' });
      const def = await checkDef(client, migration.CLAIM_CHECK);
      assert.ok(def && /send_claimed_at IS NULL/.test(def) && /draft/.test(def) && /scheduled/.test(def), def);
      const ix = await client.query("SELECT indexdef FROM pg_indexes WHERE indexname = $1", [migration.SENDING_INDEX]);
      assert.match(ix.rows[0].indexdef, /WHERE \(status = 'sending'::text\)/);
    });

    const a = await seedCampaign(client);
    await step('the REAL pass sends a due approved email once: every statement parsed by the real schema', async () => {
      const out = await sender.runForOffice({ tenant: TENANT, office: 'roland', now: NOW, tz: TZ });
      assert.equal(out.sent, 1, JSON.stringify(out));
      assert.deepEqual(w.sent.map((s) => s.messageId), [a.messageId]);
      assert.equal(w.sent[0].subject, 'A synthetic subject');
      assert.equal(w.sent[0].unsubscribe, true);
      const row = await messageRow(client, a.messageId);
      assert.equal(row.status, 'sent');
      assert.equal(row.sent_by, ACTOR);
      assert.equal(row.approved_by, APPROVER);
      assert.ok(row.send_claimed_at instanceof Date);
      const audits = await client.query(
        // One transaction: every row shares its ts, so compare the set.
        'SELECT resource_type, user_id, source_ref FROM audit_log WHERE resource_id = $1 ORDER BY resource_type',
        [a.messageId]
      );
      assert.deepEqual(
        audits.rows.map((x) => x.resource_type),
        ['tc_message.auto_sent', 'tc_message.send_attempt', 'tc_message.sent']
      );
      for (const x of audits.rows) assert.equal(x.user_id, ACTOR);
      assert.equal(audits.rows[0].source_ref, `approved_by:${APPROVER}|approved_at:2026-11-21T16:00:00.000Z`);
      // A second pass: the day-ceiling count sees this claim, nothing else is due.
      const again = await sender.runForOffice({ tenant: TENANT, office: 'roland', now: NOW, tz: TZ });
      assert.equal(again.sent, 0);
      assert.equal(w.sent.length, 1);
    });

    await step('an approval stored with microseconds cannot be matched: the claim matches nothing, NOTHING is sent', async () => {
      const b = await seedCampaign(client, { approvedAt: '2026-11-21 16:00:00.123456+00', email: 'verify.micro@fixture.invalid' });
      const out = await sender.runForOffice({ tenant: TENANT, office: 'roland', now: NOW, tz: TZ });
      assert.equal(out.sent, 0, JSON.stringify(out));
      assert.equal(out.lostClaim, 1);
      assert.equal((await messageRow(client, b.messageId)).status, 'scheduled');
      assert.equal(w.sent.length, 1);
    });

    // (fix round 1) The claim requires an ACTIVE campaign in the same
    // statement (the correlated EXISTS), parsed and answered by real Postgres.
    await step('the approved-path claim takes NO row while the campaign is paused, and ONE when it is active', async () => {
      const p = await seedCampaign(client, { email: 'verify.paused@fixture.invalid' });
      // Earlier steps left one approval that can never match (microseconds):
      // take it out of the way so this pass sees only the new row.
      await client.query("UPDATE tc_messages SET status = 'skipped', skip_reason = 'manual' WHERE status = 'scheduled' AND message_id <> $1", [p.messageId]);
      // The pause lands AFTER the pass re-read the enrollment as active, at the
      // instant of the claim: only the claim's own EXISTS can refuse it.
      w.probe.claims.length = 0;
      w.probe.beforeClaim = async () => {
        await client.query("UPDATE tc_nurture_enrollments SET status = 'paused' WHERE enrollment_id = $1", [p.enrollmentId]);
      };
      const before = w.sent.length;
      const held = await sender.runForOffice({ tenant: TENANT, office: 'roland', now: NOW, tz: TZ });
      assert.deepEqual(w.probe.claims, [0], 'paused: the claim took no row');
      assert.equal(held.sent, 0, JSON.stringify(held));
      assert.equal(held.paused, 1);
      const row = await messageRow(client, p.messageId);
      assert.equal(row.status, 'scheduled');
      assert.equal(row.approved_by, APPROVER);
      assert.equal(row.send_claimed_at, null);
      assert.equal(w.sent.length, before, 'nothing reached the adapter');
      await client.query("UPDATE tc_nurture_enrollments SET status = 'active' WHERE enrollment_id = $1", [p.enrollmentId]);
      const sent = await sender.runForOffice({ tenant: TENANT, office: 'roland', now: NOW, tz: TZ });
      assert.deepEqual(w.probe.claims, [0, 1], 'active: the claim took exactly one row');
      assert.equal(sent.sent, 1, JSON.stringify(sent));
      assert.equal((await messageRow(client, p.messageId)).status, 'sent');
      assert.equal(w.sent.length, before + 1);
    });

    await step('tc_messages_send_claim_check: no claim time on a draft or a scheduled row', async () => {
      const c = await seedCampaign(client, { email: 'verify.check@fixture.invalid' });
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query('UPDATE tc_messages SET send_claimed_at = now() WHERE message_id = $1', [c.messageId])
      );
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query("UPDATE tc_messages SET status = 'draft', approved_by = NULL, approved_at = NULL, send_claimed_at = now() WHERE message_id = $1", [c.messageId])
      );
      await client.query("UPDATE tc_messages SET status = 'sending', send_claimed_at = now() WHERE message_id = $1", [c.messageId]);
    });

    await step('"send again" and "it went out" run their real UPDATEs (one typed parameter per column)', async () => {
      const req = { tenant: { id: TENANT_ID, slug: 'carein' }, user: { email: 'verify@fixture.invalid' }, originalUrl: '/verify' };
      const d = await seedCampaign(client, { email: 'verify.stuck1@fixture.invalid' });
      const e = await seedCampaign(client, { email: 'verify.stuck2@fixture.invalid' });
      for (const id of [d.messageId, e.messageId]) {
        await client.query(
          "UPDATE tc_messages SET status = 'sending', sent_by = $2, send_claimed_at = $3 WHERE message_id = $1",
          [id, ACTOR, new Date(NOW.getTime() - 60 * 60 * 1000)]
        );
      }
      const again = await messaging.resolveStuckNurtureEmail(req, 'roland', d.messageId, 'send_again');
      assert.equal(again.status, 'draft');
      const rowD = await messageRow(client, d.messageId);
      assert.equal(rowD.approved_by, null);
      assert.equal(rowD.send_claimed_at, null);
      const marked = await messaging.resolveStuckNurtureEmail(req, 'roland', e.messageId, 'mark_sent');
      assert.equal(marked.status, 'sent');
      const a2 = await client.query("SELECT prior_state FROM audit_log WHERE resource_id = $1 AND resource_type = 'tc_message.review_marked_sent'", [
        e.messageId,
      ]);
      assert.equal(a2.rows[0].prior_state, 'sending');
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: writes send_claimed_at (the table grant covers the new column)`, async () => {
        const f = await seedCampaign(client, { email: 'verify.role@fixture.invalid' });
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        const r = await client.query(
          "UPDATE tc_messages SET status = 'sending', send_claimed_at = now() WHERE message_id = $1 AND status = 'scheduled' RETURNING send_claimed_at",
          [f.messageId]
        );
        assert.equal(r.rows.length, 1);
        await client.query('ROLLBACK TO SAVEPOINT as_app');
      });
    } else {
      console.log(`  SKIP app-role grant: role ${APP_ROLE} absent`);
    }
  } finally {
    await client.query('ROLLBACK');
    w.restore();
  }
  return results;
}

// ── migrations: down / up ───────────────────────────────────────────────────

function runner() {
  const mod = require('node-pg-migrate');
  return typeof mod === 'function' ? mod : mod.default;
}

async function migrate(databaseUrl, dir, direction, count) {
  await runner()({
    databaseUrl,
    dir: path.join(__dirname, '..', dir),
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

async function hasColumn(client) {
  const r = await client.query(
    "SELECT 1 FROM information_schema.columns WHERE table_name = 'tc_messages' AND column_name = 'send_claimed_at'"
  );
  return r.rows.length > 0;
}

/** @returns {Promise<false | { s: boolean, h: boolean, r: boolean, f: boolean, b: boolean }>} */
async function partB(client, databaseUrl) {
  const top = await newest(client);
  if (top !== SELF) {
    console.log(`  SKIP down/up: the newest applied migration is ${top}, not ${SELF}`);
    return false;
  }
  let nested = { l: false, s: false, h: false, r: false, f: false, b: false };
  try {
    await migrate(databaseUrl, 'migrations-tenant', 'down', 1);
    assert.equal(await hasColumn(client), false, 'down() drops the column');
    assert.equal(await checkDef(client, migration.CLAIM_CHECK), null);
    console.log('  ok  down(): send_claimed_at, its CHECK and its index are gone');

    assert.equal(await newest(client), placement.SELF, `with ${SELF} down, ${placement.SELF} is the newest`);
    console.log(`  nested, hyg note line placement part B (${placement.SELF} down → up, with page findings → HN-1 → requested items → secure page F → B inside):`);
    const l = await placement.partB(client, databaseUrl);
    // HN-1b's part B reports its own nested parts as { p, h, r, f, b }.
    nested = { l: Boolean(l), s: Boolean(l && l.p), h: Boolean(l && l.h), r: Boolean(l && l.r), f: Boolean(l && l.f), b: Boolean(l && l.b) };
    assert.equal(await newest(client), placement.SELF, `the nested parts left ${placement.SELF} applied and newest`);
  } catch (err) {
    await migrate(databaseUrl, 'migrations-tenant', 'up').catch(() => {});
    throw err;
  }
  await migrate(databaseUrl, 'migrations-tenant', 'up', 1);
  assert.equal(await hasColumn(client), true);
  assert.ok(await checkDef(client, migration.CLAIM_CHECK));
  console.log('  ok  up() again: the column, the CHECK and the index are back');
  return nested;
}

async function partC(client) {
  const results = [];
  await client.query('BEGIN');
  try {
    const tenantId = randomUUID();
    await client.query(`INSERT INTO tenant (tenant_id, slug, display_name, status) VALUES ($1, $2, $3, 'active')`, [
      tenantId,
      `el2d-verify-${tenantId.slice(0, 8)}`,
      'EL-2d verify (synthetic)',
    ]);
    await client.query('INSERT INTO office (tenant_id, office_key, display_name) VALUES ($1, $2, $3)', [tenantId, 'main', 'Main (synthetic)']);
    const setting = (key, value) =>
      client.query('INSERT INTO office_setting (tenant_id, office_key, setting_key, value, updated_by) VALUES ($1, $2, $3, $4::jsonb, $5)', [
        tenantId,
        'main',
        key,
        value,
        'verify@fixture.invalid',
      ]);
    await setting(controlMigration.SETTING_KEY, 'false');
    await mustRefuse(client, PG_CHECK_VIOLATION, () => setting('tc_nurture_send_enable', 'true'));
    await mustRefuse(client, PG_CHECK_VIOLATION, () =>
      client.query("UPDATE office_setting SET value = '\"on\"'::jsonb WHERE tenant_id = $1 AND setting_key = $2", [
        tenantId,
        controlMigration.SETTING_KEY,
      ])
    );
    await client.query("UPDATE office_setting SET value = 'true'::jsonb WHERE tenant_id = $1 AND setting_key = $2", [
      tenantId,
      controlMigration.SETTING_KEY,
    ]);
    results.push('office_setting: tc_nurture_send_enabled is a key and a boolean; a misspelling and a string are refused');
    console.log(`  ok  ${results[results.length - 1]}`);
    // down()'s guard, exactly as the migration writes it, refuses while an office is ON.
    await mustRefuse(client, PG_RAISE, () => client.query(controlMigration.DOWN_GUARD));
    results.push("down()'s guard RAISES while an office has scheduled sending ON");
    console.log(`  ok  ${results[results.length - 1]}`);
  } finally {
    await client.query('ROLLBACK');
  }
  return results;
}

/** @returns {Promise<false | { d: boolean }>} */
async function partD(client, databaseUrl) {
  if ((await newest(client)) !== CONTROL_SELF) {
    console.log(`  SKIP down/up: the newest applied control migration is not ${CONTROL_SELF}`);
    return false;
  }
  const on = await client.query(
    "SELECT count(*)::int AS n FROM office_setting WHERE setting_key = $1 AND value = 'true'::jsonb",
    [controlMigration.SETTING_KEY]
  );
  if (on.rows[0].n > 0) {
    console.log('  SKIP down/up: an office has scheduled sending ON; down() refuses by design');
    return false;
  }
  let d = false;
  try {
    await migrate(databaseUrl, 'migrations', 'down', 1);
    assert.doesNotMatch(await checkDef(client, 'office_setting_key_vocabulary'), /tc_nurture_send_enabled/);
    console.log("  ok  control down(): 1789900000000's eleven keys are back");
    assert.equal(await newest(client), securePage.CONTROL_SELF, `with ${CONTROL_SELF} down, ${securePage.CONTROL_SELF} is the newest`);
    console.log(`  nested, referral secure page control part D (${securePage.CONTROL_SELF} down → up):`);
    d = Boolean(await securePage.partD(client, databaseUrl));
  } catch (err) {
    await migrate(databaseUrl, 'migrations', 'up').catch(() => {});
    throw err;
  }
  await migrate(databaseUrl, 'migrations', 'up', 1);
  assert.match(await checkDef(client, 'office_setting_key_vocabulary'), /tc_nurture_send_enabled/);
  console.log('  ok  control up() again: tc_nurture_send_enabled is back in the vocabulary');
  return { d };
}

async function main() {
  const tenantUrl = process.env.MIGRATE_TENANT_DB_URL;
  const controlUrl = process.env.CONTROL_DB_URL;
  if (!tenantUrl || !controlUrl) {
    console.error('MIGRATE_TENANT_DB_URL and CONTROL_DB_URL are required');
    process.exit(2);
  }
  const tenant = new Client({ connectionString: tenantUrl });
  const control = new Client({ connectionString: controlUrl });
  await tenant.connect();
  await control.connect();
  try {
    console.log('Tenant, part A (one transaction, rolled back):');
    const a = await partA(tenant);
    console.log(`Tenant, part B (${SELF} down → up):`);
    const b = await partB(tenant, tenantUrl);
    console.log('Control, part C (one transaction, rolled back):');
    const c = await partC(control);
    console.log(`Control, part D (${CONTROL_SELF} down → up):`);
    const d = await partD(control, controlUrl);
    const word = (ran) => (ran ? 'verified' : 'SKIPPED');
    console.log(
      `tc nurture send verification passed: ${a.length + c.length} checks; tenant down/up ${word(b)}` +
        `; nested hyg note line placement (1796400000000) ${word(b && b.l)}` +
        `; nested page findings (1796300000000) ${word(b && b.s)}; nested hyg note lines (1796200000000) ${word(b && b.h)}` +
        `; nested requested items (1796100000000) ${word(b && b.r)}; nested secure page part F (1795900000000) ${word(b && b.f)}` +
        `; nested part B (1795800000000) ${word(b && b.b)}; control down/up ${word(d)}` +
        `; nested secure page control part D (1789900000000) ${word(d && d.d)}`
    );
  } finally {
    await tenant.end();
    await control.end();
  }
}

// A LATER migration's verifier nests these parts inside its own down/up.
module.exports = { SELF, CONTROL_SELF, partB, partD };

if (require.main === module) {
  main().catch((err) => {
    console.error('tc nurture send verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
