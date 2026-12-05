/**
 * TC module API client — the ONLY way TC pages talk to /api/tc.
 *
 * Differences from lib/api.ts's request() that make this wrapper necessary:
 *  - /api/tc errors carry `{ success:false, error, code }` (the `error` key,
 *    not `message`) — the main wrapper would surface "HTTP 403" instead of
 *    MODULE_NOT_ENTITLED. TcApiError preserves status + code + issues.
 *  - Every endpoint requires `?office=roland|valley` (never "all", never a
 *    header) — enforced here by typing office as OfficeId.
 *  - Money is integer cents end-to-end; list/queue endpoints return snake_case
 *    DB rows which are mapped to camelCase here so components never see them.
 *
 * Confirmed-save rule (Slice-0 standing rule): none of these functions toast.
 * They resolve with the server's persisted row or throw — callers toast
 * success ONLY after the promise resolves and keep dialogs open on rejection.
 */
import { handleUnauthorized } from "@/lib/api";
import type { z } from "zod";
import type { OrthoScreening } from "@shared/hyg/orthoScreening";
import type {
  CaseCategory,
  CaseStatus,
  ContactAttemptDetail,
  FollowupChannel,
  FollowupKind,
  FollowupSource,
  FollowupStatus,
  LibrarySection,
  LibrarySectionSchemas,
  LostReason,
  NurtureType,
  OfficeId,
  PatientInterestLevel,
  PerioStatus,
  PreauthStatus,
  PreauthType,
  RecallType,
  Radiograph,
  TcCase,
  TcCaseEvent,
  TcCaseItem,
  TcCasePhase,
  TcCommunication,
  TcConsult,
  TcConsultSaveRequest,
  TcEmailTemplate,
  TcGalleryCase,
  TcObjection,
  TcPreauthCase,
  TcSmileSimulation,
  Urgency,
} from "@shared/tc/contract";
import type {
  ConsultBlockApproveRequest,
  ConsultBlockCreateRequest,
  ConsultBlockDisableRequest,
  ConsultBlockResetRequest,
  ConsultBlockSaveRequest,
  TcConsultContentLibrary,
} from "@shared/tc/consultContent";
import { parseServedFunnel } from "./reports/funnel";
import {
  TcActivityChartPreview,
  TcActivityChartWritten,
  TcActivityPage,
  type ActivityScope,
} from "@shared/tc/activity";
// Type-only: the card state the case list carries (CO-4b).
import type { OdSyncCardState } from "./odSync/odSyncApi";
import type { NextTouchInput } from "@shared/tc/nextTouch";
import type {
  TcPlanPageContent,
  TcPlanPagePreviewRequest,
  TcPlanPageSendRequest,
  TcPlanPageStatus,
  TcPlanPageSummary,
  PlanChartEvent,
} from "@shared/tc/planPage";
import type {
  TcPlanAcceptConsentApproveRequest,
  TcPlanAcceptConsentSaveRequest,
  TcPlanAcceptConsentState,
  TcPlanActivity,
} from "@shared/tc/planAccept";
import type { ServedFunnel } from "./reports/funnel";

type CaseStatusId = z.infer<typeof CaseStatus>;
type PreauthStatusId = z.infer<typeof PreauthStatus>;
type UrgencyId = z.infer<typeof Urgency>;

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";
const DASHBOARD_TOKEN = (import.meta.env.VITE_DASHBOARD_API_TOKEN ?? "").trim();

// ── Error type ──────────────────────────────────────────────────────────────

export interface TcValidationIssue {
  path: string;
  code: string;
  message: string;
}

export class TcApiError extends Error {
  readonly status: number;
  /** Backend error code, e.g. MODULE_NOT_ENTITLED, LOST_REASON_REQUIRED. */
  readonly code: string | null;
  /** Present on 501 FEATURE_DISABLED responses. */
  readonly feature: string | null;
  readonly issues: TcValidationIssue[];

  constructor(
    message: string,
    status: number,
    code: string | null,
    feature: string | null,
    issues: TcValidationIssue[],
  ) {
    super(message);
    this.name = "TcApiError";
    this.status = status;
    this.code = code;
    this.feature = feature;
    this.issues = issues;
  }
}

/** Human-friendly line for a caught error — use in toast.error(...). */
export function tcErrorMessage(err: unknown): string {
  if (err instanceof TcApiError) {
    if (err.code === "MODULE_NOT_ENTITLED") {
      return "This practice isn't enabled for Treatment Coordinator yet.";
    }
    if (err.code === "FEATURE_DISABLED") return "This feature isn't enabled yet.";
    if (err.code === "OFFICE_NOT_CONNECTED") {
      return "OD not connected for this office yet.";
    }
    if (err.code === "OD_RESOURCE_UNAVAILABLE") {
      return "Open Dental hasn't enabled the data this needs. Ask your OD admin to enable it in the developer portal.";
    }
    if (err.code === "OD_UNAUTHORIZED") {
      return "Open Dental rejected the request. Check the practice's API credentials.";
    }
    if (err.code === "OD_READ_FAILED") return "Couldn't reach Open Dental. Try again in a moment.";
    if (err.code === "VALIDATION_FAILED" && err.issues.length > 0) {
      const first = err.issues[0];
      return first ? `${first.path ? `${first.path}: ` : ""}${first.message}` : err.message;
    }
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}

// ── Core request ────────────────────────────────────────────────────────────

export interface TcRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  office: OfficeId;
  params?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

/** Exported for feature modules with their own api file (features/tc/messaging). */
export async function tcRequest<T>(path: string, options: TcRequestOptions): Promise<T> {
  const { method = "GET", office, params, body } = options;
  const url = new URL(
    `${BASE}${path.startsWith("/") ? "" : "/"}${path}`,
    window.location.origin,
  );
  url.searchParams.set("office", office);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    });
  }
  const authHeaders: Record<string, string> = DASHBOARD_TOKEN
    ? { Authorization: `Bearer ${DASHBOARD_TOKEN}` }
    : {};
  const res = await fetch(url.toString(), {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...authHeaders },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  // TC has its own transport (office is a mandatory query param, and errors
  // carry a typed TC shape), so the shared client's 401 reaction has to be
  // invoked explicitly here — otherwise a session that expires while someone is
  // in the TC module fails silently and forever. Roles PR B.
  if (res.status === 401) handleUnauthorized();

  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const obj = (parsed ?? {}) as {
      error?: unknown;
      message?: unknown;
      code?: unknown;
      feature?: unknown;
      issues?: unknown;
    };
    const message =
      (typeof obj.error === "string" && obj.error) ||
      (typeof obj.message === "string" && obj.message) ||
      `HTTP ${res.status}`;
    const issues: TcValidationIssue[] = Array.isArray(obj.issues)
      ? obj.issues.filter(
          (i): i is TcValidationIssue =>
            typeof i === "object" && i !== null && "message" in i,
        )
      : [];
    throw new TcApiError(
      message,
      res.status,
      typeof obj.code === "string" ? obj.code : null,
      typeof obj.feature === "string" ? obj.feature : null,
      issues,
    );
  }
  return parsed as T;
}

/**
 * Item 55: one file, multipart, through TC's transport (office in the query,
 * the same auth, the same typed refusals). No Content-Type header: the browser
 * writes the multipart boundary itself.
 */
export async function tcUpload<T>(path: string, office: OfficeId, file: File): Promise<T> {
  const url = new URL(`${BASE}${path.startsWith("/") ? "" : "/"}${path}`, window.location.origin);
  url.searchParams.set("office", office);
  const form = new FormData();
  form.append("file", file, file.name);
  const res = await fetch(url.toString(), {
    method: "POST",
    credentials: "include",
    headers: DASHBOARD_TOKEN ? { Authorization: `Bearer ${DASHBOARD_TOKEN}` } : {},
    body: form,
  });
  if (res.status === 401) handleUnauthorized();
  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const obj = (parsed ?? {}) as { error?: unknown; code?: unknown };
    throw new TcApiError(
      typeof obj.error === "string" ? obj.error : `HTTP ${res.status}`,
      res.status,
      typeof obj.code === "string" ? obj.code : null,
      null,
      [],
    );
  }
  return parsed as T;
}

/**
 * Item 55: a protected file's bytes, as an object URL the caller opens and
 * later revokes. Fetched (not linked) so the bearer mode works too; every call
 * is a server-side audited view.
 */
export async function tcFetchObjectUrl(path: string, office: OfficeId): Promise<string> {
  const url = new URL(`${BASE}${path.startsWith("/") ? "" : "/"}${path}`, window.location.origin);
  url.searchParams.set("office", office);
  const res = await fetch(url.toString(), {
    credentials: "include",
    headers: DASHBOARD_TOKEN ? { Authorization: `Bearer ${DASHBOARD_TOKEN}` } : {},
  });
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) {
    let code: string | null = null;
    let message = `HTTP ${res.status}`;
    try {
      const obj = (await res.json()) as { error?: unknown; code?: unknown };
      if (typeof obj.error === "string") message = obj.error;
      if (typeof obj.code === "string") code = obj.code;
    } catch {
      /* not JSON */
    }
    throw new TcApiError(message, res.status, code, null, []);
  }
  return URL.createObjectURL(await res.blob());
}

/**
 * CO-3: POST a JSON body and take the answer as a file (a printout's PDF), with
 * TC's transport — office in the query, the same auth, the same typed refusals
 * when the server answers with JSON instead. The caller opens and later revokes
 * the object URL.
 */
export async function tcPostForObjectUrl(
  path: string,
  office: OfficeId,
  body: unknown,
): Promise<{ url: string; headers: Headers }> {
  const url = new URL(`${BASE}${path.startsWith("/") ? "" : "/"}${path}`, window.location.origin);
  url.searchParams.set("office", office);
  const res = await fetch(url.toString(), {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(DASHBOARD_TOKEN ? { Authorization: `Bearer ${DASHBOARD_TOKEN}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) {
    let code: string | null = null;
    let message = `HTTP ${res.status}`;
    try {
      const obj = (await res.json()) as { error?: unknown; code?: unknown };
      if (typeof obj.error === "string") message = obj.error;
      if (typeof obj.code === "string") code = obj.code;
    } catch {
      /* not JSON */
    }
    throw new TcApiError(message, res.status, code, null, []);
  }
  return { url: URL.createObjectURL(await res.blob()), headers: res.headers };
}

// ── Cases ───────────────────────────────────────────────────────────────────

/** GET /cases list item — TcCase scalars (no children) + timestamps. */
export type TcCaseSummary = Omit<
  TcCase,
  "phases" | "objections" | "followups" | "events" | "hygieneIntake"
> & {
  createdAt: string;
  updatedAt: string;
  /**
   * Item 33: the case arrived with a hygienist's ortho screening. Computed by
   * the list route from one office-scoped query; optional because a summary
   * folded back from a full TcCase (mergeCase) keeps the row's own value.
   */
  hasOrthoScreening?: boolean;
  /**
   * Item 50b: the case holds hygiene-visit treatment (a checkout) that nobody
   * has yet marked "entered in Open Dental". Same list-route computation and
   * the same optionality as hasOrthoScreening.
   */
  txNotInOd?: boolean;
  /**
   * CO-4b: the Open Dental sync's standing change on this case (the "Moved by
   * Open Dental sync" badge, with Undo) or its flag ("Open Dental no longer
   * matches — check"). Null when neither stands; optional for the same reason
   * as the two above.
   */
  odSync?: OdSyncCardState | null;
  /**
   * Next touch: the case's earliest pending follow-up (shared/tc/nextTouch.ts),
   * or null when it has none. Optional because an older server omits it; a
   * summary folded back from a full TcCase recomputes it from its followups.
   */
  nextTouch?: TcNextTouchSummary | null;
};

/** The compact next touch a pipeline card shows: date + owner. */
export interface TcNextTouchSummary {
  followupId: string;
  dueDate: string;
  owner: string | null;
  channel: z.infer<typeof FollowupChannel>;
  kind: z.infer<typeof FollowupKind>;
}

export interface TcCaseListFilters {
  status?: CaseStatusId;
  category?: z.infer<typeof CaseCategory>;
  assignee?: string;
}

export type TcItemCreate = Omit<TcCaseItem, "itemId" | "legacyItemId">;
export type TcPhaseCreate = Omit<TcCasePhase, "phaseId" | "items"> & {
  items?: TcItemCreate[];
};

/** POST /cases body — contract minus server-owned fields; most fields default. */
export type TcCaseCreate = Partial<
  Omit<
    TcCase,
    | "caseId"
    | "legacyId"
    | "officeId"
    | "statusChangedAt"
    | "phases"
    | "objections"
    | "followups"
    | "events"
    | "hygieneIntake"
  >
> & {
  patientName: string;
  category: z.infer<typeof CaseCategory>;
  status: CaseStatusId;
  urgency: UrgencyId;
  phases?: TcPhaseCreate[];
};

export type TcCaseScalarPatch = Partial<
  Omit<
    TcCase,
    | "caseId"
    | "legacyId"
    | "officeId"
    | "status"
    | "lostReason"
    | "statusChangedAt"
    | "phases"
    | "objections"
    | "followups"
    | "events"
    | "hygieneIntake"
  >
>;

export function listCases(
  office: OfficeId,
  filters?: TcCaseListFilters,
): Promise<TcCaseSummary[]> {
  return tcRequest<{ cases: TcCaseSummary[] }>("/tc/cases", {
    office,
    params: { ...filters },
  }).then((r) => r.cases);
}

export function createCase(office: OfficeId, input: TcCaseCreate): Promise<TcCase> {
  return tcRequest<{ case: TcCase }>("/tc/cases", {
    method: "POST",
    office,
    body: input,
  }).then((r) => r.case);
}

/**
 * AT-1: one page of the case's merged activity feed, newest first. `before` is
 * the previous page's nextCursor (keyset paging, never an offset). scope
 * "patient" adds the same patient's other cases in this office. Validated
 * against the shared schema so a drifted server is an error, not a blank row.
 */
export async function getCaseActivity(
  office: OfficeId,
  caseId: string,
  opts: { before?: string | null; limit?: number; scope?: ActivityScope } = {},
): Promise<TcActivityPage> {
  const body = await tcRequest<unknown>(`/tc/cases/${caseId}/activity`, {
    office,
    params: {
      before: opts.before ?? undefined,
      limit: opts.limit,
      scope: opts.scope ?? "case",
    },
  });
  return TcActivityPage.parse(body);
}

/**
 * AT-2: the "Log to chart" preview for one feed item — may it be charted, the
 * server-composed default text, the office and the commlog type. Read-only.
 */
export async function getActivityChartPreview(
  office: OfficeId,
  caseId: string,
  itemId: string,
): Promise<TcActivityChartPreview> {
  const body = await tcRequest<unknown>(
    `/tc/cases/${caseId}/activity/${encodeURIComponent(itemId)}/chart`,
    { office },
  );
  return TcActivityChartPreview.parse(body);
}

/**
 * AT-2: write ONE feed item to the patient's Open Dental chart. The body is the
 * exact text the person approved and an optional conversation date — nothing
 * else; the server derives the office, the PatNum and the commlog type.
 */
export async function logActivityToChart(
  office: OfficeId,
  caseId: string,
  itemId: string,
  body: { text: string; conversationDate?: string },
): Promise<TcActivityChartWritten> {
  const res = await tcRequest<unknown>(
    `/tc/cases/${caseId}/activity/${encodeURIComponent(itemId)}/chart`,
    { office, method: "POST", body },
  );
  return TcActivityChartWritten.parse(res);
}

export function getCase(office: OfficeId, caseId: string): Promise<TcCase> {
  return tcRequest<{ case: TcCase }>(`/tc/cases/${caseId}`, { office }).then((r) => r.case);
}

export function patchCase(
  office: OfficeId,
  caseId: string,
  patch: TcCaseScalarPatch,
): Promise<TcCase> {
  return tcRequest<{ case: TcCase }>(`/tc/cases/${caseId}`, {
    method: "PUT",
    office,
    body: patch,
  }).then((r) => r.case);
}

/** THE status transition path (mirrors backend guards in status.ts). */
/**
 * `changed` is whether the STATUS moved. `noteAdded` is true when the status
 * was unchanged but a note was submitted: the server kept it as a note_added
 * event. Optional so an older server that omits it reads as "no note kept".
 */
export interface TransitionResult {
  changed: boolean;
  noteAdded?: boolean;
  case: TcCase;
}

export function transitionCase(
  office: OfficeId,
  caseId: string,
  input: {
    status: CaseStatusId;
    lostReason?: z.infer<typeof LostReason> | null;
    note?: string;
    /**
     * Next touch set with a move INTO an open status. The server requires it
     * (409 NEXT_TOUCH_REQUIRED) unless the case already has a pending
     * follow-up, and refuses it on any other move. Send it only when it is used.
     */
    nextTouch?: z.input<typeof NextTouchInput>;
  },
): Promise<TransitionResult> {
  return tcRequest<TransitionResult>(`/tc/cases/${caseId}/status`, {
    method: "POST",
    office,
    body: { lostReason: null, note: "", ...input },
  });
}

export function deleteCase(office: OfficeId, caseId: string): Promise<void> {
  return tcRequest<{ success: true }>(`/tc/cases/${caseId}`, {
    method: "DELETE",
    office,
  }).then(() => undefined);
}

export function replacePhases(
  office: OfficeId,
  caseId: string,
  phases: TcPhaseCreate[],
): Promise<TcCase> {
  return tcRequest<{ case: TcCase }>(`/tc/cases/${caseId}/phases`, {
    method: "PUT",
    office,
    body: phases,
  }).then((r) => r.case);
}

export type TcObjectionCreate = Omit<TcObjection, "objectionId" | "loggedAt"> & {
  loggedAt?: string;
};

export function addObjection(
  office: OfficeId,
  caseId: string,
  input: TcObjectionCreate,
): Promise<TcObjection> {
  return tcRequest<{ objection: TcObjection }>(`/tc/cases/${caseId}/objections`, {
    method: "POST",
    office,
    body: input,
  }).then((r) => r.objection);
}

export function deleteObjection(
  office: OfficeId,
  caseId: string,
  objectionId: string,
): Promise<void> {
  return tcRequest<{ success: true }>(`/tc/cases/${caseId}/objections/${objectionId}`, {
    method: "DELETE",
    office,
  }).then(() => undefined);
}

export function addCaseEvent(
  office: OfficeId,
  caseId: string,
  input: {
    type: "note_added" | "contact_attempt";
    description?: string;
    detail?: ContactAttemptDetail | null;
  },
): Promise<TcCaseEvent> {
  return tcRequest<{ event: TcCaseEvent }>(`/tc/cases/${caseId}/events`, {
    method: "POST",
    office,
    body: input,
  }).then((r) => r.event);
}

// ── Follow-ups (snake_case rows mapped here) ────────────────────────────────

export interface TcQueueFollowup {
  followupId: string;
  caseId: string;
  officeId: OfficeId;
  kind: z.infer<typeof FollowupKind>;
  dueDate: string;
  channel: z.infer<typeof FollowupChannel>;
  status: z.infer<typeof FollowupStatus>;
  talkingPoint: string;
  outcomeNote: string;
  completedAt: string | null;
  completedBy: string | null;
  source: z.infer<typeof FollowupSource>;
  patientResponded: boolean | null;
  nurtureType: z.infer<typeof NurtureType> | null;
  legacyId: string | null;
  /** Who owns the touch. Null on rows written before owners existed. */
  owner: string | null;
}

/** Due-queue row: followup + joined case context. */
export interface TcDueFollowup extends TcQueueFollowup {
  patientName: string;
  casePhone: string | null;
  caseStatus: CaseStatusId;
  assignedTc: string;
  caseValueCents: number;
  caseUrgency: UrgencyId;
}

interface FollowupRow {
  followup_id: string;
  case_id: string;
  office_id: OfficeId;
  kind: z.infer<typeof FollowupKind>;
  due_date: string;
  channel: z.infer<typeof FollowupChannel>;
  status: z.infer<typeof FollowupStatus>;
  talking_point: string;
  outcome_note: string;
  completed_at: string | null;
  completed_by: string | null;
  source: z.infer<typeof FollowupSource>;
  patient_responded: boolean | null;
  nurture_type: z.infer<typeof NurtureType> | null;
  legacy_id: string | null;
  owner?: string | null;
}

interface DueFollowupRow extends FollowupRow {
  patient_name: string;
  case_phone: string | null;
  case_status: CaseStatusId;
  assigned_tc: string;
  case_value_cents: number;
  case_urgency: UrgencyId;
}

function mapFollowupRow(r: FollowupRow): TcQueueFollowup {
  return {
    followupId: r.followup_id,
    caseId: r.case_id,
    officeId: r.office_id,
    kind: r.kind,
    dueDate: r.due_date,
    channel: r.channel,
    status: r.status,
    talkingPoint: r.talking_point,
    outcomeNote: r.outcome_note,
    completedAt: r.completed_at,
    completedBy: r.completed_by,
    source: r.source,
    patientResponded: r.patient_responded,
    nurtureType: r.nurture_type,
    legacyId: r.legacy_id,
    owner: r.owner ?? null,
  };
}

function mapDueFollowupRow(r: DueFollowupRow): TcDueFollowup {
  return {
    ...mapFollowupRow(r),
    patientName: r.patient_name,
    casePhone: r.case_phone,
    caseStatus: r.case_status,
    assignedTc: r.assigned_tc,
    caseValueCents: Number(r.case_value_cents),
    caseUrgency: r.case_urgency,
  };
}

export function followupsDue(
  office: OfficeId,
  filters?: { date?: string; assignee?: string; kind?: z.infer<typeof FollowupKind> },
): Promise<TcDueFollowup[]> {
  return tcRequest<{ due: DueFollowupRow[] }>("/tc/followups/due", {
    office,
    params: filters,
  }).then((r) => r.due.map(mapDueFollowupRow));
}

export function listFollowups(
  office: OfficeId,
  filters?: {
    caseId?: string;
    status?: z.infer<typeof FollowupStatus>;
    kind?: z.infer<typeof FollowupKind>;
  },
): Promise<TcQueueFollowup[]> {
  return tcRequest<{ followups: FollowupRow[] }>("/tc/followups", {
    office,
    params: filters,
  }).then((r) => r.followups.map(mapFollowupRow));
}

export function createFollowup(
  office: OfficeId,
  input: {
    caseId: string;
    kind: z.infer<typeof FollowupKind>;
    dueDate: string;
    channel: z.infer<typeof FollowupChannel>;
    talkingPoint: string;
    outcomeNote?: string;
    patientResponded?: boolean | null;
    nurtureType?: z.infer<typeof NurtureType> | null;
    source?: "auto" | "manual";
    /** Defaults server-side to the signed-in person. */
    owner?: string;
  },
): Promise<TcQueueFollowup> {
  return tcRequest<{ followup: FollowupRow }>("/tc/followups", {
    method: "POST",
    office,
    body: input,
  }).then((r) => mapFollowupRow(r.followup));
}

/**
 * A completed/skipped follow-up, plus whether that left its OPEN case with no
 * pending touch at all (the UI then prompts for the next one). False when an
 * older server omits the flag.
 */
export type TcClosedFollowup = TcQueueFollowup & { nextTouchNeeded: boolean };

interface ClosedFollowupResponse {
  followup: FollowupRow;
  nextTouchNeeded?: boolean;
}

function mapClosed(r: ClosedFollowupResponse): TcClosedFollowup {
  return { ...mapFollowupRow(r.followup), nextTouchNeeded: r.nextTouchNeeded === true };
}

export function completeFollowup(
  office: OfficeId,
  followupId: string,
  input?: { outcomeNote?: string; patientResponded?: boolean },
): Promise<TcClosedFollowup> {
  return tcRequest<ClosedFollowupResponse>(`/tc/followups/${followupId}/complete`, {
    method: "POST",
    office,
    body: input ?? {},
  }).then(mapClosed);
}

export function skipFollowup(
  office: OfficeId,
  followupId: string,
  input?: { outcomeNote?: string },
): Promise<TcClosedFollowup> {
  return tcRequest<ClosedFollowupResponse>(`/tc/followups/${followupId}/skip`, {
    method: "POST",
    office,
    body: input ?? {},
  }).then(mapClosed);
}

/** An open case with NO pending follow-up — the "No next step" list. */
export interface TcNoNextStepCase {
  caseId: string;
  officeId: OfficeId;
  patientName: string;
  casePhone: string | null;
  caseStatus: CaseStatusId;
  assignedTc: string;
  caseValueCents: number;
  caseUrgency: UrgencyId;
  statusChangedAt: string | null;
}

interface NoNextStepRow {
  case_id: string;
  patient_name: string;
  case_phone: string | null;
  case_status: CaseStatusId;
  assigned_tc: string;
  case_value_cents: number | null;
  case_urgency: UrgencyId;
  status_changed_at: string | null;
}

export interface TcNextTouchView {
  /** One row per open case: its next touch, earliest due first. */
  touches: TcDueFollowup[];
  /** Open cases with no pending follow-up. */
  noNextStep: TcNoNextStepCase[];
  truncated: boolean;
}

/** GET /followups/next-touch — the Follow-ups page's main view, per office. */
export function nextTouchView(office: OfficeId): Promise<TcNextTouchView> {
  return tcRequest<{ touches: DueFollowupRow[]; noNextStep: NoNextStepRow[]; truncated?: boolean }>(
    "/tc/followups/next-touch",
    { office },
  ).then((r) => ({
    touches: r.touches.map(mapDueFollowupRow),
    noNextStep: r.noNextStep.map((c) => ({
      caseId: c.case_id,
      officeId: office,
      patientName: c.patient_name,
      casePhone: c.case_phone,
      caseStatus: c.case_status,
      assignedTc: c.assigned_tc,
      caseValueCents: Number(c.case_value_cents ?? 0),
      caseUrgency: c.case_urgency,
      statusChangedAt: c.status_changed_at,
    })),
    truncated: r.truncated === true,
  }));
}

export function rescheduleFollowup(
  office: OfficeId,
  followupId: string,
  dueDate: string,
): Promise<TcQueueFollowup> {
  return tcRequest<{ followup: FollowupRow }>(`/tc/followups/${followupId}/reschedule`, {
    method: "POST",
    office,
    body: { dueDate },
  }).then((r) => mapFollowupRow(r.followup));
}

// ── Hygiene intakes ─────────────────────────────────────────────────────────

export interface TcMyIntake {
  intakeId: string;
  caseId: string;
  officeId: OfficeId;
  /** WHO WAS SIGNED IN — audit identity. */
  submittedBy: string;
  submittedByName: string;
  /** WHO DID THE VISIT — clinical attribution, what the filters key on. */
  hygienistName: string;
  submittedAt: string;
  visitDate: string | null;
  chiefConcern: string;
  suspectedTreatment: string;
  flagUrgent: boolean;
  patientInterestLevel: z.infer<typeof PatientInterestLevel>;
  patientName: string;
  caseStatus: CaseStatusId;
  /**
   * The Open Dental patient attached at intake, or null. Only meaningful with
   * `officeId` — PatNum numbering restarts in every OD database.
   */
  odPatientId: number | null;
  /** Item 33. Null for every intake that is not an ortho screening. */
  orthoScreening: OrthoScreening | null;
}

export interface TcInboxIntake {
  intakeId: string;
  caseId: string;
  officeId: OfficeId;
  submittedBy: string;
  submittedByName: string;
  /** WHO DID THE VISIT — shown on the inbox card. */
  hygienistName: string;
  submittedAt: string;
  visitDate: string | null;
  chiefConcern: string;
  perioStatus: z.infer<typeof PerioStatus>;
  recallType: z.infer<typeof RecallType>;
  radiographs: z.infer<typeof Radiograph>[];
  intraoralPhotosTaken: boolean;
  areasOfConcern: string;
  suspectedTreatment: string;
  hygienistRecommendation: string;
  insuranceNoted: string;
  patientInterestLevel: z.infer<typeof PatientInterestLevel>;
  flagUrgent: boolean;
  patientName: string;
  patientAge: number | null;
  phone: string | null;
  category: z.infer<typeof CaseCategory>;
  urgency: UrgencyId;
  diagnosingProvider: string | null;
  /**
   * The Open Dental patient attached at intake, or null. Shown on the card so
   * the TC does not look the same person up a second time before claiming.
   * Only meaningful with `officeId`.
   */
  odPatientId: number | null;
  /** Item 33. Null for every intake that is not an ortho screening. */
  orthoScreening: OrthoScreening | null;
}

interface IntakeRowBase {
  intake_id: string;
  case_id: string;
  office_id: OfficeId;
  submitted_by: string;
  submitted_by_name: string;
  hygienist_name: string;
  submitted_at: string;
  operatory: string;
  visit_date: string | null;
  provider_seen: string;
  chief_concern: string;
  perio_status: z.infer<typeof PerioStatus>;
  recall_type: z.infer<typeof RecallType>;
  radiographs: z.infer<typeof Radiograph>[];
  intraoral_photos_taken: boolean;
  areas_of_concern: string;
  suspected_treatment: string;
  hygienist_recommendation: string;
  insurance_noted: string;
  patient_interest_level: z.infer<typeof PatientInterestLevel>;
  flag_urgent: boolean;
  /** jsonb (item 33). Absent from a server older than the column — read as null. */
  ortho_screening?: OrthoScreening | null;
}

export function myHygieneIntakes(office: OfficeId): Promise<TcMyIntake[]> {
  return tcRequest<{
    intakes: (IntakeRowBase & {
      patient_name: string;
      case_status: CaseStatusId;
      od_patient_id: number | null;
    })[];
  }>(
    "/tc/hygiene-intakes/mine",
    { office },
  ).then((r) =>
    r.intakes.map((row) => ({
      intakeId: row.intake_id,
      caseId: row.case_id,
      officeId: row.office_id,
      submittedBy: row.submitted_by,
      submittedByName: row.submitted_by_name,
      hygienistName: row.hygienist_name || row.submitted_by_name,
      submittedAt: row.submitted_at,
      visitDate: row.visit_date,
      chiefConcern: row.chief_concern,
      suspectedTreatment: row.suspected_treatment,
      flagUrgent: row.flag_urgent,
      patientInterestLevel: row.patient_interest_level,
      patientName: row.patient_name,
      caseStatus: row.case_status,
      odPatientId: row.od_patient_id ?? null,
      orthoScreening: row.ortho_screening ?? null,
    })),
  );
}

export function hygieneInbox(office: OfficeId): Promise<TcInboxIntake[]> {
  return tcRequest<{
    inbox: (IntakeRowBase & {
      patient_name: string;
      patient_age: number | null;
      phone: string | null;
      category: z.infer<typeof CaseCategory>;
      urgency: UrgencyId;
      diagnosing_provider: string | null;
      od_patient_id: number | null;
    })[];
  }>("/tc/hygiene-intakes/inbox", { office }).then((r) =>
    r.inbox.map((row) => ({
      intakeId: row.intake_id,
      caseId: row.case_id,
      officeId: row.office_id,
      submittedBy: row.submitted_by,
      submittedByName: row.submitted_by_name,
      hygienistName: row.hygienist_name || row.submitted_by_name,
      submittedAt: row.submitted_at,
      visitDate: row.visit_date,
      chiefConcern: row.chief_concern,
      perioStatus: row.perio_status,
      recallType: row.recall_type,
      radiographs: row.radiographs,
      intraoralPhotosTaken: row.intraoral_photos_taken,
      areasOfConcern: row.areas_of_concern,
      suspectedTreatment: row.suspected_treatment,
      hygienistRecommendation: row.hygienist_recommendation,
      insuranceNoted: row.insurance_noted,
      patientInterestLevel: row.patient_interest_level,
      flagUrgent: row.flag_urgent,
      patientName: row.patient_name,
      patientAge: row.patient_age,
      phone: row.phone,
      category: row.category,
      urgency: row.urgency,
      diagnosingProvider: row.diagnosing_provider,
      odPatientId: row.od_patient_id ?? null,
      orthoScreening: row.ortho_screening ?? null,
    })),
  );
}

/** Claim a hygiene_review case — assigns the caller, moves to pending_tc. */
export function claimHygieneCase(office: OfficeId, caseId: string): Promise<TcCase> {
  return tcRequest<{ case: TcCase }>(`/tc/hygiene-intakes/${caseId}/claim`, {
    method: "POST",
    office,
    body: {},
  }).then((r) => r.case);
}

// ── Pre-auth ────────────────────────────────────────────────────────────────

export interface TcPreauthCreate {
  patientName: string;
  preauthType: z.infer<typeof PreauthType>;
  insuranceCarrier: string;
  doctorName: string;
  caseId?: string | null;
  phone?: string | null;
  email?: string | null;
  odPatientId?: number | null;
  description?: string;
  referenceNumber?: string;
  notes?: string;
}

export type TcPreauthPatch = Partial<
  Pick<
    TcPreauthCase,
    | "patientName"
    | "phone"
    | "email"
    | "odPatientId"
    | "caseId"
    | "preauthType"
    | "description"
    | "insuranceCarrier"
    | "doctorName"
    | "referenceNumber"
    | "notes"
  >
>;

export function listPreauth(
  office: OfficeId,
  status?: PreauthStatusId,
): Promise<TcPreauthCase[]> {
  return tcRequest<{ preauthCases: TcPreauthCase[] }>("/tc/preauth", {
    office,
    params: { status },
  }).then((r) => r.preauthCases);
}

export function createPreauth(
  office: OfficeId,
  input: TcPreauthCreate,
): Promise<TcPreauthCase> {
  return tcRequest<{ preauthCase: TcPreauthCase }>("/tc/preauth", {
    method: "POST",
    office,
    body: input,
  }).then((r) => r.preauthCase);
}

export function getPreauth(office: OfficeId, preauthId: string): Promise<TcPreauthCase> {
  return tcRequest<{ preauthCase: TcPreauthCase }>(`/tc/preauth/${preauthId}`, {
    office,
  }).then((r) => r.preauthCase);
}

export function patchPreauth(
  office: OfficeId,
  preauthId: string,
  patch: TcPreauthPatch,
): Promise<TcPreauthCase> {
  return tcRequest<{ preauthCase: TcPreauthCase }>(`/tc/preauth/${preauthId}`, {
    method: "PUT",
    office,
    body: patch,
  }).then((r) => r.preauthCase);
}

export function transitionPreauth(
  office: OfficeId,
  preauthId: string,
  status: PreauthStatusId,
): Promise<TcPreauthCase> {
  return tcRequest<{ preauthCase: TcPreauthCase }>(`/tc/preauth/${preauthId}/status`, {
    method: "POST",
    office,
    body: { status },
  }).then((r) => r.preauthCase);
}

/** What "Start case" did: a new case, or the patient's open case it attached to. */
export interface TcPreauthStartCaseResult {
  caseId: string;
  url: string;
  attached: boolean;
  preauthCase: TcPreauthCase;
}

/**
 * Put a pre-auth's patient on the pipeline. No body: the server takes the
 * patient and office from the pre-auth row, never from here.
 */
export function startCaseFromPreauth(office: OfficeId, preauthId: string): Promise<TcPreauthStartCaseResult> {
  return tcRequest<TcPreauthStartCaseResult & { success: true }>(`/tc/preauth/${preauthId}/start-case`, {
    method: "POST",
    office,
    body: {},
  }).then(({ caseId, url, attached, preauthCase }) => ({ caseId, url, attached, preauthCase }));
}

export function deletePreauth(office: OfficeId, preauthId: string): Promise<void> {
  return tcRequest<{ success: true }>(`/tc/preauth/${preauthId}`, {
    method: "DELETE",
    office,
  }).then(() => undefined);
}

// ── Email templates + communications ────────────────────────────────────────

export type TcTemplateCreate = Omit<
  TcEmailTemplate,
  "templateId" | "legacyId" | "officeId" | "isSeed" | "preheader"
> & { preheader?: string };

export type TcTemplatePatch = Partial<
  Pick<TcEmailTemplate, "name" | "category" | "subject" | "preheader" | "blocks">
>;

export function listTemplates(
  office: OfficeId,
  category?: TcEmailTemplate["category"],
): Promise<TcEmailTemplate[]> {
  return tcRequest<{ templates: TcEmailTemplate[] }>("/tc/templates", {
    office,
    params: { category },
  }).then((r) => r.templates);
}

export function createTemplate(
  office: OfficeId,
  input: TcTemplateCreate,
): Promise<TcEmailTemplate> {
  return tcRequest<{ template: TcEmailTemplate }>("/tc/templates", {
    method: "POST",
    office,
    body: input,
  }).then((r) => r.template);
}

export function getTemplate(office: OfficeId, templateId: string): Promise<TcEmailTemplate> {
  return tcRequest<{ template: TcEmailTemplate }>(`/tc/templates/${templateId}`, {
    office,
  }).then((r) => r.template);
}

export function patchTemplate(
  office: OfficeId,
  templateId: string,
  patch: TcTemplatePatch,
): Promise<TcEmailTemplate> {
  return tcRequest<{ template: TcEmailTemplate }>(`/tc/templates/${templateId}`, {
    method: "PUT",
    office,
    body: patch,
  }).then((r) => r.template);
}

/** 409 SEED_TEMPLATE_PROTECTED when deleting a seeded template. */
export function deleteTemplate(office: OfficeId, templateId: string): Promise<void> {
  return tcRequest<{ success: true }>(`/tc/templates/${templateId}`, {
    method: "DELETE",
    office,
  }).then(() => undefined);
}

export function duplicateTemplate(
  office: OfficeId,
  templateId: string,
): Promise<TcEmailTemplate> {
  return tcRequest<{ template: TcEmailTemplate }>(`/tc/templates/${templateId}/duplicate`, {
    method: "POST",
    office,
    body: {},
  }).then((r) => r.template);
}

export function listCommunications(
  office: OfficeId,
  filters?: { caseId?: string; limit?: number },
): Promise<TcCommunication[]> {
  return tcRequest<{ communications: TcCommunication[] }>("/tc/communications", {
    office,
    params: filters,
  }).then((r) => r.communications);
}

export function getCommunication(
  office: OfficeId,
  commId: string,
): Promise<TcCommunication> {
  return tcRequest<{ communication: TcCommunication }>(`/tc/communications/${commId}`, {
    office,
  }).then((r) => r.communication);
}

export interface TemplateUsage {
  total: number;
  last30Days: number;
}

export function templateUsage(office: OfficeId): Promise<Record<string, TemplateUsage>> {
  return tcRequest<{ usage: Record<string, TemplateUsage> }>(
    "/tc/communications/template-usage",
    { office },
  ).then((r) => r.usage);
}

/**
 * Email send/render/test-send — the backend returns 501 FEATURE_DISABLED until
 * platform email ships. Exposed so the composer can probe, but the UI keeps
 * Send visibly disabled ("coming with platform email") and never calls these
 * on a user path.
 */
export function sendEmail(office: OfficeId, body: unknown): Promise<never> {
  return tcRequest<never>("/tc/communications/send", { method: "POST", office, body });
}

// ── Gallery + smile sim + media ─────────────────────────────────────────────

export type TcGalleryCreate = Omit<
  TcGalleryCase,
  | "galleryId"
  | "legacyId"
  | "officeId"
  | "createdAt"
  | "category"
  | "description"
  | "doctorName"
  // CB-1: the consent mark is never part of a create (PUT /:id/consent sets it).
  | "consentOnFile"
  | "consentBy"
  | "consentAt"
  | "fromSimulation"
> & { category?: string; description?: string; doctorName?: string };

export function listGallery(office: OfficeId): Promise<TcGalleryCase[]> {
  return tcRequest<{ gallery: TcGalleryCase[] }>("/tc/gallery", { office }).then(
    (r) => r.gallery,
  );
}

export function createGalleryCase(
  office: OfficeId,
  input: TcGalleryCreate,
): Promise<TcGalleryCase> {
  return tcRequest<{ galleryCase: TcGalleryCase }>("/tc/gallery", {
    method: "POST",
    office,
    body: input,
  }).then((r) => r.galleryCase);
}

export function deleteGalleryCase(office: OfficeId, galleryId: string): Promise<void> {
  return tcRequest<{ success: true }>(`/tc/gallery/${galleryId}`, {
    method: "DELETE",
    office,
  }).then(() => undefined);
}

/** CB-1: mark "consent on file (teeth only)" — records who and when. */
export function markGalleryConsent(office: OfficeId, galleryId: string): Promise<TcGalleryCase> {
  return tcRequest<{ galleryCase: TcGalleryCase }>(`/tc/gallery/${galleryId}/consent`, {
    method: "PUT",
    office,
  }).then((r) => r.galleryCase);
}

/** CB-1: remove the consent mark. A consult that picked the case drops it. */
export function clearGalleryConsent(office: OfficeId, galleryId: string): Promise<TcGalleryCase> {
  return tcRequest<{ galleryCase: TcGalleryCase }>(`/tc/gallery/${galleryId}/consent`, {
    method: "DELETE",
    office,
  }).then((r) => r.galleryCase);
}

// ── Consult Builder (CB-1) ──────────────────────────────────────────────────

/** The case's saved consult; version 0 = nothing saved yet (the default). */
export function getConsult(office: OfficeId, caseId: string): Promise<TcConsult> {
  return tcRequest<{ consult: TcConsult }>(`/tc/cases/${caseId}/consult`, { office }).then(
    (r) => r.consult,
  );
}

/**
 * Whole-document save. Resolves only with what the server persisted; a stale
 * `baseVersion` rejects with TcApiError code CONSULT_VERSION_CONFLICT (409).
 */
export function saveConsult(
  office: OfficeId,
  caseId: string,
  body: TcConsultSaveRequest,
): Promise<TcConsult> {
  return tcRequest<{ consult: TcConsult }>(`/tc/cases/${caseId}/consult`, {
    method: "PUT",
    office,
    body,
  }).then((r) => r.consult);
}

// ── The patient plan page (CB-P1) ──────────────────────────────────────────

const planPages = (caseId: string, tail = "") => `/tc/cases/${caseId}/plan-pages${tail}`;

/** The office's switch and the case's sent versions, newest first. */
export function getPlanPages(office: OfficeId, caseId: string): Promise<TcPlanPageStatus> {
  return tcRequest<{ status: TcPlanPageStatus }>(planPages(caseId), { office }).then((r) => r.status);
}

/**
 * Exactly what a send with these choices would freeze, drawn by the page's own renderer,
 * and its content hash: the send carries the hash back and is refused if the plan changed since.
 */
export function previewPlanPage(
  office: OfficeId,
  caseId: string,
  body: TcPlanPagePreviewRequest,
): Promise<{ html: string; content: TcPlanPageContent; previewHash: string }> {
  return tcRequest<{ preview: { html: string; content: TcPlanPageContent; previewHash: string } }>(planPages(caseId, "/preview"), {
    method: "POST",
    office,
    body,
  }).then((r) => r.preview);
}

/** Send: freeze the snapshot, email the link. Resolves only once the email was accepted and the version stored. */
export function sendPlanPage(
  office: OfficeId,
  caseId: string,
  body: TcPlanPageSendRequest,
): Promise<{ page: TcPlanPageSummary; movedToPresented: boolean; status: TcPlanPageStatus }> {
  return tcRequest<{ page: TcPlanPageSummary; movedToPresented: boolean; status: TcPlanPageStatus }>(
    planPages(caseId, "/send"),
    { method: "POST", office, body },
  );
}

/** Revoke one sent version: its link stops opening now. */
export function revokePlanPage(office: OfficeId, caseId: string, pageId: string): Promise<TcPlanPageStatus> {
  return tcRequest<{ status: TcPlanPageStatus }>(planPages(caseId, `/${pageId}/revoke`), {
    method: "POST",
    office,
    body: {},
  }).then((r) => r.status);
}

// ── "Accept this plan" (CB-A) ──────────────────────────────────────────────

/**
 * The ready-made chart note for a plan event: the activity item the existing
 * "Log to chart" dialog opens (made once per page and event; writes nothing to
 * Open Dental — only the dialog's Confirm does).
 */
export function makePlanChartItem(
  office: OfficeId,
  caseId: string,
  pageId: string,
  event: PlanChartEvent,
): Promise<{ itemId: string; created: boolean }> {
  return tcRequest<{ itemId: string; created: boolean }>(planPages(caseId, `/${pageId}/chart-item`), {
    method: "POST",
    office,
    body: { event },
  });
}

/** The printable "Accepted plan" record, as an object URL the caller opens (and revokes). */
export async function openPlanAcceptRecord(office: OfficeId, caseId: string, pageId: string): Promise<string> {
  const url = new URL(`${BASE}${planPages(caseId, `/${pageId}/record`)}`, window.location.origin);
  url.searchParams.set("office", office);
  const res = await fetch(url.toString(), {
    credentials: "include",
    headers: DASHBOARD_TOKEN ? { Authorization: `Bearer ${DASHBOARD_TOKEN}` } : {},
  });
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) {
    let code: string | null = null;
    let message = `HTTP ${res.status}`;
    try {
      const obj = (await res.json()) as { error?: unknown; code?: unknown };
      if (typeof obj.error === "string") message = obj.error;
      if (typeof obj.code === "string") code = obj.code;
    } catch {
      /* not JSON */
    }
    throw new TcApiError(message, res.status, code, null, []);
  }
  return URL.createObjectURL(new Blob([await res.text()], { type: "text/html" }));
}

/** The office's financial-consent wording (or the draft placeholder), its approval and the switch. */
export function getPlanAcceptConsent(office: OfficeId): Promise<TcPlanAcceptConsentState> {
  return tcRequest<{ consent: TcPlanAcceptConsentState }>("/tc/plan-accept/consent", { office }).then((r) => r.consent);
}

/** Save new wording over the version the editor loaded. Clears any approval. */
export function savePlanAcceptConsent(office: OfficeId, body: TcPlanAcceptConsentSaveRequest): Promise<TcPlanAcceptConsentState> {
  return tcRequest<{ consent: TcPlanAcceptConsentState }>("/tc/plan-accept/consent", { method: "PUT", office, body }).then(
    (r) => r.consent,
  );
}

/** Approve exactly the wording the approver read (its version and hash). */
export function approvePlanAcceptConsent(
  office: OfficeId,
  body: TcPlanAcceptConsentApproveRequest,
): Promise<TcPlanAcceptConsentState> {
  return tcRequest<{ consent: TcPlanAcceptConsentState }>("/tc/plan-accept/consent/approve", {
    method: "POST",
    office,
    body,
  }).then((r) => r.consent);
}

/** The alert watch's feed: first views and acceptances in the last day. Ids and times only. */
export function getPlanActivity(office: OfficeId): Promise<TcPlanActivity> {
  return tcRequest<{ activity: TcPlanActivity }>("/tc/plan-accept/activity", { office }).then((r) => r.activity);
}

// ── Consult content library (CB-T) ─────────────────────────────────────────

const CONTENT = "/tc/consult-content";
const contentBlock = (key: string, tail = "") => `${CONTENT}/blocks/${encodeURIComponent(key)}${tail}`;

/** The office's content library: CareIN's blocks + the office's own, each with its approval. */
export function getConsultContent(office: OfficeId): Promise<TcConsultContentLibrary> {
  return tcRequest<{ library: TcConsultContentLibrary }>(CONTENT, { office }).then((r) => r.library);
}

/** Approve the wording shown (by its hash). A different current wording rejects 409. */
export function approveConsultBlock(
  office: OfficeId,
  key: string,
  body: ConsultBlockApproveRequest,
): Promise<TcConsultContentLibrary> {
  return tcRequest<{ library: TcConsultContentLibrary }>(contentBlock(key, "/approve"), {
    method: "POST",
    office,
    body,
  }).then((r) => r.library);
}

/** Save the office's own wording; saving approves it. */
export function saveConsultBlock(
  office: OfficeId,
  key: string,
  body: ConsultBlockSaveRequest,
): Promise<TcConsultContentLibrary> {
  return tcRequest<{ library: TcConsultContentLibrary }>(contentBlock(key), { method: "PUT", office, body }).then(
    (r) => r.library,
  );
}

/** "Use CareIN's wording": back to CareIN's, not approved. */
export function resetConsultBlock(
  office: OfficeId,
  key: string,
  body: ConsultBlockResetRequest,
): Promise<TcConsultContentLibrary> {
  return tcRequest<{ library: TcConsultContentLibrary }>(contentBlock(key, "/reset"), {
    method: "POST",
    office,
    body,
  }).then((r) => r.library);
}

/** Disable or enable a block. */
export function setConsultBlockDisabled(
  office: OfficeId,
  key: string,
  body: ConsultBlockDisableRequest,
): Promise<TcConsultContentLibrary> {
  return tcRequest<{ library: TcConsultContentLibrary }>(contentBlock(key, "/disabled"), {
    method: "PUT",
    office,
    body,
  }).then((r) => r.library);
}

/** Add a block of the office's own; saving approves it. */
export function addConsultBlock(office: OfficeId, body: ConsultBlockCreateRequest): Promise<TcConsultContentLibrary> {
  return tcRequest<{ library: TcConsultContentLibrary }>(`${CONTENT}/blocks`, { method: "POST", office, body }).then(
    (r) => r.library,
  );
}

export function listSmileSims(
  office: OfficeId,
  caseId?: string,
): Promise<TcSmileSimulation[]> {
  return tcRequest<{ simulations: TcSmileSimulation[] }>("/tc/smile-sim", {
    office,
    params: { caseId },
  }).then((r) => r.simulations);
}

export function deleteSmileSim(office: OfficeId, simId: string): Promise<void> {
  return tcRequest<{ success: true }>(`/tc/smile-sim/${simId}`, {
    method: "DELETE",
    office,
  }).then(() => undefined);
}

/**
 * Image src for a stored blob key — the ONLY way TC media renders. Routes
 * through the entitlement-checked byte proxy; 404 for keys outside this
 * office, 503 MEDIA_STORE_UNCONFIGURED when blob storage isn't wired.
 */
export function tcMediaUrl(office: OfficeId, blobKey: string): string {
  const url = new URL(
    `${BASE}/tc/media`,
    typeof window !== "undefined" ? window.location.origin : "http://localhost",
  );
  url.searchParams.set("office", office);
  url.searchParams.set("key", blobKey);
  return url.toString();
}

// ── Open Dental reads (Slice 5) ─────────────────────────────────────────────
//
// READ-ONLY. There is no OD write in this client and no OD write route behind
// it; the commlog send arrives in Slice 6.
//
// Every OD endpoint refuses an office with no Open Dental connection with a 503
// carrying code OFFICE_NOT_CONNECTED. `isOdNotConnected(err)` is how UI code
// tells that apart from a real failure so it can render the honest "OD not
// connected for this office yet" state instead of an error.

/** True when the failure is "this office has no OD connection", not a fault. */
export function isOdNotConnected(err: unknown): boolean {
  return err instanceof TcApiError && err.code === "OFFICE_NOT_CONNECTED";
}

/**
 * One row of the OD API coverage report a read carries back: which data element
 * the legacy query produced, and how well the OD Cloud API can express it.
 *
 *   confirmed — the API returns this directly
 *   partial   — reconstructed, or narrower than the original; `note` says how
 *   gap       — the API cannot express it at all; `note` says why
 */
export interface OdCoverage {
  element: string;
  status: "confirmed" | "partial" | "gap";
  endpoint: string;
  note: string | null;
}

export interface OdPatient {
  patNum: number;
  firstName: string;
  lastName: string;
  displayName: string;
  birthdate: string;
  phone: string;
  email: string;
  status: string;
}

export interface OdPatientSearchResult {
  query: string;
  /** Always "prefix" — OD's LName/FName filters are starts-with matches. */
  matchMode: string;
  patients: OdPatient[];
  truncated: boolean;
  totalFound?: number;
  notes: string[];
}

export interface OdTreatmentProcedure {
  procNum: number;
  toothNum: string;
  surf: string;
  procCode: string;
  description: string;
  /** DOLLARS — Open Dental's domain. Converted to cents at the import boundary. */
  fee: number;
  insEst: number;
  patAmt: number;
}

export interface OdTreatmentPlan {
  patNum: number;
  procedures: OdTreatmentProcedure[];
  plans: { treatPlanNum: number; heading: string; status: string; dateTP: string }[];
  source: { treatPlanNum: number; status: string; heading: string } | null;
  /** True when procedures are missing from the totals (unreadable or truncated). */
  partial: boolean;
  truncated: boolean;
  unreadable: { procNum: number; reason: string }[];
  notes: string[];
}

export interface OdUnacceptedPatient extends OdPatient {
  procCount: number;
  totalFee: number;
  earliestTP: string;
  latestTP: string;
  demographicsUnavailable: boolean;
}

export interface OdUnacceptedResult {
  patients: OdUnacceptedPatient[];
  total: number;
  scanned: number;
  pages: number;
  /** True when the scan hit its page cap — this is NOT a full practice sweep. */
  truncated: boolean;
  filters: { minFee: number; days: number; cutoff: string; limit: number; clinicNum: string | null };
  coverage: OdCoverage[];
  notes: string[];
}

export interface OdCobProcedure {
  procNum: number;
  toothNum: string;
  surf: string;
  procCode: string;
  description: string;
  fee: number;
  primaryAllowed: number;
  primaryInsEst: number;
  primaryDedEst: number | null;
  hasPrimaryEstimate: boolean;
  secondaryAllowed: number | null;
  secondaryInsEst: number;
  secondaryDedEst: number | null;
  hasSecondaryEstimate: boolean;
  /**
   * True when "allowed" is really the billed fee — either OD has no write-off
   * estimate for this line, or it holds the -1 "not calculated" sentinel. The
   * UI must not present it as a contracted amount.
   */
  allowedIsBilledFee: boolean;
  estimateSource: string | null;
}

export interface OdCobResult {
  patNum: number;
  procs: OdCobProcedure[];
  /** Lines that fell back to the billed fee — counted server-side. */
  fallbackLines: number;
  claimProcsAvailable: boolean;
  coverage: OdCoverage[];
  notes: string[];
}

export interface OdInsurancePlan {
  ordinal: number;
  role: "primary" | "secondary";
  patPlanNum: number;
  planNum: number | null;
  isPending: boolean;
  relationship: string;
  carrierName: string;
  groupName: string;
  groupNum: string;
  planType: string;
  cobRule: string;
  monthRenew: number;
  effectiveDate: string;
  termDate: string;
  /** null means "not known", never "zero". */
  annualMax: number | null;
  deductible: number | null;
  coinsurance: { percent: number; category: number | null; procCode: string | null }[];
  coverageLevel: string | null;
  usage: {
    paidYTD: number;
    dedAppliedYTD: number;
    claimCount: number;
    benefitYearStart: string;
    basis: string;
  } | null;
  remainingMax: number | null;
  remainingDeductible: number | null;
  unreadable: string[];
}

export interface OdInsuranceSnapshot {
  patNum: number;
  plans: OdInsurancePlan[];
  ytdAvailable: boolean;
  /** Plain-English statement of what the YTD numbers are counted from. */
  ytdBasis: string;
  coverage: OdCoverage[];
  notes: string[];
}

export interface OdNextAppointment {
  appointment: {
    aptNum: number;
    dateTime: string;
    description: string;
    providerName: string;
    operatory: number | null;
    isHygiene: boolean;
  } | null;
}

export interface OdStatus {
  office: OfficeId;
  officeName: string;
  odConnected: boolean;
  reachable: boolean;
  detail: string;
  writeEnabled: boolean;
}

export function odStatus(office: OfficeId): Promise<OdStatus> {
  return tcRequest<OdStatus & { success: true }>("/tc/od/status", { office });
}

/**
 * Patient search. ⚠️ OD matches name fields by PREFIX, so "Smith" also returns
 * "Smithson" — callers must show DOB/phone and let a human choose. Never
 * auto-select the first result.
 */
export function odSearchPatients(
  office: OfficeId,
  query: string,
  limit?: number,
): Promise<OdPatientSearchResult> {
  return tcRequest<OdPatientSearchResult & { success: true }>("/tc/od/patients", {
    office,
    params: { q: query, limit },
  });
}

/** The subset `GET /tc/od/patient-search` serves. See odAttachSearch below. */
interface OdPatientBrief {
  patNum: number;
  firstName: string;
  lastName: string;
  displayName: string;
  birthdate: string;
}

/**
 * Patient search for ATTACHING a patient to a record — the one Open Dental read
 * the `hygiene` role holds.
 *
 * Differs from odSearchPatients above in two ways that both matter:
 *
 *  - It is gated `tc.hygiene`, so a hygienist can use it. Everything else under
 *    /tc/od (treatment plans, unaccepted money, COB, insurance) stays tc.full.
 *  - The server resolves the Open Dental client PER OFFICE, so it works at
 *    Riley as well as Roland. odSearchPatients goes through the tenant-level
 *    seam and is Roland-only.
 *
 * It deliberately returns LESS: PatNum, name and date of birth — what it takes
 * to attach the right person and to tell two same-named patients apart.
 * Phone/email/status come back as empty strings so the shared `OdPatient` shape
 * stays ONE type across the module. Callers must therefore read a blank as "not
 * fetched", never as "not on file", and must not overwrite typed values with it.
 *
 * ⚠️ OD matches name fields by PREFIX — "Smith" also returns "Smithson" — so
 * the caller must show DOB and let a human choose. Never auto-select result[0].
 */
export function odAttachSearch(
  office: OfficeId,
  query: string,
  limit?: number,
): Promise<OdPatientSearchResult> {
  return tcRequest<{
    success: true;
    query: string;
    matchMode: string;
    patients: OdPatientBrief[];
    truncated: boolean;
  }>("/tc/od/patient-search", { office, params: { q: query, limit } }).then((r) => ({
    query: r.query,
    matchMode: r.matchMode,
    truncated: r.truncated,
    notes: [],
    patients: r.patients.map((p) => ({ ...p, phone: "", email: "", status: "" })),
  }));
}

export function odGetPatient(office: OfficeId, patNum: number): Promise<OdPatient> {
  return tcRequest<{ patient: OdPatient }>(`/tc/od/patients/${patNum}`, { office }).then(
    (r) => r.patient,
  );
}

export function odTreatmentPlan(office: OfficeId, patNum: number): Promise<OdTreatmentPlan> {
  return tcRequest<OdTreatmentPlan & { success: true }>(`/tc/od/treatment-plan/${patNum}`, {
    office,
  });
}

export function odUnaccepted(
  office: OfficeId,
  filters?: { minFee?: number; days?: number; limit?: number },
): Promise<OdUnacceptedResult> {
  return tcRequest<OdUnacceptedResult & { success: true }>("/tc/od/unaccepted", {
    office,
    params: { ...filters },
  });
}

export function odCobProcedures(office: OfficeId, patNum: number): Promise<OdCobResult> {
  return tcRequest<OdCobResult & { success: true }>(`/tc/od/cob-procedures/${patNum}`, { office });
}

export function odInsurance(office: OfficeId, patNum: number): Promise<OdInsuranceSnapshot> {
  return tcRequest<OdInsuranceSnapshot & { success: true }>(`/tc/od/insurance/${patNum}`, {
    office,
  });
}

export function odNextAppointment(office: OfficeId, patNum: number): Promise<OdNextAppointment> {
  return tcRequest<OdNextAppointment & { success: true }>(`/tc/od/next-appointment/${patNum}`, {
    office,
  });
}

// ── Library config ──────────────────────────────────────────────────────────

export type TcLibrary = {
  [K in LibrarySection]?: z.infer<(typeof LibrarySectionSchemas)[K]>;
};

export function getLibrary(office: OfficeId): Promise<TcLibrary> {
  return tcRequest<{ library: TcLibrary }>("/tc/library", { office }).then(
    (r) => r.library,
  );
}

export function getLibrarySection<K extends LibrarySection>(
  office: OfficeId,
  section: K,
): Promise<z.infer<(typeof LibrarySectionSchemas)[K]>> {
  return tcRequest<{ value: z.infer<(typeof LibrarySectionSchemas)[K]> }>(
    `/tc/library/${section}`,
    { office },
  ).then((r) => r.value);
}

export function putLibrarySection<K extends LibrarySection>(
  office: OfficeId,
  section: K,
  value: z.infer<(typeof LibrarySectionSchemas)[K]>,
): Promise<z.infer<(typeof LibrarySectionSchemas)[K]>> {
  return tcRequest<{ value: z.infer<(typeof LibrarySectionSchemas)[K]> }>(
    `/tc/library/${section}`,
    { method: "PUT", office, body: value },
  ).then((r) => r.value);
}

// ── Reports (server-computed) ───────────────────────────────────────────────

export interface FunnelWindow {
  /** YYYY-MM-DD, local. Omitted = the server's default (365 days ending `to`). */
  from?: string;
  /** YYYY-MM-DD, local. Omitted = today in the office's time zone. */
  to?: string;
}

/**
 * GET /reports/funnel — the conversion funnel, computed by the server from
 * recorded status transitions. Parsed and branded on arrival (see
 * reports/funnel.ts): the only route by which a ServedFunnel exists.
 */
export function getConversionFunnel(office: OfficeId, window: FunnelWindow = {}): Promise<ServedFunnel> {
  return tcRequest<{ funnel: unknown }>("/tc/reports/funnel", {
    office,
    params: { from: window.from, to: window.to },
  }).then((r) => parseServedFunnel(r.funnel));
}
