'use strict';

/**
 * Test harness for the /api/hyg route family (H1 slice 1).
 *
 * Follows the platform's harness pattern (moduleGateWiring.test.js,
 * routes/tc/tcTestUtils.js, routes/rcm/rcmTestUtils.js): a REAL ephemeral HTTP
 * server running the REAL auth gate, tenantContext, requireModule,
 * requireReadWrite and the REAL routes/hyg/index.js router — assembled in the
 * same order and shape as server.js.
 *
 * Booting index.js rather than the handlers is the point, and it is the lesson
 * the TC voice-handoff slice paid for: mount order is only under test if the
 * test goes through the assembled chain. A test that called day.js's handler
 * directly would pass with `router.use(requireOffice)` deleted from index.js.
 *
 * TWO DELIBERATE DIFFERENCES FROM THE RCM HARNESS
 *
 * 1. A STATEMENT-DISPATCH SQL FAKE, NOT A SQL INTERPRETER. RCM's fake parses
 *    WHERE clauses because RCM builds queries dynamically across two dozen
 *    tables. The hygiene module's whole database surface is thirteen FIXED
 *    statements in services/hyg/visitStore.js, so `FakeHygDb` below dispatches
 *    on each one and hand-implements it. An unrecognised statement THROWS,
 *    which is the point: a new query has to be taught to this file, and
 *    teaching it is where somebody notices they wrote one without an office in
 *    the WHERE clause.
 *
 *    It enforces the CHECK constraints that carry meaning — the office list,
 *    the priority and category vocabularies, both unique keys, and the
 *    composite FK's office match — so a test can state "a cross-office write is
 *    impossible" against the fake and mean it. What it CANNOT prove is that the
 *    real DDL agrees; `backend/scripts/rehearse-hyg-visit.js` runs the real
 *    migration and the real store against a real Postgres for that.
 *
 * 2. A RECORDING OPEN DENTAL CLIENT WHOSE WRITE VERBS THROW BY DEFAULT.
 *    `FakeOd` answers `apiGetRaw` from a scripted route table and defines
 *    `apiWriteRaw`, `post`, `put` and `patch` as throwing stubs. That is what
 *    makes hygNoOdWrites.test.js a behavioural claim rather than a grep:
 *    driving a route to SUCCESS against this client proves no write verb was
 *    reached, because reaching one would have thrown.
 *
 *    Slice 3 has to write, so a test may pass `{ writes: {...} }` to script
 *    `apiWriteRaw` — and the DEFAULT is unchanged, deliberately. A test that
 *    does not opt in still gets the throwing client, so every existing claim
 *    about the read surface keeps meaning what it meant.
 *
 * NOT a test file (no .test suffix) — node --test must not run it directly.
 */

const express = require('express');

const registry = require('../../platform/registry');
const tenantDb = require('../../platform/tenantDb');
const userContext = require('../../platform/userContext');
const { mirrorPlatformStubIntoOfficeSettings } = require('../../platform/officeSettingsTestUtils');
const officeSettings = require('../../platform/officeSettings');
const { tenantContext, requireModule } = require('../../middleware/tenantContext');
const { requireReadWrite, requirePermission } = require('../../config/permissions');
const { requireDashboardAuth } = require('../../middleware/auth');
// Namespace import so the harness can patch getOdOffice. A destructured import
// would pin the real function at require time and no test could reach it.
const odOffices = require('../../config/odOffices');
const odConfigCache = require('../../services/odConfigCache');
const odPatientCache = require('../../services/odPatientCache');
const existingTreatment = require('../../services/hyg/existingTreatment');

const REGISTRY_KEYS = [
  'getUserByEmail',
  'getTenantById',
  'getTenantClinics',
  'getEnabledModules',
  'getPlatformAdminByEmail',
  'touchUserLogin',
];

/**
 * The audit trail, and nothing else.
 *
 * Every statement that is not the audit INSERT throws, on purpose. A permissive
 * fake would let a route quietly grow a table read that nobody notices until
 * production says the table does not exist.
 */
class FakeAuditDb {
  constructor() {
    /** @type {Array<Record<string, unknown>>} */
    this.audit = [];
    /**
     * Every statement, verbatim. Rows and STATEMENTS are different facts once
     * the audit writer batches: a test that only counted rows could not tell a
     * batched insert from forty sequential ones, which is the thing being
     * changed.
     * @type {string[]}
     */
    this.statements = [];
    /** Set by a test to make the NEXT audit write fail (hard rule 5). */
    this.failAudit = false;
  }

  async query(sql, params = []) {
    const text = String(sql);
    this.statements.push(text);
    if (/INSERT INTO audit_log/i.test(text)) {
      if (this.failAudit) throw new Error('simulated audit_log outage');
      // The column list is PARSED out of the statement rather than restated
      // here. platform/audit.js inserts twelve columns and has gained three
      // since it was written (office, origin_office, source_ref, prior_state);
      // a hardcoded positional map silently shifts every field the next time
      // one is added, and the test that notices is whichever one happened to
      // assert on the column that moved.
      const cols = (text.match(/\(([^)]*)\)\s*VALUES/i) || [, ''])[1]
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      // ONE ROW PER DISCLOSURE, however many statements they arrived in.
      // platform/audit.js batches a day's patients into a single multi-VALUES
      // INSERT, so `params` is a flat run of N × cols.length. Expanding it here
      // rather than in each test keeps every existing assertion — which counts
      // ROWS, because rows are what the HIPAA trail is measured in — true
      // whether the route batched or not.
      const rowCount = cols.length > 0 ? Math.max(1, Math.floor(params.length / cols.length)) : 1;
      for (let r = 0; r < rowCount; r += 1) {
        const slice = params.slice(r * cols.length, (r + 1) * cols.length);
        /** @type {Record<string, unknown>} */
        const row = { params: slice };
        cols.forEach((col, i) => {
          row[col] = slice[i];
        });
        this.audit.push(row);
      }
      return { rows: [], rowCount };
    }
    if (/^\s*SELECT 1 FROM audit_log/i.test(text)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    throw new Error('[hygTestUtils] unexpected SQL under /api/hyg: ' + text.slice(0, 120));
  }
}

/**
 * The audit trail PLUS the three hyg_* tables (H1 slice 2).
 *
 * Extends FakeAuditDb rather than replacing it, so every existing audit
 * assertion in this suite keeps working unchanged and the audit statements stay
 * captured in exactly the same place.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT IT ENFORCES, AND WHY THOSE THINGS
 * ─────────────────────────────────────────────────────────────────────────────
 * A fake that accepts anything proves nothing. This one refuses what the
 * migration refuses, for the constraints a test would otherwise have to take on
 * trust:
 *
 *   - `office` must be roland or valley, on every table.
 *   - A child row's office must equal its parent's (the composite FK).
 *   - `priority` and `category` are checked against their OWN separate lists.
 *     They are different axes that share the word "cosmetic", and a fake that
 *     let one hold the other's value would make the whole point untestable.
 *   - UNIQUE (office, apt_num) and UNIQUE (visit_id, kind).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * JSONB ROUND-TRIPS ARE SIMULATED, NOT SKIPPED
 * ─────────────────────────────────────────────────────────────────────────────
 * visitStore passes jsonb columns as JSON STRINGS and reads them back as
 * OBJECTS, because that is what node-postgres does. This fake parses on the way
 * in for the same reason: a fake that stored the string would let a bug through
 * where the store forgot to stringify, and every read would return a string
 * where production returns an object.
 */
class FakeHygDb extends FakeAuditDb {
  constructor() {
    super();
    /** @type {Array<Record<string, any>>} */
    this.hyg_visit = [];
    /** @type {Array<Record<string, any>>} */
    this.hyg_treatment_item = [];
    /** @type {Array<Record<string, any>>} */
    this.hyg_staged_write = [];
    /** @type {Array<Record<string, any>>} item 12 */
    this.hyg_perio_send = [];
    /** @type {Array<Record<string, any>>} Slice 2a */
    this.hyg_existing_tx_disposition = [];
    /** @type {Array<Record<string, any>>} Practice staff */
    this.hyg_staff = [];
    /** @type {Array<Record<string, any>>} After-Send addenda */
    this.hyg_visit_addendum = [];
    /** @type {Array<Record<string, any>>} HN-1 office note lines */
    this.hyg_note_lines = [];
    /** @type {Array<Record<string, any>>} TE-1 note template versions (append-only) */
    this.hyg_note_templates = [];
    /** @type {Array<Record<string, any>>} TE-1 "Can edit hygiene note templates" grants */
    this.hyg_note_template_editors = [];
    this.seq = 0;
  }

  static EXISTING_TX_CLINICAL = ['no_change', 'worse_urgent', 're_evaluate', 'no_longer_needed'];
  static EXISTING_TX_PATIENT = [
    'not_discussed', 'ready_to_schedule', 'wants_to_wait', 'see_plan_again', 'cost_questions', 'declined',
  ];
  static EXISTING_TX_WAIT = ['1_month', '3_months', '6_months', 'next_recall'];

  /** Slice 2a: any router/note write of this visit in a freezing state. */
  existingTxFrozen(office, visitId, kinds, states) {
    return this.hyg_staged_write.some(
      (w) => w.office === office && w.visit_id === visitId && kinds.includes(w.kind) && states.includes(w.state)
    );
  }

  /**
   * The migration's CHECKs and composite FK for hyg_existing_tx_disposition,
   * refused here as Postgres would refuse them.
   */
  checkExistingTx(row) {
    this.checkOffice(row.office);
    if (!this.hyg_visit.some((v) => v.visit_id === row.visit_id && v.office === row.office)) {
      throw new Error('hyg_existing_tx_disposition_visit_fk violated');
    }
    if (!(row.pat_num > 0)) throw new Error('hyg_existing_tx_disposition_pat_num_check violated');
    if (!(row.proc_num > 0)) throw new Error('hyg_existing_tx_disposition_proc_num_check violated');
    if (row.clinical !== null && !FakeHygDb.EXISTING_TX_CLINICAL.includes(row.clinical)) {
      throw new Error('hyg_existing_tx_disposition_clinical_check violated: ' + row.clinical);
    }
    if (!FakeHygDb.EXISTING_TX_PATIENT.includes(row.patient)) {
      throw new Error('hyg_existing_tx_disposition_patient_check violated: ' + row.patient);
    }
    if (row.wait_timeframe !== null && !FakeHygDb.EXISTING_TX_WAIT.includes(row.wait_timeframe)) {
      throw new Error('hyg_existing_tx_disposition_wait_timeframe_check violated');
    }
    if (row.patient !== 'wants_to_wait' && row.wait_timeframe !== null) {
      throw new Error('hyg_existing_tx_disposition_wait_only_when_waiting_check violated');
    }
    if (row.note !== null && row.note.length > 500) {
      throw new Error('hyg_existing_tx_disposition_note_check violated');
    }
    if (!row.proc_snapshot || typeof row.proc_snapshot !== 'object' || Array.isArray(row.proc_snapshot)) {
      throw new Error('hyg_existing_tx_disposition_proc_snapshot_check violated');
    }
  }

  /** hyg_visit_existing_tx_read_check, as Postgres would refuse it. */
  checkExistingTxRead(value) {
    if (value === null) return null;
    if (typeof value !== 'object' || Array.isArray(value) || !['loaded', 'failed'].includes(value.status)) {
      throw new Error('hyg_visit_existing_tx_read_check violated: ' + JSON.stringify(value).slice(0, 60));
    }
    return value;
  }

  /** A stored disposition as the driver returns it: bigint as a string. */
  existingTxOut(r) {
    return {
      proc_num: String(r.proc_num),
      clinical: r.clinical,
      patient: r.patient,
      wait_timeframe: r.wait_timeframe,
      note: r.note,
      proc_snapshot: r.proc_snapshot,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_by: r.updated_by,
      updated_at: r.updated_at,
    };
  }

  /** Deterministic ids — a test that asserts on one should not need a regex. */
  nextId(prefix) {
    this.seq += 1;
    return `${prefix}-${String(this.seq).padStart(4, '0')}`;
  }

  /** The office CHECK as 1795000000000_office_format_checks (MT-2b2) leaves it: a FORMAT, not a list. */
  static OFFICE_FORMAT = /^[a-z][a-z0-9_-]{1,31}$/;
  /** The CHECK as 1794800000000_hyg_priority_holding leaves it. */
  static PRIORITIES = ['urgent', 'preventative', 'cosmetic', 'holding'];
  static CATEGORIES = [
    'Restorative', 'Endo', 'Surgery', 'Perio', 'Prosth', 'Ortho', 'Cosmetic', 'Other',
  ];
  static STATUSES = ['proposed', 'watch', 'confirmed', 'scheduled'];
  static KINDS = ['router', 'perio', 'note', 'tc-handoff'];
  static STATES = ['Draft', 'Staged', 'Sending', 'Written', 'Failed', 'Amending'];

  /**
   * Item 33: whether a row holds an ortho-send claim younger than the two
   * minutes visitStore treats as live. A test makes a claim stale by back-dating
   * `ortho_send_claimed_at`.
   */
  orthoClaimFresh(row) {
    const at = row.ortho_send_claimed_at;
    if (at === null || at === undefined) return false;
    return Date.now() - new Date(at).getTime() < 2 * 60 * 1000;
  }

  /** Item 49: the same two-minute rule, for the checkout alert's claim. */
  checkoutClaimFresh(row) {
    const at = row.checkout_send_claimed_at;
    if (at === null || at === undefined) return false;
    return Date.now() - new Date(at).getTime() < 2 * 60 * 1000;
  }

  /**
   * hyg_staff, as 1793400000000_hyg_staff.js defines it: its CHECKs, and its
   * sign-in uniqueness trigger (a collision is a 23505 naming the trigger's
   * constraint, exactly as Postgres raises it). Every statement staffStore.js
   * runs, and nothing else — an unknown one throws.
   */
  checkStaff(row) {
    this.checkOffice(row.office);
    if (!(typeof row.full_name === 'string' && row.full_name.trim() !== '' && row.full_name.length <= 120)) {
      throw new Error('hyg_staff_full_name_check violated');
    }
    if (!(row.license === null || (typeof row.license === 'string' && row.license.trim() !== '' && row.license.length <= 40))) {
      throw new Error('hyg_staff_license_check violated');
    }
    if (!(Array.isArray(row.sign_in_ids) && row.sign_in_ids.length >= 1 && row.sign_in_ids.length <= 10)) {
      throw new Error('hyg_staff_sign_in_ids_check violated');
    }
    const clash = this.hyg_staff.some(
      (s) => s.office === row.office && s.id !== row.id && s.sign_in_ids.some((x) => row.sign_in_ids.includes(x))
    );
    if (clash) {
      const err = new Error('a sign-in id on this row is already used by another staff row');
      // @ts-expect-error — pg error fields
      err.code = '23505';
      // @ts-expect-error — pg error fields
      err.constraint = 'hyg_staff_sign_in_ids_unique';
      throw err;
    }
  }

  staffOverlap(office, exceptId, ids) {
    return this.hyg_staff.some(
      (s) => s.office === office && s.id !== exceptId && s.sign_in_ids.some((x) => ids.includes(x))
    );
  }

  queryStaff(text, params) {
    const COLS = /^\s*SELECT id, office, full_name, license, sign_in_ids, active,\s+created_by, created_at, updated_by, updated_at\s+FROM hyg_staff\s+WHERE office = \$1/i;
    if (COLS.test(text) && /ORDER BY active DESC, lower\(full_name\), created_at\s*$/i.test(text)) {
      const [office] = params;
      const rows = this.hyg_staff
        .filter((s) => s.office === office)
        .sort((a, b) =>
          a.active !== b.active
            ? (a.active ? -1 : 1)
            : a.full_name.toLowerCase().localeCompare(b.full_name.toLowerCase()) || a.seq - b.seq
        )
        .map((s) => ({ ...s, sign_in_ids: [...s.sign_in_ids] }));
      return { rows, rowCount: rows.length };
    }
    if (COLS.test(text) && /WHERE office = \$1 AND id = \$2\s*$/i.test(text)) {
      const [office, id] = params;
      const rows = this.hyg_staff
        .filter((s) => s.office === office && s.id === id)
        .map((s) => ({ ...s, sign_in_ids: [...s.sign_in_ids] }));
      return { rows, rowCount: rows.length };
    }
    if (COLS.test(text) && /WHERE office = \$1 AND sign_in_ids \? \$2\s+ORDER BY active DESC, created_at\s+LIMIT 1\s*$/i.test(text)) {
      const [office, signInId] = params;
      const rows = this.hyg_staff
        .filter((s) => s.office === office && s.sign_in_ids.includes(signInId))
        .sort((a, b) => (a.active !== b.active ? (a.active ? -1 : 1) : a.seq - b.seq))
        .slice(0, 1)
        .map((s) => ({ ...s, sign_in_ids: [...s.sign_in_ids] }));
      return { rows, rowCount: rows.length };
    }
    if (/^\s*SELECT sign_in_ids\s+FROM hyg_staff\s+WHERE office = \$1 AND id IS DISTINCT FROM \$2::uuid AND sign_in_ids \?\| \$3::text\[\]\s*$/i.test(text)) {
      const [office, exceptId, ids] = params;
      const rows = this.hyg_staff
        .filter((s) => s.office === office && s.id !== exceptId && s.sign_in_ids.some((x) => ids.includes(x)))
        .map((s) => ({ sign_in_ids: [...s.sign_in_ids] }));
      return { rows, rowCount: rows.length };
    }
    if (/^\s*INSERT INTO hyg_staff \(office, full_name, license, sign_in_ids, created_by, updated_by\)\s+SELECT \$1, \$2, \$3, \$4::jsonb, \$5, \$5\s+WHERE NOT EXISTS \(\s*SELECT 1 FROM hyg_staff\s+WHERE office = \$1 AND sign_in_ids \?\| ARRAY\(SELECT jsonb_array_elements_text\(\$4::jsonb\)\)\s*\)\s+RETURNING id\s*$/i.test(text)) {
      const [office, fullName, license, idsJson, actor] = params;
      const ids = FakeHygDb.json(idsJson);
      if (this.staffOverlap(office, null, ids)) return { rows: [], rowCount: 0 };
      this.seq += 1;
      const now = new Date();
      const row = {
        id: `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`,
        seq: this.seq,
        office,
        full_name: fullName,
        license,
        sign_in_ids: ids,
        active: true,
        created_by: actor,
        created_at: now,
        updated_by: actor,
        updated_at: now,
      };
      this.checkStaff(row);
      this.hyg_staff.push(row);
      return { rows: [{ id: row.id }], rowCount: 1 };
    }
    if (/^\s*UPDATE hyg_staff\s+SET full_name = \$3, license = \$4, sign_in_ids = \$5::jsonb,\s+updated_by = \$6, updated_at = now\(\)\s+WHERE office = \$1 AND id = \$2\s+AND NOT EXISTS \(\s*SELECT 1 FROM hyg_staff o\s+WHERE o\.office = \$1 AND o\.id <> \$2\s+AND o\.sign_in_ids \?\| ARRAY\(SELECT jsonb_array_elements_text\(\$5::jsonb\)\)\s*\)\s+RETURNING id\s*$/i.test(text)) {
      const [office, id, fullName, license, idsJson, actor] = params;
      const ids = FakeHygDb.json(idsJson);
      const row = this.hyg_staff.find((s) => s.office === office && s.id === id);
      if (!row || this.staffOverlap(office, id, ids)) return { rows: [], rowCount: 0 };
      const next = { ...row, full_name: fullName, license, sign_in_ids: ids, updated_by: actor, updated_at: new Date() };
      this.checkStaff(next);
      Object.assign(row, next);
      return { rows: [{ id }], rowCount: 1 };
    }
    if (/^\s*UPDATE hyg_staff\s+SET active = \$3, updated_by = \$4, updated_at = now\(\)\s+WHERE office = \$1 AND id = \$2\s+RETURNING id\s*$/i.test(text)) {
      const [office, id, active, actor] = params;
      const row = this.hyg_staff.find((s) => s.office === office && s.id === id);
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, { active, updated_by: actor, updated_at: new Date() });
      return { rows: [{ id }], rowCount: 1 };
    }
    throw new Error('[hygTestUtils] unexpected hyg_staff SQL: ' + text.slice(0, 120));
  }

  /**
   * hyg_note_templates, as 1796700000000_hyg_note_templates.js defines it: the
   * live visit types, the four actions, `(action = 'reset') = (lines IS NULL)`,
   * the restore/copy pairings, UNIQUE (office_id, visit_type, version) and the
   * write-once trigger (no UPDATE/DELETE statement is taught, so one throws).
   * Only the SIX statements noteTemplateStore.js runs are matched, verbatim.
   * scripts/hyg-note-templates-verify-queries.js runs them on real Postgres.
   */
  queryNoteTemplates(text, params) {
    const { STATEMENTS } = require('../../services/hyg/noteTemplateStore');
    const { EDITABLE_VISIT_TYPES } = require('../../migrations-tenant/1796700000000_hyg_note_templates');
    const ACTIONS = ['save', 'restore', 'reset', 'copy'];
    const OFFICE = /^[a-z][a-z0-9_-]{1,31}$/;
    const pick = (r, cols) => Object.fromEntries(cols.map((c) => [c, r[c]]));
    const copyLines = (l) => (l === null ? null : JSON.parse(JSON.stringify(l)));
    if (text === STATEMENTS.SELECT_NEWEST_PER_TYPE) {
      const [office] = params;
      const newest = new Map();
      for (const r of this.hyg_note_templates) {
        if (r.office_id !== office) continue;
        const cur = newest.get(r.visit_type);
        if (!cur || r.version > cur.version) newest.set(r.visit_type, r);
      }
      const rows = Array.from(newest.values())
        .sort((a, b) => (a.visit_type < b.visit_type ? -1 : 1))
        .map((r) => ({ ...pick(r, ['visit_type', 'version', 'action']), lines: copyLines(r.lines) }));
      return { rows, rowCount: rows.length };
    }
    if (text === STATEMENTS.SELECT_NEWEST_ONE) {
      const [office, vt] = params;
      const rows = this.hyg_note_templates
        .filter((r) => r.office_id === office && r.visit_type === vt)
        .sort((a, b) => b.version - a.version)
        .slice(0, 1)
        .map((r) => ({ ...pick(r, ['visit_type', 'version', 'action']), lines: copyLines(r.lines) }));
      return { rows, rowCount: rows.length };
    }
    if (text === STATEMENTS.SELECT_VERSION) {
      const [office, vt, version] = params;
      const rows = this.hyg_note_templates
        .filter((r) => r.office_id === office && r.visit_type === vt && r.version === Number(version))
        .map((r) => ({
          ...pick(r, ['visit_type', 'version', 'action', 'restored_from_version', 'copied_from_office', 'created_by']),
          lines: copyLines(r.lines),
        }));
      return { rows, rowCount: rows.length };
    }
    if (text === STATEMENTS.SELECT_VERSIONS) {
      const [office, vt] = params;
      const rows = this.hyg_note_templates
        .filter((r) => r.office_id === office && r.visit_type === vt)
        .sort((a, b) => b.version - a.version)
        .map((r) => pick(r, ['version', 'action', 'restored_from_version', 'copied_from_office', 'created_at', 'created_by']));
      return { rows, rowCount: rows.length };
    }
    if (text === STATEMENTS.INSERT_NEXT || text === STATEMENTS.INSERT_NEXT_IF_BASE) {
      const [office, vt, action, json, restoredFrom, copiedFrom, by, base] = params;
      if (!OFFICE.test(office)) throw new Error('hyg_note_templates_office_format violated');
      if (!EDITABLE_VISIT_TYPES.includes(vt)) throw new Error('hyg_note_templates_visit_type_check violated: ' + vt);
      if (!ACTIONS.includes(action)) throw new Error('hyg_note_templates_action_check violated: ' + action);
      const lines = json === null ? null : JSON.parse(json);
      if ((action === 'reset') !== (lines === null)) throw new Error('hyg_note_templates_lines_null_check violated');
      if (lines !== null && (!Array.isArray(lines) || lines.length < 1 || lines.length > 80)) {
        throw new Error('hyg_note_templates_lines_shape_check violated');
      }
      const mine = this.hyg_note_templates.filter((r) => r.office_id === office && r.visit_type === vt);
      const version = mine.reduce((m, r) => Math.max(m, r.version), 0) + 1;
      if (text === STATEMENTS.INSERT_NEXT_IF_BASE) {
        // The HAVING: the newest row's version, NULL for none or a reset, IS NOT DISTINCT FROM $8.
        const newest = mine.reduce((n, r) => (!n || r.version > n.version ? r : n), null);
        const current = !newest || newest.action === 'reset' ? null : newest.version;
        if (current !== (base === null ? null : Number(base))) return { rows: [], rowCount: 0 };
      }
      if ((action === 'restore') !== (restoredFrom !== null) || (restoredFrom !== null && !(restoredFrom < version))) {
        throw new Error('hyg_note_templates_restore_check violated');
      }
      if ((action === 'copy') !== (copiedFrom !== null) || (copiedFrom !== null && copiedFrom === office)) {
        throw new Error('hyg_note_templates_copy_check violated');
      }
      if (typeof this.noteTemplateRaceOnce === 'function' && this.noteTemplateRaceOnce(params)) {
        // Simulate losing the race: ON CONFLICT DO NOTHING returns no row.
        this.noteTemplateRaceOnce = null;
        return { rows: [], rowCount: 0 };
      }
      this.hyg_note_templates.push({
        template_id: 'tpl-' + ++this.seq,
        office_id: office,
        visit_type: vt,
        version,
        action,
        lines,
        restored_from_version: restoredFrom,
        copied_from_office: copiedFrom,
        created_at: new Date(Date.now() + this.seq),
        created_by: by,
      });
      return { rows: [{ version }], rowCount: 1 };
    }
    throw new Error('[hygTestUtils] hyg_note_templates statement not taught to the fake: ' + text.trim().slice(0, 80));
  }

  /** hyg_note_template_editors: the two statements noteTemplateEditors.js runs. */
  queryNoteTemplateEditors(text, params) {
    const { STATEMENTS } = require('../../services/hyg/noteTemplateEditors');
    if (text === STATEMENTS.SELECT_ONE) {
      const rows = this.hyg_note_template_editors.filter((r) => r.email === params[0]).map((r) => ({ ...r }));
      return { rows, rowCount: rows.length };
    }
    if (text === STATEMENTS.UPSERT) {
      const [email, granted, by] = params;
      if (email !== String(email).trim().toLowerCase() || !email.includes('@')) {
        throw new Error('hyg_note_template_editors_email_check violated');
      }
      if (typeof granted !== 'boolean') throw new Error('hyg_note_template_editors.granted must be boolean');
      const existing = this.hyg_note_template_editors.find((r) => r.email === email);
      if (existing) Object.assign(existing, { granted, updated_at: new Date(), updated_by: by });
      else this.hyg_note_template_editors.push({ email, granted, updated_at: new Date(), updated_by: by });
      return { rows: [], rowCount: 1 };
    }
    throw new Error('[hygTestUtils] hyg_note_template_editors statement not taught to the fake: ' + text.trim().slice(0, 80));
  }

  /**
   * hyg_note_lines, as 1796200000000_hyg_note_lines.js defines it: the trigger
   * list, the text CHECK and the office format, and the THREE statements
   * noteLineStore.js runs — nothing else (no DELETE exists). An unknown
   * statement throws. scripts/hyg-note-lines-verify-queries.js runs the same
   * three statements against the real migrated schema.
   */
  queryNoteLines(text, params) {
    const { STATEMENTS } = require('../../services/hyg/noteLineStore');
    const TRIGGERS = ['prophy', 'srp', 'add-pmt', 'laser', 'fluoride', 'sealants', 'irrigation', 'ofi', 'd4346', 'fmd', 'fine-scale'];
    // 1796400000000_hyg_note_line_placement.js's CHECK, spelled the same way.
    const PLACEMENTS = ['under_assessment', 'under_assessment_spaced', 'same_line', 'above_plan'];
    const pick = (r) => ({
      office_id: r.office_id,
      trigger: r.trigger,
      line_text: r.line_text,
      enabled: r.enabled,
      // HN-1b (1796400000000): NOT NULL DEFAULT 'under_assessment'.
      placement: r.placement ?? 'under_assessment',
      updated_at: r.updated_at,
      updated_by: r.updated_by,
    });
    if (text === STATEMENTS.SELECT_FOR_OFFICE) {
      const [office] = params;
      return { rows: this.hyg_note_lines.filter((r) => r.office_id === office).map(pick) };
    }
    if (text === STATEMENTS.SELECT_ONE) {
      const [office, trigger] = params;
      return { rows: this.hyg_note_lines.filter((r) => r.office_id === office && r.trigger === trigger).map(pick) };
    }
    if (text === STATEMENTS.UPSERT) {
      const [office, trigger, lineText, enabled, by, placement] = params;
      this.checkOffice(office);
      if (!TRIGGERS.includes(trigger)) throw new Error('hyg_note_lines_trigger_check violated: ' + trigger);
      if (
        typeof lineText !== 'string' ||
        lineText.length < 1 ||
        lineText.length > 200 ||
        lineText.trim() === '' ||
        /[\u0001-\u001f\u007f]/.test(lineText)
      ) {
        throw new Error('hyg_note_lines_text_check violated');
      }
      if (typeof enabled !== 'boolean') throw new Error('hyg_note_lines.enabled must be boolean');
      if (!PLACEMENTS.includes(placement)) throw new Error('hyg_note_lines_placement_check violated: ' + placement);
      const at = new Date(Date.now() + this.hyg_note_lines.length).toISOString();
      const existing = this.hyg_note_lines.find((r) => r.office_id === office && r.trigger === trigger);
      if (existing) Object.assign(existing, { line_text: lineText, enabled, placement, updated_by: by, updated_at: at });
      else this.hyg_note_lines.push({ office_id: office, trigger, line_text: lineText, enabled, placement, updated_by: by, updated_at: at });
      return { rows: [], rowCount: 1 };
    }
    throw new Error('[hygTestUtils] hyg_note_lines statement not taught to the fake: ' + text.trim().slice(0, 80));
  }

  checkOffice(office) {
    if (typeof office !== 'string' || !FakeHygDb.OFFICE_FORMAT.test(office)) {
      throw new Error(`hyg office_check violated: '${office}'`);
    }
  }

  /** A jsonb parameter as the driver would have stored it. */
  static json(value) {
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value);
    } catch {
      throw new Error('invalid input syntax for type json: ' + value.slice(0, 40));
    }
  }

  /**
   * Every statement, then the invariants the DATABASE would have enforced.
   *
   * `hyg_staged_write_written_ref_check` is a BICONDITIONAL — only a `Written`
   * row may carry a `written_ref`, and a `Written` row must — and this fake let
   * item 13 break it until a real-Postgres rehearsal refused the write. A fake
   * is a second implementation of the rules; where it is silent, the rules are
   * only as strong as the next rehearsal.
   */
  async query(sql, params = []) {
    const res = await this.queryInner(sql, params);
    // hyg_visit_ortho_sent_check (item 33): the case id, the time and the
    // sender are all set or all null. Written the long way in the migration
    // because Postgres accepts a CHECK that evaluates to NULL.
    for (const row of this.hyg_visit) {
      const set = [row.ortho_tc_case_id, row.ortho_sent_at, row.ortho_sent_by].map(
        (v) => v !== null && v !== undefined
      );
      if (new Set(set).size !== 1) {
        throw new Error('hyg_visit_ortho_sent_check violated: ' + JSON.stringify(set));
      }
      // hyg_visit_checkout_sent_check / _final_check (item 49).
      const co = [row.checkout_handoff_id, row.checkout_sent_at, row.checkout_sent_by].map(
        (v) => v !== null && v !== undefined
      );
      if (new Set(co).size !== 1) {
        throw new Error('hyg_visit_checkout_sent_check violated: ' + JSON.stringify(co));
      }
      if (row.checkout_final_at != null && row.checkout_handoff_id == null) {
        throw new Error('hyg_visit_checkout_final_check violated');
      }
    }
    for (const row of this.hyg_staged_write) {
      const hasRef = row.written_ref !== null && row.written_ref !== undefined;
      if ((row.state === 'Written') !== hasRef) {
        throw new Error(
          `hyg_staged_write_written_ref_check violated: state '${row.state}', written_ref ${JSON.stringify(row.written_ref)}`
        );
      }
    }
    return res;
  }

  /**
   * hyg_visit_addendum, as the migration (1795200000000) defines it: the
   * CHECKs that carry meaning, the composite FK's office match, the write-once
   * trigger (no statement here can change what an addendum says) and no DELETE
   * at all — an unrecognised addendum statement throws, like everything else.
   */
  queryAddendum(text, params) {
    const STATES = ['Staged', 'Sending', 'Written', 'Failed'];
    const check = (row) => {
      if (!STATES.includes(row.state)) throw new Error('hyg_visit_addendum_state_check violated');
      const written = row.written_ref !== null && row.sent_by !== null && row.sent_at !== null;
      if ((row.state === 'Written') !== written) throw new Error('hyg_visit_addendum_written_check violated');
      if ((row.state === 'Failed') !== (row.error_message !== null)) {
        throw new Error('hyg_visit_addendum_error_check violated');
      }
    };

    if (/^\s*SELECT[\s\S]*FROM hyg_visit_addendum\s+WHERE visit_id = \$1 AND office = \$2\s+ORDER BY created_at ASC, addendum_id ASC\s*$/i.test(text)) {
      const [visitId, office] = params;
      const rows = this.hyg_visit_addendum
        .filter((r) => r.visit_id === visitId && r.office === office)
        .map((r) => ({ ...r }));
      return { rows, rowCount: rows.length };
    }

    if (/^\s*SELECT[\s\S]*FROM hyg_visit_addendum\s+WHERE addendum_id = \$1 AND visit_id = \$2 AND office = \$3\s*$/i.test(text)) {
      const [id, visitId, office] = params;
      const rows = this.hyg_visit_addendum
        .filter((r) => r.addendum_id === id && r.visit_id === visitId && r.office === office)
        .map((r) => ({ ...r }));
      return { rows, rowCount: rows.length };
    }

    if (/^\s*INSERT INTO hyg_visit_addendum \(visit_id, office, body, author, preview\)\s+VALUES \(\$1, \$2, \$3, \$4, \$5::jsonb\)\s+RETURNING/i.test(text)) {
      const [visitId, office, body, author, previewJson] = params;
      this.checkOffice(office);
      if (!this.hyg_visit.some((v) => v.visit_id === visitId && v.office === office)) {
        throw new Error('hyg_visit_addendum_visit_fk violated');
      }
      const trimmed = String(body).trim();
      if (trimmed.length < 1 || trimmed.length > 4000) throw new Error('hyg_visit_addendum_body_check violated');
      if (String(author).trim().length < 1) throw new Error('hyg_visit_addendum_author_check violated');
      const preview = JSON.parse(previewJson);
      if (!Array.isArray(preview) || preview.length < 3) throw new Error('hyg_visit_addendum_preview_check violated');
      this.seq += 1;
      const now = new Date(Date.now() + this.seq); // strictly increasing, like created_at
      const row = {
        addendum_id: `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`,
        visit_id: visitId,
        office,
        body,
        author,
        created_at: now,
        preview,
        state: 'Staged',
        error_message: null,
        written_ref: null,
        sent_by: null,
        sent_at: null,
        updated_at: now,
      };
      check(row);
      this.hyg_visit_addendum.push(row);
      return { rows: [{ ...row }], rowCount: 1 };
    }

    const find = (id, visitId, office) =>
      this.hyg_visit_addendum.find((r) => r.addendum_id === id && r.visit_id === visitId && r.office === office);

    if (/^\s*UPDATE hyg_visit_addendum\s+SET state = 'Sending', error_message = NULL, updated_at = now\(\)\s+WHERE addendum_id = \$1 AND visit_id = \$2 AND office = \$3 AND state IN \('Staged', 'Failed'\)\s*$/i.test(text)) {
      const row = find(...params);
      if (!row || !['Staged', 'Failed'].includes(row.state)) return { rows: [], rowCount: 0 };
      const next = { ...row, state: 'Sending', error_message: null, updated_at: new Date() };
      check(next);
      Object.assign(row, next);
      return { rows: [], rowCount: 1 };
    }

    if (/^\s*UPDATE hyg_visit_addendum\s+SET state = 'Written', sent_by = \$4, sent_at = now\(\), written_ref = \$5, updated_at = now\(\)\s+WHERE addendum_id = \$1 AND visit_id = \$2 AND office = \$3 AND state = 'Sending'\s*$/i.test(text)) {
      const [id, visitId, office, actor, writtenRef] = params;
      const row = find(id, visitId, office);
      if (!row || row.state !== 'Sending') return { rows: [], rowCount: 0 };
      const next = { ...row, state: 'Written', sent_by: actor, sent_at: new Date(), written_ref: writtenRef, updated_at: new Date() };
      check(next);
      Object.assign(row, next);
      return { rows: [], rowCount: 1 };
    }

    if (/^\s*UPDATE hyg_visit_addendum\s+SET state = 'Failed', error_message = \$4, updated_at = now\(\)\s+WHERE addendum_id = \$1 AND visit_id = \$2 AND office = \$3 AND state = 'Sending'\s*$/i.test(text)) {
      const [id, visitId, office, error] = params;
      const row = find(id, visitId, office);
      if (!row || row.state !== 'Sending') return { rows: [], rowCount: 0 };
      const next = { ...row, state: 'Failed', error_message: error, updated_at: new Date() };
      check(next);
      Object.assign(row, next);
      return { rows: [], rowCount: 1 };
    }

    throw new Error('[hygTestUtils] unexpected SQL on hyg_visit_addendum: ' + text.trim().slice(0, 160));
  }

  async queryInner(sql, params = []) {
    const text = String(sql);
    // Audit and its probe stay with the parent, unchanged.
    if (/audit_log/i.test(text)) return super.query(sql, params);
    this.statements.push(text);

    // A test can make ONE statement fail, to stand in for a process that died
    // between two statements (item 12).
    if (typeof this.failOnce === 'function' && this.failOnce(text, params)) {
      this.failOnce = null;
      throw new Error('[hygTestUtils] simulated crash on: ' + text.trim().slice(0, 60));
    }

    // ── Practice staff (services/hyg/staffStore.js) ────────────────────────
    if (/\bhyg_staff\b/.test(text)) return this.queryStaff(text, params);

    // HN-1 office note lines (services/hyg/noteLineStore.js).
    if (/\bhyg_note_lines\b/.test(text)) return this.queryNoteLines(text, params);

    // TE-1 note templates + editor grants. Editors first: its name contains the other's.
    if (/\bhyg_note_template_editors\b/.test(text)) return this.queryNoteTemplateEditors(text, params);
    if (/\bhyg_note_templates\b/.test(text)) return this.queryNoteTemplates(text, params);

    // ── After-Send addenda (visitStore addendum statements) ────────────────
    // Before every hyg_visit matcher below: `INSERT INTO hyg_visit` would
    // otherwise swallow `INSERT INTO hyg_visit_addendum`.
    if (/\bhyg_visit_addendum\b/.test(text)) return this.queryAddendum(text, params);

    // ── the day-card progress read (services/hyg/progressStore.js) ──────────
    // Four read-only statements, each keyed by office FIRST. Matched before the
    // hyg_perio_send catch-all below, which throws on SQL it was not taught.
    if (/^\s*SELECT visit_id, apt_num, checkout_sent_at, checkout_final_at\s+FROM hyg_visit\s+WHERE office = \$1 AND apt_num = ANY\(\$2::bigint\[\]\)/i.test(text)) {
      const [office, aptNums] = params;
      const wanted = new Set(aptNums.map(Number));
      const rows = this.hyg_visit
        .filter((r) => r.office === office && wanted.has(Number(r.apt_num)))
        .map((r) => ({
          visit_id: r.visit_id,
          // The driver's shape: bigint as a string.
          apt_num: String(r.apt_num),
          checkout_sent_at: r.checkout_sent_at ?? null,
          checkout_final_at: r.checkout_final_at ?? null,
        }));
      return { rows, rowCount: rows.length };
    }
    if (/^\s*SELECT visit_id, kind, state, \(error_message IS NOT NULL\) AS has_error\s+FROM hyg_staged_write\s+WHERE office = \$1 AND visit_id = ANY\(\$2::uuid\[\]\)/i.test(text)) {
      const [office, visitIds] = params;
      const rows = this.hyg_staged_write
        .filter((r) => r.office === office && visitIds.includes(r.visit_id))
        .map((r) => ({
          visit_id: r.visit_id,
          kind: r.kind,
          state: r.state,
          has_error: r.error_message !== null && r.error_message !== undefined,
        }));
      return { rows, rowCount: rows.length };
    }
    if (/^\s*SELECT DISTINCT ON \(visit_id\) visit_id, state\s+FROM hyg_perio_send\s+WHERE office = \$1 AND visit_id = ANY\(\$2::uuid\[\]\) AND state <> 'deleted'\s+ORDER BY visit_id, created_at DESC, send_id DESC/i.test(text)) {
      const [office, visitIds] = params;
      /** @type {Map<string, Record<string, any>>} */
      const latest = new Map();
      for (const r of this.hyg_perio_send) {
        if (r.office !== office || !visitIds.includes(r.visit_id) || r.state === 'deleted') continue;
        const cur = latest.get(r.visit_id);
        if (!cur || new Date(r.created_at).getTime() > new Date(cur.created_at).getTime()) {
          latest.set(r.visit_id, r);
        }
      }
      const rows = [...latest.values()].map((r) => ({ visit_id: r.visit_id, state: r.state }));
      return { rows, rowCount: rows.length };
    }
    if (/^\s*SELECT visit_id, COUNT\(\*\)::int AS item_count\s+FROM hyg_treatment_item\s+WHERE office = \$1 AND visit_id = ANY\(\$2::uuid\[\]\)\s+GROUP BY visit_id/i.test(text)) {
      const [office, visitIds] = params;
      /** @type {Map<string, number>} */
      const counts = new Map();
      for (const r of this.hyg_treatment_item) {
        if (r.office !== office || !visitIds.includes(r.visit_id)) continue;
        counts.set(r.visit_id, (counts.get(r.visit_id) || 0) + 1);
      }
      const rows = [...counts].map(([visit_id, item_count]) => ({ visit_id, item_count }));
      return { rows, rowCount: rows.length };
    }
    // Feedback round 1: the day card's count of TC-actionable answers.
    if (/^\s*SELECT visit_id, COUNT\(\*\)::int AS actionable_count\s+FROM hyg_existing_tx_disposition\s+WHERE office = \$1 AND visit_id = ANY\(\$2::uuid\[\]\) AND patient = ANY\(\$3::text\[\]\)\s+GROUP BY visit_id/i.test(text)) {
      const [office, visitIds, patients] = params;
      /** @type {Map<string, number>} */
      const counts = new Map();
      for (const r of this.hyg_existing_tx_disposition) {
        if (r.office !== office || !visitIds.includes(r.visit_id) || !patients.includes(r.patient)) continue;
        counts.set(r.visit_id, (counts.get(r.visit_id) || 0) + 1);
      }
      const rows = [...counts].map(([visit_id, actionable_count]) => ({ visit_id, actionable_count }));
      return { rows, rowCount: rows.length };
    }

    // ── Slice 2b: the visit's recorded existing-treatment read ─────────────
    if (/^\s*WITH writes AS \(\s*SELECT state FROM hyg_staged_write\s+WHERE office = \$1 AND visit_id = \$2 AND kind = ANY\(\$5::text\[\]\)\s+FOR SHARE\s*\)\s*UPDATE hyg_visit SET existing_tx_read = \$3::jsonb\s+WHERE office = \$1 AND visit_id = \$2\s+AND \(existing_tx_read IS NULL OR existing_tx_read->>'readAt' IS DISTINCT FROM \$4::text\)\s+AND \(SELECT count\(\*\) FROM writes WHERE state = ANY\(\$6::text\[\]\)\) = 0/i.test(text)) {
      const [office, visitId, value, readAt, kinds, states] = params;
      const row = this.hyg_visit.find((v) => v.office === office && v.visit_id === visitId);
      if (!row || this.existingTxFrozen(office, visitId, kinds, states)) return { rows: [], rowCount: 0 };
      const cur = row.existing_tx_read ?? null;
      if (cur && cur.readAt === readAt) return { rows: [], rowCount: 0 };
      row.existing_tx_read = this.checkExistingTxRead(FakeHygDb.json(value));
      return { rows: [], rowCount: 1 };
    }
    if (/^\s*WITH writes AS \(\s*SELECT state FROM hyg_staged_write\s+WHERE office = \$1 AND visit_id = \$2 AND kind = ANY\(\$4::text\[\]\)\s+FOR SHARE\s*\)\s*UPDATE hyg_visit SET existing_tx_read = \$3::jsonb\s+WHERE office = \$1 AND visit_id = \$2 AND existing_tx_read IS NULL\s+AND \(SELECT count\(\*\) FROM writes WHERE state = ANY\(\$5::text\[\]\)\) = 0/i.test(text)) {
      const [office, visitId, value, kinds, states] = params;
      const row = this.hyg_visit.find((v) => v.office === office && v.visit_id === visitId);
      if (!row || (row.existing_tx_read ?? null) !== null || this.existingTxFrozen(office, visitId, kinds, states)) {
        return { rows: [], rowCount: 0 };
      }
      row.existing_tx_read = this.checkExistingTxRead(FakeHygDb.json(value));
      return { rows: [], rowCount: 1 };
    }
    if (/^\s*SELECT existing_tx_read FROM hyg_visit WHERE office = \$1 AND visit_id = \$2\s*$/i.test(text)) {
      const [office, visitId] = params;
      const rows = this.hyg_visit
        .filter((v) => v.office === office && v.visit_id === visitId)
        .map((v) => ({ existing_tx_read: v.existing_tx_read ?? null }));
      return { rows, rowCount: rows.length };
    }

    // ── existing treatment dispositions (Slice 2a, existingTxStore.js) ──────
    // Every statement keyed by office FIRST, like the store's. Matched before
    // the catch-alls below, which throw on SQL they were not taught.
    if (/^\s*SELECT 1 FROM hyg_staged_write\s+WHERE office = \$1 AND visit_id = \$2\s+AND kind = ANY\(\$3::text\[\]\) AND state = ANY\(\$4::text\[\]\)\s+LIMIT 1/i.test(text)) {
      const [office, visitId, kinds, states] = params;
      const hit = this.existingTxFrozen(office, visitId, kinds, states);
      return { rows: hit ? [{ '?column?': 1 }] : [], rowCount: hit ? 1 : 0 };
    }
    if (/^\s*SELECT\s+proc_num, clinical, patient[\s\S]*FROM hyg_existing_tx_disposition\s+WHERE office = \$1 AND visit_id = \$2\s*$/i.test(text)) {
      const [office, visitId] = params;
      const rows = this.hyg_existing_tx_disposition
        .filter((r) => r.office === office && r.visit_id === visitId)
        .map((r) => this.existingTxOut(r));
      return { rows, rowCount: rows.length };
    }
    if (/^\s*SELECT DISTINCT ON \(d\.proc_num\)[\s\S]*FROM hyg_existing_tx_disposition d\s+JOIN hyg_visit v ON v\.visit_id = d\.visit_id AND v\.office = d\.office\s+WHERE d\.office = \$1 AND d\.pat_num = \$2 AND d\.proc_num = ANY\(\$3::bigint\[\]\)\s+AND d\.visit_id <> \$4 AND d\.patient <> 'not_discussed'\s+AND v\.visit_date < \$5::date\s+ORDER BY d\.proc_num, v\.visit_date DESC, d\.updated_at DESC/i.test(text)) {
      const [office, patNum, procNums, visitId, visitDate] = params;
      const wanted = new Set(procNums.map(Number));
      /** @type {Map<number, Record<string, any>>} */
      const best = new Map();
      for (const d of this.hyg_existing_tx_disposition) {
        if (d.office !== office || Number(d.pat_num) !== Number(patNum)) continue;
        if (!wanted.has(Number(d.proc_num)) || d.visit_id === visitId || d.patient === 'not_discussed') continue;
        const v = this.hyg_visit.find((x) => x.visit_id === d.visit_id && x.office === d.office);
        const vDate = v && v.visit_date ? String(v.visit_date).slice(0, 10) : null;
        if (!vDate || !(vDate < String(visitDate))) continue;
        const cur = best.get(Number(d.proc_num));
        const newer =
          !cur ||
          vDate > cur.vDate ||
          (vDate === cur.vDate && new Date(d.updated_at).getTime() > new Date(cur.d.updated_at).getTime());
        if (newer) best.set(Number(d.proc_num), { d, vDate });
      }
      const rows = [...best.values()].map(({ d, vDate }) => ({
        proc_num: String(d.proc_num),
        patient: d.patient,
        wait_timeframe: d.wait_timeframe,
        clinical: d.clinical,
        visit_date: vDate,
      }));
      return { rows, rowCount: rows.length };
    }
    // The freeze guard: a FOR SHARE CTE over the visit's router/note rows, then
    // a count of the frozen ones. The fake has no concurrency, so the lock is
    // pinned by the real-Postgres rehearsal; this pins the statement's shape.
    if (/^\s*WITH writes AS \(\s*SELECT state FROM hyg_staged_write\s+WHERE office = \$1::text AND visit_id = \$2::uuid AND kind = ANY\(\$11::text\[\]\)\s+FOR SHARE\s*\)\s*INSERT INTO hyg_existing_tx_disposition[\s\S]*WHERE \(SELECT count\(\*\) FROM writes WHERE state = ANY\(\$12::text\[\]\)\) = 0\s+ON CONFLICT \(office, visit_id, proc_num\) DO UPDATE/i.test(text)) {
      const [office, visitId, patNum, procNum, clinical, patient, wait, note, snapshot, actor, kinds, states] =
        params;
      if (this.existingTxFrozen(office, visitId, kinds, states)) return { rows: [], rowCount: 0 };
      const row = {
        office,
        visit_id: visitId,
        pat_num: Number(patNum),
        proc_num: Number(procNum),
        clinical,
        patient,
        wait_timeframe: wait,
        note,
        proc_snapshot: FakeHygDb.json(snapshot),
        updated_by: actor,
      };
      this.checkExistingTx(row);
      const existing = this.hyg_existing_tx_disposition.find(
        (r) => r.office === office && r.visit_id === visitId && r.proc_num === row.proc_num
      );
      if (existing) {
        // ON CONFLICT DO UPDATE: pat_num and created_* are the original row's.
        Object.assign(existing, {
          clinical, patient, wait_timeframe: wait, note,
          proc_snapshot: row.proc_snapshot, updated_by: actor, updated_at: new Date(),
        });
        return { rows: [this.existingTxOut(existing)], rowCount: 1 };
      }
      const now = new Date();
      const created = {
        id: this.nextId('etx'), ...row, created_by: actor, created_at: now, updated_at: now,
      };
      this.hyg_existing_tx_disposition.push(created);
      return { rows: [this.existingTxOut(created)], rowCount: 1 };
    }
    // The bulk answer (existingTxStore.saveDispositions): the same guard and
    // upsert over a jsonb_to_recordset. ONE statement, so every CHECK runs before
    // any row lands — a refusal on one row writes none, as Postgres would.
    if (/^\s*WITH writes AS \(\s*SELECT state FROM hyg_staged_write\s+WHERE office = \$1::text AND visit_id = \$2::uuid AND kind = ANY\(\$6::text\[\]\)\s+FOR SHARE\s*\)\s*INSERT INTO hyg_existing_tx_disposition[\s\S]*FROM jsonb_to_recordset\(\$4::jsonb\)[\s\S]*WHERE \(SELECT count\(\*\) FROM writes WHERE state = ANY\(\$7::text\[\]\)\) = 0\s+ON CONFLICT \(office, visit_id, proc_num\) DO UPDATE/i.test(text)) {
      const [office, visitId, patNum, recordset, actor, kinds, states] = params;
      this.batchUpserts = (this.batchUpserts || 0) + 1;
      if (this.existingTxFrozen(office, visitId, kinds, states)) return { rows: [], rowCount: 0 };
      const incoming = FakeHygDb.json(recordset).map((x) => ({
        office,
        visit_id: visitId,
        pat_num: Number(patNum),
        proc_num: Number(x.proc_num),
        clinical: x.clinical ?? null,
        patient: x.patient,
        wait_timeframe: x.wait_timeframe ?? null,
        note: x.note ?? null,
        proc_snapshot: x.proc_snapshot,
        updated_by: actor,
      }));
      for (const row of incoming) this.checkExistingTx(row);
      const out = [];
      for (const row of incoming) {
        const existing = this.hyg_existing_tx_disposition.find(
          (r) => r.office === office && r.visit_id === visitId && r.proc_num === row.proc_num
        );
        if (existing) {
          Object.assign(existing, {
            clinical: row.clinical, patient: row.patient, wait_timeframe: row.wait_timeframe,
            note: row.note, proc_snapshot: row.proc_snapshot, updated_by: actor, updated_at: new Date(),
          });
          out.push(this.existingTxOut(existing));
        } else {
          const now = new Date();
          const created = {
            id: this.nextId('etx'), ...row, created_by: actor, created_at: now, updated_at: now,
          };
          this.hyg_existing_tx_disposition.push(created);
          out.push(this.existingTxOut(created));
        }
      }
      return { rows: out, rowCount: out.length };
    }

    // ── hyg_perio_send (item 12) ────────────────────────────────────────────
    // Matched FIRST: the chart's restage below would otherwise be read as one of
    // the slice-3 hyg_staged_write statements.
    if (/UPDATE hyg_staged_write\s+SET error_message = NULL, state = 'Staged'[\s\S]*kind = 'perio' AND state IN \('Sending', 'Failed'\)/i.test(text)) {
      const [visitId, office] = params;
      const row = this.hyg_staged_write.find(
        (r) => r.visit_id === visitId && r.office === office && r.kind === 'perio' && ['Sending', 'Failed'].includes(r.state)
      );
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, { state: 'Staged', error_message: null, updated_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    // ── the resend (item 14) ────────────────────────────────────────────────
    // Written → Staged, because the exam this chart claimed is GONE. Matched
    // before the slice-2 statements below, which only ever move a Failed row.
    if (/UPDATE hyg_staged_write\s+SET state = 'Staged', written_ref = NULL/i.test(text)) {
      const [visitId, office, kind] = params;
      const row = this.hyg_staged_write.find(
        (r) => r.visit_id === visitId && r.office === office && r.kind === kind && r.state === 'Written'
      );
      if (!row) return { rows: [], rowCount: 0 };
      // hyg_staged_write_written_ref_check is a biconditional: only a Written
      // row may carry a reference, and it must.
      Object.assign(row, { state: 'Staged', written_ref: null, error_message: null, updated_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    // ── the amendment (item 13) ─────────────────────────────────────────────
    // Matched before the slice-2 staged-write statements below: both of these
    // would otherwise be read as markWritten or a plain state move.
    if (/UPDATE hyg_staged_write\s+SET state = 'Amending'/i.test(text)) {
      const [visitId, office, kind] = params;
      const row = this.hyg_staged_write.find(
        (r) => r.visit_id === visitId && r.office === office && r.kind === kind && r.state === 'Written'
      );
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, { state: 'Amending', written_ref: null, error_message: null, updated_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_staged_write\s+SET state = 'Written', payload = \$4::jsonb/i.test(text)) {
      const [visitId, office, kind, payload, preview, title, summary, writtenRef] = params;
      const row = this.hyg_staged_write.find(
        (r) =>
          r.visit_id === visitId &&
          r.office === office &&
          r.kind === kind &&
          ['Amending', 'Staged'].includes(r.state)
      );
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, {
        state: 'Written',
        payload: FakeHygDb.json(payload),
        preview: FakeHygDb.json(preview),
        title,
        summary,
        written_ref: writtenRef,
        error_message: null,
        updated_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }

    if (/FROM hyg_perio_send\s+WHERE staged_write_id = \$1 AND office = \$2 AND state = 'written'/i.test(text)) {
      const [stagedWriteId, office] = params;
      const written = this.hyg_perio_send.filter(
        (r) =>
          r.staged_write_id === stagedWriteId &&
          r.office === office &&
          r.state === 'written' &&
          // Item 14: a send whose exam has been found gone from Open Dental is
          // no longer the live one, which is what makes the next send a FIRST
          // send instead of an amendment of an exam nobody can correct.
          r.exam_gone_at === null
      );
      const live = written.length > 0 ? [written[written.length - 1]] : [];
      return { rows: live, rowCount: live.length };
    }
    // Item 14: which exams CareIN's own sends created. Matched BEFORE the
    // latest-send statement below, which this would otherwise be read as.
    if (/SELECT exam_num FROM hyg_perio_send/i.test(text)) {
      const [stagedWriteId, office] = params;
      const rows = this.hyg_perio_send
        .filter((r) => r.staged_write_id === stagedWriteId && r.office === office && r.exam_num !== null)
        .map((r) => ({ exam_num: r.exam_num }));
      return { rows, rowCount: rows.length };
    }
    if (/FROM hyg_perio_send\s+WHERE staged_write_id = \$1 AND office = \$2/i.test(text)) {
      const [stagedWriteId, office] = params;
      const rows = this.hyg_perio_send.filter((r) => r.staged_write_id === stagedWriteId && r.office === office);
      const latest = rows.length > 0 ? [rows[rows.length - 1]] : [];
      return { rows: latest, rowCount: latest.length };
    }
    if (/UPDATE hyg_perio_send SET chart = \$3::jsonb/i.test(text)) {
      const [id, office, chart] = params;
      const row = this.hyg_perio_send.find((r) => r.send_id === id && r.office === office);
      if (!row) return { rows: [], rowCount: 0 };
      row.chart = FakeHygDb.json(chart);
      row.updated_at = new Date();
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send\s+SET exam_gone_at = clock_timestamp\(\)/i.test(text)) {
      const [id, office, actor] = params;
      const row = this.hyg_perio_send.find(
        (r) =>
          r.send_id === id &&
          r.office === office &&
          r.state === 'written' &&
          r.exam_num !== null &&
          r.exam_gone_at === null
      );
      if (!row) return { rows: [], rowCount: 0 };
      // hyg_perio_send_exam_gone_check: both, or neither.
      if (!actor) throw new Error('hyg_perio_send_exam_gone_check violated');
      Object.assign(row, { exam_gone_at: new Date(), exam_gone_by: actor, updated_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send SET supersedes_deleted_at = now\(\)/i.test(text)) {
      const [id, office] = params;
      const row = this.hyg_perio_send.find(
        (r) =>
          r.send_id === id &&
          r.office === office &&
          r.supersedes_exam_num !== null &&
          r.supersedes_deleted_at === null
      );
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, { supersedes_deleted_at: new Date(), updated_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    if (/INSERT INTO hyg_perio_send/i.test(text)) {
      const [stagedWriteId, visitId, office, patNum, examDate, provNum, fingerprint, plan, actor] = params;
      this.checkOffice(office);
      if (!this.hyg_staged_write.some((w) => w.staged_write_id === stagedWriteId)) {
        throw new Error('hyg_perio_send_staged_write_id_fkey violated');
      }
      if (!this.hyg_visit.some((v) => v.visit_id === visitId && v.office === office)) {
        throw new Error('hyg_perio_send_visit_fk violated: no such (visit_id, office)');
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(examDate))) throw new Error('hyg_perio_send_exam_date_check violated');
      if (this.hyg_perio_send.some((r) => r.staged_write_id === stagedWriteId && ['posting', 'filling'].includes(r.state))) {
        throw new Error('duplicate key value violates unique constraint "hyg_perio_send_in_flight_key"');
      }
      // Item 13: the exam this send replaces, and what it changes.
      const supersedes = params[9] ?? null;
      const amendDiff = FakeHygDb.json(params[10] ?? '[]');
      if (supersedes === null && Array.isArray(amendDiff) && amendDiff.length > 0) {
        throw new Error('hyg_perio_send_amend_diff_check violated');
      }
      const row = {
        send_id: this.nextId('send'),
        staged_write_id: stagedWriteId,
        visit_id: visitId,
        office,
        pat_num: String(patNum), // bigint comes back as a string
        exam_date: examDate,
        prov_num: String(provNum),
        preview_fingerprint: fingerprint,
        plan: FakeHygDb.json(plan),
        state: 'posting',
        exam_num: null,
        prior_exam_nums: null,
        rows_written: 0,
        mismatches: [],
        error_message: null,
        step_token: null,
        step_claimed_at: null,
        created_by: actor,
        created_at: new Date(),
        updated_at: new Date(),
        finished_at: null,
        deleted_by: null,
        deleted_at: null,
        chart: null,
        supersedes_exam_num: supersedes === null ? null : String(supersedes),
        supersedes_deleted_at: null,
        amend_diff: amendDiff,
        // Item 14: the exam this send wrote is still in Open Dental until
        // somebody is shown it is not and confirms a resend.
        exam_gone_at: null,
        exam_gone_by: null,
      };
      this.hyg_perio_send.push(row);
      return { rows: [row], rowCount: 1 };
    }
    const perioSend = (id, office) => this.hyg_perio_send.find((r) => r.send_id === id && r.office === office);
    if (/UPDATE hyg_perio_send\s+SET step_token = \$3, step_claimed_at = now\(\)/i.test(text)) {
      const [id, office, token, cutoff] = params;
      const row = perioSend(id, office);
      if (!row || (row.step_token !== null && !(row.step_claimed_at < new Date(cutoff)))) {
        return { rows: [], rowCount: 0 };
      }
      Object.assign(row, { step_token: token, step_claimed_at: new Date(), updated_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send SET step_claimed_at = now\(\)/i.test(text)) {
      const [id, office, token] = params;
      const row = perioSend(id, office);
      if (!row || row.step_token !== token) return { rows: [], rowCount: 0 };
      row.step_claimed_at = new Date();
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send SET step_token = NULL/i.test(text)) {
      const [id, office, token] = params;
      const row = perioSend(id, office);
      if (!row || row.step_token !== token) return { rows: [], rowCount: 0 };
      Object.assign(row, { step_token: null, step_claimed_at: null });
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send SET prior_exam_nums/i.test(text)) {
      const [id, office, nums] = params;
      const row = perioSend(id, office);
      if (!row || row.state !== 'posting') return { rows: [], rowCount: 0 };
      row.prior_exam_nums = FakeHygDb.json(nums);
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send SET state = 'filling'/i.test(text)) {
      const [id, office, examNum] = params;
      const row = perioSend(id, office);
      if (!row || row.state !== 'posting') return { rows: [], rowCount: 0 };
      if (examNum === null || examNum === undefined) throw new Error('hyg_perio_send_exam_num_check violated');
      if (row.supersedes_exam_num !== null && Number(row.supersedes_exam_num) === Number(examNum)) {
        throw new Error('hyg_perio_send_supersedes_self_check violated');
      }
      Object.assign(row, { state: 'filling', exam_num: String(examNum), updated_at: new Date() });
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send SET rows_written = rows_written \+ \$3/i.test(text)) {
      const [id, office, count] = params;
      const row = perioSend(id, office);
      if (!row) return { rows: [], rowCount: 0 };
      row.rows_written += count;
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send\s+SET state = \$3, error_message = \$4/i.test(text)) {
      const [id, office, state, error, mismatches] = params;
      const row = perioSend(id, office);
      if (!row || !['posting', 'filling'].includes(row.state)) return { rows: [], rowCount: 0 };
      if (['incomplete', 'refused'].includes(state) && !error) throw new Error('hyg_perio_send_reason_check violated');
      if (state === 'refused' && row.exam_num !== null) throw new Error('hyg_perio_send_exam_num_check violated');
      if (state === 'written' && row.exam_num === null) throw new Error('hyg_perio_send_exam_num_check violated');
      Object.assign(row, {
        state, error_message: error, mismatches: FakeHygDb.json(mismatches),
        finished_at: new Date(), updated_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE hyg_perio_send\s+SET state = 'deleted'/i.test(text)) {
      const [id, office, actor] = params;
      const row = perioSend(id, office);
      if (!row || !['filling', 'incomplete'].includes(row.state) || row.exam_num === null) {
        return { rows: [], rowCount: 0 };
      }
      if (!actor) throw new Error('hyg_perio_send_deleted_check violated');
      Object.assign(row, {
        state: 'deleted', deleted_by: actor, deleted_at: new Date(),
        finished_at: row.finished_at || new Date(), updated_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }
    if (/hyg_perio_send/i.test(text)) {
      throw new Error('[hygTestUtils] unexpected hyg_perio_send SQL: ' + text.trim().slice(0, 120));
    }

    // ── hyg_visit ───────────────────────────────────────────────────────────
    if (/^\s*SELECT[\s\S]*FROM hyg_visit\s+WHERE office = \$1 AND apt_num = \$2/i.test(text)) {
      const [office, aptNum] = params;
      const rows = this.hyg_visit.filter(
        (r) => r.office === office && Number(r.apt_num) === Number(aptNum)
      );
      return { rows, rowCount: rows.length };
    }

    if (/INSERT INTO hyg_visit/i.test(text)) {
      const [office, aptNum, patNum, visitDate, slip, actor] = params;
      this.checkOffice(office);
      const existing = this.hyg_visit.find(
        (r) => r.office === office && Number(r.apt_num) === Number(aptNum)
      );
      if (existing) {
        // ON CONFLICT (office, apt_num) DO UPDATE — the upsert that makes
        // re-opening an appointment find the visit already there.
        existing.pat_num = Number(patNum);
        if (visitDate) existing.visit_date = visitDate;
        existing.updated_at = new Date();
        return { rows: [existing], rowCount: 1 };
      }
      const row = {
        visit_id: this.nextId('visit'),
        office,
        apt_num: Number(aptNum),
        pat_num: Number(patNum),
        visit_date: visitDate,
        slip: FakeHygDb.json(slip),
        appointment_snapshot: null,
        ortho_tc_case_id: null,
        ortho_sent_at: null,
        ortho_sent_by: null,
        ortho_send_claimed_at: null,
        checkout_handoff_id: null,
        checkout_sent_at: null,
        checkout_sent_by: null,
        checkout_send_claimed_at: null,
        checkout_final_at: null,
        created_by: actor,
        created_at: new Date(),
        updated_by: actor,
        updated_at: new Date(),
      };
      this.hyg_visit.push(row);
      return { rows: [row], rowCount: 1 };
    }

    if (/UPDATE hyg_visit\s+SET slip/i.test(text)) {
      const [office, aptNum, slip, actor] = params;
      const row = this.hyg_visit.find(
        (r) => r.office === office && Number(r.apt_num) === Number(aptNum)
      );
      if (!row) return { rows: [], rowCount: 0 };
      const incoming = FakeHygDb.json(slip);
      // Item 33: the CASE in visitStore.saveSlip. A sent screening, or one a
      // fresh claim is sending, keeps its STORED value; the rest of the slip
      // saves as before.
      if (!/ortho_tc_case_id IS NULL/.test(text)) {
        throw new Error('[hygTestUtils] saveSlip lost its ortho freeze: ' + text.trim().slice(0, 80));
      }
      const frozen = row.ortho_tc_case_id != null || this.orthoClaimFresh(row);
      row.slip = frozen
        ? { ...incoming, orthoScreening: (row.slip && row.slip.orthoScreening) ?? null }
        : incoming;
      row.updated_by = actor;
      row.updated_at = new Date();
      return { rows: [row], rowCount: 1 };
    }

    // ── hyg_visit, item 33: the appointment snapshot and the ortho send ──────
    if (/UPDATE hyg_visit SET appointment_snapshot/i.test(text)) {
      const [office, aptNum, patNum, snapshot] = params;
      const row = this.hyg_visit.find(
        (r) =>
          r.office === office &&
          Number(r.apt_num) === Number(aptNum) &&
          Number(r.pat_num) === Number(patNum)
      );
      if (row) row.appointment_snapshot = FakeHygDb.json(snapshot);
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    if (/UPDATE hyg_visit SET ortho_send_claimed_at = now\(\)/i.test(text)) {
      const [office, aptNum] = params;
      const row = this.hyg_visit.find(
        (r) =>
          r.office === office &&
          Number(r.apt_num) === Number(aptNum) &&
          r.ortho_tc_case_id == null &&
          !this.orthoClaimFresh(r)
      );
      if (!row) return { rows: [], rowCount: 0 };
      row.ortho_send_claimed_at = new Date();
      return { rows: [{ visit_id: row.visit_id }], rowCount: 1 };
    }

    if (/UPDATE hyg_visit SET ortho_send_claimed_at = NULL/i.test(text)) {
      const [office, aptNum] = params;
      const row = this.hyg_visit.find(
        (r) => r.office === office && Number(r.apt_num) === Number(aptNum) && r.ortho_tc_case_id == null
      );
      if (row) row.ortho_send_claimed_at = null;
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    if (/UPDATE hyg_visit\s+SET ortho_tc_case_id/i.test(text)) {
      const [office, aptNum, caseId, actor] = params;
      const row = this.hyg_visit.find(
        (r) => r.office === office && Number(r.apt_num) === Number(aptNum) && r.ortho_tc_case_id == null
      );
      if (!row) return { rows: [], rowCount: 0 };
      row.ortho_tc_case_id = caseId;
      row.ortho_sent_at = new Date();
      row.ortho_sent_by = actor;
      row.ortho_send_claimed_at = null;
      return { rows: [row], rowCount: 1 };
    }

    // ── hyg_visit, item 49: the checkout alert ─────────────────────────────
    if (/UPDATE hyg_visit SET checkout_send_claimed_at = now\(\)/i.test(text)) {
      const [office, aptNum] = params;
      const row = this.hyg_visit.find(
        (r) =>
          r.office === office &&
          Number(r.apt_num) === Number(aptNum) &&
          r.checkout_handoff_id == null &&
          !this.checkoutClaimFresh(r)
      );
      if (!row) return { rows: [], rowCount: 0 };
      row.checkout_send_claimed_at = new Date();
      return { rows: [{ visit_id: row.visit_id }], rowCount: 1 };
    }

    if (/UPDATE hyg_visit SET checkout_send_claimed_at = NULL/i.test(text)) {
      const [office, aptNum] = params;
      const row = this.hyg_visit.find(
        (r) => r.office === office && Number(r.apt_num) === Number(aptNum) && r.checkout_handoff_id == null
      );
      if (row) row.checkout_send_claimed_at = null;
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    if (/UPDATE hyg_visit\s+SET checkout_handoff_id = COALESCE/i.test(text)) {
      const [office, aptNum, handoffId, actor, final] = params;
      const row = this.hyg_visit.find(
        (r) =>
          r.office === office &&
          Number(r.apt_num) === Number(aptNum) &&
          (r.checkout_handoff_id == null || r.checkout_handoff_id === handoffId)
      );
      if (!row) return { rows: [], rowCount: 0 };
      row.checkout_handoff_id = row.checkout_handoff_id ?? handoffId;
      row.checkout_sent_at = row.checkout_sent_at ?? new Date();
      row.checkout_sent_by = row.checkout_sent_by ?? actor;
      row.checkout_send_claimed_at = null;
      if (final === true) row.checkout_final_at = new Date();
      return { rows: [row], rowCount: 1 };
    }

    if (/UPDATE hyg_visit SET updated_by/i.test(text)) {
      const [visitId, office, actor] = params;
      const row = this.hyg_visit.find((r) => r.visit_id === visitId && r.office === office);
      if (row) {
        row.updated_by = actor;
        row.updated_at = new Date();
      }
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    // ── hyg_treatment_item ──────────────────────────────────────────────────
    if (/^\s*SELECT[\s\S]*FROM hyg_treatment_item\s+WHERE visit_id = \$1 AND office = \$2/i.test(text)) {
      const [visitId, office] = params;
      const rows = this.hyg_treatment_item
        .filter((r) => r.visit_id === visitId && r.office === office)
        .sort((a, b) => a.item_order - b.item_order);
      return { rows, rowCount: rows.length };
    }

    if (/^\s*SELECT[\s\S]*FROM hyg_treatment_item\s+WHERE item_id = \$1/i.test(text)) {
      const [itemId, visitId, office] = params;
      const rows = this.hyg_treatment_item.filter(
        (r) => r.item_id === itemId && r.visit_id === visitId && r.office === office
      );
      return { rows, rowCount: rows.length };
    }

    if (/INSERT INTO hyg_treatment_item/i.test(text)) {
      const [
        visitId, office, teeth, wholeMouth, code, category, priority, status,
        surfaces, dx, dxNote, motivation, motivationNote, crownType, prosthesis,
        scheduleNext, note, photos, tags, actor,
      ] = params;
      this.checkOffice(office);
      // The composite FK: a child cannot claim an office its parent does not have.
      const parent = this.hyg_visit.find((r) => r.visit_id === visitId && r.office === office);
      if (!parent) {
        throw new Error('hyg_treatment_item_visit_fk violated: no such (visit_id, office)');
      }
      if (!FakeHygDb.CATEGORIES.includes(category)) {
        throw new Error(`hyg_treatment_item_category_check violated: '${category}'`);
      }
      if (!FakeHygDb.PRIORITIES.includes(priority)) {
        throw new Error(`hyg_treatment_item_priority_check violated: '${priority}'`);
      }
      if (!FakeHygDb.STATUSES.includes(status)) {
        throw new Error(`hyg_treatment_item_status_check violated: '${status}'`);
      }
      const teethValue = FakeHygDb.json(teeth);
      if (wholeMouth ? teethValue.length !== 0 : teethValue.length < 1) {
        throw new Error('hyg_treatment_item_teeth_check violated');
      }
      const siblings = this.hyg_treatment_item.filter(
        (r) => r.visit_id === visitId && r.office === office
      );
      const row = {
        item_id: this.nextId('item'),
        visit_id: visitId,
        office,
        teeth: teethValue,
        whole_mouth: wholeMouth === true,
        code,
        category,
        priority,
        status,
        surfaces: FakeHygDb.json(surfaces),
        dx: FakeHygDb.json(dx),
        dx_note: dxNote,
        motivation: FakeHygDb.json(motivation),
        motivation_note: motivationNote,
        crown_type: crownType,
        prosthesis: prosthesis === null ? null : FakeHygDb.json(prosthesis),
        schedule_next: scheduleNext === true,
        note,
        photos: FakeHygDb.json(photos),
        tags: FakeHygDb.json(tags),
        item_order: siblings.reduce((max, r) => Math.max(max, r.item_order), 0) + 1,
        created_by: actor,
        created_at: new Date(),
        updated_by: actor,
        updated_at: new Date(),
      };
      this.hyg_treatment_item.push(row);
      return { rows: [row], rowCount: 1 };
    }

    if (/UPDATE hyg_treatment_item/i.test(text)) {
      const [
        itemId, visitId, office, teeth, wholeMouth, code, category, priority, status,
        surfaces, dx, dxNote, motivation, motivationNote, crownType, prosthesis,
        scheduleNext, note, photos, tags, actor,
      ] = params;
      const row = this.hyg_treatment_item.find(
        (r) => r.item_id === itemId && r.visit_id === visitId && r.office === office
      );
      if (!row) return { rows: [], rowCount: 0 };
      if (!FakeHygDb.CATEGORIES.includes(category)) {
        throw new Error(`hyg_treatment_item_category_check violated: '${category}'`);
      }
      if (!FakeHygDb.PRIORITIES.includes(priority)) {
        throw new Error(`hyg_treatment_item_priority_check violated: '${priority}'`);
      }
      Object.assign(row, {
        teeth: FakeHygDb.json(teeth),
        whole_mouth: wholeMouth === true,
        code,
        category,
        priority,
        status,
        surfaces: FakeHygDb.json(surfaces),
        dx: FakeHygDb.json(dx),
        dx_note: dxNote,
        motivation: FakeHygDb.json(motivation),
        motivation_note: motivationNote,
        crown_type: crownType,
        prosthesis: prosthesis === null ? null : FakeHygDb.json(prosthesis),
        schedule_next: scheduleNext === true,
        note,
        photos: FakeHygDb.json(photos),
        tags: FakeHygDb.json(tags),
        updated_by: actor,
        updated_at: new Date(),
      });
      return { rows: [row], rowCount: 1 };
    }

    if (/DELETE FROM hyg_treatment_item/i.test(text)) {
      const [itemId, visitId, office] = params;
      const before = this.hyg_treatment_item.length;
      this.hyg_treatment_item = this.hyg_treatment_item.filter(
        (r) => !(r.item_id === itemId && r.visit_id === visitId && r.office === office)
      );
      return { rows: [], rowCount: before - this.hyg_treatment_item.length };
    }

    // ── hyg_staged_write ────────────────────────────────────────────────────
    if (/^\s*SELECT[\s\S]*FROM hyg_staged_write\s+WHERE visit_id = \$1 AND office = \$2 AND kind = \$3/i.test(text)) {
      const [visitId, office, kind] = params;
      const rows = this.hyg_staged_write.filter(
        (r) => r.visit_id === visitId && r.office === office && r.kind === kind
      );
      return { rows, rowCount: rows.length };
    }

    if (/UPDATE hyg_staged_write\s+SET state = 'Sending'/i.test(text)) {
      const [visitId, office, kind] = params;
      const row = this.hyg_staged_write.find(
        (r) =>
          r.visit_id === visitId && r.office === office && r.kind === kind && r.state === 'Staged'
      );
      if (!row) return { rows: [], rowCount: 0 };
      row.state = 'Sending';
      row.error_message = null;
      row.updated_at = new Date();
      return { rows: [], rowCount: 1 };
    }

    if (/UPDATE hyg_staged_write\s+SET state = 'Written'/i.test(text)) {
      const [visitId, office, kind, actor, writtenRef] = params;
      const row = this.hyg_staged_write.find(
        (r) => r.visit_id === visitId && r.office === office && r.kind === kind
      );
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, {
        state: 'Written',
        sent_by: actor,
        sent_at: new Date(),
        written_ref: writtenRef,
        error_message: null,
        updated_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }

    if (/UPDATE hyg_staged_write\s+SET state = 'Failed'/i.test(text)) {
      const [visitId, office, kind, error] = params;
      const row = this.hyg_staged_write.find(
        (r) => r.visit_id === visitId && r.office === office && r.kind === kind
      );
      if (!row) return { rows: [], rowCount: 0 };
      // The schema refuses a Failed row with no reason; so does this.
      if (!error) throw new Error('hyg_staged_write_failed_reason_check violated');
      Object.assign(row, {
        state: 'Failed',
        error_message: error,
        written_ref: null,
        updated_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }

    if (/UPDATE hyg_staged_write\s+SET state = 'Staged'/i.test(text)) {
      const [visitId, office, kind, actor] = params;
      const row = this.hyg_staged_write.find(
        (r) =>
          r.visit_id === visitId && r.office === office && r.kind === kind && r.state === 'Failed'
      );
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, {
        state: 'Staged',
        error_message: null,
        staged_by: actor,
        staged_at: new Date(),
        updated_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }

    // existingTxStale.staleKinds: the carriers' stored digests only.
    if (/^\s*SELECT kind, state, payload->>'existingTxDigest' AS existing_tx_digest,\s+payload->>'medicalHistoryDigest' AS medical_history_digest,\s+payload->>'additionalNotesDigest' AS additional_notes_digest,\s+payload->>'noteTemplateRef' AS note_template_ref,\s+payload->>'slipAnswersDigest' AS slip_answers_digest,\s+payload->>'treatmentItemsDigest' AS treatment_items_digest\s+FROM hyg_staged_write\s+WHERE visit_id = \$1 AND office = \$2 AND kind = ANY\(\$3::text\[\]\) AND state = ANY\(\$4::text\[\]\)/i.test(text)) {
      const [visitId, office, kinds, states] = params;
      const rows = this.hyg_staged_write
        .filter((r) => r.visit_id === visitId && r.office === office && kinds.includes(r.kind) && states.includes(r.state))
        .map((r) => {
          const payload = FakeHygDb.json(r.payload) || {};
          const digest = payload.existingTxDigest;
          const medical = payload.medicalHistoryDigest;
          const additional = payload.additionalNotesDigest;
          const tplRef = payload.noteTemplateRef;
          const slipAnswers = payload.slipAnswersDigest;
          const treatmentItems = payload.treatmentItemsDigest;
          return {
            kind: r.kind,
            state: r.state,
            existing_tx_digest: typeof digest === 'string' ? digest : null,
            medical_history_digest: typeof medical === 'string' ? medical : null,
            additional_notes_digest: typeof additional === 'string' ? additional : null,
            note_template_ref: typeof tplRef === 'string' ? tplRef : null,
            slip_answers_digest: typeof slipAnswers === 'string' ? slipAnswers : null,
            treatment_items_digest: typeof treatmentItems === 'string' ? treatmentItems : null,
          };
        });
      return { rows, rowCount: rows.length };
    }
    if (/^\s*SELECT state FROM hyg_staged_write/i.test(text)) {
      const [visitId, office, kind] = params;
      const rows = this.hyg_staged_write
        .filter((r) => r.visit_id === visitId && r.office === office && r.kind === kind)
        .map((r) => ({ state: r.state }));
      return { rows, rowCount: rows.length };
    }

    if (/^\s*SELECT[\s\S]*FROM hyg_staged_write\s+WHERE visit_id = \$1 AND office = \$2/i.test(text)) {
      const [visitId, office] = params;
      const rows = this.hyg_staged_write.filter(
        (r) => r.visit_id === visitId && r.office === office
      );
      return { rows, rowCount: rows.length };
    }

    // ── the perio chart's own three statements (H4 slice 10) ────────────────
    // Matched BEFORE the general INSERT below, which would otherwise read this
    // statement's parameters by the wrong positions.
    // The perio chart's own INSERT. Its resting state is a PARAMETER since item
    // 13 — `Draft` for a first chart, `Amending` for a correction — so this
    // matches on the parameter positions rather than on a literal state.
    if (/INSERT INTO hyg_staged_write[\s\S]*VALUES \(\$1, \$2, \$3, \$7/i.test(text)) {
      const [visitId, office, kind, title, summary, payload, resting] = params;
      this.checkOffice(office);
      if (!FakeHygDb.STATES.includes(resting)) {
        throw new Error(`hyg_staged_write_state_check violated: '${resting}'`);
      }
      if (!FakeHygDb.KINDS.includes(kind)) {
        throw new Error(`hyg_staged_write_kind_check violated: '${kind}'`);
      }
      const parent = this.hyg_visit.find((r) => r.visit_id === visitId && r.office === office);
      if (!parent) {
        throw new Error('hyg_staged_write_visit_fk violated: no such (visit_id, office)');
      }
      const fields = {
        state: resting,
        title,
        summary,
        preview: [],
        payload: FakeHygDb.json(payload),
        error_message: null,
        staged_by: null,
        staged_at: null,
        updated_at: new Date(),
      };
      const existing = this.hyg_staged_write.find((r) => r.visit_id === visitId && r.kind === kind);
      if (existing) {
        // ON CONFLICT … DO UPDATE … WHERE state IN (…): a row a send has claimed
        // is left alone and no row comes back. A correction moves between
        // `Amending` and `Staged`, a first chart between `Draft` and `Staged`.
        const mutableHere = resting === 'Amending' ? ['Amending', 'Staged'] : ['Draft', 'Staged'];
        if (!mutableHere.includes(existing.state)) return { rows: [], rowCount: 0 };
        Object.assign(existing, fields);
        return { rows: [existing], rowCount: 1 };
      }
      const row = {
        staged_write_id: this.nextId('staged'),
        visit_id: visitId,
        office,
        kind,
        sent_by: null,
        sent_at: null,
        written_ref: null,
        created_at: new Date(),
        ...fields,
      };
      this.hyg_staged_write.push(row);
      return { rows: [row], rowCount: 1 };
    }

    if (/UPDATE hyg_staged_write SET payload/i.test(text)) {
      const [visitId, office, kind, payload] = params;
      const row = this.hyg_staged_write.find(
        (r) =>
          r.visit_id === visitId &&
          r.office === office &&
          r.kind === kind &&
          ['Draft', 'Staged', 'Amending'].includes(r.state)
      );
      if (!row) return { rows: [], rowCount: 0 };
      row.payload = FakeHygDb.json(payload);
      row.updated_at = new Date();
      return { rows: [row], rowCount: 1 };
    }

    // Un-staging a perio chart. Its target state is a PARAMETER since item 13:
    // a correction goes back to `Amending`, a first chart to `Draft`.
    if (/UPDATE hyg_staged_write\s+SET state = \$4, preview = '\[\]'::jsonb/i.test(text)) {
      const [visitId, office, kind, resting] = params;
      const row = this.hyg_staged_write.find(
        (r) =>
          r.visit_id === visitId && r.office === office && r.kind === kind && r.state === 'Staged'
      );
      if (!row) return { rows: [], rowCount: 0 };
      Object.assign(row, {
        state: resting,
        preview: [],
        staged_by: null,
        staged_at: null,
        updated_at: new Date(),
      });
      return { rows: [], rowCount: 1 };
    }

    if (/INSERT INTO hyg_staged_write/i.test(text)) {
      const [visitId, office, kind, title, summary, preview, payload, actor] = params;
      this.checkOffice(office);
      if (!FakeHygDb.KINDS.includes(kind)) {
        throw new Error(`hyg_staged_write_kind_check violated: '${kind}'`);
      }
      const parent = this.hyg_visit.find((r) => r.visit_id === visitId && r.office === office);
      if (!parent) {
        throw new Error('hyg_staged_write_visit_fk violated: no such (visit_id, office)');
      }
      const existing = this.hyg_staged_write.find(
        (r) => r.visit_id === visitId && r.kind === kind
      );
      const fields = {
        state: 'Staged',
        title,
        summary,
        preview: FakeHygDb.json(preview),
        payload: FakeHygDb.json(payload),
        error_message: null,
        staged_by: actor,
        staged_at: new Date(),
        updated_at: new Date(),
      };
      if (existing) {
        Object.assign(existing, fields);
        return { rows: [existing], rowCount: 1 };
      }
      const row = {
        staged_write_id: this.nextId('staged'),
        visit_id: visitId,
        office,
        kind,
        sent_by: null,
        sent_at: null,
        written_ref: null,
        created_at: new Date(),
        ...fields,
      };
      this.hyg_staged_write.push(row);
      return { rows: [row], rowCount: 1 };
    }

    if (/DELETE FROM hyg_staged_write/i.test(text)) {
      const [visitId, office, kind] = params;
      const before = this.hyg_staged_write.length;
      this.hyg_staged_write = this.hyg_staged_write.filter(
        (r) => !(r.visit_id === visitId && r.office === office && r.kind === kind)
      );
      return { rows: [], rowCount: before - this.hyg_staged_write.length };
    }

    throw new Error('[hygTestUtils] unexpected SQL under /api/hyg: ' + text.trim().slice(0, 160));
  }
}

/**
 * A scripted Open Dental client bound to one office.
 *
 * `routes` maps an OD path (or a `path?Offset=N` key, for paging tests) to
 * either a response array or a `{ ok, status, data, error }` envelope. An
 * unscripted path answers 404 the way a real capability miss would, rather
 * than throwing — the routes are supposed to survive one.
 */
// The READ surface, from the writer that owns it. Spelled out here, its path would
// contain the GroupNote WRITE endpoint's name, which hygNoOdWrites.test.js forbids
// outside the allow-listed writer.
const { GROUP_NOTES_PATH } = require('../../services/hyg/odWriter');
const GROUP_NOTES_NONE = require('../../../new-dashboard/tests/fixtures/od-groupnotes-none-staging.json');

/**
 * Open Dental's answer for a patient with no group notes, for `patNum` — the
 * captured one (tests/fixtures/od-groupnotes-none-staging.json), with only the
 * PatNum in the sentence changed to the one asked about. Same shape apiGetRaw
 * returns for any refusal: `data` is the body, `error` is its text.
 *
 * @param {unknown} patNum
 */
function noGroupNotesAnswer(patNum) {
  const body = GROUP_NOTES_NONE.response.body.replace(
    /PatNum \d+\./,
    'PatNum ' + String(patNum) + '.'
  );
  return { ok: false, status: GROUP_NOTES_NONE.response.status, data: body, error: body };
}

class FakeOd {
  /**
   * @param {Record<string, unknown>} routes GET path → response
   * @param {{ writes?: Record<string, unknown> }} [opts] when `writes` is given,
   *   apiWriteRaw answers from it (keyed by OD path) instead of throwing. A path
   *   that is not in the map still throws, so a test opts into exactly the
   *   writes it means to allow.
   */
  constructor(routes = {}, { writes = null } = {}) {
    this.routes = routes;
    this.writeRoutes = writes;
    /** Every GET made, in order: `{ path, params, opts }`. */
    this.calls = [];
    /** Write verbs reached. Empty unless a test scripted one — see the note. */
    this.writes = [];
  }

  async apiGetRaw(path, params = {}, opts = {}) {
    this.calls.push({ path, params, opts });
    const offset = params && params.Offset;
    const keyed = offset !== undefined ? path + '?Offset=' + offset : path;
    const scripted = Object.prototype.hasOwnProperty.call(this.routes, keyed)
      ? this.routes[keyed]
      : Object.prototype.hasOwnProperty.call(this.routes, path)
        ? this.routes[path]
        : undefined;

    if (scripted === undefined) {
      return { ok: false, status: 404, data: null, error: "'" + path + "' is not scripted" };
    }
    // ABSENCE, THE WAY OPEN DENTAL SAYS IT (item 21). A patient with no group
    // notes is not `[]` on this surface: it is the 404 sentence captured from
    // staging. A fake that answered `[]` here modelled only presence, and that is
    // how every first-note send passed in this suite while failing on staging.
    if (path === GROUP_NOTES_PATH && Array.isArray(scripted) && scripted.length === 0) {
      return noGroupNotesAnswer(params && params.PatNum);
    }
    if (scripted && typeof scripted === 'object' && !Array.isArray(scripted) && 'ok' in scripted) {
      return scripted;
    }
    return { ok: true, status: 200, data: scripted };
  }

  // Every write verb the transport defines, plus the raw axios ones the older
  // code paths use. Reaching any of them from /api/hyg is the failure.
  async apiWriteRaw(method, path, body = {}, opts = {}) {
    this.writes.push(['apiWriteRaw', method, path, body, opts]);
    if (!this.writeRoutes || !Object.prototype.hasOwnProperty.call(this.writeRoutes, path)) {
      throw new Error(
        '[hygTestUtils] /api/hyg reached an UNSCRIPTED Open Dental WRITE verb: ' +
          method + ' ' + path
      );
    }
    const scripted = this.writeRoutes[path];
    const value = typeof scripted === 'function' ? scripted(body, this) : scripted;
    if (value && typeof value === 'object' && 'ok' in value) return value;
    return { ok: true, status: 200, data: value };
  }
  /**
   * The transport's one DELETE (item 12). Answers from `deleteRoutes` (keyed by
   * path, value or function) when a test scripted it; otherwise it throws like
   * every other write verb here.
   */
  async apiDeleteRaw(path, opts = {}) {
    this.writes.push(['apiDeleteRaw', 'DELETE', path, null, opts]);
    const routes = this.deleteRoutes;
    if (!routes || !Object.prototype.hasOwnProperty.call(routes, path)) {
      throw new Error('[hygTestUtils] /api/hyg reached an UNSCRIPTED Open Dental DELETE: ' + path);
    }
    const scripted = routes[path];
    const value = typeof scripted === 'function' ? scripted(this) : scripted;
    if (value && typeof value === 'object' && 'ok' in value) return value;
    return { ok: true, status: 200, data: value ?? null };
  }
  async post(...args) {
    this.writes.push(['post', ...args]);
    throw new Error('[hygTestUtils] /api/hyg reached an Open Dental WRITE verb: post');
  }
  async put(...args) {
    this.writes.push(['put', ...args]);
    throw new Error('[hygTestUtils] /api/hyg reached an Open Dental WRITE verb: put');
  }
  async patch(...args) {
    this.writes.push(['patch', ...args]);
    throw new Error('[hygTestUtils] /api/hyg reached an Open Dental WRITE verb: patch');
  }
  async delete(...args) {
    this.writes.push(['delete', ...args]);
    throw new Error('[hygTestUtils] /api/hyg reached an Open Dental WRITE verb: delete');
  }
}

/**
 * Boot the real /api/hyg stack over an ephemeral HTTP server.
 *
 * @param {{
 *   modules?: string[],
 *   user?: { email: string, name?: string, tenantId?: string } | null,
 *   role?: string,
 *   superAdmin?: boolean,
 *   db?: FakeAuditDb,
 *   od?: FakeOd,
 *   hygOffices?: string[],
 *   odUnavailableFor?: string[]
 * }} [opts]
 *   `hygOffices` names the offices whose `hygOdEnabled` switch is ON for this
 *   boot — DEFAULT roland only, because the shipped default is off everywhere
 *   and a test that never turns one on could not reach a handler.
 *   `odUnavailableFor` names offices whose getOdOffice should throw as an
 *   unkeyed office would, so the honest-refusal path is exercised for real.
 */
async function bootHygApp({
  modules = ['hyg'],
  user = { email: 'hygienist@carein.ai', name: 'Hyg User', tenantId: 'x' },
  role = 'hygiene',
  // TE-1: 'disabled' makes tenantContext resolve the caller to no role.
  status = 'active',
  superAdmin = false,
  db = new FakeHygDb(),
  od = new FakeOd(),
  hygOffices = ['roland'],
  odUnavailableFor = [],
  tcSubmit = null,
  checkoutSubmit = null,
  // Slice 2a: a SEPARATE fake client per office, keyed by office, for tests
  // where the same OD identifier must mean different things in each database.
  // An office not named here gets `od`.
  odByOffice = null,
} = {}) {
  const originals = {
    registry: Object.fromEntries(REGISTRY_KEYS.map((k) => [k, registry[k]])),
    withTenantDb: tenantDb.withTenantDb,
    getOdOffice: odOffices.getOdOffice,
    hygFlags: Object.fromEntries(
      Object.entries(odOffices.OFFICE_OD_SETTINGS).map(([k, v]) => [k, v.hygOdEnabled])
    ),
    token: process.env.DASHBOARD_API_TOKEN,
    keys: {
      OPENDENTAL_CUSTOMER_KEY: process.env.OPENDENTAL_CUSTOMER_KEY,
      OPENDENTAL_CUSTOMER_KEY_VALLEY: process.env.OPENDENTAL_CUSTOMER_KEY_VALLEY,
    },
  };

  /*
   * Placeholder customer keys, so `hygOdBlockReason` runs FOR REAL rather than
   * being stubbed out.
   *
   * That function asks odBlockReason first, which checks for a per-office
   * customer key in process.env — and a test box has none, so every office
   * would answer OFFICE_OD_KEY_MISSING and the hygiene switch would never be
   * reached. Setting them here means the readiness chain under test is the one
   * production runs. The VALUES are never used: getOdOffice is stubbed below,
   * so no client is ever built from them.
   *
   * `odUnavailableFor` still produces a genuine OFFICE_OD_KEY_MISSING, from the
   * stub, which is how the unkeyed-office refusal stays testable.
   */
  /*
   * The patient cache is PROCESS-WIDE and survives between boots — which is the
   * whole point of it in the app, and which would silently invalidate every
   * "how many Open Dental calls did this make" assertion in this suite: the
   * second test to load 2026-09-08 for roland would find the first test's
   * patients already there. Cleared per boot so each test measures a cold read,
   * which is what the first load of a day actually is.
   */
  odPatientCache.resetOdPatientCache();
  odConfigCache.resetOdConfigCache();
  existingTreatment.resetExistingTreatmentCache();

  process.env.OPENDENTAL_CUSTOMER_KEY = 'test-customer-key-roland';
  process.env.OPENDENTAL_CUSTOMER_KEY_VALLEY = 'test-customer-key-valley';
  odOffices.resetOdOfficeCache();

  // The per-office hygiene switch, flipped on the REAL settings object so
  // hygOdBlockReason is exercised rather than stubbed. The entries are mutable
  // for exactly this reason (config/odOffices.js says so at the map).
  for (const [key, settings] of Object.entries(odOffices.OFFICE_OD_SETTINGS)) {
    settings.hygOdEnabled = hygOffices.includes(key);
  }

  // The office's OWN client, faked. `assertOfficeMatch` is left REAL, so a
  // route that resolved the wrong office's handle is still refused here.
  odOffices.getOdOffice = (key) => {
    if (odUnavailableFor.includes(key)) {
      throw new odOffices.OdOfficeError(
        'office ' + key + ' has no customer key',
        'OFFICE_OD_KEY_MISSING',
        'Open Dental credentials are not configured for this office',
        key
      );
    }
    return Object.freeze({
      officeKey: key,
      officeName: key === 'valley' ? 'Riley Family Dental' : 'Roland Family Dental',
      commTypeDefNum: key === 'valley' ? 451 : 486,
      client: odByOffice && odByOffice[key] ? odByOffice[key] : od,
    });
  };

  registry.getUserByEmail = async () => ({
    user_id: 'U1',
    tenant_id: 'T1',
    email: user && user.email,
    role,
    status,
  });
  // MT-2b: the per-office readers SERVE office_setting. Derive it from this
  // suite's getPlatformSetting stub, exactly as the dual-write would store it
  // (platform/officeSettingsTestUtils.js), and start every boot from a cold
  // shared cache. Changes no stubbed value and no assertion.
  const restoreOfficeSettingsMirror = mirrorPlatformStubIntoOfficeSettings(registry);
  officeSettings.resetCacheForTests();
  registry.getTenantById = async () => ({
    tenant_id: 'T1',
    slug: 'carein',
    display_name: 'CareIN',
    status: 'active',
  });
  registry.getTenantClinics = async () => [];
  registry.getEnabledModules = async () => modules;
  registry.getPlatformAdminByEmail = async () =>
    superAdmin ? { email: (user && user.email) || '', status: 'active', created_at: new Date() } : null;
  registry.touchUserLogin = async () => {};
  // Process-wide identity cache: a stale entry would answer this app's lookups
  // with the previous test's role.
  userContext.clearCache();
  tenantDb.withTenantDb = async (_req, fn) => fn(db);

  // The auth gate runs unauthenticated in dev when no token is configured, so
  // the anonymous-401 case only exists with one set.
  process.env.DASHBOARD_API_TOKEN = 'test-token';

  const app = express();
  /*
   * The TC handoff's transport, injectable.
   *
   * In the app it is a LOOPBACK HTTP call to this same process, forwarding the
   * caller's own credential so TC applies its own guards. A test cannot make
   * that call — there is no TC mount on this harness's app — so the send route
   * reads the submitter off `app`, and a test that wants to exercise the
   * handoff supplies one. Unset means the real client, which is what production
   * gets: nothing here can turn the loopback into a service credential.
   */
  if (tcSubmit) app.set('hygTcSubmit', tcSubmit);
  // Item 49: the checkout handoff's transport, injectable the same way.
  if (checkoutSubmit) app.set('hygCheckoutSubmit', checkoutSubmit);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', requireDashboardAuth());
  if (user) {
    // Stands in for a verified SSO session cookie, downstream of the gate.
    app.use('/api', (req, _res, next) => {
      req.user = user;
      req.authMethod = 'session';
      next();
    });
  }
  app.use('/api', tenantContext());
  // Mirrors server.js EXACTLY. No exemption list there, none here.
  app.use(
    '/api/hyg',
    requireModule('hyg'),
    requireReadWrite('hyg.read', 'hyg.write'),
    require('./index')
  );
  // The Practice staff page, mounted as server.js mounts it: the Users page's
  // admin.all gate, no module guard.
  app.use('/api/platform/hyg-staff', requirePermission('admin.all'), require('../hygStaff'));

  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({
        baseUrl: 'http://127.0.0.1:' + port,
        db,
        od,
        // So a test can move the addendum window's clock: app.set('hygClock', fn).
        app,
        close: () =>
          new Promise((r) => {
            for (const k of REGISTRY_KEYS) registry[k] = originals.registry[k];
            tenantDb.withTenantDb = originals.withTenantDb;
            restoreOfficeSettingsMirror();
            officeSettings.resetCacheForTests();
            odOffices.getOdOffice = originals.getOdOffice;
            for (const [key, value] of Object.entries(originals.hygFlags)) {
              odOffices.OFFICE_OD_SETTINGS[key].hygOdEnabled = value;
            }
            if (originals.token === undefined) delete process.env.DASHBOARD_API_TOKEN;
            else process.env.DASHBOARD_API_TOKEN = originals.token;
            for (const [k, v] of Object.entries(originals.keys)) {
              if (v === undefined) delete process.env[k];
              else process.env[k] = v;
            }
            // The per-office client cache is process-wide and keyed by office.
            // Leaving a handle built under this boot's placeholder keys would
            // hand it to the next suite.
            odOffices.resetOdOfficeCache();
            server.close(r);
          }),
      });
    });
  });
}

/**
 * JSON fetch helper. Sends the shared bearer by default so requests get past
 * the auth gate; pass `{ anon: true }` to omit it.
 */
async function api(baseUrl, method, path, { anon = false, body } = {}) {
  const headers = anon ? {} : { Authorization: 'Bearer test-token' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, body: json };
}

/**
 * A synthetic Open Dental appointment row.
 *
 * NO REAL PATIENT DATA ANYWHERE. Every PatNum here is either a designated
 * staging fixture (roland 12827 / 12828, valley 7115) or an obviously
 * synthetic number far outside them.
 */
function apptRow(over = {}) {
  return {
    AptNum: 900001,
    PatNum: 12827,
    AptStatus: 'Scheduled',
    // Twelve characters = 60 minutes. See odDay.minutesFromPattern.
    Pattern: '//XXXXXXXX//',
    Op: 2,
    ProvNum: 1,
    ProvHyg: 7,
    IsHygiene: true,
    AptDateTime: '2026-09-08 08:00:00',
    AppointmentTypeNum: 3,
    ProcDescript: 'Prophy',
    Confirmed: 244,
    confirmed: 'Confirmed',
    IsNewPatient: false,
    ...over,
  };
}

/** A synthetic Open Dental patient record. */
function patientRow(over = {}) {
  return {
    PatNum: 12827,
    LName: 'Test 2',
    FName: 'Stedi',
    Preferred: '',
    Birthdate: '1990-01-01',
    Premed: false,
    MedUrgNote: '',
    ...over,
  };
}

/** A synthetic Open Dental operatory row. */
function operatoryRow(over = {}) {
  return {
    OperatoryNum: 2,
    OpName: 'Hygiene 1',
    Abbrev: 'HY1',
    ItemOrder: 1,
    IsHidden: 'false',
    IsHygiene: 'true',
    ...over,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// A fake Open Dental that charts perio the way the real one MEASURABLY does
// ─────────────────────────────────────────────────────────────────────────────

/** Open Dental's body keys for the six surfaces. */
const PERIO_VALUE_KEY = Object.freeze({
  MB: 'MBvalue', B: 'Bvalue', DB: 'DBvalue', ML: 'MLvalue', L: 'Lvalue', DL: 'DLvalue',
});
const PERIO_ARCH_FIELDS = ['UpperFacial', 'UpperLingual', 'LowerLingual', 'LowerFacial'];
const PERIO_FLAG_BIT = { b: 1, s: 2, p: 4, c: 8 };

/**
 * A fake Open Dental that keeps what is written to it and parses arch strings
 * THE WAY THE PROBE FOUND THE REAL ONE DOES.
 *
 * It reads the staging run's own read-back
 * (`new-dashboard/tests/fixtures/perio-arch-probe-staging.json`) rather than the
 * code under test, so a send that encoded a string with a wrong table lands
 * readings on the wrong teeth HERE and the read-back catches it. Its rules are
 * the findings: every digit takes the next site, a flag letter rides the digit
 * before it, anything else is ignored, a body whose string does not start with a
 * digit is refused and creates nothing, one row per (tooth, SequenceType).
 *
 * Lives in the harness because two suites drive it — the send (item 12) and the
 * amendment (item 13) — and a second copy of a fake this load-bearing is how the
 * two suites quietly stop testing the same Open Dental.
 *
 * @param {{ date?: string, patNum?: number, provHyg?: number, provNum?: number,
 *           onExam?: Function, onMeasure?: Function, corrupt?: Function,
 *           afterMeasure?: Function }} [opts]
 *   A hook returning an envelope REPLACES the answer; `landed: true` on it still
 *   stores the write — a write that landed and did not answer.
 */
/**
 * One Open Dental `toothinitial` row, field for field as the probe printed them
 * (2026-10-01, staging rev --0000206, roland; capture in
 * new-dashboard/tests/fixtures/od-toothinitials-measured.json).
 *
 * ⚠️ `ToothNum` IS A STRING here because it is a string there. A fake that
 * answered a number would let `===` pass in tests and fail on staging — which is
 * the exact class of mistake item 18 refused to ship on a guess.
 */
function toothInitialRow({ num = 1, patNum = 12827, toothNum = '1', initialType = 'Missing' } = {}) {
  return {
    ToothInitialNum: num,
    PatNum: patNum,
    ToothNum: String(toothNum),
    InitialType: initialType,
    Movement: 0,
    DrawingSegment: '',
    ColorDraw: '',
    SecDateTEntry: '2026-04-02 09:14:11',
    SecDateTEdit: '2026-04-02 09:14:11',
    DrawText: '',
  };
}

function perioOd({
  date = '2026-09-08',
  patNum = 12827,
  provHyg = 7,
  provNum = 1,
  onExam = null,
  onMeasure = null,
  corrupt = null,
  afterMeasure = null,
  onDelete = null,
  /*
   * ITEM 27: what `GET /toothinitials?PatNum=` answers. The DEFAULT is the
   * measured ABSENCE — HTTP 200 with `[]`, which is what Open Dental really
   * answers for a patient with no tooth initials, and NOT GroupNotes'
   * 404-with-a-sentence. So every perio test spends the item-27 request and
   * pre-skips nothing, which is the ordinary case. A test that wants missing
   * teeth passes rows built by `toothInitialRow`; a test that wants a FAILED
   * read assigns an envelope to `od.client.routes['/toothinitials']`.
   */
  toothInitials = [],
} = {}) {
  const probe = require('../../../new-dashboard/tests/fixtures/perio-arch-probe-staging.json');
  const client = new FakeOd({
    '/appointments': [
      apptRow({ AptNum: 900001, PatNum: patNum, AptDateTime: date + ' 08:00:00', ProvHyg: provHyg, ProvNum: provNum }),
    ],
    '/operatories': [operatoryRow()],
    '/appointmenttypes': [{ AppointmentTypeNum: 3, AppointmentTypeName: 'Perio Maint' }],
    '/providers': [{ ProvNum: 7, Abbr: 'HYG1' }],
    ['/patients/' + patNum]: patientRow(),
    '/toothinitials': toothInitials,
  });
  /**
   * `order` is every WRITE this fake accepted, in the order it accepted them.
   * Item 13's whole safety property is an ordering — the new exam is posted and
   * read back BEFORE the old one is deleted — and an ordering can only be
   * asserted against a single ordered log.
   */
  const state = {
    exams: [], measures: [], posts: [], deletes: [], order: [], nextExam: 7001, nextMeasure: 90001,
  };

  const publish = () => {
    client.routes['/perioexams'] = state.exams.slice();
    for (const key of Object.keys(client.routes)) {
      if (key.startsWith('/periomeasures')) delete client.routes[key];
    }
    client.routes['/periomeasures'] = state.measures.slice(0, 100);
    for (let offset = 100; offset <= state.measures.length; offset += 100) {
      client.routes['/periomeasures?Offset=' + offset] = state.measures.slice(offset, offset + 100);
    }
  };

  /** One row per (exam, tooth, SequenceType), -1 everywhere until something lands. */
  const rowFor = (examNum, tooth, type) => {
    let row = state.measures.find(
      (m) => m.PerioExamNum === examNum && m.IntTooth === tooth && m.SequenceType === type
    );
    if (!row) {
      row = {
        PerioMeasureNum: state.nextMeasure++, PerioExamNum: examNum, SequenceType: type, IntTooth: tooth,
        ToothValue: -1, MBvalue: -1, Bvalue: -1, DBvalue: -1, MLvalue: -1, Lvalue: -1, DLvalue: -1,
      };
      state.measures.push(row);
    }
    return row;
  };

  client.writeRoutes = {
    '/perioexams': (body) => {
      state.posts.push({ path: '/perioexams', body });
      const hooked = onExam ? onExam(body, state) : null;
      if (hooked && !hooked.landed) return hooked;
      // Finding 6: validation happens before creation.
      for (const f of PERIO_ARCH_FIELDS) {
        if (f in body && !/^[0-9]/.test(String(body[f]))) {
          return { ok: false, status: 400, data: null, error: `${f} must start with a number from 0-9.` };
        }
      }
      const exam = {
        PerioExamNum: state.nextExam++, PatNum: body.PatNum, ExamDate: body.ExamDate,
        ProvNum: body.ProvNum, Note: body.Note,
      };
      state.exams.push(exam);
      state.order.push('POST exam ' + exam.PerioExamNum);
      for (const f of PERIO_ARCH_FIELDS) {
        if (!(f in body)) continue;
        const table = probe.regions[f];
        let pos = -1;
        for (const ch of String(body[f])) {
          if (/[0-9]/.test(ch)) {
            pos += 1; // Findings 4 and 5: every digit takes the NEXT site.
            if (pos >= table.length) continue;
            rowFor(exam.PerioExamNum, table[pos].tooth, 'Probing')[PERIO_VALUE_KEY[table[pos].surface]] = Number(ch);
          } else if (PERIO_FLAG_BIT[ch] && pos >= 0 && pos < table.length) {
            // Finding 3: a flag rides the digit before it, and flags stack.
            const row = rowFor(exam.PerioExamNum, table[pos].tooth, 'BleedSupPlaqCalc');
            const key = PERIO_VALUE_KEY[table[pos].surface];
            row[key] = Math.max(0, row[key]) | PERIO_FLAG_BIT[ch];
          }
        }
      }
      if (corrupt) corrupt(state, exam);
      publish();
      return hooked || { ok: true, status: 201, data: exam };
    },
    '/periomeasures': (body) => {
      state.posts.push({ path: '/periomeasures', body });
      const hooked = onMeasure ? onMeasure(body, state) : null;
      if (hooked && !hooked.landed) return hooked;
      const row = { PerioMeasureNum: state.nextMeasure++, ...body };
      state.measures.push(row);
      state.order.push(`POST row #${row.IntTooth} ${row.SequenceType} in exam ${row.PerioExamNum}`);
      if (afterMeasure) afterMeasure(row);
      publish();
      return hooked || { ok: true, status: 201, data: row };
    },
  };
  client.deleteRoutes = {};
  for (let n = 7001; n <= 7010; n += 1) {
    client.deleteRoutes['/perioexams/' + n] = () => {
      const hooked = onDelete ? onDelete(n, state) : null;
      if (hooked) return hooked;
      state.deletes.push(n);
      state.order.push('DELETE exam ' + n);
      state.exams = state.exams.filter((e) => e.PerioExamNum !== n);
      state.measures = state.measures.filter((m) => m.PerioExamNum !== n);
      publish();
      return { ok: true, status: 200, data: null };
    };
  }
  publish();
  // `publish` is handed back so a test can stage what a HUMAN did in Open Dental
  // — delete an exam, edit one site — directly on `state` and then make the fake
  // answer with it. Item 14 is entirely about changes CareIN did not make.
  return { client, state, publish };
}

module.exports = {
  FakeAuditDb,
  FakeHygDb,
  FakeOd,
  bootHygApp,
  api,
  apptRow,
  patientRow,
  operatoryRow,
  perioOd,
  toothInitialRow,
  PERIO_VALUE_KEY,
};
