#!/usr/bin/env node
'use strict';

/**
 * CB-P1 — the patient plan page, proven against a REAL migrated Postgres.
 *
 * Not wired into CI by this slice (that is a workflow change, which a slice
 * may not make); run by hand against a throwaway database, as recorded in
 * docs/reports/feature-tc-plan-page.md:
 *
 *   PLAN_VERIFY_APP_URL=postgres://carein_app:…@host:port/carein_t_carein \
 *   PLAN_VERIFY_OWNER_URL=postgres://carein_owner@host:port/carein_t_carein \
 *   PLAN_VERIFY_CONTROL_URL=postgres://carein_owner@host:port/carein_control \
 *   node scripts/plan-page-verify-queries.js
 *
 * As the least-privilege app role (carein_app), through the REAL routers (the
 * coordinator's routes and the public page, over HTTP, with a fake ACS and a
 * fake media store): build a consult, send, open the page with the emailed
 * code, view it twice (the one-statement view counter), a photo, re-send
 * (supersede), revoke. Then the tables' own rules: every CHECK refuses its bad
 * value, the app role cannot DELETE a sent version or UPDATE its snapshot, a
 * case delete cascades. Then the control plane: the plan_page kind must
 * expire; the switch key is accepted. Every PHI-free fixture: roland 12827.
 *
 * Exits non-zero on the first failure. Writes only to the throwaway database.
 */

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const { api } = require('../routes/tc/tcTestUtils');
const u = require('../routes/tc/planPageTestUtils');

const APP_URL = process.env.PLAN_VERIFY_APP_URL;
const OWNER_URL = process.env.PLAN_VERIFY_OWNER_URL;
const CONTROL_URL = process.env.PLAN_VERIFY_CONTROL_URL;

async function mustRefuse(label, pool, sql, params, code) {
  try {
    await pool.query(sql, params);
  } catch (err) {
    assert.equal(err.code, code, `${label}: expected ${code}, got ${err.code} ${err.message}`);
    console.log(`  refused (${code}): ${label}`);
    return;
  }
  throw new Error(`${label}: was NOT refused`);
}

async function main() {
  if (!APP_URL || !OWNER_URL || !CONTROL_URL) throw new Error('set PLAN_VERIFY_APP_URL, PLAN_VERIFY_OWNER_URL, PLAN_VERIFY_CONTROL_URL');
  const appPool = new Pool({ connectionString: APP_URL });
  const ownerPool = new Pool({ connectionString: OWNER_URL });
  const control = new Pool({ connectionString: CONTROL_URL });
  const clock = { t: new Date() };
  const tenantRow = (await control.query("SELECT tenant_id FROM tenant WHERE slug = 'carein'")).rows[0];
  const tenantId = tenantRow ? String(tenantRow.tenant_id) : randomUUID();
  const app = await u.bootPlanApp({ pool: appPool, tenantId, now: () => new Date(clock.t.getTime()) });
  try {
    console.log('1. the flow, as carein_app, through the real routers');
    const { caseId, galleryId } = await u.readyCase(app.baseUrl);
    const sent = await u.ok(await u.sendPlan(app.baseUrl, caseId));
    assert.equal(sent.page.version, 1);
    const { path, token } = u.linkOf(app.acsCalls);
    const row = (await appPool.query('SELECT token_hash, jsonb_typeof(content) AS t, recipient_address, view_count FROM tc_plan_pages WHERE case_id = $1', [caseId])).rows[0];
    assert.equal(row.t, 'object');
    assert.notEqual(row.token_hash, token);
    const status = (await appPool.query('SELECT status FROM tc_cases WHERE case_id = $1', [caseId])).rows[0].status;
    assert.equal(status, 'presented');
    const cookie = await u.openWithCode(app, token);
    const v1 = await u.page(app.baseUrl, 'GET', path, { cookie });
    assert.equal(v1.status, 200);
    clock.t = new Date(clock.t.getTime() + 60 * 1000);
    await u.page(app.baseUrl, 'GET', path, { cookie });
    const views = (await appPool.query('SELECT view_count, first_viewed_at, last_viewed_at FROM tc_plan_pages WHERE case_id = $1', [caseId])).rows[0];
    assert.equal(views.view_count, 2);
    assert.ok(views.last_viewed_at > views.first_viewed_at, 'first kept, last moved');
    const img = await u.page(app.baseUrl, 'GET', `${u.PAGE}/p/img/${galleryId}/before?t=${encodeURIComponent(token)}`, { cookie });
    assert.equal(img.status, 200);
    console.log('  sent, opened with the code, viewed twice (count 2), a photo served');

    clock.t = new Date(clock.t.getTime() + 5 * 60 * 1000);
    const second = await u.ok(await u.sendPlan(app.baseUrl, caseId));
    assert.equal(second.page.version, 2);
    const old = await u.page(app.baseUrl, 'GET', path, { cookie });
    assert.match(old.text, /no longer active/);
    assert.equal((await appPool.query('SELECT count(*)::int AS n FROM tc_plan_page_sessions')).rows[0].n, 0, 'superseded sessions removed');
    await u.ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${second.page.pageId}/revoke?office=roland`, {}));
    const states = (await appPool.query('SELECT version, revoke_reason FROM tc_plan_pages WHERE case_id = $1 ORDER BY version', [caseId])).rows;
    assert.deepEqual(states.map((r) => r.revoke_reason), ['superseded', 'revoked']);
    console.log('  re-send superseded v1 and signed its browser out; revoke stopped v2');

    console.log('2. the tables refuse what they must, as carein_app');
    const page = (await appPool.query('SELECT page_id, office_id, case_id FROM tc_plan_pages WHERE case_id = $1 AND version = 2', [caseId])).rows[0];
    const insert = (over) => {
      const r = {
        page_id: randomUUID(),
        version: 9,
        token_hash: 'a'.repeat(64),
        unsub: 'b'.repeat(64),
        recipient: 'stedi.test2@example.test',
        sent_at: new Date().toISOString(),
        days: 30,
        ...over,
      };
      return [
        `INSERT INTO tc_plan_pages (page_id, office_id, case_id, version, token_hash, unsubscribe_token_hash, recipient_address, content, consult_version, sent_by, sent_at, expires_at, view_count)
         VALUES ($1, 'roland', $2, $3, $4, $5, $6, '{}'::jsonb, 1, 'tc@carein.ai', $7, $7::timestamptz + make_interval(days => $8), 0)`,
        [r.page_id, caseId, r.version, r.token_hash, r.unsub, r.recipient, r.sent_at, r.days],
      ];
    };
    await mustRefuse('expiry 6 days', appPool, ...insert({ days: 6 }), '23514');
    await mustRefuse('expiry 91 days', appPool, ...insert({ days: 91 }), '23514');
    await mustRefuse('an upper-case address', appPool, ...insert({ recipient: 'Stedi@Example.test' }), '23514');
    await mustRefuse('a token that is not a hash', appPool, ...insert({ token_hash: 'not-a-hash' }), '23514');
    await mustRefuse('a duplicate version', appPool, ...insert({ version: 1 }), '23505');
    await mustRefuse('a non-object snapshot', appPool,
      `INSERT INTO tc_plan_pages (page_id, office_id, case_id, version, token_hash, unsubscribe_token_hash, recipient_address, content, consult_version, sent_by, sent_at, expires_at)
       VALUES ($1, 'roland', $2, 10, $3, $4, 'a@b.test', '[]'::jsonb, 1, 'x', now(), now() + interval '30 days')`,
      [randomUUID(), caseId, 'c'.repeat(64), 'd'.repeat(64)], '23514');
    await mustRefuse('a revoke reason outside the list', appPool,
      "UPDATE tc_plan_pages SET revoke_reason = 'deleted' WHERE page_id = $1", [page.page_id], '23514');
    await mustRefuse('views without a first view', appPool,
      'UPDATE tc_plan_pages SET view_count = 5, first_viewed_at = NULL, last_viewed_at = NULL WHERE page_id = $1', [page.page_id], '23514');
    await mustRefuse('a trusted session', appPool,
      `INSERT INTO tc_plan_page_sessions (session_id, page_id, office_id, salt, secret_hash, trusted, created_at, expires_at)
       VALUES ($1, $2, 'roland', $3, $4, true, now(), now() + interval '1 hour')`,
      [randomUUID(), page.page_id, '0'.repeat(32), 'e'.repeat(64)], '23514');
    await mustRefuse('a 3-hour session', appPool,
      `INSERT INTO tc_plan_page_sessions (session_id, page_id, office_id, salt, secret_hash, trusted, created_at, expires_at)
       VALUES ($1, $2, 'roland', $3, $4, false, now(), now() + interval '3 hours')`,
      [randomUUID(), page.page_id, '0'.repeat(32), 'e'.repeat(64)], '23514');
    const tokenHash = (await appPool.query('SELECT token_hash FROM tc_plan_pages WHERE page_id = $1', [page.page_id])).rows[0].token_hash;
    await mustRefuse('an 11-minute code', appPool,
      `INSERT INTO tc_plan_page_codes (code_id, token_hash, office_id, salt, code_hash, created_at, expires_at, attempts)
       VALUES ($1, $2, 'roland', $3, $4, now(), now() + interval '11 minutes', 0)`,
      [randomUUID(), tokenHash, '0'.repeat(32), 'f'.repeat(64)], '23514');
    await mustRefuse('a sixth attempt', appPool,
      'UPDATE tc_plan_page_codes SET attempts = 6 WHERE token_hash = $1', [tokenHash], '23514').catch(async (e) => {
      // No code row for this version: prove it on a fresh one.
      if (!/NOT refused/.test(e.message)) throw e;
      const id = randomUUID();
      await appPool.query(
        `INSERT INTO tc_plan_page_codes (code_id, token_hash, office_id, salt, code_hash, created_at, expires_at, attempts)
         VALUES ($1, $2, 'roland', $3, $4, now(), now() + interval '5 minutes', 0)`,
        [id, tokenHash, '0'.repeat(32), 'f'.repeat(64)]
      );
      await mustRefuse('a sixth attempt', appPool, 'UPDATE tc_plan_page_codes SET attempts = 6 WHERE code_id = $1', [id], '23514');
    });
    await mustRefuse('app DELETE of a sent version', appPool, 'DELETE FROM tc_plan_pages WHERE page_id = $1', [page.page_id], '42501');
    await mustRefuse('app UPDATE of a snapshot', appPool, "UPDATE tc_plan_pages SET content = '{}'::jsonb WHERE page_id = $1", [page.page_id], '42501');
    await mustRefuse('app UPDATE of the recipient', appPool, "UPDATE tc_plan_pages SET recipient_address = 'x@y.test' WHERE page_id = $1", [page.page_id], '42501');
    await mustRefuse('a version for a case of another office', appPool,
      `INSERT INTO tc_plan_pages (page_id, office_id, case_id, version, token_hash, unsubscribe_token_hash, recipient_address, content, consult_version, sent_by, sent_at, expires_at)
       VALUES ($1, 'valley', $2, 1, $3, $4, 'a@b.test', '{}'::jsonb, 1, 'x', now(), now() + interval '30 days')`,
      [randomUUID(), caseId, '1'.repeat(64), '2'.repeat(64)], '23503');

    console.log('3. a case delete cascades (as the table owner, like the consult)');
    await ownerPool.query('DELETE FROM tc_cases WHERE office_id = $1 AND case_id = $2', ['roland', caseId]);
    const left = (await appPool.query('SELECT count(*)::int AS n FROM tc_plan_pages WHERE case_id = $1', [caseId])).rows[0].n;
    assert.equal(left, 0);
    console.log('  no version left for the deleted case');

    console.log('4. the control plane');
    const tenant = (await control.query("SELECT tenant_id FROM tenant WHERE slug = 'carein'")).rows[0];
    if (tenant) {
      await mustRefuse('a plan_page link with no expiry', control,
        "INSERT INTO public_link_index (token_hash, tenant_id, kind, expires_at) VALUES ($1, $2, 'plan_page', NULL)",
        ['9'.repeat(64), tenant.tenant_id], '23514');
      await mustRefuse('an unknown link kind', control,
        "INSERT INTO public_link_index (token_hash, tenant_id, kind, expires_at) VALUES ($1, $2, 'plan_pages', now())",
        ['8'.repeat(64), tenant.tenant_id], '23514');
      await mustRefuse('a switch holding a non-boolean', control,
        "INSERT INTO office_setting (tenant_id, office_key, setting_key, value, updated_by) VALUES ($1, 'roland', 'tc_plan_page_enabled', '\"yes\"'::jsonb, 'x')",
        [tenant.tenant_id], '23514');
      console.log('  plan_page must expire; the switch key holds only a boolean');
    } else {
      console.log('  (no carein tenant row in this control database; the CHECKs are proven by the migration test)');
    }
    console.log('ALL PLAN PAGE QUERIES VERIFIED');
  } finally {
    await app.close();
    await appPool.end();
    await ownerPool.end();
    await control.end();
  }
}

main().catch((err) => {
  console.error('PLAN PAGE VERIFY FAILED:', err && err.message ? err.message : err);
  process.exit(1);
});
