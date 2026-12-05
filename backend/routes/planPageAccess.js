'use strict';

/**
 * (CB-P1) The patient's treatment plan page as the SECOND subject of the
 * shared secure-access engine (services/secureAccess/). Everything here is
 * what makes the subject a PLAN PAGE; every mechanic (token resolve, the code,
 * the session, the cookie, CSRF, headers, limiters) is the engine's — the same
 * code the secure referral page runs, not a copy.
 *
 *   - Its tokens are its sent versions (tc_plan_pages.token_hash); its codes
 *     and sessions are its own tables (tenant migration 1797000000000), through
 *     routes/tc/planPageStore.js.
 *   - A token resolves to its version row, and only while that version is not
 *     revoked (a re-send supersedes it; a coordinator can revoke it), not
 *     expired (the quote's 7–90 days), not locked, and its office's
 *     tc_plan_page_enabled switch is ON. Anything else: the neutral page.
 *   - A session opens EXACTLY the version it was made for (same page id, same
 *     office) — never another version, another case, or a family member's plan
 *     that went to the same address.
 *   - 2-hour sessions only: no "remember this device" (trusted is never set;
 *     the table's CHECK holds it false).
 *   - Its audit rows name the page id and the version row's office.
 *
 * No Open Dental call, no email, no page here.
 */

const { createSecureAccess } = require('../services/secureAccess');
const tcPlanPage = require('../config/tcPlanPage');
const { sessionTenantSlug } = require('../platform/sessionTenant');
const referralPageCode = require('../services/messaging/referralPageCode');
const { withTenantTx } = require('./tc/tx');
const pageStore = require('./tc/planPageStore');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Who a hit is attributed to before a code is verified. Not a person. */
const ANON_ACTOR = 'system:plan-page';
/**
 * Who a VERIFIED hit is attributed to. Deliberately not the patient's
 * address: an email address in audit_log.user_id would be a second copy of
 * PHI. The page id on the row names which version (and so which address).
 */
const VIEWER_ACTOR = 'system:plan-page-viewer';
const LOG = '[plan-page]';
const COOKIE_NAME = '__Secure-carein-plan-page';
const COOKIE_PATH = '/api/webhooks/plan-page';
const CSRF_LABEL = 'carein-plan-page-csrf';

const POLICY = Object.freeze({
  codeTtlMs: referralPageCode.CODE_TTL_MS,
  codeResendMs: MIN,
  codesPerHour: 5,
  /** The store's own declared bound (planPageStore.wrongTriesMax, its claimTry SQL); the engine refuses a mismatch. */
  wrongTriesMax: pageStore.wrongTriesMax,
  killsToLock: 3,
  killWindowMs: DAY,
  lockMs: 24 * HOUR,
  sessionTtlMs: 2 * HOUR,
  /** Never used: the page has no "remember this device" (verify always passes trusted: false). */
  sessionTtlTrustedMs: 2 * HOUR,
});

const planPageAdapter = Object.freeze({
  linkKind: 'plan_page',
  anonActor: ANON_ACTOR,
  logTag: LOG,
  cookie: Object.freeze({ name: COOKIE_NAME, path: COOKIE_PATH }),
  csrfLabel: CSRF_LABEL,
  policy: POLICY,
  store: pageStore,
  // The version row IS the subject. A revoked (or superseded) version is gone.
  loadSubject: async (_pool, row) => (row && row.revoked_at == null ? row : null),
  isEnabled: (req, row) => tcPlanPage.isEnabled(sessionTenantSlug(req), row.office_id),
  sessionOpensToken: pageStore.sessionOpensToken,
  codeFields: (live) => ({ office: live.row.office_id }),
  sessionFields: (live) => ({ office: live.row.office_id, pageId: String(live.row.page_id) }),
  auditTarget: (row) => ({ resourceId: String(row.page_id), office: row.office_id }),
  withTx: withTenantTx,
  liveLocal: 'planPageLive',
});

const access = createSecureAccess(planPageAdapter);

module.exports = {
  access,
  planPageAdapter,
  ANON_ACTOR,
  VIEWER_ACTOR,
  LOG,
  COOKIE_NAME,
  COOKIE_PATH,
  CSRF_LABEL,
  POLICY,
};
