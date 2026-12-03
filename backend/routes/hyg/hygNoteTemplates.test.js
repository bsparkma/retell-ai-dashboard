'use strict';

/**
 * TE-1 — hygiene note templates as versioned data per office.
 *
 * What this file pins:
 *   1. BYTE-IDENTICAL with no saved rows: renderVisitNote and the composer,
 *      given the shipped template explicitly (or the shipped effective answer),
 *      produce develop's golden hashes for every visit type, every office-line
 *      placement and Additional notes absent / empty / filled.
 *   2. A saved template renders its own wording, order and blanks; the form
 *      helpers list exactly its controls and free fields; office lines still
 *      land per placement and Additional notes still prints last.
 *   3. templateProblems names every way a template can break a smart block.
 *   4. The routes: versions for save / restore / reset / copy, the permission
 *      matrix (no grant 403, grant ok, admin ok, disabled 403), bodies .strict()
 *      (an office in the body is refused), retired or unknown visit type 400,
 *      audit rows that never carry the wording, ZERO Open Dental.
 *   5. FAIL CLOSED: a corrupt stored row refuses staging by name, no fallback.
 *   6. PREVIEW_CHANGED when the template changes between preview and send.
 *   7. The race guard in the store (the real-Postgres race is proven by
 *      scripts/hyg-note-templates-verify-queries.js).
 *   8. The grant: only an admin can set it (both doors are admin-gated), an
 *      admin is always on, a disabled account cannot be granted, audit slugs.
 *
 * Synthetic data only: roland test patient 12827, valley test patient 7115.
 * Synthetic staff: "Avery Example".
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const composer = require('../../services/hyg/stagedWriteComposer');
const store = require('../../services/hyg/noteTemplateStore');
const editors = require('../../services/hyg/noteTemplateEditors');
const userTemplateEdit = require('../../services/userTemplateEdit');
const registry = require('../../platform/registry');
const migration = require('../../migrations-tenant/1796700000000_hyg_note_templates');
const cases = require('./additionalNotes.cases');
const golden = require('./additionalNotes.golden.json');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');

const { useSyntheticStaff } = require('../../config/hygStaff.fixture');
useSyntheticStaff();

const DATE = '2026-09-08';
const VT = 'adult_prophy_recall';
const BASE = '/api/hyg/note-templates';
const HYGIENIST = { email: 'avery.example@carein.ai', name: 'Avery Example', tenantId: 'x' };
/** Wording nothing else in a note could contain, so "absent" means absent. */
const MARK = 'TPLMARK7 recall visit wording';

function od(patNum = 12827) {
  return new FakeOd({
    '/appointments': [apptRow({ AptNum: 900001, PatNum: patNum, AptDateTime: DATE + ' 08:00:00' })],
    '/operatories': [operatoryRow()],
    '/appointmenttypes': [{ AppointmentTypeNum: 3, AppointmentTypeName: 'Prophy Adult' }],
    '/providers': [{ ProvNum: 7, Abbr: 'HYG1' }],
    ['/patients/' + patNum]: patientRow({ PatNum: patNum }),
    '/procedurelogs': [{ ProcNum: 5001 }, { ProcNum: 5002 }],
    '/procedurelogs/GroupNotes': [],
    '/definitions': [{ DefNum: 473, ItemName: 'Routers' }],
  });
}

const Q = (office) => `?office=${office}&date=${DATE}`;
const shipped = (vt) => contract.NOTE_TEMPLATES[vt].lines;

/**
 * The shipped recall template, edited the way an office would: its own opening
 * sentence, an extra fixed sentence, the RTC field moved above the controls, a
 * control dropped (mallampati) and a control relabelled.
 */
function customRecall() {
  const lines = shipped(VT).map((l) => ({ ...l }));
  lines[0] = { ...lines[0], text: MARK + '.' };
  const out = [];
  for (const l of lines) {
    if (l.t === 'control' && l.id === 'mallampati') continue;
    if (l.t === 'free' && l.field === 'rtc') continue;
    if (l.t === 'control' && l.id === 'plaque') {
      out.push({ t: 'free', field: 'rtc', label: 'Return' });
      out.push({ t: 'blank' });
      out.push({ t: 'control', id: 'plaque', label: 'Plaque level' });
      continue;
    }
    out.push(l);
  }
  out.splice(1, 0, { t: 'text', text: 'Reviewed home care with the patient.' });
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Byte-identical with no saved rows
// ─────────────────────────────────────────────────────────────────────────────

const ADDITIONAL = [
  ['absent', undefined],
  ['empty', ''],
  ['filled', 'Synthetic follow-up wording for the matrix.'],
];

test('no saved template: the shipped lines passed explicitly render develop golden bytes, every case and placement', () => {
  const all = cases.renderCases(contract);
  assert.equal(all.length, golden.renderCount);
  for (const vt of contract.VISIT_TYPES) assert.ok(all.some((c) => c.input.visitType === vt), vt);
  for (const c of all) {
    // Absent Additional notes: the golden itself.
    const explicit = { ...c.input, template: shipped(c.input.visitType) };
    assert.equal(cases.hash(contract.renderVisitNote(explicit)), golden.render[c.key], c.key);
    // Empty and filled: identical with and without the template input.
    for (const [label, value] of ADDITIONAL) {
      const base = value === undefined ? c.input : { ...c.input, additionalNotes: value };
      assert.deepEqual(
        contract.renderVisitNote({ ...base, template: shipped(c.input.visitType) }),
        contract.renderVisitNote(base),
        `${label}: ${c.key}`
      );
    }
  }
});

test('no saved template: the composer, given the shipped effective answer, composes develop golden bytes and stages no ref', () => {
  const all = cases.composeCases(contract);
  assert.equal(all.length, golden.composeCount);
  for (const c of all) {
    const vt = c.visit.slip && c.visit.slip.visitType;
    const noteTemplate = contract.VISIT_TYPES.includes(vt)
      ? { ok: true, visitType: vt, source: 'shipped', version: null, isDraft: contract.DRAFT_VISIT_TYPES.has(vt), lines: shipped(vt) }
      : null;
    const out = composer.compose('note', { ...c.ctx, visit: c.visit, noteTemplate });
    assert.equal(cases.hash({ preview: out.preview, text: out.payload.text }), golden.compose[c.key], c.key);
    assert.equal('noteTemplateRef' in out.payload, false, c.key + ' stages no template ref');
  }
});

test('the helpers with the shipped template passed explicitly answer what they answer without it', () => {
  for (const vt of contract.VISIT_TYPES) {
    const t = shipped(vt);
    assert.deepEqual(contract.controlsFor(vt, t), contract.controlsFor(vt), vt);
    assert.deepEqual(contract.freeFieldsFor(vt, t), contract.freeFieldsFor(vt), vt);
    assert.equal(contract.hasPerioChartLine(vt, t), contract.hasPerioChartLine(vt), vt);
    assert.equal(contract.noteLinePlacementFallsBack(vt, t), contract.noteLinePlacementFallsBack(vt), vt);
    for (const id of contract.controlsFor(vt)) assert.equal(contract.controlLabel(vt, id, t), contract.controlLabel(vt, id), vt + ' ' + id);
  }
  // A helper handed to Array#filter receives an index as its second argument:
  // that must still read as "no template".
  assert.deepEqual(
    contract.VISIT_TYPES.filter(contract.noteLinePlacementFallsBack),
    contract.VISIT_TYPES.filter((t) => contract.noteLinePlacementFallsBack(t))
  );
});

test('every shipped template passes the schema and templateProblems', () => {
  for (const vt of contract.VISIT_TYPES) {
    assert.equal(contract.NoteTemplateLinesSchema.safeParse(shipped(vt)).success, true, vt);
    assert.deepEqual(contract.templateProblems(vt, shipped(vt)), [], vt);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. A saved template renders its own wording
// ─────────────────────────────────────────────────────────────────────────────

function recallInput(extra = {}) {
  return {
    visitType: VT,
    fields: {
      ste: { grades: ['WNL'], detail: '' },
      hte: { grades: ['WNL'], detail: '' },
      drs: { grades: [], detail: 'Synthetic' },
    },
    chiefComplaint: 'None reported',
    findings: '',
    rtc: '6 months',
    doneToday: ['prophy', 'fluoride'],
    xrayTypes: [],
    productsDispensed: [],
    recallMonths: 6,
    perioChartUpdated: null,
    ...extra,
  };
}

test('a saved template renders its own wording, order and blanks; the helpers list exactly its controls and fields', () => {
  const t = customRecall();
  assert.deepEqual(contract.templateProblems(VT, t), []);
  const note = contract.renderVisitNote(recallInput({ template: t }));
  const text = note.join('\n');
  assert.ok(note[0].startsWith('S:  ' + MARK + '.  Chief complaint: '), note[0]);
  assert.equal(note[1], 'Reviewed home care with the patient.');
  assert.ok(!text.includes('Patient presents for recall appointment.'), 'the shipped sentence is gone');
  assert.ok(!/Mallampati/i.test(text), 'the dropped control is not printed');
  const rtcAt = note.findIndex((l) => l.startsWith('Return'));
  const plaqueAt = note.findIndex((l) => l.startsWith('Plaque level'));
  assert.ok(rtcAt >= 0 && plaqueAt > rtcAt, 'RTC now prints above the controls: ' + text);
  assert.equal(note[rtcAt + 1], '', 'the template blank is kept');

  assert.ok(!contract.controlsFor(VT, t).includes('mallampati'));
  assert.deepEqual(contract.controlsFor(VT, t).filter((id) => id === 'plaque'), ['plaque']);
  assert.equal(contract.controlLabel(VT, 'plaque', t), 'Plaque level');
  assert.deepEqual(contract.freeFieldsFor(VT, t), contract.freeFieldsFor(VT));
});

test('office lines still land per placement on a saved template, and Additional notes still prints last', () => {
  const t = customRecall();
  const lines = [{ trigger: 'fluoride', text: 'Synthetic fluoride office line.' }];
  for (const placement of contract.HYG_NOTE_LINE_PLACEMENTS) {
    const officeNoteLines = [{ ...lines[0], placement }];
    const withTpl = contract.renderVisitNote(recallInput({ template: t, officeNoteLines, additionalNotes: 'Last words here.' }));
    const joined = withTpl.join('\n');
    assert.ok(joined.includes('Synthetic fluoride office line.'), placement + ': ' + joined);
    assert.equal(withTpl[withTpl.length - 1], 'Last words here.', placement + ': Additional notes prints last');
    // The office line sits where it sits on the shipped template, relative to the assessment.
    const shippedNote = contract.renderVisitNote(recallInput({ officeNoteLines }));
    const rel = (note) => {
      const a = note.findIndex((l) => /exam/i.test(l));
      const o = note.findIndex((l) => l.includes('Synthetic fluoride office line.'));
      return o - a;
    };
    if (placement !== 'above_plan') assert.equal(rel(withTpl), rel(shippedNote), placement);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. templateProblems
// ─────────────────────────────────────────────────────────────────────────────

test('templateProblems names every broken smart block, control and field', () => {
  const base = shipped(VT);
  const codes = (lines) => contract.templateProblems(VT, lines).map((p) => p.code);

  assert.deepEqual(codes(base.filter((l) => l.t !== 'plan')), ['SMART_BLOCK_MISSING']);
  assert.deepEqual(codes([...base, { t: 'plan' }]), ['SMART_BLOCK_DUPLICATED']);
  assert.deepEqual(codes([...base, { t: 'perioChart' }]), ['SMART_BLOCK_ADDED']);
  assert.deepEqual(
    codes(base.map((l) => (l.t === 'assessment' ? { ...l, exam: 'comprehensive' } : l))),
    ['SMART_BLOCK_LOGIC_CHANGED']
  );
  assert.deepEqual(codes(base.map((l) => (l.t === 'objective' ? { ...l, same: false } : l))), ['SMART_BLOCK_LOGIC_CHANGED']);
  // `ste` belongs to the assessment block: reserved, and so also a second `ste`.
  assert.deepEqual(codes([...base, { t: 'control', id: 'ste' }]), ['CONTROL_RESERVED', 'CONTROL_DUPLICATED']);
  assert.deepEqual(codes([...base, { t: 'control', id: 'plaque' }]), ['CONTROL_DUPLICATED']);
  assert.deepEqual(codes([...base, { t: 'free', field: 'rtc', label: 'Again' }]), ['FREE_FIELD_DUPLICATED']);
  for (const p of contract.templateProblems(VT, base.filter((l) => l.t !== 'plan'))) {
    assert.equal(typeof p.message, 'string');
    assert.ok(p.message.length > 0);
  }
});

test('the schema: .strict(), 80 lines, 500 characters, plain one-line ASCII', () => {
  const ok = (lines) => contract.NoteTemplateLinesSchema.safeParse(lines).success;
  assert.equal(ok([{ t: 'text', text: 'x', extra: 1 }]), false, 'strict line');
  assert.equal(ok([{ t: 'nonsense' }]), false);
  assert.equal(ok([]), false, 'at least one line');
  assert.equal(ok(Array.from({ length: 80 }, () => ({ t: 'blank' }))), true);
  assert.equal(ok(Array.from({ length: 81 }, () => ({ t: 'blank' }))), false);
  assert.equal(ok([{ t: 'text', text: 'x'.repeat(500) }]), true);
  assert.equal(ok([{ t: 'text', text: 'x'.repeat(501) }]), false);
  assert.equal(ok([{ t: 'text', text: 'two\nlines' }]), false);
  assert.equal(ok([{ t: 'text', text: 'degree 5°' }]), false);
  assert.equal(ok([{ t: 'text', text: '   ' }]), false);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. The routes
// ─────────────────────────────────────────────────────────────────────────────

const templatesOf = (body) => Object.fromEntries(body.templates.map((t) => [t.visitType, t]));

test('the migration CHECK literals are exactly the live visit types', () => {
  const literals = [...migration.CHECKS.hyg_note_templates_visit_type_check.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(literals, contract.VISIT_TYPES.filter((t) => !contract.RETIRED_VISIT_TYPES.has(t)));
  assert.deepEqual([...migration.EDITABLE_VISIT_TYPES], literals);
});

test('GET with nothing saved: every visit type shipped, version null, draft flags as shipped, canEdit false for a hygienist', async () => {
  const app = await bootHygApp({ user: HYGIENIST });
  try {
    const res = await api(app.baseUrl, 'GET', BASE + '?office=roland');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(contract.NoteTemplatesResponseSchema.safeParse(res.body).success);
    assert.equal(res.body.canEdit, false);
    assert.deepEqual(res.body.templates.map((t) => t.visitType), [...contract.VISIT_TYPES]);
    for (const t of res.body.templates) {
      assert.equal(t.ok, true);
      assert.equal(t.source, 'shipped');
      assert.equal(t.version, null);
      assert.equal(t.isDraft, contract.DRAFT_VISIT_TYPES.has(t.visitType));
      assert.deepEqual(t.lines, shipped(t.visitType));
    }
  } finally {
    await app.close();
  }
});

test('admin: save, restore, reset and copy each make a NEW version; versions carry no wording; audit carries no wording; zero Open Dental', async () => {
  const client = od();
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db, od: client, hygOffices: ['roland', 'valley'] });
  try {
    const saved = await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.version, 1);
    assert.equal(saved.body.template.source, 'office');
    assert.equal(saved.body.template.isDraft, false);

    const second = shipped(VT).map((l) => (l.t === 'subjective' ? { ...l, text: 'Second synthetic wording.' } : l));
    const v2 = await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: second } });
    assert.equal(v2.body.version, 2);

    const restored = await api(app.baseUrl, 'POST', `${BASE}/${VT}/restore?office=roland`, { body: { version: 1 } });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    assert.equal(restored.body.version, 3);
    assert.equal(restored.body.template.lines[0].text, MARK + '.');

    const copied = await api(app.baseUrl, 'POST', `${BASE}/${VT}/copy?office=roland`, { body: { targetOffice: 'valley' } });
    assert.equal(copied.status, 200, JSON.stringify(copied.body));
    assert.equal(copied.body.version, 1, "valley's first version");
    assert.equal(copied.body.template.lines[0].text, MARK + '.');

    const reset = await api(app.baseUrl, 'POST', `${BASE}/${VT}/reset?office=roland`, { body: {} });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal(reset.body.version, 4);
    assert.equal(reset.body.template.source, 'shipped');
    assert.deepEqual(reset.body.template.lines, shipped(VT));

    // Valley is untouched by roland's reset.
    const valley = templatesOf((await api(app.baseUrl, 'GET', BASE + '?office=valley')).body);
    assert.equal(valley[VT].source, 'office');
    assert.equal(valley[VT].version, 1);

    const versions = await api(app.baseUrl, 'GET', `${BASE}/${VT}/versions?office=roland`);
    assert.equal(versions.status, 200);
    assert.deepEqual(
      versions.body.versions.map((v) => [v.version, v.action, v.restoredFromVersion, v.copiedFromOffice, v.createdBy]),
      // bootHygApp's default signed-in user, here holding the admin role.
      [
        [4, 'reset', null, null, 'hygienist@carein.ai'],
        [3, 'restore', 1, null, 'hygienist@carein.ai'],
        [2, 'save', null, null, 'hygienist@carein.ai'],
        [1, 'save', null, null, 'hygienist@carein.ai'],
      ]
    );
    for (const v of versions.body.versions) assert.ok(contract.NoteTemplateVersionSchema.safeParse(v).success);
    assert.ok(!JSON.stringify(versions.body).includes('TPLMARK7'), 'versions carry no wording');
    const valleyVersions = await api(app.baseUrl, 'GET', `${BASE}/${VT}/versions?office=valley`);
    assert.deepEqual(valleyVersions.body.versions.map((v) => [v.action, v.copiedFromOffice]), [['copy', 'roland']]);

    const rows = db.audit.filter((r) => r.resource_type === 'hyg_note_template');
    assert.deepEqual(
      rows.map((r) => [r.action, r.resource_id, r.office, r.origin_office, r.prior_state, r.result]),
      [
        ['CREATE', `roland:${VT}:v1`, 'roland', null, 'shipped:save', 'SUCCESS'],
        ['CREATE', `roland:${VT}:v2`, 'roland', null, 'v1:save', 'SUCCESS'],
        ['CREATE', `roland:${VT}:v3`, 'roland', null, 'v2:restore_v1', 'SUCCESS'],
        ['CREATE', `valley:${VT}:v1`, 'valley', 'roland', 'shipped:copy', 'SUCCESS'],
        ['CREATE', `roland:${VT}:v4`, 'roland', null, 'v3:reset', 'SUCCESS'],
      ]
    );
    for (const r of rows) {
      const s = JSON.stringify(r);
      assert.ok(!s.includes('TPLMARK7') && !s.includes('Second synthetic') && !s.includes('home care'), 'no wording in the trail');
    }

    assert.deepEqual(client.calls, [], 'no Open Dental read');
    assert.deepEqual(client.writes, [], 'no Open Dental write');
  } finally {
    await app.close();
  }
});

test('the rows are append-only: every write is an INSERT, nothing is updated in place', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db });
  try {
    await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } });
    const firstLines = JSON.stringify(db.hyg_note_templates[0].lines);
    await api(app.baseUrl, 'POST', `${BASE}/${VT}/reset?office=roland`, { body: {} });
    assert.equal(db.hyg_note_templates.length, 2);
    assert.equal(JSON.stringify(db.hyg_note_templates[0].lines), firstLines, 'version 1 is unchanged');
    assert.equal(db.hyg_note_templates[1].lines, null, 'a reset stores NULL lines');
    for (const sql of db.statements) assert.ok(!/UPDATE\s+hyg_note_templates|DELETE\s+FROM\s+hyg_note_templates/i.test(sql), sql);
  } finally {
    await app.close();
  }
});

test('permissions: a hygienist without the grant is refused every write; with it, allowed', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ user: HYGIENIST, db, hygOffices: ['roland', 'valley'] });
  const writes = [
    [`${BASE}/${VT}`, { lines: customRecall() }],
    [`${BASE}/${VT}/restore`, { version: 1 }],
    [`${BASE}/${VT}/reset`, {}],
    [`${BASE}/${VT}/copy`, { targetOffice: 'valley' }],
  ];
  try {
    for (const [p, body] of writes) {
      const res = await api(app.baseUrl, 'POST', p + '?office=roland', { body });
      assert.equal(res.status, 403, p + ' ' + JSON.stringify(res.body));
      assert.equal(res.body.code, 'FORBIDDEN');
      assert.equal(res.body.action, 'hyg.template_edit');
    }
    // A REVOKED grant is the same as none.
    db.hyg_note_template_editors.push({ email: HYGIENIST.email, granted: false, updated_at: new Date(), updated_by: 'admin@carein.ai' });
    assert.equal((await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } })).status, 403);
    assert.equal(db.hyg_note_templates.length, 0, 'nothing stored');
    assert.equal(db.audit.filter((r) => r.resource_type === 'hyg_note_template').length, 0);

    db.hyg_note_template_editors[0].granted = true;
    const list = await api(app.baseUrl, 'GET', BASE + '?office=roland');
    assert.equal(list.body.canEdit, true);
    const saved = await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    // Restore, copy (while roland still has its own wording), then reset.
    for (const [p, body] of [writes[1], writes[3], writes[2]]) {
      const res = await api(app.baseUrl, 'POST', p + '?office=roland', { body });
      assert.equal(res.status, 200, p + ' ' + JSON.stringify(res.body));
    }
  } finally {
    await app.close();
  }
});

test('permissions: a DISABLED account holding a grant is refused; an admin and a super admin are allowed without one', async () => {
  const db = new FakeHygDb();
  db.hyg_note_template_editors.push({ email: HYGIENIST.email, granted: true, updated_at: new Date(), updated_by: 'admin@carein.ai' });
  const disabled = await bootHygApp({ user: HYGIENIST, status: 'disabled', db });
  try {
    const res = await api(disabled.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } });
    assert.equal(res.status, 403, JSON.stringify(res.body));
    assert.equal(db.hyg_note_templates.length, 0);
  } finally {
    await disabled.close();
  }
  // And the predicate itself ignores the grant when the role is gone.
  assert.equal(await editors.canEditTemplates({ userRole: null, user: HYGIENIST }, db), false);
  assert.equal(await editors.canEditTemplates({ userRole: 'doctor', user: HYGIENIST }, db), false, 'a role without hyg.write');

  for (const opts of [{ role: 'admin' }, { role: 'hygiene', superAdmin: true }]) {
    const app = await bootHygApp({ ...opts, db: new FakeHygDb() });
    try {
      const res = await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } });
      assert.equal(res.status, 200, JSON.stringify([opts, res.body]));
    } finally {
      await app.close();
    }
  }
});

test('refusals are named and store nothing: an office or user in the body, bad visit types, bad wording, bad shape', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db, hygOffices: ['roland', 'valley'] });
  try {
    const curly = shipped(VT).map((l) => (l.t === 'subjective' ? { ...l, text: '“Curly” wording.' } : l));
    const cases2 = [
      [`${BASE}/${VT}`, { lines: customRecall(), office: 'valley' }, 400, 'INVALID_BODY'],
      [`${BASE}/${VT}`, { lines: customRecall(), createdBy: 'someone@else' }, 400, 'INVALID_BODY'],
      [`${BASE}/${VT}/reset`, { office: 'valley' }, 400, 'INVALID_BODY'],
      [`${BASE}/${VT}/restore`, { version: 1, office: 'valley' }, 400, 'INVALID_BODY'],
      [`${BASE}/${VT}/copy`, { targetOffice: 'valley', office: 'roland' }, 400, 'INVALID_BODY'],
      [`${BASE}/${VT}/copy`, { targetOffice: 'roland' }, 400, 'COPY_SAME_OFFICE'],
      [`${BASE}/${VT}/copy`, { targetOffice: 'elsewhere' }, 400, 'INVALID_TARGET_OFFICE'],
      [`${BASE}/srp_quad_1`, { lines: shipped('srp_quad_1') }, 400, 'INVALID_VISIT_TYPE'],
      [`${BASE}/srp_quad_1/reset`, {}, 400, 'INVALID_VISIT_TYPE'],
      [`${BASE}/not_a_type`, { lines: customRecall() }, 400, 'INVALID_VISIT_TYPE'],
      // Curly quotes never reach the Open Dental sanitizer check: the schema's
      // plain-ASCII rule names the line first.
      [`${BASE}/${VT}`, { lines: curly }, 400, 'INVALID_BODY'],
      [`${BASE}/${VT}`, { lines: shipped(VT).filter((l) => l.t !== 'plan') }, 400, 'NOTE_TEMPLATE_INVALID'],
      [`${BASE}/${VT}`, { lines: [{ t: 'text', text: 'x', extra: true }] }, 400, 'INVALID_BODY'],
      [`${BASE}/${VT}/restore`, { version: 9 }, 404, 'VERSION_NOT_FOUND'],
      [`${BASE}/${VT}/copy`, { targetOffice: 'valley' }, 409, 'NOTHING_TO_COPY'],
    ];
    for (const [p, body, status, code] of cases2) {
      const res = await api(app.baseUrl, 'POST', p + '?office=roland', { body });
      assert.equal(res.status, status, JSON.stringify([p, body, res.body]));
      assert.equal(res.body.code, code, JSON.stringify([p, body, res.body]));
    }
    // The versions read refuses a retired type too.
    assert.equal((await api(app.baseUrl, 'GET', `${BASE}/srp_quad_2/versions?office=roland`)).status, 400);
    assert.equal(db.hyg_note_templates.length, 0);
    assert.equal(db.audit.filter((r) => r.resource_type === 'hyg_note_template').length, 0);

    // A reset version cannot be restored: Reset is the way back to shipped.
    await api(app.baseUrl, 'POST', `${BASE}/${VT}/reset?office=roland`, { body: {} });
    const r = await api(app.baseUrl, 'POST', `${BASE}/${VT}/restore?office=roland`, { body: { version: 1 } });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'VERSION_IS_RESET');
  } finally {
    await app.close();
  }
});

test('a failed audit after the insert answers SAVED_AUDIT_FAILED, and the version IS saved', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db });
  try {
    db.failAudit = true;
    const res = await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } });
    assert.equal(res.status, 500, JSON.stringify(res.body));
    assert.equal(res.body.code, 'SAVED_AUDIT_FAILED');
    assert.equal(db.hyg_note_templates.length, 1, 'saved, and says so');
  } finally {
    await app.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5 + 6. The note: fail closed, and PREVIEW_CHANGED
// ─────────────────────────────────────────────────────────────────────────────

async function openWithSlip(app, office) {
  const open = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/open' + Q(office));
  assert.equal(open.status, 200, JSON.stringify(open.body));
  const slip = { ...open.body.visit.slip, visitType: VT, visitTypeSource: 'manual', doneToday: ['prophy'] };
  const saved = await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q(office), { body: { slip } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  return saved.body.visit;
}

const stageNote = (app, office) =>
  api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q(office), { body: { kind: 'note' } });

test("a saved template composes the VISIT's office note; the other office's note is unchanged", async () => {
  const db = new FakeHygDb();
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    assert.equal((await api(admin.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } })).status, 200);
  } finally {
    await admin.close();
  }
  const app = await bootHygApp({ db, hygOffices: ['roland', 'valley'], od: od(12827), odByOffice: { valley: od(7115) } });
  try {
    await openWithSlip(app, 'roland');
    const roland = await stageNote(app, 'roland');
    assert.equal(roland.status, 201, JSON.stringify(roland.body));
    const rolandNote = roland.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.ok(rolandNote.preview[0].startsWith('S:  ' + MARK), rolandNote.preview[0]);
    const stored = db.hyg_staged_write.find((w) => w.kind === 'note' && w.office === 'roland');
    assert.equal(stored.payload.noteTemplateRef, `${VT}:v1`);
    assert.equal(stored.payload.text, rolandNote.preview.join('\n'), 'preview == staged bytes');

    await openWithSlip(app, 'valley');
    const valley = await stageNote(app, 'valley');
    assert.equal(valley.status, 201, JSON.stringify(valley.body));
    const valleyNote = valley.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.ok(!valleyNote.preview.join('\n').includes('TPLMARK7'), "roland's template never reaches valley");
    const vStored = db.hyg_staged_write.find((w) => w.kind === 'note' && w.office === 'valley');
    assert.equal('noteTemplateRef' in vStored.payload, false);
  } finally {
    await app.close();
  }
});

test('FAIL CLOSED: a corrupt stored row refuses staging with a named reason, and never falls back to shipped', async () => {
  const db = new FakeHygDb();
  db.hyg_note_templates.push({
    template_id: 'tpl-corrupt',
    office_id: 'roland',
    visit_type: VT,
    version: 1,
    action: 'save',
    lines: [{ t: 'subjective', text: 'Only the opening.', ccLabel: 'CC' }],
    restored_from_version: null,
    copied_from_office: null,
    created_at: new Date(),
    created_by: 'admin@carein.ai',
  });
  const app = await bootHygApp({ db, od: od() });
  try {
    const list = templatesOf((await api(app.baseUrl, 'GET', BASE + '?office=roland')).body);
    assert.equal(list[VT].ok, false);
    assert.equal(list[VT].code, 'NOTE_TEMPLATE_INVALID');
    assert.ok(list[VT].reasons.length > 0);
    assert.equal('lines' in list[VT], false, 'no fallback lines are offered');

    await openWithSlip(app, 'roland');
    const staged = await stageNote(app, 'roland');
    assert.equal(staged.status, 422, JSON.stringify(staged.body));
    assert.equal(staged.body.code, 'NOTE_TEMPLATE_INVALID');
    assert.equal(db.hyg_staged_write.filter((w) => w.kind === 'note').length, 0, 'nothing staged');
  } finally {
    await app.close();
  }
});

test('PREVIEW_CHANGED: a template saved (or reset) between preview and send makes the note out of date and refuses the send', async () => {
  const client = od();
  const db = new FakeHygDb();
  const app = await bootHygApp({ db, od: client });
  const asAdmin = async (fn) => {
    const admin = await bootHygApp({ role: 'admin', db });
    try {
      return await fn(admin);
    } finally {
      await admin.close();
    }
  };
  try {
    await openWithSlip(app, 'roland');
    const first = await stageNote(app, 'roland');
    assert.equal(first.status, 201, JSON.stringify(first.body));
    let note = first.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.equal(note.existingTxStale, false);

    await asAdmin((admin) => api(admin.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } }));

    const after = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q('roland'));
    note = after.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.equal(note.existingTxStale, true);
    assert.equal(note.staleReason, 'note_template');

    const before = client.writes.length;
    const refused = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/send' + Q('roland'), {
      body: { confirm: [{ kind: 'note', previewFingerprint: note.previewFingerprint }] },
    });
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'PREVIEW_CHANGED');
    assert.match(refused.body.error, /note template changed/);
    assert.equal(client.writes.length, before, 'nothing written to Open Dental');

    // Re-staged on v1: current again. A RESET to shipped then makes it stale again.
    const restaged = await stageNote(app, 'roland');
    note = restaged.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.equal(note.existingTxStale, false);
    assert.ok(note.preview[0].startsWith('S:  ' + MARK), note.preview[0]);
    await asAdmin((admin) => api(admin.baseUrl, 'POST', `${BASE}/${VT}/reset?office=roland`, { body: {} }));
    const afterReset = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q('roland'));
    assert.equal(afterReset.body.visit.stagedWrites.find((w) => w.kind === 'note').staleReason, 'note_template');
  } finally {
    await app.close();
  }
});

test('staleReason: no current ref passed means the template is not compared; a stored ref against shipped is stale', () => {
  const { staleReason } = require('../../services/hyg/existingTxStale');
  const visit = { slip: { visitType: VT }, items: [] };
  const existingTx = { ok: true, items: [], digest: null };
  const row = (ref) => ({ kind: 'note', existingTxDigest: null, medicalHistoryDigest: null, noteTemplateRef: ref, preview: [] });
  // Isolate the template comparison: these rows carry no other digest that could trip first.
  const reason = (r, ctx) => {
    const got = staleReason(r, { visit, existingTx, ...ctx });
    return got === 'note_template' ? got : null;
  };
  assert.equal(reason(row(null), {}), null);
  assert.equal(reason(row(`${VT}:v1`), {}), null, 'undefined current ref: not compared');
  assert.equal(reason(row(null), { noteTemplateRef: null }), null);
  assert.equal(reason(row(`${VT}:v1`), { noteTemplateRef: `${VT}:v1` }), null);
  assert.equal(reason(row(`${VT}:v1`), { noteTemplateRef: `${VT}:v2` }), 'note_template');
  assert.equal(reason(row(`${VT}:v1`), { noteTemplateRef: null }), 'note_template');
  assert.equal(reason(row(null), { noteTemplateRef: `${VT}:invalid` }), 'note_template');
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. The race guard
// ─────────────────────────────────────────────────────────────────────────────

test('the store: losing the version race once retries and lands N+1; never two rows with one version', async () => {
  const db = new FakeHygDb();
  const first = await store.save(db, { office: 'roland', visitType: VT, lines: customRecall(), actor: 'a@carein.ai' });
  assert.equal(first.ok, true);
  assert.equal(first.version, 1);
  // The competing save: it reads N=1 as prior, its first INSERT loses (DO NOTHING), it retries.
  db.noteTemplateRaceOnce = () => {
    db.hyg_note_templates.push({ ...db.hyg_note_templates[0], template_id: 'racer', version: 2, created_by: 'b@carein.ai' });
    return true;
  };
  const second = await store.save(db, { office: 'roland', visitType: VT, lines: customRecall(), actor: 'a@carein.ai' });
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.equal(second.version, 3);
  const versions = db.hyg_note_templates.map((r) => r.version);
  assert.deepEqual(versions, [1, 2, 3]);
  assert.equal(new Set(versions).size, versions.length);
  assert.ok(store.RACE_RETRIES >= 2);
});

test('the store statements name their columns (no SELECT *) and every one is scoped by office', () => {
  for (const [name, sql] of Object.entries(store.STATEMENTS)) {
    assert.ok(!/SELECT\s+\*/i.test(sql), name);
    assert.match(sql, /office_id = \$1/, name + ' is office-scoped');
  }
  for (const [name, sql] of Object.entries(editors.STATEMENTS)) assert.ok(!/SELECT\s+\*/i.test(sql), name);
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. The grant
// ─────────────────────────────────────────────────────────────────────────────

async function withTenantUsers(users, fn) {
  const original = registry.getTenantUser;
  registry.getTenantUser = async (_tenantId, email) => users.find((u) => u.email === email) || null;
  try {
    return await fn();
  } finally {
    registry.getTenantUser = original;
  }
}

test('the grant: set and revoked with read-back and audit slugs; an admin is always on; a disabled account cannot be granted', async () => {
  const db = new FakeHygDb();
  const audits = [];
  const audit = async (entry) => audits.push(entry);
  const users = [
    { email: 'avery.example@carein.ai', role: 'hygiene', status: 'active' },
    { email: 'admin.example@carein.ai', role: 'admin', status: 'active' },
    { email: 'off.example@carein.ai', role: 'hygiene', status: 'disabled' },
    { email: 'front.example@carein.ai', role: 'office', status: 'active' },
  ];
  await withTenantUsers(users, async () => {
    const actor = { email: 'admin.example@carein.ai' };
    const run = (email, body) => userTemplateEdit.saveTemplateEdit({ tenantId: 'T1', actor, audit, pool: db, email, body });

    const before = await userTemplateEdit.getTemplateEdit({ tenantId: 'T1', pool: db, email: 'Avery.Example@carein.ai' });
    assert.deepEqual(before.templateEdit, { email: 'avery.example@carein.ai', granted: false, viaRole: false, disabled: false, effective: false });

    const on = await run('avery.example@carein.ai', { granted: true });
    assert.equal(on.ok, true, JSON.stringify(on));
    assert.equal(on.templateEdit.effective, true);
    const off = await run('avery.example@carein.ai', { granted: false });
    assert.equal(off.templateEdit.granted, false);
    assert.deepEqual(
      audits.map((a) => [a.action, a.resourceType, a.resourceId, a.priorState, a.result]),
      [
        ['CREATE', 'hyg_template_editor', 'avery.example@carein.ai', 'none:granted', 'SUCCESS'],
        ['UPDATE', 'hyg_template_editor', 'avery.example@carein.ai', 'granted:not_granted', 'SUCCESS'],
      ]
    );

    const admin = await userTemplateEdit.getTemplateEdit({ tenantId: 'T1', pool: db, email: 'admin.example@carein.ai' });
    assert.equal(admin.templateEdit.viaRole, true);
    assert.equal(admin.templateEdit.effective, true);
    const adminPut = await run('admin.example@carein.ai', { granted: false });
    assert.equal(adminPut.status, 409);
    assert.equal(adminPut.code, 'ADMIN_ALWAYS_EDITS');

    const disabled = await run('off.example@carein.ai', { granted: true });
    assert.equal(disabled.status, 409);
    assert.equal(disabled.code, 'USER_DISABLED');
    assert.equal((await run('off.example@carein.ai', { granted: false })).ok, true, 'turning it off is allowed');

    // An office-role user can hold it too (office holds hyg.write).
    assert.equal((await run('front.example@carein.ai', { granted: true })).templateEdit.effective, true);

    assert.equal((await run('nobody@carein.ai', { granted: true })).code, 'USER_NOT_FOUND');
    for (const bad of [{}, { granted: 'yes' }, { granted: true, role: 'admin' }, { granted: true, office: 'valley' }]) {
      assert.equal((await run('avery.example@carein.ai', bad)).code, 'INVALID_BODY', JSON.stringify(bad));
    }
  });
});

test('the grant: a failed audit answers SAVED_AUDIT_FAILED, saved', async () => {
  const { AuditError } = require('../../platform/audit');
  const db = new FakeHygDb();
  await withTenantUsers([{ email: 'avery.example@carein.ai', role: 'hygiene', status: 'active' }], async () => {
    const out = await userTemplateEdit.saveTemplateEdit({
      tenantId: 'T1',
      actor: { email: 'admin.example@carein.ai' },
      audit: async () => {
        throw new AuditError('simulated');
      },
      pool: db,
      email: 'avery.example@carein.ai',
      body: { granted: true },
    });
    assert.equal(out.code, 'SAVED_AUDIT_FAILED');
    assert.equal(db.hyg_note_template_editors[0].granted, true);
  });
});

test('only an admin can change the grant: both doors are mounted admin-only', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', '..', 'server.js'), 'utf8');
  assert.match(server, /app\.use\('\/api\/users', requirePermission\('admin\.all'\), require\('\.\/routes\/users'\)\)/);
  const users = fs.readFileSync(path.join(__dirname, '..', 'users.js'), 'utf8');
  assert.match(users, /router\.put\('\/:email\/template-edit'/);
  const platform = fs.readFileSync(path.join(__dirname, '..', 'platform.js'), 'utf8');
  assert.match(platform, /\/practices\/:tenantId\/users\/:email\/template-edit/);
  // And a role that is not admin does not hold the role-side action.
  for (const role of ['hygiene', 'office', 'doctor']) {
    assert.equal(require('../../config/permissions').roleHasPermission(role, editors.ROLE_ACTION), false, role);
  }
});

test('only an admin can change the grant: through the mounted Users door, a non-admin (even one holding the grant) is 403 and nothing changes; an admin is 200', async () => {
  const express = require('express');
  const tenantDb = require('../../platform/tenantDb');
  const auditModule = require('../../platform/audit');
  const userContext = require('../../platform/userContext');
  const { requirePermission } = require('../../config/permissions');

  const db = new FakeHygDb();
  db.hyg_note_template_editors.push({ email: HYGIENIST.email, granted: true, updated_at: new Date(), updated_by: 'admin@carein.ai' });
  const users = [
    { tenant_id: 'T1', email: HYGIENIST.email, role: 'hygiene', status: 'active', home_office: 'roland' },
    { tenant_id: 'T1', email: 'front.example@carein.ai', role: 'office', status: 'active', home_office: 'roland' },
  ];
  const saved = { withTenantDb: tenantDb.withTenantDb, audit: auditModule.audit, getPlatformAdminByEmail: registry.getPlatformAdminByEmail };
  tenantDb.withTenantDb = async (_req, fn) => fn(db);
  auditModule.audit = async (_req, entry) => {
    db.audit.push({ resource_type: entry.resourceType, ...entry });
  };
  registry.getPlatformAdminByEmail = async () => null;

  /** PUT the grant through /api/users as a caller with `role`. */
  async function put(role, callerEmail, email, body) {
    const app = express();
    app.use(express.json());
    app.use('/api', (req, _res, next) => {
      req.user = { email: callerEmail, name: 'Caller Example' };
      req.tenant = { id: 'T1', slug: 'carein', modules: ['hyg'], clinics: [] };
      req.userRole = role;
      req.isSuperAdmin = false;
      next();
    });
    delete require.cache[require.resolve('../users')];
    // Mounted exactly as server.js mounts it (the test above pins that line).
    app.use('/api/users', requirePermission('admin.all'), require('../users'));
    const server = await new Promise((r) => {
      const s = app.listen(0, '127.0.0.1', () => r(s));
    });
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/users/${encodeURIComponent(email)}/template-edit`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: await res.json() };
    } finally {
      await new Promise((r) => server.close(r));
    }
  }

  try {
    await withTenantUsers(users, async () => {
      // The grant holder cannot grant others, nor revoke or re-grant themself.
      for (const [role, caller, target, granted] of [
        ['hygiene', HYGIENIST.email, 'front.example@carein.ai', true],
        ['hygiene', HYGIENIST.email, HYGIENIST.email, false],
        ['office', 'front.example@carein.ai', HYGIENIST.email, false],
        ['doctor', 'doc.example@carein.ai', HYGIENIST.email, false],
      ]) {
        const res = await put(role, caller, target, { granted });
        assert.equal(res.status, 403, JSON.stringify([role, res.body]));
        assert.equal(res.body.code, 'FORBIDDEN');
        assert.equal(res.body.action, 'admin.all');
      }
      assert.deepEqual(
        db.hyg_note_template_editors.map((r) => [r.email, r.granted]),
        [[HYGIENIST.email, true]],
        'no refused call changed a grant'
      );
      assert.equal(db.audit.filter((r) => r.resource_type === 'hyg_template_editor').length, 0);

      // An admin can.
      const ok = await put('admin', 'boss.example@carein.ai', 'front.example@carein.ai', { granted: true });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.equal(ok.body.templateEdit.granted, true);
      assert.equal(ok.body.templateEdit.effective, true);
    });
  } finally {
    tenantDb.withTenantDb = saved.withTenantDb;
    auditModule.audit = saved.audit;
    registry.getPlatformAdminByEmail = saved.getPlatformAdminByEmail;
    delete require.cache[require.resolve('../users')];
    userContext.clearCache();
  }
});

test('review fix: a slip that gained a visit type after the template read is refused, never composed as shipped', () => {
  const c = cases.composeCases(contract).find((x) => x.visit.slip && x.visit.slip.visitType === VT);
  assert.ok(c, 'a recall compose case exists');
  const out = composer.compose('note', { ...c.ctx, visit: c.visit, noteTemplate: null });
  assert.deepEqual(out.refused && out.refused.code, 'NOTE_TEMPLATE_INVALID');
  // undefined (a caller that never loads templates) still composes the shipped note.
  const shippedOut = composer.compose('note', { ...c.ctx, visit: c.visit });
  assert.equal(cases.hash({ preview: shippedOut.preview, text: shippedOut.payload.text }), golden.compose[c.key]);
});

test('review fix: ANY audit failure after the insert answers SAVED_AUDIT_FAILED, for templates and the grant', async () => {
  const auditMod = require('../../platform/audit');
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db });
  const original = db.query.bind(db);
  try {
    // Not an AuditError: a plain pool error inside the audit write.
    db.query = async (sql, params) => {
      if (/INSERT INTO audit_log/i.test(String(sql))) throw new TypeError('simulated pool failure');
      return original(sql, params);
    };
    const res = await api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: customRecall() } });
    assert.equal(res.status, 500, JSON.stringify(res.body));
    assert.equal(res.body.code, 'SAVED_AUDIT_FAILED');
    assert.equal(db.hyg_note_templates.length, 1);
  } finally {
    db.query = original;
    await app.close();
  }
  await withTenantUsers([{ email: 'avery.example@carein.ai', role: 'hygiene', status: 'active' }], async () => {
    const out = await userTemplateEdit.saveTemplateEdit({
      tenantId: 'T1',
      actor: { email: 'admin.example@carein.ai' },
      audit: async () => {
        throw new TypeError('simulated');
      },
      pool: new FakeHygDb(),
      email: 'avery.example@carein.ai',
      body: { granted: true },
    });
    assert.equal(out.code, 'SAVED_AUDIT_FAILED');
  });
  assert.ok(auditMod.AuditError);
});
