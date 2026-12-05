'use strict';

/**
 * /api/tc — the Treatment Coordinator module (Slice 3 backend port).
 *
 * ONE mount in server.js, behind requireModule('tc'). Ships DARK: no tenant is
 * entitled to 'tc' yet, so every route 403s (MODULE_NOT_ENTITLED) in every
 * environment until the entitlement flips — that is intentional.
 *
 * Route families (each module documents its own surface):
 *   /cases/from-call  voice → TC handoff intake (idempotent attach-or-create)
 *   /cases            case aggregate CRUD + status + phases/objections/events
 *   /followups        THE unified outreach queue (due / complete / reschedule)
 *   /hygiene-intakes  hygiene → TC handoff (submit / mine / inbox / claim)
 *   /preauth          pre-authorization CRUD + status flow
 *   /templates        email template CRUD (seed-protected)
 *   /communications   email log (send pipeline FEATURE_DISABLED until Slice 7)
 *   /messages         patient messaging (item 38): drafts, the Send click, the
 *                     consent gate. Both channel adapters are stubs that refuse
 *                     (FEATURE_DISABLED) until items 39 (SMS) and 40 (email).
 *   /cases/:caseId/consult  the Consult Builder (CB-1): GET / PUT the case's
 *                     one saved consult (whole document, optimistic version).
 *   /cases/:caseId/plan-pages  the patient plan page (CB-P1): status, preview,
 *                     send (snapshot + secure link email), revoke.
 *   /consult-content  the consult content library (CB-T): read on tc.full;
 *                     approve / edit / reset / disable / add need
 *                     tc.consult_content (admin + office).
 *                     Postgres-only.
 *   /gallery          before/after metadata (blob keys only), and the consent
 *                     mark (CB-1: PUT / DELETE /:id/consent)
 *   /smile-sim        smile-sim metadata (generate FEATURE_DISABLED until Slice 7)
 *   /media            entitlement-checked blob proxy (managed identity)
 *   /library          per-office library config (server-owned settings)
 *   /reports          server-side reporting — the conversion funnel over
 *                     tc_case_events transition history (read-only)
 *   /opportunities    Open Dental treatment planned + unscheduled, surfaced by
 *                     the nightly sync as candidates a TC claims or dismisses
 *                     (item 41). Postgres-only: no route here reaches OD.
 *   /nurture          nurture campaigns v1 (item 47): four fixed tracks, a
 *                     per-office intensity dial, and an outbox of DRAFTS the
 *                     nightly generator wrote. Nothing here sends; Approve is
 *                     the ordinary /messages/:id/send. Postgres-only.
 *   /checkout         the front desk's Checkout inbox (item 50): today's
 *                     checkout handoffs from the hygiene visit, claim / dismiss
 *                     / outcome, day-scoped expiry. Dark behind the per-office
 *                     tc_checkout_enabled switch. Postgres-only.
 *   /notification-prefs  in-app alert preferences (item 51): the caller's own
 *                     override and the office default (admin). Postgres-only.
 *   /email-identity   the office's email reply-to, practice name and phone
 *                     (R5c), saved in the app over the app settings. tc.full
 *                     at the mount, then tc.notification_defaults (admin +
 *                     office) inside. The From address is shown, never editable.
 *   /providers        the provider directory: the office's own provider list
 *                     for the referring-provider and pre-auth doctor fields;
 *                     "Import from Open Dental" is one read-only read. No
 *                     delete. Writes admin + office. Postgres + one OD GET.
 *   /referrals        referral foundations (item 52): the specialist directory
 *                     and the two referral policies. Nothing sends. Dark behind
 *                     the per-office tc_referrals_enabled switch. Postgres-only.
 *   /referrals/signoff the doctor's sign-off queue (item 53): approve / decline.
 *                     tc.referral_signoff (doctor + admin), registered first.
 *   /od/patient-search the ONE Open Dental read hygiene holds: attach a patient
 *                     to an intake (PatNum + name + DOB, per-office client)
 *   /od               Open Dental READS (Slice 5) — patient search, treatment
 *                     plans, unaccepted finder, COB + insurance, next appointment
 *
 * NOT here: the OD commlog write (review-then-send → Slice 6). Every /od route
 * is a GET and the OD transport has no write counterpart, so this module cannot
 * write to Open Dental. No scheduling.
 */

const express = require('express');

const { requirePermission } = require('../../config/permissions');

const router = express.Router();

/**
 * ROLE GATING (Roles PR A) — the /api/tc surface splits in exactly two.
 *
 *   tc.full     admin | office | tc        everything below except the next line
 *   tc.hygiene  admin | office | tc | hyg  the hygiene handoff: submit an intake,
 *                                          see my own submissions, see the inbox
 *
 * `hygiene` is the only role the split exists for: a hygienist submits findings
 * and watches them land, and has no business in the pipeline, the money fields,
 * the pre-auths, the email log, or the Open Dental reads.
 *
 * One deliberate exception INSIDE the hygiene router: POST /:caseId/claim is a
 * TC action — it assigns the caller as the case's TC and advances the status —
 * so it carries tc.full even though it lives on a Hygiene-nav page. A hygienist
 * can see the inbox; they cannot take a case out of it. See hygiene.js.
 */
const tcFull = requirePermission('tc.full');

// MUST precede the /cases mount: express matches mounts in registration order,
// and './cases' applies requireOffice to everything under it — but the voice
// handoff carries its office in the body (frozen contract), not in ?office=.
// See intakeFromCall.js for why that is deliberate rather than a loophole.
router.use('/cases/from-call', tcFull, require('./intakeFromCall'));
// CB-1: the Consult Builder's saved consult, one per case
// (GET/PUT /cases/:caseId/consult). Registered before /cases; its two routes
// carry requireOffice themselves, and every other /cases path falls through.
router.use('/cases', tcFull, require('./consults'));
// CB-P1: the patient plan page — send, preview, status, revoke
// (/cases/:caseId/plan-pages…). Registered before /cases, like the consult;
// the office gate is on each of its routes.
router.use('/cases', tcFull, require('./planPages'));
// CB-A: "Accept this plan" — the office's financial-consent wording (edit and
// approve need tc.consult_content, checked in-router) and the team's alert feed
// (first views and acceptances). The office gate is on each of its routes.
router.use('/plan-accept', tcFull, require('./planAccept'));
// CB-T: the consult content library. Read on tc.full; every write also needs
// tc.consult_content (admin + office), checked per route in consultContent.js.
router.use('/consult-content', tcFull, require('./consultContent'));
router.use('/cases', tcFull, require('./cases'));
router.use('/followups', tcFull, require('./followups'));
router.use('/hygiene-intakes', requirePermission('tc.hygiene'), require('./hygiene'));
router.use('/preauth', tcFull, require('./preauth'));
router.use('/templates', tcFull, require('./templates'));
router.use('/communications', tcFull, require('./communications'));
router.use('/messages', tcFull, require('./messages'));
router.use('/gallery', tcFull, require('./gallery'));
router.use('/smile-sim', tcFull, require('./smileSim'));
router.use('/media', tcFull, require('./media'));
router.use('/library', tcFull, require('./library'));
router.use('/reports', tcFull, require('./reports'));
router.use('/opportunities', tcFull, require('./opportunities'));
router.use('/nurture', tcFull, require('./nurture'));
// CO-9: the live "Checkout changed" stream. ABOVE /checkout because it takes a
// LIST of offices (one connection per tab), through the same registry office
// gate in its multi-office form; the same tc.full as /checkout/summary.
router.use('/checkout/events', tcFull, require('./checkoutEvents'));
router.use('/checkout', tcFull, require('./checkout'));
// CO-4b: the Pipeline's Open Dental sync (status, Sync now, Undo). Its own
// per-office switch (config/tcOdSync.js) gates the sweep; Undo is not behind it.
router.use('/od-sync', tcFull, require('./odSync'));
router.use('/notification-prefs', tcFull, require('./notifications'));
// R5c: the office's email identity (reply-to, practice name, practice phone).
// tc.full here like every TC mount; the router itself then requires
// tc.notification_defaults (admin + office), as notifications.js does.
router.use('/email-identity', tcFull, require('./emailIdentity'));
// EL-1: the patient email library as wording config + preview. DARK: no
// draft, no message row, no send. PUT /profile also needs admin.all (in-router).
router.use('/email-library', tcFull, require('./emailLibrary'));
// The provider directory (referring provider / pre-auth doctor). tc.full here;
// adding, editing and the Open Dental import need tc.notification_defaults
// (admin + office) inside. Not behind the referrals switch: pre-auth uses it.
router.use('/providers', tcFull, require('./providers'));
// MUST precede the /referrals mount (item 53), for the same registration-order
// reason as /cases/from-call and /od/patient-search: a `doctor` holds
// tc.referral_signoff and NOT tc.full, so the tc.full mount would refuse the
// sign-off queue first. Admin holds both and reaches it either way.
router.use('/referrals/signoff', requirePermission('tc.referral_signoff'), require('./referralSignoff'));
router.use('/referrals', tcFull, require('./referrals'));
// MUST precede the /od mount, for the same registration-order reason as
// /cases/from-call above: registering it first is what keeps the attach search
// on tc.hygiene while the rest of the Open Dental family stays tc.full. Doing
// it the other way — dropping tcFull from /od and re-applying it route by
// route — would make the next route added to od.js hygiene-readable by
// omission. See odPatientSearch.js for the full reasoning.
router.use('/od/patient-search', requirePermission('tc.hygiene'), require('./odPatientSearch'));
router.use('/od', tcFull, require('./od'));

module.exports = router;
