'use strict';

/**
 * (SA-1) The secure referral page as the FIRST subject of the shared secure
 * access engine (services/secureAccess/). Everything here is what makes the
 * subject a REFERRAL; everything subject-agnostic lives in the engine.
 *
 *   - Its tokens / codes / sessions are the SP-1a tables, through
 *     routes/tc/referralPageStore.js (unchanged SQL).
 *   - Its token resolves to a referral of the token row's office
 *     (referralStore.findReferral), and only while that office's
 *     tc_referral_secure_page_enabled switch is ON.
 *   - A session opens any live token of the same office and address.
 *   - Its audit rows name the referral and the token row's office.
 *   - Its cookie, CSRF label, link kind, actor, log tag and limits are the
 *     values SP-1a shipped — byte for byte (pinned by the SP-1 suites and
 *     tcReferralSecurePageCharacterization.test.js).
 *
 * No Open Dental call, no email, no page here.
 */

const { createSecureAccess } = require('../services/secureAccess');
const tcReferralSecurePage = require('../config/tcReferralSecurePage');
const { sessionTenantSlug } = require('../platform/sessionTenant');
const referralPageCode = require('../services/messaging/referralPageCode');
const { withTenantTx } = require('./tc/tx');
const store = require('./tc/referralStore');
const pageStore = require('./tc/referralPageStore');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Who a hit is attributed to before a code is verified. Not a person. */
const ANON_ACTOR = 'system:referral-page';
const LOG = '[referral-page]';
const COOKIE_NAME = '__Secure-carein-referral-page';
const COOKIE_PATH = '/api/webhooks/referral-page';
const CSRF_LABEL = 'carein-referral-page-csrf';

const POLICY = Object.freeze({
  codeTtlMs: referralPageCode.CODE_TTL_MS,
  codeResendMs: MIN,
  codesPerHour: 5,
  /** The store's own declared bound (referralPageStore.wrongTriesMax, its claimTry SQL); the engine refuses a mismatch. */
  wrongTriesMax: pageStore.wrongTriesMax,
  killsToLock: 3,
  killWindowMs: DAY,
  /** Three codes killed within killWindowMs lock the token for this long (PM ruling: 24 hours). */
  lockMs: 24 * HOUR,
  sessionTtlMs: 2 * HOUR,
  sessionTtlTrustedMs: 30 * DAY,
});

const referralPageAdapter = Object.freeze({
  linkKind: 'referral_page',
  anonActor: ANON_ACTOR,
  logTag: LOG,
  cookie: Object.freeze({ name: COOKIE_NAME, path: COOKIE_PATH }),
  csrfLabel: CSRF_LABEL,
  policy: POLICY,
  store: pageStore,
  loadSubject: (pool, row) => store.findReferral(pool, row.office_id, String(row.referral_id)),
  isEnabled: (req, row) => tcReferralSecurePage.isEnabled(sessionTenantSlug(req), row.office_id),
  sessionOpensToken: pageStore.sessionOpensToken,
  // (Fix round 3) unsubscribeHash NULL: the code email is transactional and carries no link.
  codeFields: (live) => ({ office: live.row.office_id, recipient: String(live.row.recipient_address), unsubscribeHash: null }),
  sessionFields: (live) => ({ office: live.row.office_id, recipient: String(live.row.recipient_address) }),
  auditTarget: (row) => ({ resourceId: String(row.referral_id), office: row.office_id }),
  withTx: withTenantTx,
  liveLocal: 'referralPageLive',
});

const access = createSecureAccess(referralPageAdapter);

module.exports = {
  access,
  referralPageAdapter,
  ANON_ACTOR,
  LOG,
  COOKIE_NAME,
  COOKIE_PATH,
  CSRF_LABEL,
  POLICY,
};
