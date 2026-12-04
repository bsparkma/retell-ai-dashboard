'use strict';

/**
 * The staged note's slip digest (`noteFieldsDigest`, reason `note_fields`).
 *
 * THE DEFECT: a hygienist stages the note, then edits Patient concerns,
 * Findings, RTC, a graded row or another slip answer the note prints. Nothing
 * marked the staged note out of date, so the words she approved were sent and
 * her later edit never reached the chart.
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
 *      additional_notes, note_template, note_fields.
 *   6. A note staged before the digest existed is current.
 *   7. The Router and the TC handoff are exactly as they were.
 *
 * Synthetic data only: roland 12827 is the staging fixture.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const composer = require('./stagedWriteComposer');
const existingTxStale = require('./existingTxStale');
const contract = require('../../hyg/contract.gen.cjs');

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
    noteFieldsDigest: p.noteFieldsDigest || null,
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
      plaque: { grades: ['Mod'], detail: '' },
      bleeding: { grades: ['Slight'], detail: '' },
      perioClass: { grades: ['II'], detail: '' },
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
  ['STE', (s) => ({ ...s, noteFields: { ...s.noteFields, ste: { grades: ['Abnormal'], detail: 'left buccal' } } })],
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
    assert.match(out.payload.noteFieldsDigest, /^[0-9a-f]{64}$/, String(visitType));
    assert.equal(out.payload.noteFieldsDigest, composer.noteFieldsDigest(v.slip), String(visitType));
    assert.equal(reason(stagedRow('note', out), v), null, `${visitType}: current the moment it is staged`);
  }
  // An empty slip too: "nothing answered" is a state, and it has a digest.
  const empty = compose('note', visit());
  assert.match(empty.payload.noteFieldsDigest, /^[0-9a-f]{64}$/);
  // Only the note carries it.
  assert.equal('noteFieldsDigest' in compose('router', visit(filled(null))).payload, false);
});

test('the staged payload with the digest passes the send\'s strict note schema, and so does one without it', () => {
  const { PAYLOAD_SCHEMAS } = require('./sendVisit');
  const out = compose('note', visit(filled('adult_prophy_recall')));
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse(out.payload).success, true);
  const { noteFieldsDigest: _dropped, ...legacy } = out.payload;
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse(legacy).success, true, 'a note staged before the digest still sends');
  assert.equal(PAYLOAD_SCHEMAS.note.safeParse({ ...out.payload, noteFieldsDigest: 'not-a-digest' }).success, false);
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
        assert.notEqual(composer.noteFieldsDigest(after.slip), row.noteFieldsDigest, label);
        assert.equal(reason(row, after), 'note_fields', label);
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
      assert.equal(reason(row, visit(edit(filled(visitType)))), 'note_fields', `${visitType}: ${name}`);
    }
  }
});

test('the visit type: changed, picked on a generic note, or cleared, each marks the note out of date', () => {
  const recall = stagedRow('note', compose('note', visit(filled('adult_prophy_recall'))));
  assert.equal(reason(recall, visit(filled('adult_prophy_np'))), 'note_fields', 'changed');
  assert.equal(reason(recall, visit(filled(null))), 'note_fields', 'cleared');
  const generic = stagedRow('note', compose('note', visit(filled(null))));
  assert.equal(reason(generic, visit(filled('adult_prophy_recall'))), 'note_fields', 'picked');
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
    assert.equal(reason(row, visit(edit(filled(null)))), 'note_fields', name);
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
    const digest = composer.noteFieldsDigest(v.slip);
    const row = stagedRow('note', compose('note', v));
    // Through JSON and the slip schema again — what a save and a read do.
    const again = contract.HygSlipSchema.parse(JSON.parse(JSON.stringify(v.slip)));
    assert.equal(composer.noteFieldsDigest(again), digest, `${visitType}: re-parsed`);
    // jsonb hands keys back in its own order, not the order they were written.
    const shuffled = reversed(v.slip);
    assert.notEqual(JSON.stringify(shuffled), JSON.stringify(v.slip), 'the fixture really is reordered');
    assert.equal(composer.noteFieldsDigest(shuffled), digest, `${visitType}: key order`);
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
  assert.equal(composer.noteFieldsDigest(withEmpty.slip), composer.noteFieldsDigest(without.slip));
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
  assert.equal(composer.noteFieldsDigest(after.slip), composer.noteFieldsDigest(base.slip));

  const generic = visit(filled(null));
  const genericAfter = visit(padded(filled(null)));
  assert.notDeepEqual(compose('note', genericAfter).preview, compose('note', generic).preview, 'the generic note does not trim');
  assert.notEqual(composer.noteFieldsDigest(genericAfter.slip), composer.noteFieldsDigest(generic.slip));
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

// ─────────────────────────────────────────────────────────────────────────────
// 4. What is not in it
// ─────────────────────────────────────────────────────────────────────────────

test('the medical history, the Additional notes box and existing treatment do not move this digest', () => {
  for (const visitType of [null, 'adult_prophy_recall']) {
    const base = filled(visitType);
    const digest = composer.noteFieldsDigest(visit(base).slip);
    assert.equal(composer.noteFieldsDigest(visit({ ...base, medicalHistory: { status: 'no_changes' } }).slip), digest, 'medical history');
    assert.equal(composer.noteFieldsDigest(visit({ ...base, additionalNotes: 'Synthetic additional words.' }).slip), digest, 'additional notes');
  }
});

test('the office template and the office note lines do not move it: the same slip, the same digest', () => {
  const v = visit(filled('adult_prophy_recall'));
  const shipped = compose('note', v);
  const officeLines = [{ trigger: 'prophy', text: 'Synthetic office line.', placement: 'under_assessment' }];
  const withLines = compose('note', v, { officeNoteLines: officeLines });
  assert.notDeepEqual(withLines.preview, shipped.preview, 'the office line really printed');
  assert.equal(withLines.payload.noteFieldsDigest, shipped.payload.noteFieldsDigest);

  const lines = contract.templateLines('adult_prophy_recall').map((l) => ({ ...l }));
  const office = { ok: true, source: 'office', visitType: 'adult_prophy_recall', version: 3, lines };
  const withTemplate = compose('note', v, { noteTemplate: office });
  assert.equal(withTemplate.payload.noteTemplateRef, 'adult_prophy_recall:v3');
  assert.equal(withTemplate.payload.noteFieldsDigest, shipped.payload.noteFieldsDigest);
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

test('each of the other four still reports ITS OWN reason, alone and ahead of note_fields', () => {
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
  assert.equal(now({ ...base, hygieneFindings: 'Changed after staging' }, existing('wants_to_wait'), REF), 'note_fields');

  // Together with a slip answer: the other reason is still the one named, in
  // the order it always had. note_fields is last.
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
  assert.equal(now(edited, existing('wants_to_wait'), REF), 'note_fields');
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. A note staged before the digest existed
// ─────────────────────────────────────────────────────────────────────────────

test('a staged note with no digest is current whatever the slip says now, exactly as its twins treat a missing one', () => {
  const before = visit(filled('adult_prophy_recall'));
  const row = stagedRow('note', compose('note', before));
  for (const missing of [null, undefined, '']) {
    const legacy = { ...row, noteFieldsDigest: missing };
    assert.equal(reason(legacy, visit({ ...filled('adult_prophy_recall'), hygieneFindings: 'Changed after staging' })), null);
    assert.equal(reason(legacy, visit(filled(null))), null, 'even the visit type');
  }
  // The other reasons still apply to it.
  const legacy = { ...row, noteFieldsDigest: null };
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

test('the Router and the TC handoff are exactly as they were: no digest, and a slip answer never reports note_fields', () => {
  const before = visit(filled('adult_prophy_recall'), [CROWN]);
  const router = compose('router', before);
  const handoff = compose('tc-handoff', before);
  // The Router's own keys, as before: its existing-treatment digest and nothing new.
  assert.deepEqual(Object.keys(router.payload).sort(), ['aptNum', 'existingTxDigest', 'kind', 'lines', 'patNum']);
  assert.equal('noteFieldsDigest' in handoff.payload, false);

  const after = visit({ ...filled('adult_prophy_recall'), hygieneFindings: 'Changed after staging', rtc: '3 mo' }, [CROWN]);
  // The Router prints findings and is still not checked against the slip (a
  // known gap, reported, not this slice).
  assert.equal(reason(stagedRow('router', router), after), null);
  // The handoff does not print either answer, so it is current — and it is
  // still checked whole by recomposition, with its own reason.
  assert.equal(reason(stagedRow('tc-handoff', handoff), after), null);
  const collect = visit({ ...filled('adult_prophy_recall'), collectAtCheckout: { items: ['fl2'], other: '' } }, [CROWN]);
  assert.equal(reason(stagedRow('tc-handoff', handoff), collect), 'handoff');
  // A digest on a row that is not a note is ignored, not compared.
  assert.equal(reason({ ...stagedRow('router', router), noteFieldsDigest: 'f'.repeat(64) }, after), null);
});
