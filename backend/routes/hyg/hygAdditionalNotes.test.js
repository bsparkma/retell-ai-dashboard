'use strict';

/**
 * HN-2 — the visit's free-form "Additional notes" box.
 *
 *   1. BYTE-IDENTICAL: absent, "" and whitespace-only render and compose exactly
 *      what origin/develop did (additionalNotes.golden.json), for every visit
 *      type × the HN-1b matrix × every office-line placement, and through the
 *      whole composer for every visit type AND the generic note.
 *   2. WHERE IT PRINTS: after the template and the office lines, under
 *      "Additional notes:", one blank line above, paragraphs kept, before the
 *      treatment block and the typed-name block — on the templated note and the
 *      generic one.
 *   3. THE CAP: 20,000 characters go end to end into the GroupNote; 20,001 is a
 *      400 naming the field, and the stored text is not shortened.
 *   4. OLD SLIPS: a stored slip with no `additionalNotes` key reads and saves.
 *   5. CURRENCY: changing the box after the note is staged marks it out of date
 *      (staleReason additional_notes) and the Send refuses PREVIEW_CHANGED,
 *      writing nothing.
 *   6. NOWHERE ELSE: the Router (its lines AND the PDF bytes), the TC handoff
 *      payload and the checkout alert never carry it; neither do audit rows or
 *      the log.
 *
 * Synthetic text only. Test patient 12827 (roland). No patient data anywhere.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const composer = require('../../services/hyg/stagedWriteComposer');
const registry = require('../../platform/registry');
const tcCheckout = require('../../config/tcCheckout');
const cases = require('./additionalNotes.cases');
const golden = require('./additionalNotes.golden.json');
const { FakeOd, FakeHygDb, bootHygApp, api, apptRow, patientRow, operatoryRow } = require('./hygTestUtils');

const DATE = '2026-09-08';
const Q = '?office=roland&date=' + DATE;
/** A string nothing else in a note could contain, so "absent" means absent. */
const MARKER = 'ZQX7 synthetic additional marker';

const MULTI = [
  '',
  `${MARKER}, first paragraph line one.   `,
  'First paragraph line two.\r',
  '',
  '',
  '',
  '',
  '  Second paragraph, indented on purpose.',
  '',
  'Third paragraph.',
  '',
  '',
].join('\n');
const MULTI_BODY = [
  `${MARKER}, first paragraph line one.`,
  'First paragraph line two.',
  '',
  '  Second paragraph, indented on purpose.',
  '',
  'Third paragraph.',
];

const CROWN = {
  teeth: [30], code: 'Crown', category: 'Restorative', surfaces: [], dx: ['D'],
  priority: 'urgent', motivation: [], status: 'proposed', scheduleNext: false, photos: [],
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. Byte-identical to develop
// ─────────────────────────────────────────────────────────────────────────────

const EMPTY_VALUES = [
  ['absent', undefined],
  ['empty', ''],
  ['whitespace', '  \n\r\n \t \n'],
];

test('an empty box renders EXACTLY what develop rendered: every visit type × the matrix × every placement', () => {
  const all = cases.renderCases(contract);
  assert.equal(all.length, golden.renderCount);
  // Every visit type the contract knows, and every placement, are in the matrix.
  for (const vt of contract.VISIT_TYPES) assert.ok(all.some((c) => c.input.visitType === vt), vt);
  for (const p of contract.HYG_NOTE_LINE_PLACEMENTS) assert.ok(cases.PLACEMENT_SETS.includes(p), p);
  for (const [label, value] of EMPTY_VALUES) {
    for (const c of all) {
      const input = value === undefined ? c.input : { ...c.input, additionalNotes: value };
      assert.equal(cases.hash(contract.renderVisitNote(input)), golden.render[c.key], `${label}: ${c.key}`);
    }
  }
});

test('an empty box composes EXACTLY the note develop composed: every visit type and the generic note', () => {
  const all = cases.composeCases(contract);
  assert.equal(all.length, golden.composeCount);
  for (const [label, value] of EMPTY_VALUES) {
    for (const c of all) {
      const slip = { ...c.visit.slip };
      if (value === undefined) delete slip.additionalNotes;
      else slip.additionalNotes = value;
      const out = composer.compose('note', { visit: { ...c.visit, slip }, ...c.ctx });
      assert.equal(cases.hash({ preview: out.preview, text: out.payload.text }), golden.compose[c.key], `${label}: ${c.key}`);
      assert.equal('additionalNotesDigest' in out.payload, false, `${label}: ${c.key} stages no digest`);
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Where it prints, and how it is shaped
// ─────────────────────────────────────────────────────────────────────────────

test('the shaping: CRLF/CR → LF, trailing spaces dropped, 3+ blank lines → one, no leading/trailing blanks', () => {
  assert.deepEqual(contract.additionalNotesBody(MULTI), MULTI_BODY);
  // One or two blank lines are kept as typed.
  assert.deepEqual(contract.additionalNotesBody('a\n\nb\n\n\nc'), ['a', '', 'b', '', '', 'c']);
  assert.deepEqual(contract.additionalNotesBody('a\r\rb'), ['a', '', 'b']);
  for (const [, value] of EMPTY_VALUES) assert.deepEqual(contract.additionalNotesLines(value, 'x'), []);
  assert.deepEqual(contract.additionalNotesLines(42), []);
  // Exactly ONE blank line above the heading, whatever came before.
  assert.deepEqual(contract.additionalNotesLines('a', 'last'), ['', 'Additional notes:', 'a']);
  assert.deepEqual(contract.additionalNotesLines('a', ''), ['Additional notes:', 'a']);
});

test('renderVisitNote: after the template AND the office lines, in every placement, for every visit type', () => {
  for (const visitType of contract.VISIT_TYPES) {
    for (const placement of contract.HYG_NOTE_LINE_PLACEMENTS) {
      const base = {
        visitType,
        fields: {},
        chiefComplaint: 'None',
        findings: '',
        rtc: '6 mo',
        doneToday: ['prophy', 'fluoride'],
        xrayTypes: [],
        productsDispensed: [],
        recallMonths: 6,
        perioChartUpdated: null,
        srpQuads: visitType === 'srp' ? [1] : [],
        officeNoteLines: [{ trigger: 'prophy', text: 'Synthetic office line.', placement }],
      };
      const without = contract.renderVisitNote(base);
      const withNotes = contract.renderVisitNote({ ...base, additionalNotes: MULTI });
      const key = `${visitType}|${placement}`;
      // Everything before is untouched, then exactly: one blank, the heading, her lines.
      assert.deepEqual(withNotes.slice(0, without.length), without, key);
      const tail = withNotes.slice(without.length);
      const gap = without[without.length - 1].trim() === '' ? [] : [''];
      assert.deepEqual(tail, [...gap, 'Additional notes:', ...MULTI_BODY], key);
      // The office line, wherever it went, is ABOVE her notes.
      const office = withNotes.findIndex((l) => l.includes('Synthetic office line.'));
      assert.ok(office >= 0 && office < withNotes.indexOf('Additional notes:'), key);
    }
  }
});

function noteVisit(slip) {
  return {
    visitId: 'visit-0001', office: 'roland', aptNum: 900001, patNum: 12827, visitDate: DATE,
    slip: { ...contract.emptySlip(), ...slip },
    items: [],
  };
}

for (const visitType of [null, 'adult_prophy_recall', 'perio_maint', 'srp', 'fl2']) {
  test(`the composed note (${visitType ?? 'generic'}): her notes, then the treatment block, then the typed-name block`, () => {
    const slip = {
      ...cases.fullSlip(contract, visitType),
      additionalNotes: MULTI,
    };
    const out = composer.compose('note', {
      visit: noteVisit(slip),
      items: [cases.item()],
      actor: cases.ACTOR,
      signature: cases.SIGNATURE,
      existingTx: cases.EXISTING_TX,
      officeNoteLines: cases.OFFICE_LINES,
    });
    const p = out.preview;
    const h = p.indexOf('Additional notes:');
    assert.ok(h > 0, 'the heading prints');
    assert.equal(p[h - 1], '', 'one blank line above');
    assert.notEqual(p[h - 2], '', 'only one');
    assert.deepEqual(p.slice(h + 1, h + 1 + MULTI_BODY.length), MULTI_BODY, 'paragraphs kept');
    // Then a section break, then the treatment block, existing treatment, and the name block.
    assert.equal(p[h + 1 + MULTI_BODY.length], '', 'a break before the treatment block');
    const tx = p.indexOf('Treatment identified today (1):');
    assert.equal(tx, h + 2 + MULTI_BODY.length);
    assert.ok(p.findIndex((l) => l.startsWith('Existing treatment reviewed')) > tx);
    assert.ok(p.indexOf(cases.SIGNATURE[0]) > tx);
    assert.match(p[p.length - 1], /^Entered in CareIN by .* Unsigned\.$/);
    // Every other section of the note is exactly what it was without the box.
    const plain = composer.compose('note', {
      visit: noteVisit({ ...slip, additionalNotes: '' }),
      items: [cases.item()],
      actor: cases.ACTOR,
      signature: cases.SIGNATURE,
      existingTx: cases.EXISTING_TX,
      officeNoteLines: cases.OFFICE_LINES,
    }).preview;
    const strip = p.slice(0, h - 1).concat(p.slice(h + 1 + MULTI_BODY.length));
    if (visitType) {
      assert.deepEqual(strip, plain);
    } else {
      // The generic note gains section breaks before the blocks that follow her
      // notes (so the treatment block never reads as her next paragraph); the
      // words are otherwise the same, in the same order.
      const words = (lines) => lines.filter((l) => l.trim() !== '');
      assert.deepEqual(words(strip), words(plain));
    }
    // The preview IS the write.
    assert.equal(out.payload.text, p.join('\n'));
    assert.match(out.payload.additionalNotesDigest, /^[0-9a-f]{64}$/);
  });
}

test('her text is made OD-safe by the platform sanitizer, in the preview and the write alike', () => {
  const out = composer.compose('note', {
    visit: noteVisit({ visitType: 'adult_prophy_recall', additionalNotes: 'She said “thanks” — twice… ok' }),
    items: [],
    actor: cases.ACTOR,
  });
  assert.ok(out.preview.includes('She said "thanks" -- twice... ok'));
  assert.ok(out.payload.text.includes('She said "thanks" -- twice... ok'));
});

// ─────────────────────────────────────────────────────────────────────────────
// 3–6. End to end through /api/hyg
// ─────────────────────────────────────────────────────────────────────────────

function od() {
  const client = new FakeOd({
    '/appointments': [apptRow({ AptNum: 900001, PatNum: 12827, AptDateTime: DATE + ' 08:00:00' })],
    '/operatories': [operatoryRow()],
    '/appointmenttypes': [{ AppointmentTypeNum: 3, AppointmentTypeName: 'Prophy Adult' }],
    '/providers': [{ ProvNum: 1, Abbr: 'DOC1' }, { ProvNum: 7, Abbr: 'HYG1' }],
    '/patients/12827': patientRow(),
    '/procedurelogs': [{ ProcNum: 5001 }],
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

async function put(app, slip) {
  return api(app.baseUrl, 'PUT', '/api/hyg/visit/900001' + Q, { body: { slip } });
}

async function saveSlip(app, slip) {
  const saved = await put(app, slip);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  return saved.body.visit;
}

async function stage(app, kind) {
  const res = await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/staged-writes' + Q, { body: { kind } });
  assert.equal(res.status, 201, kind + ' ' + JSON.stringify(res.body));
  return res.body.visit;
}

const byKind = (visit, kind) => visit.stagedWrites.find((w) => w.kind === kind);

function send(app, visit, kinds) {
  return api(app.baseUrl, 'POST', '/api/hyg/visit/900001/send' + Q, {
    body: { confirm: kinds.map((kind) => ({ kind, previewFingerprint: byKind(visit, kind).previewFingerprint })) },
  });
}

/** 20,000 characters exactly: 200 lines of words, LF-joined, no trailing whitespace. */
function twentyThousand() {
  const unit = 'Synthetic long note text for the cap test, words and more words to fill the line';
  const lines = [];
  for (let i = 0; i < 200; i += 1) lines.push(`${String(i).padStart(3, '0')} ${unit}`.padEnd(99, '.').slice(0, 99));
  const text = lines.join('\n') + '.';
  assert.equal(text.length, contract.ADDITIONAL_NOTES_MAX);
  return text;
}

/** Everything a test writes to the console, so "never logged" can be asserted. */
function captureConsole(t) {
  const seen = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
    const orig = console[method];
    console[method] = (...args) => {
      seen.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    };
    t.after(() => {
      console[method] = orig;
    });
  }
  return seen;
}

test('20,000 characters go end to end into the GroupNote; 20,001 is refused by name and nothing is shortened', async (t) => {
  const logged = captureConsole(t);
  const client = od();
  const db = new FakeHygDb();
  const app = await bootHygApp({ od: client, db });
  try {
    const visit = await open(app);
    const max = twentyThousand();
    let saved = await saveSlip(app, { ...visit.slip, visitType: 'adult_prophy_recall', visitTypeSource: 'manual', additionalNotes: max });
    assert.equal(saved.slip.additionalNotes, max, 'stored whole');

    // One over: a named refusal, and the stored text is still the 20,000.
    const over = await put(app, { ...saved.slip, additionalNotes: max + 'x' });
    assert.equal(over.status, 400, JSON.stringify(over.body).slice(0, 300));
    assert.equal(over.body.code, 'INVALID_BODY');
    assert.equal(over.body.field, 'slip.additionalNotes');
    assert.match(over.body.error, /Additional notes can be at most 20,000 characters/);
    const read = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q);
    assert.equal(read.body.visit.slip.additionalNotes, max, 'not shortened, not replaced');

    // The note carries every character, and the GroupNote is what she previewed.
    saved = await stage(app, 'note');
    const note = byKind(saved, 'note');
    const at = note.preview.indexOf('Additional notes:');
    assert.equal(note.preview.slice(at + 1, at + 201).join('\n'), max);
    const before = client.writes.length;
    const sent = await send(app, saved, ['note']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 300));
    const writes = client.writes.slice(before);
    assert.deepEqual(writes.map((w) => w[2]), ['/procedurelogs/GroupNote'], 'one GroupNote, no new Open Dental call');
    assert.ok(String(writes[0][3].Note).includes(max), 'all 20,000 characters reached the note');
    assert.equal(writes[0][3].Note, note.preview.join('\n'));

    // Never in an audit row, never in the log.
    assert.ok(db.audit.length > 0);
    assert.equal(JSON.stringify(db.audit).includes('Synthetic long note text'), false, 'audit rows never carry it');
    assert.equal(logged.some((l) => l.includes('Synthetic long note text')), false, 'never logged');
  } finally {
    await app.close();
  }
});

test('an old slip with no additionalNotes key loads (gaining "") and saves, without blanking the visit', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ od: od(), db });
  try {
    const visit = await open(app);
    // Yesterday's slip, as stored before this branch: no key at all.
    const old = { ...visit.slip, patientConcerns: 'Synthetic concern kept' };
    delete old.additionalNotes;
    assert.equal(db.hyg_visit.length, 1);
    db.hyg_visit[0].slip = old; // jsonb comes back from pg as an object

    const read = await api(app.baseUrl, 'GET', '/api/hyg/visit/900001' + Q);
    assert.equal(read.status, 200);
    assert.equal(read.body.visit.slip.patientConcerns, 'Synthetic concern kept', 'not read back blank');
    assert.equal(read.body.visit.slip.additionalNotes, '');

    // An older client that sends the slip without the key still saves.
    const saved = await saveSlip(app, old);
    assert.equal(saved.slip.patientConcerns, 'Synthetic concern kept');
    assert.equal(saved.slip.additionalNotes, '');
  } finally {
    await app.close();
  }
});

test('changing the box after the note is staged: out of date, and the Send refuses PREVIEW_CHANGED with nothing written', async () => {
  const client = od();
  const app = await bootHygApp({ od: client });
  try {
    let visit = await open(app);
    visit = await saveSlip(app, { ...visit.slip, visitType: 'adult_prophy_recall', visitTypeSource: 'manual', additionalNotes: 'First words.' });
    await stage(app, 'router');
    visit = await stage(app, 'note');
    assert.equal(byKind(visit, 'note').existingTxStale, false);
    assert.ok(byKind(visit, 'note').preview.includes('First words.'));

    visit = await saveSlip(app, { ...visit.slip, additionalNotes: 'Different words.' });
    assert.equal(byKind(visit, 'note').existingTxStale, true);
    assert.equal(byKind(visit, 'note').staleReason, 'additional_notes');
    // The Router never printed it, so it is not out of date.
    assert.equal(byKind(visit, 'router').existingTxStale, false);

    const before = client.writes.length;
    const refused = await send(app, visit, ['note']);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'PREVIEW_CHANGED');
    assert.match(refused.body.error, /The Additional notes changed after the note was staged/);
    assert.equal(client.writes.length, before, 'nothing written to Open Dental');

    // Emptied after staging is a change too.
    visit = await stage(app, 'note');
    assert.equal(byKind(visit, 'note').existingTxStale, false);
    visit = await saveSlip(app, { ...visit.slip, additionalNotes: '' });
    assert.equal(byKind(visit, 'note').staleReason, 'additional_notes');

    // Re-staging after a change: the OLD fingerprint is refused too.
    visit = await saveSlip(app, { ...visit.slip, additionalNotes: 'Third words.' });
    const stale = visit;
    visit = await stage(app, 'note');
    assert.equal(byKind(visit, 'note').existingTxStale, false);
    const oldPrint = await send(app, stale, ['note']);
    assert.equal(oldPrint.body.code, 'PREVIEW_CHANGED');
    assert.equal(client.writes.length, before);
  } finally {
    await app.close();
  }
});

function checkoutOn(t) {
  const orig = registry.getPlatformSetting;
  registry.getPlatformSetting = async (key) =>
    key === 'tc_checkout_enabled' ? { key, value: { roland: true }, updated_at: new Date(), updated_by: null } : null;
  tcCheckout.resetCacheForTests();
  t.after(() => {
    registry.getPlatformSetting = orig;
    tcCheckout.resetCacheForTests();
  });
}

test('the Router (lines AND PDF bytes), the TC handoff and the checkout alert never carry the text', async (t) => {
  checkoutOn(t);
  const cases_ = [];
  const alerts = [];
  const client = od();
  const app = await bootHygApp({
    od: client,
    tcSubmit: async (_req, { body }) => {
      cases_.push(body);
      return { ok: true, caseId: '8f3c1d20-0000-4000-8000-0000000000e1' };
    },
    checkoutSubmit: async (_req, { body }) => {
      alerts.push(body);
      return { ok: true, handoffId: '5d2a7e10-0000-4000-8000-0000000000e2', replayed: false, final: body.final === true };
    },
  });
  try {
    let visit = await open(app);
    await saveSlip(app, {
      ...visit.slip,
      visitType: 'adult_prophy_recall',
      visitTypeSource: 'manual',
      patientConcerns: 'Synthetic control concern',
      frontDeskNote: 'Synthetic control desk note',
      additionalNotes: MULTI,
    });
    assert.equal((await api(app.baseUrl, 'POST', '/api/hyg/visit/900001/items' + Q, { body: CROWN })).status, 201);
    await stage(app, 'router');
    await stage(app, 'tc-handoff');
    visit = await stage(app, 'note');

    // The staged Router and handoff: lines and payloads.
    for (const kind of ['router', 'tc-handoff']) {
      const row = byKind(visit, kind);
      assert.equal(JSON.stringify(row).includes(MARKER), false, `${kind} staged row`);
      assert.equal(row.preview.includes('Additional notes:'), false, kind);
    }
    assert.ok(byKind(visit, 'note').preview.some((l) => l.includes(MARKER)), 'the NOTE does carry it');

    const sent = await send(app, visit, ['router', 'note', 'tc-handoff']);
    assert.equal(sent.status, 200, JSON.stringify(sent.body).slice(0, 400));

    // The Router PDF's bytes: the control text is there, hers is not.
    const upload = client.writes.find((w) => w[2] === '/documents/Upload')[3];
    const pdf = Buffer.from(upload.rawBase64, 'base64').toString('latin1');
    assert.ok(pdf.startsWith('%PDF-'));
    assert.ok(pdf.includes('Synthetic control concern'), 'the PDF text is searchable, so the next assert means something');
    assert.equal(pdf.includes('ZQX7'), false, 'the Router PDF does not contain the text');
    assert.equal(pdf.includes('Additional notes'), false);

    // The TC handoff payload and the checkout alert.
    assert.equal(cases_.length, 1);
    assert.equal(JSON.stringify(cases_[0]).includes('ZQX7'), false, 'TC handoff payload');
    assert.ok(alerts.length >= 1);
    assert.ok(JSON.stringify(alerts).includes('Synthetic control desk note'), 'the alert carries the slip fields it always did');
    assert.equal(JSON.stringify(alerts).includes('ZQX7'), false, 'checkout alert payload');

    // And the GroupNote does.
    const note = client.writes.find((w) => w[2] === '/procedurelogs/GroupNote')[3];
    assert.ok(String(note.Note).includes(MARKER));
  } finally {
    await app.close();
  }
});

test('the TC handoff builders, called directly, carry nothing of the box', () => {
  const tcHandoff = require('../../services/hyg/tcHandoffClient');
  const visit = {
    ...noteVisit({ additionalNotes: MULTI, patientConcerns: 'Synthetic control concern' }),
    items: [{ ...cases.item(), id: 'i1' }],
  };
  const appointment = { aptNum: 900001, patNum: 12827, provNum: 1, provHyg: 7, aptDateTime: DATE + ' 08:00:00', patientName: 'Synthetic, Patient', providerName: 'Dr. Synthetic' };
  const snapshot = { patNum: 12827, patientName: 'Synthetic, Patient', birthdate: '1990-01-01' };
  const built = [
    tcHandoff.buildIntake({ visit, appointment, handoffCategory: 'Restorative', date: DATE, existingTx: undefined }),
    tcHandoff.buildCheckoutIntake({ visit, snapshot, date: DATE, final: true, existingTx: undefined, prescriptions: null }),
    composer.compose('router', { visit, items: visit.items, actor: cases.ACTOR }),
    composer.compose('tc-handoff', { visit, items: visit.items, actor: cases.ACTOR }),
  ];
  // Each is a REAL payload (not a refusal), and carries the slip's other text —
  // so "does not contain the box" is a statement about something that was built.
  assert.equal(built[0].ok, true, JSON.stringify(built[0]).slice(0, 200));
  assert.equal(built[1].ok, true, JSON.stringify(built[1]).slice(0, 200));
  assert.ok(JSON.stringify(built[0]).includes('Synthetic control concern'));
  assert.ok(Array.isArray(built[2].preview) && Array.isArray(built[3].preview));
  for (const out of built) assert.equal(JSON.stringify(out).includes('ZQX7'), false, JSON.stringify(out).slice(0, 120));
});
