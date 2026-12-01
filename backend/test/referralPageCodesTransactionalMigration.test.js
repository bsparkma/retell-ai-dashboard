'use strict';

/**
 * SP-1a fix round 3 — tenant 1795900000000_tc_referral_page_codes_transactional,
 * by what it hands node-pg-migrate:
 *   - up: unsubscribe_token_hash NOT NULL → nullable; the CHECK becomes the
 *     explicit "IS NULL OR ~ 64-hex" form
 *   - down: REFUSES (RAISE) while any NULL-hash code row exists, BEFORE it
 *     changes anything; otherwise restores 1795800000000's CHECK exactly, then
 *     NOT NULL
 *   - numbered directly after 1795800000000 (the number reserved for this branch)
 * Real Postgres: scripts/referral-secure-page-verify-queries.js parts A and F.
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const mig = require('../migrations-tenant/1795900000000_tc_referral_page_codes_transactional.js');
const secure = require('../migrations-tenant/1795800000000_tc_referral_secure_page.js');

const FILE = '1795900000000_tc_referral_page_codes_transactional.js';
const CHECK_NAME = 'tc_referral_page_codes_unsubscribe_check';

function capture(direction) {
  const calls = [];
  const rec = (op) => (...args) => calls.push({ op, args });
  const pgm = {
    alterColumn: rec('alterColumn'),
    addConstraint: rec('addConstraint'),
    dropConstraint: rec('dropConstraint'),
    sql: rec('sql'),
  };
  mig[direction](pgm);
  return calls;
}

test('up: the hash becomes nullable and the CHECK names the NULL explicitly, same 64-hex shape', () => {
  const up = capture('up');
  assert.deepEqual(up.map((c) => c.op), ['alterColumn', 'dropConstraint', 'addConstraint']);
  assert.deepEqual(up[0].args, ['tc_referral_page_codes', 'unsubscribe_token_hash', { notNull: false }]);
  assert.deepEqual(up[1].args, ['tc_referral_page_codes', CHECK_NAME, { ifExists: true }]);
  assert.deepEqual(up[2].args, ['tc_referral_page_codes', CHECK_NAME, { check: mig.CHECK }]);
  assert.equal(mig.CHECK, "unsubscribe_token_hash IS NULL OR unsubscribe_token_hash ~ '^[0-9a-f]{64}$'");
});

test('down: refuses first while a NULL-hash row exists; else restores 1795800000000\'s CHECK exactly, then NOT NULL', () => {
  const down = capture('down');
  assert.deepEqual(down.map((c) => c.op), ['sql', 'dropConstraint', 'addConstraint', 'alterColumn']);
  assert.match(String(down[0].args[0]), /WHERE unsubscribe_token_hash IS NULL\) THEN\s+RAISE EXCEPTION/);
  assert.equal(mig.PREVIOUS_CHECK, secure.CHECKS.tc_referral_page_codes[CHECK_NAME], 'the exact CHECK SP-1a added');
  assert.deepEqual(down[2].args, ['tc_referral_page_codes', CHECK_NAME, { check: mig.PREVIOUS_CHECK }]);
  assert.deepEqual(down[3].args, ['tc_referral_page_codes', 'unsubscribe_token_hash', { notNull: true }]);
});

test('numbering: directly after 1795800000000; unique; filename order = numeric order', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'migrations-tenant')).filter((f) => /^\d+_.*\.js$/.test(f)).sort();
  assert.equal(files.indexOf(FILE), files.indexOf('1795800000000_tc_referral_secure_page.js') + 1);
  const nums = files.map((f) => Number(f.split('_')[0]));
  assert.equal(new Set(nums).size, nums.length, 'unique numbers');
  assert.deepEqual([...nums].sort((a, b) => a - b), nums, 'filename order = numeric order');
});
