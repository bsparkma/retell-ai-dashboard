/**
 * The hygiene module's shared contract — zod first, types derived.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ONE SOURCE OF TRUTH, AND WHICH DIRECTION IT POINTS
 * ═════════════════════════════════════════════════════════════════════════════
 * Every shape below is declared as a zod schema and its TypeScript type is
 * `z.infer` of that schema — never the other way round. A hand-written
 * `interface` beside a schema is two declarations that can disagree, and the
 * direction they disagree in is a runtime value the compiler already promised
 * could not exist.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHERE THIS IS ENFORCED, AND WHERE IT DELIBERATELY IS NOT (H1 slice 1)
 * ═════════════════════════════════════════════════════════════════════════════
 * The CLIENT parses every /api/hyg response through `HygDayResponse` before a
 * component sees it, so a backend that drifts from this file is a visible,
 * localised failure at the boundary rather than an `undefined` three components
 * deep.
 *
 * THE BACKEND NOW EXECUTES THESE SCHEMAS TOO (H1 slice 2). It is CommonJS with
 * no build step, so it reaches them through a COMMITTED esbuild bundle —
 * backend/hyg/contract.gen.cjs, built from backend/hyg/contract.entry.ts, the
 * same mechanism TC has used since its slice 3. Slice 1 deliberately shipped
 * without it: its whole request surface was two query params, and a second
 * 650KB bundle to validate two strings was not worth doubling a known-fragile
 * byte-compare guard.
 *
 * Slice 2 flipped that trade, because slice 2 introduces request BODIES and
 * those bodies become chart writes one slice later. A body is exactly where a
 * client and a server most need the same schema, and "the client validated it"
 * is not a statement the server may rely on — see the REQUEST BODIES section
 * below. Regenerate the bundle whenever this file changes; the drift guard is
 * new-dashboard/tests/hyg-contract-bundle.test.ts and a stale bundle is a red
 * build rather than a discovery.
 */
import { z } from "zod";
import { OfficeKeySchema, type OfficeKey } from "../officeKey";

// The auto-note vocabulary lives in its own file and is imported here, ONE
// DIRECTION ONLY: the slip needs to know what a visit type and a graded row
// are; noteTemplates.ts knows nothing about slips. It is deliberately NOT
// re-exported from here — `backend/hyg/contract.entry.ts` exports both files
// side by side, and exporting a name twice is an esbuild error rather than a
// convenience.
import {
  emptyNoteField,
  NoteFieldSchema,
  SrpQuadsSchema,
  srpQuadsProblem,
  VisitTypeSchema,
  VisitTypeSourceSchema,
  type NoteField,
} from "./noteTemplates";
// The ortho screening (item 33). Imported one direction only and NOT
// re-exported: backend/hyg/contract.entry.ts exports orthoScreening.ts beside
// this file, and exporting a name twice is an esbuild error.
import { OrthoScreeningSchema } from "./orthoScreening";
// Slice 2a/2b's existing treatment. Imported one direction only, NOT re-exported,
// for the same reason: the entry exports existingTx.ts beside this file.
import { ExistingTxDispositionSchema, ExistingTxSaveResponseSchema } from "./existingTx";

// ─────────────────────────────────────────────────────────────────────────────
// Offices
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The frozen internal office keys, mirroring backend/routes/hyg/helpers.js.
 *
 * `valley` is internally the Fort Smith office branded Riley; the KEY stays
 * frozen even though the office is not called Valley any more, because it is a
 * database identity rather than a label. `unknown` is deliberately absent: it
 * has no Open Dental database, so it is not somewhere a day can be read from.
 */
// MT-2b3: the FORMAT only (shared/officeKey.ts). Which keys are offices is the
// server's call, per session tenant (backend/platform/officeGate.js), so there
// is no OFFICE_IDS list here any more.
export const OfficeIdSchema = OfficeKeySchema;
export type OfficeId = OfficeKey;

export function isOfficeId(value: unknown): value is OfficeId {
  return OfficeIdSchema.safeParse(value).success;
}

/**
 * THE ZONE THE OFFICE DAY IS COUNTED IN. Not the device's, and not UTC.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY A CONSTANT AND NOT THE BROWSER'S OWN CLOCK
 * ═════════════════════════════════════════════════════════════════════════════
 * "Which day is it?" is a question about a PRACTICE, not about whoever is
 * holding the iPad. Both practices are US Central and always have been, so the
 * schedule for "today" is a Central calendar date even when it is read from a
 * laptop in another zone, an iPad whose clock is wrong, or a CI runner on UTC.
 *
 * The browser-local version of this was wrong in both directions and only for
 * a few hours a day, which is the worst way for a date to be wrong: a device
 * EAST of Central shows tomorrow's schedule late in the evening, one WEST
 * shows yesterday's after midnight, and both look completely normal.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * IT MIRRORS THE BACKEND, AND A TEST SAYS SO
 * ═════════════════════════════════════════════════════════════════════════════
 * The server side of this is `OFFICE_TIMEZONE`, whose default lives in
 * `backend/config/hygWarm.js` as `DEFAULT_TIMEZONE` — the same zone the 07:45
 * warm reads its schedule in. This constant cannot read an env var, so it is
 * the one place the two could drift; `backend/config/hygWarm.test.js` asserts
 * they are equal, so a change to one without the other is a red build rather
 * than a Day View that quietly disagrees with the job that warmed it.
 *
 * If a practice ever opens outside Central this stops being a constant and
 * becomes a per-office field on the day response. It is not one yet because
 * pretending to support something untested is worse than saying Central.
 */
export const OFFICE_TIME_ZONE = "America/Chicago";

// ─────────────────────────────────────────────────────────────────────────────
// Treatment vocabulary
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ⚠️ PRIORITY AND CATEGORY ARE DIFFERENT AXES. ⚠️
 *
 * Priority answers "how soon"; category answers "what kind of dentistry". They
 * have almost collided once already: the prototype's `TreatmentCategory`
 * contains `"Cosmetic"`, and Beau's real priority vocabulary contains
 * `"cosmetic"`. A cosmetic veneer is a Cosmetic-category item; a cosmetic
 * PRIORITY is a statement that it can wait. Letting one flow into the other
 * would put "this can wait" on a chart because somebody picked a category.
 *
 * Two things stop that, and neither is the casing:
 *   - `hyg-contract.test.ts` asserts the two vocabularies are disjoint
 *     CASE-INSENSITIVELY, so lowercasing the category union later — the
 *     obvious future tidy-up — fails the build instead of opening the hole.
 *   - The same file carries a type-level assertion that neither union is
 *     assignable to the other.
 */

/**
 * How soon this needs doing — Beau's ruling, and the words his offices already
 * use out loud.
 *
 * THIS REPLACES THE PROTOTYPE'S P1–P4 ENTIRELY. P1–P4 does not ship. The
 * prototype also carried a second, parallel scale (Routine / Soon / Urgent) for
 * the TC handoff; one vocabulary, this one, is what a hygienist says and what
 * the slip prints.
 *
 * "Watch" is NOT here. It is a STATUS — the item exists and nobody is doing
 * anything about it yet — and it already lives in `TreatmentStatus`. A watch
 * with an urgency would be two contradictory sentences on one row.
 */
export const TreatmentPrioritySchema = z.enum(["urgent", "preventative", "cosmetic", "holding"]);
export type TreatmentPriority = z.infer<typeof TreatmentPrioritySchema>;

/**
 * "HOLDING" IS NOT AN URGENCY — Beau's ruling.
 *
 * It marks an alternative or secondary option to the proposed treatment (a
 * bridge held as the alternative to the proposed implant). So a holding item
 * NEVER raises, and never determines, the urgency of a visit, a checkout card
 * or a TC case: every visit-level priority is computed from the non-holding
 * items only, and a visit whose items are all holding reads exactly as a visit
 * with no items. It is an ITEM-level value only — no visit-level field ever
 * holds it. Last in the order, so it sorts after the three real urgencies.
 */
export const HOLDING_PRIORITY = "holding" as const satisfies TreatmentPriority;

/** Whether this item counts toward a visit's urgency (every value but holding). */
export function countsTowardUrgency(priority: TreatmentPriority): boolean {
  return priority !== HOLDING_PRIORITY;
}

/** Display order and labels, so no screen invents its own. */
export const TREATMENT_PRIORITY_LABELS: Record<TreatmentPriority, string> = {
  urgent: "Urgent",
  preventative: "Preventative",
  cosmetic: "Cosmetic",
  holding: "Holding",
};

/**
 * What kind of dentistry this is. The prototype's union, unchanged — it feeds
 * `deriveCategory` below, which is what removes the manual category pick from
 * the TC handoff.
 */
export const TreatmentCategorySchema = z.enum([
  "Restorative",
  "Endo",
  "Surgery",
  "Perio",
  "Prosth",
  "Ortho",
  "Cosmetic",
  "Other",
]);
export type TreatmentCategory = z.infer<typeof TreatmentCategorySchema>;

/**
 * Where an item is in its life, independent of both axes above.
 *
 * `watch` lives HERE and only here. See the priority note.
 */
export const TreatmentStatusSchema = z.enum(["proposed", "watch", "confirmed", "scheduled"]);
export type TreatmentStatus = z.infer<typeof TreatmentStatusSchema>;

/** Tooth surfaces as a PERIO chart names them (six sites per tooth). */
export const ToothSurfaceSchema = z.enum(["DB", "B", "MB", "DL", "L", "ML"]);
export type ToothSurface = z.infer<typeof ToothSurfaceSchema>;

/**
 * Tooth surfaces as a RESTORATIVE plan names them (MOD, MOB, …).
 *
 * A separate union from `ToothSurface` on purpose: "B" means the same face in
 * both, but the SETS are different and a perio site code is not a valid
 * restoration surface. Merging them would let "ML" reach a composite.
 */
export const ToothSurfaceLabelSchema = z.enum(["M", "O", "D", "B", "L"]);
export type ToothSurfaceLabel = z.infer<typeof ToothSurfaceLabelSchema>;

/**
 * The diagnosis shorthand from the paper routing slip, verbatim. These are the
 * letters already written by hand on the slip every day; the app's job is to
 * accept them, not to improve them.
 */
export const DxCodeSchema = z.enum([
  "I", "D", "RD", "XD", "E", "AB", "EXCR", "FX", "CR", "PAIN",
  "RCT", "MISS", "OM", "N", "LF", "SAP", "AT", "OH", "UE", "GR",
]);
export type DxCode = z.infer<typeof DxCodeSchema>;

export const DX_LABELS: Record<DxCode, string> = {
  I: "Incipient lesion",
  D: "Decay",
  RD: "Recurrent decay",
  XD: "Extensive decay",
  E: "Existing defective restoration",
  AB: "Abscess",
  EXCR: "Existing crack",
  FX: "Fracture",
  CR: "Cracked tooth",
  PAIN: "Pain / sensitivity",
  RCT: "Needs root canal treatment",
  MISS: "Missing tooth",
  OM: "Open margin",
  N: "Necrosis",
  LF: "Leaking filling",
  SAP: "Symptomatic apical periodontitis",
  AT: "Attrition",
  OH: "Poor oral hygiene",
  UE: "Unesthetic",
  GR: "Gingival recession",
};

/** Why the patient might say yes — the other half of the paper slip. */
export const MotivationCodeSchema = z.enum([
  "FF", "R", "esthetic", "pain", "function", "insurance", "other",
]);
export type MotivationCode = z.infer<typeof MotivationCodeSchema>;

export const MOTIVATION_LABELS: Record<MotivationCode, string> = {
  FF: "Failing filling",
  R: "Patient request",
  esthetic: "Esthetic concern",
  pain: "Pain",
  function: "Function",
  insurance: "Insurance renewal / benefit",
  other: "Other",
};

/**
 * The category a TC handoff is filed under. A SMALLER vocabulary than
 * `TreatmentCategory` — a treatment coordinator's pipeline does not distinguish
 * endo from surgery, and `deriveCategory` below is what folds one into the other.
 */
export const HandoffCategorySchema = z.enum([
  "Restorative", "Perio", "Ortho", "Cosmetic", "Implant", "Other",
]);
export type HandoffCategory = z.infer<typeof HandoffCategorySchema>;

/**
 * One thing a hygienist proposes. The unit the Router produces, the slip
 * prints, the Findings tab reads and the TC handoff carries — ONE list on the
 * visit, not four.
 *
 * `teeth` is either a list of universal tooth numbers or the literal "mouth"
 * for something that has no tooth (oral hygiene instruction, a whitening
 * consult). Modelling "whole mouth" as an empty array would make "no teeth
 * selected yet" and "this is a whole-mouth item" the same value.
 */
export const TreatmentItemSchema = z.object({
  id: z.string().min(1),
  teeth: z.union([z.array(z.number().int()), z.literal("mouth")]),
  /** e.g. "Comp", "Crown", "RC", "EX", "IMP", "Ortho", "Aligners". */
  code: z.string().min(1),
  category: TreatmentCategorySchema,
  surfaces: z.array(ToothSurfaceLabelSchema).optional(),
  dx: z.array(DxCodeSchema),
  dxNote: z.string().optional(),
  priority: TreatmentPrioritySchema,
  motivation: z.array(MotivationCodeSchema),
  motivationNote: z.string().optional(),
  status: TreatmentStatusSchema,
  crownType: z.enum(["initial", "replacement"]).optional(),
  prosthesis: z
    .object({ newOrReplacement: z.enum(["new", "replacement"]), years: z.string().optional() })
    .optional(),
  scheduleNext: z.boolean(),
  note: z.string().optional(),
  photos: z.array(z.string()),
  /** Free-form markers, e.g. "post-ortho". */
  tags: z.array(z.string()).optional(),
  createdBy: z.string(),
  createdAt: z.string(),
});
export type TreatmentItem = z.infer<typeof TreatmentItemSchema>;

/**
 * Which handoff category wins when a visit proposes several kinds of work.
 *
 * Ortho first because an ortho case is a different conversation from everything
 * else on this list; Implant next because it is the one restorative case a
 * treatment coordinator preps differently. `Other` is last and is the answer
 * for an empty list — a visit that proposed nothing has no category, and
 * guessing "Restorative" for it would put an empty case in a real queue.
 */
const HANDOFF_CATEGORY_PRIORITY: HandoffCategory[] = [
  "Ortho",
  "Implant",
  "Restorative",
  "Cosmetic",
  "Perio",
  "Other",
];

/**
 * One treatment item's category → the handoff category it contributes.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * EXHAUSTIVE, SO A NEW CATEGORY CANNOT FALL THROUGH
 * ═════════════════════════════════════════════════════════════════════════════
 * The version ported from the prototype was an if/else chain that handled
 * Prosth, Endo, Surgery, Cosmetic, Ortho and Perio — and **never plain
 * `"Restorative"`**, which fell to the else and became `"Other"`. Beau's first
 * real handoff was four Restorative items and went to TC as **Category: Other**.
 *
 * A `switch` with no `default`, over a union, is checked by TypeScript: the
 * function's declared return type makes a missing branch a compile error rather
 * than a silent "Other". That is the property this rewrite is for — the bug was
 * not a typo, it was a shape that let a case go missing.
 *
 * `Other` survives for exactly two things: the `Other` CATEGORY itself, and the
 * empty list, which `deriveCategory` handles before it gets here.
 */
function handoffCategoryFor(item: TreatmentItem): HandoffCategory {
  switch (item.category) {
    case "Prosth":
      // An implant is the one restorative case a treatment coordinator preps
      // differently, and the CODE is what distinguishes it.
      return item.code === "IMP" || item.code === "Mini" ? "Implant" : "Restorative";
    case "Restorative":
      // THE MISSING BRANCH. Four fillings are a restorative case.
      return "Restorative";
    case "Endo":
    case "Surgery":
      // Folded in: a TC's pipeline does not distinguish endo from surgery.
      return "Restorative";
    case "Cosmetic":
      return "Cosmetic";
    case "Ortho":
      return "Ortho";
    case "Perio":
      return "Perio";
    case "Other":
      return "Other";
  }
}

/**
 * The single handoff category that best represents a set of treatment items.
 *
 * It is what removes the manual category pick from the handoff: a hygienist has
 * already said what each item IS, and asking her to also classify the visit is
 * asking the same question twice and accepting two answers.
 */
export function deriveCategory(items: readonly TreatmentItem[]): HandoffCategory {
  // An empty list has no category, and guessing "Restorative" for it would put
  // an empty case in a real queue. This is the ONLY place "Other" means "we do
  // not know" rather than "the Other category".
  if (items.length === 0) return "Other";
  const present = new Set<HandoffCategory>();
  for (const item of items) present.add(handoffCategoryFor(item));
  return HANDOFF_CATEGORY_PRIORITY.find((c) => present.has(c)) ?? "Other";
}

// ─────────────────────────────────────────────────────────────────────────────
// Staged writes — the "nothing writes automatically" model
// ─────────────────────────────────────────────────────────────────────────────

/**
 * What a staged write is FOR. Kept from the prototype as a contract rather than
 * as mock data: slice 2 turns this into rows in `hyg_staged_write`, and slice 3
 * turns `Sending` into a real Open Dental call.
 */
export const StagedWriteKindSchema = z.enum(["router", "perio", "note", "tc-handoff"]);
export type StagedWriteKind = z.infer<typeof StagedWriteKindSchema>;

/**
 * The lifecycle, and the reason this module has one at all.
 *
 * Draft → Staged → Sending → Written | Failed. `Written` is only ever reached
 * after a READ-BACK confirms the write landed — the platform's honest-states
 * rule, and the reason RCM's drain reads a chart after posting to it. A failed
 * send never looks sent.
 *
 * `Amending` (item 13) is perio's alone: a chart that IS in Open Dental, being
 * edited for a correction. It is client-mutable like `Draft`, and nothing in
 * Open Dental changes while a chart sits in it — the correction is written as a
 * new exam, verified, and only then does the old exam go. A procnote can never
 * be amended this way: notes are physically append-only in Open Dental, perio
 * measurements are not.
 */
export const StagedWriteStateSchema = z.enum([
  "Draft",
  "Staged",
  "Sending",
  "Written",
  "Failed",
  "Amending",
]);
export type StagedWriteState = z.infer<typeof StagedWriteStateSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/hyg/day
// ─────────────────────────────────────────────────────────────────────────────

/**
 * WHICH appointments a day read is being asked to serve.
 *
 * `hygiene` — the default. Only the hygiene appointments, and therefore only
 *   their patients: the Open Dental identity fan-out is one request per
 *   distinct patient against a throttled shared credential, and a hygienist
 *   looking at a hygiene day should not pay for the doctors' patients.
 * `all` — the whole day, including the doctor columns. The "Show full day"
 *   path, and it pays its own cost.
 *
 * ⚠️ THE FILTER IS THE APPOINTMENT'S OWN `isHygiene`, NEVER THE CHAIR'S. ⚠️
 * A hygiene appointment can sit in a doctor's operatory on an overflow day
 * (H0 §5, and the reason HygAppointment carries both flags). Filtering on the
 * chair would silently drop that patient from the hygienist's day, which is the
 * failure this whole screen is written against.
 *
 * An appointment whose `isHygiene` is NULL — Open Dental did not say — is
 * SERVED under the hygiene scope. "We could not tell" is not "no", and hiding
 * an unclassified visit is the same silent loss with an extra step.
 */
export const HygDayScopeSchema = z.enum(["hygiene", "all"]);
export type HygDayScope = z.infer<typeof HygDayScopeSchema>;

export const HYG_DAY_SCOPES = HygDayScopeSchema.options;

/**
 * Whether a flag on a card is a real answer or an unasked question.
 *
 * `od` — we asked Open Dental; the value is true, false, or null because the
 *        patient record could not be read.
 * `not_read` — this slice does not read this flag at all. The value can only be
 *        null, and a screen must not render it as "no".
 */
export const FlagSourceSchema = z.enum(["od", "not_read"]);
export type FlagSource = z.infer<typeof FlagSourceSchema>;

/**
 * The chairside flags, EVERY ONE NULLABLE.
 *
 * A null is "unknown", and unknown is a third state the UI must render as such.
 * "This patient does not need premedication" and "we could not find out" are
 * different sentences, and a screen a hygienist reads before putting
 * instruments in someone's mouth is the last place to conflate them.
 */
export const HygDayFlagsSchema = z.object({
  premed: z.boolean().nullable(),
  medicalAlerts: z.boolean().nullable(),
  allergies: z.boolean().nullable(),
  lastPerioDate: z.string().nullable(),
  xraysDue: z.boolean().nullable(),
  examNeeded: z.boolean().nullable(),
  openTcCase: z.boolean().nullable(),
});
export type HygDayFlags = z.infer<typeof HygDayFlagsSchema>;

/**
 * WHY A CARD HAS NO NAME ON IT. Four different answers, and a screen that drew
 * them all the same way would be wrong about three of them.
 *
 * `resolved` — the patient record was read. `patientName` may STILL be null, if
 *   Open Dental held neither half of a name. That is an answer.
 * `pending` — not asked yet. The fill is on its way; the card says so, and it
 *   is the only one of the four that changes on its own.
 * `unavailable` — asked, and Open Dental would not answer. Waiting will not
 *   help, and a card that kept spinning would imply it might.
 * `no_patient` — the appointment carries no PatNum at all: a blockout, or a row
 *   nobody was attached to. There is nobody to name, which is not a failure.
 */
export const HygIdentityStateSchema = z.enum([
  "resolved",
  "pending",
  "unavailable",
  "no_patient",
]);
export type HygIdentityState = z.infer<typeof HygIdentityStateSchema>;

/** One chair. */
export const HygOperatorySchema = z.object({
  opNum: z.number().int(),
  name: z.string().nullable(),
  abbrev: z.string().nullable(),
  isHygiene: z.boolean().nullable(),
  itemOrder: z.number().int().nullable(),
});
export type HygOperatory = z.infer<typeof HygOperatorySchema>;

/** One appointment on the day. */
export const HygAppointmentSchema = z.object({
  aptNum: z.number().int().nullable(),
  /**
   * MEANINGLESS WITHOUT `office`. PatNum numbering restarts in every Open
   * Dental database: 7115 is the valley test patient and a different, real
   * person in roland. Nothing may carry one of these without the office beside it.
   */
  patNum: z.number().int().nullable(),
  /**
   * WHY the name and the flags are or are not here. See HygIdentityStateSchema
   * — `patientName: null` alone cannot tell "still loading" from "we asked and
   * could not read it", and those want different words on a card.
   */
  identity: HygIdentityStateSchema,
  /** Null when the patient record could not be read. Never "Unknown Patient". */
  patientName: z.string().nullable(),
  /** Open Dental local time, `YYYY-MM-DD HH:mm:ss`. Not a UTC instant. */
  start: z.string().nullable(),
  /** Null when the appointment carries no Pattern. Never a fabricated 30. */
  lengthMin: z.number().int().nullable(),
  opNum: z.number().int().nullable(),
  opName: z.string().nullable(),
  /** The APPOINTMENT's own hygiene flag — authoritative for "is this a hygiene visit". */
  isHygiene: z.boolean().nullable(),
  /** The CHAIR's hygiene flag. Can disagree with the above; both are carried. */
  opIsHygiene: z.boolean().nullable(),
  provNum: z.number().int().nullable(),
  provHyg: z.number().int().nullable(),
  providerName: z.string().nullable(),
  apptTypeLabel: z.string().nullable(),
  /**
   * The RESOLVED confirmation string Open Dental ships beside the DefNum
   * ("Confirmed", "In Treatment Room"). The DefNum itself is per-office and is
   * deliberately not in this contract — nothing may compare one across offices.
   */
  confirmedStatus: z.string().nullable(),
  aptStatus: z.string().nullable(),
  isNewPatient: z.boolean().nullable(),
  flags: HygDayFlagsSchema,
});
export type HygAppointment = z.infer<typeof HygAppointmentSchema>;

/**
 * Something the server could not fetch — in words a screen can render, and in
 * the transport's own words underneath.
 *
 * `message` is what a hygienist reads and acts on. `detail` is the status or
 * the timeout Open Dental gave, which is what whoever she calls needs. A screen
 * that carried only one of them would turn the other into a guess, and "it
 * fails at times" is precisely the bug report that costs a day to reproduce.
 *
 * `detail` carries no PHI: it is a status line, never a body.
 */
export const HygWarningSchema = z.object({
  resource: z.string(),
  message: z.string(),
  detail: z.string().nullable(),
});
export type HygWarning = z.infer<typeof HygWarningSchema>;

/**
 * What one day read COST, in counts and milliseconds.
 *
 * Never a PatNum and never a name — a cost summary must not become a list of
 * who was seen. It is in the response rather than only in the log so a
 * before/after can be measured with one request instead of a log query, which
 * is the difference between "it should be faster" and a number.
 *
 * `patientsRequested = patientCacheHits + patientCacheDeduped + odPatientReads`
 * always holds, so cache MISSES need no field of their own: they are exactly
 * `odPatientReads`. Open Dental throttles at one request per second per
 * credential, so `odListReads + odPatientReads` is very close to the wall clock
 * in seconds.
 */
export const HygDayStatsSchema = z.object({
  /** Requests spent on list endpoints — appointments, operatories, types, providers. */
  odListReads: z.number().int(),
  /** `GET /patients/{PatNum}` requests actually issued. One second each. */
  odPatientReads: z.number().int(),
  /** Distinct patients this day needed named, after the fan-out cap. */
  patientsRequested: z.number().int(),
  /** Answered from a fresh cached record — no Open Dental request at all. */
  patientCacheHits: z.number().int(),
  /** Collapsed into an identical read already in flight — also no request. */
  patientCacheDeduped: z.number().int(),
  durationMs: z.number().int(),
  /**
   * Wall clock per PHASE — `appointments`, `operatories`, `labels`,
   * `identities`. A total says the day was slow; these say which read was, and
   * that is the difference between a measurement and a feeling.
   *
   * Optional because the fill endpoint reports the same stats shape without
   * phases: it has only one.
   */
  phaseMs: z.record(z.string(), z.number().int()).optional(),
});
export type HygDayStats = z.infer<typeof HygDayStatsSchema>;

/**
 * A successful day.
 *
 * `success: true` and an empty `appointments` means, and only means, that
 * nobody is booked. Every way of failing to know is a non-2xx with a code — see
 * `HygErrorSchema` and backend/routes/hyg/day.js.
 */
export const HygDayResponseSchema = z.object({
  success: z.literal(true),
  office: OfficeIdSchema,
  officeName: z.string(),
  date: z.string(),
  operatories: z.array(HygOperatorySchema),
  appointments: z.array(HygAppointmentSchema),
  warnings: z.array(HygWarningSchema),
  flagSources: z.record(z.string(), FlagSourceSchema),
  excludedByStatus: z.number().int(),
  /** Which appointments this read was asked to serve. See HygDayScopeSchema. */
  scope: HygDayScopeSchema,
  /**
   * Appointments Open Dental returned for this date that this SCOPE did not
   * serve — the doctors' columns, under the hygiene lens.
   *
   * Distinct from `excludedByStatus`, which counts rows that are not visits at
   * all (broken, unscheduled, planned). Both are reported rather than silently
   * dropped, so "where did my 2pm doctor visit go" has an answer instead of
   * being a mystery.
   *
   * These appointments carry no PatNum, no name and no audit row: a patient
   * this response did not serve was not disclosed.
   */
  excludedByScope: z.number().int(),
  /** The SCHEDULE is incomplete — an appointment is missing from this payload. */
  truncated: z.boolean(),
  /** Every appointment is here; some carry no name. A different fact. */
  patientNamesTruncated: z.boolean(),
  /**
   * How many appointments are still waiting for a name.
   *
   * `GET /day` resolves identities from the patient cache only, so the schedule
   * paints in list-read time; this is what is left for `GET /day/identities` to
   * fetch. The client asks again while this is FALLING and stops when it is
   * not, which is what keeps a patient Open Dental will never answer for from
   * becoming a spinner nobody can end.
   */
  identitiesPending: z.number().int(),
  /** What this read cost. See HygDayStatsSchema. */
  stats: HygDayStatsSchema,
});
export type HygDayResponse = z.infer<typeof HygDayResponseSchema>;

/** One patient's identity, as the fill returns it. */
export const HygIdentitySchema = z.object({
  patNum: z.number().int(),
  /** Still nullable: Open Dental can hold a record with neither name half. */
  patientName: z.string().nullable(),
  premed: z.boolean().nullable(),
  medicalAlerts: z.boolean().nullable(),
});
export type HygIdentity = z.infer<typeof HygIdentitySchema>;

/**
 * A batch of names for a day that has already painted.
 *
 * ⚠️ THE REQUEST NAMES NO PatNums. ⚠️ The server derives them from that day's
 * own schedule. A route that took a list would be a name-and-medical-alert
 * lookup for any patient number in the practice, which is a much larger
 * disclosure surface than "who is booked today" and one that could be walked.
 *
 * `unavailable` is not a retry list: Open Dental refused those records, and a
 * card whose name is unavailable should say so rather than keep waiting.
 */
export const HygDayIdentitiesResponseSchema = z.object({
  success: z.literal(true),
  office: OfficeIdSchema,
  date: z.string(),
  scope: HygDayScopeSchema,
  patients: z.array(HygIdentitySchema),
  /** PatNums Open Dental would not answer for. Waiting will not help. */
  unavailable: z.array(z.number().int()),
  /** Still unnamed after this batch. Zero means the day is fully named. */
  pending: z.number().int(),
  stats: HygDayStatsSchema,
});
export type HygDayIdentitiesResponse = z.infer<typeof HygDayIdentitiesResponseSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/hyg/day/progress — the day cards' pill
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One step of a visit, as a day card marks it.
 *
 * `written` is ONLY a staged write in `Written` — read back from Open Dental (or
 * a TC case id returned). Never inferred. `not_applicable` is perio with no
 * chart on the visit, or TC with no treatment to hand off — the card hides it
 * rather than drawing a step nobody owes.
 *
 * Derived server-side in backend/services/hyg/visitProgress.js.
 */
export const HygStepStateSchema = z.enum([
  "none",
  "drafting",
  "ready",
  "sending",
  "written",
  "failed",
  "not_applicable",
]);
export type HygStepState = z.infer<typeof HygStepStateSchema>;

/**
 * The one-word summary on the card's time row.
 *
 * `not_started` means there is no visit row for this appointment in CareIN —
 * it is a CLAIM the server makes. A card whose progress did not load is a
 * different fact and never borrows these words.
 */
export const HygVisitOverallSchema = z.enum([
  "not_started",
  "in_progress",
  "ready_to_send",
  "sent",
  "needs_attention",
]);
export type HygVisitOverall = z.infer<typeof HygVisitOverallSchema>;

const HygStepSchema = z.object({ state: HygStepStateSchema });

export const HygVisitProgressSchema = z.object({
  aptNum: z.number().int().positive(),
  overall: HygVisitOverallSchema,
  /** Null exactly when `overall` is `not_started`: there is no visit to mark. */
  steps: z
    .object({
      note: HygStepSchema,
      slip: HygStepSchema,
      perio: HygStepSchema,
      tc: HygStepSchema.extend({
        /** Front desk was alerted at checkout; the handoff has not landed yet. */
        checkoutAlerted: z.boolean(),
        /** The visit Send's final checkout snapshot reached the front desk. */
        checkoutFinal: z.boolean(),
      }),
    })
    .nullable(),
});
export type HygVisitProgress = z.infer<typeof HygVisitProgressSchema>;

/**
 * Progress for a set of the day's AptNums, in one office.
 *
 * NO PHI: AptNums and states. The server reads only CareIN's own hyg_* tables
 * for it and makes no Open Dental request.
 */
export const HygDayProgressResponseSchema = z.object({
  success: z.literal(true),
  office: OfficeIdSchema,
  progress: z.array(HygVisitProgressSchema),
});
export type HygDayProgressResponse = z.infer<typeof HygDayProgressResponseSchema>;

/**
 * Every refusal shape /api/hyg can return.
 *
 * `error` carries the sentence a screen shows. `code` is what it switches on.
 * MODULE_NOT_ENTITLED is the platform's own denial and arrives in `error`
 * rather than `code` (backend/middleware/tenantContext.js) — the client
 * normalises it, which is why `code` is optional here.
 */
export const HygErrorSchema = z.object({
  success: z.literal(false),
  error: z.string(),
  code: z.string().optional(),
  /** The precise odOffices reason behind an OFFICE_NOT_READY. */
  reason: z.string().optional(),
  office: z.string().optional(),
  date: z.string().optional(),
});
export type HygError = z.infer<typeof HygErrorSchema>;

/** The refusal codes slice 1 can produce, for exhaustive UI handling. */
export const HYG_ERROR_CODES = [
  "INVALID_OFFICE",
  "INVALID_DATE",
  "INVALID_APT_NUMS",
  "OFFICE_NOT_READY",
  "OD_READ_FAILED",
  "MODULE_NOT_ENTITLED",
  "FORBIDDEN",
  "AUDIT_FAILED",
  "INTERNAL_ERROR",
] as const;
export type HygErrorCode = (typeof HYG_ERROR_CODES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// The routing slip (H1 slice 2)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A yes/no a hygienist ticked. `null` — the field's absence from the slip —
 * means nobody has answered, and the two are never the same thing.
 */
export const YesNoSchema = z.enum(["yes", "no"]);
export type YesNo = z.infer<typeof YesNoSchema>;

/** Where one of the records a treatment needs currently stands. */
export const RecordStatusSchema = z.enum(["needed", "on_file", "taken_today"]);
export type RecordStatus = z.infer<typeof RecordStatusSchema>;

export const RECORD_STATUS_LABELS: Record<RecordStatus, string> = {
  needed: "Needed",
  on_file: "On file",
  taken_today: "Taken today",
};

/** Whether the doctor exam happened, is due, or is not owed today. */
export const ExamStatusSchema = z.enum(["needed_today", "completed", "not_due"]);
export type ExamStatus = z.infer<typeof ExamStatusSchema>;

export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  needed_today: "Needed today",
  completed: "Completed",
  not_due: "Not due",
};

/** The 2017 AAP staging, as the slip writes it. */
export const PerioStageSchema = z.enum([
  "health",
  "gingivitis",
  "stage_i",
  "stage_ii",
  "stage_iii",
  "stage_iv",
]);
export type PerioStage = z.infer<typeof PerioStageSchema>;

export const PERIO_STAGE_LABELS: Record<PerioStage, string> = {
  health: "Health",
  gingivitis: "Gingivitis",
  stage_i: "Stage I",
  stage_ii: "Stage II",
  stage_iii: "Stage III",
  stage_iv: "Stage IV",
};

export const PerioGradeSchema = z.enum(["a", "b", "c"]);
export type PerioGrade = z.infer<typeof PerioGradeSchema>;

/**
 * What was done in the chair today. Chip ids, so no screen invents its own.
 *
 * RETIRED IS HIDDEN, NOT DELETED (feedback round 1). `polish` is no longer
 * offered as a choice, but a slip saved before carries `"polish"` in its
 * `doneToday`, and that slip must still render the chip as picked, print it on
 * the Router and the note, and re-save it unchanged — the same rule the slip
 * schema follows for old JSON. So the option stays, marked `retired`, and the
 * form shows a retired chip ONLY on a slip that already has it.
 */
export const DONE_TODAY_OPTIONS: readonly { id: string; label: string; retired?: true }[] = [
  { id: "prophy", label: "Prophy" },
  { id: "srp-ur", label: "SRP UR" },
  { id: "srp-ul", label: "SRP UL" },
  { id: "srp-lr", label: "SRP LR" },
  { id: "srp-ll", label: "SRP LL" },
  { id: "add-pmt", label: "ADD PMT" },
  { id: "laser-ur", label: "Laser UR" },
  { id: "laser-ul", label: "Laser UL" },
  { id: "laser-ll", label: "Laser LL" },
  { id: "laser-lr", label: "Laser LR" },
  { id: "fluoride", label: "Fluoride" },
  { id: "sealants", label: "Sealants" },
  { id: "irrigation", label: "Irrigation" },
  { id: "ofi", label: "OFI" },
  // Plain chips (practice request, 2026-11): they print on the Router and the
  // note like every chip here, and do nothing else — no procedure, no staged
  // write, no Open Dental call. Their ids match no prefix a reader keys on
  // (`srp-` in tcHandoffClient's recall type, `srp-` / `laser-` in the note's
  // doneAreas lines), which hygSrpMultiQuad.test.js pins.
  { id: "d4346", label: "4346" },
  { id: "fmd", label: "FMD" },
  { id: "fine-scale", label: "Fine Scale" },
  { id: "polish", label: "Polish", retired: true },
];

/** The chips the form offers on THIS slip: every live option, plus a retired one it already has. */
export function doneTodayChoices(picked: readonly string[]): readonly { id: string; label: string; retired?: true }[] {
  return DONE_TODAY_OPTIONS.filter((o) => !o.retired || picked.includes(o.id));
}

export const XRAY_OPTIONS = ["FMX", "PANO", "BW-4", "BW-2", "PA"] as const;

// ─────────────────────────────────────────────────────────────────────────────
// PA DETAILS (hyg-pa-details-addendum)
// ─────────────────────────────────────────────────────────────────────────────

/** The X-rays-taken chip the PA details box hangs off. One spelling, here. */
export const PA_XRAY = "PA" as const satisfies (typeof XRAY_OPTIONS)[number];
export const PA_DETAILS_MAX = 1000;

/**
 * Whether this slip's PA details are LIVE: PAs is ticked under X-rays taken.
 *
 * The box is only shown while PAs is selected, and the same predicate decides
 * whether anything prints. Text typed and then left behind when PAs was
 * un-ticked stays stored (re-ticking brings it back) but reaches nothing — not
 * the note, not the slip, not the checkout card. A line about PAs on a visit
 * that took none would be a false sentence in a chart.
 */
export function paDetailsText(slip: { xrayTypes: readonly string[]; paDetails?: string } | null | undefined): string {
  if (!slip || !Array.isArray(slip.xrayTypes) || !slip.xrayTypes.includes(PA_XRAY)) return "";
  return typeof slip.paDetails === "string" ? slip.paDetails.trim() : "";
}

/** The one labeled line every surface prints, or null when there is nothing live. */
export function paDetailsLine(slip: { xrayTypes: readonly string[]; paDetails?: string } | null | undefined): string | null {
  const text = paDetailsText(slip);
  return text ? `PA details: ${text}` : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// ADDITIONAL NOTES (HN-2)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The most characters the visit's Additional notes box holds. Long enough that
 * a hygienist never feels limited; the whole note still fits well inside the
 * send's own 60,000-character check (sendVisit.PAYLOAD_SCHEMAS.note).
 */
export const ADDITIONAL_NOTES_MAX = 20000;

// ─────────────────────────────────────────────────────────────────────────────
// MEDICAL HISTORY + COLLECT AT CHECKOUT (checkout v2)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The medical-history update, as the hygienist answered it.
 *
 * ONE ANSWER, NOT TWO FIELDS: "no changes" and "these changes" exclude each
 * other, so they are one value with two shapes rather than a boolean beside a
 * text box that could both be set. `null` on the slip means nobody answered —
 * which prints NOTHING on the note (a reminder at Send, never a gate).
 */
export const MEDICAL_HISTORY_MAX = 1000;
export const MedicalHistorySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("no_changes") }).strict(),
  z.object({ status: z.literal("changes"), text: z.string().min(1).max(MEDICAL_HISTORY_MAX) }).strict(),
]);
export type MedicalHistory = z.infer<typeof MedicalHistorySchema>;

/**
 * The note's line for the answer, or null when there is none to print.
 * Whitespace-only changes text is no answer — it prints nothing.
 */
export function medicalHistoryLine(answer: MedicalHistory | null | undefined): string | null {
  if (!answer) return null;
  if (answer.status === "no_changes") return "Medical history: reviewed, no changes";
  const text = answer.text.trim();
  return text ? `Medical history update: ${text}` : null;
}

/**
 * What the patient must pay for at the desk on the way out. A fixed set the
 * front desk recognises, plus free text for anything else.
 */
export const COLLECT_AT_CHECKOUT_OPTIONS = [
  { id: "sealant", label: "Sealant" },
  { id: "fl2", label: "Fl2" },
  { id: "whitening_gel", label: "Whitening gel" },
  { id: "mouthwash", label: "Mouthwash" },
  { id: "fl2_toothpaste", label: "Fl2 toothpaste" },
] as const;
export const CollectAtCheckoutIdSchema = z.enum(["sealant", "fl2", "whitening_gel", "mouthwash", "fl2_toothpaste"]);
export type CollectAtCheckoutId = z.infer<typeof CollectAtCheckoutIdSchema>;
export const COLLECT_OTHER_MAX = 200;
export const CollectAtCheckoutSchema = z
  .object({
    items: z.array(CollectAtCheckoutIdSchema).max(COLLECT_AT_CHECKOUT_OPTIONS.length),
    other: z.string().max(COLLECT_OTHER_MAX),
  })
  .strict();
export type CollectAtCheckout = z.infer<typeof CollectAtCheckoutSchema>;

export function emptyCollectAtCheckout(): CollectAtCheckout {
  return { items: [], other: "" };
}

/**
 * The list the front desk reads: the picked chips in the option order (not
 * tap order, so the same answer always reads the same), then "Other" trimmed.
 * Empty when nothing is to be collected.
 */
export function collectAtCheckoutLabels(c: CollectAtCheckout | null | undefined): string[] {
  if (!c) return [];
  const picked = new Set<string>(c.items);
  const out: string[] = COLLECT_AT_CHECKOUT_OPTIONS.filter((o) => picked.has(o.id)).map((o) => o.label);
  const other = c.other.trim();
  if (other) out.push(other);
  return out;
}

/**
 * The next hygiene visit the front desk should book.
 *
 * Every field is nullable because the slip is filled DURING a visit, not after
 * it: a half-filled slip is the normal state of this object for most of an
 * hour, and a schema that refused one would refuse every save but the last.
 */
export const NextVisitSchema = z
  .object({
    type: z.string().max(120).nullable(),
    intervalMonths: z.number().int().min(1).max(24).nullable(),
    lengthMin: z.number().int().min(5).max(240).nullable(),
    withDoctor: z.boolean(),
  })
  .strict();
export type NextVisit = z.infer<typeof NextVisitSchema>;

/**
 * The routing slip: the paper form, as one object.
 *
 * ⚠️ `recareScheduled` and `txEnteredInOd` ARE ORDINARY FIELDS. ⚠️
 *
 * The prototype's Finish tab treated both as blocking gates — `Send all` was
 * disabled until they were answered. Beau's ruling, verbatim: *"the hygienist
 * should be able to send the treatment to the tc app."* Both describe work the
 * FRONT DESK does after the hygienist has finished, so gating on them makes a
 * hygienist wait on somebody else's task while a patient sits in the chair.
 * They render an unobtrusive reminder when unanswered and nothing more.
 * Nothing in this module may hard-gate a send on a completeness check, and
 * `hyg-visit.test.ts` and `hygVisitStage.test.js` both pin it.
 *
 * `.strict()` is deliberate: an unknown key is a 400 naming the key rather
 * than a silently-dropped field. A slip that quietly loses what somebody typed
 * is worse than one that refuses to save.
 */
export const HygSlipSchema = z
  .object({
    /** Chip ids from DONE_TODAY_OPTIONS. */
    doneToday: z.array(z.string().min(1).max(60)),
    doneTodayNote: z.string().max(4000),
    xrayTypes: z.array(z.string().min(1).max(20)),
    examStatus: ExamStatusSchema.nullable(),
    perioStage: PerioStageSchema.nullable(),
    perioGrade: PerioGradeSchema.nullable(),
    patientConcerns: z.string().max(4000),
    hygieneFindings: z.string().max(4000),
    nextVisit: NextVisitSchema,
    /** A reminder when unanswered. NEVER a gate. See the note above. */
    recareScheduled: YesNoSchema.nullable(),
    /** A reminder when unanswered. NEVER a gate. See the note above. */
    txEnteredInOd: YesNoSchema.nullable(),
    frontDeskNote: z.string().max(4000),
    financialNote: z.string().max(4000),
    productsDispensed: z.array(z.string().min(1).max(120)),
    /** Keyed by the record label RECORDS_MATRIX produces. */
    recordsStatus: z.record(z.string(), RecordStatusSchema),

    // ─────────────────────────────────────────────────────────────────────────
    // THE CLINIC NOTE (H1 slice 8)
    // ─────────────────────────────────────────────────────────────────────────
    //
    // ⚠️ EVERY FIELD BELOW CARRIES A `.default()`, AND THAT IS LOAD-BEARING. ⚠️
    //
    // The slip is one jsonb column, and `visitStore.readSlip` reports a slip
    // this build cannot parse as an EMPTY one. A required field added here
    // would therefore make every visit saved before this branch — a slip a
    // hygienist is half way through filling in, right now — read back blank.
    // A default makes an older row parse and gain the new keys instead, which
    // is why this slice needs no migration at all. `hyg-contract.test.ts` pins
    // exactly that: yesterday's slip JSON must still parse.

    /**
     * Which of the practice's five hygiene auto notes this visit writes.
     *
     * `null` means nobody has picked one, and a null composes the generic note
     * this module wrote before templates existed rather than guessing a
     * template. A wrong template is a wrong chart note.
     */
    visitType: VisitTypeSchema.nullable().default(null),
    /**
     * Whether the type above was suggested from the appointment or chosen by
     * hand. Stored so the form can SAY which, rather than presenting a guess as
     * a decision somebody made.
     */
    visitTypeSource: VisitTypeSourceSchema.nullable().default(null),
    /**
     * The graded rows, keyed by NoteControlId.
     *
     * A record rather than fourteen named fields, for the same reason
     * `recordsStatus` is one: the set of rows is decided by the TEMPLATE, and a
     * template that gains a row must not need a schema change to store its
     * answer. An id this build does not know is carried, not dropped — the
     * renderer only ever asks for the ids its own template names.
     */
    noteFields: z.record(z.string(), NoteFieldSchema).default({}),
    /** `RTC: ` — the return-to-clinic line every one of the templates ends on. */
    rtc: z.string().max(4000).default(""),
    /**
     * Perio Maint's `Perio chart updated` line.
     *
     * A yes/no rather than the source template's flat assertion: perio charting
     * is not built (H4), so CareIN cannot know, and a note that claims a chart
     * was updated when it was not is exactly the kind of sentence this module
     * exists to not write.
     */
    perioChartUpdated: YesNoSchema.nullable().default(null),

    // ─────────────────────────────────────────────────────────────────────────
    // THE ORTHO SCREENING (item 33)
    // ─────────────────────────────────────────────────────────────────────────
    //
    // `null` means nobody has opened the green sheet on this visit. Defaulted
    // for the same load-bearing reason as the note fields above: a slip saved
    // before this branch must parse and gain the key, not read back blank.
    //
    // ONCE SENT, THE SERVER FREEZES IT. `visitStore.saveSlip` keeps the stored
    // screening whenever the visit carries an ortho case id, so the sheet the
    // TC was sent is the sheet this visit shows — a client cannot edit it after
    // the fact by sending a whole slip.
    orthoScreening: OrthoScreeningSchema.nullable().default(null),

    // ─────────────────────────────────────────────────────────────────────────
    // CHECKOUT V2 — defaulted for the same load-bearing reason as above
    // ─────────────────────────────────────────────────────────────────────────

    /** The medical-history update. `null` = not answered; the note prints no line. */
    medicalHistory: MedicalHistorySchema.nullable().default(null),
    /** What to take payment for at the desk. Rides the checkout alert and the TC handoff. */
    collectAtCheckout: CollectAtCheckoutSchema.default({ items: [], other: "" }),

    /**
     * The quads scaled on an `srp` visit, unique and ascending. Defaulted for
     * the same load-bearing reason as above — a slip saved before this field
     * (including one holding a retired `srp_quad_N`) parses and gains `[]`.
     * Required non-empty on `srp` and empty on every other type: the
     * superRefine below, so the SERVER refuses a bad pair (400), never only
     * the form.
     */
    srpQuads: SrpQuadsSchema.default([]),

    /**
     * Free-form PA details (which teeth, why), shown only while PAs is picked
     * under X-rays taken. Defaulted for the same load-bearing reason as above.
     * Prints only through `paDetailsLine`, which also requires PAs to be picked.
     */
    paDetails: z.string().max(PA_DETAILS_MAX).default(""),

    /**
     * HN-2: the hygienist's long free-form notes about the patient. Prints at
     * the END of the chart note, under "Additional notes:" (additionalNotes.ts),
     * on every visit type — and nowhere else: not the Router, not the TC
     * handoff, not the checkout card.
     *
     * Defaulted for the same load-bearing reason as above: a slip saved before
     * this field parses and gains "". Over the cap is a REFUSAL naming the
     * field (400 INVALID_BODY), never a truncation — what she wrote is either
     * stored whole or not stored.
     */
    additionalNotes: z
      .string()
      .max(ADDITIONAL_NOTES_MAX, `Additional notes can be at most ${ADDITIONAL_NOTES_MAX.toLocaleString("en-US")} characters`)
      .default(""),
  })
  .strict()
  .superRefine((slip, ctx) => {
    const problem = srpQuadsProblem(slip.visitType, slip.srpQuads);
    if (problem) ctx.addIssue({ code: "custom", path: ["srpQuads"], message: problem });
  });
export type HygSlip = z.infer<typeof HygSlipSchema>;

/**
 * An empty slip.
 *
 * Exported so the server can persist a real object on first open and the
 * client can render one before the first save — one definition, because two
 * would drift and the drift would look like data loss.
 */
export function emptySlip(): HygSlip {
  return {
    doneToday: [],
    doneTodayNote: "",
    xrayTypes: [],
    examStatus: null,
    perioStage: null,
    perioGrade: null,
    patientConcerns: "",
    hygieneFindings: "",
    nextVisit: { type: null, intervalMonths: null, lengthMin: null, withDoctor: false },
    recareScheduled: null,
    txEnteredInOd: null,
    frontDeskNote: "",
    financialNote: "",
    productsDispensed: [],
    recordsStatus: {},
    visitType: null,
    visitTypeSource: null,
    noteFields: {},
    rtc: "",
    perioChartUpdated: null,
    orthoScreening: null,
    medicalHistory: null,
    collectAtCheckout: emptyCollectAtCheckout(),
    srpQuads: [],
    paDetails: "",
    additionalNotes: "",
  };
}

/**
 * One graded row of a slip, however it is stored.
 *
 * `noteFields` is a record, so a row nobody has touched is genuinely absent
 * rather than present-and-empty. Everything that reads one goes through here so
 * "missing" and "answered with nothing" are the same shape to a caller and the
 * difference is never a crash.
 */
export function slipNoteField(slip: HygSlip, id: string): NoteField {
  return slip.noteFields[id] ?? emptyNoteField();
}

// ─────────────────────────────────────────────────────────────────────────────
// REQUEST BODIES — the schemas the BACKEND runs (H1 slice 2)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A treatment item as a CLIENT may send it.
 *
 * `id`, `createdBy` and `createdAt` are omitted because they are the server's
 * to mint. A client that could choose an item's id could overwrite another
 * visit's row, and a client that could choose `createdBy` could put somebody
 * else's name on a proposal that ends up on a chart.
 */
export const TreatmentItemInputSchema = TreatmentItemSchema.omit({
  id: true,
  createdBy: true,
  createdAt: true,
}).strict();
export type TreatmentItemInput = z.infer<typeof TreatmentItemInputSchema>;

/** PUT /api/hyg/visit/:aptNum — the slip, whole. */
export const VisitUpsertRequestSchema = z.object({ slip: HygSlipSchema }).strict();
export type VisitUpsertRequest = z.infer<typeof VisitUpsertRequestSchema>;

/** POST /api/hyg/visit/:aptNum/items */
export const TreatmentItemCreateRequestSchema = TreatmentItemInputSchema;

/**
 * PUT /api/hyg/visit/:aptNum/items/:itemId — a partial edit.
 *
 * Partial rather than whole-object so a tooth toggle is one field on the wire;
 * the server merges onto the stored row and re-validates the RESULT, so a
 * partial body can never assemble an item the whole-object schema would refuse.
 */
export const TreatmentItemUpdateRequestSchema = TreatmentItemInputSchema.partial();
export type TreatmentItemUpdateRequest = z.infer<typeof TreatmentItemUpdateRequestSchema>;

/**
 * POST /api/hyg/visit/:aptNum/staged-writes — stage one kind.
 *
 * ⚠️ THE BODY CARRIES ONLY THE KIND. ⚠️ The title, the summary, the preview
 * lines and the payload are all composed SERVER-SIDE from the stored visit.
 * That is the fix for RCM audit finding F3 ("confirm gates client-side only;
 * submit paths never re-check and record no user") and it is what makes slice
 * 3's rule — the preview IS the write — expressible at all: a payload the
 * client supplied is a payload the client can change after the preview.
 */
export const StagedWriteCreateRequestSchema = z
  .object({ kind: StagedWriteKindSchema })
  .strict();
export type StagedWriteCreateRequest = z.infer<typeof StagedWriteCreateRequestSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/hyg/visit/:aptNum
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One staged write, as the server reports it.
 *
 * `state` is READ-ONLY over the wire. There is no request schema anywhere in
 * this contract that accepts a `state`, and that is the point: `Sending`,
 * `Written` and `Failed` are reached by the SERVER, in slice 3, after Open
 * Dental answers. A client that could post `Written` could make a failed write
 * look sent, which is the exact failure the honest-states rule exists for.
 */
export const StagedWriteSchema = z.object({
  id: z.string().min(1),
  kind: StagedWriteKindSchema,
  state: StagedWriteStateSchema,
  title: z.string(),
  summary: z.string(),
  /** The lines a hygienist reads before confirming. Slice 3 sends exactly these. */
  preview: z.array(z.string()),
  /**
   * A fingerprint of `preview`, computed by the server.
   *
   * THE PREVIEW IS THE WRITE. A send names the fingerprint of what the
   * hygienist actually read, the server recomputes it from the stored row, and
   * a mismatch refuses the WHOLE send. Without it, anything that re-stages
   * between the preview and the confirm — her own edit in another tab, a second
   * device — would send words nobody approved.
   */
  previewFingerprint: z.string(),
  /** Why it failed, when it did. Null in every other state. */
  errorMessage: z.string().nullable(),
  /**
   * What Open Dental (or TC) minted, once it landed: `Document 4711`,
   * `Case 8f3c…`. Null until then. A pointer a person can follow — the
   * difference between "it was sent" and "here is where it went".
   */
  writtenRef: z.string().nullable(),
  stagedBy: z.string().nullable(),
  stagedAt: z.string().nullable(),
  sentBy: z.string().nullable(),
  sentAt: z.string().nullable(),
  updatedAt: z.string(),
  /**
   * The stored words no longer say what was answered about the existing
   * treatment: an answer was saved after this was staged. COMPUTED BY THE
   * SERVER on every visit response (backend/services/hyg/existingTxStale.js),
   * with the same digest the Send refuses on — never inferred by the client.
   * Optional so a response from before the field still parses; absent reads as
   * "not known to be out of date", which is what such a server could say.
   */
  existingTxStale: z.boolean().optional(),
  /**
   * WHY it is out of date (checkout v2). The flag above predates the other
   * reasons and keeps its name so no reader has to change: it is now true for
   * ANY of them, and this says which —
   *   existing_tx      an existing-treatment answer changed (note, slip, handoff)
   *   medical_history  the medical-history answer changed (note only)
   *   handoff          what TC would receive changed: the items, the records,
   *                    the existing answers or the collect-at-checkout list
   *   additional_notes the Additional notes box changed (note only, HN-2)
   *   note_template    the office's note template changed (note only, TE-1)
   *   slip_answers     one of the slip's ordinary answers this unit prints
   *                    changed (note, slip). The note: the visit type, a graded
   *                    row, patient concerns, findings, RTC, Done today, X-rays
   *                    or PA details, products, the recall interval, perio
   *                    chart updated or the SRP quads. The slip: any of its
   *                    lines, or a record's status
   *   treatment_items  the treatment identified today changed: an item added,
   *                    edited or removed (note, slip)
   * Absent whenever the flag is false, and from a server that predates it.
   */
  staleReason: z
    .enum([
      "existing_tx",
      "medical_history",
      "handoff",
      "additional_notes",
      "note_template",
      "slip_answers",
      "treatment_items",
    ])
    .optional(),
});
export type StagedWrite = z.infer<typeof StagedWriteSchema>;
export type StaleReason = NonNullable<StagedWrite["staleReason"]>;

/**
 * PUT …/existing-tx/:procNum, as this page reads it: the stored row, plus the
 * visit's staged writes read back AFTER the save — so a note staged before the
 * answer shows "Out of date" the moment the save succeeds.
 */
export const ExistingTxSaveViewSchema = ExistingTxSaveResponseSchema.extend({
  stagedWrites: z.array(StagedWriteSchema),
});
export type ExistingTxSaveView = z.infer<typeof ExistingTxSaveViewSchema>;

/** PUT …/existing-tx — the bulk answer: every stored row, and the staged writes after it. */
export const ExistingTxBatchResponseSchema = z.object({
  success: z.literal(true),
  office: OfficeIdSchema,
  aptNum: z.number().int().positive(),
  items: z.array(
    z.object({ procNum: z.number().int().positive(), disposition: ExistingTxDispositionSchema }),
  ),
  stagedWrites: z.array(StagedWriteSchema),
});
export type ExistingTxBatchResponse = z.infer<typeof ExistingTxBatchResponseSchema>;

/**
 * The ortho screening's TC send, once it landed (item 33).
 *
 * READ-ONLY over the wire, like a staged write's state: the server sets it after
 * TC answers with a case, and no request schema accepts it. `null` means it has
 * not been sent — never "it failed", which leaves nothing behind on the visit.
 */
export const OrthoSendSchema = z.object({
  caseId: z.string().min(1),
  sentAt: z.string(),
  sentBy: z.string(),
});
export type OrthoSend = z.infer<typeof OrthoSendSchema>;

/**
 * The visit's checkout alert, once TC took it (item 49).
 *
 * READ-ONLY over the wire, exactly like `orthoSend`: the server sets it after
 * TC answered with a handoff, and no request schema accepts it. `finalAt` is
 * when the visit Send's FINAL snapshot landed — null while only the early
 * "Alert checkout" has, which is the state the TC sees as "notes pending".
 */
export const CheckoutSendSchema = z.object({
  handoffId: z.string().min(1),
  sentAt: z.string(),
  sentBy: z.string(),
  finalAt: z.string().nullable(),
});
export type CheckoutSend = z.infer<typeof CheckoutSendSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// AFTER-SEND ADDENDUM (hyg-pa-details-addendum)
// ─────────────────────────────────────────────────────────────────────────────

/** How long one addendum may be. The DB CHECK carries the same number. */
export const ADDENDUM_TEXT_MAX = 4000;

/**
 * An addendum's own lifecycle — the staged write's, minus Draft.
 *
 *   Staged → Sending → Written | Failed
 *
 * An addendum is composed (its preview fixed) the moment it is added, so it is
 * born Staged. It reaches the chart ONLY through a human-pressed "Send
 * addendum" naming the fingerprint of the preview that person read. Never
 * automatic. Read-only over the wire, like a staged write's state.
 */
export const AddendumStateSchema = z.enum(["Staged", "Sending", "Written", "Failed"]);
export type AddendumState = z.infer<typeof AddendumStateSchema>;

/**
 * One addendum, as the server reports it. Additive: the visit note it follows
 * is never edited — an addendum is its own GroupNote, beside it.
 */
export const HygAddendumSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  author: z.string(),
  createdAt: z.string(),
  state: AddendumStateSchema,
  /** Exactly what "Send addendum" puts in the chart. Composed server-side. */
  preview: z.array(z.string()),
  previewFingerprint: z.string(),
  writtenRef: z.string().nullable(),
  errorMessage: z.string().nullable(),
  sentBy: z.string().nullable(),
  sentAt: z.string().nullable(),
});
export type HygAddendum = z.infer<typeof HygAddendumSchema>;

/**
 * Whether an addendum may be added (or sent) RIGHT NOW. COMPUTED BY THE SERVER
 * on every visit response, from the note's own sent time and the office's
 * clock — never inferred by the client, which would only be a courtesy.
 *
 *   open: true            the visit note is in the chart and it is still the
 *                         office-local calendar day it was sent on
 *   note_not_sent         nothing to add to yet: the visit note is not Written
 *   day_closed            the day the note was sent has ended; read-only forever
 *
 * `day` is that office-local date (YYYY-MM-DD), or null before a send.
 */
export const AddendumWindowSchema = z.object({
  open: z.boolean(),
  reason: z.enum(["note_not_sent", "day_closed"]).nullable(),
  day: z.string().nullable(),
});
export type AddendumWindow = z.infer<typeof AddendumWindowSchema>;

/** POST /api/hyg/visit/:aptNum/addenda — the words, and nothing else. */
export const AddendumCreateRequestSchema = z
  .object({
    text: z
      .string()
      .transform((s) => s.trim())
      .pipe(z.string().min(1, "An addendum needs some text").max(ADDENDUM_TEXT_MAX)),
  })
  .strict();
export type AddendumCreateRequest = z.input<typeof AddendumCreateRequestSchema>;

/**
 * POST /api/hyg/visit/:aptNum/addenda/:addendumId/send — the fingerprint of
 * the preview that was read. NO payload: what reaches the chart is the stored
 * preview, re-checked against this fingerprint before anything is written.
 */
export const AddendumSendRequestSchema = z
  .object({ previewFingerprint: z.string().min(1).max(200) })
  .strict();
export type AddendumSendRequest = z.infer<typeof AddendumSendRequestSchema>;

/** The whole visit: the slip, the items, and what is staged. */
export const HygVisitSchema = z.object({
  visitId: z.string().min(1),
  office: OfficeIdSchema,
  aptNum: z.number().int(),
  /** MEANINGLESS WITHOUT `office` — see HygAppointmentSchema. */
  patNum: z.number().int(),
  visitDate: z.string().nullable(),
  slip: HygSlipSchema,
  items: z.array(TreatmentItemSchema),
  stagedWrites: z.array(StagedWriteSchema),
  /** Item 33. Defaulted so a response from an older server still parses. */
  orthoSend: OrthoSendSchema.nullable().default(null),
  /** Item 49. Defaulted so a response from an older server still parses. */
  checkoutSend: CheckoutSendSchema.nullable().default(null),
  /** After-Send addenda, oldest first. Defaulted so an older server still parses. */
  addenda: z.array(HygAddendumSchema).default([]),
  /** Whether one may be added now. Null from a server that predates it. */
  addendumWindow: AddendumWindowSchema.nullable().default(null),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedBy: z.string().nullable(),
  updatedAt: z.string(),
});
export type HygVisit = z.infer<typeof HygVisitSchema>;

export const HygVisitResponseSchema = z.object({
  success: z.literal(true),
  visit: HygVisitSchema,
  /** Every record the proposed treatments need, from RECORDS_MATRIX. */
  recordsNeeded: z.array(z.string()),
  /** The handoff category deriveCategory() computes from the items. */
  handoffCategory: HandoffCategorySchema,
  /**
   * THIS OFFICE's supervising doctors, for the note's `Dr. ___ performed`
   * clause (H1 slice 8).
   *
   * Sent by the server, from `backend/config/hygStaff.js`, keyed on the office
   * of the STORED VISIT. It is a response field rather than a constant in the
   * client bundle because a doctor's name is per-practice, and a name compiled
   * into a component is a name that gets rendered for the wrong one.
   */
  doctorOptions: z.array(z.string()),
});
export type HygVisitResponse = z.infer<typeof HygVisitResponseSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/hyg/visit/:aptNum/send  (H1 slice 3)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A confirmation: one kind, and the fingerprint of the preview the hygienist
 * read before pressing send.
 *
 * The fingerprint is not decoration. The server recomputes it from the stored
 * row and refuses the whole send on a mismatch, which is what makes "the
 * preview IS the write" a property rather than an intention.
 */
const PreviewFingerprintSchema = z.string().min(1).max(200);

/**
 * A perio chart's confirmation carries two more facts (item 15): the exam date
 * and the provider the dialog SHOWED, because the preview does not carry them.
 * They are the same two the chart page's own confirm sends
 * (`PerioSendRequestSchema`), and the server re-derives both and refuses the
 * whole send if either differs. Riding the visit Send does not buy a chart a
 * laxer confirmation.
 */
export const SendConfirmationSchema = z.union([
  z
    .object({
      kind: z.enum(["router", "note", "tc-handoff"]),
      previewFingerprint: PreviewFingerprintSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("perio"),
      previewFingerprint: PreviewFingerprintSchema,
      examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      provNum: z.number().int().positive(),
    })
    .strict(),
]);
export type SendConfirmation = z.infer<typeof SendConfirmationSchema>;

/**
 * POST /api/hyg/visit/:aptNum/send
 *
 * `.strict()`, and it carries NO payload — only which kinds are being confirmed
 * and what they looked like. Everything that reaches Open Dental is built
 * server-side from the row that was staged.
 */
export const SendVisitRequestSchema = z
  .object({ confirm: z.array(SendConfirmationSchema).min(1).max(4) })
  .strict();
export type SendVisitRequest = z.infer<typeof SendVisitRequestSchema>;

/**
 * What one write did.
 *
 * A VISIT IS NEVER "SENT". Its individual writes are, and partial success is
 * the normal case: the note can land and the slip fail. Every entry carries its
 * own outcome, and the summary below counts rather than concludes.
 */
export const SendOutcomeSchema = z.object({
  kind: StagedWriteKindSchema,
  state: StagedWriteStateSchema,
  /** Present when it landed. */
  writtenRef: z.string().nullable(),
  /** Present when it did not. Never empty when the state is Failed. */
  errorMessage: z.string().nullable(),
  /** The precise reason, for a screen that wants to switch on it. */
  code: z.string().nullable(),
});
export type SendOutcome = z.infer<typeof SendOutcomeSchema>;

/**
 * What the visit Send did with the checkout handoff (item 49).
 *
 * The Send fires the handoff AFTER its chart writes and never fails because of
 * it — a TC that is down must not cost the hygienist her note. So the handoff
 * reports here, beside the outcomes, in words: `delivered` only after TC
 * answered with the handoff and it was recorded on the visit.
 */
export const CheckoutDeliverySchema = z.object({
  state: z.enum(["delivered", "not_delivered"]),
  code: z.string().nullable(),
  message: z.string().nullable(),
});
export type CheckoutDelivery = z.infer<typeof CheckoutDeliverySchema>;

export const HygSendResponseSchema = z.object({
  success: z.literal(true),
  visit: HygVisitSchema,
  recordsNeeded: z.array(z.string()),
  handoffCategory: HandoffCategorySchema,
  doctorOptions: z.array(z.string()),
  /**
   * One entry per confirmed kind, in the order they were attempted.
   *
   * A perio chart can come back `Sending` (item 15): its first step ran here,
   * and the rest are the page's to ask for through the chart's own step route.
   * `code: "PERIO_PAUSED"` says the step stopped short — Open Dental did not
   * answer — and `errorMessage` says why; nothing is re-sent before a read.
   */
  outcomes: z.array(SendOutcomeSchema),
  /** Counts, not a verdict. A perio chart still `Sending` is in neither. */
  written: z.number().int(),
  failed: z.number().int(),
  /** Item 49. Null when the checkout handoff is switched off for the office. */
  checkout: CheckoutDeliverySchema.nullable().default(null),
});
export type HygSendResponse = z.infer<typeof HygSendResponseSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/hyg/visit/:aptNum/ortho-screening/send  (item 33)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The ortho send's body: NOTHING.
 *
 * ⚠️ OFFICE, PATNUM, PATIENT AND PROVIDER ARE NEVER INPUTS. ⚠️ The server takes
 * the office and PatNum off the stored visit, and the name, age, phone and
 * provider off the appointment snapshot it recorded when it last read the
 * appointment itself. `.strip()` rather than `.strict()` because the acceptance
 * is that a client-sent value is IGNORED — discarded unread — and the send
 * still files the case under the visit's own patient and office.
 */
export const OrthoSendRequestSchema = z.object({}).strip();
export type OrthoSendRequest = z.infer<typeof OrthoSendRequestSchema>;

export const HygOrthoSendResponseSchema = z.object({
  success: z.literal(true),
  visit: HygVisitSchema,
  recordsNeeded: z.array(z.string()),
  handoffCategory: HandoffCategorySchema,
  doctorOptions: z.array(z.string()),
  /** True when this press found it already sent and created nothing. */
  alreadySent: z.boolean(),
});
export type HygOrthoSendResponse = z.infer<typeof HygOrthoSendResponseSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/hyg/visit/:aptNum/checkout/alert     (item 49)
// POST /api/hyg/visit/:aptNum/checkout/finalize  (item 49)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The checkout alert's body: NOTHING — the ortho send's rule, for the same
 * reason. Office and PatNum come off the stored visit; the patient's name, the
 * chair and the provider off the appointment snapshot; the procedures off the
 * stored items. A client-sent value is discarded unread.
 */
export const CheckoutAlertRequestSchema = z.object({}).strip();
export type CheckoutAlertRequest = z.infer<typeof CheckoutAlertRequestSchema>;

export const HygCheckoutAlertResponseSchema = z.object({
  success: z.literal(true),
  visit: HygVisitSchema,
  recordsNeeded: z.array(z.string()),
  handoffCategory: HandoffCategorySchema,
  doctorOptions: z.array(z.string()),
  /** True when this press found it already alerted and sent nothing. */
  alreadySent: z.boolean(),
});
export type HygCheckoutAlertResponse = z.infer<typeof HygCheckoutAlertResponseSchema>;

/** The refusal codes slice 2 adds on top of HYG_ERROR_CODES. */
export const HYG_VISIT_ERROR_CODES = [
  "INVALID_APT_NUM",
  "INVALID_BODY",
  "APPOINTMENT_NOT_ON_DAY",
  "APPOINTMENT_HAS_NO_PATIENT",
  "VISIT_NOT_FOUND",
  "ITEM_NOT_FOUND",
  "STAGED_WRITE_NOT_FOUND",
  "STAGED_WRITE_IMMUTABLE",
  "STAGED_WRITE_KIND_UNAVAILABLE",
  "NOTHING_TO_STAGE",
  // Slice 3.
  "PREVIEW_CHANGED",
  "NOTHING_TO_SEND",
  "NOT_STAGED",
  // H4 slice 10 and item 12. Since item 15 a staged chart rides the visit Send;
  // this code now refuses only a staged CORRECTION, which is sent from its page.
  "PERIO_SENDS_FROM_ITS_CHART",
  "PATIENT_CHANGED",
  "EXAM_DATE_CHANGED",
  "NO_PROVIDER",
  "PROVIDER_CHANGED",
  "PAYLOAD_INVALID",
  "PERIO_SEND_IN_PROGRESS",
  "PERIO_SEND_BUSY",
  "PERIO_EXAM_NOT_DELETABLE",
  "PERIO_EXAM_EXISTS",
  // Open Dental's own answer to the perio undo.
  "OD_REFUSED",
  "OD_NO_ANSWER",
  "OD_DELETE_UNCONFIRMED",
  // Item 13: correcting a chart that is already in Open Dental.
  "NOT_AMENDABLE",
  "NOT_AMENDING",
  "AMEND_BASE_CHANGED",
  "AMEND_BASE_MISSING",
  // Item 32: the exam holds a v2 value CareIN cannot interpret. Never superseded.
  "AMEND_BASE_UNREADABLE",
  "NOT_REPLACED",
  // Item 33: the ortho screening's send to TC.
  "ORTHO_NOTHING_TO_SEND",
  "ORTHO_SEND_IN_PROGRESS",
  "PATIENT_NAME_UNAVAILABLE",
  "PROVIDER_UNAVAILABLE",
  "TC_UNREACHABLE",
  "TC_FORBIDDEN",
  "TC_ENDPOINT_MISSING",
  "TC_ERROR",
  "TC_BAD_RESPONSE",
  // Item 49: the checkout alert.
  "CHECKOUT_DISABLED",
  "CHECKOUT_SEND_IN_PROGRESS",
  "SOURCE_KEY_CONFLICT",
  "CHECKOUT_NOT_FINAL",
  "CHECKOUT_UPDATE_CONFLICT",
  "CHECKOUT_ERROR",
  // Item 54: a referral from the chair (the shared TC producer's refusals).
  "MODULE_NOT_ENTITLED",
  "REFERRALS_DISABLED",
  "DIRECTORY_ENTRY_NOT_FOUND",
  "DIRECTORY_ENTRY_INACTIVE",
  // Item 55: the chairside X-ray upload, and the submit after it.
  "INVALID_ID",
  "NOT_FOUND",
  "NO_TENANT",
  "INVALID_UPLOAD",
  "ATTACHMENT_TOO_LARGE",
  "ATTACHMENT_TYPE_NOT_ALLOWED",
  "ATTACHMENT_LIMIT",
  "REFERRAL_LOCKED",
  "REFERRAL_STORAGE_UNAVAILABLE",
  "REFERRAL_TRANSITION_NOT_ALLOWED",
  // Slice 2a: existing treatment dispositions.
  "INVALID_PROC_NUM",
  "PROC_NOT_IN_PLAN",
  "EXISTING_TX_FROZEN",
  // The after-Send addendum.
  "ADDENDUM_NOTE_NOT_SENT",
  "ADDENDUM_WINDOW_CLOSED",
  "ADDENDUM_NOT_FOUND",
  "ADDENDUM_NOT_SENDABLE",
] as const;
export type HygVisitErrorCode = (typeof HYG_VISIT_ERROR_CODES)[number];
