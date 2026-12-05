'use strict';

/**
 * (CB-P1) The patient plan page's LINK email — the one email a coordinator's
 * "Send to patient" sends (routes/tc/planPages.js decides; this file only
 * composes and transports).
 *
 * WHAT IT SAYS, AND NOTHING ELSE
 *   subject  Your treatment plan from {office}
 *   body     a short note that the plan is on a secure page, one button
 *            "View your plan securely", and the date the estimate is valid
 *            until. No name, no procedure, no amount, no clinical word.
 *   footer   the PATIENT footer and its one-time unsubscribe link.
 *
 * THE SAME WAY OUT as every patient email outside the messaging thread (the
 * referral's patient notice, R5b): the ACS adapter under the BAA through
 * referralLetter.transport, this office's own sender and reply-to
 * (referralLetter.assertAvailable), the transport's kill switch, the consent
 * gate's opt-out (an opted-out address is REFUSED — the coordinator sees why),
 * a working one-time unsubscribe link whose hash is stored on the page row
 * (services/messaging index.js resolves it there), and every link registered
 * in the control-plane public_link_index BEFORE the email can leave (fail
 * closed: a link that could not resolve to its tenant is never sent).
 *
 * THE LINK: 32 crypto-random bytes, base64url, in the URL only; SHA-256 is the
 * only thing stored (tc_plan_pages.token_hash). Nothing about the patient, the
 * case or the office is in the URL.
 *
 * Nothing here schedules, retries or sends on its own: one email per call.
 *
 * PHI: the address travels only in the request. No log line carries it, the
 * token or the URL.
 */

const crypto = require('node:crypto');

const referralLetter = require('./referralLetter');
const emailContent = require('./emailContent');
const { MessagingError } = require('./errors');
const { normalizeEmail } = require('./address');
const acsConfig = require('../../config/acsEmail');
const odOffices = require('../../config/odOffices');
const publicLinkIndex = require('../../platform/publicLinkIndex');
const contract = require('../../tc/contract.gen.cjs');

/** The public path the link opens (routes/planPageWebhooks.js). */
const PAGE_PATH = `${contract.PLAN_PAGE_PUBLIC_PATH}/p`;

/**
 * How much longer the index keeps a plan link resolving than the page row's
 * own expiry: the row stays the authority on whether the link is live; the
 * index only has to outlast it.
 */
const INDEX_GRACE_MS = 24 * 60 * 60 * 1000;

/** The button's words. */
const BUTTON_LABEL = 'View your plan securely';

/**
 * Why the link email cannot go from this office right now, or null. Re-reads
 * the transport's kill switch first. Never throws.
 * @param {string|null} tenantSlug
 * @param {string} office
 * @returns {Promise<string|null>}
 */
async function unavailableReason(tenantSlug, office) {
  await referralLetter.refreshTransportSwitch();
  try {
    return referralLetter.unavailableReason(tenantSlug, office);
  } catch {
    return 'not_configured';
  }
}

/**
 * The address, normalized, or null when it is not one usable address.
 * @param {unknown} raw
 */
function recipientOf(raw) {
  const v = normalizeEmail(raw);
  return v && acsConfig.isEmailAddress(v) ? v : null;
}

/**
 * Consent rule 1 for the patient's address: may the link go? (Email never
 * reads Open Dental; the SMS-only rules do not apply.)
 * @param {{ query: Function }} q
 * @param {{ office: string, address: string }} input
 * @returns {Promise<boolean>}
 */
function patientMayEmail(q, { office, address }) {
  return referralLetter.patientMayEmail(q, { office, address });
}

/** SHA-256 hex of a link token — how a link is looked up. @param {string} token */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

/**
 * A fresh page link: its hash (the only thing stored) and the URL (in the
 * email only).
 * @returns {{ hash: string, url: string }}
 */
function mintPageLink() {
  const base = acsConfig.publicBaseUrl();
  if (!base) {
    throw new MessagingError('FEATURE_DISABLED', 'Email sending is not connected yet. Nothing was sent.', {
      feature: 'tc_plan_page_email',
      reason: 'not_configured',
    });
  }
  const token = crypto.randomBytes(32).toString('base64url');
  return { hash: hashToken(token), url: `${base}${PAGE_PATH}?t=${encodeURIComponent(token)}` };
}

/** A fresh one-time unsubscribe link (same scheme as every patient email). */
function mintUnsubscribe() {
  return referralLetter.mintUnsubscribe();
}

/**
 * Register the email's two links under the request's tenant, BEFORE the email
 * leaves: the page link (kind 'plan_page', expiring a day after the page) and
 * the unsubscribe link. Throws SEND_FAILED when the index write fails.
 * @param {import('express').Request} req
 * @param {{ page: { hash: string }, unsubscribe: { hash: string }, expiresAt: string }} args
 */
async function registerLinks(req, { page, unsubscribe, expiresAt }) {
  const indexExpiresAt = new Date(Date.parse(expiresAt) + INDEX_GRACE_MS).toISOString();
  try {
    await publicLinkIndex.register(req, [
      { hash: page.hash, kind: 'plan_page', expiresAt: indexExpiresAt },
      { hash: unsubscribe.hash, kind: 'unsubscribe', expiresAt: null },
    ]);
  } catch {
    throw new MessagingError('SEND_FAILED', "The email's links could not be registered, so nothing was sent.");
  }
}

/**
 * The link email's words. Pure.
 * @param {{ officeName: string, validUntil: string }} input
 * @returns {{ subject: string, text: string, after: string }}
 */
function composeLinkEmail({ officeName, validUntil }) {
  const name = String(officeName).replace(/\s+/g, ' ').trim();
  return {
    subject: `Your treatment plan from ${name}`,
    text: [
      'Here is the treatment plan we talked about.',
      'To keep it private, it is on a secure page. When you open it, we will email you a one-time code.',
    ].join('\n\n'),
    after: `This estimate is valid until ${validUntil}. Questions? Reply to this email or call us.`,
  };
}

/**
 * Hand ONE link email to the adapter. Resolves only once ACS accepted it;
 * anything else throws, and nothing was sent.
 * @param {{ tenantSlug: string|null, office: string, recipient: string, url: string, unsubscribeUrl: string, expiresAt: string }} input
 */
async function sendLink({ tenantSlug, office, recipient, url, unsubscribeUrl, expiresAt }) {
  const name = acsConfig.practiceNameFor(tenantSlug, office) || odOffices.describeOffice(office).officeName;
  const words = composeLinkEmail({ officeName: name, validUntil: contract.planPageDate(expiresAt) });
  const rendered = emailContent.renderPlanPageLink({
    tenantSlug,
    office,
    subject: words.subject,
    text: words.text,
    after: words.after,
    unsubscribeUrl,
    actions: [{ label: BUTTON_LABEL, href: url }],
  });
  const message = referralLetter.messageOf({
    office,
    attemptId: crypto.randomUUID(),
    toAddress: recipient,
    rendered,
    unsubscribeUrl,
  });
  return referralLetter.transport(message, tenantSlug, office);
}

module.exports = {
  PAGE_PATH,
  INDEX_GRACE_MS,
  BUTTON_LABEL,
  unavailableReason,
  recipientOf,
  patientMayEmail,
  hashToken,
  mintPageLink,
  mintUnsubscribe,
  registerLinks,
  composeLinkEmail,
  sendLink,
};
