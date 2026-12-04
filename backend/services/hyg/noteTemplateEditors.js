'use strict';

/**
 * "Can edit hygiene note templates" — the per-user grant (TE-1).
 *
 * Table: hyg_note_template_editors (tenant migration 1796700000000), keyed by
 * the app_user email. Set only from the Users page (services/userTemplateEdit.js,
 * both doors, admin only). There is no delete: revoking writes granted = false.
 *
 * WHO MAY EDIT (canEditTemplates):
 *   1. anyone holding `admin.all` in config/permissions.js — a practice
 *      `admin`, a platform super_admin (who acts as admin everywhere) and the
 *      machine token, by the same holdsPermission every other gate uses. The
 *      gate is NAMED `hyg.template_edit` (the 403 says so) but is not a new
 *      role-map entry: the map's role lists would then say "admin only" while
 *      the real answer depends on a per-user row, and the map pins every
 *      action an office user lacks (config/permissions.test.js);
 *   2. OR a user with an ACTIVE role (tenantContext resolves a DISABLED account
 *      to no role, so a disabled user's grant is ignored) that holds hyg.write
 *      AND a granted row here.
 * There is no lead-hygienist role, and this adds none.
 *
 * No Open Dental anywhere in this file.
 */

const { holdsPermission, roleHasPermission } = require('../../config/permissions');

/** The role-map action that edits templates WITHOUT a grant: practice admin. */
const ROLE_ACTION = 'admin.all';

const STATEMENTS = Object.freeze({
  SELECT_ONE: `SELECT email, granted, updated_at, updated_by
       FROM hyg_note_template_editors
      WHERE email = $1`,
  UPSERT: `INSERT INTO hyg_note_template_editors (email, granted, updated_by)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE
        SET granted = EXCLUDED.granted, updated_at = now(), updated_by = EXCLUDED.updated_by`,
});

/** The grant table's key for an email: trimmed and lower-cased, as the CHECK requires. */
function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

/**
 * @param {{ query: Function }} pool
 * @param {string} email
 * @returns {Promise<{ email: string, granted: boolean, updatedAt: string, updatedBy: string } | null>}
 */
async function find(pool, email) {
  const { rows } = await pool.query(STATEMENTS.SELECT_ONE, [normalizeEmail(email)]);
  const r = rows[0];
  if (!r) return null;
  return {
    email: r.email,
    granted: r.granted === true,
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    updatedBy: r.updated_by,
  };
}

/**
 * Set the grant, then read it back.
 * @returns {Promise<{ ok: true, prior: boolean|null, row: NonNullable<Awaited<ReturnType<typeof find>>> }
 *                  | { ok: false }>}
 */
async function set(pool, { email, granted, actor }) {
  const key = normalizeEmail(email);
  const before = await find(pool, key);
  await pool.query(STATEMENTS.UPSERT, [key, granted, actor]);
  const after = await find(pool, key);
  if (!after || after.granted !== granted) return { ok: false };
  return { ok: true, prior: before ? before.granted : null, row: after };
}

/**
 * May THIS REQUEST save, restore, reset or copy a hygiene note template?
 *
 * @param {import('express').Request} req
 * @param {{ query: Function }} pool the request's tenant pool
 * @returns {Promise<boolean>}
 */
async function canEditTemplates(req, pool) {
  if (holdsPermission(req, ROLE_ACTION)) return true;
  const role = req && req.userRole;
  // No role = no app_user row, or a DISABLED one: the grant is ignored.
  if (typeof role !== 'string' || role.length === 0) return false;
  if (!roleHasPermission(role, 'hyg.write')) return false;
  const email = req.user && req.user.email;
  if (!email) return false;
  const row = await find(pool, email);
  return Boolean(row && row.granted);
}

module.exports = { STATEMENTS, ROLE_ACTION, normalizeEmail, find, set, canEditTemplates };
