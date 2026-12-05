'use strict';

/**
 * CB-A — "Accept this plan" on the patient's treatment plan page, its
 * control-plane half (feature/tc-plan-accept).
 *
 * ONE CLOSED VOCABULARY GROWS BY ONE WORD. Nothing else changes.
 *
 *   office_setting.setting_key      + 'tc_plan_accept_enabled'
 *     The per-office switch (config/tcPlanAccept.js), stored exactly as the
 *     plan page's own switch is: one office_setting row per office, a JSON
 *     boolean, written only by registry.setOfficeSetting. NO ROW = OFF.
 *     office_setting_value_shape already makes every key but
 *     tc_email_identity a boolean. Equal to platform/officeSettingKeys.js
 *     (officeSettingsSeed.test.js pins the CHECK literal of the newest
 *     migration that sets it — this one — against it).
 *
 * No public_link_index change: an acceptance is posted through the plan
 * page's own link (kind 'plan_page'); no new link kind exists.
 *
 * DOWN is honest: it REFUSES while any office has the switch ON (turn it off
 * first). OFF rows (false) carry no behaviour and are deleted, then
 * 1790100000000's key CHECK is restored exactly.
 *
 * NUMBERING: the newest control migration on origin/develop at authoring time
 * (2026-12-05, 3bf463f7) was 1790100000000_tc_plan_page_control.js;
 * 1790200000000 sorts after it.
 *
 * @typedef {import('node-pg-migrate').MigrationBuilder} MigrationBuilder
 */

/** @type {Record<string, string> | undefined} */
exports.shorthands = undefined;

const SETTING_KEY = 'tc_plan_accept_enabled';

/** 1790100000000's key CHECK (the thirteen), restored by down(). Inline, like every CHECK literal. */
const CBP1_KEY_CHECK = `setting_key IN (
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

/** This migration's key CHECK: 1790100000000's thirteen, then the accept switch. */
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
      'tc_plan_page_enabled',
      'tc_plan_accept_enabled'
    )`;

/** down()'s guard, exported so a verifier can run the exact SQL. */
const DOWN_GUARD = `
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM office_setting WHERE setting_key = '${SETTING_KEY}' AND value = 'true'::jsonb) THEN
        RAISE EXCEPTION 'tc_plan_accept_control down() refused: an office has the plan accept switch ON; turn it off first';
      END IF;
    END $$;
  `;

exports.SETTING_KEY = SETTING_KEY;
exports.KEY_CHECK = KEY_CHECK;
exports.CBP1_KEY_CHECK = CBP1_KEY_CHECK;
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
  pgm.addConstraint('office_setting', 'office_setting_key_vocabulary', { check: CBP1_KEY_CHECK });
};
