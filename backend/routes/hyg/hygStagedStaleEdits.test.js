'use strict';

/**
 * An answer or a treatment item saved AFTER a unit is staged — end to end
 * through /api/hyg.
 *
 * THE DEFECT: the staged words still sent (she approved them) and her later
 * edit silently never reached the chart. Now the staged payload carries
 * `slipAnswersDigest` and `treatmentItemsDigest`, and an answer or an item
 * saved after staging:
 *
 *   1. marks the unit "Out of date" with staleReason `slip_answers` or
 *      `treatment_items` — in the save's own response and on the visit GET;
 *   2. refuses the Send with PREVIEW_CHANGED and ZERO Open Dental writes, the
 *      unit left Staged;
 *   3. clears when she stages again, and that unit sends, with the new words.
 *
 * One test per family the note prints, and per kind of item change. Then:
 *   - saving the slip or an item again with the same values, re-opening the
 *     visit, or changing something the unit does not print, never marks it;
 *   - a unit staged before a digest existed is current and sends;
 *   - the Additional notes box, the medical history, existing treatment and the
 *     office template still report THEIR OWN reason;
 *   - the Router and the TC handoff.
 *
 * NOTHING HERE ADDS A WRITE: the change can only add a refusal and a flag.
 * Synthetic text only. Test patient 12827 (roland). No patient data anywhere.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');

const DATE = '2026-09-08';
const Q = '?office=roland&date=' + DATE;
const QO = '?office=roland';

/** A treatment-planned procedure, for the existing-treatment answers. */
function tpRow(over = {}) {
  return {
    ProcNum: 5001, PatNum: 12827, AptNum: 0, ProcStatus: 'TP', ProcFee: '1200.00', procCode: 'D2740',
    descript: 'Crown', ToothNum: '30', Surf: '', DateTP: '2026-06-20', priority: '', ClinicNum: 0,
    ...over,
  };
}

/** Open Dental, with a GroupNote that lands and reads back, and a slip upload. */
function od({ procedures = [{ ProcNum: 5001 }] } = {}) {
  const client = new FakeOd({
    '/appointments': [apptRow({ AptNum: 900001, PatNum: 12827, AptDateTime: DATE + ' 08:00:00' })],
    '/operatories': [operatoryRow()],
    '/appointmenttypes': [{ AppointmentTypeNum: 3, AppointmentTypeName: 'Prophy Adult' }],
    '/providers': [{ ProvNum: 1, Abbr: 'DOC1' }, { ProvNum: 7, Abbr: 'HYG1' }],
    '/patients/12827': patientRow(),
    '/procedurelogs': procedures,
    '/procedurelogs/GroupNotes': [],
    '/definitions': [{ DefNum: 401, ItemName: 'ODHQ' }, { DefNum: 473, ItemName: 'Routers' }],
  });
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
    '/documents/Upload': { ok: true, status: 200, data: { DocNum: 4711 } },
  };
  return client;
}

async function open(app) {
  const res = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/open' + Q);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.visit;
}

async function saveSlip(app, slip) {
  const saved = await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q, { body: { slip } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  return saved.body.visit;
}

async function stage(app, kind) {
  const res = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q, { body: { kind } });
  assert.equal(res.status, 201, kind + ' ' + JSON.stringify(res.body));
  return res.body.visit;
}

async function read(app) {
  const res = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.visit;
}

const byKind = (visit, kind) => visit.stagedWrites.find((w) => w.kind === kind);

function send(app, visit, kinds) {
  return api(app.baseUrl, 'POST', '/api/hyg/visit/900001/send' + Q, {
    body: { confirm: kinds.map((kind) => ({ kind, previewFingerprint: byKind(visit, kind).previewFingerprint })) },
  });
}

/** Current: no flag, and no reason beside it. */
function assertCurrent(visit, kind, why) {
  assert.equal(byKind(visit, kind).existingTxStale, false, why);
  assert.equal(byKind(visit, kind).staleReason, undefined, why);
}

function assertOutOfDate(visit, kind, reason, why) {
  assert.equal(byKind(visit, kind).existingTxStale, true, why);
  assert.equal(byKind(visit, kind).staleReason, reason, why);
}

/** The Open Dental MUTATIONS since `from` (FakeOd records every write it is asked for). */
const writesSince = (client, from) => client.writes.slice(from);

const RECALL = {
  visitType: 'adult_prophy_recall',
  visitTypeSource: 'manual',
  noteFields: { calculus: { grades: ['Slight'], detail: 'Lower ant' } },
  patientConcerns: 'First synthetic concern',
  hygieneFindings: 'First synthetic finding',
  rtc: '6 mo',
  doneToday: ['prophy'],
  xrayTypes: ['BW-4', 'PA'],
  paDetails: 'Tooth 30, first synthetic reason',
  productsDispensed: ['Synthetic paste'],
  nextVisit: { type: null, intervalMonths: 6, lengthMin: null, withDoctor: false },
};

/**
 * One family per row: the slip it starts from, the answer changed after the
 * note is staged, and words the RE-STAGED note must print (and the first one
 * must not). `router` says whether the ROUTER prints that answer too: it prints
 * the slip's own lines whatever the visit type, and none of the template
 * note's graded rows, RTC, perio-chart line, SRP quads or visit type.
 */
const FAMILIES = [
  {
    name: 'a graded answer',
    router: false,
    base: RECALL,
    edit: (s) => ({ ...s, noteFields: { ...s.noteFields, calculus: { grades: ['Heavy'], detail: 'U post' } } }),
    prints: 'Heavy U post',
  },
  {
    name: 'patient concerns',
    router: true,
    base: RECALL,
    edit: (s) => ({ ...s, patientConcerns: 'Second synthetic concern' }),
    prints: 'Chief complaint: Second synthetic concern',
  },
  {
    name: 'findings',
    router: true,
    base: RECALL,
    edit: (s) => ({ ...s, hygieneFindings: 'Second synthetic finding' }),
    prints: 'Findings: Second synthetic finding',
  },
  {
    name: 'RTC',
    router: false,
    base: RECALL,
    edit: (s) => ({ ...s, rtc: '3 mo' }),
    prints: 'RTC: 3 mo',
  },
  {
    name: 'done today',
    router: true,
    base: { ...RECALL, visitType: 'laser', doneToday: ['laser-ur'] },
    edit: (s) => ({ ...s, doneToday: [...s.doneToday, 'laser-ll'] }),
    prints: 'UR, LL',
  },
  {
    name: 'x-rays',
    router: true,
    base: RECALL,
    edit: (s) => ({ ...s, xrayTypes: [...s.xrayTypes, 'PANO'] }),
    prints: 'Radiographs taken: BW-4, PA, PANO',
  },
  {
    name: 'PA details',
    router: true,
    base: RECALL,
    edit: (s) => ({ ...s, paDetails: 'Tooth 14, second synthetic reason' }),
    prints: 'PA details: Tooth 14, second synthetic reason',
  },
  {
    name: 'products dispensed',
    router: true,
    base: RECALL,
    edit: (s) => ({ ...s, productsDispensed: [...s.productsDispensed, 'Synthetic rinse'] }),
    prints: 'Products dispensed: Synthetic paste, Synthetic rinse',
  },
  {
    name: 'the recall interval',
    router: true,
    base: RECALL,
    edit: (s) => ({ ...s, nextVisit: { ...s.nextVisit, intervalMonths: 3 } }),
    prints: 'Return for Recall in 3 months',
  },
  {
    name: 'perio chart updated',
    router: false,
    base: { ...RECALL, visitType: 'perio_maint', perioChartUpdated: 'yes' },
    edit: (s) => ({ ...s, perioChartUpdated: 'no' }),
    prints: 'Perio chart NOT updated',
  },
  {
    name: 'SRP quads',
    router: false,
    base: { ...RECALL, visitType: 'srp', srpQuads: [1] },
    edit: (s) => ({ ...s, srpQuads: [1, 3] }),
    prints: 'Cavitron and hand scaled Quad 1, 3',
  },
  {
    name: 'the visit type',
    router: false,
    base: RECALL,
    edit: (s) => ({ ...s, visitType: 'adult_prophy_np' }),
    prints: 'Patient presents for new pt appointment.',
  },
  {
    name: 'the visit type, picked on a generic note',
    router: false,
    base: { ...RECALL, visitType: null, visitTypeSource: null },
    edit: (s) => ({ ...s, visitType: 'adult_prophy_recall', visitTypeSource: 'manual' }),
    prints: 'Patient presents for recall appointment.',
  },
  {
    name: 'a line only the generic note prints (the front desk note)',
    router: true,
    base: { ...RECALL, visitType: null, visitTypeSource: null, frontDeskNote: 'First synthetic desk note' },
    edit: (s) => ({ ...s, frontDeskNote: 'Second synthetic desk note' }),
    prints: 'For the front desk: Second synthetic desk note',
  },
];

for (const family of FAMILIES) {
  test(`${family.name} changed after the note is staged: out of date (slip_answers), the Send refuses with nothing written, staging again sends`, async () => {
    const client = od();
    const app = await bootHygApp({ od: client });
    try {
      let visit = await open(app);
      visit = await saveSlip(app, { ...visit.slip, ...family.base });
      await stage(app, 'router');
      visit = await stage(app, 'note');
      assertCurrent(visit, 'note', 'current the moment it is staged');
      const first = byKind(visit, 'note');
      assert.ok(!first.preview.join('\n').includes(family.prints), 'the first note does not say the later answer');

      // THE EDIT. In the save's own response — the tray need not wait for a GET.
      visit = await saveSlip(app, family.edit(visit.slip));
      assertOutOfDate(visit, 'note', 'slip_answers', 'in the save response');
      // The staged words are untouched: still exactly what she approved.
      assert.equal(byKind(visit, 'note').previewFingerprint, first.previewFingerprint);
      assert.deepEqual(byKind(visit, 'note').preview, first.preview);
      // The Router beside it, by what the ROUTER reads — not what the note does.
      if (family.router) assertOutOfDate(visit, 'router', 'slip_answers', 'the Router prints this answer too');
      else assertCurrent(visit, 'router', 'the Router does not print this answer');
      // And on the visit GET.
      visit = await read(app);
      assertOutOfDate(visit, 'note', 'slip_answers', 'on the GET');

      // THE SEND REFUSES, whole, before any write.
      const before = client.writes.length;
      const refused = await send(app, visit, ['note']);
      assert.equal(refused.status, 409, JSON.stringify(refused.body));
      assert.equal(refused.body.code, 'PREVIEW_CHANGED');
      assert.match(
        refused.body.error,
        /^An answer it prints changed after the note was staged\. Nothing was sent\. Stage it again/
      );
      // With the Router beside it: the whole batch, and still nothing written.
      const both = await send(app, visit, ['note', 'router']);
      assert.equal(both.status, 409, JSON.stringify(both.body));
      assert.equal(both.body.code, 'PREVIEW_CHANGED');
      assert.deepEqual(writesSince(client, before), [], 'zero Open Dental writes');
      visit = await read(app);
      assert.equal(byKind(visit, 'note').state, 'Staged', 'nothing was attempted, so it is not Failed');
      assert.equal(byKind(visit, 'router').state, 'Staged');

      // STAGE AGAIN: current, the new words, and it sends them.
      visit = await stage(app, 'note');
      assertCurrent(visit, 'note', 're-staged');
      const second = byKind(visit, 'note');
      assert.ok(second.preview.join('\n').includes(family.prints), second.preview.join('\n'));
      const sent = await send(app, visit, ['note']);
      assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
      const writes = writesSince(client, before);
      assert.deepEqual(writes.map((w) => w[2]), ['/procedurelogs/GroupNote'], 'one GroupNote and nothing else');
      assert.equal(writes[0][3].Note, second.preview.join('\n'), 'the note sent is the note she read');
      assert.ok(String(writes[0][3].Note).includes(family.prints));
      assert.equal(byKind(await read(app), 'note').state, 'Written');
    } finally {
      await app.close();
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Nothing but an answer moves it (Step 0 d)
// ─────────────────────────────────────────────────────────────────────────────

/** The same object with its keys in reverse order, recursively. */
function reversed(value) {
  if (Array.isArray(value)) return value.map(reversed);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).reverse().map((k) => [k, reversed(value[k])]));
  }
  return value;
}

for (const visitType of ['adult_prophy_recall', null]) {
  test(`${visitType || 'the generic note'}: saving the same slip again, re-opening, or changing what the note does not print never marks it out of date`, async () => {
    const client = od();
    const app = await bootHygApp({ od: client });
    try {
      let visit = await open(app);
      visit = await saveSlip(app, { ...visit.slip, ...RECALL, visitType, visitTypeSource: visitType ? 'manual' : null });
      await stage(app, 'router');
      visit = await stage(app, 'note');
      const bothCurrent = (v, why) => {
        assertCurrent(v, 'note', why);
        assertCurrent(v, 'router', why);
      };
      bothCurrent(visit, 'staged');

      // The autosave of an untouched form: the whole slip, the same values.
      visit = await saveSlip(app, visit.slip);
      bothCurrent(visit, 'saved again, identical');
      visit = await saveSlip(app, JSON.parse(JSON.stringify(visit.slip)));
      bothCurrent(visit, 'saved again, through JSON');
      visit = await saveSlip(app, reversed(visit.slip));
      bothCurrent(visit, 'saved again, keys in another order');

      // The page re-opened (the upsert), and plain reads.
      visit = await open(app);
      bothCurrent(visit, 're-opened');
      bothCurrent(await read(app), 'read');

      // A graded row touched and cleared: present and empty prints the same blank.
      visit = await saveSlip(app, { ...visit.slip, noteFields: { ...visit.slip.noteFields, stain: { grades: [], detail: '' } } });
      bothCurrent(visit, 'an empty graded row');

      // Answers neither prints.
      visit = await saveSlip(app, { ...visit.slip, collectAtCheckout: { items: ['fl2'], other: 'Floss picks' } });
      bothCurrent(visit, 'collect at checkout');
      // The ortho screening is a slip field, and the green sheet autosaves the
      // whole slip — neither prints any of it.
      visit = await saveSlip(app, {
        ...visit.slip,
        orthoScreening: { ...contract.emptyOrthoScreening(), noteForTc: 'Synthetic screening note' },
      });
      bothCurrent(visit, 'the ortho screening');
      if (visitType) {
        visit = await saveSlip(app, { ...visit.slip, visitTypeSource: 'auto' });
        bothCurrent(visit, 'suggested or chosen');
      }

      // Both still what she staged, and both still send.
      const before = client.writes.length;
      const sent = await send(app, visit, ['note', 'router']);
      assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
      assert.deepEqual(writesSince(client, before).map((w) => w[2]), ['/procedurelogs/GroupNote', '/documents/Upload']);
    } finally {
      await app.close();
    }
  });
}

test('the Send itself, the Router and the staged rows do not write the slip: a note staged, then everything else sent, is still current', async () => {
  const client = od();
  const app = await bootHygApp({ od: client });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    const slipBefore = JSON.stringify(visit.slip);
    visit = await stage(app, 'note');
    visit = await stage(app, 'router');
    const sent = await send(app, visit, ['router']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
    visit = await read(app);
    assert.equal(byKind(visit, 'router').state, 'Written');
    assert.equal(JSON.stringify(visit.slip), slipBefore, 'the send wrote nothing to the slip');
    assertCurrent(visit, 'note', 'after another unit was sent');
  } finally {
    await app.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// A note staged before the digest existed
// ─────────────────────────────────────────────────────────────────────────────

test('a note staged before this change (no digest on its payload) is current, and sends the words she approved', async () => {
  const client = od();
  const db = new FakeHygDb();
  const app = await bootHygApp({ od: client, db });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    visit = await stage(app, 'note');
    const staged = byKind(visit, 'note');

    // The row as an older build stored it: every key but the new one.
    const row = db.hyg_staged_write.find((w) => w.kind === 'note');
    const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
    assert.match(payload.slipAnswersDigest, /^[0-9a-f]{64}$/, 'a note staged now carries it');
    const { slipAnswersDigest: _dropped, ...legacy } = payload;
    row.payload = typeof row.payload === 'string' ? JSON.stringify(legacy) : legacy;

    // An answer changed afterwards: nothing recorded what it was composed
    // from, so it is treated as current — exactly as before this change.
    visit = await saveSlip(app, { ...visit.slip, hygieneFindings: 'Second synthetic finding' });
    assertCurrent(visit, 'note', 'no digest, no comparison');
    assertCurrent(await read(app), 'note', 'on the GET');

    const before = client.writes.length;
    const sent = await send(app, visit, ['note']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
    const writes = writesSince(client, before);
    assert.deepEqual(writes.map((w) => w[2]), ['/procedurelogs/GroupNote']);
    assert.equal(writes[0][3].Note, staged.preview.join('\n'), 'the staged words, byte for byte');
  } finally {
    await app.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// The other four reasons keep their own name
// ─────────────────────────────────────────────────────────────────────────────

test('the Additional notes box and the medical history still report THEIR OWN reason, alone and beside a changed answer', async () => {
  const client = od();
  const app = await bootHygApp({ od: client });
  try {
    let visit = await open(app);
    const base = { ...visit.slip, ...RECALL, additionalNotes: 'First synthetic words.', medicalHistory: { status: 'no_changes' } };
    visit = await saveSlip(app, base);
    visit = await stage(app, 'note');
    assertCurrent(visit, 'note', 'staged');

    // Alone.
    visit = await saveSlip(app, { ...base, additionalNotes: 'Different synthetic words.' });
    assertOutOfDate(visit, 'note', 'additional_notes', 'only the box');
    visit = await saveSlip(app, { ...base, medicalHistory: { status: 'changes', text: 'Synthetic change' } });
    assertOutOfDate(visit, 'note', 'medical_history', 'only the medical history');
    visit = await saveSlip(app, base);
    assertCurrent(visit, 'note', 'put back as staged');

    // Beside a changed answer: the older reason is still the one named.
    visit = await saveSlip(app, { ...base, rtc: '3 mo', additionalNotes: 'Different synthetic words.' });
    assertOutOfDate(visit, 'note', 'additional_notes', 'the box and RTC');
    visit = await saveSlip(app, { ...base, rtc: '3 mo', additionalNotes: '', medicalHistory: null });
    assertOutOfDate(visit, 'note', 'medical_history', 'all three');
    const before = client.writes.length;
    const refused = await send(app, visit, ['note']);
    assert.equal(refused.body.code, 'PREVIEW_CHANGED');
    assert.match(refused.body.error, /^The medical-history answer changed after the note was staged/);
    assert.deepEqual(writesSince(client, before), []);

    // Only the answer left changed: now it is slip_answers.
    visit = await saveSlip(app, { ...base, rtc: '3 mo' });
    assertOutOfDate(visit, 'note', 'slip_answers', 'only RTC');
  } finally {
    await app.close();
  }
});

test('existing treatment still reports its own reason, alone and beside a changed answer', async () => {
  const client = od({
    procedures: [tpRow(), tpRow({ ProcNum: 5002, procCode: 'D2950', descript: 'Core buildup' })],
  });
  const app = await bootHygApp({ od: client });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    const loaded = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001/existing-tx' + QO);
    assert.equal(loaded.status, 200, JSON.stringify(loaded.body));
    await stage(app, 'router');
    visit = await stage(app, 'note');
    assertCurrent(visit, 'note', 'staged');

    const answer = { clinical: null, patient: 'wants_to_wait', waitTimeframe: '3_months', note: null };
    const put = await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001/existing-tx/5001' + QO, { body: answer });
    assert.equal(put.status, 200, JSON.stringify(put.body));
    visit = await read(app);
    assertOutOfDate(visit, 'note', 'existing_tx', 'only the answer');
    assertOutOfDate(visit, 'router', 'existing_tx', 'the Router too, as before');

    visit = await saveSlip(app, { ...visit.slip, hygieneFindings: 'Second synthetic finding' });
    assertOutOfDate(visit, 'note', 'existing_tx', 'beside a changed slip answer');
    assertOutOfDate(visit, 'router', 'existing_tx', 'the Router too: its older reason is still the one named');
    const before = client.writes.length;
    const refused = await send(app, visit, ['note']);
    assert.equal(refused.body.code, 'PREVIEW_CHANGED');
    assert.match(refused.body.error, /^The existing-treatment answers changed after the note was staged/);
    assert.deepEqual(writesSince(client, before), []);
  } finally {
    await app.close();
  }
});

test('the office template still reports its own reason, alone and beside a changed answer', async () => {
  const client = od();
  const db = new FakeHygDb();
  const app = await bootHygApp({ od: client, db });
  const VT = 'adult_prophy_recall';
  const saveTemplate = async () => {
    const admin = await bootHygApp({ role: 'admin', db });
    try {
      const lines = contract.NOTE_TEMPLATES[VT].lines.map((l) => ({ ...l }));
      lines[0] = { ...lines[0], text: 'Synthetic office recall wording.' };
      const res = await api(admin.baseUrl, 'POST', `/api/hyg/note-templates/${VT}?office=roland`, { body: { lines } });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    } finally {
      await admin.close();
    }
  };
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    visit = await stage(app, 'note');
    assertCurrent(visit, 'note', 'staged on the shipped template');

    await saveTemplate();
    visit = await read(app);
    assertOutOfDate(visit, 'note', 'note_template', 'only the template');

    visit = await saveSlip(app, { ...visit.slip, rtc: '3 mo' });
    assertOutOfDate(visit, 'note', 'note_template', 'beside a changed slip answer');
    const before = client.writes.length;
    const refused = await send(app, visit, ['note']);
    assert.equal(refused.body.code, 'PREVIEW_CHANGED');
    assert.match(refused.body.error, /note template changed after the note was staged/);
    assert.deepEqual(writesSince(client, before), []);

    // Staged again on the office template: current, and an answer changed now
    // is slip_answers — the template is no longer what differs.
    visit = await stage(app, 'note');
    assertCurrent(visit, 'note', 're-staged');
    assert.ok(byKind(visit, 'note').preview[0].startsWith('S:  Synthetic office recall wording.'));
    visit = await saveSlip(app, { ...visit.slip, rtc: '4 mo' });
    assertOutOfDate(visit, 'note', 'slip_answers', 'on an office template');
  } finally {
    await app.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// The ROUTER, and the TC handoff
// ─────────────────────────────────────────────────────────────────────────────

const CROWN = {
  teeth: [30], code: 'Crown', category: 'Restorative', surfaces: [], dx: ['D'],
  priority: 'urgent', motivation: [], status: 'proposed', scheduleNext: false, photos: [],
};

/** The stored payload of one staged row, whatever shape the fake database holds it in. */
function storedPayload(db, kind) {
  const row = db.hyg_staged_write.find((w) => w.kind === kind);
  return { row, payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload };
}

test('an answer the Router prints changed after it is staged: out of date (slip_answers), the Send refuses with nothing written, staging again files the new words', async () => {
  const client = od();
  const db = new FakeHygDb();
  const submitted = [];
  const app = await bootHygApp({
    od: client,
    db,
    tcSubmit: async (_req, { body }) => {
      submitted.push(body);
      return { ok: true, caseId: '8f3c1d20-0000-4000-8000-0000000000c4' };
    },
  });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    assert.equal((await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: CROWN })).status, 201);
    await stage(app, 'tc-handoff');
    visit = await stage(app, 'router');
    assertCurrent(visit, 'router', 'current the moment it is staged');
    const first = byKind(visit, 'router');
    assert.ok(first.preview.includes('Hygiene findings: First synthetic finding'));

    // The Router carries both digests; the handoff carries neither (it is recomposed).
    assert.match(storedPayload(db, 'router').payload.slipAnswersDigest, /^[0-9a-f]{64}$/);
    assert.match(storedPayload(db, 'router').payload.treatmentItemsDigest, /^[0-9a-f]{64}$/);
    assert.equal('slipAnswersDigest' in storedPayload(db, 'tc-handoff').payload, false);
    assert.equal('treatmentItemsDigest' in storedPayload(db, 'tc-handoff').payload, false);

    // THE EDIT, in the save's own response and on the GET.
    visit = await saveSlip(app, { ...visit.slip, hygieneFindings: 'Second synthetic finding' });
    assertOutOfDate(visit, 'router', 'slip_answers', 'in the save response');
    assert.deepEqual(byKind(visit, 'router').preview, first.preview, 'the staged words are untouched');
    assertCurrent(visit, 'tc-handoff', 'the handoff does not print findings');
    visit = await read(app);
    assertOutOfDate(visit, 'router', 'slip_answers', 'on the GET');

    // THE SEND REFUSES, whole: nothing filed, nothing to TC.
    const before = client.writes.length;
    const refused = await send(app, visit, ['router']);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'PREVIEW_CHANGED');
    assert.match(
      refused.body.error,
      /^An answer it prints changed after the slip was staged\. Nothing was sent\. Stage it again/
    );
    const batch = await send(app, visit, ['router', 'tc-handoff']);
    assert.equal(batch.status, 409, JSON.stringify(batch.body));
    assert.equal(batch.body.code, 'PREVIEW_CHANGED');
    assert.deepEqual(writesSince(client, before), [], 'zero Open Dental writes');
    assert.equal(submitted.length, 0, 'nothing reached TC');
    visit = await read(app);
    assert.equal(byKind(visit, 'router').state, 'Staged', 'nothing was attempted, so it is not Failed');

    // The handoff on its own is not held up by the Router: it prints neither.
    const handoffOnly = await send(app, visit, ['tc-handoff']);
    assert.equal(handoffOnly.status, 200, JSON.stringify(handoffOnly.body).slice(0, 400));
    assert.equal(submitted.length, 1);
    assert.deepEqual(writesSince(client, before), []);

    // STAGE AGAIN: current, the new words, and that slip is filed.
    visit = await stage(app, 'router');
    assertCurrent(visit, 'router', 're-staged');
    assert.ok(byKind(visit, 'router').preview.includes('Hygiene findings: Second synthetic finding'));
    const sent = await send(app, visit, ['router']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
    assert.deepEqual(writesSince(client, before).map((w) => w[2]), ['/documents/Upload'], 'one document and nothing else');
    assert.equal(byKind(await read(app), 'router').state, 'Written');
  } finally {
    await app.close();
  }
});

test('a record status is an answer the Router prints and the note does not', async () => {
  const app = await bootHygApp({ od: od() });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    assert.equal((await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: CROWN })).status, 201);
    await stage(app, 'note');
    visit = await stage(app, 'router');
    const record = contract.recordsNeededFor([CROWN])[0];
    assert.ok(byKind(visit, 'router').preview.some((l) => l.includes(record)), 'the Router lists the record');

    visit = await saveSlip(app, { ...visit.slip, recordsStatus: { [record]: 'on_file' } });
    assertOutOfDate(visit, 'router', 'slip_answers', 'the Router prints the status');
    assertCurrent(visit, 'note', 'the note prints no records');
  } finally {
    await app.close();
  }
});

test('the same save, read by each unit: a template answer marks the note and not the Router; a front-desk answer the Router and not the note', async () => {
  const app = await bootHygApp({ od: od() });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    await stage(app, 'router');
    visit = await stage(app, 'note');

    visit = await saveSlip(app, { ...visit.slip, rtc: '3 mo' });
    assertOutOfDate(visit, 'note', 'slip_answers', 'RTC is on the note');
    assertCurrent(visit, 'router', 'RTC is not on the Router');
    await stage(app, 'note');

    visit = await saveSlip(app, { ...visit.slip, frontDeskNote: 'Synthetic desk note', recareScheduled: 'yes' });
    assertCurrent(visit, 'note', 'the template note prints no front-desk line');
    assertOutOfDate(visit, 'router', 'slip_answers', 'the Router prints both');
  } finally {
    await app.close();
  }
});

test('a Router staged before the digests existed is current after an answer and an item change, and files the words she approved', async () => {
  const client = od();
  const db = new FakeHygDb();
  const app = await bootHygApp({ od: client, db });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    assert.equal((await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: CROWN })).status, 201);
    visit = await stage(app, 'router');
    const staged = byKind(visit, 'router');

    // The row as origin/develop stores a Router: no slip digest, no items digest.
    const { row, payload } = storedPayload(db, 'router');
    const { slipAnswersDigest: _a, treatmentItemsDigest: _b, ...legacy } = payload;
    row.payload = typeof row.payload === 'string' ? JSON.stringify(legacy) : legacy;

    visit = await saveSlip(app, { ...visit.slip, hygieneFindings: 'Second synthetic finding' });
    assertCurrent(visit, 'router', 'no slip digest, no comparison');
    const added = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: { ...CROWN, teeth: [19] } });
    assert.equal(added.status, 201);
    assertCurrent(added.body.visit, 'router', 'no items digest, no comparison');
    visit = await read(app);
    assertCurrent(visit, 'router', 'on the GET');

    const before = client.writes.length;
    const sent = await send(app, visit, ['router']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
    assert.deepEqual(writesSince(client, before).map((w) => w[2]), ['/documents/Upload']);
    assert.deepEqual(byKind(visit, 'router').preview, staged.preview, 'the staged words');
  } finally {
    await app.close();
  }
});

test('the TC handoff still goes out of date for ITS OWN reason, and the note does not when only the handoff changed', async () => {
  const app = await bootHygApp({ od: od() });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL, collectAtCheckout: { items: ['fl2'], other: '' } });
    assert.equal((await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: CROWN })).status, 201);
    await stage(app, 'tc-handoff');
    await stage(app, 'router');
    visit = await stage(app, 'note');

    visit = await saveSlip(app, { ...visit.slip, collectAtCheckout: { items: ['fl2', 'mouthwash'], other: '' } });
    assertOutOfDate(visit, 'tc-handoff', 'handoff', 'what TC would receive changed');
    assertCurrent(visit, 'note', 'the note does not print the collect list');
    assertCurrent(visit, 'router', 'nor does the Router');

    // An item: all three, each with its own word.
    const added = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: { ...CROWN, teeth: [19] } });
    assert.equal(added.status, 201);
    await stage(app, 'tc-handoff');
    visit = await read(app);
    assertCurrent(visit, 'tc-handoff', 're-staged');
    assertOutOfDate(visit, 'note', 'treatment_items', 'the note');
    assertOutOfDate(visit, 'router', 'treatment_items', 'the Router');
  } finally {
    await app.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// The treatment identified today, on the NOTE
// ─────────────────────────────────────────────────────────────────────────────

const FILLING = { ...CROWN, teeth: [19], code: 'Filling', surfaces: ['M', 'O'], priority: 'preventative' };

async function addItem(app, body) {
  const res = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.visit;
}

async function editItem(app, itemId, patch) {
  const res = await api(app.baseUrl, 'PUT', `/api/hyg/visit/900001/items/${itemId}` + Q, { body: patch });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.visit;
}

async function removeItem(app, itemId) {
  const res = await api(app.baseUrl, 'DELETE', `/api/hyg/visit/900001/items/${itemId}` + Q);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.visit;
}

/** One item change per row: what she does after staging, and words the re-staged note must (not) print. */
const ITEM_CHANGES = [
  {
    name: 'a treatment item added',
    change: (app) => addItem(app, FILLING),
    prints: 'Treatment identified today (2):',
  },
  {
    name: 'a treatment item edited',
    change: (app, visit) => editItem(app, visit.items[0].id, { priority: 'holding', teeth: [30, 31] }),
    prints: '#30, #31',
  },
  {
    name: 'a treatment item removed',
    change: (app, visit) => removeItem(app, visit.items[0].id),
    gone: 'Treatment identified today',
  },
];

for (const item of ITEM_CHANGES) {
  test(`${item.name} after the note is staged: out of date (treatment_items), the Send refuses with nothing written, staging again sends`, async () => {
    const client = od();
    const app = await bootHygApp({ od: client });
    try {
      let visit = await open(app);
      visit = await saveSlip(app, { ...visit.slip, ...RECALL });
      visit = await addItem(app, CROWN);
      visit = await stage(app, 'note');
      assertCurrent(visit, 'note', 'current the moment it is staged');
      const first = byKind(visit, 'note');
      assert.ok(first.preview.includes('Treatment identified today (1):'));

      // THE CHANGE. In the item route's own response — no GET needed.
      visit = await item.change(app, visit);
      assertOutOfDate(visit, 'note', 'treatment_items', 'in the item response');
      assert.deepEqual(byKind(visit, 'note').preview, first.preview, 'the staged words are untouched');
      visit = await read(app);
      assertOutOfDate(visit, 'note', 'treatment_items', 'on the GET');

      // THE SEND REFUSES, before any write.
      const before = client.writes.length;
      const refused = await send(app, visit, ['note']);
      assert.equal(refused.status, 409, JSON.stringify(refused.body));
      assert.equal(refused.body.code, 'PREVIEW_CHANGED');
      assert.match(
        refused.body.error,
        /^The treatment identified today changed after the note was staged\. Nothing was sent\. Stage it again/
      );
      assert.deepEqual(writesSince(client, before), [], 'zero Open Dental writes');
      assert.equal(byKind(await read(app), 'note').state, 'Staged', 'nothing was attempted');

      // STAGE AGAIN: current, the treatment as it is now, and it sends that.
      visit = await stage(app, 'note');
      assertCurrent(visit, 'note', 're-staged');
      const text = byKind(visit, 'note').preview.join('\n');
      if (item.prints) assert.ok(text.includes(item.prints), text);
      if (item.gone) assert.ok(!text.includes(item.gone), text);
      const sent = await send(app, visit, ['note']);
      assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
      const writes = writesSince(client, before);
      assert.deepEqual(writes.map((w) => w[2]), ['/procedurelogs/GroupNote'], 'one GroupNote and nothing else');
      assert.equal(writes[0][3].Note, text, 'the note sent is the note she read');
    } finally {
      await app.close();
    }
  });
}

test('an item saved again unchanged, or a field no line prints, never marks the note out of date — and it still sends', async () => {
  const client = od();
  const app = await bootHygApp({ od: client });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    await addItem(app, CROWN);
    visit = await addItem(app, FILLING);
    visit = await stage(app, 'note');
    assertCurrent(visit, 'note', 'staged');
    const [crown, filling] = visit.items;

    // The same values again: a PUT of what is already stored.
    visit = await editItem(app, crown.id, { priority: crown.priority, teeth: crown.teeth, code: crown.code });
    assertCurrent(visit, 'note', 'saved again, the same values');
    // Fields the note prints no line for.
    visit = await editItem(app, filling.id, { note: 'Synthetic item note' });
    assertCurrent(visit, 'note', 'the item note');
    visit = await editItem(app, filling.id, { scheduleNext: true, motivation: ['pain'] });
    assertCurrent(visit, 'note', 'schedule next and motivation');
    // A slip save beside it does not move the items digest.
    visit = await saveSlip(app, visit.slip);
    assertCurrent(visit, 'note', 'the slip saved again');
    assertCurrent(await read(app), 'note', 'read');

    const before = client.writes.length;
    const sent = await send(app, visit, ['note']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
    assert.deepEqual(writesSince(client, before).map((w) => w[2]), ['/procedurelogs/GroupNote']);
  } finally {
    await app.close();
  }
});

test('a note staged before the items digest existed is current after an item change, and sends the words she approved', async () => {
  const client = od();
  const db = new FakeHygDb();
  const app = await bootHygApp({ od: client, db });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    visit = await addItem(app, CROWN);
    visit = await stage(app, 'note');
    const staged = byKind(visit, 'note');

    // The row as the first commit of this branch would have stored it: the
    // slip digest, and no items digest.
    const row = db.hyg_staged_write.find((w) => w.kind === 'note');
    const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
    assert.match(payload.treatmentItemsDigest, /^[0-9a-f]{64}$/, 'a note staged now carries it');
    const { treatmentItemsDigest: _dropped, ...legacy } = payload;
    row.payload = typeof row.payload === 'string' ? JSON.stringify(legacy) : legacy;

    visit = await addItem(app, FILLING);
    assertCurrent(visit, 'note', 'no items digest, no comparison');
    // Its slip digest is still there, and still compared.
    visit = await saveSlip(app, { ...visit.slip, rtc: '3 mo' });
    assertOutOfDate(visit, 'note', 'slip_answers', 'the digest it does carry');
    visit = await saveSlip(app, { ...visit.slip, rtc: RECALL.rtc });
    assertCurrent(visit, 'note', 'put back');

    const before = client.writes.length;
    const sent = await send(app, visit, ['note']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
    const writes = writesSince(client, before);
    assert.deepEqual(writes.map((w) => w[2]), ['/procedurelogs/GroupNote']);
    assert.equal(writes[0][3].Note, staged.preview.join('\n'), 'the staged words, byte for byte');
  } finally {
    await app.close();
  }
});

test('beside an item change, an older reason and a slip answer are still the ones named; alone it is treatment_items', async () => {
  const app = await bootHygApp({ od: od() });
  try {
    let visit = await open(app);
    const base = { ...visit.slip, ...RECALL, medicalHistory: { status: 'no_changes' } };
    visit = await saveSlip(app, base);
    visit = await addItem(app, CROWN);
    visit = await stage(app, 'note');

    visit = await addItem(app, FILLING);
    assertOutOfDate(visit, 'note', 'treatment_items', 'only the item');
    visit = await saveSlip(app, { ...base, rtc: '3 mo' });
    assertOutOfDate(visit, 'note', 'slip_answers', 'an answer and the item');
    visit = await saveSlip(app, { ...base, rtc: '3 mo', medicalHistory: null });
    assertOutOfDate(visit, 'note', 'medical_history', 'all three');
    visit = await saveSlip(app, base);
    assertOutOfDate(visit, 'note', 'treatment_items', 'only the item again');
  } finally {
    await app.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// The treatment identified today, on the ROUTER
// ─────────────────────────────────────────────────────────────────────────────

for (const item of ITEM_CHANGES) {
  test(`${item.name} after the Router is staged: out of date (treatment_items), the Send refuses with nothing written, staging again files it`, async () => {
    const client = od();
    const app = await bootHygApp({ od: client });
    try {
      let visit = await open(app);
      visit = await saveSlip(app, { ...visit.slip, ...RECALL });
      visit = await addItem(app, CROWN);
      visit = await stage(app, 'router');
      assertCurrent(visit, 'router', 'current the moment it is staged');
      const first = byKind(visit, 'router');
      assert.ok(first.preview.includes('Treatment identified today (1):'));

      visit = await item.change(app, visit);
      assertOutOfDate(visit, 'router', 'treatment_items', 'in the item response');
      assert.deepEqual(byKind(visit, 'router').preview, first.preview, 'the staged words are untouched');
      visit = await read(app);
      assertOutOfDate(visit, 'router', 'treatment_items', 'on the GET');

      const before = client.writes.length;
      const refused = await send(app, visit, ['router']);
      assert.equal(refused.status, 409, JSON.stringify(refused.body));
      assert.equal(refused.body.code, 'PREVIEW_CHANGED');
      assert.match(
        refused.body.error,
        /^The treatment identified today changed after the slip was staged\. Nothing was sent\. Stage it again/
      );
      assert.deepEqual(writesSince(client, before), [], 'zero Open Dental writes');
      assert.equal(byKind(await read(app), 'router').state, 'Staged', 'nothing was attempted');

      visit = await stage(app, 'router');
      assertCurrent(visit, 'router', 're-staged');
      const text = byKind(visit, 'router').preview.join('\n');
      if (item.prints) assert.ok(text.includes(item.prints), text);
      if (item.gone) assert.ok(!text.includes(item.gone), text);
      const sent = await send(app, visit, ['router']);
      assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
      assert.deepEqual(writesSince(client, before).map((w) => w[2]), ['/documents/Upload'], 'one document and nothing else');
    } finally {
      await app.close();
    }
  });
}

test('an item saved again unchanged, or a field no line prints, never marks the Router out of date — and it still files', async () => {
  const client = od();
  const app = await bootHygApp({ od: client });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, ...RECALL });
    await addItem(app, CROWN);
    visit = await addItem(app, FILLING);
    visit = await stage(app, 'router');
    const [crown, filling] = visit.items;

    visit = await editItem(app, crown.id, { priority: crown.priority, teeth: crown.teeth, code: crown.code });
    assertCurrent(visit, 'router', 'saved again, the same values');
    visit = await editItem(app, filling.id, { note: 'Synthetic item note', scheduleNext: true, motivation: ['pain'] });
    assertCurrent(visit, 'router', 'fields no line prints');
    visit = await saveSlip(app, visit.slip);
    assertCurrent(visit, 'router', 'the slip saved again');

    const before = client.writes.length;
    const sent = await send(app, visit, ['router']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));
    assert.deepEqual(writesSince(client, before).map((w) => w[2]), ['/documents/Upload']);
  } finally {
    await app.close();
  }
});
