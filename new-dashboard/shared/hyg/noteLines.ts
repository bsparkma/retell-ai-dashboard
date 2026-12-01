/**
 * Office note wording (HN-1): one optional line of text per "Done today" item.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT THIS IS
 * ═════════════════════════════════════════════════════════════════════════════
 * Each office can save a line of its own wording for a Done-today item — first
 * use, Fluoride → "5% sodium fluoride varnish applied." When a hygienist ticks
 * that item, `renderVisitNote` (noteTemplates.ts) prints the office's line in
 * the visit note. The line is part of the note a human previews, stages and
 * Sends; nothing here reaches Open Dental any other way.
 *
 * NOTHING IS SEEDED. An office has no line until an admin saves one, and a
 * saved line prints only while it is switched On.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE TRIGGERS ARE A CLOSED LIST
 * ═════════════════════════════════════════════════════════════════════════════
 * `HYG_NOTE_LINE_TRIGGERS` is the vocabulary the tenant migration's CHECK spells
 * inline (1796000000000_hyg_note_lines.js); a test pins the two equal. A chip
 * maps to a trigger through ONE function, `doneTodayTrigger`: every `srp-*`
 * chip is `srp`, every `laser-*` chip is `laser`, the retired `polish` chip is
 * none. The list is in DONE_TODAY_OPTIONS order, which is the order the lines
 * print in — `hygNoteLines.test.js` pins that too.
 *
 * This file imports only zod, so noteTemplates.ts can import it without a cycle
 * (contract.ts imports noteTemplates.ts).
 */
import { z } from "zod";

export const HygNoteLineTriggerSchema = z.enum([
  "prophy",
  "srp",
  "add-pmt",
  "laser",
  "fluoride",
  "sealants",
  "irrigation",
  "ofi",
  "d4346",
  "fmd",
  "fine-scale",
]);
export type HygNoteLineTrigger = z.infer<typeof HygNoteLineTriggerSchema>;

/** In DONE_TODAY_OPTIONS order — the order the lines print in. */
export const HYG_NOTE_LINE_TRIGGERS: readonly HygNoteLineTrigger[] = HygNoteLineTriggerSchema.options;

/** What the settings page calls each row. */
export const HYG_NOTE_LINE_TRIGGER_LABELS: Record<HygNoteLineTrigger, string> = {
  prophy: "Prophy",
  srp: "SRP (any quadrant)",
  "add-pmt": "ADD PMT",
  laser: "Laser (any quadrant)",
  fluoride: "Fluoride",
  sealants: "Sealants",
  irrigation: "Irrigation",
  ofi: "OFI",
  d4346: "4346",
  fmd: "FMD",
  "fine-scale": "Fine Scale",
};

/** The one suggested wording ("Use suggested wording" fills the box with it; nothing is saved). */
export const HYG_NOTE_LINE_SUGGESTIONS: Partial<Record<HygNoteLineTrigger, string>> = {
  fluoride: "5% sodium fluoride varnish applied.",
};

/**
 * The trigger a Done-today chip id fires, or null.
 *
 * THE ONE MAPPING. `srp-ur`… → `srp`, `laser-ur`… → `laser`; every other live
 * chip is its own trigger; the retired `polish` chip and anything unknown are
 * null, so they can never print an office line.
 */
export function doneTodayTrigger(chipId: string): HygNoteLineTrigger | null {
  if (chipId.startsWith("srp-")) return "srp";
  if (chipId.startsWith("laser-")) return "laser";
  if (chipId === "polish") return null;
  const parsed = HygNoteLineTriggerSchema.safeParse(chipId);
  return parsed.success ? parsed.data : null;
}

/** The triggers a slip's ticked chips fire, deduplicated, in trigger order. */
export function doneTodayTriggers(doneToday: readonly string[]): HygNoteLineTrigger[] {
  const fired = new Set<HygNoteLineTrigger>();
  for (const id of doneToday) {
    const t = doneTodayTrigger(id);
    if (t) fired.add(t);
  }
  return HYG_NOTE_LINE_TRIGGERS.filter((t) => fired.has(t));
}

// ─────────────────────────────────────────────────────────────────────────────
// The wording itself
// ─────────────────────────────────────────────────────────────────────────────

/** The migration's line_text CHECK states the same cap. */
export const HYG_NOTE_LINE_MAX = 200;

export type HygNoteLineTextProblem = "HYG_NOTE_LINE_EMPTY" | "HYG_NOTE_LINE_TOO_LONG" | "HYG_NOTE_LINE_CONTROL_CHAR" | "HYG_NOTE_LINE_NOT_ASCII";

/**
 * Why this wording cannot be saved, or null.
 *
 * One line (no breaks, no control characters — the DB CHECK refuses the same),
 * 1–200 characters, no leading/trailing spaces counted as content, and
 * printable ASCII only: the composer promises the visit note is ASCII
 * (stagedWriteComposer.test.js), and a character the Open Dental sanitizer
 * would rewrite is refused by the server with its own code on top of this.
 */
export function noteLineTextProblem(text: string): HygNoteLineTextProblem | null {
  if (text.trim().length === 0) return "HYG_NOTE_LINE_EMPTY";
  if (text.length > HYG_NOTE_LINE_MAX) return "HYG_NOTE_LINE_TOO_LONG";
  if (/[\u0000-\u001f\u007f]/.test(text)) return "HYG_NOTE_LINE_CONTROL_CHAR";
  if (!/^[ -~]*$/.test(text)) return "HYG_NOTE_LINE_NOT_ASCII";
  return null;
}

export const HYG_NOTE_LINE_PROBLEM_MESSAGES: Record<HygNoteLineTextProblem, string> = {
  HYG_NOTE_LINE_EMPTY: "Type the wording first.",
  HYG_NOTE_LINE_TOO_LONG: `Keep it to ${HYG_NOTE_LINE_MAX} characters or fewer.`,
  HYG_NOTE_LINE_CONTROL_CHAR: "Keep it to one line, with no line breaks or tabs.",
  HYG_NOTE_LINE_NOT_ASCII:
    "Use plain keyboard characters only. Curly quotes, long dashes and symbols are not kept the same in Open Dental.",
};

/** One office line as the renderer takes it: resolved for the visit's office, ON only. */
export const OfficeNoteLineSchema = z
  .object({
    trigger: HygNoteLineTriggerSchema,
    text: z.string().min(1).max(HYG_NOTE_LINE_MAX),
  })
  .strict();
export type OfficeNoteLine = z.infer<typeof OfficeNoteLineSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// The settings routes (GET/PUT /api/hyg/admin/note-lines)
// ─────────────────────────────────────────────────────────────────────────────

/** One row of the settings page. `text` is '' and `enabled` false when nothing was saved. */
export const HygNoteLineStateSchema = z
  .object({
    trigger: HygNoteLineTriggerSchema,
    text: z.string().max(HYG_NOTE_LINE_MAX),
    enabled: z.boolean(),
    saved: z.boolean(),
    updatedAt: z.string().nullable(),
    updatedBy: z.string().nullable(),
  })
  .strict();
export type HygNoteLineState = z.infer<typeof HygNoteLineStateSchema>;

export const HygNoteLinesResponseSchema = z.object({
  success: z.literal(true),
  office: z.string(),
  lines: z.array(HygNoteLineStateSchema),
});
export type HygNoteLinesResponse = z.infer<typeof HygNoteLinesResponseSchema>;

/** PUT body: the wording and the switch, together. */
export const HygNoteLineSaveRequestSchema = z
  .object({
    text: z.string().max(HYG_NOTE_LINE_MAX),
    enabled: z.boolean(),
  })
  .strict();
export type HygNoteLineSaveRequest = z.infer<typeof HygNoteLineSaveRequestSchema>;

export const HygNoteLineSaveResponseSchema = z.object({
  success: z.literal(true),
  office: z.string(),
  line: HygNoteLineStateSchema,
});
export type HygNoteLineSaveResponse = z.infer<typeof HygNoteLineSaveResponseSchema>;

/** The ON lines of a settings list, as the renderer takes them. */
export function onNoteLines(lines: readonly HygNoteLineState[]): OfficeNoteLine[] {
  return lines.filter((l) => l.enabled && l.text.trim().length > 0).map((l) => ({ trigger: l.trigger, text: l.text }));
}

/**
 * The chips a SAMPLE prophy visit ticks so every ON line shows: for each ON
 * trigger, its first DONE_TODAY_OPTIONS chip id. Fixed sample data for the
 * settings page preview — never a patient.
 */
export function sampleDoneTodayFor(lines: readonly OfficeNoteLine[]): string[] {
  const CHIP: Record<HygNoteLineTrigger, string> = {
    prophy: "prophy",
    srp: "srp-ur",
    "add-pmt": "add-pmt",
    laser: "laser-ur",
    fluoride: "fluoride",
    sealants: "sealants",
    irrigation: "irrigation",
    ofi: "ofi",
    d4346: "d4346",
    fmd: "fmd",
    "fine-scale": "fine-scale",
  };
  const on = new Set(lines.map((l) => l.trigger));
  return HYG_NOTE_LINE_TRIGGERS.filter((t) => on.has(t)).map((t) => CHIP[t]);
}
