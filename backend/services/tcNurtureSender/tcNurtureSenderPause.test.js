'use strict';

/**
 * EL-2d fix round 1 — A PAUSE IS HONOURED AT EVERY POINT OF A PASS.
 *
 * A Pause (or "patient replied") changes only tc_nurture_enrollments.status;
 * the campaign's emails stay 'scheduled'. Two defences, both through the REAL
 * sender, the REAL sendMessage (real claim), the REAL email adapter over a
 * fake ACS transport, and the REAL nurture routes for the pause itself:
 *
 *   FIX 1  the claim inside sendMessage requires the enrollment to be ACTIVE
 *          in the same statement — the pause here is committed from INSIDE
 *          the claim's turn (after the pass's re-read), so only Fix 1 can
 *          stop it. With the EXISTS clause removed the first test fails
 *          (shown in the report).
 *   FIX 2  just before each send the pass re-reads the enrollment and case —
 *          a pause, stop or closed case landing after the pass selected its
 *          rows is caught there, before sendMessage is even called.
 *
 * Fixtures: the roland test patient "Test 2, Stedi" (PatNum 12827) only.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');

const { bootEmailApp, resetEmailHarness, apiJson } = require('../../routes/emailTestUtils');
const registry = require('../../platform/registry');
const contract = require('../../tc/contract.gen.cjs');
const library = require('../tcEmailLibrary');
const { addressFromCase } = require('../messaging/address');
const nurtureRoute = require('../../routes/tc/nurture');
const sender = require('./sender');

const TZ = 'America/Chicago';
const TENANT = Object.freeze({ tenant_id: 'T1', slug: 'carein', status: 'active' });
const APPROVER = 'coordinator@example.test';
const PHONE_ENV = 'TC_EMAIL_PRACTICE_PHONE_ROLAND';
/** Tuesday 2026-12-01 10:00 CST — inside the window. */
const NOW = new Date('2026-12-01T16:00:00.000Z');
const STEPS = library.sequenceFor('reactivation', 'crown');
const CLAIM = /^UPDATE tc_messages SET status = 'sending'/;
const DUE = /status = 'scheduled' AND scheduled_for <= \$2/;

const quiet = { log: console.log, warn: console.warn };
test.before(() => {
  console.log = () => {};
  console.warn = () => {};
});
test.after(() => Object.assign(console, quiet));

async function boot(t) {
  const prevPhone = process.env[PHONE_ENV];
  process.env[PHONE_ENV] = '(918) 555-0100';
  const app = await bootEmailApp({ now: NOW });
  const origSetting = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_nurture_enabled' || key === 'tc_nurture_send_enabled' ? { value: { roland: true } } : null;
  t.after(async () => {
    registry.getPlatformSetting = origSetting;
    nurtureRoute.resetClock();
    await app.close();
    resetEmailHarness();
    if (prevPhone === undefined) delete process.env[PHONE_ENV];
    else process.env[PHONE_ENV] = prevPhone;
  });
  nurtureRoute.setClockForTests(() => new Date(NOW.getTime()));
  return app;
}

function posts(app) {
  return app.acsCalls.filter((c) => c.method === 'POST');
}

/** One library campaign on the roland test case, its first email approved and due now. */
function seed(db, caseOver = {}) {
  const tcCase = {
    case_id: randomUUID(),
    office_id: 'roland',
    patient_name: 'Test 2, Stedi',
    phone: '(918) 555-0142',
    email: 'stedi.test2@example.test',
    od_patient_id: 12827,
    status: 'presented',
    nurture_unsubscribed: false,
    ...caseOver,
  };
  db.table('tc_cases').push(tcCase);
  const e = {
    enrollment_id: randomUUID(),
    case_id: tcCase.case_id,
    office_id: 'roland',
    track_key: 'reactivation',
    intensity_at_enroll: contract.NurtureIntensity.options[0],
    status: 'active',
    stop_reason: null,
    next_touch_index: STEPS.length,
    next_touch_due_at: null,
    last_touch_at: '2026-11-20T16:00:00.000Z',
    created_by: 'tc@carein.ai',
    created_at: '2026-11-20T16:00:00.000Z',
    updated_at: '2026-11-20T16:00:00.000Z',
    library_procedure_id: 'crown',
    library_variant: 'A',
  };
  db.table('tc_nurture_enrollments').push(e);
  const m = {
    message_id: randomUUID(),
    office_id: 'roland',
    case_id: tcCase.case_id,
    direction: 'outbound',
    channel: 'email',
    to_address: addressFromCase('email', tcCase),
    from_address: null,
    body: 'Hi Stedi,\n\nA synthetic note. Questions? Just reply.',
    subject: 'A note from the office',
    template_id: contract.libraryTemplateId('crown', STEPS[0].stage, 'A'),
    status: 'scheduled',
    provider: null,
    provider_message_id: null,
    error: null,
    created_by: 'tc@carein.ai',
    sent_by: null,
    created_at: '2026-11-20T16:00:00.000Z',
    sent_at: null,
    email_blocks: null,
    email_preheader: 'From the office',
    scheduled_for: '2026-12-01T15:00:00.000Z',
    approved_by: APPROVER,
    approved_at: '2026-11-21T16:00:00.000Z',
    skip_reason: null,
    skipped_by: null,
    skipped_at: null,
    enrollment_id: e.enrollment_id,
    touch_key: STEPS[0].stage,
    consent_blocked_hint: null,
    send_claimed_at: null,
    unsubscribe_token_hash: null,
  };
  db.table('tc_messages').push(m);
  return { tcCase, e, m };
}

function run(now = NOW) {
  return sender.runForOffice({ tenant: TENANT, office: 'roland', now, tz: TZ });
}

/**
 * Run `act` (a real route call) the FIRST time a statement matching `re`
 * reaches the store — committed before that statement runs, exactly as a TC's
 * click landing at that instant would be.
 */
function landBefore(db, re, act) {
  const hook = {
    regex: re,
    fn: async (text, params) => {
      db.overrides.splice(db.overrides.indexOf(hook), 1);
      await act();
      return db.query(text, params);
    },
  };
  db.overrides.push(hook);
  return hook;
}

/** The pause leaves the email EXACTLY as approved, and the pass wrote nothing. */
function assertWaitingUntouched(app, m) {
  const row = app.db.table('tc_messages').find((r) => r.message_id === m.message_id);
  assert.equal(row.status, 'scheduled');
  assert.equal(row.approved_by, APPROVER);
  assert.equal(row.approved_at, '2026-11-21T16:00:00.000Z');
  assert.equal(row.skip_reason, null);
  assert.equal(row.send_claimed_at, null);
  assert.equal(row.sent_by, null);
  assert.equal(app.db.table('tc_messages').filter((r) => r.status === 'skipped').length, 0, 'no skip recorded');
  const passWrote = app.db
    .table('audit_log')
    .filter((a) => a.user_id === contract.NURTURE_SENDER_ACTOR && !/send_attempt$/.test(a.resource_type));
  assert.deepEqual(passWrote, [], 'the pass wrote nothing but sendMessage\'s own attempt row');
}

async function resumeAndSendLater(app, e, m) {
  const resumed = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/enrollments/${e.enrollment_id}/resume?office=roland`, {});
  assert.equal(resumed.status, 200, JSON.stringify(resumed.body));
  const row = app.db.table('tc_messages').find((r) => r.message_id === m.message_id);
  assert.equal(row.status, 'scheduled', 'approval kept on resume');
  // The existing resume rule re-planned the late email forward from "now"
  // (the first allowed instant at or after it — here, now itself).
  const at = new Date(row.scheduled_for);
  assert.notEqual(row.scheduled_for, '2026-12-01T15:00:00.000Z', 'its passed planned time moved');
  assert.ok(at.getTime() >= NOW.getTime(), `re-planned forward (${row.scheduled_for})`);
  const out = await run(at);
  assert.equal(out.sent, 1, JSON.stringify(out));
  assert.equal(posts(app).length, 1);
}

// ── FIX 1: the claim itself requires an active campaign ────────────────────

test('PAUSE committed after the pass selected and re-read its rows, before the claim → nothing sent; waits; resume sends it later', async (t) => {
  const app = await boot(t);
  const { e, m } = seed(app.db);
  landBefore(app.db, CLAIM, async () => {
    const r = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/enrollments/${e.enrollment_id}/pause?office=roland`, {});
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });
  const out = await run();
  assert.equal(out.sent, 0, JSON.stringify(out));
  assert.equal(out.paused, 1, 'counted as paused, not as a lost claim');
  assert.equal(out.lostClaim, 0);
  assert.equal(posts(app).length, 0, 'zero emails reached ACS');
  assert.equal(app.db.table('tc_nurture_enrollments')[0].status, 'paused');
  assertWaitingUntouched(app, m);

  // The next pass, still paused: nothing.
  const next = await run(new Date(NOW.getTime() + 15 * 60 * 1000));
  assert.equal(next.sent, 0);
  assert.equal(next.paused, 1);
  assert.equal(posts(app).length, 0);

  await resumeAndSendLater(app, e, m);
});

test('"PATIENT REPLIED" committed at the same instant → the same: nothing sent, waits, resume sends it later', async (t) => {
  const app = await boot(t);
  const { e, m } = seed(app.db);
  landBefore(app.db, CLAIM, async () => {
    const r = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/enrollments/${e.enrollment_id}/replied?office=roland`, {});
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });
  const out = await run();
  assert.equal(out.sent, 0, JSON.stringify(out));
  assert.equal(out.paused, 1);
  assert.equal(posts(app).length, 0);
  const enr = app.db.table('tc_nurture_enrollments')[0];
  assert.equal(enr.status, 'paused');
  assert.equal(enr.stop_reason, contract.NURTURE_PAUSE_PATIENT_REPLIED);
  assertWaitingUntouched(app, m);
  assert.equal((await run(new Date(NOW.getTime() + 15 * 60 * 1000))).sent, 0);
  await resumeAndSendLater(app, e, m);
});

// ── FIX 2: re-read just before the send ────────────────────────────────────

test('a PAUSE landing right after the pass selected its rows is caught by the re-read: sendMessage is never called', async (t) => {
  const app = await boot(t);
  const { e, m } = seed(app.db);
  // Lands as the due rows come back, so the pass's snapshot says "active".
  const hook = {
    regex: DUE,
    fn: async (text, params) => {
      app.db.overrides.splice(app.db.overrides.indexOf(hook), 1);
      const res = await app.db.query(text, params);
      const r = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/enrollments/${e.enrollment_id}/pause?office=roland`, {});
      assert.equal(r.status, 200);
      return res;
    },
  };
  app.db.overrides.push(hook);
  const out = await run();
  assert.equal(out.due, 1);
  assert.equal(out.paused, 1);
  assert.equal(out.attempted, 0, 'stopped before the send');
  assert.equal(posts(app).length, 0);
  assert.equal(app.db.table('audit_log').filter((a) => a.resource_type === 'tc_message.send_attempt').length, 0);
  assertWaitingUntouched(app, m);
});

test('a STOP or a CLOSED CASE landing after selection is caught by the re-read with the existing rules', async (t) => {
  const app = await boot(t);
  const a = seed(app.db, { email: 'stedi.a@example.test' });
  const b = seed(app.db, { email: 'stedi.b@example.test' });
  const hook = {
    regex: DUE,
    fn: async (text, params) => {
      app.db.overrides.splice(app.db.overrides.indexOf(hook), 1);
      const res = await app.db.query(text, params);
      // a: the TC stops the campaign (the route skips its emails itself).
      const r = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/enrollments/${a.e.enrollment_id}/stop?office=roland`, {
        reason: 'Patient asked us to stop',
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      // b: the case closes (accepted) without the status route's hook running.
      b.tcCase.status = 'accepted';
      return res;
    },
  };
  app.db.overrides.push(hook);
  const out = await run();
  assert.equal(out.attempted, 0, JSON.stringify(out));
  assert.equal(posts(app).length, 0);
  const rowOf = (m) => app.db.table('tc_messages').find((r) => r.message_id === m.message_id);
  assert.equal(rowOf(a.m).status, 'skipped');
  assert.equal(rowOf(a.m).skip_reason, 'stopped_by_user');
  assert.equal(rowOf(b.m).status, 'skipped');
  assert.equal(rowOf(b.m).skip_reason, 'case_terminal');
  const be = app.db.table('tc_nurture_enrollments').find((x) => x.enrollment_id === b.e.enrollment_id);
  assert.equal(be.status, 'stopped');
  assert.equal(be.stop_reason, 'case_terminal');
});

test('the store models the claim\'s condition: an active campaign claims, a paused one does not', async (t) => {
  const app = await boot(t);
  const { e } = seed(app.db);
  const claim = (id) =>
    app.db.query(
      `UPDATE tc_messages SET status = 'sending' WHERE office_id = $1 AND message_id = $2 AND status = 'scheduled'
        AND EXISTS (SELECT 1 FROM tc_nurture_enrollments e WHERE e.office_id = tc_messages.office_id AND e.enrollment_id = tc_messages.enrollment_id AND e.status = 'active')
        RETURNING message_id`,
      ['roland', id]
    );
  const id = app.db.table('tc_messages')[0].message_id;
  app.db.table('tc_nurture_enrollments').find((x) => x.enrollment_id === e.enrollment_id).status = 'paused';
  assert.equal((await claim(id)).rows.length, 0);
  app.db.table('tc_nurture_enrollments').find((x) => x.enrollment_id === e.enrollment_id).status = 'active';
  assert.equal((await claim(id)).rows.length, 1);
});
