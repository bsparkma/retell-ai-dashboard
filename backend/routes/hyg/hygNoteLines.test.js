'use strict';

/**
 * HN-1 — each office's own Done-today note wording.
 *
 * What this file pins:
 *   1. The vocabulary: the migration's CHECK literals ARE the contract's
 *      trigger list, the list is in DONE_TODAY_OPTIONS order, every live chip
 *      maps to a trigger and the retired `polish` chip maps to none.
 *   2. The renderer: no office lines → byte-identical for every visit type;
 *      a ticked chip prints its office line under the assessment line (or at
 *      the end of the body where a template has none); a sentence the note
 *      already says is not repeated; FL2TX unchanged.
 *   3. The settings routes: hyg read for GET, admin.all for PUT, every
 *      refusal by name, read-back, audit with ids/slugs only, ZERO Open Dental.
 *   4. The note: an office's lines never render into another office's note,
 *      and preview == staged payload == the GroupNote Open Dental received.
 *
 * Synthetic data only: roland test patient 12827, valley test patient 7115.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const migration = require('../../migrations-tenant/1796200000000_hyg_note_lines');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');

const { useSyntheticStaff } = require('../../config/hygStaff.fixture');
useSyntheticStaff();

const DATE = '2026-09-08';
const FLUORIDE = '5% sodium fluoride varnish applied.';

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

// ─────────────────────────────────────────────────────────────────────────────
// 1. Vocabulary
// ─────────────────────────────────────────────────────────────────────────────

test('the migration CHECK literals are exactly HYG_NOTE_LINE_TRIGGERS, in order', () => {
  const check = migration.CHECKS.hyg_note_lines_trigger_check;
  const literals = [...check.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(literals, [...contract.HYG_NOTE_LINE_TRIGGERS]);
  assert.deepEqual(Object.keys(contract.HYG_NOTE_LINE_TRIGGER_LABELS), [...contract.HYG_NOTE_LINE_TRIGGERS]);
});

test('the trigger list is DONE_TODAY_OPTIONS order; every live chip maps to one, polish to none', () => {
  const firstSeen = [];
  for (const o of contract.DONE_TODAY_OPTIONS) {
    const t = contract.doneTodayTrigger(o.id);
    if (o.retired) {
      assert.equal(t, null, `retired chip ${o.id} must fire no office line`);
      continue;
    }
    assert.ok(t, `live chip ${o.id} has a trigger`);
    if (!firstSeen.includes(t)) firstSeen.push(t);
  }
  assert.deepEqual(firstSeen, [...contract.HYG_NOTE_LINE_TRIGGERS]);
  assert.equal(contract.doneTodayTrigger('srp-ll'), 'srp');
  assert.equal(contract.doneTodayTrigger('laser-ul'), 'laser');
  assert.equal(contract.doneTodayTrigger('polish'), null);
  assert.equal(contract.doneTodayTrigger('nonsense'), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. The renderer
// ─────────────────────────────────────────────────────────────────────────────

function input(visitType, over = {}) {
  return {
    visitType,
    fields: {},
    chiefComplaint: '',
    findings: '',
    rtc: '',
    doneToday: ['prophy', 'fluoride', 'srp-ur', 'laser-ll'],
    xrayTypes: [],
    productsDispensed: [],
    recallMonths: 6,
    perioChartUpdated: null,
    srpQuads: visitType === 'srp' ? [1] : [],
    ...over,
  };
}

test('with no office lines every visit type renders byte-identically to before', () => {
  for (const visitType of contract.VISIT_TYPES) {
    const before = contract.renderVisitNote(input(visitType));
    assert.deepEqual(contract.renderVisitNote(input(visitType, { officeNoteLines: [] })), before, visitType);
    // A line whose chip is not ticked prints nothing either.
    assert.deepEqual(
      contract.renderVisitNote(input(visitType, { officeNoteLines: [{ trigger: 'sealants', text: 'Sealant line.' }] })),
      before,
      visitType
    );
  }
});

test('the fluoride line sits directly under the assessment line, indented, with FL2TX unchanged', () => {
  const lines = contract.renderVisitNote(input('child_prophy_recall', { officeNoteLines: [{ trigger: 'fluoride', text: FLUORIDE }] }));
  const a = lines.findIndex((l) => l.startsWith('A:'));
  assert.ok(lines[a].includes('Polished, flossed, scaled as needed, FL2TX.'), 'FL2TX suffix unchanged');
  assert.equal(lines[a + 1], '    ' + FLUORIDE);
  assert.equal(lines.filter((l) => l.includes('sodium fluoride')).length, 1);
});

test('without an assessment line the office lines end the body, before the plan / RTC line', () => {
  const lines = (vt) => contract.renderVisitNote(input(vt, { doneToday: ['sealants', 'laser-ur'], officeNoteLines: [
    { trigger: 'sealants', text: 'Sealant line.' },
    { trigger: 'laser', text: 'Laser line.' },
  ] }));
  // DONE_TODAY_OPTIONS order: the laser chips come before Sealants.
  const sealant = lines('sealant');
  const sAt = sealant.indexOf('    Laser line.');
  assert.ok(sealant[sAt - 1].startsWith('Findings:'));
  assert.equal(sealant[sAt + 1], '    Sealant line.');
  assert.equal(sealant[sAt + 2], '');
  assert.ok(sealant[sAt + 3].startsWith('P:'));

  const laser = lines('laser');
  const lAt = laser.indexOf('    Laser line.');
  assert.ok(laser[lAt - 1].startsWith('No adverse reactions'));
  assert.equal(laser[lAt + 1], '    Sealant line.');
  assert.equal(laser[lAt + 2], '');
  assert.ok(laser[lAt + 3].startsWith('RTC:'));
});

test('a sentence the note already says is not repeated (Fl2 says the fluoride sentence itself)', () => {
  for (const text of [FLUORIDE, '5% Sodium Fluoride Varnish Applied', '  5% sodium fluoride varnish applied.  ']) {
    const before = contract.renderVisitNote(input('fl2'));
    const after = contract.renderVisitNote(input('fl2', { officeNoteLines: [{ trigger: 'fluoride', text }] }));
    assert.deepEqual(after, before, JSON.stringify(text));
  }
  // Two triggers with the same wording print it once.
  const twice = contract.renderVisitNote(input('adult_prophy_recall', { officeNoteLines: [
    { trigger: 'prophy', text: 'Duplicate wording.' },
    { trigger: 'fluoride', text: 'duplicate wording' },
  ] }));
  assert.equal(twice.filter((l) => l.trim().toLowerCase().startsWith('duplicate wording')).length, 1);
});

test('lines print in DONE_TODAY_OPTIONS order, whatever order they are given in', () => {
  const lines = contract.renderVisitNote(input('adult_prophy_recall', {
    doneToday: ['fluoride', 'prophy'],
    officeNoteLines: [
      { trigger: 'fluoride', text: 'Fluoride line.' },
      { trigger: 'prophy', text: 'Prophy line.' },
    ],
  }));
  const a = lines.findIndex((l) => l.startsWith('A:'));
  assert.deepEqual(lines.slice(a + 1, a + 3), ['    Prophy line.', '    Fluoride line.']);
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. The settings routes
// ─────────────────────────────────────────────────────────────────────────────

const PATH = '/api/hyg/admin/note-lines';

test('GET is hyg read access; nothing is seeded', async () => {
  const app = await bootHygApp({ role: 'hygiene' });
  try {
    const res = await api(app.baseUrl, 'GET', PATH + '?office=roland');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(contract.HygNoteLinesResponseSchema.safeParse(res.body).success);
    assert.deepEqual(res.body.lines.map((l) => l.trigger), [...contract.HYG_NOTE_LINE_TRIGGERS]);
    assert.ok(res.body.lines.every((l) => !l.saved && !l.enabled && l.text === ''));
    assert.equal(app.db.hyg_note_lines.length, 0);
  } finally {
    await app.close();
  }
});

test('PUT needs admin.all: a hygienist is refused and nothing is stored', async () => {
  const app = await bootHygApp({ role: 'hygiene' });
  try {
    const res = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', { body: { text: FLUORIDE, enabled: true } });
    assert.equal(res.status, 403);
    assert.equal(app.db.hyg_note_lines.length, 0);
  } finally {
    await app.close();
  }
});

test('an admin save is read back, audited with ids and slugs only, and reaches no Open Dental', async () => {
  const client = od();
  const app = await bootHygApp({ role: 'admin', od: client });
  try {
    const first = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', { body: { text: FLUORIDE, enabled: true } });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.ok(contract.HygNoteLineSaveResponseSchema.safeParse(first.body).success);
    assert.equal(first.body.line.text, FLUORIDE);
    assert.equal(first.body.line.enabled, true);
    assert.equal(first.body.line.saved, true);

    const off = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', { body: { text: FLUORIDE, enabled: false } });
    assert.equal(off.status, 200);
    assert.equal(off.body.line.enabled, false);

    const rows = app.db.audit.filter((r) => r.resource_type === 'hyg_note_line');
    assert.deepEqual(
      rows.map((r) => [r.action, r.resource_id, r.office, r.prior_state, r.result]),
      [
        // HN-1b: the slug gains the saved placement key (omitted → the default).
        ['CREATE', 'roland:fluoride', 'roland', 'none:on_35_under_assessment', 'SUCCESS'],
        ['UPDATE', 'roland:fluoride', 'roland', 'on:off_35_under_assessment', 'SUCCESS'],
      ]
    );
    for (const r of rows) assert.ok(!JSON.stringify(r).includes('sodium'), 'the wording is never in the trail');

    const got = await api(app.baseUrl, 'GET', PATH + '?office=roland');
    const fl = got.body.lines.find((l) => l.trigger === 'fluoride');
    assert.deepEqual([fl.text, fl.enabled, fl.saved], [FLUORIDE, false, true]);

    // THE SETTINGS ROUTES REACH NO OPEN DENTAL CLIENT AT ALL — not a read, not a write.
    assert.deepEqual(client.calls, []);
    assert.deepEqual(client.writes, []);
  } finally {
    await app.close();
  }
});

test('every refusal is named and stores nothing', async () => {
  const app = await bootHygApp({ role: 'admin' });
  try {
    const cases = [
      ['/fluoride', { text: '5% sodium fluoride varnish applied — both arches.', enabled: true }, 400, 'HYG_NOTE_LINE_NOT_OD_SAFE'],
      ['/fluoride', { text: '“Varnish” applied.', enabled: true }, 400, 'HYG_NOTE_LINE_NOT_OD_SAFE'],
      ['/fluoride', { text: 'Varnish applied at 5°.', enabled: true }, 400, 'HYG_NOTE_LINE_NOT_ASCII'],
      ['/fluoride', { text: 'Line one\nLine two', enabled: true }, 400, 'HYG_NOTE_LINE_CONTROL_CHAR'],
      ['/fluoride', { text: 'Tab\there', enabled: true }, 400, 'HYG_NOTE_LINE_CONTROL_CHAR'],
      ['/fluoride', { text: '   ', enabled: false }, 400, 'HYG_NOTE_LINE_EMPTY'],
      ['/fluoride', { text: 'x'.repeat(201), enabled: true }, 400, 'INVALID_BODY'],
      ['/fluoride', { text: FLUORIDE, enabled: true, office: 'valley' }, 400, 'INVALID_BODY'],
      ['/fluoride', { text: FLUORIDE, enabled: 'yes' }, 400, 'INVALID_BODY'],
      ['/polish', { text: FLUORIDE, enabled: true }, 404, 'HYG_NOTE_LINE_TRIGGER_NOT_FOUND'],
      ['/srp-ur', { text: FLUORIDE, enabled: true }, 404, 'HYG_NOTE_LINE_TRIGGER_NOT_FOUND'],
    ];
    for (const [suffix, body, status, code] of cases) {
      const res = await api(app.baseUrl, 'PUT', PATH + suffix + '?office=roland', { body });
      assert.equal(res.status, status, JSON.stringify([suffix, body, res.body]));
      assert.equal(res.body.code, code, JSON.stringify([suffix, body, res.body]));
    }
    // An office the session does not serve is refused by the hyg office gate.
    const bad = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=unknown', { body: { text: FLUORIDE, enabled: true } });
    assert.equal(bad.status, 400);
    assert.equal(app.db.hyg_note_lines.length, 0);
    assert.equal(app.db.audit.filter((r) => r.resource_type === 'hyg_note_line').length, 0);
  } finally {
    await app.close();
  }
});

test('a stored value that does not read back as asked is SAVE_NOT_CONFIRMED', async () => {
  const db = new FakeHygDb();
  const real = db.queryNoteLines.bind(db);
  db.queryNoteLines = (text, params) => {
    const out = real(text, params);
    for (const r of db.hyg_note_lines) r.line_text = 'Something else.';
    return out;
  };
  const app = await bootHygApp({ role: 'admin', db });
  try {
    const res = await api(app.baseUrl, 'PUT', PATH + '/fluoride?office=roland', { body: { text: FLUORIDE, enabled: true } });
    assert.equal(res.status, 500);
    assert.equal(res.body.code, 'SAVE_NOT_CONFIRMED');
  } finally {
    await app.close();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. The note
// ─────────────────────────────────────────────────────────────────────────────

async function saveLine(db, office, trigger, text, enabled = true) {
  const admin = await bootHygApp({ role: 'admin', db, hygOffices: ['roland', 'valley'] });
  try {
    const res = await api(admin.baseUrl, 'PUT', `${PATH}/${trigger}?office=${office}`, { body: { text, enabled } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  } finally {
    await admin.close();
  }
}

async function stageNote(app, office, doneToday = ['prophy', 'fluoride']) {
  const open = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/open' + Q(office));
  assert.equal(open.status, 200, JSON.stringify(open.body));
  const slip = { ...open.body.visit.slip, visitType: 'adult_prophy_recall', visitTypeSource: 'manual', doneToday };
  const saved = await api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q(office), { body: { slip } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const staged = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q(office), { body: { kind: 'note' } });
  assert.equal(staged.status, 201, JSON.stringify(staged.body));
  return { body: staged.body, row: staged.body.visit.stagedWrites.find((w) => w.kind === 'note') };
}

test("an office's lines render only into its own office's note (two offices, different lines)", async () => {
  const db = new FakeHygDb();
  await saveLine(db, 'roland', 'fluoride', 'Roland fluoride wording.');
  await saveLine(db, 'valley', 'fluoride', 'Valley fluoride wording.');
  await saveLine(db, 'valley', 'prophy', 'Valley prophy wording.');

  const app = await bootHygApp({ db, hygOffices: ['roland', 'valley'], od: od(12827), odByOffice: { valley: od(7115) } });
  try {
    const roland = (await stageNote(app, 'roland')).row.preview.join('\n');
    assert.ok(roland.includes('    Roland fluoride wording.'));
    assert.ok(!roland.includes('Valley'), 'no valley line in a roland note');

    const valley = (await stageNote(app, 'valley')).row.preview.join('\n');
    assert.ok(valley.includes('    Valley prophy wording.\n    Valley fluoride wording.'));
    assert.ok(!valley.includes('Roland'), 'no roland line in a valley note');
  } finally {
    await app.close();
  }
});

test('an OFF line is not printed', async () => {
  const db = new FakeHygDb();
  await saveLine(db, 'roland', 'fluoride', FLUORIDE, false);
  const app = await bootHygApp({ db, od: od() });
  try {
    const { row } = await stageNote(app, 'roland');
    assert.ok(!row.preview.join('\n').includes('sodium fluoride'));
  } finally {
    await app.close();
  }
});

test('preview == staged payload == the GroupNote Open Dental received, with the office line; a later setting change does not re-render it', async () => {
  const db = new FakeHygDb();
  await saveLine(db, 'roland', 'fluoride', FLUORIDE);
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
    const { row } = await stageNote(app, 'roland');
    assert.ok(row.preview.includes('    ' + FLUORIDE));
    const stored = db.hyg_staged_write.find((w) => w.kind === 'note');
    assert.equal(stored.payload.text, row.preview.join('\n'), 'preview == staged bytes');

    // The admin changes the wording AFTER staging. The staged note is not re-rendered.
    await saveLine(db, 'roland', 'fluoride', 'Changed after staging.');
    const after = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q('roland'));
    const still = after.body.visit.stagedWrites.find((w) => w.kind === 'note');
    assert.deepEqual(still.preview, row.preview);

    const sent = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/send' + Q('roland'), {
      body: { confirm: [{ kind: 'note', previewFingerprint: still.previewFingerprint }] },
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const write = client.writes.find((w) => w[2] === '/procedurelogs/GroupNote');
    assert.ok(write, 'the note was written on the human Send');
    assert.equal(write[3].Note, row.preview.join('\n'), 'sent bytes == preview');
    assert.ok(!write[3].Note.includes('Changed after staging.'));
  } finally {
    await app.close();
  }
});
