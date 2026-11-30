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
 *   No patient, no referral detail, no link in the body. The transport's
 *   system footer still follows (the office's name, address and phone, the
 *   "why you got this" line, and the one-time unsubscribe link): the email
 *   adapter refuses any email without an unsubscribe link
 *   (adapters/emailAdapter.js), and this module does not weaken that.
 *
 * THE SAME WAY OUT as every referral email: the ACS adapter under the BAA,
 * this office's OWN sender identity and reply-to (referralLetter.assertAvailable
 * — the same gates), the transport's kill switch, the consent opt-out (an
 * address that unsubscribed gets no code; the page says to call the office),
 * and its own unsubscribe link, registered in the control-plane index before
 * the email can leave (fail closed). That link's hash is stored on the code's
 * row (tc_referral_page_codes.unsubscribe_token_hash), which is where
 * messaging.recordUnsubscribeLink finds it.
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

const consent = require('./consent');
const referralLetter = require('./referralLetter');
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
 * Can a code go to this address from this office right now? 'ok', or why not.
 * Never throws.
 * @param {import('express').Request} req
 * @param {{ query: Function }} q the tenant pool
 * @param {{ tenantSlug: string|null, office: string, recipient: string }} input
 * @returns {Promise<'ok' | 'unavailable' | 'opted_out'>}
 */
async function codeMaySend(req, q, { tenantSlug, office, recipient }) {
  try {
    await referralLetter.refreshTransportSwitch();
    referralLetter.assertAvailable(tenantSlug, office);
  } catch {
    return 'unavailable';
  }
  try {
    const decision = await consent.canMessage(q, { office, channel: 'email', address: recipient });
    return decision.allowed ? 'ok' : 'opted_out';
  } catch {
    return 'unavailable';
  }
}

/**
 * Mint the code email's unsubscribe link and register it under the request's
 * tenant, before anything is stored or sent. Throws (MessagingError) when the
 * index write fails: then nothing is sent.
 * @param {import('express').Request} req
 * @param {Date} at
 * @returns {Promise<{ hash: string, url: string }>}
 */
async function mintUnsubscribe(req, at) {
  const unsubscribe = referralLetter.mintUnsubscribe();
  await referralLetter.registerLinks(req, { unsubscribe, links: [], at });
  return unsubscribe;
}

/**
 * Hand ONE code email to the adapter. Resolves only once ACS accepted it;
 * anything else throws, and nothing was sent.
 * @param {{ tenantSlug: string|null, office: string, recipient: string, code: string, unsubscribeUrl: string }} input
 */
async function sendCode({ tenantSlug, office, recipient, code, unsubscribeUrl }) {
  const composed = composeCodeEmail({ officeName: officeName(tenantSlug, office), code });
  const rendered = referralLetter.render({ tenantSlug, office, subject: composed.subject, text: composed.text, unsubscribeUrl, actions: [] });
  const message = referralLetter.messageOf({ office, attemptId: randomUUID(), toAddress: recipient, rendered, unsubscribeUrl });
  return referralLetter.transport(message, tenantSlug, office);
}

module.exports = {
  CODE_TTL_MS,
  officeName,
  composeCodeEmail,
  codeMaySend,
  mintUnsubscribe,
  sendCode,
};
