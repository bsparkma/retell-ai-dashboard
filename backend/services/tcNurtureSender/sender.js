'use strict';

/**
 * THE SCHEDULED NURTURE SENDER — one office, one pass (EL-2d).
 *
 * THE RULING (Beau, 2026-11-25): "Nothing sends that a human has not approved
 * word for word. An approved campaign email sends on its scheduled date unless
 * a stop condition fires." EL-2c lets a TC approve a library campaign's emails
 * up front (tc_messages status 'scheduled', approved_by, approved_at,
 * scheduled_for). This pass sends the ones whose time has come.
 *
 * WHAT IT NEVER DOES
 *   - send anything a person did not approve: it only selects 'scheduled'
 *     rows, and the send itself (messaging.sendMessage with `approved`) is
 *     conditional on the row still carrying THE SAME approval;
 *   - render, edit or personalize: the bytes that go out are the stored
 *     approved subject and body, wrapped by the one shared renderer in the
 *     office's footer and a fresh unsubscribe link — exactly what a click on
 *     Send does;
 *   - send by any path but messaging.sendMessage: no adapter, no ACS client
 *     (messagingGuards.test.js pins this module as sendMessage's one
 *     non-route caller, with `approved`, once);
 *   - re-send a row stuck in 'sending', retry a failure, or skip for a cap or
 *     the clock: a cap DEFERS (the row waits for the next run), the window
 *     makes it WAIT, a failure is 'failed' and stays failed;
 *   - read or write Open Dental, call an AI model, or send a text: email rows
 *     only — a 'scheduled' SMS row is left untouched and counted;
 *   - log or audit PHI: counts and resource ids only.
 *
 * FOR EACH DUE ROW, oldest first, at send time, in this order:
 *   1. the enrollment is active. Paused → the row waits. Stopped (or gone
 *      'completed' with a row still waiting) → the existing stop rule
 *      (store.cancelWaiting) skips it with the existing reason.
 *   2. the case is not terminal → the existing rule (hooks.stopForTerminalCase)
 *      stops the campaign and skips its rows with 'case_terminal'.
 *   3. the row is still as approved, and aimed at the case's current email.
 *      If not (address changed, no case) it is left EXACTLY as approved and
 *      surfaced to a person (sendProblemOf, shown on the screens) — never a
 *      silent skip.
 *   4. the hard caps (contract.NURTURE_CAPS, engine.capCheck), counting every
 *      message that went out on this case — by hand or automatically, email
 *      or text — and, for the per-enrollment maximum, this campaign's own. A
 *      cap DEFERS: the row waits, and the next run asks again.
 *   Then the one send path — the messaging service's sendMessage, given the
 *   approval it selected (`approved`) — whose gates are authoritative (audit first, consent / unsubscribe, address, the email
 *   channel, the subject, the conditional claim, the adapter). Its refusals:
 *     CONSENT_OPTED_OUT     the row is skipped 'opted_out' and the campaign
 *                           stops (the existing opt-out behaviour)
 *     ADDRESS_CHANGED / NO_ADDRESS / SUBJECT_REQUIRED
 *                           left as approved, surfaced (as step 3)
 *     MESSAGE_NOT_SENDABLE  someone changed it first (unapprove / edit / a
 *                           second runner won the claim): nothing sent
 *     FEATURE_DISABLED      the email channel went off: the office stops for
 *                           this run, the row waits
 *     SEND_FAILED           the row says what happened: 'failed' (transport,
 *                           terminal, never retried) — or still 'scheduled'
 *                           (nothing was attempted: the office stops for this
 *                           run and the next run asks again)
 *
 * ONE ROW'S FAILURE NEVER STOPS THE OTHERS: each row has its own try. A failed
 * read of the office's rows fails that office closed for this run.
 *
 * THE SYSTEM ACTOR. A scheduled job has no request, so it builds one: the
 * tenant the scheduler resolved from the registry (never client input), the
 * office it is running, and the actor 'system:nurture-sender'. No gate reads
 * anything else from a request, so none is weakened: consent, the channel and
 * the address are all decided from the stored row and case.
 */

const contract = require('../../tc/contract.gen.cjs');
const tenantDb = require('../../platform/tenantDb');
const { audit } = require('../../platform/audit');
const messaging = require('../messaging');
const { MessagingError } = require('../messaging/errors');
const { addressFromCase } = require('../messaging/address');
const store = require('../tcNurture/store');
const hooks = require('../tcNurture/hooks');
const engine = require('../tcNurture/engine');
const sendCfg = require('../../config/tcNurtureSend');
const { sendWindowAt, localDayStart } = require('./window');

const TERMINAL = new Set(contract.TERMINAL_CASE_STATUSES);
const ACTOR = sendCfg.SENDER_ACTOR;

/** How many due rows one pass looks at, at most (sends are capped separately). */
const SCAN_MAX = sendCfg.PER_RUN_MAX * 8;

/** Statuses that count against the caps: it went out, or may have (in flight / stuck). */
const COUNTED_STATUSES = Object.freeze(['queued', 'sent', 'delivered', 'sending']);

/** The tc_messages columns this pass reads about a due row. No SELECT *. */
const DUE_COLS = [
  'message_id',
  'office_id',
  'case_id',
  'enrollment_id',
  'direction',
  'channel',
  'to_address',
  'template_id',
  'status',
  'scheduled_for',
  'approved_by',
  'approved_at',
  'created_at',
];

/** A Date from a timestamp value, or null. */
function dateOf(v) {
  return store.dateOrNull(v);
}

/**
 * The request a scheduled job acts under. The tenant is the scheduler's
 * registry-resolved tenant; the actor is not a person.
 * @param {{ tenant_id: string, slug?: string|null }} tenant
 */
function systemRequest(tenant) {
  return Object.freeze({
    tenant: Object.freeze({ id: tenant.tenant_id, slug: tenant.slug ?? null, modules: Object.freeze(['tc']), clinics: [] }),
    user: Object.freeze({ email: ACTOR }),
    originalUrl: '/scheduled/tc-nurture-sender',
    ip: null,
  });
}

/** Run `fn(client)` in ONE transaction on the tenant database. */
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

/**
 * Why an APPROVED email cannot be sent as it stands, or null. Pure; read by
 * the sender (step 3) and by the Nurture screens, so both say the same thing.
 * @param {{ case_id?: string|null, to_address?: string|null, channel?: string }} row
 * @param {Record<string, any>|null} tcCase its case (this office), or null
 * @returns {'address_changed'|'no_case'|null}
 */
function sendProblemOf(row, tcCase) {
  if (!row.case_id || !tcCase) return 'no_case';
  const current = addressFromCase(/** @type {'email'} */ (row.channel || 'email'), tcCase);
  if (!row.to_address || current !== row.to_address) return 'address_changed';
  return null;
}

/** The skip reason an enrollment's stop maps to (tc_messages_skip_reason_check's vocabulary). */
function skipReasonFor(stopReason) {
  if (stopReason === 'case_terminal' || stopReason === 'opted_out') return stopReason;
  return 'stopped_by_user';
}

/**
 * Would sending `row` now break a hard cap? Counts every message that went out
 * on the case (any channel, by hand or automatically; a row in flight or
 * stuck counts at its claim) for the rolling-7-day and minimum-gap caps, and
 * this campaign's own for the per-enrollment maximum.
 * @returns {Promise<null|'MIN_GAP'|'MAX_PER_7_DAYS'|'MAX_PER_ENROLLMENT'>}
 */
async function capBreach(q, office, row, tz, now) {
  const res = await q.query(
    `SELECT message_id, enrollment_id, status, sent_at, send_claimed_at, created_at FROM tc_messages
      WHERE office_id = $1 AND case_id = $2 AND direction = 'outbound' AND status = ANY($3)`,
    [office, row.case_id, [...COUNTED_STATUSES]]
  );
  const caps = contract.NURTURE_CAPS;
  const mine = res.rows.filter((r) => r.enrollment_id === row.enrollment_id).length;
  if (mine >= caps.maxTouchesPerEnrollment) return 'MAX_PER_ENROLLMENT';
  // Only the last 8 local days can matter to the 7-day and gap rules; a long
  // hand-sent history must not read as "12 touches in this enrollment".
  /** @type {Date[]} */
  const times = [];
  for (const r of res.rows) {
    const t = dateOf(r.sent_at) || dateOf(r.send_claimed_at) || dateOf(r.created_at);
    if (t && engine.localDaysBetween(tz, t, now) <= 7) times.push(t);
  }
  const check = engine.capCheck({ tz, now, priorTouches: times });
  return check.ok ? null : check.code;
}

/**
 * Stop ONE campaign because the patient opted out — the existing opt-out
 * behaviour (hooks.onOptOut) for this enrollment: stopped 'opted_out', every
 * waiting email skipped 'opted_out', one timeline event.
 * @returns {Promise<string[]>} the message ids skipped
 */
async function stopOptedOut(q, office, e, now) {
  const row = await store.transition(q, office, e.enrollment_id, {
    from: ['active', 'paused'],
    to: 'stopped',
    stopReason: contract.NURTURE_STOP_OPTED_OUT,
    nextTouchDueAt: null,
  });
  const cancelled = await store.cancelWaiting(q, office, e.enrollment_id, { reason: 'opted_out', actor: ACTOR });
  if (row) {
    await store.insertEvent(q, {
      office,
      caseId: e.case_id,
      type: 'nurture_stopped',
      description: `${store.trackLabel(e.track_key)} stopped: the patient opted out of email${store.cancelledSuffix(cancelled.length)}`,
      actor: ACTOR,
      ts: now,
    });
  }
  return cancelled;
}

/**
 * (fix round 1) The enrollment's status and its case's status AS THEY ARE
 * NOW — one small office-scoped read just before a send. Null when the
 * enrollment is gone.
 * @returns {Promise<{ status: string, stop_reason: string|null, case_status: string|null }|null>}
 */
async function freshStateOf(req, office, enrollmentId) {
  const r = await tenantDb.withTenantDb(req, (q) =>
    q.query(
      `SELECT e.status, e.stop_reason, c.status AS case_status
         FROM tc_nurture_enrollments e
         LEFT JOIN tc_cases c ON c.office_id = e.office_id AND c.case_id = e.case_id
        WHERE e.office_id = $1 AND e.enrollment_id = $2`,
      [office, enrollmentId]
    )
  );
  return r.rows.length ? r.rows[0] : null;
}

/**
 * Steps 1 and 2 for one row: is its campaign still running and its case still
 * open? When not, does what the existing rules say — paused waits (nothing
 * written), stopped skips with the existing reason, a terminal case stops the
 * campaign — counts it, and returns true (do not send). Run on the pass's
 * snapshot and again on the fresh re-read just before the send.
 * @param {Record<string, any>} e the enrollment (status / stop_reason as of the read)
 * @param {string|null} caseStatus
 */
async function settledWithoutSend(req, office, e, caseStatus, out, now) {
  if (e.status === 'paused') {
    out.paused += 1;
    return true;
  }
  if (e.status !== 'active') {
    if (e.status === 'stopped') {
      const ids = await txn(req, (q) =>
        store.cancelWaiting(q, office, e.enrollment_id, { reason: skipReasonFor(e.stop_reason), actor: ACTOR })
      );
      out.skipped += ids.length;
      await auditIds(req, office, 'tc_message.skipped', ids);
    } else {
      out.problems += 1; // 'completed' with a waiting row: left alone, counted
    }
    return true;
  }
  if (caseStatus && TERMINAL.has(caseStatus)) {
    const stopped = await txn(req, (q) =>
      hooks.stopForTerminalCase(q, { office, caseId: e.case_id, newStatus: caseStatus, actor: ACTOR, now })
    );
    out.skipped += 1;
    await auditIds(req, office, 'tc_nurture_enrollment.stop', stopped);
    return true;
  }
  return false;
}

/** Audit rows for what the pass changed. Ids only. A failed write is logged, not thrown (the change stands). */
async function auditIds(req, office, resourceType, ids, extra = {}) {
  for (const id of ids) {
    try {
      await audit(req, { action: 'UPDATE', resourceType, resourceId: id, result: 'SUCCESS', office, ...extra });
    } catch (err) {
      console.error(`[tcNurtureSender] audit write failed office=${office} type=${resourceType}: ${(err && err.message) || err}`);
    }
  }
}

/** The status a row has now (after a refusal), or null if it is gone. */
async function statusNow(req, office, messageId) {
  const r = await tenantDb.withTenantDb(req, (q) =>
    q.query(`SELECT message_id, status FROM tc_messages WHERE office_id = $1 AND message_id = $2`, [office, messageId])
  );
  return r.rows.length ? r.rows[0].status : null;
}

/**
 * @typedef {{
 *   office: string, window: string|null, due: number, attempted: number, sent: number, deferred: number,
 *   paused: number, skipped: number, optedOut: number, problems: number, lostClaim: number, failed: number,
 *   errors: number, smsUntouched: number, ceiling: null|'run'|'day', stoppedEarly: null|string, durationMs: number
 * }} OfficeOutcome
 */

/**
 * One pass for one office. The caller (scheduler.js) has already checked that
 * scheduled sending is ON for it (state.officeSendState).
 * @param {{ tenant: { tenant_id: string, slug?: string|null }, office: string, now: Date, tz: string }} input
 * @returns {Promise<OfficeOutcome>}
 */
async function runForOffice({ tenant, office, now, tz }) {
  const started = Date.now();
  /** @type {OfficeOutcome} */
  const out = {
    office,
    window: null,
    due: 0,
    attempted: 0,
    sent: 0,
    deferred: 0,
    paused: 0,
    skipped: 0,
    optedOut: 0,
    problems: 0,
    lostClaim: 0,
    failed: 0,
    errors: 0,
    smsUntouched: 0,
    ceiling: null,
    stoppedEarly: null,
    durationMs: 0,
  };
  const finish = () => {
    out.durationMs = Date.now() - started;
    return out;
  };

  // THE WINDOW: Mon–Fri 08:00–17:00 office time, never a federal holiday.
  // Outside it nothing is read; due rows wait for the next opening.
  const w = sendWindowAt(tz, now);
  if (!w.open) {
    out.window = w.reason;
    return finish();
  }

  const req = systemRequest(tenant);

  // THE DAY CEILING: this office's automatic claims since local midnight.
  const dayStart = localDayStart(tz, now);
  const today = await tenantDb.withTenantDb(req, (q) =>
    q.query(
      `SELECT message_id FROM tc_messages WHERE office_id = $1 AND sent_by = $2 AND send_claimed_at > $3`,
      [office, ACTOR, new Date(dayStart.getTime() - 1).toISOString()]
    )
  );
  const dayLeft = sendCfg.PER_DAY_MAX - today.rows.length;
  if (dayLeft <= 0) {
    out.ceiling = 'day';
    console.warn(`[tcNurtureSender] office=${office} per-day ceiling reached (${sendCfg.PER_DAY_MAX}); due emails wait for tomorrow`);
    return finish();
  }
  const budget = Math.min(sendCfg.PER_RUN_MAX, dayLeft);

  // THE DUE ROWS: approved, planned time passed, oldest first. A failed read
  // throws: the office fails closed for this run (the scheduler logs it).
  const dueRes = await tenantDb.withTenantDb(req, (q) =>
    q.query(
      `SELECT ${DUE_COLS.join(', ')} FROM tc_messages
        WHERE office_id = $1 AND status = 'scheduled' AND scheduled_for <= $2
        ORDER BY scheduled_for, created_at LIMIT ${SCAN_MAX}`,
      [office, now.toISOString()]
    )
  );
  const due = dueRes.rows.filter((r) => {
    const t = dateOf(r.scheduled_for);
    return r.office_id === office && t && t.getTime() <= now.getTime();
  });
  out.due = due.length;
  if (!due.length) return finish();

  const enrollmentIds = [...new Set(due.map((r) => r.enrollment_id).filter(Boolean))];
  const caseIds = [...new Set(due.map((r) => r.case_id).filter(Boolean))];
  const { enrollments, cases } = await tenantDb.withTenantDb(req, async (q) => {
    const e = enrollmentIds.length
      ? await q.query(
          `SELECT ${store.ENROLLMENT_COLS.join(', ')} FROM tc_nurture_enrollments WHERE office_id = $1 AND enrollment_id = ANY($2)`,
          [office, enrollmentIds]
        )
      : { rows: [] };
    const c = caseIds.length
      ? await q.query(
          `SELECT case_id, office_id, email, status, nurture_unsubscribed FROM tc_cases WHERE office_id = $1 AND case_id = ANY($2)`,
          [office, caseIds]
        )
      : { rows: [] };
    return { enrollments: new Map(e.rows.map((r) => [r.enrollment_id, r])), cases: new Map(c.rows.map((r) => [r.case_id, r])) };
  });

  for (const row of due) {
    if (out.attempted >= budget) {
      out.ceiling = budget < sendCfg.PER_RUN_MAX ? 'day' : 'run';
      console.warn(
        `[tcNurtureSender] office=${office} ${out.ceiling === 'run' ? `per-run ceiling (${sendCfg.PER_RUN_MAX})` : `per-day ceiling (${sendCfg.PER_DAY_MAX})`} reached; the rest wait for the next run`
      );
      break;
    }
    try {
      // EMAIL ONLY. A scheduled text (none can be approved today) is left alone.
      if (row.channel !== 'email' || row.direction !== 'outbound' || !messaging.isLibraryEmailRow(row)) {
        out.smsUntouched += 1;
        continue;
      }
      // 1 + 2. The enrollment and the case, from the pass's snapshot.
      const e = row.enrollment_id ? enrollments.get(row.enrollment_id) : null;
      if (!e || e.office_id !== office) {
        out.problems += 1;
        continue;
      }
      const tcCase = row.case_id ? cases.get(row.case_id) : null;
      if (await settledWithoutSend(req, office, e, tcCase ? tcCase.status : null, out, now)) continue;
      // 3. Still as approved, aimed at the case's current address.
      if (sendProblemOf(row, tcCase ?? null)) {
        out.problems += 1;
        continue;
      }
      // 4. The hard caps. A breach DEFERS: the row waits for the next run.
      const breach = await tenantDb.withTenantDb(req, (q) => capBreach(q, office, row, tz, now));
      if (breach) {
        out.deferred += 1;
        continue;
      }

      // (fix round 1) RE-READ, DON'T TRUST THE SNAPSHOT: the enrollment and
      // case as they are NOW, just before the send. A pause, stop or closed
      // case that landed since the pass read its rows is honoured here with
      // the same rules. The claim inside sendMessage (active campaign, same
      // statement) stays the authority for anything landing after this read.
      const fresh = await freshStateOf(req, office, e.enrollment_id);
      if (!fresh) {
        out.problems += 1;
        continue;
      }
      if (await settledWithoutSend(req, office, { ...e, status: fresh.status, stop_reason: fresh.stop_reason }, fresh.case_status, out, now)) {
        continue;
      }

      // THE SEND: the one path, every gate, conditional on THIS approval.
      out.attempted += 1;
      try {
        await messaging.sendMessage(req, office, row.message_id, {
          approved: { approvedBy: row.approved_by, approvedAt: row.approved_at },
        });
      } catch (err) {
        if (err && err.name === 'AuditError') {
          // No trail, no send (sendMessage audits the attempt first). Every
          // later row would refuse the same way: stop the office for this run.
          out.stoppedEarly = 'audit_unavailable';
          break;
        }
        if (!(err instanceof MessagingError)) throw err;
        if (err.code === 'CONSENT_OPTED_OUT') {
          const ids = await txn(req, (q) => stopOptedOut(q, office, e, now));
          out.optedOut += 1;
          await auditIds(req, office, 'tc_message.skipped', ids);
          await auditIds(req, office, 'tc_nurture_enrollment.stop', [e.enrollment_id]);
          continue;
        }
        if (err.code === 'ADDRESS_CHANGED' || err.code === 'NO_ADDRESS' || err.code === 'SUBJECT_REQUIRED') {
          out.problems += 1;
          continue;
        }
        if (err.code === 'MESSAGE_NOT_SENDABLE' || err.code === 'MESSAGE_NOT_FOUND') {
          // (fix round 1) Tell the reasons apart by re-reading: the campaign
          // paused between the re-read and the claim → paused, the row left
          // scheduled, nothing written by the pass. Anything else → lost claim.
          const after = await freshStateOf(req, office, e.enrollment_id);
          if (after && after.status === 'paused') out.paused += 1;
          else out.lostClaim += 1;
          continue;
        }
        if (err.code === 'FEATURE_DISABLED') {
          out.stoppedEarly = 'email_off';
          break;
        }
        if (err.code === 'SEND_FAILED') {
          const status = await statusNow(req, office, row.message_id);
          if (status === 'failed') {
            out.failed += 1;
            await messaging.settleNurtureAfterSend(req, office, row.message_id);
            continue;
          }
          if (status === 'scheduled') {
            // Nothing was attempted (e.g. the unsubscribe link could not be
            // registered): the office stops for this run; the row waits.
            out.stoppedEarly = 'send_not_attempted';
            break;
          }
          out.errors += 1; // 'sending': the failure could not be recorded — needs review
          continue;
        }
        out.errors += 1;
        continue;
      }

      // SENT. sendMessage already moved the row to sent/queued and audited
      // the attempt and the result under the system actor; this row names who
      // approved it (source_ref: identifiers, never PHI).
      out.sent += 1;
      await auditIds(req, office, 'tc_message.auto_sent', [row.message_id], {
        sourceRef: `approved_by:${row.approved_by}|approved_at:${(dateOf(row.approved_at) || now).toISOString()}`,
      });
      await messaging.settleNurtureAfterSend(req, office, row.message_id);
    } catch (err) {
      // One row's failure never stops the pass for the others.
      out.errors += 1;
      console.error(`[tcNurtureSender] office=${office} message=${row.message_id} failed: ${(err && err.code) || (err && err.message) || err}`);
    }
  }
  return finish();
}

module.exports = {
  ACTOR,
  DUE_COLS,
  SCAN_MAX,
  COUNTED_STATUSES,
  systemRequest,
  sendProblemOf,
  skipReasonFor,
  capBreach,
  runForOffice,
};
