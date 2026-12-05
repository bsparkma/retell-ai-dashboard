'use strict';

/**
 * /api/tc/consult-content — the Consult Builder's content library (CB-T).
 *
 *   GET  /                      the office's library: CareIN's blocks merged
 *                               with the office's rows, then its own blocks,
 *                               each with its approval state (tc.full)
 *   POST /blocks                add a block of the office's own (saving it
 *                               approves it)                  (tc.consult_content)
 *   PUT  /blocks/:key           save the office's own wording (saving it
 *                               approves it)                  (tc.consult_content)
 *   POST /blocks/:key/approve   approve the CURRENT wording as written; the
 *                               body names the hash the approver was shown
 *                                                             (tc.consult_content)
 *   POST /blocks/:key/reset     "Use CareIN's wording": back to CareIN's
 *                               wording, NOT approved         (tc.consult_content)
 *   PUT  /blocks/:key/disabled  disable / enable              (tc.consult_content)
 *
 * The office is the gated `?office=` (platform/officeGate.js) and nothing else:
 * no body field names an office, and a key is looked up in THIS office's
 * merged library — another office's custom block is simply unknown here (404).
 *
 * Every write names the version it was built on; a stale one is refused 409
 * CONSULT_CONTENT_VERSION_CONFLICT and nothing is written. Every write returns
 * the whole library, read back after the write.
 *
 * Audit: every write, resource type `tc_consult_block`, resource id = the
 * block key (a slug), office stamped, prior_state = the block's state before
 * the write as a slug (`enabled:not_approved`, `disabled:approved`, …). The
 * wording itself is NEVER copied into audit_log (hard rule 8).
 *
 * No Open Dental call, no AI call, no fetch of a video link.
 */

const express = require('express');

const { contract, requireOffice, actorEmail, parseBody, h, auditTc } = require('./helpers');
const { withTenantTx } = require('./tx');
const tenantDb = require('../../platform/tenantDb');
const { holdsPermission, requirePermission } = require('../../config/permissions');
const store = require('./consultContentStore');

const {
  ConsultBlockKey,
  ConsultBlockApproveRequest,
  ConsultBlockSaveRequest,
  ConsultBlockResetRequest,
  ConsultBlockDisableRequest,
  ConsultBlockCreateRequest,
  consultBlockContentHash,
  CONSULT_CUSTOM_BLOCKS_MAX,
  TC_CONSULT_ERROR,
} = contract;

const router = express.Router();
const canWrite = requirePermission('tc.consult_content');

const RESOURCE = 'tc_consult_block';

function refuse(res, status, code, error) {
  return res.status(status).json({ success: false, error, code });
}

const CONFLICT = {
  kind: 'refused',
  status: 409,
  code: TC_CONSULT_ERROR.CONSULT_CONTENT_VERSION_CONFLICT,
  error: 'This block was changed since you opened it. Reload to see the newest version.',
};
const UNKNOWN = {
  kind: 'refused',
  status: 404,
  code: TC_CONSULT_ERROR.CONSULT_BLOCK_UNKNOWN,
  error: 'content block not found',
};

/** The block's state before a write, as an audit slug. */
function priorState(block) {
  return `${block.disabled ? 'disabled' : 'enabled'}:${block.approval}`;
}

/**
 * What a write keeps of a block it does not change — read from the ROW, as
 * stored, never from the merged view. So an office wording that fails today's
 * rules (the merge shows it as "needs attention") passes through approve /
 * disable / enable byte for byte: it is never discarded or replaced by
 * CareIN's. Only an explicit Edit or "Use CareIN's wording" changes it.
 *
 * The approval is kept as stored too. Re-enabling a disabled block therefore
 * keeps its approval — INTENDED: disabling hides a block, it does not change
 * the wording, and the merge still requires the stored approval hash to equal
 * the hash of the wording now, so a kept approval can only ever cover the
 * exact wording that was approved.
 */
function kept(block, row) {
  return {
    ownContent: row ? store.decodeJson(row.own_content) : null,
    caseTypes: row && Array.isArray(row.case_types) ? row.case_types.map(String) : [],
    disabled: row ? row.disabled === true : false,
    approval:
      row && row.approved_hash && row.approved_by && row.approved_at
        ? { hash: String(row.approved_hash), by: String(row.approved_by), at: new Date(row.approved_at).toISOString() }
        : null,
  };
}

/**
 * Run one block write in a transaction: lock the row, merge, let `build`
 * decide the next state (or a refusal), write it version-guarded, read the
 * library back. Then audit.
 *
 * @param {(block: object, row: object|null, actor: string) => object} build
 *   returns { next } or a refusal; `{ noop: true }` writes nothing.
 */
async function mutate(req, res, build) {
  const parsedKey = ConsultBlockKey.safeParse(req.params.key);
  if (!parsedKey.success) return refuse(res, UNKNOWN.status, UNKNOWN.code, UNKNOWN.error);
  const key = parsedKey.data;
  const office = req.tcOffice;
  const actor = actorEmail(req);

  const outcome = await withTenantTx(req, async (client) => {
    const row = await store.lockRow(client, office, key);
    const blocks = await store.loadBlocks(client, office);
    const block = blocks.find((b) => b.key === key);
    if (!block) return UNKNOWN;
    const decided = build(block, row, actor);
    if (decided.kind === 'refused') return decided;
    if (decided.noop) return { kind: 'ok', created: false, changed: false, block, library: store.libraryOf(blocks, true) };
    const written = await store.writeBlock(client, {
      office,
      actor,
      key,
      source: block.source === 'custom' ? 'custom' : 'shipped',
      kind: block.kind,
      row,
      baseVersion: decided.baseVersion,
      next: decided.next,
    });
    if (written === 'conflict') return CONFLICT;
    return {
      kind: 'ok',
      created: !row,
      changed: true,
      block,
      library: store.libraryOf(await store.loadBlocks(client, office), true),
    };
  }).catch((err) => {
    // Two first writes to a block the office never touched (two people
    // pressing Approve at once) both see no row; the PRIMARY KEY refuses the
    // second INSERT. That is the version conflict it is, never a 500.
    if (err && err.code === '23505') return CONFLICT;
    throw err;
  });

  if (outcome.kind === 'refused') return refuse(res, outcome.status, outcome.code, outcome.error);
  if (outcome.changed) {
    await auditTc(req, outcome.created ? 'CREATE' : 'UPDATE', RESOURCE, key, {
      office,
      priorState: priorState(outcome.block),
    });
  }
  return res.json({ success: true, library: outcome.library });
}

// ── GET / — the office's library ───────────────────────────────────────────

router.get(
  '/',
  requireOffice,
  h(async (req, res) => {
    const blocks = await tenantDb.withTenantDb(req, (pool) => store.loadBlocks(pool, req.tcOffice));
    res.json({ success: true, library: store.libraryOf(blocks, holdsPermission(req, 'tc.consult_content')) });
  })
);

// ── POST /blocks — add a block of the office's own ─────────────────────────

router.post(
  '/blocks',
  requireOffice,
  canWrite,
  h(async (req, res) => {
    const input = parseBody(res, ConsultBlockCreateRequest, req.body);
    if (!input) return;
    const office = req.tcOffice;
    const actor = actorEmail(req);
    const key = store.newCustomKey();

    const outcome = await withTenantTx(req, async (client) => {
      await client.query(store.STATEMENTS.LOCK_CUSTOM_CAP, [`tc_consult_blocks:${office}`]);
      const rows = await store.loadRows(client, office);
      if (rows.filter((r) => r.source === 'custom').length >= CONSULT_CUSTOM_BLOCKS_MAX) {
        return {
          kind: 'refused',
          status: 409,
          code: TC_CONSULT_ERROR.CONSULT_CUSTOM_BLOCK_CAP,
          error: `This office already has ${CONSULT_CUSTOM_BLOCKS_MAX} blocks of its own. Disable or reuse one instead.`,
        };
      }
      await store.writeBlock(client, {
        office,
        actor,
        key,
        source: 'custom',
        kind: input.content.kind,
        row: null,
        baseVersion: 0,
        next: {
          ownContent: input.content,
          caseTypes: input.caseTypes,
          disabled: false,
          approval: { hash: consultBlockContentHash(input.content), by: actor, at: new Date().toISOString() },
        },
      });
      return { kind: 'ok', library: store.libraryOf(await store.loadBlocks(client, office), true) };
    }).catch((err) => {
      // A random 12-hex key colliding with an existing one: a conflict, not a 500.
      if (err && err.code === '23505') return CONFLICT;
      throw err;
    });

    if (outcome.kind === 'refused') return refuse(res, outcome.status, outcome.code, outcome.error);
    await auditTc(req, 'CREATE', RESOURCE, key, { office });
    res.status(201).json({ success: true, key, library: outcome.library });
  })
);

// ── PUT /blocks/:key — the office's own wording (saving = approving) ────────

router.put(
  '/blocks/:key',
  requireOffice,
  canWrite,
  h(async (req, res) => {
    const input = parseBody(res, ConsultBlockSaveRequest, req.body);
    if (!input) return;
    return mutate(req, res, (block, row, actor) => {
      if (input.content.kind !== block.kind) {
        return {
          kind: 'refused',
          status: 400,
          code: TC_CONSULT_ERROR.CONSULT_BLOCK_KIND_MISMATCH,
          error: 'The new wording is a different kind of block',
        };
      }
      if (input.caseTypes !== undefined && block.source !== 'custom') {
        return {
          kind: 'refused',
          status: 400,
          code: TC_CONSULT_ERROR.CONSULT_BLOCK_NOT_CUSTOM,
          error: "The case types of CareIN's blocks cannot be changed",
        };
      }
      const keep = kept(block, row);
      return {
        baseVersion: input.baseVersion,
        next: {
          ...keep,
          ownContent: input.content,
          caseTypes: block.source === 'custom' ? input.caseTypes ?? keep.caseTypes : [],
          approval: { hash: consultBlockContentHash(input.content), by: actor, at: new Date().toISOString() },
        },
      };
    });
  })
);

// ── POST /blocks/:key/approve — approve the current wording as written ─────

router.post(
  '/blocks/:key/approve',
  requireOffice,
  canWrite,
  h(async (req, res) => {
    const input = parseBody(res, ConsultBlockApproveRequest, req.body);
    if (!input) return;
    return mutate(req, res, (block, row, actor) => {
      if (block.attention) {
        return {
          kind: 'refused',
          status: 400,
          code: TC_CONSULT_ERROR.CONSULT_BLOCK_NEEDS_ATTENTION,
          error: "This office's wording no longer passes the content rules. Edit it first, or use CareIN's wording.",
        };
      }
      // The approver approves what she was SHOWN: a different wording now
      // (another save, or a new CareIN release) is a conflict, never approved.
      if (input.contentHash !== block.contentHash) return CONFLICT;
      return {
        baseVersion: input.baseVersion,
        next: {
          ...kept(block, row),
          // The shown wording IS the stored one (hash matched): keep the row's
          // own wording as stored, record the approval of exactly this hash.
          approval: { hash: block.contentHash, by: actor, at: new Date().toISOString() },
        },
      };
    });
  })
);

// ── POST /blocks/:key/reset — "Use CareIN's wording" (unapproved) ──────────

router.post(
  '/blocks/:key/reset',
  requireOffice,
  canWrite,
  h(async (req, res) => {
    const input = parseBody(res, ConsultBlockResetRequest, req.body);
    if (!input) return;
    return mutate(req, res, (block, row) => {
      if (block.source !== 'careIn') {
        return {
          kind: 'refused',
          status: 400,
          code: TC_CONSULT_ERROR.CONSULT_BLOCK_NOT_SHIPPED,
          error: "This block is the office's own; there is no CareIN wording to go back to",
        };
      }
      if (!row) return input.baseVersion === 0 ? { noop: true } : CONFLICT;
      return {
        baseVersion: input.baseVersion,
        next: { ownContent: null, caseTypes: [], disabled: block.disabled, approval: null },
      };
    });
  })
);

// ── PUT /blocks/:key/disabled — disable / enable ───────────────────────────

router.put(
  '/blocks/:key/disabled',
  requireOffice,
  canWrite,
  h(async (req, res) => {
    const input = parseBody(res, ConsultBlockDisableRequest, req.body);
    if (!input) return;
    return mutate(req, res, (block, row) => ({
      baseVersion: input.baseVersion,
      next: { ...kept(block, row), disabled: input.disabled },
    }));
  })
);

module.exports = router;
