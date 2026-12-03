'use strict';

/**
 * The hygiene visit, in Postgres — every statement this module owns.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * OFFICE IS IN EVERY WHERE CLAUSE, NOT JUST EVERY ROW
 * ═════════════════════════════════════════════════════════════════════════════
 * The migration puts `office` on all three tables with a composite FK, so a
 * child whose office disagrees with its parent cannot be stored. This module is
 * the other half: every lookup here filters on office as well as on the id, so
 * a cross-office read is refused by the QUERY too, not merely by the schema.
 *
 * That is not belt-and-braces. PatNum numbering restarts in every Open Dental
 * database — 7115 is the valley test patient AND a different, real person in
 * roland — so an item fetched by a bare uuid and then rendered beside a PatNum
 * is exactly how the wrong person's teeth end up on somebody's screen. There is
 * no function in this file that takes an id without an office beside it, and
 * `hygVisitOffice.test.js` proves a valley request cannot reach a roland row.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE STATE MACHINE IS HERE, AND SLICE 2 CAN ONLY REACH TWO OF ITS STATES
 * ═════════════════════════════════════════════════════════════════════════════
 *     Draft → Staged → Sending → Written | Failed
 *
 * Slice 2 reaches `Staged` (composing a write) and removes a staged row
 * (un-staging). `Sending`, `Written` and `Failed` belong to slice 3's send and
 * are set by the SERVER around a real Open Dental call.
 *
 * No route in this module accepts a `state` from a request body — there is no
 * such field in any request schema in shared/hyg/contract.ts — so a client
 * cannot move a row to `Written` by construction rather than by validation.
 * `CLIENT_MUTABLE_STATES` below is the second statement of the same rule: once
 * a row has left Draft/Staged it is immutable to this slice, so a re-stage
 * cannot quietly reset a write that already went to a chart.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE SLIP IS VALIDATED BEFORE IT IS STORED, AND AGAIN AFTER IT IS READ
 * ═════════════════════════════════════════════════════════════════════════════
 * `slip` and the item arrays are jsonb. A jsonb column will accept anything,
 * including yesterday's shape, so this module parses every slip through
 * `HygSlipSchema` on the way IN (the route does it first; this is the backstop)
 * and repairs a row that predates a contract change on the way OUT rather than
 * handing a component a shape it cannot render. A stored row that no longer
 * parses is reported as an empty slip with the raw value dropped — never as a
 * half-object, because a half-object is what silently loses what somebody typed.
 */

const crypto = require('node:crypto');

const contract = require('../../hyg/contract.gen.cjs');

/**
 * The states a client's request may leave a staged write in.
 *
 * Note what is NOT here: Sending, Written, Failed. See the header.
 *
 * `Amending` (item 13) is perio's, and it is client-mutable for the same reason
 * `Draft` is: it holds readings nobody has sent yet. What makes it different
 * from `Draft` is that an exam for this visit IS in Open Dental — the readings
 * here are the correction being prepared for it, and the chart says so.
 */
const CLIENT_MUTABLE_STATES = Object.freeze(['Draft', 'Staged', 'Amending']);

/** The state an unsent perio chart rests in: a correction, or a first draft. */
function perioRestingState(amending) {
  return amending ? 'Amending' : 'Draft';
}

/** Columns of hyg_treatment_item, in one place, so the SELECTs cannot drift. */
const ITEM_COLUMNS = `
  item_id, visit_id, office, teeth, whole_mouth, code, category, priority, status,
  surfaces, dx, dx_note, motivation, motivation_note, crown_type, prosthesis,
  schedule_next, note, photos, tags, item_order, created_by, created_at, updated_at
`;

const STAGED_COLUMNS = `
  staged_write_id, visit_id, office, kind, state, title, summary, preview, payload,
  error_message, written_ref, staged_by, staged_at, sent_by, sent_at, created_at, updated_at
`;

const VISIT_COLUMNS = `
  visit_id, office, apt_num, pat_num, visit_date, slip,
  appointment_snapshot, ortho_tc_case_id, ortho_sent_at, ortho_sent_by, ortho_send_claimed_at,
  checkout_handoff_id, checkout_sent_at, checkout_sent_by, checkout_send_claimed_at, checkout_final_at,
  rx_needed, pharmacy,
  created_by, created_at, updated_by, updated_at
`;

/**
 * "Prescriptions needed" + "Pharmacy" (1794600000000) — IN-APP ONLY.
 *
 * Read from the row here and NEVER put on the contract's HygVisit (`toVisit`
 * does not name them): the visit object is what the staged-write composer and
 * the Send read, so leaving them off it is what keeps them out of every chart
 * payload by construction. They reach exactly two places — the prescriptions
 * routes and the checkout snapshot (getOrthoSendContext → buildCheckoutIntake).
 */
function readPrescriptions(row) {
  return {
    rxNeeded: typeof row?.rx_needed === 'string' ? row.rx_needed : '',
    pharmacy: typeof row?.pharmacy === 'string' ? row.pharmacy : '',
  };
}

/**
 * How long an ortho send's claim holds before another press may take it over
 * (item 33). Long enough to cover TC's 10s loopback timeout many times over;
 * short enough that a process that died mid-send does not lock the screening
 * for the rest of the visit.
 */
const ORTHO_CLAIM_STALE_SQL = "interval '2 minutes'";

/** An ISO string, or null. Postgres hands back Date objects. */
function iso(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** A `date` column as `YYYY-MM-DD`, never a UTC-shifted instant. */
function isoDate(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

/**
 * A stored slip, made safe to render.
 *
 * A row written before a contract change may no longer parse. Returning the raw
 * value would hand a component a shape it cannot render; returning a MERGED
 * half-object would silently lose fields while looking complete. So an
 * unparseable slip becomes an empty one and says so in the log — the honest
 * answer to "we cannot read what was stored".
 * @param {unknown} raw
 * @param {string} visitId
 */
function readSlip(raw, visitId) {
  const parsed = contract.HygSlipSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  console.warn(
    `[hygvisit] visit ${visitId} holds a slip this build cannot read; rendering an empty one`
  );
  return contract.emptySlip();
}

/** A jsonb array column → a plain array, whatever the driver handed back. */
function arr(value) {
  return Array.isArray(value) ? value : [];
}

/** One hyg_treatment_item row → the contract's TreatmentItem. */
function toItem(row) {
  return {
    id: row.item_id,
    teeth: row.whole_mouth ? 'mouth' : arr(row.teeth),
    code: row.code,
    category: row.category,
    surfaces: arr(row.surfaces),
    dx: arr(row.dx),
    dxNote: row.dx_note ?? undefined,
    priority: row.priority,
    motivation: arr(row.motivation),
    motivationNote: row.motivation_note ?? undefined,
    status: row.status,
    crownType: row.crown_type ?? undefined,
    prosthesis: row.prosthesis ?? undefined,
    scheduleNext: row.schedule_next === true,
    note: row.note ?? undefined,
    photos: arr(row.photos),
    tags: arr(row.tags),
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
  };
}

/**
 * The fingerprint of a preview.
 *
 * THE PREVIEW IS THE WRITE. A send names the fingerprint of the lines the
 * hygienist read; the server recomputes it from the stored row and refuses the
 * whole send on a mismatch. So this must be a pure function of the preview and
 * of nothing else — no timestamp, no id, nothing that changes when the words do
 * not, and nothing that stays the same when they do.
 *
 * Truncated to 32 hex characters: 128 bits, against an accident rather than an
 * adversary (a caller who wanted to send unread words could simply not read
 * them). Full length would be noise in a request body.
 *
 * @param {string[]} preview
 * @returns {string}
 */
function fingerprintPreview(preview) {
  const lines = Array.isArray(preview) ? preview : [];
  return crypto.createHash('sha256').update(JSON.stringify(lines), 'utf8').digest('hex').slice(0, 32);
}

/** One hyg_staged_write row → the contract's StagedWrite. */
function toStagedWrite(row) {
  const preview = arr(row.preview);
  return {
    id: row.staged_write_id,
    kind: row.kind,
    state: row.state,
    title: row.title,
    summary: row.summary,
    preview,
    previewFingerprint: fingerprintPreview(preview),
    errorMessage: row.error_message ?? null,
    writtenRef: row.written_ref ?? null,
    stagedBy: row.staged_by ?? null,
    stagedAt: iso(row.staged_at),
    sentBy: row.sent_by ?? null,
    sentAt: iso(row.sent_at),
    updatedAt: iso(row.updated_at),
  };
}

/** Columns of hyg_visit_addendum, in one place, so the SELECTs cannot drift. */
const ADDENDUM_COLUMNS = `
  addendum_id, visit_id, office, body, author, created_at, preview, state,
  error_message, written_ref, sent_by, sent_at, updated_at
`;

/** One hyg_visit_addendum row → the contract's HygAddendum. */
function toAddendum(row) {
  const preview = arr(row.preview);
  return {
    id: row.addendum_id,
    text: row.body,
    author: row.author,
    createdAt: iso(row.created_at),
    state: row.state,
    preview,
    previewFingerprint: fingerprintPreview(preview),
    writtenRef: row.written_ref ?? null,
    errorMessage: row.error_message ?? null,
    sentBy: row.sent_by ?? null,
    sentAt: iso(row.sent_at),
  };
}

/** The three rowsets → the contract's HygVisit. */
function toVisit(visitRow, itemRows, stagedRows, addendumRows = []) {
  return {
    visitId: visitRow.visit_id,
    office: visitRow.office,
    aptNum: Number(visitRow.apt_num),
    patNum: Number(visitRow.pat_num),
    visitDate: isoDate(visitRow.visit_date),
    slip: readSlip(visitRow.slip, visitRow.visit_id),
    items: itemRows.map(toItem),
    stagedWrites: stagedRows.map(toStagedWrite),
    // Item 33. Server-set after TC answered with a case; null until then.
    orthoSend:
      visitRow.ortho_tc_case_id !== null && visitRow.ortho_tc_case_id !== undefined
        ? {
            caseId: String(visitRow.ortho_tc_case_id),
            sentAt: iso(visitRow.ortho_sent_at),
            sentBy: visitRow.ortho_sent_by ?? '',
          }
        : null,
    // Item 49. Server-set after TC answered with a handoff; null until then.
    checkoutSend:
      visitRow.checkout_handoff_id !== null && visitRow.checkout_handoff_id !== undefined
        ? {
            handoffId: String(visitRow.checkout_handoff_id),
            sentAt: iso(visitRow.checkout_sent_at),
            sentBy: visitRow.checkout_sent_by ?? '',
            finalAt: iso(visitRow.checkout_final_at),
          }
        : null,
    // After-Send addenda, oldest first. `addendumWindow` is the ROUTE's to add:
    // it needs a clock, and this module holds rows.
    addenda: addendumRows.map(toAddendum),
    createdBy: visitRow.created_by,
    createdAt: iso(visitRow.created_at),
    updatedBy: visitRow.updated_by ?? null,
    updatedAt: iso(visitRow.updated_at),
  };
}

/**
 * The visit for one appointment, or null.
 *
 * NEVER creates. A GET that created a row would mean opening a card to look at
 * it left a visit behind for a patient nobody worked on, and "which visits
 * happened" would stop being answerable.
 *
 * @param {import('pg').Pool} pool
 * @param {{ office: string, aptNum: number }} args
 * @returns {Promise<Record<string, any>|null>}
 */
async function getVisit(pool, { office, aptNum }) {
  const found = await pool.query(
    `SELECT ${VISIT_COLUMNS} FROM hyg_visit WHERE office = $1 AND apt_num = $2`,
    [office, aptNum]
  );
  if (found.rowCount === 0) return null;
  const visitRow = found.rows[0];
  return hydrate(pool, visitRow);
}

/** Load a visit row's children and shape the whole thing. */
async function hydrate(pool, visitRow) {
  const [items, staged, addenda] = await Promise.all([
    pool.query(
      `SELECT ${ITEM_COLUMNS} FROM hyg_treatment_item
        WHERE visit_id = $1 AND office = $2
        ORDER BY item_order ASC, created_at ASC`,
      [visitRow.visit_id, visitRow.office]
    ),
    pool.query(
      `SELECT ${STAGED_COLUMNS} FROM hyg_staged_write
        WHERE visit_id = $1 AND office = $2
        ORDER BY created_at ASC`,
      [visitRow.visit_id, visitRow.office]
    ),
    pool.query(
      `SELECT ${ADDENDUM_COLUMNS} FROM hyg_visit_addendum
        WHERE visit_id = $1 AND office = $2
        ORDER BY created_at ASC, addendum_id ASC`,
      [visitRow.visit_id, visitRow.office]
    ),
  ]);
  return toVisit(visitRow, items.rows, staged.rows, addenda.rows);
}

// ─────────────────────────────────────────────────────────────────────────────
// The after-Send addendum (hyg-pa-details-addendum)
// ─────────────────────────────────────────────────────────────────────────────
//
// APPEND-ONLY. There is no update of body/author/preview and no delete here,
// and the migration makes both impossible for the app role anyway (no DELETE
// grant; a write-once trigger). The only statements that move a row are the
// three send transitions, each conditional on the state it leaves.

/**
 * Add one addendum, already composed. Born `Staged`: its preview is fixed now,
 * and it reaches the chart only through a human-pressed Send.
 *
 * @returns {Promise<Record<string, any>>} the contract's HygAddendum
 */
async function addAddendum(pool, { office, visitId, text, author, preview }) {
  const res = await pool.query(
    `INSERT INTO hyg_visit_addendum (visit_id, office, body, author, preview)
       VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING ${ADDENDUM_COLUMNS}`,
    [visitId, office, text, author, JSON.stringify(preview)]
  );
  return toAddendum(res.rows[0]);
}

/** One addendum on one visit in one office, or null. */
async function getAddendum(pool, { office, visitId, addendumId }) {
  const res = await pool.query(
    `SELECT ${ADDENDUM_COLUMNS} FROM hyg_visit_addendum
      WHERE addendum_id = $1 AND visit_id = $2 AND office = $3`,
    [addendumId, visitId, office]
  );
  return res.rowCount === 0 ? null : toAddendum(res.rows[0]);
}

/**
 * Staged | Failed → Sending. PERSISTED BEFORE THE CALL, like markSending: a
 * process that dies mid-write leaves "we tried and do not know", never "ready".
 * Conditional, so two presses cannot both claim it.
 * @returns {Promise<boolean>}
 */
async function markAddendumSending(pool, { office, visitId, addendumId }) {
  const res = await pool.query(
    `UPDATE hyg_visit_addendum
        SET state = 'Sending', error_message = NULL, updated_at = now()
      WHERE addendum_id = $1 AND visit_id = $2 AND office = $3 AND state IN ('Staged', 'Failed')`,
    [addendumId, visitId, office]
  );
  return res.rowCount === 1;
}

/** Sending → Written. Only ever called AFTER the read-back confirmed it. */
async function markAddendumWritten(pool, { office, visitId, addendumId, actor, writtenRef }) {
  await pool.query(
    `UPDATE hyg_visit_addendum
        SET state = 'Written', sent_by = $4, sent_at = now(), written_ref = $5, updated_at = now()
      WHERE addendum_id = $1 AND visit_id = $2 AND office = $3 AND state = 'Sending'`,
    [addendumId, visitId, office, actor, writtenRef]
  );
}

/** Sending → Failed, with the reason in words. */
async function markAddendumFailed(pool, { office, visitId, addendumId, error }) {
  await pool.query(
    `UPDATE hyg_visit_addendum
        SET state = 'Failed', error_message = $4, updated_at = now()
      WHERE addendum_id = $1 AND visit_id = $2 AND office = $3 AND state = 'Sending'`,
    [addendumId, visitId, office, String(error || 'The addendum was not sent')]
  );
}

/**
 * Find the visit for this appointment, or start one.
 *
 * UPSERT on `(office, apt_num)` — the constraint the migration exists to make
 * unambiguous. Re-opening the same appointment finds the row that is already
 * there; it never starts a second one beside it, because a hygienist who
 * backgrounded the app mid-visit must not come back to an empty slip with her
 * work in a sibling row nothing renders.
 *
 * `ON CONFLICT DO UPDATE` rather than `DO NOTHING` for one reason: DO NOTHING
 * returns no row, so the caller would need a second SELECT and a race between
 * them. The update is a no-op assignment of pat_num to itself unless the
 * appointment genuinely moved patient, which Open Dental does allow.
 *
 * @param {import('pg').Pool} pool
 * @param {{ office: string, aptNum: number, patNum: number, visitDate: string|null, actor: string }} args
 */
async function openVisit(pool, { office, aptNum, patNum, visitDate, actor }) {
  const res = await pool.query(
    `INSERT INTO hyg_visit (office, apt_num, pat_num, visit_date, slip, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $6)
     ON CONFLICT (office, apt_num) DO UPDATE
       SET pat_num = EXCLUDED.pat_num,
           visit_date = COALESCE(EXCLUDED.visit_date, hyg_visit.visit_date),
           updated_at = now()
     RETURNING ${VISIT_COLUMNS}`,
    [office, aptNum, patNum, visitDate, JSON.stringify(contract.emptySlip()), actor]
  );
  return hydrate(pool, res.rows[0]);
}

/**
 * Store the slip.
 *
 * The WHOLE slip, replaced — not a merge. A merge would make "the hygienist
 * cleared this field" and "this client is an older build that does not know
 * about this field" the same request, and the one that wins is whichever the
 * server guesses. The client holds the whole form and sends the whole form.
 *
 * @returns {Promise<Record<string, any>|null>} null when there is no such visit
 */
async function saveSlip(pool, { office, aptNum, slip, actor }) {
  const parsed = contract.HygSlipSchema.parse(slip);
  /*
   * THE ORTHO SCREENING FREEZES ONCE IT IS SENT, OR WHILE IT IS BEING SENT
   * (item 33).
   *
   * The client sends the WHOLE slip on every autosave, screening included. Once
   * TC has a case built from the screening — or while a send holds a fresh
   * claim — the STORED screening is kept and the incoming one is discarded, in
   * the same statement, so there is no read-then-write window in which a save
   * could change the sheet out from under the case it was sent as. Every other
   * slip field saves exactly as before.
   */
  const res = await pool.query(
    `UPDATE hyg_visit
        SET slip = CASE
              WHEN ortho_tc_case_id IS NULL
               AND (ortho_send_claimed_at IS NULL
                    OR ortho_send_claimed_at < now() - ${ORTHO_CLAIM_STALE_SQL})
                THEN $3::jsonb
              ELSE jsonb_set($3::jsonb, '{orthoScreening}', COALESCE(slip->'orthoScreening', 'null'::jsonb))
            END,
            updated_by = $4, updated_at = now()
      WHERE office = $1 AND apt_num = $2
      RETURNING ${VISIT_COLUMNS}`,
    [office, aptNum, JSON.stringify(parsed), actor]
  );
  if (res.rowCount === 0) return null;
  return hydrate(pool, res.rows[0]);
}

// ─────────────────────────────────────────────────────────────────────────────
// The ortho screening's send (item 33)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Record what Open Dental last said about this visit's appointment.
 *
 * Called ONLY by routes that already read the appointment from Open Dental, so
 * it costs no Open Dental request of its own. The `pat_num = $3` guard is the
 * point: a snapshot is written only onto the visit of the patient it
 * describes, so an appointment that moved to somebody else in Open Dental can
 * never put that person's name on this visit's case.
 *
 * `updated_at` is NOT touched — this is a read being remembered, not an edit
 * somebody made.
 *
 * @returns {Promise<boolean>} whether a visit row took it
 */
async function saveAppointmentSnapshot(pool, { office, aptNum, patNum, snapshot }) {
  const res = await pool.query(
    `UPDATE hyg_visit SET appointment_snapshot = $4::jsonb
      WHERE office = $1 AND apt_num = $2 AND pat_num = $3`,
    [office, aptNum, patNum, JSON.stringify(snapshot)]
  );
  return res.rowCount === 1;
}

/**
 * The visit and the raw ortho-send facts the contract does not expose: the
 * appointment snapshot and the claim. Null when there is no visit.
 */
async function getOrthoSendContext(pool, { office, aptNum }) {
  const found = await pool.query(
    `SELECT ${VISIT_COLUMNS} FROM hyg_visit WHERE office = $1 AND apt_num = $2`,
    [office, aptNum]
  );
  if (found.rowCount === 0) return null;
  const row = found.rows[0];
  const snapshot =
    row.appointment_snapshot && typeof row.appointment_snapshot === 'object'
      ? row.appointment_snapshot
      : null;
  return { visit: await hydrate(pool, row), snapshot, prescriptions: readPrescriptions(row) };
}

/**
 * The visit's Rx-needed / pharmacy, or null when there is no visit for this
 * (office, appointment) — so another office's appointment is a 404, not a read.
 */
async function getPrescriptions(pool, { office, aptNum }) {
  const found = await pool.query(
    `SELECT ${VISIT_COLUMNS} FROM hyg_visit WHERE office = $1 AND apt_num = $2`,
    [office, aptNum]
  );
  if (found.rowCount === 0) return null;
  return readPrescriptions(found.rows[0]);
}

/**
 * Store both fields (the whole pair, replaced — as saveSlip). Answers the pair
 * AS STORED, or null when there is no visit for this (office, appointment).
 */
async function savePrescriptions(pool, { office, aptNum, rxNeeded, pharmacy, actor }) {
  const res = await pool.query(
    `UPDATE hyg_visit SET rx_needed = $3, pharmacy = $4, updated_by = $5, updated_at = now()
      WHERE office = $1 AND apt_num = $2
      RETURNING ${VISIT_COLUMNS}`,
    [office, aptNum, rxNeeded, pharmacy, actor]
  );
  if (res.rowCount === 0) return null;
  return readPrescriptions(res.rows[0]);
}

/**
 * Take the send. Conditional, so two presses racing each other cannot both
 * reach TC: only a visit with no case id and no FRESH claim is claimed.
 *
 * @returns {Promise<boolean>} true when THIS call holds the claim
 */
async function claimOrthoSend(pool, { office, aptNum }) {
  const res = await pool.query(
    `UPDATE hyg_visit SET ortho_send_claimed_at = now()
      WHERE office = $1 AND apt_num = $2
        AND ortho_tc_case_id IS NULL
        AND (ortho_send_claimed_at IS NULL
             OR ortho_send_claimed_at < now() - ${ORTHO_CLAIM_STALE_SQL})
      RETURNING visit_id`,
    [office, aptNum]
  );
  return res.rowCount === 1;
}

/**
 * TC answered with a case: record it and release the claim, in one statement.
 * `ortho_tc_case_id IS NULL` in the WHERE means a case id, once written, is
 * never overwritten.
 *
 * @returns {Promise<Record<string, any>|null>} the visit, or null if it was already sent
 */
async function markOrthoSent(pool, { office, aptNum, caseId, actor }) {
  const res = await pool.query(
    `UPDATE hyg_visit
        SET ortho_tc_case_id = $3, ortho_sent_at = now(), ortho_sent_by = $4,
            ortho_send_claimed_at = NULL
      WHERE office = $1 AND apt_num = $2 AND ortho_tc_case_id IS NULL
      RETURNING ${VISIT_COLUMNS}`,
    [office, aptNum, caseId, actor]
  );
  if (res.rowCount === 0) return null;
  return hydrate(pool, res.rows[0]);
}

/** TC did not take it: release the claim. The screening is untouched. */
async function releaseOrthoClaim(pool, { office, aptNum }) {
  await pool.query(
    `UPDATE hyg_visit SET ortho_send_claimed_at = NULL
      WHERE office = $1 AND apt_num = $2 AND ortho_tc_case_id IS NULL`,
    [office, aptNum]
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The checkout alert (item 49) — the ortho send's three statements, again
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Take the early alert. Conditional, so two presses racing each other cannot
 * both reach TC: only a visit with no handoff and no FRESH claim is claimed.
 * (The visit Send's final update takes no claim: TC's source key makes a second
 * submit for the same visit an update of the same handoff, never a new one.)
 *
 * @returns {Promise<boolean>} true when THIS call holds the claim
 */
async function claimCheckoutSend(pool, { office, aptNum }) {
  const res = await pool.query(
    `UPDATE hyg_visit SET checkout_send_claimed_at = now()
      WHERE office = $1 AND apt_num = $2
        AND checkout_handoff_id IS NULL
        AND (checkout_send_claimed_at IS NULL
             OR checkout_send_claimed_at < now() - ${ORTHO_CLAIM_STALE_SQL})
      RETURNING visit_id`,
    [office, aptNum]
  );
  return res.rowCount === 1;
}

/**
 * TC answered with a handoff: record it and release the claim, in one
 * statement. The handoff id, once written, is never replaced by a different
 * one; `final` stamps `checkout_final_at` (the visit Send's update landed).
 *
 * @returns {Promise<Record<string, any>|null>} the visit, or null when no row took it
 */
async function markCheckoutSent(pool, { office, aptNum, handoffId, actor, final }) {
  const res = await pool.query(
    `UPDATE hyg_visit
        SET checkout_handoff_id = COALESCE(checkout_handoff_id, $3),
            checkout_sent_at = COALESCE(checkout_sent_at, now()),
            checkout_sent_by = COALESCE(checkout_sent_by, $4),
            checkout_send_claimed_at = NULL,
            checkout_final_at = CASE WHEN $5::boolean THEN now() ELSE checkout_final_at END
      WHERE office = $1 AND apt_num = $2
        AND (checkout_handoff_id IS NULL OR checkout_handoff_id = $3)
      RETURNING ${VISIT_COLUMNS}`,
    [office, aptNum, handoffId, actor, final === true]
  );
  if (res.rowCount === 0) return null;
  return hydrate(pool, res.rows[0]);
}

/** TC did not take it: release the claim. Nothing else is touched. */
async function releaseCheckoutClaim(pool, { office, aptNum }) {
  await pool.query(
    `UPDATE hyg_visit SET checkout_send_claimed_at = NULL
      WHERE office = $1 AND apt_num = $2 AND checkout_handoff_id IS NULL`,
    [office, aptNum]
  );
}

/**
 * Add one treatment item to a visit.
 *
 * `input` has already been parsed by the route through
 * TreatmentItemInputSchema; it is parsed AGAIN here rather than trusted,
 * because this function is also reachable from `updateItem`'s merge path and a
 * merge is where a partial body could otherwise assemble a shape the whole
 * schema would have refused.
 */
async function addItem(pool, { office, visitId, input, actor }) {
  const item = contract.TreatmentItemInputSchema.parse(input);
  const wholeMouth = item.teeth === 'mouth';
  const teeth = wholeMouth ? [] : item.teeth;

  const res = await pool.query(
    `INSERT INTO hyg_treatment_item
       (visit_id, office, teeth, whole_mouth, code, category, priority, status,
        surfaces, dx, dx_note, motivation, motivation_note, crown_type, prosthesis,
        schedule_next, note, photos, tags, item_order, created_by, updated_by)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8,
             $9::jsonb, $10::jsonb, $11, $12::jsonb, $13, $14, $15::jsonb,
             $16, $17, $18::jsonb, $19::jsonb,
             (SELECT COALESCE(MAX(item_order), 0) + 1 FROM hyg_treatment_item
               WHERE visit_id = $1 AND office = $2),
             $20, $20)
     RETURNING ${ITEM_COLUMNS}`,
    [
      visitId,
      office,
      JSON.stringify(teeth),
      wholeMouth,
      item.code,
      item.category,
      item.priority,
      item.status,
      JSON.stringify(item.surfaces ?? []),
      JSON.stringify(item.dx),
      item.dxNote ?? null,
      JSON.stringify(item.motivation),
      item.motivationNote ?? null,
      item.crownType ?? null,
      item.prosthesis ? JSON.stringify(item.prosthesis) : null,
      item.scheduleNext,
      item.note ?? null,
      JSON.stringify(item.photos),
      JSON.stringify(item.tags ?? []),
      actor,
    ]
  );
  await touchVisit(pool, { office, visitId, actor });
  return toItem(res.rows[0]);
}

/**
 * Edit one item.
 *
 * READ, MERGE, RE-VALIDATE, WRITE — in that order, on the server. The body is a
 * partial so a tooth toggle is one field on the wire, but what gets stored is
 * the whole merged item put back through the whole-object schema. A partial
 * body can therefore never assemble an item the create path would have refused.
 *
 * @returns {Promise<Record<string, any>|null>} null when there is no such item
 *   IN THIS OFFICE — the office is in the WHERE clause, so a valley request for
 *   a roland item is a not-found rather than a read.
 */
async function updateItem(pool, { office, visitId, itemId, patch, actor }) {
  const found = await pool.query(
    `SELECT ${ITEM_COLUMNS} FROM hyg_treatment_item
      WHERE item_id = $1 AND visit_id = $2 AND office = $3`,
    [itemId, visitId, office]
  );
  if (found.rowCount === 0) return null;

  const current = toItem(found.rows[0]);
  // Drop the server-owned fields before merging: a patch cannot rewrite who
  // created an item or when.
  const { id, createdBy, createdAt, ...editable } = current;
  const merged = contract.TreatmentItemInputSchema.parse({ ...editable, ...patch });
  const wholeMouth = merged.teeth === 'mouth';
  const teeth = wholeMouth ? [] : merged.teeth;

  const res = await pool.query(
    `UPDATE hyg_treatment_item
        SET teeth = $4::jsonb, whole_mouth = $5, code = $6, category = $7, priority = $8,
            status = $9, surfaces = $10::jsonb, dx = $11::jsonb, dx_note = $12,
            motivation = $13::jsonb, motivation_note = $14, crown_type = $15,
            prosthesis = $16::jsonb, schedule_next = $17, note = $18,
            photos = $19::jsonb, tags = $20::jsonb, updated_by = $21, updated_at = now()
      WHERE item_id = $1 AND visit_id = $2 AND office = $3
      RETURNING ${ITEM_COLUMNS}`,
    [
      itemId,
      visitId,
      office,
      JSON.stringify(teeth),
      wholeMouth,
      merged.code,
      merged.category,
      merged.priority,
      merged.status,
      JSON.stringify(merged.surfaces ?? []),
      JSON.stringify(merged.dx),
      merged.dxNote ?? null,
      JSON.stringify(merged.motivation),
      merged.motivationNote ?? null,
      merged.crownType ?? null,
      merged.prosthesis ? JSON.stringify(merged.prosthesis) : null,
      merged.scheduleNext,
      merged.note ?? null,
      JSON.stringify(merged.photos),
      JSON.stringify(merged.tags ?? []),
      actor,
    ]
  );
  await touchVisit(pool, { office, visitId, actor });
  return toItem(res.rows[0]);
}

/**
 * Remove one item. Office-scoped, so a valley request cannot delete a roland
 * row and be told it succeeded.
 * @returns {Promise<boolean>} whether a row was removed
 */
async function removeItem(pool, { office, visitId, itemId, actor }) {
  const res = await pool.query(
    `DELETE FROM hyg_treatment_item
      WHERE item_id = $1 AND visit_id = $2 AND office = $3`,
    [itemId, visitId, office]
  );
  if (res.rowCount === 0) return false;
  await touchVisit(pool, { office, visitId, actor });
  return true;
}

/** Record that somebody changed this visit, whatever they changed. */
async function touchVisit(pool, { office, visitId, actor }) {
  await pool.query(
    `UPDATE hyg_visit SET updated_by = $3, updated_at = now()
      WHERE visit_id = $1 AND office = $2`,
    [visitId, office, actor]
  );
}

/**
 * Stage one kind of write, composing it here from the STORED visit.
 *
 * The caller passes a kind and nothing else. Title, summary, preview and
 * payload all come from `stagedWriteComposer` reading the rows this module just
 * loaded — never from a request body. See that module's header for why.
 *
 * Re-staging an existing Draft/Staged row REPLACES it: staging the router twice
 * is an edit of what will be sent, not a second thing to send. A row that has
 * left those two states is immutable to this slice — refused rather than
 * silently reset, because resetting one would erase the record of a write that
 * already reached a chart.
 *
 * @returns {Promise<{ ok: true, staged: Record<string, any> }
 *          | { ok: false, code: string, message: string }>}
 */
async function stageWrite(pool, { office, visit, kind, actor, compose }) {
  const existing = await pool.query(
    `SELECT state FROM hyg_staged_write
      WHERE visit_id = $1 AND office = $2 AND kind = $3`,
    [visit.visitId, office, kind]
  );
  if (existing.rowCount > 0 && !CLIENT_MUTABLE_STATES.includes(existing.rows[0].state)) {
    return {
      ok: false,
      code: 'STAGED_WRITE_IMMUTABLE',
      message:
        `This ${kind} write is ${existing.rows[0].state.toLowerCase()} and cannot be re-staged. ` +
        'A write that has already been sent keeps its own record.',
    };
  }

  // PERIO composes from its own stored draft — the chart entered site by site
  // into this same row. Every other kind composes from the visit alone.
  const draftRow =
    kind === PERIO_KIND ? await getStagedWrite(pool, { office, visitId: visit.visitId, kind }) : null;
  const composed = compose(kind, {
    visit,
    items: visit.items,
    actor,
    draft: draftRow ? draftRow.payload : null,
  });
  if (composed.unavailable) {
    return { ok: false, code: 'STAGED_WRITE_KIND_UNAVAILABLE', message: composed.unavailable };
  }
  if (composed.empty) {
    return { ok: false, code: 'NOTHING_TO_STAGE', message: composed.empty };
  }
  // TE-1: a refusal with its own code — today only NOTE_TEMPLATE_INVALID, an
  // office template that cannot be used. Nothing is staged.
  if (composed.refused) {
    return { ok: false, code: composed.refused.code, message: composed.refused.message };
  }

  const res = await pool.query(
    `INSERT INTO hyg_staged_write
       (visit_id, office, kind, state, title, summary, preview, payload, staged_by, staged_at)
     VALUES ($1, $2, $3, 'Staged', $4, $5, $6::jsonb, $7::jsonb, $8, now())
     ON CONFLICT (visit_id, kind) DO UPDATE
       SET state = 'Staged', title = EXCLUDED.title, summary = EXCLUDED.summary,
           preview = EXCLUDED.preview, payload = EXCLUDED.payload,
           staged_by = EXCLUDED.staged_by, staged_at = now(),
           error_message = NULL, updated_at = now()
     RETURNING ${STAGED_COLUMNS}`,
    [
      visit.visitId,
      office,
      kind,
      composed.title,
      composed.summary,
      JSON.stringify(composed.preview),
      JSON.stringify(composed.payload),
      actor,
    ]
  );
  await touchVisit(pool, { office, visitId: visit.visitId, actor });
  return { ok: true, staged: toStagedWrite(res.rows[0]) };
}

/**
 * Un-stage one kind.
 *
 * Only from a state a client may hold. A `Written` row is a record of something
 * that happened and is not a client's to delete; the refusal says so rather
 * than reporting a success that erased history.
 *
 * @returns {Promise<{ ok: true } | { ok: false, code: string, message: string }>}
 */
async function unstageWrite(pool, { office, visitId, kind, actor }) {
  const found = await pool.query(
    `SELECT state FROM hyg_staged_write
      WHERE visit_id = $1 AND office = $2 AND kind = $3`,
    [visitId, office, kind]
  );
  if (found.rowCount === 0) {
    return { ok: false, code: 'STAGED_WRITE_NOT_FOUND', message: 'Nothing of that kind is staged' };
  }
  if (kind === PERIO_KIND) return unstagePerio(pool, { office, visitId, actor, state: found.rows[0].state });
  if (!CLIENT_MUTABLE_STATES.includes(found.rows[0].state)) {
    return {
      ok: false,
      code: 'STAGED_WRITE_IMMUTABLE',
      message:
        `This ${kind} write is ${found.rows[0].state.toLowerCase()} and cannot be removed. ` +
        'What already went to a chart keeps its record here.',
    };
  }
  await pool.query(
    `DELETE FROM hyg_staged_write WHERE visit_id = $1 AND office = $2 AND kind = $3`,
    [visitId, office, kind]
  );
  await touchVisit(pool, { office, visitId, actor });
  return { ok: true };
}

/**
 * One staged write, whole, for the send path.
 *
 * Office-scoped like everything else here. Returns the ROW rather than the
 * contract shape, because the sender needs `payload`, which is deliberately not
 * on the wire.
 *
 * @returns {Promise<Record<string, any>|null>}
 */
async function getStagedWrite(pool, { office, visitId, kind }) {
  const res = await pool.query(
    `SELECT ${STAGED_COLUMNS} FROM hyg_staged_write
      WHERE visit_id = $1 AND office = $2 AND kind = $3`,
    [visitId, office, kind]
  );
  return res.rowCount === 0 ? null : res.rows[0];
}

/**
 * Draft/Staged → Sending, PERSISTED BEFORE THE CALL IS MADE.
 *
 * Not bookkeeping. If the process dies between here and the read-back, the row
 * says `Sending` — which is the honest state, "we tried and do not know" —
 * rather than `Staged`, which would invite somebody to press send again on a
 * write that may already be in a chart.
 *
 * The WHERE clause re-asserts the state, so two concurrent sends cannot both
 * begin: the loser updates zero rows and is told so.
 *
 * @returns {Promise<boolean>} whether this call is the one that claimed it
 */
async function markSending(pool, { office, visitId, kind }) {
  const res = await pool.query(
    `UPDATE hyg_staged_write
        SET state = 'Sending', error_message = NULL, updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3 AND state = 'Staged'`,
    [visitId, office, kind]
  );
  return res.rowCount === 1;
}

/**
 * Sending → Written. Only ever called AFTER a read-back confirmed the write.
 *
 * `sent_by` and `sent_at` are set together — the schema refuses half an
 * attribution — and `written_ref` is the identifier the other system minted, so
 * "it was sent" can be followed to "here it is".
 */
async function markWritten(pool, { office, visitId, kind, actor, writtenRef }) {
  await pool.query(
    `UPDATE hyg_staged_write
        SET state = 'Written', sent_by = $4, sent_at = now(), written_ref = $5,
            error_message = NULL, updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3`,
    [visitId, office, kind, actor, writtenRef]
  );
}

/**
 * Sending → Failed, with the reason.
 *
 * The schema refuses a `Failed` row with no `error_message`: a failure nobody
 * can read is a failure nobody can act on. `sent_by`/`sent_at` are left alone —
 * an attempt is not a send, and stamping them would make a failed write look
 * like one somebody made.
 */
async function markFailed(pool, { office, visitId, kind, error }) {
  await pool.query(
    `UPDATE hyg_staged_write
        SET state = 'Failed', error_message = $4, written_ref = NULL, updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3`,
    [visitId, office, kind, String(error || 'Unknown failure').slice(0, 2000)]
  );
}

/**
 * Failed → Staged, so a hygienist can try again.
 *
 * Deliberately NOT a re-compose: it puts the SAME words back on the list, which
 * is what "retry" has to mean if the preview is the write. Changing the visit
 * and staging again is the other, explicit, path.
 */
async function retryStagedWrite(pool, { office, visitId, kind, actor }) {
  const res = await pool.query(
    `UPDATE hyg_staged_write
        SET state = 'Staged', error_message = NULL, staged_by = $4, staged_at = now(),
            updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3 AND state = 'Failed'`,
    [visitId, office, kind, actor]
  );
  return res.rowCount === 1;
}

// ─────────────────────────────────────────────────────────────────────────────
// The perio chart (H4 slice 10)
// ─────────────────────────────────────────────────────────────────────────────
//
// ═════════════════════════════════════════════════════════════════════════════
// THE CHART IS THE VISIT'S `perio` STAGED-WRITE ROW, IN `Draft`
// ═════════════════════════════════════════════════════════════════════════════
// No new table and no migration. `hyg_staged_write` already has a `perio` kind,
// a `Draft` state nothing used, a jsonb `payload` and UNIQUE (visit_id, kind) —
// which is one chart per visit, on the server, exactly where every staged write
// has lived since slice 2. Entering readings writes the chart into that row's
// payload in `Draft`; staging composes the preview from it and moves it to
// `Staged`.
//
// It is NOT a slip field. The slip is saved whole on a debounce by a different
// form, and two forms replacing one document would each erase the other's last
// few seconds of typing.
//
// ═════════════════════════════════════════════════════════════════════════════
// CHANGING A STAGED CHART UN-STAGES IT
// ═════════════════════════════════════════════════════════════════════════════
// The staged preview is a snapshot of readings. A reading changed after staging
// makes that snapshot wrong, so the save moves the row back to `Draft` and clears
// the preview — the tray then shows a draft, not a stale preview beside a Stage
// button that looks already done. A save that changes NOTHING about the
// readings (a repeated debounce, a flipped sweep direction) leaves it staged.

const PERIO_KIND = 'perio';

/**
 * A stored perio payload → a normalised chart, or null when it will not parse.
 * @param {unknown} payload
 */
function readPerioChart(payload) {
  const raw = payload && typeof payload === 'object' ? payload.chart : undefined;
  const parsed = contract.PerioChartSchema.safeParse(raw);
  return parsed.success ? contract.normalizePerioChart(parsed.data) : null;
}

/**
 * The visit's perio chart and the row that holds it.
 *
 * A row whose chart this build cannot read is reported as an EMPTY chart with
 * `unreadable: true` and a log line — the slip's rule, for the slip's reason: a
 * half-parsed chart would look complete while missing readings.
 *
 * @returns {Promise<{ row: Record<string, any>|null, chart: object, unreadable: boolean }>}
 */
async function getPerio(pool, { office, visitId }) {
  const row = await getStagedWrite(pool, { office, visitId, kind: PERIO_KIND });
  if (!row) return { row: null, chart: contract.emptyPerioChart(), unreadable: false };
  const chart = readPerioChart(row.payload);
  if (!chart) {
    console.warn(
      `[hygperio] visit ${visitId} holds a perio chart this build cannot read; rendering an empty one`
    );
  }
  return { row, chart: chart || contract.emptyPerioChart(), unreadable: chart === null };
}

/**
 * Store the chart as a Draft.
 *
 * @returns {Promise<{ ok: true, row: Record<string, any>, changed: boolean }
 *                  | { ok: false, code: string, message: string }>}
 */
async function savePerioDraft(pool, { office, visit, chart, actor, amending = false }) {
  const resting = perioRestingState(amending);
  // An amendment moves between `Amending` and `Staged`; a first chart between
  // `Draft` and `Staged`. Naming both ends here keeps a correction from being
  // filed as a fresh draft, which would lose the fact that an exam exists.
  const mutableHere = amending ? "('Amending', 'Staged')" : "('Draft', 'Staged')";
  const next = contract.normalizePerioChart(contract.PerioChartSchema.parse(chart));

  const existing = await getStagedWrite(pool, { office, visitId: visit.visitId, kind: PERIO_KIND });
  if (existing && !CLIENT_MUTABLE_STATES.includes(existing.state)) {
    return {
      ok: false,
      code: 'STAGED_WRITE_IMMUTABLE',
      message:
        `This perio chart is ${String(existing.state).toLowerCase()} and cannot be changed here. ` +
        'A chart that has gone to Open Dental keeps its own record.',
    };
  }

  const payload = { kind: PERIO_KIND, aptNum: visit.aptNum, patNum: visit.patNum, chart: next };

  if (existing) {
    const stored = readPerioChart(existing.payload);
    if (stored && contract.samePerioReadings(stored, next)) {
      if (JSON.stringify(stored.sweep) === JSON.stringify(next.sweep)) {
        return { ok: true, row: existing, changed: false };
      }
      // Only the direction she types in changed. The readings — and so the
      // preview a staged row carries — did not, so the state stays.
      const res = await pool.query(
        `UPDATE hyg_staged_write SET payload = $4::jsonb, updated_at = now()
          WHERE visit_id = $1 AND office = $2 AND kind = $3 AND state IN ${mutableHere}
          RETURNING ${STAGED_COLUMNS}`,
        [visit.visitId, office, PERIO_KIND, JSON.stringify(payload)]
      );
      if (res.rowCount === 0) return { ok: false, code: 'STAGED_WRITE_IMMUTABLE', message: 'This perio chart can no longer be changed here.' };
      return { ok: true, row: res.rows[0], changed: false };
    }
  }

  const counts = contract.countPerioChart(next);
  // ON CONFLICT … WHERE re-asserts the mutable states, so a send that claimed
  // the row between the SELECT above and this statement wins and this save is
  // refused, rather than dragging a Sending row back to Draft.
  const res = await pool.query(
    `INSERT INTO hyg_staged_write
       (visit_id, office, kind, state, title, summary, preview, payload, staged_by, staged_at)
     VALUES ($1, $2, $3, $7, $4, $5, '[]'::jsonb, $6::jsonb, NULL, NULL)
     ON CONFLICT (visit_id, kind) DO UPDATE
       SET state = $7, title = EXCLUDED.title, summary = EXCLUDED.summary,
           preview = '[]'::jsonb, payload = EXCLUDED.payload,
           staged_by = NULL, staged_at = NULL, error_message = NULL, updated_at = now()
       WHERE hyg_staged_write.office = EXCLUDED.office
         AND hyg_staged_write.state IN ${mutableHere}
     RETURNING ${STAGED_COLUMNS}`,
    [
      visit.visitId,
      office,
      PERIO_KIND,
      'Perio chart',
      (amending ? 'Correction - ' : 'Draft - ') + contract.perioProgressLabel(counts),
      JSON.stringify(payload),
      resting,
    ]
  );
  if (res.rowCount === 0) {
    return { ok: false, code: 'STAGED_WRITE_IMMUTABLE', message: 'This perio chart can no longer be changed here.' };
  }
  await touchVisit(pool, { office, visitId: visit.visitId, actor });
  return { ok: true, row: res.rows[0], changed: true };
}

/**
 * Take a staged chart off the list — back to Draft, readings KEPT.
 *
 * Every other kind is deleted on un-stage, because it is recomposed from the
 * visit on the next stage. A perio chart IS its row: deleting it would throw
 * away up to 192 readings to answer "not yet". A Draft is already off the list.
 */
async function unstagePerio(pool, { office, visitId, actor, state, amending = false }) {
  if (state === 'Draft') {
    return {
      ok: false,
      code: 'STAGED_WRITE_NOT_FOUND',
      message: 'The perio chart is a draft and is not staged. Its readings stay on the visit.',
    };
  }
  if (!CLIENT_MUTABLE_STATES.includes(state)) {
    return {
      ok: false,
      code: 'STAGED_WRITE_IMMUTABLE',
      message:
        `This perio chart is ${String(state).toLowerCase()} and cannot be removed. ` +
        'What already went to a chart keeps its record here.',
    };
  }
  // A correction taken off the list goes back to `Amending`, not `Draft`: the
  // exam it corrects is still in Open Dental, and the chart must keep saying so.
  const res = await pool.query(
    `UPDATE hyg_staged_write
        SET state = $4, preview = '[]'::jsonb, staged_by = NULL, staged_at = NULL,
            updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3 AND state = 'Staged'`,
    [visitId, office, PERIO_KIND, perioRestingState(amending)]
  );
  if (res.rowCount === 0) {
    return { ok: false, code: 'STAGED_WRITE_IMMUTABLE', message: 'This perio chart is no longer staged.' };
  }
  await touchVisit(pool, { office, visitId, actor });
  return { ok: true };
}

/**
 * Written → Amending: a sent chart, opened for a correction (item 13).
 *
 * The readings, the preview and `written_ref` are all LEFT ALONE — she edits
 * what was written rather than starting again, and the row keeps pointing at
 * the exam that is in Open Dental until a correction actually replaces it.
 * Nothing here reaches Open Dental.
 *
 * @returns {Promise<boolean>} whether this call opened it
 */
async function beginPerioAmendment(pool, { office, visitId }) {
  // `written_ref` goes with the state: the CHECK is a biconditional, so only a
  // `Written` row may carry one. Nothing is lost — the exam number and the chart
  // it wrote live on the send row, which is the record of what Open Dental
  // holds, and abandoning the correction puts the same sentence back.
  const res = await pool.query(
    `UPDATE hyg_staged_write
        SET state = 'Amending', written_ref = NULL, error_message = NULL, updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3 AND state = 'Written'`,
    [visitId, office, PERIO_KIND]
  );
  return res.rowCount === 1;
}

/**
 * Written → Staged: the exam this chart claims is GONE from Open Dental, and a
 * person has confirmed sending it again (item 14).
 *
 * NOT the amendment path, and the difference matters. `beginPerioAmendment` goes
 * to `Amending` and loads the readings OPEN DENTAL HOLDS, because there is an
 * exam there to correct. Here there is not: the readings CareIN wrote — already
 * on this row, in `payload` — are the only ones that exist, so the payload and
 * the preview are left exactly as they are and the row simply becomes sendable
 * again. The ordinary send path then posts a NEW exam; the old number is never
 * resurrected.
 *
 * `written_ref` is cleared because the CHECK is a biconditional: only a `Written`
 * row may carry one, and the sentence it carries — "exam 2260, every site read
 * back and match" — is the false claim this whole slice exists to stop making.
 *
 * Nothing here reaches Open Dental.
 *
 * @returns {Promise<boolean>} whether this call restaged it
 */
async function restagePerioForResend(pool, { office, visitId, actor }) {
  const res = await pool.query(
    `UPDATE hyg_staged_write
        SET state = 'Staged', written_ref = NULL, error_message = NULL, updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3 AND state = 'Written'`,
    [visitId, office, PERIO_KIND]
  );
  if (res.rowCount === 1) await touchVisit(pool, { office, visitId, actor });
  return res.rowCount === 1;
}

/**
 * Amending/Staged → Written: the correction is abandoned.
 *
 * The chart goes back to the readings Open Dental holds — passed in, because
 * only the send knows what it wrote — and the preview is recomposed from them,
 * so the row describes the exam again rather than a correction nobody sent.
 * Open Dental is untouched by all of this.
 *
 * @returns {Promise<boolean>} whether this call closed it
 */
async function cancelPerioAmendment(pool, { office, visit, chart, composed, actor, writtenRef }) {
  const payload = {
    kind: PERIO_KIND,
    aptNum: visit.aptNum,
    patNum: visit.patNum,
    chart: contract.normalizePerioChart(chart),
  };
  const res = await pool.query(
    `UPDATE hyg_staged_write
        SET state = 'Written', payload = $4::jsonb, preview = $5::jsonb, title = $6,
            summary = $7, written_ref = $8, error_message = NULL, updated_at = now()
      WHERE visit_id = $1 AND office = $2 AND kind = $3 AND state IN ('Amending', 'Staged')`,
    [
      visit.visitId,
      office,
      PERIO_KIND,
      JSON.stringify(payload),
      JSON.stringify(composed.preview),
      composed.title,
      composed.summary,
      writtenRef,
    ]
  );
  if (res.rowCount === 1) await touchVisit(pool, { office, visitId: visit.visitId, actor });
  return res.rowCount === 1;
}

module.exports = {
  CLIENT_MUTABLE_STATES,
  // Exported so orthoScreeningMigration.test.js can check every column it names
  // against the replayed tenant schema.
  VISIT_COLUMNS,
  PERIO_KIND,
  perioRestingState,
  beginPerioAmendment,
  cancelPerioAmendment,
  restagePerioForResend,
  getPerio,
  savePerioDraft,
  readPerioChart,
  fingerprintPreview,
  getStagedWrite,
  markSending,
  markWritten,
  markFailed,
  retryStagedWrite,
  getVisit,
  openVisit,
  saveSlip,
  saveAppointmentSnapshot,
  getOrthoSendContext,
  getPrescriptions,
  savePrescriptions,
  claimOrthoSend,
  markOrthoSent,
  releaseOrthoClaim,
  claimCheckoutSend,
  markCheckoutSent,
  releaseCheckoutClaim,
  addItem,
  updateItem,
  removeItem,
  stageWrite,
  unstageWrite,
  // The after-Send addendum.
  ADDENDUM_COLUMNS,
  addAddendum,
  getAddendum,
  markAddendumSending,
  markAddendumWritten,
  markAddendumFailed,
  // Exported for tests that assert the row → contract mapping directly.
  toVisit,
  toItem,
  toStagedWrite,
  toAddendum,
};
