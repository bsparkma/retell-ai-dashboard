/**
 * TE-2 / TE-3a — the note template editor's rules, as pure functions.
 *
 * WHAT A PERSON MAY CHANGE
 *
 *   Every line          move it (up, down, or drag)
 *   Fixed text          edit its wording, add one anywhere, remove it
 *   Blank line          add one anywhere, remove it
 *   Smart blocks        edit ONLY their fixed wording (below); never add,
 *                       remove, or change what they fill in
 *   Fill-ins (control)  TE-3a: add one from the built-in catalogue
 *                       (NOTE_CONTROLS) that the template does not already ask
 *                       for and that is not the A: line's own (STE, HTE,
 *                       Doctor); remove it; rename the label the NOTE prints.
 *                       A cleared label is REMOVED (the built-in label prints),
 *                       never saved as "". TE-3b: edit its CHOICES —
 *                       rename, add, remove, reorder — or go back to CareIN's
 *                       (removes `options`). Not a typed fill-in's (it has
 *                       none), and single- vs multi-pick stays CareIN's.
 *   Typed boxes (free)  TE-3a: add one the template does not already PRINT
 *                       (the same rule templateProblems uses: the S: line
 *                       prints the chief complaint, an A: line with findings
 *                       prints the findings, a free line prints its field);
 *                       remove it; rename it (a label is required). The one
 *                       exception: the RTC box cannot be removed from a visit
 *                       type with no P: line, because the office's own note
 *                       lines are placed relative to it there.
 *
 * The wording fields that are editable (the "plain wording" of a line):
 *
 *   text         text
 *   subjective   text (the S: sentence), ccLabel (the label before the CC)
 *   assessment   procedure — only when it is not null; null means "this note
 *                prints no procedure sentence", which is behaviour
 *   doneAreas    label
 *   control      label (optional: empty = the built-in label)
 *   free         label (required)
 *
 * Everything else on a line is LOGIC and is sent back exactly as loaded:
 * control.id, free.field, assessment.exam / fluoride / findings / lead / the
 * null-ness of procedure, objective.same, doneAreas.prefix. The editor never
 * builds a line field by field: an edit is `{ ...line, [field]: value }`, so a
 * field it does not name cannot be lost.
 *
 * TE-3b: a typed label is tidied as she leaves the field (cleanLabel: no
 * surrounding spaces, no trailing colon), and a choice is trimmed. tidyLines
 * applies the same tidy-up to the whole draft before problems are worked out
 * and before a save, so the label rules the server checks at save time
 * (templateSaveProblems) never refuse what the screen would have tidied.
 *
 * THE SERVER IS THE GATE. These rules only decide what the screen offers. The
 * server runs the same schema, templateProblems and templateSaveProblems on
 * every save and refuses by name; the screen shows that refusal verbatim.
 */
import {
  NoteTemplateLinesSchema,
  SMART_BLOCKS,
  SMART_BLOCK_LABELS,
  ASSESSMENT_CONTROLS,
  NOTE_CONTROL_OPTIONS_MAX,
  cleanLabel,
  templateProblems,
  templateSaveProblems,
  type SmartBlock,
} from "@shared/hyg/noteTemplateData";
import {
  NOTE_CONTROLS,
  NoteControlIdSchema,
  NoteFreeFieldSchema,
  PROMPT_ONLY_CONTROLS,
  PROPHY_PROCEDURE,
  controlsFor,
  freeFieldsFor,
  type NoteControlId,
  type NoteFreeField,
  type NoteLine,
  type VisitType,
} from "@shared/hyg/noteTemplates";

/** One line in the editor: a stable id (React key, drag id) and the line itself. */
export interface DraftLine {
  id: string;
  line: NoteLine;
}

let seq = 0;
/** A fresh id. Ids only need to be unique within one page's lifetime. */
export function nextLineId(): string {
  seq += 1;
  return `ln-${seq}`;
}

export function toDraft(lines: readonly NoteLine[]): DraftLine[] {
  return lines.map((line) => ({ id: nextLineId(), line }));
}

export function fromDraft(draft: readonly DraftLine[]): NoteLine[] {
  return draft.map((d) => d.line);
}

const SMART_SET: ReadonlySet<string> = new Set<string>(SMART_BLOCKS);

export function isSmartBlock(line: NoteLine): line is Extract<NoteLine, { t: SmartBlock }> {
  return SMART_SET.has(line.t);
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export type LineKind = "text" | "blank" | "smart" | "control" | "free";

export interface LineDescription {
  kind: LineKind;
  /** What the line is, in plain words: "Fixed text", "Fill-in: Plaque", "The A: line". */
  title: string;
  /** Whether add/remove/rename is closed for this line (moving is always open). */
  locked: boolean;
  /** One line saying what cannot be changed and why, or null. */
  lockReason: string | null;
  /** Whether the editor offers Remove for this line. */
  removable: boolean;
}

/**
 * Why the RTC box cannot be removed from these lines, or null when it can.
 *
 * With no P: line, the RTC line is where the office's own note lines are
 * placed (noteTemplates.ts stopIndex: "above the plan / RTC line", and the
 * end of the body for a note with no A: line). Removing it would quietly move
 * those lines to the very end of the note. P: is a smart block, so whether a
 * visit type has one never changes.
 */
function rtcAnchorReason(line: NoteLine, lines: readonly NoteLine[] | undefined): string | null {
  if (line.t !== "free" || line.field !== "rtc" || lines === undefined) return null;
  if (lines.some((l) => l.t === "plan")) return null;
  return "This note has no P: line, so the office's own note lines are placed by this line. It can be moved and renamed, not removed.";
}

/**
 * What one line is, for the editor's row. `lines` is the whole template the
 * line sits in, when known: it decides whether the RTC box may be removed.
 */
export function describeLine(line: NoteLine, lines?: readonly NoteLine[]): LineDescription {
  switch (line.t) {
    case "text":
      return { kind: "text", title: "Fixed text", locked: false, lockReason: null, removable: true };
    case "blank":
      return { kind: "blank", title: "Blank line", locked: false, lockReason: null, removable: true };
    case "control":
      return {
        kind: "control",
        title: `Fill-in: ${line.label ?? NOTE_CONTROLS[line.id].label}`,
        locked: false,
        // TE-3b: a picked fill-in's choices are editable, so only a typed one has a reason.
        lockReason: PROMPT_ONLY_CONTROLS.has(line.id)
          ? "Typed, not picked: she types what to print. That cannot be changed here."
          : null,
        removable: true,
      };
    case "free": {
      const anchor = rtcAnchorReason(line, lines);
      return {
        kind: "free",
        title: `Typed box: ${line.label}`,
        locked: anchor !== null,
        lockReason: anchor,
        removable: anchor === null,
      };
    }
    default:
      return {
        kind: "smart",
        title: capitalise(SMART_BLOCK_LABELS[line.t]),
        locked: true,
        lockReason: "Fills itself in from the visit. You can move it and change its fixed wording, not what it fills in.",
        removable: false,
      };
  }
}

/** The plain-wording fields of a line that the editor may change. */
export type WordingKey = "text" | "ccLabel" | "procedure" | "label";

export interface WordingField {
  key: WordingKey;
  /** The field's label on screen. */
  label: string;
  /** The current wording (a smart block's default shown when the line leaves it absent). */
  value: string;
  /**
   * What prints when the field is left empty, when that is allowed: a fill-in
   * with no label of its own prints its built-in one. Absent = empty is not allowed.
   */
  emptyPrints?: string;
}

/** Every editable wording field of one line, in the order it prints. [] for none. */
export function wordingFields(line: NoteLine): WordingField[] {
  switch (line.t) {
    case "text":
      return [{ key: "text", label: "Wording", value: line.text }];
    case "subjective":
      return [
        { key: "text", label: "Opening sentence (after S:)", value: line.text },
        { key: "ccLabel", label: "Label before the chief complaint", value: line.ccLabel },
      ];
    case "assessment":
      // null = this note prints no procedure sentence: that is behaviour, so no field.
      return line.procedure === null
        ? []
        : [{ key: "procedure", label: "Procedure sentence (after HTE)", value: line.procedure ?? PROPHY_PROCEDURE }];
    case "doneAreas":
      return [{ key: "label", label: "Label before the areas", value: line.label }];
    case "control":
      // Empty = no label of its own: the built-in label prints (and is shown as
      // the placeholder), so re-typing an unlabelled fill-in changes nothing.
      return [
        {
          key: "label",
          label: "Label the note prints",
          value: line.label ?? "",
          emptyPrints: NOTE_CONTROLS[line.id].label,
        },
      ];
    case "free":
      return [{ key: "label", label: "Label the note prints", value: line.label }];
    default:
      return [];
  }
}

/**
 * The line with one wording field changed and EVERY other field kept. A field
 * the line has no wording slot for leaves it unchanged (the caller offered no
 * such field; this refuses rather than inventing one).
 */
export function setWording(line: NoteLine, key: WordingKey, value: string): NoteLine {
  switch (line.t) {
    case "text":
      return key === "text" ? { ...line, text: value } : line;
    case "subjective":
      if (key === "text") return { ...line, text: value };
      if (key === "ccLabel") return { ...line, ccLabel: value };
      return line;
    case "assessment":
      return key === "procedure" && line.procedure !== null ? { ...line, procedure: value } : line;
    case "doneAreas":
      return key === "label" ? { ...line, label: value } : line;
    case "control": {
      if (key !== "label") return line;
      // Cleared (or only spaces): the label property is REMOVED, so the
      // built-in label prints — never saved as "" (which the schema refuses).
      // TE-3b: the fill-in's own choices, if any, are kept.
      if (value.trim() === "") {
        return line.options !== undefined ? { t: "control", id: line.id, options: line.options } : { t: "control", id: line.id };
      }
      return { ...line, label: value };
    }
    case "free":
      // Required: an empty one is kept as typed and shown as a problem on the line.
      return key === "label" ? { ...line, label: value } : line;
    default:
      return line;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TE-3b: a fill-in's choices
// ─────────────────────────────────────────────────────────────────────────────

/** Whether the editor offers choice editing on this line: a picked fill-in with built-in choices. */
export function choicesEditable(line: NoteLine): line is Extract<NoteLine, { t: "control" }> {
  return line.t === "control" && !PROMPT_ONLY_CONTROLS.has(line.id) && NOTE_CONTROLS[line.id].options.length > 0;
}

/** The choices this fill-in offers now: its own, else CareIN's. [] for anything else. */
export function choicesOf(line: NoteLine): readonly string[] {
  if (line.t !== "control") return [];
  return line.options ?? NOTE_CONTROLS[line.id].options;
}

/** Whether the fill-in uses the office's own choices (it carries `options`). */
export function hasOwnChoices(line: NoteLine): boolean {
  return line.t === "control" && line.options !== undefined;
}

/** The fill-in with these choices as its own. Not a choice-editable line: unchanged. */
export function setChoices(line: NoteLine, choices: readonly string[]): NoteLine {
  if (!choicesEditable(line)) return line;
  return { ...line, options: [...choices] };
}

/** "Use CareIN's choices": the fill-in WITHOUT `options`, every other field kept. */
export function withCareInChoices(line: NoteLine): NoteLine {
  if (line.t !== "control" || line.options === undefined) return line;
  return line.label !== undefined ? { t: "control", id: line.id, label: line.label } : { t: "control", id: line.id };
}

export function renameChoice(line: NoteLine, at: number, value: string): NoteLine {
  const list = [...choicesOf(line)];
  if (at < 0 || at >= list.length) return line;
  list[at] = value;
  return setChoices(line, list);
}

/** A new, empty choice at the end (an empty one is a problem until she types it). */
export function addChoice(line: NoteLine): NoteLine {
  const list = choicesOf(line);
  if (list.length >= NOTE_CONTROL_OPTIONS_MAX) return line;
  return setChoices(line, [...list, ""]);
}

export function removeChoice(line: NoteLine, at: number): NoteLine {
  const list = choicesOf(line);
  if (at < 0 || at >= list.length) return line;
  return setChoices(line, list.filter((_, i) => i !== at));
}

export function moveChoice(line: NoteLine, from: number, to: number): NoteLine {
  const list = choicesOf(line);
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return line;
  return setChoices(line, moveLine(list, from, to));
}

/**
 * The draft as it will be saved: every typed label tidied (cleanLabel; a
 * fill-in's that tidies to nothing is REMOVED, as setWording does) and every
 * choice trimmed. Lines it does not touch are returned as the same objects.
 */
export function tidyLines(lines: readonly NoteLine[]): NoteLine[] {
  return lines.map((l) => {
    if (l.t === "control") {
      let next: NoteLine = l;
      if (l.label !== undefined && cleanLabel(l.label) !== l.label) next = setWording(next, "label", cleanLabel(l.label));
      if (next.t === "control" && next.options !== undefined && next.options.some((o) => o.trim() !== o)) {
        next = { ...next, options: next.options.map((o) => o.trim()) };
      }
      return next;
    }
    if ((l.t === "free" || l.t === "doneAreas") && cleanLabel(l.label) !== l.label) return { ...l, label: cleanLabel(l.label) };
    return l;
  });
}

/** The lines with the one at `from` moved to `to`. Out of range is a no-op. */
export function moveLine<T>(lines: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= lines.length || to >= lines.length) return [...lines];
  const out = [...lines];
  const [moved] = out.splice(from, 1);
  out.splice(to, 0, moved);
  return out;
}

/** A new fixed-text or blank line, inserted at `at` (0 = the top; length = the end). */
export function insertLine(draft: readonly DraftLine[], at: number, kind: "text" | "blank"): DraftLine[] {
  const line: NoteLine = kind === "text" ? { t: "text", text: "" } : { t: "blank" };
  const out = [...draft];
  out.splice(Math.max(0, Math.min(at, draft.length)), 0, { id: nextLineId(), line });
  return out;
}

/** The draft without line `index` — only when that line may be removed. */
export function removeLine(draft: readonly DraftLine[], index: number): DraftLine[] {
  const target = draft[index];
  if (!target || !describeLine(target.line, fromDraft(draft)).removable) return [...draft];
  return draft.filter((_, i) => i !== index);
}

// ─────────────────────────────────────────────────────────────────────────────
// TE-3a: the catalogue of fill-ins and typed boxes that can be added
// ─────────────────────────────────────────────────────────────────────────────

/** One built-in fill-in that can be added, shown read-only so she knows what she is adding. */
export interface ControlChoice {
  id: NoteControlId;
  /** The built-in label the note prints. */
  label: string;
  /** Its choices, verbatim and fixed. [] for a typed one. */
  options: readonly string[];
  /** More than one choice can be picked. */
  multi: boolean;
  /** Typed rather than picked: no choices, only the detail box. */
  typed: boolean;
}

/**
 * The built-in fill-ins these lines do not already ask for, in NOTE_CONTROLS
 * order, never the A: line's own (STE, HTE, Doctor). "Already asks for" is
 * controlsFor — the same count templateProblems uses for CONTROL_DUPLICATED,
 * so an A: line counts as asking for STE and HTE (and Doctor with an exam).
 */
export function addableControls(visitType: VisitType, lines: readonly NoteLine[]): ControlChoice[] {
  const have = new Set(controlsFor(visitType, lines));
  return NoteControlIdSchema.options
    .filter((id) => !ASSESSMENT_CONTROLS.has(id) && !have.has(id))
    .map((id) => ({
      id,
      label: NOTE_CONTROLS[id].label,
      options: NOTE_CONTROLS[id].options,
      multi: NOTE_CONTROLS[id].multi,
      typed: PROMPT_ONLY_CONTROLS.has(id),
    }));
}

/** The label a newly added typed box starts with. */
export const FREE_FIELD_LABELS: Record<NoteFreeField, string> = {
  chiefComplaint: "Chief complaint",
  findings: "Findings",
  rtc: "RTC",
};

/** What each typed box holds, in plain words, for the catalogue. */
export const FREE_FIELD_DESCRIPTIONS: Record<NoteFreeField, string> = {
  chiefComplaint: "What the patient came in about (the visit's chief complaint box).",
  findings: "Her hygiene findings (the visit's findings box).",
  rtc: "When to return (the visit's RTC box).",
};

/**
 * The typed boxes these lines do not already PRINT. freeFieldsFor is the same
 * rule templateProblems counts for FREE_FIELD_DUPLICATED: the S: line prints
 * the chief complaint, an A: line with findings prints the findings, and a
 * free line prints its field. Only what is not printed yet is offered.
 */
export function addableFreeFields(visitType: VisitType, lines: readonly NoteLine[]): NoteFreeField[] {
  const printed = new Set(freeFieldsFor(visitType, lines));
  return NoteFreeFieldSchema.options.filter((f) => !printed.has(f));
}

/** A fill-in (built-in label) or a typed box (default label), inserted at `at`. */
export function insertCatalogueLine(
  draft: readonly DraftLine[],
  at: number,
  pick: { kind: "control"; id: NoteControlId } | { kind: "free"; field: NoteFreeField },
): DraftLine[] {
  const line: NoteLine =
    pick.kind === "control" ? { t: "control", id: pick.id } : { t: "free", field: pick.field, label: FREE_FIELD_LABELS[pick.field] };
  const out = [...draft];
  out.splice(Math.max(0, Math.min(at, draft.length)), 0, { id: nextLineId(), line });
  return out;
}

/**
 * The problems with a draft, in plain words, against the SAME rules the server
 * runs on a save: NoteTemplateLinesSchema (which includes plainOneLineProblem
 * on every wording field and every choice), templateProblems and (TE-3b)
 * templateSaveProblems. Each is placed beside the line that causes it when one
 * can be named; the rest are `general`. The page passes tidyLines(draft).
 */
export interface DraftProblems {
  /** Line index → its problems. */
  byLine: Map<number, string[]>;
  /** Problems no one line causes (too many lines; a missing smart block). */
  general: string[];
  /** Whether a save would pass these checks. */
  ok: boolean;
}

/** The smart block whose label a templateProblems message names, if any. */
function blockNamedIn(message: string): SmartBlock | null {
  for (const block of SMART_BLOCKS) {
    const label = SMART_BLOCK_LABELS[block];
    if (message.includes(label) || message.includes(label.replace(/^the /, ""))) return block;
  }
  return null;
}

export function draftProblems(visitType: VisitType, lines: readonly NoteLine[]): DraftProblems {
  const byLine = new Map<number, string[]>();
  const general: string[] = [];
  const add = (i: number, msg: string) => {
    const list = byLine.get(i) ?? [];
    if (!list.includes(msg)) list.push(msg);
    byLine.set(i, list);
  };

  const parsed = NoteTemplateLinesSchema.safeParse(lines);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const at = issue.path[0];
      if (typeof at === "number" && at >= 0 && at < lines.length) {
        const line = lines[at];
        // The schema's own blank-wording rule, said for a typed box's label.
        const blankLabel = line?.t === "free" && issue.path[1] === "label" && line.label.trim() === "";
        // TE-3b: a problem with one choice names which choice.
        const choice = issue.path[1] === "options" && typeof issue.path[2] === "number" ? issue.path[2] + 1 : null;
        add(
          at,
          blankLabel
            ? "A typed box needs a label: it prints before what she types."
            : choice !== null
              ? `Choice ${choice}: ${issue.message}`
              : issue.message,
        );
      } else if (!general.includes(issue.message)) general.push(issue.message);
    }
    return { byLine, general, ok: false };
  }

  for (const p of [...templateProblems(visitType, parsed.data), ...templateSaveProblems(visitType, parsed.data)]) {
    const targets: number[] = [];
    if (p.lines !== undefined) {
      // TE-3b: the rule named its lines (CONTROL_OPTIONS_NOT_ALLOWED and the label rules).
      targets.push(...p.lines.filter((i) => i >= 0 && i < lines.length));
    } else if (p.code === "SMART_BLOCK_DUPLICATED" || p.code === "SMART_BLOCK_LOGIC_CHANGED" || p.code === "SMART_BLOCK_ADDED") {
      const block = blockNamedIn(p.message);
      lines.forEach((l, i) => {
        if (block && l.t === block) targets.push(i);
      });
    } else if (p.code === "CONTROL_RESERVED") {
      lines.forEach((l, i) => {
        if (l.t === "control" && ASSESSMENT_CONTROLS.has(l.id)) targets.push(i);
      });
    } else if (p.code === "CONTROL_DUPLICATED") {
      const all = controlsFor(visitType, parsed.data);
      const dup = new Set(all.filter((id, i) => all.indexOf(id) !== i));
      lines.forEach((l, i) => {
        if (l.t === "control" && dup.has(l.id)) targets.push(i);
      });
    } else if (p.code === "FREE_FIELD_DUPLICATED") {
      lines.forEach((l, i) => {
        if (l.t === "free" && p.message.includes(l.field)) targets.push(i);
      });
    }
    if (targets.length > 0) for (const i of targets) add(i, p.message);
    else if (!general.includes(p.message)) general.push(p.message);
  }
  return { byLine, general, ok: byLine.size === 0 && general.length === 0 };
}

/** A stable string for "did the draft change", regardless of key order. */
export function linesKey(lines: readonly NoteLine[]): string {
  const canon = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      return `{${Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${canon(o[k])}`)
        .join(",")}}`;
    }
    return JSON.stringify(v);
  };
  return canon(lines);
}
