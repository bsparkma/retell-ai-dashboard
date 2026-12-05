'use strict';

/**
 * CB-P1 — the patient's treatment plan page, its control-plane half
 * (feature/tc-plan-page).
 *
 * TWO CLOSED VOCABULARIES GROW BY ONE WORD EACH. Nothing else changes.
 *
 *   office_setting.setting_key      + 'tc_plan_page_enabled'
 *     The per-office switch (config/tcPlanPage.js), stored exactly as the
 *     secure referral page's switch is: one office_setting row per office, a
 *     JSON boolean, written only by registry.setOfficeSetting. NO ROW = OFF.
 *     office_setting_value_shape already makes every key but
 *     tc_email_identity a boolean, so the new key needs no shape rule of its
 *     own. Equal to platform/officeSettingKeys.js (officeSettingsSeed.test.js
 *     pins the CHECK literal of the newest migration that sets it — this one —
 *     against it).
 *
 *   public_link_index.kind          + 'plan_page'
 *     The "View your plan securely" link a coordinator emails a patient. Like
 *     a referral_page link it must expire (the quote's 7–90 days + the index's
 *     grace); the expiry CHECK says so for the new kind too. Its hash is
 *     registered at mint, before the email can leave (fail closed), and the
 *     public page refuses a hash the index does not know — there is no legacy
 *     fallback for this kind.
 *
 * NO PHI is added: the index still holds a hash, a tenant id, a kind and two
 * timestamps.
 *
 * public_link_index stays APPEND-ONLY: its trigger is untouched, and this
 * migration only swaps CHECK constraints (ALTER TABLE, which the row trigger
 * does not see).
 *
 * DOWN is honest:
 *   - It REFUSES while any 'plan_page' row is in public_link_index. Those rows
 *     cannot be deleted (append-only), and the old kind CHECK cannot hold
 *     them; a link that was emailed to a patient is not quietly forgotten.
 *   - It REFUSES while any office has the switch ON (a row whose value is
 *     true). Turn it off first. OFF rows (false) carry no behaviour and are
 *     deleted, then 1790000000000's key CHECK and 1789900000000's kind and
 *     expiry CHECKs are restored exactly.
 *
 * NUMBERING: the newest control migration on origin/develop at authoring time
 * (2026-12-05, e6b579a) was 1790000000000_tc_nurture_send_control.js;
 * 1790100000000 sorts after it.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const SETTING_KEY = 'tc_plan_page_enabled';
const LINK_KIND = 'plan_page';

/** 1790000000000's key CHECK (the twelve), restored by down(). */
const EL2D_KEY_CHECK = `setting_key IN (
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
      'tc_referral_secure_page_enabled',
      'tc_nurture_send_enabled'
    )`;

/** This migration's key CHECK: 1790000000000's twelve, then the plan page switch. */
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
      'tc_referral_secure_page_enabled',
      'tc_nurture_send_enabled',
      'tc_plan_page_enabled'
    )`;

/** 1789900000000's kind and expiry CHECKs, restored by down(). */
const SP1A_KIND_CHECK = "kind IN ('referral_link', 'unsubscribe', 'referral_page')";
const SP1A_EXPIRY_CHECK =
  "(kind IN ('referral_link', 'referral_page') AND expires_at IS NOT NULL) OR (kind = 'unsubscribe' AND expires_at IS NULL)";

const KIND_CHECK = "kind IN ('referral_link', 'unsubscribe', 'referral_page', 'plan_page')";
const EXPIRY_CHECK =
  "(kind IN ('referral_link', 'referral_page', 'plan_page') AND expires_at IS NOT NULL) OR (kind = 'unsubscribe' AND expires_at IS NULL)";

/** down()'s guard, exported so a verifier can run the exact SQL. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM public_link_index WHERE kind = '${LINK_KIND}') THEN
        RAISE EXCEPTION 'tc_plan_page_control down() refused: plan page links were issued (public_link_index is append-only)';
      END IF;
      IF EXISTS (SELECT 1 FROM office_setting WHERE setting_key = '${SETTING_KEY}' AND value = 'true'::jsonb) THEN
        RAISE EXCEPTION 'tc_plan_page_control down() refused: an office has the plan page switch ON; turn it off first';
      END IF;
    END $$;
  `;

exports.SETTING_KEY = SETTING_KEY;
exports.LINK_KIND = LINK_KIND;
exports.KEY_CHECK = KEY_CHECK;
exports.EL2D_KEY_CHECK = EL2D_KEY_CHECK;
exports.KIND_CHECK = KIND_CHECK;
exports.EXPIRY_CHECK = EXPIRY_CHECK;
exports.SP1A_KIND_CHECK = SP1A_KIND_CHECK;
exports.SP1A_EXPIRY_CHECK = SP1A_EXPIRY_CHECK;
exports.DOWN_GUARD = DOWN_GUARD;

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
  pgm.sql(DOWN_GUARD);
  pgm.sql(`DELETE FROM office_setting WHERE setting_key = '${SETTING_KEY}'`);
  pgm.dropConstraint('office_setting', 'office_setting_key_vocabulary');
  pgm.addConstraint('office_setting', 'office_setting_key_vocabulary', { check: EL2D_KEY_CHECK });

  pgm.dropConstraint('public_link_index', 'public_link_index_expiry_check');
  pgm.addConstraint('public_link_index', 'public_link_index_expiry_check', { check: SP1A_EXPIRY_CHECK });
  pgm.dropConstraint('public_link_index', 'public_link_index_kind_check');
  pgm.addConstraint('public_link_index', 'public_link_index_kind_check', { check: SP1A_KIND_CHECK });
};
