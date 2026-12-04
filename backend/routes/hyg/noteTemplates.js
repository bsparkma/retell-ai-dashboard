'use strict';

/**
 * /api/hyg/note-templates — hygiene note templates as versioned data per
 * office (TE-1). No editor screen yet (TE-2); this is the API it will use.
 *
 *   GET  /?office=                               every visit type's EFFECTIVE
 *                                                template for the office, and
 *                                                whether the caller may edit
 *   GET  /:visitType/versions?office=            the kept versions: version,
 *                                                action, who, when — NO wording
 *   POST /:visitType?office=          { lines, baseVersion? }  save a new version
 *   POST /:visitType/restore?office=  { version } make an earlier one current
 *   POST /:visitType/reset?office=    {}        back to CareIN's shipped template
 *   POST /:visitType/copy?office=     { targetOffice }  copy this office's
 *                                                template into the other office
 *
 * Saving goes live: there is no approval step. Every write is a NEW version
 * (hyg_note_templates is append-only), so nothing is ever lost and any earlier
 * version can be restored.
 *
 * THE GATES. Mounted under /api/hyg: requireModule('hyg'), then
 * requireReadWrite('hyg.read', 'hyg.write') by method, then requireOffice (the
 * validated `?office=`, one of the session tenant's offices, on
 * req.hygOffice). Every WRITE then passes the `hyg.template_edit` gate — `admin.all`, a practice
 * admin — OR the per-user grant an admin sets on the Users page
 * (noteTemplateEditors.canEditTemplates). A disabled account has no role and is
 * refused before any of this. 403 FORBIDDEN { action: 'hyg.template_edit' }.
 *
 * THE OFFICE AND THE USER ARE SERVER-DERIVED. Bodies are .strict(): none can
 * carry an office or a user. A copy's TARGET is the one office a body names,
 * and it must be another of the session tenant's offices (the same check
 * ?office= gets) — the caller's edit right is tenant-wide, so holding it here
 * is holding it there.
 *
 * THE WORDING must pass the schema (NoteTemplateLinesSchema: plain one-line
 * ASCII), the platform's sanitizeForOd UNCHANGED (400 NOTE_TEMPLATE_NOT_OD_SAFE)
 * and templateProblems (400 NOTE_TEMPLATE_INVALID, with every named reason).
 * TE-3b: templateWording includes a fill-in's own choices, so they get the same
 * Open Dental-safe check; and a SAVE also runs templateSaveProblems (the label
 * rules), which restore, copy and the load path deliberately do not.
 * Unknown or RETIRED visit type: 400 INVALID_VISIT_TYPE.
 *
 * HONEST SAVE: the store inserts, then reads the version back; the answer is
 * the effective template as it now stands. 500 SAVE_NOT_CONFIRMED otherwise.
 *
 * NO SILENT OVERWRITE (TE-2): a save may carry `baseVersion`, the version the
 * editor loaded (null = CareIN's template). When it is no longer the office's
 * current effective version the save is refused 409 NOTE_TEMPLATE_CHANGED with
 * `currentVersion`, and nothing is written — checked inside the insert itself
 * (noteTemplateStore INSERT_NEXT_IF_BASE). Absent = TE-1's behaviour exactly.
 * Restore, reset and copy take no base version.
 *
 * AUDIT: one row per save / restore / reset / copy — action CREATE (a new
 * version is created; the audit_log.action CHECK admits no new verb),
 * resource_type 'hyg_note_template', resource_id '<office>:<visitType>:v<N>',
 * office = the office whose template changed, origin_office = the source office
 * on a copy, prior_state '<before>:<action>' (before: shipped | v<N> |
 * invalid_v<N>; action: save | reset | copy | restore_v<N>). NEVER the wording.
 * A failed audit write after the insert answers 500 SAVED_AUDIT_FAILED (saved,
 * and says so). Reads are config reads and are not audited.
 *
 * ZERO OPEN DENTAL. Nothing here resolves an Open Dental handle; the template
 * only shapes the note a hygienist previews and sends herself.
 */

const express = require('express');

const contract = require('../../hyg/contract.gen.cjs');
const tenantDb = require('../../platform/tenantDb');
const { audit, AuditError } = require('../../platform/audit');
const { isSessionOffice } = require('../../platform/officeGate');
const { sanitizeForOd } = require('../../utils/sanitizeForOd');
const { actorEmail } = require('./helpers');
const store = require('../../services/hyg/noteTemplateStore');
const editors = require('../../services/hyg/noteTemplateEditors');

const router = express.Router();

function fail(res, status, error, code, extra = {}) {
  return res.status(status).json({ success: false, error, code, ...extra });
}

/** Async handler with the platform's error shape. */
function h(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error('[hyg-note-templates] ' + req.method + ' failed:', err && err.message ? err.message : err);
      if (res.headersSent) return;
      if (err instanceof AuditError) fail(res, 500, 'The audit trail could not be written.', 'AUDIT_FAILED');
      else fail(res, 500, 'Could not complete that note template request', 'INTERNAL_ERROR');
    }
  };
}

/** The path's visit type, or a 400 sent. Retired types are refused like unknown ones. */
function visitTypeFrom(req, res) {
  const raw = req.params.visitType;
  if (!contract.isEditableVisitType(raw)) {
    const live = contract.VISIT_TYPES.filter((t) => !contract.RETIRED_VISIT_TYPES.has(t));
    fail(res, 400, `No such visit type for a note template. Visit types: ${live.join(', ')}`, 'INVALID_VISIT_TYPE');
    return null;
  }
  return raw;
}

/** Parse a body with a .strict() schema, or a 400 sent. */
function bodyFrom(res, schema, body) {
  const parsed = schema.safeParse(body ?? {});
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = issue && issue.path.length > 0 ? issue.path.join('.') : 'body';
  fail(res, 400, `${field}: ${issue ? issue.message : 'is not valid'}`, 'INVALID_BODY', { field });
  return null;
}

/** 403 for a caller who may not edit templates. */
function forbid(res) {
  return fail(res, 403, 'You do not have permission to edit hygiene note templates', 'FORBIDDEN', {
    action: 'hyg.template_edit',
  });
}

/** A store refusal → its HTTP status. */
const STORE_STATUS = Object.freeze({
  NOTE_TEMPLATE_INVALID: 422,
  VERSION_NOT_FOUND: 404,
  VERSION_IS_RESET: 409,
  NOTHING_TO_COPY: 409,
  COPY_SAME_OFFICE: 400,
  VERSION_RACE: 409,
  NOTE_TEMPLATE_CHANGED: 409,
  SAVE_NOT_CONFIRMED: 500,
});

function storeRefusal(res, out) {
  const extra = Array.isArray(out.reasons) ? { reasons: out.reasons } : {};
  if (out.code === 'NOTE_TEMPLATE_CHANGED') extra.currentVersion = out.currentVersion;
  return fail(res, STORE_STATUS[out.code] || 500, out.message, out.code, extra);
}

/** `shipped` | `v3` | `invalid_v3` — what the template was before this write. */
function priorSlug(prior) {
  if (prior.source === 'shipped') return 'shipped';
  if (prior.source === 'invalid') return `invalid_v${prior.version}`;
  return `v${prior.version}`;
}

/**
 * Audit one new version. Returns true when audited; on an audit-store failure
 * answers 500 SAVED_AUDIT_FAILED (the version IS saved) and returns false.
 */
async function auditVersion(req, res, { office, visitType, version, prior, actionSlug, originOffice = null }) {
  try {
    await audit(req, {
      action: 'CREATE',
      resourceType: 'hyg_note_template',
      resourceId: `${office}:${visitType}:v${version}`,
      result: 'SUCCESS',
      office,
      originOffice,
      sourceRef: null,
      priorState: `${priorSlug(prior)}:${actionSlug}`,
    });
    return true;
  } catch (err) {
    // ANY failure here is after the insert: the version IS saved. Say so,
    // rather than a generic 500 that invites a retry (and a second version).
    console.error('[hyg-note-templates] saved, but the audit write failed:', err && err.message ? err.message : err);
    fail(
      res,
      500,
      'The template was saved, but its audit entry could not be written. Reload to see it, and tell your administrator.',
      'SAVED_AUDIT_FAILED'
    );
    return false;
  }
}

// ── reads ────────────────────────────────────────────────────────────────────

router.get(
  '/',
  h(async (req, res) => {
    const office = req.hygOffice;
    const { templates, canEdit } = await tenantDb.withTenantDb(req, async (pool) => ({
      templates: await store.effectiveTemplates(pool, office),
      canEdit: await editors.canEditTemplates(req, pool),
    }));
    return res.json({ success: true, office, canEdit, templates });
  })
);

router.get(
  '/:visitType/versions',
  h(async (req, res) => {
    const office = req.hygOffice;
    const visitType = visitTypeFrom(req, res);
    if (visitType === null) return undefined;
    const versions = await tenantDb.withTenantDb(req, (pool) => store.listVersions(pool, office, visitType));
    return res.json({ success: true, office, visitType, versions });
  })
);

// ── writes ───────────────────────────────────────────────────────────────────

/**
 * The shared shape of every write: visit type, permission, body, then the
 * action — all inside the request's tenant connection.
 */
function write(schema, run) {
  return h(async (req, res) => {
    const office = req.hygOffice;
    const visitType = visitTypeFrom(req, res);
    if (visitType === null) return undefined;
    return tenantDb.withTenantDb(req, async (pool) => {
      // Permission BEFORE the body, so a caller who may not edit learns
      // nothing about what a valid template looks like.
      if (!(await editors.canEditTemplates(req, pool))) return forbid(res);
      const body = bodyFrom(res, schema, req.body);
      if (body === null) return undefined;
      return run({ req, res, pool, office, visitType, body, actor: actorEmail(req) });
    });
  });
}

router.post(
  '/:visitType',
  write(contract.NoteTemplateSaveRequestSchema, async ({ req, res, pool, office, visitType, body, actor }) => {
    // The platform's own Open Dental sanitizer FIRST, so a smart quote or a long
    // dash is named for what it is: wording Open Dental would not receive unchanged.
    const unsafe = contract.templateWording(body.lines).some((text) => sanitizeForOd(text) !== text);
    if (unsafe) {
      return fail(
        res,
        400,
        'Some of this wording would be changed on its way into Open Dental (curly quotes, long dashes or special spaces). Use plain keyboard characters.',
        'NOTE_TEMPLATE_NOT_OD_SAFE'
      );
    }
    // TE-3b: the label rules are SAVE-time rules: a stored row is never refused for them.
    const problems = [
      ...contract.templateProblems(visitType, body.lines),
      ...contract.templateSaveProblems(visitType, body.lines),
    ];
    if (problems.length > 0) {
      return fail(res, 400, problems.map((p) => p.message).join(' '), 'NOTE_TEMPLATE_INVALID', {
        reasons: problems.map((p) => p.message),
        problems: problems.map((p) => p.code),
      });
    }
    // `baseVersion` absent stays undefined (TE-1's unguarded save); null and a
    // number are both real answers ("I loaded CareIN's template" / "I loaded vN").
    const out = await store.save(pool, { office, visitType, lines: body.lines, actor, baseVersion: body.baseVersion });
    if (!out.ok) return storeRefusal(res, out);
    if (!(await auditVersion(req, res, { office, visitType, version: out.version, prior: out.prior, actionSlug: 'save' }))) {
      return undefined;
    }
    const template = await store.effectiveTemplate(pool, office, visitType);
    return res.json({ success: true, office, version: out.version, template });
  })
);

router.post(
  '/:visitType/restore',
  write(contract.NoteTemplateRestoreRequestSchema, async ({ req, res, pool, office, visitType, body, actor }) => {
    const out = await store.restore(pool, { office, visitType, version: body.version, actor });
    if (!out.ok) return storeRefusal(res, out);
    const ok = await auditVersion(req, res, {
      office,
      visitType,
      version: out.version,
      prior: out.prior,
      actionSlug: `restore_v${body.version}`,
    });
    if (!ok) return undefined;
    const template = await store.effectiveTemplate(pool, office, visitType);
    return res.json({ success: true, office, version: out.version, template });
  })
);

router.post(
  '/:visitType/reset',
  write(contract.NoteTemplateResetRequestSchema, async ({ req, res, pool, office, visitType, actor }) => {
    const out = await store.reset(pool, { office, visitType, actor });
    if (!out.ok) return storeRefusal(res, out);
    if (!(await auditVersion(req, res, { office, visitType, version: out.version, prior: out.prior, actionSlug: 'reset' }))) {
      return undefined;
    }
    const template = await store.effectiveTemplate(pool, office, visitType);
    return res.json({ success: true, office, version: out.version, template });
  })
);

router.post(
  '/:visitType/copy',
  write(contract.NoteTemplateCopyRequestSchema, async ({ req, res, pool, office, visitType, body, actor }) => {
    const target = body.targetOffice;
    if (target === office) {
      return fail(res, 400, 'Choose the other office to copy this template into.', 'COPY_SAME_OFFICE');
    }
    // Another of THIS practice's offices, by the same check ?office= gets.
    if (!isSessionOffice(req, target)) {
      return fail(res, 400, 'That is not one of this practice\'s offices.', 'INVALID_TARGET_OFFICE');
    }
    const out = await store.copyToOffice(pool, { office, target, visitType, actor });
    if (!out.ok) return storeRefusal(res, out);
    const ok = await auditVersion(req, res, {
      office: target,
      visitType,
      version: out.version,
      prior: out.prior,
      actionSlug: 'copy',
      originOffice: office,
    });
    if (!ok) return undefined;
    const template = await store.effectiveTemplate(pool, target, visitType);
    return res.json({ success: true, office, targetOffice: target, version: out.version, template });
  })
);

module.exports = router;
