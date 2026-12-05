'use strict';

/**
 * (SA-1) The shared secure-access engine, on its own:
 *
 *   P  the primitives produce exactly what SP-1a produced (hashes, CSRF,
 *      cookie strings, headers, code-list arithmetic, the sliding counter)
 *   V  a half-built adapter is refused at construction, not at a request
 *   R  review round 1: the contract's weak spots are closed — only a boolean
 *      true opens a token, adapter fields cannot override engine fields, the
 *      store's declared try bound must equal the policy's, every function
 *      key is checked at boot, and buildCsp refuses unknown or unsafe input
 *   T  a TOY second subject (an in-memory store, nothing referral-shaped)
 *      runs the whole code → session → sign-out flow through the engine —
 *      the proof that the engine knows nothing about referrals
 *
 * The referral page's own behaviour through this engine is pinned by
 * routes/tc/tcReferralSecurePage*.test.js and tcReferralPageFindings.test.js.
 * No real data; no network; no Open Dental.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash, scryptSync } = require('node:crypto');

const tenantDb = require('../../platform/tenantDb');
const {
  createSecureAccess,
  REQUIRED_ADAPTER_KEYS,
  FUNCTION_ADAPTER_KEYS,
  STRING_ADAPTER_KEYS,
  RESERVED_CODE_FIELDS,
  RESERVED_SESSION_FIELDS,
} = require('.');
const p = require('./primitives');

const realWithTenantDb = tenantDb.withTenantDb;
test.afterEach(() => {
  tenantDb.withTenantDb = realWithTenantDb;
});

const NOW = new Date('2026-12-01T15:00:00.000Z');
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

// ── P: primitives ───────────────────────────────────────────────────────────

test('P: token, code and session hashing are SHA-256 / scrypt exactly as SP-1a stored them', async () => {
  const token = p.mintToken();
  assert.match(token, p.TOKEN_RE);
  assert.ok(p.isTokenShape(token));
  assert.ok(!p.isTokenShape(`${token}x`) && !p.isTokenShape(42));
  assert.equal(p.hashToken(token), createHash('sha256').update(token, 'utf8').digest('hex'));
  assert.equal(p.sha256hex('abc'), createHash('sha256').update('abc', 'utf8').digest('hex'));

  const code = p.newCode();
  assert.match(code, p.CODE_RE);
  const salt = p.newSalt();
  assert.match(salt, /^[0-9a-f]{32}$/);
  assert.equal(await p.hashCode(code, salt), scryptSync(code, salt, 32).toString('hex'));

  const secret = p.newSessionSecret();
  assert.match(secret, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(p.sessionSecretHash(salt, secret), createHash('sha256').update(`${salt}${secret}`, 'utf8').digest('hex'));
});

test('P: constant-time hex compare — equal only when the same non-empty bytes', () => {
  assert.equal(p.constantTimeEqualHex('ab12', 'ab12'), true);
  assert.equal(p.constantTimeEqualHex('ab12', 'ab13'), false);
  assert.equal(p.constantTimeEqualHex('ab12', 'ab1234'), false);
  assert.equal(p.constantTimeEqualHex('', ''), false);
});

test('P: CSRF is SHA-256(label:secret) base64url; a missing or wrong value does not match', () => {
  const v = p.csrfFor('carein-referral-page-csrf', 'S'.repeat(43));
  assert.equal(v, createHash('sha256').update(`carein-referral-page-csrf:${'S'.repeat(43)}`, 'utf8').digest('base64url'));
  assert.notEqual(p.csrfFor('another-label', 'S'.repeat(43)), v, 'the label separates subjects');
  assert.equal(p.csrfMatches(v, v), true);
  assert.equal(p.csrfMatches('', v), false);
  assert.equal(p.csrfMatches(v.slice(1), v), false);
  assert.equal(p.csrfMatches(`${v.slice(0, -1)}${v.endsWith('A') ? 'B' : 'A'}`, v), false);
  // Same character length, more bytes: compared as Buffers, a plain mismatch — never a throw.
  assert.equal(p.csrfMatches(`é${v.slice(1)}`, v), false);
});

test('P: the session cookie — read (first of its name, shape-checked), set and clear strings', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const secret = 'A'.repeat(43);
  const req = (cookie) => ({ headers: { cookie } });
  assert.deepEqual(p.readSessionCookie(req(`a=1; c=${id}.${secret}`), 'c'), { id, secret });
  assert.equal(p.readSessionCookie(req(`c=bad; c=${id}.${secret}`), 'c'), null);
  assert.equal(p.readSessionCookie(req(`xc=${id}.${secret}`), 'c'), null);
  assert.equal(p.readSessionCookie({ headers: {} }, 'c'), null);
  assert.equal(p.sessionCookieValue(id, secret), `${id}.${secret}`);
  const appended = [];
  const res = { append: (k, v) => appended.push([k, v]) };
  p.setSessionCookie(res, { name: 'c', path: '/x' }, 'v', 7200 * 1000 + 999);
  p.clearSessionCookie(res, { name: 'c', path: '/x' });
  assert.deepEqual(appended, [
    ['Set-Cookie', 'c=v; Path=/x; Max-Age=7200; HttpOnly; Secure; SameSite=Lax'],
    ['Set-Cookie', 'c=; Path=/x; Max-Age=0; HttpOnly; Secure; SameSite=Lax'],
  ]);
});

test('P: the security headers and the CSP, in order; an override replaces a directive in place', () => {
  assert.deepEqual(p.buildSecurityHeaders(), {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
  });
  assert.ok(Object.isFrozen(p.buildSecurityHeaders()));
  assert.equal(
    p.buildCsp({ 'img-src': "'self' data:", 'base-uri': "'none'" }),
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  );
});

test('P: code-list arithmetic and the sliding counter', () => {
  const at = (m) => new Date(NOW.getTime() + m * MIN).toISOString();
  const codes = [
    { created_at: at(-90), expires_at: at(-80), used_at: null, killed_at: null },
    { created_at: at(-30), expires_at: at(-20), used_at: null, killed_at: at(-25) },
    { created_at: at(-5), expires_at: at(5), used_at: null, killed_at: null },
  ];
  assert.equal(p.liveCode(codes, NOW), codes[2]);
  assert.equal(p.liveCode(codes.slice(0, 2), NOW), null);
  assert.equal(p.issuedSince(codes, NOW.getTime() - HOUR), 2);
  assert.equal(p.killedSince(codes, NOW.getTime() - HOUR), 1);
  assert.ok(Number.isNaN(p.msOf(null)));
  assert.equal(p.msOf(NOW), NOW.getTime());

  const over = p.slidingCounter(HOUR, 2);
  assert.equal(over('k', 0), false);
  assert.equal(over('k', 1), false);
  assert.equal(over('k', 2), true, 'the third inside the window');
  assert.equal(over('k', HOUR + 1), false, 'the window slid');
});

// ── V: adapter validation ───────────────────────────────────────────────────

test('V: a half-built adapter is refused at construction', () => {
  const ok = toyAdapter(new ToyStore());
  assert.doesNotThrow(() => createSecureAccess(ok));
  for (const k of REQUIRED_ADAPTER_KEYS) {
    assert.throws(() => createSecureAccess({ ...ok, [k]: undefined }), new RegExp(`adapter\\.${k}`), k);
  }
  assert.throws(() => createSecureAccess({ ...ok, policy: { ...ok.policy, lockMs: 0 } }), /policy\.lockMs/);
  const methods = Object.fromEntries(Object.getOwnPropertyNames(ToyStore.prototype).filter((m) => m !== 'constructor').map((m) => [m, () => {}]));
  assert.throws(() => createSecureAccess({ ...ok, store: { ...methods, claimTry: null } }), /store\.claimTry/);
  assert.throws(() => createSecureAccess({ ...ok, cookie: { name: 'c', path: 'relative' } }), /cookie/);
  assert.throws(() => createSecureAccess(null), /adapter/);
});

// ── T: a toy second subject ─────────────────────────────────────────────────

/** An in-memory store honouring the contract, with nothing referral-shaped in it. */
class ToyStore {
  constructor() {
    this.wrongTriesMax = 5;
    this.tokens = new Map();
    this.codes = [];
    this.sessions = new Map();
  }
  async findToken(_q, hash) {
    return this.tokens.get(hash) || null;
  }
  async lockToken(_q, { hash, until }) {
    this.tokens.get(hash).locked_until = until;
  }
  async listCodes(_q, hash) {
    return this.codes.filter((c) => c.token_hash === hash);
  }
  async insertCode(_q, c) {
    this.codes.push({
      code_id: c.codeId,
      token_hash: c.tokenHash,
      plan_id: c.planId,
      salt: c.salt,
      code_hash: c.codeHash,
      created_at: c.at,
      expires_at: c.expiresAt,
      attempts: 0,
      killed_at: null,
      used_at: null,
    });
  }
  async deleteCode(_q, id) {
    this.codes = this.codes.filter((c) => c.code_id !== id);
  }
  async claimTry(_q, { codeId, at }) {
    const c = this.codes.find((x) => x.code_id === codeId);
    if (!c || c.used_at || c.killed_at || c.attempts >= 5 || !(Date.parse(c.expires_at) > Date.parse(at))) return null;
    c.attempts += 1;
    return c.attempts;
  }
  async killCode(_q, { codeId, at }) {
    const c = this.codes.find((x) => x.code_id === codeId);
    if (c && !c.killed_at && !c.used_at) c.killed_at = at;
  }
  async useCode(_q, { codeId, at }) {
    const c = this.codes.find((x) => x.code_id === codeId);
    if (!c || c.used_at || c.killed_at) return null;
    c.used_at = at;
    return c;
  }
  async insertSession(_q, s) {
    this.sessions.set(s.sessionId, {
      session_id: s.sessionId,
      plan_id: s.planId,
      salt: s.salt,
      secret_hash: s.secretHash,
      trusted: s.trusted,
      expires_at: s.expiresAt,
    });
  }
  async findSession(_q, id) {
    return this.sessions.get(id) || null;
  }
  async deleteSession(_q, id) {
    this.sessions.delete(id);
  }
}

function toyAdapter(store, { enabled = true } = {}) {
  return {
    linkKind: 'toy_plan',
    anonActor: 'system:toy-plan',
    logTag: '[toy-plan]',
    cookie: { name: '__Secure-toy-plan', path: '/toy' },
    csrfLabel: 'toy-plan-csrf',
    policy: {
      codeTtlMs: 10 * MIN,
      codeResendMs: MIN,
      codesPerHour: 5,
      wrongTriesMax: 5,
      killsToLock: 3,
      killWindowMs: 24 * HOUR,
      lockMs: 24 * HOUR,
      sessionTtlMs: 2 * HOUR,
      sessionTtlTrustedMs: 30 * 24 * HOUR,
    },
    store,
    loadSubject: async (_pool, row) => ({ planId: row.plan_id }),
    isEnabled: async () => enabled,
    sessionOpensToken: (row, s) => row.plan_id === s.plan_id,
    codeFields: (live) => ({ planId: live.row.plan_id }),
    sessionFields: (live) => ({ planId: live.row.plan_id }),
    auditTarget: (row) => ({ resourceId: row.plan_id, office: null }),
    withTx: (_req, fn) => fn({}),
    liveLocal: 'toyPlanLive',
  };
}

function toyLive(store, planId = 'plan-1') {
  const token = p.mintToken();
  const hash = p.hashToken(token);
  const row = { token_hash: hash, plan_id: planId, expires_at: new Date(NOW.getTime() + 24 * HOUR).toISOString(), locked_until: null };
  store.tokens.set(hash, row);
  return { token, live: { hash, row, subject: { planId } } };
}

test('T: a toy subject runs code → wrong tries → kill → lock, entirely through the engine', async () => {
  tenantDb.withTenantDb = async (_req, fn) => fn({});
  const store = new ToyStore();
  const access = createSecureAccess(toyAdapter(store));
  const { live } = toyLive(store);
  const req = { headers: {} };
  const onVerified = async () => assert.fail('never verified');

  assert.equal(await access.codeRequestRefusal(req, live, NOW), null);
  for (let round = 0; round < 3; round += 1) {
    const at = new Date(NOW.getTime() + round * 2 * MIN);
    const { code } = await access.issueCode(req, live, at);
    const guess = code === '000000' ? '111111' : '000000';
    let v;
    for (let i = 1; i <= 5; i += 1) {
      v = await access.verifyCode(req, { live, at, entered: guess, trusted: false, onVerified });
      assert.equal(v.outcome, 'wrong');
      assert.equal(v.attempts, i);
    }
    assert.equal(v.killed, true);
    assert.equal(v.locked, round === 2, `locked only on the third kill (round ${round})`);
    // A killed code cannot be used even when right.
    assert.equal((await access.verifyCode(req, { live, at, entered: code, trusted: false, onVerified })).outcome, 'gone');
  }
  assert.equal(store.tokens.get(live.hash).locked_until, new Date(NOW.getTime() + 4 * MIN + 24 * HOUR).toISOString());
  assert.equal(await access.codeRequestRefusal(req, live, new Date(NOW.getTime() + 4 * MIN)), 'resend');
});

test('T: a toy subject verifies, opens its own session (cookie + CSRF under ITS label), and signs out', async () => {
  tenantDb.withTenantDb = async (_req, fn) => fn({});
  const store = new ToyStore();
  const access = createSecureAccess(toyAdapter(store));
  const { live } = toyLive(store, 'plan-A');
  const other = toyLive(store, 'plan-B').live;
  const req = { headers: {} };

  const { code, codeId } = await access.issueCode(req, live, NOW);
  assert.equal(store.codes[0].plan_id, 'plan-A', 'the adapter supplied its own code fields');
  assert.equal(store.codes[0].code_hash, scryptSync(code, store.codes[0].salt, 32).toString('hex'));
  let audited = 0;
  const v = await access.verifyCode(req, { live, at: NOW, entered: code, trusted: true, onVerified: async () => (audited += 1) });
  assert.equal(v.outcome, 'verified');
  assert.equal(audited, 1, 'the caller audit ran inside the transaction');
  assert.equal(v.ttlMs, 30 * 24 * HOUR);
  assert.equal(store.codes.find((c) => c.code_id === codeId).used_at, NOW.toISOString());

  const appended = [];
  access.setCookie({ append: (k, val) => appended.push(val) }, v.cookieValue, v.ttlMs);
  assert.match(appended[0], /^__Secure-toy-plan=[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}; Path=\/toy; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);

  const withCookie = { headers: { cookie: `__Secure-toy-plan=${v.cookieValue}` } };
  const session = await access.sessionFor(withCookie, live, NOW);
  assert.ok(session);
  assert.equal(session.csrf, p.csrfFor('toy-plan-csrf', v.cookieValue.split('.')[1]));
  assert.equal(access.csrfMatches(session.csrf, session), true);
  assert.equal(await access.sessionFor(withCookie, other, NOW), null, 'the adapter scopes the session to its own subject');
  assert.equal(await access.sessionFor(withCookie, live, new Date(NOW.getTime() + 31 * 24 * HOUR)), null, 'expired');

  await access.revokeSession(withCookie, session);
  assert.equal(await access.sessionFor(withCookie, live, NOW), null, 'revoked');
});

test('T: resolve refuses a malformed token before any lookup', async () => {
  const store = new ToyStore();
  const access = createSecureAccess(toyAdapter(store));
  tenantDb.withTenantDb = async () => assert.fail('no tenant lookup for a malformed token');
  assert.deepEqual(await access.resolve({ headers: {} }, 'short', NOW), { state: 'neutral', tenant: false });
});

// ── R: review round 1 ───────────────────────────────────────────────────────

/** A verified session cookie for `live` through the engine (toy subject). */
async function toySession(access, live) {
  const { code } = await access.issueCode({ headers: {} }, live, NOW);
  const v = await access.verifyCode({ headers: {} }, { live, at: NOW, entered: code, trusted: false, onVerified: async () => {} });
  assert.equal(v.outcome, 'verified');
  return { headers: { cookie: `__Secure-toy-plan=${v.cookieValue}` } };
}

test('R1: sessionOpensToken must return exactly true — a Promise, an object or 1 does not open a token', async () => {
  tenantDb.withTenantDb = async (_req, fn) => fn({});
  for (const [label, answer, opens] of [
    ['true', () => true, true],
    ['Promise<true>', async () => true, false],
    ['{}', () => ({}), false],
    ['1', () => 1, false],
    ["'yes'", () => 'yes', false],
  ]) {
    const store = new ToyStore();
    const access = createSecureAccess({ ...toyAdapter(store), sessionOpensToken: answer });
    const { live } = toyLive(store);
    const req = await toySession(access, live);
    const s = await access.sessionFor(req, live, NOW);
    assert.equal(s != null, opens, label);
  }
});

test('R2: codeFields / sessionFields naming an engine field throw at the call, before anything is written', async () => {
  tenantDb.withTenantDb = async (_req, fn) => fn({});
  for (const key of RESERVED_CODE_FIELDS) {
    const store = new ToyStore();
    const access = createSecureAccess({ ...toyAdapter(store), codeFields: (live) => ({ planId: live.row.plan_id, [key]: 'evil' }) });
    const { live } = toyLive(store);
    await assert.rejects(access.issueCode({ headers: {} }, live, NOW), new RegExp(`codeFields may not set engine field\\(s\\): ${key}`), key);
    assert.equal(store.codes.length, 0, `${key}: no code written`);
  }
  for (const key of RESERVED_SESSION_FIELDS) {
    const store = new ToyStore();
    const access = createSecureAccess({ ...toyAdapter(store), sessionFields: (live) => ({ planId: live.row.plan_id, [key]: 'evil' }) });
    const { live } = toyLive(store);
    const { code } = await access.issueCode({ headers: {} }, live, NOW);
    let audited = 0;
    await assert.rejects(
      access.verifyCode({ headers: {} }, { live, at: NOW, entered: code, trusted: false, onVerified: async () => (audited += 1) }),
      new RegExp(`sessionFields may not set engine field\\(s\\): ${key}`),
      key
    );
    assert.equal(store.sessions.size, 0, `${key}: no session`);
    assert.equal(store.codes[0].used_at, null, `${key}: the code was not consumed`);
    assert.equal(audited, 0);
  }
  for (const [label, bad] of [
    ['a Promise', async () => ({})],
    ['null', () => null],
    ['an array', () => []],
  ]) {
    const store = new ToyStore();
    const access = createSecureAccess({ ...toyAdapter(store), codeFields: bad });
    await assert.rejects(access.issueCode({ headers: {} }, toyLive(store).live, NOW), /codeFields must return a plain object/, label);
  }
});

test('R2: with legal extra fields, the engine still sets its own (it spreads last)', async () => {
  tenantDb.withTenantDb = async (_req, fn) => fn({});
  const store = new ToyStore();
  const seen = [];
  const insertCode = store.insertCode.bind(store);
  store.insertCode = async (q, c) => {
    seen.push(c);
    return insertCode(q, c);
  };
  const access = createSecureAccess(toyAdapter(store));
  const { live } = toyLive(store, 'plan-Z');
  const { codeId } = await access.issueCode({ headers: {} }, live, NOW);
  assert.equal(seen[0].codeId, codeId);
  assert.equal(seen[0].tokenHash, live.hash);
  assert.equal(seen[0].planId, 'plan-Z');
});

test('R3: the store must declare its try bound and it must equal policy.wrongTriesMax', () => {
  const ok = toyAdapter(new ToyStore());
  assert.doesNotThrow(() => createSecureAccess(ok), 'match');
  const store4 = new ToyStore();
  store4.wrongTriesMax = 4;
  assert.throws(() => createSecureAccess(toyAdapter(store4)), /store\.wrongTriesMax \(4\) must equal adapter\.policy\.wrongTriesMax \(5\)/, 'mismatch');
  const undeclared = new ToyStore();
  delete undeclared.wrongTriesMax;
  assert.throws(() => createSecureAccess(toyAdapter(undeclared)), /store\.wrongTriesMax \(undefined\)/, 'undeclared');
  const asString = new ToyStore();
  asString.wrongTriesMax = '5';
  assert.throws(() => createSecureAccess(toyAdapter(asString)), /must equal/, 'a string 5 is not 5');
  assert.throws(() => createSecureAccess({ ...ok, policy: { ...ok.policy, wrongTriesMax: 5.5 } }), /wrongTriesMax must be an integer/);
});

test('R3: the referral store declares 5, its claimTry SQL says attempts < 5, and the referral adapter agrees', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const pageStore = require('../../routes/tc/referralPageStore');
  const { POLICY, referralPageAdapter } = require('../../routes/referralPageAccess');
  const src = fs.readFileSync(path.join(__dirname, '../../routes/tc/referralPageStore.js'), 'utf8');
  const sqlBounds = [...src.matchAll(/AND attempts < (\d+) AND/g)].map((m) => Number(m[1]));
  assert.deepEqual(sqlBounds, [pageStore.wrongTriesMax], 'one bound in the SQL, equal to the declared one');
  assert.equal(pageStore.wrongTriesMax, 5);
  assert.equal(POLICY.wrongTriesMax, 5);
  assert.doesNotThrow(() => createSecureAccess(referralPageAdapter));
});

test('R4: every function key and every string key is checked at construction', () => {
  const ok = toyAdapter(new ToyStore());
  for (const k of FUNCTION_ADAPTER_KEYS) {
    for (const bad of ['not a function', {}, 1, true]) {
      assert.throws(() => createSecureAccess({ ...ok, [k]: bad }), new RegExp(`adapter\\.${k} must be a function`), `${k}=${JSON.stringify(bad)}`);
    }
  }
  for (const k of STRING_ADAPTER_KEYS) {
    for (const bad of ['', 1, {}, () => 'x']) {
      assert.throws(() => createSecureAccess({ ...ok, [k]: bad }), new RegExp(`adapter\\.${k}`), `${k}`);
    }
  }
});

test('R4: buildCsp refuses an unknown directive and any value with ";", a line break, or not a string', () => {
  assert.doesNotThrow(() => p.buildCsp({ 'img-src': "'self' data:", 'connect-src': "'self'" }));
  for (const [label, o] of [
    ['unknown name', { 'img-srcx': "'self'" }],
    ['valueless directive', { 'upgrade-insecure-requests': "'self'" }],
    ['semicolon (smuggled directive)', { 'img-src': "'self'; script-src *" }],
    ['CR', { 'img-src': "'self'\rX-Evil: 1" }],
    ['LF', { 'img-src': "'self'\nX-Evil: 1" }],
    ['empty', { 'img-src': '' }],
    ['blank', { 'img-src': '   ' }],
    ['number', { 'img-src': 1 }],
    ['array value', { 'img-src': ["'self'"] }],
    ['array overrides', [['img-src', "'self'"]]],
    ['null overrides', null],
  ]) {
    assert.throws(() => p.buildCsp(o), /buildCsp/, label);
    assert.throws(() => p.buildSecurityHeaders({ csp: o === null ? 0 : o }), /buildCsp/, `${label} via buildSecurityHeaders`);
  }
});
