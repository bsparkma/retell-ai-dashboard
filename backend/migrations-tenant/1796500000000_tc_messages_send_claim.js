'use strict';

/**
 * tc_messages: WHEN A SEND WAS CLAIMED (EL-2d, the scheduled nurture sender).
 *
 *   send_claimed_at  the instant sendMessage moved the row to 'sending' (the
 *                    conditional claim only one caller can win) — for every
 *                    send, by hand or by the scheduled sender. NULL on every
 *                    row that was never claimed, and on every row written
 *                    before this migration.
 *
 * WHY: a row left in 'sending' by a crash (the container died between the
 * claim and the provider's answer) may or may not have gone out. It is NEVER
 * re-sent automatically. A person decides — "it went out" or "send it again" —
 * and to offer that choice the screens must tell a send in flight (seconds
 * old) from one that died (minutes old). Before this column a 'sending' row
 * carried no time at all. The scheduled sender's per-day ceiling also counts
 * its own claims by this column.
 *
 * CHECK LITERAL INLINE (house rule), NULL-SAFE (the #359 lesson: a CHECK that
 * evaluates to NULL passes):
 *   tc_messages_send_claim_check — a 'draft' or 'scheduled' row carries no
 *   claim. When send_claimed_at is NOT NULL the inner term is two-valued
 *   (status is NOT NULL), so the CHECK can never be NULL. "Send it again"
 *   (POST /api/tc/nurture/messages/:id/review) clears the claim as it returns
 *   the row to a draft.
 *
 * The partial index is the "needs review" scan: this office's rows still in
 * 'sending', by claim time.
 *
 * GRANTS: none new. An ADD COLUMN on a table the app role already holds
 * SELECT/INSERT/UPDATE on (1790300000000_tc_messaging.js) — table-level grants
 * cover the new column; the verifier proves the app role can write it.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time
 * (2026-12-01) was 1796300000000_tc_referral_page_findings.js; another open
 * branch holds 1796400000000. 1796500000000 sorts after both. Re-checked at
 * push (docs/reports/feature-tc-nurture-scheduled-sender.md).
 *
 * Proven against real Postgres by scripts/tc-nurture-send-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const TABLE = 'tc_messages';
const COLUMN = 'send_claimed_at';
const CLAIM_CHECK = 'tc_messages_send_claim_check';
const CLAIM_RULE = "send_claimed_at IS NULL OR status NOT IN ('draft', 'scheduled')";
const SENDING_INDEX = 'tc_messages_sending_idx';

exports.TABLE = TABLE;
exports.COLUMN = COLUMN;
exports.CLAIM_CHECK = CLAIM_CHECK;
exports.CLAIM_RULE = CLAIM_RULE;
exports.SENDING_INDEX = SENDING_INDEX;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.addColumns(TABLE, {
    send_claimed_at: { type: 'timestamptz', notNull: false },
  });
  pgm.addConstraint(TABLE, CLAIM_CHECK, { check: CLAIM_RULE });
  pgm.createIndex(TABLE, ['office_id', 'send_claimed_at'], {
    name: SENDING_INDEX,
    where: "status = 'sending'",
  });
};

/**
 * The index, the CHECK and the column go. Nothing else holds the value: a row
 * still 'sending' simply loses its claim time (what it was before EL-2d).
 *
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.dropIndex(TABLE, ['office_id', 'send_claimed_at'], { name: SENDING_INDEX, ifExists: true });
  pgm.dropConstraint(TABLE, CLAIM_CHECK, { ifExists: true });
  pgm.dropColumns(TABLE, [COLUMN], { ifExists: true });
};
