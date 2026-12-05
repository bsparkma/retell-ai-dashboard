'use strict';

/**
 * CB-T — the consult content library and the consult's content blocks.
 *
 *   GET  /api/tc/consult-content
 *   POST /api/tc/consult-content/blocks
 *   PUT  /api/tc/consult-content/blocks/:key
 *   POST /api/tc/consult-content/blocks/:key/approve | /reset
 *   PUT  /api/tc/consult-content/blocks/:key/disabled
 *   PUT  /api/tc/cases/:caseId/consult   (caseType, personalNote, blocks)
 *
 * The merge (CareIN's wording vs the office's rows), approve / edit-approves /
 * reset-unapproves / disable, a changed CareIN wording invalidating an old
 * approval, the permission split (tc reads, cannot write; office writes),
 * office isolation, version conflicts, audit rows carrying no wording, and the
 * consult save's block rules plus the read dropping unusable blocks.
 * The real-Postgres half is tcConsultBlocksMigration.test.js plus the
 * throwaway-database run in docs/reports/feature-tc-consult-templates.md.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const { bootTcApp: bootRaw, api, auditRows } = require('./tcTestUtils');
const contract = require('../../tc/contract.gen.cjs');

/** The in-memory store accepts FOR UPDATE but not FOR SHARE: record it, run without (see tcConsults.test.js). */
async function bootTcApp(opts) {
  const app = await bootRaw(opts);
  app.db.onQuery(/ FOR SHARE$/, (text, params) => app.db.query(text.replace(/ FOR SHARE$/, ''), params));
  return app;
}

const LIB = (office) => `/api/tc/consult-content?office=${office}`;
const BLOCK = (key, office, tail = '') => `/api/tc/consult-content/blocks/${key}${tail}?office=${office}`;

const OWN_INTRO = { kind: 'intro', title: 'Welcome to our office', body: 'Our own private office wording for implants.' };
const CUSTOM_WAIT = {
  kind: 'if_we_wait',
  condition: 'A chipped front tooth',
  stages: [
    { label: 'Small chip', sentence: 'A small chip may not bother you at first.' },
    { label: 'Sharp edge', sentence: 'The edge can feel sharp and catch the lip.' },
    { label: 'Bigger break', sentence: 'A chipped tooth can break further with time.' },
  ],
};

async function library(baseUrl, office = 'roland') {
  const res = await api(baseUrl, 'GET', LIB(office));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.library;
}

function find(lib, key) {
  const b = lib.blocks.find((x) => x.key === key);
  assert.ok(b, `block ${key} listed`);
  return b;
}

async function approve(baseUrl, key, office = 'roland') {
  const b = find(await library(baseUrl, office), key);
  const res = await api(baseUrl, 'POST', BLOCK(key, office, '/approve'), { baseVersion: b.version, contentHash: b.contentHash });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return find(res.body.library, key);
}

async function makeCase(baseUrl, office) {
  const res = await api(baseUrl, 'POST', `/api/tc/cases?office=${office}`, {
    patientName: 'Test 2, Stedi',
    category: 'single_tooth',
    status: 'pending_tc',
    urgency: 'medium',
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.case.caseId;
}

function doc(overrides = {}) {
  return { ...contract.defaultConsultDocument(), ...overrides };
}

// ── the library ──────────────────────────────────────────────────────────────

test('GET: every CareIN block, CareIN wording, unapproved and unusable; templates; admin can edit', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const lib = await library(baseUrl);
    assert.equal(lib.blocks.length, contract.SHIPPED_CONSULT_BLOCKS.length);
    assert.ok(lib.blocks.every((b) => b.approval === 'not_approved' && !b.usable && b.version === 0 && b.wording === 'careIn'));
    assert.equal(lib.needsApproval, contract.SHIPPED_CONSULT_BLOCKS.length);
    assert.deepEqual(lib.templates.implant, [...contract.SHIPPED_CONSULT_TEMPLATES.implant]);
    assert.equal(lib.canEdit, true);
    assert.equal(lib.customMax, contract.CONSULT_CUSTOM_BLOCKS_MAX);
    assert.equal(db.table('tc_consult_blocks').length, 0, 'a read writes nothing');
  } finally {
    await close();
  }
});

test('approve as written: approved by who and when, usable; a stale or different hash is a 409 and writes nothing', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const before = find(await library(baseUrl), 'intro_implant');
    const wrongHash = await api(baseUrl, 'POST', BLOCK('intro_implant', 'roland', '/approve'), { baseVersion: 0, contentHash: '0'.repeat(64) });
    assert.equal(wrongHash.status, 409);
    assert.equal(wrongHash.body.code, 'CONSULT_CONTENT_VERSION_CONFLICT');
    assert.equal(db.table('tc_consult_blocks').length, 0);

    const b = await approve(baseUrl, 'intro_implant');
    assert.equal(b.approval, 'approved');
    assert.equal(b.usable, true);
    assert.equal(b.approvedBy, 'tc@carein.ai');
    assert.ok(b.approvedAt);
    assert.equal(b.version, 1);
    assert.equal(b.wording, 'careIn');

    const stale = await api(baseUrl, 'POST', BLOCK('intro_implant', 'roland', '/approve'), { baseVersion: 0, contentHash: before.contentHash });
    assert.equal(stale.status, 409, 'version 0 is stale once a row exists');
    assert.equal(stale.body.code, 'CONSULT_CONTENT_VERSION_CONFLICT');
  } finally {
    await close();
  }
});

test("edit: saving the office's own wording approves it by the saver; reset returns CareIN's wording, unapproved", async () => {
  const { baseUrl, close } = await bootTcApp();
  try {
    const saved = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland'), { baseVersion: 0, content: OWN_INTRO });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const b = find(saved.body.library, 'intro_implant');
    assert.equal(b.wording, 'office');
    assert.deepEqual(b.content, OWN_INTRO);
    assert.equal(b.approval, 'approved');
    assert.equal(b.approvedBy, 'tc@carein.ai');
    assert.equal(b.contentHash, contract.consultBlockContentHash(OWN_INTRO));

    const reset = await api(baseUrl, 'POST', BLOCK('intro_implant', 'roland', '/reset'), { baseVersion: 1 });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    const r = find(reset.body.library, 'intro_implant');
    assert.equal(r.wording, 'careIn');
    assert.deepEqual(r.content, contract.shippedConsultBlock('intro_implant').content);
    assert.equal(r.approval, 'not_approved');
    assert.equal(r.approvedBy, null);
    assert.equal(r.usable, false);
    assert.equal(r.version, 2);

    // Reset of a block the office never touched is a no-op.
    const noop = await api(baseUrl, 'POST', BLOCK('edu_perio', 'roland', '/reset'), { baseVersion: 0 });
    assert.equal(noop.status, 200);
    assert.equal(find(noop.body.library, 'edu_perio').version, 0);
  } finally {
    await close();
  }
});

test('disable hides a block from use even when approved; enable brings the approval back', async () => {
  const { baseUrl, close } = await bootTcApp();
  try {
    const a = await approve(baseUrl, 'wait_missing_tooth');
    const off = await api(baseUrl, 'PUT', BLOCK('wait_missing_tooth', 'roland', '/disabled'), { baseVersion: a.version, disabled: true });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    const d = find(off.body.library, 'wait_missing_tooth');
    assert.equal(d.disabled, true);
    assert.equal(d.usable, false);
    assert.equal(d.approval, 'approved');
    const on = await api(baseUrl, 'PUT', BLOCK('wait_missing_tooth', 'roland', '/disabled'), { baseVersion: d.version, disabled: false });
    assert.equal(find(on.body.library, 'wait_missing_tooth').usable, true);
  } finally {
    await close();
  }
});

test("a changed CareIN wording does not carry an old approval over: the block reads outdated and a consult refuses it", async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    await approve(baseUrl, 'intro_implant');
    // Simulate a later release that changed CareIN's wording: the stored
    // approval is of a hash that no longer matches the shipped wording.
    const row = db.table('tc_consult_blocks').find((r) => r.block_key === 'intro_implant');
    row.approved_hash = contract.consultBlockContentHash({ ...contract.shippedConsultBlock('intro_implant').content, body: 'The old wording.' });
    const b = find(await library(baseUrl), 'intro_implant');
    assert.equal(b.approval, 'outdated');
    assert.equal(b.usable, false);
    assert.equal((await library(baseUrl)).needsApproval, contract.SHIPPED_CONSULT_BLOCKS.length);

    const caseId = await makeCase(baseUrl, 'roland');
    const res = await api(baseUrl, 'PUT', `/api/tc/cases/${caseId}/consult?office=roland`, {
      ...doc({ caseType: 'implant', blocks: ['intro_implant'] }),
      baseVersion: 0,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'CONSULT_BLOCK_NOT_APPROVED');

    // Approving again approves the CURRENT wording.
    const again = await approve(baseUrl, 'intro_implant');
    assert.equal(again.approval, 'approved');
  } finally {
    await close();
  }
});

test('permission: a treatment coordinator reads the library but cannot write; an office manager can', async () => {
  const tc = await bootTcApp({ role: 'tc' });
  try {
    const lib = await library(tc.baseUrl);
    assert.equal(lib.canEdit, false);
    const b = find(lib, 'intro_implant');
    const attempts = [
      ['POST', BLOCK('intro_implant', 'roland', '/approve'), { baseVersion: 0, contentHash: b.contentHash }],
      ['PUT', BLOCK('intro_implant', 'roland'), { baseVersion: 0, content: OWN_INTRO }],
      ['POST', BLOCK('intro_implant', 'roland', '/reset'), { baseVersion: 0 }],
      ['PUT', BLOCK('intro_implant', 'roland', '/disabled'), { baseVersion: 0, disabled: true }],
      ['POST', '/api/tc/consult-content/blocks?office=roland', { content: CUSTOM_WAIT, caseTypes: ['implant'] }],
    ];
    for (const [method, url, body] of attempts) {
      const res = await api(tc.baseUrl, method, url, body);
      assert.equal(res.status, 403, `${method} ${url}`);
      assert.equal(res.body.action, 'tc.consult_content');
    }
    assert.equal(tc.db.table('tc_consult_blocks').length, 0);
  } finally {
    await tc.close();
  }
  const office = await bootTcApp({ role: 'office' });
  try {
    assert.equal((await library(office.baseUrl)).canEdit, true);
    assert.equal((await approve(office.baseUrl, 'intro_implant')).approval, 'approved');
  } finally {
    await office.close();
  }
  const hygiene = await bootTcApp({ role: 'hygiene' });
  try {
    assert.equal((await api(hygiene.baseUrl, 'GET', LIB('roland'))).status, 403, 'not tc.full');
  } finally {
    await hygiene.close();
  }
});

test('office isolation: an approval and a custom block belong to one office only', async () => {
  const { baseUrl, close } = await bootTcApp();
  try {
    await approve(baseUrl, 'intro_implant', 'roland');
    assert.equal(find(await library(baseUrl, 'valley'), 'intro_implant').approval, 'not_approved');

    const add = await api(baseUrl, 'POST', '/api/tc/consult-content/blocks?office=roland', { content: CUSTOM_WAIT, caseTypes: ['implant'] });
    assert.equal(add.status, 201, JSON.stringify(add.body));
    const key = add.body.key;
    assert.match(key, /^custom_[0-9a-f]{12}$/);
    const custom = find(add.body.library, key);
    assert.equal(custom.source, 'custom');
    assert.equal(custom.approval, 'approved');
    assert.equal(custom.usable, true);
    assert.equal(add.body.library.customCount, 1);

    assert.equal((await library(baseUrl, 'valley')).blocks.some((b) => b.key === key), false);
    const crossApprove = await api(baseUrl, 'POST', BLOCK(key, 'valley', '/approve'), { baseVersion: 1, contentHash: custom.contentHash });
    assert.equal(crossApprove.status, 404);
    assert.equal(crossApprove.body.code, 'CONSULT_BLOCK_UNKNOWN');

    const valleyCase = await makeCase(baseUrl, 'valley');
    const save = await api(baseUrl, 'PUT', `/api/tc/cases/${valleyCase}/consult?office=valley`, {
      ...doc({ caseType: 'implant', blocks: [key] }),
      baseVersion: 0,
    });
    assert.equal(save.status, 400);
    assert.equal(save.body.code, 'CONSULT_BLOCK_UNKNOWN');

    // A body can never name an office.
    const bodyOffice = await api(baseUrl, 'POST', '/api/tc/consult-content/blocks?office=roland', {
      content: CUSTOM_WAIT,
      caseTypes: ['implant'],
      officeId: 'valley',
    });
    assert.equal(bodyOffice.status, 400);
    assert.equal(bodyOffice.body.code, 'VALIDATION_FAILED');
  } finally {
    await close();
  }
});

test('the rules: kind mismatch, case types on a CareIN block, reset of a custom block, plain text, the custom cap', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const mismatch = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland'), { baseVersion: 0, content: CUSTOM_WAIT });
    assert.equal(mismatch.body.code, 'CONSULT_BLOCK_KIND_MISMATCH');
    const types = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland'), { baseVersion: 0, content: OWN_INTRO, caseTypes: ['perio'] });
    assert.equal(types.body.code, 'CONSULT_BLOCK_NOT_CUSTOM');
    const html = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland'), {
      baseVersion: 0,
      content: { ...OWN_INTRO, body: '<b>Visit</b> our site' },
    });
    assert.equal(html.status, 400);
    assert.equal(html.body.code, 'VALIDATION_FAILED');
    const url = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland'), {
      baseVersion: 0,
      content: { ...OWN_INTRO, body: 'See https://example.org for more.' },
    });
    assert.equal(url.body.code, 'VALIDATION_FAILED');
    const video = await api(baseUrl, 'PUT', BLOCK('edu_implant', 'roland'), {
      baseVersion: 0,
      content: { ...contract.shippedConsultBlock('edu_implant').content, videoUrl: 'https://evil.example/v' },
    });
    assert.equal(video.body.code, 'VALIDATION_FAILED');
    assert.equal(db.table('tc_consult_blocks').length, 0, 'nothing written by a refusal');

    const add = await api(baseUrl, 'POST', '/api/tc/consult-content/blocks?office=roland', { content: CUSTOM_WAIT, caseTypes: ['implant'] });
    const reset = await api(baseUrl, 'POST', BLOCK(add.body.key, 'roland', '/reset'), { baseVersion: 1 });
    assert.equal(reset.body.code, 'CONSULT_BLOCK_NOT_SHIPPED');
    // Custom: wording and case types can change, and saving approves.
    const edit = await api(baseUrl, 'PUT', BLOCK(add.body.key, 'roland'), {
      baseVersion: 1,
      content: { ...CUSTOM_WAIT, condition: 'A chipped tooth' },
      caseTypes: ['implant', 'smile_makeover'],
    });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    assert.deepEqual(find(edit.body.library, add.body.key).caseTypes, ['implant', 'smile_makeover']);

    // The cap: fill to the limit with stored custom rows, then one more is refused.
    for (let i = db.table('tc_consult_blocks').filter((r) => r.source === 'custom').length; i < contract.CONSULT_CUSTOM_BLOCKS_MAX; i++) {
      db.table('tc_consult_blocks').push({
        office_id: 'roland',
        block_key: `custom_${String(i).padStart(12, '0')}`,
        source: 'custom',
        kind: 'intro',
        case_types: ['implant'],
        own_content: OWN_INTRO,
        disabled: false,
        approved: false,
        approved_hash: null,
        approved_by: null,
        approved_at: null,
        version: 1,
        created_at: new Date(),
        created_by: 'tc@carein.ai',
        updated_at: new Date(),
        updated_by: 'tc@carein.ai',
      });
    }
    const over = await api(baseUrl, 'POST', '/api/tc/consult-content/blocks?office=roland', { content: CUSTOM_WAIT, caseTypes: ['implant'] });
    assert.equal(over.status, 409);
    assert.equal(over.body.code, 'CONSULT_CUSTOM_BLOCK_CAP');
    assert.ok(db.log.some((l) => l.sql === 'SELECT pg_advisory_xact_lock(hashtext($1))' && l.params[0] === 'tc_consult_blocks:roland'));
  } finally {
    await close();
  }
});

test('audit: every write is a tc_consult_block row with the key and a slug prior state — never the wording', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland'), { baseVersion: 0, content: OWN_INTRO });
    await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland', '/disabled'), { baseVersion: 1, disabled: true });
    await api(baseUrl, 'POST', BLOCK('intro_implant', 'roland', '/reset'), { baseVersion: 2 });
    const add = await api(baseUrl, 'POST', '/api/tc/consult-content/blocks?office=roland', { content: CUSTOM_WAIT, caseTypes: ['implant'] });
    const rows = auditRows(db).filter((r) => r.resource_type === 'tc_consult_block');
    assert.deepEqual(
      rows.map((r) => [r.action, r.resource_id, r.office, r.prior_state ?? null]),
      [
        ['CREATE', 'intro_implant', 'roland', 'enabled:not_approved'],
        ['UPDATE', 'intro_implant', 'roland', 'enabled:approved'],
        ['UPDATE', 'intro_implant', 'roland', 'disabled:approved'],
        ['CREATE', add.body.key, 'roland', null],
      ]
    );
    for (const r of rows) {
      if (r.prior_state != null) assert.match(r.prior_state, /^[a-z0-9_]{1,32}(:[a-z0-9_]{1,31})?$/);
    }
    const dump = JSON.stringify(auditRows(db));
    for (const secret of [OWN_INTRO.body, OWN_INTRO.title, CUSTOM_WAIT.condition, CUSTOM_WAIT.stages[0].sentence]) {
      assert.equal(dump.includes(secret), false, `audit carries no wording: ${secret}`);
    }
  } finally {
    await close();
  }
});

// ── the consult ─────────────────────────────────────────────────────────────

test('consult save: approved, fitting blocks are stored with the case type and note, and read back', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    for (const k of ['intro_implant', 'edu_implant', 'wait_missing_tooth', 'next_implant']) await approve(baseUrl, k);
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const blocks = ['intro_implant', 'edu_implant', 'wait_missing_tooth', 'next_implant'];
    const before = db.log.length;
    const res = await api(baseUrl, 'PUT', url, {
      ...doc({ caseType: 'implant', personalNote: 'So glad you came in today.', blocks }),
      baseVersion: 0,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.consult.caseType, 'implant');
    assert.equal(res.body.consult.personalNote, 'So glad you came in today.');
    assert.deepEqual(res.body.consult.blocks, blocks);
    assert.deepEqual(res.body.consult.droppedBlocks, []);
    assert.ok(
      db.log.slice(before).some((l) => /FROM tc_consult_blocks WHERE office_id = \$1 AND block_key = ANY\(\$2\) FOR SHARE$/.test(l.sql)),
      'the save locks the block rows it validates'
    );
    const read = await api(baseUrl, 'GET', url);
    assert.deepEqual(read.body.consult.blocks, blocks);
    assert.equal(read.body.consult.version, 1);
    // The audit rows of the consult carry none of the note.
    assert.equal(JSON.stringify(auditRows(db)).includes('So glad you came in'), false);
  } finally {
    await close();
  }
});

test('consult save refuses unknown, unapproved, disabled, ill-fitting and over-the-limit blocks, by name', async () => {
  const { baseUrl, close } = await bootTcApp();
  try {
    await approve(baseUrl, 'intro_implant');
    await approve(baseUrl, 'edu_perio');
    const d = await approve(baseUrl, 'next_implant');
    await api(baseUrl, 'PUT', BLOCK('next_implant', 'roland', '/disabled'), { baseVersion: d.version, disabled: true });
    const add = await api(baseUrl, 'POST', '/api/tc/consult-content/blocks?office=roland', {
      content: OWN_INTRO,
      caseTypes: ['implant'],
    });
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const cases = [
      [['custom_ffffffffffff'], 'CONSULT_BLOCK_UNKNOWN'],
      [['edu_implant'], 'CONSULT_BLOCK_NOT_APPROVED'],
      [['next_implant'], 'CONSULT_BLOCK_DISABLED'],
      [['edu_perio'], 'CONSULT_BLOCK_WRONG_CASE_TYPE'],
      [['intro_implant', add.body.key], 'CONSULT_BLOCK_KIND_LIMIT'],
    ];
    for (const [blocks, code] of cases) {
      const res = await api(baseUrl, 'PUT', url, { ...doc({ caseType: 'implant', blocks }), baseVersion: 0 });
      assert.equal(res.status, 400, `${blocks}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.code, code, blocks.join(','));
    }
    const noType = await api(baseUrl, 'PUT', url, { ...doc({ blocks: ['intro_implant'] }), baseVersion: 0 });
    assert.equal(noType.body.code, 'VALIDATION_FAILED');
    const badType = await api(baseUrl, 'PUT', url, { ...doc({ caseType: 'braces' }), baseVersion: 0 });
    assert.equal(badType.body.code, 'VALIDATION_FAILED');
    const html = await api(baseUrl, 'PUT', url, { ...doc({ personalNote: '<b>hi</b>' }), baseVersion: 0 });
    assert.equal(html.body.code, 'VALIDATION_FAILED');
    assert.equal((await api(baseUrl, 'GET', url)).body.consult.version, 0, 'nothing saved by a refusal');
  } finally {
    await close();
  }
});

test('consult read drops a block that has since become unusable, and says which', async () => {
  const { baseUrl, close } = await bootTcApp();
  try {
    await approve(baseUrl, 'intro_implant');
    const n = await approve(baseUrl, 'next_implant');
    const caseId = await makeCase(baseUrl, 'roland');
    const url = `/api/tc/cases/${caseId}/consult?office=roland`;
    const saved = await api(baseUrl, 'PUT', url, {
      ...doc({ caseType: 'implant', blocks: ['intro_implant', 'next_implant'] }),
      baseVersion: 0,
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await api(baseUrl, 'POST', BLOCK('next_implant', 'roland', '/reset'), { baseVersion: n.version });
    const read = await api(baseUrl, 'GET', url);
    assert.deepEqual(read.body.consult.blocks, ['intro_implant']);
    assert.deepEqual(read.body.consult.droppedBlocks, ['next_implant']);
    // The narrowed document saves cleanly on the version it was read at.
    const { droppedBlocks: _d, caseId: _c, officeId: _o, version, createdAt: _ca, createdBy: _cb, updatedAt: _ua, updatedBy: _ub, ...rest } =
      read.body.consult;
    const resave = await api(baseUrl, 'PUT', url, { ...rest, baseVersion: version });
    assert.equal(resave.status, 200, JSON.stringify(resave.body));
    assert.deepEqual(resave.body.consult.droppedBlocks, []);
  } finally {
    await close();
  }
});

// ── review round 1 ──────────────────────────────────────────────────────────

test('round 1: two first approvals of an untouched CareIN block at once — the primary-key violation is a 409, not a 500', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const b = find(await library(baseUrl), 'intro_implant');
    // The other approver's INSERT committed between our lock read (no row yet)
    // and our INSERT: Postgres refuses ours with unique_violation.
    let fired = false;
    db.onQuery(/^INSERT INTO tc_consult_blocks /, () => {
      if (fired) throw new Error('only once');
      fired = true;
      const err = new Error('duplicate key value violates unique constraint "tc_consult_blocks_pkey"');
      err.code = '23505';
      throw err;
    });
    const res = await api(baseUrl, 'POST', BLOCK('intro_implant', 'roland', '/approve'), { baseVersion: 0, contentHash: b.contentHash });
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.code, 'CONSULT_CONTENT_VERSION_CONFLICT');
    assert.equal(auditRows(db).filter((r) => r.resource_type === 'tc_consult_block').length, 0, 'no audit for a refused write');
  } finally {
    await close();
  }
});

test("round 1: office wording that fails today's rules is kept, flagged, not usable; approve refuses; disable → enable keeps it byte for byte", async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const stored = { kind: 'intro', title: 'Our old welcome', body: 'Find us at ourpractice.com today.' };
    db.table('tc_consult_blocks').push({
      office_id: 'roland',
      block_key: 'intro_implant',
      source: 'shipped',
      kind: 'intro',
      case_types: [],
      own_content: stored,
      disabled: false,
      approved: true,
      approved_hash: contract.consultBlockContentHash(stored),
      approved_by: 'om@carein.ai',
      approved_at: '2026-11-01T12:00:00.000Z',
      version: 3,
      created_at: new Date(),
      created_by: 'om@carein.ai',
      updated_at: new Date(),
      updated_by: 'om@carein.ai',
    });
    const b = find(await library(baseUrl), 'intro_implant');
    assert.equal(b.wording, 'office');
    assert.equal(b.content, null);
    assert.equal(b.usable, false);
    assert.match(b.attention.problem, /web address/);
    assert.deepEqual(b.attention.stored, stored);

    const approve = await api(baseUrl, 'POST', BLOCK('intro_implant', 'roland', '/approve'), { baseVersion: 3, contentHash: '0'.repeat(64) });
    assert.equal(approve.status, 400);
    assert.equal(approve.body.code, 'CONSULT_BLOCK_NEEDS_ATTENTION');

    const off = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland', '/disabled'), { baseVersion: 3, disabled: true });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    const on = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland', '/disabled'), { baseVersion: 4, disabled: false });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    const row = db.table('tc_consult_blocks').find((r) => r.block_key === 'intro_implant');
    const decoded = typeof row.own_content === 'string' ? JSON.parse(row.own_content) : row.own_content;
    assert.deepEqual(decoded, stored, 'the stored wording is untouched');
    assert.equal(row.approved_hash, contract.consultBlockContentHash(stored), 'the stored approval is untouched');
    assert.equal(row.version, 5);
    assert.deepEqual(find(on.body.library, 'intro_implant').attention.stored, stored);

    // A consult cannot use it.
    const caseId = await makeCase(baseUrl, 'roland');
    const save = await api(baseUrl, 'PUT', `/api/tc/cases/${caseId}/consult?office=roland`, {
      ...doc({ caseType: 'implant', blocks: ['intro_implant'] }),
      baseVersion: 0,
    });
    assert.equal(save.body.code, 'CONSULT_BLOCK_NOT_APPROVED');

    // Only an explicit Edit fixes it (and approves the fixed wording).
    const fixed = await api(baseUrl, 'PUT', BLOCK('intro_implant', 'roland'), {
      baseVersion: 5,
      content: { ...stored, body: 'We are glad you came in.' },
    });
    assert.equal(fixed.status, 200, JSON.stringify(fixed.body));
    const f = find(fixed.body.library, 'intro_implant');
    assert.equal(f.attention, null);
    assert.equal(f.usable, true);
  } finally {
    await close();
  }
});

test("round 1: a custom block whose stored wording fails today's rules is listed and flagged, not dropped; Use CareIN's wording is refused for it", async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const stored = { kind: 'intro', title: 'Custom hello', body: 'Bad ‮ text.' };
    db.table('tc_consult_blocks').push({
      office_id: 'roland',
      block_key: 'custom_dddddddddddd',
      source: 'custom',
      kind: 'intro',
      case_types: ['implant'],
      own_content: stored,
      disabled: false,
      approved: false,
      approved_hash: null,
      approved_by: null,
      approved_at: null,
      version: 1,
      created_at: new Date(),
      created_by: 'om@carein.ai',
      updated_at: new Date(),
      updated_by: 'om@carein.ai',
    });
    const b = find(await library(baseUrl), 'custom_dddddddddddd');
    assert.match(b.attention.problem, /control/);
    assert.deepEqual(b.caseTypes, ['implant']);
    const reset = await api(baseUrl, 'POST', BLOCK('custom_dddddddddddd', 'roland', '/reset'), { baseVersion: 1 });
    assert.equal(reset.body.code, 'CONSULT_BLOCK_NOT_SHIPPED');
  } finally {
    await close();
  }
});

test('round 1: the save request refuses duplicate case types; a video link is stored exactly as its parsed href', async () => {
  const { baseUrl, db, close } = await bootTcApp();
  try {
    const add = await api(baseUrl, 'POST', '/api/tc/consult-content/blocks?office=roland', { content: CUSTOM_WAIT, caseTypes: ['implant'] });
    const dup = await api(baseUrl, 'PUT', BLOCK(add.body.key, 'roland'), { baseVersion: 1, content: CUSTOM_WAIT, caseTypes: ['implant', 'implant'] });
    assert.equal(dup.status, 400);
    assert.equal(dup.body.code, 'VALIDATION_FAILED');

    const edu = { ...contract.shippedConsultBlock('edu_implant').content, videoUrl: 'https://www.youtube.com/watch?v=abc' };
    const saved = await api(baseUrl, 'PUT', BLOCK('edu_implant', 'roland'), { baseVersion: 0, content: edu });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const row = db.table('tc_consult_blocks').find((r) => r.block_key === 'edu_implant');
    const stored = typeof row.own_content === 'string' ? JSON.parse(row.own_content) : row.own_content;
    assert.equal(stored.videoUrl, new URL(edu.videoUrl).href);
    for (const bad of ['https://youtu.be:8443/x', 'https://youtu.be/x\n', 'https://evil.example\\@youtu.be/x', 'https://youtu.be/<script>']) {
      const res = await api(baseUrl, 'PUT', BLOCK('edu_implant', 'roland'), { baseVersion: 1, content: { ...edu, videoUrl: bad } });
      assert.equal(res.body.code, 'VALIDATION_FAILED', bad);
    }
  } finally {
    await close();
  }
});
