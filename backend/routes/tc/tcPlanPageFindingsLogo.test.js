'use strict';

/**
 * CB-P2 — "What we found" and the office logo on the patient's plan page,
 * through the assembled routers (the CB-P1 harness: FakeTenantDb, fake ACS,
 * in-memory link index):
 *
 *   F  findings enter the frozen snapshot (section on, at least one), drawn
 *      escaped under "What we found", before the treatment, plan and fees;
 *      the preview shows them and its hash covers them
 *   G  section off, or no finding → no key and no section
 *   B  an old (CB-P1) snapshot and a page with no logo draw byte for byte as
 *      before — pinned against a hash taken from develop 83b40fd5's renderer
 *   L  a logo: the header draws it from /p/logo (same origin), which serves
 *      the stored type, nosniff, private max-age=300, under the strict CSP
 *   O  office isolation: a link only ever gets its version row's office's
 *      logo, whatever the query says
 *   D  no session, a revoked link or an expired link: no logo (the neutral page)
 *
 * Fixtures only: roland 12827 "Test 2, Stedi", valley 7115; @example.test.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash, randomUUID } = require('node:crypto');

const { api, auditRows } = require('./tcTestUtils');
const contract = require('../../tc/contract.gen.cjs');
const pageRouter = require('../planPageWebhooks');
const assets = require('../../services/tc/printAssetStore');
const { png, webp } = require('./officeLogoTestBytes');
const { PAGE, bootPlanApp, ok, readyCase, sendPlan, linkOf, page, openWithCode } = require('./planPageTestUtils');

const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'";
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const pageStore = require('./planPageStore');
/** The first stored version's frozen snapshot. */
const storedContent = (db) => pageStore.contentOf(db.table('tc_plan_pages')[0]);
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

function clockAt(iso) {
  const c = { t: new Date(iso) };
  c.now = () => new Date(c.t.getTime());
  c.advance = (ms) => {
    c.t = new Date(c.t.getTime() + ms);
  };
  return c;
}

/** The harness, plus an in-memory print-assets container for the logos. */
async function boot(t) {
  const clock = clockAt('2026-12-07T16:00:00.000Z');
  const app = await bootPlanApp({ now: clock.now });
  const blobs = new Map();
  const reads = [];
  assets.setContainerClientForTests({
    getBlockBlobClient: (key) => ({
      uploadData: async (data) => blobs.set(key, Buffer.from(data)),
      downloadToBuffer: async () => {
        reads.push(key);
        if (!blobs.has(key)) throw Object.assign(new Error('BlobNotFound'), { statusCode: 404, code: 'BlobNotFound' });
        return blobs.get(key);
      },
    }),
  });
  t.after(async () => {
    assets.resetForTests();
    await app.close();
  });
  return Object.assign(app, { clock, blobs, reads });
}

/** Give an office a logo directly (the upload route is tested in officeLogos.test.js). */
function giveLogo(app, office, bytes, contentType) {
  const logoId = randomUUID();
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/jpeg' ? 'jpg' : 'webp';
  const key = `tenant/carein/tc/office-logo-${office}/${randomUUID()}.${ext}`;
  app.blobs.set(key, bytes);
  const rows = app.db.table('tc_office_logos');
  const i = rows.findIndex((r) => r.office_id === office);
  const row = { office_id: office, logo_id: logoId, blob_key: key, content_type: contentType, byte_size: bytes.length, updated_by: 'admin@example.test', updated_at: new Date() };
  if (i >= 0) rows[i] = row;
  else rows.push(row);
  return { logoId, key };
}

const FINDINGS = [
  { text: 'A cracked filling <script>alert(1)</script> & "decay"', teeth: [30] },
  { text: 'Early gum disease', teeth: [3, 14] },
  { text: 'A baby tooth that has not come out', teeth: [102] },
];

// ── F ───────────────────────────────────────────────────────────────────────

test('F: findings are frozen into the snapshot and drawn, escaped, under "What we found", before the treatment and the fees', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl, { consult: { findings: FINDINGS } });

  const preview = (await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 1 }))).preview;
  assert.deepEqual(preview.content.findings, FINDINGS);
  assert.match(preview.html, /<section data-section="found"><h2>What we found<\/h2><ul>/);

  await ok(await sendPlan(app.baseUrl, caseId));
  const stored = storedContent(app.db);
  assert.deepEqual(stored.findings, FINDINGS, 'frozen as the builder stored them');
  for (const k of Object.keys(stored)) assert.ok(contract.TcPlanPageContent.shape[k], `only snapshot keys (${k})`);

  const { path, token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const html = (await page(app.baseUrl, 'GET', path, { cookie })).text;
  assert.ok(html.includes('<li>A cracked filling &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;decay&quot; <span class="tooth">(tooth #30)</span></li>'));
  assert.ok(html.includes('<li>Early gum disease <span class="tooth">(teeth #3, #14)</span></li>'));
  assert.ok(html.includes('<li>A baby tooth that has not come out <span class="tooth">(tooth B)</span></li>'), 'a primary tooth prints as its letter');
  assert.doesNotMatch(html, /<script/i);
  const at = (s) => html.indexOf(`data-section="${s}"`);
  assert.ok(at('welcome') < at('found') && at('found') < at('education') && at('found') < at('plan') && at('found') < at('investment'));
  // The page is exactly the renderer's drawing of the frozen snapshot.
  assert.equal(preview.html, contract.renderPlanPageDocument(preview.content, { imageSrc: () => null }));
});

test('F: the preview hash covers the findings — an edit after the preview is refused 409, nothing sent', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl, { consult: { findings: FINDINGS } });
  const p = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 1 }));
  const consult = (await ok(await api(app.baseUrl, 'GET', `/api/tc/cases/${caseId}/consult?office=roland`))).consult;
  const { caseId: _c, officeId: _o, version, createdAt: _a, createdBy: _b, updatedAt: _u, updatedBy: _v, droppedBlocks: _d, ...doc } = consult;
  await ok(await api(app.baseUrl, 'PUT', `/api/tc/cases/${caseId}/consult?office=roland`, { ...doc, findings: [FINDINGS[1]], baseVersion: version }));
  const sent = await sendPlan(app.baseUrl, caseId, { consultVersion: 2, previewHash: p.preview.previewHash });
  assert.equal(sent.status, 409);
  assert.equal(sent.body.code, 'PLAN_CHANGED_SINCE_PREVIEW');
  assert.equal(app.db.table('tc_plan_pages').length, 0);
  const p2 = await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 2 }));
  assert.notEqual(p2.preview.previewHash, p.preview.previewHash);
});

// ── G ───────────────────────────────────────────────────────────────────────

test('G: "What we found" switched off, or no finding → no key in the snapshot and no section', async (t) => {
  const app = await boot(t);
  const off = await readyCase(app.baseUrl, {
    consult: { findings: FINDINGS, sectionsOn: ['intro', 'education', 'wait', 'patients_like_you', 'plan', 'investment', 'next_step'] },
  });
  const p1 = (await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${off.caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 1 }))).preview;
  assert.equal('findings' in p1.content, false);
  assert.doesNotMatch(p1.html, /What we found|data-section="found"/);

  const none = await readyCase(app.baseUrl, { email: 'other@example.test' });
  const p2 = (await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${none.caseId}/plan-pages/preview?office=roland`, { expiryDays: 30, consultVersion: 1 }))).preview;
  assert.equal('findings' in p2.content, false, 'the found section is on, but empty → no key (never an empty section)');
  assert.doesNotMatch(p2.html, /What we found/);
  await ok(await sendPlan(app.baseUrl, none.caseId, { recipient: 'other@example.test' }));
  assert.equal('findings' in storedContent(app.db), false);
});

test('G: the schema refuses an empty findings list, a blank finding, an over-long one and a stray key', () => {
  const base = contract.TcPlanPageContent.parse(B_FIXTURE);
  for (const findings of [[], [{ text: '', teeth: [] }], [{ text: 'x'.repeat(301), teeth: [] }], [{ text: 'ok', teeth: [], note: 'presenter' }], [{ text: 'ok', teeth: [33] }]]) {
    assert.equal(contract.TcPlanPageContent.safeParse({ ...base, findings }).success, false, JSON.stringify(findings).slice(0, 60));
  }
  assert.equal(contract.TcPlanPageContent.safeParse({ ...base, findings: Array.from({ length: 21 }, () => ({ text: 'x', teeth: [] })) }).success, false);
});

// ── B ───────────────────────────────────────────────────────────────────────

/** A CB-P1 snapshot (no findings key). */
const B_FIXTURE = {
  schemaVersion: 1,
  office: { name: 'Roland Family Dental', phone: '(918) 555-0100' },
  personalNote: 'It was good to see you today.',
  welcome: { title: 'Welcome', paragraphs: ['We are glad you are here.'] },
  education: { title: 'Implants', paragraphs: ['An implant replaces the root.'], video: null },
  plan: {
    phases: [{ name: 'Phase 1', lines: [{ text: 'Implant', tooth: '30', feeCents: 300000, insuranceEstCents: 100000, patientPortionCents: 200000 }] }],
    totals: { feeCents: 300000, insuranceEstCents: 100000, patientPortionCents: 200000 },
  },
  investment: {
    patientPortionCents: 200000,
    options: [{ providerLabel: 'CareCredit', months: 12, apr: 0, isPromo: true, monthlyCents: 16667 }],
    payInFull: { cents: 190000, savingsCents: 10000, discountPercent: 5 },
  },
  ifWeWait: [],
  gallery: [{ galleryId: '11111111-1111-4111-8111-111111111111', category: 'Implants', description: 'Lower right' }],
  nextSteps: { block: null, line: 'Call us to book.' },
  expiresAt: '2027-01-04T18:00:00.000Z',
};
/** sha256 of develop 83b40fd5's renderPlanPageDocument(B_FIXTURE, B_OPTS) — taken from that commit's contract.gen.cjs. */
const B_HASH_AT_83B40FD5 = '0885fed590603d164629363d02964601e6caa2eeb24d8f13254ab7bd3a6b95ac';
/** …and its planPageContentHash. */
const B_CONTENT_HASH_AT_83B40FD5 = '176aa456d611a5ae49fcbd86fcb75a21d7dad9c7c77fa148b9ed2f2b126356a9';
const B_OPTS = { imageSrc: (id, s) => `/img/${id}/${s}`, after: '<form>x</form>' };

test('B: an old CB-P1 snapshot (no findings) still parses and draws byte for byte as before, with no logo', () => {
  const content = contract.TcPlanPageContent.parse(B_FIXTURE);
  assert.equal('findings' in content, false);
  assert.equal(sha(contract.renderPlanPageDocument(content, B_OPTS)), B_HASH_AT_83B40FD5);
  assert.equal(sha(contract.renderPlanPageDocument(content, { ...B_OPTS, logoSrc: null })), B_HASH_AT_83B40FD5, 'no logo = the old header');
  assert.equal(contract.planPageContentHash(content), B_CONTENT_HASH_AT_83B40FD5, 'the preview hash of an old snapshot is unchanged');
  assert.equal(contract.PLAN_PAGE_CSS.includes('.logo'), false, 'the page stylesheet itself is unchanged');
});

test('B: the live page with no logo is exactly the renderer’s drawing with no logo (no img, no /p/logo)', async (t) => {
  const app = await boot(t);
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const html = (await page(app.baseUrl, 'GET', path, { cookie })).text;
  assert.doesNotMatch(html, /class="logo"|\/p\/logo|<img[^>]*logo/);
  assert.match(html, /<header><p class="office">Roland Family Dental<\/p><h1>Your treatment plan<\/h1><\/header>/);
  assert.equal(app.reads.length, 0, 'no logo blob read');
});

// ── L ───────────────────────────────────────────────────────────────────────

test('L: with a logo the header draws it from the same-origin logo route, which serves the stored type, nosniff, private max-age=300', async (t) => {
  const app = await boot(t);
  const bytes = png();
  const { logoId, key } = giveLogo(app, 'roland', bytes, 'image/png');
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const view = await page(app.baseUrl, 'GET', path, { cookie });
  const src = `/api/webhooks/plan-page/p/logo?t=${encodeURIComponent(token)}&v=${logoId}`;
  assert.ok(view.text.includes(`<header><style>${contract.PLAN_PAGE_LOGO_CSS}</style><img class="logo" src="${contract.planPageEscape(src)}" alt=""><p class="office">Roland Family Dental</p>`));
  assert.equal(view.headers.get('content-security-policy'), CSP, 'the CSP is unchanged');

  const logo = await page(app.baseUrl, 'GET', src, { cookie });
  assert.equal(logo.status, 200);
  assert.deepEqual(logo.bytes, bytes);
  assert.equal(logo.headers.get('content-type'), 'image/png');
  assert.equal(logo.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(logo.headers.get('cache-control'), 'private, max-age=300');
  assert.equal(logo.headers.get('content-security-policy'), CSP);
  assert.deepEqual(app.reads, [key]);

  // Replaced: the page names the new version; the route serves the CURRENT logo.
  const next = giveLogo(app, 'roland', webp(), 'image/webp');
  const again = await page(app.baseUrl, 'GET', path, { cookie });
  assert.ok(again.text.includes(`&amp;v=${next.logoId}`));
  const served = await page(app.baseUrl, 'GET', src, { cookie });
  assert.equal(served.headers.get('content-type'), 'image/webp');
});

test('L: a stored blob that is no longer the stored type is never served (502)', async (t) => {
  const app = await boot(t);
  const { key } = giveLogo(app, 'roland', png(), 'image/png');
  app.blobs.set(key, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const r = await page(app.baseUrl, 'GET', `${PAGE}/p/logo?t=${encodeURIComponent(token)}`, { cookie });
  assert.equal(r.status, 502);
  assert.doesNotMatch(r.text, /<svg/);
});

// ── O ───────────────────────────────────────────────────────────────────────

test('O: a link only ever gets its own office’s logo — a roland link never gets valley’s, whatever the query says', async (t) => {
  const app = await boot(t);
  const valleyBytes = png(64, 64);
  giveLogo(app, 'valley', valleyBytes, 'image/png');
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { path, token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const html = (await page(app.baseUrl, 'GET', path, { cookie })).text;
  assert.doesNotMatch(html, /class="logo"/, 'roland has no logo: the office name only');
  const valleyLogoId = app.db.table('tc_office_logos')[0].logo_id;
  for (const q of ['', '&office=valley', `&v=${valleyLogoId}`, '&office_id=valley&key=tenant/carein/tc/office-logo-valley/x.png']) {
    const r = await page(app.baseUrl, 'GET', `${PAGE}/p/logo?t=${encodeURIComponent(token)}${q}`, { cookie });
    assert.equal(r.status, 404, q);
    assert.equal(r.text, pageRouter.NEUTRAL_PAGE);
  }
  assert.equal(app.reads.length, 0, "valley's logo was never read");

  // With both offices' logos, the roland link gets roland's.
  const rolandBytes = png(300, 90);
  giveLogo(app, 'roland', rolandBytes, 'image/png');
  const r = await page(app.baseUrl, 'GET', `${PAGE}/p/logo?t=${encodeURIComponent(token)}&office=valley`, { cookie });
  assert.equal(r.status, 200);
  assert.deepEqual(r.bytes, rolandBytes);
});

// ── D ───────────────────────────────────────────────────────────────────────

test('D: no session, a revoked link or an expired link gets no logo — the neutral page', async (t) => {
  const app = await boot(t);
  giveLogo(app, 'roland', png(), 'image/png');
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId, { expiryDays: 7 }));
  const { token } = linkOf(app.acsCalls);
  const logoUrl = `${PAGE}/p/logo?t=${encodeURIComponent(token)}`;
  const N = pageRouter.NEUTRAL_PAGE;

  const noSession = await page(app.baseUrl, 'GET', logoUrl);
  assert.deepEqual([noSession.status, noSession.text], [404, N]);
  const refused = auditRows(app.db).filter((a) => a.resource_type === 'tc_plan.page_logo_view' && a.result === 'UNAUTHORIZED');
  assert.equal(refused.length, 1);
  // The code page (no session) does not draw the logo either.
  assert.doesNotMatch((await page(app.baseUrl, 'GET', `${PAGE}/p?t=${encodeURIComponent(token)}`)).text, /class="logo"/);

  const cookie = await openWithCode(app, token);
  assert.equal((await page(app.baseUrl, 'GET', logoUrl, { cookie })).status, 200);

  app.clock.advance(7 * DAY + MIN);
  const expired = await page(app.baseUrl, 'GET', logoUrl, { cookie });
  assert.deepEqual([expired.status, expired.text], [200, N], 'expired: the calm page, no image');
  assert.doesNotMatch(expired.headers.get('content-type') || '', /image/);

});

test('D: a revoked link gets no logo, even with its old session cookie', async (t) => {
  const app = await boot(t);
  giveLogo(app, 'roland', png(), 'image/png');
  const { caseId } = await readyCase(app.baseUrl);
  await ok(await sendPlan(app.baseUrl, caseId));
  const { token } = linkOf(app.acsCalls);
  const cookie = await openWithCode(app, token);
  const pageId = app.db.table('tc_plan_pages')[0].page_id;
  await ok(await api(app.baseUrl, 'POST', `/api/tc/cases/${caseId}/plan-pages/${pageId}/revoke?office=roland`, {}));
  const revoked = await page(app.baseUrl, 'GET', `${PAGE}/p/logo?t=${encodeURIComponent(token)}`, { cookie });
  assert.deepEqual([revoked.status, revoked.text], [200, pageRouter.NEUTRAL_PAGE]);
  assert.equal(app.reads.length, 0);
});
