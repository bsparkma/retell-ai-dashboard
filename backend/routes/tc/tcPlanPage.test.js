'use strict';

/**
 * CB-P1 — the patient's treatment plan page, end to end over HTTP: the
 * coordinator's routes (/api/tc/cases/:caseId/plan-pages…) and the ASSEMBLED
 * public router (routes/planPageWebhooks.js) driven by the shared secure-access
 * engine, with a FAKE ACS (every request's bytes recorded), the in-memory
 * control-plane index and a fake media store.
 *
 *   S  send: snapshot frozen at send, one link email (no PHI in it), hashes
 *      only, the index registered, the case moved forward to Presented
 *   F  frozen: a later edit of the consult or the plan does not change a sent page
 *   R  refusals, by name, and nothing written or sent
 *   V  re-send: a new version; the older one superseded, its link and session dead
 *   T  the status move is forward only
 *   E  the email is not accepted → nothing persisted, an ERROR audit row
 *   K  revoke: the link stops, its sessions die, idempotent, case-scoped
 *   O  office isolation
 *   W  preview: the same snapshot, the same renderer
 *   C  the code: only to the version's address, transactional, limits, kill, lock
 *   P  the page: every section, no presenter notes, no gallery title; views counted
 *   X  session scope: never another version, case (a family member at the same
 *      address) or office
 *   N  every dead link answers one calm page, byte for byte
 *   I  photos: only this snapshot's gallery ids, session-checked, audited, no-store
 *   H  headers on every response class
 *   A  audit and logs carry no address, token, code or wording
 *   U  the link email's unsubscribe link records an opt-out
 *
 * Fixtures only: roland 12827 "Test 2, Stedi", valley 7115; @example.test.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');

const { api, auditRows } = require('./tcTestUtils');
const contract = require('../../tc/contract.gen.cjs');
const pageRouter = require('../planPageWebhooks');
const pageAccess = require('../planPageAccess');
const {
  PAGE,
  PATIENT_EMAIL,
  SECRET_NOTES,
  GALLERY_TITLE,
  PERSONAL_NOTE,
  NEXT_STEP,
  PHOTO,
  bootPlanApp,
  ok,
  readyCase,
  sendPlan,
  linkOf,
  codeOf,
  page,
  cookieOf,
  openWithCode,
} = require('./planPageTestUtils');

const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'";
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** A movable clock, shared by the two routers and the link index. */
function clockAt(iso) {
  const c = { t: new Date(iso) };
  c.now = () => new Date(c.t.getTime());
  c.advance = (ms) => {
    c.t = new Date(c.t.getTime() + ms);
  };
  return c;
}

async function boot(t, opts = {}) {
  const clock = opts.clock || clockAt('2026-12-07T16:00:00.000Z');
  const app = await bootPlanApp({ now: clock.now, ...opts });
  t.after(() => app.close());
  return Object.assign(app, { clock });
}

const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const posts = (calls) => calls.filter((c) => c.method === 'POST');
const planRows = (db) => db.table('tc_plan_pages');
const caseRow = (db, caseId) => db.table('tc_cases').find((r) => r.case_id === caseId);

/**
 * Snapshot rollback for the in-memory store (BEGIN … ROLLBACK). (Fix round 1)
 * audit_log is NOT rolled back: audit() writes through its own connection,
 * so in Postgres its rows outlive the transaction — the simulation must too.
 */
function realTransactions(db) {
  let snapshot = null;
  db.onQuery(/^BEGIN$/, () => {
    snapshot = new Map([...db.tables].filter(([k]) => k !== 'audit_log').map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
    return { rows: [], rowCount: 0 };
  });
  db.onQuery(/^ROLLBACK$/, () => {
    if (snapshot) {
      for (const [k, rows] of snapshot) {
        const live = db.table(k);
        live.length = 0;
        live.push(...rows);
      }
    }
    return { rows: [], rowCount: 0 };
  });
}

// ── S ───────────────────────────────────────────────────────────────────────

test('S: send freezes the snapshot, emails one link (no PHI in it), stores hashes only, registers the index, moves the case to Presented', async (t) => {
  const app = await boot(t);
  const { caseId, galleryId } = await readyCase(app.baseUrl);
  const before = posts(app.acsCalls).length;
  const sent = await ok(await sendPlan(app.baseUrl, caseId, { recipient: '  Stedi.Test2@Example.TEST ' }));
  assert.equal(sent.page.version, 1);
  assert.equal(sent.page.state, 'live');
  assert.equal(sent.page.recipient, PATIENT_EMAIL, 'the corrected address, lowercased, is what was snapshotted');
  assert.equal(sent.page.viewCount, 0);
  assert.equal(sent.page.expiresAt, new Date(app.clock.t.getTime() + 30 * DAY).toISOString());
  assert.equal(sent.movedToPresented, true);
  assert.equal(sent.status.enabled, true);

  // ONE email, to the patient, with the link and an unsubscribe link — and nothing about the plan.
  const mails = posts(app.acsCalls).slice(before);
  assert.equal(mails.length, 1);
  const mail = mails[0].body;
  assert.deepEqual(mail.recipients.to, [{ address: PATIENT_EMAIL }]);
  assert.equal(mail.content.subject, 'Your treatment plan from Roland Family Dental');
  assert.ok(mail.headers['List-Unsubscribe'], 'a patient email carries its unsubscribe link');
  const { token, path } = linkOf(app.acsCalls);
  assert.match(path, /^\/api\/webhooks\/plan-page\/p\?t=/);
  for (const secret of ['Stedi', 'implant', 'titanium', '$', '12827', SECRET_NOTES, PERSONAL_NOTE, NEXT_STEP, GALLERY_TITLE]) {
    assert.ok(!mails[0].raw.includes(secret), `the link email does not carry ${JSON.stringify(secret)}`);
  }

  // The row: hashes only, the snapshot strict and free of private things.
  const rows = planRows(app.db);
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.token_hash, sha(token));
  assert.ok(!JSON.stringify(row).includes(token), 'the token itself is stored nowhere');
  assert.match(row.unsubscribe_token_hash, /^[0-9a-f]{64}$/);
  assert.equal(row.recipient_address, PATIENT_EMAIL);
  assert.equal(row.consult_version, 1);
  const content = contract.TcPlanPageContent.parse(JSON.parse(row.content));
  const raw = String(row.content);
  for (const secret of [SECRET_NOTES, GALLERY_TITLE, 'presenterNotes', '"title":"Gallery', 'Test 2', '12827']) {
    assert.ok(!raw.includes(secret), `the snapshot does not carry ${JSON.stringify(secret)}`);
  }
  assert.equal(content.personalNote, PERSONAL_NOTE);
  assert.deepEqual(content.gallery.map((g) => g.galleryId), [galleryId]);
  assert.equal(content.plan.totals.patientPortionCents, 300_000);
  assert.equal(content.investment.options.length, 2);
  assert.equal(content.investment.options[0].isPromo, true, 'special terms first');
  assert.equal(content.investment.options[0].monthlyCents, 25_000);
  assert.deepEqual(content.investment.payInFull, { cents: 285_000, savingsCents: 15_000, discountPercent: 5 });
  assert.equal(content.nextSteps.line, NEXT_STEP);
  assert.ok(content.welcome && content.education && content.ifWeWait.length === 1);
  assert.equal(content.office.name, 'Roland Family Dental');

  // The control-plane index: the link (expiring) and its unsubscribe link.
  const index = [...app.linkIndex.rows.entries()];
  const link = index.find(([h]) => h === sha(token));
  assert.ok(link && link[1].kind === 'plan_page' && link[1].expires_at, 'the plan link is registered and expires');
  assert.ok(index.some(([h, r]) => h === row.unsubscribe_token_hash && r.kind === 'unsubscribe'));

  // Forward to Presented through the existing transition, with its event.
  assert.equal(caseRow(app.db, caseId).status, 'presented');
  const ev = app.db.table('tc_case_events').filter((e) => e.case_id === caseId && e.type === 'status_change');
  assert.equal(ev.at(-1).description, 'pending_tc → presented: Treatment plan sent to the patient');

  // Audit: ids and slugs only.
  const created = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan_page' && a.action === 'CREATE');
  assert.equal(created.length, 1);
  assert.equal(created[0].resource_id, row.page_id);
  assert.equal(created[0].office, 'roland');
  assert.equal(created[0].source_ref, `case:${caseId}`);
  const moved = auditRows(app.db).filter((a) => a.resource_type === 'tc_case' && a.action === 'UPDATE' && a.prior_state === 'pending_tc');
  assert.equal(moved.length, 1);
});

// ── F ───────────────────────────────────────────────────────────────────────

test('F: a later consult or plan edit does not change the sent page', async (t) => {
  const app = await boot(t);
  const { caseId, consult } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { token, path } = linkOf(app.acsCalls);

  const { createdAt, createdBy, updatedAt, updatedBy, droppedBlocks, caseId: _c, officeId: _o, version, ...doc } = consult;
  await ok(
    await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/consult?office=roland`, {
      ...doc,
      personalNote: 'A NEW note written after the send',
      nextStep: 'A NEW next step written after the send',
      baseVersion: version,
    })
  );
  await ok(
    await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/phases?office=roland`, [
      { position: 0, name: 'Changed', description: '', items: [{ position: 0, procedureName: 'Something else', feeCents: 999, insuranceEstCents: 0, patientPortionCents: 999, urgency: 'low' }] },
    ])
  );

  const cookie = await openWithCode(app, token);
  const view = await page(app.baseUrl, 'GET', path, { cookie });
  assert.equal(view.status, 200);
  assert.ok(view.text.includes(contract.planPageEscape(PERSONAL_NOTE)));
  assert.ok(view.text.includes(NEXT_STEP));
  assert.ok(!view.text.includes('A NEW note'));
  assert.ok(!view.text.includes('Something else'));
  assert.ok(view.text.includes('$3,000.00'), 'the frozen fee');
});

// ── R ───────────────────────────────────────────────────────────────────────

test('R: refusals by name — nothing written, nothing sent', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  const mailsBefore = () => posts(app.acsCalls).filter((c) => /treatment plan/.test(c.body.content.subject)).length;
  const expectRefusal = async (res, status, code) => {
    assert.deepEqual([res.status, res.body.code], [status, code], JSON.stringify(res.body));
    assert.equal(planRows(app.db).length, 0, `${code}: no version written`);
    assert.equal(mailsBefore(), 0, `${code}: no email`);
  };

  // No email / not one address.
  await expectRefusal(await sendPlan(app.baseUrl, caseId, { recipient: 'not-an-address' }), 400, 'PLAN_PAGE_NO_EMAIL');
  await expectRefusal(await sendPlan(app.baseUrl, caseId, { recipient: 'a@b.test, c@d.test' }), 400, 'PLAN_PAGE_NO_EMAIL');
  // The consult was saved since the panel loaded it.
  await expectRefusal(await sendPlan(app.baseUrl, caseId, { consultVersion: 2 }), 409, 'PLAN_PAGE_CONSULT_CHANGED');
  // Expiry out of range, a stray field: the strict body.
  for (const body of [
    { recipient: PATIENT_EMAIL, expiryDays: 6, consultVersion: 1 },
    { recipient: PATIENT_EMAIL, expiryDays: 91, consultVersion: 1 },
    { recipient: PATIENT_EMAIL, expiryDays: 30, consultVersion: 1, office: 'valley' },
    { recipient: PATIENT_EMAIL, expiryDays: 30, consultVersion: 1, caseId },
  ]) {
    const r = await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/send?office=roland`, body);
    await expectRefusal(r, 400, 'VALIDATION_FAILED');
  }

  // No consult saved.
  const fresh = await ok(
    await api(app.baseUrl, 'POST', '/api/tc/cases?office=roland', { patientName: 'Test 2, Stedi', category: 'single_tooth', status: 'pending_tc', urgency: 'medium' }),
    201
  );
  await expectRefusal(await sendPlan(app.baseUrl, fresh.case.caseId), 400, 'PLAN_PAGE_NO_CONSULT');

  // A block that is no longer usable (reset → unapproved).
  const lib = (await ok(await api(app.baseUrl, 'GET', '/api/tc/consult-content?office=roland'))).library;
  const intro = lib.blocks.find((b) => b.key === 'intro_implant');
  await ok(await api(app.baseUrl, 'PUT', '/api/tc/consult-content/blocks/intro_implant/disabled?office=roland', { disabled: true, baseVersion: intro.version }));
  await expectRefusal(await sendPlan(app.baseUrl, caseId), 400, 'PLAN_PAGE_BLOCK_UNUSABLE');
  await ok(await api(app.baseUrl, 'PUT', '/api/tc/consult-content/blocks/intro_implant/disabled?office=roland', { disabled: false, baseVersion: intro.version + 1 }));

  // A picked gallery case whose consent was removed.
  const g = app.db.table('tc_gallery_cases')[0];
  await ok(await api(app.baseUrl, 'DELETE', `/api/tc/gallery/${g.gallery_id}/consent?office=roland`));
  await expectRefusal(await sendPlan(app.baseUrl, caseId), 400, 'PLAN_PAGE_GALLERY_UNUSABLE');
  await ok(await api(app.baseUrl, 'PUT', `/api/tc/gallery/${g.gallery_id}/consent?office=roland`));

  // An unpriced item.
  await ok(
    await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/phases?office=roland`, [
      { position: 0, name: 'Phase 1', description: '', items: [{ position: 0, procedureName: 'D0150 exam', feeCents: 0, insuranceEstCents: 0, patientPortionCents: 0, urgency: 'low' }] },
    ])
  );
  await expectRefusal(await sendPlan(app.baseUrl, caseId), 400, 'PLAN_PAGE_UNPRICED_ITEM');
  // …and a chosen monthly option no longer offered (a small priced plan is under the provider minimum).
  await ok(
    await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/phases?office=roland`, [
      { position: 0, name: 'Phase 1', description: '', items: [{ position: 0, procedureName: 'D1110', feeCents: 10_000, insuranceEstCents: 0, patientPortionCents: 10_000, urgency: 'low' }] },
    ])
  );
  await expectRefusal(await sendPlan(app.baseUrl, caseId), 400, 'PLAN_PAGE_FINANCING_UNAVAILABLE');
});

test('R: switch off → 409 PLAN_PAGE_DISABLED; email not set up → 503; an opted-out address → 409', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  process.env.TC_PLAN_PAGE_ENABLED_ROLAND = 'false';
  require('../../config/tcPlanPage').resetCacheForTests();
  let r = await sendPlan(app.baseUrl, caseId);
  assert.deepEqual([r.status, r.body.code], [409, 'PLAN_PAGE_DISABLED']);
  const status = await ok(await api(app.baseUrl, 'GET', `/api/tc/cases/${caseId}/plan-pages?office=roland`));
  assert.equal(status.status.enabled, false);
  process.env.TC_PLAN_PAGE_ENABLED_ROLAND = 'true';
  require('../../config/tcPlanPage').resetCacheForTests();

  const saved = process.env.ACS_EMAIL_REPLY_TO_ROLAND;
  delete process.env.ACS_EMAIL_REPLY_TO_ROLAND;
  r = await sendPlan(app.baseUrl, caseId);
  assert.deepEqual([r.status, r.body.code], [503, 'PLAN_PAGE_EMAIL_UNAVAILABLE']);
  process.env.ACS_EMAIL_REPLY_TO_ROLAND = saved;

  app.db.table('tc_contact_consent').push({
    consent_id: '11111111-1111-4111-8111-111111111111',
    office_id: 'roland',
    channel: 'email',
    address: PATIENT_EMAIL,
    state: 'opted_out',
    source: 'manual',
    note: null,
    updated_by: 'tc@carein.ai',
    updated_at: new Date(),
  });
  r = await sendPlan(app.baseUrl, caseId);
  assert.deepEqual([r.status, r.body.code], [409, 'PLAN_PAGE_EMAIL_OPTED_OUT']);
  assert.equal(planRows(app.db).length, 0);
  assert.equal(posts(app.acsCalls).filter((c) => /treatment plan/.test(c.body.content.subject)).length, 0);
});

// ── V ───────────────────────────────────────────────────────────────────────

test('V: a re-send is a new version; the older link and its session stop working', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const first = linkOf(app.acsCalls, 0);
  const oldCookie = await openWithCode(app, first.token);
  assert.equal((await page(app.baseUrl, 'GET', first.path, { cookie: oldCookie })).status, 200);

  app.clock.advance(5 * MIN);
  const second = await ok(await sendPlan(app.baseUrl, caseId, { expiryDays: 7 }));
  assert.equal(second.page.version, 2);
  assert.deepEqual(second.status.pages.map((p) => [p.version, p.state]), [[2, 'live'], [1, 'superseded']]);
  const v1 = planRows(app.db).find((r) => r.version === 1);
  assert.equal(v1.revoke_reason, 'superseded');
  assert.equal(app.db.table('tc_plan_page_sessions').filter((s) => s.page_id === v1.page_id).length, 0, 'its browsers are signed out');

  const old = await page(app.baseUrl, 'GET', first.path, { cookie: oldCookie });
  assert.equal(old.text, pageRouter.NEUTRAL_PAGE);
  const fresh = linkOf(app.acsCalls, 1);
  // The old session does not open the new version either: the code page.
  const withOld = await page(app.baseUrl, 'GET', fresh.path, { cookie: oldCookie });
  assert.match(withOld.text, /Email me a code/);
  assert.ok(!withOld.text.includes(contract.planPageEscape(PERSONAL_NOTE)));
  const superseded = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan_page.superseded');
  assert.deepEqual(superseded.map((a) => [a.resource_id, a.prior_state]), [[v1.page_id, 'live']]);
  // A second send does not move the case again (already Presented).
  assert.equal(second.movedToPresented, false);
});

// ── T ───────────────────────────────────────────────────────────────────────

test('T: the move to Presented is forward only', async (t) => {
  const app = await boot(t);
  for (const [status, expected] of [
    ['hygiene_review', 'presented'],
    ['diagnosed', 'presented'],
    ['pending_pt', 'presented'],
    ['presented', 'presented'],
    ['considering', 'considering'],
    ['financing_pending', 'financing_pending'],
    ['nurture', 'nurture'],
    ['accepted', 'accepted'],
  ]) {
    const { caseId } = await readyCase(app.baseUrl, { status });
    const before = app.db.table('tc_case_events').filter((e) => e.case_id === caseId).length;
    const sent = await ok(await sendPlan(app.baseUrl, caseId));
    assert.equal(caseRow(app.db, caseId).status, expected, status);
    assert.equal(sent.movedToPresented, expected !== status, status);
    const added = app.db.table('tc_case_events').filter((e) => e.case_id === caseId).length - before;
    assert.equal(added, expected !== status ? 1 : 0, `${status}: one status_change event only when it moved`);
  }
  assert.deepEqual([...contract.PLAN_PAGE_PRESENTS_FROM], ['hygiene_review', 'diagnosed', 'pending_tc', 'pending_pt']);
  // Every PRESENTS_FROM status sits before 'presented' in the funnel's order.
  const order = contract.CaseStatus.options;
  for (const s of contract.PLAN_PAGE_PRESENTS_FROM) assert.ok(order.indexOf(s) < order.indexOf('presented'), s);
});

// ── E ───────────────────────────────────────────────────────────────────────

test('E: the email service refuses → 502, nothing persisted (no version, no supersede, no move), ONE error row and no success row', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  realTransactions(app.db);
  const successRows = () =>
    auditRows(app.db).filter(
      (a) =>
        a.result === 'SUCCESS' &&
        (a.resource_type === 'tc_plan_page' || a.resource_type === 'tc_plan_page.superseded' || (a.resource_type === 'tc_case' && a.prior_state === 'pending_tc'))
    );
  // A first send succeeds: its success rows are written after the commit.
  await ok(await sendPlan(app.baseUrl, caseId));
  const afterFirst = successRows().map((a) => [a.action, a.resource_type, a.prior_state]);
  assert.deepEqual(afterFirst, [
    ['CREATE', 'tc_plan_page', null],
    ['UPDATE', 'tc_case', 'pending_tc'],
  ]);

  // A second send whose email ACS refuses: it would have superseded v1.
  app.clock.advance(5 * MIN);
  app.failAcs(true);
  const before = auditRows(app.db).length;
  const r = await sendPlan(app.baseUrl, caseId);
  assert.deepEqual([r.status, r.body.code], [502, 'PLAN_PAGE_EMAIL_FAILED']);
  assert.equal(planRows(app.db).length, 1, 'no second version');
  assert.equal(planRows(app.db)[0].revoke_reason ?? null, null, 'the first version still works');
  const added = auditRows(app.db).slice(before).filter((a) => a.resource_type !== 'tc_plan_page.preview');
  assert.deepEqual(
    added.map((a) => [a.action, a.resource_type, a.resource_id, a.result, a.prior_state, a.office]),
    [['CREATE', 'tc_plan_page.send', caseId, 'ERROR', 'email_not_accepted', 'roland']],
    'exactly one ERROR row; no CREATE, no superseded, no case move claimed'
  );
  assert.deepEqual(successRows().map((a) => [a.action, a.resource_type, a.prior_state]), afterFirst, 'no new success row');

  // And a successful re-send writes the same rows as before the fix.
  app.failAcs(false);
  app.clock.advance(MIN);
  await ok(await sendPlan(app.baseUrl, caseId));
  const v1 = planRows(app.db).find((x) => x.version === 1);
  assert.deepEqual(
    successRows().map((a) => [a.action, a.resource_type, a.prior_state]).slice(2),
    [
      ['CREATE', 'tc_plan_page', null],
      ['UPDATE', 'tc_plan_page.superseded', 'live'],
    ]
  );
  assert.equal(successRows().at(-1).resource_id, v1.page_id);
});

// ── K ───────────────────────────────────────────────────────────────────────

test('K: revoke — the link stops, its sessions die, a second revoke is a no-op, another case cannot reach it', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  const other = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const pageId = planRows(app.db)[0].page_id;

  const wrongCase = await api(app.baseUrl, 'POST', `/api/tc/cases/${other.caseId}/plan-pages/${pageId}/revoke?office=roland`, {});
  assert.equal(wrongCase.status, 404);
  const wrongOffice = await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${pageId}/revoke?office=valley`, {});
  assert.equal(wrongOffice.status, 404);

  const r = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${pageId}/revoke?office=roland`, {}));
  assert.equal(r.revoked, true);
  assert.equal(r.status.pages[0].state, 'revoked');
  assert.equal(r.status.pages[0].revokedBy, 'tc@carein.ai');
  assert.equal(app.db.table('tc_plan_page_sessions').length, 0);
  const view = await page(app.baseUrl, 'GET', path, { cookie });
  assert.equal(view.text, pageRouter.NEUTRAL_PAGE);
  const again = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${pageId}/revoke?office=roland`, {}));
  assert.equal(again.revoked, false);
  const rows = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan_page' && a.action === 'UPDATE');
  assert.deepEqual(rows.map((a) => [a.resource_id, a.prior_state]), [[pageId, 'live']]);
  const bad = await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${pageId}/revoke?office=roland`, { pageId });
  assert.equal(bad.status, 400);
});

// ── O ───────────────────────────────────────────────────────────────────────

test('O: office isolation — a roland case is unreachable from valley; valley sends from its own office', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  for (const [method, path, body] of [
    ['GET', `/api/tc/cases/${caseId}/plan-pages?office=valley`],
    ['POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=valley`, { expiryDays: 30, consultVersion: 1 }],
    ['POST', `/api/tc/cases/${caseId}/plan-pages/send?office=valley`, { recipient: PATIENT_EMAIL, expiryDays: 30, consultVersion: 1, previewHash: '0'.repeat(64) }],
  ]) {
    const r = await api(app.baseUrl, method, path, body);
    assert.equal(r.status, 404, `${method} ${path}`);
  }
  assert.equal(planRows(app.db).length, 0);
  const missing = await api(app.baseUrl, 'GET', `/api/tc/cases/${caseId}/plan-pages`);
  assert.equal(missing.status, 400, 'no office: refused at the gate');

  const v = await readyCase(app.baseUrl, { office: 'valley' });
  const sent = await ok(await sendPlan(app.baseUrl, v.caseId, { office: 'valley' }));
  assert.equal(planRows(app.db).find((r) => r.page_id === sent.page.pageId).office_id, 'valley');
});

// ── W ───────────────────────────────────────────────────────────────────────

test('W: the preview is exactly the snapshot a send freezes, drawn by the same renderer; it writes nothing', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  const p = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 14, consultVersion: 1 }));
  assert.equal(planRows(app.db).length, 0, 'a preview writes nothing');
  assert.equal(posts(app.acsCalls).filter((c) => /treatment plan/.test(c.body.content.subject)).length, 0, 'and sends nothing');
  assert.equal(p.preview.html, contract.renderPlanPageDocument(p.preview.content, { imageSrc: () => null }));
  assert.ok(!p.preview.html.includes(SECRET_NOTES) && !p.preview.html.includes(GALLERY_TITLE));
  assert.match(p.preview.html, /Before photo/);
  const audited = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan_page.preview');
  assert.deepEqual(audited.map((a) => [a.action, a.resource_id, a.office]), [['READ', caseId, 'roland']]);

  await ok(await sendPlan(app.baseUrl, caseId, { expiryDays: 14 }));
  const stored = JSON.parse(planRows(app.db)[0].content);
  assert.deepEqual(stored, p.preview.content, 'same clock, same inputs: the same snapshot');
  const refused = await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 14, consultVersion: 7 });
  assert.deepEqual([refused.status, refused.body.code], [409, 'PLAN_PAGE_CONSULT_CHANGED']);
});

// ── C ───────────────────────────────────────────────────────────────────────

test('C: the code page, the code email (transactional, to the version only), limits, five wrong tries kill, three kills lock', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);

  const prompt = await page(app.baseUrl, 'GET', path);
  assert.equal(prompt.status, 200);
  assert.match(prompt.text, /Roland Family Dental/);
  assert.match(prompt.text, /s•••@example\.test/);
  assert.ok(!prompt.text.includes(PATIENT_EMAIL));
  for (const secret of [PERSONAL_NOTE, 'implant', '$']) assert.ok(!prompt.text.includes(secret), secret);

  const req = await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  assert.equal(req.status, 200);
  const codeMail = posts(app.acsCalls).at(-1);
  assert.deepEqual(codeMail.body.recipients.to, [{ address: PATIENT_EMAIL }]);
  assert.equal(codeMail.body.headers, undefined, 'transactional: no List-Unsubscribe');
  assert.doesNotMatch(codeMail.raw, /unsubscribe|https?:\/\//i, 'no link of any kind');
  assert.match(codeMail.body.content.plainText, /You are receiving this because a code was requested to open a treatment plan from Roland Family Dental\./);
  const code = codeOf(app.acsCalls);
  const stored = app.db.table('tc_plan_page_codes');
  assert.equal(stored.length, 1);
  assert.ok(!JSON.stringify(stored).includes(code), 'the code is never stored in clear');

  // One a minute.
  const again = await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  assert.equal(again.status, 429);

  // Wrong tries: four left … then killed.
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 1; i <= 4; i += 1) {
    const r = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: wrong } });
    assert.equal(r.status, 401);
    assert.match(r.text, new RegExp(`${5 - i} ${5 - i === 1 ? 'try' : 'tries'} left`));
  }
  const fifth = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: wrong } });
  assert.match(fifth.text, /no longer valid after too many tries/);
  const dead = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code } });
  assert.equal(dead.status, 401, 'the right code after the kill opens nothing');
  assert.equal(cookieOf(dead), null);

  // Two more kills → locked: the neutral page.
  for (let k = 0; k < 2; k += 1) {
    app.clock.advance(2 * MIN);
    assert.equal((await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
    let last;
    for (let i = 0; i < 5; i += 1) last = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: wrong } });
    if (k === 1) assert.equal(last.text, pageRouter.NEUTRAL_PAGE, 'the third kill locks the link');
  }
  assert.ok(planRows(app.db)[0].locked_until, 'locked');
  assert.equal((await page(app.baseUrl, 'GET', path)).text, pageRouter.NEUTRAL_PAGE);
  // The lock lapses after 24 hours: the code page again.
  app.clock.advance(DAY + MIN);
  assert.match((await page(app.baseUrl, 'GET', path)).text, /Email me a code/);
});

test('C: a malformed code is 422 with no try claimed; a code expires after 10 minutes', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { token } = linkOf(app.acsCalls);
  await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  const code = codeOf(app.acsCalls);
  const bad = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: '12ab56' } });
  assert.equal(bad.status, 422);
  assert.equal(app.db.table('tc_plan_page_codes')[0].attempts, 0);
  app.clock.advance(10 * MIN);
  const late = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code } });
  assert.equal(late.status, 401);
  assert.match(late.text, /expired or can no longer be used/);
});

// ── P ───────────────────────────────────────────────────────────────────────

test('P: the verified page — every section, the money, no private content; a 2-hour session; views counted', async (t) => {
  const app = await boot(t);
  const { caseId, galleryId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  const v = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: codeOf(app.acsCalls), trust: '1' } });
  assert.equal(v.status, 303);
  const set = v.headers.get('set-cookie');
  assert.match(set, /^__Secure-carein-plan-page=[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}; Path=\/api\/webhooks\/plan-page; Max-Age=7200; HttpOnly; Secure; SameSite=Lax$/);
  const session = app.db.table('tc_plan_page_sessions')[0];
  assert.equal(session.trusted, false, 'no remember-device, whatever the form says');
  assert.equal(session.page_id, planRows(app.db)[0].page_id);
  const cookie = cookieOf(v);

  const view = await page(app.baseUrl, 'GET', path, { cookie });
  assert.equal(view.status, 200);
  const html = view.text;
  for (const s of ['note', 'welcome', 'education', 'plan', 'investment', 'wait', 'gallery', 'next', 'valid']) {
    assert.match(html, new RegExp(`data-section="${s}"`), s);
  }
  const order = ['note', 'welcome', 'education', 'plan', 'investment', 'wait', 'gallery', 'next', 'valid'].map((s) => html.indexOf(`data-section="${s}"`));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'the sections in the page order');
  assert.match(html, /about \$250\/month/);
  assert.match(html, /12 months with CareCredit · 0% interest/);
  assert.match(html, /Total for your plan: \$3,000\.00/);
  assert.match(html, /Pay in full: <strong>\$2,850\.00<\/strong> · you save \$150\.00/);
  assert.ok(html.includes(contract.planPageEscape(contract.PLAN_PAGE_ESTIMATE_NOTE)));
  assert.ok(html.includes(contract.planPageEscape(contract.CONSULT_IF_WE_WAIT_NOTE)));
  assert.match(html, /A titanium post that replaces the root of the missing tooth/);
  assert.match(html, /D6065 implant crown/, 'no patient wording → the procedure name');
  assert.match(html, /This estimate is valid until January 6, 2027\./);
  assert.match(html, /<a href="tel:9185550100">\(918\) 555-0100<\/a>/);
  assert.ok(html.includes(`/api/webhooks/plan-page/p/img/${galleryId}/before?t=`));
  assert.ok(!html.includes(SECRET_NOTES) && !html.includes(GALLERY_TITLE) && !html.includes('Stedi'));
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /https?:\/\/(?!www\.youtube|youtube|youtu\.be|vimeo|player\.vimeo|carein)/i, 'no other external URL');
  assert.match(html, /name="csrf"/);

  const row = () => planRows(app.db)[0];
  assert.equal(row().view_count, 1);
  assert.ok(row().first_viewed_at && row().last_viewed_at);
  const firstAt = row().first_viewed_at;
  app.clock.advance(5 * MIN);
  await page(app.baseUrl, 'GET', path, { cookie });
  assert.equal(row().view_count, 2);
  assert.equal(row().first_viewed_at, firstAt);
  assert.notEqual(row().last_viewed_at, firstAt);
  const status = await ok(await api(app.baseUrl, 'GET', `/api/tc/cases/${caseId}/plan-pages?office=roland`));
  assert.equal(status.status.pages[0].viewCount, 2);

  // After 2 hours the session is gone.
  app.clock.advance(2 * HOUR);
  assert.match((await page(app.baseUrl, 'GET', path, { cookie })).text, /Email me a code/);
});

test('P: sign-out needs the CSRF value; then the session is gone and the cookie cleared', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const html = (await page(app.baseUrl, 'GET', path, { cookie })).text;
  const csrf = /name="csrf" value="([^"]+)"/.exec(html)[1];
  const bad = await page(app.baseUrl, 'POST', `${PAGE}/p/signout`, { form: { t: token, csrf: 'x'.repeat(csrf.length) }, cookie });
  assert.equal(bad.status, 403);
  assert.equal(app.db.table('tc_plan_page_sessions').length, 1);
  const good = await page(app.baseUrl, 'POST', `${PAGE}/p/signout`, { form: { t: token, csrf }, cookie });
  assert.equal(good.status, 303);
  assert.match(good.headers.get('set-cookie'), /__Secure-carein-plan-page=; Path=\/api\/webhooks\/plan-page; Max-Age=0/);
  assert.equal(app.db.table('tc_plan_page_sessions').length, 0);
  assert.match((await page(app.baseUrl, 'GET', path, { cookie })).text, /Email me a code/);
});

// ── X ───────────────────────────────────────────────────────────────────────

test('X: a session opens only its own version — never a family member’s plan at the same address, nor another office’s', async (t) => {
  const app = await boot(t);
  const a = await readyCase(app.baseUrl);
  const b = await readyCase(app.baseUrl); // a family member: same address, another case
  const v = await readyCase(app.baseUrl, { office: 'valley' });
  await ok(await sendPlan(app.baseUrl, a.caseId));
  await ok(await sendPlan(app.baseUrl, b.caseId));
  await ok(await sendPlan(app.baseUrl, v.caseId, { office: 'valley' }));
  const la = linkOf(app.acsCalls, 0);
  const lb = linkOf(app.acsCalls, 1);
  const lv = linkOf(app.acsCalls, 2);
  const cookie = await openWithCode(app, la.token);
  assert.equal((await page(app.baseUrl, 'GET', la.path, { cookie })).status, 200);
  for (const other of [lb, lv]) {
    const r = await page(app.baseUrl, 'GET', other.path, { cookie });
    assert.match(r.text, /Email me a code/, 'the other plan asks for its own code');
    assert.ok(!r.text.includes(contract.planPageEscape(PERSONAL_NOTE)));
  }
  // The scope rule itself.
  const pa = planRows(app.db).find((r) => r.case_id === a.caseId);
  const pb = planRows(app.db).find((r) => r.case_id === b.caseId);
  const s = { page_id: pa.page_id, office_id: 'roland' };
  assert.equal(pageAccess.planPageAdapter.sessionOpensToken(pa, s), true);
  assert.equal(pageAccess.planPageAdapter.sessionOpensToken(pb, s), false);
  assert.equal(pageAccess.planPageAdapter.sessionOpensToken({ ...pa, office_id: 'valley' }, s), false);
});

// ── N ───────────────────────────────────────────────────────────────────────

test('N: every dead link answers the same calm page, byte for byte, with no PHI', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId, { expiryDays: 7 }));
  const { path, token } = linkOf(app.acsCalls);
  const N = pageRouter.NEUTRAL_PAGE;
  assert.match(N, /This link is no longer active/);
  assert.match(N, /call the office/);

  for (const bad of ['', 'short', 'x'.repeat(43), `${token.slice(0, 42)}${token.endsWith('A') ? 'B' : 'A'}`]) {
    const r = await page(app.baseUrl, 'GET', `${PAGE}/p?t=${encodeURIComponent(bad)}`);
    assert.deepEqual([r.status, r.text], [200, N], `token ${JSON.stringify(bad)}`);
    const post = await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: bad } });
    assert.deepEqual([post.status, post.text], [200, N]);
  }
  // Switch off: neutral, even for a live link.
  process.env.TC_PLAN_PAGE_ENABLED_ROLAND = 'false';
  require('../../config/tcPlanPage').resetCacheForTests();
  assert.equal((await page(app.baseUrl, 'GET', path)).text, N);
  assert.equal((await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).text, N);
  process.env.TC_PLAN_PAGE_ENABLED_ROLAND = 'true';
  require('../../config/tcPlanPage').resetCacheForTests();
  assert.match((await page(app.baseUrl, 'GET', path)).text, /Email me a code/);
  // Expired: neutral.
  app.clock.advance(7 * DAY + MIN);
  assert.equal((await page(app.baseUrl, 'GET', path)).text, N);
  const status = await ok(await api(app.baseUrl, 'GET', `/api/tc/cases/${caseId}/plan-pages?office=roland`));
  assert.equal(status.status.pages[0].state, 'expired');
  // A tenant-attached refusal is audited (no tenant, logged only).
  const refused = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan.page_view' && a.result === 'UNAUTHORIZED');
  assert.ok(refused.length >= 1);
  // The module must be entitled: a tenant without tc answers neutral too.
});

// ── I ───────────────────────────────────────────────────────────────────────

test('I: photos — only this snapshot’s gallery ids, only with a session, audited before the bytes, private no-store', async (t) => {
  const app = await boot(t);
  const { caseId, galleryId } = await readyCase(app.baseUrl);
  const other = await ok(
    await api(app.baseUrl, 'POST', '/api/tc/gallery?office=roland', {
      title: 'Another case',
      category: 'Crowns',
      description: 'x',
      beforeBlobKey: 'tc/gallery/other-before.jpg',
      afterBlobKey: 'tc/gallery/other-after.jpg',
    }),
    201
  );
  await ok(await api(app.baseUrl, 'PUT', `/api/tc/gallery/${other.galleryCase.galleryId}/consent?office=roland`));
  await ok(await sendPlan(app.baseUrl, caseId));
  const { token } = linkOf(app.acsCalls);
  const img = (id, side) => `${PAGE}/p/img/${id}/${side}?t=${encodeURIComponent(token)}`;

  const noSession = await page(app.baseUrl, 'GET', img(galleryId, 'before'));
  assert.equal(noSession.status, 404);
  assert.equal(app.blobReads.length, 0);

  const cookie = await openWithCode(app, token);
  const okImg = await page(app.baseUrl, 'GET', img(galleryId, 'after'), { cookie });
  assert.equal(okImg.status, 200);
  assert.deepEqual(okImg.bytes, PHOTO);
  assert.equal(okImg.headers.get('content-type'), 'image/jpeg');
  assert.equal(okImg.headers.get('cache-control'), 'private, no-store');
  assert.equal(okImg.headers.get('content-security-policy'), CSP);
  assert.deepEqual(app.blobReads, ['tc/gallery/roland-after.jpg']);
  const audited = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan.page_image_view' && a.result === 'SUCCESS');
  assert.equal(audited.length, 1);
  assert.equal(audited[0].resource_id, galleryId);
  assert.equal(audited[0].source_ref, `plan_page:${planRows(app.db)[0].page_id}`);
  assert.equal(audited[0].user_id, pageAccess.VIEWER_ACTOR);

  for (const [id, side] of [
    [other.galleryCase.galleryId, 'before'], // this office's, consented, but not in the snapshot
    [galleryId, 'middle'],
    ['not-a-uuid', 'before'],
  ]) {
    const r = await page(app.baseUrl, 'GET', img(id, side), { cookie });
    assert.equal(r.status, 404, `${id}/${side}`);
  }
  assert.equal(app.blobReads.length, 1, 'no other blob was read');
  // Consent withdrawn after the send: the photo stops.
  await ok(await api(app.baseUrl, 'DELETE', `/api/tc/gallery/${galleryId}/consent?office=roland`));
  assert.equal((await page(app.baseUrl, 'GET', img(galleryId, 'before'), { cookie })).status, 404);
  const refused = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan.page_image_view' && a.result === 'UNAUTHORIZED');
  assert.ok(refused.length >= 4);
});

// ── H ───────────────────────────────────────────────────────────────────────

test('H: the strict headers on every response class (page, neutral, 303, 403, 422, 429)', async (t) => {
  const app = await boot(t, { pageLimits: { perClientMax: 12 } });
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  const responses = [];
  responses.push(await page(app.baseUrl, 'GET', path));
  responses.push(await page(app.baseUrl, 'GET', `${PAGE}/p?t=nope`));
  responses.push(await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: 'abc' } }));
  const cookie = await openWithCode(app, token); // 200 + 303
  responses.push(await page(app.baseUrl, 'POST', `${PAGE}/p/signout`, { form: { t: token, csrf: 'nope' }, cookie }));
  let last;
  for (let i = 0; i < 12; i += 1) last = await page(app.baseUrl, 'GET', `${PAGE}/p?t=nope`);
  assert.equal(last.status, 429);
  assert.equal(last.headers.get('retry-after'), '900');
  assert.equal(last.text, pageRouter.BUSY_PAGE);
  responses.push(last);
  for (const r of responses) {
    assert.equal(r.headers.get('cache-control'), 'no-store', r.status);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('content-security-policy'), CSP);
  }
  assert.deepEqual(responses.map((r) => r.status), [200, 200, 422, 403, 429]);
  const throttled = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan.page_throttled');
  assert.equal(throttled.length, 0, 'a malformed token names no tenant, so nothing to audit');
});

// ── A ───────────────────────────────────────────────────────────────────────

test('A: no address, token, code, name or wording in any audit row, URL or log line', async (t) => {
  const app = await boot(t);
  const logged = [];
  for (const k of ['log', 'warn', 'error']) {
    const orig = console[k];
    console[k] = (...args) => {
      logged.push(args.map(String).join(' '));
    };
    t.after(() => {
      console[k] = orig;
    });
  }
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  await page(app.baseUrl, 'GET', path);
  await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  const code = codeOf(app.acsCalls);
  await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: '999999' === code ? '888888' : '999999' } });
  const v = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code } });
  await page(app.baseUrl, 'GET', path, { cookie: cookieOf(v) });

  const forbidden = [PATIENT_EMAIL, token, sha(token), code, 'Stedi', PERSONAL_NOTE, NEXT_STEP, SECRET_NOTES, GALLERY_TITLE];
  const audit = JSON.stringify(auditRows(app.db));
  for (const f of forbidden) assert.ok(!audit.includes(f), `audit_log carries ${JSON.stringify(f)}`);
  for (const line of logged) for (const f of forbidden) assert.ok(!line.includes(f), `a log line carries ${JSON.stringify(f)}`);
  const pub = auditRows(app.db).filter((a) => String(a.resource_type).startsWith('tc_plan.page'));
  assert.ok(pub.length >= 4);
  for (const a of pub) {
    assert.ok([pageAccess.ANON_ACTOR, pageAccess.VIEWER_ACTOR].includes(a.user_id), a.user_id);
    assert.ok(!String(a.endpoint).includes('?'), 'no query string in the endpoint');
  }
  for (const type of ['tc_plan.page_code_prompt', 'tc_plan.page_code_request', 'tc_plan.page_verify', 'tc_plan.page_view']) {
    assert.ok(pub.some((a) => a.resource_type === type), type);
  }
  assert.deepEqual(
    pub.filter((a) => a.resource_type === 'tc_plan.page_verify').map((a) => [a.result, a.prior_state]),
    [['UNAUTHORIZED', null], ['SUCCESS', 'session_2h']]
  );
});

// ── U ───────────────────────────────────────────────────────────────────────

test('U: the link email’s unsubscribe link records an opt-out on that office and address; the next send is refused', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const mail = posts(app.acsCalls).find((c) => /treatment plan/.test(c.body.content.subject)).body;
  const url = mail.headers['List-Unsubscribe'].slice(1, -1);
  const r = await fetch(app.baseUrl + new URL(url).pathname + new URL(url).search, { method: 'POST' });
  assert.ok(r.status < 500, String(r.status));
  const consent = app.db.table('tc_contact_consent');
  assert.equal(consent.length, 1);
  assert.deepEqual([consent[0].office_id, consent[0].address, consent[0].state], ['roland', PATIENT_EMAIL, 'opted_out']);
  const audited = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan_page.unsubscribe_link');
  assert.deepEqual(audited.map((a) => a.resource_id), [planRows(app.db)[0].page_id]);
  app.clock.advance(MIN);
  const again = await sendPlan(app.baseUrl, caseId);
  assert.deepEqual([again.status, again.body.code], [409, 'PLAN_PAGE_EMAIL_OPTED_OUT']);
});

// ── the adapter ─────────────────────────────────────────────────────────────

test('adapter: its own link kind, cookie, CSRF label and actor; the try bound agrees with its SQL; no remember-device', () => {
  const a = pageAccess.planPageAdapter;
  const referral = require('../referralPageAccess').referralPageAdapter;
  assert.equal(a.linkKind, 'plan_page');
  assert.ok(contract.PLAN_PAGE_PUBLIC_PATH === a.cookie.path);
  for (const k of ['linkKind', 'anonActor', 'csrfLabel', 'liveLocal']) assert.notEqual(a[k], referral[k], k);
  assert.notEqual(a.cookie.name, referral.cookie.name);
  assert.notEqual(a.cookie.path, referral.cookie.path);
  assert.equal(a.policy.sessionTtlMs, 2 * HOUR);
  assert.equal(a.policy.sessionTtlTrustedMs, 2 * HOUR, 'no longer session exists to be trusted into');
  assert.equal(a.policy.codeTtlMs, 10 * MIN);
  const sql = require('./planPageStore').STATEMENTS.CLAIM_TRY;
  assert.equal((sql.match(/AND attempts < (\d+) AND/) || [])[1], String(a.policy.wrongTriesMax));
  assert.equal(require('../../platform/publicLinkIndex').KINDS.includes('plan_page'), true);
});

// ── Z: source pins ──────────────────────────────────────────────────────────

test('Z: the plan page files reach no Open Dental, no AI, no SMS, and never mark an email transactional themselves', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const files = [
    '../planPageWebhooks.js',
    '../planPageAccess.js',
    './planPages.js',
    './planPageStore.js',
    '../../services/messaging/planPageEmail.js',
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
    assert.doesNotMatch(src, /require\([^)]*(openDental|odOffices'\)\.getOdOffice|odWriter|openai|azureOpenAi|anthropic|twilio|acs\/sms)/i, f);
    assert.doesNotMatch(src, /getOdOffice|assertOfficeMatch|apiPost|apiPut|apiGetRaw|commlog/i, f);
    assert.doesNotMatch(src, /TRANSACTIONAL_|transactional:/, f);
    assert.doesNotMatch(src, /SELECT \*/i, f);
  }
  // The code email is the referral code module's fixed composer; the public router calls only it.
  const router = fs.readFileSync(path.join(__dirname, '../planPageWebhooks.js'), 'utf8');
  assert.match(router, /referralPageCode\.sendPlanCode\(/);
  assert.doesNotMatch(router, /referralPageCode\.sendCode\(/);
});

// ── fix round 1 ─────────────────────────────────────────────────────────────

/** The plan page send-refusal rows added since `from`. */
const refusalRows = (db, from) => auditRows(db).slice(from).filter((a) => a.resource_type === 'tc_plan_page.send');

test('Q: every refused send writes exactly ONE audit row — case id, office, a slug — and nothing about the address', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  const expectOne = async (label, res, status, code, result, slug) => {
    assert.deepEqual([res.status, res.body.code], [status, code], `${label}: ${JSON.stringify(res.body)}`);
    return { label, result, slug };
  };
  const cases = [];
  const run = async (label, fn, status, code, result, slug) => {
    const from = auditRows(app.db).length;
    const res = await fn();
    await expectOne(label, res, status, code, result, slug);
    const rows = refusalRows(app.db, from);
    assert.equal(rows.length, 1, `${label}: one row`);
    assert.deepEqual([rows[0].action, rows[0].resource_id, rows[0].office, rows[0].result, rows[0].prior_state], ['CREATE', caseId, 'roland', result, slug], label);
    assert.match(rows[0].prior_state, /^[a-z0-9_]{1,32}(:[a-z0-9_]{1,31})?$/, `${label}: the slug fits the CHECK`);
    const created = auditRows(app.db).slice(from).filter((a) => a.resource_type === 'tc_plan_page' && a.action === 'CREATE');
    assert.equal(created.length, 0, `${label}: no success row`);
    cases.push(label);
  };
  const tcPlanPage = require('../../config/tcPlanPage');

  process.env.TC_PLAN_PAGE_ENABLED_ROLAND = 'false';
  tcPlanPage.resetCacheForTests();
  await run('disabled', () => sendPlan(app.baseUrl, caseId, { previewHash: '0'.repeat(64) }), 409, 'PLAN_PAGE_DISABLED', 'UNAUTHORIZED', 'disabled');
  process.env.TC_PLAN_PAGE_ENABLED_ROLAND = 'true';
  tcPlanPage.resetCacheForTests();

  await run('no email', () => sendPlan(app.baseUrl, caseId, { recipient: 'not-an-address' }), 400, 'PLAN_PAGE_NO_EMAIL', 'ERROR', 'no_email');
  const savedReply = process.env.ACS_EMAIL_REPLY_TO_ROLAND;
  delete process.env.ACS_EMAIL_REPLY_TO_ROLAND;
  await run('email unavailable', () => sendPlan(app.baseUrl, caseId), 503, 'PLAN_PAGE_EMAIL_UNAVAILABLE', 'ERROR', 'email_unavailable');
  process.env.ACS_EMAIL_REPLY_TO_ROLAND = savedReply;
  await run('consult changed', () => sendPlan(app.baseUrl, caseId, { consultVersion: 2 }), 409, 'PLAN_PAGE_CONSULT_CHANGED', 'ERROR', 'consult_changed');
  await run('changed since preview', () => sendPlan(app.baseUrl, caseId, { previewHash: 'f'.repeat(64) }), 409, 'PLAN_CHANGED_SINCE_PREVIEW', 'ERROR', 'plan_changed_since_preview');
  await run(
    'recipient not confirmed',
    () => sendPlan(app.baseUrl, caseId, { recipient: 'someone.else@example.test' }),
    409,
    'RECIPIENT_CONFIRM_REQUIRED',
    'ERROR',
    'recipient_confirm_required'
  );

  // A builder refusal (an unpriced item).
  await ok(
    await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/phases?office=roland`, [
      { position: 0, name: 'Phase 1', description: '', items: [{ position: 0, procedureName: 'D0150', feeCents: 0, insuranceEstCents: 0, patientPortionCents: 0, urgency: 'low' }] },
    ])
  );
  await run('unpriced item', () => sendPlan(app.baseUrl, caseId), 400, 'PLAN_PAGE_UNPRICED_ITEM', 'ERROR', 'unpriced_item');
  await ok(
    await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/phases?office=roland`, [
      { position: 0, name: 'Phase 1', description: '', items: [{ position: 0, procedureName: 'D6010', feeCents: 300_000, insuranceEstCents: 0, patientPortionCents: 300_000, urgency: 'low' }] },
    ])
  );

  // Opted out.
  app.db.table('tc_contact_consent').push({
    consent_id: '11111111-1111-4111-8111-111111111111',
    office_id: 'roland',
    channel: 'email',
    address: PATIENT_EMAIL,
    state: 'opted_out',
    source: 'manual',
    note: null,
    updated_by: 'tc@carein.ai',
    updated_at: new Date(),
  });
  await run('opted out', () => sendPlan(app.baseUrl, caseId), 409, 'PLAN_PAGE_EMAIL_OPTED_OUT', 'UNAUTHORIZED', 'email_opted_out');

  // A case with no saved consult.
  const fresh = await ok(
    await api(app.baseUrl, 'POST', '/api/tc/cases?office=roland', { patientName: 'Test 2, Stedi', category: 'single_tooth', status: 'pending_tc', urgency: 'medium' }),
    201
  );
  const from = auditRows(app.db).length;
  const r = await sendPlan(app.baseUrl, fresh.case.caseId);
  assert.equal(r.body.code, 'PLAN_PAGE_NO_CONSULT');
  assert.deepEqual(refusalRows(app.db, from).map((a) => [a.resource_id, a.prior_state]), [[fresh.case.caseId, 'no_consult']]);

  assert.equal(cases.length, 8, "eight refusals via run(), plus no_consult above");
  assert.equal(planRows(app.db).length, 0, 'nothing was sent');
  const audit = JSON.stringify(auditRows(app.db));
  for (const f of [PATIENT_EMAIL, 'someone.else@example.test', 'not-an-address']) assert.ok(!audit.includes(f), f);
});

test('Q: the refusal slugs: every code maps to a slug the prior_state CHECK accepts', () => {
  for (const code of contract.TC_PLAN_PAGE_ERROR_CODES) {
    assert.match(contract.planPageRefusalSlug(code), /^[a-z0-9_]{1,32}$/, code);
  }
});

test('Y: an address other than the case’s needs confirmRecipient — 409 without it (no address echoed, nothing sent), then sent to the typed address', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  const typed = 'Stedi.Other@Example.test';
  const refused = await sendPlan(app.baseUrl, caseId, { recipient: typed });
  assert.deepEqual([refused.status, refused.body.code], [409, 'RECIPIENT_CONFIRM_REQUIRED']);
  const raw = JSON.stringify(refused.body).toLowerCase();
  assert.ok(!raw.includes('stedi.other') && !raw.includes(PATIENT_EMAIL), 'no address in the answer');
  assert.equal(posts(app.acsCalls).filter((c) => /treatment plan/.test(c.body.content.subject)).length, 0);
  assert.equal(planRows(app.db).length, 0);
  // confirmRecipient: false is the same refusal.
  assert.equal((await sendPlan(app.baseUrl, caseId, { recipient: typed, confirmRecipient: false })).body.code, 'RECIPIENT_CONFIRM_REQUIRED');

  const sent = await ok(await sendPlan(app.baseUrl, caseId, { recipient: typed, confirmRecipient: true }));
  assert.equal(sent.page.recipient, 'stedi.other@example.test');
  const mail = posts(app.acsCalls).find((c) => /treatment plan/.test(c.body.content.subject)).body;
  assert.deepEqual(mail.recipients.to, [{ address: 'stedi.other@example.test' }]);
  const created = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan_page' && a.action === 'CREATE');
  assert.deepEqual(created.map((a) => [a.result, a.prior_state]), [['SUCCESS', 'recipient_edited']]);
  assert.ok(!JSON.stringify(auditRows(app.db)).includes('stedi.other'), 'the address is not in the audit');
  // The same address in another case and spacing is NOT an edit.
  const other = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, other.caseId, { recipient: `  ${PATIENT_EMAIL.toUpperCase()} ` }));
  const second = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan_page' && a.action === 'CREATE').at(-1);
  assert.equal(second.prior_state, null);
});

test('D: the preview returns its content hash; a snapshot that changed since (or a wrong hash) is refused 409 and nothing is sent', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  const p = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 1 }));
  assert.match(p.preview.previewHash, /^[0-9a-f]{64}$/);
  assert.equal(p.preview.previewHash, contract.planPageContentHash(p.preview.content));
  // The clock moves (the expiry instant moves with it) — the hash does not.
  app.clock.advance(3 * MIN);
  const p2 = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 1 }));
  assert.notEqual(p2.preview.content.expiresAt, p.preview.content.expiresAt);
  assert.equal(p2.preview.previewHash, p.preview.previewHash);

  // The plan changes after the preview (no consult save, so the version is the same).
  await ok(
    await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/phases?office=roland`, [
      { position: 0, name: 'Phase 1', description: '', items: [{ position: 0, procedureName: 'D6010', feeCents: 310_000, insuranceEstCents: 0, patientPortionCents: 310_000, urgency: 'low' }] },
    ])
  );
  const r = await sendPlan(app.baseUrl, caseId, { previewHash: p.preview.previewHash });
  assert.deepEqual([r.status, r.body.code], [409, 'PLAN_CHANGED_SINCE_PREVIEW']);
  assert.equal(planRows(app.db).length, 0);
  assert.equal(posts(app.acsCalls).filter((c) => /treatment plan/.test(c.body.content.subject)).length, 0);
  // Re-preview, then it goes.
  const p3 = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 1 }));
  assert.notEqual(p3.preview.previewHash, p.preview.previewHash);
  await ok(await sendPlan(app.baseUrl, caseId, { previewHash: p3.preview.previewHash }));
  const stored = JSON.parse(planRows(app.db)[0].content);
  assert.equal(contract.planPageContentHash(stored), p3.preview.previewHash, 'what was sent is what was previewed');
  // A send without a hash is not a send.
  const none = await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/send?office=roland`, { recipient: PATIENT_EMAIL, expiryDays: 30, consultVersion: 1 });
  assert.equal(none.body.code, 'VALIDATION_FAILED');
});

test('L: a stored snapshot with a non-allow-listed video link is never drawn (javascript: refused at parse → 503, no href)', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const row = planRows(app.db)[0];
  const content = JSON.parse(row.content);
  content.education.video = { url: 'javascript:alert(1)', host: 'YouTube' };
  row.content = JSON.stringify(content);
  const r = await page(app.baseUrl, 'GET', path, { cookie });
  assert.equal(r.status, 503);
  assert.ok(!r.text.includes('javascript:'));
  // The schema refuses it, and the renderer re-checks even when handed it directly.
  assert.equal(contract.TcPlanPageContent.safeParse(content).success, false);
  const html = contract.renderPlanPageDocument(content, { imageSrc: () => null });
  assert.ok(!html.includes('javascript:'));
  assert.doesNotMatch(html, /Watch a short video/);
});
