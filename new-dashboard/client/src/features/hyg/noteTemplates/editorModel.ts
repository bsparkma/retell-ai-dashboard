/**
 * TE-2 — the note template editor's rules, as pure functions.
 *
 * WHAT A PERSON MAY CHANGE IN THIS SLICE
 *
 *   Every line          move it (up, down, or drag)
 *   Fixed text          edit its wording, add one anywhere, remove it
 *   Blank line          add one anywhere, remove it
 *   Smart blocks        edit ONLY their fixed wording (below); never add,
 *                       remove, or change what they fill in
 *   Fill-ins (control)  move only — adding, removing and renaming are TE-3
 *   Typed boxes (free)  move only — same
 *
 * The wording fields that are editable (the "plain wording" of a line):
 *
 *   text         text
 *   subjective   text (the S: sentence), ccLabel (the label before the CC)
 *   assessment   procedure — only when it is not null; null means "this note
 *                prints no procedure sentence", which is behaviour
 *   doneAreas    label
 *
 * Everything else on a line is LOGIC and is sent back exactly as loaded:
 * control.id / control.label, free.field / free.label, assessment.exam /
 * fluoride / findings / lead / the null-ness of procedure, objective.same,
 * doneAreas.prefix. The editor never builds a line field by field: an edit is
 * `{ ...line, [field]: value }`, so a field it does not name cannot be lost.
 *
 * THE SERVER IS THE GATE. These rules only decide what the screen offers. The
 * server runs the same schema and templateProblems on every save and refuses
 * by name; the screen shows that refusal verbatim.
 */
import {
  NoteTemplateLinesSchema,
  SMART_BLOCKS,
  SMART_BLOCK_LABELS,
  ASSESSMENT_CONTROLS,
  templateProblems,
  type SmartBlock,
} from "@shared/hyg/noteTemplateData";
import {
  NOTE_CONTROLS,
  PROPHY_PROCEDURE,
  controlsFor,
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
  /** One line saying why, when locked. */
  lockReason: string | null;
  /** Text and blank lines can be removed; nothing else can in this slice. */
  removable: boolean;
}

/** What one line is, for the editor's row. */
export function describeLine(line: NoteLine): LineDescription {
  switch (line.t) {
    case "text":
      return { kind: "text", title: "Fixed text", locked: false, lockReason: null, removable: true };
    case "blank":
      return { kind: "blank", title: "Blank line", locked: false, lockReason: null, removable: true };
    case "control":
      return {
        kind: "control",
        title: `Fill-in: ${line.label ?? NOTE_CONTROLS[line.id].label}`,
        locked: true,
        lockReason: "A fill-in can be moved. Adding, removing or renaming fill-ins comes in a later update.",
        removable: false,
      };
    case "free":
      return {
        kind: "free",
        title: `Typed box: ${line.label}`,
        locked: true,
        lockReason: "A typed box can be moved. Adding, removing or renaming typed boxes comes in a later update.",
        removable: false,
      };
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
    default:
      return line;
  }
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
  if (!target || !describeLine(target.line).removable) return [...draft];
  return draft.filter((_, i) => i !== index);
}

/**
 * The problems with a draft, in plain words, against the SAME rules the server
 * runs: NoteTemplateLinesSchema (which includes plainOneLineProblem on every
 * wording field) and templateProblems. Each is placed beside the line that
 * causes it when one can be named; the rest are `general`.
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
      if (typeof at === "number" && at >= 0 && at < lines.length) add(at, issue.message);
      else if (!general.includes(issue.message)) general.push(issue.message);
    }
    return { byLine, general, ok: false };
  }

  for (const p of templateProblems(visitType, parsed.data)) {
    const targets: number[] = [];
    if (p.code === "SMART_BLOCK_DUPLICATED" || p.code === "SMART_BLOCK_LOGIC_CHANGED" || p.code === "SMART_BLOCK_ADDED") {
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
