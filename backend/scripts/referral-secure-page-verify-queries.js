#!/usr/bin/env node
'use strict';

/**
 * SP-1a — the secure referral page's two migrations and the statements that
 * use them, EXECUTED against a real migrated schema with synthetic data. The
 * unit suites' databases are fakes that accept any row, so they cannot prove a
 * CHECK, a foreign key, a cascade, a column grant or a real down().
 *
 * TENANT, PART A — one transaction, ALWAYS rolled back
 *   (routes/tc/referralPageStore.js, routes/tc/referralStore.js insertPageToken
 *    / deletePageTokens, services/messaging/index.js's code-unsubscribe lookup)
 *   - a send row with its write-once snapshot; the page token stored and read
 *     back; the snapshot read back by sentLetter; markFirstView true once,
 *     then false; lockToken; a page_viewed history row is accepted
 *   - codes: insert, list, a wrong try, the fifth kills it, use; the code
 *     unsubscribe lookup finds the office and address
 *   - sessions: insert, find, deleteSessionsFor by office + address
 *   - the CHECKs refuse: an uppercase recipient, a malformed hash, an office
 *     that is not a key, a 6th attempt, an 11-minute code, a code both used and
 *     killed, an untrusted session longer than 2 hours, a trusted one longer
 *     than 30 days, an unknown verb
 *   - the FKs: a token for a missing referral is refused; deleting the referral
 *     cascades its tokens and their codes; deletePageTokens drops both
 *   - as the app role: SELECT / INSERT / DELETE work; UPDATE of
 *     first_viewed_at, locked_until, attempts, killed_at and used_at works;
 *     UPDATE of any other column, and any UPDATE of a session, is REFUSED
 * TENANT, PART B — the REAL down() and up(), only when this migration is the
 *   newest applied one and no page_viewed row or page token exists: with a
 *   COMMITTED synthetic page_viewed row, down() REFUSES and changes nothing;
 *   with it removed, down() drops the tables and restores R6.10's verb CHECK;
 *   up() restores them. Seeded rows are removed at the end, pass or fail.
 * TENANT, PART E (fix round 1) — the wrong-try limit under REAL concurrency:
 *   one committed synthetic code, 20 claimTry calls on 20 separate
 *   connections at once → exactly 5 succeed (1..5), attempts ends at 5. The
 *   rows are removed at the end, pass or fail.
 * TENANT, PART A also (fix round 3, 1795900000000): a code row with a NULL
 *   unsubscribe hash is accepted (as the owner AND as the app role), two NULLs
 *   coexist under the UNIQUE, the CHECK names the NULL explicitly and still
 *   refuses a malformed hash, an old code row with a hash still resolves by
 *   it, and the app role still cannot UPDATE the hash.
 * TENANT, PART F (fix round 3) — 1795900000000's REAL down() and up(), only
 *   when it is the newest applied migration and no NULL-hash row exists: with
 *   a COMMITTED synthetic NULL-hash code row, down() REFUSES and changes
 *   nothing; without it, down() restores NOT NULL and the original CHECK;
 *   part B runs while it is down; up() makes the column nullable again.
 * TENANT, PART G (HN-1) — when 1796200000000_hyg_note_lines is the newest
 *   applied tenant migration and hyg_note_lines is EMPTY: its REAL down()
 *   (the table goes), then part F (and through it part B) runs against
 *   1795900000000 as the newest, then its REAL up() (the table is back). So a
 *   newer, unrelated migration cannot make F and B SKIP. A database that holds
 *   any office note line is never migrated down: G SKIPs, and says so.
 * CONTROL, PART C — one transaction, rolled back: office_setting accepts the
 *   new key (a boolean) and still refuses an unknown one; public_link_index
 *   accepts a referral_page row WITH an expiry, refuses one without, and stays
 *   append-only (UPDATE and DELETE refused by the trigger).
 * CONTROL, PART D — the REAL down() and up(), only when this migration is the
 *   newest control migration and no referral_page row or ON switch exists.
 *
 * NO OPEN DENTAL, NO EMAIL, NO BLOB STORAGE. Every value is a synthetic
 * literal; PatNum 12827 is the roland test fixture.
 *
 * Usage (CI runs it after migrate, beside the other verifiers):
 *   MIGRATE_TENANT_DB_URL=postgres://... CONTROL_DB_URL=postgres://... \
 *     node scripts/referral-secure-page-verify-queries.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { Client } = require('pg');

const store = require('../routes/tc/referralStore');
const pageStore = require('../routes/tc/referralPageStore');

const TENANT_SELF = '1795800000000_tc_referral_secure_page';
const CONTROL_SELF = '1789900000000_referral_secure_page_control';
/** (fix round 3) The transactional code email's migration: unsubscribe_token_hash nullable. */
const TENANT_FIX3 = '1795900000000_tc_referral_page_codes_transactional';
/**
 * (HN-1) The next tenant migration above FIX3: hyg_note_lines. While it is the
 * newest, part G takes it down so parts F and B still run, then brings it up.
 */
const TENANT_HN1 = '1796200000000_hyg_note_lines';
const ACTOR = 'verify@fixture.invalid';
const ADDRESS = 'referrals@verify-endo.example.test';
const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
const PAT = 12827; // roland test fixture
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const PG_CHECK_VIOLATION = '23514';
const PG_FK_VIOLATION = '23503';
const PG_INSUFFICIENT_PRIVILEGE = '42501';
const PG_RAISE = 'P0001';

const hex = (s) => createHash('sha256').update(String(s)).digest('hex');
const iso = (ms) => new Date(ms).toISOString();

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

/**
 * (RF-2) The same seed for the DOWN/UP parts (B and F), in raw SQL naming only
 * columns that exist by 1795800000000. A later tenant migration's verifier runs
 * those parts NESTED, with its own migration taken down — so they must not go
 * through the CURRENT store, whose column lists name that later migration's
 * columns (an additive column absent from the schema there). Same rows as
 * seedReferral; the DB defaults fill everything not named.
 */
async function seedReferralEraSafe(client, office) {
  const entryId = randomUUID();
  const referralId = randomUUID();
  await client.query(
    'INSERT INTO tc_referral_directory (entry_id, office_id, practice_name, specialty, email, active, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)',
    [entryId, office, 'Verify Endodontics (synthetic)', 'Endodontics', ADDRESS, true, ACTOR]
  );
  await client.query(
    `INSERT INTO tc_referrals (referral_id, office_id, od_patient_id, patient_name, tc_case_id, source_kind, source_ref, referring_provider,
       directory_entry_id, specialty, reason, teeth, urgency, narrative, status, status_changed_at, status_changed_by, created_by)
     VALUES ($1, $2, $3, $4, NULL, 'manual', '', '', $5, 'Endodontics', 'Synthetic verify referral', '[]'::jsonb, 'routine', '', 'draft', now(), $6, $6)`,
    [referralId, office, PAT, 'Test 2, Stedi', entryId, ACTOR]
  );
  return { entryId, referralId };
}

async function seedReferral(client, office) {
  const entry = await store.insertEntry(
    client,
    office,
    {
      practiceName: 'Verify Endodontics (synthetic)',
      specialistName: '',
      specialty: 'Endodontics',
      contactPerson: '',
      email: ADDRESS,
      phone: '',
      fax: '',
      notes: '',
      preferredFormatNotes: '',
      active: true,
    },
    ACTOR
  );
  const ref = await store.insertReferral(client, {
    office,
    odPatientId: PAT,
    patientName: 'Test 2, Stedi',
    tcCaseId: null,
    sourceKind: 'manual',
    sourceRef: '',
    input: {
      referringProvider: '',
      directoryEntryId: String(entry.entry_id),
      specialty: 'Endodontics',
      reason: 'Synthetic verify referral',
      teeth: [],
      urgency: 'routine',
      narrative: '',
    },
    at: new Date().toISOString(),
    actor: ACTOR,
  });
  return { entryId: String(entry.entry_id), referralId: String(ref.referral_id) };
}

// One instant per row (`t`): the CHECKs bound expires_at by created_at + 10 min / 2 h /
// 30 d EXACTLY, so two separate Date.now() calls 1 ms apart would be refused.
const codeRow = (tokenHash, over = {}, t = Date.now()) => ({
  codeId: randomUUID(),
  tokenHash,
  office: 'roland',
  recipient: ADDRESS,
  salt: 'a'.repeat(32),
  codeHash: hex(randomUUID()),
  unsubscribeHash: hex(randomUUID()),
  at: iso(t),
  expiresAt: iso(t + 10 * MIN),
  ...over,
});

const sessionRow = (over = {}, t = Date.now()) => ({
  sessionId: randomUUID(),
  office: 'roland',
  recipient: ADDRESS,
  salt: 'b'.repeat(32),
  secretHash: hex(randomUUID()),
  trusted: false,
  at: iso(t),
  expiresAt: iso(t + 2 * HOUR),
  ...over,
});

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
    const { referralId } = await seedReferral(client, 'roland');
    const at = iso(Date.now());
    const tokenHash = hex(`token-${randomUUID()}`);

    await step('a send row with its snapshot; the page token stored, read back, and the letter read back', async () => {
      await store.insertSendEvent(client, {
        office: 'roland', referralId, from: 'approved', to: 'sent', actor: ACTOR, at, note: 'synthetic', verb: 'send',
        acsMessageId: 'verify-op-1', recipientAddress: ADDRESS, unsubscribeTokenHash: hex(randomUUID()),
        letterSnapshot: { audience: 'specialist', subject: 'Referral', text: 'Patient: Stedi Test 2\n[Date of birth from Open Dental: in the letter as sent, not kept in this history]', withheld: ['date_of_birth'] },
      });
      await store.insertPageToken(client, { hash: tokenHash, office: 'roland', referralId, recipient: ADDRESS.toUpperCase(), at, expiresAt: iso(Date.now() + 60 * DAY) });
      const row = await pageStore.findToken(client, tokenHash);
      assert.equal(row.recipient_address, ADDRESS, 'stored lowercased');
      assert.equal(String(row.referral_id), referralId);
      assert.equal(row.first_viewed_at, null);
      const snap = await pageStore.sentLetter(client, 'roland', referralId);
      assert.match(snap.text, /not kept in this history/);
      assert.equal((await pageStore.attachments(client, 'roland', referralId)).length, 0);
    });

    await step('markFirstView: true once, then false; lockToken; a page_viewed row is accepted', async () => {
      assert.equal(await pageStore.markFirstView(client, { hash: tokenHash, at }), true);
      assert.equal(await pageStore.markFirstView(client, { hash: tokenHash, at }), false);
      await pageStore.lockToken(client, { hash: tokenHash, until: iso(Date.now() + HOUR) });
      assert.notEqual((await pageStore.findToken(client, tokenHash)).locked_until, null);
      await store.insertEvent(client, {
        office: 'roland', referralId, from: 'sent', to: 'sent', actor: 'system:specialist-page', at, note: 'viewed', verb: 'page_viewed',
      });
      assert.equal((await pageStore.scheduledRecord(client, 'roland', referralId)), null);
    });

    await step('codes: insert, list, wrong tries, the fifth kills, use; the code-unsubscribe lookup', async () => {
      const c1 = codeRow(tokenHash);
      await pageStore.insertCode(client, c1);
      const listed = await pageStore.listCodes(client, tokenHash);
      assert.equal(listed.length, 1);
      assert.equal(pageStore.liveCode(listed, new Date()).code_id, c1.codeId);
      for (let n = 1; n <= 5; n += 1) assert.equal(await pageStore.claimTry(client, { codeId: c1.codeId, at }), n);
      assert.equal(await pageStore.claimTry(client, { codeId: c1.codeId, at }), null, 'no sixth try');
      await pageStore.killCode(client, { codeId: c1.codeId, at });
      assert.notEqual((await pageStore.listCodes(client, tokenHash))[0].killed_at, null);
      const past = Date.now();
      const expired = codeRow(tokenHash, { at: iso(past - 11 * MIN), expiresAt: iso(past - MIN) });
      await pageStore.insertCode(client, expired);
      assert.equal(await pageStore.claimTry(client, { codeId: expired.codeId, at }), null, 'an expired code takes no try');
      assert.equal(await pageStore.useCode(client, { codeId: c1.codeId, at }), null, 'a killed code cannot be used');
      const c2 = codeRow(tokenHash);
      await pageStore.insertCode(client, c2);
      assert.ok(await pageStore.useCode(client, { codeId: c2.codeId, at }));
      assert.equal(await pageStore.useCode(client, { codeId: c2.codeId, at }), null, 'once');
      // services/messaging/index.js referralPageCodeEmailByToken, verbatim.
      const u = await client.query('SELECT code_id, office_id, recipient_address FROM tc_referral_page_codes WHERE unsubscribe_token_hash = $1', [c2.unsubscribeHash]);
      assert.deepEqual([u.rows[0].office_id, u.rows[0].recipient_address], ['roland', ADDRESS]);
    });

    await step('(fix round 3) a transactional code stores a NULL unsubscribe hash; an old code with a hash still resolves', async () => {
      const def = await client.query(
        "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'tc_referral_page_codes_unsubscribe_check'"
      );
      assert.match(def.rows[0].def, /unsubscribe_token_hash IS NULL/, 'the CHECK names the NULL on purpose');
      const nullable = await client.query(
        "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'tc_referral_page_codes' AND column_name = 'unsubscribe_token_hash'"
      );
      assert.equal(nullable.rows[0].is_nullable, 'YES');
      const fresh = codeRow(tokenHash, { unsubscribeHash: null });
      await pageStore.insertCode(client, fresh);
      const stored = await client.query('SELECT unsubscribe_token_hash FROM tc_referral_page_codes WHERE code_id = $1', [fresh.codeId]);
      assert.equal(stored.rows[0].unsubscribe_token_hash, null);
      // Two NULLs side by side: the UNIQUE treats them as distinct.
      await pageStore.insertCode(client, codeRow(tokenHash, { unsubscribeHash: null }));
      // An old (pre-fix) code email's link: its hash is on its row and resolves.
      const old = codeRow(tokenHash);
      await pageStore.insertCode(client, old);
      const found = await client.query('SELECT code_id, office_id, recipient_address FROM tc_referral_page_codes WHERE unsubscribe_token_hash = $1', [old.unsubscribeHash]);
      assert.deepEqual(found.rows.map((r) => [String(r.code_id), r.office_id, r.recipient_address]), [[old.codeId, 'roland', ADDRESS]]);
      // A present value is still held to the 64-hex shape.
      await mustRefuse(client, PG_CHECK_VIOLATION, () => pageStore.insertCode(client, codeRow(tokenHash, { unsubscribeHash: 'NOT-A-HASH' })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => pageStore.insertCode(client, codeRow(tokenHash, { unsubscribeHash: '' })));
    });

    await step('sessions: insert, find, deleteSessionsFor by office + address only', async () => {
      const s = sessionRow();
      await pageStore.insertSession(client, s);
      const trustedAt = Date.now();
      await pageStore.insertSession(client, sessionRow({ trusted: true, expiresAt: iso(trustedAt + 30 * DAY) }, trustedAt));
      await pageStore.insertSession(client, sessionRow({ office: 'valley' }));
      assert.equal((await pageStore.findSession(client, s.sessionId)).trusted, false);
      assert.equal(await pageStore.deleteSessionsFor(client, { office: 'roland', recipient: ADDRESS }), 2);
      assert.equal(await pageStore.findSession(client, s.sessionId), null);
      await client.query('DELETE FROM tc_referral_page_sessions WHERE office_id = $1 AND recipient_address = $2', ['valley', ADDRESS]);
    });

    await step('the CHECKs refuse every malformed row', async () => {
      const tok = (over) =>
        client.query(
          'INSERT INTO tc_referral_page_tokens (token_hash, office_id, referral_id, recipient_address, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
          [over.hash ?? hex(randomUUID()), over.office ?? 'roland', referralId, over.recipient ?? ADDRESS, at, over.expires ?? iso(Date.now() + DAY)]
        );
      await mustRefuse(client, PG_CHECK_VIOLATION, () => tok({ recipient: 'Referrals@Verify.example.test' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => tok({ recipient: 'no-at-sign' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => tok({ hash: 'NOT-A-HASH' }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => tok({ expires: iso(Date.now() - DAY) }));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => pageStore.insertCode(client, codeRow(tokenHash, { expiresAt: iso(Date.now() + 11 * MIN) })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => pageStore.insertCode(client, codeRow(tokenHash, { salt: 'short' })));
      const c = codeRow(tokenHash);
      await pageStore.insertCode(client, c);
      await mustRefuse(client, PG_CHECK_VIOLATION, () => client.query('UPDATE tc_referral_page_codes SET attempts = 6 WHERE code_id = $1', [c.codeId]));
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query('UPDATE tc_referral_page_codes SET killed_at = now(), used_at = now() WHERE code_id = $1', [c.codeId])
      );
      await mustRefuse(client, PG_CHECK_VIOLATION, () => pageStore.insertSession(client, sessionRow({ expiresAt: iso(Date.now() + 3 * HOUR) })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => pageStore.insertSession(client, sessionRow({ trusted: true, expiresAt: iso(Date.now() + 31 * DAY) })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () => pageStore.insertSession(client, sessionRow({ office: 'Roland Office' })));
      await mustRefuse(client, PG_CHECK_VIOLATION, () =>
        client.query(
          'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb) VALUES ($1, $2, $3, $4, $5, $6, now(), $7, $8)',
          [randomUUID(), 'roland', referralId, 'sent', 'sent', ACTOR, 'x', 'page_viewd']
        )
      );
    });

    await step('the FKs: a token for a missing referral is refused; deletePageTokens and a referral delete cascade the codes', async () => {
      await mustRefuse(client, PG_FK_VIOLATION, () =>
        store.insertPageToken(client, { hash: hex(randomUUID()), office: 'roland', referralId: randomUUID(), recipient: ADDRESS, at, expiresAt: iso(Date.now() + DAY) })
      );
      assert.ok((await pageStore.listCodes(client, tokenHash)).length >= 1);
      assert.equal(await store.deletePageTokens(client, 'roland', referralId), 1);
      assert.equal(await pageStore.findToken(client, tokenHash), null);
      assert.equal((await pageStore.listCodes(client, tokenHash)).length, 0);
      // A second referral: the referral row's own delete cascades.
      const second = await seedReferral(client, 'roland');
      const h2 = hex(`t2-${randomUUID()}`);
      await store.insertPageToken(client, { hash: h2, office: 'roland', referralId: second.referralId, recipient: ADDRESS, at, expiresAt: iso(Date.now() + DAY) });
      await pageStore.insertCode(client, codeRow(h2));
      await client.query('DELETE FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2', ['roland', second.referralId]);
      await client.query('DELETE FROM tc_referrals WHERE office_id = $1 AND referral_id = $2', ['roland', second.referralId]);
      assert.equal(await pageStore.findToken(client, h2), null);
      assert.equal((await pageStore.listCodes(client, h2)).length, 0);
    });

    if (await roleExists(client)) {
      await step(`${APP_ROLE}: SELECT / INSERT / DELETE and the named-column UPDATEs work; every other UPDATE is refused`, async () => {
        await client.query('SAVEPOINT as_app');
        await client.query(`SET LOCAL ROLE ${APP_ROLE}`);
        const h = hex(`app-${randomUUID()}`);
        await store.insertPageToken(client, { hash: h, office: 'roland', referralId, recipient: ADDRESS, at, expiresAt: iso(Date.now() + DAY) });
        await pageStore.markFirstView(client, { hash: h, at });
        await pageStore.lockToken(client, { hash: h, until: iso(Date.now() + HOUR) });
        const c = codeRow(h);
        await pageStore.insertCode(client, c);
        // (fix round 3) The transactional code row, as the app writes it now: NULL hash.
        const tx = codeRow(h, { unsubscribeHash: null });
        await pageStore.insertCode(client, tx);
        assert.equal((await client.query('SELECT unsubscribe_token_hash FROM tc_referral_page_codes WHERE code_id = $1', [tx.codeId])).rows[0].unsubscribe_token_hash, null);
        // Still write-once: the app role cannot set (or clear) a code's hash.
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query('UPDATE tc_referral_page_codes SET unsubscribe_token_hash = NULL WHERE code_id = $1', [c.codeId])
        );
        assert.equal(await pageStore.claimTry(client, { codeId: c.codeId, at }), 1);
        await pageStore.useCode(client, { codeId: c.codeId, at });
        const s = sessionRow();
        await pageStore.insertSession(client, s);
        await pageStore.findSession(client, s.sessionId);
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("UPDATE tc_referral_page_tokens SET recipient_address = 'x@evil.example.test' WHERE token_hash = $1", [h])
        );
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("UPDATE tc_referral_page_tokens SET expires_at = now() + interval '1 year' WHERE token_hash = $1", [h])
        );
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("UPDATE tc_referral_page_codes SET code_hash = $2 WHERE code_id = $1", [c.codeId, hex('x')])
        );
        await mustRefuse(client, PG_INSUFFICIENT_PRIVILEGE, () =>
          client.query("UPDATE tc_referral_page_sessions SET expires_at = now() + interval '1 year' WHERE session_id = $1", [s.sessionId])
        );
        await pageStore.deleteSession(client, s.sessionId);
        await store.deletePageTokens(client, 'roland', referralId);
        await client.query('ROLLBACK TO SAVEPOINT as_app');
      });
    } else {
      console.log(`  SKIP app-role grants: role ${APP_ROLE} absent`);
    }
  } finally {
    await client.query('ROLLBACK');
  }
  return results;
}

// ── PART B / D: real down() and up() ────────────────────────────────────────

function runner() {
  const mod = require('node-pg-migrate');
  return typeof mod === 'function' ? mod : mod.default;
}

async function migrate(databaseUrl, dir, direction) {
  await runner()({
    databaseUrl,
    dir: path.join(__dirname, '..', dir),
    migrationsTable: 'pgmigrations',
    direction,
    count: 1,
    singleTransaction: true,
    log: () => {},
  });
}

async function tableExists(client, name) {
  return (await client.query('SELECT to_regclass($1) IS NOT NULL AS ok', [`public.${name}`])).rows[0].ok;
}

async function newest(client) {
  const r = await client.query('SELECT name FROM pgmigrations ORDER BY run_on DESC, id DESC LIMIT 1');
  return r.rows[0] ? r.rows[0].name : null;
}

async function partB(client, databaseUrl) {
  if ((await newest(client)) !== TENANT_SELF) {
    console.log(`  SKIP down/up: the newest applied tenant migration is not ${TENANT_SELF}`);
    return false;
  }
  const busy = await client.query(
    "SELECT (SELECT count(*)::int FROM tc_referral_page_tokens) + (SELECT count(*)::int FROM tc_referral_events WHERE verb = 'page_viewed') AS n"
  );
  if (busy.rows[0].n > 0) {
    console.log('  SKIP down/up: this database already holds secure page rows; refusing to migrate it down');
    return false;
  }
  let seeded = null;
  try {
    seeded = await seedReferralEraSafe(client, 'roland');
    await store.insertEvent(client, {
      office: 'roland', referralId: seeded.referralId, from: 'sent', to: 'sent', actor: 'system:specialist-page', at: iso(Date.now()), note: 'viewed', verb: 'page_viewed',
    });
    await assert.rejects(migrate(databaseUrl, 'migrations-tenant', 'down'), /page_viewed history rows exist/);
    assert.equal(await tableExists(client, 'tc_referral_page_tokens'), true, 'a refused down() leaves everything');
    console.log('  ok  down() with a page_viewed row REFUSES and changes nothing');

    await client.query("DELETE FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2 AND verb = 'page_viewed'", ['roland', seeded.referralId]);
    await migrate(databaseUrl, 'migrations-tenant', 'down');
    for (const t of ['tc_referral_page_tokens', 'tc_referral_page_codes', 'tc_referral_page_sessions']) {
      assert.equal(await tableExists(client, t), false, `down() drops ${t}`);
    }
    await assert.rejects(
      client.query(
        'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb) VALUES ($1, $2, $3, $4, $5, $6, now(), $7, $8)',
        [randomUUID(), 'roland', seeded.referralId, 'sent', 'sent', ACTOR, 'x', 'page_viewed']
      ),
      (err) => err.code === PG_CHECK_VIOLATION
    );
    console.log("  ok  down() dropped the three tables and restored R6.10's verb CHECK");

    await migrate(databaseUrl, 'migrations-tenant', 'up');
    for (const t of ['tc_referral_page_tokens', 'tc_referral_page_codes', 'tc_referral_page_sessions']) {
      assert.equal(await tableExists(client, t), true, `up() restores ${t}`);
    }
    if (await roleExists(client)) {
      const g = await client.query(
        `SELECT table_name, privilege_type FROM information_schema.role_table_grants
          WHERE grantee = $1 AND table_name LIKE 'tc_referral_page_%' ORDER BY table_name, privilege_type`,
        [APP_ROLE]
      );
      assert.deepEqual(
        g.rows.map((r) => `${r.table_name}:${r.privilege_type}`),
        [
          'tc_referral_page_codes:DELETE', 'tc_referral_page_codes:INSERT', 'tc_referral_page_codes:SELECT',
          'tc_referral_page_sessions:DELETE', 'tc_referral_page_sessions:INSERT', 'tc_referral_page_sessions:SELECT',
          'tc_referral_page_tokens:DELETE', 'tc_referral_page_tokens:INSERT', 'tc_referral_page_tokens:SELECT',
        ],
        'no table-wide UPDATE'
      );
      const cols = await client.query(
        `SELECT table_name, column_name FROM information_schema.column_privileges
          WHERE grantee = $1 AND privilege_type = 'UPDATE' AND table_name LIKE 'tc_referral_page_%' ORDER BY table_name, column_name`,
        [APP_ROLE]
      );
      assert.deepEqual(cols.rows.map((r) => `${r.table_name}.${r.column_name}`), [
        'tc_referral_page_codes.attempts', 'tc_referral_page_codes.killed_at', 'tc_referral_page_codes.used_at',
        'tc_referral_page_tokens.first_viewed_at', 'tc_referral_page_tokens.locked_until',
      ]);
    }
    console.log('  ok  up() again restored the tables, their CHECKs and the grants');
    return true;
  } finally {
    if (seeded) {
      await client.query('DELETE FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2', ['roland', seeded.referralId]);
      await client.query('DELETE FROM tc_referrals WHERE office_id = $1 AND referral_id = $2', ['roland', seeded.referralId]);
      await client.query('DELETE FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2', ['roland', seeded.entryId]);
    }
  }
}

async function nullableAndCheck(client) {
  const col = await client.query(
    "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'tc_referral_page_codes' AND column_name = 'unsubscribe_token_hash'"
  );
  const def = await client.query(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'tc_referral_page_codes_unsubscribe_check'"
  );
  return { nullable: col.rows[0].is_nullable === 'YES', def: def.rows[0] ? def.rows[0].def : null };
}

/**
 * PART G (HN-1) — peel 1796200000000_hyg_note_lines off the top so the parts
 * below it still prove their own migrations, the nesting fix round 3 used for
 * part B. `inner` runs while HN-1 is down. Only when HN-1 is the newest applied
 * tenant migration and its table is empty — otherwise it SKIPs, changing
 * nothing, and `inner` runs as it would have without it.
 * @returns {Promise<boolean>} whether HN-1 was taken down and brought back
 */
async function partG(client, databaseUrl, inner) {
  if ((await newest(client)) !== TENANT_HN1) {
    console.log(`  SKIP: the newest applied tenant migration is not ${TENANT_HN1}; nothing to peel`);
    await inner();
    return false;
  }
  const busy = await client.query('SELECT count(*)::int AS n FROM hyg_note_lines');
  if (busy.rows[0].n > 0) {
    console.log('  SKIP: this database holds office note lines; refusing to migrate it down (parts F and B will SKIP too)');
    await inner();
    return false;
  }
  await migrate(databaseUrl, 'migrations-tenant', 'down');
  assert.equal(await tableExists(client, 'hyg_note_lines'), false, 'HN-1 down() removed its table');
  assert.equal(await newest(client), TENANT_FIX3, 'with HN-1 down, fix round 3 is the newest');
  console.log(`  ok  ${TENANT_HN1} down(): parts F and B run beneath it`);
  try {
    await inner();
  } finally {
    await migrate(databaseUrl, 'migrations-tenant', 'up');
  }
  assert.equal(await tableExists(client, 'hyg_note_lines'), true, 'HN-1 up() restored its table');
  assert.equal(await newest(client), TENANT_HN1);
  console.log(`  ok  ${TENANT_HN1} up() again: the schema is as it was found`);
  return true;
}

/**
 * PART F (fix round 3) — 1795900000000's REAL down() and up(), only when it is
 * the newest applied tenant migration and no NULL-hash code row exists:
 *   - with a COMMITTED synthetic NULL-hash code row, down() REFUSES and the
 *     column stays nullable;
 *   - with it removed, down() restores NOT NULL and the original CHECK;
 *   - `between` (part B, 1795800000000's own down/up) runs while this one is
 *     down, so part B keeps proving that migration rather than SKIPping;
 *   - up() makes the column nullable again with the explicit NULL CHECK.
 * Seeded rows are removed at the end, pass or fail.
 * @returns {Promise<boolean>} whether it ran
 */
async function partF(client, databaseUrl, between) {
  if ((await newest(client)) !== TENANT_FIX3) {
    console.log(`  SKIP down/up: the newest applied tenant migration is not ${TENANT_FIX3}`);
    return false;
  }
  const busy = await client.query('SELECT count(*)::int AS n FROM tc_referral_page_codes WHERE unsubscribe_token_hash IS NULL');
  if (busy.rows[0].n > 0) {
    console.log('  SKIP down/up: this database already holds transactional code rows; refusing to migrate it down');
    return false;
  }
  let seeded = null;
  const tokenHash = hex(`fix3-${randomUUID()}`);
  try {
    seeded = await seedReferralEraSafe(client, 'roland');
    await store.insertPageToken(client, { hash: tokenHash, office: 'roland', referralId: seeded.referralId, recipient: ADDRESS, at: iso(Date.now()), expiresAt: iso(Date.now() + DAY) });
    await pageStore.insertCode(client, codeRow(tokenHash, { unsubscribeHash: null }));
    await assert.rejects(migrate(databaseUrl, 'migrations-tenant', 'down'), /code rows without an unsubscribe hash exist/);
    assert.equal((await nullableAndCheck(client)).nullable, true, 'a refused down() leaves the column nullable');
    assert.equal(await newest(client), TENANT_FIX3);
    console.log('  ok  down() with a NULL-hash code row REFUSES and changes nothing');

    await client.query('DELETE FROM tc_referral_page_codes WHERE token_hash = $1', [tokenHash]);
    await client.query('DELETE FROM tc_referral_page_tokens WHERE token_hash = $1', [tokenHash]);
    await migrate(databaseUrl, 'migrations-tenant', 'down');
    const downState = await nullableAndCheck(client);
    assert.equal(downState.nullable, false, 'down() restores NOT NULL');
    assert.doesNotMatch(downState.def, /IS NULL/, 'down() restores the original CHECK');
    assert.match(downState.def, /\^\[0-9a-f\]\{64\}\$/);
    console.log('  ok  down() without one restored NOT NULL and the original CHECK');

    await between();

    await migrate(databaseUrl, 'migrations-tenant', 'up');
    const upState = await nullableAndCheck(client);
    assert.equal(upState.nullable, true, 'up() makes it nullable again');
    assert.match(upState.def, /unsubscribe_token_hash IS NULL/);
    assert.equal(await newest(client), TENANT_FIX3);
    console.log('  ok  up() again: nullable, with the explicit NULL CHECK');
    return true;
  } finally {
    await client.query('DELETE FROM tc_referral_page_codes WHERE token_hash = $1', [tokenHash]).catch(() => {});
    await client.query('DELETE FROM tc_referral_page_tokens WHERE token_hash = $1', [tokenHash]).catch(() => {});
    if (seeded) {
      await client.query('DELETE FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2', ['roland', seeded.referralId]);
      await client.query('DELETE FROM tc_referrals WHERE office_id = $1 AND referral_id = $2', ['roland', seeded.referralId]);
      await client.query('DELETE FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2', ['roland', seeded.entryId]);
    }
  }
}

async function partE(client, databaseUrl) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: databaseUrl, max: 20 });
  let seeded = null;
  const tokenHash = hex(`concurrency-${randomUUID()}`);
  try {
    seeded = await seedReferral(client, 'roland');
    const at = iso(Date.now());
    await store.insertPageToken(client, { hash: tokenHash, office: 'roland', referralId: seeded.referralId, recipient: ADDRESS, at, expiresAt: iso(Date.now() + DAY) });
    const c = codeRow(tokenHash);
    await pageStore.insertCode(client, c);
    // 20 connections, all held open, then 20 claims released together.
    const conns = await Promise.all(Array.from({ length: 20 }, () => pool.connect()));
    let results;
    try {
      results = await Promise.all(conns.map((conn) => pageStore.claimTry(conn, { codeId: c.codeId, at: iso(Date.now()) })));
    } finally {
      for (const conn of conns) conn.release();
    }
    const won = results.filter((r) => r != null).sort((a, b) => a - b);
    assert.deepEqual(won, [1, 2, 3, 4, 5], `claims: ${JSON.stringify(results)}`);
    const row = (await pageStore.listCodes(client, tokenHash))[0];
    assert.equal(Number(row.attempts), 5);
    console.log('  ok  20 parallel claimTry calls on one code on 20 connections: exactly 5 succeeded (1..5); attempts = 5');
    return 1;
  } finally {
    await client.query('DELETE FROM tc_referral_page_codes WHERE token_hash = $1', [tokenHash]);
    if (seeded) {
      await client.query('DELETE FROM tc_referral_page_tokens WHERE token_hash = $1', [tokenHash]);
      await client.query('DELETE FROM tc_referrals WHERE office_id = $1 AND referral_id = $2', ['roland', seeded.referralId]);
      await client.query('DELETE FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2', ['roland', seeded.entryId]);
    }
    await pool.end();
  }
}

async function partC(client) {
  const results = [];
  await client.query('BEGIN');
  try {
    const tenantId = randomUUID();
    await client.query(`INSERT INTO tenant (tenant_id, slug, display_name, status) VALUES ($1, $2, $3, 'active')`, [
      tenantId,
      `sp1a-verify-${tenantId.slice(0, 8)}`,
      'SP-1a verify (synthetic)',
    ]);
    await client.query('INSERT INTO office (tenant_id, office_key, display_name) VALUES ($1, $2, $3)', [tenantId, 'main', 'Main (synthetic)']);
    const setting = (key, value) =>
      client.query('INSERT INTO office_setting (tenant_id, office_key, setting_key, value, updated_by) VALUES ($1, $2, $3, $4::jsonb, $5)', [
        tenantId,
        'main',
        key,
        value,
        ACTOR,
      ]);
    await setting('tc_referral_secure_page_enabled', 'true');
    await mustRefuse(client, PG_CHECK_VIOLATION, () => setting('tc_referral_secure_page_enabld', 'true'));
    await mustRefuse(client, PG_CHECK_VIOLATION, () => client.query("UPDATE office_setting SET value = '\"yes\"'::jsonb WHERE tenant_id = $1 AND setting_key = 'tc_referral_secure_page_enabled'", [tenantId]));
    results.push('office_setting: the secure page switch is a key (a boolean); a misspelling is refused');
    console.log(`  ok  ${results[results.length - 1]}`);

    const link = (kind, expires) =>
      client.query('INSERT INTO public_link_index (token_hash, tenant_id, kind, expires_at) VALUES ($1, $2, $3, $4)', [hex(randomUUID()), tenantId, kind, expires]);
    await link('referral_page', iso(Date.now() + 61 * DAY));
    await mustRefuse(client, PG_CHECK_VIOLATION, () => link('referral_page', null));
    await mustRefuse(client, PG_CHECK_VIOLATION, () => link('referral_pages', iso(Date.now() + DAY)));
    await link('referral_link', iso(Date.now() + DAY));
    await link('unsubscribe', null);
    await mustRefuse(client, PG_RAISE, () => client.query("UPDATE public_link_index SET expires_at = now() WHERE tenant_id = $1 AND kind = 'referral_page'", [tenantId]));
    await mustRefuse(client, PG_RAISE, () => client.query("DELETE FROM public_link_index WHERE tenant_id = $1 AND kind = 'referral_page'", [tenantId]));
    results.push('public_link_index: referral_page needs an expiry; the old kinds unchanged; still append-only');
    console.log(`  ok  ${results[results.length - 1]}`);
  } finally {
    await client.query('ROLLBACK');
  }
  return results;
}

async function partD(client, databaseUrl) {
  if ((await newest(client)) !== CONTROL_SELF) {
    console.log(`  SKIP down/up: the newest applied control migration is not ${CONTROL_SELF}`);
    return false;
  }
  const busy = await client.query(
    "SELECT (SELECT count(*)::int FROM public_link_index WHERE kind = 'referral_page') + (SELECT count(*)::int FROM office_setting WHERE setting_key = 'tc_referral_secure_page_enabled' AND value = 'true'::jsonb) AS n"
  );
  if (busy.rows[0].n > 0) {
    console.log('  SKIP down/up: secure page links or an ON switch exist; refusing to migrate the control plane down');
    return false;
  }
  await migrate(databaseUrl, 'migrations', 'down');
  const old = await client.query(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'public_link_index_kind_check'"
  );
  assert.doesNotMatch(old.rows[0].def, /referral_page/);
  await migrate(databaseUrl, 'migrations', 'up');
  const now = await client.query(
    "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'office_setting_key_vocabulary'"
  );
  assert.match(now.rows[0].def, /tc_referral_secure_page_enabled/);
  console.log('  ok  control down() restored the MT-2a / MT-3 CHECKs; up() put the new words back');
  return true;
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
    // (fix round 3) Part F takes 1795900000000 down first, so part B runs
    // against 1795800000000 as the newest; without part F, part B runs alone.
    let b = false;
    const runB = async () => {
      console.log(`Tenant, part B (${TENANT_SELF} down → up):`);
      b = await partB(tenant, tenantUrl);
    };
    // (HN-1) Part G takes 1796200000000 down first, so part F (and through it
    // part B) runs against 1795900000000 as the newest.
    let f = false;
    const runF = async () => {
      console.log(`Tenant, part F (${TENANT_FIX3} down → up):`);
      f = await partF(tenant, tenantUrl, runB);
      if (!f) await runB();
    };
    console.log(`Tenant, part G (${TENANT_HN1} peeled off the top):`);
    const g = await partG(tenant, tenantUrl, runF);
    console.log('Tenant, part E (the wrong-try limit under real concurrency):');
    const e = await partE(tenant, tenantUrl);
    console.log('Control, part C (one transaction, rolled back):');
    const c = await partC(control);
    console.log(`Control, part D (${CONTROL_SELF} down → up):`);
    const d = await partD(control, controlUrl);
    console.log(
      `referral secure page verification passed: ${a.length + c.length + e} checks; tenant down/up ${b ? 'verified' : 'SKIPPED'}; fix-3 tenant down/up ${f ? 'verified' : 'SKIPPED'}; HN-1 peel ${g ? 'done' : 'not needed or SKIPPED'}; control down/up ${d ? 'verified' : 'SKIPPED'}`
    );
  } finally {
    await tenant.end();
    await control.end();
  }
}

// (RF-2) A LATER tenant migration's verifier nests parts F and B inside its
// own down/up, exactly as part F nests part B — so neither SKIPs just because
// a newer migration landed. Run directly, this script behaves as before.
module.exports = { TENANT_SELF, TENANT_FIX3, newest, partB, partF };

if (require.main === module) {
  main().catch((err) => {
    console.error('referral secure page verification FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
