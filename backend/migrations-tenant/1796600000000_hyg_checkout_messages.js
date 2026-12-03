'use strict';

/**
 * hyg_checkout_messages — a private "Message to checkout" from the hygienist
 * (HM-1).
 *
 * One row per message a hygienist sends to the front desk from a visit's
 * "Ready to send" area: something she cannot, or does not want to, put on the
 * Router or in the visit note. The checkout team sees it at the top of that
 * patient's checkout page and as a pill on the patient's card.
 *
 *   message_id       the row
 *   office_id        the visit's office (MT-2b2 FORMAT check, never a list)
 *   visit_id         the hygiene visit (hyg_visit), composite FK with the office
 *   apt_num          the visit's appointment, copied from the same visit row
 *   author_email     the SSO identity that sent it — server-stamped
 *   body             the words: 1..1000 characters, not blank
 *   created_at       when
 *   acknowledged_at  NULL until checkout presses "Got it"
 *   acknowledged_by  who pressed it — both NULL or both set
 *
 * KEYED BY THE VISIT, NOT THE CARD. A hygienist can open a visit (and send a
 * message) before any checkout card exists for it. The card finds its
 * messages through the server-side visit<->card mapping
 * (services/hyg/checkoutMessageStore.js): the card's hygiene source key
 * `hyg-visit:<visitId>:checkout`, else the appointment a schedule card was
 * made from (origin_apt_num -> hyg_visit). So a message sent first shows on
 * whichever card appears later, by any of the three origins.
 *
 * NEVER IN THE CHART. Nothing that composes the visit note, the Router (lines
 * or PDF), the TC handoff payload, a TC case or its timeline, a commlog, an
 * email or a text reads this table. It is not Open Dental data and nothing
 * here writes Open Dental.
 *
 * APPEND-ONLY, BY THE DATABASE:
 *   - carein_app gets SELECT, INSERT, and UPDATE of (acknowledged_at,
 *     acknowledged_by) ONLY (a column grant). No DELETE. A message's words,
 *     author, time, office and visit cannot be rewritten by the application:
 *     a correction is a new message.
 *   - a trigger makes the acknowledgement WRITE-ONCE: once seen, a message
 *     stays seen, by the first person who saw it.
 *   - the FK to hyg_visit is NO ACTION: a visit with messages cannot be
 *     deleted out from under them.
 *
 * CHECK LITERALS ARE INLINE (house rule). Each CHECK is two-valued: every
 * column it reads is either NOT NULL or tested with IS NULL first, so none can
 * evaluate to NULL and slip through (RCM_POSTING §15).
 *
 * down() REFUSES while any message exists (the append-only house pattern, cf.
 * 1795200000000): a rollback that silently dropped one would be the only way
 * this table could ever lose a row. On an empty table it removes everything.
 *
 * NUMBERING: newest tenant migration on origin/develop when this was written
 * was 1796500000000_tc_messages_send_claim.js (EL-2d); this sorts strictly
 * after it. The migrator refuses a lower number applied after a higher one.
 *
 * PHI: the body may name a patient's circumstances. It is stored beside the
 * visit it belongs to — never in audit rows, never in logs, never in a URL.
 *
 * Proven against real Postgres by scripts/hyg-checkout-messages-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[hyg_checkout_messages migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const TABLE = 'hyg_checkout_messages';

/** The cap the contract's HYG_CHECKOUT_MESSAGE_MAX states. Pinned by the migration test. */
const BODY_MAX = 1000;

const CHECKS = Object.freeze({
  hyg_checkout_messages_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
  hyg_checkout_messages_apt_num_check: 'apt_num > 0',
  hyg_checkout_messages_body_check: "char_length(body) BETWEEN 1 AND 1000 AND btrim(body) <> ''",
  hyg_checkout_messages_author_check: 'char_length(btrim(author_email)) BETWEEN 1 AND 320',
  // Both or neither: IS NULL is never NULL, so this is two-valued.
  hyg_checkout_messages_ack_check: '(acknowledged_at IS NULL) = (acknowledged_by IS NULL)',
  hyg_checkout_messages_ack_by_check:
    'acknowledged_by IS NULL OR char_length(btrim(acknowledged_by)) BETWEEN 1 AND 320',
});

const ACK_ONCE_FN = 'hyg_checkout_messages_ack_once';

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.sql('CREATE EXTENSION IF NOT EXISTS pgcrypto;');

  pgm.createTable(TABLE, {
    message_id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    office_id: { type: 'text', notNull: true },
    visit_id: { type: 'uuid', notNull: true },
    apt_num: { type: 'bigint', notNull: true },
    /** Staff identity, never patient identity. */
    author_email: { type: 'text', notNull: true },
    /** May carry PHI: the hygienist's words about a patient. */
    body: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    acknowledged_at: { type: 'timestamptz' },
    acknowledged_by: { type: 'text' },
  });

  for (const [name, check] of Object.entries(CHECKS)) {
    pgm.addConstraint(TABLE, name, { check });
  }
  pgm.addConstraint(TABLE, 'hyg_checkout_messages_visit_fk', {
    foreignKeys: {
      columns: ['visit_id', 'office_id'],
      references: 'hyg_visit(visit_id, office)',
      onDelete: 'NO ACTION',
    },
  });
  pgm.createIndex(TABLE, ['office_id', 'visit_id', 'created_at'], {
    name: 'hyg_checkout_messages_visit_idx',
  });

  // ── The acknowledgement is write-once ─────────────────────────────────────
  pgm.sql(`
    CREATE FUNCTION ${ACK_ONCE_FN}() RETURNS trigger
    LANGUAGE plpgsql AS $fn$
    BEGIN
      IF OLD.acknowledged_at IS NOT NULL
         AND (NEW.acknowledged_at, NEW.acknowledged_by) IS DISTINCT FROM (OLD.acknowledged_at, OLD.acknowledged_by) THEN
        RAISE EXCEPTION 'hyg_checkout_messages: an acknowledged message stays acknowledged'
          USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END
    $fn$;
  `);
  pgm.sql(`
    CREATE TRIGGER ${ACK_ONCE_FN}
      BEFORE UPDATE ON ${TABLE}
      FOR EACH ROW EXECUTE FUNCTION ${ACK_ONCE_FN}();
  `);

  // ── App-role grants: no DELETE, no rewriting a message ────────────────────
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${TABLE} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${TABLE} TO %I', r);
        EXECUTE format('GRANT UPDATE (acknowledged_at, acknowledged_by) ON TABLE ${TABLE} TO %I', r);
      ELSE
        RAISE NOTICE '${TABLE}: app role % absent; grants SKIPPED', r;
      END IF;
    END $$;
  `);
};

/** down()'s guard, as its own statement so the verifier can run it verbatim. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF to_regclass('public.${TABLE}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${TABLE}) THEN
        RAISE EXCEPTION '${TABLE} holds messages: a rollback will not drop them. Move the rows out by hand first.'
          USING ERRCODE = 'restrict_violation';
      END IF;
    END $$;
  `;

/**
 * Refuses while any message exists (see the header), then removes the slice.
 *
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(DOWN_GUARD);
  // The trigger leaves with its table; then the function it called.
  pgm.dropTable(TABLE, { ifExists: true });
  pgm.sql(`DROP FUNCTION IF EXISTS ${ACK_ONCE_FN}();`);
};

exports.TABLE = TABLE;
exports.BODY_MAX = BODY_MAX;
exports.CHECKS = CHECKS;
exports.DOWN_GUARD = DOWN_GUARD;
