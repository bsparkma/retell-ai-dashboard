'use strict';

/**
 * RF-1: a specialist's BLANK referral form (or card) on the directory — the
 * handlers, mounted by two routers with their own gates:
 *
 *   TC (tc.full)          POST /api/tc/referrals/directory/:id/form   upload / replace
 *                         GET  /api/tc/referrals/directory/:id/form   the current file
 *   Hygiene (hyg.write)   GET  /api/hyg/visit/:aptNum/referral-directory/:entryId/form
 *
 * R4's PATH, REUSED (./referralAttachments.js, services/tc/referralAttachmentStore.js):
 *   - the same private Blob container, configured by name, no SAS; bytes leave
 *     only through these authenticated routes;
 *   - the same multer limits (memory only, one file, ≤ 10 MB), the same magic
 *     -number sniff, the same filename sanitizer and Content-Disposition;
 *   - NARROWER types: PDF, PNG or JPEG only (WebP / GIF are refused 415);
 *   - storage unconfigured / container missing → 503 and NO row;
 *   - the blob is written FIRST and the row only after storage confirmed it,
 *     in one transaction with the audit row; a failure after the blob write
 *     leaves an orphan blob (findable), never a row claiming a file that is
 *     not there;
 *   - VIEW is FETCH, AUDIT, SERVE: a failed audit refuses the view, and the
 *     answer is `private, no-store`, so every look comes back here and is
 *     audited.
 *
 * VERSIONED, NEVER DELETED: a replacement is the next version, under a row
 * lock on the directory entry; the old row stays (the app role cannot UPDATE
 * or DELETE the table). The first upload audits CREATE; a replacement audits
 * UPDATE with prior_state `version_<n>`.
 *
 * The office is the request's server-derived one (requireOffice / the hygiene
 * office), in every WHERE: an entry id from another office is a 404.
 *
 * A blank form carries no patient. No Open Dental. Nothing sends.
 */

const { contract, actorEmail, auditTc } = require('./helpers');
const { audit } = require('../../platform/audit');
const { withTenantTx } = require('./tx');
const tenantDb = require('../../platform/tenantDb');
const formStore = require('./referralDirectoryFormStore');
const attachments = require('./referralAttachments');
const blob = require('../../services/tc/referralAttachmentStore');

const ALLOWED = new Set(contract.TC_REFERRAL_DIRECTORY_FORM_TYPES);
const RESOURCE = 'tc_referral_directory_form';
const STORAGE_DOWN = "Form storage isn't set up here yet. Nothing was saved.";

function refuse(res, status, error, code) {
  return res.status(status).json({ success: false, error, code });
}

/** multer, R4's: one file in a multipart field named "file", ≤ 10 MB, memory only. */
const receiveFile = attachments.receiveFile;

/**
 * POST — upload (version 1) or replace (the next version) one entry's form.
 *
 * @param {{ officeOf: (req) => string, entryIdOf: (req) => string }} opts
 */
function uploadHandler({ officeOf, entryIdOf }) {
  return async (req, res) => {
    const office = officeOf(req);
    const entryId = entryIdOf(req);
    if (!contract.z.string().uuid().safeParse(entryId).success) {
      return refuse(res, 400, 'Invalid directory entry id', 'INVALID_ID');
    }
    // Fail closed BEFORE anything is read or stored.
    if (!blob.isConfigured()) return refuse(res, 503, STORAGE_DOWN, 'REFERRAL_STORAGE_UNAVAILABLE');
    const file = req.file;
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      return refuse(res, 400, 'Choose a file to upload.', 'INVALID_UPLOAD');
    }
    const contentType = blob.sniffContentType(file.buffer);
    if (!contentType || !ALLOWED.has(contentType)) {
      return refuse(res, 415, "A specialist's form can be a PDF, PNG or JPEG.", 'FORM_TYPE_NOT_ALLOWED');
    }
    const tenantSlug = req.tenant && req.tenant.slug;
    if (!tenantSlug) return refuse(res, 403, 'No practice for this request', 'NO_TENANT');
    const fileName = attachments.sanitizeFilename(file.originalname, contentType);
    const actor = actorEmail(req);
    const refusal = (status, error, code) => Object.assign(new Error(code), { refusal: [status, error, code] });

    let outcome;
    try {
      outcome = await withTenantTx(req, async (client) => {
        // Lock the entry FIRST: the version read below cannot be overtaken by
        // a second upload committing in between.
        const entry = await formStore.lockEntry(client, office, entryId);
        if (!entry) throw refusal(404, 'Directory entry not found', 'NOT_FOUND');
        const prior = await formStore.currentForm(client, office, entryId);
        const version = prior ? Number(prior.version) + 1 : 1;
        // The bytes first; the row only once storage confirmed them.
        const stored = await blob.putAttachment({ tenantSlug, data: file.buffer, contentType, entity: 'referral-form' });
        const row = await formStore.insertForm(client, {
          office,
          entryId,
          version,
          fileName,
          contentType,
          sizeBytes: stored.bytes,
          blobKey: stored.key,
          actor,
        });
        if (!row) throw new Error('referral form row was not stored');
        await auditTc(req, prior ? 'UPDATE' : 'CREATE', RESOURCE, String(row.form_id), {
          office,
          sourceRef: `directory_entry:${entryId}`,
          priorState: prior ? `version_${Number(prior.version)}` : null,
        });
        return { row, replaced: Boolean(prior) };
      });
    } catch (err) {
      if (err && err.refusal) return refuse(res, ...err.refusal);
      if (err && err.code === 'REFERRAL_STORAGE_UNAVAILABLE') {
        console.error(`[tc/referralDirectoryForms] office=${office} storage unavailable: ${err.message}`);
        return refuse(res, 503, STORAGE_DOWN, 'REFERRAL_STORAGE_UNAVAILABLE');
      }
      throw err;
    }
    return res.status(outcome.replaced ? 200 : 201).json({ success: true, form: formStore.toForm(outcome.row) });
  };
}

/**
 * GET — the current form's bytes. FETCH, AUDIT, SERVE.
 *
 * @param {{ officeOf: (req) => string, entryIdOf: (req) => string }} opts
 */
function viewHandler({ officeOf, entryIdOf }) {
  return async (req, res) => {
    const office = officeOf(req);
    const entryId = entryIdOf(req);
    if (!contract.z.string().uuid().safeParse(entryId).success) {
      return refuse(res, 400, 'Invalid directory entry id', 'INVALID_ID');
    }
    const row = await tenantDb.withTenantDb(req, (pool) => formStore.currentForm(pool, office, entryId));
    if (!row) return refuse(res, 404, 'No referral form is on file for this specialist', 'NOT_FOUND');
    const contentType = blob.contentTypeForKey(row.blob_key);
    if (!blob.isConfigured() || !contentType) {
      return refuse(res, 503, "Form storage isn't available here.", 'REFERRAL_STORAGE_UNAVAILABLE');
    }
    const formId = String(row.form_id);
    let bytes;
    try {
      bytes = await blob.getAttachment(String(row.blob_key));
    } catch (err) {
      console.error(`[tc/referralDirectoryForms] office=${office} form=${formId} read failed:`, (err && err.message) || err);
      // An attempt, not a read: nothing was served.
      await audit(req, {
        action: 'READ',
        resourceType: RESOURCE,
        resourceId: formId,
        result: 'ERROR',
        office,
        sourceRef: `directory_entry:${entryId}`,
      }).catch(() => {});
      return refuse(res, 502, 'The stored form could not be read', 'FORM_READ_FAILED');
    }

    // The trail precedes the bytes: a failed audit throws, and nothing is served.
    await auditTc(req, 'READ', RESOURCE, formId, { office, sourceRef: `directory_entry:${entryId}` });

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', attachments.contentDisposition(row.file_name));
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Cache-Control', 'private, no-store');
    return res.end(bytes);
  };
}

module.exports = { RESOURCE, receiveFile, uploadHandler, viewHandler };
