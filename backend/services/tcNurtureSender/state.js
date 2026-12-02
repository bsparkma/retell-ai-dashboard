'use strict';

/**
 * IS SCHEDULED SENDING RUNNING FOR THIS OFFICE? (EL-2d) — the ONE answer, read
 * by the sender before it touches an office and by the Nurture screens to say
 * so in words. Two readers of the same function cannot disagree.
 *
 * ON only when ALL of these hold, checked in this order (the first that fails
 * is the reason):
 *   1. killed               TC_NURTURE_SEND_ENABLED is not 'false'
 *   2. switched_off         office_setting tc_nurture_send_enabled is literal true
 *   3. nurture_off          office_setting tc_nurture_enabled is literal true
 *   4. email_off            the email channel is connected for this office
 *                           (services/messaging/adapters: kill switch, account,
 *                           this office's sender)
 *   5. identity_incomplete  the office's name AND phone are set — the same rule
 *                           Start applies to a library campaign (its emails
 *                           sign with both)
 * Any failure to READ one of them is `unknown`: off. Nothing here writes, sends
 * or reads Open Dental.
 */

const sendCfg = require('../../config/tcNurtureSend');
const nurtureCfg = require('../../config/tcNurture');
const tcEmail = require('../../config/tcEmail');
const emailIdentity = require('../../config/emailIdentity');
const adapters = require('../messaging/adapters');

/**
 * @typedef {{ on: true, reason: null } |
 *           { on: false, reason: 'killed'|'switched_off'|'nurture_off'|'email_off'|'identity_incomplete'|'unknown' }} SendState
 */

/**
 * @param {Parameters<typeof sendCfg.switchedOnOffices>[0]} registry
 * @param {string|null} tenantSlug the scheduler's resolved tenant, or the session tenant
 * @param {string} office
 * @returns {Promise<SendState>}
 */
async function officeSendState(registry, tenantSlug, office) {
  try {
    if (sendCfg.isKilled()) return { on: false, reason: 'killed' };
    const send = await sendCfg.switchedOnOffices(registry, tenantSlug);
    if (send.reason && send.reason.startsWith('CONTROL_PLANE_UNREADABLE')) return { on: false, reason: 'unknown' };
    if (!send.offices.includes(office)) return { on: false, reason: 'switched_off' };
    const nurture = await nurtureCfg.switchedOnOffices(registry, tenantSlug);
    if (nurture.reason && nurture.reason.startsWith('CONTROL_PLANE_UNREADABLE')) return { on: false, reason: 'unknown' };
    if (!nurture.offices.includes(office)) return { on: false, reason: 'nurture_off' };
    // The email kill switch is re-read from the control DB (the adapter does
    // the same again at send time); a failed read leaves the cached value.
    try {
      await tcEmail.refreshFromDb();
    } catch {
      // cached value stands
    }
    if (!adapters.isChannelEnabled('email', office)) return { on: false, reason: 'email_off' };
    try {
      if (tenantSlug) await emailIdentity.refreshFromDb(tenantSlug);
    } catch {
      // the cached identity stands; an unset phone below still answers off
    }
    const merge = nurtureCfg.officeMergeValues(tenantSlug ?? '', office);
    if (!merge.officeName || merge.officeName === 'Unmapped' || !merge.phoneConfigured) {
      return { on: false, reason: 'identity_incomplete' };
    }
    return { on: true, reason: null };
  } catch {
    return { on: false, reason: 'unknown' };
  }
}

module.exports = { officeSendState };
