'use strict';

/**
 * /api/admin/office-settings/office-logos — Admin → Office settings → the
 * OFFICE LOGO shown on the patient's treatment plan page (CB-P2).
 *
 *   GET  /                        every office of the practice: its logo (or none)
 *                                 and whether logo storage is set up here
 *   POST /?office=                upload or replace (multipart, one field "file";
 *                                 PNG, JPEG or WEBP by its BYTES, ≤ 500 KB,
 *                                 ≤ 4096 px a side; NEVER SVG)
 *   POST /remove?office=          {} — the office has no logo again
 *   GET  /image?office=           the logo's bytes, for the card's preview
 *
 * THE GATE is Office settings' own: `requirePermission('admin.all')` at the
 * /api/admin/office-settings mount (server.js), and the tc module guard
 * (routes/adminOfficeSettings.js) — a logo is shown only on TC's plan page.
 * THE OFFICE is `?office=`, checked against the SESSION tenant's offices
 * (requireOffice, platform/officeGate.js) and used in every WHERE; a body
 * never names one.
 *
 * THE TYPE is decided from the bytes (shared/tc/officeLogo.ts
 * officeLogoInspect) — a claimed content type and a filename play no part —
 * and the type found is what is stored and later served. Anything else in
 * the form (a second file, a text field) is refused.
 *
 * HONEST SAVE: an upload or a remove answers the office's logo AS READ BACK;
 * 500 SAVE_NOT_CONFIRMED otherwise. Storage not set up: 503
 * OFFICE_LOGO_STORAGE_UNAVAILABLE and nothing saved.
 *
 * AUDIT (ids, slugs and the office only — never a filename): resource type
 * `tc_office_logo`, resource id = the logo id, prior_state `logo_none` (none
 * before) | `logo_set` (one replaced or removed); CREATE an upload over none,
 * UPDATE a replace, DELETE a remove. Written inside the save's transaction: a
 * failed audit write saves nothing. Reading (the list, the preview bytes) is a
 * config read with no PHI and is not audited, like the other settings GETs.
 *
 * No Open Dental, no patient data.
 */

const express = require('express');
const multer = require('multer');
const { randomUUID } = require('node:crypto');

const contract = require('../tc/contract.gen.cjs');
const { requireOffice, actorEmail } = require('./tc/helpers');
const { withTenantTx } = require('./tc/tx');
const tenantDb = require('../platform/tenantDb');
const { audit, AuditError } = require('../platform/audit');
const { sessionTenantSlug } = require('../platform/sessionTenant');
const { realOffices } = require('../config/tcOfficeSwitch');
const assets = require('../services/tc/printAssetStore');
const logoStore = require('./tc/officeLogoStore');

const {
  OFFICE_LOGO_MAX_BYTES,
  OFFICE_LOGO_MAX_SIDE,
  OFFICE_LOGO_CONTENT_TYPES,
  TC_OFFICE_LOGO_ERROR: E,
  TcOfficeLogo,
  TcOfficeLogoRemoveRequest,
  officeLogoInspect,
} = contract;

const RESOURCE = 'tc_office_logo';
const UNAVAILABLE = 'Logo storage is not set up for this environment. Nothing was saved; the plan page shows the office name.';

const router = express.Router();

function fail(res, status, error, code) {
  return res.status(status).json({ success: false, error, code });
}

/** Async handler with the platform's error shape. */
function h(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error('[office-logos] ' + req.method + ' failed:', err && err.message ? err.message : err);
      if (res.headersSent) return;
      if (err instanceof AuditError) fail(res, 500, 'The audit trail could not be written, so nothing was saved.', 'AUDIT_FAILED');
      else fail(res, 500, 'Could not save the office logo', 'INTERNAL_ERROR');
    }
  };
}

function summaryOf(row) {
  const s = logoStore.toSummary(row);
  return s ? TcOfficeLogo.parse(s) : null;
}

/**
 * What a file's bytes are, or the refusal. Exported for the tests.
 * @param {Buffer} buf
 * @returns {{ ok: true, contentType: string } | { ok: false, status: number, code: string, error: string }}
 */
function checkLogoBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    return { ok: false, status: 400, code: E.OFFICE_LOGO_INVALID_UPLOAD, error: 'Choose an image to upload.' };
  }
  if (buf.length > OFFICE_LOGO_MAX_BYTES) {
    return { ok: false, status: 413, code: E.OFFICE_LOGO_TOO_LARGE, error: 'A logo must be 500 KB or smaller.' };
  }
  const found = officeLogoInspect(new Uint8Array(buf.buffer, buf.byteOffset, buf.length));
  if (!found || !OFFICE_LOGO_CONTENT_TYPES.includes(found.contentType)) {
    return { ok: false, status: 415, code: E.OFFICE_LOGO_TYPE_NOT_ALLOWED, error: 'A logo must be a PNG, JPEG or WEBP image (not SVG).' };
  }
  if (!(found.width > 0 && found.height > 0) || found.width > OFFICE_LOGO_MAX_SIDE || found.height > OFFICE_LOGO_MAX_SIDE) {
    return {
      ok: false,
      status: 415,
      code: E.OFFICE_LOGO_UNREADABLE,
      error: `That image could not be read, or it is larger than ${OFFICE_LOGO_MAX_SIDE} pixels a side. Save it again as a standard PNG, JPEG or WEBP.`,
    };
  }
  return { ok: true, contentType: found.contentType };
}

// ── GET / — every office ───────────────────────────────────────────────────

router.get(
  '/',
  h(async (req, res) => {
    const offices = realOffices(sessionTenantSlug(req));
    const rows = await tenantDb.withTenantDb(req, (pool) => logoStore.rowsFor(pool, offices));
    return res.json({
      success: true,
      storageConfigured: assets.isConfigured(),
      offices: offices.map((office) => ({ office, logo: summaryOf(rows.get(office) || null) })),
    });
  })
);

// ── GET /image — the bytes, for the card ───────────────────────────────────

router.get(
  '/image',
  requireOffice,
  h(async (req, res) => {
    const office = req.tcOffice;
    const row = await tenantDb.withTenantDb(req, (pool) => logoStore.rowFor(pool, office));
    if (!row) return fail(res, 404, 'This office has no logo', E.NO_OFFICE_LOGO);
    let bytes;
    try {
      bytes = await assets.getLogo(String(row.blob_key));
    } catch (err) {
      if (err && err.code === 'PRINT_LOGO_STORAGE_UNAVAILABLE') return fail(res, 503, UNAVAILABLE, E.OFFICE_LOGO_STORAGE_UNAVAILABLE);
      throw err;
    }
    res.set('Content-Type', String(row.content_type));
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.send(bytes);
  })
);

// ── POST / — upload or replace ─────────────────────────────────────────────

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: OFFICE_LOGO_MAX_BYTES + 1, files: 1, fields: 0 },
});

function receiveLogo(req, res, next) {
  // Fail closed BEFORE a byte is read when there is nowhere to put it.
  if (!assets.isConfigured()) return fail(res, 503, UNAVAILABLE, E.OFFICE_LOGO_STORAGE_UNAVAILABLE);
  return upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return fail(res, 413, 'A logo must be 500 KB or smaller.', E.OFFICE_LOGO_TOO_LARGE);
    return fail(res, 400, 'Send exactly one image, in a multipart field named "file", and nothing else.', E.OFFICE_LOGO_INVALID_UPLOAD);
  });
}

router.post(
  '/',
  requireOffice,
  receiveLogo,
  h(async (req, res) => {
    const office = req.tcOffice;
    const extra = req.body && typeof req.body === 'object' ? Object.keys(req.body) : [];
    if (!req.file || extra.length > 0) {
      return fail(res, 400, 'Send exactly one image, in a multipart field named "file", and nothing else.', E.OFFICE_LOGO_INVALID_UPLOAD);
    }
    const checked = checkLogoBytes(req.file.buffer);
    if (!checked.ok) return fail(res, checked.status, checked.error, checked.code);
    const tenantSlug = req.tenant && req.tenant.slug;
    if (!tenantSlug) return fail(res, 403, 'No practice for this request', 'NO_TENANT');
    const actor = String(actorEmail(req)).trim().toLowerCase();

    let stored;
    try {
      stored = await assets.putOfficeLogo({ tenantSlug, office, data: req.file.buffer, contentType: checked.contentType });
    } catch (err) {
      if (err && err.code === 'PRINT_LOGO_STORAGE_UNAVAILABLE') {
        console.error(`[office-logos] office=${office} logo storage unavailable`);
        return fail(res, 503, UNAVAILABLE, E.OFFICE_LOGO_STORAGE_UNAVAILABLE);
      }
      throw err;
    }
    const logoId = randomUUID();
    try {
      await withTenantTx(req, async (client) => {
        const prior = await logoStore.rowFor(client, office);
        await logoStore.setLogo(client, {
          office,
          logoId,
          blobKey: stored.key,
          contentType: checked.contentType,
          byteSize: req.file.buffer.length,
          actor,
          at: new Date().toISOString(),
        });
        // Inside the transaction: no trail, no save.
        await audit(req, {
          action: prior ? 'UPDATE' : 'CREATE',
          resourceType: RESOURCE,
          resourceId: logoId,
          result: 'SUCCESS',
          office,
          sourceRef: null,
          priorState: prior ? 'logo_set' : 'logo_none',
        });
      });
    } catch (err) {
      // The bytes are stored but nothing points at them. Named by office only.
      console.error(`[office-logos] office=${office} logo stored but not saved: ${(err && err.message) || err}`);
      throw err;
    }
    const row = await tenantDb.withTenantDb(req, (pool) => logoStore.rowFor(pool, office));
    if (!row || String(row.logo_id) !== logoId) {
      return fail(res, 500, 'The logo could not be read back as saved. Reload before trusting it.', 'SAVE_NOT_CONFIRMED');
    }
    return res.status(201).json({ success: true, office, logo: summaryOf(row) });
  })
);

// ── POST /remove ───────────────────────────────────────────────────────────

router.post(
  '/remove',
  requireOffice,
  h(async (req, res) => {
    const office = req.tcOffice;
    const body = TcOfficeLogoRemoveRequest.safeParse(req.body ?? {});
    if (!body.success) return fail(res, 400, 'Send {} and nothing else.', 'INVALID_BODY');
    await withTenantTx(req, async (client) => {
      const removed = await logoStore.removeLogo(client, office);
      if (removed) {
        await audit(req, {
          action: 'DELETE',
          resourceType: RESOURCE,
          resourceId: removed,
          result: 'SUCCESS',
          office,
          sourceRef: null,
          priorState: 'logo_set',
        });
      }
    });
    const row = await tenantDb.withTenantDb(req, (pool) => logoStore.rowFor(pool, office));
    if (row) return fail(res, 500, 'The change could not be read back as saved. Reload before trusting it.', 'SAVE_NOT_CONFIRMED');
    return res.json({ success: true, office, logo: null });
  })
);

module.exports = router;
module.exports.checkLogoBytes = checkLogoBytes;
