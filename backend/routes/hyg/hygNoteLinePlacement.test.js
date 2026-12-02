'use strict';

/**
 * HN-1b — WHERE each office note line prints.
 *
 * What this file pins:
 *   1. The vocabulary: the migration's CHECK literals ARE the contract's
 *      HYG_NOTE_LINE_PLACEMENTS; every Record<> map has exactly those keys; the
 *      DB default and the save request's default are under_assessment.
 *   2. Byte-identity: with every line on under_assessment — AND with lines
 *      that carry no placement at all — the note is byte-identical to develop
 *      for 600 cases (every visit type × chip sets × Findings filled/blank ×
 *      line sets, incl. no lines at all). Goldens: noteLinePlacement.golden.json.
 *   3. Each placement's position, the no-assessment fallback, the skip rule,
 *      DONE_TODAY_OPTIONS order, FL2TX, no doubled blank line, sanitizeForOd.
 *   4. The routes: placement saved / read back / audited as a key (never the
 *      wording), refused when unknown, defaulted when omitted, ZERO Open Dental.
 *   5. The note: two offices' placements never cross; preview == staged
 *      payload == the GroupNote Open Dental received for all four placements;
 *      a placement changed after staging does not re-render the staged note.
 *
 * Synthetic data only: roland test patient 12827, valley test patient 7115.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const migration = require('../../migrations-tenant/1796400000000_hyg_note_line_placement');
const { sanitizeForOd } = require('../../utils/sanitizeForOd');
const matrix = require('./noteLinePlacement.matrix');
const golden = require('./noteLinePlacement.golden.json');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');

const { useSyntheticStaff } = require('../../config/hygStaff.fixture');
useSyntheticStaff();

const DATE = '2026-09-08';
const FLUORIDE = matrix.FLUORIDE;
const FINDINGS = 'Synthetic finding, UR quad.';
const PLACEMENTS = ['under_assessment', 'under_assessment_spaced', 'same_line', 'above_plan'];

// ─────────────────────────────────────────────────────────────────────────────
// 1. Vocabulary
// ─────────────────────────────────────────────────────────────────────────────

test('the migration CHECK literals are exactly HYG_NOTE_LINE_PLACEMENTS, in order; every map has those keys', () => {
  const literals = [...migration.CHECK.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(literals, [...contract.HYG_NOTE_LINE_PLACEMENTS]);
  assert.deepEqual([...contract.HYG_NOTE_LINE_PLACEMENTS], PLACEMENTS);
  assert.deepEqual(Object.keys(contract.HYG_NOTE_LINE_PLACEMENT_LABELS), PLACEMENTS);
  assert.deepEqual(contract.HYG_NOTE_LINE_PLACEMENT_LABELS, {
    under_assessment: 'Under the assessment line',
    under_assessment_spaced: 'Under the assessment line, with a blank line above',
    same_line: 'Same line, after Findings',
    above_plan: 'Just above the plan line',
  });
});

test('the default is under_assessment everywhere: the DB column, the contract, the save request, a line without one', () => {
  const up = [];
  migration.up({
    addColumn: (table, cols) => up.push(['addColumn', table, cols]),
    addConstraint: (table, name, opts) => up.push(['addConstraint', table, name, opts]),
  });
  assert.deepEqual(up[0], ['addColumn', 'hyg_note_lines', { placement: { type: 'text', notNull: true, default: 'under_assessment' } }]);
  assert.deepEqual(up[1], ['addConstraint', 'hyg_note_lines', 'hyg_note_lines_placement_check', { check: migration.CHECK }]);
  assert.equal(contract.DEFAULT_HYG_NOTE_LINE_PLACEMENT, 'under_assessment');
  assert.equal(contract.HygNoteLineSaveRequestSchema.parse({ text: 'x', enabled: true }).placement, 'under_assessment');
  assert.equal(contract.placementOf({}), 'under_assessment');
  assert.equal(contract.HygNoteLineSaveRequestSchema.safeParse({ text: 'x', enabled: true, placement: 'top' }).success, false);

  const down = [];
  migration.down({
    dropConstraint: (table, name) => down.push(['dropConstraint', table, name]),
    dropColumn: (table, col) => down.push(['dropColumn', table, col]),
  });
  assert.deepEqual(down, [
    ['dropConstraint', 'hyg_note_lines', 'hyg_note_lines_placement_check'],
    ['dropColumn', 'hyg_note_lines', 'placement'],
  ]);
});

test('every store statement names placement (the fake answers by statement text, so it cannot catch a missing column)', () => {
  const { STATEMENTS } = require('../../services/hyg/noteLineStore');
  for (const name of ['SELECT_FOR_OFFICE', 'SELECT_ONE']) {
    assert.match(STATEMENTS[name], /^SELECT office_id, trigger, line_text, enabled, placement, updated_at, updated_by\n/, name);
    assert.ok(!/\*/.test(STATEMENTS[name]), `${name}: no SELECT *`);
  }
  assert.match(STATEMENTS.UPSERT, /\(office_id, trigger, line_text, enabled, updated_by, placement\)\nVALUES \(\$1, \$2, \$3, \$4, \$5, \$6\)/);
  assert.match(STATEMENTS.UPSERT, /placement = EXCLUDED\.placement/);
});

test('the longest audit slug the PUT can write still fits audit_log.prior_state', () => {
  // audit_log_prior_state_check (1788000000000_audit_log_prior_state.js).
  const GRAMMAR = /^[a-z0-9_]{1,32}(:[a-z0-9_]{1,31})?$/;
  for (const p of PLACEMENTS) {
    for (const was of ['none', 'off', 'on']) {
      for (const now of ['on', 'off']) assert.ok(GRAMMAR.test(`${was}:${now}_200_${p}`), `${was}:${now}_200_${p}`);
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Byte-identity with develop
// ─────────────────────────────────────────────────────────────────────────────

test('every line on under_assessment — or with no placement at all — renders byte-identically to develop (600 cases)', () => {
  const cases = matrix.cases(contract);
  assert.equal(cases.length, golden.count);
  assert.equal(cases.length, 600);
  for (const c of cases) {
    const want = golden.hashes[c.key];
    assert.ok(want, `golden has ${c.key}`);
    assert.equal(matrix.hash(contract.renderVisitNote(c.input)), want, `no placement: ${c.key}`);
    if (c.input.officeNoteLines) {
      const under = { ...c.input, officeNoteLines: c.input.officeNoteLines.map((l) => ({ ...l, placement: 'under_assessment' })) };
      assert.equal(matrix.hash(contract.renderVisitNote(under)), want, `under_assessment: ${c.key}`);
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. The renderer
// ─────────────────────────────────────────────────────────────────────────────

function input(visitType, over = {}) {
  return {
    visitType,
    fields: {},
    chiefComplaint: '',
    findings: FINDINGS,
    rtc: '',
    doneToday: ['prophy', 'fluoride'],
    xrayTypes: [],
    productsDispensed: [],
    recallMonths: 6,
    perioChartUpdated: null,
    srpQuads: visitType === 'srp' ? [1] : [],
    ...over,
  };
}

const fluoride = (placement, text = FLUORIDE) => [{ trigger: 'fluoride', text, placement }];
const render = (visitType, lines, over = {}) => contract.renderVisitNote(input(visitType, { officeNoteLines: lines, ...over }));
const without = (visitType, over = {}) => contract.renderVisitNote(input(visitType, over));

/** The rendered note with the office lines removed, for "everything else is untouched". */
function at(lines, prefix) {
  const i = lines.findIndex((l) => l.startsWith(prefix));
  assert.ok(i >= 0, `a line starting ${prefix}`);
  return i;
}

test('Adult Prophy Recall: the four placements, Findings filled and blank, exactly', () => {
  for (const findings of [FINDINGS, '']) {
    const base = without('adult_prophy_recall', { findings });
    const a = at(base, 'A:');
    const A = base[a];
    assert.ok(A.endsWith(findings ? `Findings: ${FINDINGS}` : 'Findings: '));
    assert.equal(base[a + 1], '');
    assert.ok(base[a + 2].startsWith('P:'));
    const ind = '    ' + FLUORIDE;
    const expect = {
      under_assessment_spaced: [A, '', ind, '', base[a + 2]],
      under_assessment: [A, ind, '', base[a + 2]],
      same_line: [`${A}  ${FLUORIDE}`, '', base[a + 2]],
      above_plan: [A, '', ind, base[a + 2]],
    };
    for (const p of PLACEMENTS) {
      const lines = render('adult_prophy_recall', fluoride(p), { findings });
      const want = [...base.slice(0, a), ...expect[p], ...base.slice(a + 3)];
      assert.deepEqual(lines, want, `${p}, Findings ${findings ? 'filled' : 'blank'}`);
    }
  }
});

test('spaced never makes two blank lines in a row, in any visit type, where the base note had none', () => {
  const pairs = (lines) => lines.reduce((n, l, i) => n + (i > 0 && l === '' && lines[i - 1] === '' ? 1 : 0), 0);
  const all = contract.HYG_NOTE_LINE_TRIGGERS.map((t) => ({ trigger: t, text: `Office line for ${t}.`, placement: 'under_assessment_spaced' }));
  const every = contract.DONE_TODAY_OPTIONS.filter((o) => !o.retired).map((o) => o.id);
  for (const visitType of contract.VISIT_TYPES) {
    for (const findings of [FINDINGS, '']) {
      const base = without(visitType, { doneToday: every, findings, srpQuads: [1, 3] });
      const lines = render(visitType, all, { doneToday: every, findings, srpQuads: [1, 3] });
      assert.equal(pairs(lines), pairs(base), visitType);
    }
  }
});

test('under + spaced together: the under lines first, then one blank line, then the spaced lines', () => {
  const lines = render('adult_prophy_recall', [
    { trigger: 'prophy', text: 'Prophy spaced.', placement: 'under_assessment_spaced' },
    { trigger: 'fluoride', text: 'Fluoride under.', placement: 'under_assessment' },
  ]);
  const a = at(lines, 'A:');
  assert.deepEqual(lines.slice(a + 1, a + 6), ['    Fluoride under.', '', '    Prophy spaced.', '', lines[a + 5]]);
  assert.ok(lines[a + 5].startsWith('P:'));
});

test('same_line: two spaces before each, DONE_TODAY_OPTIONS order, no punctuation added, the A: line itself untouched', () => {
  const base = without('adult_prophy_recall', { doneToday: ['fluoride', 'prophy', 'sealants'] });
  const lines = render(
    'adult_prophy_recall',
    [
      { trigger: 'sealants', text: 'Sealants checked', placement: 'same_line' },
      { trigger: 'fluoride', text: 'Fluoride varnish applied.', placement: 'same_line' },
      { trigger: 'prophy', text: 'Prophy done', placement: 'same_line' },
    ],
    { doneToday: ['fluoride', 'prophy', 'sealants'] }
  );
  const a = at(base, 'A:');
  assert.equal(lines[a], `${base[a]}  Prophy done  Fluoride varnish applied.  Sealants checked`);
  assert.equal(lines.length, base.length, 'no line added');
});

test('same_line keeps FL2TX, and lands on the A: line of the child, perio, SRP and FMD/4346 notes', () => {
  const child = render('child_prophy_recall', fluoride('same_line'));
  const a = at(child, 'A:');
  assert.ok(child[a].includes('Polished, flossed, scaled as needed, FL2TX.'));
  assert.ok(child[a].endsWith(`Findings: ${FINDINGS}  ${FLUORIDE}`));

  for (const vt of ['perio_maint', 'srp', 'srp_quad_2']) {
    const base = without(vt);
    const lines = render(vt, fluoride('same_line'));
    const i = at(base, 'A:');
    assert.equal(lines[i], `${base[i]}  ${FLUORIDE}`, vt);
    assert.equal(lines.length, base.length, vt);
  }
  for (const vt of ['fmd', 'd4346']) {
    const base = without(vt);
    const lines = render(vt, fluoride('same_line'));
    // FMD/4346's assessment line drops the "A:" and leads with STE.
    const i = at(base, 'STE:');
    assert.equal(lines[i], `${base[i]}  ${FLUORIDE}`, vt);
  }
});

test('above_plan: directly above P: on the prophy, perio and SRP notes; above RTC on FMD/4346', () => {
  for (const vt of ['adult_prophy_np', 'adult_prophy_recall', 'child_prophy_np', 'child_prophy_recall', 'perio_maint', 'srp', 'srp_quad_3']) {
    const base = without(vt);
    const lines = render(vt, fluoride('above_plan'));
    const p = at(lines, 'P:');
    assert.equal(lines[p - 1], '    ' + FLUORIDE, vt);
    assert.deepEqual([...lines.slice(0, p - 1), ...lines.slice(p)], base, `${vt}: nothing else moved`);
  }
  for (const vt of ['fmd', 'd4346']) {
    const base = without(vt);
    const lines = render(vt, fluoride('above_plan'));
    const r = at(lines, 'RTC:');
    assert.equal(lines[r - 1], '    ' + FLUORIDE, vt);
    assert.deepEqual([...lines.slice(0, r - 1), ...lines.slice(r)], base, vt);
  }
});

test('no assessment line (Sealant, Laser, Fl2): every placement prints at HN-1’s position — byte-identical to under_assessment', () => {
  assert.deepEqual(contract.VISIT_TYPES.filter(contract.noteLinePlacementFallsBack), ['sealant', 'laser', 'fl2']);
  const lines = (p) => [
    { trigger: 'laser', text: 'Laser line.', placement: p },
    { trigger: 'sealants', text: 'Sealant line.', placement: p },
    { trigger: 'prophy', text: 'Prophy line.', placement: p },
  ];
  for (const vt of ['sealant', 'laser', 'fl2']) {
    const over = { doneToday: ['prophy', 'laser-ur', 'sealants'] };
    const under = render(vt, lines('under_assessment'), over);
    assert.notDeepEqual(under, without(vt, over), `${vt} prints them`);
    for (const p of PLACEMENTS) assert.deepEqual(render(vt, lines(p), over), under, `${vt} ${p}`);
    // Mixed placements in one note land together too.
    const mixed = lines('under_assessment').map((l, i) => ({ ...l, placement: PLACEMENTS[i + 1] }));
    assert.deepEqual(render(vt, mixed, over), under, `${vt} mixed`);
  }
});

test('the skip rule holds for every placement: Fl2’s own sentence is never added, duplicate wording prints once', () => {
  for (const p of PLACEMENTS) {
    assert.deepEqual(render('fl2', fluoride(p, '5% Sodium Fluoride Varnish Applied')), without('fl2'), p);
    const twice = render('adult_prophy_recall', [
      { trigger: 'prophy', text: 'Duplicate wording.', placement: p },
      { trigger: 'fluoride', text: 'duplicate wording', placement: PLACEMENTS[(PLACEMENTS.indexOf(p) + 1) % 4] },
    ]);
    assert.equal(twice.join('\n').toLowerCase().split('duplicate wording').length - 1, 1, p);
  }
});

test('all four placements in one note, each where it belongs', () => {
  const lines = render(
    'adult_prophy_recall',
    [
      { trigger: 'prophy', text: 'P1.', placement: 'above_plan' },
      { trigger: 'fluoride', text: 'F1.', placement: 'same_line' },
      { trigger: 'sealants', text: 'S1.', placement: 'under_assessment_spaced' },
      { trigger: 'ofi', text: 'O1.', placement: 'under_assessment' },
    ],
    { doneToday: ['prophy', 'fluoride', 'sealants', 'ofi'] }
  );
  const a = at(lines, 'A:');
  assert.ok(lines[a].endsWith(`Findings: ${FINDINGS}  F1.`));
  assert.deepEqual(lines.slice(a + 1, a + 7), ['    O1.', '', '    S1.', '', '    P1.', lines[a + 6]]);
  assert.ok(lines[a + 6].startsWith('P:'));
});

test('every placement passes sanitizeForOd unchanged, line for line', () => {
  for (const vt of contract.VISIT_TYPES) {
    for (const p of PLACEMENTS) {
      for (const line of render(vt, fluoride(p))) assert.equal(sanitizeForOd(line), line, `${vt} ${p}`);
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. The settings routes
// ─────────────────────────────────────────────────────────────────────────────

const PATH = '/api/hyg/admin/note-lines';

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

test('PUT saves the placement, reads it back, GET shows it, the audit names its key only — and no Open Dental', async () => {
  const client = od();
  const app = await bootHygApp({ role: 'admin', od: client });
  try {
    const unsaved = await api(app.baseUrl, 'GET', PATH + '?office=roland');
    assert.ok(unsaved.body.lines.every((l) => l.placement === 'under_assessment'), 'an unsaved row reads as the default');

    const res = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', {
      body: { text: FLUORIDE, enabled: true, placement: 'under_assessment_spaced' },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(contract.HygNoteLineSaveResponseSchema.safeParse(res.body).success);
    assert.equal(res.body.line.placement, 'under_assessment_spaced');

    const moved = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', {
      body: { text: FLUORIDE, enabled: true, placement: 'same_line' },
    });
    assert.equal(moved.body.line.placement, 'same_line');

    const got = await api(app.baseUrl, 'GET', PATH + '?office=roland');
    assert.equal(got.body.lines.find((l) => l.trigger === 'fluoride').placement, 'same_line');
    assert.equal(app.db.hyg_note_lines.find((r) => r.trigger === 'fluoride').placement, 'same_line');

    // Omitted → the default, so a client written before HN-1b keeps working.
    const older = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', { body: { text: FLUORIDE, enabled: true } });
    assert.equal(older.status, 200, JSON.stringify(older.body));
    assert.equal(older.body.line.placement, 'under_assessment');

    const rows = app.db.audit.filter((r) => r.resource_type === 'hyg_note_line');
    assert.deepEqual(rows.map((r) => r.prior_state), [
      'none:on_35_under_assessment_spaced',
      'on:on_35_same_line',
      'on:on_35_under_assessment',
    ]);
    for (const r of rows) assert.ok(!JSON.stringify(r).includes('sodium'), 'the wording is never in the trail');

    assert.deepEqual(client.calls, [], 'the settings routes reach no Open Dental client — not a read');
    assert.deepEqual(client.writes, [], 'not a write');
  } finally {
    await app.close();
  }
});

test('an unknown placement is refused 400 and nothing is stored; a hygienist cannot change one', async () => {
  const app = await bootHygApp({ role: 'admin' });
  try {
    for (const placement of ['top', 'UNDER_ASSESSMENT', '', null, 3]) {
      const res = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', { body: { text: FLUORIDE, enabled: true, placement } });
      assert.equal(res.status, 400, JSON.stringify(placement));
      assert.equal(res.body.code, 'INVALID_BODY');
      assert.equal(res.body.field, 'placement');
    }
    assert.equal(app.db.hyg_note_lines.length, 0);
  } finally {
    await app.close();
  }
  const hyg = await bootHygApp({ role: 'hygiene' });
  try {
    const res = await api(hyg.baseUrl, 'PUT', PATH + '/fluoride?office=roland', { body: { text: FLUORIDE, enabled: true, placement: 'same_line' } });
    assert.equal(res.status, 403);
    assert.equal(hyg.db.hyg_note_lines.length, 0);
  } finally {
    await hyg.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. The note
// ─────────────────────────────────────────────────────────────────────────────

async function saveLine(db, office, trigger, text, placement, enabled = true) {
  const admin = await bootHygApp({ role: 'admin', db, hygOffices: ['roland', 'valley'] });
  try {
    const res = await api(admin.baseUrl, 'PUT', `${PATH}/${trigger}?office=${office}`, { body: { text, enabled, placement } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  } finally {
    await admin.close();
  }
}

async function stageNote(app, office, { doneToday = ['prophy', 'fluoride'], findings = FINDINGS } = {}) {
  const open = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/open' + Q(office));
  assert.equal(open.status, 200, JSON.stringify(open.body));
  const slip = { ...open.body.visit.slip, visitType: 'adult_prophy_recall', visitTypeSource: 'manual', doneToday, hygieneFindings: findings };
  const saved = await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q(office), { body: { slip } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const staged = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q(office), { body: { kind: 'note' } });
  assert.equal(staged.status, 201, JSON.stringify(staged.body));
  return staged.body.visit.stagedWrites.find((w) => w.kind === 'note');
}

test("two offices: each office's lines print at its OWN placements, never the other's", async () => {
  const db = new FakeHygDb();
  await saveLine(db, 'roland', 'fluoride', 'Roland fluoride wording.', 'same_line');
  await saveLine(db, 'valley', 'fluoride', 'Valley fluoride wording.', 'above_plan');
  await saveLine(db, 'valley', 'prophy', 'Valley prophy wording.', 'under_assessment_spaced');

  const app = await bootHygApp({ db, hygOffices: ['roland', 'valley'], od: od(12827), odByOffice: { valley: od(7115) } });
  try {
    const roland = (await stageNote(app, 'roland')).preview;
    const ra = at(roland, 'A:');
    assert.ok(roland[ra].endsWith(`Findings: ${FINDINGS}  Roland fluoride wording.`), 'roland: same line');
    assert.ok(!roland.join('\n').includes('Valley'), 'no valley line in a roland note');

    const valley = (await stageNote(app, 'valley')).preview;
    const va = at(valley, 'A:');
    assert.ok(valley[va].endsWith(`Findings: ${FINDINGS}`), 'valley: nothing on the A: line');
    assert.deepEqual(valley.slice(va + 1, va + 5), ['', '    Valley prophy wording.', '', '    Valley fluoride wording.']);
    assert.ok(valley[va + 5].startsWith('P:'));
    assert.ok(!valley.join('\n').includes('Roland'), 'no roland line in a valley note');
  } finally {
    await app.close();
  }
});

for (const placement of PLACEMENTS) {
  test(`${placement}: preview == staged payload == the GroupNote Open Dental received; a later placement change does not re-render it`, async () => {
    const db = new FakeHygDb();
    await saveLine(db, 'roland', 'fluoride', FLUORIDE, placement);
    const client = od();
    let nextProcNum = 60001;
    client.writeRoutes = {
      '/procedurelogs/GroupNote': (body) => {
        const procNum = nextProcNum++;
        client.routes['/procedurelogs/GroupNotes'] = [
          ...client.routes['/procedurelogs/GroupNotes'],
          { ProcNum: procNum, PatNum: body.PatNum, ProcNums: body.ProcNums, ProvNum: body.ProvNum, isSigned: false, Note: String(body.Note).replace(/\n/g, '\r\n') },
        ];
        return { ok: true, status: 200, data: { ProcNum: procNum } };
      },
    };
    const app = await bootHygApp({ db, od: client });
    try {
      const row = await stageNote(app, 'roland');
      const a = at(row.preview, 'A:');
      const where = {
        under_assessment: () => row.preview[a + 1] === '    ' + FLUORIDE,
        under_assessment_spaced: () => row.preview[a + 1] === '' && row.preview[a + 2] === '    ' + FLUORIDE,
        same_line: () => row.preview[a].endsWith(`Findings: ${FINDINGS}  ${FLUORIDE}`),
        above_plan: () => row.preview[a + 2] === '    ' + FLUORIDE && row.preview[a + 3].startsWith('P:'),
      };
      assert.ok(where[placement](), `${placement} lands where it says:\n${row.preview.join('\n')}`);
      const stored = db.hyg_staged_write.find((w) => w.kind === 'note');
      assert.equal(stored.payload.text, row.preview.join('\n'), 'preview == staged bytes');

      // The admin moves the line AFTER staging. The staged note is not re-rendered.
      const other = PLACEMENTS[(PLACEMENTS.indexOf(placement) + 1) % 4];
      await saveLine(db, 'roland', 'fluoride', FLUORIDE, other);
      const after = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q('roland'));
      const still = after.body.visit.stagedWrites.find((w) => w.kind === 'note');
      assert.deepEqual(still.preview, row.preview);

      assert.deepEqual(client.writes, [], 'nothing reaches Open Dental before the human Send');
      const sent = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/send' + Q('roland'), {
        body: { confirm: [{ kind: 'note', previewFingerprint: still.previewFingerprint }] },
      });
      assert.equal(sent.status, 200, JSON.stringify(sent.body));
      const writes = client.writes.filter((w) => w[2] === '/procedurelogs/GroupNote');
      assert.equal(writes.length, 1, 'one note, on the human Send');
      assert.equal(writes[0][3].Note, row.preview.join('\n'), 'sent bytes == preview');
    } finally {
      await app.close();
    }
  });
}
