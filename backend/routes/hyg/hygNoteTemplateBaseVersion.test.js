'use strict';

/**
 * TE-2 — a save can no longer silently bury someone else's version.
 *
 * POST /api/hyg/note-templates/:visitType may carry `baseVersion`: the
 * effective version the editor LOADED (a number, or null for CareIN's shipped
 * template). What this file pins:
 *
 *   1. base matches the current effective version → saved, as before.
 *   2. base is stale → 409 NOTE_TEMPLATE_CHANGED, the plain sentence, the
 *      current version; NOTHING stored and NOTHING audited.
 *   3. "effective" is effectiveFrom's rule: no row and a newest RESET are both
 *      null; an office version (or an unusable stored one) is its number.
 *   4. absent = TE-1's behaviour exactly (an unguarded save lands on top).
 *   5. restore, reset and copy are unchanged: a baseVersion in their bodies is
 *      refused by their .strict() schemas, exactly as before.
 *   6. the store: a save that loses the race to one which MOVED the base is
 *      refused, not retried into an overwrite; one that loses the race to a
 *      save that did NOT move it (a reset onto shipped) retries and lands.
 *
 * The real-Postgres proof of the guard (two connections, committed) is part
 * R2 of scripts/hyg-note-templates-verify-queries.js.
 *
 * Synthetic data only. ZERO Open Dental: the first route test asserts the
 * booted fake Open Dental client saw no call at all.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const contract = require('../../hyg/contract.gen.cjs');
const store = require('../../services/hyg/noteTemplateStore');
const { FakeHygDb, FakeOd, bootHygApp, api } = require('./hygTestUtils');

const { useSyntheticStaff } = require('../../config/hygStaff.fixture');
useSyntheticStaff();

const VT = 'adult_prophy_recall';
const BASE = '/api/hyg/note-templates';
const CHANGED = 'Someone else saved this template while you were editing. Reload to see their version.';

/** The shipped recall lines with the opening sentence reworded (`tag` keeps saves apart). */
function reworded(tag) {
  const lines = contract.NOTE_TEMPLATES[VT].lines.map((l) => ({ ...l }));
  lines[0] = { ...lines[0], text: `Synthetic recall wording ${tag}.` };
  return lines;
}

const save = (app, body) => api(app.baseUrl, 'POST', `${BASE}/${VT}?office=roland`, { body });
const templateAudits = (db) => db.audit.filter((r) => r.resource_type === 'hyg_note_template');

test('base matches: saved; base stale: 409 NOTE_TEMPLATE_CHANGED, nothing stored, nothing audited', async () => {
  const db = new FakeHygDb();
  const client = new FakeOd({});
  const app = await bootHygApp({ role: 'admin', db, od: client });
  try {
    // Nothing saved yet: the editor loaded CareIN's template (null).
    const first = await save(app, { lines: reworded('one'), baseVersion: null });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.version, 1);

    const second = await save(app, { lines: reworded('two'), baseVersion: 1 });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.version, 2);

    // A second editor who loaded version 1 and saves now.
    const stale = await save(app, { lines: reworded('stale'), baseVersion: 1 });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.success, false);
    assert.equal(stale.body.code, 'NOTE_TEMPLATE_CHANGED');
    assert.equal(stale.body.error, CHANGED);
    assert.equal(stale.body.currentVersion, 2);

    // Loaded "CareIN's template" while the office has v2: also stale.
    const staleNull = await save(app, { lines: reworded('stale-null'), baseVersion: null });
    assert.equal(staleNull.status, 409);
    assert.equal(staleNull.body.currentVersion, 2);

    assert.deepEqual(db.hyg_note_templates.map((r) => r.version), [1, 2], 'no refused save stored a row');
    assert.equal(templateAudits(db).length, 2, 'a refused save writes no audit row');
    const effective = (await api(app.baseUrl, 'GET', `${BASE}?office=roland`)).body.templates.find((t) => t.visitType === VT);
    assert.equal(effective.version, 2);
    assert.equal(effective.lines[0].text, 'Synthetic recall wording two.');
    assert.deepEqual(client.calls, [], 'no Open Dental call');
  } finally {
    await app.close();
  }
});

test('"current" is the EFFECTIVE version: after a reset it is null again', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db });
  try {
    assert.equal((await save(app, { lines: reworded('one'), baseVersion: null })).status, 200);
    const reset = await api(app.baseUrl, 'POST', `${BASE}/${VT}/reset?office=roland`, { body: {} });
    assert.equal(reset.status, 200);
    assert.equal(reset.body.template.version, null, 'the editor now loads CareIN\'s template: version null');

    // The editor that loaded v1 before the reset is stale (current is null now)…
    const old = await save(app, { lines: reworded('old'), baseVersion: 1 });
    assert.equal(old.status, 409);
    assert.equal(old.body.currentVersion, null);
    // …and one that loaded after the reset (null) lands as version 3.
    const fresh = await save(app, { lines: reworded('fresh'), baseVersion: null });
    assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
    assert.equal(fresh.body.version, 3);
  } finally {
    await app.close();
  }
});

test('an UNUSABLE stored version is the current version too: the editor that was shown it can replace it', async () => {
  const db = new FakeHygDb();
  db.hyg_note_templates.push({
    template_id: 'bad', office_id: 'roland', visit_type: VT, version: 1, action: 'save',
    lines: [{ t: 'text', text: 'No smart blocks at all.' }],
    restored_from_version: null, copied_from_office: null, created_at: new Date(), created_by: 'x@carein.ai',
  });
  const app = await bootHygApp({ role: 'admin', db });
  try {
    const list = (await api(app.baseUrl, 'GET', `${BASE}?office=roland`)).body.templates.find((t) => t.visitType === VT);
    assert.equal(list.ok, false);
    assert.equal(list.version, 1);
    assert.equal((await save(app, { lines: reworded('x'), baseVersion: null })).status, 409);
    const fixed = await save(app, { lines: reworded('fixed'), baseVersion: 1 });
    assert.equal(fixed.status, 200, JSON.stringify(fixed.body));
    assert.equal(fixed.body.template.ok, true);
  } finally {
    await app.close();
  }
});

test('absent baseVersion is TE-1 exactly: an unguarded save lands on top of whatever is there', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db });
  try {
    assert.equal((await save(app, { lines: reworded('one') })).status, 200);
    assert.equal((await save(app, { lines: reworded('two') })).status, 200);
    const third = await save(app, { lines: reworded('three') });
    assert.equal(third.status, 200);
    assert.equal(third.body.version, 3);
    // The unguarded path runs TE-1's INSERT_NEXT, never the guarded one.
    assert.ok(db.statements.includes(store.STATEMENTS.INSERT_NEXT));
    assert.ok(!db.statements.includes(store.STATEMENTS.INSERT_NEXT_IF_BASE));
  } finally {
    await app.close();
  }
});

test('the body: baseVersion must be a positive integer or null; restore, reset and copy still refuse it', async () => {
  const db = new FakeHygDb();
  const app = await bootHygApp({ role: 'admin', db, hygOffices: ['roland', 'valley'] });
  try {
    for (const bad of [0, -1, 1.5, '1', true]) {
      const res = await save(app, { lines: reworded('x'), baseVersion: bad });
      assert.equal(res.status, 400, `baseVersion ${JSON.stringify(bad)}`);
      assert.equal(res.body.code, 'INVALID_BODY');
    }
    assert.equal((await save(app, { lines: reworded('one'), baseVersion: null })).status, 200);
    for (const [p, body] of [
      ['/restore', { version: 1, baseVersion: 1 }],
      ['/reset', { baseVersion: 1 }],
      ['/copy', { targetOffice: 'valley', baseVersion: 1 }],
    ]) {
      const res = await api(app.baseUrl, 'POST', `${BASE}/${VT}${p}?office=roland`, { body });
      assert.equal(res.status, 400, p);
      assert.equal(res.body.code, 'INVALID_BODY', p);
    }
    assert.equal(db.hyg_note_templates.length, 1);
  } finally {
    await app.close();
  }
});

test('the store: losing the race to a save that MOVED the base is a refusal, never a retry into an overwrite', async () => {
  const db = new FakeHygDb();
  const first = await store.save(db, { office: 'roland', visitType: VT, lines: reworded('one'), actor: 'a@carein.ai', baseVersion: null });
  assert.equal(first.ok, true);
  // B's save lands between A's pre-check and A's insert.
  db.noteTemplateRaceOnce = () => {
    db.hyg_note_templates.push({ ...db.hyg_note_templates[0], template_id: 'racer', version: 2, created_by: 'b@carein.ai' });
    return true;
  };
  const a = await store.save(db, { office: 'roland', visitType: VT, lines: reworded('a'), actor: 'a@carein.ai', baseVersion: 1 });
  assert.deepEqual(a, { ok: false, code: 'NOTE_TEMPLATE_CHANGED', message: CHANGED, currentVersion: 2 });
  assert.deepEqual(db.hyg_note_templates.map((r) => [r.version, r.created_by]), [
    [1, 'a@carein.ai'],
    [2, 'b@carein.ai'],
  ]);
});

test('the store: losing the race to a write that did NOT move the base (a reset onto shipped) retries and lands', async () => {
  const db = new FakeHygDb();
  db.noteTemplateRaceOnce = () => {
    db.hyg_note_templates.push({
      template_id: 'racer', office_id: 'roland', visit_type: VT, version: 1, action: 'reset', lines: null,
      restored_from_version: null, copied_from_office: null, created_at: new Date(), created_by: 'b@carein.ai',
    });
    return true;
  };
  const a = await store.save(db, { office: 'roland', visitType: VT, lines: reworded('a'), actor: 'a@carein.ai', baseVersion: null });
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(a.version, 2);
});

test('the guarded statement names its columns and is office-scoped like every other', () => {
  const sql = store.STATEMENTS.INSERT_NEXT_IF_BASE;
  assert.ok(!/SELECT\s+\*/i.test(sql));
  assert.match(sql, /office_id = \$1/);
  assert.match(sql, /IS NOT DISTINCT FROM \$8::integer/);
  // Identical to INSERT_NEXT up to the guard, so the two cannot drift apart.
  const [head] = store.STATEMENTS.INSERT_NEXT.split('ON CONFLICT');
  assert.ok(sql.startsWith(head.trimEnd()), 'INSERT_NEXT_IF_BASE begins with INSERT_NEXT');
});
