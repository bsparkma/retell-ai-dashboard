'use strict';

/**
 * CB-1 — the Consult Builder's saved consult and the gallery consent mark.
 *
 *   GET/PUT /api/tc/cases/:caseId/consult
 *   PUT/DELETE /api/tc/gallery/:id/consent
 *
 * Office isolation, optimistic concurrency, the pick rules, the audit rows
 * (ids only — never the free text), and that a case's delete leaves no
 * readable consult. The real-Postgres half (CHECKs, the composite FK and its
 * cascade, grants) is the migration test plus the throwaway-database run
 * recorded in docs/reports/feature-tc-consult-builder-cb1.md.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const { bootTcApp: bootRaw, api, auditRows } = require('./tcTestUtils');
const contract = require('../../tc/contract.gen.cjs');

/**
 * The in-memory store accepts a trailing FOR UPDATE but not FOR SHARE. The
 * save's gallery read carries FOR SHARE (review N1); here the lock is recorded
 * in db.log and the statement then runs without it — one process, one store,
 * no second transaction to wait on. What the lock serializes is a real-Postgres
 * property, proven in the throwaway-database run (see the report).
 */
async function bootTcApp(opts) {
  const app = await bootRaw(opts);
  app.db.onQuery(/ FOR SHARE$/, (text, params) => app.db.query(text.replace(/ FOR SHARE$/, ''), params));
  return app;
}

const GALLERY = {
  title: 'Gallery title that must never be shown',
  category: 'Crowns',
  description: 'Two crowns, upper right',
  beforeBlobKey: 'tc/gallery/cb1-before.jpg',
  afterBlobKey: 'tc/gallery/cb1-after.jpg',
};

const SECRET_FINDING = 'Cracked filling on the upper right — private wording';
const SECRET_NOTES = 'Presenter note: ask about the spouse first';

async function makeCase(baseUrl, office) {
  const res = await api(baseUrl, 'POST', `/api/tc/cases?office=${office}`, {
    patientName: 'Test 2, Stedi',
    category: 'single_tooth',
    status: 'pending_tc',
    urgency: 'medium',
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.case.caseId;
}

async function makeGallery(baseUrl, office, consent) {
  const res = await api(baseUrl, 'POST', `/api/tc/gallery?office=${office}`, GALLERY);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const id = res.body.galleryCase.galleryId;
  if (consent) {
    const marked = await api(baseUrl, 'PUT', `/api/tc/gallery/${id}/consent?office=${office}`);
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
  }
  return id;
}

function doc(overrides = {}) {
  return { ...contract.defaultConsultDocument(), ...overrides };
}

test('GET before any save: the default document at version 0, nothing written', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const res = await api(baseUrl, 'GET', `/api/tc/cases/${caseId}/consult?office=roland`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const c = res.body.consult;
    assert.equal(c.version, 0);
    assert.equal(c.caseId, caseId);
    assert.equal(c.officeId, 'roland');
    assert.deepEqual(c.sectionsOn, ['found', 'patients_like_you', 'plan', 'investment', 'next_step']);
    assert.deepEqual(c.findings, []);
    assert.equal(c.showPayInFull, true);
    assert.equal(c.createdBy, null);
    assert.equal(db.table('tc_consults').length, 0, 'a read writes nothing');
    const audit = auditRows(db).filter((r) => r.resource_type === 'tc_consult');
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, 'READ');
    assert.equal(audit[0].resource_id, caseId);
  } finally {
    await close();
  }
});

test('create, read back, update: versions advance; the response is the stored row', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const first = await api(baseUrl, 'PUT', url, {
      ...doc({
        findings: [{ text: SECRET_FINDING, teeth: [3, 102] }],
        financingChoices: [{ providerKey: 'carecredit', termMonths: 12 }],
        nextStep: 'Schedule the first visit',
        presenterNotes: SECRET_NOTES,
      }),
      baseVersion: 0,
    });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.consult.version, 1);
    assert.equal(first.body.consult.createdBy, 'tc@carein.ai');
    assert.deepEqual(first.body.consult.findings, [{ text: SECRET_FINDING, teeth: [3, 102] }]);

    const read = await api(baseUrl, 'GET', url);
    assert.equal(read.body.consult.version, 1);
    assert.equal(read.body.consult.presenterNotes, SECRET_NOTES);
    assert.deepEqual(read.body.consult.financingChoices, [{ providerKey: 'carecredit', termMonths: 12 }]);

    const second = await api(baseUrl, 'PUT', url, {
      ...doc({ sectionsOn: ['found', 'plan'], showPayInFull: false }),
      baseVersion: 1,
    });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.consult.version, 2);
    assert.deepEqual(second.body.consult.sectionsOn, ['found', 'plan']);
    assert.deepEqual(second.body.consult.findings, [], 'a save replaces the whole document');
    assert.equal(db.table('tc_consults').length, 1, 'one consult per case');

    const writes = auditRows(db).filter((r) => r.resource_type === 'tc_consult' && r.action !== 'READ');
    assert.deepEqual(
      writes.map((r) => r.action),
      ['CREATE', 'UPDATE']
    );
    for (const r of writes) {
      assert.equal(r.resource_id, caseId);
      assert.equal(r.office, 'roland');
    }
  } finally {
    await close();
  }
});

test('optimistic concurrency: a stale or invented baseVersion is 409 and writes nothing', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;

    const invented = await api(baseUrl, 'PUT', url, { ...doc(), baseVersion: 3 });
    assert.equal(invented.status, 409);
    assert.equal(invented.body.code, 'CONSULT_VERSION_CONFLICT');
    assert.equal(db.table('tc_consults').length, 0);

    assert.equal((await api(baseUrl, 'PUT', url, { ...doc({ nextStep: 'A' }), baseVersion: 0 })).status, 200);
    assert.equal((await api(baseUrl, 'PUT', url, { ...doc({ nextStep: 'B' }), baseVersion: 1 })).status, 200);

    // A second tab still holding version 1, and a second "first save".
    const stale = await api(baseUrl, 'PUT', url, { ...doc({ nextStep: 'C' }), baseVersion: 1 });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'CONSULT_VERSION_CONFLICT');
    const secondFirst = await api(baseUrl, 'PUT', url, { ...doc({ nextStep: 'D' }), baseVersion: 0 });
    assert.equal(secondFirst.status, 409);

    const read = await api(baseUrl, 'GET', url);
    assert.equal(read.body.consult.version, 2);
    assert.equal(read.body.consult.nextStep, 'B');
  } finally {
    await close();
  }
});

test('office isolation: another office\'s case is a 404 both ways; the body cannot name an office or case', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const get = await api(baseUrl, 'GET', `/api/tc/cases/${caseId}/consult?office=valley`);
    assert.equal(get.status, 404);
    const put = await api(baseUrl, 'PUT', `/api/tc/cases/${caseId}/consult?office=valley`, { ...doc(), baseVersion: 0 });
    assert.equal(put.status, 404);
    assert.equal(db.table('tc_consults').length, 0);

    for (const extra of [{ officeId: 'valley' }, { office: 'valley' }, { caseId }]) {
      const res = await api(baseUrl, 'PUT', `/api/tc/cases/${caseId}/consult?office=roland`, {
        ...doc(),
        baseVersion: 0,
        ...extra,
      });
      assert.equal(res.status, 400, `strict body refuses ${Object.keys(extra)[0]}`);
    }
    const noOffice = await api(baseUrl, 'GET', `/api/tc/cases/${caseId}/consult`);
    assert.equal(noOffice.status, 400);
    const badId = await api(baseUrl, 'GET', '/api/tc/cases/not-a-uuid/consult?office=roland');
    assert.equal(badId.status, 404);
  } finally {
    await close();
  }
});

test('the contract refuses a coming-soon section, a 5th financing option, duplicates and a non-tooth', async () => {
  const { baseUrl, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const five = [6, 12, 18, 24, 36].map((termMonths) => ({ providerKey: 'p', termMonths }));
    for (const bad of [
      doc({ sectionsOn: ['images'] }),
      doc({ sectionsOn: ['found', 'found'] }),
      doc({ financingChoices: five }),
      doc({ financingChoices: [{ providerKey: 'p', termMonths: 12 }, { providerKey: 'p', termMonths: 12 }] }),
      doc({ findings: [{ text: 'x', teeth: [33] }] }),
      doc({ findings: [{ text: '   ', teeth: [] }] }),
      doc({ presenterNotes: 'x'.repeat(2001) }),
    ]) {
      const res = await api(baseUrl, 'PUT', url, { ...bad, baseVersion: 0 });
      assert.equal(res.status, 400, JSON.stringify(bad));
      assert.equal(res.body.code, 'VALIDATION_FAILED');
    }
  } finally {
    await close();
  }
});

test('gallery picks: only this office\'s consented cases; refusals are named and write nothing', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const consented = await makeGallery(baseUrl, 'roland', true);
    const unconsented = await makeGallery(baseUrl, 'roland', false);
    const otherOffice = await makeGallery(baseUrl, 'valley', true);

    const a = await api(baseUrl, 'PUT', url, { ...doc({ galleryPicks: [unconsented] }), baseVersion: 0 });
    assert.equal(a.status, 400);
    assert.equal(a.body.code, 'GALLERY_PICK_NOT_CONSENTED');
    const b = await api(baseUrl, 'PUT', url, { ...doc({ galleryPicks: [otherOffice] }), baseVersion: 0 });
    assert.equal(b.status, 400);
    assert.equal(b.body.code, 'GALLERY_PICK_UNKNOWN');
    const c = await api(baseUrl, 'PUT', url, {
      ...doc({ galleryPicks: ['00000000-0000-4000-8000-00000000abcd'] }),
      baseVersion: 0,
    });
    assert.equal(c.body.code, 'GALLERY_PICK_UNKNOWN');
    assert.equal(db.table('tc_consults').length, 0);

    const ok = await api(baseUrl, 'PUT', url, { ...doc({ galleryPicks: [consented] }), baseVersion: 0 });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual(ok.body.consult.galleryPicks, [consented]);

    // The mark comes off: the next read no longer offers the pick.
    const unmark = await api(baseUrl, 'DELETE', `/api/tc/gallery/${consented}/consent?office=roland`);
    assert.equal(unmark.status, 200);
    const read = await api(baseUrl, 'GET', url);
    assert.deepEqual(read.body.consult.galleryPicks, []);
  } finally {
    await close();
  }
});

test('consent mark: records who and when, idempotent, office-scoped, audited by id; a create cannot pre-mark', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const premarked = await api(baseUrl, 'POST', '/api/tc/gallery?office=roland', { ...GALLERY, consentOnFile: true });
    assert.equal(premarked.status, 400, 'consentOnFile is not a create field');

    const id = await makeGallery(baseUrl, 'roland', false);
    const fresh = await api(baseUrl, 'GET', `/api/tc/gallery/${id}?office=roland`);
    assert.equal(fresh.body.galleryCase.consentOnFile, false);
    assert.equal(fresh.body.galleryCase.consentBy, null);

    const cross = await api(baseUrl, 'PUT', `/api/tc/gallery/${id}/consent?office=valley`);
    assert.equal(cross.status, 404);

    const marked = await api(baseUrl, 'PUT', `/api/tc/gallery/${id}/consent?office=roland`);
    assert.equal(marked.status, 200);
    const g = marked.body.galleryCase;
    assert.equal(g.consentOnFile, true);
    assert.equal(g.consentBy, 'tc@carein.ai');
    assert.ok(g.consentAt && !Number.isNaN(Date.parse(g.consentAt)));

    const again = await api(baseUrl, 'PUT', `/api/tc/gallery/${id}/consent?office=roland`);
    assert.equal(again.body.galleryCase.consentAt, g.consentAt, 'the first who/when stands');

    const removed = await api(baseUrl, 'DELETE', `/api/tc/gallery/${id}/consent?office=roland`);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.galleryCase.consentOnFile, false);
    assert.equal(removed.body.galleryCase.consentBy, null);
    assert.equal(removed.body.galleryCase.consentAt, null);

    const rows = auditRows(db).filter((r) => r.resource_type === 'tc_gallery_consent');
    assert.deepEqual(
      rows.map((r) => r.action),
      ['UPDATE', 'UPDATE', 'DELETE']
    );
    for (const r of rows) {
      assert.equal(r.resource_id, id);
      assert.equal(r.office, 'roland');
    }
  } finally {
    await close();
  }
});

test('audit rows carry no free text: no finding, next step, note or gallery title in any column', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const pick = await makeGallery(baseUrl, 'roland', true);
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    await api(baseUrl, 'PUT', url, {
      ...doc({
        findings: [{ text: SECRET_FINDING, teeth: [] }],
        galleryPicks: [pick],
        nextStep: 'Next-step wording that is private',
        presenterNotes: SECRET_NOTES,
      }),
      baseVersion: 0,
    });
    await api(baseUrl, 'GET', url);
    const dump = JSON.stringify(auditRows(db));
    for (const secret of [SECRET_FINDING, SECRET_NOTES, 'Next-step wording', GALLERY.title, GALLERY.description]) {
      assert.ok(!dump.includes(secret), `audit_log must not carry: ${secret}`);
    }
    for (const r of auditRows(db).filter((x) => /^tc_(consult|gallery_consent)$/.test(x.resource_type))) {
      assert.equal(r.prior_state ?? null, null);
    }
  } finally {
    await close();
  }
});

test('a deleted case leaves no readable consult', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    assert.equal((await api(baseUrl, 'PUT', url, { ...doc(), baseVersion: 0 })).status, 200);
    const del = await api(baseUrl, 'DELETE', `/api/tc/cases/${caseId}?office=roland`);
    assert.equal(del.status, 200, JSON.stringify(del.body));
    // The row itself goes with the FK's ON DELETE CASCADE (real Postgres; this
    // in-memory store has no FKs). The route refuses on the missing case first.
    const read = await api(baseUrl, 'GET', url);
    assert.equal(read.status, 404);
    const write = await api(baseUrl, 'PUT', url, { ...doc(), baseVersion: 1 });
    assert.equal(write.status, 404);
    assert.ok(db.table('tc_cases').every((r) => r.case_id !== caseId));
  } finally {
    await close();
  }
});

test('role gating: a hygienist cannot read or save a consult', async () => {
  const { baseUrl, close } = await bootTcApp({ role: 'hygiene' });
  try {
    const id = '00000000-0000-4000-8000-000000000001';
    const get = await api(baseUrl, 'GET', `/api/tc/cases/${id}/consult?office=roland`);
    assert.equal(get.status, 403);
    const consent = await api(baseUrl, 'PUT', `/api/tc/gallery/${id}/consent?office=roland`);
    assert.equal(consent.status, 403);
  } finally {
    await close();
  }
});

test('review N1: the save reads the picked gallery rows FOR SHARE; a read does not lock', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const pick = await makeGallery(baseUrl, 'roland', true);
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const before = db.log.length;
    assert.equal((await api(baseUrl, 'PUT', url, { ...doc({ galleryPicks: [pick] }), baseVersion: 0 })).status, 200);
    const saveSql = db.log.slice(before).map((l) => l.sql);
    assert.ok(
      saveSql.includes('SELECT gallery_id, consent_on_file FROM tc_gallery_cases WHERE office_id = $1 AND gallery_id = ANY($2) FOR SHARE'),
      'the gallery check inside the save transaction locks the rows it validates'
    );
    const mid = db.log.length;
    await api(baseUrl, 'GET', url);
    assert.ok(db.log.slice(mid).every((l) => !/FOR SHARE/.test(l.sql)), 'a read takes no lock');
  } finally {
    await close();
  }
});

test('review N2: a mark never overwrites an existing one — the UPDATE only touches an unmarked row', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const id = await makeGallery(baseUrl, 'roland', false);
    const row = db.table('tc_gallery_cases').find((r) => r.gallery_id === id);
    // Marked earlier by someone else (as a racing first mark would have left it).
    Object.assign(row, { consent_on_file: true, consent_by: 'other@carein.ai', consent_at: new Date('2026-11-30T10:00:00Z') });

    const before = db.log.length;
    const res = await api(baseUrl, 'PUT', `/api/tc/gallery/${id}/consent?office=roland`);
    assert.equal(res.status, 200);
    assert.equal(res.body.galleryCase.consentBy, 'other@carein.ai', 'the existing who stands');
    assert.equal(res.body.galleryCase.consentAt, '2026-11-30T10:00:00.000Z', 'the existing when stands');
    const upd = db.log.slice(before).find((l) => /^UPDATE tc_gallery_cases SET consent_on_file/.test(l.sql));
    assert.ok(upd, 'the mark goes through the guarded UPDATE');
    assert.match(upd.sql, /WHERE office_id = \$1 AND gallery_id = \$2 AND consent_on_file = \$5$/);
    assert.equal(upd.params[4], false);
  } finally {
    await close();
  }
});

test('PM ruling: a smile-simulation gallery row is flagged, may be marked, and can never be picked', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const caseId = await makeCase(baseUrl, 'roland');
    const saved = await api(baseUrl, 'POST', '/api/tc/smile-sim?office=roland', {
      caseId,
      treatmentType: 'Veneers',
      originalBlobKey: 'tc/sim/cb1-original.jpg',
      resultBlobKey: 'tc/sim/cb1-result.png',
      saveToGallery: true,
    });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const simGallery = saved.body.simulation.galleryId;
    const real = await makeGallery(baseUrl, 'roland', true);

    const list = await api(baseUrl, 'GET', '/api/tc/gallery?office=roland');
    const byId = Object.fromEntries(list.body.gallery.map((g) => [g.galleryId, g]));
    assert.equal(byId[simGallery].fromSimulation, true);
    assert.equal(byId[real].fromSimulation, false);
    assert.equal((await api(baseUrl, 'GET', `/api/tc/gallery/${simGallery}?office=roland`)).body.galleryCase.fromSimulation, true);

    const marked = await api(baseUrl, 'PUT', `/api/tc/gallery/${simGallery}/consent?office=roland`);
    assert.equal(marked.status, 200, 'the consent mark may still be set (harmless)');
    assert.equal(marked.body.galleryCase.consentOnFile, true);

    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const refused = await api(baseUrl, 'PUT', url, { ...doc({ galleryPicks: [real, simGallery] }), baseVersion: 0 });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.code, contract.TC_CONSULT_ERROR.GALLERY_PICK_SIMULATED);
    assert.equal(refused.body.code, 'GALLERY_PICK_SIMULATED');
    assert.equal(db.table('tc_consults').length, 0);

    // A simulation already stored as a pick (written before the ruling) is dropped on read.
    assert.equal((await api(baseUrl, 'PUT', url, { ...doc({ galleryPicks: [real] }), baseVersion: 0 })).status, 200);
    db.table('tc_consults')[0].gallery_picks = [real, simGallery];
    assert.deepEqual((await api(baseUrl, 'GET', url)).body.consult.galleryPicks, [real]);

    // A create cannot claim to be (or not be) a simulation.
    const claim = await api(baseUrl, 'POST', '/api/tc/gallery?office=roland', { ...GALLERY, fromSimulation: false });
    assert.equal(claim.status, 400);
  } finally {
    await close();
  }
});

test('the error codes the routes send are exactly the contract list', () => {
  assert.deepEqual(Object.keys(contract.TC_CONSULT_ERROR), [...contract.TC_CONSULT_ERROR_CODES]);
  for (const [k, v] of Object.entries(contract.TC_CONSULT_ERROR)) assert.equal(k, v);
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, 'consults.js'), 'utf8');
  for (const code of contract.TC_CONSULT_ERROR_CODES) {
    assert.ok(!src.includes(`'${code}'`), `consults.js spells ${code} by hand`);
  }
});
