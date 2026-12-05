'use strict';

/**
 * /api/tc/cases — the TC case aggregate (port of the legacy TC-app cases API).
 *
 * Deliberate deviations from the legacy surface (all reported in the Slice 3
 * PR):
 *  - Status changes go ONLY through POST /:caseId/status (legacy allowed a
 *    whole-case PUT to flip status silently) — the server owns the
 *    status_change event + status_changed_at stamp.
 *  - Children are managed by dedicated endpoints (phases tree replace,
 *    objections add/remove, events append) instead of legacy's
 *    whole-JSON-blob PUT; follow-ups live in ./followups.js.
 *  - POST /api/cases/bulk is gone — bulk ingest is the Slice 2 importer.
 *  - Acting identity is the SSO session user; the server writes timeline
 *    events itself (legacy trusted the client to send caseEvents[]).
 */

const express = require('express');
const { randomUUID } = require('node:crypto');

const {
  contract,
  requireOffice,
  actorEmail,
  parseBody,
  h,
  auditTc,
  iso,
  notFound,
} = require('./helpers');
const { withTenantTx } = require('./tx');
const tenantDb = require('../../platform/tenantDb');
const store = require('./caseStore');
const caseStatus = require('./caseStatus');
const nextTouch = require('./nextTouch');
const checkoutStore = require('./checkoutStore');
const tcCheckout = require('../../config/tcCheckout');
const { sessionTenantSlug } = require('../../platform/sessionTenant');
// (item 47) A case leaving TC work stops its nurture enrollment: routes/tc/caseStatus.js.
// CO-4b: the card's Open Dental sync badge / flag.
const odPipelineSync = require('../../services/tc/odPipelineSync');
// AT-1: the Activity tab's merged, paged feed (read-only).
const activityFeed = require('./activityFeed');
// AT-2: "Log to chart" (review-then-send; the POST handler below is its only caller).
const activityChart = require('./activityChart');
const { isEntitledModule } = require('../../middleware/tenantContext');
const unifiedCallStore = require('../../services/unifiedCallStore');

const {
  z,
  TcCase,
  TcCasePhase,
  TcCaseItem,
  TcObjection,
  ContactAttemptDetail,
  CaseStatus,
  LostReason,
  Uuid,
  caseToRows,
  NextTouchInput,
  NEXT_TOUCH_REQUIRED,
  isOpenCaseStatus,
} = contract;

const router = express.Router();
router.use(requireOffice);

// ── Input schemas (derived from the contract — reject unknown keys) ─────────

const CHILD_KEYS = Object.freeze({
  phases: true,
  objections: true,
  followups: true,
  events: true,
  hygieneIntake: true,
});

/** Item create: server generates itemId; optional metadata defaults filled in code. */
const ItemCreate = TcCaseItem.omit({ itemId: true })
  .partial({
    legacyItemId: true,
    odProcNum: true,
    tooth: true,
    patientDescription: true,
    timeEstimate: true,
    benefits: true,
    risksOfDelay: true,
    expectedOutcome: true,
  })
  .strict();

const PhaseCreate = TcCasePhase.omit({ phaseId: true, items: true })
  .partial({ description: true })
  .extend({ items: z.array(ItemCreate).max(100).default([]) })
  .strict();

/**
 * Case create: the contract shape minus server-owned fields. Optional fields
 * default via CASE_CREATE_DEFAULTS so a minimal manual entry (name, category,
 * status, urgency) is a valid create.
 */
const CaseCreate = TcCase.omit({
  caseId: true,
  legacyId: true,
  officeId: true,
  statusChangedAt: true,
  ...CHILD_KEYS,
})
  .extend({ phases: z.array(PhaseCreate).max(20).default([]) })
  .strict();

const CASE_CREATE_DEFAULTS = Object.freeze({
  patientAge: null,
  phone: null,
  email: null,
  odPatientId: null,
  caseType: '',
  doctorName: '',
  diagnosingProvider: null,
  assignedTc: '',
  caseValueCents: 0,
  readinessScore: 0,
  financingStatus: '',
  preferredFinancingProvider: null,
  decisionMakers: '',
  financialSituation: [],
  keyMotivators: [],
  contactPreference: null,
  bestTimeToReach: '',
  notes: '',
  referralSource: null,
  lostReason: null,
  diagnosedDate: null,
  nurtureCadence: 'standard',
  inLongTailMode: false,
  nurtureEnrolledAt: null,
  nurturePhaseChangedAt: null,
  nurturePhase1DaysOverride: null,
  nurturePhase2DaysOverride: null,
  nurtureUnsubscribed: false,
});

/** Scalar patch — status/lostReason excluded (POST /:caseId/status owns them). */
const CaseScalarPatch = TcCase.pick({
  patientName: true,
  patientAge: true,
  phone: true,
  email: true,
  odPatientId: true,
  caseType: true,
  category: true,
  urgency: true,
  doctorName: true,
  diagnosingProvider: true,
  assignedTc: true,
  caseValueCents: true,
  readinessScore: true,
  financingStatus: true,
  preferredFinancingProvider: true,
  decisionMakers: true,
  financialSituation: true,
  keyMotivators: true,
  contactPreference: true,
  bestTimeToReach: true,
  notes: true,
  referralSource: true,
  diagnosedDate: true,
  nurtureCadence: true,
  inLongTailMode: true,
  nurturePhase1DaysOverride: true,
  nurturePhase2DaysOverride: true,
  nurtureUnsubscribed: true,
})
  .partial()
  .strict();

/** Contract camelCase field → tc_cases column, for the dynamic UPDATE. */
const PATCH_COLUMN = Object.freeze({
  patientName: 'patient_name',
  patientAge: 'patient_age',
  phone: 'phone',
  email: 'email',
  odPatientId: 'od_patient_id',
  caseType: 'case_type',
  category: 'category',
  urgency: 'urgency',
  doctorName: 'doctor_name',
  diagnosingProvider: 'diagnosing_provider',
  assignedTc: 'assigned_tc',
  caseValueCents: 'case_value_cents',
  readinessScore: 'readiness_score',
  financingStatus: 'financing_status',
  preferredFinancingProvider: 'preferred_financing_provider',
  decisionMakers: 'decision_makers',
  financialSituation: 'financial_situation',
  keyMotivators: 'key_motivators',
  contactPreference: 'contact_preference',
  bestTimeToReach: 'best_time_to_reach',
  notes: 'notes',
  referralSource: 'referral_source',
  diagnosedDate: 'diagnosed_date',
  nurtureCadence: 'nurture_cadence',
  inLongTailMode: 'in_long_tail_mode',
  nurturePhase1DaysOverride: 'nurture_phase1_days_override',
  nurturePhase2DaysOverride: 'nurture_phase2_days_override',
  nurtureUnsubscribed: 'nurture_unsubscribed',
});

const StatusChange = z
  .object({
    status: CaseStatus,
    lostReason: LostReason.nullable().default(null),
    note: z.string().max(8000).default(''),
    /**
     * Next touch (date + owner) set while moving INTO an open status. Required
     * for that move unless the case already has a pending follow-up; refused on
     * any other request. This route is the HUMAN path only. The system
     * transitions (checkout routing, OD pipeline sync, nurture) do not come
     * through here and are never blocked. They leave the case in "No next
     * step" instead.
     */
    nextTouch: NextTouchInput.optional(),
  })
  .strict();

const ObjectionCreate = TcObjection.omit({ objectionId: true }).partial({ loggedAt: true }).strict();

const EventCreate = z
  .object({
    type: z.enum(['note_added', 'contact_attempt']),
    description: z.string().max(8000).default(''),
    detail: ContactAttemptDetail.nullable().default(null),
  })
  .strict();

/** Validate a path id as a UUID or 404 (an unparseable id can't match a row). */
function parseId(res, raw, what) {
  const parsed = Uuid.safeParse(raw);
  if (!parsed.success) {
    notFound(res, what);
    return null;
  }
  return parsed.data;
}

/** Normalized case row → contract-shaped scalar summary (list endpoint). */
function caseRowToSummary(row) {
  const r = store.normalizeCaseRow(row);
  return {
    caseId: r.case_id,
    legacyId: r.legacy_id,
    officeId: r.office_id,
    patientName: r.patient_name,
    patientAge: r.patient_age,
    phone: r.phone,
    email: r.email,
    odPatientId: r.od_patient_id,
    caseType: r.case_type,
    category: r.category,
    status: r.status,
    urgency: r.urgency,
    doctorName: r.doctor_name,
    diagnosingProvider: r.diagnosing_provider,
    assignedTc: r.assigned_tc,
    caseValueCents: r.case_value_cents,
    readinessScore: r.readiness_score,
    financingStatus: r.financing_status,
    preferredFinancingProvider: r.preferred_financing_provider,
    decisionMakers: r.decision_makers,
    financialSituation: r.financial_situation,
    keyMotivators: r.key_motivators,
    contactPreference: r.contact_preference,
    bestTimeToReach: r.best_time_to_reach,
    notes: r.notes,
    referralSource: r.referral_source,
    lostReason: r.lost_reason,
    diagnosedDate: r.diagnosed_date,
    statusChangedAt: r.status_changed_at,
    nurtureCadence: r.nurture_cadence,
    inLongTailMode: r.in_long_tail_mode,
    nurtureEnrolledAt: r.nurture_enrolled_at,
    nurturePhaseChangedAt: r.nurture_phase_changed_at,
    nurturePhase1DaysOverride: r.nurture_phase1_days_override,
    nurturePhase2DaysOverride: r.nurture_phase2_days_override,
    nurtureUnsubscribed: r.nurture_unsubscribed,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

// ── GET / — office-scoped case list (summaries, no children) ────────────────

const ListQuery = z
  .object({
    office: z.string(),
    status: CaseStatus.optional(),
    category: TcCase.shape.category.optional(),
    assignee: z.string().max(200).optional(),
  })
  .strict();

router.get(
  '/',
  h(async (req, res) => {
    const query = parseBody(res, ListQuery, req.query);
    if (!query) return;

    const where = ['office_id = $1'];
    const values = [req.tcOffice];
    if (query.status) {
      values.push(query.status);
      where.push(`status = $${values.length}`);
    }
    if (query.category) {
      values.push(query.category);
      where.push(`category = $${values.length}`);
    }
    if (query.assignee) {
      values.push(query.assignee);
      where.push(`assigned_tc = $${values.length}`);
    }

    const rows = await tenantDb.withTenantDb(req, (pool) =>
      pool.query(
        `SELECT ${store.CASE_COLS.join(', ')}, od_sync_action, od_sync_flag, created_at, updated_at
           FROM tc_cases
          WHERE ${where.join(' AND ')}
          ORDER BY created_at DESC
          LIMIT 500`,
        values
      )
    );

    // ITEM 33: which of these cases arrived with a hygienist's ortho screening,
    // so the board can mark them without loading every case's children. One
    // office-scoped query over exactly the ids on this page.
    const ids = rows.rows.map((r) => r.case_id);
    const screened = new Set();
    if (ids.length > 0) {
      const found = await tenantDb.withTenantDb(req, (pool) =>
        pool.query(
          `SELECT case_id FROM tc_hygiene_intakes
            WHERE office_id = $1 AND case_id = ANY($2) AND ortho_screening IS NOT NULL`,
          [req.tcOffice, ids]
        )
      );
      for (const r of found.rows) screened.add(r.case_id);
    }

    // C2b: which of these cases hold hygiene-visit treatment nobody has yet
    // attested as entered in Open Dental (the card's "Tx not in OD" badge).
    // Only where checkout is switched on for the office; dark otherwise.
    let unentered = new Set();
    if (ids.length > 0 && (await tcCheckout.isEnabled(sessionTenantSlug(req), req.tcOffice))) {
      unentered = await tenantDb.withTenantDb(req, async (pool) => {
        const handoffs = await checkoutStore.listForCases(pool, req.tcOffice, ids);
        const atts = await checkoutStore.listAttestations(
          pool,
          req.tcOffice,
          handoffs.map((r) => String(r.handoff_id))
        );
        return checkoutStore.casesWithUnenteredTreatment(handoffs, atts, contract.checkoutItemKey);
      });
    }

    // Next touch: each card's earliest pending follow-up, one office-scoped
    // read over exactly the ids on this page (shared/tc/nextTouch.ts picks).
    const touches =
      ids.length > 0
        ? await tenantDb.withTenantDb(req, (pool) => nextTouch.nextTouchesForCases(pool, req.tcOffice, ids))
        : new Map();

    await auditTc(req, 'READ', 'tc_case', null);
    res.json({
      success: true,
      cases: rows.rows.map((r) => ({
        ...caseRowToSummary(r),
        nextTouch: touches.has(String(r.case_id)) ? nextTouch.summarize(touches.get(String(r.case_id))) : null,
        hasOrthoScreening: screened.has(r.case_id),
        txNotInOd: unentered.has(String(r.case_id)),
        // CO-4b: "Moved by Open Dental sync" (with Undo) / "Open Dental no
        // longer matches — check", while either stands. Null otherwise.
        odSync: odPipelineSync.cardState(r.status, r.od_sync_action, r.od_sync_flag),
      })),
    });
  })
);

// ── POST / — create a case (+ optional phases tree) ─────────────────────────

router.post(
  '/',
  h(async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const input = parseBody(res, CaseCreate, { ...CASE_CREATE_DEFAULTS, ...body });
    if (!input) return;

    const actor = actorEmail(req);
    const now = new Date().toISOString();
    const { phases, ...scalars } = input;

    // Full aggregate through the contract — server ids, server timeline event.
    const aggregate = TcCase.parse({
      ...scalars,
      caseId: randomUUID(),
      legacyId: null,
      officeId: req.tcOffice,
      statusChangedAt: now,
      phases: phases.map((p) => ({
        phaseId: randomUUID(),
        position: p.position,
        name: p.name,
        description: p.description ?? '',
        items: p.items.map((it) => ({
          itemId: randomUUID(),
          legacyItemId: it.legacyItemId ?? null,
          odProcNum: it.odProcNum ?? null,
          position: it.position,
          tooth: it.tooth ?? '',
          procedureName: it.procedureName,
          patientDescription: it.patientDescription ?? '',
          feeCents: it.feeCents,
          insuranceEstCents: it.insuranceEstCents,
          patientPortionCents: it.patientPortionCents,
          urgency: it.urgency,
          timeEstimate: it.timeEstimate ?? '',
          benefits: it.benefits ?? [],
          risksOfDelay: it.risksOfDelay ?? [],
          expectedOutcome: it.expectedOutcome ?? '',
        })),
      })),
      objections: [],
      followups: [],
      events: [
        {
          eventId: randomUUID(),
          legacyId: null,
          ts: now,
          type: 'case_created',
          description: 'Case created',
          actor,
          detail: null,
        },
      ],
      hygieneIntake: null,
    });

    const rows = caseToRows(aggregate, randomUUID);

    const persisted = await withTenantTx(req, async (client) => {
      await store.insertCaseRow(client, rows.caseRow);
      for (const p of rows.phaseRows) await store.insertPhaseRow(client, p);
      for (const it of rows.itemRows) await store.insertItemRow(client, it);
      for (const e of rows.eventRows) await store.insertEventRow(client, e);
      // Return what the DB persisted — never echo the input as if it were saved.
      return store.loadCaseAggregate(client, req.tcOffice, aggregate.caseId);
    });

    await auditTc(req, 'CREATE', 'tc_case', aggregate.caseId);
    res.status(201).json({ success: true, case: persisted });
  })
);

// ── GET /:caseId — full aggregate ───────────────────────────────────────────

router.get(
  '/:caseId',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    const aggregate = await tenantDb.withTenantDb(req, (pool) =>
      store.loadCaseAggregate(pool, req.tcOffice, caseId)
    );
    if (!aggregate) return notFound(res, 'case');

    await auditTc(req, 'READ', 'tc_case', caseId);
    res.json({ success: true, case: aggregate });
  })
);

// ── GET /:caseId/activity — AT-1 merged activity feed (read-only) ──────────
//
// Every note / communication source for the case, newest first, keyset-paged.
// The case header is loaded in req.tcOffice FIRST: no header ⇒ 404 and no
// source is queried. Every source then keys on that header's office and its
// case id / PatNum — nothing about which patient or office comes from the
// request beyond the existing ?office= assertion. One READ audit row per page;
// a failed audit write propagates (500) like every other PHI read here.

const ActivityQuery = z
  .object({
    office: z.string().optional(),
    before: z.string().max(512).optional(),
    limit: z.coerce.number().int().min(1).max(activityFeed.MAX_LIMIT).default(activityFeed.DEFAULT_LIMIT),
    scope: z.enum(['case', 'patient']).default('case'),
  })
  .strict();

router.get(
  '/:caseId/activity',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    const parsed = ActivityQuery.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid activity query',
        code: 'VALIDATION_ERROR',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const cursor = activityFeed.decodeCursor(parsed.data.before);
    if (cursor === undefined) {
      return res.status(400).json({ success: false, error: 'Invalid activity cursor', code: 'INVALID_CURSOR' });
    }

    const page = await tenantDb.withTenantDb(req, async (pool) => {
      const head = await pool.query(
        `SELECT case_id, office_id, phone, email, od_patient_id, notes, updated_at
           FROM tc_cases WHERE office_id = $1 AND case_id = $2`,
        [req.tcOffice, caseId]
      );
      if (head.rows.length === 0) return null;
      const header = head.rows[0];
      return activityFeed.buildActivityPage(pool, {
        office: header.office_id,
        header,
        scope: parsed.data.scope,
        cursor,
        limit: parsed.data.limit,
        voice: { entitled: isEntitledModule(req, 'voice'), store: unifiedCallStore },
      });
    });
    if (!page) return notFound(res, 'case');

    await auditTc(req, 'READ', 'tc_case_activity', caseId, { office: req.tcOffice });
    res.json({
      success: true,
      items: page.items,
      nextCursor: page.nextCursor,
      // AT-2: whether "Log to chart" can write for this office right now (pure).
      chartWrite: activityChart.writeAvailability(req.tcOffice),
    });
  })
);

// ── AT-2: "Log to chart" — one feed item to the patient's Open Dental chart ─
//
// GET is the preview the dialog opens with (read-only; one READ audit row).
// POST writes ONLY the text the person approved, from THIS handler and nowhere
// else — see routes/tc/activityChart.js for the whole sequence and
// routes/tc/tcActivityChart.test.js for the pin that nothing else reaches it.

router.get(
  '/:caseId/activity/:itemId/chart',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;
    const itemId = String(req.params.itemId || '');
    const out = await tenantDb.withTenantDb(req, (pool) =>
      activityChart.preview(pool, { office: req.tcOffice, caseId, itemId })
    );
    if (out.status === 200) {
      await auditTc(req, 'READ', 'tc_case_activity', caseId, { office: req.tcOffice, sourceRef: itemId });
    }
    res.status(out.status).json(out.body);
  })
);

router.post(
  '/:caseId/activity/:itemId/chart',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;
    const out = await activityChart.writeFromFeed(req, {
      caseId,
      itemId: String(req.params.itemId || ''),
      body: req.body,
    });
    res.status(out.status).json(out.body);
  })
);

// ── PUT /:caseId — scalar patch (never status) ──────────────────────────────

router.put(
  '/:caseId',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    const patch = parseBody(res, CaseScalarPatch, req.body);
    if (!patch) return;
    const keys = Object.keys(patch);
    if (keys.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Patch must contain at least one field',
        code: 'EMPTY_PATCH',
      });
    }

    const sets = [];
    const values = [req.tcOffice, caseId];
    for (const key of keys) {
      values.push(patch[key]);
      sets.push(`${PATCH_COLUMN[key]} = $${values.length}`);
    }
    // Long-tail flips are nurture-phase changes — stamp the phase clock.
    if (Object.prototype.hasOwnProperty.call(patch, 'inLongTailMode')) {
      sets.push('nurture_phase_changed_at = now()');
    }
    sets.push('updated_at = now()');

    const patchesNotes = Object.prototype.hasOwnProperty.call(patch, 'notes');

    const aggregate = await withTenantTx(req, async (client) => {
      // AT-0: the notes box's prior value, read under the row lock so two
      // saves racing each other each record the value they really replaced.
      let priorNotes = null;
      if (patchesNotes) {
        const prior = await client.query(
          'SELECT notes FROM tc_cases WHERE office_id = $1 AND case_id = $2 FOR UPDATE',
          [req.tcOffice, caseId]
        );
        if (prior.rows.length === 0) return null;
        priorNotes = prior.rows[0].notes == null ? '' : String(prior.rows[0].notes);
      }
      const updated = await client.query(
        `UPDATE tc_cases SET ${sets.join(', ')} WHERE office_id = $1 AND case_id = $2 RETURNING case_id`,
        values
      );
      if (updated.rows.length === 0) return null;
      // The column stays the CURRENT value; this append-only row is its
      // history — the full new text and who saved it, in the same transaction
      // as the overwrite. A save that changes nothing writes no row.
      if (patchesNotes && patch.notes !== priorNotes) {
        await store.insertEventRow(client, {
          event_id: randomUUID(),
          case_id: caseId,
          office_id: req.tcOffice,
          ts: new Date().toISOString(),
          type: 'notes_updated',
          description: patch.notes === '' ? 'Case notes cleared' : 'Case notes edited',
          actor: actorEmail(req),
          detail: { notes: patch.notes },
          legacy_id: null,
        });
      }
      return store.loadCaseAggregate(client, req.tcOffice, caseId);
    });
    if (!aggregate) return notFound(res, 'case');

    await auditTc(req, 'UPDATE', 'tc_case', caseId);
    res.json({ success: true, case: aggregate });
  })
);

// ── POST /:caseId/status — the ONLY status-transition path ──────────────────

router.post(
  '/:caseId/status',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    const input = parseBody(res, StatusChange, req.body);
    if (!input) return;
    if (input.status === 'lost' && !input.lostReason) {
      return res.status(400).json({
        success: false,
        error: "lostReason is required when status is 'lost'",
        code: 'LOST_REASON_REQUIRED',
      });
    }
    if (input.status !== 'lost' && input.lostReason) {
      return res.status(400).json({
        success: false,
        error: "lostReason is only valid when status is 'lost'",
        code: 'LOST_REASON_INVALID',
      });
    }

    const actor = actorEmail(req);
    const now = new Date().toISOString();

    // The transition itself is routes/tc/caseStatus.js (extracted unchanged so
    // the checkout card's Route to → Pipeline, CO-6, runs the same code).
    const result = await withTenantTx(req, async (client) => {
      // Next touch (this human route only). Moving INTO an open status needs a
      // date + owner unless a pending follow-up already carries one. Checked
      // in the transaction, before anything is written.
      const header = await store.getCaseHeader(client, req.tcOffice, caseId);
      if (!header) return { missing: true };
      const movingIntoOpen = header.status !== input.status && isOpenCaseStatus(input.status);
      if (input.nextTouch && !movingIntoOpen) return { refused: 'NEXT_TOUCH_INVALID' };
      if (
        movingIntoOpen &&
        !input.nextTouch &&
        !(await nextTouch.hasPendingFollowup(client, req.tcOffice, caseId))
      ) {
        return { refused: NEXT_TOUCH_REQUIRED };
      }

      const applied = await caseStatus.applyStatusChange(client, {
        office: req.tcOffice,
        caseId,
        status: input.status,
        lostReason: input.lostReason,
        note: input.note,
        actor,
        now,
      });
      if (applied.missing) return applied;

      let nextTouchFollowupId = null;
      if (input.nextTouch) {
        nextTouchFollowupId = randomUUID();
        await store.insertFollowupRow(client, {
          followup_id: nextTouchFollowupId,
          case_id: caseId,
          office_id: req.tcOffice,
          kind: 'followup',
          due_date: input.nextTouch.dueDate,
          channel: input.nextTouch.channel,
          status: 'pending',
          talking_point: input.nextTouch.talkingPoint,
          outcome_note: '',
          completed_at: null,
          completed_by: null,
          source: 'manual',
          patient_responded: null,
          nurture_type: null,
          legacy_id: null,
          owner: input.nextTouch.owner,
        });
      }
      return {
        ...applied,
        nextTouchFollowupId,
        aggregate: await store.loadCaseAggregate(client, req.tcOffice, caseId),
      };
    });

    if (result.missing) return notFound(res, 'case');
    if (result.refused === NEXT_TOUCH_REQUIRED) {
      return res.status(409).json({
        success: false,
        error: 'Set a next touch (date and owner) to move this case into an open status.',
        code: NEXT_TOUCH_REQUIRED,
      });
    }
    if (result.refused === 'NEXT_TOUCH_INVALID') {
      return res.status(400).json({
        success: false,
        error: 'nextTouch is only valid when moving a case into an open status',
        code: 'NEXT_TOUCH_INVALID',
      });
    }
    if (!result.unchanged) await auditTc(req, 'UPDATE', 'tc_case', caseId);
    if (result.nextTouchFollowupId) await auditTc(req, 'CREATE', 'tc_followup', result.nextTouchFollowupId);
    if (result.noteEventId) await auditTc(req, 'CREATE', 'tc_case_event', result.noteEventId);
    for (const id of result.stoppedEnrollments || []) {
      await auditTc(req, 'UPDATE', 'tc_nurture_enrollment.stopped', id, { office: req.tcOffice });
    }
    res.json({
      success: true,
      changed: !result.unchanged,
      noteAdded: Boolean(result.noteEventId),
      case: result.aggregate,
    });
  })
);

// ── DELETE /:caseId ─────────────────────────────────────────────────────────

router.delete(
  '/:caseId',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    // Item 53: a referral names its case through a RESTRICT foreign key (a
    // referral is a record of care and must not lose its case silently). Say
    // so plainly instead of letting the constraint surface as a 500 — checked
    // first, and the constraint itself mapped too for a referral created in
    // between.
    const refusedForReferrals = () =>
      res.status(409).json({
        success: false,
        error: 'This case has referrals, so it cannot be deleted. Cancel or close them instead.',
        code: 'CASE_HAS_REFERRALS',
      });
    // CB-A: a patient's online acceptance of a plan on this case names it (and
    // its sent page) through RESTRICT foreign keys — the record of what a
    // patient agreed to must not vanish with a case delete. Same shape as the
    // referrals refusal: checked first, and the constraint mapped too.
    const refusedForAcceptance = () =>
      res.status(409).json({
        success: false,
        error: 'The patient accepted a treatment plan on this case online, so it cannot be deleted. Mark the case lost or closed instead.',
        code: 'CASE_HAS_ACCEPTED_PLAN',
      });
    const ACCEPTANCE_FKS = new Set(['tc_plan_page_acceptances_case_fk', 'tc_plan_page_acceptances_page_fk']);
    let deleted;
    try {
      deleted = await tenantDb.withTenantDb(req, async (pool) => {
        const accepted = await pool.query(
          'SELECT acceptance_id FROM tc_plan_page_acceptances WHERE office_id = $1 AND case_id = $2 LIMIT 1',
          [req.tcOffice, caseId]
        );
        if (accepted.rows.length > 0) return 'accepted';
        const named = await pool.query(
          'SELECT referral_id FROM tc_referrals WHERE office_id = $1 AND tc_case_id = $2 LIMIT 1',
          [req.tcOffice, caseId]
        );
        if (named.rows.length > 0) return null;
        return pool.query('DELETE FROM tc_cases WHERE office_id = $1 AND case_id = $2 RETURNING case_id', [
          req.tcOffice,
          caseId,
        ]);
      });
    } catch (err) {
      if (err && err.code === '23503' && err.constraint === 'tc_referrals_case_fk') return refusedForReferrals();
      if (err && err.code === '23503' && ACCEPTANCE_FKS.has(err.constraint)) return refusedForAcceptance();
      throw err;
    }
    if (deleted === 'accepted') return refusedForAcceptance();
    if (deleted === null) return refusedForReferrals();
    if (deleted.rows.length === 0) return notFound(res, 'case');

    await auditTc(req, 'DELETE', 'tc_case', caseId);
    res.json({ success: true });
  })
);

// ── PUT /:caseId/phases — atomic replace of the phases + items tree ─────────

const PhasesReplace = z.array(PhaseCreate).max(20);

router.put(
  '/:caseId/phases',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    const phases = parseBody(res, PhasesReplace, req.body);
    if (!phases) return;
    const positions = new Set(phases.map((p) => p.position));
    if (positions.size !== phases.length) {
      return res.status(400).json({
        success: false,
        error: 'Phase positions must be unique',
        code: 'DUPLICATE_PHASE_POSITION',
      });
    }

    const aggregate = await withTenantTx(req, async (client) => {
      const header = await store.getCaseHeader(client, req.tcOffice, caseId);
      if (!header) return null;

      await client.query('DELETE FROM tc_case_items WHERE office_id = $1 AND case_id = $2', [req.tcOffice, caseId]);
      await client.query('DELETE FROM tc_case_phases WHERE office_id = $1 AND case_id = $2', [req.tcOffice, caseId]);

      for (const p of phases) {
        const phaseId = randomUUID();
        await store.insertPhaseRow(client, {
          phase_id: phaseId,
          case_id: caseId,
          office_id: req.tcOffice,
          position: p.position,
          name: p.name,
          description: p.description ?? '',
        });
        for (const it of p.items) {
          await store.insertItemRow(client, {
            item_id: randomUUID(),
            phase_id: phaseId,
            case_id: caseId,
            office_id: req.tcOffice,
            position: it.position,
            legacy_item_id: it.legacyItemId ?? null,
            od_proc_num: it.odProcNum ?? null,
            tooth: it.tooth ?? '',
            procedure_name: it.procedureName,
            patient_description: it.patientDescription ?? '',
            fee_cents: it.feeCents,
            insurance_est_cents: it.insuranceEstCents,
            patient_portion_cents: it.patientPortionCents,
            urgency: it.urgency,
            time_estimate: it.timeEstimate ?? '',
            benefits: it.benefits ?? [],
            risks_of_delay: it.risksOfDelay ?? [],
            expected_outcome: it.expectedOutcome ?? '',
          });
        }
      }
      return store.loadCaseAggregate(client, req.tcOffice, caseId);
    });
    if (!aggregate) return notFound(res, 'case');

    await auditTc(req, 'UPDATE', 'tc_case', caseId);
    res.json({ success: true, case: aggregate });
  })
);

// ── Objections ──────────────────────────────────────────────────────────────

router.post(
  '/:caseId/objections',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    const input = parseBody(res, ObjectionCreate, req.body);
    if (!input) return;

    const actor = actorEmail(req);
    const now = new Date().toISOString();
    const objectionId = randomUUID();

    const persisted = await withTenantTx(req, async (client) => {
      const header = await store.getCaseHeader(client, req.tcOffice, caseId);
      if (!header) return null;

      await store.insertObjectionRow(client, {
        objection_id: objectionId,
        case_id: caseId,
        office_id: req.tcOffice,
        category: input.category,
        note: input.note,
        patient_words: input.patientWords,
        logged_at: input.loggedAt ?? now,
      });
      await store.insertEventRow(client, {
        event_id: randomUUID(),
        case_id: caseId,
        office_id: req.tcOffice,
        ts: now,
        type: 'objection_logged',
        description: `Objection logged: ${input.category}`,
        actor,
        detail: null,
        legacy_id: null,
      });

      const row = await client.query(
        `SELECT ${store.OBJECTION_COLS.join(', ')} FROM tc_case_objections
          WHERE office_id = $1 AND objection_id = $2`,
        [req.tcOffice, objectionId]
      );
      return row.rows[0];
    });
    if (!persisted) return notFound(res, 'case');

    await auditTc(req, 'CREATE', 'tc_objection', objectionId);
    res.status(201).json({ success: true, objection: store.normalizeObjectionRow(persisted) });
  })
);

router.delete(
  '/:caseId/objections/:objectionId',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;
    const objectionId = parseId(res, req.params.objectionId, 'objection');
    if (!objectionId) return;

    const deleted = await tenantDb.withTenantDb(req, (pool) =>
      pool.query(
        `DELETE FROM tc_case_objections
          WHERE office_id = $1 AND case_id = $2 AND objection_id = $3
          RETURNING objection_id`,
        [req.tcOffice, caseId, objectionId]
      )
    );
    if (deleted.rows.length === 0) return notFound(res, 'objection');

    await auditTc(req, 'DELETE', 'tc_objection', objectionId);
    res.json({ success: true });
  })
);

// ── Events (client-loggable timeline facts only) ────────────────────────────

router.post(
  '/:caseId/events',
  h(async (req, res) => {
    const caseId = parseId(res, req.params.caseId, 'case');
    if (!caseId) return;

    const input = parseBody(res, EventCreate, req.body);
    if (!input) return;
    if (input.type === 'contact_attempt' && !input.detail) {
      return res.status(400).json({
        success: false,
        error: 'contact_attempt events require detail { channel, outcome }',
        code: 'DETAIL_REQUIRED',
      });
    }
    if (input.type === 'note_added' && input.detail) {
      return res.status(400).json({
        success: false,
        error: 'note_added events must not carry detail',
        code: 'DETAIL_INVALID',
      });
    }

    const eventId = randomUUID();
    const persisted = await withTenantTx(req, async (client) => {
      const header = await store.getCaseHeader(client, req.tcOffice, caseId);
      if (!header) return null;

      await store.insertEventRow(client, {
        event_id: eventId,
        case_id: caseId,
        office_id: req.tcOffice,
        ts: new Date().toISOString(),
        type: input.type,
        description: input.description,
        actor: actorEmail(req),
        detail: input.detail,
        legacy_id: null,
      });
      const row = await client.query(
        `SELECT ${store.EVENT_COLS.join(', ')} FROM tc_case_events WHERE office_id = $1 AND event_id = $2`,
        [req.tcOffice, eventId]
      );
      return row.rows[0];
    });
    if (!persisted) return notFound(res, 'case');

    await auditTc(req, 'CREATE', 'tc_case_event', eventId);
    res.status(201).json({ success: true, event: store.normalizeEventRow(persisted) });
  })
);

module.exports = router;
// The phase-tree input schema, shared with the Opportunities claim (item 41) so
// a claimed plan is validated exactly as a hand-built one is.
module.exports.PhaseCreate = PhaseCreate;
