'use strict';

/**
 * EL-2d — THE SCHEDULED NURTURE SENDER, end to end over the REAL send path:
 * messaging.sendMessage (every gate), the REAL email adapter, and a FAKE ACS
 * transport that records every request (routes/emailTestUtils.js). The
 * FakeTenantDb runs the actual SQL; the real-Postgres proof of the new column,
 * the CHECK, the claim and the selection queries is
 * scripts/tc-nurture-send-verify-queries.js.
 *
 * "Exactly one send" is measured where it matters: POSTs that reached ACS.
 *
 * Fixtures are the designated test patients only: roland "Test 2, Stedi"
 * (PatNum 12827) and valley "Stedi TestValley" (PatNum 7115). Addresses are
 * @example.test; the approver is a synthetic staff address.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const { bootEmailApp, resetEmailHarness, apiJson } = require('../../routes/emailTestUtils');
const registry = require('../../platform/registry');
const messaging = require('../messaging');
const consent = require('../messaging/consent');
const odOffices = require('../../config/odOffices');
const contract = require('../../tc/contract.gen.cjs');
const library = require('../tcEmailLibrary');
const { addressFromCase } = require('../messaging/address');
const activityFeed = require('../../routes/tc/activityFeed');
const sender = require('./sender');
const { TcNurtureSenderScheduler } = require('./scheduler');
const { officeSendState } = require('./state');

const TZ = 'America/Chicago';
const TENANT = Object.freeze({ tenant_id: 'T1', slug: 'carein', status: 'active' });
const ACTOR = contract.NURTURE_SENDER_ACTOR;
const APPROVER = 'coordinator@example.test';
const PHONE_ENV = 'TC_EMAIL_PRACTICE_PHONE_ROLAND';
/** Tuesday 2026-12-01 10:00 CST — inside the window. */
const NOW = new Date('2026-12-01T16:00:00.000Z');
const STEPS = library.sequenceFor('reactivation', 'crown');

const quiet = { log: console.log, warn: console.warn, error: console.error };
test.before(() => {
  console.log = () => {};
  console.warn = () => {};
});
test.after(() => Object.assign(console, quiet));

// ── harness ─────────────────────────────────────────────────────────────────

/** Office switches as the control plane serves them (mirrored into office_setting). */
function switches(t, map) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) => (map[key] ? { value: map[key] } : null);
  t.after(() => {
    registry.getPlatformSetting = orig;
  });
}

const ALL_ON = Object.freeze({
  tc_nurture_enabled: { roland: true, valley: true },
  tc_nurture_send_enabled: { roland: true, valley: true },
});

function withEnv(t, key, value) {
  const prev = process.env[key];
  if (value === null) delete process.env[key];
  else process.env[key] = value;
  t.after(() => {
    if (prev === undefined) delete process.env[key];
    else process.env[key] = prev;
  });
}

/** Boot the email harness with every switch ON for roland, the office phone set. */
async function boot(t, { now = NOW, sw = ALL_ON, env = {}, acsStatus } = {}) {
  withEnv(t, PHONE_ENV, '(918) 555-0100');
  const app = await bootEmailApp({ now, env, ...(acsStatus ? { acsStatus } : {}) });
  t.after(async () => {
    await app.close();
    resetEmailHarness();
  });
  switches(t, sw);
  return app;
}

function posts(app) {
  return app.acsCalls.filter((c) => c.method === 'POST');
}

/** A library campaign on a case, with emails seeded as Start + Approve leave them. */
function seedCampaign(db, { office = 'roland', caseOver = {}, enrollOver = {}, emails = [{}] } = {}) {
  const valley = office === 'valley';
  const tcCase = {
    case_id: randomUUID(),
    office_id: office,
    patient_name: valley ? 'Stedi TestValley' : 'Test 2, Stedi',
    phone: valley ? '(479) 555-0177' : '(918) 555-0142',
    email: valley ? 'stedi.valley@example.test' : 'stedi.test2@example.test',
    od_patient_id: valley ? 7115 : 12827,
    status: 'presented',
    nurture_unsubscribed: false,
    ...caseOver,
  };
  db.table('tc_cases').push(tcCase);
  const e = {
    enrollment_id: randomUUID(),
    case_id: tcCase.case_id,
    office_id: office,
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
    ...enrollOver,
  };
  db.table('tc_nurture_enrollments').push(e);
  const rows = emails.map((over, i) => {
    const stage = STEPS[i].stage;
    const row = {
      message_id: randomUUID(),
      office_id: office,
      case_id: tcCase.case_id,
      direction: 'outbound',
      channel: 'email',
      to_address: addressFromCase('email', tcCase),
      from_address: null,
      body: `Hi Stedi,\n\nA note about step ${i + 1}. Questions? Just reply.`,
      subject: `A note from the office (${i + 1})`,
      template_id: contract.libraryTemplateId('crown', stage, 'A'),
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
      scheduled_for: '2026-12-01T15:00:00.000Z', // 09:00 CST today: due
      approved_by: APPROVER,
      approved_at: '2026-11-21T16:00:00.000Z',
      skip_reason: null,
      skipped_by: null,
      skipped_at: null,
      enrollment_id: e.enrollment_id,
      touch_key: stage,
      consent_blocked_hint: null,
      send_claimed_at: null,
      unsubscribe_token_hash: null,
      ...over,
    };
    db.table('tc_messages').push(row);
    return row;
  });
  return { tcCase, e, rows };
}

function run(now = NOW, office = 'roland') {
  return sender.runForOffice({ tenant: TENANT, office, now, tz: TZ });
}

/** A scheduler over the harness's registry (the mirror serves office_setting). */
function scheduler(now, tenants = [TENANT]) {
  return new TcNurtureSenderScheduler({
    now,
    registry: {
      listTenants: async () => tenants,
      getEnabledModules: async () => ['tc'],
      listOfficeSettings: (slug) => registry.listOfficeSettings(slug),
    },
  });
}

/** Every table's rows, deep-copied: the "nothing changed" yardstick. */
function snapshot(db) {
  return JSON.stringify([...db.tables.entries()].map(([k, v]) => [k, v]));
}

// ── the happy path ──────────────────────────────────────────────────────────

test('a due approved email is sent ONCE, exactly as approved, through sendMessage — and recorded', async (t) => {
  const app = await boot(t);
  const { rows, e } = seedCampaign(app.db);
  const [m] = rows;
  const out = await run();
  assert.equal(out.sent, 1, JSON.stringify(out));
  assert.equal(posts(app).length, 1);
  // The bytes that went out are the stored approved subject and body.
  const sent = posts(app)[0].body;
  assert.equal(sent.content.subject, m.subject);
  assert.match(sent.content.plainText, /A note about step 1\. Questions\? Just reply\./);
  assert.deepEqual(sent.recipients.to.map((r) => r.address), [m.to_address]);
  assert.match(sent.content.html, /unsubscribe/i, 'the footer and unsubscribe link the adapter requires');
  // The row: sent by the system actor, approval kept, claim stamped.
  const row = app.db.table('tc_messages').find((r) => r.message_id === m.message_id);
  assert.equal(row.status, 'sent');
  assert.equal(row.sent_by, ACTOR);
  assert.equal(row.approved_by, APPROVER);
  assert.ok(row.send_claimed_at instanceof Date);
  // The trail: attempt, sent, and the automatic-send row naming the approver. Ids only.
  const audits = app.db.table('audit_log').filter((a) => a.resource_id === m.message_id);
  assert.deepEqual(
    audits.map((a) => a.resource_type),
    ['tc_message.send_attempt', 'tc_message.sent', 'tc_message.auto_sent']
  );
  for (const a of audits) assert.equal(a.user_id, ACTOR);
  const auto = audits.find((a) => a.resource_type === 'tc_message.auto_sent');
  assert.equal(auto.source_ref, `approved_by:${APPROVER}|approved_at:2026-11-21T16:00:00.000Z`);
  assert.equal(auto.office, 'roland');
  for (const a of app.db.table('audit_log')) {
    assert.doesNotMatch(JSON.stringify(a), /Stedi|stedi\.test2|A note about/, 'no PHI in the trail');
  }
  // The Activity feed shows who approved it.
  const item = activityFeed.mapMessage(() => 'case', false)(row);
  assert.equal(item.actor.display, `Sent automatically · approved by ${APPROVER} on Nov 21, 2026`);
  assert.equal(item.actor.system, true);
  // A second run sends nothing more.
  const again = await run(new Date(NOW.getTime() + 15 * 60 * 1000));
  assert.equal(again.sent, 0);
  assert.equal(posts(app).length, 1);
  assert.ok(e.enrollment_id);
});

test('the last waiting email sent automatically completes the campaign', async (t) => {
  const app = await boot(t);
  const { e } = seedCampaign(app.db);
  await run();
  assert.equal(app.db.table('tc_nurture_enrollments').find((x) => x.enrollment_id === e.enrollment_id).status, 'completed');
});

test('not yet due → nothing; due later in the day → sent then', async (t) => {
  const app = await boot(t);
  seedCampaign(app.db, { emails: [{ scheduled_for: '2026-12-01T20:00:00.000Z' }] }); // 14:00 CST
  assert.equal((await run()).due, 0);
  assert.equal(posts(app).length, 0);
  assert.equal((await run(new Date('2026-12-01T20:00:00.000Z'))).sent, 1);
});

// ── the window ──────────────────────────────────────────────────────────────

test('due outside the window WAITS (07:59, 17:00, Saturday, a holiday) and sends at the next opening — never skipped', async (t) => {
  const app = await boot(t);
  const { rows } = seedCampaign(app.db, { emails: [{ scheduled_for: '2026-11-25T15:00:00.000Z' }] }); // Wed before Thanksgiving
  const before = snapshot(app.db);
  for (const iso of [
    '2026-11-25T23:00:00.000Z', // Wed 17:00 CST
    '2026-11-26T16:00:00.000Z', // Thanksgiving 10:00
    '2026-11-28T16:00:00.000Z', // Saturday
    '2026-11-30T13:59:00.000Z', // Mon 07:59 CST
  ]) {
    const out = await run(new Date(iso));
    assert.ok(out.window, `${iso} closed`);
    assert.equal(out.due, 0, 'nothing is even read outside the window');
  }
  assert.equal(snapshot(app.db), before, 'not a row changed');
  assert.equal(posts(app).length, 0);
  const out = await run(new Date('2026-11-30T14:00:00.000Z')); // Mon 08:00 CST
  assert.equal(out.sent, 1);
  assert.equal(app.db.table('tc_messages').find((r) => r.message_id === rows[0].message_id).status, 'sent');
});

// ── the re-checks at send time ──────────────────────────────────────────────

test('a PAUSED campaign: the row stays scheduled and nothing is sent', async (t) => {
  const app = await boot(t);
  const { rows } = seedCampaign(app.db, { enrollOver: { status: 'paused', stop_reason: 'patient_replied' } });
  const out = await run();
  assert.equal(out.paused, 1);
  assert.equal(posts(app).length, 0);
  assert.equal(app.db.table('tc_messages')[0].status, 'scheduled');
  assert.equal(rows[0].approved_by, APPROVER);
});

test('a STOPPED campaign with a row still scheduled: skipped with the existing reason, nothing sent', async (t) => {
  const app = await boot(t);
  const a = seedCampaign(app.db, { enrollOver: { status: 'stopped', stop_reason: 'Patient asked us to stop' } });
  const b = seedCampaign(app.db, { enrollOver: { status: 'stopped', stop_reason: 'opted_out' } });
  const out = await run();
  assert.equal(out.skipped, 2);
  assert.equal(posts(app).length, 0);
  const row = (id) => app.db.table('tc_messages').find((r) => r.message_id === id);
  assert.equal(row(a.rows[0].message_id).status, 'skipped');
  assert.equal(row(a.rows[0].message_id).skip_reason, 'stopped_by_user');
  assert.equal(row(b.rows[0].message_id).skip_reason, 'opted_out');
  assert.equal(row(a.rows[0].message_id).skipped_by, ACTOR);
});

test('a TERMINAL case: the existing rule stops the campaign (case_terminal) and skips its emails', async (t) => {
  const app = await boot(t);
  const { rows, e } = seedCampaign(app.db, { caseOver: { status: 'accepted' }, emails: [{}, { scheduled_for: '2026-12-10T16:00:00.000Z' }] });
  await run();
  assert.equal(posts(app).length, 0);
  const enr = app.db.table('tc_nurture_enrollments').find((x) => x.enrollment_id === e.enrollment_id);
  assert.equal(enr.status, 'stopped');
  assert.equal(enr.stop_reason, 'case_terminal');
  for (const m of rows) {
    const r = app.db.table('tc_messages').find((x) => x.message_id === m.message_id);
    assert.equal(r.status, 'skipped');
    assert.equal(r.skip_reason, 'case_terminal');
  }
  assert.ok(app.db.table('tc_case_events').some((ev) => ev.type === 'nurture_stopped' && ev.actor === ACTOR));
});

test('UNSUBSCRIBED (opt-out row, or the case flag): skipped opted_out, campaign stopped, nothing reached ACS', async (t) => {
  const app = await boot(t);
  const a = seedCampaign(app.db);
  app.db.table('tc_contact_consent').push({
    consent_id: randomUUID(),
    office_id: 'roland',
    channel: 'email',
    address: a.rows[0].to_address,
    state: 'opted_out',
    source: 'unsubscribe_link',
    note: null,
    updated_by: 'system:unsubscribe',
    updated_at: new Date(),
  });
  const b = seedCampaign(app.db, {
    caseOver: { email: 'stedi.other@example.test', nurture_unsubscribed: true },
  });
  const out = await run();
  assert.equal(out.optedOut, 2, JSON.stringify(out));
  assert.equal(posts(app).length, 0);
  for (const c of [a, b]) {
    const r = app.db.table('tc_messages').find((x) => x.message_id === c.rows[0].message_id);
    assert.equal(r.status, 'skipped');
    assert.equal(r.skip_reason, 'opted_out');
    const enr = app.db.table('tc_nurture_enrollments').find((x) => x.enrollment_id === c.e.enrollment_id);
    assert.equal(enr.status, 'stopped');
    assert.equal(enr.stop_reason, 'opted_out');
  }
  assert.ok(app.db.table('audit_log').some((x) => /send_blocked\.consent_opted_out/.test(x.resource_type)));
});

test('CAP DEFERRAL: an email sent by hand yesterday holds today\'s (48h gap) — it waits, then sends; never skipped', async (t) => {
  const app = await boot(t);
  const { tcCase, rows } = seedCampaign(app.db);
  app.db.table('tc_messages').push({
    message_id: randomUUID(),
    office_id: 'roland',
    case_id: tcCase.case_id,
    enrollment_id: null,
    direction: 'outbound',
    channel: 'email',
    status: 'sent',
    sent_by: 'tc@carein.ai',
    sent_at: '2026-11-30T17:00:00.000Z', // yesterday, by hand
    created_at: '2026-11-30T16:59:00.000Z',
    send_claimed_at: null,
  });
  const out = await run();
  assert.equal(out.deferred, 1);
  assert.equal(posts(app).length, 0);
  assert.equal(app.db.table('tc_messages').find((r) => r.message_id === rows[0].message_id).status, 'scheduled');
  // The existing cap logic (engine.capCheck) counts the 48h gap in LOCAL
  // DAYS: later today it still waits; Wednesday is two local days on, and it sends.
  assert.equal((await run(new Date('2026-12-01T21:00:00.000Z'))).deferred, 1);
  assert.equal(posts(app).length, 0);
  assert.equal((await run(new Date('2026-12-02T16:00:00.000Z'))).sent, 1);
});

test('CAP DEFERRAL: three emails out on the case this week holds a fourth (rolling 7 days)', async (t) => {
  const app = await boot(t);
  const { tcCase } = seedCampaign(app.db);
  for (const day of ['2026-11-25', '2026-11-27', '2026-11-29']) {
    app.db.table('tc_messages').push({
      message_id: randomUUID(),
      office_id: 'roland',
      case_id: tcCase.case_id,
      enrollment_id: null,
      direction: 'outbound',
      channel: 'sms',
      status: 'delivered',
      sent_at: `${day}T17:00:00.000Z`,
      created_at: `${day}T17:00:00.000Z`,
    });
  }
  assert.equal((await run()).deferred, 1);
  assert.equal(posts(app).length, 0);
});

test('ADDRESS CHANGED or removed after approval: not sent, left exactly as approved, surfaced as a problem', async (t) => {
  const app = await boot(t);
  const a = seedCampaign(app.db);
  a.tcCase.email = 'stedi.new@example.test';
  const b = seedCampaign(app.db);
  b.tcCase.email = null;
  const before = JSON.stringify(app.db.table('tc_messages'));
  const out = await run();
  assert.equal(out.problems, 2);
  assert.equal(posts(app).length, 0);
  assert.equal(JSON.stringify(app.db.table('tc_messages')), before, 'rows untouched');
  assert.equal(sender.sendProblemOf(a.rows[0], a.tcCase), 'address_changed');
  assert.equal(sender.sendProblemOf(b.rows[0], b.tcCase), 'address_changed');
  // The outbox says so on the email.
  const r = await apiJson(app.baseUrl, 'GET', '/api/tc/nurture/outbox?office=roland');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const problems = r.body.campaigns.flatMap((c) => c.emails.map((x) => x.sendProblem));
  assert.deepEqual(problems, ['address_changed', 'address_changed']);
});

test('INCOMPLETE IDENTITY (no office phone): scheduled sending is off for the office — nothing sent, nothing skipped', async (t) => {
  const app = await boot(t);
  withEnv(t, PHONE_ENV, null);
  seedCampaign(app.db);
  const before = snapshot(app.db);
  assert.deepEqual(await officeSendState(registry, 'carein', 'roland'), { on: false, reason: 'identity_incomplete' });
  const r = await scheduler(() => NOW).runNow();
  assert.deepEqual(r.offices.find((o) => o.office === 'roland'), { office: 'roland', off: 'identity_incomplete' });
  assert.equal(posts(app).length, 0);
  assert.equal(snapshot(app.db), before);
});

test('TRANSPORT FAILURE: the row is failed with its error and is never retried', async (t) => {
  const app = await boot(t, { acsStatus: 'Failed' });
  const { rows } = seedCampaign(app.db);
  const out = await run();
  assert.equal(out.failed, 1, JSON.stringify(out));
  const row = app.db.table('tc_messages').find((r) => r.message_id === rows[0].message_id);
  assert.equal(row.status, 'failed');
  assert.ok(row.error);
  const n = posts(app).length;
  for (let k = 1; k <= 4; k++) await run(new Date(NOW.getTime() + k * 15 * 60 * 1000));
  assert.equal(posts(app).length, n, 'no retry');
});

// ── crash after claim: needs review, never automatic ────────────────────────

test('CRASH AFTER CLAIM: a row left in sending is never re-sent; it is "needs review" until a person chooses', async (t) => {
  const app = await boot(t);
  const { rows, e } = seedCampaign(app.db, { emails: [{}, { scheduled_for: '2026-12-10T16:00:00.000Z' }] });
  const stuck = app.db.table('tc_messages').find((r) => r.message_id === rows[0].message_id);
  Object.assign(stuck, { status: 'sending', sent_by: ACTOR, send_claimed_at: new Date(NOW.getTime() - 30 * 60 * 1000) });
  for (let k = 0; k < 8; k++) await run(new Date(NOW.getTime() + k * 15 * 60 * 1000));
  assert.equal(posts(app).length, 0, 'never re-sent automatically');
  assert.equal(stuck.status, 'sending');

  const outbox = await apiJson(app.baseUrl, 'GET', '/api/tc/nurture/outbox?office=roland');
  const email = outbox.body.campaigns[0].emails.find((x) => x.message.messageId === stuck.message_id);
  assert.equal(email.needsReview, true);
  const campaign = await apiJson(app.baseUrl, 'GET', `/api/tc/nurture/enrollments/${e.enrollment_id}/campaign?office=roland`);
  assert.equal(campaign.body.emails.find((x) => x.message.messageId === stuck.message_id).needsReview, true);

  const marked = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/messages/${stuck.message_id}/review?office=roland`, {
    action: 'mark_sent',
  });
  assert.equal(marked.status, 200, JSON.stringify(marked.body));
  assert.equal(marked.body.message.status, 'sent');
  assert.equal(posts(app).length, 0, 'marking sent sends nothing');
  const a = app.db.table('audit_log').find((x) => x.resource_type === 'tc_message.review_marked_sent');
  assert.equal(a.prior_state, 'sending');
  assert.equal(a.user_id, 'tc@carein.ai');
});

test('"Send again" returns a stuck row to a draft (approval and claim cleared); a fresh claim cannot be settled', async (t) => {
  const app = await boot(t);
  const { rows } = seedCampaign(app.db, { emails: [{}, {}] });
  const [old, fresh] = rows.map((m) => app.db.table('tc_messages').find((r) => r.message_id === m.message_id));
  Object.assign(old, { status: 'sending', sent_by: ACTOR, send_claimed_at: new Date(NOW.getTime() - 60 * 60 * 1000) });
  Object.assign(fresh, { status: 'sending', sent_by: ACTOR, send_claimed_at: new Date(NOW.getTime() - 60 * 1000) });
  const again = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/messages/${old.message_id}/review?office=roland`, {
    action: 'send_again',
  });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(old.status, 'draft');
  assert.equal(old.approved_by, null);
  assert.equal(old.send_claimed_at, null);
  assert.equal(old.sent_by, null);
  const live = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/messages/${fresh.message_id}/review?office=roland`, {
    action: 'send_again',
  });
  assert.equal(live.status, 409);
  assert.equal(live.body.code, 'MESSAGE_NOT_STUCK');
  const bad = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/messages/${fresh.message_id}/review?office=roland`, {
    action: 'resend_now',
  });
  assert.equal(bad.status, 400);
  const valley = await apiJson(app.baseUrl, 'POST', `/api/tc/nurture/messages/${old.message_id}/review?office=valley`, {
    action: 'mark_sent',
  });
  assert.equal(valley.status, 409);
  assert.equal(valley.body.code, 'OFFICE_MISMATCH');
  assert.equal(posts(app).length, 0);
});

// ── races ───────────────────────────────────────────────────────────────────

test('DOUBLE RUN and TWO RUNNERS at once: exactly one email reaches ACS', async (t) => {
  const app = await boot(t);
  seedCampaign(app.db);
  const [a, b] = await Promise.all([run(), run()]);
  assert.equal(a.sent + b.sent, 1, JSON.stringify([a, b]));
  assert.equal(a.lostClaim + b.lostClaim, 1);
  assert.equal(posts(app).length, 1);
  // The in-process guard on one scheduler, too.
  const s = scheduler(() => NOW);
  const [r1, r2] = await Promise.all([s.runNow(), s.runNow()]);
  assert.ok([r1.skipped, r2.skipped].includes('ALREADY_RUNNING'));
  assert.equal(posts(app).length, 1);
});

test('UNAPPROVE + EDIT landing between selection and the send: nothing is sent', async (t) => {
  const app = await boot(t);
  const { rows } = seedCampaign(app.db);
  const m = app.db.table('tc_messages').find((r) => r.message_id === rows[0].message_id);
  // The first read sendMessage makes of the row (after the pass selected it):
  // a person unapproves and edits it right then.
  const re = /^SELECT .* FROM tc_messages WHERE office_id = \$1 AND message_id = \$2$/;
  const hook = {
    regex: re,
    fn: (text, params) => {
      app.db.overrides.splice(app.db.overrides.indexOf(hook), 1);
      Object.assign(m, { status: 'draft', approved_by: null, approved_at: null, body: 'Edited after approval' });
      return app.db.query(text, params);
    },
  };
  app.db.overrides.push(hook);
  const out = await run();
  assert.equal(out.sent, 0);
  assert.equal(out.lostClaim, 1);
  assert.equal(posts(app).length, 0);
  assert.equal(m.status, 'draft');
});

test('UNAPPROVE + RE-APPROVE landing between sendMessage\'s checks and its claim: the claim matches nothing', async (t) => {
  const app = await boot(t);
  const { rows } = seedCampaign(app.db);
  const m = app.db.table('tc_messages').find((r) => r.message_id === rows[0].message_id);
  const hook = {
    regex: /^UPDATE tc_messages SET status = 'sending'/,
    fn: (text, params) => {
      app.db.overrides.splice(app.db.overrides.indexOf(hook), 1);
      // Unapproved, edited, and approved again by someone else a moment later.
      Object.assign(m, { body: 'Edited', approved_by: 'other@example.test', approved_at: '2026-12-01T15:59:00.000Z' });
      return app.db.query(text, params);
    },
  };
  app.db.overrides.push(hook);
  const out = await run();
  assert.equal(out.sent, 0);
  assert.equal(posts(app).length, 0);
  assert.equal(m.status, 'scheduled', 'the new approval waits for the next run');
  assert.equal((await run(new Date(NOW.getTime() + 15 * 60 * 1000))).sent, 1, 'the NEW approval sends on its own merits');
});

// ── ceilings ────────────────────────────────────────────────────────────────

test('PER-RUN CEILING: 30 due → 25 this run, 5 the next', async (t) => {
  const app = await boot(t);
  for (let i = 0; i < 30; i++) seedCampaign(app.db, { caseOver: { email: `stedi.${i}@example.test` } });
  const first = await run();
  assert.equal(first.sent, 25);
  assert.equal(first.ceiling, 'run');
  const second = await run(new Date(NOW.getTime() + 15 * 60 * 1000));
  assert.equal(second.sent, 5);
  assert.equal(second.ceiling, null);
  assert.equal(posts(app).length, 30);
});

test('PER-DAY CEILING: 199 automatic claims already today → one more, then it waits for tomorrow', async (t) => {
  const app = await boot(t);
  for (let i = 0; i < 199; i++) {
    app.db.table('tc_messages').push({
      message_id: randomUUID(),
      office_id: 'roland',
      case_id: null,
      status: 'sent',
      sent_by: ACTOR,
      send_claimed_at: new Date(NOW.getTime() - 60 * 60 * 1000),
    });
  }
  for (let i = 0; i < 3; i++) seedCampaign(app.db, { caseOver: { email: `stedi.d${i}@example.test` } });
  const out = await run();
  assert.equal(out.sent, 1);
  assert.equal(out.ceiling, 'day');
  assert.equal((await run(new Date(NOW.getTime() + 15 * 60 * 1000))).ceiling, 'day');
  assert.equal(posts(app).length, 1);
  // Tomorrow (Wed 08:00 CST) the count starts again.
  assert.equal((await run(new Date('2026-12-02T14:00:00.000Z'))).sent, 2);
});

// ── isolation, failure containment, channel ─────────────────────────────────

test('CROSS-OFFICE: a roland run never touches valley; valley sends only under its own office, and only when on', async (t) => {
  const app = await boot(t, { env: { ACS_EMAIL_FROM_VALLEY: 'donotreply@valley.example.test' } });
  withEnv(t, 'TC_EMAIL_PRACTICE_PHONE_VALLEY', '(479) 555-0100');
  const v = seedCampaign(app.db, { office: 'valley' });
  const r = seedCampaign(app.db);
  await run(NOW, 'roland');
  assert.equal(app.db.table('tc_messages').find((x) => x.message_id === v.rows[0].message_id).status, 'scheduled');
  assert.equal(posts(app).length, 1);
  assert.deepEqual(posts(app)[0].body.recipients.to.map((x) => x.address), [r.rows[0].to_address]);
  assert.equal(posts(app)[0].body.senderAddress, 'donotreply@roland.example.test');
  // Valley switched OFF: the scheduler leaves its row alone.
  switches(t, { tc_nurture_enabled: { roland: true, valley: true }, tc_nurture_send_enabled: { roland: true } });
  await scheduler(() => new Date(NOW.getTime() + 15 * 60 * 1000)).runNow();
  assert.equal(app.db.table('tc_messages').find((x) => x.message_id === v.rows[0].message_id).status, 'scheduled');
  assert.equal(posts(app).length, 1);
  // Switched ON: valley's own sender address.
  switches(t, ALL_ON);
  await scheduler(() => new Date(NOW.getTime() + 30 * 60 * 1000)).runNow();
  assert.equal(posts(app).length, 2);
  assert.equal(posts(app)[1].body.senderAddress, 'donotreply@valley.example.test');
  assert.deepEqual(posts(app)[1].body.recipients.to.map((x) => x.address), [v.rows[0].to_address]);
});

test('ONE ROW\'S FAILURE never stops the pass for the others', async (t) => {
  const app = await boot(t);
  const bad = seedCampaign(app.db, { caseOver: { email: 'stedi.bad@example.test' } });
  seedCampaign(app.db, { caseOver: { email: 'stedi.good@example.test' } });
  app.db.onQuery(/WHERE office_id = \$1 AND case_id = \$2 AND direction = 'outbound'/, (_text, params) => {
    if (params[1] === bad.tcCase.case_id) throw new Error('boom');
    return { rows: [] };
  });
  const out = await run();
  assert.equal(out.errors, 1);
  assert.equal(out.sent, 1);
  assert.equal(posts(app).length, 1);
});

test('a failed read of the office fails THAT office closed; the next office still runs', async (t) => {
  const app = await boot(t, { env: { ACS_EMAIL_FROM_VALLEY: 'donotreply@valley.example.test' } });
  withEnv(t, 'TC_EMAIL_PRACTICE_PHONE_VALLEY', '(479) 555-0100');
  seedCampaign(app.db);
  seedCampaign(app.db, { office: 'valley' });
  app.db.onQuery(/status = 'scheduled' AND scheduled_for <= \$2/, (_text, params) => {
    if (params[0] === 'roland') throw new Error('read failed');
    return { rows: app.db.table('tc_messages').filter((r) => r.office_id === params[0] && r.status === 'scheduled') };
  });
  const r = await scheduler(() => NOW).runNow();
  assert.equal(r.offices.find((o) => o.office === 'roland').error, 'read failed');
  assert.equal(r.offices.find((o) => o.office === 'valley').sent, 1);
  assert.equal(posts(app).length, 1);
});

test('EMAIL ONLY: a scheduled SMS row is left untouched and counted', async (t) => {
  const app = await boot(t);
  const { rows } = seedCampaign(app.db, { emails: [{ channel: 'sms', template_id: null, subject: null }] });
  const before = JSON.stringify(app.db.table('tc_messages'));
  const out = await run();
  assert.equal(out.smsUntouched, 1);
  assert.equal(posts(app).length, 0);
  assert.equal(JSON.stringify(app.db.table('tc_messages')), before);
  assert.equal(rows[0].status, 'scheduled');
});

// ── dark by default ─────────────────────────────────────────────────────────

test('DARK: with scheduled sending OFF, a full simulated week — every 15 minutes — sends nothing, skips nothing, changes nothing', async (t) => {
  const app = await boot(t);
  // Everything that could happen in a week is seeded: due, paused, stopped, terminal, opted out.
  seedCampaign(app.db, { emails: [{}, { scheduled_for: '2026-12-03T16:00:00.000Z' }] });
  seedCampaign(app.db, { enrollOver: { status: 'paused' } });
  seedCampaign(app.db, { enrollOver: { status: 'stopped', stop_reason: 'opted_out' } });
  seedCampaign(app.db, { caseOver: { status: 'lost' } });
  seedCampaign(app.db, { caseOver: { nurture_unsubscribed: true } });
  const before = snapshot(app.db);
  const variants = [
    { name: 'no row', sw: { tc_nurture_enabled: { roland: true } } },
    { name: 'false', sw: { tc_nurture_enabled: { roland: true }, tc_nurture_send_enabled: { roland: false } } },
    { name: 'nurture off', sw: { tc_nurture_send_enabled: { roland: true } } },
  ];
  for (const v of variants) {
    switches(t, v.sw);
    const start = new Date('2026-11-30T06:00:00.000Z'); // Mon 00:00 CST
    for (let k = 0; k < 7 * 24 * 4; k++) {
      await scheduler(() => new Date(start.getTime() + k * 15 * 60 * 1000)).runNow();
    }
    assert.equal(posts(app).length, 0, v.name);
    assert.equal(snapshot(app.db), before, `${v.name}: zero sends, zero skips, zero status changes`);
  }
});

test('DARK: the break-glass (TC_NURTURE_SEND_ENABLED=false) and email off also send nothing', async (t) => {
  const app = await boot(t);
  seedCampaign(app.db);
  const before = snapshot(app.db);
  withEnv(t, 'TC_NURTURE_SEND_ENABLED', 'false');
  assert.equal((await scheduler(() => NOW).runNow()).skipped, 'KILLED_BY_ENV');
  assert.deepEqual(await officeSendState(registry, 'carein', 'roland'), { on: false, reason: 'killed' });
  delete process.env.TC_NURTURE_SEND_ENABLED; // the withEnv above restores it
  withEnv(t, 'ACS_EMAIL_FROM_ROLAND', null);
  const r = await scheduler(() => NOW).runNow();
  assert.deepEqual(r.offices, [
    { office: 'roland', off: 'email_off' },
    { office: 'valley', off: 'email_off' },
  ]);
  assert.equal(posts(app).length, 0);
  assert.equal(snapshot(app.db), before);
});

test('the screens: automaticSending + its reason come from the sender\'s own answer', async (t) => {
  const app = await boot(t, { sw: { tc_nurture_enabled: { roland: true } } });
  const { e } = seedCampaign(app.db);
  let r = await apiJson(app.baseUrl, 'GET', '/api/tc/nurture/outbox?office=roland');
  assert.equal(r.body.automaticSending, false);
  assert.equal(r.body.automaticSendingReason, 'switched_off');
  switches(t, ALL_ON);
  r = await apiJson(app.baseUrl, 'GET', `/api/tc/nurture/enrollments/${e.enrollment_id}/campaign?office=roland`);
  assert.equal(r.body.automaticSending, true);
  assert.equal(r.body.automaticSendingReason, null);
});

// ── the scheduler's shape ───────────────────────────────────────────────────

test('scheduler: every 15 minutes, no pass at boot, killed arms nothing, an ambiguous tenant is refused', async (t) => {
  const s = new TcNurtureSenderScheduler({ now: () => NOW });
  /** @type {Array<{ schedule: string, timezone: string }>} */
  const jobs = [];
  let ran = 0;
  s.runNow = async () => {
    ran += 1;
    return { offices: [], at: '' };
  };
  s.createJob = (schedule, timezone) => {
    jobs.push({ schedule, timezone });
    return { stop() {} };
  };
  assert.equal(s.start(), true);
  assert.deepEqual(jobs, [{ schedule: '*/15 * * * *', timezone: TZ }]);
  assert.equal(ran, 0, 'no pass at boot');
  s.stop();
  withEnv(t, 'TC_NURTURE_SEND_ENABLED', 'false');
  assert.equal(s.start(), false);
  delete process.env.TC_NURTURE_SEND_ENABLED; // the withEnv above restores it
  const amb = scheduler(() => NOW, [TENANT, { tenant_id: 'T2', slug: 'acme', status: 'active' }]);
  assert.equal((await amb.runNow()).skipped, 'AMBIGUOUS_TC_TENANT');
});

// ── no Open Dental, one send path ───────────────────────────────────────────

test('NO OPEN DENTAL: a full send never reaches an OD client or the OD consent reader', async (t) => {
  const app = await boot(t);
  const hits = { od: 0, consent: 0 };
  const orig = odOffices.getOdOffice;
  odOffices.getOdOffice = () => {
    hits.od += 1;
    throw new Error('EL-2d must not reach Open Dental');
  };
  t.after(() => {
    odOffices.getOdOffice = orig;
  });
  consent.setOdPatientReaderForTests(async () => {
    hits.consent += 1;
    throw new Error('EL-2d must not read OD consent');
  });
  seedCampaign(app.db);
  await scheduler(() => NOW).runNow();
  await apiJson(app.baseUrl, 'GET', '/api/tc/nurture/outbox?office=roland');
  assert.equal(posts(app).length, 1);
  assert.deepEqual(hits, { od: 0, consent: 0 });
});

test('source pins: the sender reaches no adapter, no OD, no AI, no SMS; only messaging may reach the email adapter', () => {
  const dir = __dirname;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'));
  assert.deepEqual(files.sort(), ['scheduler.js', 'sender.js', 'state.js', 'window.js']);
  const FORBIDDEN = [
    /require\(['"][^'"]*emailAdapter/,
    /require\(['"][^'"]*acs\//i,
    /require\(['"][^'"]*twilio/i,
    /\bgetAdapter\(/,
    /\.send\(\s*\{/,
    /sendEmail\(/,
    /apiGetRaw|apiPostRaw|apiPutRaw|apiDeleteRaw|apiPost\(|apiPut\(/,
    /getOdOffice|assertOfficeMatch|odPatientCache|readOdTextConsent|canMessage/,
    /require\(['"][^'"]*openDental/i,
    /require\(['"][^'"]*(openai|azureOpenAi|anthropic)/i,
    /channel === 'sms' \?/,
    /unifiedCallStore|normalizeCall/,
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const re of FORBIDDEN) assert.ok(!re.test(src), `${f} matches ${re}`);
  }
  // Only sender.js reaches the messaging service, and state.js only its
  // channel-readiness read (adapters/index isChannelEnabled — never a send).
  for (const f of ['scheduler.js', 'window.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /require\(['"]\.\.\/messaging/);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'state.js'), 'utf8'), /sendMessage|\.send\(/);

  // The modules allowed to reach the email adapter (require it, or call
  // getAdapter): the messaging layer only. The sender is not one of them.
  const BACKEND = path.join(__dirname, '..', '..');
  const callers = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js') && !e.name.endsWith('.test.js')) {
        const src = fs.readFileSync(p, 'utf8');
        if (/require\([^)]*emailAdapter[^)]*\)|\bgetAdapter\(/.test(src)) callers.push(path.relative(BACKEND, p).replace(/\\/g, '/'));
      }
    }
  };
  walk(BACKEND);
  assert.deepEqual(callers.sort(), [
    'services/messaging/adapters/index.js',
    'services/messaging/index.js',
    'services/messaging/referralLetter.js',
    'services/messaging/referralPageCode.js',
  ]);
});
