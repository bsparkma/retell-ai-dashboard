'use strict';

/**
 * SP-1a fix round 3 — the secure referral page's one-time CODE email is a
 * TRANSACTIONAL message (PM ruling): it carries no unsubscribe link, so a code
 * row sent from now on has no unsubscribe hash to store.
 *
 *   tc_referral_page_codes.unsubscribe_token_hash   NOT NULL → NULLABLE
 *     NULL   every code emailed after this fix (services/messaging/
 *            referralPageCode.js — no link minted, nothing registered in the
 *            control-plane public_link_index)
 *     a hash only the codes emailed BEFORE it; their links already went out on
 *            staging and must keep resolving (services/messaging/index.js
 *            referralPageCodeEmailByToken — `= $1` never matches a NULL)
 *
 *   tc_referral_page_codes_unsubscribe_check
 *     before  unsubscribe_token_hash ~ '^[0-9a-f]{64}$'
 *     after   unsubscribe_token_hash IS NULL OR unsubscribe_token_hash ~ '^[0-9a-f]{64}$'
 *   A CHECK already passes a NULL (it evaluates to unknown); the explicit form
 *   says the NULL is MEANT, so it does not read as the usual NULL hole. A
 *   present value is held to the same 64-hex shape as before.
 *
 * The UNIQUE constraint on the column is untouched: Postgres treats NULLs as
 * distinct, so any number of code rows may carry none.
 *
 * GRANTS: unchanged. The app role already INSERTs whole rows and may UPDATE
 * only attempts / killed_at / used_at (1795800000000); the hash stays
 * write-once.
 *
 * DOWN is honest: it REFUSES while any code row has a NULL hash (NOT NULL
 * cannot hold one, and inventing a hash would be a link that was never sent);
 * otherwise it restores NOT NULL and the original CHECK.
 *
 * NUMBERING: reserved for fix/referral-code-email-transactional. The newest
 * tenant migration on origin/develop at authoring time was
 * 1795800000000_tc_referral_secure_page.js; 1796000000000 and 1796100000000
 * are reserved for other branches.
 *
 * Proven against real Postgres by scripts/referral-secure-page-verify-queries.js
 * (CI runs it after migrate): parts A and F.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const CODES = 'tc_referral_page_codes';
const COLUMN = 'unsubscribe_token_hash';
const CHECK_NAME = 'tc_referral_page_codes_unsubscribe_check';

/** 1795800000000's CHECK, restored by down(). */
const PREVIOUS_CHECK = "unsubscribe_token_hash ~ '^[0-9a-f]{64}$'";

/** This migration's CHECK: NULL on purpose, else the same 64-hex shape. */
const CHECK = "unsubscribe_token_hash IS NULL OR unsubscribe_token_hash ~ '^[0-9a-f]{64}$'";

exports.CHECK = CHECK;
exports.PREVIOUS_CHECK = PREVIOUS_CHECK;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.alterColumn(CODES, COLUMN, { notNull: false });
  pgm.dropConstraint(CODES, CHECK_NAME, { ifExists: true });
  pgm.addConstraint(CODES, CHECK_NAME, { check: CHECK });
};

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM ${CODES} WHERE ${COLUMN} IS NULL) THEN
        RAISE EXCEPTION 'tc_referral_page_codes_transactional down() refused: code rows without an unsubscribe hash exist, and NOT NULL cannot hold them';
      END IF;
    END $$;
  `);
  pgm.dropConstraint(CODES, CHECK_NAME, { ifExists: true });
  pgm.addConstraint(CODES, CHECK_NAME, { check: PREVIOUS_CHECK });
  pgm.alterColumn(CODES, COLUMN, { notNull: true });
};
