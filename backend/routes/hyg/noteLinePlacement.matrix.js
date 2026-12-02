'use strict';

/**
 * HN-1b — the case matrix behind the "byte-identical to develop" pin.
 *
 * Every visit type × several Done-today chip sets × Findings filled / blank ×
 * several office-line sets (none at all, one Fluoride line, a line for every
 * trigger, duplicate wording, Fl2's own sentence). `noteLinePlacement.golden.json`
 * holds the sha256 of each case's rendered note AS DEVELOP RENDERED IT
 * (origin/develop cd0df2d, the committed contract bundle, before placement
 * existed). hygNoteLinePlacement.test.js renders the same cases with today's
 * renderer — lines carrying `placement: 'under_assessment'`, and lines with no
 * placement at all — and requires the same hashes.
 *
 * Synthetic wording only. No patient data anywhere.
 */

const crypto = require('node:crypto');

const FLUORIDE = '5% sodium fluoride varnish applied.';

/** @param {{ VISIT_TYPES: readonly string[], DONE_TODAY_OPTIONS: ReadonlyArray<{ id: string, retired?: boolean }>, HYG_NOTE_LINE_TRIGGERS: readonly string[] }} contract */
function cases(contract) {
  const live = contract.DONE_TODAY_OPTIONS.filter((o) => !o.retired).map((o) => o.id);
  const chipSets = {
    none: [],
    fluoride: ['fluoride'],
    prophyFluoride: ['prophy', 'fluoride'],
    every: live,
  };
  const lineSets = {
    absent: undefined,
    fluoride: [{ trigger: 'fluoride', text: FLUORIDE }],
    everyTrigger: contract.HYG_NOTE_LINE_TRIGGERS.map((t) => ({ trigger: t, text: `Office line for ${t}.` })),
    duplicate: [
      { trigger: 'prophy', text: 'Duplicate wording.' },
      { trigger: 'fluoride', text: 'duplicate wording' },
    ],
    fl2Sentence: [{ trigger: 'fluoride', text: '  5% Sodium Fluoride Varnish Applied  ' }],
  };
  const out = [];
  for (const visitType of contract.VISIT_TYPES) {
    for (const [chips, doneToday] of Object.entries(chipSets)) {
      for (const findings of ['', 'Synthetic finding, UR quad.']) {
        for (const [set, lines] of Object.entries(lineSets)) {
          out.push({
            key: `${visitType}|${chips}|${findings ? 'findings' : 'blank'}|${set}`,
            input: {
              visitType,
              fields: {
                ste: { grades: ['WNL'], detail: '' },
                hte: { grades: ['WNL'], detail: '' },
                drs: { grades: [], detail: 'Synthetic' },
              },
              chiefComplaint: 'None',
              findings,
              rtc: '',
              doneToday,
              xrayTypes: [],
              productsDispensed: [],
              recallMonths: 6,
              perioChartUpdated: null,
              srpQuads: visitType === 'srp' ? [1, 3] : [],
              ...(lines === undefined ? {} : { officeNoteLines: lines }),
            },
          });
        }
      }
    }
  }
  return out;
}

/** @param {readonly string[]} lines */
function hash(lines) {
  return crypto.createHash('sha256').update(JSON.stringify(lines)).digest('hex');
}

module.exports = { cases, hash, FLUORIDE };
