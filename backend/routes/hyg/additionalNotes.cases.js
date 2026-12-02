'use strict';

/**
 * HN-2 — the case matrix behind "an empty Additional notes box changes nothing".
 *
 * Two layers, both hashed AS DEVELOP RENDERED THEM (origin/develop 3fc6813, the
 * committed contract bundle, before `additionalNotes` existed) into
 * `additionalNotes.golden.json`:
 *
 *   render   HN-1b's matrix (every visit type × chip sets × findings × office
 *            line sets) × every office-line placement, including "no placement
 *            key at all" — renderVisitNote's output.
 *   compose  every visit type AND the generic (null) note, through the whole
 *            composer — template, medical history, treatment block, existing
 *            treatment, typed-name block — compose('note').preview and its
 *            payload.text.
 *
 * hygAdditionalNotes.test.js renders the same cases with the box absent, empty
 * and whitespace-only, and requires the same hashes. Nothing here may depend on
 * the clock, the office registry or a database.
 *
 * Synthetic wording only. No patient data anywhere.
 */

const crypto = require('node:crypto');
const placementMatrix = require('./noteLinePlacement.matrix');

/** 'absent' is a line with no placement key at all (HN-1's shape). */
const PLACEMENT_SETS = ['absent', 'under_assessment', 'under_assessment_spaced', 'same_line', 'above_plan'];

/** @param {any} contract */
function renderCases(contract) {
  const out = [];
  for (const c of placementMatrix.cases(contract)) {
    for (const placement of PLACEMENT_SETS) {
      const lines = c.input.officeNoteLines;
      const input =
        lines === undefined || placement === 'absent'
          ? c.input
          : { ...c.input, officeNoteLines: lines.map((l) => ({ ...l, placement })) };
      out.push({ key: `${c.key}|${placement}`, input });
    }
  }
  return out;
}

const ACTOR = 'hygienist@carein.ai';
const SIGNATURE = ['Synthetic Hygienist, RDH', 'Supervising: Dr. Synthetic'];

/** A slip with every box the note reads filled in, for one visit type (or null). */
function fullSlip(contract, visitType) {
  return {
    ...contract.emptySlip(),
    doneToday: ['prophy', 'fluoride'],
    doneTodayNote: 'Synthetic done-today note.',
    xrayTypes: ['BW-4', 'PA'],
    paDetails: 'Synthetic PA detail, #30.',
    examStatus: null,
    patientConcerns: 'Synthetic concern, sensitivity UL.',
    hygieneFindings: 'Synthetic finding, UR quad.',
    nextVisit: { type: 'Recall', intervalMonths: 6, lengthMin: 60, withDoctor: true },
    frontDeskNote: 'Synthetic front desk note.',
    financialNote: 'Synthetic financial note.',
    productsDispensed: ['Synthetic paste'],
    visitType,
    visitTypeSource: visitType ? 'manual' : null,
    noteFields: {
      ste: { grades: ['WNL'], detail: '' },
      hte: { grades: ['WNL'], detail: '' },
      drs: { grades: [], detail: 'Synthetic' },
      oh: { grades: ['Good'], detail: 'synthetic detail' },
    },
    rtc: '6 mo recall',
    perioChartUpdated: visitType === 'perio_maint' ? 'yes' : null,
    medicalHistory: { status: 'changes', text: 'Synthetic medication change.' },
    srpQuads: visitType === 'srp' ? [1, 3] : [],
  };
}

function item(over = {}) {
  return {
    id: 'item-0001',
    teeth: [3],
    code: 'Crown',
    category: 'Restorative',
    surfaces: ['O'],
    dx: ['D'],
    priority: 'urgent',
    motivation: ['pain'],
    status: 'proposed',
    scheduleNext: true,
    photos: [],
    createdBy: ACTOR,
    createdAt: '2026-09-08T14:00:00.000Z',
    ...over,
  };
}

const EXISTING_TX = {
  status: 'loaded',
  items: [
    {
      procNum: 1,
      code: 'D2740',
      description: 'Synthetic crown',
      tooth: '30',
      surface: '',
      dateTp: '2026-01-01',
      scheduled: false,
      clinical: 'worse_urgent',
      patient: 'wants_to_wait',
      waitTimeframe: null,
      note: null,
    },
  ],
};

const OFFICE_LINES = [{ trigger: 'fluoride', text: 'Synthetic office fluoride line.', placement: 'above_plan' }];

/**
 * The compose-level cases: every visit type plus the generic note, each with
 * and without treatment, existing treatment and office lines.
 * @param {any} contract
 */
function composeCases(contract) {
  const out = [];
  for (const visitType of [null, ...contract.VISIT_TYPES]) {
    for (const extras of ['bare', 'everything']) {
      const everything = extras === 'everything';
      out.push({
        key: `${visitType ?? 'generic'}|${extras}`,
        visit: {
          visitId: 'visit-0001',
          office: 'roland',
          aptNum: 900001,
          patNum: 12827,
          visitDate: '2026-09-08',
          slip: fullSlip(contract, visitType),
          items: [],
        },
        ctx: {
          items: everything ? [item()] : [],
          actor: ACTOR,
          signature: everything ? SIGNATURE : [],
          existingTx: everything ? EXISTING_TX : undefined,
          officeNoteLines: everything ? OFFICE_LINES : undefined,
        },
      });
    }
  }
  return out;
}

/** @param {unknown} value */
function hash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

module.exports = { renderCases, composeCases, hash, PLACEMENT_SETS, ACTOR, SIGNATURE, fullSlip, item, EXISTING_TX, OFFICE_LINES };
