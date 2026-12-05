'use strict';

/**
 * The Consult Builder's content library — the store (CB-T).
 *
 * Table: tc_consult_blocks (tenant migration 1796900000000). One row per
 * (office_id, block_key), and only once the office has ACTED on a block:
 * approved CareIN's wording, saved its own, added its own block, or disabled
 * one. The merge with CareIN's shipped blocks is the contract's
 * effectiveConsultLibrary() — one rule for the library page and for checking
 * a consult save.
 *
 * THE OFFICE IS ALWAYS THE CALLER'S GATED OFFICE (req.tcOffice) and it is in
 * the WHERE or the VALUES of every statement. Nothing here reads an office or
 * a key from a body; keys come from the path (and are checked against the
 * merged library) or are made here (custom_<12 hex>).
 *
 * FIXED SQL. Every statement is a constant in STATEMENTS; no SELECT *.
 *
 * No Open Dental, no AI, no media in this file.
 */

const { randomUUID } = require('node:crypto');

const contract = require('../../tc/contract.gen.cjs');
const { iso } = require('./helpers');

const COLS = [
  'office_id',
  'block_key',
  'source',
  'kind',
  'case_types',
  'own_content',
  'disabled',
  'approved',
  'approved_hash',
  'approved_by',
  'approved_at',
  'version',
  'created_at',
  'created_by',
  'updated_at',
  'updated_by',
];

const STATEMENTS = Object.freeze({
  SELECT_OFFICE: `SELECT ${COLS.join(', ')} FROM tc_consult_blocks WHERE office_id = $1`,
  SELECT_ONE_FOR_UPDATE: `SELECT ${COLS.join(', ')} FROM tc_consult_blocks WHERE office_id = $1 AND block_key = $2 FOR UPDATE`,
  // A consult save locks the office rows of the blocks it validates, so a
  // concurrent reset / disable (an UPDATE) waits for the save to commit.
  SELECT_KEYS_FOR_SHARE: `SELECT ${COLS.join(', ')} FROM tc_consult_blocks WHERE office_id = $1 AND block_key = ANY($2) FOR SHARE`,
  // Serializes "add a block" per office, so two adds cannot both pass the cap.
  LOCK_CUSTOM_CAP: 'SELECT pg_advisory_xact_lock(hashtext($1))',
  INSERT: `INSERT INTO tc_consult_blocks (office_id, block_key, source, kind, case_types, own_content, disabled, approved,
      approved_hash, approved_by, approved_at, version, created_by, updated_by)
    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14)`,
  UPDATE: `UPDATE tc_consult_blocks SET own_content = $4::jsonb, case_types = $5, disabled = $6, approved = $7,
      approved_hash = $8, approved_by = $9, approved_at = $10, version = $11, updated_at = now(), updated_by = $12
    WHERE office_id = $1 AND block_key = $2 AND version = $3
    RETURNING block_key`,
});

/** jsonb arrives parsed from pg; tolerate a string (the in-memory test store). */
function decodeJson(v) {
  if (typeof v !== 'string') return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}

/** DB row → ConsultBlockRow (the contract's merge input). */
function decodeRow(r) {
  return {
    blockKey: String(r.block_key),
    source: r.source === 'custom' ? 'custom' : 'shipped',
    kind: String(r.kind),
    caseTypes: Array.isArray(r.case_types) ? r.case_types.map(String) : [],
    ownContent: decodeJson(r.own_content),
    disabled: r.disabled === true,
    approved: r.approved === true,
    approvedHash: r.approved_hash == null ? null : String(r.approved_hash),
    approvedBy: r.approved_by == null ? null : String(r.approved_by),
    approvedAt: iso(r.approved_at),
    version: Number(r.version),
    updatedBy: r.updated_by == null ? null : String(r.updated_by),
    updatedAt: iso(r.updated_at),
    createdAt: iso(r.created_at),
  };
}

/** Every office row, decoded. */
async function loadRows(q, office) {
  const res = await q.query(STATEMENTS.SELECT_OFFICE, [office]);
  return res.rows.map(decodeRow);
}

/** The office's merged library (blocks only). */
async function loadBlocks(q, office) {
  return contract.effectiveConsultLibrary(await loadRows(q, office));
}

/**
 * The merged blocks for a consult save, with the office rows of `keys` locked
 * FOR SHARE until the save commits.
 */
async function loadBlocksForSave(q, office, keys) {
  if (keys.length > 0) await q.query(STATEMENTS.SELECT_KEYS_FOR_SHARE, [office, keys]);
  return loadBlocks(q, office);
}

/** The library response for the caller. */
function libraryOf(blocks, canEdit) {
  const customCount = blocks.filter((b) => b.source === 'custom').length;
  return contract.TcConsultContentLibrary.parse({
    blocks,
    templates: Object.fromEntries(
      Object.entries(contract.SHIPPED_CONSULT_TEMPLATES).map(([t, keys]) => [t, [...keys]])
    ),
    customCount,
    customMax: contract.CONSULT_CUSTOM_BLOCKS_MAX,
    needsApproval: contract.consultBlocksNeedingApproval(blocks),
    canEdit,
  });
}

/** A fresh custom key (custom_ + 12 hex). */
function newCustomKey() {
  return `custom_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/**
 * Write a block's next state, version-guarded. `current` is the merged block
 * the change was built on; `row` its office row (null = none yet).
 *
 * @param {import('pg').PoolClient} client
 * @param {{ office: string, actor: string, key: string, source: 'shipped'|'custom', kind: string,
 *           row: object|null, baseVersion: number,
 *           next: { ownContent: object|null, caseTypes: string[], disabled: boolean,
 *                   approval: { hash: string, by: string, at: string } | null } }} p
 * @returns {Promise<'ok' | 'conflict'>}
 */
async function writeBlock(client, p) {
  const { office, actor, key, source, kind, row, baseVersion, next } = p;
  const approved = next.approval !== null;
  const own = next.ownContent === null ? null : JSON.stringify(next.ownContent);
  if (!row) {
    if (baseVersion !== 0) return 'conflict';
    await client.query(STATEMENTS.INSERT, [
      office,
      key,
      source,
      kind,
      next.caseTypes,
      own,
      next.disabled,
      approved,
      approved ? next.approval.hash : null,
      approved ? next.approval.by : null,
      approved ? next.approval.at : null,
      1,
      actor,
      actor,
    ]);
    return 'ok';
  }
  if (Number(row.version) !== baseVersion) return 'conflict';
  const upd = await client.query(STATEMENTS.UPDATE, [
    office,
    key,
    baseVersion,
    own,
    next.caseTypes,
    next.disabled,
    approved,
    approved ? next.approval.hash : null,
    approved ? next.approval.by : null,
    approved ? next.approval.at : null,
    baseVersion + 1,
    actor,
  ]);
  return upd.rows.length === 0 ? 'conflict' : 'ok';
}

/** The office row for `key`, locked (null = none). */
async function lockRow(client, office, key) {
  const res = await client.query(STATEMENTS.SELECT_ONE_FOR_UPDATE, [office, key]);
  return res.rows[0] || null;
}

module.exports = {
  STATEMENTS,
  decodeJson,
  COLS,
  decodeRow,
  loadRows,
  loadBlocks,
  loadBlocksForSave,
  libraryOf,
  newCustomKey,
  writeBlock,
  lockRow,
};
