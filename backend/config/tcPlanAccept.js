'use strict';

/**
 * "ACCEPT THIS PLAN" on the patient's treatment plan page — its per-office
 * dark-launch switch (CB-A).
 *
 *     TC_PLAN_ACCEPT_ENABLED_<OFFICE>=false                <- break-glass, OFF
 *     office_setting['tc_plan_accept_enabled'][office]     <- one row per office
 *     TC_PLAN_ACCEPT_ENABLED_<OFFICE>=true                 <- fallback only (tenant carein)
 *     false                                                <- the floor
 *
 * ON for an office, AND its plan page switch on (config/tcPlanPage.js), AND
 * approved financial-consent wording on file (tc_plan_accept_consent): a
 * patient on a live plan page with a verified session may accept the plan
 * (routes/planPageWebhooks.js POST /p/accept).
 *
 * OFF (the default everywhere): the page is exactly the CB-P1 page — no accept
 * section, and a posted accept is refused.
 *
 * Same factory, writer, readers, permissions and precedence as
 * tc_plan_page_enabled — see config/tcOfficeSwitch.js. Switched from Admin ->
 * Office settings and the platform console.
 */

const { createOfficeSwitch } = require('./tcOfficeSwitch');

module.exports = createOfficeSwitch({
  settingKey: 'tc_plan_accept_enabled',
  envPrefix: 'TC_PLAN_ACCEPT_ENABLED_',
  label: 'tcPlanAccept',
});
