'use strict';

/**
 * /api/tc/cases/:caseId/consult — the Consult Builder's saved consult (CB-1).
 *
 *   GET  the case's consult. Before the first save it is the default document
 *        at version 0 (nothing is written by a read).
 *   PUT  a WHOLE-document save with optimistic concurrency: the body names the
 *        version it was built on (`baseVersion`, 0 = first save). A stale
 *        version is refused 409 CONSULT_VERSION_CONFLICT and nothing is written.
 *
 * Office and case are the server's: the office is the gated `?office=` (one of
 * the session tenant's offices, platform/officeGate.js), the case must exist IN
 * that office, and the body has no office or case field at all (the strict
 * contract refuses one). A valley case is unreachable from a roland request.
 *
 * Gallery picks must be this office's gallery cases, REAL results (not saved
 * from a smile simulation) and carry a consent mark: 400 GALLERY_PICK_UNKNOWN /
 * GALLERY_PICK_SIMULATED / GALLERY_PICK_NOT_CONSENTED otherwise. The save locks
 * the picked gallery rows (FOR SHARE) until it commits. A READ drops a stored
 * pick that has since been deleted or un-marked, so what the builder shows
 * (and the next save keeps) is only what may be presented.
 *
 * The plan is not stored: it is read live from the case (phase and item ids are
 * regenerated on every plan save and Open Dental pull).
 *
 * CB-T — content blocks. The document carries a case type, a personal note and
 * the chosen content block keys. A save refuses (400) any block that is not
 * this office's (CONSULT_BLOCK_UNKNOWN — another office's custom block is
 * unknown here), is disabled (CONSULT_BLOCK_DISABLED), is not approved in its
 * current wording (CONSULT_BLOCK_NOT_APPROVED), does not fit the case type
 * (CONSULT_BLOCK_WRONG_CASE_TYPE), or exceeds a kind's limit
 * (CONSULT_BLOCK_KIND_LIMIT). The save locks the office rows of the chosen
 * blocks (FOR SHARE) until it commits. A READ drops a stored block that has
 * since become unusable and names it in `droppedBlocks`; the stored order is
 * kept for the rest.
 *
 * Audit: every read and write, resource type `tc_consult`, resource id = the
 * case id (one consult per case), office stamped. Ids only — findings, next
 * step and presenter notes are never copied into audit_log (hard rule 8).
 *
 * No Open Dental call, no AI call, no media.
 */

const express = require('express');
const { randomUUID } = require('node:crypto');

const { contract, requireOffice, actorEmail, parseBody, h, auditTc, iso, notFound } = require('./helpers');
const { withTenantTx } = require('./tx');
const tenantDb = require('../../platform/tenantDb');
const contentStore = require('./consultContentStore');

const {
  TcConsult,
  TcConsultSaveRequest,
  Uuid,
  defaultConsultDocument,
  TC_CONSULT_ERROR,
  CONSULT_BLOCK_KIND_MAX,
  consultBlockFits,
} = contract;

// Mounted at /cases (before the case router), with the gate on each route
// rather than router.use, so requests for other /cases paths pass through
// untouched to the case router and its own gate.
const router = express.Router();

const RESOURCE = 'tc_consult';

const COLS = [
  'consult_id',
  'office_id',
  'case_id',
  'version',
  'sections_on',
  'findings',
  'gallery_picks',
  'financing_choices',
  'show_pay_in_full',
  'next_step',
  'presenter_notes',
  'case_type',
  'personal_note',
  'block_keys',
  'created_at',
  'created_by',
  'updated_at',
  'updated_by',
];

/** jsonb arrives parsed from pg; tolerate a string so one shape reaches the contract. */
function jsonArray(v) {
  if (typeof v === 'string') return JSON.parse(v);
  return Array.isArray(v) ? v : [];
}

/**
 * Which of `keys` a consult of `caseType` may show now: usable in this office
 * and fitting. Returns the kept keys (stored order) and the dropped ones.
 */
function narrowBlocks(keys, caseType, blocks) {
  const byKey = new Map(blocks.map((b) => [b.key, b]));
  const kept = [];
  const dropped = [];
  for (const k of keys) {
    const b = byKey.get(k);
    if (b && b.usable && caseType && consultBlockFits(b, caseType)) kept.push(k);
    else dropped.push(k);
  }
  return { kept, dropped };
}

/**
 * The first reason `keys` cannot be saved for `caseType`, or null.
 * @returns {{ code: string, error: string } | null}
 */
function blockRefusal(keys, caseType, blocks) {
  const byKey = new Map(blocks.map((b) => [b.key, b]));
  const perKind = { intro: 0, education: 0, if_we_wait: 0, next_steps: 0 };
  for (const k of keys) {
    const b = byKey.get(k);
    if (!b) {
      return { code: TC_CONSULT_ERROR.CONSULT_BLOCK_UNKNOWN, error: "A chosen content block is not one of this office's" };
    }
    if (b.disabled) {
      return { code: TC_CONSULT_ERROR.CONSULT_BLOCK_DISABLED, error: 'A chosen content block has been disabled by the office' };
    }
    if (b.approval !== 'approved') {
      return {
        code: TC_CONSULT_ERROR.CONSULT_BLOCK_NOT_APPROVED,
        error: 'A chosen content block is waiting for an office manager to approve its wording',
      };
    }
    if (!caseType || !consultBlockFits(b, caseType)) {
      return { code: TC_CONSULT_ERROR.CONSULT_BLOCK_WRONG_CASE_TYPE, error: "A chosen content block does not fit this case type" };
    }
    perKind[b.kind] += 1;
    if (perKind[b.kind] > CONSULT_BLOCK_KIND_MAX[b.kind]) {
      return { code: TC_CONSULT_ERROR.CONSULT_BLOCK_KIND_LIMIT, error: 'Too many content blocks of one kind' };
    }
  }
  return null;
}

/** DB row (or none) → contract entity, with picks narrowed to `allowedPicks` and blocks to `blocks`' usable ones. */
function toContract(office, caseId, row, allowedPicks, blocks) {
  if (!row) {
    return TcConsult.parse({
      ...defaultConsultDocument(),
      caseId,
      officeId: office,
      version: 0,
      createdAt: null,
      createdBy: null,
      updatedAt: null,
      updatedBy: null,
      droppedBlocks: [],
    });
  }
  const picks = (row.gallery_picks || []).map(String).filter((id) => allowedPicks.has(id));
  const caseType = row.case_type == null ? null : String(row.case_type);
  const { kept, dropped } = narrowBlocks((row.block_keys || []).map(String), caseType, blocks);
  return TcConsult.parse({
    sectionsOn: row.sections_on || [],
    findings: jsonArray(row.findings),
    galleryPicks: picks,
    financingChoices: jsonArray(row.financing_choices),
    showPayInFull: row.show_pay_in_full,
    nextStep: row.next_step,
    presenterNotes: row.presenter_notes,
    caseType,
    personalNote: row.personal_note ?? '',
    blocks: kept,
    droppedBlocks: dropped,
    caseId: row.case_id,
    officeId: row.office_id,
    version: Number(row.version),
    createdAt: iso(row.created_at),
    createdBy: row.created_by,
    updatedAt: iso(row.updated_at),
    updatedBy: row.updated_by,
  });
}

/** Does the case exist in this office? (FOR UPDATE inside the save's tx.) */
async function caseExists(q, office, caseId, lock) {
  const res = await q.query(
    `SELECT case_id FROM tc_cases WHERE office_id = $1 AND case_id = $2${lock ? ' FOR UPDATE' : ''}`,
    [office, caseId]
  );
  return res.rows.length > 0;
}

async function loadRow(q, office, caseId) {
  const res = await q.query(`SELECT ${COLS.join(', ')} FROM tc_consults WHERE office_id = $1 AND case_id = $2`, [
    office,
    caseId,
  ]);
  return res.rows[0] || null;
}

/**
 * Where each of `ids` stands, in THIS office:
 *   presentable  a real result (not from a smile simulation) with consent on file
 *   simulated    saved from a smile simulation (tc_smile_simulations.gallery_id)
 *                — an AI picture, never presentable (PM ruling, CB-1 review)
 *   unconsented  real, but no consent mark
 * An id in none of the three is not this office's gallery case.
 *
 * `lock` (inside the save's transaction) takes FOR SHARE on the gallery rows,
 * so a concurrent un-mark (an UPDATE) waits for the save to commit: the check
 * and the commit see the same mark, and the response never names a case whose
 * mark came off in between.
 *
 * @returns {Promise<{ presentable: Set<string>, simulated: Set<string>, unconsented: Set<string> }>}
 */
async function galleryStatus(q, office, ids, lock) {
  const presentable = new Set();
  const simulated = new Set();
  const unconsented = new Set();
  if (ids.length === 0) return { presentable, simulated, unconsented };
  const res = await q.query(
    `SELECT gallery_id, consent_on_file FROM tc_gallery_cases WHERE office_id = $1 AND gallery_id = ANY($2)${
      lock ? ' FOR SHARE' : ''
    }`,
    [office, ids]
  );
  const sims = await q.query(
    'SELECT gallery_id FROM tc_smile_simulations WHERE office_id = $1 AND gallery_id = ANY($2)',
    [office, ids]
  );
  const fromSim = new Set(sims.rows.map((r) => String(r.gallery_id)));
  for (const r of res.rows) {
    const id = String(r.gallery_id);
    if (fromSim.has(id)) simulated.add(id);
    else if (r.consent_on_file === true) presentable.add(id);
    else unconsented.add(id);
  }
  return { presentable, simulated, unconsented };
}

function refuse(res, status, code, error) {
  return res.status(status).json({ success: false, error, code });
}

// ── GET /:caseId/consult ───────────────────────────────────────────────────

router.get(
  '/:caseId/consult',
  requireOffice,
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.caseId);
    if (!parsed.success) return notFound(res, 'case');
    const office = req.tcOffice;
    const caseId = parsed.data;

    const consult = await tenantDb.withTenantDb(req, async (pool) => {
      if (!(await caseExists(pool, office, caseId, false))) return null;
      const row = await loadRow(pool, office, caseId);
      const { presentable } = await galleryStatus(pool, office, row ? (row.gallery_picks || []).map(String) : [], false);
      const blocks = row && (row.block_keys || []).length > 0 ? await contentStore.loadBlocks(pool, office) : [];
      return toContract(office, caseId, row, presentable, blocks);
    });
    if (!consult) return notFound(res, 'case');

    await auditTc(req, 'READ', RESOURCE, caseId, { office });
    res.json({ success: true, consult });
  })
);

// ── PUT /:caseId/consult — whole-document save ─────────────────────────────

router.put(
  '/:caseId/consult',
  requireOffice,
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.caseId);
    if (!parsed.success) return notFound(res, 'case');
    const input = parseBody(res, TcConsultSaveRequest, req.body);
    if (!input) return;
    const office = req.tcOffice;
    const caseId = parsed.data;
    const actor = actorEmail(req);

    /** @type {{ kind: 'ok', created: boolean, consult: unknown } | { kind: 'refused', status: number, code: string, error: string }} */
    const outcome = await withTenantTx(req, async (client) => {
      if (!(await caseExists(client, office, caseId, true))) {
        return { kind: 'refused', status: 404, code: 'NOT_FOUND', error: 'case not found' };
      }

      const { presentable, simulated, unconsented } = await galleryStatus(client, office, input.galleryPicks, true);
      for (const id of input.galleryPicks) {
        if (presentable.has(id)) continue;
        if (simulated.has(id)) {
          return {
            kind: 'refused',
            status: 400,
            code: TC_CONSULT_ERROR.GALLERY_PICK_SIMULATED,
            error: 'A picked gallery case is an AI smile simulation, not a real result',
          };
        }
        if (unconsented.has(id)) {
          return {
            kind: 'refused',
            status: 400,
            code: TC_CONSULT_ERROR.GALLERY_PICK_NOT_CONSENTED,
            error: 'A picked gallery case has no consent on file',
          };
        }
        return {
          kind: 'refused',
          status: 400,
          code: TC_CONSULT_ERROR.GALLERY_PICK_UNKNOWN,
          error: "A picked gallery case is not one of this office's",
        };
      }

      const blocks = input.blocks.length > 0 ? await contentStore.loadBlocksForSave(client, office, input.blocks) : [];
      const blocked = blockRefusal(input.blocks, input.caseType, blocks);
      if (blocked) return { kind: 'refused', status: 400, code: blocked.code, error: blocked.error };

      const conflict = {
        kind: 'refused',
        status: 409,
        code: TC_CONSULT_ERROR.CONSULT_VERSION_CONFLICT,
        error: 'This consult was saved somewhere else since it was opened. Reload to see the newest version.',
      };
      const existing = await loadRow(client, office, caseId);
      const nextVersion = input.baseVersion + 1;
      const findings = JSON.stringify(input.findings);
      const financing = JSON.stringify(input.financingChoices);

      if (!existing) {
        if (input.baseVersion !== 0) return conflict;
        await client.query(
          `INSERT INTO tc_consults (consult_id, office_id, case_id, version, sections_on, findings, gallery_picks,
              financing_choices, show_pay_in_full, next_step, presenter_notes, created_by, updated_by, case_type,
              personal_note, block_keys)
            VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
            randomUUID(),
            office,
            caseId,
            nextVersion,
            input.sectionsOn,
            findings,
            input.galleryPicks,
            financing,
            input.showPayInFull,
            input.nextStep,
            input.presenterNotes,
            actor,
            actor,
            input.caseType,
            input.personalNote,
            input.blocks,
          ]
        );
      } else {
        if (Number(existing.version) !== input.baseVersion) return conflict;
        const upd = await client.query(
          `UPDATE tc_consults SET version = $4, sections_on = $5, findings = $6::jsonb, gallery_picks = $7,
              financing_choices = $8::jsonb, show_pay_in_full = $9, next_step = $10, presenter_notes = $11,
              updated_at = now(), updated_by = $12, case_type = $13, personal_note = $14, block_keys = $15
            WHERE office_id = $1 AND case_id = $2 AND version = $3
            RETURNING consult_id`,
          [
            office,
            caseId,
            input.baseVersion,
            nextVersion,
            input.sectionsOn,
            findings,
            input.galleryPicks,
            financing,
            input.showPayInFull,
            input.nextStep,
            input.presenterNotes,
            actor,
            input.caseType,
            input.personalNote,
            input.blocks,
          ]
        );
        if (upd.rows.length === 0) return conflict;
      }

      // Read back what was persisted — the response is the stored row, never the request.
      const row = await loadRow(client, office, caseId);
      return { kind: 'ok', created: !existing, consult: toContract(office, caseId, row, presentable, blocks) };
    }).catch((err) => {
      // Two first saves racing past the case lock cannot both insert: the
      // UNIQUE (office_id, case_id) refuses the second, which is a conflict.
      if (err && err.code === '23505') {
        return {
          kind: 'refused',
          status: 409,
          code: TC_CONSULT_ERROR.CONSULT_VERSION_CONFLICT,
          error: 'This consult was saved somewhere else since it was opened. Reload to see the newest version.',
        };
      }
      throw err;
    });

    if (outcome.kind === 'refused') return refuse(res, outcome.status, outcome.code, outcome.error);

    await auditTc(req, outcome.created ? 'CREATE' : 'UPDATE', RESOURCE, caseId, { office });
    res.json({ success: true, consult: outcome.consult });
  })
);

module.exports = router;
// CB-P1: the plan page's send and preview (routes/tc/planPages.js) read the
// consult AS STORED — not narrowed by a read — so a block or pick that stopped
// being usable is a refusal there, never a silent drop. The same helpers, so
// there is one definition of the row and of "presentable".
module.exports.loadConsultRow = loadRow;
module.exports.galleryStatus = galleryStatus;
module.exports.jsonArray = jsonArray;
