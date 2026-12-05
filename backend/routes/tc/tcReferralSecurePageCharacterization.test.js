'use strict';

/**
 * SA-1 — CHARACTERIZATION of the secure referral page's access mechanics,
 * written and run green BEFORE the shared secure-access extraction
 * (services/secureAccess/) and kept unchanged after it. Each test pins a
 * behaviour the existing SP-1 suites (tcReferralSecurePage.test.js,
 * tcReferralPageFindings.test.js) leave thin, so that moving the mechanics
 * cannot change them unnoticed:
 *
 *   K1  code expiry: a code works until 10 minutes, not at 10 minutes; it is
 *       stored as scrypt(code, per-row salt, 32 bytes) hex, never in clear
 *   K2  session storage: SHA-256(salt ‖ secret) only; 2 hours / 30 days; the
 *       CSRF value is SHA-256 of the secret under the fixed label (base64url)
 *   K3  sign-out: CSRF required (403, nothing revoked, no cookie); with it the
 *       row is deleted, the cookie cleared with the exact attributes, audited
 *       DELETE; no session → 303 and an UNAUTHORIZED row
 *       (a multi-byte value of the right character length is an ordinary
 *       wrong CSRF value: 403, as any other — it answered 503 until the
 *       secure-access CSRF compare went to byte lengths)
 *   K4  scheduled: a bad CSRF value changes nothing
 *   K5  every security header, exactly, on a redirect, a neutral page, a 429
 *       and a file; the file's own Cache-Control
 *   K6  the session cookie: found among other cookies; a tampered secret or a
 *       malformed value is no session
 *   K7  the audit rows of a verify: actor, resource, office, endpoint, slug
 *   K8  throttling: 429 + Retry-After 900 + BUSY_PAGE; the FIRST throttled hit
 *       per window audited once as page_throttled
 *   K9  the lock: the third kill answers NEUTRAL_PAGE with status 200, and the
 *       token row carries locked_until = kill + 24 h
 *
 * Test patients only: roland 12827 "Test 2, Stedi". Addresses @example.test.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID, createHash, scryptSync } = require('node:crypto');

const tenantDb = require('../../platform/tenantDb');
const tcReferrals = require('../../config/tcReferrals');
const tcReferralEmail = require('../../config/tcReferralEmail');
const tcReferralPatientEmail = require('../../config/tcReferralPatientEmail');
const tcReferralSecurePage = require('../../config/tcReferralSecurePage');
const emailIdentity = require('../../config/emailIdentity');
const odOffices = require('../../config/odOffices');
const blob = require('../../services/tc/referralAttachmentStore');
const transitions = require('./referralTransitions');
const letterText = require('./referralLetterText');
const pageRouter = require('../referralPageWebhooks');
const { NEUTRAL_PAGE, BUSY_PAGE } = require('../referralLinkWebhooks');
const { auditRows } = require('./tcTestUtils');
const { bootEmailApp, resetEmailHarness, apiJson } = require('../emailTestUtils');

const NOW = new Date('2026-10-22T15:00:00.000Z'); // 10:00 CDT
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const SPECIALIST = 'referrals@endo.example.test';
const PAGE = '/api/webhooks/referral-page';
const COOKIE = '__Secure-carein-referral-page';
const HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
};

const EXTRA_ENV = [
  'TC_REFERRALS_ENABLED_ROLAND',
  'TC_REFERRAL_EMAIL_ENABLED_ROLAND',
  'TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND',
  'TC_EMAIL_PRACTICE_NAME_ROLAND',
  'TC_EMAIL_PRACTICE_PHONE_ROLAND',
  'TC_BLOB_ACCOUNT_URL',
  'OPENDENTAL_CUSTOMER_KEY',
  'OPENDENTAL_CUSTOMER_KEY_VALLEY',
];
const SAVED = Object.fromEntries(EXTRA_ENV.map((k) => [k, process.env[k]]));
const realGetAttachment = blob.getAttachment;
const realWithTenantDb = tenantDb.withTenantDb;

let patched = [];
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
  tenantDb.withTenantDb = realWithTenantDb;
  odOffices.resetOdOfficeCache();
  tcReferrals.resetCacheForTests();
  tcReferralEmail.resetCacheForTests();
  tcReferralPatientEmail.resetCacheForTests();
  tcReferralSecurePage.resetCacheForTests();
  emailIdentity.resetCacheForTests();
  transitions.setClockForTests(null);
});

const PATIENT_OD = { PatNum: 12827, LName: 'Test 2', FName: 'Stedi', Birthdate: '1980-01-01', HmPhone: '(918) 555-0142' };

/** Referrals + email + the secure page ON for roland; Open Dental read only; a fake ACS. */
async function boot(t, { files = new Map(), pageLimits = {} } = {}) {
  for (const k of EXTRA_ENV) delete process.env[k];
  process.env.TC_REFERRALS_ENABLED_ROLAND = 'true';
  process.env.TC_REFERRAL_EMAIL_ENABLED_ROLAND = 'true';
  process.env.TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND = 'true';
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
  for (const officeKey of ['roland', 'valley']) {
    const { client } = odOffices.getOdOffice(officeKey);
    for (const method of ['apiGetRaw', 'apiPost', 'apiPut', 'apiPatch', 'apiDelete', 'apiDeleteRaw']) {
      if (typeof client[method] !== 'function') continue;
      patched.push({ client, method, original: client[method] });
      client[method] = async (p) => {
        if (method !== 'apiGetRaw') throw new Error(`Open Dental WRITE attempted: ${method} ${p}`);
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
  t.after(() => app.close());
  return { ...app, files };
}

const REF = (p = '') => `/api/tc/referrals${p}?office=roland`;
const SIGN = (p = '') => `/api/tc/referrals/signoff${p}?office=roland`;

function seedEntry(db) {
  const row = {
    entry_id: randomUUID(),
    office_id: 'roland',
    practice_name: 'River Endodontics',
    specialist_name: 'Dr. Endo Example, DDS',
    specialty: 'Endodontics',
    email: 'Referrals@Endo.Example.test',
    phone: '(479) 555-0177',
    active: true,
  };
  db.table('tc_referral_directory').push(row);
  return row;
}

function seedFile(db, files, referralId) {
  const key = `carein/tc/referral/${randomUUID()}.png`;
  const bytes = Buffer.from('png-bytes-one');
  files.set(key, bytes);
  const row = {
    attachment_id: randomUUID(),
    office_id: 'roland',
    referral_id: referralId,
    file_name: 'bitewing.png',
    content_type: blob.CONTENT_TYPE_BY_EXT.png,
    size_bytes: bytes.length,
    blob_key: key,
    uploaded_by: 'tc@carein.ai',
    uploaded_at: new Date(Date.UTC(2026, 9, 20, 12, 0)).toISOString(),
  };
  db.table('tc_referral_attachments').push(row);
  return row;
}

const posts = (acsCalls) => acsCalls.filter((c) => c.method === 'POST');
const toOf = (call) => call.body.recipients.to[0].address;

/** A referral approved and sent through the real routes; returns its page token. */
async function sent(app, { withFile = false } = {}) {
  const { baseUrl, db } = app;
  const entry = db.table('tc_referral_directory')[0] || seedEntry(db);
  const c = { case_id: randomUUID(), office_id: 'roland', patient_name: 'Test 2, Stedi', od_patient_id: 12827, status: 'pending_tc' };
  db.table('tc_cases').push(c);
  const r = await apiJson(baseUrl, 'POST', REF(), {
    source: { caseId: c.case_id },
    referral: { reason: 'Possible cracked tooth', urgency: 'soon', teeth: [3], referringProvider: 'DOC1', directoryEntryId: entry.entry_id },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.referral.referralId;
  const file = withFile ? seedFile(db, app.files, id) : null;
  assert.equal((await apiJson(baseUrl, 'POST', REF(`/${id}/submit`), {})).status, 200);
  assert.equal((await apiJson(baseUrl, 'PATCH', SIGN(`/${id}/fields`), { doctorNote: 'Please assess.' })).status, 200);
  assert.equal((await apiJson(baseUrl, 'POST', SIGN(`/${id}/approve`), {})).status, 200);
  const before = posts(app.acsCalls).length;
  assert.equal((await apiJson(baseUrl, 'POST', REF(`/${id}/send-email`), {})).status, 200);
  const email = posts(app.acsCalls).slice(before).find((m) => toOf(m) === SPECIALIST);
  const href = [...email.body.content.html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)]
    .map((m) => ({ href: m[1].replace(/&amp;/g, '&'), label: m[2] }))
    .find((h) => h.label === letterText.SECURE_PAGE_LINK_LABEL);
  return { id, file, token: new URL(href.href).searchParams.get('t') };
}

const hashOf = (token) => createHash('sha256').update(token, 'utf8').digest('hex');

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
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, html: body.toString('utf8'), body, headers: res.headers, setCookie: res.headers.getSetCookie() };
}

const view = (baseUrl, token, cookie) => hit(baseUrl, 'GET', `${PAGE}/p?t=${encodeURIComponent(token)}`, { cookie });
const askCode = (app, token) => hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
const verify = (app, token, code, extra = {}) => hit(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code, ...extra } });

function lastCode(acsCalls) {
  const mail = posts(acsCalls)
    .filter((c) => toOf(c) === SPECIALIST && /^Your secure code from /.test(c.body.content.subject))
    .pop();
  return /Your code is (\d{6})\./.exec(mail.body.content.plainText)[1];
}

async function signIn(app, token, { trust = false } = {}) {
  assert.equal((await askCode(app, token)).status, 200);
  const v = await verify(app, token, lastCode(app.acsCalls), trust ? { trust: '1' } : {});
  assert.equal(v.status, 303, v.html);
  const pair = v.setCookie[0].split(';')[0];
  const [id, secret] = pair.slice(COOKIE.length + 1).split('.');
  return { cookie: pair, id, secret };
}

const csrfOf = (html) => /name="csrf" value="([^"]+)"/.exec(html)[1];
const pageHref = (token) => `${PAGE}/p?t=${encodeURIComponent(token)}`;
const sessionsOf = (db) => db.table('tc_referral_page_sessions');
const codesOf = (db) => db.table('tc_referral_page_codes');
const iso = (v) => new Date(v).toISOString();
const wrongGuess = (right) => (right === '000000' ? '111111' : '000000');

function assertHeaders(r, label) {
  for (const [name, value] of Object.entries(HEADERS)) assert.equal(r.headers.get(name), value, `${label}: ${name}`);
}

// ── K1: the code ────────────────────────────────────────────────────────────

test('K1: a code works until 10 minutes (exclusive) and is stored as scrypt(code, salt, 32) hex only', async (t) => {
  const app = await boot(t);
  const a = await sent(app);
  assert.equal((await askCode(app, a.token)).status, 200);
  const code = lastCode(app.acsCalls);
  const [row] = codesOf(app.db);
  assert.match(row.salt, /^[0-9a-f]{32}$/);
  assert.equal(row.code_hash, scryptSync(code, row.salt, 32).toString('hex'));
  assert.ok(!JSON.stringify(row).includes(code), 'the code is never stored in clear');
  assert.equal(iso(row.created_at), NOW.toISOString());
  assert.equal(iso(row.expires_at), new Date(NOW.getTime() + 10 * MIN).toISOString());
  assert.equal(row.unsubscribe_token_hash, null);
  assert.equal(Number(row.attempts), 0);
  // One second before expiry: it opens.
  clockAt = new Date(NOW.getTime() + 10 * MIN - SEC);
  assert.equal((await verify(app, a.token, code)).status, 303);

  // At exactly ten minutes a second code is gone: nothing claimed, no session.
  clockAt = NOW;
  const b = await sent(app);
  assert.equal((await askCode(app, b.token)).status, 200);
  const code2 = lastCode(app.acsCalls);
  const row2 = codesOf(app.db).find((c) => c.token_hash === hashOf(b.token));
  clockAt = new Date(NOW.getTime() + 10 * MIN);
  const sessions = sessionsOf(app.db).length;
  const late = await verify(app, b.token, code2);
  assert.equal(late.status, 401);
  assert.match(late.html, /That code has expired or can no longer be used\. Send a new one\./);
  assert.equal(Number(row2.attempts), 0, 'no try was claimed');
  assert.equal(sessionsOf(app.db).length, sessions, 'no session');
  assert.equal(late.setCookie.length, 0);
});

test('K1: a malformed code is 422 with no try claimed', async (t) => {
  const app = await boot(t);
  const { token } = await sent(app);
  assert.equal((await askCode(app, token)).status, 200);
  for (const bad of ['12345', '1234567', 'abcdef', '']) {
    const r = await verify(app, token, bad);
    assert.equal(r.status, 422, bad);
    assert.match(r.html, /Enter the 6-digit code from the email\./);
  }
  assert.equal(Number(codesOf(app.db)[0].attempts), 0);
  // Whitespace inside the code is removed before it is checked.
  const code = lastCode(app.acsCalls);
  assert.equal((await verify(app, token, `${code.slice(0, 3)} ${code.slice(3)}`)).status, 303);
});

// ── K2: the session ─────────────────────────────────────────────────────────

test('K2: a session stores SHA-256(salt ‖ secret) only; 2 hours or 30 days; CSRF is SHA-256 of the secret under the fixed label', async (t) => {
  const app = await boot(t);
  const { token } = await sent(app);
  const plain = await signIn(app, token);
  const [s] = sessionsOf(app.db);
  assert.equal(s.session_id, plain.id);
  assert.match(plain.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.match(plain.secret, /^[A-Za-z0-9_-]{43}$/);
  assert.match(s.salt, /^[0-9a-f]{32}$/);
  assert.equal(s.secret_hash, createHash('sha256').update(`${s.salt}${plain.secret}`, 'utf8').digest('hex'));
  assert.equal(s.office_id, 'roland');
  assert.equal(s.recipient_address, SPECIALIST);
  assert.equal(s.trusted, false);
  assert.equal(iso(s.expires_at), new Date(NOW.getTime() + 2 * HOUR).toISOString());

  const expected = createHash('sha256').update(`carein-referral-page-csrf:${plain.secret}`, 'utf8').digest('base64url');
  assert.equal(pageRouter.csrfFor(plain.secret), expected);
  assert.equal(csrfOf((await view(app.baseUrl, token, plain.cookie)).html), expected);

  clockAt = new Date(NOW.getTime() + 2 * MIN);
  await signIn(app, token, { trust: true });
  const s2 = sessionsOf(app.db)[1];
  assert.equal(s2.trusted, true);
  assert.equal(iso(s2.expires_at), new Date(clockAt.getTime() + 30 * DAY).toISOString());
});

// ── K3: sign-out ────────────────────────────────────────────────────────────

test('K3: sign-out needs the CSRF value; with it the session row is deleted, the cookie cleared exactly, audited DELETE', async (t) => {
  const app = await boot(t);
  const { token, id } = await sent(app);
  const s = await signIn(app, token, { trust: true });
  const csrf = csrfOf((await view(app.baseUrl, token, s.cookie)).html);
  const signout = (form, cookie = s.cookie) => hit(app.baseUrl, 'POST', `${PAGE}/p/signout`, { form: { t: token, ...form }, cookie });

  for (const [label, form] of [
    ['missing', {}],
    ['wrong', { csrf: `${csrf.slice(0, -1)}${csrf.endsWith('x') ? 'y' : 'x'}` }],
    ['short', { csrf: csrf.slice(0, -1) }],
  ]) {
    const r = await signout(form);
    assert.equal(r.status, 403, label);
    assert.match(r.html, /This page has expired/, label);
    assert.equal(r.setCookie.length, 0, `${label}: no cookie change`);
    assert.equal(sessionsOf(app.db).length, 1, `${label}: nothing revoked`);
  }
  const refused = auditRows(app.db).filter((a) => a.resource_type === 'tc_referral.page_signout');
  assert.deepEqual(
    refused.map((a) => [a.action, a.result, a.user_id]),
    [
      ['UPDATE', 'UNAUTHORIZED', SPECIALIST],
      ['UPDATE', 'UNAUTHORIZED', SPECIALIST],
      ['UPDATE', 'UNAUTHORIZED', SPECIALIST],
    ]
  );

  const ok = await signout({ csrf });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), pageHref(token));
  assert.deepEqual(ok.setCookie, [`${COOKIE}=; Path=${PAGE}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`]);
  assert.equal(sessionsOf(app.db).length, 0, 'the row is gone');
  const del = auditRows(app.db).filter((a) => a.resource_type === 'tc_referral.page_signout' && a.action === 'DELETE');
  assert.equal(del.length, 1);
  assert.equal(del[0].result, 'SUCCESS');
  assert.equal(del[0].user_id, SPECIALIST);
  assert.equal(del[0].resource_id, id);
  assert.equal(del[0].office, 'roland');
  assert.equal(del[0].endpoint, `${PAGE}/p/signout`);
  // The old cookie opens nothing now.
  assert.match((await view(app.baseUrl, token, s.cookie)).html, /Email me a code/);

  // No session at all: back to the page, recorded as the anonymous page actor.
  const before = auditRows(app.db).length;
  const none = await signout({ csrf }, null);
  assert.equal(none.status, 303);
  assert.equal(none.headers.get('location'), pageHref(token));
  const [row] = auditRows(app.db).slice(before);
  assert.deepEqual([row.action, row.result, row.resource_type], ['UPDATE', 'UNAUTHORIZED', 'tc_referral.page_signout']);
  assert.notEqual(row.user_id, SPECIALIST);
});

test('K3: a CSRF value of the right LENGTH in characters but not in bytes is refused like any wrong value — 403, revokes nothing', async (t) => {
  const app = await boot(t);
  const { token } = await sent(app);
  const s = await signIn(app, token);
  const csrf = csrfOf((await view(app.baseUrl, token, s.cookie)).html);
  // Same string length, more UTF-8 bytes: compared as Buffers, the byte lengths
  // differ, so it is a plain mismatch (it used to make timingSafeEqual throw → 503).
  const r = await hit(app.baseUrl, 'POST', `${PAGE}/p/signout`, { form: { t: token, csrf: `\u00e9${csrf.slice(1)}` }, cookie: s.cookie });
  assert.equal(r.status, 403);
  assert.match(r.html, /This page has expired/);
  assert.equal(r.setCookie.length, 0);
  assert.equal(sessionsOf(app.db).length, 1, 'nothing revoked');
  const refused = auditRows(app.db).filter((a) => a.resource_type === 'tc_referral.page_signout');
  assert.deepEqual(refused.map((a) => [a.action, a.result, a.user_id]), [['UPDATE', 'UNAUTHORIZED', SPECIALIST]]);
});

// ── K4: scheduled CSRF ──────────────────────────────────────────────────────

test('K4: scheduled with a bad CSRF value is 403 and records nothing', async (t) => {
  const app = await boot(t);
  const { token, id } = await sent(app);
  const s = await signIn(app, token);
  const csrf = csrfOf((await view(app.baseUrl, token, s.cookie)).html);
  const bad = await hit(app.baseUrl, 'POST', `${PAGE}/p/scheduled`, { form: { t: token, csrf: csrf.toUpperCase() === csrf ? `${csrf}0` : csrf.toUpperCase() }, cookie: s.cookie });
  assert.equal(bad.status, 403);
  assert.match(bad.html, /This page has expired/);
  assert.equal(app.db.table('tc_referral_events').filter((e) => e.referral_id === id && e.verb === 'patient_scheduled').length, 0);
});

// ── K5: headers ─────────────────────────────────────────────────────────────

test('K5: every security header, exactly, on a redirect, a neutral page, a code page, a file and a 429', async (t) => {
  const files = new Map();
  const app = await boot(t, { files, pageLimits: { perClientMax: 12 } });
  assert.deepEqual(
    Object.fromEntries(Object.entries(pageRouter.SECURITY_HEADERS).map(([k, v]) => [k.toLowerCase(), v])),
    HEADERS,
    'the exported constant'
  );
  const { token, file } = await sent(app, { withFile: true });
  assertHeaders(await view(app.baseUrl, token), 'code page');
  assertHeaders(await view(app.baseUrl, 'x'.repeat(43)), 'neutral page');
  const s = await signIn(app, token);
  const redirect = await hit(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token }, cookie: s.cookie });
  assert.equal(redirect.status, 303);
  assertHeaders(redirect, 'redirect');
  const f = await hit(app.baseUrl, 'GET', `${PAGE}/p/file/${file.attachment_id}?t=${encodeURIComponent(token)}`, { cookie: s.cookie });
  assert.equal(f.status, 200);
  assert.equal(f.body.toString(), 'png-bytes-one');
  for (const [name, value] of Object.entries(HEADERS)) {
    if (name === 'cache-control') assert.equal(f.headers.get(name), 'private, no-store', 'the file overrides Cache-Control');
    else assert.equal(f.headers.get(name), value, `file: ${name}`);
  }
  let last;
  for (let i = 0; i < 10; i += 1) last = await view(app.baseUrl, 'y'.repeat(43));
  assert.equal(last.status, 429);
  assertHeaders(last, '429');
});

// ── K6: the cookie ──────────────────────────────────────────────────────────

test('K6: the session cookie is found among other cookies; a tampered secret or a malformed value is no session', async (t) => {
  const app = await boot(t);
  const { token } = await sent(app);
  const s = await signIn(app, token);
  const opens = async (cookie) => /Referral letter/.test((await view(app.baseUrl, token, cookie)).html);
  assert.equal(await opens(s.cookie), true);
  assert.equal(await opens(`theme=dark; other=1; ${s.cookie}; trailing=2`), true, 'among other cookies');
  const flip = s.secret[0] === 'A' ? 'B' : 'A';
  assert.equal(await opens(`${COOKIE}=${s.id}.${flip}${s.secret.slice(1)}`), false, 'tampered secret');
  assert.equal(await opens(`${COOKIE}=${s.id}.${s.secret.slice(1)}`), false, 'short secret');
  assert.equal(await opens(`${COOKIE}=${s.id.toUpperCase()}.${s.secret}`), false, 'upper-case id does not match the cookie shape');
  assert.equal(await opens(`${COOKIE}=garbage; ${s.cookie}`), false, 'the FIRST cookie of that name decides');
  assert.equal(await opens(`x${COOKIE}=${s.id}.${s.secret}`), false, 'another name');
});

// ── K7: verify audit rows ───────────────────────────────────────────────────

test('K7: verify writes its audit rows with the expected actor, resource, office, endpoint and slug', async (t) => {
  const app = await boot(t);
  const { token, id } = await sent(app);
  const start = auditRows(app.db).length;
  assert.equal((await askCode(app, token)).status, 200);
  const code = lastCode(app.acsCalls);
  assert.equal((await verify(app, token, wrongGuess(code))).status, 401);
  assert.equal((await verify(app, token, code)).status, 303);
  const rows = auditRows(app.db)
    .slice(start)
    .map((a) => [a.action, a.resource_type, a.result, a.resource_id, a.office, a.endpoint, a.prior_state, a.user_id === SPECIALIST]);
  assert.deepEqual(rows, [
    ['UPDATE', 'tc_referral.page_code_request', 'SUCCESS', id, 'roland', `${PAGE}/p/code`, null, false],
    ['UPDATE', 'tc_referral.page_verify', 'UNAUTHORIZED', id, 'roland', `${PAGE}/p/verify`, null, false],
    ['UPDATE', 'tc_referral.page_verify', 'SUCCESS', id, 'roland', `${PAGE}/p/verify`, 'session_2h', true],
  ]);
});

// ── K8: throttling ──────────────────────────────────────────────────────────

test('K8: past the per-client limit — 429, Retry-After 900, BUSY_PAGE; the first throttled hit audited once', async (t) => {
  const app = await boot(t, { pageLimits: { perClientMax: 3 } });
  const { token } = await sent(app);
  for (let i = 0; i < 3; i += 1) assert.equal((await view(app.baseUrl, token)).status, 200);
  const before = auditRows(app.db).length;
  const first = await view(app.baseUrl, token);
  const second = await view(app.baseUrl, token);
  for (const r of [first, second]) {
    assert.equal(r.status, 429);
    assert.equal(r.headers.get('retry-after'), '900');
    assert.equal(r.html, BUSY_PAGE);
  }
  const rows = auditRows(app.db).slice(before);
  assert.deepEqual(
    rows.map((a) => [a.action, a.resource_type, a.result, a.resource_id, a.office, a.endpoint]),
    [['READ', 'tc_referral.page_throttled', 'UNAUTHORIZED', null, null, `${PAGE}/p`]]
  );
});

// ── K9: the lock ────────────────────────────────────────────────────────────

test('K9: the third kill answers NEUTRAL_PAGE with 200 and stamps locked_until = now + 24 h', async (t) => {
  const app = await boot(t);
  const { token } = await sent(app);
  let fifth;
  for (let round = 0; round < 3; round += 1) {
    clockAt = new Date(NOW.getTime() + round * 2 * MIN);
    assert.equal((await askCode(app, token)).status, 200);
    const guess = wrongGuess(lastCode(app.acsCalls));
    for (let i = 0; i < 5; i += 1) fifth = await verify(app, token, guess);
  }
  assert.equal(fifth.status, 200);
  assert.equal(fifth.html, NEUTRAL_PAGE);
  const row = app.db.table('tc_referral_page_tokens').find((r) => r.token_hash === hashOf(token));
  assert.equal(iso(row.locked_until), new Date(NOW.getTime() + 4 * MIN + 24 * HOUR).toISOString());
  assert.equal(codesOf(app.db).filter((c) => c.killed_at != null).length, 3);
});
