'use strict';

/**
 * TE-3a — fill-ins and typed boxes added, removed and renamed in an office's
 * saved template, end to end through the REAL routes and the REAL composer.
 *
 *   1. ADDED: a fill-in the SHIPPED template of the visit type does not have
 *      (OH on Adult Prophy Recall) is saved, the slip stores its answer (the
 *      slip's noteFields is a record keyed by any id; nothing strips it per
 *      visit type), and the staged note prints it under its renamed label.
 *   2. REMOVED: a fill-in and a typed box dropped from the template; a slip
 *      that still holds answers for both stages without error and prints
 *      neither.
 *   3. RENAMED: the wording rules for a fill-in's and a typed box's label are
 *      the SERVER's (NoteTemplateLinesSchema + sanitizeForOd in the save route):
 *      blank, non-ASCII, multi-line and over-long labels are refused 400 and
 *      nothing is stored.
 *
 * No Open Dental write anywhere: staging only. Synthetic data only: roland
 * test patient 12827. Synthetic staff: "Avery Example".
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const composer = require('../../services/hyg/stagedWriteComposer');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');

const { useSyntheticStaff } = require('../../config/hygStaff.fixture');
useSyntheticStaff();

const DATE = '2026-09-08';
const VT = 'adult_prophy_recall';
const BASE = '/api/hyg/note-templates';
const Q = (office) => `?office=${office}&date=${DATE}`;
const shipped = (vt) => contract.NOTE_TEMPLATES[vt].lines;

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

/** The recall template with OH ADDED under the P: line's blank, renamed. */
function withOh() {
  const lines = shipped(VT).map((l) => ({ ...l }));
  const at = lines.findIndex((l) => l.t === 'control');
  lines.splice(at, 0, { t: 'control', id: 'oh', label: 'Oral hygiene' });
  return lines;
}

/** The recall template with the Mallampati fill-in and the RTC typed box REMOVED. */
function withoutMallampatiAndRtc() {
  return shipped(VT).filter(
    (l) => !(l.t === 'control' && l.id === 'mallampati') && !(l.t === 'free' && l.field === 'rtc'),
  );
}

async function saveAsAdmin(db, lines, vt = VT) {
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    return await api(admin.baseUrl, 'POST', `${BASE}/${vt}?office=roland`, { body: { lines } });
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

test('the premise: OH is NOT in the shipped Adult Prophy Recall template, and the shared rules accept adding it', () => {
  assert.equal(contract.controlsFor(VT).includes('oh'), false);
  assert.deepEqual(contract.templateProblems(VT, withOh()), []);
  assert.equal(contract.controlsFor(VT, withOh()).includes('oh'), true, 'the visit form asks for it');
});

test('ADDED: the slip keeps the answer for a fill-in only the office template has, and the staged note prints it', async () => {
  const db = new FakeHygDb();
  const client = od();
  const saved = await saveAsAdmin(db, withOh());
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(saved.body.template.lines, withOh(), 'read back exactly as sent');

  const app = await bootHygApp({ db, od: client });
  try {
    const visit = await openWithSlip(app, { noteFields: { oh: { grades: ['Good'], detail: 'synthetic detail' } } });
    assert.deepEqual(visit.slip.noteFields.oh, { grades: ['Good'], detail: 'synthetic detail' }, 'the slip stored it');
    const reread = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q('roland'));
    assert.deepEqual(reread.body.visit.slip.noteFields.oh, { grades: ['Good'], detail: 'synthetic detail' }, 'and reads it back');

    const writesBefore = client.writes.length;
    const staged = await stageNote(app);
    assert.equal(staged.status, 201, JSON.stringify(staged.body));
    const note = staged.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.ok(note.preview.includes('Oral hygiene: Good synthetic detail'), note.preview.join('\n'));
    // Where it was put: directly above the first fill-in the template already had.
    const at = note.preview.indexOf('Oral hygiene: Good synthetic detail');
    assert.match(note.preview[at + 1], /^Perio: /);
    const stored = db.hyg_staged_write.find((w) => w.kind === 'note');
    assert.equal(stored.payload.text, note.preview.join('\n'), 'preview == staged bytes');
    assert.equal(stored.payload.noteTemplateRef, `${VT}:v1`);
    assert.equal(client.writes.length, writesBefore, 'staging writes nothing to Open Dental');
  } finally {
    await app.close();
  }
});

test('ADDED, through the composer directly: the same lines print the answer; without the template they do not', () => {
  const slip = {
    visitType: VT,
    noteFields: { oh: { grades: ['Fair'], detail: '' } },
    doneToday: [],
  };
  const withTpl = composer.noteTemplateLines({ slip }, [], withOh());
  assert.ok(withTpl.includes('Oral hygiene: Fair'), withTpl.join('\n'));
  const shippedNote = composer.noteTemplateLines({ slip }, []);
  assert.ok(!shippedNote.some((l) => /Oral hygiene|^OH:/.test(l)), 'the shipped note never prints it');
});

test('REMOVED: a slip still holding answers for a removed fill-in and typed box stages without error and prints neither', async () => {
  const db = new FakeHygDb();
  const saved = await saveAsAdmin(db, withoutMallampatiAndRtc());
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  const app = await bootHygApp({ db, od: od() });
  try {
    const visit = await openWithSlip(app, {
      noteFields: { mallampati: { grades: ['Class 2'], detail: '' }, plaque: { grades: ['Minimal'], detail: '' } },
      rtc: '6 mo synthetic recall',
    });
    assert.deepEqual(visit.slip.noteFields.mallampati, { grades: ['Class 2'], detail: '' }, 'the stored answer is kept, harmlessly');
    const staged = await stageNote(app);
    assert.equal(staged.status, 201, JSON.stringify(staged.body));
    const text = staged.body.visit.stagedWrites.find((w) => w.kind === 'note').preview.join('\n');
    assert.ok(!/Mallampati/.test(text), text);
    assert.ok(!/Class 2/.test(text), text);
    assert.ok(!/RTC:/.test(text), text);
    assert.ok(!/6 mo synthetic recall/.test(text), text);
    assert.ok(text.includes('Plaque: Minimal'), 'the fill-ins that stay still print');
  } finally {
    await app.close();
  }
});

test("RENAMED: a label that breaks the wording rules is refused by the SERVER's rules, and nothing is stored", async () => {
  const relabel = (fn) => shipped(VT).map((l) => fn({ ...l }));
  const controlLabel = (label) => relabel((l) => (l.t === 'control' && l.id === 'plaque' ? { ...l, label } : l));
  const freeLabel = (label) => relabel((l) => (l.t === 'free' && l.field === 'rtc' ? { ...l, label } : l));
  const bad = [
    ['fill-in: curly quote', controlLabel('Plaque’s level')],
    ['fill-in: long dash', controlLabel('Plaque — level')],
    ['fill-in: line break', controlLabel('Plaque\nlevel')],
    ['fill-in: tab', controlLabel('Plaque\tlevel')],
    ['fill-in: empty string (the editor removes the label instead)', controlLabel('')],
    ['fill-in: spaces only', controlLabel('   ')],
    ['fill-in: too long', controlLabel('x'.repeat(contract.NOTE_TEMPLATE_TEXT_MAX + 1))],
    ['typed box: empty', freeLabel('')],
    ['typed box: spaces only', freeLabel('  ')],
    ['typed box: long dash', freeLabel('Return — when')],
    ['typed box: line break', freeLabel('Return\nwhen')],
  ];
  // The shared rule the route parses every save with.
  for (const [name, lines] of bad) {
    assert.equal(contract.NoteTemplateSaveRequestSchema.safeParse({ lines }).success, false, name);
  }
  // And the route itself.
  const db = new FakeHygDb();
  const admin = await bootHygApp({ role: 'admin', db });
  try {
    for (const [name, lines] of bad) {
      const res = await api(admin.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines } });
      assert.equal(res.status, 400, `${name}: ${JSON.stringify(res.body)}`);
    }
    assert.equal(db.hyg_note_templates.length, 0, 'nothing stored');
    // A plain rename and a fill-in with NO label (the built-in prints) are both fine.
    const ok = controlLabel('Plaque level').map((l) => (l.t === 'control' && l.id === 'calculus' ? { t: 'control', id: 'calculus' } : l));
    const res = await api(admin.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body: { lines: ok } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const back = res.body.template.lines.find((l) => l.t === 'control' && l.id === 'calculus');
    assert.equal('label' in back, false, 'no label property is stored for an unlabelled fill-in');
  } finally {
    await admin.close();
  }
});

test('the label of a fill-in and of a typed box is in templateWording, so the save route runs sanitizeForOd over it', () => {
  const lines = [
    { t: 'control', id: 'oh', label: 'Oral hygiene' },
    { t: 'control', id: 'plaque' },
    { t: 'free', field: 'rtc', label: 'Return' },
  ];
  assert.deepEqual(contract.templateWording(lines), ['Oral hygiene', 'Return']);
});
