/**
 * The practice's own hygiene auto notes, re-stated as data.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS FILE EXISTS
 * ═════════════════════════════════════════════════════════════════════════════
 * A hygienist documents today by opening an Open Dental auto note — a SOAP
 * skeleton with `[Prompt:"Calculus"]` holes in it — and tapping a graded
 * pick-list into each hole. If filling in the CareIN visit does not PRODUCE
 * that note, she documents twice and stops using the app. So the templates come
 * here, as data, and the visit form's chips are the pick-lists.
 *
 * The source is committed beside this file at `docs/hyg-autonotes/autonotes.json`
 * — the practice's own export — and `backend/services/hyg/autonoteParity.test.js`
 * reads it and fails the build when this file and that export disagree about a
 * template's existence, a control's name, or a control's options. A
 * re-statement that can drift silently is a re-statement that will.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * AN UNSET PICK RENDERS AS ITS LABEL AND A BLANK. IT NEVER RENDERS A VALUE.
 * ═════════════════════════════════════════════════════════════════════════════
 * That is exactly what their notes do today: a hole nobody filled prints as
 * `Calculus: ` and the reader knows nobody answered. The alternative — a
 * default, a "WNL", a "none recorded" — would put a clinical claim in a chart
 * that no clinician made. Every renderer below leaves the blank.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHERE THIS RUNS
 * ═════════════════════════════════════════════════════════════════════════════
 * `renderVisitNote` is PURE — data in, `string[]` out, no clock and no request
 * — and it runs on the SERVER, inside `stagedWriteComposer.js`, through the
 * committed contract bundle. The client imports the same file for the labels
 * and options its chip rows draw, so the form and the note can never offer and
 * print different vocabularies.
 *
 * The three deviations from the source templates, all deliberate, all so the
 * note stays honest:
 *
 *   1. WHITESPACE IS NORMALISED. The export pads its holes with runs of spaces
 *      (`STE:               HTE:`) because a person types into them. We fill
 *      them, so one space after each colon is what reads correctly.
 *   2. `P:  Return for Recall in 6  months` IS NOT HARDCODED. The recall
 *      interval comes from the slip. When nobody set one, the line stops at
 *      `Return for Recall` rather than asserting six months on a chart.
 *   3. `FL2TX` and `Perio chart updated` ARE CONDITIONAL. Both are flat
 *      assertions in the source. Printing "fluoride was applied" on a visit
 *      where it was not is the same defect as inventing a grade.
 */
import { z } from "zod";

import { doneTodayTriggers, placementOf, type HygNoteLinePlacement, type OfficeNoteLine } from "./noteLines";
import { additionalNotesLines } from "./additionalNotes";

// ─────────────────────────────────────────────────────────────────────────────
// The visit types
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Which of the practice's hygiene notes this visit is.
 *
 * The first five match the five hygiene AutoNotes, line for line.
 *
 * FEEDBACK ROUND 1 added nine more — SRP Quad 1–4, Sealant, Laser, FMD, 4346
 * and Fl2. THEY ARE DRAFTS (DRAFT_VISIT_TYPES below), written in this file's
 * structure from the practice's nearest auto notes (`SRP Upper` / `SRP Lower`,
 * `FMD/4346`, `LAPT CO2 laser`, `Fluoride Varnish`; Sealant has no source), and
 * they are pending the practice hygienist's approval. The picker marks them as
 * drafts. Anesthetic and inflammation are typed text on these notes, not
 * chips — see NOTE_CONTROLS.
 */
export const VisitTypeSchema = z.enum([
  "adult_prophy_np",
  "adult_prophy_recall",
  "child_prophy_np",
  "child_prophy_recall",
  "perio_maint",
  // ONE SRP type with a multi-quad pick (srpQuads on the slip). Placed where
  // the four quad entries used to sit, so the picker reads in the same order.
  "srp",
  // RETIRED — hidden from the picker unless a slip already holds one. See
  // RETIRED_VISIT_TYPES. Kept as values so a slip saved with one still loads,
  // composes byte-identically, prints and re-saves unchanged.
  "srp_quad_1",
  "srp_quad_2",
  "srp_quad_3",
  "srp_quad_4",
  "sealant",
  "laser",
  "fmd",
  "d4346",
  "fl2",
]);
export type VisitType = z.infer<typeof VisitTypeSchema>;

export const VISIT_TYPES = VisitTypeSchema.options;

/** The practice's own name for each, so the picker reads like Open Dental. */
export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  adult_prophy_np: "Adult Prophy NP",
  adult_prophy_recall: "Adult Prophy Recall",
  child_prophy_np: "Child Prophy NP",
  child_prophy_recall: "Child Prophy Recall",
  perio_maint: "Perio Maint",
  srp: "SRP",
  srp_quad_1: "SRP Quad 1",
  srp_quad_2: "SRP Quad 2",
  srp_quad_3: "SRP Quad 3",
  srp_quad_4: "SRP Quad 4",
  sealant: "Sealant",
  laser: "Laser",
  fmd: "FMD",
  d4346: "4346",
  fl2: "Fl2",
};

/**
 * The visit types whose templates are DRAFTS pending the practice hygienist's
 * approval (feedback round 1). Marked "draft" in the picker, so nobody takes a
 * draft's wording for the practice's own.
 */
export const DRAFT_VISIT_TYPES: ReadonlySet<VisitType> = new Set<VisitType>([
  "srp",
  "srp_quad_1",
  "srp_quad_2",
  "srp_quad_3",
  "srp_quad_4",
  "sealant",
  "laser",
  "fmd",
  "d4346",
  "fl2",
]);

/**
 * RETIRED IS HIDDEN, NOT DELETED — the rule DONE_TODAY_OPTIONS follows for
 * `polish`. The four per-quad SRP types were replaced by one `srp` type with a
 * quad pick. They stay valid enum values with their own templates, so a slip
 * saved with one still loads, composes exactly the note it always did, prints
 * and re-saves unchanged. The picker shows one ONLY on a slip that already
 * holds it (visitTypeChoices). Old slips are NOT migrated.
 */
export const RETIRED_VISIT_TYPES: ReadonlySet<VisitType> = new Set<VisitType>([
  "srp_quad_1",
  "srp_quad_2",
  "srp_quad_3",
  "srp_quad_4",
]);

/** The visit types the picker offers on THIS slip: every live type, plus a retired one it already holds. */
export function visitTypeChoices(current: VisitType | null): VisitType[] {
  return VISIT_TYPES.filter((t) => !RETIRED_VISIT_TYPES.has(t) || t === current);
}

// ─────────────────────────────────────────────────────────────────────────────
// SRP quadrants (the `srp` visit type's pick)
// ─────────────────────────────────────────────────────────────────────────────

/** One quadrant, by its universal number: 1 UR, 2 UL, 3 LL, 4 LR. */
export const SrpQuadSchema = z.number().int().min(1).max(4);
export type SrpQuad = 1 | 2 | 3 | 4;

export const SRP_QUADS: readonly SrpQuad[] = [1, 2, 3, 4];

/** The selector's labels. */
export const SRP_QUAD_LABELS: Record<SrpQuad, string> = {
  1: "Quad 1 (UR)",
  2: "Quad 2 (UL)",
  3: "Quad 3 (LL)",
  4: "Quad 4 (LR)",
};

/**
 * The quads scaled on an `srp` visit: unique and ascending. Ascending is
 * REQUIRED rather than repaired, so the stored value is exactly what the note
 * prints and two slips with the same answer are the same JSON. Whether the list
 * may be empty depends on the visit type, so the slip schema checks that
 * (srpQuadsProblem), not this one.
 */
export const SrpQuadsSchema = z
  .array(SrpQuadSchema)
  .max(4)
  .refine((qs) => qs.every((q, i) => i === 0 || q > qs[i - 1]), {
    message: "SRP quads must be unique and in ascending order",
  });

/**
 * Why this visit type and quad list cannot be saved together, or null when they can.
 *
 * SRP needs at least one quad: a note saying "scaled Quad " with no quad, and
 * anesthetic sites for no arch, is a chart note nobody could stand behind. Any
 * other type must carry none, so a quad pick cannot ride along silently on a
 * note that never prints it.
 */
export function srpQuadsProblem(
  visitType: VisitType | null,
  srpQuads: readonly number[],
): string | null {
  if (visitType === "srp" && srpQuads.length === 0) return "Pick at least one quad for an SRP visit";
  if (visitType !== "srp" && srpQuads.length > 0) return "SRP quads are only recorded on an SRP visit";
  return null;
}

/**
 * The AutoNoteName in Open Dental each visit type re-states.
 *
 * Kept separate from the label above because the export's own names carry
 * stray whitespace (`"Adult Prophy Recall "`), and the parity test matches on
 * these — trimmed — rather than on what a picker happens to show.
 */
export const VISIT_TYPE_AUTONOTE: Record<VisitType, string | null> = {
  adult_prophy_np: "Adult Prophy NP",
  adult_prophy_recall: "Adult Prophy Recall",
  child_prophy_np: "Child Prophy NP",
  child_prophy_recall: "Child Prophy Recall",
  perio_maint: "Perio Maint",
  // Drafts: the nearest auto note each was written from. The quadrant notes
  // share the upper and lower SRP notes; FMD and 4346 share one note.
  //
  // `srp` is written from BOTH `SRP Upper` and `SRP Lower` — it prints the
  // upper sites, the lower sites, or both, by the quads picked. This record
  // holds one name, so it names `SRP Upper`; the two exports have the same
  // holes in the same order and differ only in the sites sentence, and
  // `hygSrpMultiQuad.test.js` checks the `srp` template against `SRP Lower`
  // too, so neither source goes unchecked.
  srp: "SRP Upper",
  srp_quad_1: "SRP Upper",
  srp_quad_2: "SRP Upper",
  srp_quad_3: "SRP Lower",
  srp_quad_4: "SRP Lower",
  // The practice has no sealant auto note. NULL, never a borrowed name.
  sealant: null,
  laser: "LAPT CO2 laser",
  fmd: "FMD/4346",
  d4346: "FMD/4346",
  fl2: "Fluoride Varnish",
};

/** Whether a visit type is a child's. Drives the behaviour scale and FL2TX. */
export function isChildVisit(type: VisitType): boolean {
  return type === "child_prophy_np" || type === "child_prophy_recall";
}

/** How the picker was arrived at. `null` when nobody has picked one. */
export const VisitTypeSourceSchema = z.enum(["auto", "manual"]);
export type VisitTypeSource = z.infer<typeof VisitTypeSourceSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// The pick-lists (Open Dental's AutoNoteControls)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One graded row on the form and one filled hole in the note.
 *
 * `descript` is the control's name in Open Dental — what the parity test looks
 * for. `label` is the word the NOTE prints before the colon, which is not
 * always the same: the same "Calculus" control appears in Perio Maint twice, as
 * `Sub Calculus` and `Supra Calculus`.
 *
 * `multi` mirrors the export's ControlType. A MultiResponse control genuinely
 * takes more than one answer — HTE is routinely `RD, XD` — so `grades` is an
 * ARRAY everywhere and a single-answer row simply holds at most one. One
 * storage shape rather than two, so nothing downstream has to ask which kind of
 * row it is holding.
 */
export interface NoteControl {
  /** The AutoNoteControl `Descript`, trimmed. */
  descript: string;
  /** What the form calls it. */
  label: string;
  options: readonly string[];
  multi: boolean;
}

export const NoteControlIdSchema = z.enum([
  "oh",
  "perioStatus",
  "perioClass",
  "boneLoss",
  "plaque",
  "calculus",
  "subCalculus",
  "supraCalculus",
  "bleeding",
  "stain",
  "mallampati",
  "ste",
  "hte",
  "pedBehavior",
  "drs",
  // Feedback round 1, for the SRP and FMD drafts.
  "anesthetic",
  "carps",
  "inflammation",
]);
export type NoteControlId = z.infer<typeof NoteControlIdSchema>;

/**
 * Plaque's fourth option is lower-case `none` in the practice's export and
 * `None` on Bleeding's. That is not worth "fixing": these strings are printed
 * verbatim into a chart, the parity test compares them character for character,
 * and a tidy-up here would be a difference nobody asked for in a legal record.
 */
const PLAQUE_OPTIONS = ["Minimal", "Moderate", "Heavy", "none"] as const;
const BLEEDING_OPTIONS = ["Minimal", "Moderate", "Heavy", "None"] as const;
const CALCULUS_OPTIONS = ["Slight", "Moderate", "Heavy", "None"] as const;

/**
 * Every pick-list the five hygiene templates use, with its options verbatim.
 *
 * Two spellings are corrected against the export — `Inflamamtion` and
 * `Advaced`. Both are typos in the practice's pick-list, and a typo is not
 * clinical content worth reproducing into a chart; the parity test knows about
 * exactly these two and about nothing else, so a THIRD difference is a red
 * build rather than a habit.
 */
export const NOTE_CONTROLS: Record<NoteControlId, NoteControl> = {
  oh: { descript: "OH", label: "OH", options: ["Good", "Fair", "Poor"], multi: false },
  perioStatus: {
    descript: "Perio Status",
    label: "Perio status",
    options: ["WNL", "Mild", "Moderate", "Severe"],
    multi: false,
  },
  perioClass: {
    descript: "Perio Class",
    label: "Perio Class",
    options: ["WNL", "Mild", "Moderate", "Severe", "Advanced"],
    multi: true,
  },
  boneLoss: {
    descript: "Bone Loss",
    label: "Bone Loss",
    options: ["WNL(1-2mm)", "Mild (3-4mm)", "Moderate (5-6 mm)", "Severe (6+mm)"],
    multi: false,
  },
  plaque: { descript: "Plaque", label: "Plaque", options: PLAQUE_OPTIONS, multi: false },
  calculus: { descript: "Calculus", label: "Calculus", options: CALCULUS_OPTIONS, multi: false },
  subCalculus: {
    descript: "Calculus",
    label: "Sub Calculus",
    options: CALCULUS_OPTIONS,
    multi: false,
  },
  supraCalculus: {
    descript: "Calculus",
    label: "Supra Calculus",
    options: CALCULUS_OPTIONS,
    multi: false,
  },
  bleeding: { descript: "Bleeding", label: "Bleeding", options: BLEEDING_OPTIONS, multi: false },
  stain: { descript: "Stain", label: "Stain", options: CALCULUS_OPTIONS, multi: false },
  mallampati: {
    descript: "Mallampati",
    label: "Mallampati",
    options: ["Class 1", "Class 2", "Class 3", "Class 4"],
    multi: false,
  },
  ste: {
    descript: "STE",
    label: "STE",
    options: [
      "Inflammation/bleeding Mild",
      "Inflammation/bleeding Moderate",
      "Inflammation/bleeding Severe",
      "WNL",
    ],
    multi: true,
  },
  hte: {
    descript: "HTE",
    label: "HTE",
    options: ["RD", "XD", "Demineralization", "WNL"],
    multi: true,
  },
  pedBehavior: {
    descript: "Pediatric Behavior",
    label: "Pediatric behavior",
    options: [
      "1- uncooperative/combative",
      "2- somewhat uncooperative",
      "3- somewhat cooperative",
      "4- fantastic",
    ],
    multi: true,
  },
  /**
   * The doctor who examined. Its OPTIONS ARE EMPTY HERE ON PURPOSE — they are
   * the office's own supervising doctors, and a name in a shared file is a name
   * that ends up in the wrong practice's chart note. `backend/config/hygStaff.js`
   * holds them per office and the form is handed them at runtime.
   */
  drs: { descript: "Drs", label: "Doctor", options: [], multi: true },
  /**
   * FEEDBACK ROUND 1 — TYPED, NOT PICKED. The export's Anesthetic list is a
   * sentence BUILDER for Open Dental's prompt ("Carps of Septocaine…", then
   * "1", "2", "3", then the next agent's "1", "2"…): its repeated bare numbers
   * mean nothing as chips. So the row is the detail box alone, and she types
   * what was given. PROMPT_ONLY_CONTROLS names this and the parity test pins it.
   */
  anesthetic: { descript: "Anesthetic", label: "Anesthetic", options: [], multi: true },
  carps: {
    descript: "Carps",
    label: "Total Carps",
    options: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"],
    multi: false,
  },
  /**
   * TYPED, NOT PICKED. The SRP and FMD notes have an `[Prompt:"Inflammaiton"]`
   * hole (their spelling) with NO AutoNoteControl behind it — Open Dental asks
   * for free text there. The descript keeps their spelling so the hole is
   * recognisably theirs; the label the note prints is spelled correctly.
   */
  inflammation: { descript: "Inflammaiton", label: "Inflammation", options: [], multi: false },
};

/**
 * Rows that are TYPED rather than picked: no chips, only the detail box. Their
 * options are empty on purpose, and the parity test skips the option and
 * response-type comparison for exactly these, with the reason beside each.
 */
export const PROMPT_ONLY_CONTROLS: ReadonlySet<NoteControlId> = new Set<NoteControlId>([
  "anesthetic",
  "inflammation",
]);

/**
 * The two spellings this file deliberately corrects, source → ours.
 * The parity test pins exactly these and refuses a third.
 */
export const CORRECTED_OPTION_SPELLINGS: Record<string, string> = {
  "Inflamamtion/bleeding Severe": "Inflammation/bleeding Severe",
  Advaced: "Advanced",
};

/**
 * The most choices one row can hold at once. TE-3b: an office can give a
 * multi-pick fill-in up to 12 choices, but a slip still stores at most this
 * many picks, so the form stops offering more once a row holds this many.
 */
export const NOTE_FIELD_MAX_GRADES = 8;

/**
 * One row's answer: what was picked, and the location or qualifier typed after it.
 *
 * The suffix is the half that makes these notes worth reading. Their real notes
 * say `Calculus: Slight-mod Lower ant and U post` — a grade alone would lose
 * the second half of every one of them.
 */
export const NoteFieldSchema = z
  .object({
    /** Picked options, verbatim. Empty means nobody answered. */
    grades: z.array(z.string().min(1).max(80)).max(NOTE_FIELD_MAX_GRADES),
    /** The free text after the grade. `Lower ant and U post`. */
    detail: z.string().max(200),
  })
  .strict();
export type NoteField = z.infer<typeof NoteFieldSchema>;

/** An empty answer. One definition, so no screen invents a second shape. */
export function emptyNoteField(): NoteField {
  return { grades: [], detail: "" };
}

/** An answered row. Empty grades AND empty detail means nobody answered. */
export function isAnswered(field: NoteField | undefined): boolean {
  if (!field) return false;
  return field.grades.length > 0 || field.detail.trim().length > 0;
}

/** `Slight-mod Lower ant and U post` — grades then suffix, both optional. */
export function fieldText(field: NoteField | undefined): string {
  if (!field) return "";
  const grades = field.grades.join(", ");
  const detail = field.detail.trim();
  if (grades && detail) return `${grades} ${detail}`;
  return grades || detail;
}

// ─────────────────────────────────────────────────────────────────────────────
// The templates
// ─────────────────────────────────────────────────────────────────────────────

/** The free-text boxes a template can print. All live on the slip already. */
export const NoteFreeFieldSchema = z.enum(["chiefComplaint", "findings", "rtc"]);
export type NoteFreeField = z.infer<typeof NoteFreeFieldSchema>;

/**
 * One line of a template.
 *
 * A discriminated union rather than a string with holes in it: a `{{Calculus}}`
 * placeholder is a second, untyped language that nothing can check, and the one
 * thing this file must not do is print a hole it does not understand.
 */
export type NoteLine =
  /** A literal line of the practice's own wording. */
  | { t: "text"; text: string }
  | { t: "blank" }
  /**
   * `Calculus: <grades> <detail>` — blank after the colon when unanswered.
   * TE-3b: `options` is the office's own list of choices for this fill-in on
   * this visit type. Absent = the built-in NOTE_CONTROLS[id].options, exactly
   * as before. Single- vs multi-pick is always the built-in's. See
   * effectiveOptions.
   */
  | { t: "control"; id: NoteControlId; label?: string; options?: string[] }
  /** `RTC: <text>` — blank after the colon when nothing was typed. */
  | { t: "free"; field: NoteFreeField; label: string }
  /**
   * The A: line, which packs STE, HTE, the doctor and the findings into one.
   * `procedure` is the sentence after HTE — "Polished, flossed, scaled as
   * needed." on the prophy notes when absent; null prints none (the SRP
   * drafts). `lead: false` drops the "A:" (FMD/4346 prints STE/HTE alone).
   */
  | {
      t: "assessment";
      exam: "comp" | "periodic" | null;
      fluoride: boolean;
      findings: boolean;
      procedure?: string | null;
      lead?: boolean;
    }
  /**
   * Which of the slip's Done-today chips with this id prefix were picked, by
   * area: `Quadrants: UR, UL` for `laser-ur`, `laser-ul`. Blank after the colon
   * when none were — never a quadrant nobody tapped.
   */
  | { t: "doneAreas"; prefix: string; label: string }
  /**
   * The `srp` type's anesthetic-sites sentence(s): the UPPER sites when any of
   * quads 1–2 was picked, the LOWER sites when any of 3–4 was, both when both
   * arches were. No quad, no line — never a site nobody anesthetised.
   */
  | { t: "srpSites" }
  /** `Cavitron and hand scaled Quad 1, 3` — the picked quads, ascending. */
  | { t: "srpScaled" }
  /** The S: line, whose wording differs per template and whose tail is the CC. */
  | { t: "subjective"; text: string; ccLabel: string }
  /** The O: line, plus the radiographs when any were taken. */
  | { t: "objective"; same: boolean }
  /** `P:  Return for Recall in 6 months`, plus products when any were given. */
  | { t: "plan" }
  /** `Perio chart updated` — only when she said it was. */
  | { t: "perioChart" };

export interface NoteTemplate {
  visitType: VisitType;
  /** The AutoNoteName this re-states — null for a draft with no source (Sealant). */
  autoNote: string | null;
  lines: readonly NoteLine[];
}

/** `A:` for the four prophy templates — STE, HTE, the doctor, the findings. */
function assessment(
  exam: "comp" | "periodic" | null,
  fluoride: boolean,
  findings = true,
): NoteLine {
  return { t: "assessment", exam, fluoride, findings };
}

/** The A: line's procedure sentence when a template leaves `procedure` absent. Exported for the editor (TE-2). */
export const PROPHY_PROCEDURE = "Polished, flossed, scaled as needed";

const SRP_UPPER_SITES =
  "Anesthetic sites: PSA, MSA, ASA, 30 short. Topical anesthetic gel benzocaine 20%.";
const SRP_LOWER_SITES =
  "Anesthetic sites: IA, LB, Mental, Anterior Infiltration, 30 short. Topical anesthetic gel benzocaine 20%.";

/**
 * The SRP note's lines, with the two that differ between the per-quad drafts
 * and the multi-quad `srp` type passed in. One body, so the two cannot drift.
 */
function srpLines(sites: NoteLine, scaled: NoteLine): NoteLine[] {
  return [
    { t: "subjective", text: "Patient presents for SRP appointment.", ccLabel: "CC" },
    { t: "blank" },
    { t: "objective", same: true },
    { t: "control", id: "boneLoss", label: "SRP needed due to bone loss" },
    { t: "blank" },
    { t: "assessment", exam: null, fluoride: false, findings: false, procedure: null },
    { t: "blank" },
    { t: "control", id: "perioClass", label: "Perio class" },
    { t: "perioChart" },
    sites,
    { t: "control", id: "anesthetic" },
    { t: "control", id: "carps" },
    scaled,
    { t: "control", id: "calculus" },
    { t: "control", id: "plaque" },
    { t: "control", id: "bleeding" },
    { t: "control", id: "inflammation" },
    { t: "blank" },
    { t: "plan" },
    { t: "blank" },
    { t: "free", field: "rtc", label: "RTC" },
  ];
}

/**
 * DRAFT (feedback round 1): one SRP quadrant, from `SRP Upper` (quads 1, 2) or
 * `SRP Lower` (3, 4). ONE shape, parameterised by the quadrant: the only
 * differences are the quad number and the upper/lower injection sites the
 * source notes print. Two source lines are deliberately NOT carried — "neg
 * aspirations, pt tolerated well" and "Procedure lasted 1 hour and 37 minutes"
 * are flat claims no template can know; she types them, or they are not said.
 * Pending the practice hygienist's approval.
 */
function srpQuad(quad: 1 | 2 | 3 | 4): NoteTemplate {
  const upper = quad <= 2;
  return {
    visitType: `srp_quad_${quad}` as VisitType,
    autoNote: upper ? "SRP Upper" : "SRP Lower",
    lines: srpLines(
      { t: "text", text: upper ? SRP_UPPER_SITES : SRP_LOWER_SITES },
      { t: "text", text: `Cavitron and hand scaled Quad ${quad}` },
    ),
  };
}

/**
 * DRAFT: the ONE SRP type, for any combination of quads (slip `srpQuads`). The
 * per-quad note's lines exactly, except the sites sentence follows the arches
 * picked and the scaled line names every quad picked. Pending approval.
 */
const SRP_TEMPLATE: NoteTemplate = {
  visitType: "srp",
  autoNote: "SRP Upper",
  lines: srpLines({ t: "srpSites" }, { t: "srpScaled" }),
};

/**
 * DRAFT (feedback round 1): FMD and 4346 share the practice's `FMD/4346` note;
 * the A: and P: lines name which one this is. The source's prefilled "RTC: 6-8
 * wks fine scale" becomes the ordinary RTC box. Pending approval.
 */
function fmdLike(visitType: "fmd" | "d4346", code: "FMD" | "4346"): NoteTemplate {
  return {
    visitType,
    autoNote: "FMD/4346",
    lines: [
      { t: "text", text: "S:  Patient has irritated gum tissues causing bleeding and sensitivity." },
      { t: "blank" },
      { t: "objective", same: true },
      { t: "control", id: "inflammation", label: "Inflammation/bleeding" },
      { t: "blank" },
      { t: "text", text: `A:  ${code} needed to get gums to ideal health.` },
      { t: "blank" },
      { t: "text", text: `P:  ${code}` },
      { t: "blank" },
      {
        t: "assessment",
        exam: null,
        fluoride: false,
        findings: false,
        procedure: "Cavitron and hand scaled full mouth, flossed and checked",
        lead: false,
      },
      { t: "blank" },
      { t: "control", id: "oh" },
      { t: "control", id: "perioClass", label: "Perio" },
      { t: "control", id: "calculus" },
      { t: "control", id: "plaque" },
      { t: "control", id: "bleeding" },
      { t: "control", id: "stain" },
      { t: "control", id: "mallampati" },
      { t: "blank" },
      { t: "control", id: "pedBehavior" },
      { t: "blank" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  };
}

/**
 * The five templates.
 *
 * Read these beside `docs/hyg-autonotes/autonotes.json`. Section for section,
 * label for label, in the source's own order — including the fact that Adult
 * Prophy Recall drops OH and Bone Loss while the NP note keeps both, and that
 * Perio Maint is the only one that asks for sub and supra calculus separately.
 */
export const NOTE_TEMPLATES: Record<VisitType, NoteTemplate> = {
  adult_prophy_np: {
    visitType: "adult_prophy_np",
    autoNote: "Adult Prophy NP",
    lines: [
      {
        t: "subjective",
        text: "Patient presents for new pt appointment.",
        ccLabel: "Chief complaint",
      },
      { t: "blank" },
      { t: "objective", same: false },
      { t: "blank" },
      assessment("comp", false),
      { t: "blank" },
      { t: "plan" },
      { t: "blank" },
      { t: "control", id: "oh" },
      { t: "control", id: "perioStatus" },
      { t: "control", id: "boneLoss" },
      { t: "control", id: "plaque" },
      { t: "control", id: "calculus" },
      { t: "control", id: "bleeding" },
      { t: "control", id: "stain" },
      { t: "control", id: "mallampati" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },

  adult_prophy_recall: {
    visitType: "adult_prophy_recall",
    autoNote: "Adult Prophy Recall",
    lines: [
      {
        t: "subjective",
        text: "Patient presents for recall appointment.",
        ccLabel: "Chief complaint",
      },
      { t: "blank" },
      { t: "objective", same: true },
      { t: "blank" },
      assessment("periodic", false),
      { t: "blank" },
      { t: "plan" },
      { t: "blank" },
      // The recall note asks for fewer rows than the new-patient one. That is
      // the practice's own choice and it is not this file's to "improve".
      { t: "control", id: "perioStatus", label: "Perio" },
      { t: "control", id: "plaque" },
      { t: "control", id: "calculus" },
      { t: "control", id: "bleeding" },
      { t: "control", id: "stain" },
      { t: "control", id: "mallampati" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },

  child_prophy_np: {
    visitType: "child_prophy_np",
    autoNote: "Child Prophy NP",
    lines: [
      {
        t: "subjective",
        text: "Patient presents for new pt appointment.",
        ccLabel: "Chief complaint",
      },
      { t: "blank" },
      { t: "objective", same: false },
      { t: "blank" },
      assessment("comp", true),
      { t: "blank" },
      { t: "plan" },
      { t: "blank" },
      { t: "control", id: "oh" },
      { t: "control", id: "plaque" },
      { t: "control", id: "calculus" },
      { t: "control", id: "bleeding" },
      { t: "control", id: "stain" },
      { t: "blank" },
      { t: "control", id: "pedBehavior" },
      { t: "blank" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },

  child_prophy_recall: {
    visitType: "child_prophy_recall",
    autoNote: "Child Prophy Recall",
    lines: [
      {
        t: "subjective",
        text: "Patient presents for recall appointment.",
        ccLabel: "Chief complaint",
      },
      { t: "blank" },
      { t: "objective", same: true },
      { t: "blank" },
      assessment("periodic", true),
      { t: "blank" },
      { t: "plan" },
      { t: "blank" },
      { t: "control", id: "oh" },
      { t: "control", id: "plaque" },
      { t: "control", id: "calculus" },
      { t: "control", id: "bleeding" },
      { t: "control", id: "stain" },
      { t: "blank" },
      { t: "control", id: "pedBehavior" },
      { t: "blank" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },

  perio_maint: {
    visitType: "perio_maint",
    autoNote: "Perio Maint",
    lines: [
      {
        t: "subjective",
        text: "Patient presents for perio maintenance appointment.",
        ccLabel: "CC",
      },
      { t: "blank" },
      { t: "objective", same: true },
      { t: "blank" },
      // No doctor clause: the source template has no exam sentence in it.
      assessment(null, false, false),
      { t: "blank" },
      { t: "plan" },
      { t: "blank" },
      { t: "control", id: "perioClass" },
      { t: "perioChart" },
      { t: "control", id: "plaque" },
      { t: "control", id: "subCalculus" },
      { t: "control", id: "supraCalculus" },
      { t: "control", id: "boneLoss" },
      { t: "control", id: "bleeding" },
      { t: "control", id: "stain" },
      { t: "control", id: "mallampati", label: "Mallampati class" },
      // Its A: line has no Findings slot, and dropping what a hygienist typed is
      // worse than one extra line. So the box gets its own line here instead.
      { t: "free", field: "findings", label: "Findings" },
      { t: "blank" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },

  // ── DRAFTS, feedback round 1 — pending the practice hygienist's approval ──
  srp: SRP_TEMPLATE,
  // Retired (RETIRED_VISIT_TYPES): still render, for the slips that hold them.
  srp_quad_1: srpQuad(1),
  srp_quad_2: srpQuad(2),
  srp_quad_3: srpQuad(3),
  srp_quad_4: srpQuad(4),

  // No practice auto note to follow: the prophy notes' S/O/P frame around the
  // procedure. The ordinary Findings line, NOT relabelled — that box is the
  // slip's hygiene findings, which also reach TC as areas of concern, so a
  // "Teeth sealed" label would put the sealed teeth in a TC case as a concern.
  sealant: {
    visitType: "sealant",
    autoNote: null,
    lines: [
      { t: "subjective", text: "Patient presents for sealant appointment.", ccLabel: "Chief complaint" },
      { t: "blank" },
      { t: "objective", same: true },
      { t: "blank" },
      {
        t: "text",
        text: "A:  Teeth isolated, etched, rinsed and dried. Sealant placed and light cured. Occlusion checked.",
      },
      { t: "free", field: "findings", label: "Findings" },
      { t: "blank" },
      { t: "plan" },
      { t: "blank" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },

  // From `LAPT CO2 laser`. The source's fixed "UR quad" becomes whichever Laser
  // chips she tapped on the slip, so the note never names a quadrant nobody
  // lasered. The source's first line ("In addition to procedures and anesthetic
  // used include:") is an instruction to the person typing, and is dropped.
  laser: {
    visitType: "laser",
    autoNote: "LAPT CO2 laser",
    lines: [
      { t: "text", text: "Laser Periodontal Therapy, bacterial reduction with CO2 laser." },
      { t: "doneAreas", prefix: "laser-", label: "Quadrants" },
      {
        t: "text",
        text: "1.5/20 HZ @ .7 watts, PW 100mm handpiece, perio insert with perio tip, 30 sec or less per tooth.",
      },
      { t: "text", text: "No adverse reactions. Post op instructions given. Laser safety glasses worn." },
      { t: "blank" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },

  fmd: fmdLike("fmd", "FMD"),
  d4346: fmdLike("d4346", "4346"),

  // From `Fluoride Varnish` ("5% sodium fluoride varnish"), in the prophy frame.
  fl2: {
    visitType: "fl2",
    autoNote: "Fluoride Varnish",
    lines: [
      { t: "subjective", text: "Patient presents for fluoride application.", ccLabel: "Chief complaint" },
      { t: "blank" },
      { t: "objective", same: true },
      { t: "blank" },
      { t: "text", text: "A:  5% sodium fluoride varnish applied." },
      { t: "blank" },
      { t: "plan" },
      { t: "blank" },
      { t: "free", field: "rtc", label: "RTC" },
    ],
  },
};

/**
 * TE-1: the lines a visit type's note is made from — the office's saved
 * template when the caller passes one, else the shipped NOTE_TEMPLATES lines.
 *
 * EVERY helper below takes the same optional `template`, and the server and
 * the form pass the SAME effective lines to all of them and to renderVisitNote,
 * so a row she can fill in is a row the note prints whichever template is in
 * force. Absent, each helper reads NOTE_TEMPLATES exactly as it always did.
 */
export function templateLines(visitType: VisitType, template?: readonly NoteLine[]): readonly NoteLine[] {
  // Array.isArray, not `??`: these helpers are handed to Array methods as
  // callbacks (`VISIT_TYPES.filter(noteLinePlacementFallsBack)`), which pass
  // the element's INDEX as the second argument. A number is "no template".
  return Array.isArray(template) ? template : NOTE_TEMPLATES[visitType].lines;
}

/**
 * The rows a visit type's form shows, in the note's own order.
 *
 * THE FORM IS GENERATED FROM THE TEMPLATE. A hand-kept second list would drift,
 * and the drift would be a chip she filled in that no note prints.
 */
export function controlsFor(visitType: VisitType, template?: readonly NoteLine[]): NoteControlId[] {
  const ids: NoteControlId[] = [];
  for (const l of templateLines(visitType, template)) {
    if (l.t === "control") ids.push(l.id);
    if (l.t === "assessment") {
      ids.push("ste", "hte");
      if (l.exam !== null) ids.push("drs");
    }
  }
  return ids;
}

/** The label the NOTE prints for a row of this visit type. */
export function controlLabel(visitType: VisitType, id: NoteControlId, template?: readonly NoteLine[]): string {
  for (const l of templateLines(visitType, template)) {
    if (l.t === "control" && l.id === id) return l.label ?? NOTE_CONTROLS[id].label;
  }
  return NOTE_CONTROLS[id].label;
}

/**
 * TE-3b: THE ONE ANSWER to "what may be picked for this fill-in" — the
 * template line's own `options` when the office gave it some, else the
 * built-in NOTE_CONTROLS[id].options. The form (which chips it offers), the
 * renderer (which picks it prints) and the editor all ask this, with the SAME
 * effective template the note is composed from. `drs` has no built-in options
 * (the office's doctors are handed to the form at runtime) and can never carry
 * its own, so it answers [] here as it always did.
 */
export function effectiveOptions(
  visitType: VisitType,
  id: NoteControlId,
  template?: readonly NoteLine[],
): readonly string[] {
  for (const l of templateLines(visitType, template)) {
    if (l.t === "control" && l.id === id) return l.options ?? NOTE_CONTROLS[id].options;
  }
  return NOTE_CONTROLS[id].options;
}

/**
 * TE-3b (fix round 1 — ONE RULE EVERYWHERE): the stored picks of one row that
 * are NOT among the row's CURRENT effective choices (effectiveOptions), whether
 * those are the office's own or CareIN's. They are not printed (printedField)
 * and the form names them on the row, so the form and the note always agree —
 * including after a visit-type switch, a Reset, a Restore, a Copy or "Use
 * CareIN's choices", none of which touches the slip.
 *
 * EXEMPT (never drops anything, exactly as before TE-3b): a typed fill-in
 * (PROMPT_ONLY_CONTROLS) and a row whose effective choices are empty — the
 * doctor (`drs`), whose choices are the office's doctors, handed to the form at
 * runtime.
 *
 * A note whose stored picks are all valid choices prints byte-identically.
 */
export function droppedGrades(
  visitType: VisitType,
  id: NoteControlId,
  field: NoteField | undefined,
  template?: readonly NoteLine[],
): string[] {
  if (!field || PROMPT_ONLY_CONTROLS.has(id)) return [];
  const current = effectiveOptions(visitType, id, template);
  if (current.length === 0) return [];
  return field.grades.filter((g) => !current.includes(g));
}

/**
 * TE-3b: the row's answer as the note prints it — its picks minus
 * droppedGrades. The typed detail is ALWAYS kept: words she typed are never
 * silently dropped (the form's notice tells her to pick again).
 */
export function printedField(
  visitType: VisitType,
  id: NoteControlId,
  field: NoteField | undefined,
  template?: readonly NoteLine[],
): NoteField | undefined {
  const dropped = droppedGrades(visitType, id, field, template);
  if (!field || dropped.length === 0) return field;
  return { ...field, grades: field.grades.filter((g) => !dropped.includes(g)) };
}

/** Whether this visit type's note has a `Perio chart updated` line. */
export function hasPerioChartLine(visitType: VisitType, template?: readonly NoteLine[]): boolean {
  return templateLines(visitType, template).some((l) => l.t === "perioChart");
}

/** The free-text boxes this visit type's note prints, in its own order. */
export function freeFieldsFor(visitType: VisitType, template?: readonly NoteLine[]): NoteFreeField[] {
  const out: NoteFreeField[] = [];
  for (const l of templateLines(visitType, template)) {
    if (l.t === "subjective") out.push("chiefComplaint");
    if (l.t === "assessment" && l.findings) out.push("findings");
    if (l.t === "free" && !out.includes(l.field)) out.push(l.field);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Auto-picking the visit type from the appointment
// ─────────────────────────────────────────────────────────────────────────────

/**
 * What the appointment says this visit is — or `null`, which means ASK HER.
 *
 * The rule is deliberately narrow. Open Dental appointment type labels are free
 * text a front desk types, and the cost of a wrong guess here is a chart note
 * written against the wrong template. So:
 *
 *   · `perio maint` / `perio maintenance` / `PM` wins outright.
 *   · The label must say whether it is a CHILD's visit. Nothing else can:
 *     age is not on the appointment, and "Prophy" alone is neither.
 *   · New-patient vs recall comes from the label, and ONLY falls back to Open
 *     Dental's own `isNewPatient` when the label is silent about it. A `null`
 *     there means nobody knows, so nothing is guessed.
 *
 * Anything this cannot read cleanly returns `null` and the hygienist picks. A
 * suggestion is also never applied silently: the form says it came from the
 * appointment type, and one tap changes it.
 */
export function suggestVisitType(input: {
  apptTypeLabel: string | null;
  isNewPatient: boolean | null;
}): VisitType | null {
  const raw = (input.apptTypeLabel ?? "").toLowerCase().trim();
  if (raw === "") return null;
  // Padded with spaces so `pm` cannot match inside `pmt`, and every separator
  // an appointment type might use (`-`, `/`, `_`) reads as a word boundary.
  const label = ` ${raw.replace(/[^a-z0-9]+/g, " ").trim()} `;
  const has = (needle: string) => label.includes(` ${needle} `);

  if (label.includes(" perio ") && (has("maint") || has("maintenance") || has("pm"))) {
    return "perio_maint";
  }
  if (has("pm") && !has("prophy")) return "perio_maint";

  const child = has("child") || has("ped") || has("peds") || has("pedo") || has("kid");
  const adult = has("adult");
  // Neither said: "Prophy 60" could be anybody, and a child's note on an adult
  // is a wrong note. She picks.
  if (child === adult) return null;

  const np = has("np") || label.includes(" new pt ") || label.includes(" new patient ");
  const recall = has("rc") || has("recall") || has("recare");
  let newPatient: boolean | null = null;
  if (np && !recall) newPatient = true;
  else if (recall && !np) newPatient = false;
  else if (!np && !recall) newPatient = input.isNewPatient;

  if (newPatient === null) return null;
  if (child) return newPatient ? "child_prophy_np" : "child_prophy_recall";
  return newPatient ? "adult_prophy_np" : "adult_prophy_recall";
}

// ─────────────────────────────────────────────────────────────────────────────
// Rendering
// ─────────────────────────────────────────────────────────────────────────────

/** Everything the renderer needs that is not a template. */
export interface RenderNoteInput {
  visitType: VisitType;
  fields: Record<string, NoteField | undefined>;
  chiefComplaint: string;
  findings: string;
  rtc: string;
  /** Chip ids from the slip's `doneToday`. Only `fluoride` is read. */
  doneToday: readonly string[];
  xrayTypes: readonly string[];
  productsDispensed: readonly string[];
  /** Months to the next hygiene visit, or null — never defaulted to six. */
  recallMonths: number | null;
  /** `yes` / `no` / null, for Perio Maint's chart line. */
  perioChartUpdated: "yes" | "no" | null;
  /**
   * The slip's `srpQuads`. Only the `srp` template reads it. Optional so every
   * caller written before it renders exactly what it did.
   */
  srpQuads?: readonly number[];
  /**
   * The slip's LIVE PA details (contract.paDetailsText: '' unless PAs is
   * picked). Printed under the radiographs line. Optional so every caller
   * written before it renders exactly what it did.
   */
  paDetails?: string;
  /**
   * HN-1: the office's own Done-today lines, ALREADY RESOLVED for the visit's
   * office and ON only (the server loads them from hyg_note_lines for the
   * office it derived from the visit). Optional so every caller written before
   * it — and every parity fixture — renders exactly what it did.
   */
  officeNoteLines?: readonly OfficeNoteLine[];
  /**
   * HN-2: the slip's free-form Additional notes. Printed LAST — after the
   * template and the office lines — under "Additional notes:", shaped by
   * `additionalNotes.ts`. Optional, and absent/empty/whitespace prints nothing,
   * so every caller written before it renders exactly what it did.
   */
  additionalNotes?: string;
  /**
   * TE-1: the office's EFFECTIVE template lines for this visit type
   * (services/hyg/noteTemplateStore.js effectiveTemplate), already validated.
   * Absent = NOTE_TEMPLATES[visitType].lines, so every caller written before
   * it renders byte-identically. The office lines (HN-1/HN-1b) are placed on
   * top of whichever lines these are, and the Additional notes block (HN-2) is
   * still appended after them — it is not a template line.
   */
  template?: readonly NoteLine[];
}

/** How the note indents a continuation line (radiographs, products, office lines). */
const CONTINUATION = "    ";

/**
 * One sentence, compared the way "the note already says this" is meant:
 * case-insensitive, inner whitespace collapsed, surrounding spaces and a
 * trailing period ignored.
 */
function sentenceKey(text: string): string {
  return text.trim().replace(/\s+/g, " ").replace(/\.$/, "").trim().toLowerCase();
}

/**
 * Every sentence already in these note lines. A line is split after a period
 * or a colon followed by whitespace, and at the note's own two-space part
 * separator — so `A:  5% sodium fluoride varnish applied.` holds the sentence
 * `5% sodium fluoride varnish applied`.
 */
function sentencesIn(lines: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const l of lines) {
    for (const part of l.split(/(?<=[.:])\s+|\s{2,}/)) {
      const key = sentenceKey(part);
      if (key) out.add(key);
    }
  }
  return out;
}

/** One office line that survived the skip rule: its trimmed wording and where it prints. */
interface PlacedOfficeLine {
  text: string;
  placement: HygNoteLinePlacement;
}

/**
 * The office lines this visit prints, in DONE_TODAY_OPTIONS (trigger) order:
 * ON lines whose trigger a ticked chip fires, minus any sentence the note
 * already says (Fl2 says the fluoride sentence itself) or an earlier office
 * line already added. The skip rule runs BEFORE placement, so it is the same
 * for every placement.
 */
function officeLinesFor(input: RenderNoteInput, rendered: readonly string[]): PlacedOfficeLine[] {
  const lines = input.officeNoteLines ?? [];
  if (lines.length === 0) return [];
  const said = sentencesIn(rendered);
  const out: PlacedOfficeLine[] = [];
  for (const trigger of doneTodayTriggers(input.doneToday)) {
    const line = lines.find((l) => l.trigger === trigger);
    if (!line) continue;
    const text = line.text.trim();
    const key = sentenceKey(text);
    if (!key || said.has(key)) continue;
    said.add(key);
    out.push({ text, placement: placementOf(line) });
  }
  return out;
}

/** The template line index of the A: line, or -1 (Sealant, Laser, Fl2). */
function assessmentIndex(lines: readonly NoteLine[]): number {
  return lines.findIndex((l) => l.t === "assessment");
}

/** The template line index of the plan line, else the RTC line, else -1. */
function stopIndex(lines: readonly NoteLine[]): number {
  const plan = lines.findIndex((l) => l.t === "plan");
  if (plan >= 0) return plan;
  return lines.findIndex((l) => l.t === "free" && l.field === "rtc");
}

/**
 * HN-1's position for a template with NO assessment line: the end of the body —
 * after the last non-blank line before the plan line (or, with no plan, the
 * RTC line). Every placement prints here in such a template.
 */
function endOfBodyAt(lines: readonly NoteLine[], lineEnds: readonly number[]): number {
  const stop = stopIndex(lines);
  if (stop < 0) return lineEnds[lines.length - 1] ?? 0;
  let i = stop - 1;
  while (i >= 0 && lines[i].t === "blank") i -= 1;
  return i >= 0 ? lineEnds[i] : 0;
}

/**
 * Whether this visit type's note has no assessment line, so every placement
 * prints at the end of the body (HN-1's position) rather than where its label
 * says. The settings page states it for these visit types.
 */
export function noteLinePlacementFallsBack(visitType: VisitType, template?: readonly NoteLine[]): boolean {
  return assessmentIndex(templateLines(visitType, template)) < 0;
}

/**
 * Put the office lines into the rendered note, each by its placement. `out` is
 * the note as rendered without them; `lineEnds[i]` is `out.length` after
 * template line i.
 *
 *   No assessment line   every line, indented, at the end of the body (HN-1).
 *   under_assessment     indented, directly under the A: line (HN-1).
 *   …_spaced             a blank line, then indented, under those.
 *   same_line            appended to the A: line, two spaces before each.
 *   above_plan           indented, directly above the plan / RTC line.
 *
 * With every line on `under_assessment` this is HN-1's splice exactly, so the
 * note is byte-identical to develop (noteLinePlacement.golden.json pins it).
 */
function placeOfficeLines(
  out: string[],
  template: readonly NoteLine[],
  lineEnds: readonly number[],
  office: readonly PlacedOfficeLine[],
): void {
  const indented = (p: HygNoteLinePlacement) =>
    office.filter((l) => l.placement === p).map((l) => `${CONTINUATION}${l.text}`);

  const a = assessmentIndex(template);
  if (a < 0) {
    out.splice(endOfBodyAt(template, lineEnds), 0, ...office.map((l) => `${CONTINUATION}${l.text}`));
    return;
  }

  // Bottom-up, so each splice leaves the earlier positions where they were.
  const abovePlan = indented("above_plan");
  if (abovePlan.length > 0) {
    const stop = stopIndex(template);
    // The plan / RTC line starts where the template line before it ended.
    const at = stop > 0 ? lineEnds[stop - 1] : stop === 0 ? 0 : out.length;
    out.splice(at, 0, ...abovePlan);
  }

  const under = indented("under_assessment");
  const spaced = indented("under_assessment_spaced");
  const below = [...under, ...(spaced.length > 0 ? ["", ...spaced] : [])];
  if (below.length > 0) out.splice(lineEnds[a], 0, ...below);

  const same = office.filter((l) => l.placement === "same_line").map((l) => l.text);
  // The A: line renders as exactly one line, so it is the last line template
  // line `a` produced. Nothing is added to the office's wording — no period.
  if (same.length > 0) out[lineEnds[a] - 1] = [out[lineEnds[a] - 1], ...same].join("  ");
}

/**
 * `Label: value` — and `Label: ` when there is no value.
 *
 * The trailing space on an empty one is not an accident. It is what their own
 * notes look like where nobody answered, and it is the visible difference
 * between a question left open and an answer somebody invented.
 */
function labelled(label: string, value: string): string {
  return `${label}: ${value}`;
}

const FREE_FIELD_READERS: Record<NoteFreeField, (i: RenderNoteInput) => string> = {
  chiefComplaint: (i) => i.chiefComplaint,
  findings: (i) => i.findings,
  rtc: (i) => i.rtc,
};

/**
 * The note, as the lines that go in the chart.
 *
 * PURE. No clock, no request, no database. The treatment block and the
 * signature block are appended by the composer, which is the only place that
 * knows who is signed in and what was proposed today.
 */
export function renderVisitNote(input: RenderNoteInput): string[] {
  const template = templateLines(input.visitType, input.template);
  const out: string[] = [];
  const field = (id: NoteControlId) => input.fields[id];
  /** out.length after each template line — where an office line can be spliced in. */
  const lineEnds: number[] = [];

  for (const l of template) {
    renderLine(l);
    lineEnds.push(out.length);
  }

  // HN-1: the office's own Done-today lines; HN-1b: each where its placement
  // says. With none, `out` is untouched — byte-identical to the note before
  // office lines existed.
  const office = officeLinesFor(input, out);
  if (office.length > 0) placeOfficeLines(out, template, lineEnds, office);

  // HN-2: her Additional notes, after everything above. Nothing when empty.
  out.push(...additionalNotesLines(input.additionalNotes, out[out.length - 1]));

  return out;

  function renderLine(l: NoteLine): void {
    switch (l.t) {
      case "text":
        out.push(l.text);
        break;

      case "blank":
        out.push("");
        break;

      case "subjective":
        out.push(`S:  ${l.text}  ${labelled(l.ccLabel, input.chiefComplaint.trim())}`);
        break;

      case "objective":
        out.push(`O:  Reviewed medical history with patient.${l.same ? "  Same" : ""}`);
        // The source templates have no radiographs slot, and a hygienist who
        // ticked FMX has recorded something a chart note must not lose.
        if (input.xrayTypes.length > 0) {
          out.push(`    Radiographs taken: ${input.xrayTypes.join(", ")}`);
        }
        // The same labeled line the slip and the checkout card print, right
        // under the radiographs it describes. Nothing when it is not live.
        if (input.paDetails && input.paDetails.trim()) {
          out.push(`    PA details: ${input.paDetails.trim()}`);
        }
        break;

      case "assessment": {
        // TE-3b: STE and HTE are form rows too (CareIN's choices only), so the
        // same one rule applies; the doctor is exempt (runtime choices).
        const printed = (id: "ste" | "hte") => fieldText(printedField(input.visitType, id, field(id), template));
        const ste = labelled("STE", printed("ste"));
        const parts = [l.lead === false ? ste : `A:   ${ste}`, labelled("HTE", printed("hte"))];
        const fluoride = l.fluoride && input.doneToday.includes("fluoride");
        const procedure = l.procedure === undefined ? PROPHY_PROCEDURE : l.procedure;
        if (procedure !== null) parts.push(`${procedure}${fluoride ? ", FL2TX" : ""}.`);
        if (l.exam !== null) {
          const drs = fieldText(field("drs"));
          // `Dr.` with nothing after it is the source template's own blank.
          parts.push(`${drs ? `Dr. ${drs}` : "Dr."} performed ${l.exam} exam.`);
        }
        if (l.findings) parts.push(labelled("Findings", input.findings.trim()));
        out.push(parts.join("  "));
        break;
      }

      case "plan":
        out.push(
          input.recallMonths === null
            ? "P:  Return for Recall"
            : `P:  Return for Recall in ${input.recallMonths} months`,
        );
        if (input.productsDispensed.length > 0) {
          out.push(`    Products dispensed: ${input.productsDispensed.join(", ")}`);
        }
        break;

      case "perioChart":
        // A flat assertion in the source. Here it is only printed when she said
        // so, and an unanswered one keeps the label and the blank.
        if (input.perioChartUpdated === "yes") out.push("Perio chart updated");
        else if (input.perioChartUpdated === "no") out.push("Perio chart NOT updated");
        else out.push(labelled("Perio chart updated", ""));
        break;

      case "control":
        // TE-3b: a pick that is not one of this row's current choices (the
        // office's own or CareIN's) is not printed (printedField). With valid
        // picks this is field(l.id) itself.
        out.push(labelled(l.label ?? NOTE_CONTROLS[l.id].label, fieldText(printedField(input.visitType, l.id, field(l.id), template))));
        break;

      case "doneAreas": {
        const areas = input.doneToday
          .filter((id) => id.startsWith(l.prefix))
          .map((id) => id.slice(l.prefix.length).toUpperCase());
        out.push(labelled(l.label, areas.join(", ")));
        break;
      }

      case "free":
        out.push(labelled(l.label, FREE_FIELD_READERS[l.field](input).trim()));
        break;

      case "srpSites": {
        const quads = input.srpQuads ?? [];
        if (quads.some((q) => q === 1 || q === 2)) out.push(SRP_UPPER_SITES);
        if (quads.some((q) => q === 3 || q === 4)) out.push(SRP_LOWER_SITES);
        break;
      }

      case "srpScaled": {
        const quads = (input.srpQuads ?? [])
          .filter((q, i, all) => all.indexOf(q) === i)
          .sort((a, b) => a - b);
        // Unpicked keeps the label and the blank, this file's rule — never a
        // quad nobody scaled.
        out.push(`Cavitron and hand scaled Quad ${quads.join(", ")}`);
        break;
      }
    }
  }
}
