/**
 * Hygiene module API client — the ONLY way /hyg pages talk to /api/hyg.
 *
 * Same shape and same reasons as features/rcm/api.ts and features/tc/api.ts:
 *  - /api/hyg errors carry `{ success:false, error, code }` (the `error` key,
 *    not `message`), so the generic lib/api.ts wrapper would surface "HTTP 403"
 *    where the useful answer is MODULE_NOT_ENTITLED. `HygApiError` preserves
 *    status + code + the rest of the body.
 *  - Every endpoint requires `?office=roland|valley` — never "all", never a
 *    header — enforced here by typing office as `OfficeId`.
 *
 * ONE THING THIS CLIENT DOES THAT THE OTHERS DO NOT: it PARSES the success
 * body through the shared zod schema before returning it. A backend that drifts
 * fails loudly here, at the boundary, instead of as an `undefined` three
 * components deep.
 *
 * As of slice 2 the BACKEND runs those schemas too, on every request body, from
 * a committed esbuild bundle (backend/hyg/contract.gen.cjs). The two parses are
 * not redundant: this one guards what a screen renders, and that one guards what
 * reaches a database — and a client's validation is never evidence about a
 * server's input.
 */
import { z } from "zod";

import { handleUnauthorized } from "@/lib/api";
import {
  HygNoteLineSaveResponseSchema,
  HygNoteLinesResponseSchema,
  type HygNoteLineSaveRequest,
  type HygNoteLineState,
  type HygNoteLineTrigger,
} from "@shared/hyg/noteLines";
import {
  TcReferral,
  TcReferralAttachment,
  TcReferralDirectoryEntry,
  type TcReferralInput,
} from "@shared/tc/referrals";
import { TcProviderEntry } from "@shared/tc/providers";
import { ReferralTemplatesResponse, type ReferralTemplateState } from "@shared/tc/referralTemplates";
import {
  HygPrescriptionsResponseSchema,
  type HygPrescriptions,
} from "@shared/hyg/prescriptions";
import {
  HygCheckoutQuestionBadgesResponse,
  HygCheckoutThreadResponse,
  type HygCheckoutQuestionBadge,
  type TcCheckoutQuestionThread,
} from "@shared/tc/checkoutRouting";
import { HygCheckoutMessagesResponse } from "@shared/tc/checkoutMessages";
import {
  type HygDayScope,
  FlagSourceSchema,
  HandoffCategorySchema,
  HygAppointmentSchema,
  HygDayIdentitiesResponseSchema,
  HygDayProgressResponseSchema,
  HygDayResponseSchema,
  HygCheckoutAlertResponseSchema,
  HygOrthoSendResponseSchema,
  HygSendResponseSchema,
  HygVisitSchema,
  OfficeIdSchema,
  type HygDayIdentitiesResponse,
  type HygDayProgressResponse,
  type HygDayResponse,
  type HygCheckoutAlertResponse,
  type HygOrthoSendResponse,
  type HygSendResponse,
  type HygSlip,
  type OfficeId,
  type SendConfirmation,
  type StagedWriteKind,
  type TreatmentItemInput,
} from "@shared/hyg/contract";
import {
  HygPerioPriorResponseSchema,
  HygPerioResponseSchema,
  type HygPerioPriorResponse,
  type HygPerioResponse,
  type PerioChart,
} from "@shared/hyg/perio";
import {
  HygPerioSendResponseSchema,
  type HygPerioSendResponse,
  type PerioSendRequest,
} from "@shared/hyg/perioSend";
import {
  ExistingTxResponseSchema,
  type ExistingTxBatchEntry,
  type ExistingTxDispositionInput,
  type ExistingTxResponse,
} from "@shared/hyg/existingTx";
import {
  ExistingTxBatchResponseSchema,
  ExistingTxSaveViewSchema,
  type ExistingTxBatchResponse,
  type ExistingTxSaveView,
} from "@shared/hyg/contract";
import {
  NoteTemplatesResponseSchema,
  NoteTemplateVersionsResponseSchema,
  NoteTemplateWriteResponseSchema,
  type EffectiveNoteTemplate,
  type NoteTemplateSaveRequest,
  type NoteTemplateVersion,
  type NoteTemplateWriteResponse,
  type NoteTemplatesResponse,
} from "@shared/hyg/noteTemplateData";
import type { VisitType } from "@shared/hyg/noteTemplates";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";

/**
 * Short labels for chips — roster display names are too long for one.
 * Presentational only (MT-2b3); an office not named here has no short label.
 */
export const HYG_OFFICE_LABELS: Readonly<Record<string, string>> = {
  roland: "Roland",
  valley: "Riley",
};

export class HygApiError extends Error {
  readonly status: number;
  /** The server's structured code, e.g. OFFICE_NOT_READY or OD_READ_FAILED. */
  readonly code: string | null;
  /** The rest of the error body — `reason`, `office`, `date`. */
  readonly details: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code: string | null,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "HygApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** This practice is not entitled to the Hygiene module. */
  get notEntitled(): boolean {
    return this.code === "MODULE_NOT_ENTITLED";
  }

  /** This user's role does not hold hyg.read. */
  get forbidden(): boolean {
    return this.status === 403 && !this.notEntitled;
  }

  /**
   * This OFFICE cannot serve a hygiene day yet — switched off, or switched on
   * without credentials. Distinct from an outage: waiting will not help, and
   * the fix is a setting rather than a retry.
   */
  get officeNotReady(): boolean {
    return this.code === "OFFICE_NOT_READY";
  }

  /** The precise odOffices reason behind an officeNotReady. */
  get officeReason(): string | null {
    const raw = this.details.reason;
    return typeof raw === "string" ? raw : null;
  }

  /**
   * Open Dental did not answer, or answered with something that was not a day.
   * The one refusal where retrying is genuinely the right thing to offer.
   */
  get odUnavailable(): boolean {
    return this.code === "OD_READ_FAILED";
  }

  /**
   * WHICH read failed — `appointments` or `identities`.
   *
   * The screen needs it to offer the right retry: the whole day, or only the
   * names. Retrying the day when only the fill failed would throw away a
   * schedule that loaded perfectly well.
   */
  get phase(): string | null {
    const raw = this.details.phase;
    return typeof raw === "string" ? raw : null;
  }

  /**
   * Open Dental's own status or timeout, under the sentence.
   *
   * "It fails at times" is not a bug report. This is the line that turns one
   * into a measurement, and it carries no PHI — a status, never a body.
   */
  get detail(): string | null {
    const raw = this.details.detail;
    return typeof raw === "string" && raw.trim() !== "" ? raw : null;
  }
}

interface ErrorBody {
  error?: unknown;
  code?: unknown;
}

/**
 * Turn a non-2xx response into a HygApiError, preserving the WHOLE body.
 *
 * One place, because a refusal that carries data (`reason`, which says WHICH of
 * the four office problems it was) is useless if the transport drops everything
 * but the sentence.
 */
async function toError(res: Response): Promise<HygApiError> {
  let body: ErrorBody & Record<string, unknown> = {};
  try {
    body = (await res.json()) as ErrorBody & Record<string, unknown>;
  } catch {
    /* non-JSON error body */
  }
  const message = typeof body.error === "string" ? body.error : `HTTP ${res.status}`;
  const code = typeof body.code === "string" ? body.code : null;
  // MODULE_NOT_ENTITLED arrives in `error`, not `code` — the platform's
  // existing denial shape. Normalise it into `code` so callers have one place
  // to look. (RCM's client does the same; the shape is the platform's, not
  // either module's.)
  return new HygApiError(
    message,
    res.status,
    code ?? (message === "MODULE_NOT_ENTITLED" ? message : null),
    body,
  );
}

/**
 * How long the client waits before it stops waiting.
 *
 * A day pull is one paged schedule read plus one identity read per distinct
 * patient, sequential on a throttled per-credential slot — a 30-patient day is
 * seconds, not milliseconds, and it queues behind whatever RCM or the voice
 * side is doing. 45s is generous enough that a normal busy day never trips it
 * and short enough that a hung connection does not leave a hygienist watching a
 * spinner with no way back.
 */
const REQUEST_TIMEOUT_MS = 45_000;

async function get<T>(
  path: string,
  params: Record<string, string>,
  parse: (raw: unknown) => T,
  signal?: AbortSignal,
): Promise<T> {
  const qs = new URLSearchParams(params).toString();

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  // A caller's own abort (a page unmounting, a date changed twice quickly) must
  // still cancel the request; without this the fetch outlives the component.
  const onCallerAbort = () => abort.abort();
  signal?.addEventListener("abort", onCallerAbort);

  let res: Response;
  try {
    res = await fetch(`${BASE}/hyg${path}?${qs}`, {
      credentials: "include",
      signal: abort.signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    if (abort.signal.aborted) {
      throw new HygApiError(
        "The schedule took too long to load and the page stopped waiting",
        0,
        "TIMEOUT",
      );
    }
    throw new HygApiError(
      err instanceof Error ? err.message : "Could not reach CareIN",
      0,
      "NETWORK",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onCallerAbort);
  }

  if (res.status === 401) handleUnauthorized();
  if (!res.ok) throw await toError(res);

  const raw: unknown = await res.json();
  return parse(raw);
}

/**
 * One office's whole hygiene day.
 *
 * A rejection is never an empty day: the server refuses with a code for each
 * way of not knowing, and this throws every one of them. The only way to get
 * `appointments: []` back is for nobody to be booked — or, under the hygiene
 * lens, for nobody to be booked WITH A HYGIENIST, which the response says in
 * `excludedByScope` rather than leaving the screen to imply.
 *
 * `scope` defaults to `hygiene`, matching the server. Asking for `all` is a
 * SECOND request and pays for the doctors' patients; it is the rare path.
 */
export async function fetchDay(
  office: OfficeId,
  date: string,
  scope: HygDayScope = "hygiene",
  signal?: AbortSignal,
): Promise<HygDayResponse> {
  return get(
    "/day",
    { office, date, scope },
    (raw) => {
      const parsed = HygDayResponseSchema.safeParse(raw);
      if (!parsed.success) {
        // A shape we did not expect is a REFUSAL, not a partial render. Half a
        // day whose missing half is a silent `undefined` is exactly the class
        // of failure this module is written against, and the backend cannot
        // catch it for us — it does not run these schemas.
        throw new HygApiError(
          "CareIN returned a schedule this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    signal,
  );
}

/**
 * The next batch of names for a day that has already painted.
 *
 * ⚠️ THIS SENDS NO PatNums. ⚠️ The server derives them from that day's own
 * schedule — see HygDayIdentitiesResponseSchema. The client's job is to ask
 * again while `pending` is FALLING, and to stop when it is not: a patient Open
 * Dental will never answer for comes back in `unavailable`, and one that
 * somehow does neither would otherwise be a spinner nobody can end.
 *
 * `scope` must be the scope the day was read under. A wider one here would
 * name patients the day itself never served.
 */
export async function fetchDayIdentities(
  office: OfficeId,
  date: string,
  scope: HygDayScope = "hygiene",
  signal?: AbortSignal,
): Promise<HygDayIdentitiesResponse> {
  return get(
    "/day/identities",
    { office, date, scope },
    (raw) => {
      const parsed = HygDayIdentitiesResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN returned patient names this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    signal,
  );
}

/**
 * Which visits on the day are done — the day cards' pill.
 *
 * Sends the day's own AptNums; the server answers with states only (no PatNum,
 * no name) from CareIN's own tables and makes no Open Dental request. A failure
 * here is the CARD's problem, never the day's: the caller draws "Progress
 * unavailable", and the schedule stays exactly where it is.
 */
export async function fetchDayProgress(
  office: OfficeId,
  aptNums: readonly number[],
  signal?: AbortSignal,
): Promise<HygDayProgressResponse> {
  return get(
    "/day/progress",
    { office, apt: aptNums.join(",") },
    (raw) => {
      const parsed = HygDayProgressResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN returned visit progress this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    signal,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The visit workspace (H1 slice 2)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * What `GET /api/hyg/visit/:aptNum` answers.
 *
 * `visit` is NULL when nobody has started one — which is not an error and not
 * an empty visit. The server does not create on a GET, so a hygienist glancing
 * at a card leaves nothing behind; the workspace renders an empty slip from the
 * contract's `emptySlip()` and opens the visit the moment she changes something.
 */
export const HygVisitPageSchema = z.object({
  success: z.literal(true),
  office: OfficeIdSchema,
  officeName: z.string(),
  date: z.string(),
  appointment: HygAppointmentSchema,
  flagSources: z.record(z.string(), FlagSourceSchema),
  visit: HygVisitSchema.nullable(),
  recordsNeeded: z.array(z.string()),
  handoffCategory: HandoffCategorySchema,
  /** This office's supervising doctors, for the note's exam clause. */
  doctorOptions: z.array(z.string()),
  /**
   * Item 49: whether this office shows "Alert checkout". Defaulted so an older
   * server's answer still parses — as off.
   */
  checkoutEnabled: z.boolean().default(false),
});
export type HygVisitPage = z.infer<typeof HygVisitPageSchema>;

/** What every visit MUTATION answers: the whole visit, read back. */
export const HygVisitMutationSchema = z.object({
  success: z.literal(true),
  visit: HygVisitSchema,
  recordsNeeded: z.array(z.string()),
  handoffCategory: HandoffCategorySchema,
  doctorOptions: z.array(z.string()),
});
export type HygVisitMutation = z.infer<typeof HygVisitMutationSchema>;

/**
 * A mutation. Same refusal handling as `get`, and the same contract parse.
 *
 * The response IS the new state, read back from the database — never the value
 * we sent. A screen that rendered its own optimistic guess would show a save
 * that silently did nothing as a save that worked, which is the failure this
 * whole module is written against.
 */
async function mutate<T>(
  method: "POST" | "PUT" | "DELETE",
  path: string,
  params: Record<string, string>,
  parse: (raw: unknown) => T,
  body?: unknown,
): Promise<T> {
  const qs = new URLSearchParams(params).toString();

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${BASE}/hyg${path}?${qs}`, {
      method,
      credentials: "include",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    });
  } catch (err) {
    if (abort.signal.aborted) {
      throw new HygApiError("That took too long and the page stopped waiting", 0, "TIMEOUT");
    }
    throw new HygApiError(
      err instanceof Error ? err.message : "Could not reach CareIN",
      0,
      "NETWORK",
    );
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401) handleUnauthorized();
  if (!res.ok) throw await toError(res);
  return parse((await res.json()) as unknown);
}

/** Parse a mutation response, or refuse it. */
function parseVisit(raw: unknown): HygVisitMutation {
  const parsed = HygVisitMutationSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HygApiError(
      "CareIN saved something this page could not read back",
      0,
      "CONTRACT_MISMATCH",
      { issues: parsed.error.issues.slice(0, 5) },
    );
  }
  return parsed.data;
}

/** The appointment, and the visit if one has been started. */
export async function fetchVisit(
  office: OfficeId,
  aptNum: number,
  date: string,
  signal?: AbortSignal,
): Promise<HygVisitPage> {
  return get(
    `/visit/${aptNum}`,
    { office, date },
    (raw) => {
      const parsed = HygVisitPageSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN returned a visit this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    signal,
  );
}

/**
 * Start the visit for this appointment, or find the one already there.
 *
 * Idempotent by the database's own `UNIQUE (office, apt_num)`: calling it twice
 * cannot produce two visits, which is what lets the workspace call it on the
 * first edit without tracking whether it already has.
 */
export async function openVisit(
  office: OfficeId,
  aptNum: number,
  date: string,
): Promise<HygVisitMutation> {
  return mutate("POST", `/visit/${aptNum}/open`, { office, date }, parseVisit);
}

/** Store the slip, whole. */
export async function saveSlip(
  office: OfficeId,
  aptNum: number,
  slip: HygSlip,
): Promise<HygVisitMutation> {
  return mutate("PUT", `/visit/${aptNum}`, { office }, parseVisit, { slip });
}

export async function addTreatmentItem(
  office: OfficeId,
  aptNum: number,
  input: TreatmentItemInput,
): Promise<HygVisitMutation> {
  return mutate("POST", `/visit/${aptNum}/items`, { office }, parseVisit, input);
}

export async function updateTreatmentItem(
  office: OfficeId,
  aptNum: number,
  itemId: string,
  patch: Partial<TreatmentItemInput>,
): Promise<HygVisitMutation> {
  return mutate("PUT", `/visit/${aptNum}/items/${itemId}`, { office }, parseVisit, patch);
}

export async function removeTreatmentItem(
  office: OfficeId,
  aptNum: number,
  itemId: string,
): Promise<HygVisitMutation> {
  return mutate("DELETE", `/visit/${aptNum}/items/${itemId}`, { office }, parseVisit);
}

/**
 * Stage one kind of write.
 *
 * The request carries ONLY the kind. The title, the summary, the preview lines
 * and the payload are composed server-side from the stored visit — a payload
 * this client supplied would be a payload this client could change between the
 * preview and the send.
 */
export async function stageWrite(
  office: OfficeId,
  aptNum: number,
  kind: StagedWriteKind,
): Promise<HygVisitMutation> {
  return mutate("POST", `/visit/${aptNum}/staged-writes`, { office }, parseVisit, { kind });
}

export async function unstageWrite(
  office: OfficeId,
  aptNum: number,
  kind: StagedWriteKind,
): Promise<HygVisitMutation> {
  return mutate("DELETE", `/visit/${aptNum}/staged-writes/${kind}`, { office }, parseVisit);
}

/**
 * Send the confirmed writes (H1 slice 3).
 *
 * ⚠️ THE BODY CARRIES NO PAYLOAD. ⚠️ It names which kinds are being confirmed
 * and the FINGERPRINT of the preview that was on screen when the hygienist
 * pressed the button. The server recomputes that fingerprint from its own
 * stored row and refuses the whole send if anything changed — so a second tab,
 * a second device, or her own edit between reading and confirming cannot send
 * words nobody approved.
 *
 * A 200 does NOT mean everything landed. Partial success is the normal case:
 * read `outcomes`, per kind. A visit is never "sent" — its writes are.
 */
export async function sendVisit(
  office: OfficeId,
  aptNum: number,
  date: string,
  confirm: SendConfirmation[],
): Promise<HygSendResponse> {
  return mutate(
    "POST",
    `/visit/${aptNum}/send`,
    { office, date },
    (raw) => {
      const parsed = HygSendResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN sent something this page could not read back",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    { confirm },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The perio chart (H4 slice 10)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The chart stored on this visit. Our database only — no Open Dental read, so
 * the grid paints before the prior exam has even been asked for.
 */
export async function fetchPerio(
  office: OfficeId,
  aptNum: number,
  signal?: AbortSignal,
): Promise<HygPerioResponse> {
  return get(
    `/visit/${aptNum}/perio`,
    { office },
    (raw) => {
      const parsed = HygPerioResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN returned a perio chart this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    signal,
  );
}

/**
 * Perio voice (item 35): the answer to a token mint, and NOTHING else. Strict,
 * so a response that grew a field (anything beyond the token and its region)
 * is refused here rather than carried into the page.
 */
const HygVoiceTokenSchema = z
  .object({ success: z.literal(true), token: z.string().min(1), region: z.string().min(1) })
  .strict();
export type HygVoiceToken = z.infer<typeof HygVoiceTokenSchema>;

/**
 * Mint a 10-minute Azure Speech token for perio voice entry. Sends NO body —
 * the server refuses one, and nothing that was said is ever sent to CareIN.
 * The office is only the hyg router's usual scope; the token is not per-office.
 *
 * 404 when HYG_VOICE is off on this server; 429 (HYG_VOICE_BUDGET_EXHAUSTED)
 * when today's voice minutes are spent; 503 when Azure Speech is not set up.
 */
export async function mintHygVoiceToken(office: OfficeId): Promise<HygVoiceToken> {
  return mutate("POST", "/voice/token", { office }, (raw) => {
    const parsed = HygVoiceTokenSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HygApiError("CareIN answered the voice token request in a shape this page cannot use", 0, "CONTRACT_MISMATCH");
    }
    return parsed.data;
  });
}

/**
 * Store the chart, whole, as a Draft.
 *
 * A chart that was staged goes back to Draft if a READING changed — the staged
 * preview no longer describes it. The response says which, and that is what the
 * page renders.
 */
export async function savePerio(
  office: OfficeId,
  aptNum: number,
  chart: PerioChart,
): Promise<HygPerioResponse> {
  return mutate(
    "PUT",
    `/visit/${aptNum}/perio`,
    { office },
    (raw) => {
      const parsed = HygPerioResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN saved a perio chart this page could not read back",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    { chart },
  );
}

/**
 * Open Dental's last perio exam for this appointment's patient — AND whether the
 * exam CareIN wrote is still the exam Open Dental holds (item 14).
 *
 * A 200 carries one of three answers — found, none, unavailable — and a screen
 * draws each differently. A THROWN error is a refusal about the appointment
 * itself (not ready, moved to another patient, no schedule), which is a fourth.
 *
 * `drift` rides the same response because it is answered from the same
 * `/perioexams` read. Two of its five answers say NOTHING to the user: `matches`
 * (checked, still true) and `unknown` (Open Dental could not be read). Drawing
 * either of them would be worse than silence. Item 32: `unknown` whose `reason`
 * is `uninterpretable` is the exception — one quiet line naming where.
 */
export async function fetchPerioPrior(
  office: OfficeId,
  aptNum: number,
  date: string,
  signal?: AbortSignal,
): Promise<HygPerioPriorResponse> {
  return get(
    `/visit/${aptNum}/perio/prior`,
    { office, date },
    (raw) => {
      const parsed = HygPerioPriorResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN returned a perio history this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    signal,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The perio send (item 12)
// ─────────────────────────────────────────────────────────────────────────────

function parsePerioSend(raw: unknown): HygPerioSendResponse {
  const parsed = HygPerioSendResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HygApiError(
      "CareIN reported a perio send this page could not read",
      0,
      "CONTRACT_MISMATCH",
      { issues: parsed.error.issues.slice(0, 5) },
    );
  }
  return parsed.data;
}

/** Where a send stands. Our database only. `send` is null before one starts. */
export async function fetchPerioSend(
  office: OfficeId,
  aptNum: number,
  signal?: AbortSignal,
): Promise<HygPerioSendResponse> {
  return get(`/visit/${aptNum}/perio/send`, { office }, parsePerioSend, signal);
}

/**
 * Confirm the staged chart and run the first step.
 *
 * ⚠️ NO PAYLOAD. The fingerprint of the preview on screen, and the exam date and
 * provider the dialog showed. The server re-derives all three, refuses on any
 * difference, and plans every write from the STAGED chart.
 */
export async function startPerioSend(
  office: OfficeId,
  aptNum: number,
  date: string,
  request: PerioSendRequest,
): Promise<HygPerioSendResponse> {
  return mutate("POST", `/visit/${aptNum}/perio/send`, { office, date }, parsePerioSend, request);
}

/** The next bounded step. Called until the send finishes, stops or pauses. */
export async function stepPerioSend(office: OfficeId, aptNum: number): Promise<HygPerioSendResponse> {
  return mutate("POST", `/visit/${aptNum}/perio/send/step`, { office }, parsePerioSend);
}

/**
 * The undo: delete the exam this send created. The number is repeated as the
 * explicit confirmation of WHICH exam; the server refuses any other.
 */
export async function deletePerioSendExam(
  office: OfficeId,
  aptNum: number,
  examNum: number,
): Promise<HygPerioSendResponse> {
  return mutate("POST", `/visit/${aptNum}/perio/send/delete-exam`, { office }, parsePerioSend, { examNum });
}

/**
 * Open a chart that is already in Open Dental for a correction (item 13).
 *
 * Writes NOTHING to Open Dental: it reads the exam back, loads those readings
 * into the chart, and makes it editable again.
 */
export async function beginPerioAmendment(
  office: OfficeId,
  aptNum: number,
): Promise<HygPerioSendResponse> {
  return mutate("POST", `/visit/${aptNum}/perio/amend`, { office }, parsePerioSend);
}

/** Abandon a correction. The chart goes back to the readings Open Dental holds. */
export async function cancelPerioAmendment(
  office: OfficeId,
  aptNum: number,
): Promise<HygPerioSendResponse> {
  return mutate("POST", `/visit/${aptNum}/perio/amend/cancel`, { office }, parsePerioSend);
}

/**
 * Send a chart again whose exam has GONE from Open Dental (item 14).
 *
 * Writes NOTHING to Open Dental. It records that the exam is gone and puts the
 * chart back to `Staged`; the ORDINARY send then posts a new exam, with its own
 * confirmation and its own site-by-site read-back. The exam number is repeated as
 * the explicit confirmation of which claim is being withdrawn, and the server
 * re-reads Open Dental before it believes the exam is absent — an exam that turns
 * out to be there refuses with `PERIO_EXAM_PRESENT`.
 *
 * There is deliberately no equivalent for a chart whose readings merely DIFFER.
 * A difference is somebody's correction, and resending would bury it.
 */
export async function resendPerioChart(
  office: OfficeId,
  aptNum: number,
  examNum: number,
): Promise<HygPerioSendResponse> {
  return mutate("POST", `/visit/${aptNum}/perio/resend`, { office }, parsePerioSend, { examNum });
}

/**
 * The swap's last step, run again: remove the exam a verified correction
 * replaced, when that delete did not land at the time. Never the correction's
 * own exam — the server refuses any number but the one it replaced.
 */
export async function removePerioReplacedExam(
  office: OfficeId,
  aptNum: number,
  examNum: number,
): Promise<HygPerioSendResponse> {
  return mutate("POST", `/visit/${aptNum}/perio/send/remove-replaced`, { office }, parsePerioSend, {
    examNum,
  });
}

/**
 * Send the ortho screening to TC, now (item 33).
 *
 * THE BODY IS EMPTY, ON PURPOSE. Office and PatNum come off the stored visit and
 * the patient and provider off the server's own read of the appointment; there
 * is nothing this page may tell the server about who the case is for. A 200 is
 * TC's case, read back onto the visit — `visit.orthoSend` is what the tab
 * renders as "Sent", never this call's own success.
 */
export async function sendOrthoScreening(
  office: OfficeId,
  aptNum: number,
): Promise<HygOrthoSendResponse> {
  return mutate(
    "POST",
    `/visit/${aptNum}/ortho-screening/send`,
    { office },
    (raw) => {
      const parsed = HygOrthoSendResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN answered the ortho send with something this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    {},
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The after-Send addendum
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Add an addendum to a SENT visit. Writes NOTHING to Open Dental: the server
 * composes the preview and stores it; "Send addendum" is a separate press.
 */
export async function addAddendum(
  office: OfficeId,
  aptNum: number,
  text: string,
): Promise<HygVisitMutation> {
  return mutate("POST", `/visit/${aptNum}/addenda`, { office }, parseVisit, { text });
}

/** What "Send addendum" answers: the visit, and how this one send went. */
export const HygAddendumSendResponseSchema = HygVisitMutationSchema.extend({
  addendumId: z.string(),
  outcome: z.object({
    state: z.enum(["Written", "Failed"]),
    writtenRef: z.string().nullable(),
    errorMessage: z.string().nullable(),
    code: z.string().nullable(),
  }),
});
export type HygAddendumSendResponse = z.infer<typeof HygAddendumSendResponseSchema>;

/**
 * Send one addendum to the chart. The body carries ONLY the fingerprint of the
 * preview on screen — the server re-checks it against its own stored row.
 */
export async function sendAddendum(
  office: OfficeId,
  aptNum: number,
  date: string,
  addendumId: string,
  previewFingerprint: string,
): Promise<HygAddendumSendResponse> {
  return mutate(
    "POST",
    `/visit/${aptNum}/addenda/${addendumId}/send`,
    { office, date },
    (raw) => {
      const parsed = HygAddendumSendResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN sent something this page could not read back",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    { previewFingerprint },
  );
}

/**
 * Put a FAILED write back on the list, with the same words.
 *
 * Deliberately not a re-compose: a retry that rebuilt the preview would send
 * something she never read. Changing the visit and staging again is the other,
 * explicit path.
 */
export async function retryStagedWrite(
  office: OfficeId,
  aptNum: number,
  kind: StagedWriteKind,
): Promise<HygVisitMutation> {
  return mutate(
    "POST",
    `/visit/${aptNum}/staged-writes/${kind}/retry`,
    { office },
    parseVisit,
  );
}

/**
 * Slice 2a: the patient's treatment-planned procedures, with this visit's
 * answers. The SERVER reads Open Dental for the office and PatNum on the stored
 * visit — nothing here names a patient. `refresh` is the Retry button: it skips
 * the server's short cache.
 */
export async function fetchExistingTx(
  office: OfficeId,
  aptNum: number,
  { refresh = false }: { refresh?: boolean } = {},
  signal?: AbortSignal,
): Promise<ExistingTxResponse> {
  return get(
    `/visit/${aptNum}/existing-tx`,
    refresh ? { office, refresh: "1" } : { office },
    (raw) => {
      const parsed = ExistingTxResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN returned existing treatment this page could not read",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    signal,
  );
}

/**
 * Slice 2a: store one procedure's answers. The response is the stored row, and
 * the visit's staged writes read back after it — so a note staged before this
 * answer says "Out of date" from the server's own comparison.
 */
export async function saveExistingTxDisposition(
  office: OfficeId,
  aptNum: number,
  procNum: number,
  input: ExistingTxDispositionInput,
): Promise<ExistingTxSaveView> {
  return mutate(
    "PUT",
    `/visit/${aptNum}/existing-tx/${procNum}`,
    { office },
    (raw) => {
      const parsed = ExistingTxSaveViewSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN saved something this page could not read back",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    input,
  );
}

/**
 * The "Select" bulk answer: many procedures' WHOLE dispositions, stored all or
 * nothing by the server, with the staged writes read back after.
 */
export async function saveExistingTxBatch(
  office: OfficeId,
  aptNum: number,
  items: ExistingTxBatchEntry[],
): Promise<ExistingTxBatchResponse> {
  return mutate(
    "PUT",
    `/visit/${aptNum}/existing-tx`,
    { office },
    (raw) => {
      const parsed = ExistingTxBatchResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new HygApiError(
          "CareIN saved something this page could not read back",
          0,
          "CONTRACT_MISMATCH",
          { issues: parsed.error.issues.slice(0, 5) },
        );
      }
      return parsed.data;
    },
    { items },
  );
}

/** Parse a checkout answer, or throw the contract mismatch in words. */
function parseCheckout(raw: unknown): HygCheckoutAlertResponse {
  const parsed = HygCheckoutAlertResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HygApiError(
      "CareIN answered the checkout alert with something this page could not read",
      0,
      "CONTRACT_MISMATCH",
      { issues: parsed.error.issues.slice(0, 5) },
    );
  }
  return parsed.data;
}

/**
 * "Alert checkout" — tell the front desk this patient is on the way, NOW
 * (item 49).
 *
 * THE BODY IS EMPTY, ON PURPOSE, exactly like the ortho send: office, PatNum,
 * patient, provider and procedures all come off the server's stored visit. A
 * 200 is TC's handoff, read back onto the visit — `visit.checkoutSend` is what
 * the button renders as "Checkout alerted", never this call's own success.
 */
export async function alertCheckout(
  office: OfficeId,
  aptNum: number,
): Promise<HygCheckoutAlertResponse> {
  return mutate("POST", `/visit/${aptNum}/checkout/alert`, { office }, parseCheckout, {});
}

/**
 * Re-send the visit Send's FINAL checkout snapshot (item 49), for when the
 * Send's own attempt answered "not delivered". Touches no chart.
 */
export async function finalizeCheckout(
  office: OfficeId,
  aptNum: number,
): Promise<HygCheckoutAlertResponse> {
  return mutate("POST", `/visit/${aptNum}/checkout/finalize`, { office }, parseCheckout, {});
}

// ── Referrals from the chair (queue item 54) ────────────────────────────────

const VisitReferralResponse = z.object({ success: z.literal(true), referral: TcReferral });
const VisitReferralsResponse = z.object({ success: z.literal(true), referrals: z.array(TcReferral) });
const VisitDirectoryResponse = z.object({ success: z.literal(true), entries: z.array(TcReferralDirectoryEntry) });

function parseWith<T>(schema: z.ZodType<T>): (raw: unknown) => T {
  return (raw) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new HygApiError("The referral answer could not be read", 0, "CONTRACT_MISMATCH");
    return parsed.data;
  };
}

/** The referrals started from this visit. Refused (REFERRALS_DISABLED) while referrals is off. */
export async function fetchVisitReferrals(office: OfficeId, aptNum: number): Promise<TcReferral[]> {
  return (await get(`/visit/${aptNum}/referrals`, { office }, parseWith(VisitReferralsResponse))).referrals;
}

const VisitProvidersResponse = z.object({ success: z.literal(true), entries: z.array(TcProviderEntry) });

/** The office's active providers (provider directory), for the referring-provider pick. */
export async function fetchVisitProviderDirectory(office: OfficeId, aptNum: number): Promise<TcProviderEntry[]> {
  return (await get(`/visit/${aptNum}/provider-directory`, { office }, parseWith(VisitProvidersResponse))).entries;
}

/** The office's active specialists, for the chairside picker. */
export async function fetchVisitReferralDirectory(office: OfficeId, aptNum: number): Promise<TcReferralDirectoryEntry[]> {
  return (await get(`/visit/${aptNum}/referral-directory`, { office }, parseWith(VisitDirectoryResponse))).entries;
}

/**
 * RF-1: a specialist's blank referral form, for the chairside side panel — an
 * object URL over the bytes (an audited view on the server, never cached). The
 * caller revokes it.
 */
export async function openVisitDirectoryForm(office: OfficeId, aptNum: number, entryId: string): Promise<string> {
  const qs = new URLSearchParams({ office }).toString();
  let res: Response;
  try {
    res = await fetch(`${BASE}/hyg/visit/${aptNum}/referral-directory/${encodeURIComponent(entryId)}/form?${qs}`, {
      credentials: "include",
    });
  } catch (err) {
    throw new HygApiError(err instanceof Error ? err.message : "Could not reach CareIN", 0, "NETWORK");
  }
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) throw await toError(res);
  return URL.createObjectURL(await res.blob());
}

/** The office's referral note templates, so the chairside form prefills like TC's. */
export async function fetchVisitReferralTemplates(office: OfficeId, aptNum: number): Promise<ReferralTemplateState[]> {
  return (await get(`/visit/${aptNum}/referral-templates`, { office }, parseWith(ReferralTemplatesResponse))).templates;
}

// ── "Prescriptions needed" + "Pharmacy" (in-app only, never to Open Dental) ──

function parsePrescriptions(raw: unknown): HygPrescriptions {
  const parsed = HygPrescriptionsResponseSchema.safeParse(raw);
  if (!parsed.success) throw new HygApiError("The prescriptions answer could not be read", 0, "CONTRACT_MISMATCH");
  return parsed.data.prescriptions;
}

/** What is stored for this visit. VISIT_NOT_FOUND (404) before the visit is open. */
export async function fetchVisitPrescriptions(office: OfficeId, aptNum: number): Promise<HygPrescriptions> {
  return get(`/visit/${aptNum}/prescriptions`, { office }, parsePrescriptions);
}

/** Store both fields; answers what the server read back. Touches no chart. */
export async function saveVisitPrescriptions(
  office: OfficeId,
  aptNum: number,
  prescriptions: HygPrescriptions,
): Promise<HygPrescriptions> {
  return mutate("PUT", `/visit/${aptNum}/prescriptions`, { office }, parsePrescriptions, prescriptions);
}

/**
 * Draft it here; it goes straight to the doctor's sign-off. The server takes
 * the patient from the visit. `submit: false` (item 55) keeps it a draft so its
 * X-rays can land before `submitVisitReferral` sends it.
 */
export async function startVisitReferral(
  office: OfficeId,
  aptNum: number,
  referral: TcReferralInput,
  submit = true,
): Promise<TcReferral> {
  const params: Record<string, string> = submit ? { office } : { office, submit: "false" };
  return (await mutate("POST", `/visit/${aptNum}/referral`, params, parseWith(VisitReferralResponse), referral)).referral;
}

/** Send a draft THIS visit started for sign-off (after its files, or as a retry). */
export async function submitVisitReferral(office: OfficeId, aptNum: number, referralId: string): Promise<TcReferral> {
  return (
    await mutate("POST", `/visit/${aptNum}/referrals/${referralId}/submit`, { office }, parseWith(VisitReferralResponse))
  ).referral;
}

/**
 * Item 55: the X-ray snipped chairside, onto a referral THIS visit started.
 * The server decides the type from the bytes; ≤10 MB; ≤5 a referral.
 */
export async function uploadVisitReferralAttachment(
  office: OfficeId,
  aptNum: number,
  referralId: string,
  file: File,
): Promise<TcReferralAttachment> {
  const qs = new URLSearchParams({ office }).toString();
  const form = new FormData();
  form.append("file", file, file.name);
  let res: Response;
  try {
    res = await fetch(`${BASE}/hyg/visit/${aptNum}/referrals/${referralId}/attachments?${qs}`, {
      method: "POST",
      credentials: "include",
      body: form,
    });
  } catch (err) {
    throw new HygApiError(err instanceof Error ? err.message : "Could not reach CareIN", 0, "NETWORK");
  }
  if (res.status === 401) handleUnauthorized();
  if (!res.ok) throw await toError(res);
  return parseWith(z.object({ success: z.literal(true), attachment: TcReferralAttachment }))((await res.json()) as unknown)
    .attachment;
}

// ─────────────────────────────────────────────────────────────────────────────
// CO-7 — the front desk's questions on a visit's checkout card
// ─────────────────────────────────────────────────────────────────────────────

/** Parse with a named failure (the referral helper's message is about referrals). */
function parseQuestions<T>(schema: z.ZodType<T>): (raw: unknown) => T {
  return (raw) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new HygApiError("CareIN returned checkout questions this page could not read", 0, "CONTRACT_MISMATCH");
    return parsed.data;
  };
}

/**
 * The day's badges: per AptNum, the open and total question counts on that
 * visit's checkout card. Counts only — no names, no text. Like the progress
 * pill, a failure is the BADGE's problem, never the day's.
 */
export async function fetchCheckoutQuestionBadges(
  office: OfficeId,
  date: string,
  aptNums: readonly number[],
  signal?: AbortSignal,
): Promise<{ enabled: boolean; badges: HygCheckoutQuestionBadge[] }> {
  const res = await get(
    "/day/checkout-questions",
    { office, date, apt: aptNums.join(",") },
    parseQuestions(HygCheckoutQuestionBadgesResponse),
    signal,
  );
  return { enabled: res.enabled, badges: res.badges };
}

/** One visit's thread (the front desk's questions and the replies). */
export async function fetchCheckoutThread(office: OfficeId, aptNum: number): Promise<TcCheckoutQuestionThread> {
  return (await get(`/visit/${aptNum}/checkout-questions`, { office }, parseQuestions(HygCheckoutThreadResponse))).thread;
}

/** Reply to the open question(s). The answer is the thread read back. */
export async function replyCheckoutQuestion(office: OfficeId, aptNum: number, body: string): Promise<TcCheckoutQuestionThread> {
  return (
    await mutate("POST", `/visit/${aptNum}/checkout-questions/reply`, { office }, parseQuestions(HygCheckoutThreadResponse), { body })
  ).thread;
}

// ─────────────────────────────────────────────────────────────────────────────
// HM-1 — the hygienist's private "Message to checkout"
// ─────────────────────────────────────────────────────────────────────────────

function parseMessages(raw: unknown): HygCheckoutMessagesResponse {
  const parsed = HygCheckoutMessagesResponse.safeParse(raw);
  if (!parsed.success) throw new HygApiError("CareIN returned checkout messages this page could not read", 0, "CONTRACT_MISMATCH");
  return parsed.data;
}

/** The visit's messages to checkout (newest first), whether checkout has a card yet, and what it has seen. */
export async function fetchCheckoutMessages(office: OfficeId, aptNum: number, signal?: AbortSignal): Promise<HygCheckoutMessagesResponse> {
  return get(`/visit/${aptNum}/checkout-messages`, { office }, parseMessages, signal);
}

/**
 * Send one message. The words travel in the BODY only — never in the URL. The
 * answer is the visit's list read back. Independent of the note, the Router
 * and the slip draft: nothing here touches them.
 */
export async function sendCheckoutMessage(office: OfficeId, aptNum: number, body: string): Promise<HygCheckoutMessagesResponse> {
  return mutate("POST", `/visit/${aptNum}/checkout-messages`, { office }, parseMessages, { body });
}

// ─────────────────────────────────────────────────────────────────────────────
// HN-1: Administration → Hygiene note wording
// ─────────────────────────────────────────────────────────────────────────────

function parseNoteLines<T>(schema: z.ZodType<T>): (raw: unknown) => T {
  return (raw) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new HygApiError("The note wording answer could not be read", 0, "CONTRACT_MISMATCH");
    return parsed.data;
  };
}

/** Every Done-today item's office line (saved, or an empty unsaved row). */
export async function fetchNoteLines(office: OfficeId): Promise<HygNoteLineState[]> {
  return (await get("/admin/note-lines", { office }, parseNoteLines(HygNoteLinesResponseSchema))).lines;
}

/** Save one item's wording and switch. Answers the row as read back. */
export async function saveNoteLine(office: OfficeId, trigger: HygNoteLineTrigger, body: HygNoteLineSaveRequest): Promise<HygNoteLineState> {
  return (await mutate("PUT", `/admin/note-lines/${trigger}`, { office }, parseNoteLines(HygNoteLineSaveResponseSchema), body)).line;
}

// ─────────────────────────────────────────────────────────────────────────────
// TE-1 / TE-2: each office's note templates — read by the visit form, edited
// on /hyg/note-templates
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Every visit type's EFFECTIVE note template for one office: shipped, the
 * office's own saved version, or `ok: false` when the stored one is unusable
 * (the server then refuses to stage that visit type's note).
 */
export async function fetchNoteTemplates(office: OfficeId, signal?: AbortSignal): Promise<NoteTemplatesResponse> {
  const parse = (raw: unknown): NoteTemplatesResponse => {
    const parsed = NoteTemplatesResponseSchema.safeParse(raw);
    if (!parsed.success) throw new HygApiError("The note templates answer could not be read", 0, "CONTRACT_MISMATCH");
    return parsed.data;
  };
  return get("/note-templates", { office }, parse, signal);
}

/** The effective templates keyed by visit type. */
export type NoteTemplateMap = Partial<Record<VisitType, EffectiveNoteTemplate>>;

/**
 * The same, as a page uses it: keyed by visit type, or null when they could not
 * be loaded. A null makes the page fall back to the SHIPPED wording for its own
 * display only — the server composes every staged note from the real template
 * (and refuses when it is unusable), so a failed read here can never change
 * what is written.
 */
export async function loadNoteTemplateMap(office: OfficeId, signal?: AbortSignal): Promise<NoteTemplateMap | null> {
  try {
    const res = await fetchNoteTemplates(office, signal);
    const map: NoteTemplateMap = {};
    for (const t of res.templates) map[t.visitType] = t;
    return map;
  } catch {
    return null;
  }
}

/**
 * TE-2: the same read, keeping what a page needs to know beyond the map —
 * whether it FAILED (so the visit page can say so instead of quietly showing
 * CareIN's fields) and whether this person may edit (so a link to the editor
 * is offered only to someone who can use it). `loading` is the caller's state
 * before this settles; this never answers it.
 */
export type NoteTemplatesLoad =
  | { status: "loaded"; map: NoteTemplateMap; canEdit: boolean }
  | { status: "failed"; message: string };

export async function loadNoteTemplates(office: OfficeId, signal?: AbortSignal): Promise<NoteTemplatesLoad> {
  try {
    const res = await fetchNoteTemplates(office, signal);
    const map: NoteTemplateMap = {};
    for (const t of res.templates) map[t.visitType] = t;
    return { status: "loaded", map, canEdit: res.canEdit };
  } catch (e) {
    return { status: "failed", message: e instanceof Error ? e.message : "Could not load the note templates" };
  }
}

function parseTemplateWrite(raw: unknown): NoteTemplateWriteResponse {
  const parsed = NoteTemplateWriteResponseSchema.safeParse(raw);
  if (!parsed.success) throw new HygApiError("The note template answer could not be read", 0, "CONTRACT_MISMATCH");
  return parsed.data;
}

/** Who changed one visit type's template, and how — newest first. Never the wording. */
export async function fetchNoteTemplateVersions(office: OfficeId, visitType: VisitType, signal?: AbortSignal): Promise<NoteTemplateVersion[]> {
  const parse = (raw: unknown) => {
    const parsed = NoteTemplateVersionsResponseSchema.safeParse(raw);
    if (!parsed.success) throw new HygApiError("The template history could not be read", 0, "CONTRACT_MISMATCH");
    return parsed.data.versions;
  };
  return get(`/note-templates/${visitType}/versions`, { office }, parse, signal);
}

/**
 * Save new lines as the next version. `baseVersion` is the version the editor
 * LOADED (null = CareIN's template): a save over someone else's newer version
 * is refused 409 NOTE_TEMPLATE_CHANGED. The answer is the server's read-back.
 */
export async function saveNoteTemplate(office: OfficeId, visitType: VisitType, body: Required<NoteTemplateSaveRequest>): Promise<NoteTemplateWriteResponse> {
  return mutate("POST", `/note-templates/${visitType}`, { office }, parseTemplateWrite, body);
}

/** Make an earlier version current again (as a new version). */
export async function restoreNoteTemplate(office: OfficeId, visitType: VisitType, version: number): Promise<NoteTemplateWriteResponse> {
  return mutate("POST", `/note-templates/${visitType}/restore`, { office }, parseTemplateWrite, { version });
}

/** Back to CareIN's template (as a new version). */
export async function resetNoteTemplate(office: OfficeId, visitType: VisitType): Promise<NoteTemplateWriteResponse> {
  return mutate("POST", `/note-templates/${visitType}/reset`, { office }, parseTemplateWrite, {});
}

/** Copy this office's own template into another of the practice's offices. */
export async function copyNoteTemplate(office: OfficeId, visitType: VisitType, targetOffice: OfficeId): Promise<NoteTemplateWriteResponse> {
  return mutate("POST", `/note-templates/${visitType}/copy`, { office }, parseTemplateWrite, { targetOffice });
}
