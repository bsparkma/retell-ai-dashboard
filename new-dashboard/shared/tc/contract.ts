/**
 * TC module — the strict shared data contract (Slice 1).
 *
 * This is the design authority for every tc_* entity. It replaces — and
 * deliberately kills — the legacy TC-app server schema's `.passthrough()`
 * PatientCase: nothing enters or leaves the TC data layer without parsing one
 * of these schemas. No `.passthrough()`, no `any`, no unknown-field tolerance.
 *
 * Contract rules (see docs/TC_SCHEMA.md for the full decision log):
 *  - MONEY IS INTEGER CENTS. Every money field is `*Cents`, a non-negative
 *    integer. Legacy float dollars convert via `dollarsToCents()` in legacy.ts.
 *  - office is 'roland' | 'valley' — frozen internal keys. The legacy key
 *    'riley' maps to 'valley' at the legacy boundary, never here.
 *  - ONE follow-up model (TcFollowup) unifies the legacy followUps[] /
 *    followUpSteps[] / nurtureTouchpoints[] triplet, discriminated by `kind`.
 *  - Derived legacy state is NOT stored: per-case financingOptions[] and
 *    nextFollowUpDate are recomputed, not persisted (legacy.ts documents the
 *    mapping/drop of every legacy field).
 */
import { z } from "zod";
import { OfficeKeySchema, type OfficeKey } from "../officeKey";
import { EmailBlocks } from "./emailBlocks";
// The hygienist's ortho screening (item 33). ONE vocabulary for both modules:
// the hygiene slip stores this object and TC carries it, so the schema lives
// with the screening rather than being restated here.
import { OrthoScreeningSchema } from "../hyg/orthoScreening";
// Existing treatment answers (hygiene Slice 2b) — the same one-vocabulary rule.
import { EXISTING_TX_HANDOFF_MAX, ExistingTxHandoffItemSchema } from "../hyg/existingTx";
// CB-T: the consult's case types and content blocks (one vocabulary with the
// content library routes).
import {
  CONSULT_BLOCKS_MAX,
  ConsultBlockKey,
  ConsultCaseType,
  ConsultPersonalNote,
  type ConsultBlockKind,
} from "./consultContent";

// ── Shared primitives ────────────────────────────────────────────────────────

// MT-2b3: the FORMAT only (shared/officeKey.ts). Which keys are offices is the
// server's call, per session tenant (backend/platform/officeGate.js).
export const OfficeId = OfficeKeySchema;
export type OfficeId = OfficeKey;

/** Non-negative integer cents. The only money representation in the module. */
export const Cents = z.number().int().min(0);

export const Uuid = z.string().uuid();
const IsoTimestamp = z.string().datetime({ offset: true });
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD");
const ShortText = z.string().max(200);
const LongText = z.string().max(8000);

// ── Vocabulary enums (mirror the tc_* CHECK constraints exactly) ────────────

export const CaseCategory = z.enum([
  "single_tooth",
  "quadrant",
  "implant",
  "full_mouth_rehab",
  "full_arch",
  "cosmetic",
  "ortho",
]);
export const CaseStatus = z.enum([
  "hygiene_review",
  "diagnosed",
  "pending_tc",
  "pending_pt",
  "presented",
  "considering",
  "financing_pending",
  "accepted",
  "partially_accepted",
  "scheduled",
  "started",
  "completed",
  "lost",
  "nurture",
]);
export const Urgency = z.enum(["high", "medium", "low", "elective"]);
export const NurtureCadence = z.enum(["light", "standard", "high_touch"]);
export const ContactPreference = z.enum(["phone", "text", "email"]);
export const LostReason = z.enum([
  "moved",
  "chose_another_provider",
  "declined_permanently",
  "unresponsive",
  "other",
]);
export const ReferralSource = z.enum([
  "google",
  "existing_patient",
  "doctor_referral",
  "social_media",
  "carein_call",
  "walk_in",
  "hygiene",
  "other",
]);

export const FollowupKind = z.enum(["followup", "nurture"]);
export const FollowupChannel = z.enum(["phone_call", "text", "email", "in_person"]);
export const FollowupStatus = z.enum(["pending", "completed", "skipped"]);
export const FollowupSource = z.enum(["auto", "manual", "legacy"]);
export const NurtureType = z.enum(["check_in", "seasonal", "life_event", "financing"]);

export const CaseEventType = z.enum([
  "status_change",
  "follow_up_completed",
  "objection_logged",
  "note_added",
  "case_created",
  "nurture_enrolled",
  "contact_attempt",
  /**
   * A voice call was handed to the TC module (POST /api/tc/cases/from-call).
   * Server-written only — the client-loggable event endpoint cannot emit it.
   * This event IS the durable artifact of the handoff: the voice module prunes
   * call rows on its own schedule, so everything TC needs to show the handoff
   * later (summary text, call id, deep link) is SNAPSHOT into this row. Nothing
   * in TC may dereference a voice-module record.
   */
  "voice_handoff",
  /**
   * Nurture campaigns v1 (item 47). Server-written only. `nurture_enrolled`
   * (above) predates the campaign engine and is reused for a campaign
   * enrollment; these five complete the lifecycle. A touch is QUEUED — a
   * draft was written for a human to approve — never "sent" by the engine.
   */
  "nurture_paused",
  "nurture_resumed",
  "nurture_stopped",
  "nurture_completed",
  "nurture_touch_queued",
  /**
   * AT-0: the long-form case notes box was saved with a different value.
   * Server-written only, by PUT /api/tc/cases/:id — the client-loggable event
   * endpoint cannot emit it. `detail` carries the FULL new text
   * (NotesRevisionDetail): tc_cases.notes stays the current value, these rows
   * are its history. Never a status change — the funnel does not read it.
   */
  "notes_updated",
]);

/**
 * AT-0: what happened to a pre-authorization, one row per mutation
 * (tc_preauth_events). `deleted` outlives the row it describes.
 */
export const PreauthEventType = z.enum(["created", "updated", "status_change", "deleted"]);

/**
 * Which statuses mean "this case is still open TC work".
 *
 * The partition is the attach-or-create law for the voice handoff endpoint: an
 * inbound call attaches to a patient's most recently active OPEN case, and
 * opens a new case when every existing one is terminal. Terminal = the patient
 * has decided (accepted / partially_accepted) or the case has left the TC's
 * pursuit queue (scheduled, started, completed, lost) — a new call at that
 * point is new business, not a continuation of the same conversation.
 * `nurture` is deliberately OPEN: a long-tail case is still being pursued, and
 * an inbound call is exactly the outcome the nurture campaign exists to get.
 *
 * The two `satisfies` clauses + the _statusPartition checks below make this a
 * TOTAL partition at compile time: adding a CaseStatus without classifying it
 * (or classifying it twice, or misspelling one) fails `tsc --noEmit`.
 */
export const OPEN_CASE_STATUSES = [
  "hygiene_review",
  "diagnosed",
  "pending_tc",
  "pending_pt",
  "presented",
  "considering",
  "financing_pending",
  "nurture",
] as const satisfies readonly z.infer<typeof CaseStatus>[];

export const TERMINAL_CASE_STATUSES = [
  "accepted",
  "partially_accepted",
  "scheduled",
  "started",
  "completed",
  "lost",
] as const satisfies readonly z.infer<typeof CaseStatus>[];

type OpenCaseStatus = (typeof OPEN_CASE_STATUSES)[number];
type TerminalCaseStatus = (typeof TERMINAL_CASE_STATUSES)[number];

/** Compile-time only: every status is classified, and none is classified twice. */
type Assert<T extends true> = T;
type _StatusPartitionCovers = Assert<
  [Exclude<z.infer<typeof CaseStatus>, OpenCaseStatus | TerminalCaseStatus>] extends [never]
    ? true
    : false
>;
type _StatusPartitionDisjoint = Assert<
  [Extract<OpenCaseStatus, TerminalCaseStatus>] extends [never] ? true : false
>;

export const PreauthType = z.enum(["treatment", "perio", "manual"]);
export const PreauthStatus = z.enum([
  "pending",
  "submitted",
  "in_review",
  "approved",
  "denied",
  "appealing",
  "expired",
]);

export const CommunicationStatus = z.enum(["sent", "stubbed", "error"]);
export const EmailTemplateCategory = z.enum([
  "consult_confirmation",
  "consult_followup",
  "financing_followup",
  "preauth_approved",
  "unscheduled_treatment",
  "treatment_presentation",
  "general",
]);

export const PerioStatus = z.enum([
  "healthy",
  "gingivitis",
  "early_perio",
  "moderate_perio",
  "advanced_perio",
  "unknown",
]);
export const RecallType = z.enum(["prophy", "perio_maint", "srp_needed", "d4346", "fmd", "none"]);
export const Radiograph = z.enum(["BWX", "PANO", "FMX", "PA", "none"]);
export const PatientInterestLevel = z.enum(["hot", "warm", "cold", "unknown"]);

// ── Case aggregate ───────────────────────────────────────────────────────────

export const TcCaseItem = z.object({
  itemId: Uuid,
  legacyItemId: z.string().max(60).nullable(),
  odProcNum: z.number().int().positive().nullable(),
  position: z.number().int().min(0),
  tooth: ShortText,
  procedureName: ShortText.min(1),
  patientDescription: LongText,
  feeCents: Cents,
  insuranceEstCents: Cents,
  patientPortionCents: Cents,
  urgency: Urgency,
  timeEstimate: ShortText,
  benefits: z.array(ShortText).max(20),
  risksOfDelay: z.array(ShortText).max(20),
  expectedOutcome: LongText,
});
export type TcCaseItem = z.infer<typeof TcCaseItem>;

export const TcCasePhase = z.object({
  phaseId: Uuid,
  position: z.number().int().min(0),
  name: ShortText.min(1),
  description: LongText,
  items: z.array(TcCaseItem).max(100),
});
export type TcCasePhase = z.infer<typeof TcCasePhase>;

export const TcObjection = z.object({
  objectionId: Uuid,
  category: ShortText.min(1),
  note: LongText,
  patientWords: LongText, // PHI — verbatim patient speech
  loggedAt: IsoTimestamp,
});
export type TcObjection = z.infer<typeof TcObjection>;

/**
 * THE unified outreach item. Replaces legacy followUps[] (no ids, boolean
 * completed), followUpSteps[] (current system) and nurtureTouchpoints[]
 * (campaign outreach): one queue, discriminated by `kind`.
 */
export const TcFollowup = z.object({
  followupId: Uuid,
  legacyId: z.string().max(60).nullable(),
  kind: FollowupKind,
  dueDate: IsoDate,
  channel: FollowupChannel,
  status: FollowupStatus,
  talkingPoint: LongText, // suggestedTalkingPoint | legacy note | nurture scriptTemplate
  outcomeNote: LongText,
  completedAt: IsoTimestamp.nullable(),
  completedBy: ShortText.nullable(), // nurture: TC name or 'system'
  source: FollowupSource,
  patientResponded: z.boolean().nullable(), // null = not recorded
  nurtureType: NurtureType.nullable(), // present iff kind === 'nurture'
  /**
   * Who owns this touch (next-touch slice) — the identity string of the person
   * on the hook, same convention as completedBy / the signed-in actor's email.
   * NULL on every row written before the column existed (legacy and pre-slice
   * rows): shown as "no owner", never guessed from the case's assignedTc.
   * Defaults to null so a payload that predates the field still parses.
   */
  owner: ShortText.nullable().default(null),
});
export type TcFollowup = z.infer<typeof TcFollowup>;

/** Structured payload for contact_attempt events (legacy contactAttempts[]). */
export const ContactAttemptDetail = z.object({
  channel: z.enum(["call", "text", "email"]),
  outcome: z.enum(["reached", "voicemail", "no_answer"]),
});
export type ContactAttemptDetail = z.infer<typeof ContactAttemptDetail>;

/**
 * Structured payload for voice_handoff events — the SNAPSHOT, not a reference.
 *
 * `callSummary` is a copy of the voice module's summary text at handoff time;
 * `callUrl` is a deep link that MAY 404 once the voice side prunes the call
 * row (accepted — the summary above it is what carries the meaning). The call
 * id itself lives on TcCaseEvent.sourceCallId, which is the indexed idempotency
 * key, so it is deliberately not duplicated in here.
 */
export const VoiceHandoffDetail = z.object({
  callUrl: z.string().max(500).nullable(),
  callSummary: LongText.nullable(),
  /** True if the handoff attached to an existing open case, false if it created one. */
  attached: z.boolean(),
});
export type VoiceHandoffDetail = z.infer<typeof VoiceHandoffDetail>;

/**
 * Typed event payloads. A plain union, not a discriminated one: the discriminant
 * is the event's own `type`, and the two member shapes have no overlapping
 * required keys, so parse order is unambiguous. Narrow with the guards below.
 */
/**
 * AT-0: structured payload for notes_updated events — the FULL text the notes
 * box held after the save (not a diff), so any past version reads on its own.
 * "" means the notes were cleared.
 */
export const NotesRevisionDetail = z.object({
  notes: LongText,
});
export type NotesRevisionDetail = z.infer<typeof NotesRevisionDetail>;

export const TcCaseEventDetail = z.union([ContactAttemptDetail, VoiceHandoffDetail, NotesRevisionDetail]);
export type TcCaseEventDetail = z.infer<typeof TcCaseEventDetail>;

export function isContactAttemptDetail(
  detail: TcCaseEventDetail | null | undefined,
): detail is ContactAttemptDetail {
  return detail != null && "channel" in detail;
}

export function isVoiceHandoffDetail(
  detail: TcCaseEventDetail | null | undefined,
): detail is VoiceHandoffDetail {
  return detail != null && "attached" in detail;
}

export function isNotesRevisionDetail(
  detail: TcCaseEventDetail | null | undefined,
): detail is NotesRevisionDetail {
  return detail != null && "notes" in detail;
}

export const TcCaseEvent = z.object({
  eventId: Uuid,
  legacyId: z.string().max(60).nullable(),
  ts: IsoTimestamp,
  type: CaseEventType,
  description: LongText,
  actor: ShortText.nullable(), // staff identity — never patient identity
  detail: TcCaseEventDetail.nullable(), // typed payload; contact_attempt + voice_handoff use it
  /**
   * Originating external call id for voice_handoff events, null on every other
   * type. Carries a UNIQUE (per tenant) guarantee in the schema — it is the
   * idempotency key that makes a repeated "Send to TC" a no-op instead of a
   * duplicate case. Defaulted so pre-existing construction sites stay valid.
   */
  sourceCallId: z.string().max(200).nullable().default(null),
});
export type TcCaseEvent = z.infer<typeof TcCaseEvent>;

export const TcHygieneIntake = z.object({
  /**
   * WHO WAS SIGNED IN. Audit identity, server-stamped from the SSO session —
   * never client-supplied, never edited.
   */
  submittedBy: ShortText.min(1),
  submittedByName: ShortText,
  /**
   * WHO ACTUALLY DID THE HYGIENE VISIT. Clinical attribution, chosen in the
   * intake form (Roles PR B).
   *
   * Separate from submittedBy on purpose. temp@carein.ai is one deliberately
   * shared, rotated account for temp hygienists, so `submittedBy` collapses
   * every temp's work into a single identity — useless for "show me Raegan's
   * handoffs" and worse than useless for a clinical question about a specific
   * visit. This field carries the name the person picked.
   *
   * A NAME SNAPSHOT, not a reference: it is the name as of the visit and does
   * not follow a later roster change, matching how this codebase snapshots
   * patient and provider names elsewhere.
   *
   * Defaulted to '' so every pre-PR-B construction site stays valid; the
   * migration backfills existing rows from submittedByName.
   */
  hygienistName: ShortText.default(""),
  submittedAt: IsoTimestamp,
  operatory: ShortText,
  visitDate: IsoDate.nullable(),
  providerSeen: ShortText,
  chiefConcern: LongText,
  perioStatus: PerioStatus,
  recallType: RecallType,
  radiographs: z.array(Radiograph).max(10),
  intraoralPhotosTaken: z.boolean(),
  areasOfConcern: LongText,
  suspectedTreatment: LongText,
  hygienistRecommendation: LongText,
  insuranceNoted: LongText,
  patientInterestLevel: PatientInterestLevel,
  flagUrgent: z.boolean(),
  /**
   * The hygienist's ortho screening, structured (item 33). NULLABLE and
   * ADDITIVE: every intake before this — and every treatment handoff, which
   * has no screening — is `null`, and renders exactly as it did. Defaulted so
   * every pre-existing construction site (legacy import, voice intake, the
   * treatment handoff) stays valid without naming it.
   *
   * The same object the hygiene slip stores, parsed by the same schema; the
   * text-only `suspectedTreatment` beside it carries the summary line for the
   * surfaces that do not render structure yet.
   */
  orthoScreening: OrthoScreeningSchema.nullable().default(null),
  /**
   * What the hygienist recorded about the patient's EXISTING Open Dental plan
   * at this visit (hygiene Slice 2b): each item's snapshot, both answers, the
   * timeframe and the note. NULLABLE and ADDITIVE, exactly like orthoScreening:
   * every intake before this, and every visit with no plan loaded, is `null`
   * and renders as it always did.
   */
  existingTx: z.array(ExistingTxHandoffItemSchema).max(EXISTING_TX_HANDOFF_MAX).nullable().default(null),
  /**
   * What the front desk takes payment for (checkout v2): the slip's labels, as
   * a checkout snapshot carries them (shared/tc/checkout.ts TcCollectAtCheckout
   * — restated here because that module imports nothing of this one). NULLABLE
   * and ADDITIVE, exactly like existingTx.
   */
  collectAtCheckout: z.array(z.string().min(1).max(200)).max(6).nullable().default(null),
  /**
   * The records the handoff's treatment needs and where each stands (checkout
   * v2) — the list its staged preview showed. Same shape as a checkout
   * snapshot's `records`; NULLABLE and ADDITIVE.
   */
  records: z
    .array(
      z
        .object({ record: z.string().min(1).max(120), status: z.enum(["needed", "on_file", "taken_today"]) })
        .strict(),
    )
    .max(60)
    .nullable()
    .default(null),
});
export type TcHygieneIntake = z.infer<typeof TcHygieneIntake>;

export const TcCase = z.object({
  caseId: Uuid,
  legacyId: z.string().max(60).nullable(),
  officeId: OfficeId,

  // Patient identity (PHI).
  patientName: ShortText.min(1),
  patientAge: z.number().int().min(0).max(130).nullable(),
  phone: ShortText.nullable(),
  email: ShortText.nullable(), // legacy data holds '' and non-emails; not z.email() by design
  odPatientId: z.number().int().positive().nullable(),

  // Classification.
  caseType: ShortText,
  category: CaseCategory,
  status: CaseStatus,
  urgency: Urgency,
  doctorName: ShortText, // display text (legacy free-text doctor)
  /**
   * Identity of the doctor selected at case entry (hygiene handoff or TC case
   * creation) — same identity convention as assignedTc / tc_legacy_user_map.
   * Null on imported legacy cases (legacy only had free-text doctorName).
   */
  diagnosingProvider: ShortText.nullable(),
  assignedTc: ShortText, // legacy slug/name; platform identity via tc_legacy_user_map

  // Value / readiness.
  caseValueCents: Cents,
  readinessScore: z.number().int().min(0).max(100),
  financingStatus: ShortText,
  preferredFinancingProvider: ShortText.nullable(),

  // Discovery / context (PHI).
  decisionMakers: ShortText,
  financialSituation: z.array(ShortText).max(20),
  keyMotivators: z.array(ShortText).max(20),
  contactPreference: ContactPreference.nullable(),
  bestTimeToReach: ShortText,
  notes: LongText,
  referralSource: ReferralSource.nullable(),
  lostReason: LostReason.nullable(),

  // Lifecycle.
  diagnosedDate: IsoDate.nullable(),
  statusChangedAt: IsoTimestamp.nullable(),

  // Nurture scalars (touchpoints are TcFollowup kind='nurture').
  nurtureCadence: NurtureCadence,
  inLongTailMode: z.boolean(),
  nurtureEnrolledAt: IsoTimestamp.nullable(),
  nurturePhaseChangedAt: IsoTimestamp.nullable(),
  nurturePhase1DaysOverride: z.number().int().min(0).max(365).nullable(),
  nurturePhase2DaysOverride: z.number().int().min(0).max(365).nullable(),
  nurtureUnsubscribed: z.boolean(),

  // Children.
  phases: z.array(TcCasePhase).max(20),
  objections: z.array(TcObjection).max(200),
  followups: z.array(TcFollowup).max(500),
  events: z.array(TcCaseEvent).max(2000),
  hygieneIntake: TcHygieneIntake.nullable(),
});
export type TcCase = z.infer<typeof TcCase>;

// ── Pre-auth ────────────────────────────────────────────────────────────────

export const TcPreauthCase = z.object({
  preauthId: Uuid,
  legacyId: z.string().max(60).nullable(),
  officeId: OfficeId,
  caseId: Uuid.nullable(),
  patientName: ShortText.min(1),
  phone: ShortText.nullable(),
  email: ShortText.nullable(),
  odPatientId: z.number().int().positive().nullable(),
  preauthType: PreauthType,
  description: LongText,
  insuranceCarrier: ShortText,
  status: PreauthStatus,
  doctorName: ShortText,
  createdAt: IsoTimestamp,
  submittedDate: IsoDate.nullable(),
  decisionDate: IsoDate.nullable(),
  referenceNumber: ShortText,
  notes: LongText,
});
export type TcPreauthCase = z.infer<typeof TcPreauthCase>;

// ── Email templates + communications ────────────────────────────────────────

export const TcEmailTemplate = z.object({
  templateId: Uuid,
  legacyId: z.string().max(60).nullable(),
  officeId: OfficeId,
  name: ShortText.min(1),
  category: EmailTemplateCategory,
  subject: z.string().min(1).max(160),
  preheader: z.string().max(160),
  blocks: EmailBlocks,
  isSeed: z.boolean(),
});
export type TcEmailTemplate = z.infer<typeof TcEmailTemplate>;

export const TcCommunication = z.object({
  commId: Uuid,
  legacyId: z.string().max(60).nullable(),
  officeId: OfficeId,
  caseId: Uuid.nullable(),
  templateId: Uuid.nullable(),
  templateName: ShortText,
  sender: ShortText.min(1), // legacy user slug; platform identity via tc_legacy_user_map
  senderName: ShortText,
  toEmail: ShortText.min(1), // PHI
  subject: ShortText, // PHI
  status: CommunicationStatus,
  providerMessageId: z.string().max(200).nullable(),
  error: z.string().max(2000).nullable(),
  sentAt: IsoTimestamp,
});
export type TcCommunication = z.infer<typeof TcCommunication>;

// ── Gallery + smile simulations (blob KEYS only — bytes live in Azure Blob) ─

export const TcGalleryCase = z.object({
  galleryId: Uuid,
  legacyId: z.string().max(60).nullable(),
  officeId: OfficeId,
  title: ShortText.min(1), // PHI — legacy titles embed patient names
  category: ShortText,
  description: LongText,
  doctorName: ShortText,
  beforeBlobKey: ShortText.min(1),
  afterBlobKey: ShortText.min(1),
  createdAt: IsoTimestamp,
  // CB-1: the office keeps the patient's consent on file (teeth only, never
  // faces). Only a marked case may be picked into a consult. Defaults keep
  // rows read before the column existed (and the legacy importer) parseable;
  // the mark is set ONLY by PUT /api/tc/gallery/:id/consent, never by a create.
  consentOnFile: z.boolean().default(false),
  consentBy: ShortText.nullable().default(null),
  consentAt: IsoTimestamp.nullable().default(null),
  // CB-1 (PM ruling): a gallery row saved from a smile simulation (linked by
  // tc_smile_simulations.gallery_id) is an AI picture, not a real result. It
  // is derived on read, never stored, and can never be picked into a consult.
  fromSimulation: z.boolean().default(false),
});
export type TcGalleryCase = z.infer<typeof TcGalleryCase>;

export const TcSmileSimulation = z.object({
  simId: Uuid,
  legacyId: z.string().max(60).nullable(),
  officeId: OfficeId,
  caseId: Uuid.nullable(),
  treatmentType: ShortText.min(1), // open vocabulary — Beau adds types without migrations
  prompt: LongText,
  originalBlobKey: ShortText.min(1), // PHI by reference (face photo)
  resultBlobKey: ShortText.min(1),
  savedToGallery: z.boolean(),
  galleryId: Uuid.nullable(),
  createdBy: ShortText,
  createdAt: IsoTimestamp,
});
export type TcSmileSimulation = z.infer<typeof TcSmileSimulation>;

// ── Library config (server-owned, per office) ───────────────────────────────
// One schema per section; tc_library_config.value is validated by the section
// schema on write. financing_settings absorbs the legacy per-browser
// localStorage FinancingSettings — server truth from Slice 3 on.

export const LibraryStage = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(40),
  color: z.string().min(1).max(64),
  slaWarnDays: z.number().int().min(0).max(365),
  slaCriticalDays: z.number().int().min(0).max(365),
  order: z.number().int().min(0),
  system: z.boolean(),
});

export const LibraryTag = z.object({
  key: z.string().min(1).max(60),
  label: z.string().min(1).max(80),
  color: z.string().max(64).nullable(),
  archived: z.boolean(),
});

export const LibraryObjection = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(120),
  script: LongText,
  suggestedFollowUpDays: z.number().int().min(0).max(90),
});

export const LibraryTreatmentCategory = z.object({
  key: z.string().min(1).max(60),
  label: z.string().min(1).max(80),
  defaultFinancingProviderKey: z.string().max(60).nullable(),
});

export const LibraryFinancingProvider = z.object({
  key: z.string().min(1).max(60),
  label: z.string().min(1).max(80),
  logo: z.string().max(8),
  color: z.string().min(1).max(64),
  description: LongText,
  terms: z.array(z.number().int().min(1).max(120)).max(20),
  promoTerms: z.array(z.number().int().min(1).max(120)).max(20),
  minAmountCents: Cents,
  promoApr: z.number().min(0).max(100),
  regularApr: z.number().min(0).max(100),
  enabled: z.boolean(),
});

export const LibraryCrownPricing = z.object({
  economyCents: Cents,
  standardCents: Cents,
  premiumCents: Cents,
  implantCents: Cents,
});

export const LibraryFinancingConfig = z.object({
  serviceFeeEnabled: z.boolean(),
  serviceFeePercent: z.number().min(0).max(15),
  /**
   * Pay-in-full cash discount — server truth for the legacy hardcoded "5%
   * cash discount" (Slice 4 honesty-debt fix). Defaults keep pre-existing
   * stored sections parseable: disabled until an office turns it on.
   */
  cashDiscountEnabled: z.boolean().default(false),
  cashDiscountPercent: z.number().min(0).max(50).default(5),
});
export type LibraryFinancingConfig = z.infer<typeof LibraryFinancingConfig>;

export const LibraryCadenceTier = z.object({
  key: NurtureCadence,
  label: z.string().min(1).max(40),
  intervals: z.array(z.number().int().min(0).max(365)).min(1).max(12),
});

export const LibraryCadenceConfig = z.object({
  tiers: z.array(LibraryCadenceTier).length(3),
  thresholds: z.object({
    standardMinCents: Cents,
    highTouchMinCents: Cents,
  }),
  highUrgencyFirstDay: z.number().int().min(0).max(30),
  spouseFamilyMinFirstDay: z.number().int().min(0).max(30),
});

/** Absorbs the legacy per-browser localStorage FinancingSettings. */
export const LibraryFinancingSettings = z.object({
  enabledProviders: z.record(z.string().max(60), z.boolean()),
  serviceFeeEnabled: z.boolean(),
  serviceFeePercent: z.number().min(0).max(15),
  providerOverrides: z.record(
    z.string().max(60),
    z.object({
      promoEnabled: z.boolean(),
      promoApr: z.number().min(0).max(100),
      regularApr: z.number().min(0).max(100),
    }),
  ),
});

/**
 * Opportunities inbox display window (queue item 45), per office.
 *
 * DISPLAY ONLY. The nightly sync still CAPTURES 730 days of treatment plans
 * (TC_OPPS_LOOKBACK_DAYS); this is how far back the inbox SHOWS them, judged by
 * the newest planned procedure on a row. The band between the window and the
 * capture horizon stays in data as the future reactivation pool.
 *
 * No stored section ⇒ the default. Beau's ruling 2026-10-10: 18 months.
 */
export const OPPORTUNITIES_WINDOW_MIN_MONTHS = 1;
export const OPPORTUNITIES_WINDOW_MAX_MONTHS = 24;
export const OPPORTUNITIES_WINDOW_DEFAULT_MONTHS = 18;
export const LibraryOpportunitiesConfig = z.object({
  opportunitiesWindowMonths: z
    .number()
    .int()
    .min(OPPORTUNITIES_WINDOW_MIN_MONTHS)
    .max(OPPORTUNITIES_WINDOW_MAX_MONTHS)
    .default(OPPORTUNITIES_WINDOW_DEFAULT_MONTHS),
});
export type LibraryOpportunitiesConfig = z.infer<typeof LibraryOpportunitiesConfig>;

/**
 * Nurture campaigns v1 (queue item 47) — the frozen vocabularies and the
 * per-office dial. Declared HERE rather than in nurture.ts so the section
 * schema below does not make contract.ts and nurture.ts import each other;
 * nurture.ts re-exports them alongside the frozen track table.
 *
 * Track keys are frozen (tc_nurture_enrollments.track_key CHECK,
 * 1791100000000_tc_nurture.js). The dial is the ONLY cadence control.
 */
export const NurtureTrackKey = z.enum(["no_show_recovery", "warm_followup", "reactivation", "large_case"]);
export type NurtureTrackKey = z.infer<typeof NurtureTrackKey>;

export const NurtureIntensity = z.enum(["gentle", "standard", "assertive"]);
export type NurtureIntensity = z.infer<typeof NurtureIntensity>;

/** No stored dial for a track ⇒ this one. */
export const NURTURE_DEFAULT_INTENSITY: NurtureIntensity = "standard";

export const NurtureTrackConfig = z.object({ intensity: NurtureIntensity }).strict();

/**
 * `nurture_config`: `{ tracks: { <trackKey>: { intensity } } }`. A track with
 * no entry runs at NURTURE_DEFAULT_INTENSITY. No row is written by the
 * migration; PUT /api/tc/nurture/config is the writer.
 */
export const LibraryNurtureConfig = z
  .object({ tracks: z.partialRecord(NurtureTrackKey, NurtureTrackConfig).default({}) })
  .strict();
export type LibraryNurtureConfig = z.infer<typeof LibraryNurtureConfig>;

export const LibrarySectionSchemas = {
  stages: z.array(LibraryStage).max(50),
  objections: z.array(LibraryObjection).max(100),
  motivators: z.array(LibraryTag).max(100),
  lost_reasons: z.array(LibraryTag).max(100),
  referral_sources: z.array(LibraryTag).max(100),
  treatment_categories: z.array(LibraryTreatmentCategory).max(100),
  financing_providers: z.array(LibraryFinancingProvider).max(50),
  crown_pricing: LibraryCrownPricing,
  financing_config: LibraryFinancingConfig,
  cadence_config: LibraryCadenceConfig,
  financing_settings: LibraryFinancingSettings,
  opportunities_config: LibraryOpportunitiesConfig,
  nurture_config: LibraryNurtureConfig,
} as const;
export type LibrarySection = keyof typeof LibrarySectionSchemas;

// ── Legacy user map ─────────────────────────────────────────────────────────

export const TcLegacyUserMapEntry = z.object({
  legacyUserId: z.string().min(1).max(40),
  platformEmail: z.string().email(),
  displayName: ShortText,
  legacyRole: ShortText,
});
export type TcLegacyUserMapEntry = z.infer<typeof TcLegacyUserMapEntry>;

// ── Consult Builder (CB-1) ──────────────────────────────────────────────────
// ONE saved consult per case (tc_consults, migration 1796800000000). The plan
// is NOT part of it: phases and items are read live from the case, because
// their ids are regenerated on every plan save and every Open Dental pull.
// Free text here (findings, next step, presenter notes) is PHI-capable and is
// never copied into audit_log (resource type `tc_consult` carries ids only).

/**
 * The sections, in PRESENTING order. Equal to the tc_consults_sections_check
 * literal list (pinned by backend/test/tcConsultsMigration.test.js).
 */
export const CONSULT_SECTIONS = [
  "intro",
  "images",
  "found",
  "education",
  "wait",
  "new_smile",
  "patients_like_you",
  "plan",
  "investment",
  "next_step",
] as const;
export const ConsultSectionKey = z.enum(CONSULT_SECTIONS);
export type ConsultSectionKey = z.infer<typeof ConsultSectionKey>;

/** Sections listed in the builder but not built yet: they cannot be switched on. */
export const CONSULT_SECTIONS_COMING_SOON: readonly ConsultSectionKey[] = ["images", "new_smile"];

/**
 * CB-T: where each content-block kind is presented. "Welcome" and "About your
 * treatment" exist for their blocks; "If we wait" (CB-1's coming-soon section)
 * now shows if-we-wait blocks; "Next step" shows the next-steps block above
 * the coordinator's own next-step line.
 */
export const CONSULT_BLOCK_KIND_SECTION: Record<ConsultBlockKind, ConsultSectionKey> = {
  intro: "intro",
  education: "education",
  if_we_wait: "wait",
  next_steps: "next_step",
};

/**
 * Sections whose only content is blocks. A fresh consult starts with them OFF
 * (there is nothing in them until a case type is picked); picking a case type
 * switches on the ones it fills.
 */
export const CONSULT_BLOCK_ONLY_SECTIONS: readonly ConsultSectionKey[] = ["intro", "education", "wait"];

/** What a coordinator sees in the builder's section list. Total over the enum. */
export const CONSULT_SECTION_LABELS: Record<ConsultSectionKey, string> = {
  intro: "Welcome",
  images: "Your images",
  found: "What we found",
  education: "About your treatment",
  wait: "If we wait",
  new_smile: "Your new smile",
  patients_like_you: "Patients like you",
  plan: "Your plan",
  investment: "Your investment",
  next_step: "Next step",
};

/** Whether a section can be switched on in this build. */
export function isConsultSectionBuilt(key: ConsultSectionKey): boolean {
  return !CONSULT_SECTIONS_COMING_SOON.includes(key);
}

/** A fresh consult's switches: every built section on, except the block-only ones (empty until a case type is picked). */
export const CONSULT_DEFAULT_SECTIONS_ON: readonly ConsultSectionKey[] = CONSULT_SECTIONS.filter(
  (k) => isConsultSectionBuilt(k) && !CONSULT_BLOCK_ONLY_SECTIONS.includes(k),
);

export const CONSULT_FINDINGS_MAX = 20;
export const CONSULT_FINDING_TEXT_MAX = 300;
export const CONSULT_GALLERY_PICKS_MAX = 6;
export const CONSULT_FINANCING_MAX = 4;
export const CONSULT_NEXT_STEP_MAX = 500;
export const CONSULT_PRESENTER_NOTES_MAX = 2000;

/**
 * A tooth as stored (shared/hyg/teeth.ts): permanent 1–32, primary 101–120.
 */
export const ConsultTooth = z
  .number()
  .int()
  .refine((t) => (t >= 1 && t <= 32) || (t >= 101 && t <= 120), "Not a tooth number");

export const TcConsultFinding = z
  .object({
    text: z.string().trim().min(1).max(CONSULT_FINDING_TEXT_MAX),
    teeth: z.array(ConsultTooth).max(32),
  })
  .strict();
export type TcConsultFinding = z.infer<typeof TcConsultFinding>;

/**
 * One monthly option the coordinator chose to show. Provider + term only:
 * the amounts are recomputed from the live patient portion every time
 * (TC_SCHEMA decision 4 — a stored monthly goes stale when the plan changes).
 * A provider offers each term once (financingOptionsCents de-duplicates), so
 * (providerKey, termMonths) names one option.
 */
export const TcConsultFinancingChoice = z
  .object({
    providerKey: z.string().min(1).max(60),
    termMonths: z.number().int().min(1).max(120),
  })
  .strict();
export type TcConsultFinancingChoice = z.infer<typeof TcConsultFinancingChoice>;

function noDuplicates<T>(key: (v: T) => string) {
  return (list: readonly T[]) => new Set(list.map(key)).size === list.length;
}

/**
 * The editable document's fields (no cross-field rule). Extended by TcConsult
 * and the save request; zod refuses to extend a refined object, so the one
 * cross-field rule (consultDocumentRule) is applied to each schema instead.
 */
const TcConsultDocumentFields = z
  .object({
    sectionsOn: z
      .array(ConsultSectionKey)
      .max(CONSULT_SECTIONS.length)
      .refine(noDuplicates((k: ConsultSectionKey) => k), "A section is listed twice")
      .refine((list) => list.every(isConsultSectionBuilt), "A coming-soon section cannot be switched on"),
    findings: z.array(TcConsultFinding).max(CONSULT_FINDINGS_MAX),
    galleryPicks: z
      .array(Uuid)
      .max(CONSULT_GALLERY_PICKS_MAX)
      .refine(noDuplicates((id: string) => id), "A gallery case is picked twice"),
    financingChoices: z
      .array(TcConsultFinancingChoice)
      .max(CONSULT_FINANCING_MAX)
      .refine(
        noDuplicates((c: TcConsultFinancingChoice) => `${c.providerKey}|${c.termMonths}`),
        "A financing option is chosen twice",
      ),
    showPayInFull: z.boolean(),
    nextStep: z.string().max(CONSULT_NEXT_STEP_MAX),
    /** PRIVATE to the presenter — never shown to the patient. */
    presenterNotes: z.string().max(CONSULT_PRESENTER_NOTES_MAX),
    /** CB-T: the case type the consult was filled from (null = not picked yet). */
    caseType: ConsultCaseType.nullable(),
    /** CB-T: the coordinator's only typing — shown to the patient. Plain text. */
    personalNote: ConsultPersonalNote,
    /**
     * CB-T: the chosen content blocks, in presenting order. The server checks
     * each is this office's, fits the case type, and is approved and enabled.
     */
    blocks: z
      .array(ConsultBlockKey)
      .max(CONSULT_BLOCKS_MAX)
      .refine(noDuplicates((k: string) => k), "A content block is chosen twice"),
  })
  .strict();

/** CB-T: blocks only once a case type is picked. */
function consultDocumentRule(d: { caseType: string | null; blocks: readonly string[] }): boolean {
  return d.caseType !== null || d.blocks.length === 0;
}
const CONSULT_DOCUMENT_RULE_ISSUE = { message: "Pick a case type before choosing content blocks", path: ["blocks"] };

/** The editable document — exactly what a save replaces. */
export const TcConsultDocument = TcConsultDocumentFields.refine(consultDocumentRule, CONSULT_DOCUMENT_RULE_ISSUE);
export type TcConsultDocument = z.infer<typeof TcConsultDocument>;

/**
 * A case's consult as the server returns it. `version` 0 means nothing has
 * been saved yet: the document is the default and the four *By/*At are null.
 */
export const TcConsult = TcConsultDocumentFields.extend({
  caseId: Uuid,
  officeId: OfficeId,
  version: z.number().int().min(0),
  createdAt: IsoTimestamp.nullable(),
  createdBy: ShortText.nullable(),
  updatedAt: IsoTimestamp.nullable(),
  updatedBy: ShortText.nullable(),
  /**
   * CB-T: chosen blocks the READ left out because they can no longer be used
   * (no longer approved, disabled, removed, or not fitting the case type). The
   * builder says so; the next save stores the narrowed list. Never stored.
   */
  droppedBlocks: z.array(ConsultBlockKey).max(CONSULT_BLOCKS_MAX).default([]),
})
  .strict()
  .refine(consultDocumentRule, CONSULT_DOCUMENT_RULE_ISSUE);
export type TcConsult = z.infer<typeof TcConsult>;

/**
 * PUT body: the WHOLE document plus the version it was built on (0 = the
 * first save). A stale version is refused 409 CONSULT_VERSION_CONFLICT.
 */
export const TcConsultSaveRequest = TcConsultDocumentFields.extend({
  baseVersion: z.number().int().min(0),
})
  .strict()
  .refine(consultDocumentRule, CONSULT_DOCUMENT_RULE_ISSUE);
export type TcConsultSaveRequest = z.infer<typeof TcConsultSaveRequest>;

/** The document a case starts with before its first save. */
export function defaultConsultDocument(): TcConsultDocument {
  return {
    sectionsOn: [...CONSULT_DEFAULT_SECTIONS_ON],
    findings: [],
    galleryPicks: [],
    financingChoices: [],
    showPayInFull: true,
    nextStep: "",
    presenterNotes: "",
    caseType: null,
    personalNote: "",
    blocks: [],
  };
}

/**
 * Refusal codes the consult and consent routes send (each with HTTP status).
 * The client switches on these; adding one is a contract change.
 */
export const TC_CONSULT_ERROR_CODES = [
  "CONSULT_VERSION_CONFLICT", // 409 — someone saved since this document was loaded
  "GALLERY_PICK_UNKNOWN", // 400 — not a gallery case of THIS office
  "GALLERY_PICK_SIMULATED", // 400 — an AI smile simulation, not a real result
  "GALLERY_PICK_NOT_CONSENTED", // 400 — the case has no consent on file
  // CB-T — a consult save's content blocks:
  "CONSULT_BLOCK_UNKNOWN", // 400 (404 on a content-library route) — not a block of THIS office
  "CONSULT_BLOCK_NOT_APPROVED", // 400 — its current wording is not approved (or the approval is outdated)
  "CONSULT_BLOCK_DISABLED", // 400 — the office disabled it
  "CONSULT_BLOCK_WRONG_CASE_TYPE", // 400 — it does not fit the consult's case type
  "CONSULT_BLOCK_KIND_LIMIT", // 400 — too many blocks of one kind (one intro, one education, four if-we-wait, one next steps)
  // CB-T — the content library routes:
  "CONSULT_CONTENT_VERSION_CONFLICT", // 409 — the block changed since it was loaded
  "CONSULT_BLOCK_KIND_MISMATCH", // 400 — new wording of a different kind than the block
  "CONSULT_BLOCK_NOT_SHIPPED", // 400 — "Use CareIN's wording" on the office's own block
  "CONSULT_BLOCK_NOT_CUSTOM", // 400 — case types sent for one of CareIN's blocks
  "CONSULT_CUSTOM_BLOCK_CAP", // 409 — the office already has CONSULT_CUSTOM_BLOCKS_MAX blocks of its own
  "CONSULT_BLOCK_NEEDS_ATTENTION", // 400 — "Approve as written" on office wording that fails today's rules: fix it first
] as const;
export type TcConsultErrorCode = (typeof TC_CONSULT_ERROR_CODES)[number];

/** The same codes by name, so the server never spells one by hand. */
export const TC_CONSULT_ERROR: { readonly [K in TcConsultErrorCode]: K } = {
  CONSULT_VERSION_CONFLICT: "CONSULT_VERSION_CONFLICT",
  GALLERY_PICK_UNKNOWN: "GALLERY_PICK_UNKNOWN",
  GALLERY_PICK_SIMULATED: "GALLERY_PICK_SIMULATED",
  GALLERY_PICK_NOT_CONSENTED: "GALLERY_PICK_NOT_CONSENTED",
  CONSULT_BLOCK_UNKNOWN: "CONSULT_BLOCK_UNKNOWN",
  CONSULT_BLOCK_NOT_APPROVED: "CONSULT_BLOCK_NOT_APPROVED",
  CONSULT_BLOCK_DISABLED: "CONSULT_BLOCK_DISABLED",
  CONSULT_BLOCK_WRONG_CASE_TYPE: "CONSULT_BLOCK_WRONG_CASE_TYPE",
  CONSULT_BLOCK_KIND_LIMIT: "CONSULT_BLOCK_KIND_LIMIT",
  CONSULT_CONTENT_VERSION_CONFLICT: "CONSULT_CONTENT_VERSION_CONFLICT",
  CONSULT_BLOCK_KIND_MISMATCH: "CONSULT_BLOCK_KIND_MISMATCH",
  CONSULT_BLOCK_NOT_SHIPPED: "CONSULT_BLOCK_NOT_SHIPPED",
  CONSULT_BLOCK_NOT_CUSTOM: "CONSULT_BLOCK_NOT_CUSTOM",
  CONSULT_CUSTOM_BLOCK_CAP: "CONSULT_CUSTOM_BLOCK_CAP",
  CONSULT_BLOCK_NEEDS_ATTENTION: "CONSULT_BLOCK_NEEDS_ATTENTION",
};
