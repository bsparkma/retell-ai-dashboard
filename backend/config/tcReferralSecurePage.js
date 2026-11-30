'use strict';

/**
 * The SECURE REFERRAL PAGE's per-office dark-launch switch (SP-1a).
 *
 *     TC_REFERRAL_SECURE_PAGE_ENABLED_<OFFICE>=false                  <- break-glass, OFF
 *     office_setting['tc_referral_secure_page_enabled'][office]       <- one row per office
 *     TC_REFERRAL_SECURE_PAGE_ENABLED_<OFFICE>=true                   <- fallback only
 *     false                                                           <- the floor
 *
 * ON for an office: the specialist's referral email carries NO letter, NO
 * clinical detail and NO attachments — only a "View referral securely" link
 * (routes/tc/referralSend.js). The link opens the server-rendered page in
 * routes/referralPageWebhooks.js, which emails a one-time code to the address
 * the referral went to and, after the code, shows the letter and the files.
 *
 * OFF (the default everywhere): the referral email is exactly today's, byte for
 * byte, and the public page answers the neutral page for every token.
 *
 * Same factory, writer (registry.setOfficeSetting), readers, permissions and
 * precedence as tc_referral_patient_email_enabled — see config/tcOfficeSwitch.js.
 * Switched from Admin -> Office settings and the platform console, beside the
 * other referral switches.
 */

const { createOfficeSwitch } = require('./tcOfficeSwitch');

module.exports = createOfficeSwitch({
  settingKey: 'tc_referral_secure_page_enabled',
  envPrefix: 'TC_REFERRAL_SECURE_PAGE_ENABLED_',
  label: 'tcReferralSecurePage',
});
