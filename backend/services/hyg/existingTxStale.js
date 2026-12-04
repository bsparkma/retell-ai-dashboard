'use strict';

/**
 * WHICH STAGED WRITES NO LONGER SAY WHAT WAS ANSWERED — server-side, by digest.
 *
 * The note and the Router print the existing-treatment answers (Slice 2b), and
 * each carries `existingTxDigest`: a hash of exactly the lines it printed. A
 * disposition saved after staging changes what those lines WOULD say, so the
 * staged words are out of date. sendVisit already refuses such a row with
 * PREVIEW_CHANGED; this is the same comparison made EARLIER, so the tray can say
 * so the moment the answer is saved instead of when the hygienist presses Send.
 *
 * THE SAME FUNCTION AS THE SEND. `staleReason` below is what the tray's flag
 * AND sendVisit.checkStagedCurrent both call, over `existingTxStore.loadForSend`
 * — the stored rows and the plan the server last read. A flag computed any
 * other way could disagree with the refusal it predicts.
 *
 * NEVER CLIENT INFERENCE. The client cannot know the digest: it is a property of
 * the server's composition. It only reads the boolean (and reason) this attaches.
 *
 * Which rows: `note`, `router` and `tc-handoff` in `Staged` or `Failed` — the
 * states whose stored words will still be sent (a Failed row's Retry re-sends
 * them). Sending and Written rows are history.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CHECKOUT V2: TWO MORE REASONS, AND ONLY TWO
 * ═════════════════════════════════════════════════════════════════════════════
 *   medical_history  the NOTE prints the medical-history answer; its payload
 *                    carries `medicalHistoryDigest` of that one line.
 *   handoff          the TC HANDOFF's preview now prints what TC receives (the
 *                    items, the existing answers, the records, the collect
 *                    list). It is checked by RECOMPOSING it from what is stored
 *                    now and comparing the fingerprint with the stored preview:
 *                    nothing in that preview depends on who is looking or on
 *                    the clock, so "would it print differently" is exact.
 *   additional_notes  (HN-2) the NOTE prints the Additional notes box; its
 *                    payload carries `additionalNotesDigest` of those lines,
 *                    the medical-history digest's twin.
 *   note_template  (TE-1) the NOTE was composed from the office's note
 *                    template; its payload carries `noteTemplateRef`
 *                    (`<visitType>:v<N>`, absent for the shipped template).
 *                    A template saved, restored, reset or copied in after the
 *                    note was staged makes it out of date — the send refuses
 *                    PREVIEW_CHANGED rather than send words composed from a
 *                    template the office has since replaced. Checked only when
 *                    the caller passes the CURRENT ref (both callers do).
 *   note_fields    the NOTE prints the slip's ordinary answers — the visit
 *                    type, the graded rows, patient concerns, findings, RTC,
 *                    Done today, X-rays and PA details, products, the recall
 *                    interval, perio chart updated, SRP quads; on the generic
 *                    note, every line of the slip. Its payload carries
 *                    `noteFieldsDigest` (stagedWriteComposer.noteFieldsDigest,
 *                    the one function that says what is in it). An answer
 *                    saved after the note was staged makes it out of date, so
 *                    the send refuses PREVIEW_CHANGED rather than send the
 *                    words she approved without her later edit. A row staged
 *                    before the digest existed carries none and stays current.
 * The flag keeps its old name, `existingTxStale`; `staleReason` says which.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE ORDER OF REASONS, AND WHY note_fields IS LAST
 * ═════════════════════════════════════════════════════════════════════════════
 * existing_tx, medical_history, additional_notes, note_template, note_fields.
 * One reason is reported, the first that applies. `note_fields` was added after
 * the other four and is checked after them, so every case that had a reason
 * before it existed reports the SAME reason now; it is only ever the answer
 * where the answer used to be "current". The five are independent — none of the
 * other four changes the slip digest, and it changes none of theirs — so the
 * order only decides which is named when two changed at once. Whichever is
 * named, the remedy is the same: stage the note again.
 *
 * NOT COVERED, AND SAID SO: the ROUTER prints the same slip and the treatment
 * identified today, and the NOTE prints the treatment identified today; neither
 * is checked against those here. Only the existing-treatment answers are, for
 * both. The TC handoff is checked whole (above).
 */

const contract = require('../../hyg/contract.gen.cjs');
const existingTxStore = require('./existingTxStore');
const composer = require('./stagedWriteComposer');
const noteTemplateStore = require('./noteTemplateStore');
const visitStore = require('./visitStore');

const CARRIER_KINDS = Object.freeze(['note', 'router', 'tc-handoff']);
const STALE_STATES = Object.freeze(['Staged', 'Failed']);

/**
 * Why ONE staged write's stored words are out of date, or null when current.
 *
 * @param {{ kind: string, existingTxDigest: string|null, medicalHistoryDigest: string|null,
 *           additionalNotesDigest?: string|null, noteTemplateRef?: string|null,
 *           noteFieldsDigest?: string|null,
 *           preview: string[] }} row  the stored row's digests and preview
 * @param {{ visit: Record<string, any>, existingTx: object, noteTemplateRef?: string|null }} ctx
 *   the visit as stored now (slip and items), existingTxStore.loadForSend's
 *   answer, and (TE-1) the CURRENT note template ref — currentNoteTemplateRef
 * @returns {'existing_tx'|'medical_history'|'handoff'|'additional_notes'|'note_template'|'note_fields'|null}
 */
function staleReason(row, { visit, existingTx, noteTemplateRef }) {
  if (row.kind === 'note' || row.kind === 'router') {
    if ((row.existingTxDigest || null) !== composer.existingTxDigest(row.kind, existingTx)) {
      return 'existing_tx';
    }
    if (row.kind === 'note' && (row.medicalHistoryDigest || null) !== composer.medicalHistoryDigest(visit.slip)) {
      return 'medical_history';
    }
    // HN-2: the Additional notes box, the note only. A row staged before the
    // box existed carries no digest and stays current while the box is empty.
    if (row.kind === 'note' && (row.additionalNotesDigest || null) !== composer.additionalNotesDigest(visit.slip)) {
      return 'additional_notes';
    }
    // TE-1: the office's note template. A row staged before TE-1, or on the
    // shipped template, carries no ref and stays current while the office has
    // no saved version for that visit type.
    if (
      row.kind === 'note' &&
      noteTemplateRef !== undefined &&
      (row.noteTemplateRef || null) !== (noteTemplateRef || null)
    ) {
      return 'note_template';
    }
    // The slip's ordinary answers, the note only, and LAST (see the header). A
    // row staged before this digest existed carries none and stays current —
    // its words are still the words she approved, and nothing recorded which
    // answers they were composed from.
    if (
      row.kind === 'note' &&
      typeof row.noteFieldsDigest === 'string' &&
      row.noteFieldsDigest !== '' &&
      row.noteFieldsDigest !== composer.noteFieldsDigest(visit.slip)
    ) {
      return 'note_fields';
    }
    return null;
  }
  if (row.kind === 'tc-handoff') {
    const now = composer.compose('tc-handoff', {
      visit,
      items: Array.isArray(visit.items) ? visit.items : [],
      existingTx,
    });
    // Nothing to hand off any more is out of date too: the staged words would
    // describe a handoff the send will now refuse.
    if (!now || !Array.isArray(now.preview)) return 'handoff';
    const stored = Array.isArray(row.preview) ? row.preview : [];
    return visitStore.fingerprintPreview(stored) === visitStore.fingerprintPreview(now.preview)
      ? null
      : 'handoff';
  }
  return null;
}

/**
 * TE-1: the ref of the note template this visit's note would be composed from
 * NOW — null for the shipped template (or no visit type), `<visitType>:v<N>`
 * for an office version, `<visitType>:invalid` for an unusable one (which never
 * equals a stored ref, so a note staged before it went bad reads out of date
 * and its send is refused).
 *
 * @param {{ query: Function }} pool
 * @param {string} office the visit's own office
 * @param {Record<string, any>} visit
 * @returns {Promise<string|null>}
 */
async function currentNoteTemplateRef(pool, office, visit) {
  const visitType = visit && visit.slip ? visit.slip.visitType : null;
  if (!contract.VISIT_TYPES.includes(visitType)) return null;
  return noteTemplateStore.templateRef(await noteTemplateStore.effectiveTemplate(pool, office, visitType));
}

/**
 * The out-of-date kinds for this visit, and why.
 *
 * @param {import('pg').Pool} pool
 * @param {Record<string, any>} visit  the stored visit (getVisit): slip, items, stagedWrites
 * @returns {Promise<Map<string, string>>}
 */
async function staleKinds(pool, visit) {
  // The digests alone, not the payload: previews are the bulk of a row, and
  // the handoff's preview is already on the visit (stagedWrites).
  const staged = await pool.query(
    `SELECT kind, state, payload->>'existingTxDigest' AS existing_tx_digest,
            payload->>'medicalHistoryDigest' AS medical_history_digest,
            payload->>'additionalNotesDigest' AS additional_notes_digest,
            payload->>'noteTemplateRef' AS note_template_ref,
            payload->>'noteFieldsDigest' AS note_fields_digest
       FROM hyg_staged_write
      WHERE visit_id = $1 AND office = $2 AND kind = ANY($3::text[]) AND state = ANY($4::text[])`,
    [visit.visitId, visit.office, CARRIER_KINDS, STALE_STATES]
  );
  const carriers = staged.rows;
  /** @type {Map<string, string>} */
  const stale = new Map();
  if (carriers.length === 0) return stale;
  const existingTx = await existingTxStore.loadForSend(pool, { office: visit.office, visitId: visit.visitId });
  // TE-1: read only when a note is among the carriers.
  const noteTemplateRef = carriers.some((r) => r.kind === 'note')
    ? await currentNoteTemplateRef(pool, visit.office, visit)
    : undefined;
  const previews = new Map(
    (Array.isArray(visit.stagedWrites) ? visit.stagedWrites : []).map((w) => [w.kind, w.preview])
  );
  for (const row of carriers) {
    const reason = staleReason(
      {
        kind: row.kind,
        existingTxDigest: typeof row.existing_tx_digest === 'string' ? row.existing_tx_digest : null,
        medicalHistoryDigest: typeof row.medical_history_digest === 'string' ? row.medical_history_digest : null,
        additionalNotesDigest: typeof row.additional_notes_digest === 'string' ? row.additional_notes_digest : null,
        noteTemplateRef: typeof row.note_template_ref === 'string' ? row.note_template_ref : null,
        noteFieldsDigest: typeof row.note_fields_digest === 'string' ? row.note_fields_digest : null,
        preview: previews.get(row.kind) || [],
      },
      { visit, existingTx, noteTemplateRef }
    );
    if (reason) stale.set(row.kind, reason);
  }
  return stale;
}

/**
 * The visit with `existingTxStale` set on every staged write (false for kinds
 * that cannot go stale), and `staleReason` beside every true one. Null passes
 * through, so a route can wrap getVisit.
 *
 * @param {import('pg').Pool} pool
 * @param {Record<string, any>|null} visit
 */
async function annotate(pool, visit) {
  if (!visit || !Array.isArray(visit.stagedWrites)) return visit;
  const stale = await staleKinds(pool, visit);
  return {
    ...visit,
    // The row's OWN state must still be one that sends its stored words: the
    // visit was read in a separate statement, and a row that moved to Sending
    // in between is history, never "out of date".
    stagedWrites: visit.stagedWrites.map((w) => {
      const reason = STALE_STATES.includes(w.state) ? stale.get(w.kind) : undefined;
      return reason ? { ...w, existingTxStale: true, staleReason: reason } : { ...w, existingTxStale: false };
    }),
  };
}

module.exports = { staleKinds, staleReason, annotate, currentNoteTemplateRef, CARRIER_KINDS, STALE_STATES };
