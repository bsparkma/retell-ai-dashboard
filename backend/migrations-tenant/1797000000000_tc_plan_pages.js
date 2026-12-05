'use strict';

/**
 * CB-P1 — the patient's treatment plan page (feature/tc-plan-page).
 *
 * A coordinator SENDS the consult to the patient: what the patient will see is
 * FROZEN into a version row here, the patient gets an emailed link, opens it
 * with an emailed one-time code, and reads the page
 * (routes/planPageWebhooks.js). Three tables; the shared secure-access engine
 * (services/secureAccess) drives the token / code / session mechanics through
 * this subject's adapter (routes/planPageAccess.js).
 *
 * WHY OWN TABLES, NOT A subject_kind ON THE REFERRAL TABLES (SA-1 report §5.1):
 * the referral tables carry referral_id and a referral session scope (office +
 * address, any of that address's links). A patient's scope is ONE page version
 * and nothing else, and its rows outlive the referral's shape. Generalising
 * the referral tables would migrate a live security surface the referral page
 * depends on, for no gain. The engine needs only a `store`.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_plan_pages — ONE sent version of a case's plan page (the token row too)
 * ═════════════════════════════════════════════════════════════════════════════
 *   page_id            the version's id.
 *   office_id,
 *   case_id            FK to tc_cases(office_id, case_id) ON DELETE CASCADE.
 *                      The page reads office and case from HERE, never from a
 *                      request.
 *   version            1, 2, 3 … per case; a re-send is a new version and
 *                      supersedes (revokes) the older ones.
 *   token_hash         SHA-256 (hex) of the 32-byte link token. The token is in
 *                      the email and nowhere else.
 *   unsubscribe_token_hash  the link email's own one-time unsubscribe link
 *                      (services/messaging index.js resolves it here).
 *   recipient_address  the address the link went to, lowercased — snapshotted
 *                      from the case (corrected only for a typo by the
 *                      coordinator). The code is only ever emailed here.
 *   content            THE SNAPSHOT (shared/tc/planPage.ts TcPlanPageContent):
 *                      PHI — the plan, the money, the wording. Never in a log
 *                      or an audit row. Never presenter notes, never a gallery
 *                      title (the strict schema refuses both).
 *   consult_version    which saved consult version was frozen.
 *   sent_by, sent_at   who pressed Send, and when.
 *   expires_at         the quote's expiry: 7–90 days after sent_at (CHECK). The
 *                      link works until then unless revoked. Multi-use.
 *   revoked_by,
 *   revoked_at,
 *   revoke_reason      'revoked' (a person pressed Revoke) or 'superseded' (a
 *                      re-send replaced it). All three or none.
 *   first_viewed_at,
 *   last_viewed_at,
 *   view_count         verified views (after the code). All set together.
 *   locked_until       three codes killed in 24 hours → neutral until then.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_plan_page_codes — the 6-digit codes emailed for a page's link
 * ═════════════════════════════════════════════════════════════════════════════
 *   code_hash, salt    scrypt(code, per-row salt). The code is in the email and
 *                      nowhere else. 10 minutes; the fifth wrong try kills it.
 *   The code email is TRANSACTIONAL (the patient just asked for it on the
 *   page): no unsubscribe link, so no unsubscribe hash here.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * tc_plan_page_sessions — "this browser entered the code for this page"
 * ═════════════════════════════════════════════════════════════════════════════
 *   page_id            THE SCOPE: a session opens this one page version — never
 *                      another version, another case, or a family member's plan
 *                      sent to the same address. FK ON DELETE CASCADE.
 *   secret_hash, salt  SHA-256(salt ‖ secret) of the cookie's 32-byte secret.
 *   trusted            always false in CB-P1 (no "remember this device"); the
 *                      CHECK holds it, and the lifetime to 2 hours.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * GRANTS (carein_app)
 * ═════════════════════════════════════════════════════════════════════════════
 *   pages     SELECT, INSERT, UPDATE of ONLY revoked_*, revoke_reason, the
 *             three view columns and locked_until. No DELETE: a sent page is
 *             the record of what a patient was shown (a case delete cascades
 *             as the owner).
 *   codes     SELECT, INSERT, DELETE (a code whose email ACS refused is
 *             removed), UPDATE of ONLY attempts, killed_at, used_at.
 *   sessions  SELECT, INSERT, DELETE (sign-out, revoke). Never extended.
 *
 * CHECK LITERALS INLINE (house rule); every CHECK is two-valued (a nullable
 * column only under IS [NOT] NULL or an OR whose other side decides). The
 * office CHECKs are the MT-2b2 format check, never a list of office keys.
 *
 * DOWN refuses while any page was sent (the record of what a patient was
 * shown), then drops the three tables.
 *
 * NUMBERING: the newest tenant migration on origin/develop at authoring time
 * (2026-12-05, e6b579a) was CB-T's 1796900000000; this sorts after it.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const APP_ROLE = (process.env.AUDIT_APP_ROLE || 'carein_app').trim();
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(APP_ROLE)) {
  throw new Error(`[tc_plan_pages migration] invalid AUDIT_APP_ROLE '${APP_ROLE}'`);
}

const PAGES = 'tc_plan_pages';
const CODES = 'tc_plan_page_codes';
const SESSIONS = 'tc_plan_page_sessions';

const OFFICE_FORMAT = "office_id ~ '^[a-z][a-z0-9_-]{1,31}$'";
const ADDRESS_RULE =
  "recipient_address = lower(recipient_address) AND char_length(recipient_address) BETWEEN 3 AND 320 AND position('@' in recipient_address) > 1";

/** Equal to PLAN_PAGE_REVOKE_REASONS in shared/tc/planPage.ts (pinned by the migration test). */
const REVOKE_REASONS = ['revoked', 'superseded'];

/** Every CHECK this migration adds, by table. Exported for the tests. */
const CHECKS = Object.freeze({
  [PAGES]: Object.freeze({
    tc_plan_pages_office_check: OFFICE_FORMAT,
    tc_plan_pages_version_check: 'version >= 1 AND consult_version >= 1',
    tc_plan_pages_token_check: "token_hash ~ '^[0-9a-f]{64}$' AND unsubscribe_token_hash ~ '^[0-9a-f]{64}$'",
    tc_plan_pages_recipient_check: ADDRESS_RULE,
    tc_plan_pages_content_check: "jsonb_typeof(content) = 'object'",
    tc_plan_pages_sent_by_check: 'char_length(btrim(sent_by)) BETWEEN 1 AND 320',
    tc_plan_pages_expiry_check: "expires_at >= sent_at + interval '7 days' AND expires_at <= sent_at + interval '90 days'",
    tc_plan_pages_revoke_check:
      "(revoked_at IS NULL) = (revoked_by IS NULL) AND (revoked_at IS NULL) = (revoke_reason IS NULL) AND (revoke_reason IS NULL OR revoke_reason IN ('revoked', 'superseded')) AND (revoked_by IS NULL OR char_length(btrim(revoked_by)) BETWEEN 1 AND 320)",
    tc_plan_pages_views_check:
      'view_count >= 0 AND (view_count = 0) = (first_viewed_at IS NULL) AND (first_viewed_at IS NULL) = (last_viewed_at IS NULL) AND (first_viewed_at IS NULL OR last_viewed_at IS NULL OR last_viewed_at >= first_viewed_at)',
  }),
  [CODES]: Object.freeze({
    tc_plan_page_codes_office_check: OFFICE_FORMAT,
    tc_plan_page_codes_salt_check: "salt ~ '^[0-9a-f]{32}$'",
    tc_plan_page_codes_hash_check: "code_hash ~ '^[0-9a-f]{64}$'",
    tc_plan_page_codes_expiry_check: "expires_at > created_at AND expires_at <= created_at + interval '10 minutes'",
    tc_plan_page_codes_attempts_check: 'attempts BETWEEN 0 AND 5',
    tc_plan_page_codes_end_check: 'killed_at IS NULL OR used_at IS NULL',
  }),
  [SESSIONS]: Object.freeze({
    tc_plan_page_sessions_office_check: OFFICE_FORMAT,
    tc_plan_page_sessions_salt_check: "salt ~ '^[0-9a-f]{32}$'",
    tc_plan_page_sessions_hash_check: "secret_hash ~ '^[0-9a-f]{64}$'",
    tc_plan_page_sessions_lifetime_check:
      "trusted = false AND expires_at > created_at AND expires_at <= created_at + interval '2 hours'",
  }),
});

exports.APP_ROLE = APP_ROLE;
exports.PAGES = PAGES;
exports.CODES = CODES;
exports.SESSIONS = SESSIONS;
exports.CHECKS = CHECKS;
exports.REVOKE_REASONS = REVOKE_REASONS;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.sql('CREATE EXTENSION IF NOT EXISTS pgcrypto;');

  // ── the sent versions ────────────────────────────────────────────────────
  pgm.createTable(PAGES, {
    page_id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    office_id: { type: 'text', notNull: true },
    case_id: { type: 'uuid', notNull: true },
    version: { type: 'integer', notNull: true },
    token_hash: { type: 'text', notNull: true, unique: true },
    unsubscribe_token_hash: { type: 'text', notNull: true, unique: true },
    recipient_address: { type: 'text', notNull: true },
    /** PHI: the frozen page. Never copied into audit_log or a log line. */
    content: { type: 'jsonb', notNull: true },
    consult_version: { type: 'integer', notNull: true },
    sent_by: { type: 'text', notNull: true },
    sent_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    expires_at: { type: 'timestamptz', notNull: true },
    revoked_by: { type: 'text' },
    revoked_at: { type: 'timestamptz' },
    revoke_reason: { type: 'text' },
    first_viewed_at: { type: 'timestamptz' },
    last_viewed_at: { type: 'timestamptz' },
    view_count: { type: 'integer', notNull: true, default: 0 },
    locked_until: { type: 'timestamptz' },
  });
  pgm.addConstraint(PAGES, 'tc_plan_pages_case_fk', {
    foreignKeys: {
      columns: ['office_id', 'case_id'],
      references: 'tc_cases(office_id, case_id)',
      onDelete: 'CASCADE',
    },
  });
  pgm.addConstraint(PAGES, 'tc_plan_pages_version_unique', { unique: ['office_id', 'case_id', 'version'] });

  // ── the codes ────────────────────────────────────────────────────────────
  pgm.createTable(CODES, {
    code_id: { type: 'uuid', primaryKey: true },
    token_hash: { type: 'text', notNull: true },
    office_id: { type: 'text', notNull: true },
    salt: { type: 'text', notNull: true },
    code_hash: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true },
    expires_at: { type: 'timestamptz', notNull: true },
    attempts: { type: 'integer', notNull: true, default: 0 },
    killed_at: { type: 'timestamptz' },
    used_at: { type: 'timestamptz' },
  });
  pgm.addConstraint(CODES, 'tc_plan_page_codes_token_fk', {
    foreignKeys: { columns: ['token_hash'], references: `${PAGES}(token_hash)`, onDelete: 'CASCADE' },
  });
  pgm.createIndex(CODES, ['token_hash', 'created_at'], { name: 'tc_plan_page_codes_token_idx' });

  // ── the sessions ─────────────────────────────────────────────────────────
  pgm.createTable(SESSIONS, {
    session_id: { type: 'uuid', primaryKey: true },
    page_id: { type: 'uuid', notNull: true },
    office_id: { type: 'text', notNull: true },
    salt: { type: 'text', notNull: true },
    secret_hash: { type: 'text', notNull: true },
    trusted: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamptz', notNull: true },
    expires_at: { type: 'timestamptz', notNull: true },
  });
  pgm.addConstraint(SESSIONS, 'tc_plan_page_sessions_page_fk', {
    foreignKeys: { columns: ['page_id'], references: `${PAGES}(page_id)`, onDelete: 'CASCADE' },
  });
  pgm.createIndex(SESSIONS, ['page_id'], { name: 'tc_plan_page_sessions_page_idx' });

  for (const [table, checks] of Object.entries(CHECKS)) {
    for (const [name, check] of Object.entries(checks)) pgm.addConstraint(table, name, { check });
  }

  // ── grants (see the header) ──────────────────────────────────────────────
  pgm.sql(`
    DO $$
    DECLARE r text := '${APP_ROLE}';
    BEGIN
      EXECUTE 'REVOKE ALL ON TABLE ${PAGES} FROM PUBLIC';
      EXECUTE 'REVOKE ALL ON TABLE ${CODES} FROM PUBLIC';
      EXECUTE 'REVOKE ALL ON TABLE ${SESSIONS} FROM PUBLIC';
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('GRANT SELECT, INSERT ON TABLE ${PAGES} TO %I', r);
        EXECUTE format('GRANT UPDATE (revoked_by, revoked_at, revoke_reason, first_viewed_at, last_viewed_at, view_count, locked_until) ON TABLE ${PAGES} TO %I', r);
        EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE ${CODES} TO %I', r);
        EXECUTE format('GRANT UPDATE (attempts, killed_at, used_at) ON TABLE ${CODES} TO %I', r);
        EXECUTE format('GRANT SELECT, INSERT, DELETE ON TABLE ${SESSIONS} TO %I', r);
      ELSE
        RAISE NOTICE 'plan page tables: app role % absent; grants SKIPPED', r;
      END IF;
    END $$;
  `);
};

/** down()'s guard, as its own statement so a verifier can run it verbatim. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF to_regclass('public.${PAGES}') IS NOT NULL AND EXISTS (SELECT 1 FROM ${PAGES}) THEN
        RAISE EXCEPTION '${PAGES} holds sent plan pages (the record of what a patient was shown): a rollback will not drop them.'
          USING ERRCODE = 'restrict_violation';
      END IF;
    END $$;
  `;
exports.DOWN_GUARD = DOWN_GUARD;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(DOWN_GUARD);
  pgm.dropTable(SESSIONS, { ifExists: true });
  pgm.dropTable(CODES, { ifExists: true });
  pgm.dropTable(PAGES, { ifExists: true });
};
