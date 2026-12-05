'use strict';

/**
 * /api/tc/gallery — before/after gallery metadata (tc_gallery_cases).
 *
 * Metadata CRUD against blob KEYS — image bytes live in Azure Blob and are
 * served ONLY through the entitlement-checked media proxy (./media.js), never
 * via public/SAS URLs (the legacy app served them as unauthenticated static
 * files — that does not survive the port).
 *
 * DELETE removes the metadata row only; blob garbage collection is a Slice 2/7
 * concern (the importer owns the container lifecycle).
 */

const express = require('express');
const { randomUUID } = require('node:crypto');

const { contract, requireOffice, actorEmail, parseBody, h, auditTc, iso, notFound } = require('./helpers');
const { withTenantTx } = require('./tx');
const tenantDb = require('../../platform/tenantDb');

const { z, TcGalleryCase, Uuid } = contract;

const router = express.Router();
router.use(requireOffice);

/**
 * What a create writes. A create always writes `consent_on_file = false`
 * (equal to the column default, written out so the row is unmarked whatever
 * the caller sent); who/when stay NULL. Only PUT /:id/consent marks a row.
 */
const INSERT_COLS = [
  'gallery_id',
  'legacy_id',
  'office_id',
  'title',
  'category',
  'description',
  'doctor_name',
  'before_blob_key',
  'after_blob_key',
  'consent_on_file',
];

/** What a read returns: the insert columns plus the consent mark (CB-1). */
const COLS = [...INSERT_COLS, 'consent_by', 'consent_at'];

/**
 * DB row → contract entity. `fromSimulation` is derived (CB-1 PM ruling): the
 * row was saved from a smile simulation (tc_smile_simulations.gallery_id), so
 * it is an AI picture and can never be picked into a consult.
 */
function toContract(r, fromSimulation = false) {
  return TcGalleryCase.parse({
    galleryId: r.gallery_id,
    legacyId: r.legacy_id,
    officeId: r.office_id,
    title: r.title,
    category: r.category,
    description: r.description,
    doctorName: r.doctor_name,
    beforeBlobKey: r.before_blob_key,
    afterBlobKey: r.after_blob_key,
    createdAt: iso(r.created_at),
    consentOnFile: r.consent_on_file === true,
    consentBy: r.consent_by ?? null,
    consentAt: iso(r.consent_at ?? null),
    fromSimulation,
  });
}

const GalleryCreate = TcGalleryCase.omit({
  galleryId: true,
  legacyId: true,
  officeId: true,
  createdAt: true,
  // CB-1: the consent mark is set ONLY by PUT /:id/consent, which records who
  // and when. A create can never arrive already marked.
  consentOnFile: true,
  consentBy: true,
  consentAt: true,
  fromSimulation: true,
})
  .partial({ category: true, description: true, doctorName: true })
  .strict();

async function loadOne(q, office, galleryId) {
  const res = await q.query(
    `SELECT ${COLS.join(', ')}, created_at FROM tc_gallery_cases
      WHERE office_id = $1 AND gallery_id = $2`,
    [office, galleryId]
  );
  if (!res.rows.length) return null;
  const sim = await q.query(
    'SELECT gallery_id FROM tc_smile_simulations WHERE office_id = $1 AND gallery_id = $2 LIMIT 1',
    [office, galleryId]
  );
  return toContract(res.rows[0], sim.rows.length > 0);
}

/** Insert one gallery row (shared with smile-sim's save-to-gallery). */
async function insertGalleryRow(q, row) {
  await q.query(
    `INSERT INTO tc_gallery_cases (${INSERT_COLS.join(', ')})
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      row.gallery_id,
      row.legacy_id,
      row.office_id,
      row.title,
      row.category,
      row.description,
      row.doctor_name,
      row.before_blob_key,
      row.after_blob_key,
      false,
    ]
  );
}

// ── GET / — list ────────────────────────────────────────────────────────────

router.get(
  '/',
  h(async (req, res) => {
    const { rows, simIds } = await tenantDb.withTenantDb(req, async (pool) => {
      const list = await pool.query(
        `SELECT ${COLS.join(', ')}, created_at FROM tc_gallery_cases
          WHERE office_id = $1 ORDER BY created_at DESC LIMIT 500`,
        [req.tcOffice]
      );
      const sims = await pool.query(
        'SELECT gallery_id FROM tc_smile_simulations WHERE office_id = $1 AND gallery_id IS NOT NULL',
        [req.tcOffice]
      );
      return { rows: list.rows, simIds: new Set(sims.rows.map((r) => String(r.gallery_id))) };
    });

    await auditTc(req, 'READ', 'tc_gallery', null);
    res.json({ success: true, gallery: rows.map((r) => toContract(r, simIds.has(String(r.gallery_id)))) });
  })
);

// ── POST / — create metadata (bytes must already be in Blob) ────────────────

router.post(
  '/',
  h(async (req, res) => {
    const input = parseBody(res, GalleryCreate, req.body);
    if (!input) return;

    const galleryId = randomUUID();
    const persisted = await withTenantTx(req, async (client) => {
      await insertGalleryRow(client, {
        gallery_id: galleryId,
        legacy_id: null,
        office_id: req.tcOffice,
        title: input.title,
        category: input.category ?? '',
        description: input.description ?? '',
        doctor_name: input.doctorName ?? '',
        before_blob_key: input.beforeBlobKey,
        after_blob_key: input.afterBlobKey,
      });
      return loadOne(client, req.tcOffice, galleryId);
    });

    await auditTc(req, 'CREATE', 'tc_gallery', galleryId);
    res.status(201).json({ success: true, galleryCase: persisted });
  })
);

// ── GET /:id ────────────────────────────────────────────────────────────────

router.get(
  '/:id',
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.id);
    if (!parsed.success) return notFound(res, 'gallery case');

    const found = await tenantDb.withTenantDb(req, (pool) => loadOne(pool, req.tcOffice, parsed.data));
    if (!found) return notFound(res, 'gallery case');

    await auditTc(req, 'READ', 'tc_gallery', parsed.data);
    res.json({ success: true, galleryCase: found });
  })
);

// ── DELETE /:id — metadata row only ─────────────────────────────────────────

router.delete(
  '/:id',
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.id);
    if (!parsed.success) return notFound(res, 'gallery case');

    const deleted = await tenantDb.withTenantDb(req, (pool) =>
      pool.query(
        'DELETE FROM tc_gallery_cases WHERE office_id = $1 AND gallery_id = $2 RETURNING gallery_id',
        [req.tcOffice, parsed.data]
      )
    );
    if (deleted.rows.length === 0) return notFound(res, 'gallery case');

    await auditTc(req, 'DELETE', 'tc_gallery', parsed.data);
    res.json({ success: true });
  })
);

// ── PUT /:id/consent — mark consent on file (CB-1) ──────────────────────────
// The office keeps the patient's consent on file; only teeth are ever shown,
// never faces. Records who and when. The UPDATE itself refuses to touch a row
// that is already marked (`consent_on_file = false` in its WHERE — the column
// is NOT NULL, so this is NOT consent_on_file), so a repeat or a racing second
// mark can never overwrite the first who/when: it returns the existing mark
// unchanged (200). Only a marked case may be picked into a consult; a smile
// simulation may be marked (harmless) but is still never pickable.

router.put(
  '/:id/consent',
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.id);
    if (!parsed.success) return notFound(res, 'gallery case');
    const actor = actorEmail(req);

    const persisted = await withTenantTx(req, async (client) => {
      const found = await loadOne(client, req.tcOffice, parsed.data);
      if (!found) return null;
      await client.query(
        `UPDATE tc_gallery_cases SET consent_on_file = $3, consent_by = $4, consent_at = now()
          WHERE office_id = $1 AND gallery_id = $2 AND consent_on_file = $5`,
        [req.tcOffice, parsed.data, true, actor, false]
      );
      return loadOne(client, req.tcOffice, parsed.data);
    });
    if (!persisted) return notFound(res, 'gallery case');

    await auditTc(req, 'UPDATE', 'tc_gallery_consent', parsed.data, { office: req.tcOffice });
    res.json({ success: true, galleryCase: persisted });
  })
);

// ── DELETE /:id/consent — remove the mark ───────────────────────────────────
// Clears all three columns; the audit row records who removed it. A consult
// that picked this case drops it on its next read.

router.delete(
  '/:id/consent',
  h(async (req, res) => {
    const parsed = Uuid.safeParse(req.params.id);
    if (!parsed.success) return notFound(res, 'gallery case');

    const persisted = await withTenantTx(req, async (client) => {
      const found = await loadOne(client, req.tcOffice, parsed.data);
      if (!found) return null;
      if (!found.consentOnFile) return found;
      await client.query(
        `UPDATE tc_gallery_cases SET consent_on_file = $3, consent_by = $4, consent_at = $5
          WHERE office_id = $1 AND gallery_id = $2`,
        [req.tcOffice, parsed.data, false, null, null]
      );
      return loadOne(client, req.tcOffice, parsed.data);
    });
    if (!persisted) return notFound(res, 'gallery case');

    await auditTc(req, 'DELETE', 'tc_gallery_consent', parsed.data, { office: req.tcOffice });
    res.json({ success: true, galleryCase: persisted });
  })
);

module.exports = router;
module.exports.insertGalleryRow = insertGalleryRow;
module.exports.GALLERY_COLS = COLS;
