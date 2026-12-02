'use strict';

/**
 * RF-2 (feature/referral-requested-items): what a specialist asks for, and the
 * referral's checklist.
 *
 *   D   the directory carries requestedItems: POST / PUT round-trip, listed
 *       in the fixed order; an unknown key or a duplicate is a 400; office-
 *       scoped; audited as before (the audit detail names no item)
 *   C   a referral's requestedItemsConfirmed: kept only when every key is one
 *       the CHOSEN entry asks for at save time (else 400, nothing stored); no
 *       entry chosen = must be empty; a duplicate is a 400; another office's
 *       entry is not found
 *   E   editable exactly where it was: the draft PUT takes it (absent = keep
 *       what the entry still asks for); the field edit takes no checklist
 *       (strict 400) but a specialist change prunes the stored one; no new
 *       event verb; approved / sent refuse as before
 *   W   it WARNS, never blocks: submit with every item unticked moves the
 *       referral, and the sign-off approve does too
 *   R   reads: list, case list, hub, detail, sign-off queue and sign-off
 *       detail carry requestedItems (LIVE from the entry) and
 *       requestedItemsConfirmed (from the row)
 *   S   never sent: the letter, the secure-page notice and the patient
 *       notice compose byte-identical with and without a checklist; the four
 *       send / page files are byte-untouched (source pin) and never name it
 *   Z   zero Open Dental across every route above
 *   O   dark: switched off, the directory and referral routes refuse
 *
 * Test patient: roland 12827 "Test 2, Stedi"; practices invented.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const registry = require('../../platform/registry');
const tcReferrals = require('../../config/tcReferrals');
const odOffices = require('../../config/odOffices');
const transitions = require('./referralTransitions');
const letters = require('./referralLetterText');
const contract = require('../../tc/contract.gen.cjs');
const { bootTcApp, api, auditRows } = require('./tcTestUtils');

const NOW = new Date('2026-12-01T15:00:00.000Z');
const ALL_KEYS = [...contract.TC_REFERRAL_REQUESTED_ITEMS];

function switchReferrals(t, byOffice = { roland: true, valley: true }) {
  const orig = registry.getPlatformSetting;
  const keep = {
    a: process.env.REFERRAL_SIGNOFF_REQUIRED_ROLAND,
    b: process.env.TC_REFERRALS_ENABLED_ROLAND,
    c: process.env.TC_REFERRALS_ENABLED_VALLEY,
  };
  delete process.env.REFERRAL_SIGNOFF_REQUIRED_ROLAND;
  delete process.env.TC_REFERRALS_ENABLED_ROLAND;
  delete process.env.TC_REFERRALS_ENABLED_VALLEY;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_referrals_enabled' && byOffice ? { key, value: byOffice, updated_at: new Date(), updated_by: null } : null;
  tcReferrals.resetCacheForTests();
  transitions.setClockForTests(() => NOW);
  t.after(() => {
    registry.getPlatformSetting = orig;
    for (const [k, v] of [
      ['REFERRAL_SIGNOFF_REQUIRED_ROLAND', keep.a],
      ['TC_REFERRALS_ENABLED_ROLAND', keep.b],
      ['TC_REFERRALS_ENABLED_VALLEY', keep.c],
    ]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    tcReferrals.resetCacheForTests();
    transitions.setClockForTests(null);
  });
}

/** Z: every attempt to reach Open Dental — an office handle, or any non-loopback HTTP. */
function watchOpenDental(t) {
  const calls = [];
  const origGet = odOffices.getOdOffice;
  odOffices.getOdOffice = (...args) => {
    calls.push(['getOdOffice', ...args]);
    throw new Error('Open Dental must not be reached in this slice');
  };
  const origFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = String(typeof input === 'string' ? input : input && input.url);
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(url)) calls.push(['fetch', url]);
    return origFetch(input, init);
  };
  t.after(() => {
    odOffices.getOdOffice = origGet;
    globalThis.fetch = origFetch;
  });
  return calls;
}

async function boot(t, opts) {
  const app = await bootTcApp(opts);
  t.after(() => app.close());
  return app;
}

function seedCase(db, over = {}) {
  const row = {
    case_id: randomUUID(),
    office_id: 'roland',
    patient_name: 'Test 2, Stedi',
    od_patient_id: 12827,
    status: 'pending_tc',
    ...over,
  };
  db.table('tc_cases').push(row);
  return row;
}

const DIR = (office = 'roland') => `/api/tc/referrals/directory?office=${office}`;
const ONE = (id, office = 'roland') => `/api/tc/referrals/directory/${id}?office=${office}`;
const REF = (p = '', office = 'roland') => `/api/tc/referrals${p}?office=${office}`;
const SIGN = (p = '', office = 'roland') => `/api/tc/referrals/signoff${p}?office=${office}`;

const ENDO = {
  practiceName: 'Sample River Endodontics',
  specialistName: 'Dr. Sample Endo',
  specialty: 'Endodontics',
};
const PERIO = { practiceName: 'Sample Lakeside Periodontics', specialty: 'Periodontics' };
const BODY = { reason: 'Possible cracked tooth, endo eval', urgency: 'soon', teeth: [3] };

async function addEntry(baseUrl, input, office = 'roland') {
  const r = await api(baseUrl, 'POST', DIR(office), input);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.entry;
}

async function createFromCase(baseUrl, caseId, referral) {
  return api(baseUrl, 'POST', REF(), { source: { caseId }, referral: { ...BODY, ...referral } });
}

/** No audit row's detail may name an item key or a label (beyond resource ids). */
function assertAuditNamesNoItem(db) {
  const text = JSON.stringify(auditRows(db));
  for (const k of ALL_KEYS) assert.ok(!text.includes(k), `audit names ${k}`);
  for (const l of Object.values(contract.TC_REFERRAL_REQUESTED_ITEM_LABELS)) assert.ok(!text.includes(l), `audit names ${l}`);
}

// ── D: the directory ────────────────────────────────────────────────────────

test('D: requestedItems round-trips on POST and PUT, in the fixed order; audited as before', async (t) => {
  switchReferrals(t);
  const od = watchOpenDental(t);
  const { baseUrl, db } = await boot(t);

  const created = await addEntry(baseUrl, { ...ENDO, requestedItems: ['cbct', 'pa_xrays', 'medication_list'] });
  assert.deepEqual(created.requestedItems, ['pa_xrays', 'cbct', 'medication_list'], 'the fixed order');
  // An entry that says nothing asks for nothing.
  const plain = await addEntry(baseUrl, PERIO);
  assert.deepEqual(plain.requestedItems, []);

  const list = await api(baseUrl, 'GET', DIR());
  const byId = new Map(list.body.entries.map((e) => [e.entryId, e]));
  assert.deepEqual(byId.get(created.entryId).requestedItems, ['pa_xrays', 'cbct', 'medication_list']);
  assert.deepEqual(byId.get(plain.entryId).requestedItems, []);

  const put = await api(baseUrl, 'PUT', ONE(created.entryId), { ...ENDO, requestedItems: ['photos'] });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.deepEqual(put.body.entry.requestedItems, ['photos']);

  const audits = auditRows(db).filter((a) => a.resource_type === 'tc_referral_directory');
  assert.deepEqual(audits.map((a) => a.action), ['CREATE', 'CREATE', 'UPDATE']);
  assertAuditNamesNoItem(db);
  assert.deepEqual(od, []);
});

test('D: an unknown key or a duplicate is a 400 (never silently fixed); nothing stored', async (t) => {
  switchReferrals(t);
  const { baseUrl, db } = await boot(t);
  for (const requestedItems of [['pa_xrays', 'pa_xrays'], ['x_rays'], ['PA_XRAYS'], [''], [null], 'pa_xrays']) {
    const r = await api(baseUrl, 'POST', DIR(), { ...ENDO, requestedItems });
    assert.equal(r.status, 400, `${JSON.stringify(requestedItems)} → ${r.status}`);
  }
  assert.equal(db.table('tc_referral_directory').length, 0);
  const ok = await addEntry(baseUrl, ENDO);
  const dup = await api(baseUrl, 'PUT', ONE(ok.entryId), { ...ENDO, requestedItems: ['photos', 'photos'] });
  assert.equal(dup.status, 400);
});

test('D: office-scoped — valley never sees or edits roland’s list', async (t) => {
  switchReferrals(t);
  const { baseUrl } = await boot(t);
  const roland = await addEntry(baseUrl, { ...ENDO, requestedItems: ['cbct'] });
  const valleyList = await api(baseUrl, 'GET', DIR('valley'));
  assert.deepEqual(valleyList.body.entries, []);
  const r = await api(baseUrl, 'PUT', ONE(roland.entryId, 'valley'), { ...ENDO, requestedItems: ['photos'] });
  assert.equal(r.status, 404);
  const again = await api(baseUrl, 'GET', DIR());
  assert.deepEqual(again.body.entries[0].requestedItems, ['cbct']);
});

// ── C: the referral's checklist ─────────────────────────────────────────────

test('C: a subset of what the chosen entry asks for is kept; other keys, no entry, duplicates → 400', async (t) => {
  switchReferrals(t);
  const od = watchOpenDental(t);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const endo = await addEntry(baseUrl, { ...ENDO, requestedItems: ['pa_xrays', 'cbct', 'medication_list'] });

  const good = await createFromCase(baseUrl, c.case_id, {
    directoryEntryId: endo.entryId,
    requestedItemsConfirmed: ['medication_list', 'pa_xrays'],
  });
  assert.equal(good.status, 201, JSON.stringify(good.body));
  assert.deepEqual(good.body.referral.requestedItems, ['pa_xrays', 'cbct', 'medication_list']);
  assert.deepEqual(good.body.referral.requestedItemsConfirmed, ['pa_xrays', 'medication_list']);
  // The create writes its ONE create event, as always.
  assert.deepEqual(good.body.referral.events.map((e) => e.verb), ['create']);

  const before = db.table('tc_referrals').length;
  const stray = await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId, requestedItemsConfirmed: ['photos'] });
  assert.equal(stray.status, 400);
  assert.equal(stray.body.code, 'REQUESTED_ITEM_NOT_ASKED');
  const none = await createFromCase(baseUrl, c.case_id, { directoryEntryId: null, requestedItemsConfirmed: ['cbct'] });
  assert.equal(none.status, 400);
  assert.equal(none.body.code, 'REQUESTED_ITEMS_WITHOUT_SPECIALIST');
  const dup = await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId, requestedItemsConfirmed: ['cbct', 'cbct'] });
  assert.equal(dup.status, 400);
  const unknown = await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId, requestedItemsConfirmed: ['xrays'] });
  assert.equal(unknown.status, 400);
  assert.equal(db.table('tc_referrals').length, before, 'nothing stored by a refusal');

  // Absent = nothing confirmed; an empty list with no entry is fine.
  const absent = await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId });
  assert.equal(absent.status, 201);
  assert.deepEqual(absent.body.referral.requestedItemsConfirmed, []);
  const emptyNoEntry = await createFromCase(baseUrl, c.case_id, { requestedItemsConfirmed: [] });
  assert.equal(emptyNoEntry.status, 201);
  assert.deepEqual(emptyNoEntry.body.referral.requestedItems, []);

  assertAuditNamesNoItem(db);
  assert.deepEqual(od, []);
});

test("C: another office's entry is not found — its list can never validate this office's ticks", async (t) => {
  switchReferrals(t);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const valley = await addEntry(baseUrl, { ...ENDO, requestedItems: ['cbct'] }, 'valley');
  const r = await createFromCase(baseUrl, c.case_id, { directoryEntryId: valley.entryId, requestedItemsConfirmed: ['cbct'] });
  assert.equal(r.status, 404);
  assert.equal(db.table('tc_referrals').length, 0);
});

// ── E: where it is editable ─────────────────────────────────────────────────

test('E: the draft PUT replaces it; absent keeps what the entry still asks for; a new entry validates against ITS list', async (t) => {
  switchReferrals(t);
  const od = watchOpenDental(t);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const endo = await addEntry(baseUrl, { ...ENDO, requestedItems: ['pa_xrays', 'cbct', 'photos'] });
  const perio = await addEntry(baseUrl, { ...PERIO, requestedItems: ['perio_chart', 'photos'] });
  const ref = (await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId, requestedItemsConfirmed: ['cbct'] })).body.referral;
  const full = (over) => ({ ...BODY, directoryEntryId: endo.entryId, ...over });

  const put = await api(baseUrl, 'PUT', REF(`/${ref.referralId}`), full({ requestedItemsConfirmed: ['pa_xrays', 'photos'] }));
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.deepEqual(put.body.referral.requestedItemsConfirmed, ['pa_xrays', 'photos']);

  // An older client that does not send it: kept.
  const kept = await api(baseUrl, 'PUT', REF(`/${ref.referralId}`), full({ reason: 'Endo eval, reworded' }));
  assert.deepEqual(kept.body.referral.requestedItemsConfirmed, ['pa_xrays', 'photos']);
  // …and on a specialist change, only what the NEW one asks for is kept.
  const moved = await api(baseUrl, 'PUT', REF(`/${ref.referralId}`), full({ directoryEntryId: perio.entryId }));
  assert.deepEqual(moved.body.referral.requestedItemsConfirmed, ['photos']);
  assert.deepEqual(moved.body.referral.requestedItems, ['perio_chart', 'photos']);
  // A key the new entry does not ask for is refused, and nothing changes.
  const stray = await api(baseUrl, 'PUT', REF(`/${ref.referralId}`), full({ directoryEntryId: perio.entryId, requestedItemsConfirmed: ['cbct'] }));
  assert.equal(stray.status, 400);
  assert.equal(stray.body.code, 'REQUESTED_ITEM_NOT_ASKED');
  const now = await api(baseUrl, 'GET', REF(`/${ref.referralId}`));
  assert.deepEqual(now.body.referral.requestedItemsConfirmed, ['photos']);
  // Choosing no specialist clears it.
  const cleared = await api(baseUrl, 'PUT', REF(`/${ref.referralId}`), { ...BODY, directoryEntryId: null });
  assert.deepEqual(cleared.body.referral.requestedItemsConfirmed, []);

  // The draft PUT writes no event (as before); no new verb anywhere.
  const verbs = (await api(baseUrl, 'GET', REF(`/${ref.referralId}`))).body.referral.events.map((e) => e.verb);
  assert.deepEqual(verbs, ['create']);
  assertAuditNamesNoItem(db);
  assert.deepEqual(od, []);
});

test('E: the field edit takes no checklist (strict), but a specialist change prunes the stored one under the existing edit event', async (t) => {
  switchReferrals(t);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const endo = await addEntry(baseUrl, { ...ENDO, requestedItems: ['pa_xrays', 'photos'] });
  const perio = await addEntry(baseUrl, { ...PERIO, requestedItems: ['photos'] });
  const ref = (await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId, requestedItemsConfirmed: ['pa_xrays', 'photos'] })).body.referral;

  const strict = await api(baseUrl, 'PATCH', REF(`/${ref.referralId}/fields`), { requestedItemsConfirmed: ['photos'] });
  assert.equal(strict.status, 400, 'not a place to set the checklist');

  const r = await api(baseUrl, 'PATCH', REF(`/${ref.referralId}/fields`), { directoryEntryId: perio.entryId });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.referral.requestedItemsConfirmed, ['photos']);
  const events = r.body.referral.events;
  assert.deepEqual(events.map((e) => e.verb), ['create', 'edit']);
  assert.equal(events[1].note, 'Changed specialist');
  // An edit that does not change the specialist leaves it alone.
  const urg = await api(baseUrl, 'PATCH', REF(`/${ref.referralId}/fields`), { urgency: 'urgent' });
  assert.deepEqual(urg.body.referral.requestedItemsConfirmed, ['photos']);
});

test('E: an approved referral is not editable by PUT, as before', async (t) => {
  switchReferrals(t);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const endo = await addEntry(baseUrl, { ...ENDO, requestedItems: ['cbct'] });
  const ref = (await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId })).body.referral;
  assert.equal((await api(baseUrl, 'POST', REF(`/${ref.referralId}/submit`))).status, 200);
  const r = await api(baseUrl, 'PUT', REF(`/${ref.referralId}`), { ...BODY, directoryEntryId: endo.entryId, requestedItemsConfirmed: ['cbct'] });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'REFERRAL_NOT_EDITABLE');
});

// ── W: warns, never blocks ──────────────────────────────────────────────────

test('W: submit with every asked item unticked moves it; the sign-off approve does too', async (t) => {
  switchReferrals(t);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const endo = await addEntry(baseUrl, { ...ENDO, requestedItems: ALL_KEYS });
  const ref = (await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId, requestedItemsConfirmed: [] })).body.referral;
  const submitted = await api(baseUrl, 'POST', REF(`/${ref.referralId}/submit`));
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  assert.equal(submitted.body.referral.status, 'pending_signoff');
  const approved = await api(baseUrl, 'POST', SIGN(`/${ref.referralId}/approve`), {});
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.referral.status, 'approved');
});

// ── R: reads ────────────────────────────────────────────────────────────────

test('R: list, hub, detail, sign-off queue and sign-off detail carry both lists; requestedItems is LIVE', async (t) => {
  switchReferrals(t);
  const od = watchOpenDental(t);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const endo = await addEntry(baseUrl, { ...ENDO, requestedItems: ['pa_xrays', 'cbct'] });
  const ref = (await createFromCase(baseUrl, c.case_id, { directoryEntryId: endo.entryId, requestedItemsConfirmed: ['cbct'] })).body.referral;
  assert.equal((await api(baseUrl, 'POST', REF(`/${ref.referralId}/submit`))).status, 200);

  // The directory changes after the save: reads follow the entry; the row keeps its ticks.
  await api(baseUrl, 'PUT', ONE(endo.entryId), { ...ENDO, requestedItems: ['pa_xrays', 'cbct', 'photos'] });
  const want = { requestedItems: ['pa_xrays', 'cbct', 'photos'], requestedItemsConfirmed: ['cbct'] };
  const pick = (r) => ({ requestedItems: r.requestedItems, requestedItemsConfirmed: r.requestedItemsConfirmed });

  const caseList = await api(baseUrl, 'GET', `/api/tc/referrals?office=roland&caseId=${c.case_id}`);
  assert.deepEqual(pick(caseList.body.referrals[0]), want, 'case list');
  const hub = await api(baseUrl, 'GET', REF('/hub'));
  assert.deepEqual(pick(hub.body.referrals[0]), want, 'hub');
  const detail = await api(baseUrl, 'GET', REF(`/${ref.referralId}`));
  assert.deepEqual(pick(detail.body.referral), want, 'detail');
  const queue = await api(baseUrl, 'GET', SIGN('/queue'));
  assert.deepEqual(pick(queue.body.referrals[0]), want, 'sign-off queue');
  const signDetail = await api(baseUrl, 'GET', SIGN(`/${ref.referralId}`));
  assert.equal(signDetail.status, 200, JSON.stringify(signDetail.body));
  assert.deepEqual(pick(signDetail.body.referral), want, 'sign-off detail');

  // Every read parses against the contract the client uses.
  for (const r of [detail.body.referral, signDetail.body.referral, ...hub.body.referrals]) {
    assert.ok(contract.TcReferral.safeParse(r).success);
  }
  assertAuditNamesNoItem(db);
  assert.deepEqual(od, []);
});

// ── S: never sent ───────────────────────────────────────────────────────────

test('S: the letter, the secure-page notice and the patient notice are identical with and without a checklist', () => {
  const base = {
    patient_name: 'Test 2, Stedi',
    reason: 'Possible cracked tooth, endo eval',
    narrative: 'Cold sensitivity #3.',
    teeth: [3],
    urgency: 'soon',
    referring_provider: 'Dr. Sample Referrer',
    doctor_note: null,
  };
  const entryBase = { practice_name: 'Sample River Endodontics', specialist_name: 'Dr. Sample Endo' };
  const withItems = {
    referral: { ...base, requested_items_confirmed: ALL_KEYS, requestedItemsConfirmed: ALL_KEYS },
    entry: { ...entryBase, requested_items: ALL_KEYS, requestedItems: ALL_KEYS },
  };
  const office = { name: 'Sample Dental', address: '1 Sample St', phone: '(555) 010-0000', replyTo: 'front@sample.invalid' };
  const args = { office, attached: ['xray.png'], onRequest: [], at: NOW, timeZone: 'America/Chicago' };

  const plain = letters.composeReferralLetter({ ...args, referral: base, entry: entryBase });
  const ticked = letters.composeReferralLetter({ ...args, ...withItems });
  assert.deepEqual(ticked, plain);
  const linked = letters.composeReferralLetter({ ...args, referral: base, entry: entryBase, withLinks: true });
  assert.deepEqual(letters.composeReferralLetter({ ...args, ...withItems, withLinks: true }), linked);

  assert.deepEqual(
    letters.composeSecureNotice({ patientName: base.patient_name, entry: withItems.entry, office }),
    letters.composeSecureNotice({ patientName: base.patient_name, entry: entryBase, office })
  );
  const pn = { patientName: base.patient_name, office, withFiles: true, sourceKind: 'case' };
  assert.deepEqual(
    letters.composePatientNotice({ ...pn, entry: withItems.entry }),
    letters.composePatientNotice({ ...pn, entry: entryBase })
  );
  for (const out of [plain, linked]) {
    const text = JSON.stringify(out);
    for (const l of Object.values(contract.TC_REFERRAL_REQUESTED_ITEM_LABELS)) assert.ok(!text.includes(l));
  }
});

test('S: the email send, the letter, and the secure referral page files are byte-untouched and never name the checklist', () => {
  // sha256 of each file on origin/develop at 23cf671 (after #369, which changed
  // the two secure-page files), before this slice. This slice touches none of them.
  // (SP-1b, disclosed edit) The two secure-page files are changed on purpose
  // by SP-1b (the findings form and route), so their byte pins — RF-2's own
  // "this slice touches none of them" — are retired; the checklist rule below
  // still holds for all four. The send and the letter stay byte-pinned (SP-1b
  // must not touch them either; tcReferralPageFindings.test.js pins them too).
  const PINS = {
    'routes/tc/referralSend.js': 'b8452541e6b2761bfe02498e1f5f6b7ae10482f5a06cdeb79ac20da0aa226773',
    'routes/tc/referralLetterText.js': '0f329e2dc90777a204e28d0fbb7fb06bc1bfe6d9082a95fd6e1f1b74fb81468c',
    'routes/referralPageWebhooks.js': null,
    'routes/tc/referralPageStore.js': null,
  };
  for (const [rel, sha] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(path.join(__dirname, '..', '..', rel));
    if (sha) assert.equal(createHash('sha256').update(bytes).digest('hex'), sha, `${rel} changed`);
    assert.doesNotMatch(bytes.toString('utf8'), /requested_?items|requestedItems/i, `${rel} names the checklist`);
  }
});

// ── O: dark ─────────────────────────────────────────────────────────────────

test('O: switched off, the directory and the referral routes refuse', async (t) => {
  switchReferrals(t, null);
  const { baseUrl, db } = await boot(t);
  const c = seedCase(db);
  const d = await api(baseUrl, 'POST', DIR(), { ...ENDO, requestedItems: ['cbct'] });
  assert.equal(d.status, 403);
  assert.equal(d.body.code, 'REFERRALS_DISABLED');
  const r = await createFromCase(baseUrl, c.case_id, { requestedItemsConfirmed: [] });
  assert.equal(r.status, 403);
  assert.equal(db.table('tc_referral_directory').length + db.table('tc_referrals').length, 0);
});
