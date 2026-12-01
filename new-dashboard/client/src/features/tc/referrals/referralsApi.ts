/**
 * Referrals api (queue item 52, R1). One function per route in
 * backend/routes/tc/referrals.js; every answer is parsed through the shared
 * contract, so a server that drifted is a loud error here, not a quiet blank.
 */
import { z } from "zod";

import { tcFetchObjectUrl, tcRequest, tcUpload, TcApiError } from "@/features/tc/api";
import {
  TcReferralDirectoryEntry,
  TcReferralSettingsResponse,
  TcReferralsStatus,
  TcReferral,
  TcReferralSignoffSummary,
  TcReferralAttachment,
  TcReferralSendOutcome,
  TcReferralChartMilestone,
  TcReferralDeleteResponse,
  TcReferralDirectoryFormResponse,
  TcReferralWaitingResponse,
  type TcReferralDirectoryForm,
  type TcReferralSentMethod,
  type TcReferralChartNoteRequest,
  type TcReferralCorrespondenceRequest,
  type TcReferralCreateRequest,
  type TcReferralDirectoryInput,
  type TcReferralDoctorEdit,
  type TcReferralFieldsEdit,
  type TcReferralHubQuery,
  type TcReferralInput,
  type TcReferralSignoffMode,
  type TcReferralVerbalVerb,
} from "@shared/tc/referrals";
import type { OfficeId } from "@shared/tc/contract";
import {
  ReferralTemplateSaveResponse,
  ReferralTemplatesResponse,
  type ReferralTemplateKind,
  type ReferralTemplateState,
} from "@shared/tc/referralTemplates";

/** Parse, or throw the mismatch in words. */
function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new TcApiError("The referrals answer could not be read", 0, "CONTRACT_MISMATCH", null, []);
  }
  return parsed.data;
}

const ListResponse = z.object({ success: z.literal(true), entries: z.array(TcReferralDirectoryEntry) });
const OneResponse = z.object({ success: z.literal(true), entry: TcReferralDirectoryEntry });

/** Is referrals switched on for this office? Never refused by the server. */
export async function getReferralsStatus(office: OfficeId): Promise<TcReferralsStatus> {
  return parse(TcReferralsStatus, await tcRequest<unknown>("/tc/referrals/status", { office }));
}

export async function listDirectory(office: OfficeId, includeInactive: boolean): Promise<TcReferralDirectoryEntry[]> {
  const res = parse(
    ListResponse,
    await tcRequest<unknown>("/tc/referrals/directory", {
      office,
      params: includeInactive ? { includeInactive: "true" } : {},
    }),
  );
  return res.entries;
}

// ── RF-1: a specialist's own referral form ─────────────────────────────────

/**
 * Upload (or replace — the server keeps every earlier version) a specialist's
 * blank referral form. PDF, PNG or JPEG, ≤ 10 MB; the server sniffs the bytes.
 */
export async function uploadDirectoryForm(office: OfficeId, entryId: string, file: File): Promise<TcReferralDirectoryForm> {
  return parse(TcReferralDirectoryFormResponse, await tcUpload<unknown>(`/tc/referrals/directory/${entryId}/form`, office, file))
    .form;
}

/** The current form's bytes, as an object URL (an audited view on the server). The caller revokes it. */
export async function openDirectoryForm(office: OfficeId, entryId: string): Promise<string> {
  return tcFetchObjectUrl(`/tc/referrals/directory/${entryId}/form`, office);
}

// ── RF-1c: referrals waiting on the specialist ──────────────────────────────

/** This office's quiet referrals (sent, nothing back 7+ days), quietest first. */
export async function listWaitingReferrals(office: OfficeId): Promise<TcReferral[]> {
  return parse(TcReferralWaitingResponse, await tcRequest<unknown>("/tc/referrals/waiting", { office })).referrals;
}

export async function createDirectoryEntry(
  office: OfficeId,
  input: TcReferralDirectoryInput,
): Promise<TcReferralDirectoryEntry> {
  const res = parse(
    OneResponse,
    await tcRequest<unknown>("/tc/referrals/directory", { office, method: "POST", body: input }),
  );
  return res.entry;
}

export async function updateDirectoryEntry(
  office: OfficeId,
  entryId: string,
  input: TcReferralDirectoryInput,
): Promise<TcReferralDirectoryEntry> {
  const res = parse(
    OneResponse,
    await tcRequest<unknown>(`/tc/referrals/directory/${entryId}`, { office, method: "PUT", body: input }),
  );
  return res.entry;
}

export async function deleteDirectoryEntry(office: OfficeId, entryId: string): Promise<void> {
  await tcRequest<unknown>(`/tc/referrals/directory/${entryId}`, { office, method: "DELETE" });
}

/**
 * SP-1a: end every secure-page session of this office for the entry's current
 * email address. Returns how many browsers were signed out.
 */
export async function signOutDirectoryDevices(office: OfficeId, entryId: string): Promise<number> {
  const body = await tcRequest<unknown>(`/tc/referrals/directory/${entryId}/sign-out-devices`, { office, method: "POST" });
  const n = body && typeof body === "object" ? (body as { signedOut?: unknown }).signedOut : undefined;
  return typeof n === "number" ? n : 0;
}

export async function getReferralSettings(office: OfficeId): Promise<TcReferralSettingsResponse> {
  return parse(TcReferralSettingsResponse, await tcRequest<unknown>("/tc/referrals/settings", { office }));
}

export async function updateReferralSettings(
  office: OfficeId,
  change: { signoffRequired?: boolean; signoffMode?: TcReferralSignoffMode; autosendOnApproval?: boolean },
): Promise<TcReferralSettingsResponse> {
  return parse(
    TcReferralSettingsResponse,
    await tcRequest<unknown>("/tc/referrals/settings", { office, method: "PUT", body: change }),
  );
}

// ── Referral note templates (per office) ────────────────────────────────────

/** Both kinds for this office (blank = no prefill), and whether this user may change them. */
export async function getReferralTemplates(office: OfficeId): Promise<ReferralTemplatesResponse> {
  return parse(ReferralTemplatesResponse, await tcRequest<unknown>("/tc/referrals/templates", { office }));
}

/** Save one kind's wording ("" clears it). Answers the template as stored. */
export async function saveReferralTemplate(
  office: OfficeId,
  kind: ReferralTemplateKind,
  body: string,
): Promise<ReferralTemplateState> {
  return parse(
    ReferralTemplateSaveResponse,
    await tcRequest<unknown>(`/tc/referrals/templates/${kind}`, { office, method: "PUT", body: { body } }),
  ).template;
}

// ── R2 (item 53): referrals and the sign-off queue ──────────────────────────

const ReferralResponse = z.object({ success: z.literal(true), referral: TcReferral });
const ReferralListResponse = z.object({ success: z.literal(true), referrals: z.array(TcReferral) });

/** A case's referrals, or a checkout's. Newest first. */
export async function listReferrals(
  office: OfficeId,
  filter: { caseId: string } | { handoffId: string } | { callId: string },
): Promise<TcReferral[]> {
  const res = parse(ReferralListResponse, await tcRequest<unknown>("/tc/referrals", { office, params: filter }));
  return res.referrals;
}

/**
 * Start a referral FROM a case or a checkout, or (R6.2) by hand for a patient
 * picked from Open Dental (`{ patNum }`); the server derives — or, for a
 * PatNum, re-reads from this office's Open Dental — the patient.
 */
export async function createReferral(
  office: OfficeId,
  source: TcReferralCreateRequest["source"],
  referral: TcReferralInput,
): Promise<TcReferral> {
  const res = parse(
    ReferralResponse,
    await tcRequest<unknown>("/tc/referrals", { office, method: "POST", body: { source, referral } }),
  );
  return res.referral;
}

export async function getReferral(office: OfficeId, referralId: string): Promise<TcReferral> {
  return parse(ReferralResponse, await tcRequest<unknown>(`/tc/referrals/${referralId}`, { office })).referral;
}

export async function updateReferral(office: OfficeId, referralId: string, referral: TcReferralInput): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}`, { office, method: "PUT", body: referral }),
  ).referral;
}

/**
 * submit / withdraw / cancel — the TC side's verbs. `note` (optional) goes on
 * the history line; a blank one is not sent.
 */
export async function referralVerb(
  office: OfficeId,
  referralId: string,
  verb: "submit" | "withdraw" | "cancel",
  note?: string,
): Promise<TcReferral> {
  const body = note && note.trim() ? { note: note.trim() } : {};
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/${verb}`, { office, method: "POST", body }),
  ).referral;
}

/**
 * Delete a never-sent DRAFT. The server refuses (409) every other status, and a
 * draft that was ever sent, marked sent, emailed to the patient, logged or
 * charted — those can only be cancelled.
 */
export async function deleteReferral(office: OfficeId, referralId: string): Promise<TcReferralDeleteResponse> {
  return parse(
    TcReferralDeleteResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}`, { office, method: "DELETE" }),
  );
}

// The doctor's side (tc.referral_signoff).

export async function getSignoffSummary(office: OfficeId): Promise<TcReferralSignoffSummary> {
  return parse(TcReferralSignoffSummary, await tcRequest<unknown>("/tc/referrals/signoff/summary", { office }));
}

export async function listSignoffQueue(office: OfficeId): Promise<TcReferral[]> {
  return parse(ReferralListResponse, await tcRequest<unknown>("/tc/referrals/signoff/queue", { office })).referrals;
}

export async function getSignoffReferral(office: OfficeId, referralId: string): Promise<TcReferral> {
  return parse(ReferralResponse, await tcRequest<unknown>(`/tc/referrals/signoff/${referralId}`, { office })).referral;
}

export async function approveReferral(office: OfficeId, referralId: string): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/signoff/${referralId}/approve`, { office, method: "POST", body: {} }),
  ).referral;
}

export async function declineReferral(office: OfficeId, referralId: string, reason: string): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/signoff/${referralId}/decline`, {
      office,
      method: "POST",
      body: { reason },
    }),
  ).referral;
}

// ── R6 (item 56): the hub, edits, return, the manual marks ──────────────────

/** Every referral for the office (tc.full), narrowed by the hub's filters. Audited. */
export async function listHub(office: OfficeId, filter: TcReferralHubQuery = {}): Promise<TcReferral[]> {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(filter)) if (v !== undefined && v !== "") params[k] = String(v);
  return parse(ReferralListResponse, await tcRequest<unknown>("/tc/referrals/hub", { office, params })).referrals;
}

/** Staff field edit — a draft or one awaiting sign-off. */
export async function editReferralFields(
  office: OfficeId,
  referralId: string,
  fields: TcReferralFieldsEdit,
): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/fields`, { office, method: "PATCH", body: fields }),
  ).referral;
}

/** Approved → back to sign-off, with the edit in the same step. */
export async function reopenReferral(
  office: OfficeId,
  referralId: string,
  fields?: TcReferralFieldsEdit,
): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/reopen`, {
      office,
      method: "POST",
      body: fields ? { fields } : {},
    }),
  ).referral;
}

/** The marks: a person's record of what happened OUTSIDE the app. They send nothing. */
export type ReferralMark = "mark_sent" | "mark_acknowledged" | "mark_patient_seen" | "close";
const MARK_PATHS: Record<ReferralMark, string> = {
  mark_sent: "mark-sent",
  mark_acknowledged: "mark-acknowledged",
  mark_patient_seen: "mark-patient-seen",
  close: "close",
};

export async function markReferral(
  office: OfficeId,
  referralId: string,
  mark: ReferralMark,
  text: string,
  /** RF-1b: mark sent only — how it went, when staff said. */
  method?: TcReferralSentMethod,
): Promise<TcReferral> {
  const sent = { ...(method ? { method } : {}), ...(text.trim() ? { how: text } : {}) };
  const body = mark === "mark_sent" ? (method ? sent : { how: text }) : text.trim() ? { note: text } : {};
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/${MARK_PATHS[mark]}`, { office, method: "POST", body }),
  ).referral;
}

// ── R6.9: the correspondence log ────────────────────────────────────────────

/**
 * Record a call / email / fax with the specialist's office or the patient that
 * happened OUTSIDE the app. Never moves the status; sends nothing. Resolves
 * with the referral read back, history included.
 */
export async function logReferralCorrespondence(
  office: OfficeId,
  referralId: string,
  body: TcReferralCorrespondenceRequest,
): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/correspondence`, { office, method: "POST", body }),
  ).referral;
}

// ── R6.10: chart notes ──────────────────────────────────────────────────────

const ChartNoteResponse = z.object({
  success: z.literal(true),
  milestone: TcReferralChartMilestone,
  commLogNum: z.number().int().positive(),
  referral: TcReferral,
});

/**
 * Write ONE milestone's approved note to the patient's Open Dental chart. The
 * body is the milestone and the exact words — the server takes the patient,
 * the office, the commlog type and the date from the referral. Resolves only
 * once the note was read back from Open Dental; anything else throws with the
 * server's own sentence (and code), and nothing reads as written.
 */
export async function writeReferralChartNote(
  office: OfficeId,
  referralId: string,
  body: TcReferralChartNoteRequest,
): Promise<{ referral: TcReferral; commLogNum: number }> {
  const out = parse(
    ChartNoteResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/chart-notes`, { office, method: "POST", body }),
  );
  return { referral: out.referral, commLogNum: out.commLogNum };
}

// ── R5: email it to the specialist ──────────────────────────────────────────

const SendResponse = z.object({ success: z.literal(true), referral: TcReferral, outcome: TcReferralSendOutcome });

/**
 * Email an approved referral to its specialist. No body: the server derives
 * the office, the recipient and the letter. Resolves only once ACS accepted it
 * and the referral reads `sent`; anything else throws with the server's
 * sentence (a 409 REFERRAL_EMAIL_CONFLICT says the email went out anyway).
 */
export async function sendReferralEmail(
  office: OfficeId,
  referralId: string,
): Promise<{ referral: TcReferral; outcome: TcReferralSendOutcome }> {
  const res = parse(
    SendResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/send-email`, { office, method: "POST", body: {} }),
  );
  return { referral: res.referral, outcome: res.outcome };
}

/** The doctor's view of the office's active specialists (the directory itself is tc.full). */
export async function listSignoffDirectory(office: OfficeId): Promise<TcReferralDirectoryEntry[]> {
  return parse(ListResponse, await tcRequest<unknown>("/tc/referrals/signoff/directory", { office })).entries;
}

/** The doctor edits at sign-off. */
export async function doctorEditReferral(
  office: OfficeId,
  referralId: string,
  fields: TcReferralDoctorEdit,
): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/signoff/${referralId}/fields`, { office, method: "PATCH", body: fields }),
  ).referral;
}

/** Send it back to the submitter with a question (required). */
export async function returnReferral(office: OfficeId, referralId: string, comment: string): Promise<TcReferral> {
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/signoff/${referralId}/return`, {
      office,
      method: "POST",
      body: { comment },
    }),
  ).referral;
}

// ── Verbal sign-off (mode 'verbal'): a tc.full user records a doctor's OK ───

/** What each verbal move sends besides the doctor: a note, a reason, a question. */
export type VerbalSignoffBody =
  | { verb: "approve"; note?: string }
  | { verb: "decline"; reason: string }
  | { verb: "return"; comment: string };

const VERBAL_PATHS: Record<TcReferralVerbalVerb, string> = {
  approve: "verbal-approve",
  decline: "verbal-decline",
  return: "verbal-return",
};

/**
 * POST /tc/referrals/:id/verbal-approve | verbal-decline | verbal-return. The
 * doctor is a provider-directory id. The server refuses (409
 * SIGNOFF_NOT_VERBAL) unless this office's mode is 'verbal'.
 */
export async function verbalSignoff(
  office: OfficeId,
  referralId: string,
  providerId: string,
  move: VerbalSignoffBody,
): Promise<TcReferral> {
  const { verb, ...rest } = move;
  return parse(
    ReferralResponse,
    await tcRequest<unknown>(`/tc/referrals/${referralId}/${VERBAL_PATHS[verb]}`, {
      office,
      method: "POST",
      body: { providerId, ...rest },
    }),
  ).referral;
}

// ── R4 (item 55): attachments ───────────────────────────────────────────────

const AttachmentResponse = z.object({ success: z.literal(true), attachment: TcReferralAttachment });
const AttachmentListResponse = z.object({ success: z.literal(true), attachments: z.array(TcReferralAttachment) });

/**
 * One file onto a referral. The server decides the type from the bytes.
 * `signoff` uploads through the doctor's route (R6.2: only while it awaits
 * sign-off); the handler and its limits are the same either way.
 */
export async function uploadReferralAttachment(
  office: OfficeId,
  referralId: string,
  file: File,
  signoff = false,
): Promise<TcReferralAttachment> {
  const base = signoff ? "/tc/referrals/signoff" : "/tc/referrals";
  return parse(AttachmentResponse, await tcUpload<unknown>(`${base}/${referralId}/attachments`, office, file))
    .attachment;
}

/** A referral's files. `signoff` reads them through the doctor's route. */
export async function listReferralAttachments(
  office: OfficeId,
  referralId: string,
  signoff = false,
): Promise<TcReferralAttachment[]> {
  const base = signoff ? "/tc/referrals/signoff" : "/tc/referrals";
  return parse(AttachmentListResponse, await tcRequest<unknown>(`${base}/${referralId}/attachments`, { office }))
    .attachments;
}

/** Open one file (an audited view on the server) as an object URL. */
export async function openReferralAttachment(
  office: OfficeId,
  referralId: string,
  attachmentId: string,
  signoff = false,
): Promise<string> {
  const base = signoff ? "/tc/referrals/signoff" : "/tc/referrals";
  return tcFetchObjectUrl(`${base}/${referralId}/attachments/${attachmentId}`, office);
}
