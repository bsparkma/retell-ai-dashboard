'use strict';

/**
 * SP-1a — the secure referral page (feature/referral-secure-page).
 *
 * When an office's tc_referral_secure_page_enabled switch is on, the
 * specialist's referral email carries no letter, no clinical detail and no
 * files — only a "View referral securely" link. The link opens a
 * server-rendered page (routes/referralPageWebhooks.js) that emails a one-time
 * code to the address the referral was sent to; after the code, the page shows
 * the letter and the files. Three tables hold the credentials that flow needs;
 * none of them holds a patient's name, a letter, or a file.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_referral_page_tokens — the link in ONE sent email
 * ═════════════════════════════════════════════════════════════════════════════
 *   token_hash         SHA-256 (hex) of the 32-byte token. The token is in the
 *                      email and nowhere else.
 *   office_id,
 *   referral_id        which referral, FK to tc_referrals(office_id,
 *                      referral_id) ON DELETE CASCADE. The page reads office
 *                      and referral from HERE, never from a request.
 *   recipient_address  the address this email went to, lowercased. The code is
 *                      only ever emailed here; a session opens only tokens sent
 *                      to its own address.
 *   created_at,
 *   expires_at         60 days. MULTI-USE until then (it is a way in, not a
 *                      one-time action).
 *   first_viewed_at    the first VERIFIED view of this send's page (one
 *                      page_viewed history row per send; later views are
 *                      audit-only). Set once, by a conditional UPDATE.
 *   locked_until       three codes killed in 24 hours → the token answers the
 *                      neutral page until then (1 hour).
 *   Dropped, with the R5b link tokens, when a referral is cancelled (and with
 *   the referral when a draft is deleted).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_referral_page_codes — the 6-digit codes emailed for a token
 * ═════════════════════════════════════════════════════════════════════════════
 *   code_hash, salt    scrypt(code, per-row salt). The code is in the email and
 *                      nowhere else.
 *   created_at,
 *   expires_at         10 minutes.
 *   attempts           wrong tries, 0–5; the fifth kills it (killed_at).
 *   used_at            the right code was entered (a session was made).
 *   office_id,
 *   recipient_address  copied from the token, so the code email's own
 *   unsubscribe_token_hash  unsubscribe link resolves (services/messaging
 *                      index.js referralEmailByToken). Every email the
 *                      transport sends carries one; this is where its hash lives.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_referral_page_sessions — "this browser entered a code"
 * ═════════════════════════════════════════════════════════════════════════════
 *   session_id         the cookie's first half (an id, not a secret).
 *   secret_hash, salt  SHA-256(salt ‖ secret) of the cookie's 32-byte secret.
 *   office_id,
 *   recipient_address  the scope: a session opens ANY live page token of this
 *                      tenant (it lives in this tenant's database), this office
 *                      and this address — nothing else.
 *   trusted            "Trust this computer for 30 days": 30 days, else 2 hours.
 *                      The CHECK holds the lifetime to that, whatever the code
 *                      gets wrong.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * GRANTS (carein_app), and why
 * ═════════════════════════════════════════════════════════════════════════════
 * These are credentials, not records: the RECORD of every view and action is
 * the append-only audit_log (and, once per send, a page_viewed history row).
 *   tokens    SELECT, INSERT, DELETE (cancel / delete-draft drop them), and
 *             UPDATE of ONLY first_viewed_at and locked_until (column grant).
 *   codes     SELECT, INSERT, DELETE (a code whose email ACS refused is
 *             removed), and UPDATE of ONLY attempts, killed_at, used_at.
 *   sessions  SELECT, INSERT, DELETE (sign-out, "Sign out their devices").
 *             No UPDATE: a session is never extended.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_referral_events.verb
 * ═════════════════════════════════════════════════════════════════════════════
 * R6.10's list followed by `page_viewed` (TC_REFERRAL_ALL_EVENT_VERBS in
 * shared/tc/referrals.ts; this migration's test pins the equality). No new
 * status, no new move: the status CHECK is untouched.
 *
 * CHECK LITERALS INLINE (house rule). The office CHECKs are the MT-2b2 format
 * check (1795000000000), never a list of office keys.
 *
 * DOWN is honest: it drops the three credential tables (every emailed page link
 * then answers the neutral page — the same as an expired one), and it REFUSES
 * while any page_viewed history row exists, because R6.10's verb CHECK cannot
 * hold one and relabelling a view would turn it into something it was not.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time
 * was 1795700000000_tc_referral_forms_nudge.js (PR #363); 1795800000000 sorts
 * after it. Re-checked at push (docs/reports/feature-referral-secure-page.md).
 *
 * Proven against real Postgres by scripts/referral-secure-page-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[tc_referral_secure_page migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const TOKENS = 'tc_referral_page_tokens';
const CODES = 'tc_referral_page_codes';
const SESSIONS = 'tc_referral_page_sessions';
const EVENTS = 'tc_referral_events';

/** R6.10's verb CHECK (1793200000000), restored by down(). */
const R610_VERB_CHECK =
  "verb IS NULL OR verb IN ('create', 'edit', 'doctor_edit', 'submit', 'withdraw', 'cancel', 'approve', 'decline', 'reopen', 'return', 'mark_sent', 'mark_acknowledged', 'mark_patient_seen', 'close', 'send', 'send_failed', 'send_conflict', 'patient_scheduled', 'patient_email_sent', 'patient_email_skipped', 'patient_email_failed', 'correspondence', 'chart_note_written')";

/** This migration's verb CHECK: R6.10's, then page_viewed. */
const VERB_CHECK =
  "verb IS NULL OR verb IN ('create', 'edit', 'doctor_edit', 'submit', 'withdraw', 'cancel', 'approve', 'decline', 'reopen', 'return', 'mark_sent', 'mark_acknowledged', 'mark_patient_seen', 'close', 'send', 'send_failed', 'send_conflict', 'patient_scheduled', 'patient_email_sent', 'patient_email_skipped', 'patient_email_failed', 'correspondence', 'chart_note_written', 'page_viewed')";

/** Every CHECK this migration adds, by table. Exported for the verify script. */
const CHECKS = Object.freeze({
  [TOKENS]: Object.freeze({
    tc_referral_page_tokens_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
    tc_referral_page_tokens_hash_check: "token_hash ~ '^[0-9a-f]{64}$'",
    tc_referral_page_tokens_recipient_check:
      "recipient_address = lower(recipient_address) AND char_length(recipient_address) BETWEEN 3 AND 320 AND position('@' in recipient_address) > 1",
    tc_referral_page_tokens_expiry_check: 'expires_at > created_at',
    tc_referral_page_tokens_viewed_check: 'first_viewed_at IS NULL OR first_viewed_at >= created_at',
  }),
  [CODES]: Object.freeze({
    tc_referral_page_codes_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
    tc_referral_page_codes_recipient_check:
      "recipient_address = lower(recipient_address) AND char_length(recipient_address) BETWEEN 3 AND 320 AND position('@' in recipient_address) > 1",
    tc_referral_page_codes_salt_check: "salt ~ '^[0-9a-f]{32}$'",
    tc_referral_page_codes_hash_check: "code_hash ~ '^[0-9a-f]{64}$'",
    tc_referral_page_codes_unsubscribe_check: "unsubscribe_token_hash ~ '^[0-9a-f]{64}$'",
    tc_referral_page_codes_expiry_check: "expires_at > created_at AND expires_at <= created_at + interval '10 minutes'",
    tc_referral_page_codes_attempts_check: 'attempts BETWEEN 0 AND 5',
    tc_referral_page_codes_end_check: 'killed_at IS NULL OR used_at IS NULL',
  }),
  [SESSIONS]: Object.freeze({
    tc_referral_page_sessions_office_check: "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'",
    tc_referral_page_sessions_recipient_check:
      "recipient_address = lower(recipient_address) AND char_length(recipient_address) BETWEEN 3 AND 320 AND position('@' in recipient_address) > 1",
    tc_referral_page_sessions_salt_check: "salt ~ '^[0-9a-f]{32}$'",
    tc_referral_page_sessions_hash_check: "secret_hash ~ '^[0-9a-f]{64}$'",
    tc_referral_page_sessions_lifetime_check:
      "expires_at > created_at AND expires_at <= created_at + CASE WHEN trusted THEN interval '30 days' ELSE interval '2 hours' END",
  }),
});

exports.APP_ROLE = APP_ROLE;
exports.TOKENS = TOKENS;
exports.CODES = CODES;
exports.SESSIONS = SESSIONS;
exports.CHECKS = CHECKS;
exports.VERB_CHECK = VERB_CHECK;
exports.R610_VERB_CHECK = R610_VERB_CHECK;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  // ── the page tokens ──────────────────────────────────────────────────────
  pgm.createTable(TOKENS, {
    token_hash: { type: 'text', primaryKey: true },
    office_id: { type: 'text', notNull: true },
    referral_id: { type: 'uuid', notNull: true },
    recipient_address: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
    first_viewed_at: { type: 'timestamptz' },
    locked_until: { type: 'timestamptz' },
  });
  pgm.addConstraint(TOKENS, 'tc_referral_page_tokens_referral_fk', {
    foreignKeys: {
      columns: ['office_id', 'referral_id'],
      references: 'tc_referrals(office_id, referral_id)',
      onDelete: 'CASCADE',
    },
  });
  pgm.createIndex(TOKENS, ['office_id', 'referral_id'], { name: 'tc_referral_page_tokens_referral_idx' });
  pgm.createIndex(TOKENS, ['office_id', 'recipient_address'], { name: 'tc_referral_page_tokens_recipient_idx' });

  // ── the codes ────────────────────────────────────────────────────────────
  pgm.createTable(CODES, {
    code_id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    token_hash: { type: 'text', notNull: true },
    office_id: { type: 'text', notNull: true },
    recipient_address: { type: 'text', notNull: true },
    salt: { type: 'text', notNull: true },
    code_hash: { type: 'text', notNull: true },
    unsubscribe_token_hash: { type: 'text', notNull: true, unique: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
    attempts: { type: 'integer', notNull: true, default: 0 },
    killed_at: { type: 'timestamptz' },
    used_at: { type: 'timestamptz' },
  });
  pgm.addConstraint(CODES, 'tc_referral_page_codes_token_fk', {
    foreignKeys: { columns: ['token_hash'], references: `${TOKENS}(token_hash)`, onDelete: 'CASCADE' },
  });
  pgm.createIndex(CODES, ['token_hash', 'created_at'], { name: 'tc_referral_page_codes_token_idx' });

  // ── the sessions ─────────────────────────────────────────────────────────
  pgm.createTable(SESSIONS, {
    session_id: { type: 'uuid', primaryKey: true },
    office_id: { type: 'text', notNull: true },
    recipient_address: { type: 'text', notNull: true },
    salt: { type: 'text', notNull: true },
    secret_hash: { type: 'text', notNull: true },
    trusted: { type: 'boolean', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
  });
  pgm.createIndex(SESSIONS, ['office_id', 'recipient_address'], { name: 'tc_referral_page_sessions_recipient_idx' });

  for (const [table, checks] of Object.entries(CHECKS)) {
    for (const [name, check] of Object.entries(checks)) pgm.addConstraint(table, name, { check });
  }

  // ── the history verb ─────────────────────────────────────────────────────
  pgm.dropConstraint(EVENTS, 'tc_referral_events_verb_check', { ifExists: true });
  pgm.addConstraint(EVENTS, 'tc_referral_events_verb_check', { check: VERB_CHECK });

  // ── grants (see the header) ──────────────────────────────────────────────
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${TOKENS} FROM PUBLIC';
      EXECUTE 'REVOKE ALL ON TABLE ${CODES} FROM PUBLIC';
      EXECUTE 'REVOKE ALL ON TABLE ${SESSIONS} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE ${TOKENS} TO %I', r);
        EXECUTE format('GRANT UPDATE (first_viewed_at, locked_until) ON TABLE ${TOKENS} TO %I', r);
        EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE ${CODES} TO %I', r);
        EXECUTE format('GRANT UPDATE (attempts, killed_at, used_at) ON TABLE ${CODES} TO %I', r);
        EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE ${SESSIONS} TO %I', r);
      ELSE
        RAISE NOTICE 'secure page tables: app role % absent; grants SKIPPED', r;
      END IF;
    END $$;
  `);
};

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM ${EVENTS} WHERE verb = 'page_viewed') THEN
        RAISE EXCEPTION 'tc_referral_secure_page down() refused: page_viewed history rows exist, and the previous verb CHECK cannot hold them';
      END IF;
    END $$;
  `);
  pgm.dropConstraint(EVENTS, 'tc_referral_events_verb_check', { ifExists: true });
  pgm.addConstraint(EVENTS, 'tc_referral_events_verb_check', { check: R610_VERB_CHECK });
  pgm.dropTable(SESSIONS, { ifExists: true });
  pgm.dropTable(CODES, { ifExists: true });
  pgm.dropTable(TOKENS, { ifExists: true });
};
