'use strict';

/**
 * Hygiene note templates as versioned data per office (TE-1) — the store.
 *
 * Table: hyg_note_templates (tenant migration 1796700000000). APPEND-ONLY:
 * every save, restore, reset and copy INSERTS the next version; nothing here
 * updates or deletes, and the database refuses both.
 *
 *   effectiveTemplate(pool, office, visitType)  what that office's note is made
 *                                               from right now
 *   effectiveTemplates(pool, office)            the same, for every visit type
 *   listVersions(pool, office, visitType)       who and when — never the wording
 *   save / restore / reset / copyToOffice       one new version each, read back
 *
 * THE OFFICE IS ALWAYS THE CALLER'S SERVER-DERIVED OFFICE (the validated
 * ?office= of the hyg router, or a stored visit's own office) and it is in the
 * WHERE clause or the VALUES of every statement below. Nothing here reads an
 * office from a request body. copyToOffice's TARGET is validated by the route
 * against the session tenant's offices before it reaches this file.
 *
 * FIXED SQL. Every statement is a constant in STATEMENTS (the test fake matches
 * them verbatim; scripts/hyg-note-templates-verify-queries.js runs them against
 * real Postgres). No SELECT *.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * FAIL CLOSED
 * ═════════════════════════════════════════════════════════════════════════════
 * A stored row that fails NoteTemplateLinesSchema or templateProblems is NOT
 * silently replaced by the shipped template: that would print wording the
 * office deliberately replaced. effectiveTemplate answers `ok: false` with the
 * named reasons, and staging that visit type's note is refused
 * (NOTE_TEMPLATE_INVALID) until someone saves, restores or resets it.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE VERSION RACE GUARD
 * ═════════════════════════════════════════════════════════════════════════════
 * One statement: INSERT … SELECT COALESCE(MAX(version), 0) + 1 … ON CONFLICT
 * (office_id, visit_type, version) DO NOTHING RETURNING version. Each statement
 * is its own transaction. Two saves racing both compute N; the UNIQUE index
 * makes the second wait for the first, then DO NOTHING returns no row, and the
 * store retries — now reading N and inserting N+1. Two saves can never both
 * become version N, and neither is lost.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE EDITOR'S BASE VERSION (TE-2)
 * ═════════════════════════════════════════════════════════════════════════════
 * "Neither is lost" is about ROWS. The editor screen needs more: a person who
 * loaded version 3, edited for ten minutes, and saves must not silently bury a
 * version 4 someone else saved meanwhile. So a save MAY carry `baseVersion` —
 * the effective version the editor loaded (a number, or null for CareIN's
 * shipped template) — and then lands only if that is STILL the office's
 * current effective version. "Effective" is the same rule effectiveFrom uses:
 * no row, or a newest row that is a reset, is null; otherwise the newest row's
 * version (an unusable one included, which is what the editor was shown).
 *
 * The check is IN the insert (INSERT_NEXT_IF_BASE's HAVING), not a read before
 * it, so there is no window between checking and writing: two editors who both
 * loaded version 3 race, the UNIQUE index makes the second wait, its retry
 * re-reads the newest row, finds 4, and inserts nothing. The store then names
 * that NOTE_TEMPLATE_CHANGED rather than retrying forever. Absent baseVersion
 * is exactly TE-1's INSERT_NEXT; restore, reset and copy never carry one.
 *
 * No Open Dental anywhere in this file.
 */

const contract = require('../../hyg/contract.gen.cjs');

const STATEMENTS = Object.freeze({
  SELECT_NEWEST_PER_TYPE: `SELECT DISTINCT ON (visit_type) visit_type, version, action, lines
       FROM hyg_note_templates
      WHERE office_id = $1
      ORDER BY visit_type, version DESC`,
  SELECT_NEWEST_ONE: `SELECT visit_type, version, action, lines
       FROM hyg_note_templates
      WHERE office_id = $1 AND visit_type = $2
      ORDER BY version DESC
      LIMIT 1`,
  SELECT_VERSION: `SELECT visit_type, version, action, lines, restored_from_version, copied_from_office, created_by
       FROM hyg_note_templates
      WHERE office_id = $1 AND visit_type = $2 AND version = $3`,
  SELECT_VERSIONS: `SELECT version, action, restored_from_version, copied_from_office, created_at, created_by
       FROM hyg_note_templates
      WHERE office_id = $1 AND visit_type = $2
      ORDER BY version DESC`,
  INSERT_NEXT: `INSERT INTO hyg_note_templates
            (office_id, visit_type, version, action, lines, restored_from_version, copied_from_office, created_by)
     SELECT $1::text, $2::text, COALESCE(MAX(version), 0) + 1, $3::text, $4::jsonb, $5::integer, $6::text, $7::text
       FROM hyg_note_templates
      WHERE office_id = $1 AND visit_type = $2
     ON CONFLICT (office_id, visit_type, version) DO NOTHING
     RETURNING version`,
  // TE-2: INSERT_NEXT, plus "only while the current effective version is $8".
  // An aggregate with no GROUP BY yields one row even when the office has no
  // rows yet (MAX is NULL), so the HAVING is what decides; its subquery is the
  // effective version (NULL for none or a reset), compared NULL-safely.
  INSERT_NEXT_IF_BASE: `INSERT INTO hyg_note_templates
            (office_id, visit_type, version, action, lines, restored_from_version, copied_from_office, created_by)
     SELECT $1::text, $2::text, COALESCE(MAX(version), 0) + 1, $3::text, $4::jsonb, $5::integer, $6::text, $7::text
       FROM hyg_note_templates
      WHERE office_id = $1 AND visit_type = $2
     HAVING (SELECT CASE WHEN n.action = 'reset' THEN NULL ELSE n.version END
               FROM hyg_note_templates n
              WHERE n.office_id = $1 AND n.visit_type = $2
              ORDER BY n.version DESC
              LIMIT 1) IS NOT DISTINCT FROM $8::integer
     ON CONFLICT (office_id, visit_type, version) DO NOTHING
     RETURNING version`,
});

/** The editor's refusal when the template moved under it (TE-2). */
const CHANGED_MESSAGE = 'Someone else saved this template while you were editing. Reload to see their version.';

/** The effective version an editor would have been shown: null for shipped (none, or a reset). */
function effectiveVersionOf(effective) {
  if (!effective.ok) return effective.version;
  return effective.source === 'office' ? effective.version : null;
}

/** How many times a save retries after losing the version race. */
const RACE_RETRIES = 5;

/** A stable string for comparing two templates regardless of jsonb key order. */
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return (
      '{' +
      Object.keys(value)
        .filter((k) => value[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(value[k]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}

/** The jsonb column as an array, whether the driver parsed it or not. */
function readLines(raw) {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

/**
 * Validate stored or submitted lines for a visit type.
 * @returns {{ ok: true, lines: object[] } | { ok: false, reasons: string[], codes: string[] }}
 */
function checkLines(visitType, raw) {
  const parsed = contract.NoteTemplateLinesSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => {
      const where = i.path.length > 0 ? `line ${Number(i.path[0]) + 1}${i.path.length > 1 ? ' ' + i.path.slice(1).join('.') : ''}: ` : '';
      return where + i.message;
    });
    return { ok: false, reasons: issues, codes: ['NOTE_TEMPLATE_SCHEMA'] };
  }
  const problems = contract.templateProblems(visitType, parsed.data);
  if (problems.length > 0) {
    return { ok: false, reasons: problems.map((p) => p.message), codes: problems.map((p) => p.code) };
  }
  return { ok: true, lines: parsed.data };
}

/**
 * The answer for one visit type, from its newest stored row (or none).
 * @param {string} visitType
 * @param {{ version: number, action: string, lines: unknown } | null} row
 */
function effectiveFrom(visitType, row) {
  const shippedDraft = contract.DRAFT_VISIT_TYPES.has(visitType);
  if (!row || row.action === 'reset') {
    return {
      ok: true,
      visitType,
      source: 'shipped',
      version: null,
      isDraft: shippedDraft,
      lines: contract.NOTE_TEMPLATES[visitType].lines.map((l) => ({ ...l })),
    };
  }
  const version = Number(row.version);
  const checked = checkLines(visitType, readLines(row.lines));
  if (!checked.ok) {
    return { ok: false, visitType, version, code: 'NOTE_TEMPLATE_INVALID', reasons: checked.reasons };
  }
  // A saved (non-reset) version is the office's own wording: never "(draft)".
  return { ok: true, visitType, source: 'office', version, isDraft: false, lines: checked.lines };
}

/**
 * What one office's note for one visit type is made from right now.
 *
 * @param {{ query: Function }} pool
 * @param {string} office the caller's SERVER-DERIVED office
 * @param {string} visitType a VisitType
 */
async function effectiveTemplate(pool, office, visitType) {
  if (!contract.VISIT_TYPES.includes(visitType)) throw new Error(`[noteTemplateStore] unknown visit type '${visitType}'`);
  // A retired type can hold no row (the CHECK refuses one), so it is always
  // shipped; no read needed.
  if (contract.RETIRED_VISIT_TYPES.has(visitType)) return effectiveFrom(visitType, null);
  const { rows } = await pool.query(STATEMENTS.SELECT_NEWEST_ONE, [office, visitType]);
  return effectiveFrom(visitType, rows[0] || null);
}

/**
 * Every visit type's effective template for one office, in VISIT_TYPES order.
 * @param {{ query: Function }} pool
 * @param {string} office the caller's SERVER-DERIVED office
 */
async function effectiveTemplates(pool, office) {
  const { rows } = await pool.query(STATEMENTS.SELECT_NEWEST_PER_TYPE, [office]);
  const newest = new Map(rows.map((r) => [r.visit_type, r]));
  return contract.VISIT_TYPES.map((vt) =>
    effectiveFrom(vt, contract.RETIRED_VISIT_TYPES.has(vt) ? null : newest.get(vt) || null)
  );
}

/**
 * Every kept version, newest first: version, action, who, when. NO wording.
 */
async function listVersions(pool, office, visitType) {
  const { rows } = await pool.query(STATEMENTS.SELECT_VERSIONS, [office, visitType]);
  return rows.map((r) => ({
    version: Number(r.version),
    action: r.action,
    restoredFromVersion: r.restored_from_version == null ? null : Number(r.restored_from_version),
    copiedFromOffice: r.copied_from_office ?? null,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    createdBy: r.created_by,
  }));
}

/**
 * Insert the next version, winning the race by retrying, then READ IT BACK.
 *
 * @returns {Promise<{ ok: true, version: number, prior: { source: 'shipped'|'office'|'invalid', version: number|null } }
 *                  | { ok: false, code: string, message: string }>}
 */
async function insertNext(
  pool,
  { office, visitType, action, lines, restoredFrom = null, copiedFrom = null, actor, baseVersion = undefined }
) {
  const priorEffective = await effectiveTemplate(pool, office, visitType);
  const prior = priorEffective.ok
    ? { source: priorEffective.source, version: priorEffective.version }
    : { source: 'invalid', version: priorEffective.version };
  const guarded = baseVersion !== undefined;
  const changed = (current) => ({ ok: false, code: 'NOTE_TEMPLATE_CHANGED', message: CHANGED_MESSAGE, currentVersion: current });
  // Already moved: say so without trying. (The insert below re-checks atomically.)
  if (guarded && effectiveVersionOf(priorEffective) !== baseVersion) return changed(effectiveVersionOf(priorEffective));
  const json = lines === null ? null : JSON.stringify(lines);
  const params = [office, visitType, action, json, restoredFrom, copiedFrom, actor];
  let version = null;
  for (let attempt = 0; attempt < RACE_RETRIES && version === null; attempt += 1) {
    const { rows } = guarded
      ? await pool.query(STATEMENTS.INSERT_NEXT_IF_BASE, [...params, baseVersion])
      : await pool.query(STATEMENTS.INSERT_NEXT, params);
    if (rows[0]) {
      version = Number(rows[0].version);
    } else if (guarded) {
      // No row: either the base moved (another save landed first) or this lost
      // the version race to a save that has not changed the effective version.
      // Only the first is a refusal; the second retries like INSERT_NEXT.
      const now = effectiveVersionOf(await effectiveTemplate(pool, office, visitType));
      if (now !== baseVersion) return changed(now);
    }
  }
  if (version === null) {
    return {
      ok: false,
      code: 'VERSION_RACE',
      message: 'Several people saved this template at the same moment. Reload and try again.',
    };
  }
  // READ BACK. The answer is what is stored, or an honest refusal.
  const { rows } = await pool.query(STATEMENTS.SELECT_VERSION, [office, visitType, version]);
  const row = rows[0];
  const same =
    row &&
    row.action === action &&
    (row.restored_from_version == null ? null : Number(row.restored_from_version)) === restoredFrom &&
    (row.copied_from_office ?? null) === copiedFrom &&
    canonical(readLines(row.lines) ?? null) === canonical(lines);
  if (!same) {
    return {
      ok: false,
      code: 'SAVE_NOT_CONFIRMED',
      message: 'The template could not be read back as saved. Reload before trusting it.',
    };
  }
  return { ok: true, version, prior };
}

/**
 * Save new lines for this office's visit type. The lines must already have
 * passed the route's checks; they are checked again here (one rule set).
 *
 * `baseVersion` (TE-2, optional): the effective version the editor loaded —
 * a number, or null for the shipped template. Present, the save lands only
 * while that is still current, else NOTE_TEMPLATE_CHANGED. Absent (undefined),
 * exactly TE-1's behaviour.
 */
async function save(pool, { office, visitType, lines, actor, baseVersion = undefined }) {
  const checked = checkLines(visitType, lines);
  if (!checked.ok) return { ok: false, code: 'NOTE_TEMPLATE_INVALID', message: checked.reasons.join(' '), reasons: checked.reasons, codes: checked.codes };
  // TE-3b: the label rules apply to a NEW save only — never in checkLines,
  // which also judges stored rows (load, restore, copy) and must not make a
  // template stored before these rules unusable.
  const saveProblems = contract.templateSaveProblems(visitType, checked.lines);
  if (saveProblems.length > 0) {
    const reasons = saveProblems.map((p) => p.message);
    return { ok: false, code: 'NOTE_TEMPLATE_INVALID', message: reasons.join(' '), reasons, codes: saveProblems.map((p) => p.code) };
  }
  return insertNext(pool, { office, visitType, action: 'save', lines: checked.lines, actor, baseVersion });
}

/** Make an earlier version current again, as a NEW version. */
async function restore(pool, { office, visitType, version, actor }) {
  const { rows } = await pool.query(STATEMENTS.SELECT_VERSION, [office, visitType, version]);
  const source = rows[0];
  if (!source) {
    return { ok: false, code: 'VERSION_NOT_FOUND', message: `This office has no version ${version} of that template.` };
  }
  if (source.action === 'reset') {
    return {
      ok: false,
      code: 'VERSION_IS_RESET',
      message: `Version ${version} was a reset to CareIN's template. Use Reset to go back to it.`,
    };
  }
  // FAIL CLOSED here too: a stored version that no longer passes the rules is
  // not made current again.
  const checked = checkLines(visitType, readLines(source.lines));
  if (!checked.ok) {
    return { ok: false, code: 'NOTE_TEMPLATE_INVALID', message: checked.reasons.join(' '), reasons: checked.reasons, codes: checked.codes };
  }
  return insertNext(pool, { office, visitType, action: 'restore', lines: checked.lines, restoredFrom: version, actor });
}

/** Go back to CareIN's shipped template, as a NEW version (lines NULL). */
async function reset(pool, { office, visitType, actor }) {
  return insertNext(pool, { office, visitType, action: 'reset', lines: null, actor });
}

/**
 * Copy THIS office's effective template for a visit type into `target`, as a
 * new version there. The source must be the office's own saved wording: copying
 * the shipped template would only mark the target's note as no longer draft,
 * and Reset already says "use CareIN's template".
 */
async function copyToOffice(pool, { office, target, visitType, actor }) {
  if (target === office) {
    return { ok: false, code: 'COPY_SAME_OFFICE', message: 'Choose the other office to copy this template into.' };
  }
  const source = await effectiveTemplate(pool, office, visitType);
  if (!source.ok) {
    return { ok: false, code: 'NOTE_TEMPLATE_INVALID', message: source.reasons.join(' '), reasons: source.reasons };
  }
  if (source.source !== 'office') {
    return {
      ok: false,
      code: 'NOTHING_TO_COPY',
      message: "This office uses CareIN's template for that visit type. To do the same in the other office, use Reset there.",
    };
  }
  const out = await insertNext(pool, {
    office: target,
    visitType,
    action: 'copy',
    lines: source.lines,
    copiedFrom: office,
    actor,
  });
  return out.ok ? { ...out, sourceVersion: source.version } : out;
}

/**
 * A short, stable marker of the template a note was composed from, for the
 * staged payload: `<visitType>:v<N>` for an office version, null for the
 * shipped template. existingTxStale compares it, so a template saved between
 * preview and send trips PREVIEW_CHANGED.
 * @param {ReturnType<typeof effectiveFrom>} effective
 * @returns {string|null}
 */
function templateRef(effective) {
  if (!effective) return null;
  if (!effective.ok) return `${effective.visitType}:invalid`;
  return effective.source === 'office' ? `${effective.visitType}:v${effective.version}` : null;
}

module.exports = {
  STATEMENTS,
  RACE_RETRIES,
  CHANGED_MESSAGE,
  effectiveTemplate,
  effectiveTemplates,
  listVersions,
  save,
  restore,
  reset,
  copyToOffice,
  templateRef,
  checkLines,
  canonical,
};
