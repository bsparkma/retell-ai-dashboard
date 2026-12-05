'use strict';

/**
 * CB-P1 test harness for the patient plan page. NOT a test file.
 *
 * Boots, over one ephemeral HTTP server and one FakeTenantDb, what server.js
 * mounts for the plan page: the body parsers, the PUBLIC page router at
 * /api/webhooks/plan-page, the PUBLIC unsubscribe router, then the signed-in
 * /api/tc stack (tenantContext + requireModule('tc')). The registry is stubbed,
 * the control-plane public_link_index is the in-memory fake, ACS is a FAKE
 * transport that records every request's exact bytes, and TC media is a fake
 * blob store. Nothing reaches a network or a real database.
 *
 * The existing email harness (routes/emailTestUtils.js) is left untouched; this
 * one follows its shape.
 *
 * Fixtures only: roland 12827 "Test 2, Stedi"; addresses @example.test.
 */

const assert = require('node:assert/strict');
const { Readable } = require('node:stream');

const express = require('express');

const registry = require('../../platform/registry');
const tenantDb = require('../../platform/tenantDb');
const userContext = require('../../platform/userContext');
const { mirrorPlatformStubIntoOfficeSettings } = require('../../platform/officeSettingsTestUtils');
const officeSettings = require('../../platform/officeSettings');
const { tenantContext, requireModule } = require('../../middleware/tenantContext');
const { FakeTenantDb, api } = require('./tcTestUtils');
const acsClient = require('../../services/messaging/acs/client');
const adapters = require('../../services/messaging/adapters');
const tcEmail = require('../../config/tcEmail');
const tcPlanPage = require('../../config/tcPlanPage');
const emailIdentity = require('../../config/emailIdentity');
const publicLinkIndex = require('../../platform/publicLinkIndex');
const mediaStore = require('../../services/tcMediaStore');
const pageRouterModule = require('../planPageWebhooks');
const planPagesRoute = require('./planPages');
const contract = require('../../tc/contract.gen.cjs');

const PUBLIC_BASE = 'https://dashboard.example.test';
const ACS_ENDPOINT = 'https://acs-carein-test.communication.azure.com';
const PAGE = '/api/webhooks/plan-page';
const PATIENT_EMAIL = 'stedi.test2@example.test';

const ENV = {
  TC_EMAIL_ENABLED: 'true',
  ACS_EMAIL_AUTH_MODE: 'managed_identity',
  ACS_EMAIL_ENDPOINT: ACS_ENDPOINT,
  ACS_EMAIL_FROM_ROLAND: 'donotreply@roland.example.test',
  ACS_EMAIL_FROM_VALLEY: 'donotreply@valley.example.test',
  ACS_EMAIL_FROM: undefined,
  ACS_EMAIL_REPLY_TO_ROLAND: 'front@roland.example.test',
  ACS_EMAIL_REPLY_TO_VALLEY: 'front@valley.example.test',
  TC_EMAIL_PUBLIC_BASE_URL: PUBLIC_BASE,
  TC_EMAIL_TENANT_SLUG: 'carein',
  TC_EMAIL_PRACTICE_NAME_ROLAND: 'Roland Family Dental',
  TC_EMAIL_PRACTICE_PHONE_ROLAND: '(918) 555-0100',
  TC_EMAIL_PRACTICE_ADDRESS_ROLAND: '1 Example Street, Testville, OK 00000',
  TC_PLAN_PAGE_ENABLED_ROLAND: 'true',
  TC_PLAN_PAGE_ENABLED_VALLEY: 'true',
  TC_BLOB_ACCOUNT_URL: 'https://blob.example.test',
};
const SAVED_ENV = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));

const REGISTRY_KEYS = [
  'getUserByEmail',
  'getTenantById',
  'getTenantBySlug',
  'getTenantClinics',
  'getEnabledModules',
  'getPlatformAdminByEmail',
  'getPlatformSetting',
  'touchUserLogin',
];

function applyEnv(env) {
  for (const [k, v] of Object.entries({ ...ENV, ...env })) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

/** A JPEG-ish byte string for a fake photo. */
const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

/**
 * @param {{ env?: Record<string, string|undefined>, modules?: string[], acsStatus?: string, now?: () => Date,
 *           pageLimits?: { perClientMax?: number, allClientsMax?: number }, pool?: { query: Function, connect: Function } }} [opts]
 *   `pool`: a REAL pg Pool to run against instead of the in-memory store (the
 *   throwaway-Postgres verification, scripts/plan-page-verify-queries.js),
 *   with `tenantId` the real tenant's uuid (audit_log.tenant_id is a uuid).
 */
async function bootPlanApp({ env = {}, modules = ['tc'], acsStatus = 'Succeeded', now = () => new Date(), pageLimits = {}, pool = null, tenantId = 'T1' } = {}) {
  applyEnv(env);
  const db = new FakeTenantDb();
  // The consult save reads its gallery rows FOR SHARE; the store accepts only
  // FOR UPDATE, so the lock is dropped here (a real-Postgres property).
  db.onQuery(/ FOR SHARE$/, (text, params) => db.query(text.replace(/ FOR SHARE$/, ''), params));
  const originals = {
    registry: Object.fromEntries(REGISTRY_KEYS.map((k) => [k, registry[k]])),
    withTenantDb: tenantDb.withTenantDb,
    openBlob: mediaStore.openBlob,
  };
  const tenantRow = { tenant_id: tenantId, slug: 'carein', display_name: 'CareIN', status: 'active' };
  registry.getUserByEmail = async (email) => ({ user_id: 'U1', tenant_id: tenantId, email, role: 'admin', status: 'active' });
  registry.getTenantById = async () => tenantRow;
  registry.getTenantBySlug = async (slug) => (slug === tenantRow.slug ? tenantRow : null);
  registry.getTenantClinics = async () => [];
  registry.getEnabledModules = async () => modules;
  registry.getPlatformAdminByEmail = async () => null;
  registry.getPlatformSetting = async () => null;
  registry.touchUserLogin = async () => {};
  const restoreOfficeSettingsMirror = mirrorPlatformStubIntoOfficeSettings(registry);
  officeSettings.resetCacheForTests();
  userContext.clearCache();
  tenantDb.withTenantDb = async (req, fn) => {
    if (!req || !req.tenant || !req.tenant.id) throw new Error('no tenant');
    return fn(pool || db);
  };
  tcEmail.resetCacheForTests();
  tcPlanPage.resetCacheForTests();
  emailIdentity.resetCacheForTests();
  const linkIndex = publicLinkIndex.createMemoryBackend({
    tenants: (id) => (id === tenantRow.tenant_id ? tenantRow : null),
    modules: () => modules,
    now,
  });
  publicLinkIndex.setBackendForTests(linkIndex);
  pageRouterModule.setClockForTests(now);
  planPagesRoute.setClockForTests(now);

  /** Every request ACS received, with the exact bytes. */
  const acsCalls = [];
  let nextOp = 1;
  let acsFails = false;
  acsClient.setTokenProviderForTests(async () => 'fake-entra-token');
  acsClient.setWaitForTests(async () => undefined);
  acsClient.setFetchForTests(async (url, init) => {
    assert.ok(String(url).startsWith(`${ACS_ENDPOINT}/`), `unexpected URL ${url}`);
    acsCalls.push({ method: init.method, raw: init.body ? String(init.body) : null, body: init.body ? JSON.parse(String(init.body)) : null });
    if (init.method === 'POST') {
      if (acsFails) return new Response(JSON.stringify({ error: { code: 'Denied', message: 'refused' } }), { status: 400 });
      return new Response(JSON.stringify({ id: `op-${nextOp++}`, status: acsStatus }), { status: 202 });
    }
    return new Response(JSON.stringify({ status: 'Succeeded' }), { status: 200 });
  });

  /** Every blob the page asked the fake media store for. */
  const blobReads = [];
  mediaStore.openBlob = async (key) => {
    blobReads.push(key);
    return { stream: Readable.from([PHOTO]), contentType: 'image/jpeg', contentLength: PHOTO.length };
  };

  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(PAGE, pageRouterModule.createPlanPageRouter(pageLimits));
  app.use('/api/webhooks/email', require('../emailWebhooks'));
  app.use('/api', (req, _res, next) => {
    req.user = { email: 'tc@carein.ai', name: 'TC User', tenantId: 'x' };
    next();
  });
  app.use('/api', tenantContext());
  app.use('/api/tc', requireModule('tc'), require('./index'));

  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        db,
        acsCalls,
        blobReads,
        linkIndex,
        failAcs(v = true) {
          acsFails = v;
        },
        close: () =>
          new Promise((r) => {
            for (const k of REGISTRY_KEYS) registry[k] = originals.registry[k];
            publicLinkIndex.resetBackendForTests();
            tenantDb.withTenantDb = originals.withTenantDb;
            mediaStore.openBlob = originals.openBlob;
            restoreOfficeSettingsMirror();
            officeSettings.resetCacheForTests();
            pageRouterModule.setClockForTests(null);
            planPagesRoute.setClockForTests(null);
            for (const [k, v] of Object.entries(SAVED_ENV)) {
              if (v === undefined) delete process.env[k];
              else process.env[k] = v;
            }
            adapters.resetAdapters();
            acsClient.resetForTests();
            tcEmail.resetCacheForTests();
            tcPlanPage.resetCacheForTests();
            emailIdentity.resetCacheForTests();
            server.close(r);
          }),
      });
    });
  });
}

// ── fixtures through the real routes ────────────────────────────────────────

const PROVIDERS = [
  {
    key: 'carecredit',
    label: 'CareCredit',
    logo: 'CC',
    color: '#2f6f4f',
    description: '',
    terms: [24],
    promoTerms: [12],
    minAmountCents: 20_000,
    promoApr: 0,
    regularApr: 14.9,
    enabled: true,
  },
];

const PHASES = [
  {
    position: 0,
    name: 'Phase 1',
    description: '',
    items: [
      {
        position: 0,
        tooth: '30',
        procedureName: 'D6010 implant body',
        patientDescription: 'A titanium post that replaces the root of the missing tooth',
        feeCents: 300_000,
        insuranceEstCents: 100_000,
        patientPortionCents: 200_000,
        urgency: 'medium',
      },
      {
        position: 1,
        tooth: '30',
        procedureName: 'D6065 implant crown',
        patientDescription: '',
        feeCents: 150_000,
        insuranceEstCents: 50_000,
        patientPortionCents: 100_000,
        urgency: 'medium',
      },
    ],
  },
];

const SECRET_NOTES = 'Presenter note: spouse decides, ask about the budget';
const GALLERY_TITLE = 'Gallery title that names a person and must never appear';
const PERSONAL_NOTE = 'It was good to see you today. Here is everything we talked about.';
const NEXT_STEP = 'Call us to book the first visit.';

async function ok(res, status = 200) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  return res.body;
}

/** Approve every block of a case type's template in this office (as the office manager). */
async function approveTemplate(baseUrl, office, caseType) {
  const lib = (await ok(await api(baseUrl, 'GET', `/api/tc/consult-content?office=${office}`))).library;
  const keys = lib.templates[caseType];
  for (const key of keys) {
    const b = lib.blocks.find((x) => x.key === key);
    await ok(await api(baseUrl, 'POST', `/api/tc/consult-content/blocks/${key}/approve?office=${office}`, { baseVersion: b.version, contentHash: b.contentHash }));
  }
  return keys;
}

/**
 * A ready-to-send case in `office`: a priced plan, financing, a consented
 * gallery case, approved implant blocks, and a saved consult using all of it.
 * @returns {Promise<{ caseId: string, galleryId: string, blocks: string[], consult: object }>}
 */
async function readyCase(baseUrl, { office = 'roland', status = 'pending_tc', email = PATIENT_EMAIL, consult = {} } = {}) {
  const created = await ok(
    await api(baseUrl, 'POST', `/api/tc/cases?office=${office}`, {
      patientName: office === 'roland' ? 'Test 2, Stedi' : 'Stedi TestValley',
      odPatientId: office === 'roland' ? 12827 : 7115,
      email,
      category: 'single_tooth',
      status,
      urgency: 'medium',
    }),
    201
  );
  const caseId = created.case.caseId;
  await ok(await api(baseUrl, 'PUT', `/api/tc/cases/${caseId}/phases?office=${office}`, PHASES));
  await ok(await api(baseUrl, 'PUT', `/api/tc/library/financing_providers?office=${office}`, PROVIDERS));
  await ok(
    await api(baseUrl, 'PUT', `/api/tc/library/financing_config?office=${office}`, {
      serviceFeeEnabled: false,
      serviceFeePercent: 0,
      cashDiscountEnabled: true,
      cashDiscountPercent: 5,
    })
  );
  const g = await ok(
    await api(baseUrl, 'POST', `/api/tc/gallery?office=${office}`, {
      title: GALLERY_TITLE,
      category: 'Implants',
      description: 'Single implant, lower right',
      beforeBlobKey: `tc/gallery/${office}-before.jpg`,
      afterBlobKey: `tc/gallery/${office}-after.jpg`,
    }),
    201
  );
  const galleryId = g.galleryCase.galleryId;
  await ok(await api(baseUrl, 'PUT', `/api/tc/gallery/${galleryId}/consent?office=${office}`));
  const blocks = await approveTemplate(baseUrl, office, 'implant');
  const saved = await ok(
    await api(baseUrl, 'PUT', `/api/tc/cases/${caseId}/consult?office=${office}`, {
      ...contract.defaultConsultDocument(),
      sectionsOn: ['intro', 'found', 'education', 'wait', 'patients_like_you', 'plan', 'investment', 'next_step'],
      caseType: 'implant',
      personalNote: PERSONAL_NOTE,
      blocks,
      galleryPicks: [galleryId],
      financingChoices: [
        { providerKey: 'carecredit', termMonths: 12 },
        { providerKey: 'carecredit', termMonths: 24 },
      ],
      showPayInFull: true,
      nextStep: NEXT_STEP,
      presenterNotes: SECRET_NOTES,
      ...consult,
      baseVersion: 0,
    })
  );
  return { caseId, galleryId, blocks, consult: saved.consult };
}

/** A content hash no snapshot has (for a send the preview itself refuses). */
const NO_PREVIEW_HASH = '0'.repeat(64);

/**
 * POST …/send with the defaults. Like the panel, it previews first and sends
 * the preview's hash (fix round 1), unless `previewHash` is given; a preview
 * that is itself refused leaves NO_PREVIEW_HASH (the send then meets the same
 * refusal first).
 */
async function sendPlan(
  baseUrl,
  caseId,
  { office = 'roland', recipient = PATIENT_EMAIL, expiryDays = 30, consultVersion = 1, previewHash, confirmRecipient } = {}
) {
  let hash = previewHash;
  if (hash === undefined) {
    const p = await api(baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=${office}`, { expiryDays, consultVersion });
    hash = p.status === 200 ? p.body.preview.previewHash : NO_PREVIEW_HASH;
  }
  return api(baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/send?office=${office}`, {
    recipient,
    expiryDays,
    consultVersion,
    previewHash: hash,
    ...(confirmRecipient === undefined ? {} : { confirmRecipient }),
  });
}

/** The plan link the Nth link email carried (its button), as a path + query on this server. */
function linkOf(acsCalls, n = 0) {
  const posts = acsCalls.filter((c) => c.method === 'POST' && /treatment plan/i.test(c.body.content.subject));
  const m = /https:\/\/dashboard\.example\.test(\/api\/webhooks\/plan-page\/p\?t=[A-Za-z0-9_%-]+)/.exec(posts[n].body.content.html);
  assert.ok(m, 'the email carries the plan link');
  return { path: m[1], token: decodeURIComponent(m[1].split('?t=')[1]) };
}

/** The 6-digit code in the Nth code email. */
function codeOf(acsCalls, n = 0) {
  const posts = acsCalls.filter((c) => c.method === 'POST' && /secure code/i.test(c.body.content.subject));
  const m = /Your code is (\d{6})\./.exec(posts[n].body.content.plainText);
  assert.ok(m, 'the code email carries a code');
  return m[1];
}

/** A raw request to the public page (form posts are urlencoded; no redirects followed). */
async function page(baseUrl, method, path, { form, cookie } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  let body;
  if (form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  }
  const res = await fetch(baseUrl + path, { method, headers, body, redirect: 'manual' });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, text: buf.toString('utf8'), bytes: buf };
}

/** The session cookie a verify set (name=value only). */
function cookieOf(res) {
  const set = res.headers.get('set-cookie') || '';
  const m = /(__Secure-carein-plan-page=[^;]+)/.exec(set);
  return m ? m[1] : null;
}

/** Full flow: request a code, verify it; returns the cookie. */
async function openWithCode(app, token, n = 0) {
  const req = await page(app.baseUrl, 'POST', `${PAGE}/p/code`, { form: { t: token } });
  assert.equal(req.status, 200, req.text);
  const code = codeOf(app.acsCalls, n);
  const v = await page(app.baseUrl, 'POST', `${PAGE}/p/verify`, { form: { t: token, code } });
  assert.equal(v.status, 303, v.text);
  const cookie = cookieOf(v);
  assert.ok(cookie, 'a session cookie');
  return cookie;
}

module.exports = {
  PUBLIC_BASE,
  PAGE,
  PATIENT_EMAIL,
  PHASES,
  PROVIDERS,
  SECRET_NOTES,
  GALLERY_TITLE,
  PERSONAL_NOTE,
  NEXT_STEP,
  PHOTO,
  NO_PREVIEW_HASH,
  bootPlanApp,
  ok,
  readyCase,
  approveTemplate,
  sendPlan,
  linkOf,
  codeOf,
  page,
  cookieOf,
  openWithCode,
};
