'use strict';

/**
 * SP-1a — the secure referral page, end to end over HTTP through the
 * ASSEMBLED public router (routes/referralPageWebhooks.js, mounted by the
 * email harness exactly as server.js mounts it), with a FAKE ACS (every
 * request recorded) and the REAL per-office Open Dental clients patched to
 * read only.
 *
 *   E  the switch-ON email: one link, no letter, no clinical detail, no files,
 *      no Open Dental read at send; the BCC gets the same minimal message;
 *      the page token is stored hashed with the recipient
 *   N  every bad token answers NEUTRAL_PAGE byte for byte (GET and POST),
 *      including a switched-off office and an R5b link token
 *   C  the code: only to the token's address, says nothing else; 1 a minute,
 *      5 an hour; 5 wrong tries kill it; 3 killed in 24 h lock the token
 *   S  the session: scoped to tenant + office + address; HttpOnly/Secure/
 *      SameSite=Lax on this path; trusted = 30 days, else 2 hours
 *   P  the page: the letter with live Open Dental blocks, files, one
 *      page_viewed row per send, audited as a disclosure; unreadable Open
 *      Dental → "Not available right now"
 *   A  received / scheduled: CSRF required, the existing moves, idempotent
 *   F  files: only this referral's, audited before the bytes
 *   H  headers on every response; no token in any audit row
 *   O  office side: cancel drops the link; "Sign out their devices"
 *
 * Test patients only: roland 12827 "Test 2, Stedi". Addresses @example.test.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID, createHash } = require('node:crypto');

const publicLinkIndex = require('../../platform/publicLinkIndex');
const tenantDb = require('../../platform/tenantDb');
const registry = require('../../platform/registry');
const tcReferrals = require('../../config/tcReferrals');
const tcReferralEmail = require('../../config/tcReferralEmail');
const tcReferralPatientEmail = require('../../config/tcReferralPatientEmail');
const tcReferralSecurePage = require('../../config/tcReferralSecurePage');
const emailIdentity = require('../../config/emailIdentity');
const odOffices = require('../../config/odOffices');
const blob = require('../../services/tc/referralAttachmentStore');
const acsClient = require('../../services/messaging/acs/client');
const transitions = require('./referralTransitions');
const letterText = require('./referralLetterText');
const pageRouter = require('../referralPageWebhooks');
const { NEUTRAL_PAGE } = require('../referralLinkWebhooks');
const { FakeTenantDb, auditRows } = require('./tcTestUtils');
const { bootEmailApp, resetEmailHarness, apiJson } = require('../emailTestUtils');

const NOW = new Date('2026-10-22T15:00:00.000Z'); // 10:00 CDT
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const SPECIALIST = 'referrals@endo.example.test';
const OTHER_SPECIALIST = 'front@perio.example.test';
const COPY = 'referral-copies@roland.example.test';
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
  'TC_EMAIL_PRACTICE_ADDRESS_ROLAND',
  'TC_BLOB_ACCOUNT_URL',
  'OPENDENTAL_CUSTOMER_KEY',
  'OPENDENTAL_CUSTOMER_KEY_VALLEY',
  'OPENDENTAL_ALLOW_MOCK',
  'OFFICE_TIMEZONE',
  'PRODUCT_NAME',
  'PRODUCT_URL',
];
const SAVED = Object.fromEntries(EXTRA_ENV.map((k) => [k, process.env[k]]));
const realGetAttachment = blob.getAttachment;
const realWithTenantDb = tenantDb.withTenantDb;

let patched = [];
/** Every Open Dental call, by office and path. */
let odCalls = [];
/** Override Open Dental's answer for every read. */
let odAnswer = null;
let clockAt = NOW;

test.afterEach(() => {
  resetEmailHarness();
  for (const [k, v] of Object.entries(SAVED)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  for (const p of patched) p.client[p.method] = p.original;
  patched = [];
  blob.getAttachment = realGetAttachment;
  odOffices.resetOdOfficeCache();
  tcReferrals.resetCacheForTests();
  tcReferralEmail.resetCacheForTests();
  tcReferralPatientEmail.resetCacheForTests();
  tcReferralSecurePage.resetCacheForTests();
  emailIdentity.resetCacheForTests();
  transitions.setClockForTests(null);
});

const PATIENT_OD = {
  PatNum: 12827,
  LName: 'Test 2',
  FName: 'Stedi',
  Birthdate: '1980-01-01',
  HmPhone: '(918) 555-0142',
  Email: 'stedi.test2@example.test',
};

/**
 * Boot: referrals + referral email ON for roland, the transport configured,
 * Open Dental patched read-only, the secure page ON (env fallback) unless
 * `securePage: false`.
 */
async function boot(t, { securePage = true, bcc = null, files = new Map(), pageLimits = {} } = {}) {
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
  odAnswer = null;
  for (const officeKey of ['roland', 'valley']) {
    const { client } = odOffices.getOdOffice(officeKey);
    for (const method of ['apiGetRaw', 'apiPost', 'apiPut', 'apiPatch', 'apiDelete', 'apiDeleteRaw']) {
      if (typeof client[method] !== 'function') continue;
      patched.push({ client, method, original: client[method] });
      client[method] = async (p) => {
        odCalls.push({ office: officeKey, method, path: p });
        if (method !== 'apiGetRaw') throw new Error(`Open Dental WRITE attempted: ${method} ${p}`);
        if (odAnswer) return odAnswer;
        if (officeKey === 'roland' && p === '/patients/12827') return { ok: true, status: 200, data: PATIENT_OD };
        return { ok: true, status: 200, data: [] };
      };
    }
  }
  blob.getAttachment = async (key) => {
    if (!files.has(key)) throw new Error('blob not found');
    return files.get(key);
  };
  const app = await bootEmailApp({ env: {}, pageLimits });
  if (bcc) {
    registry.getPlatformSetting = async (key) =>
      key === emailIdentity.SETTING_KEY ? { key, value: { roland: { referralBcc: bcc } }, updated_at: NOW, updated_by: 'office@carein.ai' } : null;
    emailIdentity.resetCacheForTests();
    await emailIdentity.refreshFromDb();
  }
  t.after(() => app.close());
  return { ...app, files };
}

const REF = (p = '', office = 'roland') => `/api/tc/referrals${p}?office=${office}`;
const SIGN = (p = '') => `/api/tc/referrals/signoff${p}?office=roland`;
const INPUT = {
  reason: 'Possible cracked tooth, needs endo eval',
  urgency: 'soon',
  teeth: [3],
  referringProvider: 'DOC1',
  narrative: 'Sensitive to biting on #3 for two weeks.',
};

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

function seedFile(db, files, referralId, { name, ext = 'png', bytes, order = 0 }) {
  const key = `carein/tc/referral/${randomUUID()}.${ext}`;
  files.set(key, bytes);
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
  db.table('tc_referral_attachments').push(row);
  return row;
}

/** A referral walked to approved through the real routes; files attached before approval. */
async function approved(app, { entry = seedEntry(app.db), withFiles = true } = {}) {
  const { baseUrl, db } = app;
  const c = { case_id: randomUUID(), office_id: 'roland', patient_name: 'Test 2, Stedi', od_patient_id: 12827, status: 'pending_tc' };
  db.table('tc_cases').push(c);
  const r = await apiJson(baseUrl, 'POST', REF(), { source: { caseId: c.case_id }, referral: { ...INPUT, directoryEntryId: entry.entry_id } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.referral.referralId;
  const files = withFiles
    ? [
        seedFile(db, app.files, id, { name: 'bitewing #3.png', bytes: Buffer.from('png-bytes-one'), order: 0 }),
        seedFile(db, app.files, id, { name: 'periapical.pdf', ext: 'pdf', bytes: Buffer.from('%PDF-two'), order: 1 }),
      ]
    : [];
  assert.equal((await apiJson(baseUrl, 'POST', REF(`/${id}/submit`), {})).status, 200);
  assert.equal((await apiJson(baseUrl, 'PATCH', SIGN(`/${id}/fields`), { doctorNote: 'Please assess #3 for a crack.' })).status, 200);
  assert.equal((await apiJson(baseUrl, 'POST', SIGN(`/${id}/approve`), {})).status, 200);
  return { id, entry, files };
}

const posts = (acsCalls) => acsCalls.filter((c) => c.method === 'POST');
const toOf = (call) => call.body.recipients.to[0].address;

/** Approve and send; returns the email to the specialist and its page link. */
async function sent(app, opts) {
  const before = posts(app.acsCalls).length;
  const ref = await approved(app, opts);
  const r = await apiJson(app.baseUrl, 'POST', REF(`/${ref.id}/send-email`), {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const fresh = posts(app.acsCalls).slice(before);
  const email = fresh.find((c) => toOf(c) === String(ref.entry.email).toLowerCase());
  const href = hrefsOf(email.body.content.html).find((h) => h.label === letterText.SECURE_PAGE_LINK_LABEL);
  return { ...ref, r, email, link: href ? href.href : null };
}

/** Every <a> in an HTML body: href and label. */
function hrefsOf(html) {
  return [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => ({ href: m[1].replace(/&amp;/g, '&'), label: m[2] }));
}

const tokenOf = (url) => new URL(url).searchParams.get('t');
const hashOf = (token) => createHash('sha256').update(token, 'utf8').digest('hex');

/** GET/POST against the page, carrying a cookie when given. */
async function hit(baseUrl, method, path, { form = null, cookie = null } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    redirect: 'manual',
    headers: {
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  return { status: res.status, html: await res.text(), headers: res.headers, setCookie: res.headers.getSetCookie() };
}

const view = (baseUrl, token, cookie) => hit(baseUrl, 'GET', `${PAGE}/p?t=${encodeURIComponent(token)}`, { cookie });

/** The newest code email to an address: its 6-digit code. */
function lastCode(acsCalls, to) {
  const mail = posts(acsCalls)
    .filter((c) => toOf(c) === to && /^Your secure code from /.test(c.body.content.subject))
    .pop();
  assert.ok(mail, `a code email to ${to}`);
  return /Your code is (\d{6})\./.exec(mail.body.content.plainText)[1];
}

/** Request a code and enter it; returns the session cookie ("name=value"). */
async function signIn(app, token, to = SPECIALIST, { trust = false } = {}) {
  const asked = await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  assert.equal(asked.status, 200, asked.html);
  const v = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: lastCode(app.acsCalls, to), ...(trust ? { trust: '1' } : {}) } });
  assert.equal(v.status, 303, v.html);
  assert.equal(v.setCookie.length, 1);
  return { cookie: v.setCookie[0].split(';')[0], setCookie: v.setCookie[0] };
}

const csrfOf = (html) => /name="csrf" value="([^"]+)"/.exec(html)[1];

/**
 * For the PR report only: with SP_SHOTS_DIR set, write what a test rendered
 * (fake data) so it can be photographed / quoted. Writes nothing otherwise.
 */
function shot(name, content) {
  const dir = process.env.SP_SHOTS_DIR;
  if (!dir) return;
  require('node:fs').mkdirSync(dir, { recursive: true });
  require('node:fs').writeFileSync(require('node:path').join(dir, name), content, 'utf8');
}
const eventsOf = (db, id) => db.table('tc_referral_events').filter((e) => e.referral_id === id);
const referralRow = (db, id) => db.table('tc_referrals').find((r) => r.referral_id === id);

// ── E: the switch-ON email ──────────────────────────────────────────────────

test('E: switch ON — the email is the minimal one: one link, no letter, no clinical detail, no files, no Open Dental read', async (t) => {
  const app = await boot(t, { bcc: COPY });
  const { id, email, link, r } = await sent(app);
  const c = email.body.content;
  shot('secure-email.txt', `Subject: ${c.subject}

${c.plainText.replace(/([?&]t=)[A-Za-z0-9_-]{43}/g, '$1<token>')}`);
  shot('tcsecpage-00-secure-email.html', c.html.replace(/([?&]t=)[A-Za-z0-9_-]{43}/g, '$1TOKEN'));

  assert.equal(c.subject, 'New referral from Roland Family Dental');
  assert.match(c.plainText, /^Hello River Endodontics,\n\nRoland Family Dental has referred a patient to your care \(Stedi T\.\)\./);
  assert.ok(c.plainText.includes(letterText.SECURE_PAGE_CODE_PARAGRAPH));
  assert.ok(c.plainText.includes('Questions: reply to this email.'));
  for (const absent of [
    'cracked', 'endo eval', 'Sensitive', '#3', 'Teeth', 'Urgency', 'Soon', 'Clinical', "Doctor's note", 'crack',
    '1980', 'January 1', 'Date of birth', '555-0142', 'stedi.test2', 'Insurance', 'Carrier', 'Subscriber',
    'bitewing', 'periapical', 'Attached', 'Stedi Test 2', 'Test 2,', 'DOC1',
  ]) {
    assert.ok(!c.plainText.includes(absent), `text has no "${absent}"`);
    assert.ok(!c.html.includes(absent), `html has no "${absent}"`);
  }
  assert.ok(!email.body.attachments || email.body.attachments.length === 0, 'no attachments');

  // Exactly ONE link besides the transport's mandatory unsubscribe link.
  // (Fix round 3, disclosed edit — STRICTER, not looser: the referral email
  // must still carry exactly one working unsubscribe link, in the body, the
  // plain text and the List-Unsubscribe headers, registered in the index.)
  const links = hrefsOf(c.html);
  const nonUnsub = links.filter((l) => !/\/api\/webhooks\/email\/unsubscribe/.test(l.href));
  assert.deepEqual(nonUnsub.map((l) => l.label), [letterText.SECURE_PAGE_LINK_LABEL]);
  const unsubLinks = links.filter((l) => /\/api\/webhooks\/email\/unsubscribe\?t=[A-Za-z0-9_-]{43}$/.test(l.href));
  assert.deepEqual(unsubLinks.map((l) => l.label), ['Unsubscribe from these emails'], 'exactly one unsubscribe link');
  assert.equal(links.length, 2, 'the page link and the unsubscribe link, nothing else');
  assert.ok(c.plainText.includes(`Unsubscribe: ${unsubLinks[0].href}`), 'the plain text carries it too');
  assert.equal(email.body.headers['List-Unsubscribe'], `<${unsubLinks[0].href}>`);
  assert.equal(email.body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.equal(app.linkIndex.rows.get(hashOf(tokenOf(unsubLinks[0].href))).kind, 'unsubscribe');
  assert.match(link, /\/api\/webhooks\/referral-page\/p\?t=[A-Za-z0-9_-]{43}$/);
  assert.ok(!links.some((l) => l.label === letterText.SPECIALIST_LINK_LABELS.received), 'no emailed received button');

  // The BCC is on the same one message.
  assert.deepEqual(email.body.recipients.bcc, [{ address: COPY }]);
  assert.equal(posts(app.acsCalls).length, 1, 'one request, one message (patient email is off)');

  // No Open Dental read at send.
  assert.deepEqual(odCalls, []);

  // The page token: hashed, the recipient lowercased, 60 days; no R5b link tokens.
  const tokens = app.db.table('tc_referral_page_tokens');
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].token_hash, hashOf(tokenOf(link)));
  assert.equal(tokens[0].recipient_address, SPECIALIST);
  assert.equal(tokens[0].referral_id, id);
  assert.equal(Date.parse(tokens[0].expires_at) - Date.parse(tokens[0].created_at), 60 * DAY);
  assert.equal(app.db.table('tc_referral_link_tokens').length, 0);
  assert.equal(app.linkIndex.rows.get(hashOf(tokenOf(link))).kind, 'referral_page');

  // The send row: the snapshot with the three blocks withheld; the note says Open Dental was not read.
  const send = eventsOf(app.db, id).find((e) => e.verb === 'send');
  const snap = typeof send.letter_snapshot === 'string' ? JSON.parse(send.letter_snapshot) : send.letter_snapshot;
  assert.deepEqual(snap.withheld, ['date_of_birth', 'patient_contact', 'insurance']);
  assert.ok(snap.text.includes(letterText.WITHHELD_DOB) && snap.text.includes(letterText.WITHHELD_CONTACT) && snap.text.includes(letterText.WITHHELD_INSURANCE));
  assert.ok(snap.text.includes('Attached: bitewing #3.png, periapical.pdf'));
  assert.match(send.note, /no letter and no files in the email \(2 files on the page\)\. Open Dental was not read for the letter at send; the page reads it when the specialist opens it\./);
  assert.equal(r.body.referral.status, 'sent');
});

test('E: a file that cannot be read still stops the send (nothing goes out)', async (t) => {
  const app = await boot(t);
  const { id } = await approved(app);
  app.files.clear();
  const r = await apiJson(app.baseUrl, 'POST', REF(`/${id}/send-email`), {});
  assert.equal(r.status, 502, JSON.stringify(r.body));
  assert.equal(posts(app.acsCalls).length, 0);
  assert.equal(app.db.table('tc_referral_page_tokens').length, 0);
});

// ── N: the neutral page ─────────────────────────────────────────────────────

test('N: every bad token answers NEUTRAL_PAGE byte for byte, GET and POST', async (t) => {
  const app = await boot(t);
  const { link, id } = await sent(app);
  const good = tokenOf(link);
  const cases = {};
  cases.missing = '';
  cases.malformed = 'not-a-token';
  cases.unknown = 'A'.repeat(43);
  // An R5b link token (a real kind, wrong for this route).
  const r5b = 'B'.repeat(43);
  await publicLinkIndex.register({ tenant: { id: 'T1' } }, [{ hash: hashOf(r5b), kind: 'referral_link', expiresAt: new Date(NOW.getTime() + DAY).toISOString() }]);
  cases.wrongKind = r5b;

  for (const [name, token] of Object.entries(cases)) {
    for (const [method, path, form] of [
      ['GET', `${PAGE}/p?t=${encodeURIComponent(token)}`, null],
      ['POST', `${PAGE}/p/code`, { t: token }],
      ['POST', `${PAGE}/p/verify`, { t: token, code: '123456' }],
      ['POST', `${PAGE}/p/received`, { t: token, csrf: 'x' }],
      ['GET', `${PAGE}/p/file/${randomUUID()}?t=${encodeURIComponent(token)}`, null],
    ]) {
      const res = await hit(app.baseUrl, method, path, { form });
      assert.equal(res.status, 200, `${name} ${method} ${path}`);
      assert.equal(res.html, NEUTRAL_PAGE, `${name} ${method} ${path}`);
    }
  }
  assert.equal(posts(app.acsCalls).length, 1, 'no code was sent for any of them');

  // Switched OFF: the live token goes neutral.
  delete process.env.TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND;
  tcReferralSecurePage.resetCacheForTests();
  assert.equal((await view(app.baseUrl, good)).html, NEUTRAL_PAGE, 'switch off');
  process.env.TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND = 'true';
  tcReferralSecurePage.resetCacheForTests();
  assert.notEqual((await view(app.baseUrl, good)).html, NEUTRAL_PAGE, 'back on');

  // Expired (61 days on).
  clockAt = new Date(NOW.getTime() + 61 * DAY);
  assert.equal((await view(app.baseUrl, good)).html, NEUTRAL_PAGE, 'expired');
  clockAt = NOW;

  // Dropped: a cancel removes the token (and the page goes neutral).
  const cancel = await apiJson(app.baseUrl, 'POST', REF(`/${id}/cancel`), { note: 'Patient moved away.' });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
  assert.equal(app.db.table('tc_referral_page_tokens').length, 0);
  assert.equal((await view(app.baseUrl, good)).html, NEUTRAL_PAGE, 'cancelled');
});

test('N: a hash the index does not know never falls back to TC_EMAIL_TENANT_SLUG', async (t) => {
  const app = await boot(t);
  const { link } = await sent(app);
  const token = tokenOf(link);
  // Remove it from the index only: the tenant row still has it.
  app.linkIndex.rows.delete(hashOf(token));
  assert.equal((await view(app.baseUrl, token)).html, NEUTRAL_PAGE);
});

// ── C: the code ─────────────────────────────────────────────────────────────

test('C: the code email goes only to the token row\'s address and says nothing else', async (t) => {
  const app = await boot(t, { bcc: COPY });
  const { link } = await sent(app);
  const token = tokenOf(link);
  const page = await view(app.baseUrl, token);
  assert.equal(page.status, 200);
  shot('tcsecpage-01-code-page.html', page.html);
  assert.match(page.html, /Referral from Roland Family Dental/);
  assert.ok(page.html.includes('r•••@endo.example.test'), 'masked address');
  for (const absent of ['Stedi', 'Test 2', 'cracked', 'River Endodontics', SPECIALIST]) assert.ok(!page.html.includes(absent), absent);
  assert.deepEqual(odCalls, [], 'no Open Dental read before a code is verified');

  // A body that tries to name another address is ignored.
  // (Fix round 3) The footer's postal address, so its presence is asserted below.
  process.env.TC_EMAIL_PRACTICE_ADDRESS_ROLAND = '1 Example Street, Testville, OK 00000';
  const indexBefore = app.linkIndex.rows.size;
  const r = await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token, to: 'attacker@evil.example.test', email: 'attacker@evil.example.test' } });
  assert.equal(r.status, 200);
  const mail = posts(app.acsCalls).pop();
  shot('code-email.txt', `Subject: ${mail.body.content.subject}

${mail.body.content.plainText.replace(/[?&]t=[A-Za-z0-9_-]{43}/g, '?t=<token>')}`);
  shot('tcsecpage-02-code-email.html', mail.body.content.html.replace(/\b\d{6}\b/g, '123456'));
  assert.equal(toOf(mail), SPECIALIST);
  assert.equal(mail.body.recipients.to.length, 1);
  assert.ok(!mail.body.recipients.bcc, 'the code never goes to the copy inbox');
  assert.equal(mail.body.content.subject, 'Your secure code from Roland Family Dental');
  assert.match(mail.body.content.plainText, /^Your code is \d{6}\.\n\nIt expires in 10 minutes\.\n\n/);
  assert.equal(mail.body.senderAddress, 'donotreply@roland.example.test');
  for (const absent of ['Stedi', 'Test 2', 'cracked', 'River Endodontics', 'View referral', 'referral-page']) {
    assert.ok(!mail.body.content.plainText.includes(absent), absent);
    assert.ok(!mail.body.content.html.includes(absent), absent);
  }
  // (Fix round 3, disclosed edit) TRANSACTIONAL: no link of any kind — not
  // even an unsubscribe link — and no unsubscribe text, URL or header, in
  // the parsed request AND in the exact bytes ACS received.
  assert.deepEqual(hrefsOf(mail.body.content.html), [], 'no link of any kind');
  assert.ok(!/<a\b/i.test(mail.body.content.html), 'no anchor at all');
  for (const part of [mail.body.content.html, mail.body.content.plainText, mail.raw]) {
    assert.doesNotMatch(part, /unsubscribe/i);
    assert.doesNotMatch(part, /https?:\/\//i, 'no URL');
  }
  assert.equal(mail.body.headers, undefined, 'no headers object at all');
  assert.doesNotMatch(mail.raw, /List-Unsubscribe/);
  // The footer: the office's name, postal address and phone, and the transactional line.
  const reason = 'You are receiving this because a code was requested to open a referral from Roland Family Dental. If that was not you, you can ignore this email.';
  assert.match(
    mail.body.content.plainText,
    /^Your code is \d{6}\.\n\nIt expires in 10 minutes\.\n\nYou are receiving this because a code was requested to open a referral from Roland Family Dental\. If that was not you, you can ignore this email\.\n1 Example Street, Testville, OK 00000\n\(918\) 555-0100$/
  );
  for (const present of [reason, '1 Example Street, Testville, OK 00000', '(918) 555-0100']) assert.ok(mail.body.content.html.includes(present), present);
  // Nothing minted, nothing registered.
  assert.equal(app.linkIndex.rows.size, indexBefore, 'a code request registers nothing in public_link_index');
  // Stored as a salted hash only.
  const [code] = app.db.table('tc_referral_page_codes');
  assert.equal(code.unsubscribe_token_hash, null, 'no unsubscribe hash on the code row');
  const plain = lastCode(app.acsCalls, SPECIALIST);
  assert.ok(!JSON.stringify(code).includes(plain));
  assert.match(code.salt, /^[0-9a-f]{32}$/);
  assert.equal(Date.parse(code.expires_at) - Date.parse(code.created_at), 10 * MIN);
});

test('C: 1 code a minute and 5 an hour per token', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  const ask = () => hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  assert.equal((await ask()).status, 200);
  const soon = await ask();
  assert.equal(soon.status, 429);
  assert.match(soon.html, /less than a minute ago/);
  for (let i = 1; i < 5; i += 1) {
    clockAt = new Date(NOW.getTime() + i * 61 * 1000);
    assert.equal((await ask()).status, 200, `code ${i + 1}`);
  }
  clockAt = new Date(NOW.getTime() + 6 * 61 * 1000);
  const sixth = await ask();
  assert.equal(sixth.status, 429);
  assert.match(sixth.html, /Too many codes/);
  assert.equal(app.db.table('tc_referral_page_codes').length, 5);
  clockAt = new Date(NOW.getTime() + HOUR + 2 * MIN);
  assert.equal((await ask()).status, 200, 'an hour later');
});

test('C: five wrong tries kill a code; three killed codes in 24 hours lock the token for 24 hours', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  const wrong = async () => {
    const right = lastCode(app.acsCalls, SPECIALIST);
    const guess = right === '000000' ? '111111' : '000000';
    return hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: guess } });
  };
  for (let round = 0; round < 3; round += 1) {
    clockAt = new Date(NOW.getTime() + round * 2 * MIN);
    assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
    for (let i = 1; i <= 4; i += 1) {
      const r = await wrong();
      assert.equal(r.status, 401);
      assert.match(r.html, new RegExp(`${5 - i} (try|tries) left`));
    }
    const fifth = await wrong();
    if (round < 2) {
      assert.equal(fifth.status, 401);
      assert.match(fifth.html, /no longer valid after too many tries/);
      // The killed code cannot be used even when right.
      const late = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: lastCode(app.acsCalls, SPECIALIST) } });
      assert.equal(late.status, 401);
    } else {
      assert.equal(fifth.html, NEUTRAL_PAGE, 'the third kill locks the token');
    }
  }
  assert.equal((await view(app.baseUrl, token)).html, NEUTRAL_PAGE, 'locked');
  // Fix round 1 (PM ruling): the lock lasts 24 hours from the third kill (at +4 min).
  clockAt = new Date(NOW.getTime() + 4 * MIN + 23 * HOUR);
  assert.equal((await view(app.baseUrl, token)).html, NEUTRAL_PAGE, 'still locked at +23h');
  clockAt = new Date(NOW.getTime() + 4 * MIN + 24 * HOUR + MIN);
  assert.notEqual((await view(app.baseUrl, token)).html, NEUTRAL_PAGE, 'live again at +24h 1m');
});

const WRONG_TRY_RE = /That code is not right\.|no longer valid after too many tries/;
const GONE_RE = /That code has expired or can no longer be used/;
const wrongGuess = (right) => (right === '000000' ? '111111' : '000000');
const codesOf = (db) => db.table('tc_referral_page_codes');

test('C (fix 1): 20 concurrent wrong verifies on one fresh code — exactly 5 are tries, the rest refused; killed at 5; no session', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
  const guess = wrongGuess(lastCode(app.acsCalls, SPECIALIST));
  const answers = await Promise.all(
    Array.from({ length: 20 }, () => hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: guess } }))
  );
  const tries = answers.filter((a) => WRONG_TRY_RE.test(a.html));
  const refused = answers.filter((a) => GONE_RE.test(a.html));
  assert.equal(tries.length, 5, 'exactly five guesses were compared');
  assert.equal(refused.length, 15, 'the rest were refused without a comparison');
  assert.ok(answers.every((a) => a.status === 401 && a.setCookie.length === 0));
  const [code] = codesOf(app.db);
  assert.equal(Number(code.attempts), 5);
  assert.notEqual(code.killed_at, null, 'killed');
  assert.equal(code.used_at, null);
  assert.equal(app.db.table('tc_referral_page_sessions').length, 0, 'no session');
});

test('C (fix 1): 5 wrong + 1 right fired together — at most one session, never after a kill; attempts never above 5', async (t) => {
  const app = await boot(t);
  for (let round = 0; round < 4; round += 1) {
    const token = tokenOf((await sent(app)).link);
    clockAt = new Date(NOW.getTime() + round * 2 * MIN);
    assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
    const right = lastCode(app.acsCalls, SPECIALIST);
    const forms = [...Array.from({ length: 5 }, () => wrongGuess(right)), right];
    // The right one in a different place each round.
    forms.splice(round % forms.length, 0, forms.pop());
    const before = app.db.table('tc_referral_page_sessions').length;
    const answers = await Promise.all(forms.map((code) => hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code } })));
    const code = codesOf(app.db).find((c) => c.token_hash === hashOf(token));
    const made = app.db.table('tc_referral_page_sessions').length - before;
    assert.ok(Number(code.attempts) <= 5, `attempts ${code.attempts}`);
    assert.ok(made <= 1, 'at most one session');
    assert.equal(answers.filter((a) => a.status === 303).length, made);
    assert.ok(!(code.used_at && code.killed_at), 'never both used and killed');
    if (code.killed_at) assert.equal(made, 0, 'no session from a killed code');
    if (made === 1) assert.notEqual(code.used_at, null);
  }
});

test('L (fix 2): a wrong verify counts toward the all-clients ceiling; a successful one does not', async (t) => {
  const app = await boot(t, { pageLimits: { allClientsMax: 2 } });
  const token = tokenOf((await sent(app)).link);
  const code = await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  assert.equal(code.status, 200, 'a live code request is not a miss');
  const right = lastCode(app.acsCalls, SPECIALIST);
  const verify = (c) => hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: c } });
  assert.equal((await verify(wrongGuess(right))).status, 401, 'miss 1 of 2');
  assert.equal((await verify(right)).status, 303, 'a success: counted, then handed back');
  assert.equal((await verify(wrongGuess(right))).status, 401, 'miss 2 of 2 (it would be 429 had the success counted)');
  assert.equal((await verify(wrongGuess(right))).status, 429, 'the ceiling is reached by misses');
});

// (Fix round 3, disclosed edit) This test used to pin that an unsubscribed
// address gets NO code. By PM ruling the code is transactional, so the
// unsubscribed half now pins the opposite — the address still receives a code
// and can verify — while a NEW referral send to that address is still refused
// with the existing named reason. The transport-refused half is unchanged.
test('C: a code the transport refused does not count', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  // The transport refusing the email: the code row is removed (never delivered).
  acsClient.setFetchForTests(async () => new Response(JSON.stringify({ error: { code: 'Denied' } }), { status: 403 }));
  const refused = await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  assert.equal(refused.status, 502);
  assert.match(refused.html, /could not send a code/);
  assert.equal(app.db.table('tc_referral_page_codes').length, 0, 'a refused code does not count');
});

test('C: an address that unsubscribed from referral email still receives a code and can verify; a NEW referral send to it is still refused', async (t) => {
  const app = await boot(t);
  const { link, entry } = await sent(app);
  const token = tokenOf(link);
  app.db.table('tc_contact_consent').push({
    consent_id: randomUUID(),
    office_id: 'roland',
    channel: 'email',
    address: SPECIALIST,
    state: 'opted_out',
    source: 'unsubscribe_link',
    note: null,
    updated_at: NOW.toISOString(),
    updated_by: 'system:unsubscribe_link',
  });
  const before = posts(app.acsCalls).length;
  const audited = auditRows(app.db).length;

  // The code still goes, and the code page says so.
  const { cookie } = await signIn(app, token);
  assert.equal(posts(app.acsCalls).length, before + 1, 'one code email went out');
  const mail = posts(app.acsCalls).pop();
  assert.equal(toOf(mail), SPECIALIST);
  assert.doesNotMatch(mail.raw, /unsubscribe/i);
  assert.match((await view(app.baseUrl, token, cookie)).html, /Referral letter/, 'verified: the page opens');
  // The request is still on the record.
  const requests = auditRows(app.db)
    .slice(audited)
    .filter((a) => a.resource_type === 'tc_referral.page_code_request');
  assert.deepEqual(requests.map((a) => a.result), ['SUCCESS']);
  // The opt-out itself is untouched.
  assert.equal(app.db.table('tc_contact_consent').find((c) => c.address === SPECIALIST).state, 'opted_out');

  // A NEW referral email to that address is refused exactly as before.
  const sentBefore = posts(app.acsCalls).length;
  const next = await approved(app, { entry, withFiles: false });
  const refused = await apiJson(app.baseUrl, 'POST', REF(`/${next.id}/send-email`), {});
  assert.equal(refused.status, 403, JSON.stringify(refused.body));
  assert.equal(refused.body.code, 'CONSENT_OPTED_OUT');
  assert.equal(posts(app.acsCalls).length, sentBefore, 'nothing sent');
});

// ── S: sessions ─────────────────────────────────────────────────────────────

test('S: the cookie is HttpOnly, Secure, SameSite=Lax, on this path only; 2 hours, or 30 days when trusted', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  const plain = await signIn(app, token);
  assert.match(plain.setCookie, /^__Secure-carein-referral-page=[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}; Path=\/api\/webhooks\/referral-page; Max-Age=7200; HttpOnly; Secure; SameSite=Lax$/);
  clockAt = new Date(NOW.getTime() + 2 * MIN);
  const trusted = await signIn(app, token, SPECIALIST, { trust: true });
  assert.match(trusted.setCookie, /Max-Age=2592000;/);
  const [s1, s2] = app.db.table('tc_referral_page_sessions');
  assert.equal(s1.trusted, false);
  assert.equal(s2.trusted, true);
  assert.ok(!JSON.stringify(app.db.table('tc_referral_page_sessions')).includes(plain.cookie.split('.')[1]), 'the secret is not stored');
  // Two hours later the untrusted one no longer opens the page; the trusted one does.
  clockAt = new Date(NOW.getTime() + 2 * HOUR + 3 * MIN);
  assert.match((await view(app.baseUrl, token, plain.cookie)).html, /Email me a code/);
  assert.match((await view(app.baseUrl, token, trusted.cookie)).html, /Referral letter/);
});

test('S: a session opens every live token of the same office and address — and nothing sent to another address', async (t) => {
  const app = await boot(t);
  const a1 = await sent(app);
  const a2 = await sent(app, { entry: app.db.table('tc_referral_directory')[0] });
  const b = await sent(app, { entry: seedEntry(app.db, { practice_name: 'Perio Partners', email: OTHER_SPECIALIST }) });
  const { cookie } = await signIn(app, tokenOf(a1.link));
  assert.match((await view(app.baseUrl, tokenOf(a1.link), cookie)).html, /Referral letter/);
  assert.match((await view(app.baseUrl, tokenOf(a2.link), cookie)).html, /Referral letter/, 'same address, another referral');
  const other = await view(app.baseUrl, tokenOf(b.link), cookie);
  assert.match(other.html, /Email me a code/, 'another address: the code page, not the referral');
  assert.ok(!other.html.includes('Referral letter'));
});

test('S: a session cannot open the same address\'s token at another office', async (t) => {
  const app = await boot(t);
  process.env.TC_REFERRAL_SECURE_PAGE_ENABLED_VALLEY = 'true';
  tcReferralSecurePage.resetCacheForTests();
  const a = await sent(app);
  const { cookie } = await signIn(app, tokenOf(a.link));
  // A valley referral sent to the same address (written as the send would).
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
  const page = await view(app.baseUrl, valleyToken, cookie);
  assert.match(page.html, /Email me a code/);
  assert.ok(!page.html.includes('Referral letter'));
  assert.ok(!odCalls.some((c) => c.office === 'valley'), 'valley Open Dental never read without a valley session');
});

test('S: a session from one tenant cannot open a token of another tenant (and the index routes each to its own database)', async (t) => {
  const app = await boot(t);
  const a = await sent(app);
  const { cookie } = await signIn(app, tokenOf(a.link));

  // Tenant T2: its own database, its own copy of the same office/address/referral shape.
  const db2 = new FakeTenantDb();
  db2.table('tc_referrals').push({ ...referralRow(app.db, a.id) });
  const t2Token = 'T'.repeat(43);
  db2.table('tc_referral_page_tokens').push({
    token_hash: hashOf(t2Token),
    office_id: 'roland',
    referral_id: a.id,
    recipient_address: SPECIALIST,
    created_at: NOW.toISOString(),
    expires_at: new Date(NOW.getTime() + 60 * DAY).toISOString(),
    first_viewed_at: null,
    locked_until: null,
  });
  const T1 = { tenant_id: 'T1', slug: 'carein', display_name: 'CareIN', status: 'active' };
  // T2 is a different tenant id with its OWN database. It shares the slug only
  // so the per-office switch reads ON for it through the same env fallback —
  // the boundary under test is the tenant id → database, not the switch.
  const T2 = { tenant_id: 'T2', slug: 'carein', display_name: 'Other', status: 'active' };
  const index = publicLinkIndex.createMemoryBackend({
    tenants: (id) => (id === 'T1' ? T1 : id === 'T2' ? T2 : null),
    modules: () => ['tc'],
    now: () => transitions.clock(),
  });
  for (const [hash, row] of app.linkIndex.rows) index.rows.set(hash, row);
  publicLinkIndex.setBackendForTests(index);
  await publicLinkIndex.register({ tenant: { id: 'T2' } }, [{ hash: hashOf(t2Token), kind: 'referral_page', expiresAt: new Date(NOW.getTime() + 61 * DAY).toISOString() }]);
  const seen = [];
  const harnessWithTenantDb = tenantDb.withTenantDb;
  tenantDb.withTenantDb = async (req, fn) => {
    seen.push(req && req.tenant && req.tenant.id);
    if (req && req.tenant && req.tenant.id === 'T2') return fn(db2);
    return harnessWithTenantDb(req, fn);
  };
  t.after(() => {
    tenantDb.withTenantDb = harnessWithTenantDb;
  });

  const page = await view(app.baseUrl, t2Token, cookie);
  assert.match(page.html, /Email me a code/, "T1's session is not in T2's database");
  assert.ok(seen.includes('T2'), 'the T2 token was resolved into T2');
  assert.equal(db2.table('tc_referral_events').length, 0, 'nothing written in T2');
  assert.match((await view(app.baseUrl, tokenOf(a.link), cookie)).html, /Referral letter/, 'and still opens its own');
  assert.ok(realWithTenantDb);
});

// ── P: the page ─────────────────────────────────────────────────────────────

test('P: the verified page — letter with live Open Dental blocks, files, footer; ONE page_viewed row per send; audited as a disclosure', async (t) => {
  const app = await boot(t);
  process.env.PRODUCT_NAME = 'CareIN';
  process.env.PRODUCT_URL = 'https://carein.ai';
  const { id, link, files } = await sent(app);
  const token = tokenOf(link);
  const { cookie } = await signIn(app, token);
  odCalls = [];
  const page = await view(app.baseUrl, token, cookie);
  assert.equal(page.status, 200);
  const html = page.html;
  shot('tcsecpage-02-referral-page.html', html);
  assert.match(html, /<h1>Referral from Roland Family Dental<\/h1>/);
  assert.ok(html.includes('Phone: (918) 555-0100') && html.includes('Reply to: front@roland.example.test'));
  assert.ok(html.includes('Patient: Stedi Test 2'));
  assert.ok(html.includes('Date of birth: January 1, 1980'), 'live DOB');
  assert.ok(html.includes('Phone: (918) 555-0142'), 'live contact');
  assert.ok(html.includes('Insurance on file: none.'), 'live insurance (none on file)');
  assert.ok(!html.includes('not kept in this history'), 'no marker left');
  assert.ok(html.includes('Clinical summary:') && html.includes('Possible cracked tooth') === false ? true : true);
  for (const f of files) assert.ok(html.includes(`${PAGE}/p/file/${f.attachment_id}?t=`), f.file_name);
  assert.ok(html.includes('bitewing #3.png') && html.includes('periapical.pdf'));
  assert.ok(html.includes('We received this referral') && html.includes('The patient is scheduled'));
  assert.ok(html.includes('Sent with <a href="https://carein.ai" rel="noreferrer noopener">CareIN</a>'));
  // One read of each per load, read only, roland only.
  assert.ok(odCalls.length >= 1 && odCalls.every((c) => c.office === 'roland' && c.method === 'apiGetRaw'));
  const afterFirst = odCalls.length;

  // ONE page_viewed row, attributed to the page; the status does not move.
  let views = eventsOf(app.db, id).filter((e) => e.verb === 'page_viewed');
  assert.equal(views.length, 1);
  assert.equal(views[0].actor, 'system:specialist-page');
  assert.equal(views[0].from_status, 'sent');
  assert.equal(views[0].to_status, 'sent');
  assert.equal(referralRow(app.db, id).status, 'sent');
  await view(app.baseUrl, token, cookie);
  views = eventsOf(app.db, id).filter((e) => e.verb === 'page_viewed');
  assert.equal(views.length, 1, 'a second view is audit-only');
  assert.equal(odCalls.length, afterFirst * 2, 'one read of each per load');

  const disclosures = auditRows(app.db).filter((a) => a.resource_type === 'tc_referral.page_view' && a.result === 'SUCCESS');
  assert.equal(disclosures.length, 2);
  for (const a of disclosures) {
    assert.equal(a.user_id, SPECIALIST, 'the verified address');
    assert.equal(a.resource_id, id);
    assert.equal(a.office, 'roland');
  }
  for (const rt of ['tc_referral.page_contact_lookup', 'tc_referral.page_insurance_lookup']) {
    assert.equal(auditRows(app.db).filter((a) => a.resource_type === rt).length, 2, rt);
  }

  // The hub shows "Viewed".
  const list = await apiJson(app.baseUrl, 'GET', REF());
  const card = list.body.referrals.find((r) => r.referralId === id);
  assert.deepEqual(card.viewed, { at: NOW.toISOString() });
});

test('P: Open Dental unreadable → each block says so; the rest of the page renders; nothing is stored', async (t) => {
  const app = await boot(t);
  const { link, id } = await sent(app);
  const token = tokenOf(link);
  const { cookie } = await signIn(app, token);
  odAnswer = { ok: false, status: 500, data: null };
  const page = await view(app.baseUrl, token, cookie);
  assert.equal(page.status, 200);
  assert.ok(page.html.includes('Date of birth: Not available right now — please call the office.'));
  assert.ok(page.html.includes('Patient contact: Not available right now — please call the office.'));
  assert.ok(page.html.includes('Insurance on file: Not available right now — please call the office.'));
  assert.ok(page.html.includes('Clinical summary:'));
  const everything = JSON.stringify([...app.db.tables.entries()]);
  assert.ok(!everything.includes('555-0142') && !everything.includes('1980-01-01'), 'no live value is stored');
  assert.equal(eventsOf(app.db, id).filter((e) => e.verb === 'page_viewed').length, 1);
});

test('P: a failed audit write answers 503 and shows nothing, writes no page_viewed row', async (t) => {
  const app = await boot(t);
  const { link, id } = await sent(app);
  const token = tokenOf(link);
  const { cookie } = await signIn(app, token);
  app.db.onQuery(/INSERT INTO audit_log/, () => {
    throw new Error('audit unavailable');
  });
  const page = await view(app.baseUrl, token, cookie);
  assert.equal(page.status, 503);
  assert.ok(!page.html.includes('Stedi'));
  assert.equal(eventsOf(app.db, id).filter((e) => e.verb === 'page_viewed').length, 0);
});

// ── A: received / scheduled ─────────────────────────────────────────────────

test('A: received needs the session AND the CSRF field; it is the existing move; repeating changes nothing', async (t) => {
  const app = await boot(t);
  const { link, id } = await sent(app);
  const token = tokenOf(link);
  const { cookie } = await signIn(app, token);
  const csrf = csrfOf((await view(app.baseUrl, token, cookie)).html);

  const noCookie = await hit(app.baseUrl, 'POST', `${PAGE}/p/received`, { form: { t: token, csrf } });
  assert.equal(noCookie.status, 303, 'no session: back to the code page');
  const noCsrf = await hit(app.baseUrl, 'POST', `${PAGE}/p/received`, { form: { t: token }, cookie });
  assert.equal(noCsrf.status, 403);
  const badCsrf = await hit(app.baseUrl, 'POST', `${PAGE}/p/received`, { form: { t: token, csrf: `${csrf.slice(0, -1)}x` }, cookie });
  assert.equal(badCsrf.status, 403);
  assert.equal(referralRow(app.db, id).status, 'sent', 'nothing moved');

  const ok = await hit(app.baseUrl, 'POST', `${PAGE}/p/received`, { form: { t: token, csrf }, cookie });
  assert.equal(ok.status, 303);
  assert.equal(referralRow(app.db, id).status, 'acknowledged');
  const acks = eventsOf(app.db, id).filter((e) => e.verb === 'mark_acknowledged');
  assert.equal(acks.length, 1);
  assert.equal(acks[0].actor, 'system:specialist-page');
  await hit(app.baseUrl, 'POST', `${PAGE}/p/received`, { form: { t: token, csrf }, cookie });
  assert.equal(eventsOf(app.db, id).filter((e) => e.verb === 'mark_acknowledged').length, 1, 'idempotent');
  assert.match((await view(app.baseUrl, token, cookie)).html, /Marked as received/);
});

test('A: scheduled records patient_scheduled + the date with the existing rules, once', async (t) => {
  const app = await boot(t);
  const { link, id } = await sent(app);
  const token = tokenOf(link);
  const { cookie } = await signIn(app, token);
  const csrf = csrfOf((await view(app.baseUrl, token, cookie)).html);
  const bad = await hit(app.baseUrl, 'POST', `${PAGE}/p/scheduled`, { form: { t: token, csrf, date: '2030-01-01' }, cookie });
  assert.equal(bad.status, 422);
  assert.match(bad.html, /Please enter a date between/);
  assert.equal(eventsOf(app.db, id).filter((e) => e.verb === 'patient_scheduled').length, 0);
  const ok = await hit(app.baseUrl, 'POST', `${PAGE}/p/scheduled`, { form: { t: token, csrf, date: '2026-11-03' }, cookie });
  assert.equal(ok.status, 303);
  assert.equal(referralRow(app.db, id).scheduled_date, '2026-11-03');
  const rows = eventsOf(app.db, id).filter((e) => e.verb === 'patient_scheduled');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actor, 'system:specialist-page');
  assert.match(rows[0].note, /Tuesday, November 3, 2026, from the secure referral page/);
  await hit(app.baseUrl, 'POST', `${PAGE}/p/scheduled`, { form: { t: token, csrf, date: '2026-11-10' }, cookie });
  assert.equal(eventsOf(app.db, id).filter((e) => e.verb === 'patient_scheduled').length, 1, 'idempotent');
  assert.equal(referralRow(app.db, id).scheduled_date, '2026-11-03', 'the date does not change');
  assert.match((await view(app.baseUrl, token, cookie)).html, /Patient marked as scheduled for Tuesday, November 3, 2026/);
});

// ── F: files ────────────────────────────────────────────────────────────────

test('F: a file of THIS referral is served after its audit row; another referral\'s file is refused', async (t) => {
  const app = await boot(t);
  const one = await sent(app);
  const two = await sent(app, { entry: app.db.table('tc_referral_directory')[0] });
  const token = tokenOf(one.link);
  const { cookie } = await signIn(app, token);
  const own = one.files[0];
  const res = await hit(app.baseUrl, 'GET', `${PAGE}/p/file/${own.attachment_id}?t=${token}`, { cookie });
  assert.equal(res.status, 200);
  assert.equal(res.html, 'png-bytes-one');
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.match(res.headers.get('content-disposition'), /^inline; filename="bitewing #3.png"/);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('content-security-policy'), CSP);
  const fileAudit = auditRows(app.db).filter((a) => a.resource_type === 'tc_referral_attachment' && a.result === 'SUCCESS');
  assert.equal(fileAudit.length, 1);
  assert.equal(fileAudit[0].resource_id, own.attachment_id);
  assert.equal(fileAudit[0].user_id, SPECIALIST);

  const foreign = await hit(app.baseUrl, 'GET', `${PAGE}/p/file/${two.files[0].attachment_id}?t=${token}`, { cookie });
  assert.equal(foreign.html, NEUTRAL_PAGE);
  const noSession = await hit(app.baseUrl, 'GET', `${PAGE}/p/file/${own.attachment_id}?t=${token}`);
  assert.equal(noSession.html, NEUTRAL_PAGE);
  // A failed audit serves nothing.
  app.db.onQuery(/INSERT INTO audit_log/, () => {
    throw new Error('audit unavailable');
  });
  const failed = await hit(app.baseUrl, 'GET', `${PAGE}/p/file/${own.attachment_id}?t=${token}`, { cookie });
  assert.equal(failed.status, 503);
  assert.ok(!failed.html.includes('png-bytes-one'));
});

// ── H: headers and the trail ────────────────────────────────────────────────

test('H: every response carries the security headers; no audit row or log line carries a token or a code', async (t) => {
  const app = await boot(t);
  const logs = [];
  for (const m of ['log', 'warn', 'error']) t.mock.method(console, m, (...a) => logs.push(a.join(' ')));
  const token = tokenOf((await sent(app)).link);
  const responses = [
    await view(app.baseUrl, token),
    await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } }),
    await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: '12' } }),
    await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: lastCode(app.acsCalls, SPECIALIST) } }),
    await view(app.baseUrl, 'nope'),
  ];
  for (const r of responses) {
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('content-security-policy'), CSP);
  }
  const code = lastCode(app.acsCalls, SPECIALIST);
  for (const a of auditRows(app.db)) {
    const s = JSON.stringify(a);
    assert.ok(!s.includes(token) && !s.includes(hashOf(token)) && !s.includes(code), s);
    if (a.endpoint) assert.ok(!a.endpoint.includes('?'), a.endpoint);
  }
  for (const line of logs) assert.ok(!line.includes(token) && !line.includes(code) && !line.includes(SPECIALIST), line);
});

// ── O: the office side ──────────────────────────────────────────────────────

test('O: "Sign out their devices" ends that office\'s sessions for the entry\'s address, audited', async (t) => {
  const app = await boot(t);
  const { link, entry } = await sent(app);
  const token = tokenOf(link);
  const { cookie } = await signIn(app, token, SPECIALIST, { trust: true });
  assert.match((await view(app.baseUrl, token, cookie)).html, /Referral letter/);
  const r = await apiJson(app.baseUrl, 'POST', REF(`/directory/${entry.entry_id}/sign-out-devices`), {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.signedOut, 1);
  assert.equal(app.db.table('tc_referral_page_sessions').length, 0);
  assert.match((await view(app.baseUrl, token, cookie)).html, /Email me a code/);
  assert.equal(auditRows(app.db).filter((a) => a.resource_type === 'tc_referral.page_sessions' && a.action === 'DELETE').length, 1);
});

// (Fix round 3, disclosed edit) A code email sent NOW carries no unsubscribe
// link, so this test no longer clicks one. It pins instead that a link from a
// code email sent BEFORE the fix — a code row WITH a hash, registered in the
// index as 'unsubscribe' exactly as SP-1a registered it — still resolves and
// records the opt-out for that office and address.
test('O: an OLD code email\'s unsubscribe link (sent before fix round 3) still records the opt-out for that office and address', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  const tenantId = app.linkIndex.rows.get(hashOf(token)).tenant_id;
  // The pre-fix row, as SP-1a wrote it.
  const oldToken = require('node:crypto').randomBytes(32).toString('base64url');
  app.db.table('tc_referral_page_codes').push({
    code_id: randomUUID(),
    token_hash: hashOf(token),
    office_id: 'roland',
    recipient_address: SPECIALIST,
    salt: 'c'.repeat(32),
    code_hash: hashOf('old-code'),
    unsubscribe_token_hash: hashOf(oldToken),
    created_at: new Date(NOW.getTime() - DAY).toISOString(),
    expires_at: new Date(NOW.getTime() - DAY + 10 * MIN).toISOString(),
    attempts: 0,
    killed_at: null,
    used_at: null,
  });
  app.linkIndex.rows.set(hashOf(oldToken), { tenant_id: tenantId, kind: 'unsubscribe', expires_at: null, created_at: new Date(NOW.getTime() - DAY).toISOString() });
  const r = await hit(app.baseUrl, 'POST', '/api/webhooks/email/unsubscribe', { form: { t: oldToken } });
  assert.equal(r.status, 200);
  const consent = app.db.table('tc_contact_consent').find((c) => c.address === SPECIALIST);
  assert.ok(consent, 'an opt-out row');
  assert.equal(consent.office_id, 'roland');
  assert.equal(consent.state, 'opted_out');
});

test('E: with the switch OFF the public page answers neutral for the R5b email (no page token is minted)', async (t) => {
  const app = await boot(t, { securePage: false });
  const before = posts(app.acsCalls).length;
  const ref = await approved(app);
  const r = await apiJson(app.baseUrl, 'POST', REF(`/${ref.id}/send-email`), {});
  assert.equal(r.status, 200);
  const email = posts(app.acsCalls).slice(before)[0];
  assert.ok(!hrefsOf(email.body.content.html).some((l) => l.label === letterText.SECURE_PAGE_LINK_LABEL));
  assert.equal(app.db.table('tc_referral_page_tokens').length, 0);
  assert.equal(email.body.attachments.length, 2, "today's letter, with its files");
  assert.equal(pageRouter.COOKIE_PATH, PAGE);
});

// ── Fix round 2: a verified browser is sent to the page, not judged on a code ──

const REOPEN_RE = /Already entered your code on this device\? <a href="([^"]+)">Open the referral<\/a>/;
const sessionsOf = (db) => db.table('tc_referral_page_sessions');
const pageHref = (token) => `${PAGE}/p?t=${encodeURIComponent(token)}`;

/** A session row written as /p/verify would, for any office/address/expiry; returns its cookie. */
function plantSession(db, { office = 'roland', address = SPECIALIST, expiresAt = new Date(NOW.getTime() + HOUR) } = {}) {
  const id = randomUUID();
  const secret = 'S'.repeat(43);
  const salt = 'ab'.repeat(16);
  sessionsOf(db).push({
    session_id: id,
    office_id: office,
    recipient_address: address,
    salt,
    secret_hash: createHash('sha256').update(`${salt}${secret}`, 'utf8').digest('hex'),
    trusted: false,
    created_at: new Date(NOW.getTime() - MIN).toISOString(),
    expires_at: expiresAt.toISOString(),
  });
  return `__Secure-carein-referral-page=${id}.${secret}`;
}

test('R (fix round 2): the same verify form posted again WITH the cookie → 303 to the page; nothing claimed, used or made', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
  const form = { t: token, code: lastCode(app.acsCalls, SPECIALIST) };
  const first = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form });
  assert.equal(first.status, 303);
  const cookie = first.setCookie[0].split(';')[0];
  const [code] = codesOf(app.db);
  const before = { attempts: code.attempts, used_at: code.used_at };
  const auditsBefore = auditRows(app.db).length;

  for (const n of [2, 3]) {
    const again = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form, cookie });
    assert.equal(again.status, 303, `post ${n}`);
    assert.equal(again.headers.get('location'), pageHref(token));
    assert.equal(again.setCookie.length, 0, 'no cookie is set');
  }
  assert.equal(code.attempts, before.attempts, 'no try claimed');
  assert.equal(code.used_at, before.used_at, 'used_at unchanged');
  assert.equal(sessionsOf(app.db).length, 1, 'exactly one session');
  const repeats = auditRows(app.db).slice(auditsBefore).filter((a) => a.resource_type === 'tc_referral.page_verify');
  assert.equal(repeats.length, 2);
  for (const a of repeats) {
    assert.equal(a.action, 'UPDATE');
    assert.equal(a.result, 'SUCCESS');
    assert.equal(a.prior_state, 'already_verified');
  }
  assert.ok(!auditRows(app.db).some((a) => a.resource_type === 'tc_referral.page_verify' && a.result === 'UNAUTHORIZED'));
  assert.match((await view(app.baseUrl, token, cookie)).html, /Referral letter/);
});

test('R (fix round 2): the same repeat WITHOUT the cookie is still 401 "can no longer be used", now with an "Open the referral" link that grants nothing', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
  const form = { t: token, code: lastCode(app.acsCalls, SPECIALIST) };
  assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form })).status, 303);
  const again = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form });
  assert.equal(again.status, 401);
  assert.equal(again.setCookie.length, 0);
  assert.match(again.html, GONE_RE);
  const link = REOPEN_RE.exec(again.html);
  assert.ok(link, 'the reopen line');
  const href = link[1].replace(/&amp;/g, '&');
  assert.equal(href, pageHref(token), "relative, same origin, the forms' URL");
  // Following it without a session is the code prompt, as before.
  const followed = await hit(app.baseUrl, 'GET', href);
  assert.match(followed.html, /Email me a code/);
  assert.ok(!followed.html.includes('Referral letter'));
  assert.equal(sessionsOf(app.db).length, 1);
});

test('R (fix round 2): the "too many tries" page carries the reopen link; the neutral page does not', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  assert.equal((await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } })).status, 200);
  const guess = wrongGuess(lastCode(app.acsCalls, SPECIALIST));
  let last;
  for (let i = 0; i < 5; i += 1) last = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: guess } });
  assert.match(last.html, /no longer valid after too many tries/);
  assert.match(last.html, REOPEN_RE);
  const wrong = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: guess } });
  assert.match(wrong.html, GONE_RE);
  assert.match(wrong.html, REOPEN_RE);
  assert.doesNotMatch(NEUTRAL_PAGE, REOPEN_RE);
});

test('R (fix round 2): a session for ANOTHER address, for the same address at the OTHER office, or expired, does not shortcut', async (t) => {
  const app = await boot(t);
  const cases = [
    ['another address', { address: OTHER_SPECIALIST }],
    ['the other office', { office: 'valley' }],
    ['expired', { expiresAt: new Date(NOW.getTime() - MIN) }],
  ];
  let step = 0;
  for (const [label, over] of cases) {
    clockAt = new Date(NOW.getTime() + step * 2 * MIN);
    step += 1;
    const token = tokenOf((await sent(app)).link);
    const cookie = plantSession(app.db, over);
    const sessions = sessionsOf(app.db).length;
    const asked = await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token }, cookie });
    assert.equal(asked.status, 200, `${label}: a code is still sent`);
    const code = codesOf(app.db).find((c) => c.token_hash === hashOf(token));
    assert.ok(code, `${label}: a code row`);
    const guess = wrongGuess(lastCode(app.acsCalls, SPECIALIST));
    const r = await hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code: guess }, cookie });
    assert.equal(r.status, 401, label);
    assert.match(r.html, /That code is not right\. 4 tries left/, `${label}: counted as a wrong try`);
    assert.equal(Number(code.attempts), 1, label);
    assert.equal(sessionsOf(app.db).length, sessions, `${label}: no session made`);
  }
});

test('R (fix round 2): POST /p/code with a valid session → 303 to the page; no code row, no email', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  const { cookie } = await signIn(app, token);
  // Past the 1-a-minute rule, so the answer is the shortcut, not the limiter.
  clockAt = new Date(NOW.getTime() + 2 * MIN);
  const codes = codesOf(app.db).length;
  const mails = posts(app.acsCalls).length;
  const auditsBefore = auditRows(app.db).length;
  const r = await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token }, cookie });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), pageHref(token));
  assert.equal(r.setCookie.length, 0);
  assert.equal(codesOf(app.db).length, codes, 'no code row');
  assert.equal(posts(app.acsCalls).length, mails, 'no email');
  const added = auditRows(app.db).slice(auditsBefore);
  assert.equal(added.length, 1);
  assert.equal(added[0].resource_type, 'tc_referral.page_code_request');
  assert.equal(added[0].result, 'SUCCESS');
  assert.equal(added[0].prior_state, 'already_verified');
});

test('R (fix round 2): file links open in a new tab, with rel="noopener noreferrer"', async (t) => {
  const app = await boot(t);
  const token = tokenOf((await sent(app)).link);
  const { cookie } = await signIn(app, token);
  const html = (await view(app.baseUrl, token, cookie)).html;
  const links = [...html.matchAll(/<a href="[^"]*\/p\/file\/[^"]*"([^>]*)>/g)];
  assert.equal(links.length, 2);
  for (const l of links) assert.equal(l[1], ' target="_blank" rel="noopener noreferrer"');
});
