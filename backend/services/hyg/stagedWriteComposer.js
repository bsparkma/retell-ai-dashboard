'use strict';

/**
 * What a staged write WILL say — composed on the server, from stored data.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS IS SERVER-SIDE AND PURE
 * ═════════════════════════════════════════════════════════════════════════════
 * The prototype composed the preview in the browser and stored it in a Zustand
 * store: `stage({ title, summary, preview })`. Porting that shape reproduces
 * RCM audit finding F3 — "confirm gates client-side only; submit paths never
 * re-check and record NO user" — because a payload the client supplied is a
 * payload the client can change between the preview and the send.
 *
 * So the client's stage request carries ONE field, the kind. Everything a
 * hygienist then reads before confirming is built here, from the visit rows,
 * and stored on `hyg_staged_write`. Slice 3's rule — **the preview IS the
 * write** — is only expressible because of that: slice 3 sends `payload`, and
 * `payload` and `preview` were built together from the same snapshot in the
 * same call.
 *
 * Every function here is PURE: rows in, strings out. No database, no clock, no
 * `req`. That is what lets `stagedWriteComposer.test.js` state what a slip says
 * without booting anything.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE NOTE IS UNSIGNED, AND NOTHING HERE MAY SAY OTHERWISE
 * ═════════════════════════════════════════════════════════════════════════════
 * B1, locked: CareIN writes the visit note UNSIGNED with a typed name block.
 * Open Dental's own signature block is the only thing allowed to claim a
 * signature, and this app cannot produce one. The prototype's notes summary
 * said "Signed by" — that is a defect, not copy to lift.
 *
 * `NAME_BLOCK_PREFIX` below is the exact wording, in one place, and
 * `stagedWriteComposer.test.js` asserts that no composed line anywhere in this
 * module matches /\bsigned\b/i. A compliance claim is not a styling decision.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * EVERY LINE IS OD-SAFE BEFORE IT IS FINGERPRINTED
 * ═════════════════════════════════════════════════════════════════════════════
 * `line()` runs every composed line through `utils/sanitizeForOd` — the same
 * function the voice module has used on commlog notes for months. Typographic
 * punctuation (`·`, `—`, smart quotes) becomes ASCII here, in the COMPOSER,
 * which is the only place it can go:
 *
 *   **the preview IS the write.** The fingerprint is taken over these lines and
 *   the note text is built from them. A writer that quietly rewrote the text
 *   after fingerprinting would break that guarantee from the inside — the
 *   hygienist would confirm one string and a different one would land.
 *
 * So the middot in "#30 · Crown · Urgent" is now a hyphen ON SCREEN as well as
 * in the chart, and those are the same bytes. `stagedWriteComposer.test.js`
 * asserts every composed line is inside the safe set.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE NOTE IS THE PRACTICE'S OWN AUTO NOTE (H1 slice 8)
 * ═════════════════════════════════════════════════════════════════════════════
 * When the slip carries a `visitType`, the `note` kind renders that visit
 * type's SOAP template from `shared/hyg/noteTemplates.ts` — the practice's own
 * Open Dental auto note, re-stated as data — and the treatment block and the
 * typed-name block ride along after it. That is the whole point of the slice:
 * filling in the visit IS writing the clinic note, so nobody documents twice.
 *
 * WHEN `visitType` IS NULL, THE OLD GENERIC NOTE IS WHAT COMPOSES. Not a
 * refusal, and not a guessed template: a hygienist who has not said which visit
 * this is still gets a note that says what she recorded. Choosing a template
 * for her would be choosing which sentences go in somebody's chart.
 *
 * The RENDERER is in the shared file rather than here for the same reason the
 * contract is shared: the form draws its chip rows from the same template that
 * prints them, so a row she can fill in and a row the note prints cannot drift
 * apart.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * PERIO COMPOSES FROM ITS OWN DRAFT (H4 slice 10)
 * ═════════════════════════════════════════════════════════════════════════════
 * A perio chart is entered site by site into the visit's `perio` row while it
 * sits in `Draft`, and staging composes the preview from THAT stored chart —
 * `ctx.draft`, loaded by visitStore, never a request body. A visit with no
 * readings refuses with NOTHING_TO_STAGE rather than staging an empty chart —
 * and a SKIPPED TOOTH IS NOT A READING (item 28), so a chart of nothing but
 * skips is refused here too.
 *
 * Staging is as far as this file goes. The send is `services/hyg/perioSend.js`,
 * started from the chart page or riding the visit Send (item 15), and it plans
 * every write from the payload stored here.
 */

const crypto = require('node:crypto');

const contract = require('../../hyg/contract.gen.cjs');
// THE PLATFORM'S OWN SANITIZER, not a second one. The voice module has run
// every commlog note through this for months (routes/unifiedCalls.js,
// services/openDentalSync.js); this module was the one Open Dental note path
// that did not, and the first real send came back "Invalid JSON".
const { sanitizeForOd } = require('../../utils/sanitizeForOd');
// The handoff's own filter for what it carries, so its preview lists exactly
// the existing items the send will. Pure, and it requires nothing of this file.
const tcHandoff = require('./tcHandoffClient');

/**
 * The typed name block that stands in for a signature, and is not one.
 * ONE definition — the note composer and its test read the same string.
 */
const NAME_BLOCK_PREFIX = 'Entered in CareIN by';

/**
 * How lines are joined in the note text Open Dental receives.
 *
 * A bare LF, which is what the first real send used and what the preview shows.
 * Open Dental's own docs prefer CRLF in note fields and the probe script tests
 * both — until that has actually been run against staging, changing it would be
 * a guess, and a guess made at the same time as two real fixes is a guess
 * nobody could later attribute.
 */
const NOTE_NEWLINE = '\n';

/** Human labels for the slip's chip ids, so a preview reads like the paper. */
const DONE_TODAY_LABELS = Object.fromEntries(
  contract.DONE_TODAY_OPTIONS.map((o) => [o.id, o.label])
);

/**
 * One composed line, made safe for an Open Dental note field.
 *
 * The single choke point: every string that reaches a `preview` array goes
 * through here, so "the preview is ASCII" is a property of the composer rather
 * than of whoever remembered to call the sanitizer.
 *
 * @param {string} value
 * @returns {string}
 */
function line(value) {
  return sanitizeForOd(String(value));
}

/**
 * `#3, #14` — or "Whole mouth". Never an empty string: a treatment line whose
 * teeth silently vanished is a line somebody could act on wrongly.
 * @param {{ teeth: number[]|'mouth' }} item
 * @returns {string}
 */
function teethLabel(item) {
  if (item.teeth === 'mouth') return 'Whole mouth';
  if (!Array.isArray(item.teeth) || item.teeth.length === 0) return 'No teeth recorded';
  // Shared with the client's tooth picker: '#30', and a primary tooth as its
  // letter ('B'), never the stored 102. See new-dashboard/shared/hyg/teeth.ts.
  return contract.teethText(item.teeth);
}

/**
 * One treatment item as one line of a slip.
 * @param {Record<string, any>} item
 * @returns {string}
 */
function itemLine(item) {
  const parts = [teethLabel(item), item.code];
  if (Array.isArray(item.surfaces) && item.surfaces.length > 0) {
    parts.push(item.surfaces.join(''));
  }
  parts.push(contract.TREATMENT_PRIORITY_LABELS[item.priority] || item.priority);
  parts.push(item.category);
  if (Array.isArray(item.dx) && item.dx.length > 0) {
    parts.push('Dx ' + item.dx.join(', '));
  }
  // The STATUS is on the line because "the doctor has confirmed this" and "the
  // hygienist proposed it" are different claims to put in front of a patient.
  parts.push(item.status);
  return parts.join(' · ');
}

/**
 * The practice's own name for a visit type, for the summary line.
 * @param {string} visitType
 * @returns {string}
 */
function visitTypeLabel(visitType) {
  return contract.VISIT_TYPE_LABELS[visitType] || visitType;
}

/**
 * The SOAP note for this visit's type, rendered from the practice's template.
 *
 * `officeNoteLines` (HN-1) are THIS office's ON Done-today lines, loaded by the
 * staging route for the office it derived from the visit — never from a
 * request. Absent or empty, the note is byte-identical to before they existed.
 *
 * Everything here is a straight read of the stored slip (noteSlipReads, below).
 * The RENDERER lives in the shared contract (`shared/hyg/noteTemplates.ts`)
 * rather than in this file because the FORM generates its chip rows from the
 * same templates — one definition, so a row she can fill in is a row the note
 * prints.
 *
 * TE-1: `template` is the office's EFFECTIVE template lines for this visit
 * type (noteTemplateStore.effectiveTemplate, already validated), or undefined
 * for the shipped template — which renders byte-identically to before TE-1.
 *
 * @param {{ slip: Record<string, any> }} visit
 * @param {ReadonlyArray<{ trigger: string, text: string, placement?: string }>} [officeNoteLines]
 * @param {ReadonlyArray<Record<string, unknown>>} [template]
 * @returns {string[]}
 */
function noteTemplateLines(visit, officeNoteLines, template) {
  const slip = visit.slip || {};
  return contract.renderVisitNote({
    // Every slip answer the template note prints, from ONE function — the same
    // one slipAnswersDigest hashes, so what is rendered and what is checked for
    // currency cannot drift apart.
    ...noteSlipReads(slip),
    officeNoteLines: Array.isArray(officeNoteLines) ? officeNoteLines : [],
    // HN-2: printed last, after the template and the office lines.
    additionalNotes: typeof slip.additionalNotes === 'string' ? slip.additionalNotes : '',
    // TE-1: only an OFFICE template is passed; absent = NOTE_TEMPLATES, exactly as before.
    ...(Array.isArray(template) ? { template } : {}),
  });
}

/**
 * What the TEMPLATE note reads from the slip, with the defaults the renderer
 * is given — everything except the three things that carry their own currency
 * check (the Additional notes box, the office template, and the medical-history
 * line the composer splices in) and the office's own note lines.
 *
 * ONE DEFINITION, TWO READERS: noteTemplateLines spreads this into
 * renderVisitNote, and slipAnswersDigest hashes it. A slip answer the note is
 * taught to print is added HERE, and is then checked for currency without
 * anybody remembering to.
 *
 * `recallMonths` is the slip's own next-visit interval and is NOT defaulted to
 * the template's hardcoded six. An interval nobody set is a sentence nobody
 * said.
 *
 * @param {Record<string, any>} slip
 */
function noteSlipReads(slip) {
  const next = slip.nextVisit || {};
  return {
    visitType: slip.visitType,
    fields: slip.noteFields || {},
    // The slip has ONE box for what the patient came in about, and the
    // templates call it the chief complaint. Two boxes asking the same question
    // and only one of them reaching the chart would be the worse design.
    chiefComplaint: typeof slip.patientConcerns === 'string' ? slip.patientConcerns : '',
    findings: typeof slip.hygieneFindings === 'string' ? slip.hygieneFindings : '',
    rtc: typeof slip.rtc === 'string' ? slip.rtc : '',
    doneToday: Array.isArray(slip.doneToday) ? slip.doneToday : [],
    xrayTypes: Array.isArray(slip.xrayTypes) ? slip.xrayTypes : [],
    productsDispensed: Array.isArray(slip.productsDispensed) ? slip.productsDispensed : [],
    recallMonths: typeof next.intervalMonths === 'number' ? next.intervalMonths : null,
    perioChartUpdated: slip.perioChartUpdated ?? null,
    // Only the `srp` template reads it; every other template ignores it, so a
    // retired srp_quad_N slip composes exactly the note it always did.
    srpQuads: Array.isArray(slip.srpQuads) ? slip.srpQuads : [],
    // '' unless PAs is picked — the one predicate every surface shares.
    paDetails: contract.paDetailsText(slip),
  };
}

/**
 * TE-1: which template the NOTE is composed from, from the effective template
 * the staging route loaded for the VISIT's own office (never from a request).
 *
 *   undefined / null  the caller did not load one: the shipped template, as
 *                     before TE-1 (every caller written before it)
 *   ok, shipped       the shipped template; no marker on the payload
 *   ok, office        the office's lines, and the marker `<visitType>:v<N>`
 *   not ok, or for a different visit type than the slip's
 *                     REFUSED (NOTE_TEMPLATE_INVALID). Never the shipped
 *                     template in its place: that would print wording the
 *                     office replaced.
 *
 * @param {Record<string, any>} slip
 * @param {any} noteTemplate
 * @returns {{ ok: true, lines?: ReadonlyArray<Record<string, unknown>>, ref: string|null }
 *         | { ok: false, code: string, message: string }}
 */
function noteTemplateFor(slip, noteTemplate) {
  // undefined: a caller that never loads templates (parity fixtures, goldens) — shipped.
  if (!slip.visitType || noteTemplate === undefined) return { ok: true, ref: null };
  // null with a visit type: the caller loaded NONE because the slip had no type
  // when it looked. Never guess shipped for a type nobody checked (fail closed).
  if (noteTemplate === null) {
    return {
      ok: false,
      code: 'NOTE_TEMPLATE_INVALID',
      message: 'The visit type changed while the note was being staged. Stage it again.',
    };
  }
  if (noteTemplate.visitType !== slip.visitType) {
    return {
      ok: false,
      code: 'NOTE_TEMPLATE_INVALID',
      message: 'The visit type changed while the note was being staged. Stage it again.',
    };
  }
  if (!noteTemplate.ok) {
    const reasons = Array.isArray(noteTemplate.reasons) ? noteTemplate.reasons.join(' ') : '';
    return {
      ok: false,
      code: 'NOTE_TEMPLATE_INVALID',
      message:
        `This office's saved ${visitTypeLabel(slip.visitType)} note template (version ${noteTemplate.version}) ` +
        `cannot be used${reasons ? ': ' + reasons : '.'} Ask an administrator to save, restore or reset it. Nothing was staged.`,
    };
  }
  if (noteTemplate.source !== 'office') return { ok: true, ref: null };
  return { ok: true, lines: noteTemplate.lines, ref: `${noteTemplate.visitType}:v${noteTemplate.version}` };
}

/**
 * HN-2: the slip's Additional notes as the note prints them — the heading and
 * her lines, no leading gap — or [] when the box is empty. The same lines both
 * notes print and the digest below is taken over.
 * @param {Record<string, any>|undefined} slip
 * @returns {string[]}
 */
function additionalNotesPrinted(slip) {
  const text = slip && typeof slip.additionalNotes === 'string' ? slip.additionalNotes : '';
  return contract.additionalNotesLines(text);
}

/**
 * The digest of the Additional notes a note PRINTS, or null when it prints
 * none (HN-2). The medical-history digest's twin: the box can still be saved
 * after the note is staged (a direct PUT, an older tab), and a note staged
 * before that change would otherwise send her OLD words under a preview she
 * approved. existingTxStale.staleReason compares it, so the tray says "Out of
 * date" and sendVisit refuses with PREVIEW_CHANGED, writing nothing.
 * @param {Record<string, any>|undefined} slip
 * @returns {string|null}
 */
function additionalNotesDigest(slip) {
  const printed = additionalNotesPrinted(slip);
  if (printed.length === 0) return null;
  return crypto.createHash('sha256').update(printed.map(line).join('\n')).digest('hex');
}

/**
 * The slip's own lines — what was done, what was found, what happens next.
 * @param {{ slip: Record<string, any>, visitDate: string|null }} visit
 * @returns {string[]}
 */
function slipLines(visit) {
  const slip = visit.slip || {};
  const lines = [];

  const done = Array.isArray(slip.doneToday) ? slip.doneToday : [];
  if (done.length > 0) {
    lines.push('Done today: ' + done.map((id) => DONE_TODAY_LABELS[id] || id).join(', '));
  }
  if (slip.doneTodayNote) lines.push(slip.doneTodayNote);
  if (Array.isArray(slip.xrayTypes) && slip.xrayTypes.length > 0) {
    lines.push('X-rays: ' + slip.xrayTypes.join(', '));
  }
  // Right under the X-rays it describes, and only while PAs is picked.
  const pa = contract.paDetailsLine(slip);
  if (pa) lines.push(pa);
  if (slip.examStatus) {
    lines.push('Doctor exam: ' + (contract.EXAM_STATUS_LABELS[slip.examStatus] || slip.examStatus));
  }
  if (slip.perioStage) {
    const stage = contract.PERIO_STAGE_LABELS[slip.perioStage] || slip.perioStage;
    const grade = slip.perioGrade ? ` (Grade ${String(slip.perioGrade).toUpperCase()})` : '';
    lines.push('Perio classification: ' + stage + grade);
  }
  if (slip.patientConcerns) lines.push('Patient concerns: ' + slip.patientConcerns);
  if (slip.hygieneFindings) lines.push('Hygiene findings: ' + slip.hygieneFindings);

  const next = slip.nextVisit || {};
  const nextParts = [];
  if (next.type) nextParts.push(next.type);
  if (next.intervalMonths) nextParts.push(next.intervalMonths + ' months');
  if (next.lengthMin) nextParts.push(next.lengthMin + ' min');
  if (next.withDoctor) nextParts.push('with the doctor');
  if (nextParts.length > 0) lines.push('Next hygiene visit: ' + nextParts.join(', '));

  // The two reminder fields. They appear on the slip BECAUSE the front desk
  // reads it — which is precisely why they never gate a send: they describe
  // work somebody else does after the hygienist has finished.
  lines.push('Recare scheduled: ' + answerLabel(slip.recareScheduled));
  lines.push('Treatment entered in Open Dental: ' + answerLabel(slip.txEnteredInOd));

  if (slip.frontDeskNote) lines.push('For the front desk: ' + slip.frontDeskNote);
  if (slip.financialNote) lines.push('Financial: ' + slip.financialNote);
  if (Array.isArray(slip.productsDispensed) && slip.productsDispensed.length > 0) {
    lines.push('Products dispensed: ' + slip.productsDispensed.join(', '));
  }
  return lines;
}

/**
 * "Yes" / "No" / "not answered".
 *
 * A null prints as "not answered" rather than as "No". They are different
 * sentences, and the front desk acts on the difference.
 * @param {unknown} value
 * @returns {string}
 */
function answerLabel(value) {
  if (value === 'yes') return 'Yes';
  if (value === 'no') return 'No';
  return 'not answered';
}

/**
 * "Treatment identified today (N):" and one line per item, in the order the
 * visit holds them — or [] when there are none. ONE definition: the note and
 * the Router both print these lines, and treatmentItemsDigest hashes them.
 * @param {Record<string, any>[]} items
 * @returns {string[]}
 */
function treatmentItemLines(items) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  return [`Treatment identified today (${list.length}):`, ...list.map((item) => '  ' + itemLine(item))];
}

/**
 * Every record the proposed treatments still NEED, with its recorded status.
 * @param {string[]} needed contract.recordsNeededFor(items)
 * @param {Record<string, string>} recordsStatus
 * @returns {string[]}
 */
function recordsLines(needed, recordsStatus) {
  if (needed.length === 0) return [];
  return [
    'Records for the planned treatment:',
    ...needed.map((record) => {
      const status = recordsStatus && recordsStatus[record];
      const label = status ? contract.RECORD_STATUS_LABELS[status] || status : 'Needed';
      return '  ' + record + ' — ' + label;
    }),
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// Existing treatment (hygiene Slice 2b)
// ─────────────────────────────────────────────────────────────────────────────
//
// `ctx.existingTx` is `{ status, items }` from existingTxStore.loadForSend —
// the stored dispositions with their own proc_snapshot, plus the plan the
// server last read. Absent (a caller that predates 2b, or a pure test) means
// exactly what `not_loaded` with no items means: nothing is printed and the
// payload is byte-for-byte what it was before this slice.

/** The note's words for each clinical answer. */
const EXISTING_CLINICAL_PHRASES = Object.freeze({
  no_change: 'no change',
  worse_urgent: 'getting worse, moved to urgent',
  re_evaluate: 'needs re-evaluation',
  no_longer_needed: 'no longer needed',
});

/** The note's words for each patient answer. */
const EXISTING_PATIENT_PHRASES = Object.freeze({
  not_discussed: 'not discussed with the patient',
  ready_to_schedule: 'patient ready to schedule',
  wants_to_wait: 'patient wants to wait',
  see_plan_again: 'patient wants to see the plan again',
  cost_questions: 'patient has cost questions',
  declined: 'patient declined',
});

/** "#30 MO D2392 Resin-based composite…" — the tooth first, as the rest of the slip reads. */
function existingLabel(item) {
  const where = item.tooth ? `${contract.odToothText(item.tooth)}${item.surface ? ' ' + item.surface : ''}` : item.surface;
  return [where, item.code, item.description].filter(Boolean).join(' ') || 'Procedure';
}

/** "(3 months)" / "(next recall)", or ''. */
function waitPhrase(item) {
  if (item.patient !== 'wants_to_wait' || !item.waitTimeframe) return '';
  const label = contract.EXISTING_TX_WAIT_LABELS[item.waitTimeframe] || item.waitTimeframe;
  return ` (${String(label).toLowerCase()})`;
}

/**
 * Was anything said about this item? The chart note records only what was.
 * @param {{ patient: string, clinical: string|null }} item
 */
function existingDiscussed(item) {
  return item.patient !== 'not_discussed' || item.clinical !== null;
}

/**
 * One chart-note line: "#30 D2740 Crown — getting worse, moved to urgent;
 * patient wants to wait (3 months)." Then the hygienist's note, if any.
 */
function existingNoteLine(item) {
  const said = [];
  if (item.clinical) said.push(EXISTING_CLINICAL_PHRASES[item.clinical] || item.clinical);
  said.push((EXISTING_PATIENT_PHRASES[item.patient] || item.patient) + waitPhrase(item));
  const note = item.note ? ` Note: ${item.note}` : '';
  return `${existingLabel(item)} — ${said.join('; ')}.${note}`;
}

/**
 * The note's section: "Existing treatment reviewed (N):" and one line per item
 * somebody said something about. NOT DISCUSSED IS OMITTED — a chart note is a
 * record of what happened, and nothing happened to those. No section at N = 0.
 * @param {{ status: string, items: object[] } | undefined} existingTx
 * @returns {string[]}
 */
function existingNoteLines(existingTx) {
  const items = existingTx && Array.isArray(existingTx.items) ? existingTx.items : [];
  const said = items.filter(existingDiscussed);
  if (said.length === 0) return [];
  return [`Existing treatment reviewed (${said.length}):`, ...said.map((i) => '  ' + existingNoteLine(i))];
}

/**
 * The Router's section: EVERY item, "Not discussed" included, with both answers,
 * the timeframe, the note and "Already scheduled".
 *
 *   never loaded, nothing answered  → no section at all
 *   failed, nothing answered        → "Existing treatment could not be loaded…"
 *   loaded, nothing planned         → "none planned in Open Dental" — a READ said so
 *
 * It never prints an empty section: an empty section reads as "none", and only
 * a successful read may say that.
 * @param {{ status: string, items: object[] } | undefined} existingTx
 * @returns {string[]}
 */
function existingRouterLines(existingTx) {
  const status = existingTx ? existingTx.status : 'not_loaded';
  const items = existingTx && Array.isArray(existingTx.items) ? existingTx.items : [];
  if (items.length === 0) {
    if (status === 'failed') return ['Existing treatment could not be loaded from Open Dental.'];
    if (status === 'loaded') return ['Existing treatment: none planned in Open Dental.'];
    return [];
  }
  const lines = [`Existing treatment (${items.length}):`];
  if (status === 'failed') {
    lines.push('  The full plan could not be loaded from Open Dental. These are the items answered at this visit.');
  } else if (status === 'not_loaded') {
    lines.push('  The full plan was not recorded. These are the items answered at this visit.');
  }
  for (const item of items) {
    const when = item.dateTp ? ` · planned ${item.dateTp}` : '';
    const booked = item.scheduled ? ' · Already scheduled' : '';
    lines.push(`  ${existingLabel(item)}${when}${booked}`);
    lines.push(
      '    Clinical: ' +
        (item.clinical
          ? // The screen's arrow is not in the OD/WinAnsi-safe set: sanitizeForOd
            // passes it through and the PDF would print it as '?'. Said in ASCII.
            String(contract.EXISTING_TX_CLINICAL_LABELS[item.clinical] || item.clinical).replace(/→/g, '->')
          : 'Not recorded')
    );
    lines.push(
      '    Patient: ' +
        (contract.EXISTING_TX_PATIENT_LABELS[item.patient] || item.patient) +
        (item.patient === 'wants_to_wait' && item.waitTimeframe
          ? ` (${contract.EXISTING_TX_WAIT_LABELS[item.waitTimeframe] || item.waitTimeframe})`
          : '')
    );
    if (item.note) lines.push('    Note: ' + item.note);
  }
  return lines;
}

/**
 * The digest of the existing-treatment lines a `note` or `router` PRINTS, or
 * null when it prints none.
 *
 * Stored on the staged payload, and re-derived by the send from the stored
 * dispositions before anything is written. A note staged before the answers
 * changed would otherwise send the old answers under a preview she approved, so
 * the send refuses it instead (PREVIEW_CHANGED) — the same promise every other
 * staged word keeps.
 * @param {'note'|'router'} kind
 * @param {{ status: string, items: object[] } | undefined} existingTx
 * @returns {string|null}
 */
function existingTxDigest(kind, existingTx) {
  const lines = kind === 'note' ? existingNoteLines(existingTx) : existingRouterLines(existingTx);
  if (lines.length === 0) return null;
  return crypto.createHash('sha256').update(lines.map(line).join('\n')).digest('hex');
}

/**
 * The digest of the medical-history line a note PRINTS, or null when it prints
 * none (checkout v2). It keeps its own digest and its own reason; the note's
 * other slip answers are checked by slipAnswersDigest, below.
 * @param {Record<string, any>|undefined} slip
 * @returns {string|null}
 */
function medicalHistoryDigest(slip) {
  const printed = contract.medicalHistoryLine(slip ? slip.medicalHistory : null);
  if (!printed) return null;
  return crypto.createHash('sha256').update(line(printed)).digest('hex');
}

/**
 * A value in ONE spelling: object keys sorted, every string OD-safe as the note
 * would print it, `undefined` as null. So the same answers always hash the
 * same, whatever order a client or a jsonb column hands the keys back in.
 * @param {unknown} value
 * @returns {unknown}
 */
function canonical(value) {
  if (typeof value === 'string') return line(value);
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])])
    );
  }
  return value === undefined ? null : value;
}

/**
 * The graded rows that say something, as the note reads them: the picked
 * options and the trimmed detail. A row nobody answered — absent, or present
 * and empty, which a touched-then-cleared row is — is left out, because both
 * print the same blank.
 *
 * Every answered row is kept, not only the ones this visit type's template
 * names: an office template can name any of them, and the typed-name block
 * reads the examining doctor (`drs`) off the same record.
 * @param {Record<string, any>} fields
 */
function answeredNoteFields(fields) {
  /** @type {[string, { grades: string[], detail: string }][]} */
  const answered = [];
  for (const [id, field] of Object.entries(fields || {})) {
    const grades = field && Array.isArray(field.grades) ? field.grades : [];
    const detail = field && typeof field.detail === 'string' ? field.detail.trim() : '';
    if (grades.length > 0 || detail !== '') answered.push([id, { grades, detail }]);
  }
  return Object.fromEntries(answered);
}

/**
 * WHAT A UNIT READS FROM THE SLIP, in one spelling — the thing slipAnswersDigest
 * hashes.
 *
 *   note, a visit type picked   noteSlipReads(slip), the exact object the
 *                               template renderer is given: visit type, graded
 *                               rows, patient concerns, findings, RTC,
 *                               Done-today picks, X-ray types, PA details (only
 *                               while PAs is picked), products dispensed, the
 *                               recall interval, perio chart updated, SRP quads.
 *   note, no visit type         slipLines(visit), the generic note's own lines.
 *   router                      `lines`: slipLines(visit), whatever the visit
 *                               type — the Router always prints the slip; and
 *                               `recordsStatus`, the slip's record statuses,
 *                               which the "Records for the planned treatment"
 *                               block prints. The composer prints from this
 *                               very object.
 * A slip answer any of them is taught to print later is therefore covered the
 * day it prints.
 *
 * On the template note it applies the renderer's own defaults, so a no-op is
 * not a change: free text is trimmed, an empty graded row is no row, SRP quads
 * are unique and ascending.
 *
 * The Router's is NOT the note's: it prints the generic lines even when a visit
 * type is picked, so the graded rows, RTC and SRP quads are not in it, and the
 * exam status, the front-desk fields and the records are.
 *
 * @param {'note'|'router'} kind
 * @param {Record<string, any>} slip
 */
function slipReads(kind, slip) {
  if (kind === 'router') {
    // The WHOLE record-status map, not only the records today's treatment
    // needs: which ones are needed is the items' to say (treatmentItemReads),
    // and a slip digest that read the items would name the wrong reason.
    return { lines: slipLines({ slip }), recordsStatus: slip.recordsStatus || {} };
  }
  if (!slip.visitType) {
    // The generic note: its own lines are a pure function of the slip.
    return { generic: slipLines({ slip }) };
  }
  const { fields, chiefComplaint, findings, rtc, srpQuads, perioChartUpdated, ...rest } = noteSlipReads(slip);
  return {
    // Everything else exactly as the renderer is given it — including any
    // answer added to noteSlipReads after this was written.
    ...rest,
    fields: answeredNoteFields(fields),
    // The renderer trims all three.
    chiefComplaint: chiefComplaint.trim(),
    findings: findings.trim(),
    rtc: rtc.trim(),
    // The renderer prints them unique and ascending.
    srpQuads: [...new Set(srpQuads)].sort((a, b) => a - b),
    // The renderer prints anything but yes/no as unanswered.
    perioChartUpdated: perioChartUpdated === 'yes' || perioChartUpdated === 'no' ? perioChartUpdated : null,
  };
}

/**
 * The digest of WHAT A UNIT READS FROM THE SLIP — every ordinary answer it
 * prints. Stored on the staged payload (`slipAnswersDigest`), and compared by
 * existingTxStale.staleReason when the visit is read and again at the send: an
 * answer saved after staging makes the unit "Out of date" (reason
 * `slip_answers`) and the send refuses PREVIEW_CHANGED, writing nothing,
 * instead of sending the words she approved without her later edit.
 *
 * ONE FUNCTION. The composer calls it at stage time and the staleness check
 * calls it at read and at send, over the same stored slip — so the two cannot
 * disagree about what "the same answers" means. What is in it is slipReads,
 * above: by construction, not by a second list.
 *
 * WHAT IS NOT IN IT, ON PURPOSE:
 *   - existing treatment, the medical-history answer, the Additional notes box
 *     and the office template: each has its own digest or ref, and its own
 *     reason, above;
 *   - the treatment identified today: treatmentItemsDigest, below;
 *   - the office's own note lines (HN-1): a setting changed after staging never
 *     re-renders a staged note. Which lines a visit FIRES is in here, because
 *     the Done-today picks are;
 *   - anything the unit does not print: the ortho screening, collect at
 *     checkout, whether the visit type was suggested or chosen — and, on the
 *     note, the records.
 *
 * A FALSE "OUT OF DATE" IS PREFERRED TO A MISSED CHANGE, BUT A NO-OP IS NOT A
 * CHANGE. On a template note the digest is over the ANSWERS, not the rendered
 * lines, so it does not depend on which template version or office lines were
 * in force — and so an answer this visit type's template does not print still
 * counts. Saving the same slip again gives the same digest.
 *
 * Always a digest, never null: "nothing answered" is itself a state the staged
 * words were composed from. So a payload WITHOUT one can only be a row staged
 * before this existed; the staleness check does not compare it, and it stays
 * current for this reason (its twins' digests are still compared).
 *
 * @param {'note'|'router'} kind
 * @param {Record<string, any>|undefined|null} slip
 * @returns {string}
 */
function slipAnswersDigest(kind, slip) {
  return crypto.createHash('sha256').update(JSON.stringify(canonical(slipReads(kind, slip || {})))).digest('hex');
}

/**
 * WHAT A UNIT READS FROM THE TREATMENT ITEMS — the thing the composer prints
 * from AND treatmentItemsDigest hashes.
 *
 *   note     the "Treatment identified today" lines (treatmentItemLines).
 *   router   the same lines, and `recordsNeeded`: the records that treatment
 *            needs (contract.recordsNeededFor), which the "Records for the
 *            planned treatment" block lists.
 *
 * @param {'note'|'router'} kind
 * @param {Record<string, any>[]|undefined|null} items
 * @returns {{ lines: string[], recordsNeeded?: string[] }}
 */
function treatmentItemReads(kind, items) {
  const lines = treatmentItemLines(items);
  if (kind !== 'router') return { lines };
  return { lines, recordsNeeded: contract.recordsNeededFor(Array.isArray(items) ? items : []) };
}

/**
 * The digest of the TREATMENT IDENTIFIED TODAY a unit prints. Stored on the
 * staged payload (`treatmentItemsDigest`) and compared like its twin above: an
 * item added, edited or removed after staging makes the unit "Out of date"
 * (reason `treatment_items`) and the send refuses PREVIEW_CHANGED, instead of
 * sending words that list the treatment as it was.
 *
 * Over the PRINTED lines, in the order the visit holds the items — the order
 * they print in. So saving an item again unchanged, or changing a field of an
 * item that no line prints (its note, why the patient might say yes, a photo),
 * leaves the digest where it was: the unit would print the same words.
 *
 * Always a digest, never null — no treatment is itself a state the words were
 * composed from. A payload without one is a row staged before this existed,
 * and is not compared.
 *
 * @param {'note'|'router'} kind
 * @param {Record<string, any>[]|undefined|null} items
 * @returns {string}
 */
function treatmentItemsDigest(kind, items) {
  return crypto.createHash('sha256').update(JSON.stringify(canonical(treatmentItemReads(kind, items)))).digest('hex');
}

/**
 * Compose one staged write.
 *
 * @param {'router'|'perio'|'note'|'tc-handoff'} kind
 * @param {{ visit: Record<string, any>, items: Record<string, any>[], actor: string }} ctx
 * @returns {{ title: string, summary: string, preview: string[], payload: Record<string, unknown> }
 *          | { unavailable: string }
 *          | { empty: string }
 *          | { refused: { code: string, message: string } }}
 *   `unavailable` — this kind is not built yet. `empty` — there is genuinely
 *   nothing to send, which is a refusal rather than an empty envelope.
 *   `refused` (TE-1) — a refusal with its own code: the office's note template
 *   for this visit type cannot be used (NOTE_TEMPLATE_INVALID).
 */
function composeRaw(kind, { visit, items, actor, signature, draft, existingTx, officeNoteLines, noteTemplate }) {
  const slip = visit.slip || {};
  const dateLabel = visit.visitDate || 'today';

  if (kind === 'perio') {
    // THE DRAFT CHART, NOT THE REQUEST. `draft` is the stored payload of this
    // visit's own `perio` row, loaded by visitStore.stageWrite — the same
    // "compose from what is stored" rule every other kind follows.
    const parsed = contract.PerioChartSchema.safeParse(draft && draft.chart);
    const chart = parsed.success ? contract.normalizePerioChart(parsed.data) : null;
    const counts = chart ? contract.countPerioChart(chart) : null;
    /*
     * ITEM 28: A READING, NOT MERELY SOMETHING. This was `counts.empty`, which
     * counts a skipped tooth as content — so a chart of nothing but skips
     * staged, and sent an exam with NO readings into the chart of record. A
     * skip says a tooth was not charted; it does not say what was measured.
     *
     * THIS IS THE RAIL. The Stage button reads the same predicate and goes
     * grey, but a greyed button is a courtesy — the visit Send, a retry, and
     * anything else that reaches staging all come through here.
     */
    if (!chart || !counts || !contract.perioHasReading(counts)) {
      return { empty: contract.PERIO_NO_READING_REFUSAL };
    }
    return {
      title: 'Perio chart',
      // A partial chart SAYS it is partial, in the same words everywhere.
      summary: `${contract.perioProgressLabel(counts)}, ${dateLabel}`,
      preview: contract.perioPreviewLines(chart),
      // Stored whole, so the send (services/hyg/perioSend.js) needs nothing the
      // preview did not show.
      payload: { kind: 'perio', aptNum: visit.aptNum, patNum: visit.patNum, chart },
    };
  }

  if (kind === 'router') {
    // WHAT THE ROUTER READS, from the two functions its digests hash — so what
    // prints and what is checked for currency are one definition each.
    const routerSlip = slipReads('router', slip);
    const routerItems = treatmentItemReads('router', items);
    const lines = [...routerSlip.lines];
    lines.push(...routerItems.lines);
    // SLICE 2b: every existing item, discussed or not — or the honest sentence.
    lines.push(...existingRouterLines(existingTx));
    lines.push(...recordsLines(routerItems.recordsNeeded, routerSlip.recordsStatus));
    const routerDigest = existingTxDigest('router', existingTx);
    return {
      title: 'Routing slip',
      summary:
        `The slip for ${dateLabel}` +
        (items.length > 0
          ? ` — ${items.length} treatment ${items.length === 1 ? 'item' : 'items'}`
          : ' — no treatment proposed'),
      preview: lines,
      // Slice 3 renders this to a PDF and files it in the patient's images.
      // Stored whole so the send needs nothing the preview did not show.
      payload: {
        kind: 'router',
        aptNum: visit.aptNum,
        patNum: visit.patNum,
        lines,
        // Only when the slip prints an existing-treatment section, so a visit
        // without one stages exactly the payload it always did.
        ...(routerDigest ? { existingTxDigest: routerDigest } : {}),
        // What these lines were composed from: the slip's answers and the
        // treatment identified today. BOTH ALWAYS present, as on the note.
        // existingTxStale compares them, so an answer or an item saved after
        // staging reads as out of date and the send refuses PREVIEW_CHANGED
        // rather than file a slip that no longer says what the visit says.
        slipAnswersDigest: slipAnswersDigest('router', slip),
        treatmentItemsDigest: treatmentItemsDigest('router', items),
      },
    };
  }

  if (kind === 'note') {
    // THE TEMPLATE, WHEN SHE HAS SAID WHICH ONE. A null visitType composes the
    // generic note this module wrote before templates existed — see the header.
    // TE-1: the office's own template when it has one, refused when it is
    // unusable — see noteTemplateFor. A refusal stages NOTHING.
    const tpl = noteTemplateFor(slip, noteTemplate);
    if (!tpl.ok) return { refused: { code: tpl.code, message: tpl.message } };
    const lines = slip.visitType ? noteTemplateLines(visit, officeNoteLines, tpl.lines) : [...slipLines(visit)];
    // CHECKOUT V2: the medical-history answer, RIGHT AFTER the visit type's
    // opening line (first, on the generic note, which has no opening). Spliced
    // in here rather than written into the shared templates, so the templates
    // still match the practice's own auto notes line for line. Unanswered
    // prints nothing: no line is not the same as "no changes".
    const medical = contract.medicalHistoryLine(slip.medicalHistory);
    if (medical) lines.splice(slip.visitType && lines.length > 0 ? 1 : 0, 0, medical);
    // HN-2: her Additional notes, LAST before the treatment block. The template
    // already printed them (renderVisitNote); the generic note appends the same
    // lines here, through the same function. Empty prints nothing.
    const additional = additionalNotesPrinted(slip);
    if (!slip.visitType && additional.length > 0) {
      lines.push(...contract.additionalNotesLines(slip.additionalNotes, lines[lines.length - 1]));
    }
    // Section breaks before the blocks below: after a template (as before), and
    // after her notes, so the treatment block never reads as her next paragraph.
    // With the box empty this is `slip.visitType` exactly — byte-identical.
    const sectioned = Boolean(slip.visitType) || additional.length > 0;
    // The treatment identified today, from the ONE function the items digest
    // hashes (treatmentItemReads), so what prints and what is checked agree.
    const noteItems = treatmentItemReads('note', items);
    if (noteItems.lines.length > 0) {
      // A blank line first when a template ran, so the treatment block reads as
      // its own section rather than as one more graded row.
      if (sectioned) lines.push('');
      lines.push(...noteItems.lines);
    }
    // SLICE 2b: what was said about the existing plan — and only what was said.
    const existing = existingNoteLines(existingTx);
    if (existing.length > 0) {
      // The same section break the treatment block takes after a template.
      if (sectioned) lines.push('');
      lines.push(...existing);
    }
    const noteDigest = existingTxDigest('note', existingTx);
    // THE TYPED-NAME BLOCK. Her name and licence and the office's supervising
    // doctors, from backend/config/hygStaff.js — never from a component, never
    // from another office, and never with a licence number we do not have.
    const block = Array.isArray(signature) ? signature.filter((l) => Boolean(l)) : [];
    if (block.length > 0) {
      lines.push('');
      for (const l of block) lines.push(l);
    }
    // AND IT IS NOT A SIGNATURE. See the header.
    const nameBlock = `${NAME_BLOCK_PREFIX} ${actor}. Unsigned.`;
    lines.push(nameBlock);
    return {
      title: 'Visit note',
      summary: slip.visitType
        ? `An unsigned ${visitTypeLabel(slip.visitType)} note for ${dateLabel}`
        : `An unsigned note for ${dateLabel}, with a typed name block`,
      preview: lines,
      payload: {
        kind: 'note',
        aptNum: visit.aptNum,
        patNum: visit.patNum,
        // Slice 3 posts this as a GroupNote with isSigned:false. The flag is in
        // the payload rather than left to the sender so the thing a hygienist
        // confirmed and the thing that goes to Open Dental carry the same fact.
        isSigned: false,
        nameBlock,
        // WHICH template produced these words, stored beside them so a question
        // a month from now is answerable from the row rather than re-derived.
        visitType: slip.visitType ?? null,
        text: lines.join('\n'),
        ...(noteDigest ? { existingTxDigest: noteDigest } : {}),
        // Checkout v2: which medical-history answer these words print, so an
        // answer changed after staging reads as out of date (existingTxStale.js).
        ...(medical ? { medicalHistoryDigest: medicalHistoryDigest(slip) } : {}),
        // HN-2: which Additional notes these words print. Only when it prints
        // some, so a note with the box empty stages exactly the payload it did.
        ...(additional.length > 0 ? { additionalNotesDigest: additionalNotesDigest(slip) } : {}),
        // TE-1: which office template version these words came from. Only for
        // an office template, so a note on the shipped template stages exactly
        // the payload it always did. existingTxStale compares it, so a template
        // saved between preview and send trips PREVIEW_CHANGED.
        ...(tpl.ref ? { noteTemplateRef: tpl.ref } : {}),
        // Which slip answers these words were composed from — the visit type
        // and every ordinary answer the note prints (slipAnswersDigest) — and
        // which treatment items (treatmentItemsDigest). BOTH ALWAYS present: a
        // note with nothing answered, or no treatment, was still composed from
        // that. existingTxStale compares them, so an answer or an item saved
        // after staging reads as out of date and the send refuses
        // PREVIEW_CHANGED.
        slipAnswersDigest: slipAnswersDigest('note', slip),
        treatmentItemsDigest: treatmentItemsDigest('note', items),
      },
    };
  }

  if (kind === 'tc-handoff') {
    /*
     * REFUSE ONLY WHEN THERE IS NEITHER (feedback round 1).
     *
     * A handoff used to need at least one "Treatment identified today" item.
     * But a visit can find nothing new and still leave TC real work: the
     * patient is ready to book existing treatment, wants to see the plan again,
     * or has cost questions about it. That visit hands off with an EXPLICITLY
     * EMPTY treatment list and the existing-treatment answers, which the send
     * reads as they stand (sendVisit.sendHandoff). Only a visit with no new
     * treatment AND no TC-actionable answer has nothing to hand off.
     */
    /*
     * CHECKOUT V2 FIX: SOMETHING TO PAY FOR IS NOT A CASE. A collect-at-checkout
     * list is the front desk's business, and it reaches them on the CHECKOUT
     * ALERT (tcHandoffClient.buildCheckoutIntake), which every Send carries. A
     * visit with only that has nothing for a treatment coordinator to work, so
     * it is refused here like any other empty handoff — with words that say
     * where the list goes instead. With treatment or a TC-actionable answer,
     * the case carries the list too (below).
     */
    // WHAT TC WILL RECEIVE, not what is stored: the existing items that pass the
    // handoff schema, capped — tcHandoffClient.existingTxForTc, the send's own.
    const carried = tcHandoff.existingTxForTc(existingTx, { quiet: true }) || [];
    const actionable = contract.countTcActionable(carried);
    const collect = contract.collectAtCheckoutLabels(slip.collectAtCheckout);
    if (items.length === 0 && actionable === 0) {
      return {
        empty:
          collect.length > 0
            ? 'There is nothing on this visit for the treatment coordinator: no treatment ' +
              'identified today, and no existing treatment the patient is ready to schedule, wants ' +
              'to see again, or has cost questions about. What to collect at checkout goes to the ' +
              'front desk on the checkout alert, not in a TC case.'
            : 'There is nothing on this visit to hand off: no treatment identified today, and no ' +
              'existing treatment the patient is ready to schedule, wants to see again, or has cost ' +
              "questions about. An empty case in a treatment coordinator's queue is worse than no case.",
      };
    }
    // deriveCategory has already been given the answer, item by item. Asking a
    // hygienist to ALSO classify the visit is asking the same question twice
    // and accepting two answers.
    const category = contract.deriveCategory(items);
    const lines = [
      `Category: ${category}`,
      items.length > 0 ? `Treatment (${items.length}):` : 'Treatment identified today: none',
      ...items.map((item) => '  ' + itemLine(item)),
    ];
    const motivations = [
      ...new Set(items.flatMap((i) => (Array.isArray(i.motivation) ? i.motivation : []))),
    ];
    if (motivations.length > 0) {
      lines.push(
        'Why the patient might say yes: ' +
          motivations.map((m) => contract.MOTIVATION_LABELS[m] || m).join(', ')
      );
    }
    /*
     * CHECKOUT V2 — THE PREVIEW IS WHAT TC RECEIVES. It used to print a fixed
     * line in place of the existing answers ("as they stand when it is sent"),
     * because nothing told her if they changed. They are printed now, the
     * Router's way (every carried item, both answers), and the staged handoff
     * goes OUT OF DATE the moment any of this would print differently
     * (existingTxStale.js) — so the words she confirms are the words TC gets.
     */
    lines.push(...existingRouterLines({ status: existingTx ? existingTx.status : 'not_loaded', items: carried }));
    lines.push(...recordsLines(contract.recordsNeededFor(items), slip.recordsStatus || {}));
    if (collect.length > 0) {
      lines.push('Collect at checkout:');
      for (const label of collect) lines.push('  ' + label);
    }
    return {
      title: 'Hygiene handoff',
      summary:
        items.length > 0
          ? `${items.length} ${items.length === 1 ? 'item' : 'items'} to the treatment coordinator (${category})`
          : 'Existing treatment to the treatment coordinator — nothing new today',
      preview: lines,
      payload: {
        kind: 'tc-handoff',
        aptNum: visit.aptNum,
        patNum: visit.patNum,
        category,
        items: items.map((item) => ({
          teeth: item.teeth,
          code: item.code,
          category: item.category,
          priority: item.priority,
          status: item.status,
          dx: item.dx,
          motivation: item.motivation,
          note: item.note ?? null,
        })),
      },
    };
  }

  // Unreachable while StagedWriteKindSchema has four members and the route
  // parses `kind` through it. Kept so a fifth kind fails loudly here rather
  // than staging an empty envelope.
  return { unavailable: `'${kind}' is not a staged write this version knows how to compose` };
}

/**
 * Compose, then make every word of it OD-safe. THE ONLY EXPORT.
 *
 * One choke point rather than a `line()` call at forty push sites: "the preview
 * is ASCII" has to be a property of this module, not of whoever remembered. The
 * payload is sanitized in the same pass, and the note's `text` is rebuilt from
 * the sanitized lines — so the fingerprinted preview and the transmitted string
 * are the same bytes, which is what "the preview IS the write" means.
 *
 * @param {'router'|'perio'|'note'|'tc-handoff'} kind
 * @param {{ visit: Record<string, any>, items: Record<string, any>[], actor: string,
 *           signature?: string[] }} ctx
 *   `signature` is the office's typed-name block, built by the ROUTE from
 *   backend/config/hygStaff.js. It is passed in rather than read here so this
 *   module stays pure — and so a test can state what a note says without an
 *   office registry.
 */
function compose(kind, ctx) {
  const composed = composeRaw(kind, ctx);
  if (!composed || !composed.preview) return composed;

  const preview = composed.preview.map(line);
  const payload = { ...composed.payload };
  if (Array.isArray(payload.lines)) payload.lines = payload.lines.map(line);
  if (typeof payload.nameBlock === 'string') payload.nameBlock = line(payload.nameBlock);
  // REBUILT from the sanitized lines, not sanitized separately — two sanitizers
  // over two strings is two chances for them to disagree.
  if (typeof payload.text === 'string') payload.text = preview.join(NOTE_NEWLINE);

  return {
    title: line(composed.title),
    summary: line(composed.summary),
    preview,
    payload,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// The after-Send addendum (hyg-pa-details-addendum)
// ─────────────────────────────────────────────────────────────────────────────

/** The first line of every addendum. One definition — the test reads it too. */
const ADDENDUM_HEADING = 'ADDENDUM to the hygiene visit note';

/**
 * What an addendum WILL say in the chart. PURE, like everything above, and
 * through the same `line()` choke point — so the preview a person confirms and
 * the GroupNote text Open Dental receives are the same bytes.
 *
 * It names the note it follows (the visit date and, when the read-back gave
 * one, that note's own reference) because an addendum is ADDITIVE: the
 * original note is never edited, so the addendum has to point at it. It ends
 * with the same typed-name block the visit note does — and says "Unsigned" for
 * the same reason (see the header).
 *
 * @param {{ visitDate: string|null, noteRef: string|null, text: string,
 *           author: string, enteredAt: string }} input
 *   `enteredAt` is the office-local time label the ROUTE computes (this module
 *   has no clock). `author` is the signed-in user, never a request field.
 * @returns {{ preview: string[], text: string }}
 */
function composeAddendum({ visitDate, noteRef, text, author, enteredAt }) {
  const heading = `${ADDENDUM_HEADING} of ${visitDate || 'this visit'}` + (noteRef ? ` (${noteRef})` : '');
  const body = String(text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''));
  // Leading/trailing blank lines are not content; inner blank lines are kept.
  while (body.length > 0 && body[0] === '') body.shift();
  while (body.length > 0 && body[body.length - 1] === '') body.pop();
  const raw = [heading, ...body, `${NAME_BLOCK_PREFIX} ${author} at ${enteredAt}. Unsigned.`];
  const preview = raw.map(line);
  return { preview, text: preview.join(NOTE_NEWLINE) };
}

module.exports = {
  compose,
  composeAddendum,
  ADDENDUM_HEADING,
  // Exported so a test can state what the sanitizer actually changed.
  composeRaw,
  NAME_BLOCK_PREFIX,
  // Exported for tests and for the route's records/handoff summary.
  noteTemplateLines,
  visitTypeLabel,
  teethLabel,
  itemLine,
  slipLines,
  answerLabel,
  // Slice 2b.
  existingNoteLines,
  existingRouterLines,
  existingNoteLine,
  existingTxDigest,
  medicalHistoryDigest,
  // HN-2.
  additionalNotesDigest,
  // What a staged unit read from the slip and from the treatment items.
  slipAnswersDigest,
  treatmentItemsDigest,
  treatmentItemLines,
};
