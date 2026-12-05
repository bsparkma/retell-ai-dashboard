'use strict';

/**
 * What a staged unit read from the SLIP and from the TREATMENT ITEMS
 * (`slipAnswersDigest` / reason `slip_answers`, `treatmentItemsDigest` / reason
 * `treatment_items`).
 *
 * THE DEFECT: a hygienist stages the note, then edits Patient concerns,
 * Findings, RTC, a graded row or another slip answer the note prints — or adds,
 * edits or removes a treatment item. Nothing marked the staged note out of
 * date, so the words she approved were sent and her later edit never reached
 * the chart.
 *
 *   1. ONE FUNCTION: the digest on a staged payload is the digest the
 *      staleness check recomputes, on the template note and the generic one.
 *   2. NO MISSED CHANGE: for every visit type and a matrix of slip edits,
 *      whenever the composed note prints differently the digest differs.
 *   3. NO-OPS ARE NOT CHANGES: the same answers in another key order, through
 *      the slip schema again, with an empty graded row present or absent, with
 *      trailing spaces the note trims, or with an edit to something the note
 *      does not print, give the same digest.
 *   4. WHAT IS NOT IN IT: the medical history, the Additional notes box and
 *      existing treatment keep their own digests; the office template and the
 *      office's own note lines do not move it.
 *   5. THE ORDER OF REASONS is pinned: existing_tx, medical_history,
 *      additional_notes, note_template, slip_answers, treatment_items.
 *   6. A note staged before a digest existed is not compared for it.
 *   7. The Router and the TC handoff.
 *   8. TREATMENT ITEMS: added, edited, removed or reordered marks the note out
 *      of date; an item saved again unchanged, or a field no line prints, does
 *      not.
 *
 * Synthetic data only: roland 12827 is the staging fixture.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const composer = require('./stagedWriteComposer');
const existingTxStale = require('./existingTxStale');
const contract = require('../../hyg/contract.gen.cjs');
const { sanitizeForOd } = require('../../utils/sanitizeForOd');

const ACTOR = 'hygienist@carein.ai';
const NONE = { status: 'loaded', items: [] };

function visit(slip = {}, items = []) {
  return {
    visitId: 'visit-0001',
    office: 'roland',
    aptNum: 900001,
    patNum: 12827,
    visitDate: '2026-09-08',
    slip: contract.HygSlipSchema.parse({ ...contract.emptySlip(), ...slip }),
    items,
    stagedWrites: [],
  };
}

function compose(kind, v, extra = {}) {
  return composer.compose(kind, { visit: v, items: v.items, actor: ACTOR, signature: [], existingTx: NONE, ...extra });
}

/** A staged row, as existingTxStale.staleReason reads one, from a composed write. */
function stagedRow(kind, composed) {
  const p = composed.payload;
  return {
    kind,
    existingTxDigest: p.existingTxDigest || null,
    medicalHistoryDigest: p.medicalHistoryDigest || null,
    additionalNotesDigest: p.additionalNotesDigest || null,
    noteTemplateRef: p.noteTemplateRef || null,
    slipAnswersDigest: p.slipAnswersDigest || null,
    treatmentItemsDigest: p.treatmentItemsDigest || null,
    preview: composed.preview,
  };
}

const reason = (row, v, extra = {}) => existingTxStale.staleReason(row, { visit: v, existingTx: NONE, ...extra });

/** A filled slip for one visit type — every answer the note can print has a value. */
function filled(visitType) {
  return {
    visitType,
    visitTypeSource: visitType ? 'manual' : null,
    noteFields: {
      ste: { grades: ['WNL'], detail: '' },
      hte: { grades: ['WNL'], detail: '' },
      drs: { grades: ['Dr. Synthetic'], detail: '' },
      calculus: { grades: ['Slight'], detail: 'Lower ant' },
      plaque: { grades: ['Moderate'], detail: '' },
      bleeding: { grades: ['Minimal'], detail: '' },
      perioClass: { grades: ['Mild'], detail: '' },
    },
    patientConcerns: 'Synthetic concern',
    hygieneFindings: 'Synthetic finding',
    rtc: '6 mo',
    doneToday: visitType === 'laser' ? ['prophy', 'laser-ur'] : ['prophy'],
    xrayTypes: ['BW-4', 'PA'],
    paDetails: 'Tooth 30, synthetic reason',
    productsDispensed: ['Synthetic paste'],
    nextVisit: { type: 'Prophy', intervalMonths: 6, lengthMin: 60, withDoctor: false },
    perioChartUpdated: 'yes',
    srpQuads: visitType === 'srp' ? [1, 2] : [],
    doneTodayNote: 'Synthetic done-today note',
    examStatus: 'completed',
    perioStage: 'gingivitis',
    perioGrade: 'a',
    recareScheduled: 'yes',
    txEnteredInOd: 'no',
    frontDeskNote: 'Synthetic front desk note',
    financialNote: 'Synthetic financial note',
  };
}

// Every pick in `filled` and in EDITS is one of the row's REAL choices
// (contract.NOTE_CONTROLS): since TE-3b a stored pick that is not among a row's
// current choices is not printed, and a matrix of picks nothing prints would
// prove nothing. The pick-that-is-not-a-choice case has its own test below.

/**
 * One edit per family the note can read. `[name, (slip) => edited slip]`.
 * Every one changes an ANSWER; none touches the medical history, the
 * Additional notes box or anything else with its own digest.
 */
const EDITS = [
  ['a graded answer (grade)', (s) => ({ ...s, noteFields: { ...s.noteFields, calculus: { grades: ['Heavy'], detail: 'Lower ant' } } })],
  ['a graded answer (detail)', (s) => ({ ...s, noteFields: { ...s.noteFields, calculus: { grades: ['Slight'], detail: 'U post' } } })],
  ['a graded answer (cleared)', (s) => ({ ...s, noteFields: { ...s.noteFields, plaque: { grades: [], detail: '' } } })],
  ['the examining doctor', (s) => ({ ...s, noteFields: { ...s.noteFields, drs: { grades: ['Dr. Other'], detail: '' } } })],
  ['STE', (s) => ({ ...s, noteFields: { ...s.noteFields, ste: { grades: ['Inflammation/bleeding Mild'], detail: 'left buccal' } } })],
  ['patient concerns', (s) => ({ ...s, patientConcerns: 'A different synthetic concern' })],
  ['patient concerns (cleared)', (s) => ({ ...s, patientConcerns: '' })],
  ['findings', (s) => ({ ...s, hygieneFindings: 'A different synthetic finding' })],
  ['RTC', (s) => ({ ...s, rtc: '3 mo' })],
  ['done today (added)', (s) => ({ ...s, doneToday: [...s.doneToday, 'fluoride'] })],
  ['done today (removed)', (s) => ({ ...s, doneToday: [] })],
  ['done today (laser area)', (s) => ({ ...s, doneToday: [...s.doneToday, 'laser-ll'] })],
  ['x-rays (added)', (s) => ({ ...s, xrayTypes: [...s.xrayTypes, 'PANO'] })],
  ['x-rays (PAs removed)', (s) => ({ ...s, xrayTypes: ['BW-4'] })],
  ['PA details', (s) => ({ ...s, paDetails: 'Tooth 14, another synthetic reason' })],
  ['products dispensed', (s) => ({ ...s, productsDispensed: ['Synthetic paste', 'Synthetic rinse'] })],
  ['the recall interval', (s) => ({ ...s, nextVisit: { ...s.nextVisit, intervalMonths: 3 } })],
  ['the recall interval (cleared)', (s) => ({ ...s, nextVisit: { ...s.nextVisit, intervalMonths: null } })],
  ['perio chart updated', (s) => ({ ...s, perioChartUpdated: 'no' })],
  ['perio chart updated (cleared)', (s) => ({ ...s, perioChartUpdated: null })],
  ['SRP quads', (s) => (s.visitType === 'srp' ? { ...s, srpQuads: [1, 2, 3] } : s)],
  // The generic note's own lines.
  ['the done-today note', (s) => ({ ...s, doneTodayNote: 'Another synthetic done-today note' })],
  ['the exam status', (s) => ({ ...s, examStatus: 'not_due' })],
  ['the perio stage', (s) => ({ ...s, perioStage: 'health' })],
  ['the perio grade', (s) => ({ ...s, perioGrade: 'b' })],
  ['the next visit type', (s) => ({ ...s, nextVisit: { ...s.nextVisit, type: 'Perio maint' } })],
  ['the next visit length', (s) => ({ ...s, nextVisit: { ...s.nextVisit, lengthMin: 90 } })],
  ['with the doctor', (s) => ({ ...s, nextVisit: { ...s.nextVisit, withDoctor: true } })],
  ['recare scheduled', (s) => ({ ...s, recareScheduled: 'no' })],
  ['treatment entered in OD', (s) => ({ ...s, txEnteredInOd: null })],
  ['the front desk note', (s) => ({ ...s, frontDeskNote: 'Another synthetic front desk note' })],
  ['the financial note', (s) => ({ ...s, financialNote: 'Another synthetic financial note' })],
];

// ─────────────────────────────────────────────────────────────────────────────
// 1. One function
// ─────────────────────────────────────────────────────────────────────────────

test('every staged note carries the digest the staleness check recomputes, on both notes', () => {
  for (const visitType of [null, ...contract.VISIT_TYPES]) {
    const v = visit(filled(visitType));
    const out = compose('note', v);
    assert.match(out.payload.slipAnswersDigest, /^[0-9a-f]{64}$/, String(visitType));
    assert.equal(out.payload.slipAnswersDigest, composer.slipAnswersDigest('note', v.slip), String(visitType));
    assert.equal(reason(stagedRow('note', out), v), null, `${visitType}: current the moment it is staged`);
  }
  // An empty slip too: "nothing answered" is a state, and it has a digest.
  const empty = compose('note', visit());
  assert.match(empty.payload.slipAnswersDigest, /^[0-9a-f]{64}$/);
  // The Router carries its OWN — what the Router reads is not what the note reads.
  for (const visitType of [null, 'adult_prophy_recall']) {
    const v = visit(filled(visitType));
    const router = compose('router', v).payload;
    assert.equal(router.slipAnswersDigest, composer.slipAnswersDigest('router', v.slip));
    assert.notEqual(router.slipAnswersDigest, compose('note', v).payload.slipAnswersDigest, String(visitType));
  }
});

test('the staged payload with the digest passes the send\'s strict note schema, and so does one without it', () => {
  const { PAYLOAD_SCHEMAS } = require('./sendVisit');
  const out = compose('note', visit(filled('adult_prophy_recall')));
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse(out.payload).success, true);
  const { slipAnswersDigest: _dropped, ...legacy } = out.payload;
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse(legacy).success, true, 'a note staged before the digest still sends');
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse({ ...out.payload, slipAnswersDigest: 'not-a-digest' }).success, false);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. No missed change
// ─────────────────────────────────────────────────────────────────────────────

test('whenever an edit changes what the note prints, the digest changes: every visit type x every family', () => {
  let printedDifferently = 0;
  const seenFlagged = new Set();
  for (const visitType of [null, ...contract.VISIT_TYPES]) {
    const base = visit(filled(visitType));
    const staged = compose('note', base);
    const row = stagedRow('note', staged);
    for (const [name, edit] of EDITS) {
      const after = visit(edit(filled(visitType)));
      const recomposed = compose('note', after);
      const label = `${visitType}: ${name}`;
      if (recomposed.preview.join('\n') !== staged.preview.join('\n')) {
        printedDifferently += 1;
        seenFlagged.add(name);
        assert.notEqual(composer.slipAnswersDigest('note', after.slip), row.slipAnswersDigest, label);
        assert.equal(reason(row, after), 'slip_answers', label);
      }
      // And the flag never outlives a re-stage.
      assert.equal(reason(stagedRow('note', recomposed), after), null, label + ' (re-staged)');
    }
  }
  assert.ok(printedDifferently > 150, `the matrix exercised ${printedDifferently} printing edits`);
  // Every family printed differently on at least one note, so none is vacuous.
  for (const [name] of EDITS) assert.ok(seenFlagged.has(name), `${name} never changed a note`);
});

test('each named family marks a template note out of date', () => {
  const families = {
    adult_prophy_recall: [
      'a graded answer (grade)', 'the examining doctor', 'patient concerns', 'findings', 'RTC',
      'done today (added)', 'x-rays (added)', 'PA details', 'products dispensed', 'the recall interval',
    ],
    perio_maint: ['perio chart updated', 'perio chart updated (cleared)'],
    srp: ['SRP quads'],
    laser: ['done today (laser area)'],
  };
  for (const [visitType, names] of Object.entries(families)) {
    const base = visit(filled(visitType));
    const row = stagedRow('note', compose('note', base));
    for (const name of names) {
      const edit = EDITS.find(([n]) => n === name)[1];
      assert.equal(reason(row, visit(edit(filled(visitType)))), 'slip_answers', `${visitType}: ${name}`);
    }
  }
});

test('the visit type: changed, picked on a generic note, or cleared, each marks the note out of date', () => {
  const recall = stagedRow('note', compose('note', visit(filled('adult_prophy_recall'))));
  assert.equal(reason(recall, visit(filled('adult_prophy_np'))), 'slip_answers', 'changed');
  assert.equal(reason(recall, visit(filled(null))), 'slip_answers', 'cleared');
  const generic = stagedRow('note', compose('note', visit(filled(null))));
  assert.equal(reason(generic, visit(filled('adult_prophy_recall'))), 'slip_answers', 'picked');
});

test('the generic note reads the whole slip: every one of its lines marks it out of date', () => {
  const base = visit(filled(null));
  const row = stagedRow('note', compose('note', base));
  for (const name of [
    'patient concerns', 'findings', 'done today (added)', 'x-rays (added)', 'PA details', 'products dispensed',
    'the recall interval', 'the done-today note', 'the exam status', 'the perio stage', 'the perio grade',
    'the next visit type', 'the next visit length', 'with the doctor', 'recare scheduled',
    'treatment entered in OD', 'the front desk note', 'the financial note',
  ]) {
    const edit = EDITS.find(([n]) => n === name)[1];
    assert.equal(reason(row, visit(edit(filled(null)))), 'slip_answers', name);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. No-ops are not changes
// ─────────────────────────────────────────────────────────────────────────────

/** The same object with its keys in reverse order, recursively. */
function reversed(value) {
  if (Array.isArray(value)) return value.map(reversed);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).reverse().map((k) => [k, reversed(value[k])]));
  }
  return value;
}

test('the same answers give the same digest: re-saved, re-parsed, keys in another order', () => {
  for (const visitType of [null, 'adult_prophy_recall', 'perio_maint', 'srp', 'laser']) {
    const v = visit(filled(visitType));
    const digest = composer.slipAnswersDigest('note', v.slip);
    const row = stagedRow('note', compose('note', v));
    // Through JSON and the slip schema again — what a save and a read do.
    const again = contract.HygSlipSchema.parse(JSON.parse(JSON.stringify(v.slip)));
    assert.equal(composer.slipAnswersDigest('note', again), digest, `${visitType}: re-parsed`);
    // jsonb hands keys back in its own order, not the order they were written.
    const shuffled = reversed(v.slip);
    assert.notEqual(JSON.stringify(shuffled), JSON.stringify(v.slip), 'the fixture really is reordered');
    assert.equal(composer.slipAnswersDigest('note', shuffled), digest, `${visitType}: key order`);
    assert.equal(reason(row, { ...v, slip: shuffled }), null, `${visitType}: key order is current`);
  }
});

test('a graded row touched and cleared is the row nobody touched', () => {
  const without = visit(filled('adult_prophy_recall'));
  const withEmpty = visit({
    ...filled('adult_prophy_recall'),
    noteFields: {
      ...filled('adult_prophy_recall').noteFields,
      stain: { grades: [], detail: '' },
      mallampati: { grades: [], detail: '   ' },
    },
  });
  assert.equal(composer.slipAnswersDigest('note', withEmpty.slip), composer.slipAnswersDigest('note', without.slip));
  // And the note prints the same bytes, which is why it may.
  assert.deepEqual(compose('note', withEmpty).preview, compose('note', without).preview);
});

test('spaces the template note trims do not mark it out of date; they do on the generic note, which prints them', () => {
  const padded = (s) => ({
    ...s,
    patientConcerns: s.patientConcerns + '  ',
    hygieneFindings: '  ' + s.hygieneFindings,
    rtc: s.rtc + ' ',
    noteFields: { ...s.noteFields, calculus: { grades: ['Slight'], detail: 'Lower ant  ' } },
  });
  const base = visit(filled('adult_prophy_recall'));
  const after = visit(padded(filled('adult_prophy_recall')));
  assert.deepEqual(compose('note', after).preview, compose('note', base).preview, 'the template note prints the same');
  assert.equal(composer.slipAnswersDigest('note', after.slip), composer.slipAnswersDigest('note', base.slip));

  const generic = visit(filled(null));
  const genericAfter = visit(padded(filled(null)));
  assert.notDeepEqual(compose('note', genericAfter).preview, compose('note', generic).preview, 'the generic note does not trim');
  assert.notEqual(composer.slipAnswersDigest('note', genericAfter.slip), composer.slipAnswersDigest('note', generic.slip));
});

test('an edit to something the note does not print leaves it current', () => {
  const quiet = [
    ['suggested or chosen', (s) => ({ ...s, visitTypeSource: 'auto' })],
    ['collect at checkout', (s) => ({ ...s, collectAtCheckout: { items: ['fl2'], other: 'Floss picks' } })],
    ['the records', (s) => ({ ...s, recordsStatus: { 'Pre-op PA': 'on_file' } })],
    ['PA details while PAs is not picked', (s) => ({ ...s, xrayTypes: ['BW-4'], paDetails: 'left behind' })],
  ];
  for (const visitType of ['adult_prophy_recall', 'perio_maint']) {
    // PAs un-ticked on both sides, so the last case changes only the hidden text.
    const start = { ...filled(visitType), xrayTypes: ['BW-4'] };
    const row = stagedRow('note', compose('note', visit(start)));
    for (const [name, edit] of quiet) {
      const after = visit(edit(start));
      assert.deepEqual(compose('note', after).preview, compose('note', visit(start)).preview, `${visitType}: ${name} prints the same`);
      assert.equal(reason(row, after), null, `${visitType}: ${name}`);
    }
  }
  // The template note does not print the generic note's own lines either.
  const tpl = filled('adult_prophy_recall');
  const row = stagedRow('note', compose('note', visit(tpl)));
  for (const name of ['the done-today note', 'the exam status', 'the perio stage', 'the next visit type', 'recare scheduled', 'the front desk note', 'the financial note']) {
    const edit = EDITS.find(([n]) => n === name)[1];
    const after = visit(edit(tpl));
    assert.deepEqual(compose('note', after).preview, compose('note', visit(tpl)).preview, name);
    assert.equal(reason(row, after), null, name);
  }
});

test('TE-3b: a stored pick that is not among the row\'s current choices is not printed — the digest is over what is STORED, so it still moves', () => {
  // Every fixture pick is a real choice, so the matrix above exercises printing.
  for (const [id, field] of Object.entries(filled('adult_prophy_recall').noteFields)) {
    assert.deepEqual(contract.droppedGrades('adult_prophy_recall', id, field), [], `${id} is a real choice`);
  }
  const base = filled('adult_prophy_recall');
  const stray = (pick) => ({ ...base, noteFields: { ...base.noteFields, calculus: { grades: [pick], detail: 'Lower ant' } } });
  const before = visit(stray('Not a choice'));
  const staged = compose('note', before);
  const row = stagedRow('note', staged);
  assert.ok(staged.preview.includes('Calculus: Lower ant'), 'the stray pick is not printed; her typed detail is');

  // One stray pick swapped for another: the note prints the SAME words, and
  // the digest still differs. A false "out of date", the preferred direction —
  // never a missed change.
  const other = visit(stray('Another non-choice'));
  assert.deepEqual(compose('note', other).preview, staged.preview);
  assert.equal(reason(row, other), 'slip_answers');
  // A stray pick replaced by a real one prints differently, and is flagged.
  const real = visit(stray('Heavy'));
  assert.notDeepEqual(compose('note', real).preview, staged.preview);
  assert.equal(reason(row, real), 'slip_answers');

  // The choices themselves changing is the TEMPLATE changing: its own ref, its
  // own reason — the slip digest does not move when only the template does.
  const lines = contract.templateLines('adult_prophy_recall').map((l) =>
    l.t === 'control' && l.id === 'calculus' ? { ...l, options: ['Not a choice', 'Slight'] } : { ...l }
  );
  const office = { ok: true, source: 'office', visitType: 'adult_prophy_recall', version: 4, lines };
  const onOffice = compose('note', before, { noteTemplate: office });
  assert.ok(onOffice.preview.includes('Calculus: Not a choice Lower ant'), 'the office made it a choice, so it prints');
  assert.equal(onOffice.payload.slipAnswersDigest, staged.payload.slipAnswersDigest);
  assert.equal(
    existingTxStale.staleReason(row, { visit: before, existingTx: NONE, noteTemplateRef: 'adult_prophy_recall:v4' }),
    'note_template'
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. What is not in it
// ─────────────────────────────────────────────────────────────────────────────

test('the medical history, the Additional notes box and existing treatment do not move this digest', () => {
  for (const visitType of [null, 'adult_prophy_recall']) {
    const base = filled(visitType);
    const digest = composer.slipAnswersDigest('note', visit(base).slip);
    assert.equal(composer.slipAnswersDigest('note', visit({ ...base, medicalHistory: { status: 'no_changes' } }).slip), digest, 'medical history');
    assert.equal(composer.slipAnswersDigest('note', visit({ ...base, additionalNotes: 'Synthetic additional words.' }).slip), digest, 'additional notes');
  }
});

test('the office template and the office note lines do not move it: the same slip, the same digest', () => {
  const v = visit(filled('adult_prophy_recall'));
  const shipped = compose('note', v);
  const officeLines = [{ trigger: 'prophy', text: 'Synthetic office line.', placement: 'under_assessment' }];
  const withLines = compose('note', v, { officeNoteLines: officeLines });
  assert.notDeepEqual(withLines.preview, shipped.preview, 'the office line really printed');
  assert.equal(withLines.payload.slipAnswersDigest, shipped.payload.slipAnswersDigest);

  const lines = contract.templateLines('adult_prophy_recall').map((l) => ({ ...l }));
  const office = { ok: true, source: 'office', visitType: 'adult_prophy_recall', version: 3, lines };
  const withTemplate = compose('note', v, { noteTemplate: office });
  assert.equal(withTemplate.payload.noteTemplateRef, 'adult_prophy_recall:v3');
  assert.equal(withTemplate.payload.slipAnswersDigest, shipped.payload.slipAnswersDigest);
  // So a setting changed after staging never re-renders or flags a staged note
  // for THIS reason: the check reads the slip and nothing else.
  assert.equal(reason(stagedRow('note', withLines), v), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. The order of reasons
// ─────────────────────────────────────────────────────────────────────────────

function existing(patient) {
  return {
    status: 'loaded',
    items: [
      {
        procNum: 5001, code: 'D2740', description: 'Crown', tooth: '30', surface: '',
        dateTp: '2026-06-20', priorityName: null, scheduled: false,
        clinical: null, patient, waitTimeframe: null, note: null,
      },
    ],
  };
}

test('each of the other four still reports ITS OWN reason, alone and ahead of slip_answers', () => {
  const base = {
    ...filled('adult_prophy_recall'),
    medicalHistory: { status: 'no_changes' },
    additionalNotes: 'First synthetic words.',
  };
  const before = visit(base);
  const lines = contract.templateLines('adult_prophy_recall').map((l) => ({ ...l }));
  const office = { ok: true, source: 'office', visitType: 'adult_prophy_recall', version: 1, lines };
  const staged = compose('note', before, { existingTx: existing('wants_to_wait'), noteTemplate: office });
  const row = stagedRow('note', staged);
  const REF = 'adult_prophy_recall:v1';
  const now = (slip, existingTx, noteTemplateRef) =>
    existingTxStale.staleReason(row, { visit: visit(slip), existingTx, noteTemplateRef });

  assert.equal(now(base, existing('wants_to_wait'), REF), null, 'current');

  // Alone: each reports its own reason, as before this digest existed.
  assert.equal(now(base, existing('declined'), REF), 'existing_tx');
  assert.equal(now({ ...base, medicalHistory: { status: 'changes', text: 'Synthetic change' } }, existing('wants_to_wait'), REF), 'medical_history');
  assert.equal(now({ ...base, additionalNotes: 'Different synthetic words.' }, existing('wants_to_wait'), REF), 'additional_notes');
  assert.equal(now(base, existing('wants_to_wait'), 'adult_prophy_recall:v2'), 'note_template');
  assert.equal(now({ ...base, hygieneFindings: 'Changed after staging' }, existing('wants_to_wait'), REF), 'slip_answers');

  // Together with a slip answer: the other reason is still the one named, in
  // the order it always had. slip_answers is last.
  const edited = { ...base, hygieneFindings: 'Changed after staging' };
  assert.equal(now(edited, existing('declined'), REF), 'existing_tx');
  assert.equal(now({ ...edited, medicalHistory: null }, existing('wants_to_wait'), REF), 'medical_history');
  assert.equal(now({ ...edited, additionalNotes: '' }, existing('wants_to_wait'), REF), 'additional_notes');
  assert.equal(now(edited, existing('wants_to_wait'), 'adult_prophy_recall:v2'), 'note_template');

  // And the full ladder, everything changed at once, peeled one at a time.
  const all = { ...edited, medicalHistory: null, additionalNotes: '' };
  assert.equal(now(all, existing('declined'), null), 'existing_tx');
  assert.equal(now(all, existing('wants_to_wait'), null), 'medical_history');
  assert.equal(now({ ...all, medicalHistory: base.medicalHistory }, existing('wants_to_wait'), null), 'additional_notes');
  assert.equal(now(edited, existing('wants_to_wait'), null), 'note_template');
  assert.equal(now(edited, existing('wants_to_wait'), REF), 'slip_answers');
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. A note staged before the digest existed
// ─────────────────────────────────────────────────────────────────────────────

test('a staged note with no slip digest is not compared for it: current whatever the slip says now', () => {
  const before = visit(filled('adult_prophy_recall'));
  const row = stagedRow('note', compose('note', before));
  for (const missing of [null, undefined, '']) {
    const legacy = { ...row, slipAnswersDigest: missing };
    assert.equal(reason(legacy, visit({ ...filled('adult_prophy_recall'), hygieneFindings: 'Changed after staging' })), null);
    assert.equal(reason(legacy, visit(filled(null))), null, 'even the visit type');
  }
  // The other reasons still apply to it.
  const legacy = { ...row, slipAnswersDigest: null };
  assert.equal(
    reason(legacy, visit({ ...filled('adult_prophy_recall'), medicalHistory: { status: 'no_changes' } })),
    'medical_history'
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. The Router and the TC handoff
// ─────────────────────────────────────────────────────────────────────────────

const CROWN = {
  id: 'item-1', teeth: [30], code: 'Crown', category: 'Restorative', surfaces: [], dx: ['D'],
  priority: 'urgent', motivation: [], status: 'proposed', scheduleNext: false, photos: [],
  createdBy: ACTOR, createdAt: '2026-09-08T13:00:00.000Z',
};

test('every staged Router carries both digests, and its strict schema takes a payload with them or without', () => {
  const { PAYLOAD_SCHEMAS } = require('./sendVisit');
  for (const items of [[], [CROWN]]) {
    const v = visit(filled('adult_prophy_recall'), items);
    const out = compose('router', v);
    assert.equal(out.payload.slipAnswersDigest, composer.slipAnswersDigest('router', v.slip));
    assert.equal(out.payload.treatmentItemsDigest, composer.treatmentItemsDigest('router', items));
    assert.equal(reason(stagedRow('router', out), v), null, 'current the moment it is staged');
    assert.equal(PAYLOAD_SCHEMAS.router.safeParse(out.payload).success, true);
    const { slipAnswersDigest: _a, treatmentItemsDigest: _b, ...legacy } = out.payload;
    assert.equal(PAYLOAD_SCHEMAS.router.safeParse(legacy).success, true, 'a slip staged before them still sends');
    assert.equal(PAYLOAD_SCHEMAS.router.safeParse({ ...out.payload, slipAnswersDigest: 'x' }).success, false);
  }
});

test('the Router: an edit marks it out of date EXACTLY when it changes what the Router prints — every visit type x every family', () => {
  let flagged = 0;
  const seen = new Set();
  for (const visitType of [null, ...contract.VISIT_TYPES]) {
    const base = visit(filled(visitType), [CROWN]);
    const staged = compose('router', base);
    const row = stagedRow('router', staged);
    for (const [name, edit] of EDITS) {
      const after = visit(edit(filled(visitType)), [CROWN]);
      const recomposed = compose('router', after);
      const label = `${visitType}: ${name}`;
      const printsDifferently = recomposed.preview.join('\n') !== staged.preview.join('\n');
      // None of these edits touches a record status, so the digest is exact:
      // out of date if and only if the Router would print different words.
      assert.equal(reason(row, after), printsDifferently ? 'slip_answers' : null, label);
      if (printsDifferently) {
        flagged += 1;
        seen.add(name);
      }
      assert.equal(reason(stagedRow('router', recomposed), after), null, label + ' (re-staged)');
    }
  }
  assert.ok(flagged > 150, `the matrix exercised ${flagged} printing edits`);
  // The Router prints the slip's own lines whatever the visit type…
  for (const name of [
    'patient concerns', 'findings', 'done today (added)', 'x-rays (added)', 'PA details', 'products dispensed',
    'the recall interval', 'the done-today note', 'the exam status', 'the perio stage', 'the next visit type',
    'recare scheduled', 'treatment entered in OD', 'the front desk note', 'the financial note',
  ]) {
    assert.ok(seen.has(name), `${name} never changed a Router`);
  }
  // …and none of the template note's own answers: what the Router reads is not what the note reads.
  for (const name of ['a graded answer (grade)', 'the examining doctor', 'RTC', 'perio chart updated', 'SRP quads']) {
    assert.ok(!seen.has(name), `${name} changed a Router`);
  }
  const typed = visit(filled('adult_prophy_recall'), [CROWN]);
  const routerRow = stagedRow('router', compose('router', typed));
  assert.equal(reason(routerRow, visit(filled('adult_prophy_np'), [CROWN])), null, 'the visit type is not on the Router');
  assert.equal(reason(routerRow, visit(filled(null), [CROWN])), null, 'nor is having none');
});

test('the Router: a record status is a slip answer; which records are needed is the treatment', () => {
  // A Crown needs a pre-op PA (shared/hyg/records.ts), so the Router lists it.
  const base = filled('adult_prophy_recall');
  const before = visit(base, [CROWN]);
  const staged = compose('router', before);
  const row = stagedRow('router', staged);
  const needed = contract.recordsNeededFor([CROWN]);
  assert.ok(needed.length > 0 && staged.preview.includes('Records for the planned treatment:'));

  const statusChanged = visit({ ...base, recordsStatus: { [needed[0]]: 'on_file' } }, [CROWN]);
  assert.notDeepEqual(compose('router', statusChanged).preview, staged.preview);
  assert.equal(reason(row, statusChanged), 'slip_answers');
  // The note prints no records, so the same save leaves the note current.
  assert.equal(reason(stagedRow('note', compose('note', before)), statusChanged), null);

  // The item gone: the records block goes with it. That is the treatment changing.
  assert.equal(reason(row, visit(base, [])), 'treatment_items');
  // An item whose code needs other records: the treatment, not an answer.
  assert.equal(reason(row, visit(base, [{ ...CROWN, code: 'Ortho' }])), 'treatment_items');

  // DELIBERATE OVER-APPROXIMATION, pinned: the slip digest holds the whole
  // record-status map, so the status of a record today's treatment does NOT
  // need reads as a change although the Router prints the same words. The form
  // only offers statuses for needed records, so only a hand-made request gets
  // here; a slip digest that read the items instead would name the wrong reason.
  const unneeded = visit({ ...base, recordsStatus: { 'Ortho workup': 'on_file' } }, [CROWN]);
  assert.deepEqual(compose('router', unneeded).preview, staged.preview);
  assert.equal(reason(row, unneeded), 'slip_answers');
});

test('the Router: no-ops are not changes — the same slip re-parsed or in another key order', () => {
  for (const visitType of [null, 'adult_prophy_recall']) {
    const v = visit({ ...filled(visitType), recordsStatus: { 'Pre-op PA': 'on_file', Pano: 'needed' } }, [CROWN]);
    const row = stagedRow('router', compose('router', v));
    const again = contract.HygSlipSchema.parse(JSON.parse(JSON.stringify(v.slip)));
    assert.equal(reason(row, { ...v, slip: again }), null, 're-parsed');
    assert.equal(reason(row, { ...v, slip: reversed(v.slip) }), null, 'key order');
    // Answers the Router does not print.
    for (const quiet of [
      { visitTypeSource: 'auto' },
      { collectAtCheckout: { items: ['fl2'], other: 'Floss picks' } },
      { medicalHistory: { status: 'no_changes' } },
      { additionalNotes: 'Synthetic additional words.' },
      { orthoScreening: { ...contract.emptyOrthoScreening(), noteForTc: 'Synthetic screening note' } },
    ]) {
      const after = visit({ ...v.slip, ...quiet, visitTypeSource: visitType ? quiet.visitTypeSource || 'manual' : null }, [CROWN]);
      assert.deepEqual(compose('router', after).preview, compose('router', v).preview, JSON.stringify(Object.keys(quiet)));
      assert.equal(reason(row, after), null, JSON.stringify(Object.keys(quiet)));
    }
  }
});

test('the Router: existing_tx is still named first, then a slip answer, then the treatment', () => {
  const base = filled('adult_prophy_recall');
  const row = stagedRow('router', compose('router', visit(base, [CROWN]), { existingTx: existing('wants_to_wait') }));
  const ctx = (v, tx = existing('wants_to_wait')) => existingTxStale.staleReason(row, { visit: v, existingTx: tx });
  const slipOnly = visit({ ...base, frontDeskNote: 'Changed after staging' }, [CROWN]);
  const itemsOnly = visit(base, [CROWN, { ...CROWN, id: 'item-2', teeth: [19] }]);
  const both = visit({ ...base, frontDeskNote: 'Changed after staging' }, itemsOnly.items);
  assert.equal(ctx(visit(base, [CROWN])), null);
  assert.equal(ctx(visit(base, [CROWN]), existing('declined')), 'existing_tx');
  assert.equal(ctx(slipOnly), 'slip_answers');
  assert.equal(ctx(itemsOnly), 'treatment_items');
  assert.equal(ctx(both), 'slip_answers');
  assert.equal(ctx(both, existing('declined')), 'existing_tx');
  // A Router never reports a note-only reason, whatever the slip says.
  const noteOnly = visit({ ...base, medicalHistory: { status: 'no_changes' }, additionalNotes: 'Synthetic words.' }, [CROWN]);
  assert.equal(existingTxStale.staleReason(row, { visit: noteOnly, existingTx: existing('wants_to_wait'), noteTemplateRef: 'adult_prophy_recall:v9' }), null);
});

test('a Router staged before the digests existed is not compared: current whatever changed', () => {
  const base = filled('adult_prophy_recall');
  const row = stagedRow('router', compose('router', visit(base, [CROWN])));
  const changed = visit({ ...base, frontDeskNote: 'Changed after staging' }, []);
  for (const missing of [null, undefined, '']) {
    assert.equal(reason({ ...row, slipAnswersDigest: missing, treatmentItemsDigest: missing }, changed), null);
  }
  assert.equal(reason({ ...row, slipAnswersDigest: null }, changed), 'treatment_items', 'each digest on its own');
  assert.equal(reason({ ...row, treatmentItemsDigest: null }, changed), 'slip_answers');
  // Its existing-treatment digest is compared as it always was.
  assert.equal(
    existingTxStale.staleReason({ ...row, slipAnswersDigest: null, treatmentItemsDigest: null }, { visit: changed, existingTx: existing('declined') }),
    'existing_tx'
  );
});

test('the TC handoff is exactly as it was: no digest, checked whole, its own reason', () => {
  const before = visit(filled('adult_prophy_recall'), [CROWN]);
  const handoff = compose('tc-handoff', before);
  assert.equal('slipAnswersDigest' in handoff.payload, false);
  assert.equal('treatmentItemsDigest' in handoff.payload, false);
  const row = stagedRow('tc-handoff', handoff);
  // An answer it does not print: current.
  assert.equal(reason(row, visit({ ...filled('adult_prophy_recall'), hygieneFindings: 'Changed after staging', rtc: '3 mo' }, [CROWN])), null);
  // What it prints: `handoff`, never one of the new words.
  assert.equal(reason(row, visit({ ...filled('adult_prophy_recall'), collectAtCheckout: { items: ['fl2'], other: '' } }, [CROWN])), 'handoff');
  assert.equal(reason(row, visit(filled('adult_prophy_recall'), [{ ...CROWN, priority: 'preventative' }])), 'handoff');
  // A digest on a handoff row is ignored, not compared.
  assert.equal(reason({ ...row, slipAnswersDigest: 'f'.repeat(64), treatmentItemsDigest: 'f'.repeat(64) }, before), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. The treatment identified today
// ─────────────────────────────────────────────────────────────────────────────

const FILLING = {
  ...CROWN, id: 'item-2', teeth: [19], code: 'Filling', surfaces: ['M', 'O'], priority: 'preventative',
};

/** Edits that change a line the note prints. `[name, (items) => items]`. */
const ITEM_EDITS = [
  ['an item added', (items) => [...items, FILLING]],
  ['an item removed', (items) => items.slice(1)],
  ['every item removed', () => []],
  ['the priority', (items) => [{ ...items[0], priority: 'holding' }, ...items.slice(1)]],
  ['the teeth', (items) => [{ ...items[0], teeth: [30, 31] }, ...items.slice(1)]],
  ['whole mouth', (items) => [{ ...items[0], teeth: 'mouth' }, ...items.slice(1)]],
  ['the code', (items) => [{ ...items[0], code: 'Onlay' }, ...items.slice(1)]],
  ['the surfaces', (items) => [{ ...items[0], surfaces: ['M', 'O', 'D'] }, ...items.slice(1)]],
  ['the diagnosis', (items) => [{ ...items[0], dx: ['D', 'F'] }, ...items.slice(1)]],
  ['the status', (items) => [{ ...items[0], status: 'confirmed' }, ...items.slice(1)]],
  ['the category', (items) => [{ ...items[0], category: 'Prosth' }, ...items.slice(1)]],
  ['the order', (items) => [...items].reverse()],
];

/** Edits to an item that change no line: the note would print the same words. */
const QUIET_ITEM_EDITS = [
  ['saved again, unchanged', (items) => items.map((i) => ({ ...i }))],
  ['saved again, through JSON', (items) => JSON.parse(JSON.stringify(items))],
  ['keys in another order', (items) => items.map(reversed)],
  ['the item note', (items) => [{ ...items[0], note: 'Synthetic item note' }, ...items.slice(1)]],
  ['why the patient might say yes', (items) => [{ ...items[0], motivation: ['pain'] }, ...items.slice(1)]],
  ['schedule next', (items) => [{ ...items[0], scheduleNext: true }, ...items.slice(1)]],
  ['a photo', (items) => [{ ...items[0], photos: ['photo-1'] }, ...items.slice(1)]],
  ['who last touched it', (items) => [{ ...items[0], createdBy: 'another@carein.ai', createdAt: '2026-09-08T14:00:00.000Z' }, ...items.slice(1)]],
];

test('every staged note carries the items digest the staleness check recomputes — with treatment and with none', () => {
  for (const visitType of [null, 'adult_prophy_recall']) {
    for (const items of [[], [CROWN], [CROWN, FILLING]]) {
      const v = visit(filled(visitType), items);
      const out = compose('note', v);
      assert.match(out.payload.treatmentItemsDigest, /^[0-9a-f]{64}$/);
      assert.equal(out.payload.treatmentItemsDigest, composer.treatmentItemsDigest('note', items));
      assert.equal(reason(stagedRow('note', out), v), null, 'current the moment it is staged');
    }
  }
  // What it hashes is what the note prints: the composer's own lines.
  const lines = composer.treatmentItemLines([CROWN, FILLING]);
  assert.equal(lines[0], 'Treatment identified today (2):');
  const preview = compose('note', visit(filled('adult_prophy_recall'), [CROWN, FILLING])).preview;
  const at = preview.indexOf(lines[0]);
  assert.ok(at > 0);
  // (The preview is those lines made OD-safe by the composer's one sanitizer.)
  assert.deepEqual(preview.slice(at, at + 3), lines.map(sanitizeForOd));
  assert.deepEqual(composer.treatmentItemLines([]), []);
  // The strict note schema takes it, and a payload without it.
  const { PAYLOAD_SCHEMAS } = require('./sendVisit');
  const out = compose('note', visit(filled('adult_prophy_recall'), [CROWN]));
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse(out.payload).success, true);
  const { treatmentItemsDigest: _dropped, ...legacy } = out.payload;
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse(legacy).success, true);
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse({ ...out.payload, treatmentItemsDigest: 'nope' }).success, false);
});

test('a treatment item added, edited, removed or reordered after staging marks the note out of date (treatment_items)', () => {
  for (const visitType of [null, 'adult_prophy_recall', 'perio_maint']) {
    const before = visit(filled(visitType), [CROWN, FILLING]);
    const staged = compose('note', before);
    const row = stagedRow('note', staged);
    for (const [name, edit] of ITEM_EDITS) {
      const after = visit(filled(visitType), edit([CROWN, FILLING]));
      const recomposed = compose('note', after);
      const label = `${visitType}: ${name}`;
      assert.notDeepEqual(recomposed.preview, staged.preview, label + ' prints differently');
      assert.equal(reason(row, after), 'treatment_items', label);
      assert.equal(reason(stagedRow('note', recomposed), after), null, label + ' (re-staged)');
    }
  }
  // From no treatment to some, too.
  const none = stagedRow('note', compose('note', visit(filled('adult_prophy_recall'))));
  assert.equal(reason(none, visit(filled('adult_prophy_recall'), [CROWN])), 'treatment_items');
});

test('an item saved again unchanged, or a field of an item no line prints, leaves the note current', () => {
  for (const visitType of [null, 'adult_prophy_recall']) {
    const before = visit(filled(visitType), [CROWN, FILLING]);
    const staged = compose('note', before);
    const row = stagedRow('note', staged);
    for (const [name, edit] of QUIET_ITEM_EDITS) {
      const after = visit(filled(visitType), edit([CROWN, FILLING]));
      assert.deepEqual(compose('note', after).preview, staged.preview, `${visitType}: ${name} prints the same`);
      assert.equal(reason(row, after), null, `${visitType}: ${name}`);
    }
  }
});

test('the two new reasons are independent, and in order: a slip answer first, then the treatment', () => {
  const base = { ...filled('adult_prophy_recall'), medicalHistory: { status: 'no_changes' } };
  const row = stagedRow('note', compose('note', visit(base, [CROWN])));
  const slipOnly = visit({ ...base, rtc: '3 mo' }, [CROWN]);
  const itemsOnly = visit(base, [CROWN, FILLING]);
  const both = visit({ ...base, rtc: '3 mo' }, [CROWN, FILLING]);
  assert.equal(reason(row, slipOnly), 'slip_answers');
  assert.equal(reason(row, itemsOnly), 'treatment_items');
  assert.equal(reason(row, both), 'slip_answers');
  // A slip answer does not move the items digest, nor an item the slip's.
  assert.equal(composer.treatmentItemsDigest('note', slipOnly.items), row.treatmentItemsDigest);
  assert.equal(composer.slipAnswersDigest('note', itemsOnly.slip), row.slipAnswersDigest);
  // The four older reasons are still named ahead of an item change.
  assert.equal(reason(row, visit({ ...base, medicalHistory: null }, [CROWN, FILLING])), 'medical_history');
  assert.equal(reason(row, visit({ ...base, additionalNotes: 'Synthetic words.' }, [CROWN, FILLING])), 'additional_notes');
  assert.equal(reason(row, itemsOnly, { existingTx: existing('declined') }), 'existing_tx');
  assert.equal(reason(row, itemsOnly, { noteTemplateRef: 'adult_prophy_recall:v2' }), 'note_template');
});

test('a note staged before the items digest existed is not compared for it — and each digest is missing or present on its own', () => {
  const base = filled('adult_prophy_recall');
  const row = stagedRow('note', compose('note', visit(base, [CROWN])));
  const itemsChanged = visit(base, [CROWN, FILLING]);
  const slipChanged = visit({ ...base, rtc: '3 mo' }, [CROWN]);
  for (const missing of [null, undefined, '']) {
    const noItems = { ...row, treatmentItemsDigest: missing };
    assert.equal(reason(noItems, itemsChanged), null, 'no items digest: an item change is not seen');
    assert.equal(reason(noItems, slipChanged), 'slip_answers', 'its slip digest is still compared');
    const noSlip = { ...row, slipAnswersDigest: missing };
    assert.equal(reason(noSlip, slipChanged), null, 'no slip digest: an answer change is not seen');
    assert.equal(reason(noSlip, itemsChanged), 'treatment_items', 'its items digest is still compared');
  }
});

test('the Router: a treatment item added, edited, removed or reordered marks it out of date; a quiet edit does not', () => {
  for (const visitType of [null, 'adult_prophy_recall']) {
    const before = visit(filled(visitType), [CROWN, FILLING]);
    const staged = compose('router', before);
    const row = stagedRow('router', staged);
    for (const [name, edit] of ITEM_EDITS) {
      const after = visit(filled(visitType), edit([CROWN, FILLING]));
      assert.notDeepEqual(compose('router', after).preview, staged.preview, `${visitType}: ${name} prints differently`);
      assert.equal(reason(row, after), 'treatment_items', `${visitType}: ${name}`);
    }
    for (const [name, edit] of QUIET_ITEM_EDITS) {
      const after = visit(filled(visitType), edit([CROWN, FILLING]));
      assert.deepEqual(compose('router', after).preview, staged.preview, `${visitType}: ${name} prints the same`);
      assert.equal(reason(row, after), null, `${visitType}: ${name}`);
    }
  }
});
