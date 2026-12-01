'use strict';

/**
 * SP-1a fix round 3 — the ONE transactional email (the secure referral page's
 * one-time code) and the rule it must not weaken: every other email is
 * refused without its unsubscribe link, exactly as before.
 *
 *   PIN  the ONLY non-test module outside adapters/emailAdapter.js that names
 *        TRANSACTIONAL_REFERRAL_PAGE_CODE is services/messaging/referralPageCode.js;
 *        the referral send path, the letter transport and the messaging service
 *        never mention a transactional message at all
 *   T    the code email, through the REAL adapter: no unsubscribe link, no
 *        List-Unsubscribe / List-Unsubscribe-Post header — asserted on the exact
 *        request bytes ACS received — and requestBytes measures those bytes
 *   S    a standard email still carries both headers in its bytes
 *   R    refusals: no unsubscribe link without the constant (EMAIL_CONTENT_MISSING,
 *        re-asserted); any lookalike marker, or the constant WITH an unsubscribe
 *        link (EMAIL_TRANSACTIONAL_INVALID); a code message that lost the Symbol
 *        (e.g. through JSON, as a stored row would) is a standard email and is
 *        refused; another caller through the letter transport is refused
 *
 * Fixture data only: invented practice and @example.test addresses.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const registry = require('../../../platform/registry');
const adapter = require('./emailAdapter');
const client = require('../acs/client');
const tcEmail = require('../../../config/tcEmail');
const referralPageCode = require('../referralPageCode');
const referralLetter = require('../referralLetter');

const BACKEND = path.join(__dirname, '..', '..', '..');

const ENV = {
  TC_EMAIL_ENABLED: 'true',
  ACS_EMAIL_AUTH_MODE: 'managed_identity',
  ACS_EMAIL_ENDPOINT: 'https://acs-carein-test.communication.azure.com',
  ACS_EMAIL_FROM_ROLAND: 'donotreply@roland.example.test',
  ACS_EMAIL_REPLY_TO_ROLAND: 'front@roland.example.test',
  TC_EMAIL_PUBLIC_BASE_URL: 'https://dashboard.example.test',
  TC_EMAIL_TENANT_SLUG: 'carein',
  TC_EMAIL_PRACTICE_NAME_ROLAND: 'Example Family Dental',
  TC_EMAIL_PRACTICE_ADDRESS_ROLAND: '1 Example Street, Testville, OK 00000',
  TC_EMAIL_PRACTICE_PHONE_ROLAND: '(555) 555-0100',
};
const KEYS = [...Object.keys(ENV), 'ACS_EMAIL_FROM', 'ACS_EMAIL_FROM_VALLEY'];
const SAVED = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const originalGet = registry.getPlatformSetting;

test.beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, ENV);
  registry.getPlatformSetting = async () => null;
  tcEmail.resetCacheForTests();
  client.setTokenProviderForTests(async () => 'fake-token');
  client.setWaitForTests(async () => undefined);
});

test.afterEach(() => {
  for (const k of KEYS) {
    if (SAVED[k] === undefined) delete process.env[k];
    else process.env[k] = SAVED[k];
  }
  registry.getPlatformSetting = originalGet;
  tcEmail.resetCacheForTests();
  client.resetForTests();
});

const OFFICE = { officeKey: 'roland', officeName: 'Roland', tenantSlug: 'carein' };
const RECIPIENT = 'referrals@endo.example.test';

const STANDARD = {
  messageId: '33333333-3333-4333-8333-333333333333',
  officeId: 'roland',
  caseId: null,
  channel: 'email',
  toAddress: 'patient.one@example.test',
  body: 'plain text',
  subject: 'Following up',
  templateId: null,
  html: '<!doctype html><p>hi</p>',
  unsubscribeUrl: 'https://dashboard.example.test/api/webhooks/email/unsubscribe?t=x',
};

/** A fake ACS recording the EXACT request body string of each call. */
function fakeAcs() {
  const calls = [];
  client.setFetchForTests(async (url, init) => {
    assert.ok(String(url).startsWith('https://acs-carein-test.communication.azure.com/'), `unexpected URL ${url}`);
    calls.push({ method: init.method, raw: init.body ? String(init.body) : null });
    if (init.method === 'POST') return new Response(JSON.stringify({ id: 'op-1', status: 'Succeeded' }), { status: 202 });
    return new Response(JSON.stringify({ id: 'op-1', status: 'Succeeded' }), { status: 200 });
  });
  return calls;
}

const codeMessage = () =>
  referralPageCode.codeMessage({ tenantSlug: 'carein', office: 'roland', recipient: RECIPIENT, code: '123456' });

// ── PIN ─────────────────────────────────────────────────────────────────────

/** Every non-test backend source file, relative to backend/, with forward slashes. */
function sourceFiles(dir = BACKEND, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.(c?js|ts)$/.test(entry.name) && !/\.test\.(c?js|ts)$/.test(entry.name)) {
      out.push(path.relative(BACKEND, full).split(path.sep).join('/'));
    }
  }
  return out;
}

test('PIN: only services/messaging/referralPageCode.js (besides the adapter defining it) can name the transactional constant', () => {
  const files = sourceFiles();
  assert.ok(files.length > 100, 'the walk found the backend');
  const naming = files.filter((f) => fs.readFileSync(path.join(BACKEND, f), 'utf8').includes('TRANSACTIONAL_REFERRAL_PAGE_CODE'));
  assert.deepEqual(naming.sort(), ['services/messaging/adapters/emailAdapter.js', 'services/messaging/referralPageCode.js']);
  // The Symbol is a plain Symbol(), never a registry Symbol.for() anyone could re-create.
  const adapterSrc = fs.readFileSync(path.join(BACKEND, 'services/messaging/adapters/emailAdapter.js'), 'utf8');
  assert.match(adapterSrc, /const TRANSACTIONAL_REFERRAL_PAGE_CODE = Symbol\('/);
  assert.doesNotMatch(adapterSrc, /Symbol\.for\(/);
  assert.equal(typeof adapter.TRANSACTIONAL_REFERRAL_PAGE_CODE, 'symbol');
  assert.notEqual(adapter.TRANSACTIONAL_REFERRAL_PAGE_CODE, Symbol.for(adapter.TRANSACTIONAL_REFERRAL_PAGE_CODE.description));
  // The referral send path, the letter transport and the messaging service never mention it.
  for (const f of ['routes/tc/referralSend.js', 'services/messaging/referralLetter.js', 'services/messaging/index.js', 'routes/tc/nurture.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(BACKEND, f), 'utf8'), /transactional/i, f);
  }
});

// ── T: the code email through the real adapter ──────────────────────────────

test('T: the code email has no unsubscribe link and no List-Unsubscribe headers, in the exact request bytes', async () => {
  const calls = fakeAcs();
  const message = codeMessage();
  assert.equal(message.unsubscribeUrl, null);
  const result = await adapter.send(message, OFFICE);
  assert.equal(result.status, 'sent');
  const post = calls.filter((c) => c.method === 'POST');
  assert.equal(post.length, 1);
  const raw = post[0].raw;
  assert.doesNotMatch(raw, /List-Unsubscribe/);
  assert.doesNotMatch(raw, /unsubscribe/i);
  assert.doesNotMatch(raw, /https?:\/\//, 'no URL of any kind');
  const body = JSON.parse(raw);
  assert.equal(body.headers, undefined);
  assert.equal(body.recipients.to[0].address, RECIPIENT);
  assert.equal(body.recipients.bcc, undefined);
  assert.equal(body.content.subject, 'Your secure code from Example Family Dental');
  assert.equal(
    body.content.plainText,
    [
      'Your code is 123456.',
      '',
      'It expires in 10 minutes.',
      '',
      'You are receiving this because a code was requested to open a referral from Example Family Dental. If that was not you, you can ignore this email.',
      '1 Example Street, Testville, OK 00000',
      '(555) 555-0100',
    ].join('\n')
  );
  // requestBytes measures exactly what went out.
  assert.equal(adapter.requestBytes(message, 'carein', 'roland'), Buffer.byteLength(raw, 'utf8'));
});

test('S: a standard email still carries List-Unsubscribe and List-Unsubscribe-Post in its bytes', async () => {
  const calls = fakeAcs();
  await adapter.send(STANDARD, OFFICE);
  const raw = calls.find((c) => c.method === 'POST').raw;
  const body = JSON.parse(raw);
  assert.deepEqual(body.headers, {
    'List-Unsubscribe': `<${STANDARD.unsubscribeUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  });
  assert.match(raw, /"List-Unsubscribe":"<https:\/\/dashboard\.example\.test\/api\/webhooks\/email\/unsubscribe\?t=x>"/);
});

// ── R: refusals ─────────────────────────────────────────────────────────────

test('R: an email without an unsubscribe link and without the constant is refused exactly as before (nothing reaches ACS)', async () => {
  const calls = fakeAcs();
  for (const unsubscribeUrl of [null, undefined, '']) {
    await assert.rejects(
      adapter.send({ ...STANDARD, unsubscribeUrl }, OFFICE),
      (e) => e.code === 'SEND_FAILED' && e.extra.providerCode === 'EMAIL_CONTENT_MISSING'
    );
  }
  assert.equal(calls.length, 0);
});

test('R: a lookalike marker is refused; only the exact constant opts out', async () => {
  const calls = fakeAcs();
  const lookalikes = [
    'referral_page_code',
    true,
    1,
    {},
    Symbol('carein.email.transactional.referral_page_code'),
    Symbol.for('carein.email.transactional.referral_page_code'),
    null,
  ];
  for (const transactional of lookalikes) {
    for (const unsubscribeUrl of [null, STANDARD.unsubscribeUrl]) {
      await assert.rejects(
        adapter.send({ ...STANDARD, unsubscribeUrl, transactional }, OFFICE),
        (e) => e.code === 'SEND_FAILED' && e.extra.providerCode === 'EMAIL_TRANSACTIONAL_INVALID',
        `${String(transactional)} / ${unsubscribeUrl ? 'with' : 'without'} a link`
      );
    }
  }
  assert.equal(calls.length, 0);
});

test('R: the constant WITH an unsubscribe link is refused (a transactional email carries none); without html it is refused too', async () => {
  const calls = fakeAcs();
  await assert.rejects(
    adapter.send({ ...codeMessage(), unsubscribeUrl: STANDARD.unsubscribeUrl }, OFFICE),
    (e) => e.extra.providerCode === 'EMAIL_TRANSACTIONAL_INVALID'
  );
  await assert.rejects(adapter.send({ ...codeMessage(), html: '' }, OFFICE), (e) => e.extra.providerCode === 'EMAIL_CONTENT_MISSING');
  assert.equal(calls.length, 0);
});

test('R: a code message that lost its Symbol (e.g. a stored row, JSON) is a standard email and is refused', async () => {
  const calls = fakeAcs();
  const roundTripped = JSON.parse(JSON.stringify(codeMessage()));
  assert.equal('transactional' in roundTripped, false, 'a Symbol does not survive JSON');
  await assert.rejects(adapter.send(roundTripped, OFFICE), (e) => e.extra.providerCode === 'EMAIL_CONTENT_MISSING');
  assert.equal(calls.length, 0);
});

test('R: another caller handing the letter transport an email without an unsubscribe link is refused', async () => {
  const calls = fakeAcs();
  const message = referralLetter.messageOf({
    office: 'roland',
    attemptId: '44444444-4444-4444-8444-444444444444',
    toAddress: RECIPIENT,
    rendered: { subject: 'Referral', html: '<!doctype html><p>x</p>', text: 'x' },
    unsubscribeUrl: '',
  });
  await assert.rejects(referralLetter.transport(message, 'carein', 'roland'), (e) => e.extra.providerCode === 'EMAIL_CONTENT_MISSING');
  assert.equal(calls.length, 0);
});
