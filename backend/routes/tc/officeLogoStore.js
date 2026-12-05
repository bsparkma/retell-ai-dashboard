'use strict';

/**
 * (CB-P2) tc_office_logos — the office's CURRENT plan-page logo (tenant
 * migration 1797200000000). Every query is scoped by office_id and names
 * its columns. The column list is pinned to the migration by
 * test/officeLogoMigration.test.js.
 */

const COLS = ['office_id', 'logo_id', 'blob_key', 'content_type', 'byte_size', 'updated_by', 'updated_at'];

/** One office's logo row, or null. @param {{ query: Function }} q @param {string} office */
async function rowFor(q, office) {
  const res = await q.query(`SELECT ${COLS.join(', ')} FROM tc_office_logos WHERE office_id = $1`, [office]);
  return res.rows[0] || null;
}

/** The rows of several offices, by office. @param {{ query: Function }} q @param {string[]} offices */
async function rowsFor(q, offices) {
  if (!offices.length) return new Map();
  const res = await q.query(`SELECT ${COLS.join(', ')} FROM tc_office_logos WHERE office_id = ANY($1)`, [offices]);
  return new Map(res.rows.map((r) => [String(r.office_id), r]));
}

/**
 * Point the office at a newly stored logo (insert, or replace the current one).
 * @param {{ query: Function }} client
 * @param {{ office: string, logoId: string, blobKey: string, contentType: string, byteSize: number, actor: string, at: string }} v
 */
async function setLogo(client, { office, logoId, blobKey, contentType, byteSize, actor, at }) {
  await client.query(
    `INSERT INTO tc_office_logos (office_id, logo_id, blob_key, content_type, byte_size, updated_by, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (office_id) DO UPDATE SET logo_id = EXCLUDED.logo_id, blob_key = EXCLUDED.blob_key,
        content_type = EXCLUDED.content_type, byte_size = EXCLUDED.byte_size,
        updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
    [office, logoId, blobKey, contentType, byteSize, actor, at]
  );
}

/** The office has no logo again. Returns the removed row's logo id, or null. */
async function removeLogo(client, office) {
  const res = await client.query('DELETE FROM tc_office_logos WHERE office_id = $1 RETURNING logo_id', [office]);
  return res.rows[0] ? String(res.rows[0].logo_id) : null;
}

/** A row → the settings card's shape (TcOfficeLogo). No blob key. */
function toSummary(r) {
  if (!r) return null;
  const at = r.updated_at instanceof Date ? r.updated_at : new Date(String(r.updated_at));
  return {
    logoId: String(r.logo_id),
    contentType: String(r.content_type),
    byteSize: Number(r.byte_size),
    updatedAt: at.toISOString(),
    updatedBy: String(r.updated_by),
  };
}

module.exports = { COLS, rowFor, rowsFor, setLogo, removeLogo, toSummary };
