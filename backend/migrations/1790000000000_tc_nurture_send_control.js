'use strict';

/**
 * EL-2d — the scheduled nurture sender, its control-plane half
 * (feature/tc-nurture-scheduled-sender).
 *
 * ONE CLOSED VOCABULARY GROWS BY ONE WORD. Nothing else changes.
 *
 *   office_setting.setting_key      + 'tc_nurture_send_enabled'
 *     The per-office switch for the scheduled sender (config/tcNurtureSend.js):
 *     approved library campaign emails send by themselves on their planned
 *     date. Stored exactly as tc_nurture_enabled is: one office_setting row
 *     per office, a JSON boolean, written only by registry.setOfficeSetting
 *     (the single writer, MT-2d). An office is ON only for a row holding the
 *     literal `true`; NO ROW = OFF. office_setting_value_shape already makes
 *     every key but tc_email_identity a boolean, so the new key needs no shape
 *     rule of its own. Equal to platform/officeSettingKeys.js
 *     (officeSettingsSeed.test.js pins the CHECK literal of THIS migration
 *     against it).
 *
 * NO PHI, no new table, no new grant: an ALTER of a CHECK on a table the app
 * role already reads (1789600000000_office_setting.js).
 *
 * DOWN is honest:
 *   - It REFUSES while any office has the switch ON (a row whose value is
 *     true): rolling the vocabulary back under a live switch would leave a row
 *     the restored CHECK cannot hold, and the readers would quietly read it as
 *     OFF — a silent change to what is being sent. Turn it off first.
 *   - OFF rows (false) carry no behaviour and are deleted, then 1789900000000's
 *     key CHECK is restored exactly.
 *
 * NUMBERING: the newest control migration on origin/develop at authoring time
 * (2026-12-01) was 1789900000000_referral_secure_page_control.js;
 * 1790000000000 sorts after it. Re-checked at push
 * (docs/reports/feature-tc-nurture-scheduled-sender.md).
 *
 * Proven against real Postgres by scripts/tc-nurture-send-verify-queries.js
 * (CI runs it after migrate).
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const SETTING_KEY = 'tc_nurture_send_enabled';

/** 1789900000000's key CHECK (the eleven), restored by down(). */
const SP1A_KEY_CHECK = `setting_key IN (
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

/** This migration's key CHECK: 1789900000000's eleven, then the scheduled sender's switch. */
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
      'tc_nurture_send_enabled'
    )`;

/** down()'s guard, exported so the verifier runs the exact SQL. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM office_setting WHERE setting_key = '${SETTING_KEY}' AND value = 'true'::jsonb) THEN
        RAISE EXCEPTION 'tc_nurture_send_control down() refused: an office has scheduled sending ON; turn it off first';
      END IF;
    END $$;
  `;

exports.SETTING_KEY = SETTING_KEY;
exports.KEY_CHECK = KEY_CHECK;
exports.SP1A_KEY_CHECK = SP1A_KEY_CHECK;
exports.DOWN_GUARD = DOWN_GUARD;

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.up = (pgm) => {
  pgm.dropConstraint('office_setting', 'office_setting_key_vocabulary');
  pgm.addConstraint('office_setting', 'office_setting_key_vocabulary', { check: KEY_CHECK });
};

/**
 * @param {MigrationBuilder} pgm
 * @returns {void}
 */
exports.down = (pgm) => {
  pgm.sql(DOWN_GUARD);
  pgm.sql(`DELETE FROM office_setting WHERE setting_key = '${SETTING_KEY}'`);
  pgm.dropConstraint('office_setting', 'office_setting_key_vocabulary');
  pgm.addConstraint('office_setting', 'office_setting_key_vocabulary', { check: SP1A_KEY_CHECK });
};
