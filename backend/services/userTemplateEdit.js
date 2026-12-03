'use strict';

/**
 * "Can edit hygiene note templates" — one checkbox on a person's row of the
 * Users page (TE-1). One rule set, two doors, the #304 signature pattern:
 *
 *   routes/users.js     /api/users/:email/template-edit                              own practice
 *   routes/platform.js  /api/platform/practices/:tenantId/users/:email/template-edit any practice
 *
 * THE PERSON is the app_user row named in the path, looked up server-side in
 * the door's tenant; the body is `{ granted }` and nothing else (.strict()).
 * The STORAGE is the practice's own tenant table hyg_note_template_editors
 * (services/hyg/noteTemplateEditors.js), so no control-plane change.
 *
 *   ADMIN     a practice admin can always edit templates. Their row answers
 *             `viaRole: true` and the checkbox shows on and locked; a PUT for
 *             an admin is refused 409 ADMIN_ALWAYS_EDITS rather than storing a
 *             grant that would mean nothing.
 *   DISABLED  a disabled account's grant is ignored at use (it has no role).
 *             Turning it ON is refused 409 USER_DISABLED, as the signature is;
 *             turning it off is allowed.
 *   WHO SETS  only an admin: both doors are admin-only at their mounts
 *             (/api/users is admin.all, /api/platform is super_admin).
 *
 * AUDIT: one row per change in the practice's own log — resource_type
 * 'hyg_template_editor', resource_id the email, prior_state
 * '<was>:<now>' from none | granted | not_granted. Never anything else. A
 * failed audit after the write answers 500 SAVED_AUDIT_FAILED (saved, and
 * says so), the Practice staff page's rule.
 *
 * Staff, not patients: nothing here is PHI. No Open Dental call anywhere.
 */

const contract = require('../hyg/contract.gen.cjs');
const { roleHasPermission } = require('../config/permissions');
const registry = require('../platform/registry');
const editors = require('./hyg/noteTemplateEditors');

/**
 * @typedef {{ query: Function }} Pool
 * @typedef {(entry: Record<string, unknown>) => Promise<unknown>} AuditWriter
 * @typedef {{ ok: true, status: number, templateEdit: { email: string, granted: boolean, viaRole: boolean,
 *             disabled: boolean, effective: boolean } }
 *         | { ok: false, status: number, error: string, code: string, extra?: Record<string, unknown> }} Outcome
 */

function refuse(status, error, code, extra) {
  return extra ? { ok: false, status, error, code, extra } : { ok: false, status, error, code };
}

/** What the page shows for one person. */
function view(user, granted) {
  const viaRole = roleHasPermission(user.role, editors.ROLE_ACTION);
  const disabled = user.status === 'disabled';
  const effective = !disabled && (viaRole || (granted && roleHasPermission(user.role, 'hyg.write')));
  return { email: String(user.email).toLowerCase(), granted, viaRole, disabled, effective };
}

async function loadUser(tenantId, rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  const row = await registry.getTenantUser(tenantId, email);
  if (!row) return { refusal: refuse(404, 'No such user in this practice', 'USER_NOT_FOUND') };
  return { row };
}

const slug = (granted) => (granted === null ? 'none' : granted ? 'granted' : 'not_granted');

/**
 * GET — whether this person may edit hygiene note templates.
 * @param {{ tenantId: string, pool: Pool, email: unknown }} input
 * @returns {Promise<Outcome>}
 */
async function getTemplateEdit({ tenantId, pool, email }) {
  const loaded = await loadUser(tenantId, email);
  if ('refusal' in loaded) return loaded.refusal;
  const row = await editors.find(pool, loaded.row.email);
  return { ok: true, status: 200, templateEdit: view(loaded.row, Boolean(row && row.granted)) };
}

/**
 * PUT — grant or revoke it.
 * @param {{ tenantId: string, actor: { email: string }, audit: AuditWriter, pool: Pool,
 *           email: unknown, body: unknown }} input
 * @returns {Promise<Outcome>}
 */
async function saveTemplateEdit({ tenantId, actor, audit, pool, email, body }) {
  const parsed = contract.TemplateEditGrantInputSchema.safeParse(body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue && issue.path.length > 0 ? issue.path.join('.') : 'body';
    return refuse(400, `${field}: ${issue ? issue.message : 'is not valid'}`, 'INVALID_BODY', { field });
  }
  const { granted } = parsed.data;

  const loaded = await loadUser(tenantId, email);
  if ('refusal' in loaded) return loaded.refusal;
  const user = loaded.row;

  if (roleHasPermission(user.role, editors.ROLE_ACTION)) {
    return refuse(409, 'Practice admins can always edit note templates; there is nothing to change.', 'ADMIN_ALWAYS_EDITS');
  }
  if (user.status === 'disabled' && granted) {
    return refuse(
      409,
      'This account is disabled. Re-enable it before letting it edit note templates.',
      'USER_DISABLED'
    );
  }

  const out = await editors.set(pool, { email: user.email, granted, actor: actor.email });
  if (!out.ok) {
    await audit({
      action: 'UPDATE',
      resourceType: 'hyg_template_editor',
      resourceId: editors.normalizeEmail(user.email),
      result: 'ERROR',
      office: null,
      sourceRef: null,
      priorState: null,
    });
    return refuse(500, 'The change could not be read back, so it is not confirmed. Reload to see what was saved.', 'SAVE_NOT_CONFIRMED');
  }
  try {
    await audit({
      action: out.prior === null ? 'CREATE' : 'UPDATE',
      resourceType: 'hyg_template_editor',
      resourceId: editors.normalizeEmail(user.email),
      result: 'SUCCESS',
      office: null,
      sourceRef: null,
      priorState: `${slug(out.prior)}:${slug(granted)}`,
    });
  } catch (err) {
    // Any failure here is after the write: the grant IS saved, and says so.
    console.error('[userTemplateEdit] saved, but the audit write failed:', err && err.message ? err.message : err);
    return refuse(
      500,
      'The change was saved, but its audit entry could not be written. Reload to see it, and tell your administrator.',
      'SAVED_AUDIT_FAILED'
    );
  }
  return { ok: true, status: 200, templateEdit: view(user, out.row.granted) };
}

module.exports = { getTemplateEdit, saveTemplateEdit };
