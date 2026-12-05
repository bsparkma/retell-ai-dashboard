/**
 * CB-A — "Accept this plan" on the patient's treatment plan page (CB-P1).
 *
 * On a LIVE plan page, opened with a verified session for that exact version,
 * the patient may accept the plan: they read the office's financial-consent
 * wording, tick "I accept this treatment plan and estimate", type their full
 * name and, if they like, say when suits them for an appointment. The server
 * records ONE immutable acceptance per sent version
 * (tc_plan_page_acceptances, tenant migration 1797100000000), moves the case
 * to Accepted through the existing status transition, puts a "Schedule this
 * patient" follow-up on the case and tells the TC team inside CareIN.
 *
 * THREE GATES, all of them, before the section is drawn at all:
 *   1. the office's tc_plan_page_enabled switch (the page itself is live);
 *   2. the office's tc_plan_accept_enabled switch (default OFF);
 *   3. APPROVED financial-consent wording for the office
 *      (tc_plan_accept_consent). CareIN ships NO approved wording: only the
 *      clearly marked draft below, which can never be approved as it stands.
 * With any gate closed the page is byte for byte what CB-P1 drew.
 *
 * This module is pure: vocabulary, request shapes, the consent hash, the
 * accept section's HTML, the printable "Accepted plan" record, the device
 * label and the ready-made chart-note wording. Every value is escaped; nothing
 * emits a script.
 */
import { z } from "zod";
import { OPEN_CASE_STATUSES, TERMINAL_CASE_STATUSES } from "./contract";
import { plainTextProblem, sha256Hex } from "./consultContent";
import {
  PLAN_ACCEPT_TIMES,
  PLAN_ACCEPT_TIME_LABELS,
  PLAN_PAGE_PUBLIC_PATH,
  PlanAcceptTime,
  planPageDate,
  planPageEscape,
  renderPlanPageDocument,
  type PlanChartEvent,
  type TcPlanPageContent,
} from "./planPage";

const esc = planPageEscape;

// ── Fixed values ────────────────────────────────────────────────────────────

/** The financial-consent wording: plain text, up to this many characters. */
export const PLAN_ACCEPT_CONSENT_MAX = 4000;
/** The typed full name. */
export const PLAN_ACCEPT_NAME_MIN = 2;
export const PLAN_ACCEPT_NAME_MAX = 120;
/** The optional note to the office on "Request my appointment". */
export const PLAN_ACCEPT_NOTE_MAX = 300;

/** The marker that makes the shipped placeholder unapprovable. */
export const PLAN_ACCEPT_DRAFT_MARKER = "[DRAFT - NOT APPROVED]";

/**
 * The PLACEHOLDER the consent editor starts from. It is NOT approved, is
 * never seeded as approved, and cannot be approved while it carries the
 * marker: an office must read it, make it its own (its lawyer's wording) and
 * approve it. Until then "Accept this plan" is not offered anywhere.
 */
export const PLAN_ACCEPT_DRAFT_CONSENT =
  `${PLAN_ACCEPT_DRAFT_MARKER} Replace this text with your office's own approved financial consent before turning on online acceptance.\n\n` +
  "I have read this treatment plan and its estimate. I understand the figures are an estimate, not a guarantee of insurance payment, and that I am responsible for any amount my insurance does not pay. " +
  "I understand the plan may change if my dentist finds something new, and that the office will review any change with me first.";

/**
 * The case statuses an acceptance MOVES to Accepted from: the open working
 * statuses, including nurture and considering — a patient who says yes is
 * exactly the outcome (PM interim ruling, fix round 1, awaiting Beau).
 * NOT financing_pending: the acceptance is recorded, the status is kept
 * (financing is still open) and the follow-up says so. A terminal status
 * (accepted, partially_accepted, scheduled, started, completed) or lost is
 * never moved either: the acceptance is still recorded.
 */
export const PLAN_ACCEPT_MOVES_FROM = [
  "hygiene_review",
  "diagnosed",
  "pending_tc",
  "pending_pt",
  "presented",
  "considering",
  "nurture",
] as const satisfies readonly (typeof OPEN_CASE_STATUSES)[number][];

/**
 * A case already scheduled, in treatment or completed gets NO "Schedule this
 * patient" follow-up on acceptance — only the recorded acceptance and a case
 * event (PM interim ruling, fix round 1, awaiting Beau).
 */
export const PLAN_ACCEPT_NO_FOLLOWUP = ["scheduled", "started", "completed"] as const satisfies readonly (typeof TERMINAL_CASE_STATUSES)[number][];

/** Refusal codes of the coordinator's accept / consent routes (each with its HTTP status). */
export const TC_PLAN_ACCEPT_ERROR_CODES = [
  "PLAN_ACCEPT_CONSENT_CONFLICT", // 409 — the wording was saved since this was opened
  "PLAN_ACCEPT_CONSENT_INVALID", // 400 — the wording is empty, too long or not plain text
  "PLAN_ACCEPT_CONSENT_DRAFT", // 400 — the shipped placeholder cannot be approved
  "PLAN_ACCEPT_CONSENT_CHANGED", // 409 — what was approved is not what is stored now
  "PLAN_ACCEPT_NOT_ACCEPTED", // 404 on the record route (no acceptance on that version); 409 on the chart-item route
] as const;
export type TcPlanAcceptErrorCode = (typeof TC_PLAN_ACCEPT_ERROR_CODES)[number];

/** The audit slug a refusal is recorded under (prior_state is slug-only by CHECK). */
export function planAcceptRefusalSlug(code: TcPlanAcceptErrorCode): string {
  return code.toLowerCase();
}

// ── The consent wording ─────────────────────────────────────────────────────

/** The hash an approval names: the exact wording, versioned. Pure. */
export function planAcceptConsentHash(text: string): string {
  return sha256Hex(`plan-accept-consent:v1\n${text}`);
}

/** Why a consent wording cannot be saved, or null. */
export function planAcceptConsentProblem(text: string): string | null {
  if (text.trim() === "") return "The wording is empty";
  if (text.length > PLAN_ACCEPT_CONSENT_MAX) return `The wording is longer than ${PLAN_ACCEPT_CONSENT_MAX} characters`;
  return plainTextProblem(text);
}

/** Lower-case, one space for any whitespace, one hyphen for any dash, straight apostrophes. Pure. */
function draftNormal(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D-]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/ ?- ?/g, "-")
    .trim();
}

/** The placeholder's own instruction sentence (its distinctive body), normalized. */
const DRAFT_BODY = draftNormal("Replace this text with your office's own approved financial consent");
const DRAFT_MARKER_NORMAL = draftNormal(PLAN_ACCEPT_DRAFT_MARKER);

/**
 * (Fix round 1, F2) Is this still CareIN's draft placeholder, however lightly
 * disguised? True when the text carries the marker or the placeholder's
 * instruction sentence, after folding case, whitespace, dashes (– — -) and
 * apostrophes. Such wording can never be approved. Pure.
 */
export function planAcceptConsentIsDraft(text: string): boolean {
  const n = draftNormal(text);
  return n.includes(DRAFT_MARKER_NORMAL) || n.includes(DRAFT_BODY);
}

/** PUT /api/tc/plan-accept/consent — the wording, against the version the editor loaded. */
export const TcPlanAcceptConsentSaveRequest = z
  .object({
    text: z.string().max(PLAN_ACCEPT_CONSENT_MAX),
    baseVersion: z.number().int().min(0),
  })
  .strict();
export type TcPlanAcceptConsentSaveRequest = z.infer<typeof TcPlanAcceptConsentSaveRequest>;

/** POST /api/tc/plan-accept/consent/approve — the version and the hash the approver read. */
export const TcPlanAcceptConsentApproveRequest = z
  .object({
    version: z.number().int().min(1),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type TcPlanAcceptConsentApproveRequest = z.infer<typeof TcPlanAcceptConsentApproveRequest>;

/** The office's consent wording, as the editor sees it. */
export const TcPlanAcceptConsentState = z
  .object({
    /** The stored wording, or the draft placeholder when the office has saved none. */
    text: z.string().max(PLAN_ACCEPT_CONSENT_MAX),
    /** 0 = nothing saved yet (the text is the placeholder). */
    version: z.number().int().min(0),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    approved: z.boolean(),
    approvedBy: z.string().max(320).nullable(),
    approvedAt: z.string().nullable(),
    updatedBy: z.string().max(320).nullable(),
    updatedAt: z.string().nullable(),
    isPlaceholder: z.boolean(),
    /** The office's tc_plan_accept_enabled switch. */
    acceptEnabled: z.boolean(),
    /** May this person edit and approve it (tc.consult_content). */
    canEdit: z.boolean(),
  })
  .strict();
export type TcPlanAcceptConsentState = z.infer<typeof TcPlanAcceptConsentState>;

// ── The patient's form ──────────────────────────────────────────────────────

/** A form field that may arrive once (a string) or many times (an array). */
const Many = z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(PlanAcceptTime).max(PLAN_ACCEPT_TIMES.length));

/** Control characters, bidi controls, zero-width characters, line separators, and < or >. */
// eslint-disable-next-line no-control-regex
const PERSON_TEXT_FORBIDDEN = /[<>\u0000-\u001F\u007F-\u009F\u200B-\u200D\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;

/** One line of a person's own words: no control characters, no < or >. */
function personText(min: number, max: number) {
  return z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(min)
        .max(max)
        .refine((s) => !PERSON_TEXT_FORBIDDEN.test(s), "Plain text only"),
    );
}

/**
 * POST /api/webhooks/plan-page/p/accept — the urlencoded form, STRICT: any
 * other field is refused. `consent` is the hash of the wording the page
 * showed (a change since then is refused, never silently accepted).
 */
export const TcPlanAcceptForm = z
  .object({
    t: z.string().min(1).max(200),
    csrf: z.string().min(1).max(200),
    consent: z.string().regex(/^[0-9a-f]{64}$/),
    agree: z.literal("yes"),
    name: personText(PLAN_ACCEPT_NAME_MIN, PLAN_ACCEPT_NAME_MAX),
    times: Many,
    note: z.preprocess((v) => (v === undefined ? "" : v), personText(0, PLAN_ACCEPT_NOTE_MAX)),
  })
  .strict();
export type TcPlanAcceptForm = z.infer<typeof TcPlanAcceptForm>;

/** The preferred times, de-duplicated, in the list's own order. Pure. */
export function planAcceptTimesInOrder(times: readonly string[]): PlanAcceptTime[] {
  return PLAN_ACCEPT_TIMES.filter((t) => times.includes(t));
}

/** "Mornings, Early in the week" — or "No preference given". Pure. */
export function planAcceptTimesText(times: readonly string[]): string {
  const ordered = planAcceptTimesInOrder(times);
  return ordered.length ? ordered.map((t) => PLAN_ACCEPT_TIME_LABELS[t]).join(", ") : "No preference given";
}

// ── The device summary ──────────────────────────────────────────────────────

/**
 * A coarse, human label for a browser's user-agent — "iPhone · Safari",
 * "Windows · Edge". Never the user-agent itself: the acceptance stores this
 * label and a hash, not the raw string. Pure.
 */
export function planAcceptDeviceLabel(userAgent: string | null | undefined): string {
  const ua = String(userAgent ?? "").slice(0, 512);
  const device = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Macintosh|Mac OS X/.test(ua)
            ? "Mac"
            : /Linux|CrOS/.test(ua)
              ? "Linux"
              : "Other device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS/.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS/.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Other browser";
  return `${device} · ${browser}`;
}

// ── The accept section (patient page) ───────────────────────────────────────

/** Scoped to the section, so CB-P1's own styles (and bytes) stay as they were. */
const ACCEPT_CSS =
  "<style>" +
  ".accept{border:2px solid #0f766e;border-radius:10px;padding:16px;margin:0 0 24px}" +
  ".accept .consent{white-space:pre-wrap;background:#f8fafc;border-radius:6px;padding:10px 12px;font-size:14px}" +
  ".accept .check{display:flex;gap:10px;align-items:flex-start;margin:0 0 12px}.accept .check input{width:22px;height:22px;margin:2px 0 0;flex:none}" +
  ".accept input.name{font-size:17px;letter-spacing:normal;max-width:none}" +
  ".accept fieldset{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:0 0 12px}" +
  ".accept legend{font-weight:600;font-size:15px;padding:0 4px}" +
  ".accept textarea{width:100%;font:inherit;font-size:15px;padding:8px;border:1px solid #cbd5e1;border-radius:6px;min-height:70px}" +
  ".accept .thanks{font-size:18px;font-weight:600;color:#166534}" +
  "</style>";

/** What the patient typed, kept when the form is drawn again with an error. */
export interface PlanAcceptFormValues {
  name: string;
  times: readonly string[];
  note: string;
}

export type PlanAcceptSectionInput =
  | {
      kind: "form";
      token: string;
      csrf: string;
      consentText: string;
      consentHash: string;
      error?: string;
      values?: PlanAcceptFormValues;
    }
  | { kind: "accepted"; acceptedAt: string; justNow?: boolean };

/**
 * The "Accept this plan" section, drawn into the page after the plan (the
 * renderer's trusted `after` slot), or the calm thank-you once this version
 * was accepted. Every value escaped. Pure.
 */
export function renderPlanAcceptSection(input: PlanAcceptSectionInput): string {
  if (input.kind === "accepted") {
    return (
      ACCEPT_CSS +
      '<section class="accept" data-section="accept" id="accept">' +
      '<h2>Thank you</h2><p class="thanks">You accepted this treatment plan.</p>' +
      `<p>We received it on ${esc(planPageDate(input.acceptedAt))}. The office will call you to schedule your appointment.</p>` +
      "</section>"
    );
  }
  const v = input.values ?? { name: "", times: [], note: "" };
  const box = (t: PlanAcceptTime) =>
    `<label class="check"><input type="checkbox" name="times" value="${esc(t)}"${v.times.includes(t) ? " checked" : ""}>` +
    `<span>${esc(PLAN_ACCEPT_TIME_LABELS[t])}</span></label>`;
  return (
    ACCEPT_CSS +
    '<section class="accept" data-section="accept" id="accept"><h2>Accept this plan</h2>' +
    (input.error ? `<p class="err" role="alert">${esc(input.error)}</p>` : "") +
    `<form method="post" action="${PLAN_PAGE_PUBLIC_PATH}/p/accept">` +
    `<input type="hidden" name="t" value="${esc(input.token)}">` +
    `<input type="hidden" name="csrf" value="${esc(input.csrf)}">` +
    `<input type="hidden" name="consent" value="${esc(input.consentHash)}">` +
    `<p class="consent">${esc(input.consentText)}</p>` +
    '<label class="check"><input type="checkbox" name="agree" value="yes" required>' +
    "<span>I accept this treatment plan and estimate</span></label>" +
    '<label for="accept-name">Your full name</label>' +
    `<input type="text" class="name" id="accept-name" name="name" autocomplete="name" minlength="${PLAN_ACCEPT_NAME_MIN}" maxlength="${PLAN_ACCEPT_NAME_MAX}" required value="${esc(v.name)}">` +
    "<fieldset><legend>Request my appointment (optional)</legend><p class=\"muted\">When suits you best?</p>" +
    PLAN_ACCEPT_TIMES.map(box).join("") +
    '<label for="accept-note">Anything the office should know? (optional)</label>' +
    `<textarea id="accept-note" name="note" maxlength="${PLAN_ACCEPT_NOTE_MAX}">${esc(v.note)}</textarea>` +
    "</fieldset>" +
    '<button type="submit">Accept this plan</button></form>' +
    '<p class="muted">Accepting does not book an appointment. The office will call you to schedule.</p>' +
    "</section>"
  );
}

// ── The printable "Accepted plan" record (coordinator) ──────────────────────

/** What the record shows besides the frozen snapshot. */
export interface PlanAcceptRecordInput {
  content: TcPlanPageContent;
  version: number;
  sentAt: string;
  acceptedAt: string;
  typedName: string;
  deviceLabel: string;
  preferredTimes: readonly string[];
  note: string;
  consentText: string;
  consentVersion: number;
  consentHash: string;
}

/** The record's own policy: no script, no external anything, no images (photos show as boxes). */
export const PLAN_ACCEPT_RECORD_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

/** "January 4, 2027, 3:05 PM" (Central). */
function stamp(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * The whole printable record: the frozen snapshot exactly as the patient saw
 * it (photos as labelled boxes), then the acceptance — the consent wording
 * shown, the typed name, when, and the device summary. The browser's
 * Print / Save as PDF is the v1 "PDF". Pure.
 */
export function renderPlanAcceptRecordDocument(r: PlanAcceptRecordInput): string {
  const record =
    '<section data-section="acceptance" style="border-top:2px solid #0f172a;padding-top:16px">' +
    "<h2>Accepted plan record</h2>" +
    '<dl class="money">' +
    `<dt>Plan version</dt><dd>${esc(r.version)}</dd>` +
    `<dt>Sent</dt><dd>${esc(stamp(r.sentAt))}</dd>` +
    `<dt>Accepted</dt><dd>${esc(stamp(r.acceptedAt))}</dd>` +
    `<dt>Typed full name</dt><dd>${esc(r.typedName)}</dd>` +
    `<dt>Device</dt><dd>${esc(r.deviceLabel)}</dd>` +
    `<dt>Preferred times</dt><dd>${esc(planAcceptTimesText(r.preferredTimes))}</dd>` +
    "</dl>" +
    (r.note ? `<h3>Note from the patient</h3><p class="note">${esc(r.note)}</p>` : "") +
    `<h3>Financial consent shown (wording version ${esc(r.consentVersion)})</h3>` +
    `<p class="note">${esc(r.consentText)}</p>` +
    '<p class="muted">The patient ticked "I accept this treatment plan and estimate" and typed their full name.</p>' +
    `<p class="muted">Consent wording fingerprint: ${esc(r.consentHash)}</p>` +
    '<p class="muted">To save a copy, use your browser\'s Print and choose Save as PDF.</p>' +
    "</section>";
  const doc = renderPlanPageDocument(r.content, { imageSrc: () => null, after: record });
  return doc.replace(
    '<meta charset="utf-8">',
    `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${esc(PLAN_ACCEPT_RECORD_CSP)}">`,
  );
}

// ── The ready-made chart-note wording (review-then-send) ────────────────────

/**
 * The note a TC may file for a plan event, through the existing "Log to
 * chart" dialog (AT-2): the dialog shows it, the TC may edit it, and only
 * their Confirm writes. Plain text. Pure.
 */
export function planChartNoteText(
  event: PlanChartEvent,
  facts: { version: number; at: string; expiresAt?: string; preferredTimes?: readonly string[] },
): string {
  if (event === "sent") {
    return (
      `Treatment plan sent to the patient by secure email link (plan version ${facts.version}) on ${stamp(facts.at)}.` +
      (facts.expiresAt ? ` Estimate valid until ${planPageDate(facts.expiresAt)}.` : "")
    );
  }
  return (
    `Patient accepted the treatment plan and estimate online (plan version ${facts.version}) on ${stamp(facts.at)}, ` +
    "after reading the office's financial consent (typed signature on file in CareIN). " +
    `Preferred appointment times: ${planAcceptTimesText(facts.preferredTimes ?? [])}. The accepted plan record is in CareIN.`
  );
}

// ── The team's alerts ───────────────────────────────────────────────────────

/** What raised an alert: the first verified view of a version, or its acceptance. */
export const PLAN_ACTIVITY_KINDS = ["viewed", "accepted"] as const;
export const PlanActivityKind = z.enum(PLAN_ACTIVITY_KINDS);
export type PlanActivityKind = z.infer<typeof PlanActivityKind>;

/** How far back the activity summary looks (the alert watch only needs the recent past). */
export const PLAN_ACTIVITY_WINDOW_HOURS = 24;
export const PLAN_ACTIVITY_MAX = 40;

/** GET /api/tc/plan-accept/activity — no name, no address, no words: ids and times only. */
export const TcPlanActivity = z
  .object({
    enabled: z.boolean(),
    events: z
      .array(
        z
          .object({
            kind: PlanActivityKind,
            pageId: z.string().uuid(),
            caseId: z.string().uuid(),
            version: z.number().int().min(1),
            at: z.string(),
          })
          .strict(),
      )
      .max(PLAN_ACTIVITY_MAX),
  })
  .strict();
export type TcPlanActivity = z.infer<typeof TcPlanActivity>;

/** The desktop pop-ups' fixed words: never a name, never an id (they can show on a locked screen). */
export const PLAN_ALERT_TITLE = "CareIN";
export const PLAN_ALERT_VIEWED_BODY = "A patient opened their treatment plan";
export const PLAN_ALERT_ACCEPTED_BODY = "A patient accepted their treatment plan";
