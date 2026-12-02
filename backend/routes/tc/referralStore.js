'use strict';

/**
 * Referrals data access (queue item 52, R1): the specialist directory and the
 * two per-office referral policies. Every query is office-scoped; every column
 * is named (no SELECT *); every value is a parameter.
 */

const { randomUUID } = require('node:crypto');

const { iso, isoDate, contract } = require('./helpers');

const DIRECTORY_COLS = [
  'entry_id',
  'office_id',
  'practice_name',
  'specialist_name',
  'specialty',
  'contact_person',
  'email',
  'phone',
  'fax',
  'notes',
  'preferred_format_notes',
  'active',
  // RF-2 (1796100000000): what they ask for with a referral.
  'requested_items',
  'created_by',
  'created_at',
  'updated_by',
  'updated_at',
];

/** The form's fields → their columns, in one place for INSERT and UPDATE. */
const INPUT_COLUMNS = [
  ['practiceName', 'practice_name'],
  ['specialistName', 'specialist_name'],
  ['specialty', 'specialty'],
  ['contactPerson', 'contact_person'],
  ['email', 'email'],
  ['phone', 'phone'],
  ['fax', 'fax'],
  ['notes', 'notes'],
  ['preferredFormatNotes', 'preferred_format_notes'],
  ['active', 'active'],
  // RF-2: a text[] of TC_REFERRAL_REQUESTED_ITEMS keys; pg sends a JS array as one.
  ['requestedItems', 'requested_items'],
];

/**
 * RF-2: a text[] of requested-item keys, in the contract's fixed order. pg
 * returns a JS array; a row from before the column (or a fake) may hold none.
 * A key the contract does not know is dropped rather than shown — the CHECK
 * means there is none.
 */
function itemsOf(v) {
  const arr = Array.isArray(v) ? v.map(String) : [];
  return contract.orderRequestedItems(arr.filter((k) => contract.TC_REFERRAL_REQUESTED_ITEMS.includes(k)));
}

/** One row → the contract's TcReferralDirectoryEntry. */
function toEntry(r) {
  return {
    entryId: String(r.entry_id),
    officeId: r.office_id,
    practiceName: r.practice_name,
    specialistName: r.specialist_name ?? '',
    specialty: r.specialty ?? '',
    contactPerson: r.contact_person ?? '',
    email: r.email ?? '',
    phone: r.phone ?? '',
    fax: r.fax ?? '',
    notes: r.notes ?? '',
    preferredFormatNotes: r.preferred_format_notes ?? '',
    active: r.active === true,
    requestedItems: itemsOf(r.requested_items),
    createdBy: r.created_by,
    createdAt: iso(r.created_at),
    updatedBy: r.updated_by,
    updatedAt: iso(r.updated_at),
  };
}

/** The office's directory, A→Z by practice. Inactive entries only when asked. */
async function listDirectory(q, office, { includeInactive }) {
  const res = await q.query(
    `SELECT ${DIRECTORY_COLS.join(', ')} FROM tc_referral_directory
      WHERE office_id = $1${includeInactive ? '' : ' AND active = $2'}
      ORDER BY practice_name ASC LIMIT 500`,
    includeInactive ? [office] : [office, true]
  );
  return res.rows;
}

async function findEntry(q, office, entryId) {
  const res = await q.query(
    `SELECT ${DIRECTORY_COLS.join(', ')} FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2`,
    [office, entryId]
  );
  return res.rows[0] || null;
}

/**
 * Insert, then READ IT BACK: what is reported is what persisted. The id is
 * minted here so the read-back can name it.
 */
async function insertEntry(q, office, input, actor) {
  const entryId = randomUUID();
  // RF-2: a caller that predates requestedItems (the routes always send it,
  // via the contract's default) means "asks for nothing" — never a NULL into
  // the NOT NULL column.
  const values = { ...input, requestedItems: input.requestedItems ?? [] };
  const cols = ['entry_id', 'office_id', ...INPUT_COLUMNS.map(([, c]) => c), 'created_by', 'updated_by'];
  const vals = [entryId, office, ...INPUT_COLUMNS.map(([k]) => values[k]), actor, actor];
  await q.query(
    `INSERT INTO tc_referral_directory (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
    vals
  );
  return findEntry(q, office, entryId);
}

/**
 * Full update of one entry; null when it is not this office's. RF-2: a caller
 * that does not name requestedItems leaves the stored list as it is.
 */
async function updateEntry(q, office, entryId, input, actor) {
  const columns = INPUT_COLUMNS.filter(([k]) => k !== 'requestedItems' || input.requestedItems !== undefined);
  const sets = columns.map(([, c], i) => `${c} = $${i + 3}`);
  const res = await q.query(
    `UPDATE tc_referral_directory SET ${sets.join(', ')}, updated_by = $${columns.length + 3}, updated_at = now() WHERE office_id = $1 AND entry_id = $2 RETURNING ${DIRECTORY_COLS.join(', ')}`,
    [office, entryId, ...columns.map(([k]) => input[k]), actor]
  );
  return res.rows[0] || null;
}

/** Is this entry named on any referral? (A referenced entry is deactivated, not deleted.) */
async function entryInUse(q, office, entryId) {
  const res = await q.query(
    'SELECT referral_id FROM tc_referrals WHERE office_id = $1 AND directory_entry_id = $2 LIMIT 1',
    [office, entryId]
  );
  return res.rows.length > 0;
}

async function deleteEntry(q, office, entryId) {
  const res = await q.query(
    `DELETE FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2 RETURNING ${DIRECTORY_COLS.join(', ')}`,
    [office, entryId]
  );
  return res.rows[0] || null;
}

// ── The two policies ────────────────────────────────────────────────────────

/**
 * Each policy's DEFAULT and its SAFE value, and the env var that can pin it to
 * the safe value. Like config/tcOfficeSwitch.js, a safety override may only
 * push toward safe, never away from it:
 *
 *   REFERRAL_SIGNOFF_REQUIRED_<OFFICE>=true        pins sign-off ON
 *   REFERRAL_AUTOSEND_ON_APPROVAL_<OFFICE>=false   pins auto-send OFF
 *
 * Any other value of those vars is ignored. Then the office's stored choice,
 * then the default.
 */
const POLICIES = Object.freeze({
  signoffRequired: { column: 'signoff_required', defaultValue: true, safe: true, envPrefix: 'REFERRAL_SIGNOFF_REQUIRED_' },
  autosendOnApproval: {
    column: 'autosend_on_approval',
    defaultValue: false,
    safe: false,
    envPrefix: 'REFERRAL_AUTOSEND_ON_APPROVAL_',
  },
});

function envPins(policy, office) {
  const raw = process.env[policy.envPrefix + String(office).toUpperCase()];
  if (raw === undefined || raw === null) return false;
  return String(raw).trim().toLowerCase() === String(policy.safe);
}

async function readSettingsRow(q, office) {
  const res = await q.query(
    'SELECT office_id, signoff_required, signoff_mode, autosend_on_approval, updated_by, updated_at FROM tc_referral_settings WHERE office_id = $1',
    [office]
  );
  return res.rows[0] || null;
}

/** The sign-off modes (shared TC_REFERRAL_SIGNOFF_MODES; the 1795100000000 CHECK). */
const SIGNOFF_MODES = Object.freeze(['doctor', 'verbal', 'off']);
const SIGNOFF_MODE_DEFAULT = 'doctor';

/**
 * The sign-off MODE in force (referral-verbal-signoff), and why. The env pin
 * REFERRAL_SIGNOFF_REQUIRED_<OFFICE>=true forces 'doctor' — the strictest — even
 * over a stored 'verbal'. Then the office's stored mode; then (COMPAT) a row
 * that carries only the old boolean — true reads 'doctor', false 'off', the
 * same mapping as the migration's backfill; then the default, 'doctor'.
 */
function resolveSignoffMode(office, row) {
  if (envPins(POLICIES.signoffRequired, office)) return { value: 'doctor', source: 'env' };
  if (row && SIGNOFF_MODES.includes(row.signoff_mode)) return { value: row.signoff_mode, source: 'office' };
  if (row && typeof row.signoff_required === 'boolean') {
    return { value: row.signoff_required ? 'doctor' : 'off', source: 'office' };
  }
  return { value: SIGNOFF_MODE_DEFAULT, source: 'default' };
}

/**
 * What is in force for one office, and why. signoffRequired is DERIVED from
 * the mode (doctor / verbal -> true, off -> false, same source), so every
 * reader of it — the transition table above all — answers exactly as before
 * for an office in 'doctor' or 'off'.
 */
function resolvePolicies(office, row) {
  const out = {};
  for (const [key, policy] of Object.entries(POLICIES)) {
    if (envPins(policy, office)) out[key] = { value: policy.safe, source: 'env' };
    else if (row && typeof row[policy.column] === 'boolean') out[key] = { value: row[policy.column], source: 'office' };
    else out[key] = { value: policy.defaultValue, source: 'default' };
  }
  const mode = resolveSignoffMode(office, row);
  out.signoffMode = mode;
  out.signoffRequired = { value: mode.value !== 'off', source: mode.source };
  return out;
}

/** The effective policies for an office — what R2's transitions will consult. */
async function effectivePolicies(q, office) {
  return resolvePolicies(office, await readSettingsRow(q, office));
}

/**
 * (R5) Does this office email a referral the moment a doctor approves it?
 * The policy is read here and only here (the routes ask this, not the column).
 * Whether email is switched on at all is the caller's separate question.
 */
async function sendsOnApproval(q, office) {
  const policies = await effectivePolicies(q, office);
  return policies.autosendOnApproval.value === true;
}

/**
 * Upsert the office's stored choice; returns the stored row. `next.signoffMode`
 * is the choice; signoff_required is written in step with it (the coherence
 * CHECK, 1795100000000), so the two columns never disagree.
 */
async function upsertSettings(q, office, next, actor) {
  if (!SIGNOFF_MODES.includes(next.signoffMode)) throw new Error(`referralStore: unknown sign-off mode ${next.signoffMode}`);
  const res = await q.query(
    `INSERT INTO tc_referral_settings (office_id, signoff_required, signoff_mode, autosend_on_approval, updated_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (office_id) DO UPDATE SET signoff_required = EXCLUDED.signoff_required, signoff_mode = EXCLUDED.signoff_mode, autosend_on_approval = EXCLUDED.autosend_on_approval, updated_by = EXCLUDED.updated_by, updated_at = now() RETURNING office_id, signoff_required, signoff_mode, autosend_on_approval, updated_by, updated_at`,
    [office, next.signoffMode !== 'off', next.signoffMode, next.autosendOnApproval, actor]
  );
  return res.rows[0] || null;
}

// ── R2 (item 53): referral records and their transitions ────────────────────

const REFERRAL_COLS = [
  'referral_id',
  'office_id',
  'od_patient_id',
  'patient_name',
  'tc_case_id',
  'source_kind',
  'source_ref',
  'referring_provider',
  'directory_entry_id',
  'specialty',
  'reason',
  'teeth',
  'urgency',
  'narrative',
  'status',
  'status_changed_at',
  'status_changed_by',
  'created_by',
  'created_at',
  'updated_at',
  // R6 (item 56, 1792000000000)
  'doctor_note',
  // R5b (1792500000000)
  'scheduled_date',
  // The reason in plain words, for the patient's email only (1792600000000)
  'patient_reason',
  // RF-2 (1796100000000): which asked-for items were confirmed. Never sent.
  'requested_items_confirmed',
];

const EVENT_COLS = [
  'event_id',
  'office_id',
  'referral_id',
  'from_status',
  'to_status',
  'actor',
  'at',
  'note',
  'verb',
  // R6.9 (1793100000000): set only on a `correspondence` row.
  'correspondence_direction',
  'correspondence_party',
  'correspondence_channel',
  // R6.10 (1793200000000): set only on a `chart_note_written` row.
  'chart_note_milestone',
  'chart_note_commlog_num',
  'chart_note_comm_type',
  // Verbal sign-off (1795100000000): set only on a recorded verbal approve / decline / return.
  'verbal_provider_id',
  'verbal_provider_name',
  // RF-1b (1795700000000): set only on a mark_sent row where staff said how it went.
  'sent_method',
];

/** jsonb teeth: pg returns the value; a fake may hold the JSON text. */
function teethOf(v) {
  if (typeof v === 'string') {
    try {
      return JSON.parse(v);
    } catch {
      return [];
    }
  }
  return v ?? [];
}

/** One row → the contract's TcReferral. `practiceName` from the directory, for display. */
function toReferral(r, practiceName = null, events = undefined) {
  const out = {
    referralId: String(r.referral_id),
    officeId: r.office_id,
    odPatientId: Number(r.od_patient_id),
    patientName: r.patient_name,
    tcCaseId: r.tc_case_id ? String(r.tc_case_id) : null,
    sourceKind: r.source_kind,
    sourceRef: r.source_ref ?? '',
    referringProvider: r.referring_provider ?? '',
    directoryEntryId: r.directory_entry_id ? String(r.directory_entry_id) : null,
    practiceName,
    specialty: r.specialty ?? '',
    reason: r.reason ?? '',
    teeth: teethOf(r.teeth),
    urgency: r.urgency,
    narrative: r.narrative ?? '',
    status: r.status,
    statusChangedAt: iso(r.status_changed_at),
    statusChangedBy: r.status_changed_by,
    createdBy: r.created_by,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    doctorNote: r.doctor_note ?? null,
    scheduledDate: isoDate(r.scheduled_date),
    patientReason: r.patient_reason ?? null,
    // RF-2: the specialist's live list is joined in by the caller
    // (withDirectory); the confirmed list is the row's own.
    requestedItems: [],
    requestedItemsConfirmed: itemsOf(r.requested_items_confirmed),
  };
  if (events) {
    out.events = events;
    out.returned = contract.referralLastReturn(events);
    // R5: only an approved referral can be (re)sent, so only it carries one.
    out.sendProblem = r.status === 'approved' ? contract.referralLastSendProblem(events) : null;
  }
  return out;
}

function toEvent(e) {
  return {
    eventId: String(e.event_id),
    fromStatus: e.from_status ?? null,
    toStatus: e.to_status,
    actor: e.actor,
    at: iso(e.at),
    note: e.note ?? '',
    verb: e.verb ?? null,
    correspondence:
      e.verb === 'correspondence' && e.correspondence_direction && e.correspondence_party && e.correspondence_channel
        ? { direction: e.correspondence_direction, party: e.correspondence_party, channel: e.correspondence_channel }
        : null,
    chartNote:
      e.verb === 'chart_note_written' && e.chart_note_milestone && e.chart_note_commlog_num != null && e.chart_note_comm_type != null
        ? { milestone: e.chart_note_milestone, commLogNum: Number(e.chart_note_commlog_num), commType: Number(e.chart_note_comm_type) }
        : null,
    // Verbal sign-off: present ONLY on a recorded verbal OK, so every other
    // event (and every doctor-mode answer) reads exactly as it did before.
    ...(e.verbal_provider_id && e.verbal_provider_name
      ? { verbal: { providerId: String(e.verbal_provider_id), providerName: e.verbal_provider_name } }
      : {}),
    // RF-1b: likewise present ONLY on a mark_sent that said how it went.
    ...(e.verb === 'mark_sent' && e.sent_method ? { sentMethod: e.sent_method } : {}),
  };
}

async function findReferral(q, office, referralId) {
  const res = await q.query(
    `SELECT ${REFERRAL_COLS.join(', ')} FROM tc_referrals WHERE office_id = $1 AND referral_id = $2`,
    [office, referralId]
  );
  return res.rows[0] || null;
}

/**
 * The office's referrals, newest first, narrowed by any of: a case, a source
 * (kind + ref), a status. Every filter is a parameter.
 */
async function listReferrals(q, office, { caseId = null, sourceKind = null, sourceRef = null, status = null, oldestFirst = false } = {}) {
  const where = ['office_id = $1'];
  const values = [office];
  if (caseId) {
    values.push(caseId);
    where.push(`tc_case_id = $${values.length}`);
  }
  if (sourceKind) {
    values.push(sourceKind);
    where.push(`source_kind = $${values.length}`);
  }
  if (sourceRef) {
    values.push(sourceRef);
    where.push(`source_ref = $${values.length}`);
  }
  if (status) {
    values.push(status);
    where.push(`status = $${values.length}`);
  }
  const res = await q.query(
    `SELECT ${REFERRAL_COLS.join(', ')} FROM tc_referrals WHERE ${where.join(' AND ')} ORDER BY created_at ${oldestFirst ? 'ASC' : 'DESC'} LIMIT 200`,
    values
  );
  return res.rows;
}

/**
 * The display half of each directory entry named by these rows — its
 * practice_name and (RF-2) what it asks for — in ONE office-scoped query, no
 * JOIN. Map entry_id → { practiceName, requestedItems }.
 */
async function directoryDisplay(q, office, rows) {
  const ids = [...new Set(rows.map((r) => r.directory_entry_id).filter(Boolean).map(String))];
  if (ids.length === 0) return new Map();
  const res = await q.query(
    'SELECT entry_id, practice_name, requested_items FROM tc_referral_directory WHERE office_id = $1 AND entry_id = ANY($2)',
    [office, ids]
  );
  return new Map(
    res.rows.map((r) => [String(r.entry_id), { practiceName: r.practice_name, requestedItems: itemsOf(r.requested_items) }])
  );
}

/** practice_name for each directory entry id named by these rows (the same one query). */
async function practiceNames(q, office, rows) {
  const display = await directoryDisplay(q, office, rows);
  return new Map([...display].map(([id, d]) => [id, d.practiceName]));
}

/**
 * One row → TcReferral with its directory entry's display half (from
 * directoryDisplay): the practice name and, RF-2, what it asks for NOW.
 */
function toReferralWithDirectory(r, display, events = undefined) {
  const d = r.directory_entry_id ? display.get(String(r.directory_entry_id)) : undefined;
  const out = toReferral(r, d ? d.practiceName : null, events);
  out.requestedItems = d ? d.requestedItems : [];
  return out;
}

async function listEvents(q, office, referralId) {
  const res = await q.query(
    `SELECT ${EVENT_COLS.join(', ')} FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2 ORDER BY at ASC`,
    [office, referralId]
  );
  return res.rows.map(toEvent);
}

/** Insert a draft, then READ IT BACK. The id is minted here so the read can name it. */
async function insertReferral(q, f) {
  const referralId = randomUUID();
  const cols = [
    'referral_id',
    'office_id',
    'od_patient_id',
    'patient_name',
    'tc_case_id',
    'source_kind',
    'source_ref',
    'referring_provider',
    'directory_entry_id',
    'specialty',
    'reason',
    'teeth',
    'urgency',
    'narrative',
    'requested_items_confirmed',
    'status',
    'status_changed_at',
    'status_changed_by',
    'created_by',
  ];
  const vals = [
    referralId,
    f.office,
    f.odPatientId,
    f.patientName,
    f.tcCaseId,
    f.sourceKind,
    f.sourceRef,
    f.input.referringProvider,
    f.input.directoryEntryId,
    f.input.specialty,
    f.input.reason,
    JSON.stringify(f.input.teeth),
    f.input.urgency,
    f.input.narrative,
    // RF-2: the route has already checked these against the chosen entry.
    f.input.requestedItemsConfirmed ?? [],
    'draft',
    f.at,
    f.actor,
    f.actor,
  ];
  await q.query(
    `INSERT INTO tc_referrals (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
    vals
  );
  return findReferral(q, f.office, referralId);
}

/**
 * Edit a DRAFT's fields; null when it is not a draft (any more).
 * `input.requestedItemsConfirmed` (RF-2) must already be the checked list the
 * route decided to keep.
 */
async function updateDraft(q, office, referralId, input) {
  const res = await q.query(
    `UPDATE tc_referrals SET referring_provider = $4, directory_entry_id = $5, specialty = $6, reason = $7, teeth = $8, urgency = $9, narrative = $10, requested_items_confirmed = $11, updated_at = now() WHERE office_id = $1 AND referral_id = $2 AND status = $3 RETURNING ${REFERRAL_COLS.join(', ')}`,
    [
      office,
      referralId,
      'draft',
      input.referringProvider,
      input.directoryEntryId,
      input.specialty,
      input.reason,
      JSON.stringify(input.teeth),
      input.urgency,
      input.narrative,
      input.requestedItemsConfirmed ?? [],
    ]
  );
  return res.rows[0] || null;
}

/**
 * Move a referral from `from` to `to`, CONDITIONAL on it still being `from`:
 * two people acting on one referral cannot both win. null = it was not `from`.
 */
async function casStatus(q, { office, referralId, from, to, actor, at }) {
  const res = await q.query(
    `UPDATE tc_referrals SET status = $4, status_changed_at = $5, status_changed_by = $6, updated_at = now() WHERE office_id = $1 AND referral_id = $2 AND status = $3 RETURNING ${REFERRAL_COLS.join(', ')}`,
    [office, referralId, from, to, at, actor]
  );
  return res.rows[0] || null;
}

async function insertEvent(q, { office, referralId, from, to, actor, at, note, verb = null, verbal = null, sentMethod = null }) {
  if (sentMethod) {
    // RF-1b: a mark-sent that says how it went. Its own statement, so the
    // ordinary insert below stays byte-for-byte what it always was.
    await q.query(
      'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, sent_method) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
      [randomUUID(), office, referralId, from, to, actor, at, note || '', verb, sentMethod]
    );
    return;
  }
  if (verbal) {
    // Verbal sign-off: the same row, plus WHICH doctor gave the OK. `actor` is
    // the person who recorded it. A separate statement, so the ordinary insert
    // below is byte-for-byte what it always was.
    await q.query(
      'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, verbal_provider_id, verbal_provider_name) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
      [randomUUID(), office, referralId, from, to, actor, at, note || '', verb, verbal.providerId, verbal.providerName]
    );
    return;
  }
  await q.query(
    `INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [randomUUID(), office, referralId, from, to, actor, at, note || '', verb]
  );
}

/**
 * R6.9: a correspondence row — staff's record of a contact outside the app.
 * The status does not move (from = to = `status`, which the caller read under
 * the row lock); the database pins that, the vocabulary and the note's length.
 */
async function insertCorrespondenceEvent(q, { office, referralId, status, actor, at, note, direction, party, channel }) {
  await q.query(
    'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, correspondence_direction, correspondence_party, correspondence_channel) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
    [randomUUID(), office, referralId, status, status, actor, at, note, 'correspondence', direction, party, channel]
  );
}

/**
 * R6.10: a chart note row — a milestone's note was written to the patient's
 * Open Dental chart. The status does not move (from = to = `status`, read
 * under the row lock); `note` is the exact text written. The database pins
 * from = to, the milestone vocabulary, and one row per milestone.
 */
async function insertChartNoteEvent(q, { office, referralId, status, actor, at, note, milestone, commLogNum, commType }) {
  await q.query(
    'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, chart_note_milestone, chart_note_commlog_num, chart_note_comm_type) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
    [randomUUID(), office, referralId, status, status, actor, at, note, 'chart_note_written', milestone, commLogNum, commType]
  );
}

/** R6.10: the chosen directory entry's specialist name, or null (detail read; one query). */
async function specialistName(q, office, row) {
  if (!row.directory_entry_id) return null;
  const res = await q.query('SELECT specialist_name FROM tc_referral_directory WHERE office_id = $1 AND entry_id = $2', [
    office,
    String(row.directory_entry_id),
  ]);
  const name = res.rows[0] ? String(res.rows[0].specialist_name ?? '').trim() : '';
  return name || null;
}

// ── R6 (item 56): field edits, the hub ──────────────────────────────────────

/** The fields the two R6 edit surfaces may change → their columns. */
const FIELD_COLUMNS = [
  ['directoryEntryId', 'directory_entry_id'],
  // Provider directory: a pick (its display name) or "Other" free text.
  ['referringProvider', 'referring_provider'],
  ['urgency', 'urgency'],
  ['reason', 'reason'],
  ['teeth', 'teeth'],
  ['doctorNote', 'doctor_note'],
  ['patientReason', 'patient_reason'],
  // RF-2: never sent by a client here — set only when a specialist change
  // prunes the confirmed list to what the new specialist asks for.
  ['requestedItemsConfirmed', 'requested_items_confirmed'],
];

/**
 * Change some of a referral's fields, CONDITIONAL on its status still being
 * `status` — an edit cannot race a transition (the loser of the race gets
 * null and a 409). Only the fields present in `fields` are written.
 */
async function updateFields(q, { office, referralId, status, fields }) {
  const sets = [];
  const values = [office, referralId, status];
  for (const [key, col] of FIELD_COLUMNS) {
    if (fields[key] === undefined) continue;
    values.push(key === 'teeth' ? JSON.stringify(fields[key]) : fields[key]);
    sets.push(`${col} = $${values.length}`);
  }
  if (sets.length === 0) throw new Error('updateFields: nothing to write');
  const res = await q.query(
    `UPDATE tc_referrals SET ${sets.join(', ')}, updated_at = now() WHERE office_id = $1 AND referral_id = $2 AND status = $3 RETURNING ${REFERRAL_COLS.join(', ')}`,
    values
  );
  return res.rows[0] || null;
}

/**
 * The hub: every referral for the office, newest status change first,
 * narrowed by any of status / specialist / source / "sat at least N days".
 * Every filter is a parameter. `before` is an ISO instant (now − N days).
 */
async function listHub(q, office, { status = null, directoryEntryId = null, sourceKind = null, before = null } = {}) {
  const where = ['office_id = $1'];
  const values = [office];
  if (status) {
    values.push(status);
    where.push(`status = $${values.length}`);
  }
  if (directoryEntryId) {
    values.push(directoryEntryId);
    where.push(`directory_entry_id = $${values.length}`);
  }
  if (sourceKind) {
    values.push(sourceKind);
    where.push(`source_kind = $${values.length}`);
  }
  if (before) {
    values.push(before);
    where.push(`status_changed_at <= $${values.length}`);
  }
  const res = await q.query(
    `SELECT ${REFERRAL_COLS.join(', ')} FROM tc_referrals WHERE ${where.join(' AND ')} ORDER BY status_changed_at DESC LIMIT 500`,
    values
  );
  return res.rows;
}

/**
 * referral id → how many files STAFF attached (one query, counted here; no
 * GROUP BY). SP-1b: the specialist's files are not counted — they never fill
 * the staff cap this number is shown against.
 */
async function attachmentCounts(q, office, referralIds) {
  const ids = [...new Set(referralIds.map(String))];
  if (ids.length === 0) return new Map();
  const res = await q.query(
    'SELECT referral_id, source FROM tc_referral_attachments WHERE office_id = $1 AND referral_id = ANY($2)',
    [office, ids]
  );
  const out = new Map();
  for (const r of res.rows) {
    if (r.source === 'specialist_page') continue;
    out.set(String(r.referral_id), (out.get(String(r.referral_id)) || 0) + 1);
  }
  return out;
}

/**
 * referral id → the doctor's open question, for the DRAFTS among `rows` (only
 * a draft can carry one). One query over their events, oldest first.
 */
async function openReturns(q, office, rows) {
  const ids = rows.filter((r) => r.status === 'draft').map((r) => String(r.referral_id));
  if (ids.length === 0) return new Map();
  const res = await q.query(
    `SELECT ${EVENT_COLS.join(', ')} FROM tc_referral_events WHERE office_id = $1 AND referral_id = ANY($2) ORDER BY at ASC`,
    [office, ids]
  );
  const byId = new Map();
  for (const e of res.rows) {
    const k = String(e.referral_id);
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k).push(toEvent(e));
  }
  const out = new Map();
  for (const [k, events] of byId) {
    const ret = contract.referralLastReturn(events);
    if (ret) out.set(k, ret);
  }
  return out;
}

// ── R5: the email send ──────────────────────────────────────────────────────

/**
 * entry id → its email, for the directory entries these rows name, when the
 * stored value is usable (the directory's own rule). One query, no JOIN.
 */
async function directoryEmails(q, office, rows) {
  const ids = [...new Set(rows.map((r) => r.directory_entry_id).filter(Boolean).map(String))];
  if (ids.length === 0) return new Map();
  const res = await q.query(
    'SELECT entry_id, email FROM tc_referral_directory WHERE office_id = $1 AND entry_id = ANY($2)',
    [office, ids]
  );
  const out = new Map();
  for (const r of res.rows) {
    const email = typeof r.email === 'string' ? r.email.trim() : '';
    if (email && contract.DIRECTORY_EMAIL_RE.test(email)) out.set(String(r.entry_id), email);
  }
  return out;
}

/**
 * referral id → its email trouble (failed / conflict), for the APPROVED
 * referrals among `rows`. One query over their events, oldest first.
 */
async function openSendProblems(q, office, rows) {
  const ids = rows.filter((r) => r.status === 'approved').map((r) => String(r.referral_id));
  if (ids.length === 0) return new Map();
  const res = await q.query(
    `SELECT ${EVENT_COLS.join(', ')} FROM tc_referral_events WHERE office_id = $1 AND referral_id = ANY($2) ORDER BY at ASC`,
    [office, ids]
  );
  const byId = new Map();
  for (const e of res.rows) {
    const k = String(e.referral_id);
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k).push(toEvent(e));
  }
  const out = new Map();
  for (const [k, events] of byId) {
    const problem = contract.referralLastSendProblem(events);
    if (problem) out.set(k, problem);
  }
  return out;
}

/** The statuses a referral can have collected a response in: it has been sent. */
const RESPONDED_STATUSES = Object.freeze(['sent', 'acknowledged', 'patient_seen', 'closed']);

/**
 * referral id → { received, patientEmail, viewed, findings, lastCorrespondence, quiet }:
 *   - for the rows that have been sent, the specialist's receipt and the
 *     patient email's outcome since the latest send (contract.referralResponses);
 *   - (R6.9) for every row, the latest correspondence staff logged
 *     (contract.referralLastCorrespondence) — it can be logged at any status
 *     but a draft, and a referral sent back to draft keeps what was logged;
 *   - (RF-1c) for a row in `sent`, whether it is QUIET at `now` — nothing
 *     back for REFERRAL_QUIET_DAYS (contract.referralQuiet); null otherwise.
 * Read only, ONE query over the rows' events, for the hub's and the case /
 * checkout lists' cards.
 */
async function responseSignals(q, office, rows, now = new Date()) {
  const ids = rows.map((r) => String(r.referral_id));
  if (ids.length === 0) return new Map();
  const responded = new Set(rows.filter((r) => RESPONDED_STATUSES.includes(r.status)).map((r) => String(r.referral_id)));
  const res = await q.query(
    `SELECT ${EVENT_COLS.join(', ')} FROM tc_referral_events WHERE office_id = $1 AND referral_id = ANY($2) ORDER BY at ASC`,
    [office, ids]
  );
  const byId = new Map();
  for (const e of res.rows) {
    const k = String(e.referral_id);
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k).push(toEvent(e));
  }
  const out = new Map();
  for (const [k, events] of byId) {
    const responses = responded.has(k) ? contract.referralResponses(events) : { received: null, patientEmail: null };
    // SP-1a: the first secure-page view since the send (only a sent referral can have one).
    const viewed = responded.has(k) ? contract.referralViewed(events) : null;
    // SP-1b: the latest findings the specialist sent from the page since the send.
    const findings = responded.has(k) ? contract.referralFindings(events) : null;
    out.set(k, { ...responses, viewed, findings, lastCorrespondence: contract.referralLastCorrespondence(events), quiet: null });
  }
  // RF-1c: every row in `sent`, with or without history rows (a pre-R6 row may have none).
  for (const r of rows) {
    if (r.status !== 'sent') continue;
    const k = String(r.referral_id);
    const quiet = contract.referralQuiet(
      { status: r.status, statusChangedAt: iso(r.status_changed_at) },
      (byId.get(k) || []).map((e) => ({ verb: e.verb, at: e.at })),
      now
    );
    if (!quiet) continue;
    const prev = out.get(k) || { received: null, patientEmail: null, viewed: null, findings: null, lastCorrespondence: null };
    out.set(k, { ...prev, quiet });
  }
  return out;
}

/**
 * Forget a claim older than `staleBefore` (an ISO instant): the request that
 * took it died without releasing it. A live send never runs that long.
 */
async function releaseStaleSendClaim(q, { office, referralId, staleBefore }) {
  const res = await q.query(
    'UPDATE tc_referrals SET send_attempt_id = $3, send_attempt_at = $4 WHERE office_id = $1 AND referral_id = $2 AND send_attempt_at < $5',
    [office, referralId, null, null, staleBefore]
  );
  return res.rowCount || 0;
}

/**
 * CLAIM the referral for one email attempt, conditional on it being approved
 * and unclaimed: of two clicks (or a click and an auto-send), exactly one
 * UPDATE matches. true = this attempt holds it.
 */
async function claimSend(q, { office, referralId, attemptId, at }) {
  const res = await q.query(
    'UPDATE tc_referrals SET send_attempt_id = $4, send_attempt_at = $5 WHERE office_id = $1 AND referral_id = $2 AND status = $3 AND send_attempt_id IS NULL RETURNING referral_id',
    [office, referralId, 'approved', attemptId, at]
  );
  return res.rows.length === 1;
}

/** Let go of THIS attempt's claim (a no-op if it is no longer ours). */
async function releaseSendClaim(q, { office, referralId, attemptId }) {
  await q.query(
    'UPDATE tc_referrals SET send_attempt_id = $4, send_attempt_at = $5 WHERE office_id = $1 AND referral_id = $2 AND send_attempt_id = $3',
    [office, referralId, attemptId, null, null]
  );
}

/**
 * approved → sent, and the claim released in the same statement, CONDITIONAL
 * on the referral still being approved AND still held by this attempt. null =
 * it moved (or lost the claim) while the email was going out.
 */
async function finishSend(q, { office, referralId, attemptId, to, actor, at }) {
  const res = await q.query(
    `UPDATE tc_referrals SET status = $5, status_changed_at = $6, status_changed_by = $7, send_attempt_id = $8, send_attempt_at = $9, updated_at = now() WHERE office_id = $1 AND referral_id = $2 AND status = $3 AND send_attempt_id = $4 RETURNING ${REFERRAL_COLS.join(', ')}`,
    [office, referralId, 'approved', attemptId, to, at, actor, null, null]
  );
  return res.rows[0] || null;
}

/**
 * A history row for an email: `send` and `send_conflict` carry which email
 * (ACS id), to whom, and its unsubscribe link's hash; `send_failed` carries
 * none of them (the database pins this).
 *
 * (AT-0) `letterSnapshot` is what the recipient read — { audience, subject,
 * text, after? } — frozen onto the row that records the email going out. It
 * never holds a link token or the unsubscribe URL (see the migration
 * 1794300000000_at0_note_history.js). Write-once: set here, at INSERT, and a
 * trigger refuses any later change. Only referralSend.js passes one.
 */
async function insertSendEvent(
  q,
  {
    office,
    referralId,
    from,
    to,
    actor,
    at,
    note,
    verb,
    acsMessageId = null,
    recipientAddress = null,
    unsubscribeTokenHash = null,
    letterSnapshot = null,
  }
) {
  await q.query(
    'INSERT INTO tc_referral_events (event_id, office_id, referral_id, from_status, to_status, actor, at, note, verb, acs_message_id, recipient_address, unsubscribe_token_hash, letter_snapshot) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)',
    [
      randomUUID(),
      office,
      referralId,
      from,
      to,
      actor,
      at,
      note || '',
      verb,
      acsMessageId,
      recipientAddress,
      unsubscribeTokenHash,
      letterSnapshot == null ? null : JSON.stringify(letterSnapshot),
    ]
  );
}

// ── R5b: the links in a sent email ──────────────────────────────────────────

const LINK_TOKEN_COLS = ['token_hash', 'office_id', 'referral_id', 'audience', 'purpose', 'created_at', 'expires_at', 'used_at'];

/**
 * Store the links of ONE sent email, by hash only (the tokens are in the
 * email and nowhere else). Called inside the transaction that records the
 * email, so a link exists exactly when its email is on the record.
 * @param {{ query: Function }} q
 * @param {{ office: string, referralId: string, audience: 'specialist'|'patient',
 *           links: Array<{ hash: string, purpose: 'received'|'scheduled' }>, at: string, expiresAt: string }} input
 */
async function insertLinkTokens(q, { office, referralId, audience, links, at, expiresAt }) {
  for (const link of links) {
    await q.query(
      'INSERT INTO tc_referral_link_tokens (token_hash, office_id, referral_id, audience, purpose, created_at, expires_at, used_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [link.hash, office, referralId, audience, link.purpose, at, expiresAt, null]
    );
  }
}

/** The token row for a hash, whatever its state, or null. */
async function findLinkToken(q, hash) {
  const res = await q.query(`SELECT ${LINK_TOKEN_COLS.join(', ')} FROM tc_referral_link_tokens WHERE token_hash = $1`, [hash]);
  return res.rows.length === 1 ? res.rows[0] : null;
}

/**
 * USE a token: conditional on it being unused and unexpired at `at`. Of two
 * clicks exactly one UPDATE matches. null = unknown, used or expired (the
 * caller cannot tell which, and does not need to).
 */
async function consumeLinkToken(q, { hash, at }) {
  const res = await q.query(
    `UPDATE tc_referral_link_tokens SET used_at = $2 WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $3 RETURNING ${LINK_TOKEN_COLS.join(', ')}`,
    [hash, at, at]
  );
  return res.rows.length === 1 ? res.rows[0] : null;
}

/** Record the appointment date someone gave from a link ('YYYY-MM-DD'). */
async function setScheduledDate(q, { office, referralId, date }) {
  await q.query('UPDATE tc_referrals SET scheduled_date = $3, updated_at = now() WHERE office_id = $1 AND referral_id = $2', [
    office,
    referralId,
    date,
  ]);
}

// ── Manual moves: cancel after send, delete a never-sent draft ─────────────

/**
 * How long an email claim is taken to be live. MIRRORS referralSend.js's
 * CLAIM_STALE_MS (a test pins them equal): the moves may not require the send
 * module (the messaging-gateway pin), so the number lives here as well.
 */
const SEND_CLAIM_STALE_MS = 5 * 60 * 1000;

/** Is an email for this referral (probably) going out right now? `claim` from lockSendClaim. */
function sendClaimIsLive(claim, now) {
  if (claim.send_attempt_id == null) return false;
  if (claim.send_attempt_at == null) return true;
  return new Date(claim.send_attempt_at).getTime() >= now.getTime() - SEND_CLAIM_STALE_MS;
}

/** The instant before which a claim is stale, for releaseStaleSendClaim. */
function sendClaimStaleBefore(now) {
  return new Date(now.getTime() - SEND_CLAIM_STALE_MS).toISOString();
}

/**
 * The referral's email claim (R5's send_attempt_id / _at), locked FOR UPDATE
 * so a cancel or a delete and a send cannot interleave. null = no such row.
 */
async function lockSendClaim(q, office, referralId) {
  const res = await q.query(
    'SELECT referral_id, status, send_attempt_id, send_attempt_at FROM tc_referrals WHERE office_id = $1 AND referral_id = $2 FOR UPDATE',
    [office, referralId]
  );
  return res.rows[0] || null;
}

/**
 * casStatus, and ALSO conditional on no email claim being held: of a cancel
 * and a send's claim, exactly one wins. null = it was not `from`, or a send
 * claimed it.
 */
async function casStatusUnclaimed(q, { office, referralId, from, to, actor, at }) {
  const res = await q.query(
    `UPDATE tc_referrals SET status = $4, status_changed_at = $5, status_changed_by = $6, updated_at = now() WHERE office_id = $1 AND referral_id = $2 AND status = $3 AND send_attempt_id IS NULL RETURNING ${REFERRAL_COLS.join(', ')}`,
    [office, referralId, from, to, at, actor]
  );
  return res.rows[0] || null;
}

/** Forget every link token of a referral (cancel): an emailed link then opens the neutral page. */
async function deleteLinkTokens(q, office, referralId) {
  const res = await q.query('DELETE FROM tc_referral_link_tokens WHERE office_id = $1 AND referral_id = $2', [office, referralId]);
  return res.rowCount || 0;
}

/** The verbs on a referral's history — all the delete rule reads. */
async function eventVerbs(q, office, referralId) {
  const res = await q.query('SELECT verb FROM tc_referral_events WHERE office_id = $1 AND referral_id = $2', [office, referralId]);
  return res.rows.map((r) => ({ verb: r.verb ?? null }));
}

/** The storage keys of a referral's attachments (server-side only; never sent to a client). */
async function attachmentBlobKeys(q, office, referralId) {
  const res = await q.query('SELECT blob_key FROM tc_referral_attachments WHERE office_id = $1 AND referral_id = $2', [
    office,
    referralId,
  ]);
  return res.rows.map((r) => String(r.blob_key));
}

/**
 * Delete a DRAFT, conditional on it still being a draft with no email claim.
 * The rows hanging off it go with it: ON DELETE CASCADE in Postgres, and the
 * explicit deletes after (no-ops there) say so in code. false = it was not a
 * draft any more; nothing was deleted.
 */
async function deleteDraftReferral(q, office, referralId) {
  const res = await q.query(
    'DELETE FROM tc_referrals WHERE office_id = $1 AND referral_id = $2 AND status = $3 AND send_attempt_id IS NULL RETURNING referral_id',
    [office, referralId, 'draft']
  );
  if (res.rows.length !== 1) return false;
  // (SP-1a) A draft never had a secure page link (only a send mints one), but
  // a draft can be one again after a reopen, so it goes the same way.
  await deletePageTokens(q, office, referralId);
  for (const table of ['tc_referral_events', 'tc_referral_attachments', 'tc_referral_link_tokens']) {
    await q.query(`DELETE FROM ${table} WHERE office_id = $1 AND referral_id = $2`, [office, referralId]);
  }
  return true;
}

/**
 * (SP-1a) Forget every secure page link of a referral (cancel): an emailed
 * "View referral securely" link then opens the neutral page. Its codes go with
 * it (ON DELETE CASCADE in Postgres; deleted explicitly too, for the in-memory
 * store). Sessions are not tied to a referral and stay; they open nothing that
 * is not a live token.
 */
async function deletePageTokens(q, office, referralId) {
  const res = await q.query('SELECT token_hash FROM tc_referral_page_tokens WHERE office_id = $1 AND referral_id = $2', [
    office,
    referralId,
  ]);
  for (const r of res.rows) {
    await q.query('DELETE FROM tc_referral_page_codes WHERE token_hash = $1', [r.token_hash]);
  }
  const del = await q.query('DELETE FROM tc_referral_page_tokens WHERE office_id = $1 AND referral_id = $2', [office, referralId]);
  return del.rowCount || 0;
}

/**
 * (SP-1a) Store the secure page link of ONE sent email, by hash only, with
 * the address it went to (lowercased). Called inside the transaction that
 * records the email.
 * @param {{ query: Function }} q
 * @param {{ hash: string, office: string, referralId: string, recipient: string, at: string, expiresAt: string }} input
 */
async function insertPageToken(q, { hash, office, referralId, recipient, at, expiresAt }) {
  await q.query(
    'INSERT INTO tc_referral_page_tokens (token_hash, office_id, referral_id, recipient_address, created_at, expires_at, first_viewed_at, locked_until) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [hash, office, referralId, String(recipient).toLowerCase(), at, expiresAt, null, null]
  );
}

module.exports = {
  SEND_CLAIM_STALE_MS,
  sendClaimIsLive,
  sendClaimStaleBefore,
  lockSendClaim,
  casStatusUnclaimed,
  deleteLinkTokens,
  deletePageTokens,
  insertPageToken,
  eventVerbs,
  attachmentBlobKeys,
  deleteDraftReferral,
  insertLinkTokens,
  findLinkToken,
  consumeLinkToken,
  setScheduledDate,
  DIRECTORY_COLS,
  POLICIES,
  SIGNOFF_MODES,
  resolveSignoffMode,
  sendsOnApproval,
  directoryEmails,
  openSendProblems,
  responseSignals,
  releaseStaleSendClaim,
  claimSend,
  releaseSendClaim,
  finishSend,
  insertSendEvent,
  toEntry,
  listDirectory,
  findEntry,
  insertEntry,
  updateEntry,
  entryInUse,
  deleteEntry,
  readSettingsRow,
  resolvePolicies,
  effectivePolicies,
  upsertSettings,
  REFERRAL_COLS,
  EVENT_COLS,
  toReferral,
  findReferral,
  listReferrals,
  practiceNames,
  directoryDisplay,
  toReferralWithDirectory,
  itemsOf,
  listEvents,
  insertReferral,
  updateDraft,
  casStatus,
  insertEvent,
  insertCorrespondenceEvent,
  insertChartNoteEvent,
  specialistName,
  FIELD_COLUMNS,
  updateFields,
  listHub,
  attachmentCounts,
  openReturns,
};
