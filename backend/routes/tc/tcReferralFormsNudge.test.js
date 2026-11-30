'use strict';

/**
 * feature/referral-forms-nudge — on the assembled /api/tc stack.
 *
 *   F1  RF-1 upload: a PDF onto a specialist → 201, version 1, the stored
 *       metadata (no blob key), one CREATE audit row; the directory list
 *       carries it as `form`
 *   F2  replace: version 2 is current, version 1 is KEPT unchanged; 200 and an
 *       UPDATE audit row with prior_state version_1; no UPDATE / DELETE is ever
 *       issued against the forms table
 *   F3  view: the current bytes, inline, nosniff, private no-store; a READ
 *       audit row precedes them; a failed audit serves nothing
 *   F4  refusals: WebP / GIF / text 415, >10 MB 413, storage unconfigured 503
 *       with no row, a bad id 400, no form 404; the filename is sanitized
 *   F5  offices never cross: a valley entry is a 404 from roland, both ways
 *   F6  a specialist with a form on file cannot be deleted (409)
 *   F7  dark: referrals off for the office → 403 REFERRALS_DISABLED; hygiene
 *       holds no TC upload
 *   S1  RF-1b mark-sent: a method alone, a method + note, a note alone (the
 *       old shape, byte-for-byte the old note); neither / an unknown method /
 *       an office field → 400; the method lands on the sent event row only
 *   S2  a method on any other move is refused before it reaches the database
 *   Q1  RF-1c: sent 8 days ago → quiet on the hub list and in /waiting; 6
 *       days → not; the patient email riding with the send does not clear it;
 *       a correspondence 2 days ago does; acknowledged does
 *   Q2  /waiting is office-scoped, quietest first, audited, takes no filter
 *   Z   zero Open Dental across every route above: no OD office handle is
 *       asked for and no outbound request is made
 *
 * Test patient: roland 12827 only; names synthetic.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');

const registry = require('../../platform/registry');
const tcReferrals = require('../../config/tcReferrals');
const odOffices = require('../../config/odOffices');
const blob = require('../../services/tc/referralAttachmentStore');
const transitions = require('./referralTransitions');
const { bootTcApp, api, auditRows } = require('./tcTestUtils');

const NOW = new Date('2026-11-29T15:00:00.000Z');
const DAY = 86_400_000;

const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 3)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4, 0), Buffer.from('WEBP'), Buffer.alloc(32, 4)]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32, 5)]);
const TEXT = Buffer.from('not a form, just some text pretending to be one..........');

// ── harness ─────────────────────────────────────────────────────────────────

function switchReferrals(t, byOffice = { roland: true, valley: true }) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_referrals_enabled' && byOffice ? { key, value: byOffice, updated_at: new Date(), updated_by: null } : null;
  tcReferrals.resetCacheForTests();
  transitions.setClockForTests(() => NOW);
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcReferrals.resetCacheForTests();
    transitions.setClockForTests(null);
  });
}

function fakeStore(t, { configured = true } = {}) {
  const saved = Object.fromEntries(['isConfigured', 'putAttachment', 'getAttachment'].map((k) => [k, blob[k]]));
  const objects = new Map();
  const puts = [];
  blob.isConfigured = () => configured;
  blob.putAttachment = async ({ tenantSlug, data, contentType, entity }) => {
    puts.push({ entity, contentType });
    const key = blob.buildKey({ tenantSlug, contentType, entity });
    objects.set(key, Buffer.from(data));
    return { key, bytes: data.length };
  };
  blob.getAttachment = async (key) => {
    if (!objects.has(key)) throw new Error('BlobNotFound');
    return objects.get(key);
  };
  t.after(() => Object.assign(blob, saved));
  return { objects, puts };
}

/**
 * Z: record every attempt to reach Open Dental — an office handle (the only
 * way to an OD client) or any outbound HTTP request that is not this test's
 * own loopback server.
 */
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

function seedEntry(db, over = {}) {
  const row = {
    entry_id: randomUUID(),
    office_id: 'roland',
    practice_name: 'River Endodontics',
    specialist_name: 'Dr. Sample Endo',
    specialty: 'Endodontics',
    contact_person: '',
    email: '',
    phone: '',
    fax: '',
    notes: '',
    preferred_format_notes: '',
    active: true,
    created_by: 'tc@carein.ai',
    created_at: NOW,
    updated_by: 'tc@carein.ai',
    updated_at: NOW,
    ...over,
  };
  db.table('tc_referral_directory').push(row);
  return row;
}

function seedReferral(db, over = {}) {
  const row = {
    referral_id: randomUUID(),
    office_id: 'roland',
    od_patient_id: 12827,
    patient_name: 'Test 2, Stedi',
    tc_case_id: null,
    source_kind: 'manual',
    source_ref: '',
    referring_provider: '',
    directory_entry_id: null,
    specialty: 'Endodontics',
    reason: 'Endo evaluation',
    teeth: '[]',
    urgency: 'routine',
    narrative: '',
    status: 'draft',
    status_changed_at: NOW,
    status_changed_by: 'tc@carein.ai',
    created_by: 'tc@carein.ai',
    created_at: NOW,
    updated_at: NOW,
    ...over,
  };
  db.table('tc_referrals').push(row);
  return row;
}

function seedEvent(db, ref, verb, at, over = {}) {
  db.table('tc_referral_events').push({
    event_id: randomUUID(),
    office_id: ref.office_id,
    referral_id: ref.referral_id,
    from_status: ref.status,
    to_status: ref.status,
    actor: 'tc@carein.ai',
    at,
    note: '',
    verb,
    ...over,
  });
}

/** A referral that went out `daysAgo` days ago (by `verb`), with its history. */
function sentReferral(db, daysAgo, { verb = 'mark_sent', office = 'roland' } = {}) {
  const at = new Date(NOW.getTime() - daysAgo * DAY);
  const ref = seedReferral(db, { office_id: office, status: 'sent', status_changed_at: at });
  seedEvent(db, ref, 'create', new Date(at.getTime() - DAY), { from_status: null, to_status: 'draft' });
  seedEvent(db, ref, verb, at, { from_status: 'approved', to_status: 'sent' });
  return ref;
}

async function upload(baseUrl, office, entryId, data, name = 'River Endo referral form.pdf', type = 'application/pdf') {
  const form = new FormData();
  form.append('file', new Blob([data], { type }), name);
  const res = await fetch(`${baseUrl}/api/tc/referrals/directory/${entryId}/form?office=${office}`, { method: 'POST', body: form });
  return { status: res.status, body: await res.json() };
}

async function view(baseUrl, office, entryId) {
  const res = await fetch(`${baseUrl}/api/tc/referrals/directory/${entryId}/form?office=${office}`);
  return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
}

const formAudits = (db) => auditRows(db).filter((a) => a.resource_type === 'tc_referral_directory_form');
const formWrites = (db) => db.log.filter((l) => /^(UPDATE|DELETE FROM) tc_referral_directory_forms/i.test(l.sql));

// ── RF-1 ────────────────────────────────────────────────────────────────────

test('F1: a PDF is stored, then its row (version 1); the directory list carries it; one CREATE audit row', async (t) => {
  switchReferrals(t);
  const { puts } = fakeStore(t);
  const od = watchOpenDental(t);
  const { baseUrl, db } = await boot(t);
  const entry = seedEntry(db);

  const r = await upload(baseUrl, 'roland', entry.entry_id, PDF);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const form = r.body.form;
  assert.equal(form.version, 1);
  assert.equal(form.contentType, 'application/pdf');
  assert.equal(form.sizeBytes, PDF.length);
  assert.equal(form.fileName, 'River Endo referral form.pdf');
  assert.equal(form.uploadedBy, 'tc@carein.ai');
  assert.ok(!('blobKey' in form) && !JSON.stringify(r.body).includes('tenant/'), 'the blob key never leaves the server');
  assert.deepEqual(puts, [{ entity: 'referral-form', contentType: 'application/pdf' }]);

  const rows = db.table('tc_referral_directory_forms');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].office_id, 'roland');
  assert.equal(rows[0].entry_id, entry.entry_id);
  assert.match(String(rows[0].blob_key), /^tenant\/carein\/tc\/referral-form\/[0-9a-f-]+\.pdf$/);

  const audits = formAudits(db);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'CREATE');
  assert.equal(audits[0].resource_id, form.formId);
  assert.equal(audits[0].office, 'roland');
  assert.equal(audits[0].source_ref, `directory_entry:${entry.entry_id}`);
  assert.equal(audits[0].prior_state, null);

  const list = await api(baseUrl, 'GET', '/api/tc/referrals/directory?office=roland');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.entries[0].form, form);
  assert.deepEqual(od, []);
});

test('F2: a replacement is version 2 and current; version 1 is kept unchanged; UPDATE audit with prior_state version_1', async (t) => {
  switchReferrals(t);
  fakeStore(t);
  const { baseUrl, db } = await boot(t);
  const entry = seedEntry(db);
  const first = await upload(baseUrl, 'roland', entry.entry_id, PDF);
  assert.equal(first.status, 201);
  const v1 = { ...db.table('tc_referral_directory_forms')[0] };

  const second = await upload(baseUrl, 'roland', entry.entry_id, PNG, 'card.png', 'image/png');
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.equal(second.body.form.version, 2);
  assert.equal(second.body.form.contentType, 'image/png');

  const rows = db.table('tc_referral_directory_forms');
  assert.equal(rows.length, 2, 'the old version is kept');
  assert.deepEqual(rows.find((r) => r.version === 1), v1, 'version 1 is untouched');
  assert.deepEqual(formWrites(db), [], 'no UPDATE or DELETE ever touches the forms table');

  const audits = formAudits(db);
  assert.deepEqual(audits.map((a) => [a.action, a.prior_state]), [['CREATE', null], ['UPDATE', 'version_1']]);

  const list = await api(baseUrl, 'GET', '/api/tc/referrals/directory?office=roland');
  assert.equal(list.body.entries[0].form.version, 2);
  const v = await view(baseUrl, 'roland', entry.entry_id);
  assert.equal(v.status, 200);
  assert.equal(v.headers.get('content-type'), 'image/png');
  assert.ok(v.bytes.equals(PNG), 'the CURRENT version is served');
});

test('F3: view serves the bytes inline, nosniff, private no-store, after a READ audit row; a failed audit serves nothing', async (t) => {
  switchReferrals(t);
  fakeStore(t);
  const { baseUrl, db } = await boot(t);
  const entry = seedEntry(db);
  const up = await upload(baseUrl, 'roland', entry.entry_id, JPEG, 'form.jpg', 'image/jpeg');
  assert.equal(up.status, 201);

  const v = await view(baseUrl, 'roland', entry.entry_id);
  assert.equal(v.status, 200);
  assert.ok(v.bytes.equals(JPEG));
  assert.equal(v.headers.get('content-type'), 'image/jpeg');
  assert.equal(v.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(v.headers.get('cache-control'), 'private, no-store');
  assert.match(v.headers.get('content-disposition'), /^inline; filename="form\.jpg"/);
  const reads = formAudits(db).filter((a) => a.action === 'READ');
  assert.equal(reads.length, 1);
  assert.equal(reads[0].resource_id, up.body.form.formId);

  db.onQuery(/INSERT INTO audit_log/, () => {
    throw new Error('audit store down');
  });
  const refused = await view(baseUrl, 'roland', entry.entry_id);
  assert.equal(refused.status, 500);
  assert.ok(!refused.bytes.equals(JPEG), 'no bytes without a trail');
});

test('F4: WebP / GIF / text are 415, >10 MB is 413, storage unconfigured is 503 with no row; bad id 400; none on file 404', async (t) => {
  switchReferrals(t);
  fakeStore(t);
  const { baseUrl, db } = await boot(t);
  const entry = seedEntry(db);
  for (const [buf, name, type] of [
    [WEBP, 'f.webp', 'image/webp'],
    [GIF, 'f.gif', 'image/gif'],
    [TEXT, 'f.pdf', 'application/pdf'],
  ]) {
    const r = await upload(baseUrl, 'roland', entry.entry_id, buf, name, type);
    assert.equal(r.status, 415, name);
    assert.equal(r.body.code, 'FORM_TYPE_NOT_ALLOWED');
  }
  const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024, 0)]);
  const tooBig = await upload(baseUrl, 'roland', entry.entry_id, big);
  assert.equal(tooBig.status, 413);
  assert.equal((await api(baseUrl, 'GET', '/api/tc/referrals/directory/not-a-uuid/form?office=roland')).status, 400);
  const none = await view(baseUrl, 'roland', entry.entry_id);
  assert.equal(none.status, 404);
  assert.equal(db.table('tc_referral_directory_forms').length, 0);
  assert.equal(formAudits(db).length, 0);
});

test('F4b: storage unconfigured → 503 before anything is read, and no row', async (t) => {
  switchReferrals(t);
  fakeStore(t, { configured: false });
  const { baseUrl, db } = await boot(t);
  const entry = seedEntry(db);
  const r = await upload(baseUrl, 'roland', entry.entry_id, PDF);
  assert.equal(r.status, 503);
  assert.equal(r.body.code, 'REFERRAL_STORAGE_UNAVAILABLE');
  assert.equal(db.table('tc_referral_directory_forms').length, 0);
});

test('F4c: the filename is sanitized — no path, no control or quote characters', async (t) => {
  switchReferrals(t);
  fakeStore(t);
  const { baseUrl, db } = await boot(t);
  const entry = seedEntry(db);
  // (The runtime's FormData percent-encodes a double quote itself, so the
  // quote rule is R4's sanitizer's own test; here: a path and | * ? < >.)
  const r = await upload(baseUrl, 'roland', entry.entry_id, PDF, 'scans\\2026/evil|<form>*?.pdf');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.form.fileName, 'evilform.pdf');
});

test('F5: offices never cross — a valley entry is a 404 from roland (upload and view), and the lists stay apart', async (t) => {
  switchReferrals(t);
  fakeStore(t);
  const { baseUrl, db } = await boot(t);
  const valley = seedEntry(db, { office_id: 'valley', practice_name: 'Valley Oral Surgery' });
  const roland = seedEntry(db);

  const cross = await upload(baseUrl, 'roland', valley.entry_id, PDF);
  assert.equal(cross.status, 404);
  assert.equal(db.table('tc_referral_directory_forms').length, 0);

  assert.equal((await upload(baseUrl, 'valley', valley.entry_id, PDF)).status, 201);
  const row = db.table('tc_referral_directory_forms')[0];
  assert.equal(row.office_id, 'valley', 'the office is the request’s, never the body’s');
  assert.equal((await view(baseUrl, 'roland', valley.entry_id)).status, 404);
  assert.equal((await view(baseUrl, 'valley', valley.entry_id)).status, 200);

  const rolandList = await api(baseUrl, 'GET', '/api/tc/referrals/directory?office=roland');
  assert.deepEqual(rolandList.body.entries.map((e) => [e.entryId, 'form' in e]), [[roland.entry_id, false]]);
});

test('F6: a specialist with a form on file cannot be deleted from the directory (409); one without still can', async (t) => {
  switchReferrals(t);
  fakeStore(t);
  const { baseUrl, db } = await boot(t);
  const withForm = seedEntry(db);
  const plain = seedEntry(db, { practice_name: 'Plain Perio' });
  assert.equal((await upload(baseUrl, 'roland', withForm.entry_id, PDF)).status, 201);
  const refused = await api(baseUrl, 'DELETE', `/api/tc/referrals/directory/${withForm.entry_id}?office=roland`);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'DIRECTORY_ENTRY_HAS_FORM');
  assert.equal(db.table('tc_referral_directory').length, 2);
  assert.equal((await api(baseUrl, 'DELETE', `/api/tc/referrals/directory/${plain.entry_id}?office=roland`)).status, 200);
});

test('F7: dark — referrals off for the office refuses the form routes 403; hygiene holds no TC upload', async (t) => {
  switchReferrals(t, { valley: true });
  fakeStore(t);
  const { baseUrl, db } = await boot(t);
  const entry = seedEntry(db);
  const r = await upload(baseUrl, 'roland', entry.entry_id, PDF);
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'REFERRALS_DISABLED');
  assert.equal((await view(baseUrl, 'roland', entry.entry_id)).status, 403);
  assert.equal((await api(baseUrl, 'GET', '/api/tc/referrals/waiting?office=roland')).status, 403);

  const hyg = await boot(t, { role: 'hygiene' });
  const e2 = seedEntry(hyg.db, { office_id: 'valley' });
  const h = await upload(hyg.baseUrl, 'valley', e2.entry_id, PDF);
  assert.equal(h.status, 403);
  assert.equal(hyg.db.table('tc_referral_directory_forms').length, 0);
});

// ── RF-1b ───────────────────────────────────────────────────────────────────

async function markSent(baseUrl, ref, body) {
  return api(baseUrl, 'POST', `/api/tc/referrals/${ref.referral_id}/mark-sent?office=roland`, body);
}
const lastEvent = (db, ref) => db.table('tc_referral_events').filter((e) => e.referral_id === ref.referral_id).at(-1);

test('S1: mark-sent takes a method, a note, or both; the method rides on the sent event row', async (t) => {
  switchReferrals(t);
  const od = watchOpenDental(t);
  const { baseUrl, db } = await boot(t);

  const a = seedReferral(db, { status: 'approved' });
  const r1 = await markSent(baseUrl, a, { method: 'fax' });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.referral.status, 'sent');
  assert.equal(lastEvent(db, a).sent_method, 'fax');
  assert.equal(lastEvent(db, a).note, 'Sent outside the app (Fax)');
  assert.equal(r1.body.referral.events.at(-1).sentMethod, 'fax');

  const b = seedReferral(db, { status: 'approved' });
  const r2 = await markSent(baseUrl, b, { method: 'their_website', how: 'Uploaded to their portal' });
  assert.equal(r2.status, 200);
  assert.equal(lastEvent(db, b).sent_method, 'their_website');
  assert.equal(lastEvent(db, b).note, 'Sent outside the app (Their website): Uploaded to their portal');

  const c = seedReferral(db, { status: 'approved' });
  const r3 = await markSent(baseUrl, c, { how: 'Faxed to their front desk' });
  assert.equal(r3.status, 200);
  assert.equal(lastEvent(db, c).note, 'Sent outside the app: Faxed to their front desk', 'the old shape, unchanged');
  assert.ok(!('sent_method' in lastEvent(db, c)), 'no method: the ordinary insert, byte-for-byte');
  assert.ok(!('sentMethod' in r3.body.referral.events.at(-1)));

  for (const body of [{}, { how: '   ' }, { method: 'carrier_pigeon' }, { method: 'fax', office: 'valley' }, { how: 'x'.repeat(301) }]) {
    const d = seedReferral(db, { status: 'approved' });
    const r = await markSent(baseUrl, d, body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(db.table('tc_referrals').find((x) => x.referral_id === d.referral_id).status, 'approved');
  }

  // The other marks still take only a note: a method there is an extra field.
  const e = sentReferral(db, 1);
  const ack = await api(baseUrl, 'POST', `/api/tc/referrals/${e.referral_id}/mark-acknowledged?office=roland`, { method: 'fax' });
  assert.equal(ack.status, 400);
  assert.deepEqual(od, []);
});

test('S2: a sent method on any other move is refused before it reaches the database', async (t) => {
  switchReferrals(t);
  const { db } = await boot(t);
  const ref = seedReferral(db, { status: 'draft' });
  const req = { tcOffice: 'roland', user: { email: 'tc@carein.ai' }, tenant: { id: 't', slug: 'carein' } };
  await assert.rejects(
    transitions.applyVerb(req, { referralId: ref.referral_id, verb: 'submit', sentMethod: 'fax' }),
    /cannot carry a sent method/
  );
});

// ── RF-1c ───────────────────────────────────────────────────────────────────

test('Q1: quiet is sent + 7 days of nothing back; the send’s own patient email does not clear it, a contact or a move does', async (t) => {
  switchReferrals(t);
  const od = watchOpenDental(t);
  const { baseUrl, db } = await boot(t);

  const quiet = sentReferral(db, 8);
  const fresh = sentReferral(db, 6);
  const emailed = sentReferral(db, 9, { verb: 'send' });
  // The patient email written with the send is not a reply from anyone…
  seedEvent(db, emailed, 'patient_email_sent', new Date(NOW.getTime() - 9 * DAY + 1000));
  // …nor is a chart note we filed ourselves.
  seedEvent(db, emailed, 'chart_note_written', new Date(NOW.getTime() - 2 * DAY));
  const contacted = sentReferral(db, 10);
  seedEvent(db, contacted, 'correspondence', new Date(NOW.getTime() - 2 * DAY), {
    correspondence_direction: 'to',
    correspondence_party: 'specialist',
    correspondence_channel: 'phone',
    note: 'Left a voicemail',
  });
  const acked = seedReferral(db, { status: 'acknowledged', status_changed_at: new Date(NOW.getTime() - 20 * DAY) });

  const hub = await api(baseUrl, 'GET', '/api/tc/referrals/hub?office=roland');
  assert.equal(hub.status, 200, JSON.stringify(hub.body));
  const byId = new Map(hub.body.referrals.map((r) => [r.referralId, r]));
  assert.deepEqual(byId.get(quiet.referral_id).quiet, { since: new Date(NOW.getTime() - 8 * DAY).toISOString(), days: 8 });
  assert.equal(byId.get(emailed.referral_id).quiet.days, 9, 'the email send counts as sent, exactly like mark-sent');
  assert.ok(!('quiet' in byId.get(fresh.referral_id)), '6 days is not quiet');
  assert.ok(!('quiet' in byId.get(contacted.referral_id)), 'a contact logged 2 days ago clears it');
  assert.ok(!('quiet' in byId.get(acked.referral_id)), 'acknowledged is past sent');

  const waiting = await api(baseUrl, 'GET', '/api/tc/referrals/waiting?office=roland');
  assert.equal(waiting.status, 200);
  assert.deepEqual(
    waiting.body.referrals.map((r) => r.referralId),
    [emailed.referral_id, quiet.referral_id],
    'quietest first'
  );
  assert.deepEqual(od, [], 'derived on read: no Open Dental, no outbound request');
});

test('Q2: /waiting is office-scoped, audited as a list read, and takes no filter', async (t) => {
  switchReferrals(t);
  const { baseUrl, db } = await boot(t);
  const roland = sentReferral(db, 12);
  const valley = sentReferral(db, 12, { office: 'valley' });

  const r = await api(baseUrl, 'GET', '/api/tc/referrals/waiting?office=roland');
  assert.equal(r.status, 200);
  assert.equal(r.body.office, 'roland');
  assert.deepEqual(r.body.referrals.map((x) => x.referralId), [roland.referral_id]);
  const v = await api(baseUrl, 'GET', '/api/tc/referrals/waiting?office=valley');
  assert.deepEqual(v.body.referrals.map((x) => x.referralId), [valley.referral_id]);
  assert.ok(v.body.referrals.every((x) => x.officeId === 'valley'));

  const reads = auditRows(db).filter((a) => a.source_ref === 'referral_waiting');
  assert.deepEqual(reads.map((a) => [a.action, a.resource_type, a.resource_id, a.office]), [
    ['READ', 'tc_referral', null, 'roland'],
    ['READ', 'tc_referral', null, 'valley'],
  ]);
  assert.equal((await api(baseUrl, 'GET', '/api/tc/referrals/waiting?office=roland&status=sent')).status, 400);
  assert.ok(!db.log.some((l) => /^(INSERT|UPDATE|DELETE)/i.test(l.sql) && !/audit_log/.test(l.sql)), 'a read writes nothing but its audit row');
});
