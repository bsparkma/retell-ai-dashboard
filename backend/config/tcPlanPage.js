'use strict';

/**
 * The PATIENT TREATMENT PLAN PAGE's per-office dark-launch switch (CB-P1).
 *
 *     TC_PLAN_PAGE_ENABLED_<OFFICE>=false                  <- break-glass, OFF
 *     office_setting['tc_plan_page_enabled'][office]       <- one row per office
 *     TC_PLAN_PAGE_ENABLED_<OFFICE>=true                   <- fallback only (tenant carein)
 *     false                                                <- the floor
 *
 * ON for an office: a coordinator can send a patient a secure link to their
 * treatment plan from the Consult Builder (routes/tc/planPages.js), and the
 * link opens the server-rendered page in routes/planPageWebhooks.js, which
 * emails a one-time code to the address the link went to and, after the code,
 * shows the plan.
 *
 * OFF (the default everywhere): nothing can be sent (409 PLAN_PAGE_DISABLED),
 * and the public page answers the neutral page for every token — including a
 * link sent while it was on.
 *
 * Same factory, writer (registry.setOfficeSetting), readers, permissions and
 * precedence as tc_referral_secure_page_enabled — see config/tcOfficeSwitch.js.
 * Switched from Admin -> Office settings and the platform console.
 */

const { createOfficeSwitch } = require('./tcOfficeSwitch');

module.exports = createOfficeSwitch({
  settingKey: 'tc_plan_page_enabled',
  envPrefix: 'TC_PLAN_PAGE_ENABLED_',
  label: 'tcPlanPage',
});
