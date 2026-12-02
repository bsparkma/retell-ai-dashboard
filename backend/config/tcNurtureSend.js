'use strict';

/**
 * The scheduled nurture sender's switch and fixed limits (EL-2d).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE RULING IT IMPLEMENTS (Beau, 2026-11-25)
 * ═════════════════════════════════════════════════════════════════════════════
 * "Nothing sends that a human has not approved word for word. An approved
 *  campaign email sends on its scheduled date unless a stop condition fires."
 *
 * This is the FIRST code in the app that sends a patient email without a
 * click at send time. It ships OFF, and switched off it changes nothing.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SHIPS DARK — THE SWITCH
 * ═════════════════════════════════════════════════════════════════════════════
 *   TC_NURTURE_SEND_ENABLED=false               break-glass. Forces EVERY
 *                                               office OFF, whatever is stored.
 *                                               It can only ever turn sending off.
 *     ↓ (anything else)
 *   office_setting(tenant, office, 'tc_nurture_send_enabled')
 *                                               ON only when the office's row
 *                                               holds the literal `true`. NO ROW
 *                                               = OFF. A non-boolean is OFF. An
 *                                               unreadable control plane is OFF.
 *                                               Written only by
 *                                               registry.setOfficeSetting (the
 *                                               single writer), by the runbook —
 *                                               exactly as tc_nurture_enabled is.
 *
 * There is deliberately NO env var that turns it ON. And it is only ONE of
 * three: the sender runs for an office only when ALL of these are on —
 *   tc_nurture_send_enabled   (this file)
 *   tc_nurture_enabled        (config/tcNurture.js)
 *   the email channel         (services/messaging/adapters isChannelEnabled)
 * Any one off: nothing is sent and nothing is skipped. Approved rows wait.
 *
 * THE LIMITS ARE CONSTANTS, not configuration. A per-run and a per-day ceiling
 * per office, and the every-15-minutes cadence. A knob would be the first
 * thing pointed somewhere convenient; changing one is a reviewed code change.
 */

const contract = require('../tc/contract.gen.cjs');
const officeSettings = require('../platform/officeSettings');

/** The office_setting key. */
const SETTING_KEY = 'tc_nurture_send_enabled';
/** Break-glass env var. Only `false` means anything. */
const KILL_ENV_KEY = 'TC_NURTURE_SEND_ENABLED';

/** Every 15 minutes, on the quarter hour, in the office zone. Fixed. */
const CRON_SCHEDULE = '*/15 * * * *';

/** At most this many sends per office in one run. */
const PER_RUN_MAX = 25;
/** At most this many automatic sends per office in one local day. */
const PER_DAY_MAX = 200;

/** The actor every automatic send is recorded under (contract.NURTURE_SENDER_ACTOR). */
const SENDER_ACTOR = contract.NURTURE_SENDER_ACTOR;

/** Minutes after which a 'sending' row is "needs review". */
const NEEDS_REVIEW_AFTER_MS = contract.NURTURE_NEEDS_REVIEW_AFTER_MINUTES * 60 * 1000;

/** Is the break-glass pulled? Only the literal 'false' (case/space-insensitive). */
function isKilled() {
  return String(process.env[KILL_ENV_KEY] ?? '').trim().toLowerCase() === 'false';
}

/**
 * The offices of ONE TENANT with scheduled sending switched ON, read fresh
 * from office_setting. Never throws: an unreadable control plane is "nothing
 * is on". The tenant is the one TC tenant a scheduler resolved from
 * registry.listTenants(), or the session tenant on a request path — never
 * client input.
 * @param {Parameters<typeof officeSettings.switchedOnFromDb>[2]} registry
 * @param {string|null} tenantSlug
 * @returns {Promise<{ offices: string[], reason: string|null }>}
 */
async function switchedOnOffices(registry, tenantSlug) {
  if (isKilled()) return { offices: [], reason: 'KILLED_BY_ENV' };
  return officeSettings.switchedOnFromDb(tenantSlug, SETTING_KEY, registry);
}

module.exports = {
  SETTING_KEY,
  KILL_ENV_KEY,
  CRON_SCHEDULE,
  PER_RUN_MAX,
  PER_DAY_MAX,
  SENDER_ACTOR,
  NEEDS_REVIEW_AFTER_MS,
  isKilled,
  switchedOnOffices,
};
