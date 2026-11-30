'use strict';

/**
 * (R5) What a referral email SAYS — the approved template, filled from the
 * referral and its directory row. Pure: no I/O, no clock of its own, no
 * config read; the caller hands in everything, so a test can pin the words.
 *
 *   SUBJECT  Referral from {office} — {first} {last initial}., {short reason}
 *   BODY     greeting to Dr. {specialist last name}
 *            one line that the referral letter follows
 *            the letter: office header, date, patient full name + DOB,
 *              "We are referring {first} for {reason}", clinical summary,
 *              teeth, urgency, the doctor's note VERBATIM when present, the
 *              attachment line, the findings/two-weeks paragraph, and the
 *              signature: Dr. {referring provider}, office, phone, reply-to.
 *
 * PLAIN TEXT ONLY. The shared renderer turns blank lines into paragraphs and
 * escapes everything; nothing here can become a link or a button. (R5b) The
 * letter's two buttons, and the patient notice's one, are separate `actions`
 * the renderer draws under the text from the labels below; the text only
 * says they are there.
 *
 * R5b — THE PATIENT'S NOTICE (composePatientNotice), in the PM's approved
 * words: who they are referred to, the specialist's phone, and a button to
 * say they scheduled. Minimum necessary: the patient's FIRST name, the
 * referring doctor, the practice names and phones, and whether X-rays went.
 * Never the clinical reason, teeth, urgency, notes, DOB, phone or file names.
 * What the visit is FOR is the staff-written reason in plain words, or a
 * generic phrase when none was written.
 *
 * THE PATIENT CONTACT BLOCK (letter enrichment). The send reads the patient's
 * phone, email and date of birth from THAT office's Open Dental, read only, at
 * send time (services/tc/referralPatientContact.js) and hands it in as
 * `contact`. The letter — and ONLY the letter — shows it: the date of birth in
 * its slot under the name, phone and email in a "Patient contact" section. A
 * field Open Dental has no value for reads "not on file"; when Open Dental
 * could not be read at all, the date of birth keeps DOB_LINE and the section
 * says so. Nothing is ever invented.
 *
 * THE INSURANCE BLOCK. The same send also reads the patient's insurance on
 * file from that office's Open Dental, read only
 * (services/tc/referralPatientInsurance.js), and hands it in as `insurance`.
 * The letter — and ONLY the letter — shows an "Insurance on file" section:
 * carrier, plan/group name, group number and subscriber ID for the primary
 * plan and, when there is one, the secondary, each labeled; the subscriber's
 * name and relationship when the subscriber is not the patient. A missing
 * field is "not on file"; a failed read is INSURANCE_UNAVAILABLE. A subscriber
 * ID shaped like an SSN is withheld, never printed.
 */

const { contract } = require('./helpers');

/** The letter's date-of-birth line when the date could not be read at send time. */
const DOB_LINE = 'Date of birth: available from our office on request';

/** A contact field Open Dental holds no value for. */
const NOT_ON_FILE = 'not on file';

/**
 * The contact section when no contact could be read when the letter was sent
 * (Open Dental not connected or not answering, or the patient not found).
 */
const CONTACT_UNAVAILABLE =
  "Patient contact: not available from our records when this letter was sent. Please call our office for the patient's phone and email.";

/**
 * The insurance section when the insurance could not be read when the letter
 * was sent (Open Dental not connected or not answering, or the read not
 * recorded) — the same honest fallback the date of birth uses.
 */
const INSURANCE_UNAVAILABLE = 'Insurance on file: available from our office on request.';

/** The insurance section when Open Dental holds no plan for the patient. */
const INSURANCE_NONE = 'Insurance on file: none.';

/** A subscriber ID shaped like a Social Security number is never printed. */
const SUBSCRIBER_ID_WITHHELD = 'withheld from this email; please call our office';

/** The two-weeks paragraph, exactly as approved. */
const FINDINGS_PARAGRAPH =
  'Please send your findings and treatment summary to our office. If the patient has not scheduled within two weeks, we would appreciate a quick note — we track every referral to completion.';

/** How the "files that did not fit" line reads, exactly as approved. */
const ON_REQUEST_LEAD = 'Additional images available on request';

/** (R5b) The letter's two buttons, exactly as the brief named them. */
const SPECIALIST_LINK_LABELS = Object.freeze({
  received: 'We received this referral',
  scheduled: 'The patient is scheduled',
});

/** (R5b) The line above the letter's buttons. */
const LINKS_PARAGRAPH =
  'One click lets us know where things stand: use the buttons below to tell us you received this referral, and again once the patient is scheduled. No sign-in is needed.';

/** (R5b) The patient notice's one button. */
const PATIENT_LINK_LABEL = "I've scheduled my appointment";

/**
 * (AT-0) What stands in the write-once letter snapshot where a block read from
 * Open Dental was (routes/tc/referralSend.js specialistSnapshot). Moved here
 * unchanged by SP-1a: the secure page finds these markers and fills each one
 * from a live, read-only Open Dental read on a verified view.
 */
const WITHHELD_DOB = '[Date of birth from Open Dental: in the letter as sent, not kept in this history]';
const WITHHELD_CONTACT = '[Patient contact from Open Dental: in the letter as sent, not kept in this history]';
const WITHHELD_INSURANCE = '[Dental plan details from Open Dental: in the letter as sent, not kept in this history]';

/** (SP-1a) The secure-page email's one button. */
const SECURE_PAGE_LINK_LABEL = 'View referral securely';

/** (SP-1a) The two sentences under it: the code, and the 30-day option. */
const SECURE_PAGE_CODE_PARAGRAPH =
  'When you open it, we will email a one-time code to this address to confirm it is you. You can choose to trust your computer for 30 days, so you will not need a new code each time.';

/** (SP-1a) The closing line. */
const SECURE_PAGE_QUESTIONS = 'Questions: reply to this email.';

/** One line: no CR/LF, collapsed spaces. @param {unknown} v */
function oneLine(v) {
  return String(v ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * "Last, First Middle" or "First Last" → { first, last, full }.
 * @param {unknown} patientName
 */
function nameParts(patientName) {
  const s = oneLine(patientName);
  if (!s) return { first: '', last: '', full: '' };
  if (s.includes(',')) {
    const [lastPart, ...rest] = s.split(',');
    const given = oneLine(rest.join(' '));
    const last = oneLine(lastPart);
    const first = given.split(' ')[0] || '';
    return { first, last, full: oneLine(`${given} ${last}`) };
  }
  const words = s.split(' ');
  return { first: words[0], last: words.length > 1 ? words[words.length - 1] : '', full: s };
}

/** The specialist's last name from "Dr. Jane Rivera, DDS, MS", or ''. @param {unknown} specialistName */
function specialistLastName(specialistName) {
  const beforeCredentials = oneLine(specialistName).split(',')[0];
  const words = beforeCredentials
    .replace(/^(dr\.?|doctor)\s+/i, '')
    .split(' ')
    .filter(Boolean);
  return words.length ? words[words.length - 1] : '';
}

/** A reason short enough for a subject line, cut at a word. @param {unknown} reason */
function shortReason(reason, max = 60) {
  const s = oneLine(reason);
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return `${(at > 20 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

/** "Possible cracked tooth" → "possible cracked tooth"; "TMJ pain" stays. @param {string} s */
function inSentence(s) {
  return /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}

/** [3, 14] → "#3, #14"; "mouth" → "Full mouth"; [] → "Not specified". @param {unknown} teeth */
function teethText(teeth) {
  if (teeth === 'mouth') return 'Full mouth';
  // A primary tooth prints as its letter, never the stored 100+ number.
  if (Array.isArray(teeth) && teeth.length) {
    return teeth.map((t) => (Number.isInteger(t) ? contract.toothText(t) : `#${t}`)).join(', ');
  }
  return 'Not specified';
}

/** "DOC1" → "Dr. DOC1"; "Dr. Smith" stays; "" → "". @param {unknown} provider */
function signedBy(provider) {
  const p = oneLine(provider);
  if (!p) return '';
  return /^(dr\.?|doctor)\s/i.test(p) ? p : `Dr. ${p}`;
}

/** 'YYYY-MM-DD' → "January 1, 1980" (a calendar date: no zone shift); null when it is not one. @param {unknown} ymd */
function birthDateText(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m[3])) return null;
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }).format(d);
}

/**
 * The letter's date-of-birth line and its "Patient contact" section, from
 * the send-time Open Dental read. A missing field is "not on file"; no read
 * (or none possible) keeps DOB_LINE and says the contact could not be read.
 *
 * @param {{ status: 'found', phone: string|null, email: string|null, birthdate: string|null }
 *   | { status: string } | null | undefined} contact
 * @returns {{ dobLine: string, section: string }}
 */
function contactLines(contact) {
  if (!contact || contact.status !== 'found') return { dobLine: DOB_LINE, section: CONTACT_UNAVAILABLE };
  const found = /** @type {{ phone: string|null, email: string|null, birthdate: string|null }} */ (contact);
  const dob = birthDateText(found.birthdate);
  return {
    dobLine: `Date of birth: ${dob || NOT_ON_FILE}`,
    section: [
      'Patient contact:',
      `Phone: ${oneLine(found.phone) || NOT_ON_FILE}`,
      `Email: ${oneLine(found.email) || NOT_ON_FILE}`,
    ].join('\n'),
  };
}

/**
 * The letter's "Insurance on file" section, from the send-time Open Dental
 * read (services/tc/referralPatientInsurance.js). Primary first, then
 * secondary, each labeled. A missing field is "not on file"; the subscriber
 * line appears only when the subscriber is not the patient; no read (or a
 * failed one) is INSURANCE_UNAVAILABLE.
 *
 * @param {{ status: 'found', plans: Array<{ ordinal: number, carrier: string|null, groupName: string|null,
 *     groupNum: string|null, subscriberId: string|null, subscriberIdWithheld: boolean,
 *     subscriber: null | { name: string|null, relationship: string|null } }> }
 *   | { status: string } | null | undefined} insurance
 * @returns {string}
 */
function insuranceSection(insurance) {
  if (insurance && insurance.status === 'none') return INSURANCE_NONE;
  if (!insurance || insurance.status !== 'found') return INSURANCE_UNAVAILABLE;
  const found = /** @type {{ plans: any[] }} */ (insurance);
  if (!Array.isArray(found.plans) || found.plans.length === 0) return INSURANCE_NONE;
  const f = (v) => oneLine(v) || NOT_ON_FILE;
  const lines = ['Insurance on file:'];
  for (const plan of found.plans) {
    lines.push(
      plan.ordinal === 2 ? 'Secondary insurance:' : 'Primary insurance:',
      `Carrier: ${f(plan.carrier)}`,
      `Plan/group name: ${f(plan.groupName)}`,
      `Group number: ${f(plan.groupNum)}`,
      `Subscriber ID: ${plan.subscriberIdWithheld ? SUBSCRIBER_ID_WITHHELD : f(plan.subscriberId)}`,
    );
    if (plan.subscriber) {
      lines.push(`Subscriber: ${f(plan.subscriber.name)} (relationship to patient: ${f(plan.subscriber.relationship)})`);
    }
  }
  return lines.join('\n');
}

/** The letter date, in the office's day. @param {Date} at @param {string} timeZone */
function letterDate(at, timeZone) {
  return new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'long', day: 'numeric' }).format(at);
}

/**
 * The subject and the plain-text body.
 *
 * @param {{
 *   referral: { patient_name: string, reason: string, narrative?: string|null, teeth: unknown,
 *               urgency: 'routine'|'soon'|'urgent', doctor_note?: string|null, referring_provider?: string|null },
 *   entry: { specialist_name?: string|null },
 *   office: { name: string, address: string|null, phone: string|null, replyTo: string },
 *   attached: string[],        file names that are attached, in upload order
 *   onRequest: string[],       file names that did not fit, in upload order
 *   at: Date,
 *   timeZone: string,
 *   withLinks?: boolean,       (R5b) say the buttons are below
 *   contact?: object|null,     the send-time Open Dental read (see contactLines);
 *   insurance?: object|null,   the send-time Open Dental insurance read (see insuranceSection);
 *                              absent = could not be read
 * }} input
 * @returns {{ subject: string, text: string }}
 */
function composeReferralLetter({ referral, entry, office, attached, onRequest, at, timeZone, withLinks = false, contact = null, insurance = null }) {
  const { dobLine, section: contactSection } = contactLines(contact);
  const patient = nameParts(referral.patient_name);
  const initial = patient.last ? `${patient.last[0].toUpperCase()}.` : '';
  const who = oneLine(`${patient.first} ${initial}`);
  const reason = oneLine(referral.reason);

  const subject = oneLine(`Referral from ${office.name} — ${who}${who ? ', ' : ''}${shortReason(reason)}`);

  const last = specialistLastName(entry.specialist_name);
  const greeting = last ? `Dear Dr. ${last},` : 'Dear Doctor,';

  const header = [office.name, office.address, office.phone].filter(Boolean).join('\n');
  const narrative = String(referral.narrative ?? '').trim();
  const doctorNote = referral.doctor_note == null ? '' : String(referral.doctor_note);

  const files = [];
  if (attached.length) files.push(`Attached: ${attached.join(', ')}`);
  if (onRequest.length) files.push(`${ON_REQUEST_LEAD}: ${onRequest.join(', ')}`);
  if (!files.length) files.push('No attachments.');

  const signature = [
    'Sincerely,',
    signedBy(referral.referring_provider),
    office.name,
    office.phone,
    `Reply to: ${office.replyTo}`,
  ]
    .filter(Boolean)
    .join('\n');

  const paragraphs = [
    greeting,
    `Please find our referral letter for ${who || 'your new patient'} below.`,
    header,
    letterDate(at, timeZone),
    [`Patient: ${patient.full}`, dobLine].join('\n'),
    contactSection,
    insuranceSection(insurance),
    `We are referring ${patient.first || 'this patient'} for ${inSentence(reason)}${/[.!?]$/.test(reason) ? '' : '.'}`,
    `Clinical summary:\n${narrative || 'None provided.'}`,
    [`Teeth: ${teethText(referral.teeth)}`, `Urgency: ${contract.TC_REFERRAL_URGENCY_LABELS[referral.urgency] || referral.urgency}`].join('\n'),
    // Verbatim: the doctor's own words, as stored. Never trimmed or filled.
    ...(doctorNote.trim() ? [`Doctor's note:\n${doctorNote}`] : []),
    files.join('\n'),
    FINDINGS_PARAGRAPH,
    signature,
    ...(withLinks ? [LINKS_PARAGRAPH] : []),
  ];
  return { subject, text: paragraphs.join('\n\n') };
}

/**
 * (SP-1a) The MINIMAL referral email an office with the secure page switched on
 * sends the specialist: who referred a patient, the patient as "{First} {Last
 * initial}.", and the one button. NOTHING ELSE — no reason, teeth, urgency,
 * notes, date of birth, phone, insurance or file names, and no attachments
 * (the caller attaches none). The letter itself is on the secure page.
 *
 *   SUBJECT  New referral from {office}            (no patient identity)
 *   TEXT     Hello {specialist practice},
 *            {office} has referred a patient to your care ({First} {L}.).
 *   BUTTON   View referral securely                (drawn by the renderer)
 *   AFTER    the code / 30-day sentences; "Questions: reply to this email."
 *
 * @param {{ patientName: string, entry: { practice_name?: string|null, specialist_name?: string|null },
 *           office: { name: string } }} input
 * @returns {{ subject: string, text: string, after: string }}
 */
function composeSecureNotice({ patientName, entry, office }) {
  const patient = nameParts(patientName);
  const initial = patient.last ? `${patient.last[0].toUpperCase()}.` : '';
  const who = oneLine(`${patient.first} ${initial}`);
  const practice = oneLine(entry.practice_name) || oneLine(entry.specialist_name);
  const officeName = oneLine(office.name);
  return {
    subject: oneLine(`New referral from ${officeName}`),
    text: [
      practice ? `Hello ${practice},` : 'Hello,',
      `${officeName} has referred a patient to your care${who ? ` (${who})` : ''}.`,
    ].join('\n\n'),
    after: [SECURE_PAGE_CODE_PARAGRAPH, SECURE_PAGE_QUESTIONS].join('\n\n'),
  };
}

/**
 * (R5b) What the patient notice says the visit is FOR when nobody wrote a
 * reason in plain words. The referral's `reason` is clinical shorthand
 * written for the specialist, so it is never used here.
 */
const PATIENT_REASON_FALLBACK = 'a specialist consultation';

/**
 * The staff-written reason in plain words (tc_referrals.patient_reason), as
 * the sentence "…referred you to X for ___." takes it: one line, no trailing
 * full stop (the sentence has its own). '' when there is none.
 * @param {unknown} patientReason
 */
function plainReason(patientReason) {
  return oneLine(patientReason).replace(/[.!?\s]+$/, '');
}

/** (R5b) The sources a patient was SEEN for: the notice may say "as we discussed at your visit". */
const VISIT_SOURCE_KINDS = Object.freeze(['hyg_visit', 'checkout']);

/**
 * (R5b) The patient's notice, in the PM's approved words: subject, the text
 * ABOVE the button, and the text BELOW it (the renderer draws the button
 * between them).
 *
 * @param {{
 *   patientName: string,       the referral's stored name; only the first name is used
 *   referringProvider?: string|null,
 *   entry: { practice_name?: string|null, specialist_name?: string|null, phone?: string|null },
 *   office: { name: string, phone: string|null },
 *   withFiles: boolean,        files went WITH the letter (not just "on request")
 *   sourceKind: string,        where the referral was started (tc_referrals.source_kind)
 *   patientReason?: string|null, the reason in plain words; blank = the generic phrase
 * }} input
 * @returns {{ subject: string, text: string, after: string }}
 */
function composePatientNotice({ patientName, referringProvider = null, entry, office, withFiles, sourceKind, patientReason = null }) {
  const forWhat = plainReason(patientReason) || PATIENT_REASON_FALLBACK;
  const first = nameParts(patientName).first;
  const specialistOffice = oneLine(entry.practice_name) || oneLine(entry.specialist_name) || 'the specialist';
  const phone = oneLine(entry.phone);
  const doctor = signedBy(referringProvider);
  // "As we discussed at your visit," only where there WAS a visit behind it
  // (PM ruling): a referral started from a call, a case or by hand drops it.
  const opening = VISIT_SOURCE_KINDS.includes(sourceKind) ? 'As we discussed at your visit, ' : '';

  const subject = oneLine(`We've sent your referral to ${specialistOffice}`);
  const text = [
    first ? `Hi ${first},` : 'Hello,',
    `${opening}${doctor || office.name} has referred you to ${specialistOffice} for ${forWhat}. We've already sent them your information${withFiles ? ' and X-rays' : ''}, so they'll know exactly why you're coming.`,
    phone
      ? `Here's what to do next: call them at ${phone} to set up your appointment.`
      : `Here's what to do next: call them to set up your appointment.${office.phone ? ` If you need their number, call us at ${office.phone}.` : ''}`,
    "Already scheduled? Tap below and tell us the date — we'll make sure everything is ready on our end.",
  ].join('\n\n');
  const after = [
    `After your specialist visit, we'll follow up to plan any remaining treatment here at ${office.name}. If anything comes up in the meantime, just reply to this email${office.phone ? ` or call us at ${office.phone}` : ''}.`,
    "We're with you through the whole process.",
    office.name,
  ].join('\n\n');
  return { subject, text, after };
}

module.exports = {
  DOB_LINE,
  NOT_ON_FILE,
  CONTACT_UNAVAILABLE,
  INSURANCE_UNAVAILABLE,
  INSURANCE_NONE,
  SUBSCRIBER_ID_WITHHELD,
  FINDINGS_PARAGRAPH,
  ON_REQUEST_LEAD,
  SPECIALIST_LINK_LABELS,
  LINKS_PARAGRAPH,
  PATIENT_LINK_LABEL,
  WITHHELD_DOB,
  WITHHELD_CONTACT,
  WITHHELD_INSURANCE,
  SECURE_PAGE_LINK_LABEL,
  SECURE_PAGE_CODE_PARAGRAPH,
  SECURE_PAGE_QUESTIONS,
  composeSecureNotice,
  PATIENT_REASON_FALLBACK,
  VISIT_SOURCE_KINDS,
  composePatientNotice,
  nameParts,
  specialistLastName,
  shortReason,
  teethText,
  composeReferralLetter,
  contactLines,
  insuranceSection,
  birthDateText,
  plainReason,
};
