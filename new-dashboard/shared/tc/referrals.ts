/**
 * Referrals (queue items 52–55): the shared vocabulary and request/response
 * shapes, used by the backend (via the bundled contract) and the dashboard.
 *
 * R1 (this file's first slice) ships the directory, the settings and the
 * referral record's vocabulary. Nothing sends; nothing reads or writes Open
 * Dental.
 */
import { z } from "zod";
import { OfficeKeySchema } from "../officeKey";

/**
 * Where a referral stands. The DB CHECK (1791800000000_tc_referrals.js) carries
 * exactly these nine, inline; a migration test pins them equal.
 *
 *   draft            being written
 *   pending_signoff  waiting on the doctor's sign-off (R2)
 *   approved         signed off; ready to send (sending is a later update)
 *   sent             sent to the specialist (later update)
 *   acknowledged     the specialist's office confirmed receipt
 *   patient_seen     the specialist saw the patient
 *   closed           finished
 *   declined         the doctor declined it, with a reason
 *   cancelled        withdrawn
 */
export const TcReferralStatus = z.enum([
  "draft",
  "pending_signoff",
  "approved",
  "sent",
  "acknowledged",
  "patient_seen",
  "closed",
  "declined",
  "cancelled",
]);
export type TcReferralStatus = z.infer<typeof TcReferralStatus>;

export const TC_REFERRAL_STATUS_LABELS: Record<TcReferralStatus, string> = {
  draft: "Draft",
  pending_signoff: "Pending Dr. sign-off",
  approved: "Approved",
  sent: "Sent",
  acknowledged: "Acknowledged",
  patient_seen: "Patient seen",
  closed: "Closed",
  declined: "Declined",
  cancelled: "Cancelled",
};

/** How soon the patient should be seen. The DB CHECK carries the same three. */
export const TcReferralUrgency = z.enum(["routine", "soon", "urgent"]);
export type TcReferralUrgency = z.infer<typeof TcReferralUrgency>;

export const TC_REFERRAL_URGENCY_LABELS: Record<TcReferralUrgency, string> = {
  routine: "Routine",
  soon: "Soon",
  urgent: "Urgent",
};

/** Attachment types R4 accepts (images + PDF). The DB CHECK carries the same five. */
export const TC_REFERRAL_ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
] as const;
export const TC_REFERRAL_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const TC_REFERRAL_ATTACHMENT_MAX_FILES = 5;

// ── SP-1b: findings the specialist sends back through the secure page ───────

/**
 * Where an attachment came from, in CHECK order (1796300000000):
 *   staff            every R4 upload (and every row before SP-1b)
 *   specialist_page  findings a verified specialist sent from the secure page
 * The two never count toward each other's cap.
 */
export const TC_REFERRAL_ATTACHMENT_SOURCES = ["staff", "specialist_page"] as const;
export const TcReferralAttachmentSource = z.enum(TC_REFERRAL_ATTACHMENT_SOURCES);
export type TcReferralAttachmentSource = z.infer<typeof TcReferralAttachmentSource>;
/** A specialist's files: PDF, PNG or JPEG only, by the BYTES. The DB CHECK carries the same three. */
export const TC_REFERRAL_FINDINGS_FILE_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;
/** 10 MB a file, as R4. */
export const TC_REFERRAL_FINDINGS_MAX_BYTES = TC_REFERRAL_ATTACHMENT_MAX_BYTES;
/** At most 5 specialist files per referral IN TOTAL, across every submission. */
export const TC_REFERRAL_FINDINGS_MAX_FILES = 5;
/** The specialist's note, in characters. */
export const TC_REFERRAL_FINDINGS_NOTE_MAX = 2000;
/** The statuses in which the page takes findings. Closed / cancelled never. */
export const TC_REFERRAL_FINDINGS_STATUSES = ["sent", "acknowledged", "patient_seen"] as const;
/** The staff-side group's heading and tag. */
export const REFERRAL_SPECIALIST_FILES_HEADING = "From the specialist's office";
export const REFERRAL_EXTERNAL_FILE_TAG = "External file";

// ── RF-1: a specialist's own referral form, on the directory ────────────────

/**
 * The types a specialist's BLANK referral form (or card) may be: PDF, PNG or
 * JPEG — decided by the bytes, never the filename. Narrower than R4's
 * attachments on purpose (no WebP / GIF). The DB CHECK on
 * tc_referral_directory_forms.content_type (1795700000000) carries exactly
 * these three, inline; that migration's test pins them equal.
 */
export const TC_REFERRAL_DIRECTORY_FORM_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;
export const TcReferralDirectoryFormType = z.enum(TC_REFERRAL_DIRECTORY_FORM_TYPES);
export type TcReferralDirectoryFormType = z.infer<typeof TcReferralDirectoryFormType>;
/** R4's cap, ≤ 10 MB (exactly 10 MB is allowed); the DB CHECK carries the same number. */
export const TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES = TC_REFERRAL_ATTACHMENT_MAX_BYTES;

/**
 * The CURRENT version of a specialist's form, as the API describes it. Every
 * upload is a new version; a replaced one is kept (never deleted), only no
 * longer current. The blob key never leaves the server.
 */
export const TcReferralDirectoryForm = z.object({
  formId: z.string().uuid(),
  version: z.number().int().positive(),
  fileName: z.string(),
  contentType: TcReferralDirectoryFormType,
  sizeBytes: z.number().int().positive(),
  uploadedBy: z.string(),
  uploadedAt: z.string(),
});
export type TcReferralDirectoryForm = z.infer<typeof TcReferralDirectoryForm>;

/** POST /api/tc/referrals/directory/:id/form — what was stored. */
export const TcReferralDirectoryFormResponse = z.object({
  success: z.literal(true),
  form: TcReferralDirectoryForm,
});
export type TcReferralDirectoryFormResponse = z.infer<typeof TcReferralDirectoryFormResponse>;

// ── RF-2: what a specialist asks for, and the referral's checklist ─────────

/**
 * The fixed list of things a specialist may ask to receive with a referral.
 * Ticked per specialist on the directory (requested_items) and confirmed per
 * referral (requested_items_confirmed). Both DB CHECKs (1796100000000) carry
 * exactly these ten keys inline; that migration's test pins them equal.
 *
 * NEVER SENT: the checklist is a reminder for whoever drafts the referral. It
 * is not in any email, letter, secure referral page or audit detail.
 */
export const TC_REFERRAL_REQUESTED_ITEMS = [
  "pa_xrays",
  "bitewings",
  "panoramic",
  "full_mouth_xrays",
  "cbct",
  "perio_chart",
  "photos",
  "medical_history",
  "medication_list",
  "treatment_plan",
] as const;
export const TcReferralRequestedItem = z.enum(TC_REFERRAL_REQUESTED_ITEMS);
export type TcReferralRequestedItem = z.infer<typeof TcReferralRequestedItem>;

export const TC_REFERRAL_REQUESTED_ITEM_LABELS: Record<TcReferralRequestedItem, string> = {
  pa_xrays: "PA X-rays",
  bitewings: "Bitewings",
  panoramic: "Panoramic X-ray",
  full_mouth_xrays: "Full-mouth X-rays",
  cbct: "3D scan (CBCT)",
  perio_chart: "Perio charting",
  photos: "Photos",
  medical_history: "Medical history",
  medication_list: "Medication list",
  treatment_plan: "Treatment plan",
};

/**
 * The muted line under both checklists. Static text: it says what the emailed
 * letter already carries from Open Dental, so nobody ticks for those.
 */
export const REFERRAL_REQUESTED_ITEMS_AUTO_LINE =
  "Added to every emailed letter automatically from Open Dental: patient phone and email, date of birth, insurance on file.";

/**
 * A list of requested-item keys: each one of the ten, NO DUPLICATES. A
 * duplicate is refused (400), never silently collapsed — a client sending one
 * has a bug worth hearing about.
 */
export const TcReferralRequestedItems = z
  .array(TcReferralRequestedItem)
  .max(TC_REFERRAL_REQUESTED_ITEMS.length)
  .refine((v) => new Set(v).size === v.length, "Each item may be listed only once");

/** `keys` in the fixed order of TC_REFERRAL_REQUESTED_ITEMS. Pure. */
export function orderRequestedItems(keys: readonly TcReferralRequestedItem[]): TcReferralRequestedItem[] {
  const set = new Set(keys);
  return TC_REFERRAL_REQUESTED_ITEMS.filter((k) => set.has(k));
}

/** Only the confirmed keys the specialist still asks for, in the fixed order. Pure. */
export function keepAskedFor(
  confirmed: readonly TcReferralRequestedItem[],
  asked: readonly TcReferralRequestedItem[],
): TcReferralRequestedItem[] {
  const askedSet = new Set(asked);
  return orderRequestedItems(confirmed.filter((k) => askedSet.has(k)));
}

/** What the specialist asks for that is not ticked, in the fixed order. Pure. */
export function uncheckedAskedFor(
  asked: readonly TcReferralRequestedItem[],
  confirmed: readonly TcReferralRequestedItem[],
): TcReferralRequestedItem[] {
  const ticked = new Set(confirmed);
  return orderRequestedItems(asked.filter((k) => !ticked.has(k)));
}

/** The submit confirm's words: "Not ticked: PA X-rays, Photos. Send anyway?" Pure. */
export function uncheckedConfirmText(unchecked: readonly TcReferralRequestedItem[]): string {
  return `Not ticked: ${unchecked.map((k) => TC_REFERRAL_REQUESTED_ITEM_LABELS[k]).join(", ")}. Send anyway?`;
}

// ── The directory ───────────────────────────────────────────────────────────

/**
 * An email, or empty. The same rule as the DB CHECK
 * (`^[^@\s]+@[^@\s]+\.[^@\s]+$`): something@something.something, no spaces.
 * Deliberately loose — the front desk is typing a specialist's office address,
 * and the point is to catch a typo, not to be RFC 5322.
 */
export const DIRECTORY_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const Field = (max: number) => z.string().trim().max(max);

/** POST / PUT /api/tc/referrals/directory[/:id] — what the form sends. */
export const TcReferralDirectoryInput = z
  .object({
    practiceName: z.string().trim().min(1, "Practice name is required").max(200),
    specialistName: Field(200).default(""),
    specialty: Field(120).default(""),
    contactPerson: Field(200).default(""),
    email: Field(200)
      .default("")
      .refine((v) => v === "" || DIRECTORY_EMAIL_RE.test(v), "That email address does not look right"),
    phone: Field(40).default(""),
    fax: Field(40).default(""),
    notes: Field(2000).default(""),
    preferredFormatNotes: Field(2000).default(""),
    active: z.boolean().default(true),
    /** RF-2: what this specialist asks for with a referral. */
    requestedItems: TcReferralRequestedItems.default([]),
  })
  .strict();
export type TcReferralDirectoryInput = z.infer<typeof TcReferralDirectoryInput>;

/** One directory entry, as the API returns it. */
export const TcReferralDirectoryEntry = z.object({
  entryId: z.string().uuid(),
  officeId: OfficeKeySchema,
  practiceName: z.string(),
  specialistName: z.string(),
  specialty: z.string(),
  contactPerson: z.string(),
  email: z.string(),
  phone: z.string(),
  fax: z.string(),
  notes: z.string(),
  preferredFormatNotes: z.string(),
  active: z.boolean(),
  /** RF-2: what they ask for, in the fixed order. Defaults to [] for an older server. */
  requestedItems: z.array(TcReferralRequestedItem).default([]),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedBy: z.string(),
  updatedAt: z.string(),
  /**
   * RF-1: the specialist's own blank referral form, current version. Present
   * only when one is on file (absent = none) — on the TC and hygiene directory
   * reads; the sign-off directory does not carry it.
   */
  form: TcReferralDirectoryForm.optional(),
});
export type TcReferralDirectoryEntry = z.infer<typeof TcReferralDirectoryEntry>;

// ── Settings ────────────────────────────────────────────────────────────────

/**
 * The two per-office referral policies. Absent row = the defaults (sign-off
 * required, no auto-send). `source` says which layer answered: `env` when a
 * safety override pins the safe value, `office` when the office chose, and
 * `default` otherwise.
 */
export const TcReferralPolicy = z.object({
  value: z.boolean(),
  source: z.enum(["env", "office", "default"]),
});
export type TcReferralPolicy = z.infer<typeof TcReferralPolicy>;

/**
 * HOW an office signs referrals off (referral-verbal-signoff). Equal to the
 * CHECK on tc_referral_settings.signoff_mode (1795100000000); its test pins it.
 *
 *   doctor  a tc.referral_signoff holder (doctor, admin) signs it in the app.
 *           The strictest, and the default for a new office.
 *   verbal  the same — OR any tc.full user records a NAMED doctor's verbal OK
 *           (approve / decline / send back) from the hub. The history and the
 *           audit row carry both people: the recorder and the doctor.
 *   off     submitting approves it; nobody signs.
 *
 * signoffRequired is derived: true for doctor and verbal, false for off.
 */
export const TC_REFERRAL_SIGNOFF_MODES = ["doctor", "verbal", "off"] as const;
export const TcReferralSignoffMode = z.enum(TC_REFERRAL_SIGNOFF_MODES);
export type TcReferralSignoffMode = z.infer<typeof TcReferralSignoffMode>;

/** Does this mode put a referral in front of a doctor before it is approved? */
export function signoffModeRequiresSignoff(mode: TcReferralSignoffMode): boolean {
  return mode !== "off";
}

/** The mode in force, and which layer answered (as TcReferralPolicy). */
export const TcReferralSignoffModePolicy = z.object({
  value: TcReferralSignoffMode,
  source: z.enum(["env", "office", "default"]),
});
export type TcReferralSignoffModePolicy = z.infer<typeof TcReferralSignoffModePolicy>;

/** GET /api/tc/referrals/settings */
export const TcReferralSettingsResponse = z.object({
  success: z.literal(true),
  office: OfficeKeySchema,
  signoffRequired: TcReferralPolicy,
  /** The mode signoffRequired is derived from. Optional only for an older server. */
  signoffMode: TcReferralSignoffModePolicy.optional(),
  autosendOnApproval: TcReferralPolicy,
  /** Admin-only for now: may this user change the two policies? */
  canEdit: z.boolean(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type TcReferralSettingsResponse = z.infer<typeof TcReferralSettingsResponse>;

/** PUT /api/tc/referrals/settings — either or both. */
export const TcReferralSettingsRequest = z
  .object({
    /** Legacy: true = 'doctor', false = 'off'. Never together with signoffMode. */
    signoffRequired: z.boolean().optional(),
    signoffMode: TcReferralSignoffMode.optional(),
    autosendOnApproval: z.boolean().optional(),
  })
  .strict()
  .refine(
    (v) => v.signoffRequired !== undefined || v.signoffMode !== undefined || v.autosendOnApproval !== undefined,
    "Nothing to change",
  )
  .refine((v) => v.signoffRequired === undefined || v.signoffMode === undefined, "Send signoffMode or signoffRequired, not both");
export type TcReferralSettingsRequest = z.infer<typeof TcReferralSettingsRequest>;

/**
 * R5: why referral email cannot go out from this office right now, or null
 * when it can. `switched_off` is the transport's own kill switch
 * (tc_email_enabled); the rest name a missing setting.
 */
export const TcReferralEmailUnavailable = z.enum([
  "switched_off",
  "not_configured",
  "office_not_configured",
]);
export type TcReferralEmailUnavailable = z.infer<typeof TcReferralEmailUnavailable>;

/**
 * R5c: which office detail is missing behind `office_not_configured`. The
 * sending address is the platform's to set up; the reply-to is the office's
 * own (Settings → Email identity) — different people fix them.
 */
export const TcReferralEmailMissing = z.enum(["sending_address", "reply_to"]);
export type TcReferralEmailMissing = z.infer<typeof TcReferralEmailMissing>;

/** GET /api/tc/referrals/status — is the feature on here? Never refused. */
export const TcReferralsStatus = z.object({
  success: z.literal(true),
  office: OfficeKeySchema,
  enabled: z.boolean(),
  /**
   * R5: referral email. `enabled` is the per-office dark-launch switch
   * (tc_referral_email_enabled) — off means no send UI at all. `unavailable`
   * says why an enabled office still cannot send. Absent from an older server
   * = off. `missing` (R5c) rides only with `office_not_configured` and names
   * which detail; absent = the generic sentence.
   */
  emailSend: z
    .object({
      enabled: z.boolean(),
      unavailable: TcReferralEmailUnavailable.nullable(),
      missing: z.array(TcReferralEmailMissing).optional(),
    })
    .optional(),
});
export type TcReferralsStatus = z.infer<typeof TcReferralsStatus>;

// ── R2 (item 53): the referral record, its lifecycle, and the sign-off queue ─

/**
 * The four kinds item 53's CHECK (1791900000000) was written with. Kept as its
 * own list because that migration is history and its test pins THIS list;
 * the live vocabulary is TcReferralSourceKind below.
 */
export const TC_REFERRAL_SOURCE_KINDS_R2 = ["case", "checkout", "hyg_visit", "call"] as const;

/**
 * Where a referral was started. R6.2 adds `manual`: started by hand (from the
 * Referrals hub) for a patient looked up in this office's Open Dental, with no
 * case, checkout, visit or call behind it; source_ref is ''. The DB CHECK
 * (1792300000000) carries exactly these five; that migration's test pins it.
 */
export const TcReferralSourceKind = z.enum([...TC_REFERRAL_SOURCE_KINDS_R2, "manual"]);
export type TcReferralSourceKind = z.infer<typeof TcReferralSourceKind>;

/** Universal tooth numbers, or "mouth" — the checkout procedure's shape. */
export const TcReferralTeeth = z.union([
  z.array(z.number().int().min(1).max(32)).max(32),
  z.literal("mouth"),
]);
export type TcReferralTeeth = z.infer<typeof TcReferralTeeth>;

/**
 * The editable part of a referral — what the form sends on create and edit.
 * The PATIENT is never here: the server derives office + PatNum + name from
 * the source (a case or a checkout), never from a request.
 */
export const TcReferralInput = z
  .object({
    directoryEntryId: z.string().uuid().nullable().default(null),
    referringProvider: z.string().trim().max(200).default(""),
    specialty: z.string().trim().max(120).default(""),
    reason: z.string().trim().min(1, "Say why you are referring").max(2000),
    teeth: TcReferralTeeth.default([]),
    urgency: TcReferralUrgency.default("routine"),
    narrative: z.string().trim().max(8000).default(""),
    /**
     * RF-2: which of the chosen specialist's asked-for items are confirmed.
     * The server keeps this only when every key is in that specialist's list
     * at save time (any other key, or any key with no specialist chosen, is a
     * 400). Never sent anywhere.
     */
    requestedItemsConfirmed: TcReferralRequestedItems.optional(),
  })
  .strict();
export type TcReferralInput = z.infer<typeof TcReferralInput>;

/**
 * POST /api/tc/referrals — start one FROM a case or a checkout, or (R6.2) by
 * hand for a patient picked from this office's Open Dental search. For the
 * last, the PatNum is only WHICH patient: the server re-reads it from this
 * office's Open Dental and takes the name from there. Strict: an office, a
 * name or any other extra field is a 400.
 */
export const TcReferralCreateRequest = z
  .object({
    source: z.union([
      z.object({ caseId: z.string().uuid() }).strict(),
      z.object({ handoffId: z.string().uuid() }).strict(),
      z.object({ patNum: z.number().int().positive() }).strict(),
    ]),
    referral: TcReferralInput,
  })
  .strict();
export type TcReferralCreateRequest = z.infer<typeof TcReferralCreateRequest>;

/** POST /api/tc/referrals/signoff/:id/decline — a reason is required. */
export const TcReferralDeclineRequest = z
  .object({ reason: z.string().trim().min(1, "Say why").max(500) })
  .strict();
export type TcReferralDeclineRequest = z.infer<typeof TcReferralDeclineRequest>;

/**
 * What an event row records (R6, item 56). The DB CHECK on
 * tc_referral_events.verb (1792000000000) carries exactly these; a migration
 * test pins them equal. NULL on rows written before R6.
 *
 *   create        the referral was started (from_status NULL)
 *   edit          staff changed fields; the status did not move (from = to)
 *   doctor_edit   the doctor changed fields at sign-off (from = to)
 *   …and every TcReferralVerb below, for a status move.
 */
export const TC_REFERRAL_EVENT_VERBS = [
  "create",
  "edit",
  "doctor_edit",
  "submit",
  "withdraw",
  "cancel",
  "approve",
  "decline",
  "reopen",
  "return",
  "mark_sent",
  "mark_acknowledged",
  "mark_patient_seen",
  "close",
] as const;
/**
 * R5 (referral email send): the event verbs sending adds. The CHECK on
 * tc_referral_events.verb (1792100000000) carries TC_REFERRAL_EVENT_VERBS
 * followed by exactly these; that migration's test pins the equality.
 *
 *   send           the app emailed it and ACS accepted it: approved → sent
 *   send_failed    an email was attempted and did not go out; nothing moved
 *                  (from = to = approved). The hub offers a retry.
 *   send_conflict  ACS ACCEPTED the email but the referral could not be marked
 *                  sent (it moved meanwhile, or the audit write failed). The
 *                  email is out; this row says so instead of hiding it.
 *
 * Kept as their own list (not appended above) because R6's migration test
 * pins ITS CHECK to TC_REFERRAL_EVENT_VERBS, and that migration is history.
 */
export const TC_REFERRAL_SEND_EVENT_VERBS = ["send", "send_failed", "send_conflict"] as const;

/**
 * The verbs R5's CHECK (1792100000000) was written with: R6's, then the three
 * send verbs. Frozen, because that migration is history and its test pins
 * THIS list; the live vocabulary is TC_REFERRAL_ALL_EVENT_VERBS below.
 */
export const TC_REFERRAL_R5_EVENT_VERBS = [...TC_REFERRAL_EVENT_VERBS, ...TC_REFERRAL_SEND_EVENT_VERBS] as const;

/**
 * R5b (closing the loop): the event verbs the links and the patient email
 * add. None of them moves a status (from = to). The CHECK on
 * tc_referral_events.verb (1792500000000) carries TC_REFERRAL_R5_EVENT_VERBS
 * followed by exactly these; that migration's test pins the equality.
 *
 *   patient_scheduled      the specialist's office, or the patient, said the
 *                          patient is scheduled (from the link in their email),
 *                          with the date when they gave one
 *   patient_email_sent     the patient's notification email went out (ACS
 *                          accepted it); carries the ACS id, the address and
 *                          its unsubscribe link's hash, like `send`
 *   patient_email_skipped  no patient email was attempted, and why — no email
 *                          on file, unsubscribed, Open Dental unreadable
 *   patient_email_failed   it was attempted and did not go out
 *
 * "We received this referral" from the specialist's link is NOT here: it is
 * the existing `mark_acknowledged` move (sent → acknowledged), attributed to
 * the link instead of a person.
 */
export const TC_REFERRAL_LINK_EVENT_VERBS = [
  "patient_scheduled",
  "patient_email_sent",
  "patient_email_skipped",
  "patient_email_failed",
] as const;

/**
 * R5b: who a click on a link is attributed to — never a person. The actor on
 * the history row (and audit row) a link writes.
 */
export const REFERRAL_LINK_ACTORS = {
  specialist: "system:specialist-link",
  patient: "system:patient-link",
} as const;

/**
 * The verbs R5b's CHECK (1792500000000) was written with: R5's, then the four
 * link verbs. Frozen, because that migration is history and its test pins THIS
 * list; the live vocabulary is TC_REFERRAL_ALL_EVENT_VERBS below.
 */
export const TC_REFERRAL_R5B_EVENT_VERBS = [...TC_REFERRAL_R5_EVENT_VERBS, ...TC_REFERRAL_LINK_EVENT_VERBS] as const;

/**
 * R6.9 (correspondence log): staff recording a contact with the specialist's
 * office or the patient — a call, an email, a fax — that happened OUTSIDE the
 * app. It never moves the status (from = to); it sends and triggers nothing.
 * The CHECK on tc_referral_events.verb (1793100000000) carries
 * TC_REFERRAL_R5B_EVENT_VERBS followed by exactly this one; that migration's
 * test pins the equality.
 */
export const TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS = ["correspondence"] as const;

/**
 * The verbs R6.9's CHECK (1793100000000) was written with: R5b's, then
 * `correspondence`. Frozen, because that migration is history and its test
 * pins THIS list; the live vocabulary is TC_REFERRAL_ALL_EVENT_VERBS below.
 */
export const TC_REFERRAL_R69_EVENT_VERBS = [...TC_REFERRAL_R5B_EVENT_VERBS, ...TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS] as const;

/**
 * R6.10 (chart notes): a milestone's note was written to the patient's Open
 * Dental chart as a commlog, by a person who saw the exact text. It never
 * moves the status (from = to). The row carries the milestone, the CommlogNum
 * Open Dental minted and the commlog type it was written with; its note is the
 * exact text written. The CHECK on tc_referral_events.verb (1793200000000)
 * carries TC_REFERRAL_R69_EVENT_VERBS followed by exactly this one; that
 * migration's test pins the equality.
 */
export const TC_REFERRAL_CHART_NOTE_EVENT_VERBS = ["chart_note_written"] as const;

/**
 * The verbs R6.10's CHECK (1793200000000) was written with: R6.9's, then
 * `chart_note_written`. Frozen, because that migration is history and its test
 * pins THIS list; the live vocabulary is TC_REFERRAL_ALL_EVENT_VERBS below.
 */
export const TC_REFERRAL_R610_EVENT_VERBS = [...TC_REFERRAL_R69_EVENT_VERBS, ...TC_REFERRAL_CHART_NOTE_EVENT_VERBS] as const;

/**
 * SP-1a (secure referral page): the specialist opened the referral on the
 * secure page, after the emailed code. ONE row per send — the first verified
 * view of that send's page; later views are audit-only. It never moves the
 * status (from = to) and is NOT a reply (REFERRAL_QUIET_IGNORED_VERBS). The
 * CHECK on tc_referral_events.verb (1795800000000) carries
 * TC_REFERRAL_R610_EVENT_VERBS followed by exactly this one; that migration's
 * test pins the equality.
 */
export const TC_REFERRAL_PAGE_EVENT_VERBS = ["page_viewed"] as const;

/** Every event verb, in CHECK order: what tc_referral_events.verb may hold today. */
export const TC_REFERRAL_ALL_EVENT_VERBS = [...TC_REFERRAL_R610_EVENT_VERBS, ...TC_REFERRAL_PAGE_EVENT_VERBS] as const;

/** SP-1a: who a secure-page action is attributed to on the history row — never a person. */
export const REFERRAL_PAGE_ACTOR = "system:specialist-page";

export const TcReferralEventVerb = z.enum(TC_REFERRAL_ALL_EVENT_VERBS);
export type TcReferralEventVerb = z.infer<typeof TcReferralEventVerb>;

// ── R6.9: the correspondence log's vocabulary ───────────────────────────────

/**
 * Which way the contact went, with whom, and how. Each list is the CHECK on
 * its tc_referral_events column (1793100000000), inline; that migration's test
 * pins them equal.
 */
export const TC_REFERRAL_CORRESPONDENCE_DIRECTIONS = ["to", "from"] as const;
export const TC_REFERRAL_CORRESPONDENCE_PARTIES = ["specialist", "patient"] as const;
/**
 * The channels STAFF may log (the R6.9 four). Frozen: it is also exactly
 * 1793100000000's CHECK, and that migration's test pins it. Staff can never
 * log 'secure_page' — only the secure page itself writes it.
 */
export const TC_REFERRAL_CORRESPONDENCE_CHANNELS = ["phone", "email", "fax", "other"] as const;
/**
 * SP-1b: findings a specialist sent through the secure referral page. Written
 * ONLY by the page (actor system:specialist-page, direction 'from', party
 * 'specialist'); the CHECK of 1796300000000 says so too.
 */
export const TC_REFERRAL_SECURE_PAGE_CHANNEL = "secure_page" as const;
/**
 * Every channel a stored correspondence row may carry, in CHECK order:
 * exactly 1796300000000's correspondence_channel CHECK (that migration's
 * test pins them equal).
 */
export const TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS = [
  ...TC_REFERRAL_CORRESPONDENCE_CHANNELS,
  TC_REFERRAL_SECURE_PAGE_CHANNEL,
] as const;
export const TcReferralCorrespondenceDirection = z.enum(TC_REFERRAL_CORRESPONDENCE_DIRECTIONS);
export type TcReferralCorrespondenceDirection = z.infer<typeof TcReferralCorrespondenceDirection>;
export const TcReferralCorrespondenceParty = z.enum(TC_REFERRAL_CORRESPONDENCE_PARTIES);
export type TcReferralCorrespondenceParty = z.infer<typeof TcReferralCorrespondenceParty>;
/** Any stored channel (what a read may carry), 'secure_page' included. */
export const TcReferralCorrespondenceChannel = z.enum(TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS);
export type TcReferralCorrespondenceChannel = z.infer<typeof TcReferralCorrespondenceChannel>;
/** What staff may pick when they log a contact: never 'secure_page'. */
export const TcReferralCorrespondenceStaffChannel = z.enum(TC_REFERRAL_CORRESPONDENCE_CHANNELS);
export type TcReferralCorrespondenceStaffChannel = z.infer<typeof TcReferralCorrespondenceStaffChannel>;

/** Each stored channel's display label ("Secure page"). */
export const TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS: Record<TcReferralCorrespondenceChannel, string> = {
  phone: "Phone",
  email: "Email",
  fax: "Fax",
  other: "Other",
  secure_page: "Secure page",
};

/** The note's cap, in characters; the server refuses longer (zod) and so does the database (CHECK). */
export const TC_REFERRAL_CORRESPONDENCE_NOTE_MAX = 2000;

/** The three facts a correspondence row carries beyond its note. */
export const TcReferralCorrespondenceKind = z.object({
  direction: TcReferralCorrespondenceDirection,
  party: TcReferralCorrespondenceParty,
  channel: TcReferralCorrespondenceChannel,
});
export type TcReferralCorrespondenceKind = z.infer<typeof TcReferralCorrespondenceKind>;

/**
 * POST /api/tc/referrals/:id/correspondence — what staff say happened. Strict:
 * an office, a status, an actor, a date or any other extra field is a 400. The
 * office is the request's server-derived one; the time is the server's clock.
 */
export const TcReferralCorrespondenceRequest = TcReferralCorrespondenceKind.extend({
  // SP-1b: the staff list only — a request naming 'secure_page' is a 400.
  channel: TcReferralCorrespondenceStaffChannel,
  note: z.string().trim().min(1, "Say what was said").max(TC_REFERRAL_CORRESPONDENCE_NOTE_MAX),
}).strict();
export type TcReferralCorrespondenceRequest = z.infer<typeof TcReferralCorrespondenceRequest>;

/** The latest correspondence, as a list read carries it (see TcReferral.lastCorrespondence). */
export const TcReferralLastCorrespondence = TcReferralCorrespondenceKind.extend({
  note: z.string(),
  actor: z.string(),
  at: z.string(),
});
export type TcReferralLastCorrespondence = z.infer<typeof TcReferralLastCorrespondence>;

// ── RF-1b: how a referral marked sent went out ──────────────────────────────

/**
 * HOW a referral marked sent by hand went out, when staff say. The CHECK on
 * tc_referral_events.sent_method (1795700000000) carries exactly these, inline,
 * and only on a `mark_sent` row; that migration's test pins them equal. An
 * emailed referral is the app's own `send` and never carries one. No new verb
 * and no new status: tracking and follow-up read `mark_sent` as before.
 */
export const TC_REFERRAL_SENT_METHODS = ["their_website", "fax", "phone", "hand_delivered", "other"] as const;
export const TcReferralSentMethod = z.enum(TC_REFERRAL_SENT_METHODS);
export type TcReferralSentMethod = z.infer<typeof TcReferralSentMethod>;

export const TC_REFERRAL_SENT_METHOD_LABELS: Record<TcReferralSentMethod, string> = {
  their_website: "Their website",
  fax: "Fax",
  phone: "Phone",
  hand_delivered: "Hand delivered",
  other: "Other",
};

// ── R6.10: chart notes' vocabulary ──────────────────────────────────────────

/**
 * The milestones a referral's chart note can record, in the order a referral
 * reaches them. The CHECK on tc_referral_events.chart_note_milestone
 * (1793200000000) carries exactly these, inline; that migration's test pins
 * them equal.
 *
 *   sent       it went to the specialist (the app's send, or marked sent)
 *   received   the specialist confirmed receipt (their link, or marked by staff)
 *   scheduled  the patient is scheduled with the specialist (date when given)
 *   seen       the specialist saw the patient
 *   declined   the doctor declined it, with the reason
 *   closed     it was closed, with the note given
 */
export const TC_REFERRAL_CHART_MILESTONES = ["sent", "received", "scheduled", "seen", "declined", "closed"] as const;
export const TcReferralChartMilestone = z.enum(TC_REFERRAL_CHART_MILESTONES);
export type TcReferralChartMilestone = z.infer<typeof TcReferralChartMilestone>;

export const TC_REFERRAL_CHART_MILESTONE_LABELS: Record<TcReferralChartMilestone, string> = {
  sent: "Referral sent",
  received: "Specialist confirmed receipt",
  scheduled: "Patient scheduled",
  seen: "Patient seen",
  declined: "Referral declined",
  closed: "Referral closed",
};

/** The note's cap, in characters; the server refuses longer (zod) and so does the database (CHECK). */
export const TC_REFERRAL_CHART_NOTE_MAX = 2000;

/**
 * POST /api/tc/referrals/:id/chart-notes — a person approving ONE milestone's
 * note, in the exact words to be written. Strict: a PatNum, an office, a
 * commlog type, a date or any other extra field is a 400. The patient and the
 * office come from the referral row, the type from the office's configuration,
 * the time from the milestone itself.
 */
export const TcReferralChartNoteRequest = z
  .object({
    milestone: TcReferralChartMilestone,
    note: z.string().trim().min(1, "Write the note").max(TC_REFERRAL_CHART_NOTE_MAX),
  })
  .strict();
export type TcReferralChartNoteRequest = z.infer<typeof TcReferralChartNoteRequest>;

/** On a `chart_note_written` row: which milestone, and what Open Dental minted. */
export const TcReferralChartNoteRecord = z.object({
  milestone: TcReferralChartMilestone,
  commLogNum: z.number().int().positive(),
  commType: z.number().int().positive(),
});
export type TcReferralChartNoteRecord = z.infer<typeof TcReferralChartNoteRecord>;

/** Whether this office can take a chart note at all, and if not, why — on the detail read. */
export const TcReferralChartNoteAvailability = z.object({
  available: z.boolean(),
  code: z.string().nullable(),
  reason: z.string().nullable(),
});
export type TcReferralChartNoteAvailability = z.infer<typeof TcReferralChartNoteAvailability>;

/** One transition (or, since R6, one edit), as the referral's history shows it. */
export const TcReferralEvent = z.object({
  eventId: z.string().uuid(),
  fromStatus: TcReferralStatus.nullable(),
  toStatus: TcReferralStatus,
  actor: z.string(),
  at: z.string(),
  note: z.string(),
  /** R6: what happened. null on rows written before R6. */
  verb: TcReferralEventVerb.nullable().optional(),
  /** R6.9: on a `correspondence` row, which way, with whom, how. null otherwise. */
  correspondence: TcReferralCorrespondenceKind.nullable().optional(),
  /** R6.10: on a `chart_note_written` row, the milestone and the commlog. null otherwise. */
  chartNote: TcReferralChartNoteRecord.nullable().optional(),
  /**
   * Verbal sign-off: on an approve / decline / return a tc.full user RECORDED
   * for a doctor, the doctor (provider directory id + the name as it read
   * then). `actor` is the recorder. Absent on every other row.
   */
  verbal: z.object({ providerId: z.string().uuid(), providerName: z.string() }).optional(),
  /** RF-1b: on a `mark_sent` row where staff said how it went. Absent on every other row. */
  sentMethod: TcReferralSentMethod.optional(),
});
export type TcReferralEvent = z.infer<typeof TcReferralEvent>;

/** The specialist's receipt, as a list read carries it (see TcReferral.received). */
export const TcReferralReceived = z.object({
  at: z.string(),
  via: z.enum(["link", "staff"]),
});
export type TcReferralReceived = z.infer<typeof TcReferralReceived>;

/** The patient email's outcome, as a list read carries it (see TcReferral.patientEmail). */
export const TcReferralPatientEmailRecord = z.object({
  status: z.enum(["sent", "skipped", "failed"]),
  /** The history row's own words ("Patient not emailed: ..."). No address, no PHI. */
  note: z.string(),
  at: z.string(),
});
export type TcReferralPatientEmailRecord = z.infer<typeof TcReferralPatientEmailRecord>;

/** SP-1a: the specialist's first view of the secure page since the last send (see TcReferral.viewed). */
export const TcReferralViewed = z.object({ at: z.string() });
export type TcReferralViewed = z.infer<typeof TcReferralViewed>;

/** SP-1b: the latest findings the specialist sent through the secure page since the last send (see TcReferral.findings). */
export const TcReferralFindingsReceived = z.object({ at: z.string() });
export type TcReferralFindingsReceived = z.infer<typeof TcReferralFindingsReceived>;

/** A referral, as the API returns it. */
export const TcReferral = z.object({
  referralId: z.string().uuid(),
  officeId: OfficeKeySchema,
  odPatientId: z.number().int().positive(),
  patientName: z.string(),
  tcCaseId: z.string().uuid().nullable(),
  sourceKind: TcReferralSourceKind,
  sourceRef: z.string(),
  referringProvider: z.string(),
  directoryEntryId: z.string().uuid().nullable(),
  /** The directory entry's current name, for display; null when none is chosen. */
  practiceName: z.string().nullable(),
  specialty: z.string(),
  reason: z.string(),
  teeth: TcReferralTeeth,
  urgency: TcReferralUrgency,
  narrative: z.string(),
  status: TcReferralStatus,
  statusChangedAt: z.string(),
  statusChangedBy: z.string(),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Only on the detail read. */
  events: z.array(TcReferralEvent).optional(),
  /** R6: the doctor's own note, written at sign-off. null when none. */
  doctorNote: z.string().nullable().optional(),
  /**
   * The reason in plain words, for the PATIENT's email only (see
   * TC_REFERRAL_PATIENT_REASON_MAX). null when none was written.
   */
  patientReason: z.string().nullable().optional(),
  /** R6: only on the hub list — how many files are attached. */
  attachmentCount: z.number().int().nonnegative().optional(),
  /**
   * R6: set while a draft's latest STATUS MOVE is the doctor's `return` — the
   * question the submitter must answer. null otherwise. On list and detail reads.
   */
  returned: z.object({ note: z.string(), actor: z.string(), at: z.string() }).nullable().optional(),
  /**
   * R5: the chosen specialist's email as the directory holds it NOW, when it is
   * a usable address; null when there is none. On list and detail reads. The
   * send always re-reads the directory row; this is only for the button.
   */
  specialistEmail: z.string().nullable().optional(),
  /**
   * R5: while it is approved, the last email attempt that did not end in
   * `sent` — a failure (retry allowed) or a conflict (the email went out but
   * the referral was not marked sent; no retry). null otherwise.
   */
  sendProblem: z
    .object({ kind: z.enum(["failed", "conflict"]), note: z.string(), actor: z.string(), at: z.string() })
    .nullable()
    .optional(),
  /**
   * R5b: the appointment date the specialist's office or the patient gave from
   * the link in their email ("YYYY-MM-DD"), the latest one given. null when
   * nobody gave a date. The history row says who and when.
   */
  scheduledDate: z.string().nullable().optional(),
  /**
   * The specialist confirmed receipt since the referral was last sent: the
   * `mark_acknowledged` move, from their email link (`via: "link"`) or marked
   * by staff (`via: "staff"`). null when nobody has. On list reads.
   */
  received: TcReferralReceived.nullable().optional(),
  /**
   * What happened to the patient's notification email after the latest send:
   * sent, skipped (the note names why), or failed. null when none was
   * recorded. On list reads.
   */
  patientEmail: TcReferralPatientEmailRecord.nullable().optional(),
  /**
   * SP-1a: the specialist opened the secure referral page (after the emailed
   * code) since the referral was last sent — the first such view. null when
   * nobody has. On list reads.
   */
  viewed: TcReferralViewed.nullable().optional(),
  /**
   * SP-1b: the specialist sent findings through the secure page since the
   * referral was last sent — the latest submission. null when none. On list
   * reads.
   */
  findings: TcReferralFindingsReceived.nullable().optional(),
  /**
   * R6.9: the latest correspondence staff logged (whatever the status since).
   * null when none was logged. On list reads.
   */
  lastCorrespondence: TcReferralLastCorrespondence.nullable().optional(),
  /**
   * R6.10: the chosen directory entry's specialist name, for the drafted chart
   * notes. null when none is chosen or the entry names nobody. Detail read only.
   */
  specialistName: z.string().nullable().optional(),
  /** R6.10: can this office's charts take a referral note right now? Detail read only. */
  chartNotes: TcReferralChartNoteAvailability.optional(),
  /**
   * RF-1c: sent, and nothing has come back for REFERRAL_QUIET_DAYS or more
   * (see referralQuiet). Derived on every list read; nothing stores it and
   * nothing is sent because of it. Absent = not quiet.
   */
  quiet: z.object({ since: z.string(), days: z.number().int().nonnegative() }).optional(),
  /**
   * RF-2: what the chosen specialist asks for, read LIVE from their directory
   * entry ([] when none is chosen), and which of those were confirmed when the
   * referral was last saved (from the row). On list, detail, sign-off and
   * hygiene-visit reads. Default [] for an older server.
   */
  requestedItems: z.array(TcReferralRequestedItem).default([]),
  requestedItemsConfirmed: z.array(TcReferralRequestedItem).default([]),
});
export type TcReferral = z.infer<typeof TcReferral>;

// ── RF-1c: the quiet-referral nudge (derived on read; no job, nothing sends) ─

/** How many whole days a sent referral may sit with nothing back before it is "quiet". */
export const REFERRAL_QUIET_DAYS = 7;

/** The chip's words. */
export const REFERRAL_QUIET_CHIP = "No reply 7+ days";

/**
 * Events that are NOT a sign of life from anyone: the patient email that rides
 * along with a send (written in the same moment) and a chart note we filed
 * ourselves. Anything else after the referral went out — a correspondence
 * logged, the patient scheduled from a link, an acknowledgement — clears it.
 */
export const REFERRAL_QUIET_IGNORED_VERBS = [
  "patient_email_sent",
  "patient_email_skipped",
  "patient_email_failed",
  "chart_note_written",
  // SP-1a: a view of the secure page is not a reply.
  "page_viewed",
] as const satisfies readonly TcReferralEventVerb[];

/**
 * Is this referral quiet? Only a referral whose status is `sent` can be (an
 * acknowledgement or any later status moves it out). The clock starts at the
 * later of the move into `sent` (`statusChangedAt`; an emailed send and a
 * mark-sent alike) and the newest event since that is not ignored above, so
 * any such event clears it, and it comes back only after another
 * REFERRAL_QUIET_DAYS of silence. `days` is whole days. Pure.
 */
export function referralQuiet(
  r: { status: TcReferralStatus; statusChangedAt: string },
  events: readonly Pick<TcReferralEvent, "verb" | "at">[] | undefined,
  now: Date,
): { since: string; days: number } | null {
  if (r.status !== "sent") return null;
  let since = Date.parse(r.statusChangedAt);
  if (Number.isNaN(since)) return null;
  const ignored: readonly string[] = REFERRAL_QUIET_IGNORED_VERBS;
  for (const e of events ?? []) {
    if (e.verb && ignored.includes(e.verb)) continue;
    const t = Date.parse(e.at);
    if (!Number.isNaN(t) && t > since) since = t;
  }
  const days = Math.floor((now.getTime() - since) / 86_400_000);
  return days >= REFERRAL_QUIET_DAYS ? { since: new Date(since).toISOString(), days } : null;
}

/** GET /api/tc/referrals/waiting — this office's quiet referrals, quietest first. */
export const TcReferralWaitingResponse = z.object({
  success: z.literal(true),
  office: OfficeKeySchema,
  referrals: z.array(TcReferral),
});
export type TcReferralWaitingResponse = z.infer<typeof TcReferralWaitingResponse>;

/**
 * The verbs that move a referral, and who may say them:
 *   submit    draft → pending_signoff, or → approved when this office does not
 *             require the doctor's sign-off                       (tc.full)
 *   withdraw  pending_signoff → draft, to fix something           (tc.full)
 *   cancel    draft | pending_signoff → cancelled                 (tc.full)
 *   approve   pending_signoff → approved                (tc.referral_signoff)
 *   decline   pending_signoff → declined, with a reason (tc.referral_signoff)
 *
 * R6 (item 56) adds:
 *   reopen             approved → pending_signoff, to edit before it goes out;
 *                      it needs the doctor's sign-off again           (tc.full)
 *   return             pending_signoff → draft, with the doctor's question
 *                      (a comment is required)             (tc.referral_signoff)
 *   mark_sent          approved → sent          ┐ HUMAN ATTESTATIONS of things
 *   mark_acknowledged  sent → acknowledged      │ that happened OUTSIDE the app,
 *   mark_patient_seen  acknowledged → patient_seen │ for the world before
 *   close              patient_seen → closed    ┘ sending exists     (tc.full)
 *
 * The four marks record what a person says happened; none of them emails,
 * faxes or triggers anything.
 *
 * R5 adds ONE more move, `send` (approved → sent), below as TcReferralSendVerb
 * rather than in this enum: these are the verbs a person SAYS, recorded as
 * they say them, while `send` is the app's own act — it happens only after
 * ACS has accepted the email, and only the send code may perform it. Keeping
 * it out of this enum keeps every route that takes "a verb" from being able to
 * claim a send that never happened.
 */
export const TcReferralVerb = z.enum([
  "submit",
  "withdraw",
  "cancel",
  "approve",
  "decline",
  "reopen",
  "return",
  "mark_sent",
  "mark_acknowledged",
  "mark_patient_seen",
  "close",
]);
export type TcReferralVerb = z.infer<typeof TcReferralVerb>;

/** R5: the app emailed it and ACS accepted it (see TcReferralVerb's note). */
export const TcReferralSendVerb = z.literal("send");
export type TcReferralSendVerb = z.infer<typeof TcReferralSendVerb>;

/** Every verb that moves a status: what a person says, and the app's send. */
export type TcReferralMoveVerb = TcReferralVerb | TcReferralSendVerb;

/**
 * Where `cancel` may start (referral-manual-moves). Everything that is not
 * finished. Cancelling is refused server-side while an email for the referral
 * is in flight (REFERRAL_SEND_IN_PROGRESS), and cancelling one deletes its
 * link tokens, so links already emailed open the neutral page.
 */
export const REFERRAL_CANCELLABLE_STATUSES: readonly TcReferralStatus[] = [
  "draft",
  "pending_signoff",
  "approved",
  "sent",
  "acknowledged",
  "patient_seen",
];

/**
 * The history that makes a draft UNDELETABLE (referral-manual-moves). A draft
 * can carry history from before it was a draft again (approved → reopen →
 * send back), so "status is draft" is not enough: anything that reached
 * outside the app — an email attempted or sent, a person's "sent", a link
 * clicked, a patient email, a contact logged, and above all a note written to
 * the Open Dental chart — keeps the referral; it can only be cancelled. An
 * approve in the history does not block: nothing patient-facing happened.
 */
export const REFERRAL_DELETE_BLOCKING_EVENT_VERBS = [
  "send",
  "send_failed",
  "send_conflict",
  "mark_sent",
  "patient_scheduled",
  "patient_email_sent",
  "patient_email_skipped",
  "patient_email_failed",
  "correspondence",
  "chart_note_written",
  // SP-1a: `page_viewed` is not listed because it cannot be the reason — a view
  // exists only after a `send`, which is listed above.
] as const satisfies readonly TcReferralEventVerb[];

/** Why a referral cannot be deleted, or null when it can. The server applies the same rule. */
export type TcReferralDeleteBlocker = "not_draft" | "has_history";

export function referralDeleteBlocker(
  status: TcReferralStatus,
  events: readonly { verb?: string | null }[] | undefined,
): TcReferralDeleteBlocker | null {
  if (status !== "draft") return "not_draft";
  const blocking: readonly string[] = REFERRAL_DELETE_BLOCKING_EVENT_VERBS;
  if ((events ?? []).some((e) => e.verb != null && blocking.includes(e.verb))) return "has_history";
  return null;
}

/** POST submit / withdraw / cancel — an optional note for the history line. */
export const TcReferralMoveRequest = z.object({ note: z.string().trim().max(300).optional() }).strict();
export type TcReferralMoveRequest = z.infer<typeof TcReferralMoveRequest>;

/** DELETE /api/tc/referrals/:id — a never-sent draft is gone; its files were asked to go too. */
export const TcReferralDeleteResponse = z.object({
  success: z.literal(true),
  referralId: z.string().uuid(),
  /** Attachment files removed from storage. */
  filesRemoved: z.number().int().nonnegative(),
  /** Files storage did not confirm removing (left behind; no row points at them). */
  filesLeft: z.number().int().nonnegative(),
});
export type TcReferralDeleteResponse = z.infer<typeof TcReferralDeleteResponse>;

/**
 * THE transition table. Pure; the server enforces it, the client uses it only
 * to decide which buttons to draw. null = not allowed from here.
 */
export function referralNextStatus(
  from: TcReferralStatus,
  verb: TcReferralMoveVerb,
  opts: { signoffRequired: boolean },
): TcReferralStatus | null {
  switch (verb) {
    // R5: only from approved, and only once ACS has accepted the email. The
    // same edge as mark_sent; the event's verb says which one happened.
    case "send":
      return from === "approved" ? "sent" : null;
    case "submit":
      return from === "draft" ? (opts.signoffRequired ? "pending_signoff" : "approved") : null;
    case "withdraw":
      return from === "pending_signoff" ? "draft" : null;
    // Manual moves (referral-manual-moves): a referral can be cancelled at any
    // point before it is finished — after it went out too, when the patient
    // or the specialist calls it off. Never from closed / declined / cancelled.
    case "cancel":
      return REFERRAL_CANCELLABLE_STATUSES.includes(from) ? "cancelled" : null;
    case "approve":
      return from === "pending_signoff" ? "approved" : null;
    case "decline":
      return from === "pending_signoff" ? "declined" : null;
    // Back to sign-off even when this office does not require it: an approved
    // referral that changes is re-read by a doctor before it goes anywhere.
    case "reopen":
      return from === "approved" ? "pending_signoff" : null;
    case "return":
      return from === "pending_signoff" ? "draft" : null;
    case "mark_sent":
      return from === "approved" ? "sent" : null;
    case "mark_acknowledged":
      return from === "sent" ? "acknowledged" : null;
    case "mark_patient_seen":
      return from === "acknowledged" ? "patient_seen" : null;
    case "close":
      return from === "patient_seen" ? "closed" : null;
  }
}

/** Only a draft can be edited through the full form (PUT): a doctor signs off what they read. */
export const REFERRAL_EDITABLE_STATUSES: readonly TcReferralStatus[] = ["draft"];

// ── R6 (item 56): the hub, field edits, the doctor's edits, the marks ──────

/**
 * Where staff may change the four sign-off fields without moving the status
 * (PATCH /:id/fields). Approved needs `reopen` first; sent and beyond never.
 */
export const REFERRAL_FIELD_EDITABLE_STATUSES: readonly TcReferralStatus[] = ["draft", "pending_signoff"];

/** Where the doctor may edit at sign-off (PATCH /signoff/:id/fields). */
export const REFERRAL_DOCTOR_EDITABLE_STATUSES: readonly TcReferralStatus[] = ["pending_signoff"];

export const TC_REFERRAL_DOCTOR_NOTE_MAX = 4000;

/**
 * The reason in plain words: what the PATIENT's email says the visit is for
 * ("an evaluation of a sore tooth"), in place of the generic "a specialist
 * consultation". Staff- and doctor-editable; blank = the generic phrase. Never
 * the clinical `reason`, which is written for the specialist. The DB CHECK
 * (1792600000000) carries the same cap.
 */
export const TC_REFERRAL_PATIENT_REASON_MAX = 200;

/** The fields both edit surfaces share. At least one must be present. */
const fieldShape = {
  directoryEntryId: z.string().uuid().nullable().optional(),
  /** Provider directory: a pick from the office's list, or "Other" free text. */
  referringProvider: z.string().trim().max(200).optional(),
  urgency: TcReferralUrgency.optional(),
  reason: z.string().trim().min(1, "Say why you are referring").max(2000).optional(),
  teeth: TcReferralTeeth.optional(),
  patientReason: z
    .string()
    .trim()
    .max(TC_REFERRAL_PATIENT_REASON_MAX, `Keep the reason in plain words under ${TC_REFERRAL_PATIENT_REASON_MAX} characters`)
    .nullable()
    .optional(),
};
const hasAnyField = (v: Record<string, unknown>) => Object.values(v).some((x) => x !== undefined);

/** PATCH /api/tc/referrals/:id/fields — staff (tc.full), draft or awaiting sign-off. */
export const TcReferralFieldsEdit = z.object(fieldShape).strict().refine(hasAnyField, "Nothing to change");
export type TcReferralFieldsEdit = z.infer<typeof TcReferralFieldsEdit>;

/** PATCH /api/tc/referrals/signoff/:id/fields — the doctor, at sign-off. */
export const TcReferralDoctorEdit = z
  .object({
    ...fieldShape,
    doctorNote: z.string().trim().max(TC_REFERRAL_DOCTOR_NOTE_MAX).nullable().optional(),
  })
  .strict()
  .refine(hasAnyField, "Nothing to change");
export type TcReferralDoctorEdit = z.infer<typeof TcReferralDoctorEdit>;

/** POST /api/tc/referrals/:id/reopen — back to sign-off, with the edit in the same step. */
export const TcReferralReopenRequest = z
  .object({ fields: TcReferralFieldsEdit.optional() })
  .strict();
export type TcReferralReopenRequest = z.infer<typeof TcReferralReopenRequest>;

/** POST /api/tc/referrals/signoff/:id/return — the doctor's question is required. */
export const TcReferralReturnRequest = z
  .object({ comment: z.string().trim().min(1, "Say what you need").max(1000) })
  .strict();
export type TcReferralReturnRequest = z.infer<typeof TcReferralReturnRequest>;

/**
 * Verbal sign-off (mode 'verbal' only): POST /api/tc/referrals/:id/verbal-approve
 * | verbal-decline | verbal-return. The doctor is PICKED from the office's
 * active provider directory — an id, never free text. The rest is the same as
 * the doctor's own move: an optional note to approve, a reason to decline, a
 * question to send back.
 */
const VerbalProvider = { providerId: z.string().uuid("Pick the doctor who gave the OK") };
export const TcReferralVerbalApproveRequest = z
  .object({ ...VerbalProvider, note: z.string().trim().max(500).optional() })
  .strict();
export type TcReferralVerbalApproveRequest = z.infer<typeof TcReferralVerbalApproveRequest>;
export const TcReferralVerbalDeclineRequest = TcReferralDeclineRequest.extend(VerbalProvider).strict();
export type TcReferralVerbalDeclineRequest = z.infer<typeof TcReferralVerbalDeclineRequest>;
export const TcReferralVerbalReturnRequest = TcReferralReturnRequest.extend(VerbalProvider).strict();
export type TcReferralVerbalReturnRequest = z.infer<typeof TcReferralVerbalReturnRequest>;

/** The verbs a verbal OK can stand behind — the doctor's three. */
export const TC_REFERRAL_VERBAL_VERBS = ["approve", "decline", "return"] as const;
export type TcReferralVerbalVerb = (typeof TC_REFERRAL_VERBAL_VERBS)[number];

/** "Dr. X" — the directory name, with the title unless it already has one. */
export function verbalDoctorLabel(providerName: string): string {
  const n = providerName.trim();
  return /^dr\.?\s/i.test(n) ? n : `Dr. ${n}`;
}

/** The mark-sent note's cap (unchanged since R6). */
export const TC_REFERRAL_MARK_SENT_NOTE_MAX = 300;

/**
 * POST /api/tc/referrals/:id/mark-sent — how it went: the choice (RF-1b), a
 * few words, or both. Each is optional, but not both: "it went" with no word
 * on how is refused, as it always was. Strict: an office, a date or any other
 * field is a 400.
 */
export const TcReferralMarkSentRequest = z
  .object({
    method: TcReferralSentMethod.optional(),
    how: z.string().trim().max(TC_REFERRAL_MARK_SENT_NOTE_MAX).optional(),
  })
  .strict()
  .refine((v) => v.method !== undefined || (v.how ?? "") !== "", { message: "Say how it was sent", path: ["how"] });
export type TcReferralMarkSentRequest = z.infer<typeof TcReferralMarkSentRequest>;

/**
 * The history line a mark-sent writes. Without a choice it is exactly what it
 * always was ("Sent outside the app: <how>"); with one, the label rides in
 * brackets. Pure; the server writes it, so the timeline needs no new reader.
 */
export function referralMarkSentNote(body: { method?: TcReferralSentMethod; how?: string }): string {
  const how = (body.how ?? "").trim();
  if (!body.method) return `Sent outside the app: ${how}`;
  const label = TC_REFERRAL_SENT_METHOD_LABELS[body.method];
  return how ? `Sent outside the app (${label}): ${how}` : `Sent outside the app (${label})`;
}

/** POST mark-acknowledged / mark-patient-seen / close — an optional note. */
export const TcReferralMarkRequest = z.object({ note: z.string().trim().max(300).optional() }).strict();
export type TcReferralMarkRequest = z.infer<typeof TcReferralMarkRequest>;

/** The hub's groups, in the order the page draws them. */
export type TcReferralHubGroup = "drafts" | "signoff" | "ready" | "sent" | "seen" | "done";

export const TC_REFERRAL_HUB_GROUPS: readonly { key: TcReferralHubGroup; label: string; statuses: readonly TcReferralStatus[] }[] = [
  { key: "drafts", label: "Drafts", statuses: ["draft"] },
  { key: "signoff", label: "Awaiting sign-off", statuses: ["pending_signoff"] },
  { key: "ready", label: "Ready to send", statuses: ["approved"] },
  { key: "sent", label: "Sent", statuses: ["sent", "acknowledged"] },
  { key: "seen", label: "Patient seen", statuses: ["patient_seen"] },
  { key: "done", label: "Closed / declined / cancelled", statuses: ["closed", "declined", "cancelled"] },
];

/** Which hub group a status belongs to. Pure. */
export function referralHubGroup(status: TcReferralStatus): TcReferralHubGroup {
  const g = TC_REFERRAL_HUB_GROUPS.find((x) => x.statuses.includes(status));
  return g ? g.key : "done";
}

/** GET /api/tc/referrals/hub — query filters (all optional). */
export const TcReferralHubQuery = z
  .object({
    status: TcReferralStatus.optional(),
    directoryEntryId: z.string().uuid().optional(),
    sourceKind: TcReferralSourceKind.optional(),
    /** Only referrals that have sat in their status at least this many days. */
    minAgeDays: z.coerce.number().int().min(0).max(3650).optional(),
  })
  .strict();
export type TcReferralHubQuery = z.infer<typeof TcReferralHubQuery>;

/** "in sign-off 3d" — how long a referral has sat where it is. Pure. */
export function referralStatusAge(status: TcReferralStatus, statusChangedAt: string, now: Date): string {
  const ms = now.getTime() - new Date(statusChangedAt).getTime();
  const days = Math.max(0, Math.floor(ms / 86_400_000));
  const where: Record<TcReferralStatus, string> = {
    draft: "draft",
    pending_signoff: "in sign-off",
    approved: "ready",
    sent: "sent",
    acknowledged: "acknowledged",
    patient_seen: "seen",
    closed: "closed",
    declined: "declined",
    cancelled: "cancelled",
  };
  return `${where[status]} ${days < 1 ? "<1d" : `${days}d`}`;
}

/**
 * The manual marks' honest labels — these record what a person says happened
 * outside the app; they send nothing.
 */
export const REFERRAL_MARK_LABELS = {
  mark_sent: "Mark sent outside the app",
  mark_acknowledged: "Specialist acknowledged (outside the app)",
  mark_patient_seen: "Patient seen by specialist",
  close: "Close referral",
} as const;

/**
 * The doctor's open question on a referral they sent back: present while the
 * latest STATUS MOVE is the return (edits since then do not hide it; a
 * resubmit, withdraw or cancel does). Events are oldest first. Pure.
 */
export function referralLastReturn(
  events: readonly TcReferralEvent[] | undefined,
): { note: string; actor: string; at: string } | null {
  const moves = (events ?? []).filter(isStatusMove);
  const last = moves[moves.length - 1];
  if (!last || last.verb !== "return") return null;
  return { note: last.note, actor: last.actor, at: last.at };
}

/** The event verbs that record something WITHOUT moving the status. */
const NON_MOVE_VERBS: readonly TcReferralEventVerb[] = [
  "create",
  "edit",
  "doctor_edit",
  "send_failed",
  "send_conflict",
  ...TC_REFERRAL_LINK_EVENT_VERBS,
  // R6.9: a logged contact; the status stays where it is.
  ...TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS,
  // R6.10: a chart note written; the status stays where it is.
  ...TC_REFERRAL_CHART_NOTE_EVENT_VERBS,
  // SP-1a: the specialist viewed the secure page; the status stays where it is.
  ...TC_REFERRAL_PAGE_EVENT_VERBS,
];

/** Did this history row move the status? (Pre-R6 rows carry no verb and always did.) */
function isStatusMove(e: TcReferralEvent): boolean {
  return !e.verb || !NON_MOVE_VERBS.includes(e.verb);
}

/**
 * R5: the email trouble since the referral last MOVED (so a reopen and
 * re-approval starts clean). A conflict wins over a failure: it means the
 * email already went out, and sending again would send it twice. Events are
 * oldest first. Pure; the server uses it to refuse a second send, the client
 * to draw the retry or the warning.
 */
export function referralLastSendProblem(
  events: readonly TcReferralEvent[] | undefined,
): { kind: "failed" | "conflict"; note: string; actor: string; at: string } | null {
  const list = events ?? [];
  let start = 0;
  for (let i = 0; i < list.length; i += 1) if (isStatusMove(list[i])) start = i + 1;
  const since = list.slice(start);
  const conflict = [...since].reverse().find((e) => e.verb === "send_conflict");
  if (conflict) return { kind: "conflict", note: conflict.note, actor: conflict.actor, at: conflict.at };
  const failed = [...since].reverse().find((e) => e.verb === "send_failed");
  if (failed) return { kind: "failed", note: failed.note, actor: failed.actor, at: failed.at };
  return null;
}

/** The moves that put a referral in `sent`: the app's send, or staff marking it sent. */
const SENT_VERBS: readonly TcReferralEventVerb[] = ["send", "mark_sent"];

/**
 * The responses a referral has collected since it was LAST sent (a reopen and
 * re-send starts clean): the specialist's receipt and the patient email's
 * outcome. Events are oldest first. Rows written before R6 carry no verb; for
 * them a move sent -> acknowledged is the receipt. Pure; the server derives
 * the list fields with it.
 */
export function referralResponses(events: readonly TcReferralEvent[] | undefined): {
  received: TcReferralReceived | null;
  patientEmail: TcReferralPatientEmailRecord | null;
} {
  const list = events ?? [];
  let start = 0;
  list.forEach((e, i) => {
    const intoSent = e.verb ? SENT_VERBS.includes(e.verb) : e.toStatus === "sent" && e.fromStatus !== "sent";
    if (intoSent) start = i;
  });
  const since = list.slice(start).reverse();
  const ack = since.find((e) =>
    e.verb ? e.verb === "mark_acknowledged" : e.toStatus === "acknowledged" && e.fromStatus === "sent",
  );
  const mail = since.find(
    (e) => e.verb === "patient_email_sent" || e.verb === "patient_email_skipped" || e.verb === "patient_email_failed",
  );
  return {
    received: ack ? { at: ack.at, via: ack.actor === REFERRAL_LINK_ACTORS.specialist ? "link" : "staff" } : null,
    patientEmail: mail
      ? {
          status: mail.verb === "patient_email_sent" ? "sent" : mail.verb === "patient_email_skipped" ? "skipped" : "failed",
          note: mail.note,
          at: mail.at,
        }
      : null,
  };
}

/**
 * SP-1a: the specialist's FIRST view of the secure page since the referral was
 * last sent (one page_viewed row per send), or null. Events are oldest first.
 * Pure; the server derives the list field with it.
 */
export function referralViewed(events: readonly TcReferralEvent[] | undefined): TcReferralViewed | null {
  const list = events ?? [];
  let start = 0;
  list.forEach((e, i) => {
    const intoSent = e.verb ? SENT_VERBS.includes(e.verb) : e.toStatus === "sent" && e.fromStatus !== "sent";
    if (intoSent) start = i;
  });
  const view = list.slice(start).find((e) => e.verb === "page_viewed");
  return view ? { at: view.at } : null;
}

/** SP-1b: is this a findings submission from the secure page? Pure. */
export function referralIsFindingsEvent(e: Pick<TcReferralEvent, "verb" | "correspondence">): boolean {
  return e.verb === "correspondence" && e.correspondence?.channel === TC_REFERRAL_SECURE_PAGE_CHANNEL;
}

/**
 * SP-1b: the LATEST findings the specialist sent through the secure page since
 * the referral was last sent, or null. Events are oldest first. Pure; the
 * server derives the list field with it.
 */
export function referralFindings(events: readonly TcReferralEvent[] | undefined): TcReferralFindingsReceived | null {
  const list = events ?? [];
  let start = 0;
  list.forEach((e, i) => {
    const intoSent = e.verb ? SENT_VERBS.includes(e.verb) : e.toStatus === "sent" && e.fromStatus !== "sent";
    if (intoSent) start = i;
  });
  const last = [...list.slice(start)].reverse().find(referralIsFindingsEvent);
  return last ? { at: last.at } : null;
}

/** SP-1b: may the secure page take findings for a referral in `status`? Pure; the server asks the same. */
export function referralCanReceiveFindings(status: TcReferralStatus): boolean {
  return (TC_REFERRAL_FINDINGS_STATUSES as readonly string[]).includes(status);
}

// ── R6.9: correspondence ────────────────────────────────────────────────────

/**
 * Where staff may log correspondence: everywhere but a draft (nothing has gone
 * anywhere yet, so there is no one to have corresponded with about it).
 */
export const REFERRAL_CORRESPONDENCE_STATUSES: readonly TcReferralStatus[] = TcReferralStatus.options.filter(
  (s) => s !== "draft",
);

/** May correspondence be logged on a referral in `status`? Pure; the server asks the same. */
export function referralCanLogCorrespondence(status: TcReferralStatus): boolean {
  return REFERRAL_CORRESPONDENCE_STATUSES.includes(status);
}

/** The latest correspondence row in a history (oldest first), or null. Pure; the server derives the list field with it. */
export function referralLastCorrespondence(
  events: readonly TcReferralEvent[] | undefined,
): TcReferralLastCorrespondence | null {
  const last = [...(events ?? [])].reverse().find((e) => e.verb === "correspondence" && e.correspondence);
  if (!last || !last.correspondence) return null;
  return { ...last.correspondence, note: last.note, actor: last.actor, at: last.at };
}

const CORRESPONDENCE_CHANNEL_NOUNS: Record<TcReferralCorrespondenceChannel, string> = {
  phone: "Phone call",
  email: "Email",
  fax: "Fax",
  other: "Contact",
  secure_page: TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS.secure_page,
};

/** SP-1b: the line a findings submission reads as, on the history and the card. */
export const REFERRAL_FINDINGS_LABEL = `From specialist · ${TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS.secure_page}`;
const CORRESPONDENCE_PARTY_WORDS: Record<TcReferralCorrespondenceParty, string> = {
  specialist: "specialist's office",
  patient: "the patient",
};

/** The history's label: "Phone call from specialist's office", "Email to the patient". Pure. */
export function referralCorrespondenceLabel(k: TcReferralCorrespondenceKind): string {
  // SP-1b: "From specialist · Secure page".
  if (k.channel === TC_REFERRAL_SECURE_PAGE_CHANNEL) return REFERRAL_FINDINGS_LABEL;
  return `${CORRESPONDENCE_CHANNEL_NOUNS[k.channel]} ${k.direction} ${CORRESPONDENCE_PARTY_WORDS[k.party]}`;
}

/**
 * The card's muted line: "Last contact: phone from specialist, Oct 27". null
 * when none was logged. `timeZone` only for tests; the browser's otherwise.
 * Pure.
 */
export function referralLastContactLine(
  last: TcReferralLastCorrespondence | null | undefined,
  timeZone?: string,
): string | null {
  if (!last) return null;
  const d = new Date(last.at);
  const day = Number.isNaN(d.getTime())
    ? last.at
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(timeZone ? { timeZone } : {}) });
  if (last.channel === TC_REFERRAL_SECURE_PAGE_CHANNEL) return `Last contact: ${REFERRAL_FINDINGS_LABEL}, ${day}`;
  return `Last contact: ${last.channel} ${last.direction} ${last.party}, ${day}`;
}

/** "Tue, Nov 3, 2026" for a 'YYYY-MM-DD'; the raw value if it does not parse. Pure. */
export function referralDateLabel(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

// ── R6.10: chart notes ──────────────────────────────────────────────────────

/**
 * The punctuation Open Dental mangles, and its ASCII stand-in. A MIRROR of
 * backend/utils/sanitizeForOd.js (the voice writer's sanitizer, which runs on
 * every commlog at the write boundary); a backend test pins the two equal. It
 * lives here too so the text shown above "Write to chart" is the text the
 * writer will store, byte for byte — the server refuses a note this would
 * still change.
 */
const OD_SAFE_REPLACEMENTS: Readonly<Record<string, string>> = {
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'",
  "“": '"', "”": '"', "„": '"', "‟": '"', "″": '"', "«": '"', "»": '"',
  "–": "-", "—": "--", "―": "--",
  "…": "...",
  "•": "-", "·": "-",
  " ": " ", " ": " ", " ": " ", " ": " ",
  "​": "",
};
const OD_SAFE_PATTERN = new RegExp(`[${Object.keys(OD_SAFE_REPLACEMENTS).join("")}]`, "g");

/** The note as Open Dental will store it (see OD_SAFE_REPLACEMENTS). Idempotent. Pure. */
export function referralChartNoteOdSafe(text: string): string {
  return text.replace(OD_SAFE_PATTERN, (ch) => OD_SAFE_REPLACEMENTS[ch] ?? ch);
}

/**
 * Which history rows mean a milestone was reached. Pre-R6 rows carry no verb;
 * for them the status move itself says so (`legacy`).
 */
const CHART_MILESTONE_EVENTS: Record<
  TcReferralChartMilestone,
  { verbs: readonly TcReferralEventVerb[]; legacy: ((e: TcReferralEvent) => boolean) | null }
> = {
  sent: { verbs: ["send", "mark_sent"], legacy: (e) => e.toStatus === "sent" && e.fromStatus !== "sent" },
  received: { verbs: ["mark_acknowledged"], legacy: (e) => e.toStatus === "acknowledged" && e.fromStatus === "sent" },
  scheduled: { verbs: ["patient_scheduled"], legacy: null },
  seen: { verbs: ["mark_patient_seen"], legacy: (e) => e.toStatus === "patient_seen" && e.fromStatus !== "patient_seen" },
  declined: { verbs: ["decline"], legacy: (e) => e.toStatus === "declined" && e.fromStatus !== "declined" },
  closed: { verbs: ["close"], legacy: (e) => e.toStatus === "closed" && e.fromStatus !== "closed" },
};

/** A chart note already written for a milestone: when, by whom, the commlog, the exact text. */
export type TcReferralChartNoteWritten = { at: string; actor: string; commLogNum: number; note: string };

/** A milestone the referral has reached, and its chart note if one was written. */
export type TcReferralChartMilestoneState = {
  milestone: TcReferralChartMilestone;
  /** When it was reached: the moment the chart note is dated. */
  at: string;
  /** The reaching row's own note (the decline reason, the close note). */
  eventNote: string;
  written: TcReferralChartNoteWritten | null;
};

/**
 * The milestones a referral has reached (latest row for each), in milestone
 * order, each with the chart note written for it if any. Events are oldest
 * first. Pure; the server refuses a milestone that is not in this list, or
 * whose `written` is set, with the same function the client draws from.
 */
export function referralChartMilestones(events: readonly TcReferralEvent[] | undefined): TcReferralChartMilestoneState[] {
  const list = events ?? [];
  const out: TcReferralChartMilestoneState[] = [];
  for (const milestone of TC_REFERRAL_CHART_MILESTONES) {
    const rule = CHART_MILESTONE_EVENTS[milestone];
    const reached = [...list]
      .reverse()
      .find((e) => (e.verb ? rule.verbs.includes(e.verb) : rule.legacy !== null && rule.legacy(e)));
    if (!reached) continue;
    const note = list.find((e) => e.verb === "chart_note_written" && e.chartNote?.milestone === milestone);
    out.push({
      milestone,
      at: reached.at,
      eventNote: reached.note,
      written:
        note && note.chartNote ? { at: note.at, actor: note.actor, commLogNum: note.chartNote.commLogNum, note: note.note } : null,
    });
  }
  return out;
}

/** The facts a drafted chart note is worded from. */
export type TcReferralChartDraftFacts = Pick<TcReferral, "practiceName" | "specialty" | "reason"> & {
  specialistName?: string | null;
  scheduledDate?: string | null;
};

/** "Dr. Lee at Valley Endodontics", "Valley Endodontics", "an endodontics specialist". */
function referralSpecialistPhrase(r: TcReferralChartDraftFacts): string {
  const name = (r.specialistName ?? "").trim();
  const practice = (r.practiceName ?? "").trim();
  if (name && practice) return `${name} at ${practice}`;
  if (name || practice) return name || practice;
  const specialty = r.specialty.trim().toLowerCase();
  if (!specialty) return "the specialist";
  return `${/^[aeiou]/.test(specialty) ? "an" : "a"} ${specialty} specialist`;
}

/** The clinical reason as a clause ("for possible cracked tooth"), or "" when none. */
function referralReasonClause(r: TcReferralChartDraftFacts): string {
  const reason = r.reason.trim().replace(/[.\s]+$/, "");
  return reason ? ` for ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : "";
}

/** A row's own note as a closing clause (": not needed yet."), or "." when none. */
function referralNoteClause(note: string): string {
  const n = note.trim().replace(/[.\s]+$/, "");
  return n ? `: ${n}.` : ".";
}

/**
 * The drafted chart note for one milestone — what staff start from and may
 * edit. Already OD-safe, so an unedited draft is exactly what would be
 * written. Pure.
 */
export function referralChartNoteDraft(
  milestone: TcReferralChartMilestone,
  facts: TcReferralChartDraftFacts,
  eventNote = "",
): string {
  const who = referralSpecialistPhrase(facts);
  const Who = who.charAt(0).toUpperCase() + who.slice(1);
  const reason = referralReasonClause(facts);
  const date = facts.scheduledDate ? referralDateLabel(facts.scheduledDate) : null;
  const text = {
    sent: `Referral sent to ${who}${reason}.`,
    received: `${Who} confirmed receipt of the referral${reason}.`,
    scheduled: `Patient scheduled with ${who}${date ? ` on ${date}` : " (no date given)"}.`,
    seen: `Patient seen by ${who}${reason}.`,
    declined: `Referral to ${who} declined by the doctor${referralNoteClause(eventNote)}`,
    closed: `Referral to ${who} closed${referralNoteClause(eventNote)}`,
  }[milestone];
  return referralChartNoteOdSafe(text);
}

/**
 * SP-1a: the day the specialist viewed the secure page ("Nov 30"), in the
 * offices' time zone (both are Central), so a late-evening view is not shown
 * as the next day. The ISO instant back when it does not parse. Pure.
 */
export function referralViewedDate(at: string): string {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return at;
  return new Date(t).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });
}

/**
 * What a referral's card says about the responses, without opening it — two
 * badges and one quiet line, each null when there is nothing to say:
 *   received       "Received": the specialist confirmed (link or staff)
 *   scheduled      "Patient scheduled <date>": a scheduled_date exists,
 *                  whoever gave it
 *   patientEmail   the patient email's outcome, in the history's own words
 * Pure. (SP-1a's "Viewed <date>" badge is referralViewedBadge, beside it.)
 */
export function referralResponseBadges(r: {
  received?: TcReferralReceived | null;
  scheduledDate?: string | null;
  patientEmail?: TcReferralPatientEmailRecord | null;
}): { received: string | null; receivedTitle: string | null; scheduled: string | null; patientEmail: string | null } {
  const received = r.received ?? null;
  const mail = r.patientEmail ?? null;
  return {
    received: received ? "Received" : null,
    receivedTitle: received
      ? received.via === "link"
        ? "The specialist's office confirmed it from the email link"
        : "Marked received by staff"
      : null,
    scheduled: r.scheduledDate ? `Patient scheduled ${referralDateLabel(r.scheduledDate)}` : null,
    patientEmail: mail ? (mail.status === "sent" ? "Patient emailed." : mail.note) : null,
  };
}

/** SP-1a: the card's "Viewed <date>" badge, or null when the secure page was not opened since the send. Pure. */
export function referralViewedBadge(r: { viewed?: TcReferralViewed | null }): string | null {
  return r.viewed ? `Viewed ${referralViewedDate(r.viewed.at)}` : null;
}

/** SP-1b: the card's "Findings received <date>" badge, or null when none came through the secure page since the send. Pure. */
export function referralFindingsBadge(r: { findings?: TcReferralFindingsReceived | null }): string | null {
  return r.findings ? `Findings received ${referralViewedDate(r.findings.at)}` : null;
}

/** The submitter's line for a referral the doctor sent back. Pure. */
export function referralReturnedLine(returned: { note: string } | null | undefined): string | null {
  return returned ? `Returned by Dr. — ${returned.note}` : null;
}

/** The fields an edit changed, in words for the history ("specialist, how soon"). Pure. */
export function referralEditSummary(
  before: {
    directoryEntryId: string | null;
    urgency: TcReferralUrgency;
    reason: string;
    teeth: TcReferralTeeth;
    doctorNote?: string | null;
    patientReason?: string | null;
    referringProvider?: string;
  },
  change: {
    directoryEntryId?: string | null;
    urgency?: TcReferralUrgency;
    reason?: string;
    teeth?: TcReferralTeeth;
    doctorNote?: string | null;
    patientReason?: string | null;
    referringProvider?: string;
  },
): string[] {
  const out: string[] = [];
  if (change.directoryEntryId !== undefined && change.directoryEntryId !== before.directoryEntryId) out.push("specialist");
  if (change.referringProvider !== undefined && change.referringProvider !== (before.referringProvider ?? "")) {
    out.push("referring provider");
  }
  if (change.urgency !== undefined && change.urgency !== before.urgency) {
    out.push(`how soon (${TC_REFERRAL_URGENCY_LABELS[before.urgency]} → ${TC_REFERRAL_URGENCY_LABELS[change.urgency]})`);
  }
  if (change.reason !== undefined && change.reason !== before.reason) out.push("reason");
  if (change.teeth !== undefined && JSON.stringify(change.teeth) !== JSON.stringify(before.teeth)) out.push("teeth");
  if (change.doctorNote !== undefined && (change.doctorNote || null) !== (before.doctorNote ?? null)) {
    out.push("doctor's note");
  }
  if (change.patientReason !== undefined && (change.patientReason || null) !== (before.patientReason ?? null)) {
    out.push("reason in plain words");
  }
  return out;
}

/**
 * The checkout sidebar's chip (item 50's placeholder goes live): what this
 * checkout's referral, if any, is waiting on. Cancelled ones do not count.
 */
export type TcReferralChip =
  | "none"
  | "staged"
  | "pending_signoff"
  | "approved"
  | "sent"
  | "acknowledged"
  | "patient_seen"
  | "closed"
  | "declined";

export const TC_REFERRAL_CHIP_LABELS: Record<TcReferralChip, string> = {
  none: "None",
  staged: "Staged",
  pending_signoff: "Pending Dr. sign-off",
  approved: "Approved",
  sent: TC_REFERRAL_STATUS_LABELS.sent,
  acknowledged: TC_REFERRAL_STATUS_LABELS.acknowledged,
  patient_seen: TC_REFERRAL_STATUS_LABELS.patient_seen,
  closed: TC_REFERRAL_STATUS_LABELS.closed,
  declined: "Declined",
};

/**
 * The newest live referral and its chip, so a compact surface can show the
 * same received / scheduled signals beside it. null when there is none. The
 * chip names the REAL status: everything past approval used to read
 * "Approved", so a referral the specialist had already received looked
 * unsent. Pure.
 */
export function referralChipTop<R extends { status: TcReferralStatus; createdAt: string }>(
  referrals: readonly R[],
): { chip: Exclude<TcReferralChip, "none">; referral: R } | null {
  const live = referrals
    .filter((r) => r.status !== "cancelled")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const top = live[0];
  if (!top || top.status === "cancelled") return null;
  return { chip: top.status === "draft" ? "staged" : top.status, referral: top };
}

/** The chip for a set of referrals (newest wins). Pure. */
export function referralChipFor(
  referrals: readonly { status: TcReferralStatus; createdAt: string }[],
): TcReferralChip {
  return referralChipTop(referrals)?.chip ?? "none";
}

/** The honest line under an approved referral, until sending exists. */
export const REFERRAL_READY_TO_SEND_COPY = "Ready to send — sending ships in a later update.";

// ── R5: referral email send ─────────────────────────────────────────────────

/** POST /api/tc/referrals/:id/send — no body. Everything is derived server-side. */
export const TcReferralSendRequest = z.object({}).strict();
export type TcReferralSendRequest = z.infer<typeof TcReferralSendRequest>;

/**
 * R5b: what happened to the patient's notification email, once the letter
 * went out. Never changes what the send reports: the specialist send is the
 * send, and this rides beside it.
 */
export const TcReferralPatientEmailOutcome = z.object({
  status: z.enum(["sent", "skipped", "failed"]),
  message: z.string(),
});
export type TcReferralPatientEmailOutcome = z.infer<typeof TcReferralPatientEmailOutcome>;

/** What a send (or the auto-send after an approval) did. */
export const TcReferralSendOutcome = z.object({
  status: z.enum(["sent", "failed", "conflict", "skipped"]),
  /** The honest sentence: why it failed, or where it went. */
  message: z.string(),
  code: z.string().nullable(),
  /** R5b: only on a `sent` outcome. Absent from an older server. */
  patientEmail: TcReferralPatientEmailOutcome.optional(),
});
export type TcReferralSendOutcome = z.infer<typeof TcReferralSendOutcome>;

/** The line under an approved referral once email is switched on for the office. */
export const REFERRAL_READY_TO_EMAIL_COPY = "Approved — ready to email to the specialist.";

/** Why the Send button is disabled when the directory row has no email. Exactly as the PM wrote it. */
export const REFERRAL_NO_EMAIL_COPY =
  "No email on file — add it in Settings → Referrals, or mark sent outside the app";

/** The disabled-button sentence for each reason email cannot go out. */
export const REFERRAL_EMAIL_UNAVAILABLE_COPY: Record<TcReferralEmailUnavailable, string> = {
  switched_off: "Email sending is switched off for the practice right now.",
  not_configured: "Email sending is not connected yet.",
  office_not_configured: "This office has no referral sending address set up yet.",
};

/** R5c: the `office_not_configured` sentence once the server says which detail is missing. */
export const REFERRAL_EMAIL_MISSING_COPY: Record<TcReferralEmailMissing, string> = {
  reply_to:
    "This office has no reply-to address for referral email yet — an admin or office manager can set one in Settings → Email identity.",
  sending_address: "This office has no referral sending address set up yet (the platform sets that up).",
};

function unavailableCopy(email: {
  unavailable: TcReferralEmailUnavailable;
  missing?: TcReferralEmailMissing[];
}): string {
  const missing = email.missing;
  if (email.unavailable !== "office_not_configured" || !missing || missing.length === 0) {
    return REFERRAL_EMAIL_UNAVAILABLE_COPY[email.unavailable];
  }
  // Sending address first: the platform's gap, and the reply-to is moot without it.
  return TcReferralEmailMissing.options
    .filter((k) => missing.includes(k))
    .map((k) => REFERRAL_EMAIL_MISSING_COPY[k])
    .join(" ");
}

/**
 * Should this approved referral offer Send, and if not, why not? Pure — the
 * server re-checks everything at the click.
 */
export function referralSendBlocker(
  r: Pick<TcReferral, "status" | "specialistEmail" | "sendProblem">,
  email:
    | { enabled: boolean; unavailable: TcReferralEmailUnavailable | null; missing?: TcReferralEmailMissing[] }
    | null
    | undefined,
): string | null {
  if (r.status !== "approved") return "Only an approved referral can be emailed.";
  if (!email || !email.enabled) return "Referral email is not switched on for this office.";
  if (r.sendProblem && r.sendProblem.kind === "conflict") {
    return "This referral was already emailed but could not be marked sent. Check with the specialist, then mark it sent.";
  }
  if (email.unavailable) return unavailableCopy({ unavailable: email.unavailable, missing: email.missing });
  if (!r.specialistEmail) return REFERRAL_NO_EMAIL_COPY;
  return null;
}

/** GET /api/tc/referrals/signoff/summary — the nav badge and the arrival alert. */
export const TcReferralSignoffSummary = z.object({
  success: z.literal(true),
  office: OfficeKeySchema,
  enabled: z.boolean(),
  waiting: z.number().int().nonnegative(),
  newest: z
    .object({ referralId: z.string().uuid(), patientName: z.string(), at: z.string() })
    .nullable(),
});
export type TcReferralSignoffSummary = z.infer<typeof TcReferralSignoffSummary>;

// ── R4 (item 55): attachments ───────────────────────────────────────────────

/** One attached file, as the API returns it. The storage key never leaves the server. */
export const TcReferralAttachment = z.object({
  attachmentId: z.string().uuid(),
  referralId: z.string().uuid(),
  fileName: z.string(),
  contentType: z.enum(TC_REFERRAL_ATTACHMENT_TYPES),
  sizeBytes: z.number().int().positive(),
  uploadedBy: z.string(),
  uploadedAt: z.string(),
  /**
   * SP-1b: 'specialist_page' = sent by the specialist from the secure page —
   * an EXTERNAL file, only ever downloaded (never opened inline). Absent on
   * an older answer = 'staff'.
   */
  source: TcReferralAttachmentSource.default("staff"),
});
export type TcReferralAttachment = z.infer<typeof TcReferralAttachment>;

/** SP-1b: the files staff attached (R4's cap counts these only). Pure. */
export function staffAttachments<T extends { source?: TcReferralAttachmentSource }>(files: readonly T[]): T[] {
  return files.filter((f) => (f.source ?? "staff") === "staff");
}

/** SP-1b: the files the specialist sent from the secure page. Pure. */
export function specialistAttachments<T extends { source?: TcReferralAttachmentSource }>(files: readonly T[]): T[] {
  return files.filter((f) => f.source === "specialist_page");
}

/** The helper text under the upload zone — exactly as the PM specified. */
export const REFERRAL_ATTACHMENT_HINT = "Press Win+Shift+S to snip the X-ray, then drag it here.";

/**
 * The client's courtesy pre-check — the SERVER decides (by the bytes). Says
 * why a file will not be accepted, or null. Pure.
 */
export function attachmentProblem(
  file: { type: string; size: number; name: string },
  alreadyChosen: number,
): string | null {
  if (alreadyChosen >= TC_REFERRAL_ATTACHMENT_MAX_FILES) {
    return `A referral can carry at most ${TC_REFERRAL_ATTACHMENT_MAX_FILES} files.`;
  }
  if (!(TC_REFERRAL_ATTACHMENT_TYPES as readonly string[]).includes(file.type)) {
    return `${file.name || "That file"} isn't an image or a PDF.`;
  }
  if (file.size <= 0) return `${file.name || "That file"} is empty.`;
  if (file.size > TC_REFERRAL_ATTACHMENT_MAX_BYTES) {
    return `${file.name || "That file"} is larger than ${TC_REFERRAL_ATTACHMENT_MAX_BYTES / 1024 / 1024} MB.`;
  }
  return null;
}
