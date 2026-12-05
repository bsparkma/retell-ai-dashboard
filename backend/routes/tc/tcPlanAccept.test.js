'use strict';

/**
 * CB-A — "Accept this plan" on the patient's treatment plan page, end to end
 * over HTTP through the ASSEMBLED routers (planPageTestUtils' harness: the
 * public page router, the /api/tc stack, a fake ACS, the in-memory link index).
 *
 *   B  byte-identity: with the accept switch OFF (or no approved consent) the
 *      verified page is exactly CB-P1's
 *   H  happy path: the section, the accept, the immutable row, the case moved
 *      to Accepted through the existing transition, nurture stopped, the
 *      "Schedule this patient" follow-up, the team's activity feed, audit rows
 *      written after the commit
 *   I  idempotent: a second accept answers "already accepted", nothing new
 *   R  refusals: revoked, expired, superseded, switch off, consent unapproved,
 *      no session, a wrong-version session, CSRF missing, a bad form, consent
 *      changed since the page opened
 *   T  terminal: an acceptance on a terminal case is recorded, the case is left
 *   A  no typed name or note in any audit row or log line
 *   V  the first verified view raises ONE activity event per version
 *   C  the chart-note item: a note_added event by the TC, once per (page,
 *      event), opened and written through the EXISTING Log-to-chart path with
 *      the case's office (a fake Open Dental client; review-then-send)
 *   P  the printable record
 *   K  the consent wording: draft placeholder unapprovable, version and hash checks
 *   Z  source pins: the accept files reach no Open Dental and no SELECT *
 *
 * Fixtures only: roland 12827 "Test 2, Stedi", valley 7115; @example.test.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');

const { api, auditRows } = require('./tcTestUtils');
const contract = require('../../tc/contract.gen.cjs');
const product = require('../../config/product');
const tcPlanAccept = require('../../config/tcPlanAccept');
const odOffices = require('../../config/odOffices');
const commlogTypes = require('../../services/commlogTypes');
const planAcceptRoute = require('./planAccept');
const { PAGE, bootPlanApp, ok, readyCase, sendPlan, linkOf, page, openWithCode } = require('./planPageTestUtils');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const TYPED_NAME = 'Stedi Test Two';
const NOTE = 'Tuesdays after three are easiest for me';
const CONSENT = 'I understand this is an estimate and I am responsible for any amount my insurance does not pay.';

function clockAt(iso) {
  const c = { t: new Date(iso) };
  c.now = () => new Date(c.t.getTime());
  c.advance = (ms) => {
    c.t = new Date(c.t.getTime() + ms);
  };
  return c;
}

/** Set an env var for one test (restored after). */
function withEnv(t, key, value) {
  const before = process.env[key];
  t.after(() => {
    if (before === undefined) delete process.env[key];
    else process.env[key] = before;
    tcPlanAccept.resetCacheForTests();
  });
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
  tcPlanAccept.resetCacheForTests();
}

async function boot(t, { accept = true, ...opts } = {}) {
  const clock = opts.clock || clockAt('2026-12-07T16:00:00.000Z');
  withEnv(t, 'TC_PLAN_ACCEPT_ENABLED_ROLAND', accept ? 'true' : undefined);
  withEnv(t, 'TC_PLAN_ACCEPT_ENABLED_VALLEY', undefined);
  const app = await bootPlanApp({ now: clock.now, ...opts });
  planAcceptRoute.setClockForTests(clock.now);
  t.after(async () => {
    planAcceptRoute.setClockForTests(null);
    await app.close();
  });
  return Object.assign(app, { clock });
}

/** Save and approve the office's consent wording, as the office manager would. */
async function approveConsent(app, office = 'roland', text = CONSENT) {
  const cur = (await ok(await api(app.baseUrl, 'GET', `/api/tc/plan-accept/consent?office=${office}`))).consent;
  const saved = (await ok(await api(app.baseUrl, 'PUT', `/api/tc/plan-accept/consent?office=${office}`, { text, baseVersion: cur.version }))).consent;
  return (await ok(await api(app.baseUrl, 'POST', `/api/tc/plan-accept/consent/approve?office=${office}`, { version: saved.version, contentHash: saved.contentHash })))
    .consent;
}

/** A sent plan, opened with a code: the token, the cookie and the case. */
async function opened(app, { status = 'pending_tc', n = 0 } = {}) {
  const { caseId } = await readyCase(app.baseUrl, { status });
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls, n);
  const cookie = await openWithCode(app, token, n);
  return { caseId, path, token, cookie };
}

const csrfOf = (html) => (/name="csrf" value="([^"]+)"/.exec(html) || [])[1];
const consentOf = (html) => (/name="consent" value="([0-9a-f]{64})"/.exec(html) || [])[1];

/** POST /p/accept with a complete, valid form (overridable). */
async function accept(app, { token, cookie, html }, over = {}) {
  const form = new URLSearchParams();
  const fields = { t: token, csrf: csrfOf(html), consent: consentOf(html), agree: 'yes', name: TYPED_NAME, note: NOTE, ...over };
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => form.append(k, x));
    else form.append(k, v);
  }
  if (!('times' in over)) {
    form.append('times', 'mornings');
    form.append('times', 'early_week');
  }
  const res = await fetch(app.baseUrl + `${PAGE}/p/accept`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) },
    body: form.toString(),
    redirect: 'manual',
  });
  return { status: res.status, headers: res.headers, text: await res.text() };
}

const acceptances = (db) => db.table('tc_plan_page_acceptances');
const caseRow = (db, caseId) => db.table('tc_cases').find((r) => r.case_id === caseId);
const auditsOf = (db, type) => auditRows(db).filter((a) => a.resource_type === type);

/** CB-P1's own sign-out form and footer — what the page's `after` slot was before CB-A. */
function cbp1After(token, csrf) {
  const esc = contract.planPageEscape;
  return (
    `<form method="post" action="${PAGE}/p/signout"><input type="hidden" name="t" value="${esc(token)}">` +
    `<input type="hidden" name="csrf" value="${esc(csrf)}">` +
    '<button type="submit" class="secondary">Sign out of this device</button></form>' +
    `<footer>Sent with <a href="${esc(product.productUrl())}" rel="noreferrer noopener">${esc(product.productName())}</a></footer>`
  );
}

function cbp1Bytes(app, token, csrf) {
  const row = app.db.table('tc_plan_pages').find((r) => r.revoked_at == null);
  const content = contract.TcPlanPageContent.parse(typeof row.content === 'string' ? JSON.parse(row.content) : row.content);
  const t = encodeURIComponent(token);
  return contract.renderPlanPageDocument(content, {
    imageSrc: (galleryId, side) => `${PAGE}/p/img/${galleryId}/${side}?t=${t}`,
    after: cbp1After(token, csrf),
  });
}

// ── B ───────────────────────────────────────────────────────────────────────

test('B: with the accept switch OFF the verified page is byte for byte CB-P1’s, even with approved consent', async (t) => {
  const app = await boot(t, { accept: false });
  await approveConsent(app);
  const o = await opened(app);
  const r = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /data-section="accept"|Accept this plan|\/p\/accept/);
  assert.equal(r.text, cbp1Bytes(app, o.token, csrfOf(r.text)));
  // A posted accept is refused and writes nothing.
  const a = await accept(app, { ...o, html: r.text }, { consent: 'a'.repeat(64) });
  assert.equal(a.status, 303);
  assert.equal(acceptances(app.db).length, 0);
  assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'accept_unavailable');
});

test('B: switch ON but no approved consent → still CB-P1’s bytes; the draft placeholder is never offered', async (t) => {
  const app = await boot(t);
  const o = await opened(app);
  const r = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.equal(r.text, cbp1Bytes(app, o.token, csrfOf(r.text)));
  assert.doesNotMatch(r.text, /DRAFT/);
  // Saved but not approved: still nothing.
  const cur = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/consent?office=roland'))).consent;
  assert.equal(cur.isPlaceholder, true);
  assert.equal(cur.approved, false);
  await ok(await api(app.baseUrl, 'PUT', '/api/tc/plan-accept/consent?office=roland', { text: CONSENT, baseVersion: 0 }));
  const r2 = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.equal(r2.text, cbp1Bytes(app, o.token, csrfOf(r2.text)));
  const a = await accept(app, { ...o, html: r2.text }, { consent: contract.planAcceptConsentHash(CONSENT) });
  assert.equal(a.status, 303);
  assert.equal(acceptances(app.db).length, 0, 'unapproved wording: nothing accepted');
  // Approved, then EDITED: the approval no longer covers it, so it is not offered.
  const approved = await approveConsent(app);
  await ok(await api(app.baseUrl, 'PUT', '/api/tc/plan-accept/consent?office=roland', { text: `${CONSENT} Edited.`, baseVersion: approved.version }));
  const r3 = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.equal(r3.text, cbp1Bytes(app, o.token, csrfOf(r3.text)));
});

// ── H ───────────────────────────────────────────────────────────────────────

test('H: accept — one immutable row, the case to Accepted via the transition, nurture stopped, a schedule follow-up, the alerts, audit after commit', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const o = await opened(app);
  assert.equal(caseRow(app.db, o.caseId).status, 'presented', 'the send moved it to Presented');
  // A running nurture enrollment on the case.
  const enrollmentId = randomUUID();
  app.db.table('tc_nurture_enrollments').push({
    enrollment_id: enrollmentId,
    case_id: o.caseId,
    office_id: 'roland',
    track_key: 'reactivation',
    intensity_at_enroll: 'standard',
    status: 'active',
    stop_reason: null,
    next_touch_index: 0,
    next_touch_due_at: null,
    last_touch_at: null,
    created_by: 'tc@carein.ai',
    created_at: new Date(),
    updated_at: new Date(),
  });

  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.match(view.text, /<section class="accept" data-section="accept" id="accept"><h2>Accept this plan<\/h2>/);
  assert.ok(view.text.includes(contract.planPageEscape(CONSENT)), 'the approved wording is shown');
  assert.match(view.text, /I accept this treatment plan and estimate/);
  assert.equal(consentOf(view.text), contract.planAcceptConsentHash(CONSENT));
  assert.ok(view.text.indexOf('data-section="accept"') > view.text.indexOf('data-section="valid"'), 'after the plan');
  assert.ok(view.text.indexOf('data-section="accept"') < view.text.indexOf('/p/signout'), 'before sign-out');

  const logStart = app.db.log.length;
  const r = await accept(app, { ...o, html: view.text });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), o.path);

  // The row.
  assert.equal(acceptances(app.db).length, 1);
  const a = acceptances(app.db)[0];
  const pageRow = app.db.table('tc_plan_pages')[0];
  assert.equal(a.page_id, pageRow.page_id);
  assert.equal(a.version, 1);
  assert.equal(a.typed_name, TYPED_NAME);
  assert.equal(a.note, NOTE);
  assert.deepEqual(a.preferred_times, ['mornings', 'early_week']);
  assert.equal(a.consent_text, CONSENT);
  assert.equal(a.consent_hash, contract.planAcceptConsentHash(CONSENT));
  assert.equal(a.consent_version, 1);
  assert.equal(a.case_status_before, 'presented');
  assert.equal(a.case_moved, true);
  assert.equal(a.accepted_at, app.clock.t.toISOString());
  assert.match(a.device_label, /·/);
  assert.match(String(a.ip_hash), /^[0-9a-f]{64}$/);
  for (const raw of ['user_agent', 'ip', 'ip_address']) assert.equal(a[raw], undefined, `no raw ${raw}`);

  // The case, through the existing transition (its status_change event), and nurture stopped.
  assert.equal(caseRow(app.db, o.caseId).status, 'accepted');
  const events = app.db.table('tc_case_events').filter((e) => e.case_id === o.caseId);
  const move = events.find((e) => e.type === 'status_change' && /^presented → accepted/.test(e.description));
  assert.ok(move, 'the transition wrote its status_change event');
  assert.equal(move.actor, 'system:plan-page-viewer');
  const enr = app.db.table('tc_nurture_enrollments').find((e) => e.enrollment_id === enrollmentId);
  assert.equal(enr.status, 'stopped');
  assert.equal(enr.stop_reason, 'case_terminal');
  assert.ok(events.some((e) => e.type === 'nurture_stopped'));

  // The follow-up: "Schedule this patient", today, a call, with the preferred times.
  const f = app.db.table('tc_followups').find((x) => x.followup_id === a.followup_id);
  assert.ok(f);
  assert.equal(f.status, 'pending');
  assert.equal(f.kind, 'followup');
  assert.equal(f.channel, 'phone_call');
  assert.equal(f.source, 'auto');
  assert.equal(f.due_date, '2026-12-07');
  assert.match(f.talking_point, /^Schedule this patient: they accepted their treatment plan online \(plan version 1\)\. Preferred times: Mornings, Early in the week\./);

  // Audit: after the COMMIT, ids and slugs only.
  const log = app.db.log.slice(logStart).map((l) => l.sql);
  const insertAt = log.findIndex((s) => s.startsWith('INSERT INTO tc_plan_page_acceptances'));
  const commitAt = log.findIndex((s, i) => i > insertAt && s === 'COMMIT');
  const auditAt = log.findIndex((s, i) => i > insertAt && s.startsWith('INSERT INTO audit_log'));
  assert.ok(insertAt > -1 && commitAt > insertAt && auditAt > commitAt, 'the success rows follow the commit');
  const rows = auditRows(app.db).filter((x) => x.user_id === 'system:plan-page-viewer' && x.action !== 'READ' && x.resource_type !== 'tc_plan.page_verify');
  assert.deepEqual(
    rows.map((x) => [x.action, x.resource_type, x.result, x.prior_state ?? null, x.office]),
    [
      ['CREATE', 'tc_plan.page_accept', 'SUCCESS', 'case_moved', 'roland'],
      ['UPDATE', 'tc_case', 'SUCCESS', 'presented', 'roland'],
      ['CREATE', 'tc_followup', 'SUCCESS', null, 'roland'],
      ['UPDATE', 'tc_nurture_enrollment.stopped', 'SUCCESS', null, 'roland'],
    ]
  );
  assert.equal(rows[0].resource_id, pageRow.page_id);

  // The page now shows the calm thank-you, not the form.
  const after = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.match(after.text, /<h2>Thank you<\/h2><p class="thanks">You accepted this treatment plan\.<\/p>/);
  assert.match(after.text, /The office will call you to schedule/);
  assert.doesNotMatch(after.text, /name="agree"/);

  // The team's feed: the first view, then the acceptance — ids and times only.
  const act = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
  assert.equal(act.enabled, true);
  assert.deepEqual(
    act.events.map((e) => [e.kind, e.pageId, e.caseId, e.version]),
    [
      ['viewed', pageRow.page_id, o.caseId, 1],
      ['accepted', pageRow.page_id, o.caseId, 1],
    ]
  );
  assert.doesNotMatch(JSON.stringify(act), /Stedi|example\.test|Tuesdays/);

  // The coordinator's status: the acceptance on its version.
  const st = (await ok(await api(app.baseUrl, 'GET', `/api/tc/cases/${o.caseId}/plan-pages?office=roland`))).status;
  assert.deepEqual(st.accept, { enabled: true, consentApproved: true });
  assert.equal(st.pages[0].acceptance.typedName, TYPED_NAME);
  assert.deepEqual(st.pages[0].acceptance.preferredTimes, ['mornings', 'early_week']);
  assert.equal(st.pages[0].acceptance.caseMoved, true);
  assert.deepEqual(st.pages[0].chartItems, { sent: null, accepted: null });
});

// ── I ───────────────────────────────────────────────────────────────────────

test('I: a second accept is idempotent — "already accepted", no new row, no second move or follow-up', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const o = await opened(app);
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.equal((await accept(app, { ...o, html: view.text })).status, 303);
  const followups = app.db.table('tc_followups').length;
  const events = app.db.table('tc_case_events').length;
  const again = await accept(app, { ...o, html: view.text }, { name: 'Someone Else' });
  assert.equal(again.status, 303);
  assert.equal(acceptances(app.db).length, 1);
  assert.equal(acceptances(app.db)[0].typed_name, TYPED_NAME, 'the first acceptance stands');
  assert.equal(app.db.table('tc_followups').length, followups);
  assert.equal(app.db.table('tc_case_events').length, events);
  const last = auditsOf(app.db, 'tc_plan.page_accept').at(-1);
  assert.deepEqual([last.result, last.prior_state], ['SUCCESS', 'already_accepted']);
});

// ── R ───────────────────────────────────────────────────────────────────────

test('R: no session → back to the code page; CSRF missing → 403; nothing written', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const o = await opened(app);
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  const noSession = await accept(app, { token: o.token, cookie: null, html: view.text });
  assert.equal(noSession.status, 303);
  assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'no_session');
  const noCsrf = await accept(app, { ...o, html: view.text }, { csrf: undefined });
  assert.equal(noCsrf.status, 403);
  assert.match(noCsrf.text, /This page has expired/);
  assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'csrf_mismatch');
  const wrongCsrf = await accept(app, { ...o, html: view.text }, { csrf: 'x'.repeat(43) });
  assert.equal(wrongCsrf.status, 403);
  assert.equal(acceptances(app.db).length, 0);
  assert.equal(caseRow(app.db, o.caseId).status, 'presented');
});

test('R: a revoked, an expired and a superseded version cannot be accepted — the neutral page', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  // Revoked.
  const o = await opened(app);
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  const pageId = app.db.table('tc_plan_pages')[0].page_id;
  await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${o.caseId}/plan-pages/${pageId}/revoke?office=roland`, {}));
  const revoked = await accept(app, { ...o, html: view.text });
  assert.equal(revoked.status, 200);
  assert.equal(revoked.text, require('../planPageWebhooks').NEUTRAL_PAGE);

  // Superseded: the old token after a re-send; and the old session on the NEW version (wrong-version session).
  const o2 = await opened(app, { n: 1 });
  const view2 = await page(app.baseUrl, 'GET', o2.path, { cookie: o2.cookie });
  app.clock.advance(MIN);
  await ok(await sendPlan(app.baseUrl, o2.caseId));
  const superseded = await accept(app, { ...o2, html: view2.text });
  assert.equal(superseded.text, require('../planPageWebhooks').NEUTRAL_PAGE);
  const { token: v2 } = linkOf(app.acsCalls, 2);
  const wrongVersion = await accept(app, { token: v2, cookie: o2.cookie, html: view2.text });
  assert.equal(wrongVersion.status, 303, 'a v1 session does not open v2');
  assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'no_session');

  // Expired.
  const cookie3 = await openWithCode(app, v2, 2);
  const view3 = await page(app.baseUrl, 'GET', `${PAGE}/p?t=${encodeURIComponent(v2)}`, { cookie: cookie3 });
  app.clock.advance(31 * DAY);
  const expired = await accept(app, { token: v2, cookie: cookie3, html: view3.text });
  assert.equal(expired.text, require('../planPageWebhooks').NEUTRAL_PAGE);
  assert.equal(acceptances(app.db).length, 0);
});

test('R: the switch turned off after the page opened → refused; a bad form → 422 with the typed values kept; consent changed → 409', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const o = await opened(app);
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });

  // A bad form: no tick, a too-short name, an unknown time, an extra field.
  const noTick = await accept(app, { ...o, html: view.text }, { agree: undefined });
  assert.equal(noTick.status, 422);
  assert.match(noTick.text, /Tick the box to accept the plan and estimate/);
  assert.ok(noTick.text.includes(`value="${TYPED_NAME}"`), 'what they typed is kept');
  assert.equal((await accept(app, { ...o, html: view.text }, { name: 'S' })).status, 422);
  assert.equal((await accept(app, { ...o, html: view.text }, { times: ['mornings', 'weekends'] })).status, 422);
  assert.equal((await accept(app, { ...o, html: view.text }, { extra: '1' })).status, 422);
  assert.equal((await accept(app, { ...o, html: view.text }, { note: 'x'.repeat(301) })).status, 422);
  const xss = await accept(app, { ...o, html: view.text }, { name: '<script>alert(1)</script>', agree: undefined });
  assert.equal(xss.status, 422);
  assert.doesNotMatch(xss.text, /<script>/);
  assert.equal(acceptances(app.db).length, 0);
  assert.ok(auditsOf(app.db, 'tc_plan.page_accept').every((a) => a.prior_state !== 'case_moved'));
  assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'form_invalid');

  // The wording changed (re-approved) since the page drew it.
  const cur = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/consent?office=roland'))).consent;
  await ok(await api(app.baseUrl, 'PUT', '/api/tc/plan-accept/consent?office=roland', { text: `${CONSENT} Updated.`, baseVersion: cur.version }));
  await approveConsent(app, 'roland', `${CONSENT} Updated again.`);
  const changed = await accept(app, { ...o, html: view.text });
  assert.equal(changed.status, 409);
  assert.match(changed.text, /updated its wording/);
  assert.ok(changed.text.includes('Updated again.'), 'the new wording is shown to read');
  assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'consent_changed');

  // The switch off: refused, nothing written.
  withEnv(t, 'TC_PLAN_ACCEPT_ENABLED_ROLAND', undefined);
  const fresh = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  const off = await accept(app, { ...o, html: fresh.text }, { consent: contract.planAcceptConsentHash(`${CONSENT} Updated again.`) });
  assert.equal(off.status, 303);
  assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'accept_unavailable');
  assert.equal(acceptances(app.db).length, 0);
});

// ── T ───────────────────────────────────────────────────────────────────────

test('T: an acceptance on a terminal, lost or financing-pending case is recorded but the case is never moved', async (t) => {
  for (const status of ['scheduled', 'lost', 'partially_accepted', 'financing_pending']) {
    await t.test(status, async (tt) => {
      const app = await boot(tt);
      await approveConsent(app);
      const o = await opened(app);
      caseRow(app.db, o.caseId).status = status;
      const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
      assert.equal((await accept(app, { ...o, html: view.text })).status, 303);
      assert.equal(caseRow(app.db, o.caseId).status, status, 'never moved');
      assert.equal(acceptances(app.db)[0].case_moved, false);
      assert.equal(acceptances(app.db)[0].case_status_before, status);
      assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, `case_kept:${status}`);
      assert.equal(auditsOf(app.db, 'tc_case').filter((a) => a.user_id === 'system:plan-page-viewer').length, 0);
    });
  }
  // Every status it moves from is open (nurture and considering included); never financing_pending or a terminal one.
  for (const status of contract.PLAN_ACCEPT_MOVES_FROM) assert.ok(contract.OPEN_CASE_STATUSES.includes(status));
  assert.ok(contract.PLAN_ACCEPT_MOVES_FROM.includes('nurture') && contract.PLAN_ACCEPT_MOVES_FROM.includes('considering'));
  assert.equal(contract.PLAN_ACCEPT_MOVES_FROM.includes('financing_pending'), false);
  assert.equal(contract.PLAN_ACCEPT_MOVES_FROM.some((s) => contract.TERMINAL_CASE_STATUSES.includes(s)), false);
});

// ── A ───────────────────────────────────────────────────────────────────────

test('A: the typed name and the note appear in no audit row and no log line', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const lines = [];
  for (const k of ['log', 'warn', 'error']) {
    const orig = console[k];
    console[k] = (...args) => {
      lines.push(args.map(String).join(' '));
      orig.apply(console, args);
    };
    t.after(() => {
      console[k] = orig;
    });
  }
  const o = await opened(app);
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  await accept(app, { ...o, html: view.text }, { name: 'S' }); // a refused form, with the note
  assert.equal((await accept(app, { ...o, html: view.text })).status, 303);
  await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${o.caseId}/plan-pages/${app.db.table('tc_plan_pages')[0].page_id}/chart-item?office=roland`, { event: 'accepted' }));
  const record = await fetch(`${app.baseUrl}/api/tc/cases/${o.caseId}/plan-pages/${app.db.table('tc_plan_pages')[0].page_id}/record?office=roland`);
  assert.equal(record.status, 200);
  const trail = JSON.stringify(auditRows(app.db));
  for (const secret of [TYPED_NAME, NOTE, 'Tuesdays', CONSENT]) {
    assert.ok(!trail.includes(secret), `audit carries no ${secret}`);
    assert.ok(!lines.some((l) => l.includes(secret)), `logs carry no ${secret}`);
  }
  for (const a of auditRows(app.db)) {
    if (a.prior_state != null) assert.match(String(a.prior_state), /^[a-z0-9_]{1,32}(:[a-z0-9_]{1,31})?$/, 'prior_state fits the CHECK');
  }
});

// ── V ───────────────────────────────────────────────────────────────────────

test('V: the first verified view raises ONE activity event per version — never per view; a new version raises its own', async (t) => {
  const app = await boot(t);
  const o = await opened(app);
  for (let i = 0; i < 3; i++) await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  let act = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
  assert.equal(act.events.filter((e) => e.kind === 'viewed').length, 1);
  assert.equal(app.db.table('tc_plan_pages')[0].view_count, 3);
  app.clock.advance(MIN);
  await ok(await sendPlan(app.baseUrl, o.caseId));
  const { token, path } = linkOf(app.acsCalls, 1);
  const cookie = await openWithCode(app, token, 1);
  await page(app.baseUrl, 'GET', path, { cookie });
  await page(app.baseUrl, 'GET', path, { cookie });
  act = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
  const viewed = act.events.filter((e) => e.kind === 'viewed');
  assert.deepEqual(viewed.map((e) => e.version), [1, 2]);
  assert.equal(new Set(viewed.map((e) => e.pageId)).size, 2);
  // Outside the 24-hour window, nothing; another office sees nothing of roland's.
  const valley = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=valley'))).activity;
  assert.deepEqual(valley.events, []);
  app.clock.advance(25 * HOUR);
  act = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
  assert.deepEqual(act.events, []);
});

// ── C ───────────────────────────────────────────────────────────────────────

/** A fake Open Dental client per office (no network): definitions + commlog posts recorded. */
function fakeOd(t) {
  const DEFS = {
    roland: [
      { DefNum: 486, ItemName: 'CareIN AI Call' },
      { DefNum: 492, ItemName: 'CareIN TC' },
    ],
    valley: [
      { DefNum: 451, ItemName: 'CareIN AI Call' },
      { DefNum: 453, ItemName: 'CareIN TC' },
    ],
  };
  const keys = ['OPENDENTAL_CUSTOMER_KEY', 'OPENDENTAL_CUSTOMER_KEY_VALLEY', 'OPENDENTAL_WRITE_DISABLED', 'OPENDENTAL_TC_COMMTYPE_DEFNUM', 'OPENDENTAL_TC_COMMTYPE_DEFNUM_VALLEY'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  process.env.OPENDENTAL_CUSTOMER_KEY = 'test-roland-customer-key';
  process.env.OPENDENTAL_CUSTOMER_KEY_VALLEY = 'test-valley-customer-key';
  odOffices.resetOdOfficeCache();
  commlogTypes.resetCommlogTypeCache();
  const od = { posts: [], charts: { roland: [], valley: [] }, next: 80001 };
  const restore = [];
  for (const office of ['roland', 'valley']) {
    const { client } = odOffices.getOdOffice(office);
    restore.push([client, { apiGetRaw: client.apiGetRaw, client: client.client, useDatabase: client.useDatabase, pool: client.pool }]);
    client.useDatabase = false;
    client.pool = null;
    client.apiGetRaw = async (p, params = {}) => {
      if (p === '/definitions') return { ok: true, status: 200, data: DEFS[office].map((d) => ({ ...d, Category: 27, isHidden: 'false' })) };
      if (p === '/commlogs') return { ok: true, status: 200, data: od.charts[office].filter((r) => r.PatNum === Number(params.PatNum)) };
      return { ok: false, status: 404, data: null, error: 'not a valid resource' };
    };
    client.client = {
      post: async (p, body) => {
        od.posts.push({ office, path: p, body });
        const row = { CommlogNum: od.next++, ...body, PatNum: Number(body.PatNum) };
        od.charts[office].push(row);
        return { status: 201, data: { CommlogNum: row.CommlogNum } };
      },
    };
  }
  t.after(() => {
    for (const [client, orig] of restore) Object.assign(client, orig);
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    odOffices.resetOdOfficeCache();
    commlogTypes.resetCommlogTypeCache();
  });
  return od;
}

test('C: the chart-note button makes ONE note item per event; the EXISTING Log-to-chart path previews and (on Confirm) writes it to the case office’s chart', async (t) => {
  const app = await boot(t);
  const od = fakeOd(t);
  await approveConsent(app);
  const o = await opened(app);
  const pageId = app.db.table('tc_plan_pages')[0].page_id;
  const C = (tail) => `/api/tc/cases/${o.caseId}/plan-pages/${pageId}${tail}?office=roland`;

  // "Accepted" before an acceptance: 409, nothing made.
  const early = await api(app.baseUrl, 'POST', C('/chart-item'), { event: 'accepted' });
  assert.deepEqual([early.status, early.body.code], [409, 'PLAN_ACCEPT_NOT_ACCEPTED']);
  // Strict body; "viewed" is not a chartable event.
  assert.equal((await api(app.baseUrl, 'POST', C('/chart-item'), { event: 'viewed' })).status, 400);
  assert.equal((await api(app.baseUrl, 'POST', C('/chart-item'), { event: 'sent', office: 'valley' })).status, 400);

  // "Sent": one item, found again on a second press.
  const sent = await ok(await api(app.baseUrl, 'POST', C('/chart-item'), { event: 'sent' }));
  assert.match(sent.itemId, /^case_event:[0-9a-f-]{36}$/);
  assert.equal(sent.created, true);
  const again = await ok(await api(app.baseUrl, 'POST', C('/chart-item'), { event: 'sent' }));
  assert.deepEqual([again.itemId, again.created], [sent.itemId, false]);
  const ev = app.db.table('tc_case_events').find((e) => `case_event:${e.event_id}` === sent.itemId);
  assert.equal(ev.type, 'note_added');
  assert.equal(ev.actor, 'tc@carein.ai', 'by the TC who pressed — a person’s note');
  assert.match(ev.description, /^Treatment plan sent to the patient by secure email link \(plan version 1\)/);
  assert.equal(od.posts.length, 0, 'making the item writes nothing to Open Dental');

  // Accept, then the "accepted" item.
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  await accept(app, { ...o, html: view.text });
  const acc = await ok(await api(app.baseUrl, 'POST', C('/chart-item'), { event: 'accepted' }));
  const accEv = app.db.table('tc_case_events').find((e) => `case_event:${e.event_id}` === acc.itemId);
  assert.match(accEv.description, /^Patient accepted the treatment plan and estimate online \(plan version 1\)/);
  assert.match(accEv.description, /Preferred appointment times: Mornings, Early in the week\./);
  // (PM interim ruling) The typed name stays out of the ready-made note.
  assert.match(accEv.description, /\(typed signature on file in CareIN\)/);
  assert.ok(!accEv.description.includes(TYPED_NAME), 'no typed name in the chart note');
  assert.equal(od.posts.length, 0);

  // The EXISTING AT-2 preview: chartable, the case's office, the "CareIN TC" type.
  const A = (itemId) => `/api/tc/cases/${o.caseId}/activity/${encodeURIComponent(itemId)}/chart?office=roland`;
  const prev = await ok(await api(app.baseUrl, 'GET', A(acc.itemId)));
  assert.equal(prev.chartable.eligible, true);
  assert.equal(prev.office.id, 'roland');
  assert.equal(prev.commType.name, 'CareIN TC');
  assert.ok(prev.defaultText.includes('Patient accepted the treatment plan and estimate online'));

  // Only the person's Confirm writes — through the existing route, to roland, DefNum 492, PatNum 12827.
  const written = await api(app.baseUrl, 'POST', A(acc.itemId), { text: prev.defaultText });
  assert.equal(written.status, 201, JSON.stringify(written.body));
  assert.equal(od.posts.length, 1);
  assert.equal(od.posts[0].office, 'roland');
  assert.equal(Number(od.posts[0].body.PatNum), 12827);
  assert.equal(Number(od.posts[0].body.CommType), 492);
  // The status shows it on the chart; a second Confirm is refused by the existing rule.
  const st = (await ok(await api(app.baseUrl, 'GET', `/api/tc/cases/${o.caseId}/plan-pages?office=roland`))).status;
  assert.deepEqual(st.pages[0].chartItems.accepted, { itemId: acc.itemId, onChart: true });
  assert.deepEqual(st.pages[0].chartItems.sent, { itemId: sent.itemId, onChart: false });
  const twice = await api(app.baseUrl, 'POST', A(acc.itemId), { text: prev.defaultText });
  assert.equal(twice.body.code, 'ALREADY_ON_CHART');
  assert.equal(od.posts.length, 1);

  // Another office cannot reach the page's items.
  const other = await api(app.baseUrl, 'POST', `/api/tc/cases/${o.caseId}/plan-pages/${pageId}/chart-item?office=valley`, { event: 'sent' });
  assert.equal(other.status, 404);
});

// ── P ───────────────────────────────────────────────────────────────────────

test('P: the printable record — the frozen snapshot, the consent shown, the typed name, when, the device; strict policy; 404 before acceptance', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const o = await opened(app);
  const pageId = app.db.table('tc_plan_pages')[0].page_id;
  const url = `${app.baseUrl}/api/tc/cases/${o.caseId}/plan-pages/${pageId}/record?office=roland`;
  const before = await fetch(url);
  assert.equal(before.status, 404);
  assert.equal((await before.json()).code, 'PLAN_ACCEPT_NOT_ACCEPTED');
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  await accept(app, { ...o, html: view.text });
  // The consent is edited AFTER the acceptance: the record still shows what was shown.
  const cur = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/consent?office=roland'))).consent;
  await ok(await api(app.baseUrl, 'PUT', '/api/tc/plan-accept/consent?office=roland', { text: 'Different wording now.', baseVersion: cur.version }));
  const r = await fetch(url);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/html/);
  assert.equal(r.headers.get('content-security-policy'), contract.PLAN_ACCEPT_RECORD_CSP);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const html = await r.text();
  assert.match(html, /<h2>Accepted plan record<\/h2>/);
  assert.ok(html.includes(TYPED_NAME));
  assert.ok(html.includes(contract.planPageEscape(CONSENT)));
  assert.doesNotMatch(html, /Different wording now/);
  assert.ok(html.includes('Mornings, Early in the week'));
  assert.ok(html.includes(contract.planPageEscape(NOTE)));
  assert.match(html, /data-section="plan"/);
  assert.doesNotMatch(html, /<script|<img /);
  assert.match(html, /<meta http-equiv="Content-Security-Policy"/);
  assert.equal(auditsOf(app.db, 'tc_plan_page.acceptance').at(-1).action, 'READ');
  // Another office: not found.
  assert.equal((await fetch(url.replace('office=roland', 'office=valley'))).status, 404);
});

// ── K ───────────────────────────────────────────────────────────────────────

test('K: the consent wording — the shipped draft can never be approved; version and hash are checked; not plain text is refused', async (t) => {
  const app = await boot(t);
  const P = '/api/tc/plan-accept/consent';
  const first = (await ok(await api(app.baseUrl, 'GET', `${P}?office=roland`))).consent;
  assert.equal(first.text, contract.PLAN_ACCEPT_DRAFT_CONSENT);
  assert.ok(first.text.startsWith(contract.PLAN_ACCEPT_DRAFT_MARKER));
  assert.deepEqual([first.version, first.approved, first.isPlaceholder, first.canEdit, first.acceptEnabled], [0, false, true, true, true]);
  // Approving with nothing saved: a conflict.
  const none = await api(app.baseUrl, 'POST', `${P}/approve?office=roland`, { version: 1, contentHash: first.contentHash });
  assert.deepEqual([none.status, none.body.code], [409, 'PLAN_ACCEPT_CONSENT_CONFLICT']);
  // Save the draft as-is: allowed, but never approvable.
  const draft = (await ok(await api(app.baseUrl, 'PUT', `${P}?office=roland`, { text: first.text, baseVersion: 0 }))).consent;
  const refused = await api(app.baseUrl, 'POST', `${P}/approve?office=roland`, { version: draft.version, contentHash: draft.contentHash });
  assert.deepEqual([refused.status, refused.body.code], [400, 'PLAN_ACCEPT_CONSENT_DRAFT']);
  // A stale base version.
  const stale = await api(app.baseUrl, 'PUT', `${P}?office=roland`, { text: CONSENT, baseVersion: 0 });
  assert.deepEqual([stale.status, stale.body.code], [409, 'PLAN_ACCEPT_CONSENT_CONFLICT']);
  // Not plain text.
  const html = await api(app.baseUrl, 'PUT', `${P}?office=roland`, { text: 'See <b>this</b>', baseVersion: 1 });
  assert.deepEqual([html.status, html.body.code], [400, 'PLAN_ACCEPT_CONSENT_INVALID']);
  // The real wording; a wrong hash is refused; the right one approves.
  const saved = (await ok(await api(app.baseUrl, 'PUT', `${P}?office=roland`, { text: CONSENT, baseVersion: 1 }))).consent;
  const wrong = await api(app.baseUrl, 'POST', `${P}/approve?office=roland`, { version: saved.version, contentHash: draft.contentHash });
  assert.deepEqual([wrong.status, wrong.body.code], [409, 'PLAN_ACCEPT_CONSENT_CHANGED']);
  const ok2 = (await ok(await api(app.baseUrl, 'POST', `${P}/approve?office=roland`, { version: saved.version, contentHash: saved.contentHash }))).consent;
  assert.deepEqual([ok2.approved, ok2.approvedBy], [true, 'tc@carein.ai']);
  // Valley is untouched.
  assert.equal((await ok(await api(app.baseUrl, 'GET', `${P}?office=valley`))).consent.isPlaceholder, true);
  // Every refusal wrote one row, with a slug and never the wording.
  const rows = auditsOf(app.db, 'tc_plan_accept_consent').filter((a) => a.result === 'ERROR');
  assert.deepEqual(rows.map((a) => a.prior_state), [
    'plan_accept_consent_conflict',
    'plan_accept_consent_draft',
    'plan_accept_consent_conflict',
    'plan_accept_consent_invalid',
    'plan_accept_consent_changed',
  ]);
  assert.doesNotMatch(JSON.stringify(auditRows(app.db)), /estimate and I am responsible/);
});

test('K: a role without tc.consult_content may read the wording but not change or approve it', async (t) => {
  const { bootTcApp } = require('./tcTestUtils');
  const app = await bootTcApp({ role: 'tc' });
  t.after(() => app.close());
  const read = await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/consent?office=roland'));
  assert.equal(read.consent.canEdit, false);
  assert.equal((await api(app.baseUrl, 'PUT', '/api/tc/plan-accept/consent?office=roland', { text: CONSENT, baseVersion: 0 })).status, 403);
  assert.equal((await api(app.baseUrl, 'POST', '/api/tc/plan-accept/consent/approve?office=roland', { version: 1, contentHash: 'a'.repeat(64) })).status, 403);
});

// ── Z ───────────────────────────────────────────────────────────────────────

test('Z: the accept files reach no Open Dental, no AI, no SMS, no email; no SELECT *', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const f of ['./planAccept.js', './planAcceptStore.js', '../planPageWebhooks.js', './planPages.js']) {
    const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
    assert.doesNotMatch(src, /require\([^)]*(openDental|odWriter|openai|azureOpenAi|anthropic|twilio|acs\/sms|activityChart|tcChartNote)/i, f);
    assert.doesNotMatch(src, /getOdOffice|assertOfficeMatch|apiPost|apiPut|apiGetRaw|commlog/i, f);
    assert.doesNotMatch(src, /SELECT \*/i, f);
  }
  for (const f of ['./planAccept.js', './planAcceptStore.js']) {
    const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
    assert.doesNotMatch(src, /messaging|sendLink|sendPlanCode/, f);
  }
});

// ── fix round 1 ─────────────────────────────────────────────────────────────

const followupsOf = (db, caseId) => db.table('tc_followups').filter((f) => f.case_id === caseId);

test('F1: a case with an accepted plan cannot be deleted — 409 CASE_HAS_ACCEPTED_PLAN, before and against the FK', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const o = await opened(app);
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.equal((await accept(app, { ...o, html: view.text })).status, 303);
  const r = await api(app.baseUrl, 'DELETE', `/api/tc/cases/${o.caseId}?office=roland`);
  assert.deepEqual([r.status, r.body.code], [409, 'CASE_HAS_ACCEPTED_PLAN']);
  assert.match(r.body.error, /The patient accepted a treatment plan on this case online, so it cannot be deleted/);
  assert.ok(caseRow(app.db, o.caseId), 'the case stays');
  assert.equal(acceptances(app.db).length, 1, 'the acceptance stays');
  assert.equal(app.db.table('tc_plan_pages').length, 1, 'the page stays');
  assert.equal(auditsOf(app.db, 'tc_case').filter((a) => a.action === 'DELETE').length, 0);

  // An acceptance landing between the check and the delete: either RESTRICT FK maps to the same answer.
  for (const constraint of ['tc_plan_page_acceptances_case_fk', 'tc_plan_page_acceptances_page_fk']) {
    const other = await readyCase(app.baseUrl);
    const idx = app.db.overrides.length;
    app.db.onQuery(/^DELETE FROM tc_cases/, () => {
      const err = new Error(`violates foreign key constraint "${constraint}"`);
      Object.assign(err, { code: '23503', constraint });
      throw err;
    });
    const raced = await api(app.baseUrl, 'DELETE', `/api/tc/cases/${other.caseId}?office=roland`);
    assert.deepEqual([raced.status, raced.body.code], [409, 'CASE_HAS_ACCEPTED_PLAN'], constraint);
    app.db.overrides.splice(idx, 1);
  }
  // A case with no acceptance still deletes.
  const plain = await readyCase(app.baseUrl);
  assert.equal((await api(app.baseUrl, 'DELETE', `/api/tc/cases/${plain.caseId}?office=roland`)).status, 200);
});

test('F2: the draft placeholder cannot be approved however it is disguised — en dash marker, marker removed, case and spacing', async (t) => {
  const app = await boot(t);
  const P = '/api/tc/plan-accept/consent';
  const body = contract.PLAN_ACCEPT_DRAFT_CONSENT.slice(contract.PLAN_ACCEPT_DRAFT_MARKER.length).trim();
  let version = 0;
  for (const text of [
    contract.PLAN_ACCEPT_DRAFT_CONSENT.replace('[DRAFT - NOT APPROVED]', '[DRAFT – NOT APPROVED]'),
    contract.PLAN_ACCEPT_DRAFT_CONSENT.replace('[DRAFT - NOT APPROVED]', '[draft—not   approved]'),
    body,
    body.replace("Replace this text with your office's own", 'REPLACE  this text\nwith your office’s own'),
    `Our consent. ${contract.PLAN_ACCEPT_DRAFT_MARKER.toLowerCase()}`,
  ]) {
    const saved = (await ok(await api(app.baseUrl, 'PUT', `${P}?office=roland`, { text, baseVersion: version }))).consent;
    version = saved.version;
    const r = await api(app.baseUrl, 'POST', `${P}/approve?office=roland`, { version, contentHash: saved.contentHash });
    assert.deepEqual([r.status, r.body.code], [400, 'PLAN_ACCEPT_CONSENT_DRAFT'], JSON.stringify(text.slice(0, 40)));
    assert.equal(contract.planAcceptConsentIsDraft(text), true);
  }
  assert.equal(contract.planAcceptConsentIsDraft(CONSENT), false);
  assert.equal(contract.planAcceptConsentIsDraft('This draft was approved by the office.'), false);
});

test('F3: with the accept switch OFF the feed is empty (opened AND accepted), and an empty poll writes no audit row', async (t) => {
  const app = await boot(t, { accept: false });
  const o = await opened(app);
  await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  assert.ok(app.db.table('tc_plan_pages')[0].first_viewed_at, 'the page was viewed');
  const before = auditsOf(app.db, 'tc_plan_page.activity').length;
  const off = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
  assert.deepEqual(off, { enabled: false, events: [] });
  assert.equal(auditsOf(app.db, 'tc_plan_page.activity').length, before, 'no audit row while off');

  // On, but nothing in the window: still no row. With an event: one row.
  withEnv(t, 'TC_PLAN_ACCEPT_ENABLED_ROLAND', 'true');
  app.clock.advance(25 * HOUR);
  const empty = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
  assert.deepEqual(empty, { enabled: true, events: [] });
  assert.equal(auditsOf(app.db, 'tc_plan_page.activity').length, before, 'an empty poll writes nothing');
  app.clock.advance(MIN);
  await ok(await sendPlan(app.baseUrl, o.caseId));
  const { token, path } = linkOf(app.acsCalls, 1);
  await page(app.baseUrl, 'GET', path, { cookie: await openWithCode(app, token, 1) });
  const one = (await ok(await api(app.baseUrl, 'GET', '/api/tc/plan-accept/activity?office=roland'))).activity;
  assert.equal(one.events.length, 1);
  assert.equal(auditsOf(app.db, 'tc_plan_page.activity').length, before + 1);
});

test('F4: the consent and the switch are re-checked INSIDE the transaction — a change since the page drew it writes nothing', async (t) => {
  for (const change of ['wording_unapproved', 'wording_changed', 'switch_off']) {
    await t.test(change, async (tt) => {
      const app = await boot(tt);
      await approveConsent(app);
      const o = await opened(app);
      const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
      const followups = app.db.table('tc_followups').length;
      // Fires only on the in-transaction FOR SHARE read: the gate before it saw the approved wording.
      app.db.overrides.unshift({
        regex: /FROM tc_plan_accept_consent WHERE office_id = \$1 FOR SHARE$/,
        fn: (_text, params) => {
          const row = { ...app.db.table('tc_plan_accept_consent').find((r) => r.office_id === params[0]) };
          if (change === 'wording_unapproved') Object.assign(row, { approved: false, approved_hash: null, approved_by: null, approved_at: null });
          if (change === 'wording_changed') {
            row.consent_text = `${CONSENT} Changed.`;
            row.approved_hash = contract.planAcceptConsentHash(row.consent_text);
          }
          if (change === 'switch_off') withEnv(tt, 'TC_PLAN_ACCEPT_ENABLED_ROLAND', undefined);
          return { rows: [row] };
        },
      });
      const r = await accept(app, { ...o, html: view.text });
      assert.equal(r.status, 303);
      assert.equal(acceptances(app.db).length, 0, 'no acceptance');
      assert.equal(caseRow(app.db, o.caseId).status, 'presented', 'not moved');
      assert.equal(app.db.table('tc_followups').length, followups, 'no follow-up');
      const rows = auditsOf(app.db, 'tc_plan.page_accept').filter((a) => a.action === 'CREATE' && a.result !== 'SUCCESS');
      assert.deepEqual([rows.at(-1).result, rows.at(-1).prior_state], ['UNAUTHORIZED', 'accept_unavailable']);
      assert.equal(auditsOf(app.db, 'tc_plan.page_accept').filter((a) => a.result === 'SUCCESS').length, 0);
    });
  }
});

test('rulings: nurture and considering move; financing_pending is kept with a financing follow-up; scheduled / started / completed get no follow-up', async (t) => {
  const run = async (tt, status) => {
    const app = await boot(tt);
    await approveConsent(app);
    const o = await opened(app);
    caseRow(app.db, o.caseId).status = status;
    const before = followupsOf(app.db, o.caseId).length;
    const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
    assert.equal((await accept(app, { ...o, html: view.text })).status, 303);
    return { app, o, added: followupsOf(app.db, o.caseId).slice(before) };
  };
  for (const status of ['nurture', 'considering']) {
    await t.test(status, async (tt) => {
      const { app, o, added } = await run(tt, status);
      assert.equal(caseRow(app.db, o.caseId).status, 'accepted');
      assert.equal(added.length, 1);
      assert.match(added[0].talking_point, /^Schedule this patient/);
    });
  }
  await t.test('financing_pending', async (tt) => {
    const { app, o, added } = await run(tt, 'financing_pending');
    assert.equal(caseRow(app.db, o.caseId).status, 'financing_pending');
    assert.equal(acceptances(app.db)[0].case_moved, false);
    assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, 'case_kept:financing_pending');
    assert.equal(added.length, 1);
    assert.match(added[0].talking_point, /^Patient accepted online — financing still pending \(plan version 1\)\./);
  });
  for (const status of ['scheduled', 'started', 'completed']) {
    await t.test(status, async (tt) => {
      const { app, o, added } = await run(tt, status);
      assert.equal(caseRow(app.db, o.caseId).status, status);
      assert.equal(added.length, 0, 'no follow-up');
      assert.equal(acceptances(app.db)[0].followup_id, null);
      const ev = app.db.table('tc_case_events').filter((e) => e.case_id === o.caseId && e.type === 'note_added').at(-1);
      assert.match(ev.description, new RegExp(`^Patient accepted the treatment plan online \\(plan version 1\\); the case was left at ${status}\\.$`));
      assert.equal(ev.actor, 'system:plan-page-viewer');
      assert.equal(auditsOf(app.db, 'tc_plan.page_accept').at(-1).prior_state, `case_kept:${status}`);
      assert.equal(auditsOf(app.db, 'tc_followup').filter((a) => a.user_id === 'system:plan-page-viewer').length, 0);
    });
  }
});

test('F5: the record cannot be framed — frame-ancestors none in the header and the meta, X-Frame-Options DENY', async (t) => {
  const app = await boot(t);
  await approveConsent(app);
  const o = await opened(app);
  const view = await page(app.baseUrl, 'GET', o.path, { cookie: o.cookie });
  await accept(app, { ...o, html: view.text });
  const pageId = app.db.table('tc_plan_pages')[0].page_id;
  const r = await fetch(`${app.baseUrl}/api/tc/cases/${o.caseId}/plan-pages/${pageId}/record?office=roland`);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.match(await r.text(), /<meta http-equiv="Content-Security-Policy" content="[^"]*frame-ancestors &#39;none&#39;/);
});
