'use strict';

/**
 * (SP-1a) The secure referral page's ONE-TIME CODE email — the second email
 * path this slice adds, and deliberately NOT routes/tc/referralSend.js (that
 * stays the only sender of the referral itself).
 *
 * WHAT IT SAYS, AND NOTHING ELSE
 *   subject  Your secure code from {office}
 *   body     Your code is 123456.
 *            It expires in 10 minutes.
 *   No patient, no referral detail, no link of any kind. The footer keeps the
 *   office's name, postal address and phone, and says: "You are receiving
 *   this because a code was requested to open a referral from {office}. If
 *   that was not you, you can ignore this email."
 *
 * (Fix round 3) A TRANSACTIONAL EMAIL. The recipient has just asked for this
 * code on the page, so — by PM ruling — it carries NO unsubscribe link and NO
 * List-Unsubscribe headers, mints no unsubscribe token, registers nothing in
 * the control-plane public_link_index, stores unsubscribe_token_hash NULL, and
 * is sent whatever the address's unsubscribe state. (Before this, a specialist
 * who clicked the code email's unsubscribe link was refused every later code
 * and locked out of the page.) It opts in with the adapter's named constant
 * adapters/emailAdapter.js TRANSACTIONAL_REFERRAL_PAGE_CODE; this is the ONLY
 * module allowed to name it (pinned by emailAdapterTransactional.test.js).
 * Every other email keeps its unsubscribe link and its opt-out gate.
 * Code emails sent BEFORE this fix carry a link whose hash is on their code
 * row; messaging's referralPageCodeEmailByToken still resolves those.
 *
 * THE SAME WAY OUT as every referral email otherwise: the ACS adapter under
 * the BAA, this office's OWN sender identity and reply-to
 * (referralLetter.assertAvailable — the same gates) and the transport's kill
 * switch.
 *
 * TO WHOM: only the address on the page token's row — the caller passes it
 * from that row; nothing in a request names it.
 *
 * Nothing here schedules, retries or sends on its own: one code per call, and
 * the caller (routes/referralPageWebhooks.js) applies the rate limits first.
 *
 * PHI: none is composed here. No log line carries the code, the address or a
 * token.
 */

const { randomUUID } = require('node:crypto');

const referralLetter = require('./referralLetter');
const emailContent = require('./emailContent');
const { TRANSACTIONAL_REFERRAL_PAGE_CODE } = require('./adapters/emailAdapter');
const acsConfig = require('../../config/acsEmail');
const odOffices = require('../../config/odOffices');

/** How long a code may be entered. */
const CODE_TTL_MS = 10 * 60 * 1000;

/** The office's display name, as the referral email names it. @param {string|null} tenantSlug @param {string} office */
function officeName(tenantSlug, office) {
  return acsConfig.practiceNameFor(tenantSlug, office) || odOffices.describeOffice(office).officeName;
}

/**
 * The code email's words. Pure.
 * @param {{ officeName: string, code: string }} input
 * @returns {{ subject: string, text: string }}
 */
function composeCodeEmail({ officeName: name, code }) {
  return {
    subject: `Your secure code from ${String(name).replace(/\s+/g, ' ').trim()}`,
    text: [`Your code is ${code}.`, 'It expires in 10 minutes.'].join('\n\n'),
  };
}

/**
 * Can a code go from this office right now? 'ok', or 'unavailable'. Never
 * throws. (Fix round 3) The address's unsubscribe state is NOT consulted: the
 * code is transactional, so an address that unsubscribed from referral email
 * still gets the code it asked for.
 * @param {{ tenantSlug: string|null, office: string }} input
 * @returns {Promise<'ok' | 'unavailable'>}
 */
async function codeMaySend({ tenantSlug, office }) {
  try {
    await referralLetter.refreshTransportSwitch();
    referralLetter.assertAvailable(tenantSlug, office);
    return 'ok';
  } catch {
    return 'unavailable';
  }
}

/**
 * The AdapterMessage for one code email: transactional, so no unsubscribe
 * link (and the adapter adds no List-Unsubscribe headers).
 * @param {{ tenantSlug: string|null, office: string, recipient: string, code: string, attemptId?: string }} input
 */
function codeMessage({ tenantSlug, office, recipient, code, attemptId = randomUUID() }) {
  const composed = composeCodeEmail({ officeName: officeName(tenantSlug, office), code });
  const rendered = emailContent.renderReferralPageCode({ tenantSlug, office, subject: composed.subject, text: composed.text });
  return {
    messageId: attemptId,
    officeId: office,
    caseId: null,
    channel: 'email',
    toAddress: recipient,
    body: rendered.text,
    subject: rendered.subject,
    templateId: null,
    html: rendered.html,
    unsubscribeUrl: null,
    transactional: TRANSACTIONAL_REFERRAL_PAGE_CODE,
  };
}

/**
 * Hand ONE code email to the adapter. Resolves only once ACS accepted it;
 * anything else throws, and nothing was sent.
 * @param {{ tenantSlug: string|null, office: string, recipient: string, code: string }} input
 */
async function sendCode({ tenantSlug, office, recipient, code }) {
  const message = codeMessage({ tenantSlug, office, recipient, code });
  return referralLetter.transport(message, tenantSlug, office);
}

module.exports = {
  CODE_TTL_MS,
  officeName,
  composeCodeEmail,
  codeMaySend,
  codeMessage,
  sendCode,
};
