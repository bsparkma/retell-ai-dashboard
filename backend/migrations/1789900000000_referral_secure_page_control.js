'use strict';

/**
 * SP-1a — the secure referral page, its control-plane half
 * (feature/referral-secure-page).
 *
 * TWO CLOSED VOCABULARIES GROW BY ONE WORD EACH. Nothing else changes.
 *
 *   office_setting.setting_key      + 'tc_referral_secure_page_enabled'
 *     The per-office switch (config/tcReferralSecurePage.js), stored exactly as
 *     the referral patient-email switch is: one office_setting row per office,
 *     a JSON boolean, written only by registry.setOfficeSetting. No row = OFF.
 *     office_setting_value_shape already makes every key but tc_email_identity
 *     a boolean, so the new key needs no shape rule of its own.
 *     Equal to platform/officeSettingKeys.js (officeSettingsSeed.test.js pins
 *     the CHECK literal of THIS migration against it).
 *
 *   public_link_index.kind          + 'referral_page'
 *     The "View referral securely" link in the switch-ON email. Like a
 *     referral_link it must expire (60 days + the index's grace); the expiry
 *     CHECK says so for the new kind too. Its hash is registered at mint, before
 *     the email can leave (fail closed), and the public page refuses a hash the
 *     index does not know — there is no legacy fallback for this kind.
 *
 * NO PHI is added: the index still holds a hash, a tenant id, a kind and two
 * timestamps.
 *
 * public_link_index stays APPEND-ONLY: its trigger is untouched, and this
 * migration only swaps two CHECK constraints (ALTER TABLE, which the row
 * trigger does not see).
 *
 * DOWN is honest:
 *   - It REFUSES while any 'referral_page' row is in public_link_index. Those
 *     rows cannot be deleted (append-only), and the old kind CHECK cannot hold
 *     them; a link that was emailed is not quietly forgotten.
 *   - It REFUSES while any office has the switch ON (a row whose value is
 *     true): rolling back would silently start emailing letters and files to
 *     specialists again. Turn the switch off first. OFF rows (false) carry no
 *     behaviour and are deleted, then the key CHECK is restored.
 *
 * NUMBERING: the newest control migration on origin/develop at authoring time
 * was 1789800000000_public_link_index.js; 1789900000000 sorts after it.
 * Re-checked at push (docs/reports/feature-referral-secure-page.md).
 *
 * Proven against real Postgres by scripts/referral-secure-page-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const SETTING_KEY = 'tc_referral_secure_page_enabled';

/** 1789600000000's key CHECK, restored by down(). */
const MT2A_KEY_CHECK = `setting_key IN (
      'tc_checkout_enabled',
      'tc_od_sync_enabled',
      'tc_auto_checkout_enabled',
      'tc_referrals_enabled',
      'tc_referral_email_enabled',
      'tc_referral_patient_email_enabled',
      'hyg_od_enabled',
      'tc_nurture_enabled',
      'tc_opportunities_sync',
      'tc_email_identity'
    )`;

/** This migration's key CHECK: 1789600000000's ten, then the secure page switch. */
const KEY_CHECK = `setting_key IN (
      'tc_checkout_enabled',
      'tc_od_sync_enabled',
      'tc_auto_checkout_enabled',
      'tc_referrals_enabled',
      'tc_referral_email_enabled',
      'tc_referral_patient_email_enabled',
      'hyg_od_enabled',
      'tc_nurture_enabled',
      'tc_opportunities_sync',
      'tc_email_identity',
      'tc_referral_secure_page_enabled'
    )`;

/** 1789800000000's kind and expiry CHECKs, restored by down(). */
const MT3_KIND_CHECK = "kind IN ('referral_link', 'unsubscribe')";
const MT3_EXPIRY_CHECK =
  "(kind = 'referral_link' AND expires_at IS NOT NULL) OR (kind = 'unsubscribe' AND expires_at IS NULL)";

const KIND_CHECK = "kind IN ('referral_link', 'unsubscribe', 'referral_page')";
const EXPIRY_CHECK =
  "(kind IN ('referral_link', 'referral_page') AND expires_at IS NOT NULL) OR (kind = 'unsubscribe' AND expires_at IS NULL)";

exports.SETTING_KEY = SETTING_KEY;
exports.KEY_CHECK = KEY_CHECK;
exports.MT2A_KEY_CHECK = MT2A_KEY_CHECK;
exports.KIND_CHECK = KIND_CHECK;
exports.EXPIRY_CHECK = EXPIRY_CHECK;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.dropConstraint('office_setting', 'office_setting_key_vocabulary');
  pgm.addConstraint('office_setting', 'office_setting_key_vocabulary', { check: KEY_CHECK });

  pgm.dropConstraint('public_link_index', 'public_link_index_kind_check');
  pgm.addConstraint('public_link_index', 'public_link_index_kind_check', { check: KIND_CHECK });
  pgm.dropConstraint('public_link_index', 'public_link_index_expiry_check');
  pgm.addConstraint('public_link_index', 'public_link_index_expiry_check', { check: EXPIRY_CHECK });
};

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM public_link_index WHERE kind = 'referral_page') THEN
        RAISE EXCEPTION 'referral_secure_page_control down() refused: secure page links were issued (public_link_index is append-only)';
      END IF;
      IF EXISTS (SELECT 1 FROM office_setting WHERE setting_key = '${SETTING_KEY}' AND value = 'true'::jsonb) THEN
        RAISE EXCEPTION 'referral_secure_page_control down() refused: an office has the secure page switch ON; turn it off first';
      END IF;
    END $$;
  `);
  pgm.sql(`DELETE FROM office_setting WHERE setting_key = '${SETTING_KEY}'`);
  pgm.dropConstraint('office_setting', 'office_setting_key_vocabulary');
  pgm.addConstraint('office_setting', 'office_setting_key_vocabulary', { check: MT2A_KEY_CHECK });

  pgm.dropConstraint('public_link_index', 'public_link_index_expiry_check');
  pgm.addConstraint('public_link_index', 'public_link_index_expiry_check', { check: MT3_EXPIRY_CHECK });
  pgm.dropConstraint('public_link_index', 'public_link_index_kind_check');
  pgm.addConstraint('public_link_index', 'public_link_index_kind_check', { check: MT3_KIND_CHECK });
};
