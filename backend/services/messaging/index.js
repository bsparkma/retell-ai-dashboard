'use strict';

/**
 * TC messaging service (queue item 38) — drafts, the approval click, consent.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * REVIEW-THEN-SEND, FOR MESSAGES
 * ═════════════════════════════════════════════════════════════════════════════
 * A patient message is like a chart write: NOTHING SENDS THAT A HUMAN HAS NOT
 * APPROVED, WORD FOR WORD, ON THAT SPECIFIC MESSAGE. Either a person clicks
 * Send on it, or (EL-2d, Beau 2026-11-25) a person APPROVED a library campaign
 * email ahead of time and the scheduled sender (services/tcNurtureSender)
 * hands that one approved message to sendMessage on its date, through every
 * gate below. There is no bulk send, and this file has no function that sends
 * more than the one message id it was handed.
 *
 *   draftMessage   → a `draft` row. Address assembled from the CASE ROW.
 *   editDraft      → change a draft's text. Address is never editable.
 *   discardMessage → delete a draft (only a draft).
 *   sendMessage    → THE APPROVAL CLICK, in this order:
 *                      audit the attempt (fail closed: no trail, no send)
 *                      → the row must be an outbound `draft`
 *                      → the case's address must still be the draft's address
 *                      → consent gate (services/messaging/consent.js); a block
 *                        is audited and the row STAYS a draft
 *                      → the channel's adapter must be connected (501 if not;
 *                        row stays a draft — nothing was attempted)
 *                      → draft → sending (conditional UPDATE: a double click
 *                        cannot send twice)
 *                      → adapter.send → `sent`/`queued` only on its confirmation,
 *                        or `failed` with the error preserved. NEVER retried.
 *                      → audit the terminal status
 *   recordInbound  → a `received` row; STOP-family keywords record an opt-out.
 *                    (item 39) linked to the ONE open case in that office whose
 *                    phone matches, else unlinked; START/HELP are recorded, never
 *                    acted on; a re-delivered provider id is not stored twice.
 *   applyStatusCallback → (item 39) a provider delivery report, monotonic.
 *   skipNurtureDraft → (item 47) a human chose NOT to send a nurture draft:
 *                    draft → skipped. Nothing else moves. (EL-2c) an approved
 *                    ('scheduled') library email can be skipped too.
 *   (EL-2c) approveNurtureEmail / approveAllNurtureEmails / unapproveNurtureEmail /
 *                    rescheduleNurtureEmail → a library campaign's emails are
 *                    approved word for word AHEAD of their planned time
 *                    (draft ⇄ scheduled) and re-dated. A 'scheduled' row is
 *                    not a draft, so a CLICK (sendMessage without opts) still
 *                    refuses it.
 *   (EL-2d) sendMessage(req, office, id, { approved }) → the scheduled sender's
 *                    ONE call: the row must still be that exact approval, the
 *                    claim is conditional on it, and every other gate is the
 *                    same. resolveStuckNurtureEmail → a person settles a send
 *                    that died after its claim ("it went out" / "send again").
 *   (item 47) recordInbound / recordOptOut / recordUnsubscribeLink also run
 *                    the nurture exit hooks: a reply PAUSES a running
 *                    enrollment, an opt-out STOPS it. Neither sends anything.
 *   countUnseen / markSeen / listUnseenOnCases → (item 39) the "new text" badge.
 *   (item 40, email) draftMessage may build an email from a LIBRARY template
 *                    (a snapshot on the row); sendMessage gives every email a
 *                    one-time unsubscribe token (stored as a hash) and the
 *                    rendered HTML; recordUnsubscribeLink turns a clicked
 *                    link into a tc_contact_consent opt-out; renderMessage /
 *                    renderTemplateForCase are the previews.
 *
 * Honest states: a message is `sent` only after the adapter confirms hand-off.
 * If the adapter confirms and the follow-up write fails, the row stays
 * `sending` — not `sent` (we cannot show it), not `draft` (a second click would
 * double-send). `sending` is not sendable, so nothing retries it.
 *
 * PHI: every address, body and subject stays in Postgres. Nothing here writes
 * to the JSON call store, and no log line or audit row carries an address, a
 * body, or a name — audit rows carry the message id and the office.
 *
 * Every function takes the express `req` (for the tenant pool, the actor, and
 * the audit trail) and the SERVER-DERIVED office (routes/tc helpers.requireOffice).
 */

const crypto = require('node:crypto');

const tenantDb = require('../../platform/tenantDb');
const { audit } = require('../../platform/audit');
const odOffices = require('../../config/odOffices');
const contract = require('../../tc/contract.gen.cjs');
const { MessagingError } = require('./errors');
const { addressFromCase, normalizeAddress } = require('./address');
const consent = require('./consent');
const { isQuietHours } = require('./quietHours');
const adapters = require('./adapters');
const templates = require('./templates');
const twilioStatus = require('./twilio/status');
const acsSmsStatus = require('./acs/smsStatus');
const emailContent = require('./emailContent');
const { sessionTenantSlug } = require('../../platform/sessionTenant');
const { isSessionOfficeFresh, isOfficeKeyFormat } = require('../../platform/officeGate');
// (item 47) The nurture exit hooks. They only ever stop drafting; nothing in
// them sends.
const nurtureHooks = require('../tcNurture/hooks');
const acsConfig = require('../../config/acsEmail');
const publicLinkIndex = require('../../platform/publicLinkIndex');
// (EL-2c) The library campaign review actions: the nurture store (campaign
// rows), the PURE planner, the zone, and the library's text → blocks. None of
// them sends anything.
const nurtureStore = require('../tcNurture/store');
const nurtureEngine = require('../tcNurture/engine');
const nurtureCfg = require('../../config/tcNurture');
// (EL-2d) the "needs review" threshold. Config only; nothing in it sends.
const nurtureSendCfg = require('../../config/tcNurtureSend');
const emailLibrary = require('../tcEmailLibrary');

const MESSAGE_COLS = [
  'message_id',
  'office_id',
  'case_id',
  'direction',
  'channel',
  'to_address',
  'from_address',
  'body',
  'subject',
  'template_id',
  'status',
  'provider',
  'provider_message_id',
  'error',
  'created_by',
  'sent_by',
  'created_at',
  'sent_at',
  // item 40: the template snapshot of an email draft. The unsubscribe token
  // hash is deliberately NOT here: it never leaves the database.
  'email_blocks',
  'email_preheader',
  // (EL-2c) a library nurture email's planned time, its approval, and why it
  // was skipped (1795600000000_tc_messages_scheduled.js).
  'scheduled_for',
  'approved_by',
  'approved_at',
  'skip_reason',
];

const CONSENT_COLS = [
  'consent_id',
  'office_id',
  'channel',
  'address',
  'state',
  'source',
  'note',
  'updated_by',
  'updated_at',
];

const CHANNELS = Object.freeze(['sms', 'email']);

/**
 * The clock the consent gate reads (quiet hours). A seam for the boundary
 * tests ONLY — there is no request parameter, header or env var that reaches
 * it, so no caller can move "now" out of quiet hours.
 */
let clock = () => new Date();
/** TESTS ONLY. */
function setClockForTests(fn) {
  clock = fn;
}
/** TESTS ONLY. */
function resetClock() {
  clock = () => new Date();
}

/**
 * STOP-family keywords (CTIA). An inbound text that is exactly one of these,
 * ignoring case and surrounding whitespace/punctuation, records an opt-out.
 */
const STOP_KEYWORDS = Object.freeze(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);

/**
 * Re-opt-in and help keywords (item 39). RECORDED, NEVER ACTED ON:
 *   START family: whether an inbound START may lift an opt-out is UNRULED, so
 *     it does not. The message lands in the thread like any other, an audit row
 *     names the keyword, and the opt-out stands until somebody rules. Twilio
 *     Advanced Opt-Out still handles the carrier side (it re-subscribes the
 *     number at Twilio), so after a START our own gate is the STRICTER one.
 *   HELP family: Twilio Advanced Opt-Out sends the help reply; we send
 *     nothing automatically, ever.
 */
const START_KEYWORDS = Object.freeze(['START', 'UNSTOP', 'YES']);
const HELP_KEYWORDS = Object.freeze(['HELP', 'INFO']);

// ── helpers ─────────────────────────────────────────────────────────────────

function iso(v) {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString();
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
}

/** DB row → contract entity (parse is the shape guarantee). */
function toMessage(r) {
  return contract.TcMessage.parse({
    messageId: r.message_id,
    officeId: r.office_id,
    caseId: r.case_id ?? null,
    direction: r.direction,
    channel: r.channel,
    toAddress: r.to_address ?? null,
    fromAddress: r.from_address ?? null,
    body: r.body ?? '',
    subject: r.subject ?? null,
    templateId: r.template_id ?? null,
    status: r.status,
    provider: r.provider ?? null,
    providerMessageId: r.provider_message_id ?? null,
    error: r.error ?? null,
    createdBy: r.created_by ?? null,
    sentBy: r.sent_by ?? null,
    createdAt: iso(r.created_at),
    sentAt: iso(r.sent_at),
    emailTemplated: r.channel === 'email' && r.email_blocks != null,
    scheduledFor: iso(r.scheduled_for),
    approvedBy: r.approved_by ?? null,
    approvedAt: iso(r.approved_at),
    skipReason: r.skip_reason ?? null,
  });
}

function toConsent(r) {
  return contract.TcContactConsent.parse({
    consentId: r.consent_id,
    officeId: r.office_id,
    channel: r.channel,
    address: r.address,
    state: r.state,
    source: r.source,
    note: r.note ?? null,
    updatedBy: r.updated_by ?? null,
    updatedAt: iso(r.updated_at),
  });
}

function actorOf(req) {
  const email = req && req.user && req.user.email;
  if (!email) throw new Error('[messaging] no SSO identity on request');
  return email;
}

function officeNameOf(office) {
  return odOffices.describeOffice(office).officeName;
}

/** Run `fn(pool)` against the caller's tenant database. */
function db(req, fn) {
  return tenantDb.withTenantDb(req, fn);
}

/**
 * One audit row. `result` is SUCCESS / UNAUTHORIZED (a consent block) /
 * ERROR (an adapter failure). action stays inside the audit_log CHECK
 * (READ | CREATE | UPDATE | DELETE); WHAT happened is the resource_type, so no
 * new audit verb — and no migration of the shared vocabulary — is needed.
 */
async function auditMessage(req, action, resourceType, resourceId, office, result = 'SUCCESS') {
  await audit(req, { action, resourceType, resourceId, result, office });
}

async function loadMessage(q, office, messageId) {
  const res = await q.query(
    `SELECT ${MESSAGE_COLS.join(', ')} FROM tc_messages WHERE office_id = $1 AND message_id = $2`,
    [office, messageId]
  );
  return res.rows.length ? res.rows[0] : null;
}

async function loadCase(q, office, caseId) {
  const res = await q.query(
    `SELECT case_id, office_id, patient_name, phone, email, od_patient_id, nurture_unsubscribed
       FROM tc_cases WHERE office_id = $1 AND case_id = $2`,
    [office, caseId]
  );
  return res.rows.length ? res.rows[0] : null;
}

/** A library email template, this office only (item 40). */
async function loadEmailTemplate(q, office, templateId) {
  const res = await q.query(
    `SELECT template_id, office_id, name, subject, preheader, blocks
       FROM tc_email_templates WHERE office_id = $1 AND template_id = $2`,
    [office, templateId]
  );
  return res.rows.length ? res.rows[0] : null;
}

/** The SSO display name of the acting user, for {{sender.name}}. Never an address. */
function actorNameOf(req) {
  const name = req && req.user && typeof req.user.name === 'string' ? req.user.name.trim() : '';
  return name && !name.includes('@') ? name : null;
}

async function loadFollowup(q, office, followupId) {
  const res = await q.query(
    `SELECT followup_id, case_id, office_id, kind, channel, nurture_type
       FROM tc_followups WHERE office_id = $1 AND followup_id = $2`,
    [office, followupId]
  );
  return res.rows.length ? res.rows[0] : null;
}

/** The FEATURE_DISABLED sentence for a channel and adapter reason. Never PHI. */
function disabledSentence(channel, reason) {
  const what = channel === 'sms' ? 'Text messaging' : 'Email sending';
  if (reason === 'switched_off') return `${what} is switched off.`;
  if (reason === 'office_not_configured') {
    return channel === 'sms'
      ? 'This office has no texting number set up yet.'
      : 'This office has no sending address set up yet.';
  }
  return `${what} is not connected yet.`;
}

function noAddressError(channel) {
  return new MessagingError(
    'NO_ADDRESS',
    channel === 'sms'
      ? 'This case has no usable mobile number. Add a 10-digit US phone number to the case first.'
      : 'This case has no usable email address. Add one to the case first.'
  );
}

// ── reads ───────────────────────────────────────────────────────────────────

/**
 * A case's thread, oldest first (outbound and inbound interleaved).
 * @returns {Promise<object[]>}
 */
async function listMessages(req, office, caseId) {
  const rows = await db(req, (q) =>
    q.query(
      `SELECT ${MESSAGE_COLS.join(', ')} FROM tc_messages
        WHERE office_id = $1 AND case_id = $2 ORDER BY created_at`,
      [office, caseId]
    )
  );
  await auditMessage(req, 'READ', 'tc_message', caseId, office);
  return rows.rows.map(toMessage);
}

/** Received messages not yet linked to a case, newest first. */
async function listInbox(req, office) {
  const rows = await db(req, (q) =>
    q.query(
      `SELECT ${MESSAGE_COLS.join(', ')} FROM tc_messages
        WHERE office_id = $1 AND direction = 'inbound' AND status = 'received' AND case_id IS NULL
        ORDER BY created_at DESC LIMIT 200`,
      [office]
    )
  );
  await auditMessage(req, 'READ', 'tc_message_inbox', null, office);
  return rows.rows.map(toMessage);
}

/**
 * What the compose box needs to be honest BEFORE anyone clicks Send: per
 * channel, the server-derived address, whether a provider is connected, and
 * what the consent gate would say right now.
 */
async function getChannelReadiness(req, office, caseId) {
  const now = clock();
  return db(req, async (q) => {
    const tcCase = await loadCase(q, office, caseId);
    if (!tcCase) throw new MessagingError('CASE_NOT_FOUND', 'Case not found');
    const channels = [];
    for (const channel of CHANNELS) {
      const address = addressFromCase(channel, tcCase);
      // Per OFFICE (item 39): one office with no sender is off while the
      // other is live. Computed here, never on the client.
      const adapterEnabled = adapters.isChannelEnabled(channel, office);
      const adapterReason = adapters.channelUnavailableReason(channel, office);
      const quietHours = channel === 'sms' ? isQuietHours(now) : false;
      if (!address) {
        channels.push({
          channel,
          address: null,
          adapterEnabled,
          adapterReason,
          consentState: 'unknown',
          odTextConsent: 'not_checked',
          quietHours,
          blockCode: null,
        });
        continue;
      }
      const d = await consent.canMessage(q, {
        office,
        channel,
        address,
        odPatientId: tcCase.od_patient_id,
        now,
        caseEmailUnsubscribed: tcCase.nurture_unsubscribed === true,
      });
      channels.push({
        channel,
        address,
        adapterEnabled,
        adapterReason,
        consentState: d.consentState,
        odTextConsent: d.odTextConsent,
        quietHours: d.quietHours,
        blockCode: d.code,
      });
    }
    // The OD TxtMsgOk read is a PHI read of this case's patient: one row,
    // case id + office, written whether the record came from cache or not.
    await auditMessage(req, 'READ', 'tc_message_consent', caseId, office);
    return channels.map((c) => contract.ChannelReadiness.parse(c));
  });
}

// ── drafts ──────────────────────────────────────────────────────────────────

/**
 * Create a draft for a case. The address is assembled from the case row; a
 * body is the caller's text, or — with `followupId` and no body — the
 * follow-up template filled from the case (no AI).
 */
async function draftMessage(req, office, input) {
  const actor = actorOf(req);
  const { caseId, channel } = input;
  const row = await db(req, async (q) => {
    const tcCase = await loadCase(q, office, caseId);
    if (!tcCase) throw new MessagingError('CASE_NOT_FOUND', 'Case not found');
    const toAddress = addressFromCase(channel, tcCase);
    if (!toAddress) throw noAddressError(channel);

    let body = input.body ?? null;
    let subject = channel === 'email' ? input.subject ?? null : null;
    let templateId = null;
    /** @type {{ blocks: unknown[], preheader: string } | null} */
    let snapshot = null;
    if (input.emailTemplateId) {
      // (item 40) A library template. Email only, and the text comes from the
      // template: a typed body alongside would be silently dropped, so it is
      // refused instead.
      if (channel !== 'email') {
        throw new MessagingError('EMAIL_TEMPLATE_INVALID', 'A library template can only start an email.');
      }
      if (input.body != null) {
        throw new MessagingError(
          'EMAIL_TEMPLATE_INVALID',
          'A draft from a template takes its text from the template. Leave the message box empty.'
        );
      }
      if (input.followupId) {
        const f = await loadFollowup(q, office, input.followupId);
        if (!f || f.case_id !== caseId) {
          throw new MessagingError('FOLLOWUP_NOT_FOUND', 'Follow-up not found on this case');
        }
      }
      const tpl = await loadEmailTemplate(q, office, input.emailTemplateId);
      if (!tpl) throw new MessagingError('EMAIL_TEMPLATE_NOT_FOUND', 'Email template not found');
      const snap = emailContent.snapshotTemplate(tpl, sessionTenantSlug(req), office, {
        patientName: tcCase.patient_name,
        senderName: actorNameOf(req),
      });
      templateId = String(tpl.template_id);
      body = snap.body;
      if (subject == null) subject = snap.subject || null;
      snapshot = { blocks: snap.blocks, preheader: snap.preheader };
    } else if (input.followupId) {
      const f = await loadFollowup(q, office, input.followupId);
      if (!f || f.case_id !== caseId) {
        throw new MessagingError('FOLLOWUP_NOT_FOUND', 'Follow-up not found on this case');
      }
      const filled = templates.render(templates.templateFor(f), channel, {
        patientName: tcCase.patient_name,
        officeName: officeNameOf(office),
      });
      templateId = filled.templateId;
      if (body == null) body = filled.body;
      if (channel === 'email' && subject == null) subject = filled.subject;
    }
    if (!body) {
      throw new MessagingError(
        'BODY_REQUIRED',
        snapshot ? 'That template has nothing in it that can be sent.' : 'A message needs some text.'
      );
    }

    const messageId = crypto.randomUUID();
    await q.query(
      `INSERT INTO tc_messages (message_id, office_id, case_id, direction, channel, to_address,
         body, subject, template_id, status, created_by, email_blocks, email_preheader)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        messageId,
        office,
        caseId,
        'outbound',
        channel,
        toAddress,
        body,
        subject,
        templateId,
        'draft',
        actor,
        snapshot ? JSON.stringify(snapshot.blocks) : null,
        snapshot ? snapshot.preheader : null,
      ]
    );
    return loadMessage(q, office, messageId);
  });
  await auditMessage(req, 'CREATE', 'tc_message', row.message_id, office);
  return toMessage(row);
}

/**
 * (EL-2c) Is this an email the nurture generator composed from the patient
 * email library? Its template id is 'library.<procedure>.<stage>.<variant>'.
 */
function isLibraryEmailRow(r) {
  return r.channel === 'email' && typeof r.template_id === 'string' && r.template_id.startsWith('library.');
}

/** (EL-2c) A library email's edited text, refused with one honest sentence. */
function assertLibraryText(text, max, what) {
  const problem = contract.nurtureEmailTextProblem(text, max);
  if (!problem) return;
  const why = {
    EMPTY: `The ${what} can't be empty.`,
    TOO_LONG: `The ${what} is too long (at most ${max} characters).`,
    MERGE_TOKEN: `The ${what} still has a "{{" merge token in it. Write the words out instead.`,
    FORBIDDEN_CHARACTER: `The ${what} has an invisible or control character in it (pasted from somewhere?). Retype that part.`,
  }[problem];
  throw new MessagingError('EMAIL_TEXT_INVALID', why, { problem, field: what });
}

/** Edit a draft's text. Only a draft; the address is never editable. */
async function editDraft(req, office, messageId, input) {
  const row = await db(req, async (q) => {
    const existing = await loadMessage(q, office, messageId);
    if (!existing) throw new MessagingError('MESSAGE_NOT_FOUND', 'Message not found');
    // (EL-2c) An APPROVED email is not editable: the approved text is exactly
    // what would be sent. Unapprove it (back to a draft) to change it.
    if (existing.status === 'scheduled') {
      throw new MessagingError(
        'MESSAGE_NOT_EDITABLE',
        'This email is approved. Unapprove it first to change it — the approved text is exactly what would be sent.',
        { status: existing.status }
      );
    }
    if (existing.status !== 'draft' || existing.direction !== 'outbound') {
      throw new MessagingError('MESSAGE_NOT_EDITABLE', 'Only a draft can be edited.', { status: existing.status });
    }
    // (EL-2c) A LIBRARY draft's body IS editable: its blocks are re-derived
    // from the edited plain text by the library's own textToBlocks, so what is
    // shown and what is sent stay the same text.
    if (isLibraryEmailRow(existing) && existing.email_blocks != null) {
      const body = String(input.body).replace(/\r\n?/g, '\n');
      const subject = input.subject ?? existing.subject ?? null;
      if (body !== existing.body) assertLibraryText(body, contract.NURTURE_EMAIL_BODY_MAX, 'email text');
      if (subject !== existing.subject && subject != null) assertLibraryText(subject, 300, 'subject');
      const blocks = body !== existing.body ? emailLibrary.textToBlocks(body) : null;
      const res = blocks
        ? await q.query(
            `UPDATE tc_messages SET body = $1, subject = $2, email_blocks = $5
              WHERE office_id = $3 AND message_id = $4 AND status = 'draft'
              RETURNING ${MESSAGE_COLS.join(', ')}`,
            [body, subject, office, messageId, JSON.stringify(blocks)]
          )
        : await q.query(
            `UPDATE tc_messages SET body = $1, subject = $2
              WHERE office_id = $3 AND message_id = $4 AND status = 'draft'
              RETURNING ${MESSAGE_COLS.join(', ')}`,
            [body, subject, office, messageId]
          );
      if (!res.rows.length) throw new MessagingError('MESSAGE_NOT_EDITABLE', 'Only a draft can be edited.');
      return res.rows[0];
    }
    // (item 40) A template draft's body is a read-only view of its layout:
    // editing it here would change the thread text but not what is sent.
    if (existing.channel === 'email' && existing.email_blocks != null && input.body !== existing.body) {
      throw new MessagingError(
        'MESSAGE_NOT_EDITABLE',
        'This email was built from a template, so only its subject can be changed here. Discard it and draft again to change the text.'
      );
    }
    const subject = existing.channel === 'email' ? input.subject ?? existing.subject ?? null : null;
    const res = await q.query(
      `UPDATE tc_messages SET body = $1, subject = $2
        WHERE office_id = $3 AND message_id = $4 AND status = 'draft'
        RETURNING ${MESSAGE_COLS.join(', ')}`,
      [input.body, subject, office, messageId]
    );
    if (!res.rows.length) {
      throw new MessagingError('MESSAGE_NOT_EDITABLE', 'Only a draft can be edited.');
    }
    return res.rows[0];
  });
  await auditMessage(req, 'UPDATE', 'tc_message', messageId, office);
  return toMessage(row);
}

/** Discard (delete) a draft. A sent, failed or received message is history and stays. */
async function discardMessage(req, office, messageId) {
  await db(req, async (q) => {
    const existing = await loadMessage(q, office, messageId);
    if (!existing) throw new MessagingError('MESSAGE_NOT_FOUND', 'Message not found');
    if (existing.status !== 'draft') {
      throw new MessagingError('MESSAGE_NOT_EDITABLE', 'Only a draft can be discarded.', { status: existing.status });
    }
    const res = await q.query(
      `DELETE FROM tc_messages WHERE office_id = $1 AND message_id = $2 AND status = 'draft' RETURNING message_id`,
      [office, messageId]
    );
    if (!res.rows.length) throw new MessagingError('MESSAGE_NOT_EDITABLE', 'Only a draft can be discarded.');
  });
  await auditMessage(req, 'DELETE', 'tc_message', messageId, office);
}

// ── THE approval click ──────────────────────────────────────────────────────

/**
 * (EL-2d) Is `existing` exactly the approved library email the scheduled
 * sender selected? The row must still be 'scheduled', carry an approval, be an
 * outbound email of a library campaign, and carry the SAME approval (who and
 * when) the sender read when it chose the row. An unapprove, an edit (which
 * needs an unapprove first) or a re-approval between selection and send makes
 * this false, and nothing is sent.
 * @param {Record<string, any>} existing
 * @param {{ approvedBy: string, approvedAt: unknown }} approved
 */
function isStillAsApproved(existing, approved) {
  return (
    existing.direction === 'outbound' &&
    existing.status === 'scheduled' &&
    existing.channel === 'email' &&
    isLibraryEmailRow(existing) &&
    Boolean(existing.approved_by) &&
    existing.approved_at != null &&
    existing.approved_by === approved.approvedBy &&
    sameInstant(existing.approved_at, approved.approvedAt)
  );
}

/** Do two timestamp values (Date or string) name the same instant? */
function sameInstant(a, b) {
  const ta = a instanceof Date ? a.getTime() : Date.parse(String(a));
  const tb = b instanceof Date ? b.getTime() : Date.parse(String(b));
  return Number.isFinite(ta) && ta === tb;
}

/**
 * Send ONE message, because a human clicked Send on it — or (EL-2d) because
 * a human APPROVED it word for word and its planned time has come. See the
 * header for the exact order of checks; the second case runs every one of
 * them too.
 *
 * `opts.approved` (EL-2d) is passed by exactly one caller,
 * services/tcNurtureSender/sender.js (pinned by messagingGuards.test.js). It
 * names the approval the sender read when it chose the row. With it, the row
 * must still be that approved ('scheduled') library email instead of a draft,
 * and the claim is conditional on the same approval — so an unapprove, edit or
 * re-approval landing at any point before the claim sends nothing. Without it
 * (every route), nothing changes: only a draft can be sent.
 * @param {import('express').Request} req
 * @param {'roland'|'valley'} office
 * @param {string} messageId
 * @param {{ approved?: { approvedBy: string, approvedAt: unknown } }} [opts]
 */
async function sendMessage(req, office, messageId, opts = {}) {
  const actor = actorOf(req);
  const now = clock();
  const approved = opts && opts.approved ? opts.approved : null;

  const existing = await db(req, (q) => loadMessage(q, office, messageId));
  if (!existing) throw new MessagingError('MESSAGE_NOT_FOUND', 'Message not found');

  // The attempt is on the record BEFORE anything can leave. Fail closed: if
  // this write fails, AuditError propagates and nothing is sent.
  await auditMessage(req, 'UPDATE', 'tc_message.send_attempt', messageId, office);

  if (approved) {
    if (!isStillAsApproved(existing, approved)) {
      throw new MessagingError('MESSAGE_NOT_SENDABLE', 'This email is no longer approved as it was, so it was not sent.', {
        status: existing.status,
      });
    }
  } else if (existing.direction !== 'outbound' || existing.status !== 'draft') {
    throw new MessagingError('MESSAGE_NOT_SENDABLE', 'Only a draft can be sent.', { status: existing.status });
  }
  if (!existing.case_id) {
    throw new MessagingError('MESSAGE_NOT_SENDABLE', 'This draft is no longer attached to a case.');
  }
  // (item 47) A nurture draft written while the case had no usable address
  // carries no to_address. Refuse it here, before the address comparison
  // below — which would otherwise read null === null as "unchanged".
  if (!existing.to_address) {
    throw noAddressError(existing.channel);
  }

  const channel = existing.channel;
  const decision = await db(req, async (q) => {
    const tcCase = await loadCase(q, office, existing.case_id);
    if (!tcCase) throw new MessagingError('MESSAGE_NOT_SENDABLE', 'This draft is no longer attached to a case.');
    // The address was assembled from the case when the draft was written. If
    // the case's contact info has changed since, this draft is aimed at an
    // address the case no longer holds — refuse rather than send to it.
    if (addressFromCase(channel, tcCase) !== existing.to_address) {
      throw new MessagingError(
        'ADDRESS_CHANGED',
        "The case's contact info changed after this draft was written. Discard it and draft again."
      );
    }
    return consent.canMessage(q, {
      office,
      channel,
      address: existing.to_address,
      odPatientId: tcCase.od_patient_id,
      now,
      caseEmailUnsubscribed: tcCase.nurture_unsubscribed === true,
    });
  });

  if (!decision.allowed) {
    await auditMessage(
      req,
      'UPDATE',
      `tc_message.send_blocked.${String(decision.code).toLowerCase()}`,
      messageId,
      office,
      'UNAUTHORIZED'
    );
    throw new MessagingError(decision.code, decision.message, {
      consentState: decision.consentState,
      odTextConsent: decision.odTextConsent,
    });
  }

  const adapter = adapters.getAdapter(channel);
  // Per OFFICE (item 39): Valley with no sender is refused here while Roland
  // sends. The row stays a draft; nothing was attempted.
  if (!adapters.isChannelEnabled(channel, office)) {
    const reason = adapters.channelUnavailableReason(channel, office);
    throw new MessagingError('FEATURE_DISABLED', disabledSentence(channel, reason), {
      feature: channel === 'sms' ? 'tc_sms_send' : 'tc_email_send',
      reason,
      // (item 48) Setting NAMES (never values) of what this office is missing,
      // when the adapter can say — e.g. TC_SMS_ACS_FROM_VALLEY.
      ...(typeof adapter.missingFor === 'function' ? { missing: adapter.missingFor(office) } : {}),
    });
  }

  // (item 40) An email needs a subject before anything is claimed: refusing
  // here leaves the draft a draft, where a missing subject can be fixed.
  if (channel === 'email' && !(existing.subject && String(existing.subject).trim())) {
    throw new MessagingError('SUBJECT_REQUIRED', 'An email needs a subject. Edit the draft and add one.');
  }

  // (item 40) Every email gets its OWN unsubscribe token. The link carries the
  // token; the database keeps only its SHA-256, on this row, which is what
  // binds the link to this office and this address. Written in the same
  // UPDATE that claims the row, so a sent email always has a live link.
  const unsubscribeToken = channel === 'email' ? crypto.randomBytes(32).toString('base64url') : null;
  const unsubscribeHash = unsubscribeToken ? hashUnsubscribeToken(unsubscribeToken) : null;

  // (MT-3) The link's tenant goes on the record (platform/publicLinkIndex.js)
  // BEFORE the row is claimed: a failed write leaves the draft a draft and
  // sends nothing, so no email ever carries a link the public route cannot
  // resolve. Should the claim below then lose a race, the index row names a
  // hash no tenant row holds — it resolves to the same page as a bad token.
  if (unsubscribeHash) {
    try {
      await publicLinkIndex.register(req, [{ hash: unsubscribeHash, kind: 'unsubscribe', expiresAt: null }]);
    } catch {
      throw new MessagingError('SEND_FAILED', "The email's unsubscribe link could not be registered, so nothing was sent.");
    }
  }

  // draft → sending. Conditional on still being a draft, so two clicks (or two
  // tabs) cannot both proceed: exactly one UPDATE matches.
  // (EL-2d) An approved email: scheduled → sending, conditional on the SAME
  // approval the sender selected (two runners, or an unapprove racing the
  // send, match nothing) AND (fix round 1) on its campaign being ACTIVE at
  // this instant, in the same statement: a Pause (or "patient replied")
  // changes only the enrollment row, so without this a pause landing after
  // the sender read its rows would still send. Either way the claim's time is stamped
  // (send_claimed_at), so a send that dies after this line is later told
  // apart from one in flight, and is never re-sent without a person.
  const claimed = await db(req, (q) =>
    approved
      ? q.query(
          `UPDATE tc_messages SET status = 'sending', sent_by = $1, unsubscribe_token_hash = $4, send_claimed_at = now()
            WHERE office_id = $2 AND message_id = $3 AND status = 'scheduled' AND approved_by = $5 AND approved_at = $6
              AND EXISTS (SELECT 1 FROM tc_nurture_enrollments e WHERE e.office_id = tc_messages.office_id AND e.enrollment_id = tc_messages.enrollment_id AND e.status = 'active')
            RETURNING ${MESSAGE_COLS.join(', ')}`,
          [actor, office, messageId, unsubscribeHash, approved.approvedBy, approved.approvedAt]
        )
      : q.query(
          `UPDATE tc_messages SET status = 'sending', sent_by = $1, unsubscribe_token_hash = $4, send_claimed_at = now()
            WHERE office_id = $2 AND message_id = $3 AND status = 'draft'
            RETURNING ${MESSAGE_COLS.join(', ')}`,
          [actor, office, messageId, unsubscribeHash]
        )
  );
  if (!claimed.rows.length) {
    throw new MessagingError('MESSAGE_NOT_SENDABLE', 'This message is already being sent.');
  }
  const sending = claimed.rows[0];

  /** @type {import('./adapters').AdapterResult | null} */
  let result = null;
  /** @type {string|null} */
  let failure = null;
  let failureCode = null;
  try {
    /** @type {import('./adapters').AdapterMessage} */
    const outgoing = {
      messageId: sending.message_id,
      officeId: office,
      caseId: sending.case_id,
      channel,
      toAddress: sending.to_address,
      body: sending.body,
      subject: sending.subject ?? null,
      templateId: sending.template_id ?? null,
    };
    if (channel === 'email') {
      // Rendered HERE, from the stored row, by the one shared renderer. The
      // adapter only transports it.
      const unsubscribeUrl = acsConfig.unsubscribeUrl(/** @type {string} */ (unsubscribeToken));
      const rendered = emailContent.renderRow(sending, sessionTenantSlug(req), office, unsubscribeUrl);
      outgoing.subject = rendered.subject;
      outgoing.body = rendered.text;
      outgoing.html = rendered.html;
      outgoing.unsubscribeUrl = unsubscribeUrl;
    }
    const raw = await adapter.send(outgoing, { officeKey: office, officeName: officeNameOf(office), tenantSlug: sessionTenantSlug(req) });
    result = adapters.checkResult(raw);
    if (!result) {
      failure = 'The provider returned a response that did not confirm the hand-off.';
      failureCode = 'ADAPTER_BAD_RESPONSE';
    }
  } catch (err) {
    failure = (err && err.message ? String(err.message) : String(err)).slice(0, 2000);
    // (item 40) An adapter's own provider code (ACS_<code>, TWILIO_<code>)
    // wins over the generic SEND_FAILED it is wrapped in; before this, every
    // provider refusal surfaced as providerCode 'SEND_FAILED'.
    const extra = err && err.extra && typeof err.extra === 'object' ? err.extra : null;
    failureCode =
      (extra && typeof extra.providerCode === 'string' && extra.providerCode) || (err && err.code) || 'ADAPTER_ERROR';
  }

  if (!result) {
    const failed = await db(req, (q) =>
      q.query(
        `UPDATE tc_messages SET status = 'failed', error = $1
          WHERE office_id = $2 AND message_id = $3 AND status = 'sending'
          RETURNING ${MESSAGE_COLS.join(', ')}`,
        [failure, office, messageId]
      )
    );
    console.warn(`[messaging] send failed office=${office} message=${messageId} code=${failureCode}`);
    await auditMessage(req, 'UPDATE', 'tc_message.failed', messageId, office, 'ERROR');
    const row = failed.rows[0] || { ...sending, status: 'failed', error: failure };
    throw new MessagingError('SEND_FAILED', 'The message was not sent: ' + failure, {
      providerCode: failureCode,
      message: toMessage(row),
    });
  }

  const done = await db(req, (q) =>
    q.query(
      `UPDATE tc_messages SET status = $1, provider = $2, provider_message_id = $3, from_address = $4, sent_at = now()
        WHERE office_id = $5 AND message_id = $6 AND status = 'sending'
        RETURNING ${MESSAGE_COLS.join(', ')}`,
      [result.status, result.provider, result.providerMessageId, result.fromAddress, office, messageId]
    )
  );
  await auditMessage(req, 'UPDATE', 'tc_message.sent', messageId, office);
  return toMessage(done.rows[0]);
}

// ── email previews (item 40) ────────────────────────────────────────────────

/**
 * Render a stored email DRAFT exactly as Send would send it, except that the
 * unsubscribe link is inert (no token exists until the click).
 * @returns {Promise<{ subject: string, html: string, text: string }>}
 */
async function renderMessage(req, office, messageId) {
  const row = await db(req, (q) => loadMessage(q, office, messageId));
  if (!row) throw new MessagingError('MESSAGE_NOT_FOUND', 'Message not found');
  if (row.channel !== 'email' || row.direction !== 'outbound') {
    throw new MessagingError('MESSAGE_NOT_FOUND', 'Only an outbound email can be previewed.');
  }
  await auditMessage(req, 'READ', 'tc_email_render', messageId, office);
  return emailContent.renderRow(row, sessionTenantSlug(req), office, null);
}

/**
 * What a draft from `templateId` would look like for this case. Writes
 * nothing; the case's first name is the only case fact used.
 * @returns {Promise<{ subject: string, html: string, text: string }>}
 */
async function renderTemplateForCase(req, office, caseId, templateId) {
  const { tcCase, tpl } = await db(req, async (q) => ({
    tcCase: await loadCase(q, office, caseId),
    tpl: await loadEmailTemplate(q, office, templateId),
  }));
  if (!tcCase) throw new MessagingError('CASE_NOT_FOUND', 'Case not found');
  if (!tpl) throw new MessagingError('EMAIL_TEMPLATE_NOT_FOUND', 'Email template not found');
  const snap = emailContent.snapshotTemplate(tpl, sessionTenantSlug(req), office, {
    patientName: tcCase.patient_name,
    senderName: actorNameOf(req),
  });
  await auditMessage(req, 'READ', 'tc_email_render', caseId, office);
  return emailContent.renderRow(
    { subject: snap.subject, email_blocks: snap.blocks, email_preheader: snap.preheader, body: snap.body },
    sessionTenantSlug(req),
    office,
    null
  );
}

// ── the unsubscribe link (item 40) ──────────────────────────────────────────

/** SHA-256 hex of an unsubscribe token. The only form the database holds. */
function hashUnsubscribeToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

/** The shape every token we mint has: 32 random bytes, base64url. */
const UNSUBSCRIBE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * A patient clicked the unsubscribe link in one of our emails. The token is
 * the whole credential: it names exactly one sent email row, and that row's
 * office and address are what get opted out. Nothing in the request can name
 * an office or an address.
 *
 * Idempotent: an address already opted out (by any source) is left exactly as
 * it is, so a manual opt-out's note and attribution are never overwritten.
 *
 * Returns a coarse outcome for the caller's LOG line only. The public
 * endpoint answers every outcome with the same page.
 * @param {import('express').Request} req a request carrying the resolved tenant
 * @param {unknown} token
 * @returns {Promise<'recorded'|'already'|'no_match'|'malformed'>}
 */
async function recordUnsubscribeLink(req, token) {
  if (typeof token !== 'string' || !UNSUBSCRIBE_TOKEN_RE.test(token)) return 'malformed';
  const hash = hashUnsubscribeToken(token);
  const out = await db(req, async (q) => {
    const res = await q.query(
      `SELECT message_id, office_id, channel, to_address FROM tc_messages
        WHERE unsubscribe_token_hash = $1 AND channel = 'email' AND direction = 'outbound'`,
      [hash]
    );
    if (res.rows.length > 1) return { outcome: 'no_match' };
    // (R5) Not a patient email: perhaps a referral letter, whose link's hash
    // sits on the referral history row that records the email
    // (services/messaging/referralLetter.js). Same rule: the token names
    // exactly one sent email, and that row's office and address are opted out.
    const m = res.rows.length === 1 ? res.rows[0] : await referralEmailByToken(q, hash);
    if (!m) return { outcome: 'no_match' };
    const address = normalizeAddress('email', m.to_address);
    // MT-2b3 (ruling): FORMAT only, never the registry gate. The tenant came
    // from the link token and the office from this tenant's own row, so a
    // registry blip must not drop the opt-out. See officeGate.isOfficeKeyFormat.
    if (!address || !isOfficeKeyFormat(m.office_id)) return { outcome: 'no_match' };
    const existing = await consent.getConsentRow(q, m.office_id, 'email', address);
    if (existing && existing.state === 'opted_out') {
      return { outcome: 'already', office: m.office_id, messageId: m.message_id };
    }
    const row = await upsertConsent(q, {
      office: m.office_id,
      channel: 'email',
      address,
      state: 'opted_out',
      source: 'unsubscribe_link',
      note: null,
      updatedBy: 'system:unsubscribe_link',
    });
    // (item 47) And any running nurture enrollment on that address stops.
    const stoppedEnrollments = await nurtureHooks.onOptOut(q, {
      office: m.office_id,
      channel: 'email',
      address,
      actor: 'system:unsubscribe_link',
    });
    return {
      outcome: 'recorded',
      office: m.office_id,
      messageId: m.message_id,
      referralEventId: m.referral_event_id || null,
      planPageId: m.plan_page_id || null,
      consentId: row.consent_id,
      stoppedEnrollments,
    };
  });
  if (out.outcome === 'recorded') {
    await auditMessage(req, 'UPDATE', 'tc_contact_consent', out.consentId, out.office);
    if (out.referralEventId) {
      await auditMessage(req, 'UPDATE', 'tc_referral_event.unsubscribe_link', out.referralEventId, out.office);
    } else if (out.planPageId) {
      // (CB-P1) the patient plan page's link email.
      await auditMessage(req, 'UPDATE', 'tc_plan_page.unsubscribe_link', out.planPageId, out.office);
    } else {
      await auditMessage(req, 'UPDATE', 'tc_message.unsubscribe_link', out.messageId, out.office);
    }
    for (const id of out.stoppedEnrollments || []) {
      await auditMessage(req, 'UPDATE', 'tc_nurture_enrollment.stopped', id, out.office);
    }
  }
  return out.outcome;
}

/**
 * (R5) The referral email a token's hash names, shaped like the tc_messages
 * row recordUnsubscribeLink reads, or null. Only the rows that record an
 * email that went out (send, send_conflict, and R5b's patient_email_sent —
 * the patient's notice) carry a hash.
 * @param {{ query: Function }} q
 * @param {string} hash
 */
async function referralEmailByToken(q, hash) {
  const res = await q.query(
    `SELECT event_id, office_id, recipient_address FROM tc_referral_events
      WHERE unsubscribe_token_hash = $1 AND verb = ANY($2)`,
    [hash, ['send', 'send_conflict', 'patient_email_sent']]
  );
  if (res.rows.length > 1) return null;
  if (res.rows.length === 0) return referralPageCodeEmailByToken(q, hash);
  const e = res.rows[0];
  return {
    message_id: null,
    referral_event_id: String(e.event_id),
    office_id: e.office_id,
    channel: 'email',
    to_address: e.recipient_address,
  };
}

/**
 * (SP-1a) The secure referral page's code email a token's hash names
 * (services/messaging/referralPageCode.js), or null. Its unsubscribe hash sits
 * on the code's own row, with the office and the address it went to. Same
 * rule: the token names exactly one sent email.
 * @param {{ query: Function }} q
 * @param {string} hash
 */
async function referralPageCodeEmailByToken(q, hash) {
  const res = await q.query(
    'SELECT code_id, office_id, recipient_address FROM tc_referral_page_codes WHERE unsubscribe_token_hash = $1',
    [hash]
  );
  if (res.rows.length > 1) return null;
  if (res.rows.length === 0) return planPageEmailByToken(q, hash);
  const c = res.rows[0];
  return { message_id: null, referral_event_id: null, office_id: c.office_id, channel: 'email', to_address: c.recipient_address };
}

/**
 * (CB-P1) The patient plan page's LINK email a token's hash names
 * (services/messaging/planPageEmail.js), or null. Its unsubscribe hash sits on
 * the sent page version's own row, with the office and the address it went
 * to. Same rule: the token names exactly one sent email.
 * @param {{ query: Function }} q
 * @param {string} hash
 */
async function planPageEmailByToken(q, hash) {
  const res = await q.query(
    'SELECT page_id, office_id, recipient_address FROM tc_plan_pages WHERE unsubscribe_token_hash = $1',
    [hash]
  );
  if (res.rows.length !== 1) return null;
  const p = res.rows[0];
  return {
    message_id: null,
    referral_event_id: null,
    plan_page_id: String(p.page_id),
    office_id: p.office_id,
    channel: 'email',
    to_address: p.recipient_address,
  };
}

// ── consent writes ──────────────────────────────────────────────────────────

/**
 * Upsert a consent row. Internal: the only callers are recordOptOut (a human)
 * and recordInbound (a STOP keyword). There is deliberately no public way to
 * write `opted_in` in this slice — see RecordOptOutBody in shared/tc/messaging.ts.
 */
async function upsertConsent(q, { office, channel, address, state, source, note, updatedBy }) {
  const res = await q.query(
    `INSERT INTO tc_contact_consent (consent_id, office_id, channel, address, state, source, note, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (office_id, channel, address) DO UPDATE SET state = EXCLUDED.state, source = EXCLUDED.source,
       note = EXCLUDED.note, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
     RETURNING ${CONSENT_COLS.join(', ')}`,
    [crypto.randomUUID(), office, channel, address, state, source, note ?? null, updatedBy, new Date()]
  );
  return res.rows[0];
}

/** A TC records "the patient asked us not to contact them this way". */
async function recordOptOut(req, office, { caseId, channel, note }) {
  const actor = actorOf(req);
  const row = await db(req, async (q) => {
    const tcCase = await loadCase(q, office, caseId);
    if (!tcCase) throw new MessagingError('CASE_NOT_FOUND', 'Case not found');
    const address = addressFromCase(channel, tcCase);
    if (!address) throw noAddressError(channel);
    const consentRow = await upsertConsent(q, {
      office,
      channel,
      address,
      state: 'opted_out',
      source: 'manual',
      note: note || null,
      updatedBy: actor,
    });
    // (item 47) Any running nurture enrollment on this address is stopped too.
    const stoppedEnrollments = await nurtureHooks.onOptOut(q, { office, channel, address, actor });
    return { consentRow, stoppedEnrollments };
  });
  await auditMessage(req, 'UPDATE', 'tc_contact_consent', row.consentRow.consent_id, office);
  for (const id of row.stoppedEnrollments) {
    await auditMessage(req, 'UPDATE', 'tc_nurture_enrollment.stopped', id, office);
  }
  return toConsent(row.consentRow);
}

/** The single word an inbound body reduces to, upper-cased, or ''. */
function keywordOf(body) {
  if (typeof body !== 'string') return '';
  return body.trim().replace(/[.!\s]+$/g, '').toUpperCase();
}

/** Is this inbound body a STOP-family keyword? */
function isStopKeyword(body) {
  return STOP_KEYWORDS.includes(keywordOf(body));
}

/**
 * Which keyword family an inbound body is, if any.
 * @param {unknown} body
 * @returns {'stop'|'start'|'help'|null}
 */
function keywordFamily(body) {
  const w = keywordOf(body);
  if (STOP_KEYWORDS.includes(w)) return 'stop';
  if (START_KEYWORDS.includes(w)) return 'start';
  if (HELP_KEYWORDS.includes(w)) return 'help';
  return null;
}

/**
 * The ONE open case in this office whose phone normalizes to `from`, or null.
 * Two or more matches is ambiguity, and ambiguity is a refusal: the message
 * lands unlinked for a human, never on a coin-flip case. Only this office's
 * cases are considered; a phone means nothing across offices.
 * @returns {Promise<string|null>}
 */
async function findOpenCaseByPhone(q, office, from) {
  const res = await q.query(
    `SELECT case_id, phone FROM tc_cases
      WHERE office_id = $1 AND status = ANY($2) AND phone IS NOT NULL`,
    [office, [...contract.OPEN_CASE_STATUSES]]
  );
  const matches = res.rows.filter((r) => normalizeAddress('sms', r.phone) === from);
  return matches.length === 1 ? matches[0].case_id : null;
}

/**
 * Record an inbound message (item 39's webhook calls this). `office` must be
 * derived by the CALLER from which practice number/address received it,
 * never from the sender.
 *
 * Linking: item 38 always stored it unlinked. With `linkOpenCase` (the Twilio
 * webhook passes it), an SMS is linked to the open case whose phone matches,
 * exactly one, in this office, and otherwise lands unlinked in the inbox.
 *
 * A STOP-family body also records an opt-out for that sender. A START- or
 * HELP-family body is recorded and audited, and changes nothing.
 *
 * A provider id we already stored (a re-delivered webhook) is not stored again.
 */
async function recordInbound(
  req,
  {
    office,
    channel,
    fromAddress,
    toAddress = null,
    body,
    provider = null,
    providerMessageId = null,
    linkOpenCase = false,
  }
) {
  // MT-2b3: one of the resolved tenant's offices (platform/officeGate.js).
  if (!(await isSessionOfficeFresh(req, office))) {
    throw new Error('[messaging] recordInbound needs a frozen office key');
  }
  const from = normalizeAddress(channel, fromAddress);
  if (!from) throw new MessagingError('NO_ADDRESS', 'Inbound message has no usable sender address.');
  const family = channel === 'sms' ? keywordFamily(body) : null;
  const messageId = crypto.randomUUID();
  const out = await db(req, async (q) => {
    if (provider && providerMessageId) {
      const dup = await q.query(
        `SELECT ${MESSAGE_COLS.join(', ')} FROM tc_messages
          WHERE office_id = $1 AND provider = $2 AND provider_message_id = $3`,
        [office, provider, providerMessageId]
      );
      if (dup.rows.length) return { row: dup.rows[0], optOut: null, duplicate: true };
    }
    const caseId = linkOpenCase && channel === 'sms' ? await findOpenCaseByPhone(q, office, from) : null;
    await q.query(
      `INSERT INTO tc_messages (message_id, office_id, case_id, direction, channel, to_address, from_address,
         body, status, provider, provider_message_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [messageId, office, caseId, 'inbound', channel, toAddress, from, String(body ?? ''), 'received', provider, providerMessageId]
    );
    let optOut = null;
    if (family === 'stop') {
      optOut = await upsertConsent(q, {
        office,
        channel,
        address: from,
        state: 'opted_out',
        source: 'stop_keyword',
        note: null,
        updatedBy: 'system:inbound',
      });
    }
    // (item 47) The patient wrote back: a running nurture enrollment on a case
    // in THIS office with this number pauses for a human; a STOP stops it.
    // Matched by address rather than by the linked case, so a reply that landed
    // unlinked (two open cases share the number) still pauses both.
    const nurture = await nurtureHooks.onInboundMessage(q, {
      office,
      channel,
      fromAddress: from,
      stop: family === 'stop',
    });
    return { row: await loadMessage(q, office, messageId), optOut, nurture, duplicate: false };
  });
  if (out.duplicate) {
    return { message: toMessage(out.row), optedOut: false, duplicate: true, keyword: family };
  }
  await auditMessage(req, 'CREATE', 'tc_message', messageId, office);
  if (out.optOut) await auditMessage(req, 'UPDATE', 'tc_contact_consent', out.optOut.consent_id, office);
  for (const id of out.nurture.paused) await auditMessage(req, 'UPDATE', 'tc_nurture_enrollment.paused', id, office);
  for (const id of out.nurture.stopped) await auditMessage(req, 'UPDATE', 'tc_nurture_enrollment.stopped', id, office);
  if (family === 'start' || family === 'help') {
    // On the record, so "the patient texted START and we still would not text
    // them" is answerable from the trail. Nothing else happens.
    await auditMessage(req, 'CREATE', `tc_message.inbound_keyword.${family}`, messageId, office);
  }
  return { message: toMessage(out.row), optedOut: Boolean(out.optOut), duplicate: false, keyword: family };
}

// ── delivery reports (item 39) ──────────────────────────────────────────────

/**
 * Apply ONE provider status report to the outbound message it names.
 *
 * Idempotent and out-of-order safe: the UPDATE only matches a row whose stored
 * status ranks strictly BELOW the incoming one (twilio/status.js — the ONE
 * ladder; item 48's acs/smsStatus.js reuses it), so a
 * re-delivered or stale report changes nothing, and `delivered` is never
 * regressed. A row still `sending` (its own Send request has not finished) or
 * a draft is never touched. Office-scoped: the office comes from the callback
 * URL we signed, and another office's message id matches nothing.
 *
 * @param {import('express').Request} req a request carrying the resolved tenant
 * @param {'roland'|'valley'} office
 * @param {{ provider: string, providerMessageId: string, providerStatus: string, errorCode?: unknown }} report
 * @returns {Promise<{ outcome: 'applied'|'ignored_status'|'not_found_or_stale', status: string|null }>}
 */
async function applyStatusCallback(req, office, { provider, providerMessageId, providerStatus, errorCode = null }) {
  // (item 48) Each provider names its statuses its own way; the ladder they
  // map onto (and the conditional UPDATE below) is the same one.
  const map = provider === 'acs' ? acsSmsStatus : twilioStatus;
  const ours = map.mapStatus(providerStatus);
  if (!ours) return { outcome: 'ignored_status', status: null };
  const error = ours === 'failed' ? map.errorText(errorCode, providerStatus) : null;
  const res = await db(req, (q) =>
    q.query(
      `UPDATE tc_messages SET status = $1, error = $2
        WHERE office_id = $3 AND provider = $4 AND provider_message_id = $5 AND direction = 'outbound'
          AND status = ANY($6)
        RETURNING message_id, status`,
      [ours, error, office, provider, providerMessageId, map.replaceableBy(ours)]
    )
  );
  if (!res.rows.length) return { outcome: 'not_found_or_stale', status: ours };
  await auditMessage(
    req,
    'UPDATE',
    `tc_message.status.${ours}`,
    res.rows[0].message_id,
    office,
    ours === 'failed' ? 'ERROR' : 'SUCCESS'
  );
  return { outcome: 'applied', status: ours };
}

// ── the Nurture Outbox's Skip (item 47) ────────────────────────────────────

/**
 * A human looked at a NURTURE draft and chose not to send it: draft → skipped.
 * Logged (an audit row, plus who and when on the row) and nothing else moves:
 * the enrollment's schedule already advanced when the draft was written, so a
 * skip neither re-drafts this touch nor pulls the next one forward. Only a
 * draft the generator wrote (enrollment_id set) can be skipped; a TC's own
 * draft is discarded, not skipped.
 * @param {import('express').Request} req
 * @param {'roland'|'valley'} office
 * @param {string} messageId
 */
async function skipNurtureDraft(req, office, messageId) {
  const actor = actorOf(req);
  const row = await txn(req, async (q) => {
    const meta = await q.query(
      `SELECT message_id, status, enrollment_id FROM tc_messages WHERE office_id = $1 AND message_id = $2`,
      [office, messageId]
    );
    if (!meta.rows.length) throw new MessagingError('MESSAGE_NOT_FOUND', 'Message not found');
    if (!meta.rows[0].enrollment_id) {
      throw new MessagingError('MESSAGE_NOT_EDITABLE', 'Only a nurture draft can be skipped. Discard this one instead.');
    }
    // (EL-2c) An APPROVED email ('scheduled') can be skipped too; the reason
    // is recorded as 'manual'.
    const res = await q.query(
      `UPDATE tc_messages SET status = 'skipped', skipped_by = $1, skipped_at = now(), skip_reason = $5
        WHERE office_id = $2 AND message_id = $3 AND status = ANY($4)
        RETURNING ${MESSAGE_COLS.join(', ')}`,
      [actor, office, messageId, [...nurtureStore.WAITING_STATUSES], 'manual']
    );
    if (!res.rows.length) {
      throw new MessagingError('MESSAGE_NOT_EDITABLE', 'Only a draft can be skipped.', { status: meta.rows[0].status });
    }
    // (EL-2c) Skipping a library campaign's last waiting email finishes it.
    await nurtureStore.completeIfFinished(q, office, meta.rows[0].enrollment_id, { now: clock() });
    return res.rows[0];
  });
  await auditMessage(req, 'UPDATE', 'tc_message.skipped', messageId, office);
  return toMessage(row);
}

// ── (EL-2c) approve up front: the library campaign review actions ──────────
//
// Beau, 2026-11-25: "Nothing sends that a human has not approved word for
// word. Approved emails send on their scheduled date unless a stop condition
// fires." These actions APPROVE, UNAPPROVE, RESCHEDULE. NONE OF THEM SENDS:
// none calls sendMessage or an adapter, and an approved ('scheduled') email
// is not even sendable by a click (sendMessage takes drafts only). It waits;
// the automatic sender is EL-2d.
//
// Every action: the office comes from the MESSAGE ROW (a row of the other
// office is 409 OFFICE_MISMATCH — `?office=` only ever refuses); the actor is
// the request's SSO identity; every change is a CONDITIONAL UPDATE on the
// status it expects, so a double click changes the row once; every change is
// audited (ids only, never PHI).

/** Run `fn(client)` in ONE transaction on the caller's tenant database. */
function txn(req, fn) {
  return tenantDb.withTenantDb(req, async (pool) => {
    if (typeof pool.connect !== 'function') return fn(pool);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // the original error is the one worth surfacing
      }
      throw err;
    } finally {
      client.release();
    }
  });
}

// (EL-2d) send_claimed_at: when a send was claimed, so a row stuck in
// 'sending' can be shown as "needs review" (1796500000000_tc_messages_send_claim.js).
const NURTURE_MESSAGE_COLS = [...MESSAGE_COLS, 'enrollment_id', 'touch_key', 'consent_blocked_hint', 'send_claimed_at'];

/** "Mon–Fri 9:00 AM–4:00 PM office time" */
const SEND_WINDOW_WORDS = 'Monday to Friday, 9:00 AM to 4:00 PM office time';

/** A message row by id; its OFFICE must be the asserted one. */
async function loadOwnedNurtureMessage(q, office, messageId) {
  const res = await q.query(`SELECT ${NURTURE_MESSAGE_COLS.join(', ')} FROM tc_messages WHERE message_id = $1`, [
    messageId,
  ]);
  if (!res.rows.length) throw new MessagingError('MESSAGE_NOT_FOUND', 'Message not found');
  const m = res.rows[0];
  if (m.office_id !== office) {
    throw new MessagingError('OFFICE_MISMATCH', 'That message belongs to the other office. Switch offices to work on it.');
  }
  return m;
}

/**
 * The library enrollment a message belongs to, and its sequence. Refuses a
 * message that is not a library campaign email.
 */
async function libraryCampaignOf(q, m) {
  if (m.direction !== 'outbound' || !m.enrollment_id || !isLibraryEmailRow(m)) {
    throw new MessagingError(
      'MESSAGE_NOT_APPROVABLE',
      'Only an email of a patient email library campaign can be approved ahead. Send this one by hand instead.'
    );
  }
  const e = await nurtureStore.loadEnrollment(q, m.office_id, m.enrollment_id);
  if (!e || !e.library_procedure_id) {
    throw new MessagingError('MESSAGE_NOT_APPROVABLE', 'This email no longer belongs to a library campaign.');
  }
  return { e, steps: nurtureStore.stepsOf(e) };
}

/**
 * The send-time a campaign email counts at for the caps: a waiting email at
 * its planned time (none if it was never planned), anything that went out at
 * when it was sent (or written). Skipped emails never left and do not count.
 */
function capTimeOf(r) {
  if (r.status === 'skipped') return null;
  if (nurtureStore.WAITING_STATUSES.includes(r.status)) return nurtureStore.dateOrNull(r.scheduled_for);
  return nurtureStore.dateOrNull(r.sent_at) || nurtureStore.dateOrNull(r.created_at);
}

/**
 * RE-PLAN THE LATE EMAILS of one library campaign forward from now
 * (engine.replanForward): when its first waiting email's planned time has
 * passed (or was never set), every waiting email is re-anchored on today,
 * keeping their order and gaps and the caps against what already went out.
 * Approvals are KEPT — the text did not change, only the date. Used by a late
 * Approve and by Resume. Returns the ids whose time moved.
 * @returns {Promise<string[]>}
 */
async function replanLateEmails(q, office, e, now) {
  const steps = nurtureStore.stepsOf(e);
  const rows = await nurtureStore.messagesOfEnrollments(q, office, [e.enrollment_id]);
  const waiting = rows
    .filter((r) => nurtureStore.WAITING_STATUSES.includes(r.status))
    .map((r) => ({ r, i: nurtureStore.stepIndexOf(steps, r.touch_key) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i);
  const fixed = rows
    .filter((r) => !nurtureStore.WAITING_STATUSES.includes(r.status))
    .map(capTimeOf)
    .filter(Boolean);
  const times = nurtureEngine.replanForward({
    tz: nurtureCfg.timezone(),
    now,
    pending: waiting.map((x) => ({ day: steps[x.i].day, time: nurtureStore.dateOrNull(x.r.scheduled_for) })),
    fixed,
  });
  if (!times) return [];
  const moved = [];
  for (let k = 0; k < waiting.length; k++) {
    const before = nurtureStore.dateOrNull(waiting[k].r.scheduled_for);
    if (before && before.getTime() === times[k].getTime()) continue;
    const res = await q.query(
      `UPDATE tc_messages SET scheduled_for = $3
        WHERE office_id = $1 AND message_id = $2 AND status = ANY($4)
        RETURNING message_id`,
      [office, waiting[k].r.message_id, times[k].toISOString(), [...nurtureStore.WAITING_STATUSES]]
    );
    if (res.rows.length) moved.push(waiting[k].r.message_id);
  }
  return moved;
}

/** Refuse an approval that could never be sent as it stands. */
function assertApprovable(m) {
  if (!m.to_address) {
    throw new MessagingError(
      'NO_ADDRESS',
      "This email has no address: the case had no email when it was written. Add one to the case and start the campaign again."
    );
  }
  if (!(m.subject && String(m.subject).trim())) {
    throw new MessagingError('SUBJECT_REQUIRED', 'An email needs a subject. Edit it and add one before approving.');
  }
}

/** The campaign must be running for its emails to be approved. */
function assertActive(e) {
  if (e.status !== 'active') {
    throw new MessagingError(
      'ENROLLMENT_NOT_ACTIVE',
      `This campaign is ${e.status}, so its emails can't be approved${e.status === 'paused' ? ' until it is resumed' : ''}.`,
      { enrollmentStatus: e.status }
    );
  }
}

/**
 * APPROVE one library campaign email word for word: draft → scheduled, with
 * who and when. A planned time already past (or never set) is re-planned
 * forward first (replanLateEmails), and the email comes back with its new
 * time. NOTHING IS SENT: an approved email waits.
 * @returns {Promise<{ message: object, replanned: number }>}
 */
async function approveNurtureEmail(req, office, messageId) {
  const actor = actorOf(req);
  const now = clock();
  const out = await txn(req, async (q) => {
    const m = await loadOwnedNurtureMessage(q, office, messageId);
    const { e } = await libraryCampaignOf(q, m);
    if (m.status !== 'draft') {
      throw new MessagingError(
        'MESSAGE_NOT_APPROVABLE',
        m.status === 'scheduled' ? 'This email is already approved.' : `This email is ${m.status}, so it can't be approved.`,
        { status: m.status }
      );
    }
    assertActive(e);
    assertApprovable(m);
    const planned = nurtureStore.dateOrNull(m.scheduled_for);
    const moved = !planned || planned.getTime() < now.getTime() ? await replanLateEmails(q, m.office_id, e, now) : [];
    const res = await q.query(
      `UPDATE tc_messages SET status = 'scheduled', approved_by = $3, approved_at = $4
        WHERE office_id = $1 AND message_id = $2 AND status = 'draft'
        RETURNING ${MESSAGE_COLS.join(', ')}`,
      [m.office_id, messageId, actor, now.toISOString()]
    );
    if (!res.rows.length) throw new MessagingError('MESSAGE_NOT_APPROVABLE', 'This email is already approved.');
    return { row: res.rows[0], moved: moved.filter((id) => id !== messageId), office: m.office_id };
  });
  await auditMessage(req, 'UPDATE', 'tc_message.approved', messageId, out.office);
  for (const id of out.moved) await auditMessage(req, 'UPDATE', 'tc_message.replanned', id, out.office);
  return { message: toMessage(out.row), replanned: out.moved.length };
}

/**
 * APPROVE EVERY DRAFT of one library campaign, in ONE transaction: all of them
 * or none (a draft that could not be approved refuses the whole request, and
 * says which step). One audit row per approved email. Returns the count — a
 * second click finds no drafts and approves 0.
 * @returns {Promise<{ approved: number, enrollmentId: string, office: string }>}
 */
async function approveAllNurtureEmails(req, office, enrollmentId) {
  const actor = actorOf(req);
  const now = clock();
  const out = await txn(req, async (q) => {
    const res = await q.query(
      `SELECT ${nurtureStore.ENROLLMENT_COLS.join(', ')} FROM tc_nurture_enrollments WHERE enrollment_id = $1`,
      [enrollmentId]
    );
    if (!res.rows.length) throw new MessagingError('ENROLLMENT_NOT_FOUND', 'Campaign not found');
    const e = res.rows[0];
    if (e.office_id !== office) {
      throw new MessagingError('OFFICE_MISMATCH', 'That campaign belongs to the other office. Switch offices to work on it.');
    }
    if (!e.library_procedure_id) {
      throw new MessagingError(
        'MESSAGE_NOT_APPROVABLE',
        'Only a patient email library campaign can be approved ahead. Send this campaign\'s drafts by hand.'
      );
    }
    assertActive(e);
    const steps = nurtureStore.stepsOf(e);
    const drafts = (
      await q.query(
        `SELECT ${NURTURE_MESSAGE_COLS.join(', ')} FROM tc_messages
          WHERE office_id = $1 AND enrollment_id = $2 AND status = 'draft' ORDER BY created_at`,
        [e.office_id, e.enrollment_id]
      )
    ).rows;
    for (const d of drafts) {
      try {
        if (!isLibraryEmailRow(d)) throw new MessagingError('MESSAGE_NOT_APPROVABLE', 'Not a library email.');
        assertApprovable(d);
      } catch (err) {
        if (err instanceof MessagingError) {
          const step = nurtureStore.stepIndexOf(steps, d.touch_key) + 1;
          throw new MessagingError(err.code, `Email ${step} of ${steps.length}: ${err.message} Nothing was approved.`, {
            messageId: d.message_id,
          });
        }
        throw err;
      }
    }
    if (!drafts.length) return { ids: [], moved: [], e };
    const late = drafts.some((d) => {
      const t = nurtureStore.dateOrNull(d.scheduled_for);
      return !t || t.getTime() < now.getTime();
    });
    const moved = late ? await replanLateEmails(q, e.office_id, e, now) : [];
    const ids = [];
    for (const d of drafts) {
      const u = await q.query(
        `UPDATE tc_messages SET status = 'scheduled', approved_by = $3, approved_at = $4
          WHERE office_id = $1 AND message_id = $2 AND status = 'draft'
          RETURNING message_id`,
        [e.office_id, d.message_id, actor, now.toISOString()]
      );
      if (u.rows.length) ids.push(d.message_id);
    }
    return { ids, moved: moved.filter((id) => !ids.includes(id)), e };
  });
  for (const id of out.ids) await auditMessage(req, 'UPDATE', 'tc_message.approved', id, office);
  for (const id of out.moved) await auditMessage(req, 'UPDATE', 'tc_message.replanned', id, office);
  return { approved: out.ids.length, enrollmentId: out.e.enrollment_id, office: out.e.office_id };
}

/** UNAPPROVE: scheduled → draft, approval cleared. The planned time stays. Always allowed (the safe direction). */
async function unapproveNurtureEmail(req, office, messageId) {
  const out = await txn(req, async (q) => {
    const m = await loadOwnedNurtureMessage(q, office, messageId);
    await libraryCampaignOf(q, m);
    const res = await q.query(
      `UPDATE tc_messages SET status = 'draft', approved_by = $3, approved_at = $4
        WHERE office_id = $1 AND message_id = $2 AND status = 'scheduled'
        RETURNING ${MESSAGE_COLS.join(', ')}`,
      [m.office_id, messageId, null, null]
    );
    if (!res.rows.length) {
      throw new MessagingError('MESSAGE_NOT_APPROVABLE', 'Only an approved email can be unapproved.', { status: m.status });
    }
    return { row: res.rows[0], office: m.office_id };
  });
  await auditMessage(req, 'UPDATE', 'tc_message.unapproved', messageId, out.office);
  return toMessage(out.row);
}

/**
 * RESCHEDULE one waiting library email (draft or approved) to a date and time
 * in OFFICE time. Refused, naming the rule, when the new time is in the past
 * (TIME_IN_PAST), outside the send window (OUTSIDE_SEND_WINDOW), out of the
 * sequence's order (OUT_OF_ORDER), or would break a hard cap against the
 * campaign's other emails (CAP_WOULD_EXCEED). An approval is kept: the text
 * did not change. The same time twice changes nothing the second time.
 * @param {{ date: string, time: string }} input
 */
async function rescheduleNurtureEmail(req, office, messageId, input) {
  const now = clock();
  const tz = nurtureCfg.timezone();
  const [hh, mm] = input.time.split(':').map(Number);
  const at = nurtureEngine.localInstant(tz, input.date, hh * 60 + mm);
  const out = await txn(req, async (q) => {
    const m = await loadOwnedNurtureMessage(q, office, messageId);
    const { e, steps } = await libraryCampaignOf(q, m);
    if (!nurtureStore.WAITING_STATUSES.includes(m.status)) {
      throw new MessagingError('MESSAGE_NOT_APPROVABLE', `This email is ${m.status}, so its date can't change.`, {
        status: m.status,
      });
    }
    if (e.status === 'stopped' || e.status === 'completed') {
      throw new MessagingError('ENROLLMENT_NOT_ACTIVE', `This campaign is ${e.status}.`, { enrollmentStatus: e.status });
    }
    if (Number.isNaN(at.getTime())) throw new MessagingError('OUTSIDE_SEND_WINDOW', 'That is not a date and time.');
    if (at.getTime() < now.getTime()) {
      throw new MessagingError('TIME_IN_PAST', 'That time has already passed. Pick a time from now on.');
    }
    if (!nurtureEngine.isInSendWindow(tz, at)) {
      throw new MessagingError('OUTSIDE_SEND_WINDOW', `Library emails go out ${SEND_WINDOW_WORDS}. Pick a time inside it.`, {
        rule: 'send_window',
      });
    }
    const before = nurtureStore.dateOrNull(m.scheduled_for);
    if (before && before.getTime() === at.getTime()) return { row: m, office: m.office_id, changed: false };

    // A PERSON moving one email: the window, the sequence's ORDER and the hard
    // caps — deliberately NOT the planner's sequence-gap rule (engine.planTimes).
    // A person may tighten two emails down to the 48-hour cap on purpose.
    const mine = nurtureStore.stepIndexOf(steps, m.touch_key);
    const rows = await nurtureStore.messagesOfEnrollments(q, m.office_id, [e.enrollment_id]);
    const others = rows
      .filter((r) => r.message_id !== messageId)
      .map((r) => ({ i: nurtureStore.stepIndexOf(steps, r.touch_key), t: capTimeOf(r) }))
      .filter((x) => x.t);
    const prev = others.filter((x) => x.i >= 0 && x.i < mine).sort((a, b) => b.i - a.i)[0];
    const next = others.filter((x) => x.i > mine).sort((a, b) => a.i - b.i)[0];
    if ((prev && at.getTime() <= prev.t.getTime()) || (next && at.getTime() >= next.t.getTime())) {
      const which = prev && at.getTime() <= prev.t.getTime() ? `after email ${prev.i + 1}` : `before email ${next.i + 1}`;
      throw new MessagingError(
        'OUT_OF_ORDER',
        `Email ${mine + 1} has to go ${which} — the campaign keeps its order. Move that one first, or pick another time.`,
        { rule: 'sequence_order' }
      );
    }
    const v = nurtureEngine.capViolation(tz, [...others.map((x) => x.t), at]);
    if (v) {
      throw new MessagingError('CAP_WOULD_EXCEED', `That time would break the rule of ${v.rule}.`, { rule: v.code });
    }
    const res = await q.query(
      `UPDATE tc_messages SET scheduled_for = $3
        WHERE office_id = $1 AND message_id = $2 AND status = ANY($4)
        RETURNING ${MESSAGE_COLS.join(', ')}`,
      [m.office_id, messageId, at.toISOString(), [...nurtureStore.WAITING_STATUSES]]
    );
    if (!res.rows.length) throw new MessagingError('MESSAGE_NOT_APPROVABLE', 'This email changed while you were editing it.');
    return { row: res.rows[0], office: m.office_id, changed: true };
  });
  if (out.changed) await auditMessage(req, 'UPDATE', 'tc_message.rescheduled', messageId, out.office);
  return toMessage(out.row);
}

/**
 * (EL-2c) After a person SENT a library campaign email by hand (the ordinary
 * Send route), finish the campaign if that was its last waiting email. Never
 * throws: the send already happened and its result stands; a failure here is
 * logged and the nightly sweep finishes the campaign instead.
 */
async function settleNurtureAfterSend(req, office, messageId) {
  try {
    await txn(req, async (q) => {
      const r = await q.query(`SELECT enrollment_id FROM tc_messages WHERE office_id = $1 AND message_id = $2`, [
        office,
        messageId,
      ]);
      const enrollmentId = r.rows.length ? r.rows[0].enrollment_id : null;
      if (enrollmentId) await nurtureStore.completeIfFinished(q, office, enrollmentId, { now: clock() });
    });
  } catch (err) {
    console.warn(`[messaging] nurture settle after send failed office=${office} message=${messageId}: ${(err && err.message) || err}`);
  }
}

/**
 * (EL-2d) Is this row stuck in 'sending' — claimed long enough ago that no
 * live send can still be holding it? A row with no claim time (claimed before
 * 1796500000000) is stuck by definition: nothing live predates the column.
 * @param {Record<string, any>} r a NURTURE_MESSAGE_COLS row
 * @param {Date} now
 */
function isStuckSending(r, now) {
  if (r.status !== 'sending') return false;
  const at = nurtureStore.dateOrNull(r.send_claimed_at);
  return !at || now.getTime() - at.getTime() >= nurtureSendCfg.NEEDS_REVIEW_AFTER_MS;
}

/**
 * (EL-2d) A PERSON SETTLES A STUCK SEND. A library campaign email left in
 * 'sending' (the process died between the claim and the provider's answer)
 * may or may not have gone out, so nothing re-sends it on its own. Only a row
 * that is stuck (isStuckSending) can be settled — a send in flight cannot.
 *   mark_sent   it did go out (the person checked): sending → sent, at the
 *               claim time (the best evidence of when). No provider id is
 *               invented.
 *   send_again  it did not: sending → draft, the approval and the claim
 *               cleared, so a person approves it again or sends it by hand —
 *               the ordinary Send, which carries the same message id to the
 *               email service (its Operation-Id), so an email that DID reach
 *               the service is not delivered twice.
 * Either way the campaign is settled if that was its last open email, and the
 * change is audited (ids only) with the state it replaced.
 * @param {import('express').Request} req
 * @param {'roland'|'valley'} office
 * @param {string} messageId
 * @param {'mark_sent'|'send_again'} action
 */
async function resolveStuckNurtureEmail(req, office, messageId, action) {
  actorOf(req);
  const now = clock();
  const out = await txn(req, async (q) => {
    const m = await loadOwnedNurtureMessage(q, office, messageId);
    await libraryCampaignOf(q, m);
    if (!isStuckSending(m, now)) {
      throw new MessagingError(
        'MESSAGE_NOT_STUCK',
        m.status === 'sending'
          ? 'This email is being sent right now. Refresh in a minute.'
          : `This email is ${m.status}, so there is nothing to review.`,
        { status: m.status }
      );
    }
    const res =
      action === 'mark_sent'
        ? await q.query(
            `UPDATE tc_messages SET status = 'sent', sent_at = $3
              WHERE office_id = $1 AND message_id = $2 AND status = 'sending'
              RETURNING ${MESSAGE_COLS.join(', ')}`,
            [m.office_id, messageId, m.send_claimed_at ?? now.toISOString()]
          )
        : await q.query(
            // One parameter per column: Postgres types each $n once, and a
            // NULL shared by a text and a timestamptz column is refused.
            `UPDATE tc_messages SET status = 'draft', approved_by = $3, approved_at = $4, sent_by = $5, unsubscribe_token_hash = $6, send_claimed_at = $7
              WHERE office_id = $1 AND message_id = $2 AND status = 'sending'
              RETURNING ${MESSAGE_COLS.join(', ')}`,
            [m.office_id, messageId, null, null, null, null, null]
          );
    if (!res.rows.length) throw new MessagingError('MESSAGE_NOT_STUCK', 'This email changed while you were looking at it.');
    if (action === 'mark_sent') await nurtureStore.completeIfFinished(q, m.office_id, m.enrollment_id, { now });
    return { row: res.rows[0], office: m.office_id };
  });
  await audit(req, {
    action: 'UPDATE',
    resourceType: action === 'mark_sent' ? 'tc_message.review_marked_sent' : 'tc_message.review_send_again',
    resourceId: messageId,
    result: 'SUCCESS',
    office: out.office,
    priorState: 'sending',
  });
  return toMessage(out.row);
}

// ── the "new text" badge (item 39) ──────────────────────────────────────────

/** Cap on the badge count; the nav shows "99+" past it. */
const UNSEEN_CAP = 100;

/**
 * How many received texts nobody has looked at yet, in this office. A COUNT,
 * not content: no address or body leaves, so it is not audited per poll (it
 * rides the nav's existing refresh, and auditing every tick would bury the
 * trail).
 * @returns {Promise<number>}
 */
async function countUnseen(req, office) {
  const res = await db(req, (q) =>
    q.query(
      `SELECT message_id FROM tc_messages
        WHERE office_id = $1 AND direction = 'inbound' AND status = 'received' AND seen_at IS NULL
        LIMIT ${UNSEEN_CAP}`,
      [office]
    )
  );
  return res.rows.length;
}

/** Unseen received texts that DID link to a case, newest first (the Texts page). */
async function listUnseenOnCases(req, office) {
  const rows = await db(req, (q) =>
    q.query(
      `SELECT ${MESSAGE_COLS.join(', ')} FROM tc_messages
        WHERE office_id = $1 AND direction = 'inbound' AND status = 'received' AND seen_at IS NULL
          AND case_id IS NOT NULL
        ORDER BY created_at DESC LIMIT 200`,
      [office]
    )
  );
  await auditMessage(req, 'READ', 'tc_message_inbox', null, office);
  return rows.rows.map(toMessage);
}

/**
 * Mark received texts as seen: one case's thread (`caseId`), or every
 * unlinked inbox text (`caseId` null). Returns how many changed.
 * @param {import('express').Request} req
 * @param {'roland'|'valley'} office
 * @param {string|null} caseId
 * @returns {Promise<number>}
 */
async function markSeen(req, office, caseId) {
  const actor = actorOf(req);
  const res = await db(req, (q) =>
    caseId
      ? q.query(
          `UPDATE tc_messages SET seen_at = now(), seen_by = $1
            WHERE office_id = $2 AND case_id = $3 AND direction = 'inbound' AND seen_at IS NULL
            RETURNING message_id`,
          [actor, office, caseId]
        )
      : q.query(
          `UPDATE tc_messages SET seen_at = now(), seen_by = $1
            WHERE office_id = $2 AND case_id IS NULL AND direction = 'inbound' AND seen_at IS NULL
            RETURNING message_id`,
          [actor, office]
        )
  );
  if (res.rows.length) await auditMessage(req, 'UPDATE', 'tc_message.seen', caseId, office);
  return res.rows.length;
}

module.exports = {
  MESSAGE_COLS,
  CONSENT_COLS,
  toMessage,
  STOP_KEYWORDS,
  listMessages,
  listInbox,
  getChannelReadiness,
  draftMessage,
  editDraft,
  discardMessage,
  sendMessage,
  renderMessage,
  renderTemplateForCase,
  recordUnsubscribeLink,
  hashUnsubscribeToken,
  UNSUBSCRIBE_TOKEN_RE,
  recordOptOut,
  recordInbound,
  applyStatusCallback,
  skipNurtureDraft,
  // (EL-2c) approve up front — none of these sends
  NURTURE_MESSAGE_COLS,
  approveNurtureEmail,
  approveAllNurtureEmails,
  unapproveNurtureEmail,
  rescheduleNurtureEmail,
  replanLateEmails,
  settleNurtureAfterSend,
  // EL-2d
  isStuckSending,
  resolveStuckNurtureEmail,
  isLibraryEmailRow,
  countUnseen,
  listUnseenOnCases,
  markSeen,
  UNSEEN_CAP,
  isStopKeyword,
  keywordFamily,
  START_KEYWORDS,
  HELP_KEYWORDS,
  setClockForTests,
  resetClock,
};
