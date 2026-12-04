'use strict';

/**
 * TE-3b — an office's own CHOICES for a fill-in, and the save-time LABEL
 * rules, end to end through the REAL routes and the REAL composer.
 *
 *   1. The save route refuses every choice rule by the SHARED rules it parses
 *      with (too many, none, empty, the same ignoring case, too long, not plain
 *      one-line, on a typed fill-in), and refuses a choice the Open Dental-safe
 *      check would rewrite. Nothing is stored.
 *   2. Edited choices, end to end: the effective template the visit form is
 *      handed offers exactly them (effectiveOptions); a pick from them is
 *      stored on the slip and printed in the staged preview; preview == staged
 *      bytes; zero Open Dental writes. A stored pick that is no longer a choice
 *      is not printed.
 *   3. The label rules are refused at SAVE (route and store), but a STORED
 *      template that breaks them still loads, composes and stages.
 *   4. Rollback: a Reset (or restoring a version without `options`) clears them.
 *
 * No Open Dental write anywhere: staging only. Synthetic data only: roland
 * test patient 12827. Synthetic staff: "Avery Example".
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const store = require('../../services/hyg/noteTemplateStore');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');

const { useSyntheticStaff } = require('../../config/hygStaff.fixture');
useSyntheticStaff();

const DATE = '2026-09-08';
const VT = 'adult_prophy_recall';
const BASE = '/api/hyg/note-templates';
const Q = (office) => `?office=${office}&date=${DATE}`;
const shipped = (vt) => contract.NOTE_TEMPLATES[vt].lines.map((l) => ({ ...l }));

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

/** The recall template with the plaque fill-in's choices set. */
function withPlaqueChoices(options) {
  return shipped(VT).map((l) => (l.t === 'control' && l.id === 'plaque' ? { ...l, options } : l));
}

/** The recall template with one control relabelled. */
function relabel(id, label) {
  return shipped(VT).map((l) => (l.t === 'control' && l.id === id ? { ...l, label } : l));
}

const post = (app, lines) => api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines } });

async function saveAsAdmin(db, lines) {
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    return await post(admin, lines);
  } finally {
    await admin.close();
  }
}

async function openWithSlip(app, extra) {
  const open = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/open' + Q('roland'));
  assert.equal(open.status, 200, JSON.stringify(open.body));
  const slip = { ...open.body.visit.slip, visitType: VT, visitTypeSource: 'manual', doneToday: ['prophy'], ...extra };
  const saved = await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q('roland'), { body: { slip } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  return saved.body.visit;
}

const stageNote = (app) =>
  api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q('roland'), { body: { kind: 'note' } });

// ── 1. refusals ──────────────────────────────────────────────────────────────

test('the choice rules: refused by the SHARED schema/rules the route uses, and by the route (400, nothing stored)', async () => {
  const bad = [
    ['13 choices', withPlaqueChoices(Array.from({ length: 13 }, (_, i) => `Grade ${i + 1}`))],
    ['no choices', withPlaqueChoices([])],
    ['an empty choice', withPlaqueChoices(['Light', ''])],
    ['a choice of spaces', withPlaqueChoices(['Light', '  '])],
    ['the same twice, ignoring case', withPlaqueChoices(['Light', 'LIGHT'])],
    ['a leading space (fix round 1, F5)', withPlaqueChoices(['Light', ' Heavy'])],
    ['a trailing space (fix round 1, F5)', withPlaqueChoices(['Light', 'Heavy '])],
    ['over 60 characters', withPlaqueChoices(['x'.repeat(61)])],
    ['a curly quote', withPlaqueChoices(['Patient’s'])],
    ['a line break', withPlaqueChoices(['Light\nHeavy'])],
    ['a tab', withPlaqueChoices(['Light\tHeavy'])],
  ];
  for (const [name, lines] of bad) {
    assert.equal(contract.NoteTemplateSaveRequestSchema.safeParse({ lines }).success, false, name);
  }
  // On a typed fill-in: the schema admits the shape, templateProblems names it.
  const typed = [...shipped(VT), { t: 'control', id: 'anesthetic', options: ['Septocaine'] }];
  assert.equal(contract.NoteTemplateSaveRequestSchema.safeParse({ lines: typed }).success, true);
  assert.deepEqual(contract.templateProblems(VT, typed).map((p) => p.code), ['CONTROL_OPTIONS_NOT_ALLOWED']);

  const db = new FakeHygDb();
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    for (const [name, lines] of bad) {
      const res = await post(admin, lines);
      assert.equal(res.status, 400, `${name}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.code, 'INVALID_BODY', name);
    }
    const res = await post(admin, typed);
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.code, 'NOTE_TEMPLATE_INVALID');
    assert.deepEqual(res.body.problems, ['CONTROL_OPTIONS_NOT_ALLOWED']);
    assert.equal(db.hyg_note_templates.length, 0, 'nothing stored');
  } finally {
    await admin.close();
  }
});

test('a choice Open Dental would not receive unchanged is refused by the save route; templateWording carries choices', async () => {
  const { sanitizeForOd } = require('../../utils/sanitizeForOd');
  // templateWording is what the route runs sanitizeForOd over: it now holds every choice.
  const words = contract.templateWording(withPlaqueChoices(['Light', 'Heavier build-up']));
  assert.ok(words.includes('Light') && words.includes('Heavier build-up'));

  // Every character the platform sanitizer rewrites, in a choice: the route
  // refuses it (400) and stores nothing. The shared schema's plain one-line
  // rule is what answers first (INVALID_BODY), before the route's own
  // NOTE_TEMPLATE_NOT_OD_SAFE step, exactly as for a label since TE-3a.
  const rewritten = ['\u2018', '\u2019', '\u201C', '\u201D', '\u2013', '\u2014', '\u2026', '\u2022', '\u00A0', '\u200B'];
  const db = new FakeHygDb();
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    for (const ch of rewritten) {
      const choice = `Heavy${ch}build-up`;
      assert.notEqual(sanitizeForOd(choice), choice, `the sanitizer rewrites U+${ch.charCodeAt(0).toString(16)}`);
      const res = await post(admin, withPlaqueChoices(['Light', choice]));
      assert.equal(res.status, 400, `U+${ch.charCodeAt(0).toString(16)}: ${JSON.stringify(res.body)}`);
      assert.match(res.body.error, /plain keyboard characters/);
    }
    assert.equal(db.hyg_note_templates.length, 0, 'nothing stored');
  } finally {
    await admin.close();
  }
  // And every schema-valid (printable ASCII) choice passes the sanitizer unchanged.
  for (let c = 0x20; c < 0x7f; c += 1) {
    const ch = String.fromCharCode(c);
    assert.equal(sanitizeForOd(`a${ch}b`), `a${ch}b`);
  }
});

// ── 2. end to end ────────────────────────────────────────────────────────────

test('edited choices, end to end: offered, stored, printed in the staged preview; preview == staged bytes; zero OD writes', async () => {
  const db = new FakeHygDb();
  const client = od();
  const lines = withPlaqueChoices(['Light', 'Heavy build-up']);
  const saved = await saveAsAdmin(db, lines);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(saved.body.template.lines, lines, 'read back exactly as sent');

  const app = await bootHygApp({ db, od: client });
  try {
    // What the visit form is handed, and what it offers from it.
    const got = await api(app.baseUrl, 'GET', `${BASE}?office=roland`);
    assert.equal(got.status, 200, JSON.stringify(got.body));
    const eff = got.body.templates.find((t) => t.visitType === VT);
    assert.deepEqual(contract.effectiveOptions(VT, 'plaque', eff.lines), ['Light', 'Heavy build-up']);
    assert.deepEqual(contract.effectiveOptions(VT, 'calculus', eff.lines), contract.NOTE_CONTROLS.calculus.options);

    const visit = await openWithSlip(app, { noteFields: { plaque: { grades: ['Heavy build-up'], detail: 'synthetic detail' } } });
    assert.deepEqual(visit.slip.noteFields.plaque, { grades: ['Heavy build-up'], detail: 'synthetic detail' });

    const writesBefore = client.writes.length;
    const staged = await stageNote(app);
    assert.equal(staged.status, 201, JSON.stringify(staged.body));
    const note = staged.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.ok(note.preview.includes('Plaque: Heavy build-up synthetic detail'), note.preview.join('\n'));
    const stored = db.hyg_staged_write.find((w) => w.kind === 'note');
    assert.equal(stored.payload.text, note.preview.join('\n'), 'preview == staged bytes');
    assert.equal(stored.payload.noteTemplateRef, `${VT}:v1`);
    assert.equal(client.writes.length, writesBefore, 'staging writes nothing to Open Dental');
  } finally {
    await app.close();
  }
});

test('a stored pick that is no longer one of the choices stages without error and is not printed', async () => {
  const db = new FakeHygDb();
  const saved = await saveAsAdmin(db, withPlaqueChoices(['Light', 'Heavy']));
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const app = await bootHygApp({ db, od: od() });
  try {
    await openWithSlip(app, { noteFields: { plaque: { grades: ['Minimal'], detail: '' }, calculus: { grades: ['Slight'], detail: '' } } });
    const staged = await stageNote(app);
    assert.equal(staged.status, 201, JSON.stringify(staged.body));
    const preview = staged.body.visit.stagedWrites.find((w) => w.kind === 'note').preview;
    assert.ok(preview.includes('Plaque: '), preview.join('\n'));
    assert.ok(!preview.some((l) => l.startsWith('Plaque: Minimal')), 'never printed as if it were current');
    assert.ok(preview.includes('Calculus: Slight'), 'a valid pick on a CareIN-choice row prints as before');
  } finally {
    await app.close();
  }
});

// ── 3. the label rules ───────────────────────────────────────────────────────

test('the label rules are refused at SAVE, by the route and the store, with their codes', async () => {
  const cases = [
    ['surrounding space', relabel('plaque', 'Plaque level '), ['LABEL_SPACES']],
    ['trailing colon', relabel('plaque', 'Plaque level:'), ['LABEL_TRAILING_COLON']],
    ['duplicate effective label, ignoring case', relabel('calculus', 'PLAQUE'), ['LABEL_DUPLICATED']],
    [
      'a typed box duplicating a fill-in',
      shipped(VT).map((l) => (l.t === 'free' ? { ...l, label: 'Mallampati' } : l)),
      ['LABEL_DUPLICATED'],
    ],
  ];
  const db = new FakeHygDb();
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    for (const [name, lines, codes] of cases) {
      assert.deepEqual(contract.templateSaveProblems(VT, lines).map((p) => p.code), codes, name);
      assert.deepEqual(contract.templateProblems(VT, lines), [], `${name}: not a load-path problem`);
      const res = await post(admin, lines);
      assert.equal(res.status, 400, `${name}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.code, 'NOTE_TEMPLATE_INVALID', name);
      assert.deepEqual(res.body.problems, codes, name);
      // The store refuses too, should anything call it directly.
      const direct = await store.save(db, { office: 'roland', visitType: VT, lines, actor: 'avery.example@carein.ai' });
      assert.equal(direct.ok, false, name);
      assert.deepEqual(direct.codes, codes, name);
    }
    assert.equal(db.hyg_note_templates.length, 0, 'nothing stored');
  } finally {
    await admin.close();
  }
});

test('every SHIPPED template passes both rule sets untouched', () => {
  for (const vt of contract.VISIT_TYPES) {
    assert.deepEqual(contract.templateProblems(vt, contract.NOTE_TEMPLATES[vt].lines), [], vt);
    assert.deepEqual(contract.templateSaveProblems(vt, contract.NOTE_TEMPLATES[vt].lines), [], vt);
  }
});

test('a STORED template that breaks the label rules still loads, composes and stages', async () => {
  const db = new FakeHygDb();
  const client = od();
  // Stored before the rules existed: a trailing colon and two "Plaque" labels.
  const lines = relabel('calculus', 'Plaque:').map((l) => (l.t === 'control' && l.id === 'bleeding' ? { ...l, label: 'plaque' } : l));
  assert.deepEqual(contract.templateSaveProblems(VT, lines).map((p) => p.code).sort(), ['LABEL_DUPLICATED', 'LABEL_TRAILING_COLON']);
  db.hyg_note_templates.push({
    template_id: 'tpl-planted',
    office_id: 'roland',
    visit_type: VT,
    version: 1,
    action: 'save',
    lines,
    restored_from_version: null,
    copied_from_office: null,
    created_at: new Date(),
    created_by: 'avery.example@carein.ai',
  });

  const eff = await store.effectiveTemplate(db, 'roland', VT);
  assert.equal(eff.ok, true, JSON.stringify(eff));
  assert.equal(eff.source, 'office');

  const app = await bootHygApp({ db, od: client });
  try {
    await openWithSlip(app, { noteFields: { calculus: { grades: ['Slight'], detail: '' }, bleeding: { grades: ['None'], detail: '' } } });
    const writesBefore = client.writes.length;
    const staged = await stageNote(app);
    assert.equal(staged.status, 201, JSON.stringify(staged.body));
    const note = staged.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.ok(note.preview.includes('Plaque:: Slight'), note.preview.join('\n'));
    assert.ok(note.preview.includes('plaque: None'), note.preview.join('\n'));
    assert.equal(db.hyg_staged_write.find((w) => w.kind === 'note').payload.text, note.preview.join('\n'));
    assert.equal(client.writes.length, writesBefore, 'zero Open Dental writes');
    // Restoring it is allowed too (restore uses the load rules), so an office is never locked out of its own history.
    const admin = await bootHygApp({ role: 'admin', db });
    try {
      const fix = await post(admin, shipped(VT));
      assert.equal(fix.status, 200, JSON.stringify(fix.body));
      const back = await api(admin.baseUrl, 'POST', `${BASE}/${VT}/restore?office=roland`, { body: { version: 1 } });
      assert.equal(back.status, 200, JSON.stringify(back.body));
    } finally {
      await admin.close();
    }
  } finally {
    await app.close();
  }
});

// ── 4. rollback ──────────────────────────────────────────────────────────────

test('rollback: Reset, or restoring an earlier version without `options`, leaves no `options` in the effective template', async () => {
  const db = new FakeHygDb();
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    const v1 = await post(admin, relabel('plaque', 'Plaque level'));
    assert.equal(v1.status, 200, JSON.stringify(v1.body));
    const v2 = await post(admin, withPlaqueChoices(['Light', 'Heavy']));
    assert.equal(v2.status, 200, JSON.stringify(v2.body));
    const has = (t) => t.lines.some((l) => l.t === 'control' && 'options' in l);
    assert.equal(has(v2.body.template), true);

    const restored = await api(admin.baseUrl, 'POST', `${BASE}/${VT}/restore?office=roland`, { body: { version: 1 } });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));
    assert.equal(has(restored.body.template), false);

    await post(admin, withPlaqueChoices(['Light', 'Heavy']));
    const reset = await api(admin.baseUrl, 'POST', `${BASE}/${VT}/reset?office=roland`, { body: {} });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal(reset.body.template.source, 'shipped');
    assert.equal(has(reset.body.template), false);
  } finally {
    await admin.close();
  }
});

// ── fix round 1: ONE RULE EVERYWHERE ─────────────────────────────────────────

/** Stage the note for whatever the slip says now; return its preview text. */
async function stagedText(app, db) {
  const staged = await stageNote(app);
  assert.equal(staged.status, 201, JSON.stringify(staged.body));
  const note = staged.body.visit.stagedWrites.find((w) => w.kind === 'note');
  const stored = db.hyg_staged_write.filter((w) => w.kind === 'note').at(-1);
  assert.equal(stored.payload.text, note.preview.join('\n'), 'preview == staged bytes');
  return note.preview.join('\n');
}

async function putSlip(app, patch) {
  const cur = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q('roland'));
  const slip = { ...cur.body.visit.slip, ...patch };
  const saved = await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q('roland'), { body: { slip } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  return saved.body.visit;
}

test('F1 visit-type switch: a pick from Adult Prophy own choices, carried to Perio Maint (CareIN choices), is not printed; the form helper names it; zero OD writes', async () => {
  const db = new FakeHygDb();
  const client = od();
  assert.equal((await saveAsAdmin(db, withPlaqueChoices(['Light', 'Heavy']))).status, 200);
  const app = await bootHygApp({ db, od: client });
  try {
    await openWithSlip(app, { noteFields: { plaque: { grades: ['Light'], detail: 'synthetic detail' } } });
    const writesBefore = client.writes.length;
    assert.ok((await stagedText(app, db)).includes('Plaque: Light synthetic detail'), 'valid on Adult Prophy');

    const visit = await putSlip(app, { visitType: 'perio_maint', visitTypeSource: 'manual' });
    assert.deepEqual(visit.slip.noteFields.plaque, { grades: ['Light'], detail: 'synthetic detail' }, 'the slip still holds it');
    // What the visit form shows for that row: the effective template the server hands it.
    const got = await api(app.baseUrl, 'GET', `${BASE}?office=roland`);
    const pm = got.body.templates.find((t) => t.visitType === 'perio_maint');
    const lines = pm.source === 'office' ? pm.lines : undefined;
    assert.deepEqual(contract.droppedGrades('perio_maint', 'plaque', visit.slip.noteFields.plaque, lines), ['Light'], 'the form names it');

    const text = await stagedText(app, db);
    assert.ok(text.includes('Plaque: synthetic detail'), text);
    assert.ok(!/Plaque: Light/.test(text), 'never printed on a type whose choices do not include it');
    assert.equal(client.writes.length, writesBefore, 'zero Open Dental writes');
  } finally {
    await app.close();
  }
});

test('F1 Reset and "Use CareIN\'s choices": a pick from the removed own list is no longer printed', async () => {
  for (const after of ['reset', 'use_careins_choices']) {
    const db = new FakeHygDb();
    const client = od();
    assert.equal((await saveAsAdmin(db, withPlaqueChoices(['Light', 'Heavy']))).status, 200);
    const app = await bootHygApp({ db, od: client });
    try {
      await openWithSlip(app, { noteFields: { plaque: { grades: ['Light'], detail: '' } } });
      assert.ok((await stagedText(app, db)).includes('Plaque: Light'), after);
      const admin = await bootHygApp({ role: 'admin', db });
      try {
        const res =
          after === 'reset'
            ? await api(admin.baseUrl, 'POST', `${BASE}/${VT}/reset?office=roland`, { body: {} })
            : await post(admin, shipped(VT)); // the editor's save after "Use CareIN's choices": no `options`
        assert.equal(res.status, 200, JSON.stringify(res.body));
      } finally {
        await admin.close();
      }
      const writesBefore = client.writes.length;
      const text = await stagedText(app, db);
      assert.ok(text.split('\n').includes('Plaque: '), `${after}: ${text}`);
      assert.ok(!/Plaque: Light/.test(text), after);
      assert.equal(client.writes.length, writesBefore, 'zero Open Dental writes');
    } finally {
      await app.close();
    }
  }
});

test('F1 exemptions through the real composer: the doctor and a typed fill-in print what is stored', () => {
  const slip = {
    visitType: VT,
    noteFields: {
      drs: { grades: ['Drew Example'], detail: '' },
      anesthetic: { grades: ['Stored value'], detail: '2 carps synthetic' },
      plaque: { grades: ['Minimal'], detail: '' },
    },
    doneToday: [],
  };
  const lines = [...shipped(VT), { t: 'control', id: 'anesthetic' }];
  const out = require('../../services/hyg/stagedWriteComposer').noteTemplateLines({ slip }, [], lines);
  assert.ok(out.some((l) => l.includes('Dr. Drew Example performed')), out.join('\n'));
  assert.ok(out.includes('Anesthetic: Stored value 2 carps synthetic'), out.join('\n'));
  assert.ok(out.includes('Plaque: Minimal'), 'a valid built-in pick prints unchanged');
});
