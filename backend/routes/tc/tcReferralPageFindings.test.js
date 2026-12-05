'use strict';

/**
 * SP-1b — findings from the specialist, through the ASSEMBLED public router
 * (routes/referralPageWebhooks.js, mounted by the email harness exactly as
 * server.js mounts it) and the signed-in /api/tc staff routes, with a FAKE ACS
 * (every request recorded), the REAL per-office Open Dental clients patched to
 * record every call, and the Blob store faked in memory.
 *
 *   H  happy path: files + note → ONE correspondence event + linked rows +
 *      ONE audit row (ids only); no email, no Open Dental, no move; the page
 *      shows "Sent to {Office} on {date}"; the specialist can open their own
 *      file (a download)
 *   T  type by the BYTES: a PDF named .png and a PNG named .pdf land as what
 *      they are; HTML or GIF bytes are refused whatever they are called
 *   Z  size: a declared body over the ceiling is answered before it is sent;
 *      one file over 10 MB is refused; exactly 10 MB passes
 *   K  the cap: 5 specialist files per referral in total, apart from staff's
 *   G  gates: no session, another address's session, another office's
 *      session, missing / wrong CSRF; closed and cancelled → neutral; the
 *      switch OFF → neutral
 *   R  rate limits: 3 an hour per session, 10 a day per token, failures count
 *   B  rollback: a failed audit or a failed second blob leaves no row and no blob
 *   O  office side: list/view with the three download headers; sign-off never
 *      sees them; the badge and the "No reply 7+ days" chip; the activity feed
 *   X  escaping, logs and audit rows; the send and the letter byte-pinned;
 *      specialist files never reach an email
 *
 * Test patients only: roland 12827 "Test 2, Stedi". Addresses @example.test.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

const publicLinkIndex = require('../../platform/publicLinkIndex');
const tcReferrals = require('../../config/tcReferrals');
const tcReferralEmail = require('../../config/tcReferralEmail');
const tcReferralPatientEmail = require('../../config/tcReferralPatientEmail');
const tcReferralSecurePage = require('../../config/tcReferralSecurePage');
const emailIdentity = require('../../config/emailIdentity');
const odOffices = require('../../config/odOffices');
const blob = require('../../services/tc/referralAttachmentStore');
const transitions = require('./referralTransitions');
const letterText = require('./referralLetterText');
const contract = require('../../tc/contract.gen.cjs');
const pageRouter = require('../referralPageWebhooks');
const { NEUTRAL_PAGE } = require('../referralLinkWebhooks');
const { auditRows } = require('./tcTestUtils');
const { bootEmailApp, resetEmailHarness, apiJson } = require('../emailTestUtils');

const NOW = new Date('2026-10-22T15:00:00.000Z'); // 10:00 CDT
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const MB = 1024 * 1024;
const SPECIALIST = 'referrals@endo.example.test';
const OTHER_SPECIALIST = 'front@perio.example.test';
const PAGE = '/api/webhooks/referral-page';
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'";

const EXTRA_ENV = [
  'TC_REFERRALS_ENABLED_ROLAND',
  'TC_REFERRALS_ENABLED_VALLEY',
  'TC_REFERRAL_EMAIL_ENABLED_ROLAND',
  'TC_REFERRAL_PATIENT_EMAIL_ENABLED_ROLAND',
  'TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND',
  'TC_REFERRAL_SECURE_PAGE_ENABLED_VALLEY',
  'TC_EMAIL_PRACTICE_NAME_ROLAND',
  'TC_EMAIL_PRACTICE_PHONE_ROLAND',
  'TC_BLOB_ACCOUNT_URL',
  'OPENDENTAL_CUSTOMER_KEY',
  'OPENDENTAL_CUSTOMER_KEY_VALLEY',
  'OPENDENTAL_ALLOW_MOCK',
];
const SAVED = Object.fromEntries(EXTRA_ENV.map((k) => [k, process.env[k]]));
const real = {
  getAttachment: blob.getAttachment,
  putAttachment: blob.putAttachment,
  deleteAttachment: blob.deleteAttachment,
};

let patched = [];
/** Every Open Dental call, by office and path. */
let odCalls = [];
let clockAt = NOW;

test.afterEach(() => {
  resetEmailHarness();
  for (const [k, v] of Object.entries(SAVED)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  for (const p of patched) p.client[p.method] = p.original;
  patched = [];
  Object.assign(blob, real);
  odOffices.resetOdOfficeCache();
  tcReferrals.resetCacheForTests();
  tcReferralEmail.resetCacheForTests();
  tcReferralPatientEmail.resetCacheForTests();
  tcReferralSecurePage.resetCacheForTests();
  emailIdentity.resetCacheForTests();
  transitions.setClockForTests(null);
});

const PATIENT_OD = { PatNum: 12827, LName: 'Test 2', FName: 'Stedi', Birthdate: '1980-01-01', HmPhone: '(918) 555-0142' };

// ── bytes ───────────────────────────────────────────────────────────────────

const PDF = (body = 'report') => Buffer.from(`%PDF-1.7\n${body}\n%%EOF\n`, 'latin1');
const PNG = (body = 'image') => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`....${body}`, 'latin1')]);
const JPEG = (body = 'photo') => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`........${body}`, 'latin1')]);
const GIF = () => Buffer.from('GIF89a......gif-bytes', 'latin1');
const HTML = () => Buffer.from('<html><body><script>alert(1)</script></body></html>', 'latin1');

/**
 * Boot: referrals + referral email ON for roland, the transport configured,
 * Open Dental patched (every call recorded, any write throws), the secure page
 * ON unless `securePage: false`, an in-memory Blob store that records puts and
 * removals, and (`tx: true`, default) a fake that ROLLS BACK: BEGIN snapshots
 * every table, ROLLBACK restores it.
 */
async function boot(t, { securePage = true, pageLimits = {}, tx = true } = {}) {
  for (const k of EXTRA_ENV) delete process.env[k];
  process.env.TC_REFERRALS_ENABLED_ROLAND = 'true';
  process.env.TC_REFERRAL_EMAIL_ENABLED_ROLAND = 'true';
  if (securePage) process.env.TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND = 'true';
  process.env.TC_EMAIL_PRACTICE_NAME_ROLAND = 'Roland Family Dental';
  process.env.TC_EMAIL_PRACTICE_PHONE_ROLAND = '(918) 555-0100';
  process.env.TC_BLOB_ACCOUNT_URL = 'https://blob.example.test';
  process.env.OPENDENTAL_CUSTOMER_KEY = 'test-roland-customer-key';
  process.env.OPENDENTAL_CUSTOMER_KEY_VALLEY = 'test-valley-customer-key';
  odOffices.resetOdOfficeCache();
  tcReferrals.resetCacheForTests();
  tcReferralEmail.resetCacheForTests();
  tcReferralPatientEmail.resetCacheForTests();
  tcReferralSecurePage.resetCacheForTests();
  clockAt = NOW;
  transitions.setClockForTests(() => clockAt);
  odCalls = [];
  for (const officeKey of ['roland', 'valley']) {
    const { client } = odOffices.getOdOffice(officeKey);
    for (const method of ['apiGetRaw', 'apiPost', 'apiPut', 'apiPatch', 'apiDelete', 'apiDeleteRaw']) {
      if (typeof client[method] !== 'function') continue;
      patched.push({ client, method, original: client[method] });
      client[method] = async (p) => {
        odCalls.push({ office: officeKey, method, path: p });
        if (method !== 'apiGetRaw') throw new Error(`Open Dental WRITE attempted: ${method} ${p}`);
        if (officeKey === 'roland' && p === '/patients/12827') return { ok: true, status: 200, data: PATIENT_OD };
        return { ok: true, status: 200, data: [] };
      };
    }
  }
  const files = new Map();
  const puts = [];
  const removed = [];
  blob.getAttachment = async (key) => {
    if (!files.has(key)) throw new Error('blob not found');
    return files.get(key);
  };
  blob.putAttachment = async ({ tenantSlug, data, contentType, entity = 'referral' }) => {
    const key = blob.buildKey({ tenantSlug, contentType, entity });
    files.set(key, data);
    puts.push({ key, entity, contentType });
    return { key, bytes: data.length };
  };
  blob.deleteAttachment = async (key) => {
    removed.push(key);
    files.delete(key);
    return true;
  };
  // The findings limits are opened wide unless a test is about them (R passes the real ones).
  const app = await bootEmailApp({
    env: {},
    pageLimits: { perClientMax: 10_000, findingsPerSessionHour: 1000, findingsPerTokenDay: 1000, ...pageLimits },
  });
  if (tx) {
    let snapshot = null;
    app.db.onQuery(/^BEGIN$/i, () => {
      snapshot = new Map([...app.db.tables].map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));
      return { rows: [], rowCount: 0 };
    });
    app.db.onQuery(/^COMMIT$/i, () => {
      snapshot = null;
      return { rows: [], rowCount: 0 };
    });
    app.db.onQuery(/^ROLLBACK$/i, () => {
      if (snapshot) app.db.tables = snapshot;
      snapshot = null;
      return { rows: [], rowCount: 0 };
    });
  }
  t.after(() => app.close());
  return { ...app, files, puts, removed };
}

const REF = (p = '', office = 'roland') => `/api/tc/referrals${p}?office=${office}`;
const SIGN = (p = '') => `/api/tc/referrals/signoff${p}?office=roland`;
const INPUT = { reason: 'Possible cracked tooth, needs endo eval', urgency: 'soon', teeth: [3], referringProvider: 'DOC1' };

function seedEntry(db, over = {}) {
  const row = {
    entry_id: randomUUID(),
    office_id: 'roland',
    practice_name: 'River Endodontics',
    specialist_name: 'Dr. Endo Example, DDS',
    specialty: 'Endodontics',
    email: 'Referrals@Endo.Example.test',
    phone: '(479) 555-0177',
    active: true,
    ...over,
  };
  db.table('tc_referral_directory').push(row);
  return row;
}

/** A staff file, as R4 stores one (source omitted, as on every row before SP-1b). */
function seedStaffFile(app, referralId, { name, ext = 'png', bytes, order = 0 }) {
  const key = `carein/tc/referral/${randomUUID()}.${ext}`;
  app.files.set(key, bytes);
  const row = {
    attachment_id: randomUUID(),
    office_id: 'roland',
    referral_id: referralId,
    file_name: name,
    content_type: blob.CONTENT_TYPE_BY_EXT[ext],
    size_bytes: bytes.length,
    blob_key: key,
    uploaded_by: 'tc@carein.ai',
    uploaded_at: new Date(Date.UTC(2026, 9, 20, 12, order)).toISOString(),
  };
  app.db.table('tc_referral_attachments').push(row);
  return row;
}

/** Walk to approved through the real routes (two staff files), send by email; returns the page link. */
async function sent(app, { entry = seedEntry(app.db) } = {}) {
  const { baseUrl, db } = app;
  const c = { case_id: randomUUID(), office_id: 'roland', patient_name: 'Test 2, Stedi', od_patient_id: 12827, status: 'pending_tc' };
  db.table('tc_cases').push(c);
  const r = await apiJson(baseUrl, 'POST', REF(), { source: { caseId: c.case_id }, referral: { ...INPUT, directoryEntryId: entry.entry_id } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.referral.referralId;
  const staff = [
    seedStaffFile(app, id, { name: 'bitewing #3.png', bytes: PNG('one'), order: 0 }),
    seedStaffFile(app, id, { name: 'periapical.pdf', ext: 'pdf', bytes: PDF('two'), order: 1 }),
  ];
  assert.equal((await apiJson(baseUrl, 'POST', REF(`/${id}/submit`), {})).status, 200);
  assert.equal((await apiJson(baseUrl, 'POST', SIGN(`/${id}/approve`), {})).status, 200);
  const before = posts(app.acsCalls).length;
  const s = await apiJson(baseUrl, 'POST', REF(`/${id}/send-email`), {});
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const email = posts(app.acsCalls).slice(before).find((call) => toOf(call) === String(entry.email).toLowerCase());
  const href = hrefsOf(email.body.content.html).find((h) => h.label === letterText.SECURE_PAGE_LINK_LABEL);
  return { id, entry, staff, token: new URL(href.href).searchParams.get('t') };
}

const posts = (acsCalls) => acsCalls.filter((c) => c.method === 'POST');
const toOf = (call) => call.body.recipients.to[0].address;
function hrefsOf(html) {
  return [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => ({ href: m[1].replace(/&amp;/g, '&'), label: m[2] }));
}
const hashOf = (token) => createHash('sha256').update(token, 'utf8').digest('hex');

/** GET/POST (form-encoded) against the page, carrying a cookie when given. */
async function hit(baseUrl, method, p, { form = null, cookie = null } = {}) {
  const res = await fetch(`${baseUrl}${p}`, {
    method,
    redirect: 'manual',
    headers: { ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  return { status: res.status, html: await res.text(), headers: res.headers, bytes: null };
}
const view = (baseUrl, token, cookie) => hit(baseUrl, 'GET', `${PAGE}/p?t=${encodeURIComponent(token)}`, { cookie });

function lastCode(acsCalls, to) {
  const mail = posts(acsCalls)
    .filter((c) => toOf(c) === to && /^Your secure code from /.test(c.body.content.subject))
    .pop();
  assert.ok(mail, `a code email to ${to}`);
  return /Your code is (\d{6})\./.exec(mail.body.content.plainText)[1];
}

/** Request a code and enter it (trusted: 30 days, so clock moves keep it); returns the cookie. */
async function signIn(app, token, to = SPECIALIST) {
  assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
  const res = await fetch(`${app.baseUrl}${PAGE}/p/verify`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ t: token, code: lastCode(app.acsCalls, to), trust: '1' }).toString(),
  });
  assert.equal(res.status, 303);
  return res.headers.getSetCookie()[0].split(';')[0];
}

const csrfOf = (html) => /name="csrf" value="([^"]+)"/.exec(html)[1];

/**
 * POST the findings form (multipart) exactly as a browser does: the token in
 * the action's query string, csrf + note + files in the body.
 * @param {{ csrf?: string|null, note?: string, files?: Array<{ name: string, bytes: Buffer, type?: string }>, cookie?: string|null }} f
 */
async function findings(app, token, { csrf = null, note = '', files = [], cookie = null } = {}) {
  const fd = new FormData();
  if (csrf != null) fd.append('csrf', csrf);
  fd.append('note', note);
  for (const f of files) fd.append('files', new Blob([f.bytes], { type: f.type || 'application/octet-stream' }), f.name);
  const res = await fetch(`${app.baseUrl}${PAGE}/p/findings?t=${encodeURIComponent(token)}`, {
    method: 'POST',
    redirect: 'manual',
    headers: cookie ? { Cookie: cookie } : {},
    body: fd,
  });
  return { status: res.status, html: await res.text(), headers: res.headers };
}

/** A verified specialist on a sent referral: the cookie and the CSRF value. */
async function ready(app, opts) {
  const s = await sent(app, opts);
  const cookie = await signIn(app, s.token);
  const csrf = csrfOf((await view(app.baseUrl, s.token, cookie)).html);
  return { ...s, cookie, csrf };
}

const eventsOf = (db, id) => db.table('tc_referral_events').filter((e) => e.referral_id === id);
const findingsEvents = (db, id) => eventsOf(db, id).filter((e) => e.correspondence_channel === 'secure_page');
const specialistRows = (db, id) => db.table('tc_referral_attachments').filter((a) => a.referral_id === id && a.source === 'specialist_page');
const referralRow = (db, id) => db.table('tc_referrals').find((r) => r.referral_id === id);
const findingsAudits = (db) => auditRows(db).filter((a) => a.resource_type === 'tc_referral.page_findings');

/** For the PR report only: with SP_SHOTS_DIR set, write what a test rendered (fake data). */
function shot(name, content) {
  const dir = process.env.SP_SHOTS_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), content, 'utf8');
}

// ── H: the happy path ───────────────────────────────────────────────────────

test('H: files + a note → ONE correspondence event, linked rows, ONE audit row; no email, no Open Dental, no move', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf, staff } = await ready(app);
  const page = await view(app.baseUrl, token, cookie);
  shot('sp1b-01-form@1280x2700.html', page.html);
  // The form: multipart, to the token in the query string, the CSRF field, a file input and a note.
  assert.match(page.html, /<h2>Send our findings<\/h2>/);
  assert.match(page.html, new RegExp(`<form method="post" action="${PAGE}/p/findings\\?t=${token}" enctype="multipart/form-data">`));
  assert.match(page.html, /<input type="file" id="findings-files" name="files" multiple accept="application\/pdf,image\/png,image\/jpeg,.pdf,.png,.jpg,.jpeg">/);
  assert.match(page.html, /<textarea id="findings-note" name="note" rows="5" maxlength="2000"><\/textarea>/);
  assert.match(page.html, /5 more files can be sent/);

  const emailsBefore = posts(app.acsCalls).length;
  const odBefore = odCalls.length;
  const auditsBefore = auditRows(app.db).length;
  const status = referralRow(app.db, id).status;
  const res = await findings(app, token, {
    cookie,
    csrf,
    note: '  Consult done. Recommend RCT on #3; patient to schedule.  ',
    files: [
      { name: 'consult letter.pdf', bytes: PDF('consult'), type: 'application/pdf' },
      { name: 'post-op.png', bytes: PNG('post-op'), type: 'image/png' },
    ],
  });
  assert.equal(res.status, 303, res.html);
  assert.equal(res.headers.get('location'), `${PAGE}/p?t=${encodeURIComponent(token)}`);
  assert.equal(odCalls.length, odBefore, 'the findings route reached no Open Dental client');
  assert.equal(posts(app.acsCalls).length, emailsBefore, 'no email');
  assert.equal(referralRow(app.db, id).status, status, 'no move');

  const ev = findingsEvents(app.db, id);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].verb, 'correspondence');
  assert.equal(ev[0].correspondence_direction, 'from');
  assert.equal(ev[0].correspondence_party, 'specialist');
  assert.equal(ev[0].actor, 'system:specialist-page');
  assert.equal(ev[0].from_status, status);
  assert.equal(ev[0].to_status, status);
  assert.equal(ev[0].note, 'Consult done. Recommend RCT on #3; patient to schedule.');
  const rows = specialistRows(app.db, id);
  assert.deepEqual(rows.map((r) => [r.file_name, r.content_type, r.correspondence_event_id, r.uploaded_by]), [
    ['consult letter.pdf', 'application/pdf', ev[0].event_id, 'system:specialist-page'],
    ['post-op.png', 'image/png', ev[0].event_id, 'system:specialist-page'],
  ]);
  assert.ok(rows.every((r) => /^tenant\/carein\/tc\/referral-findings\/[0-9a-f-]{36}\.(pdf|png)$/.test(r.blob_key)), 'their own key segment');
  assert.deepEqual(app.puts.map((p) => p.entity), ['referral-findings', 'referral-findings']);

  // One audit row for the submission: ids only.
  const audits = auditRows(app.db).slice(auditsBefore);
  assert.equal(audits.length, 1, JSON.stringify(audits));
  const a = audits[0];
  assert.equal(a.action, 'UPDATE');
  assert.equal(a.resource_type, 'tc_referral.page_findings');
  assert.equal(a.resource_id, id);
  assert.equal(a.result, 'SUCCESS');
  assert.equal(a.user_id, 'system:specialist-page');
  assert.equal(a.source_ref, `findings:${ev[0].event_id}`);
  assert.equal(a.office, 'roland');
  const s = JSON.stringify(a);
  for (const absent of [SPECIALIST, 'Consult done', 'consult letter', 'post-op', token, hashOf(token)]) assert.ok(!s.includes(absent), absent);

  // The sent state: "Sent to {Office} on {date}" with the names and sizes.
  const after = await view(app.baseUrl, token, cookie);
  shot('sp1b-02-sent@1280x2900.html', after.html);
  assert.match(after.html, /✓ Sent to Roland Family Dental on Oct 22, 2026/);
  assert.match(after.html, /<div class="letter">Consult done\. Recommend RCT on #3; patient to schedule\.<\/div>/);
  assert.match(after.html, /consult letter\.pdf<\/a> <span class="muted">\(\d+ bytes\)<\/span>/);
  assert.match(after.html, /3 more files can be sent/);
  // "Files" still lists only what the office attached.
  const filesBlock = /<h2>Files<\/h2><ul class="files">(.*?)<\/ul>/.exec(after.html)[1];
  assert.ok(filesBlock.includes('bitewing #3.png') && filesBlock.includes('periapical.pdf'));
  assert.ok(!filesBlock.includes('consult letter') && !filesBlock.includes('post-op'));
  assert.equal(staff.length, 2);

  // The specialist can open their own file: audit, then serve — as a download.
  const own = rows[0];
  const file = await hit(app.baseUrl, 'GET', `${PAGE}/p/file/${own.attachment_id}?t=${token}`, { cookie });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'application/pdf');
  assert.match(file.headers.get('content-disposition'), /^attachment; filename="consult letter.pdf"/);
  assert.equal(file.headers.get('content-security-policy'), CSP, 'the page headers, unchanged');
  assert.ok(auditRows(app.db).some((r) => r.resource_type === 'tc_referral_attachment' && r.resource_id === own.attachment_id && r.result === 'SUCCESS'));
});

test('H: a note alone is a submission; files alone are too (an empty note is stored as empty)', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  assert.equal((await findings(app, token, { cookie, csrf, note: 'Seen today, no treatment needed.' })).status, 303);
  assert.equal((await findings(app, token, { cookie, csrf, files: [{ name: 'xray.jpg', bytes: JPEG() }] })).status, 303);
  const ev = findingsEvents(app.db, id);
  assert.deepEqual(ev.map((e) => e.note), ['Seen today, no treatment needed.', '']);
  assert.equal(specialistRows(app.db, id).length, 1);
  assert.equal(specialistRows(app.db, id)[0].content_type, 'image/jpeg');
});

test('H: an empty submission (no file, no note) is refused with a plain message; nothing is stored', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const res = await findings(app, token, { cookie, csrf, note: '   \n  ' });
  assert.equal(res.status, 422);
  assert.match(res.html, /Your findings were not sent/);
  assert.match(res.html, /Choose at least one file or write a note\./);
  assert.match(res.html, /Back to the referral/);
  assert.equal(findingsEvents(app.db, id).length, 0);
  assert.equal(findingsAudits(app.db).filter((a) => a.result === 'ERROR' && a.prior_state === 'empty').length, 1);
});

test('H: a note over 2000 characters is refused, not truncated', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const res = await findings(app, token, { cookie, csrf, note: 'x'.repeat(2001) });
  assert.equal(res.status, 422);
  assert.match(res.html, /longer than 2000 characters/);
  assert.equal(findingsEvents(app.db, id).length, 0);
  assert.equal((await findings(app, token, { cookie, csrf, note: 'y'.repeat(2000) })).status, 303);
  assert.equal(findingsEvents(app.db, id)[0].note.length, 2000);
});

// ── T: the type is the bytes' ──────────────────────────────────────────────

test('T: a PDF named .png lands as a PDF; a PNG named .pdf lands as a PNG — whatever the browser declared', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const res = await findings(app, token, {
    cookie,
    csrf,
    files: [
      { name: 'scan.png', bytes: PDF('really a pdf'), type: 'image/png' },
      { name: 'photo.pdf', bytes: PNG('really a png'), type: 'application/pdf' },
    ],
  });
  assert.equal(res.status, 303, res.html);
  const rows = specialistRows(app.db, id);
  assert.deepEqual(rows.map((r) => [r.file_name, r.content_type]), [
    ['scan.png', 'application/pdf'],
    ['photo.pdf', 'image/png'],
  ]);
  assert.match(rows[0].blob_key, /\.pdf$/, 'the key extension is from the bytes');
  assert.match(rows[1].blob_key, /\.png$/);
});

test('T: HTML named .pdf, or a GIF (R4 takes GIFs; findings do not), is refused — nothing is stored', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  for (const f of [
    { name: 'report.pdf', bytes: HTML(), type: 'application/pdf' },
    { name: 'scan.png', bytes: HTML(), type: 'image/png' },
    { name: 'anim.gif', bytes: GIF(), type: 'image/gif' },
  ]) {
    const res = await findings(app, token, { cookie, csrf, files: [{ name: 'ok.pdf', bytes: PDF() }, f] });
    assert.equal(res.status, 415, f.name);
    assert.match(res.html, /Only PDF, PNG or JPEG files can be sent\./);
  }
  assert.equal(findingsEvents(app.db, id).length, 0);
  assert.equal(specialistRows(app.db, id).length, 0);
  assert.equal(app.puts.length, 0, 'nothing reached storage: the bytes are checked first');
});

// ── Z: size ─────────────────────────────────────────────────────────────────

test('Z: a declared body over the ceiling is answered 413 BEFORE the body is sent (nothing buffered)', async (t) => {
  const app = await boot(t);
  const { id, token, cookie } = await ready(app);
  const { port } = new URL(app.baseUrl);
  const declared = pageRouter.FINDINGS_BODY_MAX + 1;
  const answer = await new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: `${PAGE}/p/findings?t=${encodeURIComponent(token)}`,
        headers: { Cookie: cookie, 'Content-Type': 'multipart/form-data; boundary=xyz', 'Content-Length': String(declared) },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, body, connection: res.headers.connection }));
      }
    );
    req.on('error', (err) => (err.code === 'EPIPE' || err.code === 'ECONNRESET' ? null : reject(err)));
    // Only the first kilobyte of a body that claims to be > 50 MB.
    req.write('--xyz\r\n' + 'x'.repeat(1024));
  });
  assert.equal(answer.status, 413);
  assert.match(answer.body, /larger than 10 MB, or the upload is too large/);
  assert.equal(answer.connection, 'close');
  assert.equal(findingsEvents(app.db, id).length, 0);
  assert.equal(app.puts.length, 0);
});

test('Z: one file over 10 MB is refused (multer stops at the cut-off); exactly 10 MB passes', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const big = Buffer.concat([PDF(), Buffer.alloc(10 * MB + 1 - PDF().length, 0x20)]);
  const over = await findings(app, token, { cookie, csrf, files: [{ name: 'big.pdf', bytes: big }] });
  assert.equal(over.status, 413);
  assert.equal(findingsEvents(app.db, id).length, 0);
  const exact = Buffer.concat([PDF(), Buffer.alloc(10 * MB - PDF().length, 0x20)]);
  const ok = await findings(app, token, { cookie, csrf, files: [{ name: 'exact.pdf', bytes: exact }] });
  assert.equal(ok.status, 303, ok.html);
  assert.equal(specialistRows(app.db, id)[0].size_bytes, 10 * MB);
});

// ── K: the cap ──────────────────────────────────────────────────────────────

test('K: at most 5 specialist files per referral in total; staff files never count, and vice versa', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const three = [1, 2, 3].map((n) => ({ name: `f${n}.pdf`, bytes: PDF(`f${n}`) }));
  assert.equal((await findings(app, token, { cookie, csrf, files: three })).status, 303);
  const refused = await findings(app, token, { cookie, csrf, files: [4, 5, 6].map((n) => ({ name: `f${n}.pdf`, bytes: PDF(`f${n}`) })) });
  assert.equal(refused.status, 409);
  assert.match(refused.html, /This referral can take 2 more files \(at most 5 in total\)/);
  assert.equal(specialistRows(app.db, id).length, 3, 'nothing of the refused submission');
  assert.equal(app.removed.length, 0, 'the cap is read before any byte is stored');
  assert.equal((await findings(app, token, { cookie, csrf, files: [4, 5].map((n) => ({ name: `f${n}.pdf`, bytes: PDF(`f${n}`) })) })).status, 303);
  const sixth = await findings(app, token, { cookie, csrf, files: [{ name: 'f6.pdf', bytes: PDF('f6') }] });
  assert.equal(sixth.status, 409);
  assert.match(sixth.html, /already has the 5 files it can take\. You can still send a note\./);
  assert.equal(specialistRows(app.db, id).length, 5);
  // At the cap the form offers the note only, and a note still goes through.
  const page = await view(app.baseUrl, token, cookie);
  assert.ok(!page.html.includes('id="findings-files"'));
  assert.match(page.html, /The 5-file limit for this referral has been reached/);
  assert.equal((await findings(app, token, { cookie, csrf, note: 'One more thing.' })).status, 303);

  // Staff's cap: the two staff files + 3 more = 5; the specialist's 5 never filled it.
  for (const n of [1, 2, 3]) {
    const fd = new FormData();
    fd.append('file', new Blob([PNG(`s${n}`)], { type: 'image/png' }), `staff${n}.png`);
    const up = await fetch(`${app.baseUrl}${REF(`/${id}/attachments`)}`, { method: 'POST', body: fd });
    assert.equal(up.status, 201, `staff upload ${n}`);
  }
  const fd = new FormData();
  fd.append('file', new Blob([PNG('s4')], { type: 'image/png' }), 'staff6.png');
  const over = await fetch(`${app.baseUrl}${REF(`/${id}/attachments`)}`, { method: 'POST', body: fd });
  assert.equal(over.status, 409);
  assert.equal((await over.json()).code, 'ATTACHMENT_LIMIT');
  const hub = await apiJson(app.baseUrl, 'GET', REF('/hub'));
  assert.equal(hub.body.referrals.find((r) => r.referralId === id).attachmentCount, 5, 'the card counts staff files');
  assert.equal(specialistRows(app.db, id).length, 5, 'and the specialist\'s five are untouched');
});

test('K: six files in ONE request are refused by the parser; nothing stored', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const six = await findings(app, token, { cookie, csrf, files: [1, 2, 3, 4, 5, 6].map((n) => ({ name: `g${n}.pdf`, bytes: PDF() })) });
  assert.equal(six.status, 413);
  assert.match(six.html, /At most 5 files can be sent/);
  assert.equal(specialistRows(app.db, id).length, 0);
  assert.equal(app.puts.length, 0);
});

// ── G: the gates ────────────────────────────────────────────────────────────

test('G: no session, another address\'s session, missing or wrong CSRF — refused, nothing stored', async (t) => {
  const app = await boot(t);
  const a = await ready(app);
  const b = await sent(app, { entry: seedEntry(app.db, { practice_name: 'Perio Partners', email: OTHER_SPECIALIST }) });
  const otherCookie = await signIn(app, b.token, OTHER_SPECIALIST);
  const file = [{ name: 'x.pdf', bytes: PDF() }];

  const none = await findings(app, a.token, { csrf: a.csrf, files: file });
  assert.equal(none.status, 303, 'no session: back to the code page');
  const wrongAddress = await findings(app, a.token, { cookie: otherCookie, csrf: a.csrf, files: file });
  assert.equal(wrongAddress.status, 303, 'a session for another address does not open this token');
  const noCsrf = await findings(app, a.token, { cookie: a.cookie, files: file });
  assert.equal(noCsrf.status, 403);
  const badCsrf = await findings(app, a.token, { cookie: a.cookie, csrf: `${a.csrf.slice(0, -1)}x`, files: file });
  assert.equal(badCsrf.status, 403);
  assert.equal(findingsEvents(app.db, a.id).length, 0);
  assert.equal(app.puts.length, 0);
  assert.ok(findingsAudits(app.db).some((r) => r.result === 'UNAUTHORIZED' && r.prior_state === 'csrf'));
});

test('G: a CSRF value of the right length in characters but not in bytes is refused 403 like any wrong value, nothing stored', async (t) => {
  const app = await boot(t);
  const a = await ready(app);
  const res = await findings(app, a.token, { cookie: a.cookie, csrf: `\u00e9${a.csrf.slice(1)}`, files: [{ name: 'x.pdf', bytes: PDF() }] });
  assert.equal(res.status, 403);
  assert.match(res.html, /This page has expired/);
  assert.equal(findingsEvents(app.db, a.id).length, 0);
  assert.equal(app.puts.length, 0);
  assert.ok(findingsAudits(app.db).some((r) => r.result === 'UNAUTHORIZED' && r.prior_state === 'csrf'));
});

test('G: a session cannot submit to the same address\'s token at another office (valley never takes roland\'s session)', async (t) => {
  const app = await boot(t);
  process.env.TC_REFERRAL_SECURE_PAGE_ENABLED_VALLEY = 'true';
  tcReferralSecurePage.resetCacheForTests();
  const a = await ready(app);
  const valleyId = randomUUID();
  app.db.table('tc_referrals').push({ ...referralRow(app.db, a.id), referral_id: valleyId, office_id: 'valley', od_patient_id: 7115, patient_name: 'TestValley, Stedi' });
  const valleyToken = 'V'.repeat(43);
  app.db.table('tc_referral_page_tokens').push({
    token_hash: hashOf(valleyToken),
    office_id: 'valley',
    referral_id: valleyId,
    recipient_address: SPECIALIST,
    created_at: NOW.toISOString(),
    expires_at: new Date(NOW.getTime() + 60 * DAY).toISOString(),
    first_viewed_at: null,
    locked_until: null,
  });
  await publicLinkIndex.register({ tenant: { id: 'T1' } }, [{ hash: hashOf(valleyToken), kind: 'referral_page', expiresAt: new Date(NOW.getTime() + 61 * DAY).toISOString() }]);
  const res = await findings(app, valleyToken, { cookie: a.cookie, csrf: a.csrf, files: [{ name: 'x.pdf', bytes: PDF() }] });
  assert.equal(res.status, 303);
  assert.equal(findingsEvents(app.db, valleyId).length, 0);
  assert.equal(app.puts.length, 0);
  assert.ok(!odCalls.some((c) => c.office === 'valley'));
});

test('G: closed → the form is gone and a POST is the neutral page; cancelled → neutral too', async (t) => {
  const app = await boot(t);
  const a = await ready(app);
  // Acknowledged and patient seen still take findings.
  assert.equal((await apiJson(app.baseUrl, 'POST', REF(`/${a.id}/mark-acknowledged`), {})).status, 200);
  assert.match((await view(app.baseUrl, a.token, a.cookie)).html, /Send our findings/);
  assert.equal((await apiJson(app.baseUrl, 'POST', REF(`/${a.id}/mark-patient-seen`), {})).status, 200);
  assert.equal((await findings(app, a.token, { cookie: a.cookie, csrf: a.csrf, note: 'Seen.' })).status, 303);
  assert.equal((await apiJson(app.baseUrl, 'POST', REF(`/${a.id}/close`), {})).status, 200);
  const page = await view(app.baseUrl, a.token, a.cookie);
  assert.ok(!page.html.includes('/p/findings'), 'no form once closed');
  assert.match(page.html, /✓ Sent to Roland Family Dental/, 'what was sent stays shown');
  const closed = await findings(app, a.token, { cookie: a.cookie, csrf: a.csrf, note: 'Late note.' });
  assert.equal(closed.status, 200);
  assert.equal(closed.html, NEUTRAL_PAGE);
  assert.equal(findingsEvents(app.db, a.id).length, 1);

  const b = await ready(app, { entry: app.db.table('tc_referral_directory')[0] });
  assert.equal((await apiJson(app.baseUrl, 'POST', REF(`/${b.id}/cancel`), { note: 'Patient moved away.' })).status, 200);
  const cancelled = await findings(app, b.token, { cookie: b.cookie, csrf: b.csrf, note: 'Too late.' });
  assert.equal(cancelled.html, NEUTRAL_PAGE);
  assert.equal(findingsEvents(app.db, b.id).length, 0);
});

test('G: with the switch OFF the POST answers the neutral page and stores nothing', async (t) => {
  const app = await boot(t);
  const a = await ready(app);
  delete process.env.TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND;
  tcReferralSecurePage.resetCacheForTests();
  const res = await findings(app, a.token, { cookie: a.cookie, csrf: a.csrf, files: [{ name: 'x.pdf', bytes: PDF() }] });
  assert.equal(res.status, 200);
  assert.equal(res.html, NEUTRAL_PAGE);
  assert.equal(findingsEvents(app.db, a.id).length, 0);
  assert.equal(app.puts.length, 0);
});

// ── R: rate limits ──────────────────────────────────────────────────────────

/** The real findings limits (boot opens them wide for every other test). */
const REAL_LIMITS = { pageLimits: { findingsPerSessionHour: pageRouter.FINDINGS_PER_SESSION_HOUR, findingsPerTokenDay: pageRouter.FINDINGS_PER_TOKEN_DAY } };

test('R: 3 submissions an hour per session — failed ones count; the hour passes and it opens again', async (t) => {
  assert.equal(pageRouter.FINDINGS_PER_SESSION_HOUR, 3);
  const app = await boot(t, REAL_LIMITS);
  const { id, token, cookie, csrf } = await ready(app);
  assert.equal((await findings(app, token, { cookie, csrf, note: '' })).status, 422, 'a failure');
  assert.equal((await findings(app, token, { cookie, csrf, note: '' })).status, 422, 'a failure');
  assert.equal((await findings(app, token, { cookie, csrf, note: 'Third.' })).status, 303);
  const fourth = await findings(app, token, { cookie, csrf, note: 'Fourth.' });
  assert.equal(fourth.status, 429);
  assert.match(fourth.html, /Too many submissions from this browser in the last hour/);
  assert.equal(fourth.headers.get('retry-after'), '3600');
  assert.equal(findingsEvents(app.db, id).length, 1);
  clockAt = new Date(NOW.getTime() + HOUR + MIN);
  assert.equal((await findings(app, token, { cookie, csrf, note: 'Later.' })).status, 303);
});

test('R: 10 submissions a day per token, across hours and sessions', async (t) => {
  assert.equal(pageRouter.FINDINGS_PER_TOKEN_DAY, 10);
  const app = await boot(t, REAL_LIMITS);
  const { id, token, cookie, csrf } = await ready(app);
  let n = 0;
  for (let hour = 0; hour < 4; hour += 1) {
    clockAt = new Date(NOW.getTime() + hour * (HOUR + MIN));
    for (let i = 0; i < 3 && n < 10; i += 1) {
      n += 1;
      assert.equal((await findings(app, token, { cookie, csrf, note: `n${n}` })).status, 303, `submission ${n}`);
    }
  }
  assert.equal(n, 10);
  clockAt = new Date(NOW.getTime() + 5 * HOUR);
  // A fresh session does not reset the token's day.
  const cookie2 = await signIn(app, token);
  const csrf2 = csrfOf((await view(app.baseUrl, token, cookie2)).html);
  const eleventh = await findings(app, token, { cookie: cookie2, csrf: csrf2, note: 'eleventh' });
  assert.equal(eleventh.status, 429);
  assert.match(eleventh.html, /Too many submissions for this referral today/);
  assert.equal(findingsEvents(app.db, id).length, 10);
});

test('R: the existing per-client limiter still applies to the findings route', async (t) => {
  const app = await boot(t, { pageLimits: { perClientMax: 12 } });
  const { token, cookie, csrf } = await ready(app);
  let last;
  for (let i = 0; i < 12; i += 1) last = await findings(app, token, { cookie, csrf, note: '' });
  assert.equal(last.status, 429);
  assert.match(last.html, /Too many requests/);
});

// ── B: rollback ─────────────────────────────────────────────────────────────

test('B: a failed audit write → 503; no event, no row, and every stored blob removed', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  app.db.onQuery(/^INSERT INTO audit_log/, (_text, params) => {
    if (params.includes('tc_referral.page_findings') && params.includes('SUCCESS')) throw new Error('audit unavailable');
    return { rows: [], rowCount: 1 };
  });
  const res = await findings(app, token, { cookie, csrf, note: 'Lost?', files: [{ name: 'a.pdf', bytes: PDF('a') }, { name: 'b.png', bytes: PNG('b') }] });
  assert.equal(res.status, 503);
  assert.equal(findingsEvents(app.db, id).length, 0);
  assert.equal(specialistRows(app.db, id).length, 0);
  assert.equal(app.puts.length, 2);
  assert.deepEqual([...app.removed].sort(), app.puts.map((p) => p.key).sort(), 'both blobs removed');
  for (const p of app.puts) assert.ok(!app.files.has(p.key));
});

test('B: storage failing on the SECOND file → nothing recorded, the first blob removed', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const put = blob.putAttachment;
  let calls = 0;
  blob.putAttachment = async (args) => {
    calls += 1;
    if (calls === 2) throw Object.assign(new Error('container missing'), { code: 'REFERRAL_STORAGE_UNAVAILABLE' });
    return put(args);
  };
  const res = await findings(app, token, { cookie, csrf, files: [{ name: 'a.pdf', bytes: PDF('a') }, { name: 'b.pdf', bytes: PDF('b') }] });
  assert.equal(res.status, 503);
  assert.match(res.html, /Files cannot be received right now/);
  assert.equal(findingsEvents(app.db, id).length, 0);
  assert.equal(specialistRows(app.db, id).length, 0);
  assert.deepEqual(app.removed, [app.puts[0].key]);
});

// ── O: the office side ──────────────────────────────────────────────────────

test('O: staff list shows the source; the specialist file downloads with attachment + nosniff + CSP sandbox; staff files stay inline', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf, staff } = await ready(app);
  assert.equal((await findings(app, token, { cookie, csrf, files: [{ name: 'consult.pdf', bytes: PDF('consult') }] })).status, 303);
  const list = await apiJson(app.baseUrl, 'GET', REF(`/${id}/attachments`));
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.attachments.map((a) => [a.fileName, a.source]), [
    ['bitewing #3.png', 'staff'],
    ['periapical.pdf', 'staff'],
    ['consult.pdf', 'specialist_page'],
  ]);
  const ext = list.body.attachments[2];
  const res = await fetch(`${app.baseUrl}${REF(`/${id}/attachments/${ext.attachmentId}`)}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="consult.pdf"/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('content-security-policy'), 'sandbox');
  assert.ok(auditRows(app.db).some((a) => a.resource_type === 'tc_referral_attachment' && a.resource_id === ext.attachmentId && a.result === 'SUCCESS'));
  const staffView = await fetch(`${app.baseUrl}${REF(`/${id}/attachments/${staff[0].attachment_id}`)}`);
  assert.match(staffView.headers.get('content-disposition'), /^inline; /, 'R4 unchanged for staff files');
  assert.equal(staffView.headers.get('content-security-policy'), null);
});

test('O: the doctor\'s sign-off route never lists or serves a specialist file (filtered, not merely status-gated)', async (t) => {
  const app = await boot(t);
  const entry = seedEntry(app.db);
  const c = { case_id: randomUUID(), office_id: 'roland', patient_name: 'Test 2, Stedi', od_patient_id: 12827, status: 'pending_tc' };
  app.db.table('tc_cases').push(c);
  const r = await apiJson(app.baseUrl, 'POST', REF(), { source: { caseId: c.case_id }, referral: { ...INPUT, directoryEntryId: entry.entry_id } });
  const id = r.body.referral.referralId;
  const staff = seedStaffFile(app, id, { name: 'bitewing.png', bytes: PNG() });
  assert.equal((await apiJson(app.baseUrl, 'POST', REF(`/${id}/submit`), {})).status, 200);
  // Sign-off only reads a referral awaiting it, which can never carry findings
  // (they need sent or later). To prove the FILTER itself, a specialist row is
  // put on one directly.
  const ext = {
    ...staff,
    attachment_id: randomUUID(),
    file_name: 'specialist-report.pdf',
    content_type: 'application/pdf',
    blob_key: `tenant/carein/tc/referral-findings/${randomUUID()}.pdf`,
    source: 'specialist_page',
    correspondence_event_id: randomUUID(),
  };
  app.db.table('tc_referral_attachments').push(ext);
  app.files.set(ext.blob_key, PDF());
  const list = await apiJson(app.baseUrl, 'GET', SIGN(`/${id}/attachments`));
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.deepEqual(list.body.attachments.map((a) => [a.fileName, a.source]), [['bitewing.png', 'staff']]);
  assert.equal((await apiJson(app.baseUrl, 'GET', SIGN(`/${id}/attachments/${ext.attachment_id}`))).status, 404);
  assert.equal((await fetch(`${app.baseUrl}${SIGN(`/${id}/attachments/${staff.attachment_id}`)}`)).status, 200, 'staff files unchanged');
  // The TC staff route lists both.
  const tc = await apiJson(app.baseUrl, 'GET', REF(`/${id}/attachments`));
  assert.deepEqual(tc.body.attachments.map((a) => a.source), ['staff', 'specialist_page']);
});

test('O: the card — "findings" on the hub read, Last contact = secure page; it clears "No reply 7+ days"', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  clockAt = new Date(NOW.getTime() + 8 * DAY);
  let card = (await apiJson(app.baseUrl, 'GET', REF('/hub'))).body.referrals.find((r) => r.referralId === id);
  assert.ok(card.quiet, 'quiet after 8 days with nothing back (the page view does not count)');
  assert.equal(card.findings ?? null, null);
  assert.equal((await findings(app, token, { cookie, csrf, note: 'Report attached next week.' })).status, 303);
  card = (await apiJson(app.baseUrl, 'GET', REF('/hub'))).body.referrals.find((r) => r.referralId === id);
  assert.equal(card.quiet, undefined, 'a findings submission clears the chip (a correspondence event, not ignored)');
  assert.deepEqual(card.findings, { at: clockAt.toISOString() });
  assert.equal(card.lastCorrespondence.channel, 'secure_page');
  assert.equal(card.lastCorrespondence.note, 'Report attached next week.');
  assert.equal(contract.referralFindingsBadge(card), 'Findings received Oct 30');
  assert.equal(contract.referralLastContactLine(card.lastCorrespondence, 'America/Chicago'), 'Last contact: From specialist · Secure page, Oct 30');
  // The detail read's history carries the row, labelled.
  const detail = await apiJson(app.baseUrl, 'GET', REF(`/${id}`));
  const row = detail.body.referral.events.find((e) => e.verb === 'correspondence');
  assert.deepEqual(row.correspondence, { direction: 'from', party: 'specialist', channel: 'secure_page' });
  assert.equal(contract.referralCorrespondenceLabel(row.correspondence), 'From specialist · Secure page');
  assert.equal(contract.TcReferral.safeParse(detail.body.referral).success, true, 'the client contract parses it');
});

test('O: staff can never log a "secure_page" correspondence themselves', async (t) => {
  const app = await boot(t);
  const { id } = await sent(app);
  const r = await apiJson(app.baseUrl, 'POST', REF(`/${id}/correspondence`), { direction: 'from', party: 'specialist', channel: 'secure_page', note: 'Pretend.' });
  assert.equal(r.status, 400);
  assert.equal(findingsEvents(app.db, id).length, 0);
});

// ── X: escaping, the trail, the send, the letter ────────────────────────────

test('X: the specialist\'s note and file names are never rendered as HTML', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  const note = '<script>alert("n")</script> & <b>bold</b>';
  const name = '<img src=x onerror=alert(1)>.pdf';
  assert.equal((await findings(app, token, { cookie, csrf, note, files: [{ name, bytes: PDF() }] })).status, 303);
  const page = (await view(app.baseUrl, token, cookie)).html;
  assert.ok(!page.includes('<script>alert'), 'the note is escaped');
  assert.ok(!page.includes('<img src=x'), 'the file name is escaped (or sanitized)');
  assert.ok(page.includes('&lt;script&gt;alert(&quot;n&quot;)&lt;/script&gt; &amp; &lt;b&gt;bold&lt;/b&gt;'));
  // Staff: JSON, which the client renders as text (React escapes); the row is stored as typed, sanitized.
  const stored = specialistRows(app.db, id)[0].file_name;
  assert.ok(!/[<>"]/.test(stored), `sanitized: ${stored}`);
  // A refusal page naming a bad file escapes it too.
  const bad = await findings(app, token, { cookie, csrf, files: [{ name: '<b>x</b>.pdf', bytes: HTML() }] });
  assert.equal(bad.status, 415);
  assert.ok(!bad.html.includes('<b>x</b>'));
});

test('X: no log line or audit row carries the address, a token, a note or a file name; headers unchanged on every findings answer', async (t) => {
  const app = await boot(t);
  const logs = [];
  for (const m of ['log', 'warn', 'error']) t.mock.method(console, m, (...a) => logs.push(a.join(' ')));
  const { token, cookie, csrf } = await ready(app);
  const answers = [
    await findings(app, token, { cookie, csrf, note: 'Private clinical words.', files: [{ name: 'patient-scan.pdf', bytes: PDF() }] }),
    await findings(app, token, { cookie, csrf, note: '' }),
    await findings(app, token, { cookie, note: 'no csrf' }),
    await findings(app, token, { csrf, note: 'no cookie' }),
    await findings(app, 'nope', { note: 'bad token' }),
  ];
  for (const r of answers) {
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('content-security-policy'), CSP);
  }
  for (const a of findingsAudits(app.db)) {
    const s = JSON.stringify(a);
    for (const absent of [SPECIALIST, token, hashOf(token), 'Private clinical', 'patient-scan', 'no csrf']) assert.ok(!s.includes(absent), s);
    // The anonymous hit's actor or the page's — never a person or an address.
    assert.ok([null, undefined, pageRouter.ANON_ACTOR, pageRouter.PAGE_ACTOR].includes(a.user_id), a.user_id);
    if (a.endpoint) assert.ok(!a.endpoint.includes('?'), a.endpoint);
  }
  for (const line of logs) {
    for (const absent of [SPECIALIST, token, 'Private clinical', 'patient-scan']) assert.ok(!line.includes(absent), line);
  }
});

test('X: specialist files never reach an email, the letter, its snapshot or the sign-off payload', async (t) => {
  const app = await boot(t);
  const { id, token, cookie, csrf } = await ready(app);
  assert.equal(
    (await findings(app, token, { cookie, csrf, note: 'Findings note text.', files: [{ name: 'specialist-report.pdf', bytes: PDF('specialist-bytes') }] })).status,
    303
  );
  // The send runs only from `approved`, and nothing leads back there from a status that takes findings.
  const acsBefore = posts(app.acsCalls).length;
  const again = await apiJson(app.baseUrl, 'POST', REF(`/${id}/send-email`), {});
  assert.equal(again.status, 409);
  assert.equal(posts(app.acsCalls).length, acsBefore, 'no email request');
  const statuses = contract.TcReferralStatus.options;
  const verbs = contract.TcReferralMoveVerb ? contract.TcReferralMoveVerb.options : ['send', 'submit', 'withdraw', 'cancel', 'approve', 'decline', 'reopen', 'return', 'mark_sent', 'mark_acknowledged', 'mark_patient_seen', 'close'];
  const reach = new Set(contract.TC_REFERRAL_FINDINGS_STATUSES);
  for (let grew = true; grew; ) {
    grew = false;
    for (const from of [...reach]) {
      for (const verb of verbs) {
        for (const signoffRequired of [true, false]) {
          const to = contract.referralNextStatus(from, verb, { signoffRequired });
          if (to && !reach.has(to)) {
            reach.add(to);
            grew = true;
          }
        }
      }
    }
  }
  assert.ok(!reach.has('approved'), `no path from a findings status back to approved: ${[...reach].join(', ')}`);
  assert.ok(statuses.includes('approved'));
  // Every request ACS ever got, byte for byte: no specialist name, note or bytes.
  for (const call of app.acsCalls) {
    const raw = typeof call.raw === 'string' ? call.raw : JSON.stringify(call.body);
    for (const absent of ['specialist-report', 'Findings note text', Buffer.from(PDF('specialist-bytes')).toString('base64')]) assert.ok(!raw.includes(absent));
  }
  // The send's write-once snapshot (the letter) names only the staff files.
  const send = eventsOf(app.db, id).find((e) => e.verb === 'send');
  const snap = typeof send.letter_snapshot === 'string' ? JSON.parse(send.letter_snapshot) : send.letter_snapshot;
  assert.ok(!JSON.stringify(snap).includes('specialist-report'));
  // The sign-off detail read and its file list.
  const signoff = await apiJson(app.baseUrl, 'GET', SIGN(`/${id}/attachments`));
  assert.ok(!JSON.stringify(signoff.body).includes('specialist-report'));
});

test('X: the send and the letter are byte-untouched (sha256 on origin/develop at 3a1346c); the findings code names no Open Dental client', () => {
  const PINS = {
    'routes/tc/referralSend.js': 'b8452541e6b2761bfe02498e1f5f6b7ae10482f5a06cdeb79ac20da0aa226773',
    'routes/tc/referralLetterText.js': '0f329e2dc90777a204e28d0fbb7fb06bc1bfe6d9082a95fd6e1f1b74fb81468c',
  };
  for (const [rel, sha] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(path.join(__dirname, '..', '..', rel));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha, `${rel} changed`);
  }
  const storeSrc = fs.readFileSync(path.join(__dirname, 'referralFindingsStore.js'), 'utf8');
  assert.doesNotMatch(storeSrc, /odOffices|openDental|OpenDental|referralPatientContact|referralPatientInsurance/);
  const routeSrc = fs.readFileSync(path.join(__dirname, '..', 'referralPageWebhooks.js'), 'utf8');
  const handler = routeSrc.slice(routeSrc.indexOf('async function postFindings'), routeSrc.indexOf('// ── the verified page'));
  assert.ok(handler.length > 1000);
  assert.doesNotMatch(handler, /patientContact|patientInsurance|odOffices|liveRead|renderReferral/);
});

test('X: the activity feed labels the row "Secure page", never the raw channel; the R6.9 rows keep their words', () => {
  const feed = require('./activityFeed');
  const row = (channel, note) => ({
    event_id: randomUUID(),
    referral_id: randomUUID(),
    from_status: 'sent',
    to_status: 'sent',
    actor: 'system:specialist-page',
    at: NOW,
    note,
    verb: 'correspondence',
    correspondence_direction: 'from',
    correspondence_party: 'specialist',
    correspondence_channel: channel,
  });
  const item = feed.mapReferralEvent(row('secure_page', 'Consult done.'), { tc_case_id: null, specialty: 'Endodontics' }, 'c1');
  assert.equal(item.title, 'Referral correspondence from the specialist (Secure page)');
  assert.equal(item.body, 'Consult done.');
  assert.equal(item.audience, 'external');
  assert.equal(item.direction, 'inbound');
  const phone = feed.mapReferralEvent({ ...row('phone', 'Called.'), actor: 'tc@carein.ai' }, { tc_case_id: null }, 'c1');
  assert.equal(phone.title, 'Referral correspondence from the specialist (phone)');
});
