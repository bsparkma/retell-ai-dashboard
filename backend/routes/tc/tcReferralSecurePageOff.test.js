'use strict';

/**
 * SP-1a, the switch OFF: the referral email is BYTE FOR BYTE what it was
 * before this slice.
 *
 * The golden (__fixtures__/referralSendOff.golden.json) was recorded by THIS
 * file, unchanged, run against origin/develop's code (before SP-1a) with
 * SP_WRITE_GOLDEN=1 — see docs/reports/feature-referral-secure-page.md. The
 * test then sends the same fixed referral on this branch, with the secure page
 * switch at its default (OFF), and compares the WHOLE request ACS received:
 * subject, text, HTML, both action buttons, recipients (BCC included),
 * attachments (names, types and base64 bytes), headers. The only things masked
 * are the values that are random per send by design: the link and unsubscribe
 * tokens, and UUIDs.
 *
 * Only APIs that exist on origin/develop are used here, so the same file can
 * record the golden there.
 *
 * Test patient only: roland 12827 "Test 2, Stedi". Addresses @example.test.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const registry = require('../../platform/registry');
const tcReferrals = require('../../config/tcReferrals');
const tcReferralEmail = require('../../config/tcReferralEmail');
const tcReferralPatientEmail = require('../../config/tcReferralPatientEmail');
const emailIdentity = require('../../config/emailIdentity');
const odOffices = require('../../config/odOffices');
const blob = require('../../services/tc/referralAttachmentStore');
const transitions = require('./referralTransitions');
const { bootEmailApp, resetEmailHarness, apiJson } = require('../emailTestUtils');

const GOLDEN = path.join(__dirname, '__fixtures__', 'referralSendOff.golden.json');
const NOW = new Date('2026-10-22T15:00:00.000Z');
const COPY = 'referral-copies@roland.example.test';

const EXTRA_ENV = [
  'TC_REFERRALS_ENABLED_ROLAND',
  'TC_REFERRAL_EMAIL_ENABLED_ROLAND',
  'TC_REFERRAL_PATIENT_EMAIL_ENABLED_ROLAND',
  'TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND',
  'TC_EMAIL_PRACTICE_NAME_ROLAND',
  'TC_EMAIL_PRACTICE_PHONE_ROLAND',
  'TC_BLOB_ACCOUNT_URL',
  'OPENDENTAL_CUSTOMER_KEY',
  'OPENDENTAL_ALLOW_MOCK',
  'OFFICE_TIMEZONE',
];
const SAVED = Object.fromEntries(EXTRA_ENV.map((k) => [k, process.env[k]]));
const realGetAttachment = blob.getAttachment;
let patched = [];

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
  emailIdentity.resetCacheForTests();
  transitions.setClockForTests(null);
});

/** Random-by-design values → fixed placeholders. Nothing else is touched. @param {string} s */
function mask(s) {
  return s
    .replace(/([?&]t=)[A-Za-z0-9_-]{43}/g, '$1<token>')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>');
}

test('OFF: the referral email (letter, buttons, files, BCC, headers) is byte-for-byte the pre-SP-1a email', async (t) => {
  for (const k of EXTRA_ENV) delete process.env[k];
  process.env.TC_REFERRALS_ENABLED_ROLAND = 'true';
  process.env.TC_REFERRAL_EMAIL_ENABLED_ROLAND = 'true';
  process.env.TC_EMAIL_PRACTICE_NAME_ROLAND = 'Roland Family Dental';
  process.env.TC_EMAIL_PRACTICE_PHONE_ROLAND = '(918) 555-0100';
  process.env.TC_BLOB_ACCOUNT_URL = 'https://blob.example.test';
  process.env.OPENDENTAL_CUSTOMER_KEY = 'test-roland-customer-key';
  odOffices.resetOdOfficeCache();
  tcReferrals.resetCacheForTests();
  tcReferralEmail.resetCacheForTests();
  tcReferralPatientEmail.resetCacheForTests();
  transitions.setClockForTests(() => NOW);

  // Roland's Open Dental, read only: the letter's contact and insurance reads.
  const { client } = odOffices.getOdOffice('roland');
  for (const method of ['apiGetRaw', 'apiPost', 'apiPut', 'apiPatch', 'apiDelete', 'apiDeleteRaw']) {
    if (typeof client[method] !== 'function') continue;
    patched.push({ client, method, original: client[method] });
    client[method] = async (p) => {
      if (method !== 'apiGetRaw') throw new Error(`Open Dental WRITE attempted: ${method} ${p}`);
      if (p === '/patients/12827') {
        return {
          ok: true,
          status: 200,
          data: { PatNum: 12827, LName: 'Test 2', FName: 'Stedi', Birthdate: '1980-01-01', HmPhone: '(918) 555-0142', Email: 'stedi.test2@example.test' },
        };
      }
      return { ok: true, status: 200, data: [] };
    };
  }
  const files = new Map([
    ['carein/tc/referral/11111111-1111-4111-8111-111111111111.png', Buffer.from('fake-png-bytes-one')],
    ['carein/tc/referral/22222222-2222-4222-8222-222222222222.pdf', Buffer.from('%PDF-fake-two')],
  ]);
  blob.getAttachment = async (key) => {
    if (!files.has(key)) throw new Error('blob not found');
    return files.get(key);
  };

  const app = await bootEmailApp({ env: {} });
  t.after(() => app.close());
  registry.getPlatformSetting = async (key) =>
    key === emailIdentity.SETTING_KEY ? { key, value: { roland: { referralBcc: COPY } }, updated_at: NOW, updated_by: 'office@carein.ai' } : null;
  emailIdentity.resetCacheForTests();
  await emailIdentity.refreshFromDb();
  const { baseUrl, db, acsCalls } = app;

  const entry = {
    entry_id: '33333333-3333-4333-8333-333333333333',
    office_id: 'roland',
    practice_name: 'River Endodontics',
    specialist_name: 'Dr. Endo Example, DDS',
    specialty: 'Endodontics',
    email: 'Referrals@Endo.Example.test',
    phone: '(479) 555-0177',
    active: true,
  };
  db.table('tc_referral_directory').push(entry);
  db.table('tc_cases').push({
    case_id: '44444444-4444-4444-8444-444444444444',
    office_id: 'roland',
    patient_name: 'Test 2, Stedi',
    od_patient_id: 12827,
    status: 'pending_tc',
  });
  const REF = (p = '') => `/api/tc/referrals${p}?office=roland`;
  const SIGN = (p = '') => `/api/tc/referrals/signoff${p}?office=roland`;
  const r = await apiJson(baseUrl, 'POST', REF(), {
    source: { caseId: '44444444-4444-4444-8444-444444444444' },
    referral: {
      reason: 'Possible cracked tooth, needs endo eval',
      urgency: 'soon',
      teeth: [3],
      referringProvider: 'DOC1',
      narrative: 'Sensitive to biting on #3 for two weeks.',
      directoryEntryId: entry.entry_id,
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.referral.referralId;
  let order = 0;
  for (const [key, bytes] of files) {
    db.table('tc_referral_attachments').push({
      attachment_id: `5555555${order}-5555-4555-8555-555555555555`,
      office_id: 'roland',
      referral_id: id,
      file_name: key.endsWith('.png') ? 'bitewing #3.png' : 'periapical.pdf',
      content_type: key.endsWith('.png') ? 'image/png' : 'application/pdf',
      size_bytes: bytes.length,
      blob_key: key,
      uploaded_by: 'tc@carein.ai',
      uploaded_at: new Date(Date.UTC(2026, 9, 20, 12, order++)).toISOString(),
    });
  }
  assert.equal((await apiJson(baseUrl, 'POST', REF(`/${id}/submit`), {})).status, 200);
  assert.equal((await apiJson(baseUrl, 'PATCH', SIGN(`/${id}/fields`), { doctorNote: 'Please assess #3 for a crack.' })).status, 200);
  assert.equal((await apiJson(baseUrl, 'POST', SIGN(`/${id}/approve`), {})).status, 200);
  const sent = await apiJson(baseUrl, 'POST', REF(`/${id}/send-email`), {});
  assert.equal(sent.status, 200, JSON.stringify(sent.body));

  const posts = acsCalls.filter((c) => c.method === 'POST');
  assert.equal(posts.length, 1, 'one message (the patient email switch is off)');
  const actual = JSON.parse(mask(JSON.stringify({ url: posts[0].url, headers: posts[0].headers, body: posts[0].body })));

  if (process.env.SP_WRITE_GOLDEN === '1') {
    fs.mkdirSync(path.dirname(GOLDEN), { recursive: true });
    fs.writeFileSync(GOLDEN, `${JSON.stringify(actual, null, 2)}\n`);
    return;
  }
  const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  assert.deepEqual(actual, golden);
  // And the switch-ON shape is NOT what went out.
  assert.match(actual.body.content.plainText, /Clinical summary/);
  assert.equal(actual.body.attachments.length, 2);
});
