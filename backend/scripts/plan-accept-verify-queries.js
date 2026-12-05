#!/usr/bin/env node
'use strict';

/**
 * CB-A — "Accept this plan", proven against a REAL migrated Postgres.
 *
 * Not wired into CI by this slice (that is a workflow change, which a slice
 * may not make); run by hand against a throwaway database, as recorded in
 * docs/reports/feature-tc-plan-accept.md, with the same three URLs as
 * scripts/plan-page-verify-queries.js:
 *
 *   PLAN_VERIFY_APP_URL=postgres://carein_app:…@host:port/carein_t_carein \
 *   PLAN_VERIFY_OWNER_URL=postgres://carein_owner@host:port/carein_t_carein \
 *   PLAN_VERIFY_CONTROL_URL=postgres://carein_owner@host:port/carein_control \
 *   node scripts/plan-accept-verify-queries.js
 *
 * As the least-privilege app role (carein_app), through the REAL routers:
 * approve consent wording, send, open with the code, accept (the case to
 * Accepted, the follow-up, the row), accept again (idempotent), the alert
 * feed, a chart-note item, the printable record. Then the tables' own rules
 * (fix round 1: an accepted case or page cannot be deleted — RESTRICT):
 * every CHECK refuses its bad value, the app role cannot UPDATE or DELETE an
 * acceptance, a second acceptance of one version is refused by the unique key,
 * the down() guards raise. Fixtures only: roland 12827.
 *
 * Exits non-zero on the first failure. Writes only to the throwaway database.
 */

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');

const { api } = require('../routes/tc/tcTestUtils');
const u = require('../routes/tc/planPageTestUtils');
const tcPlanAccept = require('../config/tcPlanAccept');
const tenantMig = require('../migrations-tenant/1797100000000_tc_plan_accept');
const controlMig = require('../migrations/1790200000000_tc_plan_accept_control');

const APP_URL = process.env.PLAN_VERIFY_APP_URL;
const OWNER_URL = process.env.PLAN_VERIFY_OWNER_URL;
const CONTROL_URL = process.env.PLAN_VERIFY_CONTROL_URL;
const CONSENT = 'I understand this is an estimate and I am responsible for any amount my insurance does not pay.';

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
  process.env.TC_PLAN_ACCEPT_ENABLED_ROLAND = 'true';
  tcPlanAccept.resetCacheForTests();
  const app = await u.bootPlanApp({ pool: appPool, tenantId, now: () => new Date(clock.t.getTime()) });
  try {
    console.log('1. the flow, as carein_app, through the real routers');
    const P = '/api/tc/plan-accept/consent?office=roland';
    const saved = (await u.ok(await api(app.baseUrl, 'PUT', P, { text: CONSENT, baseVersion: 0 }))).consent;
    await u.ok(await api(app.baseUrl, 'POST', '/api/tc/plan-accept/consent/approve?office=roland', { version: saved.version, contentHash: saved.contentHash }));
    const { caseId } = await u.readyCase(app.baseUrl);
    await u.ok(await u.sendPlan(app.baseUrl, caseId));
    const { path, token } = u.linkOf(app.acsCalls);
    const cookie = await u.openWithCode(app, token);
    const view = await u.page(app.baseUrl, 'GET', path, { cookie });
    assert.match(view.text, /data-section="accept"/);
    const csrf = /name="csrf" value="([^"]+)"/.exec(view.text)[1];
    const consent = /name="consent" value="([0-9a-f]{64})"/.exec(view.text)[1];
    const form = { t: token, csrf, consent, agree: 'yes', name: 'Stedi Test Two', times: 'mornings', note: 'Afternoons are hard' };
    const accepted = await u.page(app.baseUrl, 'POST', `${u.PAGE}/p/accept`, { form, cookie });
    assert.equal(accepted.status, 303, accepted.text);
    const a = (await appPool.query('SELECT acceptance_id, page_id, preferred_times, case_moved, followup_id, typed_name FROM tc_plan_page_acceptances WHERE case_id = $1', [caseId])).rows;
    assert.equal(a.length, 1);
    assert.deepEqual(a[0].preferred_times, ['mornings']);
    assert.equal(a[0].case_moved, true);
    assert.equal((await appPool.query('SELECT status FROM tc_cases WHERE case_id = $1', [caseId])).rows[0].status, 'accepted');
    const f = (await appPool.query('SELECT status, channel, source, talking_point FROM tc_followups WHERE followup_id = $1', [a[0].followup_id])).rows[0];
    assert.deepEqual([f.status, f.channel, f.source], ['pending', 'phone_call', 'auto']);
    assert.match(f.talking_point, /^Schedule this patient/);
    const again = await u.page(app.baseUrl, 'POST', `${u.PAGE}/p/accept`, { form, cookie });
    assert.equal(again.status, 303);
    assert.equal((await appPool.query('SELECT count(*)::int AS n FROM tc_plan_page_acceptances WHERE case_id = $1', [caseId])).rows[0].n, 1);
    const thanks = await u.page(app.baseUrl, 'GET', path, { cookie });
    assert.match(thanks.text, /You accepted this treatment plan/);
    console.log('  accepted: one row, the case Accepted, the follow-up; a second accept is a no-op; the thank-you');

    const act = (await u.ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
    assert.deepEqual(act.events.map((e) => e.kind), ['viewed', 'accepted']);
    const item = await u.ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${a[0].page_id}/chart-item?office=roland`, { event: 'accepted' }));
    const item2 = await u.ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${a[0].page_id}/chart-item?office=roland`, { event: 'accepted' }));
    assert.equal(item.itemId, item2.itemId);
    const st = (await u.ok(await api(app.baseUrl, 'GET', `/api/tc/cases/${caseId}/plan-pages?office=roland`))).status;
    assert.equal(st.pages[0].acceptance.typedName, 'Stedi Test Two');
    assert.deepEqual(st.pages[0].chartItems.accepted, { itemId: item.itemId, onChart: false });
    const rec = await fetch(`${app.baseUrl}/api/tc/cases/${caseId}/plan-pages/${a[0].page_id}/record?office=roland`);
    assert.equal(rec.status, 200);
    assert.match(await rec.text(), /Accepted plan record/);
    console.log('  the alert feed, a chart-note item (found again on a second press), the status, the record');

    console.log('2. the tables refuse what they must, as carein_app');
    const acc = a[0];
    const base = {
      id: randomUUID(),
      page: acc.page_id,
      name: 'Stedi Test',
      times: '{mornings}',
      note: '',
      hash: 'a'.repeat(64),
      device: 'iPhone · Safari',
      status: 'presented',
    };
    const ins = (over) => {
      const r = { ...base, id: randomUUID(), ...over };
      return [
        `INSERT INTO tc_plan_page_acceptances (acceptance_id, office_id, case_id, page_id, version, typed_name, accepted_at, device_label, user_agent_hash, ip_hash, preferred_times, note, consent_text, consent_version, consent_hash, case_status_before, case_moved)
         VALUES ($1, 'roland', $2, $3, 1, $4, now(), $5, NULL, NULL, $6::text[], $7, 'wording', 1, $8, $9, false)`,
        [r.id, caseId, r.page, r.name, r.device, r.times, r.note, r.hash, r.status],
      ];
    };
    await mustRefuse('a second acceptance of one version', appPool, ...ins({}), '23505');
    // A fresh version to test the CHECKs against (otherwise the unique key answers first).
    clock.t = new Date(clock.t.getTime() + 60 * 1000);
    await u.ok(await u.sendPlan(app.baseUrl, caseId));
    const v2 = (await appPool.query('SELECT page_id FROM tc_plan_pages WHERE case_id = $1 AND version = 2', [caseId])).rows[0].page_id;
    await mustRefuse('a one-letter name', appPool, ...ins({ page: v2, name: 'S' }), '23514');
    await mustRefuse('an unknown preferred time', appPool, ...ins({ page: v2, times: '{weekends}' }), '23514');
    await mustRefuse('a 301-character note', appPool, ...ins({ page: v2, note: 'x'.repeat(301) }), '23514');
    await mustRefuse('a consent hash that is not a hash', appPool, ...ins({ page: v2, hash: 'nope' }), '23514');
    await mustRefuse('a case status that is not a slug', appPool, ...ins({ page: v2, status: 'Presented Now' }), '23514');
    await mustRefuse('a page that does not exist', appPool, ...ins({ page: randomUUID() }), '23503');
    await mustRefuse('UPDATE an acceptance', appPool, 'UPDATE tc_plan_page_acceptances SET typed_name = $1 WHERE acceptance_id = $2', ['X Y', acc.acceptance_id], '42501');
    await mustRefuse('DELETE an acceptance', appPool, 'DELETE FROM tc_plan_page_acceptances WHERE acceptance_id = $1', [acc.acceptance_id], '42501');
    await mustRefuse('DELETE consent wording', appPool, "DELETE FROM tc_plan_accept_consent WHERE office_id = 'roland'", [], '42501');
    await mustRefuse('an approval without a hash', appPool, "UPDATE tc_plan_accept_consent SET approved = true, approved_hash = NULL WHERE office_id = 'roland'", [], '23514');
    await mustRefuse('a chart item for another event', appPool,
      "INSERT INTO tc_plan_page_chart_items (office_id, page_id, event, event_id, created_by) VALUES ('roland', $1, 'viewed', $2, 'tc@carein.ai')",
      [acc.page_id, randomUUID()], '23514');
    await mustRefuse('DELETE a chart item', appPool, 'DELETE FROM tc_plan_page_chart_items WHERE page_id = $1', [acc.page_id], '42501');

    console.log('2b. (fix round 1, F1) an accepted case cannot be deleted');
    await mustRefuse('carein_app DELETE of the accepted case (RESTRICT)', appPool, 'DELETE FROM tc_cases WHERE office_id = $1 AND case_id = $2', ['roland', caseId], '23503');
    await mustRefuse('owner DELETE of the accepted case (RESTRICT holds for the owner too)', ownerPool, 'DELETE FROM tc_cases WHERE office_id = $1 AND case_id = $2', ['roland', caseId], '23503');
    await mustRefuse('owner DELETE of the accepted page (RESTRICT)', ownerPool, 'DELETE FROM tc_plan_pages WHERE page_id = $1', [acc.page_id], '23503');
    const del = await api(app.baseUrl, 'DELETE', `/api/tc/cases/${caseId}?office=roland`);
    assert.deepEqual([del.status, del.body.code], [409, 'CASE_HAS_ACCEPTED_PLAN']);
    // Against the FK itself: a case whose acceptance is inserted by the owner, so the route's pre-check is the only
    // thing that would differ — the real constraint answers with its own name, which the route maps.
    const fkName = (await ownerPool.query(
      "SELECT conname FROM pg_constraint WHERE conrelid = 'tc_plan_page_acceptances'::regclass AND contype = 'f' AND confdeltype = 'r' ORDER BY conname"
    )).rows.map((r) => r.conname);
    assert.deepEqual(fkName, ['tc_plan_page_acceptances_case_fk', 'tc_plan_page_acceptances_page_fk']);
    assert.equal((await appPool.query('SELECT count(*)::int AS n FROM tc_plan_page_acceptances WHERE case_id = $1', [caseId])).rows[0].n, 1);
    console.log('  the route answers 409 CASE_HAS_ACCEPTED_PLAN; both FKs are RESTRICT (confdeltype r); the acceptance and page remain');

    console.log('3. the down() guards');
    await mustRefuse('tenant down with an acceptance on file', ownerPool, tenantMig.DOWN_GUARD, [], '23001');
    await control.query(
      "INSERT INTO office_setting (tenant_id, office_key, setting_key, value, updated_by) VALUES ($1, 'roland', 'tc_plan_accept_enabled', 'true'::jsonb, 'verify') ON CONFLICT DO NOTHING",
      [tenantId]
    ).catch((err) => console.log(`  (could not seed a switch row: ${err.message})`));
    await mustRefuse('control down with the switch ON', control, controlMig.DOWN_GUARD, [], 'P0001');
    await control.query("DELETE FROM office_setting WHERE setting_key = 'tc_plan_accept_enabled'");
    console.log('OK');
  } finally {
    await app.close();
    await appPool.end();
    await ownerPool.end();
    await control.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
