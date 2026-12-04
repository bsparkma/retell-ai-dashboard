/**
 * TE-1: hygiene note templates as DATA — per office, versioned, with the
 * shipped NOTE_TEMPLATES as the default.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT THIS FILE IS
 * ═════════════════════════════════════════════════════════════════════════════
 * noteTemplates.ts holds the practice's notes as typed `NoteLine[]`. Practices
 * must be able to change the wording, order and spacing of their own notes, so
 * a template can now also be a ROW: an office's saved `NoteLine[]`, stored as
 * jsonb in hyg_note_templates (tenant migration 1796700000000). This file is
 * the shared rule set for such a row:
 *
 *   NoteLineSchema           the NoteLine union EXACTLY — every variant, every
 *                            field, .strict(). A compile-time check below fails
 *                            the build if the two ever drift.
 *   NoteTemplateLinesSchema  1–80 lines; every text field 1–500 characters of
 *                            one line of plain keyboard ASCII (HN-1's Open
 *                            Dental-safe rule, plainOneLineProblem). The server
 *                            also runs sanitizeForOd and refuses a change.
 *   templateProblems         what a saved template must still be: see below.
 *   templateSaveProblems     TE-3b: label rules checked only when a template
 *                            is SAVED (never on a stored row being loaded).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SMART BLOCKS KEEP THEIR LOGIC
 * ═════════════════════════════════════════════════════════════════════════════
 * Some lines are not wording but behaviour — the A: line packs STE, HTE, the
 * doctor and the findings; the P: line reads the recall interval; the perio
 * chart line prints only what she said. A saved template must keep EVERY smart
 * block its visit type's SHIPPED template has, each exactly once, and may not
 * add one the shipped template does not have (that would change what the form
 * asks and where office lines land). Inside a smart block only the fixed
 * WORDING is editable, and only where the block already has a text field:
 *
 *   subjective   text, ccLabel                 editable
 *   assessment   procedure (when not null)     editable
 *                exam, fluoride, findings, lead  LOCKED to the shipped block
 *   objective    same                          LOCKED
 *   doneAreas    label editable, prefix        LOCKED
 *   plan, perioChart, srpSites, srpScaled      no fields
 *
 * Plain lines (text, blank, control, free) can be reworded, reordered, added
 * and removed. Control ids must be NoteControlIds and free fields NoteFreeFields
 * (the schema), with no duplicates — counted the way the form counts them, so
 * a `ste` control beside an A: line is a duplicate. `ste`, `hte` and `drs`
 * belong to the A: line and cannot be plain rows at all: the note's typed-name
 * line prints the examining doctor only when the visit type has an exam, and
 * a stray `drs` row would make that true of a note with no exam sentence.
 *
 * Pure. No clock, no request, no database.
 */
import { z } from "zod";

import { plainOneLineProblem } from "./noteLines";
import {
  DRAFT_VISIT_TYPES,
  NOTE_CONTROLS,
  NOTE_TEMPLATES,
  PROMPT_ONLY_CONTROLS,
  NoteControlIdSchema,
  NoteFreeFieldSchema,
  RETIRED_VISIT_TYPES,
  VisitTypeSchema,
  controlsFor,
  type NoteControlId,
  type NoteFreeField,
  type NoteLine,
  type VisitType,
} from "./noteTemplates";

// ─────────────────────────────────────────────────────────────────────────────
// The schema
// ─────────────────────────────────────────────────────────────────────────────

/** The most lines a saved template may hold. The longest shipped one has 21. */
export const NOTE_TEMPLATE_MAX_LINES = 80;
/** The longest any one text field may be. The longest shipped one is ~105. */
export const NOTE_TEMPLATE_TEXT_MAX = 500;

/**
 * One piece of a template's fixed wording: not blank, at most 500 characters,
 * one line of plain keyboard characters — what Open Dental receives unchanged.
 */
const TemplateTextSchema = z
  .string()
  .max(NOTE_TEMPLATE_TEXT_MAX, `Keep each piece of wording to ${NOTE_TEMPLATE_TEXT_MAX} characters or fewer.`)
  .refine((t) => t.trim().length > 0, "Wording cannot be blank. Use a blank line instead.")
  .refine(
    (t) => plainOneLineProblem(t) === null,
    "Use one line of plain keyboard characters: no line breaks, tabs, curly quotes or long dashes.",
  );

/** TE-3b: the most choices an office may give one fill-in, and the longest one may be. */
export const NOTE_CONTROL_OPTIONS_MAX = 12;
export const NOTE_CONTROL_OPTION_TEXT_MAX = 60;

/** How two choices are compared for "the same choice": case and surrounding spaces ignored. */
export function choiceKey(choice: string): string {
  return choice.trim().toLowerCase();
}

/**
 * One choice of a fill-in: the same plain one-line wording rule as every other
 * piece of template wording (a picked choice is printed into a chart), capped
 * at 60 characters, with no surrounding spaces.
 */
const ControlOptionTextSchema = z
  .string()
  .max(NOTE_CONTROL_OPTION_TEXT_MAX, `Keep each choice to ${NOTE_CONTROL_OPTION_TEXT_MAX} characters or fewer.`)
  .refine((t) => t.trim().length > 0, "A choice cannot be empty. Remove it instead.")
  // Fix round 1 (F5): the server refuses surrounding spaces, as LABEL_SPACES
  // does for a label. The editor trims as she leaves the field.
  .refine((t) => t.trim().length === 0 || t === t.trim(), "A choice cannot start or end with a space.")
  .refine(
    (t) => plainOneLineProblem(t) === null,
    "Use one line of plain keyboard characters: no line breaks, tabs, curly quotes or long dashes.",
  );

/**
 * TE-3b: an office's own choices for one fill-in — 1 to 12, no two the same
 * (case and surrounding spaces ignored). Whether the fill-in may carry them at
 * all (not a typed one) is templateProblems' CONTROL_OPTIONS_NOT_ALLOWED.
 */
export const ControlOptionsSchema = z
  .array(ControlOptionTextSchema)
  .min(1, "A fill-in needs at least one choice. Use CareIN's choices instead.")
  .max(NOTE_CONTROL_OPTIONS_MAX, `A fill-in can have at most ${NOTE_CONTROL_OPTIONS_MAX} choices.`)
  .refine(
    (list) => new Set(list.map(choiceKey)).size === list.length,
    "Two choices are the same. Each choice must be different.",
  );

/** Done-today chip id prefixes, e.g. `laser-`. Locked to the shipped block; shape-checked here. */
const DoneAreasPrefixSchema = z.string().regex(/^[a-z0-9-]{1,40}$/);

/** One line of a template — the NoteLine union in noteTemplates.ts, exactly. */
export const NoteLineSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("text"), text: TemplateTextSchema }).strict(),
  z.object({ t: z.literal("blank") }).strict(),
  z
    .object({
      t: z.literal("control"),
      id: NoteControlIdSchema,
      label: TemplateTextSchema.optional(),
      options: ControlOptionsSchema.optional(),
    })
    .strict(),
  z.object({ t: z.literal("free"), field: NoteFreeFieldSchema, label: TemplateTextSchema }).strict(),
  z
    .object({
      t: z.literal("assessment"),
      exam: z.enum(["comp", "periodic"]).nullable(),
      fluoride: z.boolean(),
      findings: z.boolean(),
      procedure: TemplateTextSchema.nullable().optional(),
      lead: z.boolean().optional(),
    })
    .strict(),
  z.object({ t: z.literal("doneAreas"), prefix: DoneAreasPrefixSchema, label: TemplateTextSchema }).strict(),
  z.object({ t: z.literal("srpSites") }).strict(),
  z.object({ t: z.literal("srpScaled") }).strict(),
  z.object({ t: z.literal("subjective"), text: TemplateTextSchema, ccLabel: TemplateTextSchema }).strict(),
  z.object({ t: z.literal("objective"), same: z.boolean() }).strict(),
  z.object({ t: z.literal("plan") }).strict(),
  z.object({ t: z.literal("perioChart") }).strict(),
]);

/**
 * COMPILE-TIME PROOF that the schema and the union are the same type, both
 * ways. A variant or field added to NoteLine without the schema (or the other
 * way round) makes `pnpm run check` fail here rather than a saved template
 * quietly losing a field.
 */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const NOTE_LINE_SCHEMA_MATCHES_UNION: Same<z.infer<typeof NoteLineSchema>, NoteLine> = true;

/** A whole saved template: 1 to 80 lines. */
export const NoteTemplateLinesSchema = z
  .array(NoteLineSchema)
  .min(1, "A template needs at least one line.")
  .max(NOTE_TEMPLATE_MAX_LINES, `A template can hold at most ${NOTE_TEMPLATE_MAX_LINES} lines.`);

/** Every text field of a template, in line order — what the server runs sanitizeForOd over. */
export function templateWording(lines: readonly NoteLine[]): string[] {
  const out: string[] = [];
  for (const l of lines) {
    switch (l.t) {
      case "text":
        out.push(l.text);
        break;
      case "control":
        if (l.label !== undefined) out.push(l.label);
        // TE-3b: a picked choice is printed into the chart, so the save
        // route's Open Dental-safe check covers every choice too.
        if (l.options !== undefined) out.push(...l.options);
        break;
      case "free":
      case "doneAreas":
        out.push(l.label);
        break;
      case "subjective":
        out.push(l.text, l.ccLabel);
        break;
      case "assessment":
        if (typeof l.procedure === "string") out.push(l.procedure);
        break;
      default:
        break;
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// What a saved template must still be
// ─────────────────────────────────────────────────────────────────────────────

/** The lines whose BEHAVIOUR a template cannot change. */
export const SMART_BLOCKS = [
  "assessment",
  "subjective",
  "objective",
  "plan",
  "doneAreas",
  "srpSites",
  "srpScaled",
  "perioChart",
] as const;
export type SmartBlock = (typeof SMART_BLOCKS)[number];

/** What each smart block is called on a refusal, in the words the note uses. */
export const SMART_BLOCK_LABELS: Record<SmartBlock, string> = {
  assessment: "the A: line",
  subjective: "the S: line",
  objective: "the O: line",
  plan: "the P: line",
  doneAreas: "the areas line",
  srpSites: "the anesthetic sites line",
  srpScaled: "the scaled quadrants line",
  perioChart: "the perio chart line",
};

/** The A: line's own rows. Never a plain row (see the header). */
export const ASSESSMENT_CONTROLS: ReadonlySet<NoteControlId> = new Set<NoteControlId>(["ste", "hte", "drs"]);

export const TemplateProblemCodeSchema = z.enum([
  "SMART_BLOCK_MISSING",
  "SMART_BLOCK_DUPLICATED",
  "SMART_BLOCK_ADDED",
  "SMART_BLOCK_LOGIC_CHANGED",
  "CONTROL_RESERVED",
  "CONTROL_DUPLICATED",
  "FREE_FIELD_DUPLICATED",
  // TE-3b — on load AND save: own choices on a fill-in that has none to replace.
  "CONTROL_OPTIONS_NOT_ALLOWED",
  // TE-3b — SAVE ONLY (templateSaveProblems), never on a stored row.
  "LABEL_SPACES",
  "LABEL_TRAILING_COLON",
  "LABEL_DUPLICATED",
]);
export type TemplateProblemCode = z.infer<typeof TemplateProblemCodeSchema>;

/** One named reason a template cannot be saved (or, stored, cannot be used). */
export interface TemplateProblem {
  code: TemplateProblemCode;
  message: string;
  /** TE-3b: the indexes of the lines that cause it, when known (the editor shows it beside them). */
  lines?: number[];
}

const SMART_BLOCK_SET: ReadonlySet<string> = new Set<string>(SMART_BLOCKS);

function isSmart(l: NoteLine): l is Extract<NoteLine, { t: SmartBlock }> {
  return SMART_BLOCK_SET.has(l.t);
}

/**
 * The behaviour of a smart block, as one comparable string. Two blocks with the
 * same key behave the same; only their wording can differ.
 */
function logicKey(l: NoteLine): string {
  switch (l.t) {
    case "assessment":
      return JSON.stringify({
        exam: l.exam,
        fluoride: l.fluoride,
        findings: l.findings,
        // `lead` absent prints "A:"; only an explicit false drops it.
        lead: l.lead !== false,
        // null prints no procedure sentence at all; that is behaviour, not wording.
        procedureSentence: l.procedure !== null,
      });
    case "objective":
      return JSON.stringify({ same: l.same });
    case "doneAreas":
      return JSON.stringify({ prefix: l.prefix });
    default:
      return "{}";
  }
}

/** The free-text boxes these lines print, one entry per printing — duplicates kept. */
function freeFieldPrintings(lines: readonly NoteLine[]): NoteFreeField[] {
  const out: NoteFreeField[] = [];
  for (const l of lines) {
    if (l.t === "subjective") out.push("chiefComplaint");
    if (l.t === "assessment" && l.findings) out.push("findings");
    if (l.t === "free") out.push(l.field);
  }
  return out;
}

/** The values that appear more than once, in first-seen order. */
function duplicates<T>(values: readonly T[]): T[] {
  const seen = new Set<T>();
  const dup: T[] = [];
  for (const v of values) {
    if (seen.has(v) && !dup.includes(v)) dup.push(v);
    seen.add(v);
  }
  return dup;
}

/**
 * Why these lines cannot be this visit type's template, as named reasons — or
 * [] when they can. Applied to a SAVE (refused with these reasons) and to every
 * STORED row before it is used (a stored row with any reason fails closed: its
 * visit type's note is not staged, and the shipped template is NOT used in its
 * place, because that would print wording the office replaced).
 *
 * Takes already-schema-valid lines. The shipped templates themselves return [].
 */
export function templateProblems(visitType: VisitType, lines: readonly NoteLine[]): TemplateProblem[] {
  const problems: TemplateProblem[] = [];
  const shipped = NOTE_TEMPLATES[visitType].lines;

  for (const block of SMART_BLOCKS) {
    const want = shipped.filter((l) => l.t === block);
    const have = lines.filter((l) => l.t === block);
    const label = SMART_BLOCK_LABELS[block];
    if (want.length === 0) {
      if (have.length > 0) {
        problems.push({
          code: "SMART_BLOCK_ADDED",
          message: `This visit type's note has no ${label.replace(/^the /, "")}, so a template for it cannot add one.`,
        });
      }
      continue;
    }
    if (have.length === 0) {
      problems.push({ code: "SMART_BLOCK_MISSING", message: `Keep ${label}: it fills itself in from the visit.` });
      continue;
    }
    if (have.length > 1) {
      problems.push({ code: "SMART_BLOCK_DUPLICATED", message: `Keep ${label} exactly once.` });
      continue;
    }
    // Shipped templates carry each smart block at most once (pinned by test).
    const shippedBlock = want[0];
    const savedBlock = have[0];
    if (shippedBlock && savedBlock && isSmart(savedBlock) && logicKey(savedBlock) !== logicKey(shippedBlock)) {
      problems.push({
        code: "SMART_BLOCK_LOGIC_CHANGED",
        message: `Only the wording of ${label} can change, not what it fills in.`,
      });
    }
  }

  const reserved = lines.filter(
    (l): l is Extract<NoteLine, { t: "control" }> => l.t === "control" && ASSESSMENT_CONTROLS.has(l.id),
  );
  if (reserved.length > 0) {
    problems.push({
      code: "CONTROL_RESERVED",
      message: `${Array.from(new Set(reserved.map((l) => l.id))).join(", ")} belong to the A: line and cannot be separate rows.`,
    });
  }

  const dupControls = duplicates(controlsFor(visitType, lines));
  if (dupControls.length > 0) {
    problems.push({
      code: "CONTROL_DUPLICATED",
      message: `Each row can appear once. More than once: ${dupControls.join(", ")}.`,
    });
  }

  // TE-3b: own choices only replace built-in ones. A typed fill-in (and one
  // with no built-in choices, e.g. the doctor) has none to replace.
  const noChoices: number[] = [];
  lines.forEach((l, i) => {
    if (l.t !== "control" || l.options === undefined) return;
    if (PROMPT_ONLY_CONTROLS.has(l.id) || NOTE_CONTROLS[l.id].options.length === 0) noChoices.push(i);
  });
  if (noChoices.length > 0) {
    problems.push({
      code: "CONTROL_OPTIONS_NOT_ALLOWED",
      message: "A typed fill-in has no choices to change: she types what to print.",
      lines: noChoices,
    });
  }

  const dupFree = duplicates(freeFieldPrintings(lines));
  if (dupFree.length > 0) {
    problems.push({
      code: "FREE_FIELD_DUPLICATED",
      message: `Each free-text box prints once. More than once: ${dupFree.join(", ")}.`,
    });
  }

  return problems;
}

// ─────────────────────────────────────────────────────────────────────────────
// TE-3b: the label rules checked at SAVE only
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The label a line prints before its colon, as a person typed it — or null for
 * a line with no label a person types. A fill-in with no label of its own is
 * not "typed" (it prints the built-in one), so only its effective label is
 * compared for duplicates, below.
 */
function typedLabel(l: NoteLine): string | null {
  if (l.t === "control") return l.label ?? null;
  if (l.t === "free" || l.t === "doneAreas") return l.label;
  return null;
}

/** The label a line PRINTS: the typed one, else a fill-in's built-in one. */
function printedLabel(l: NoteLine): string | null {
  if (l.t === "control") return l.label ?? NOTE_CONTROLS[l.id].label;
  return typedLabel(l);
}

/** The editor's tidy-up as she leaves a label: no surrounding spaces, no trailing colon(s). */
export function cleanLabel(label: string): string {
  return label.trim().replace(/:+$/, "").trim();
}

/**
 * Why these lines cannot be SAVED, beyond templateProblems — the label rules
 * TE-3b added. Used by the editor and the save route, and deliberately NOT by
 * the load path (noteTemplateStore checkLines), so a template stored before
 * these rules existed still loads, composes and stages exactly as it did.
 *
 *   LABEL_SPACES          a typed label starts or ends with a space
 *   LABEL_TRAILING_COLON  a typed label ends with a colon ("Plaque:" prints "Plaque::")
 *   LABEL_DUPLICATED      two lines print the same label, ignoring case
 *
 * Takes already-schema-valid lines. The shipped templates return [].
 */
export function templateSaveProblems(_visitType: VisitType, lines: readonly NoteLine[]): TemplateProblem[] {
  const problems: TemplateProblem[] = [];
  const spaced: number[] = [];
  const colon: number[] = [];
  lines.forEach((l, i) => {
    const typed = typedLabel(l);
    if (typed === null) return;
    if (typed !== typed.trim()) spaced.push(i);
    if (/:\s*$/.test(typed)) colon.push(i);
  });
  if (spaced.length > 0) {
    problems.push({ code: "LABEL_SPACES", message: "A label cannot start or end with a space.", lines: spaced });
  }
  if (colon.length > 0) {
    problems.push({
      code: "LABEL_TRAILING_COLON",
      message: "Leave the colon off the end of a label: the note adds its own.",
      lines: colon,
    });
  }

  const byKey = new Map<string, number[]>();
  lines.forEach((l, i) => {
    const printed = printedLabel(l);
    if (printed === null) return;
    const key = choiceKey(printed);
    byKey.set(key, [...(byKey.get(key) ?? []), i]);
  });
  for (const at of Array.from(byKey.values())) {
    if (at.length < 2) continue;
    const first = lines[at[0]];
    const name = first ? (printedLabel(first) ?? "").trim() : "";
    problems.push({
      code: "LABEL_DUPLICATED",
      message: `Two lines print the label "${name}". Give each line its own label.`,
      lines: at,
    });
  }
  return problems;
}

// ─────────────────────────────────────────────────────────────────────────────
// Which visit types can hold a saved template
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Every live visit type. A RETIRED one (the per-quad SRPs) keeps its shipped
 * template forever — it exists only so old slips still compose the note they
 * always did — so it cannot be saved, restored, reset or copied (400).
 */
export function isEditableVisitType(value: unknown): value is VisitType {
  const parsed = VisitTypeSchema.safeParse(value);
  return parsed.success && !RETIRED_VISIT_TYPES.has(parsed.data);
}

// ─────────────────────────────────────────────────────────────────────────────
// The API's shapes (GET/POST /api/hyg/note-templates)
// ─────────────────────────────────────────────────────────────────────────────

export const NoteTemplateActionSchema = z.enum(["save", "restore", "reset", "copy"]);
export type NoteTemplateAction = z.infer<typeof NoteTemplateActionSchema>;

/** The migration's office FORMAT CHECK (MT-2b2), restated for request bodies. */
const OfficeKeySchema = z.string().regex(/^[a-z][a-z0-9_-]{1,31}$/);

/**
 * The template a visit type's note is made from in one office, right now.
 *
 *   ok: true   `source` shipped (no saved row, or the newest is a reset) or
 *              office (the newest saved version, `version`). `isDraft` is the
 *              picker's "(draft)" mark: a DRAFT_VISIT_TYPES type is draft
 *              until its office saves a version of its own.
 *   ok: false  the newest stored row fails the schema or templateProblems.
 *              FAIL CLOSED: the form says so and staging that visit type's
 *              note is refused (NOTE_TEMPLATE_INVALID) — never the shipped
 *              template in its place.
 */
export const EffectiveNoteTemplateSchema = z.discriminatedUnion("ok", [
  z
    .object({
      ok: z.literal(true),
      visitType: VisitTypeSchema,
      source: z.enum(["shipped", "office"]),
      version: z.number().int().positive().nullable(),
      isDraft: z.boolean(),
      lines: NoteTemplateLinesSchema,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      visitType: VisitTypeSchema,
      version: z.number().int().positive(),
      code: z.literal("NOTE_TEMPLATE_INVALID"),
      reasons: z.array(z.string()),
    })
    .strict(),
]);
export type EffectiveNoteTemplate = z.infer<typeof EffectiveNoteTemplateSchema>;

/** GET /note-templates: one entry per visit type, retired ones included (old slips still render). */
export const NoteTemplatesResponseSchema = z
  .object({
    success: z.literal(true),
    office: OfficeKeySchema,
    /** Whether THIS caller may save/restore/reset/copy (admin, or the per-user grant). UI only. */
    canEdit: z.boolean(),
    templates: z.array(EffectiveNoteTemplateSchema),
  })
  .strict();
export type NoteTemplatesResponse = z.infer<typeof NoteTemplatesResponseSchema>;

/** One kept version — who and when, never the wording. */
export const NoteTemplateVersionSchema = z
  .object({
    version: z.number().int().positive(),
    action: NoteTemplateActionSchema,
    restoredFromVersion: z.number().int().positive().nullable(),
    copiedFromOffice: OfficeKeySchema.nullable(),
    createdAt: z.string(),
    createdBy: z.string(),
  })
  .strict();
export type NoteTemplateVersion = z.infer<typeof NoteTemplateVersionSchema>;

/** GET /note-templates/:visitType/versions — newest first. */
export const NoteTemplateVersionsResponseSchema = z
  .object({
    success: z.literal(true),
    office: OfficeKeySchema,
    visitType: VisitTypeSchema,
    versions: z.array(NoteTemplateVersionSchema),
  })
  .strict();
export type NoteTemplateVersionsResponse = z.infer<typeof NoteTemplateVersionsResponseSchema>;

/**
 * Every write's answer (save / restore / reset / copy): the new version and the
 * effective template AS READ BACK. On a copy, `template` is the TARGET office's
 * and `targetOffice` names it; `office` is always the request's own office.
 */
export const NoteTemplateWriteResponseSchema = z
  .object({
    success: z.literal(true),
    office: OfficeKeySchema,
    targetOffice: OfficeKeySchema.optional(),
    version: z.number().int().positive(),
    template: EffectiveNoteTemplateSchema,
  })
  .strict();
export type NoteTemplateWriteResponse = z.infer<typeof NoteTemplateWriteResponseSchema>;

/**
 * POST /note-templates/:visitType — the lines, and nothing else (never an
 * office or a user).
 *
 * TE-2: optional `baseVersion`, the effective version the editor LOADED (a
 * number, or null for CareIN's shipped template). Present, the save is refused
 * 409 NOTE_TEMPLATE_CHANGED when it is no longer the office's current version,
 * so a save can never silently bury one somebody else made meanwhile. Absent,
 * exactly TE-1's behaviour. The editor screen always sends it.
 */
export const NoteTemplateSaveRequestSchema = z
  .object({ lines: NoteTemplateLinesSchema, baseVersion: z.number().int().positive().nullable().optional() })
  .strict();
export type NoteTemplateSaveRequest = z.infer<typeof NoteTemplateSaveRequestSchema>;

/** The refusal a save with a stale `baseVersion` gets (409). */
export const NOTE_TEMPLATE_CHANGED = "NOTE_TEMPLATE_CHANGED";
/** POST …/restore */
export const NoteTemplateRestoreRequestSchema = z.object({ version: z.number().int().positive() }).strict();
/** POST …/reset — no body fields at all. */
export const NoteTemplateResetRequestSchema = z.object({}).strict();
/** POST …/copy — the office to copy THIS office's effective template into. */
export const NoteTemplateCopyRequestSchema = z.object({ targetOffice: OfficeKeySchema }).strict();

/**
 * The picker's "(draft)" mark for one visit type, given its office's effective
 * template when known. With no effective payload (still loading, or a caller
 * that never fetched one) it is exactly DRAFT_VISIT_TYPES, as before TE-1.
 */
export function isDraftFor(visitType: VisitType, effective?: EffectiveNoteTemplate): boolean {
  if (effective && effective.ok) return effective.isDraft;
  return DRAFT_VISIT_TYPES.has(visitType);
}

/**
 * The effective lines a renderer or form helper should use, or undefined for
 * "the shipped template" (which every helper reads when given undefined). An
 * invalid stored template yields undefined too — callers that print or stage
 * must check `ok` first and refuse; this is for the form's rows only.
 */
export function effectiveLines(effective?: EffectiveNoteTemplate): NoteLine[] | undefined {
  return effective && effective.ok && effective.source === "office" ? effective.lines : undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
// The Users page's "Can edit hygiene note templates" checkbox
// ─────────────────────────────────────────────────────────────────────────────

/** PUT /api/users/:email/template-edit (and the platform door's twin): `{ granted }`, nothing else. */
export const TemplateEditGrantInputSchema = z.object({ granted: z.boolean() }).strict();
export type TemplateEditGrantInput = z.infer<typeof TemplateEditGrantInputSchema>;

/**
 * One person's answer. `viaRole` — a practice admin, always on and not
 * editable. `granted` — the stored per-user grant. `disabled` — the account
 * is disabled, so the grant is ignored. `effective` — whether they can edit now.
 */
export const TemplateEditResponseSchema = z
  .object({
    success: z.literal(true),
    templateEdit: z
      .object({
        email: z.string(),
        granted: z.boolean(),
        viaRole: z.boolean(),
        disabled: z.boolean(),
        effective: z.boolean(),
      })
      .strict(),
  })
  .strict();
export type TemplateEditResponse = z.infer<typeof TemplateEditResponseSchema>;
