/**
 * /hyg/note-templates — the hygiene note template editor (TE-2).
 * Optional `?office=` and `?type=` open it at one office and visit type.
 *
 * One office, one visit type at a time. The template is a list of lines in the
 * order the note prints them. A person who may edit can move any line, add or
 * remove fixed-text and blank lines, change the plain wording of a line, and
 * (TE-3a) add, remove and rename fill-ins and typed boxes, and (TE-3b) edit a
 * fill-in's choices — nothing else (features/hyg/noteTemplates/editorModel.ts
 * names exactly what). A typed label is tidied as she leaves it (no surrounding
 * spaces, no trailing colon), so the server's save-time label rules never
 * refuse what the screen would have tidied.
 * Saving goes LIVE at once; every save is a kept version, and any version can
 * be restored, reset to CareIN's template, or copied to the other office.
 *
 * WHAT THE SERVER OWNS (TE-1's /api/hyg/note-templates):
 *   - whether this person may change anything (`canEdit`). The page reads it
 *     and shows the same page read-only without it; the server refuses a write
 *     regardless (403 FORBIDDEN).
 *   - what is saved: every write answers the template AS READ BACK, and that —
 *     never the local draft — is what the page shows afterwards.
 *   - every refusal, shown verbatim. The page runs the same schema and
 *     templateProblems as you type so you see a problem first.
 *   - "someone else saved meanwhile": a save carries the version the page
 *     loaded (`baseVersion`) and is refused 409 NOTE_TEMPLATE_CHANGED rather
 *     than burying their version.
 *
 * THE SAMPLE beside the list is the REAL renderVisitNote, given the draft lines
 * as `template`, this office's own Done-today lines (HN-1) as they are saved
 * today, and the same made-up inputs as Administration → Hygiene note wording
 * (features/hyg/sampleNote.ts). It is never a patient.
 *
 * UNSAVED CHANGES are guarded on switching office, switching visit type,
 * following a link out, and closing or reloading the tab.
 *
 * Reached from a card on the Administration hub, "Edit note templates" on the
 * hygiene day page, and "Edit this template" on a visit. No sidebar item.
 * Route permission hyg.read (the /hyg prefix): admin, office and hygiene.
 *
 * ZERO Open Dental: nothing here reaches it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useSearch } from "wouter";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileText,
  GripVertical,
  History,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ALL_OFFICES, useOffice } from "@/contexts/OfficeContext";
import {
  HYG_OFFICE_LABELS,
  HygApiError,
  copyNoteTemplate,
  fetchNoteLines,
  fetchNoteTemplateVersions,
  loadNoteTemplates,
  resetNoteTemplate,
  restoreNoteTemplate,
  saveNoteTemplate,
  type NoteTemplateMap,
} from "@/features/hyg/api";
import {
  FREE_FIELD_DESCRIPTIONS,
  FREE_FIELD_LABELS,
  addChoice,
  addableControls,
  addableFreeFields,
  choicesEditable,
  choicesOf,
  describeLine,
  draftProblems,
  fromDraft,
  insertCatalogueLine,
  insertLine,
  hasOwnChoices,
  linesKey,
  moveChoice,
  moveLine,
  removeChoice,
  removeLine,
  renameChoice,
  setWording,
  tidyLines,
  toDraft,
  withCareInChoices,
  wordingFields,
  type DraftLine,
} from "@/features/hyg/noteTemplates/editorModel";
import { sampleNote, type SampleKind } from "@/features/hyg/sampleNote";
import { NOTE_TEMPLATES_PATH, noteTemplatesHref } from "@/features/hyg/noteTemplates/paths";
import { servedOfficeKeys } from "@/lib/officeKeys";
import { NOTE_CONTROL_OPTION_TEXT_MAX, NOTE_CONTROL_OPTIONS_MAX, NOTE_TEMPLATE_TEXT_MAX, cleanLabel, isDraftFor, isEditableVisitType, type EffectiveNoteTemplate, type NoteTemplateVersion, type NoteTemplateWriteResponse } from "@shared/hyg/noteTemplateData";
import type { HygNoteLineState } from "@shared/hyg/noteLines";
import {
  NOTE_CONTROLS,
  PROMPT_ONLY_CONTROLS,
  VISIT_TYPE_LABELS,
  visitTypeChoices,
  type NoteControlId,
  type NoteFreeField,
  type NoteLine,
  type VisitType,
} from "@shared/hyg/noteTemplates";
import type { OfficeId } from "@shared/tc/contract";

/** The editable visit types, in the visit form's own order. */
const EDITABLE_TYPES: readonly VisitType[] = visitTypeChoices(null).filter((t) => isEditableVisitType(t));
const DEFAULT_TYPE: VisitType = "adult_prophy_recall";
const PATH = NOTE_TEMPLATES_PATH;

function errorText(e: unknown): string {
  if (e instanceof HygApiError) return e.message;
  return e instanceof Error ? e.message : "Something went wrong";
}

/** The server's named reasons, when a refusal carries them. */
function reasonsOf(e: unknown): string[] {
  if (!(e instanceof HygApiError)) return [];
  const raw = e.details.reasons;
  return Array.isArray(raw) ? raw.filter((r): r is string => typeof r === "string") : [];
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** What a kept version was, in plain words. */
function versionWhat(v: NoteTemplateVersion, officeName: (id: string) => string): string {
  switch (v.action) {
    case "save":
      return "Saved";
    case "restore":
      return v.restoredFromVersion ? `Restored from v${v.restoredFromVersion}` : "Restored";
    case "reset":
      return "Reset to CareIN's template";
    case "copy":
      return v.copiedFromOffice ? `Copied from ${officeName(v.copiedFromOffice)}` : "Copied";
  }
}

/** The version a save is based on: what the editor loaded (null = CareIN's template). */
function baseVersionOf(t: EffectiveNoteTemplate): number | null {
  if (!t.ok) return t.version;
  return t.source === "office" ? t.version : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// A confirm, in plain words
// ─────────────────────────────────────────────────────────────────────────────

interface ConfirmSpec {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  run: () => Promise<void> | void;
}

function ConfirmDialog({ spec, onClose }: { spec: ConfirmSpec | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open={spec !== null} onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <AlertDialogContent data-testid="note-template-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{spec?.title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">{spec?.body}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} data-testid="note-template-confirm-cancel">
            Cancel
          </AlertDialogCancel>
          <Button
            disabled={busy}
            onClick={async () => {
              if (!spec) return;
              setBusy(true);
              try {
                await spec.run();
              } finally {
                setBusy(false);
                onClose();
              }
            }}
            data-testid="note-template-confirm-ok"
          >
            {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            {spec?.confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// One line of the template
// ─────────────────────────────────────────────────────────────────────────────

type AddKind = "text" | "blank" | "control" | "free";
type CataloguePick = { kind: "control"; id: NoteControlId } | { kind: "free"; field: NoteFreeField };

const ADD_BUTTON_CLASS =
  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:bg-muted";

function AddButtons({ at, onAdd, testId }: { at: number; onAdd: (at: number, kind: AddKind) => void; testId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1 py-0.5 pl-9" data-testid={testId}>
      <button type="button" className={ADD_BUTTON_CLASS} onClick={() => onAdd(at, "text")} data-testid={`${testId}-text`}>
        <Plus className="h-3 w-3" aria-hidden /> Fixed text here
      </button>
      <button type="button" className={ADD_BUTTON_CLASS} onClick={() => onAdd(at, "blank")} data-testid={`${testId}-blank`}>
        <Plus className="h-3 w-3" aria-hidden /> Blank line here
      </button>
      <button type="button" className={ADD_BUTTON_CLASS} onClick={() => onAdd(at, "control")} data-testid={`${testId}-control`}>
        <Plus className="h-3 w-3" aria-hidden /> Fill-in here
      </button>
      <button type="button" className={ADD_BUTTON_CLASS} onClick={() => onAdd(at, "free")} data-testid={`${testId}-free`}>
        <Plus className="h-3 w-3" aria-hidden /> Typed box here
      </button>
    </div>
  );
}

/**
 * A fill-in's choices as text: CareIN's (the catalogue, and a fill-in with no
 * `options`), or the office's own (TE-3b). `choices` absent = CareIN's.
 */
function ControlChoices({ id, choices, own = false, testId }: { id: NoteControlId; choices?: readonly string[]; own?: boolean; testId: string }) {
  const c = NOTE_CONTROLS[id];
  const list = choices ?? c.options;
  return (
    <p className="text-xs text-muted-foreground" data-testid={testId}>
      {PROMPT_ONLY_CONTROLS.has(id) || c.options.length === 0 ? (
        "No choices: she types what to print."
      ) : (
        <>
          {c.multi ? "Choices (more than one can be picked): " : "Choices: "}
          <span className="font-mono text-foreground">{list.join(", ")}</span>
          {own ? " (this office's own)" : ""}
        </>
      )}
    </p>
  );
}

/**
 * TE-3b: a fill-in's choices, editable: rename, add, remove, reorder, or go
 * back to CareIN's. Nothing is saved until Save; the problems (empty, the
 * same twice, too many, too long, not plain one-line) show beside the row.
 */
function ChoicesEditor({
  line,
  index,
  name,
  problems,
  onChange,
}: {
  line: Extract<NoteLine, { t: "control" }>;
  index: number;
  /** The fill-in's printed label, for accessible names. */
  name: string;
  /** This line's problems; a "Choice N: …" one marks that choice's input invalid. */
  problems: readonly string[];
  onChange: (next: NoteLine) => void;
}) {
  const list = choicesOf(line);
  const own = hasOwnChoices(line);
  const multi = NOTE_CONTROLS[line.id].multi;
  const badChoices = new Set(
    problems.map((p) => /^Choice (\d+):/.exec(p)).flatMap((m) => (m ? [Number(m[1]) - 1] : [])),
  );
  // Fix round 1 (F4): keep keyboard focus on the choice that moved; after a
  // remove, on the previous choice (or the first). Applied after the re-render.
  const [focusChoice, setFocusChoice] = useState<number | null>(null);
  useEffect(() => {
    if (focusChoice === null) return;
    document.querySelector<HTMLInputElement>(`[data-testid="note-template-choice-${index}-${focusChoice}"]`)?.focus();
    setFocusChoice(null);
  }, [focusChoice, index, list]);
  const move = (from: number, to: number) => {
    onChange(moveChoice(line, from, to));
    setFocusChoice(to);
  };
  const remove = (at: number) => {
    onChange(removeChoice(line, at));
    setFocusChoice(Math.max(0, at - 1));
  };
  return (
    <div className="space-y-1 rounded-md border border-border/70 bg-muted/20 p-2" data-testid={`note-template-choices-editor-${index}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {own ? "This office's choices" : "CareIN's choices"}
          {multi ? " (more than one can be picked)" : " (one can be picked)"}
        </span>
        {own ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={() => onChange(withCareInChoices(line))}
            data-testid={`note-template-choices-builtin-${index}`}
          >
            <RotateCcw className="mr-1 h-3 w-3" aria-hidden /> Use CareIN&rsquo;s choices
          </Button>
        ) : null}
      </div>
      <ol className="space-y-1">
        {list.map((choice, j) => (
          <li key={j} className="flex items-center gap-1">
            <Input
              value={choice}
              maxLength={NOTE_CONTROL_OPTION_TEXT_MAX + 20}
              onChange={(e) => onChange(renameChoice(line, j, e.target.value))}
              onBlur={(e) => {
                const trimmed = e.target.value.trim();
                if (trimmed !== e.target.value) onChange(renameChoice(line, j, trimmed));
              }}
              aria-label={`${name} choice ${j + 1}`}
              aria-invalid={badChoices.has(j)}
              className="h-7 text-sm"
              data-testid={`note-template-choice-${index}-${j}`}
            />
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              disabled={j === 0}
              onClick={() => move(j, j - 1)}
              aria-label={`Move ${name} choice ${j + 1} up`}
              data-testid={`note-template-choice-up-${index}-${j}`}
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              disabled={j === list.length - 1}
              onClick={() => move(j, j + 1)}
              aria-label={`Move ${name} choice ${j + 1} down`}
              data-testid={`note-template-choice-down-${index}-${j}`}
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-red-700"
              disabled={list.length <= 1}
              onClick={() => remove(j)}
              aria-label={`Remove ${name} choice ${j + 1}`}
              data-testid={`note-template-choice-remove-${index}-${j}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-xs"
        disabled={list.length >= NOTE_CONTROL_OPTIONS_MAX}
        onClick={() => onChange(addChoice(line))}
        aria-label={`Add a choice to ${name}`}
        data-testid={`note-template-choice-add-${index}`}
      >
        <Plus className="h-3 w-3" aria-hidden /> Add a choice
      </Button>
    </div>
  );
}

/**
 * The catalogue of fill-ins or typed boxes that can be added at one gap: only
 * what this template does not already have (editorModel addableControls /
 * addableFreeFields, the same rules the server's templateProblems counts).
 */
function CataloguePicker({
  kind,
  visitType,
  lines,
  onPick,
  onCancel,
}: {
  kind: "control" | "free";
  visitType: VisitType;
  lines: readonly NoteLine[];
  onPick: (pick: CataloguePick) => void;
  onCancel: () => void;
}) {
  const controls = kind === "control" ? addableControls(visitType, lines) : [];
  const fields = kind === "free" ? addableFreeFields(visitType, lines) : [];
  const empty = kind === "control" ? controls.length === 0 : fields.length === 0;
  return (
    <div className="ml-9 space-y-2 rounded-lg border border-dashed border-primary/50 bg-muted/30 p-2" data-testid="note-template-catalogue" data-kind={kind}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">
          {kind === "control" ? "Add a fill-in here" : "Add a typed box here"}
        </span>
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={onCancel} data-testid="note-template-catalogue-cancel">
          Cancel
        </Button>
      </div>
      {empty ? (
        <p className="text-xs text-muted-foreground" data-testid="note-template-catalogue-empty">
          {kind === "control"
            ? "This template already asks for every fill-in CareIN has."
            : "This note already prints every typed box CareIN has."}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {controls.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-2 rounded border border-border bg-card px-2 py-1.5" data-testid={`note-template-catalogue-control-${c.id}`}>
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-medium text-foreground">{c.label}</div>
                <ControlChoices id={c.id} testId={`note-template-catalogue-choices-${c.id}`} />
              </div>
              <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => onPick({ kind: "control", id: c.id })} aria-label={`Add ${c.label} fill-in`} data-testid={`note-template-catalogue-add-${c.id}`}>
                Add
              </Button>
            </li>
          ))}
          {fields.map((f) => (
            <li key={f} className="flex items-start justify-between gap-2 rounded border border-border bg-card px-2 py-1.5" data-testid={`note-template-catalogue-free-${f}`}>
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-medium text-foreground">{FREE_FIELD_LABELS[f]}</div>
                <p className="text-xs text-muted-foreground">{FREE_FIELD_DESCRIPTIONS[f]}</p>
              </div>
              <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => onPick({ kind: "free", field: f })} aria-label={`Add ${FREE_FIELD_LABELS[f]} typed box`} data-testid={`note-template-catalogue-add-${f}`}>
                Add
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LineRow({
  item,
  index,
  count,
  allLines,
  canEdit,
  problems,
  onWording,
  onMove,
  onRemove,
}: {
  item: DraftLine;
  index: number;
  count: number;
  /** The whole draft: whether the RTC box may be removed depends on it. */
  allLines: readonly NoteLine[];
  canEdit: boolean;
  problems: readonly string[];
  onWording: (index: number, next: NoteLine) => void;
  onMove: (from: number, to: number, focus: "up" | "down") => void;
  onRemove: (index: number) => void;
}) {
  const d = describeLine(item.line, allLines);
  const fields = wordingFields(item.line);
  const drag = useDraggable({ id: item.id, disabled: !canEdit });
  const drop = useDroppable({ id: item.id, disabled: !canEdit });
  const n = index + 1;
  const style = drag.transform ? { transform: `translate3d(${drag.transform.x}px, ${drag.transform.y}px, 0)`, zIndex: 10 } : undefined;
  const problemId = `note-template-line-problem-${item.id}`;

  return (
    <div
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      style={style}
      className={`flex items-start gap-2 rounded-lg border bg-card px-2 py-2 ${
        drop.isOver && !drag.isDragging ? "border-primary ring-1 ring-primary" : "border-border"
      } ${drag.isDragging ? "opacity-80 shadow-lg" : ""}`}
      data-testid={`note-template-line-${index}`}
      data-kind={d.kind}
    >
      {canEdit ? (
        <button
          type="button"
          className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted active:cursor-grabbing"
          {...drag.listeners}
          {...drag.attributes}
          aria-label={`Drag line ${n} to move it`}
          // Pointer drag only (after the spread, which would make it a tab stop);
          // the Move up / Move down buttons are the keyboard path.
          tabIndex={-1}
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
      <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">{n}</span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {d.locked ? <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> : null}
          <span className="text-sm font-medium text-foreground" data-testid={`note-template-line-title-${index}`}>
            {d.title}
          </span>
        </div>
        {/* The reasons say what an EDITOR may do; a read-only viewer is told once, above. */}
        {canEdit && d.lockReason ? (
          <p className="text-xs text-muted-foreground" data-testid={`note-template-line-lock-${index}`}>
            {d.lockReason}
          </p>
        ) : null}
        {fields.map((f) =>
          canEdit ? (
            <label key={f.key} className="block space-y-0.5">
              {d.kind === "text" ? (
                <span className="sr-only">Line {n} wording</span>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {f.label}
                  {f.emptyPrints !== undefined ? ` (leave empty for "${f.emptyPrints}")` : ""}
                </span>
              )}
              <Input
                value={f.value}
                placeholder={f.emptyPrints}
                maxLength={NOTE_TEMPLATE_TEXT_MAX + 50}
                onChange={(e) => onWording(index, setWording(item.line, f.key, e.target.value))}
                // TE-3b: a label is tidied as she leaves it (no surrounding
                // spaces, no trailing colon), so the save-time label rules
                // never refuse what she meant.
                onBlur={(e) => {
                  if (f.key !== "label") return;
                  const tidy = cleanLabel(e.target.value);
                  if (tidy !== e.target.value) onWording(index, setWording(item.line, f.key, tidy));
                }}
                aria-invalid={problems.length > 0}
                aria-describedby={problems.length > 0 ? problemId : undefined}
                className="h-8 text-sm"
                data-testid={`note-template-line-input-${index}-${f.key}`}
              />
            </label>
          ) : (
            <div key={f.key} className="text-sm">
              {d.kind === "text" ? null : <span className="text-xs text-muted-foreground">{f.label}: </span>}
              <span className="font-mono text-xs text-foreground" data-testid={`note-template-line-text-${index}-${f.key}`}>
                {f.value || f.emptyPrints}
              </span>
            </div>
          ),
        )}
        {item.line.t === "control" ? (
          <ControlChoices
            id={item.line.id}
            choices={choicesOf(item.line)}
            own={hasOwnChoices(item.line)}
            testId={`note-template-line-choices-${index}`}
          />
        ) : null}
        {canEdit && choicesEditable(item.line) ? (
          <ChoicesEditor
            line={item.line}
            index={index}
            name={item.line.label ?? NOTE_CONTROLS[item.line.id].label}
            problems={problems}
            onChange={(next) => onWording(index, next)}
          />
        ) : null}
        {problems.length > 0 ? (
          <ul id={problemId} role="alert" className="space-y-0.5 text-xs text-red-700 dark:text-red-300" data-testid={`note-template-line-problems-${index}`}>
            {problems.map((p) => (
              <li key={p} className="flex items-start gap-1">
                <AlertTriangle className="mt-px h-3 w-3 shrink-0" aria-hidden /> {p}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {canEdit ? (
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            disabled={index === 0}
            onClick={() => onMove(index, index - 1, "up")}
            aria-label={`Move line ${n} up`}
            data-move={`${item.id}-up`}
            data-testid={`note-template-line-up-${index}`}
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            disabled={index === count - 1}
            onClick={() => onMove(index, index + 1, "down")}
            aria-label={`Move line ${n} down`}
            data-move={`${item.id}-down`}
            data-testid={`note-template-line-down-${index}`}
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden />
          </Button>
          {d.removable ? (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-red-700"
              onClick={() => onRemove(index)}
              aria-label={`Remove line ${n}`}
              data-testid={`note-template-line-remove-${index}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The sample
// ─────────────────────────────────────────────────────────────────────────────

function SampleNote({
  visitType,
  lines,
  officeLines,
  officeLinesFailed,
}: {
  visitType: VisitType;
  lines: readonly NoteLine[];
  officeLines: readonly HygNoteLineState[];
  officeLinesFailed: boolean;
}) {
  const [kind, setKind] = useState<SampleKind>("filled");
  const text = useMemo(() => sampleNote(kind, visitType, officeLines, lines), [kind, visitType, officeLines, lines]);
  return (
    <div className="space-y-2" data-testid="note-template-sample-panel">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sample note</span>
        <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="Sample">
          {(["blank", "filled"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`rounded px-2 py-0.5 text-xs ${kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              data-testid={`note-template-sample-${k}`}
            >
              {k === "blank" ? "Blank" : "Filled"}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {kind === "blank"
          ? "Nothing answered yet: how the note prints before she fills anything in."
          : "Made-up answers, with every Done-today item that has an On office line ticked."}{" "}
        Not a patient. This is exactly the template part a staged note prints for these answers; a real visit adds its
        medical history, treatment and signature lines around it.
      </p>
      {officeLinesFailed ? (
        <p role="note" className="text-xs text-amber-700 dark:text-amber-300" data-testid="note-template-sample-no-office-lines">
          This office&rsquo;s own note lines could not be loaded, so the sample leaves them out.
        </p>
      ) : null}
      <pre
        className="max-h-[36rem] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed text-foreground"
        data-testid="note-template-sample"
      >
        {text}
      </pre>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// One office's one visit type
// ─────────────────────────────────────────────────────────────────────────────

type Notice = { tone: "ok" | "error"; text: string; reasons?: string[]; changed?: boolean } | null;

function TemplateEditor({
  office,
  visitType,
  effective,
  canEdit,
  officeLines,
  officeLinesFailed,
  officeName,
  otherOffices,
  initialNotice,
  onDirtyChange,
  onWritten,
  onReload,
  askConfirm,
}: {
  office: OfficeId;
  visitType: VisitType;
  effective: EffectiveNoteTemplate;
  canEdit: boolean;
  officeLines: readonly HygNoteLineState[];
  officeLinesFailed: boolean;
  officeName: (id: string) => string;
  otherOffices: readonly OfficeId[];
  initialNotice: Notice;
  onDirtyChange: (dirty: boolean) => void;
  /** A write landed: the server's read-back for THIS office (not a copy's target). */
  onWritten: (template: EffectiveNoteTemplate, notice: Notice) => void;
  onReload: () => void;
  askConfirm: (spec: ConfirmSpec) => void;
}) {
  const loadedLines = effective.ok ? effective.lines : null;
  const [draft, setDraft] = useState<DraftLine[]>(() => (loadedLines ? toDraft(loadedLines) : []));
  const [notice, setNotice] = useState<Notice>(initialNotice);
  const [versions, setVersions] = useState<NoteTemplateVersion[] | null>(null);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [focusAfter, setFocusAfter] = useState<string | null>(null);
  /** TE-3a: the gap a fill-in / typed-box catalogue is open at, if any. */
  const [picker, setPicker] = useState<{ at: number; kind: "control" | "free" } | null>(null);

  const lines = useMemo(() => fromDraft(draft), [draft]);
  // TE-3b: what a save sends — the draft with labels tidied and choices trimmed
  // (the same tidy-up the fields do as she leaves them). Problems are judged on it.
  const toSave = useMemo(() => tidyLines(lines), [lines]);
  const dirty = loadedLines !== null && linesKey(lines) !== linesKey(loadedLines);
  const problems = useMemo(() => draftProblems(visitType, toSave), [visitType, toSave]);
  const label = VISIT_TYPE_LABELS[visitType];
  const here = officeName(office);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  useEffect(() => {
    const controller = new AbortController();
    fetchNoteTemplateVersions(office, visitType, controller.signal)
      .then((v) => {
        if (!controller.signal.aborted) setVersions(v);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setVersionsError(errorText(e));
      });
    return () => controller.abort();
  }, [office, visitType]);

  // Keep keyboard focus on the button that moved a line.
  useEffect(() => {
    if (!focusAfter) return;
    const el = document.querySelector<HTMLElement>(`[data-move="${focusAfter}"]`);
    if (el && !(el as HTMLButtonElement).disabled) el.focus();
    setFocusAfter(null);
  }, [focusAfter, draft]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return;
    const from = draft.findIndex((d) => d.id === e.active.id);
    const to = draft.findIndex((d) => d.id === e.over?.id);
    if (from >= 0 && to >= 0) {
      // An open catalogue's gap number would be stale once lines move.
      setPicker(null);
      setDraft((d) => moveLine(d, from, to));
    }
  };

  const failNotice = (e: unknown): Notice => {
    const changed = e instanceof HygApiError && e.code === "NOTE_TEMPLATE_CHANGED";
    return { tone: "error", text: `Not saved: ${errorText(e)}`, reasons: reasonsOf(e), changed };
  };

  const discardLine = dirty ? " Your unsaved changes on this page are discarded." : "";
  const liveLine = (where: string) =>
    `This changes the note for every ${label} visit at ${where} from now on. A note already staged will say “out of date” and must be staged again.`;

  const write = async (run: () => Promise<NoteTemplateWriteResponse>, ok: (r: NoteTemplateWriteResponse) => string) => {
    try {
      const res = await run();
      // The server's read-back, never the local draft. A copy answers the
      // TARGET's template, which this office's page does not show.
      if (res.targetOffice === undefined) onWritten(res.template, { tone: "ok", text: ok(res) });
      else {
        setNotice({ tone: "ok", text: ok(res) });
        void fetchNoteTemplateVersions(office, visitType).then(setVersions, () => undefined);
      }
    } catch (e) {
      setNotice(failNotice(e));
    }
  };

  // TE-3b: whether any fill-in's choices differ from what was loaded.
  const choicesChanged = (() => {
    if (!loadedLines) return false;
    const key = (l: NoteLine) => JSON.stringify(choicesOf(l));
    const before = new Map(loadedLines.filter((l) => l.t === "control").map((l) => [l.t === "control" ? l.id : "", key(l)]));
    return toSave.some((l) => l.t === "control" && before.has(l.id) && before.get(l.id) !== key(l));
  })();

  const onSave = () =>
    askConfirm({
      title: `Save the ${label} template for ${here}?`,
      body: (
        <>
          <p>{liveLine(here)}</p>
          {choicesChanged ? (
            <p data-testid="note-template-confirm-choices">
              You changed the choices of a fill-in. A visit that already picked a choice you removed or renamed will say
              that it is no longer a choice, and the note will not print it until she picks again.
            </p>
          ) : null}
        </>
      ),
      confirmLabel: "Save",
      run: () =>
        write(
          () => saveNoteTemplate(office, visitType, { lines: toSave, baseVersion: baseVersionOf(effective) }),
          (r) => `Saved as version ${r.version}. It is live now.`,
        ),
    });

  const onRestore = (v: number) =>
    askConfirm({
      title: `Restore version ${v}?`,
      body: <p>{`Version ${v} becomes the ${label} template at ${here} again, saved as a new version. ${liveLine(here)}${discardLine}`}</p>,
      confirmLabel: `Restore version ${v}`,
      run: () => write(() => restoreNoteTemplate(office, visitType, v), (r) => `Version ${v} restored as version ${r.version}. It is live now.`),
    });

  const onReset = () =>
    askConfirm({
      title: `Reset to CareIN's ${label} template?`,
      body: <p>{`${here} goes back to CareIN's own ${label} template, saved as a new version (this office's versions are kept). ${liveLine(here)}${discardLine}`}</p>,
      confirmLabel: "Reset to CareIN's template",
      run: () => write(() => resetNoteTemplate(office, visitType), (r) => `Reset to CareIN's template as version ${r.version}. It is live now.`),
    });

  const onCopy = (target: OfficeId) =>
    askConfirm({
      title: `Copy this template to ${officeName(target)}?`,
      body: (
        <p>
          {`${here}'s saved ${label} template becomes ${officeName(target)}'s, as a new version there (its earlier versions are kept). ${liveLine(officeName(target))}`}
          {dirty ? " Unsaved changes on this page are not copied: only the saved version is." : ""}
        </p>
      ),
      confirmLabel: `Copy to ${officeName(target)}`,
      run: () => write(() => copyNoteTemplate(office, visitType, target), (r) => `Copied to ${officeName(target)} as version ${r.version} there. It is live there now.`),
    });

  const onAdd = (at: number, kind: AddKind) => {
    if (kind === "text" || kind === "blank") {
      setPicker(null);
      setDraft((d) => insertLine(d, at, kind));
    } else setPicker({ at, kind });
  };
  const onPick = (pick: CataloguePick) => {
    if (!picker) return;
    const at = picker.at;
    setPicker(null);
    setDraft((d) => insertCatalogueLine(d, at, pick));
  };

  /**
   * Fixed text and blank lines go at once. A fill-in or a typed box changes
   * what the note asks for or prints, so it is confirmed first, in plain words.
   * Nothing is saved until Save.
   */
  const onRemove = (index: number) => {
    const target = draft[index];
    if (!target) return;
    const line = target.line;
    const go = () => {
      setPicker(null);
      setDraft((d) => (d[index]?.id === target.id ? removeLine(d, index) : d));
    };
    if (line.t === "control") {
      const name = line.label ?? NOTE_CONTROLS[line.id].label;
      askConfirm({
        title: `Remove the "${name}" fill-in?`,
        body: (
          <>
            <p>{`Once you save, hygienists will no longer be asked for ${name} on ${label} visits at ${here}, and it will no longer print on the note.`}</p>
            <p>An answer already given on a visit is kept on that visit but not printed.</p>
          </>
        ),
        confirmLabel: "Remove fill-in",
        run: go,
      });
    } else if (line.t === "free") {
      askConfirm({
        title: `Remove the "${line.label}" typed box?`,
        body: (
          <>
            <p>{`Once you save, the ${label} note at ${here} will no longer print ${line.label}.`}</p>
            <p>The box itself stays on the visit, because other parts of CareIN read it, but what she types there will not reach this note.</p>
          </>
        ),
        confirmLabel: "Remove typed box",
        run: go,
      });
    } else go();
  };

  const currentVersion = baseVersionOf(effective);
  const ownSaved = effective.ok && effective.source === "office";
  const canReset = canEdit && (!effective.ok || effective.source === "office");

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="space-y-3">
        {notice ? (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            className={`rounded-lg border p-3 text-sm ${
              notice.tone === "error"
                ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
                : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
            }`}
            data-testid={notice.tone === "error" ? "note-template-error" : "note-template-saved"}
          >
            <p className="flex items-start gap-2">
              {notice.tone === "error" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
              <span>{notice.text}</span>
            </p>
            {notice.reasons && notice.reasons.length > 0 ? (
              <ul className="mt-1 list-disc pl-8 text-xs" data-testid="note-template-error-reasons">
                {notice.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            ) : null}
            {notice.changed ? (
              <Button size="sm" variant="outline" className="mt-2" onClick={onReload} data-testid="note-template-reload">
                Load their version (your changes here are discarded)
              </Button>
            ) : null}
          </div>
        ) : null}

        {!effective.ok ? (
          <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300" data-testid="note-template-unusable">
            <p className="font-medium">
              {here}&rsquo;s saved {label} template (version {effective.version}) can&rsquo;t be used, so {label} notes can&rsquo;t be staged at {here} until it is restored or reset.
            </p>
            <ul className="list-disc pl-5 text-xs" data-testid="note-template-unusable-reasons">
              {effective.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            {canEdit ? (
              <p className="text-xs">Restore an earlier version from the history, or reset to CareIN&rsquo;s template.</p>
            ) : null}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground" data-testid="note-template-source">
                {effective.source === "office"
                  ? `${here}'s own template, version ${effective.version}.`
                  : `CareIN's template${effective.isDraft ? " (a draft, pending the practice hygienist's approval)" : ""}. ${here} has not saved its own.`}
              </p>
              {canEdit ? (
                <div className="flex items-center gap-2">
                  {dirty ? (
                    <Button size="sm" variant="ghost" onClick={() => {
                        setPicker(null);
                        if (loadedLines) setDraft(toDraft(loadedLines));
                      }} data-testid="note-template-discard">
                      Discard changes
                    </Button>
                  ) : null}
                  {dirty ? (
                    <Button size="sm" onClick={onSave} disabled={!problems.ok} className="gap-1.5" data-testid="note-template-save">
                      <Save className="h-3.5 w-3.5" aria-hidden /> Save
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground" data-testid="note-template-no-changes">
                      No unsaved changes
                    </span>
                  )}
                </div>
              ) : null}
            </div>
            {canEdit && dirty && !problems.ok ? (
              <p className="text-xs text-red-700 dark:text-red-300" data-testid="note-template-save-blocked">
                Fix the problems marked below to save.
              </p>
            ) : null}
            {problems.general.length > 0 ? (
              <ul role="alert" className="space-y-0.5 text-xs text-red-700 dark:text-red-300" data-testid="note-template-general-problems">
                {problems.general.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}

            <DndContext sensors={sensors} onDragEnd={onDragEnd}>
              <div className="space-y-1" data-testid="note-template-lines">
                {canEdit ? <AddButtons at={0} onAdd={onAdd} testId="note-template-add-0" /> : null}
                {canEdit && picker?.at === 0 ? (
                  <CataloguePicker kind={picker.kind} visitType={visitType} lines={lines} onPick={onPick} onCancel={() => setPicker(null)} />
                ) : null}
                {draft.map((item, i) => (
                  <div key={item.id}>
                    <LineRow
                      item={item}
                      index={i}
                      count={draft.length}
                      allLines={lines}
                      canEdit={canEdit}
                      problems={problems.byLine.get(i) ?? []}
                      onWording={(index, next) => setDraft((d) => d.map((x, j) => (j === index ? { ...x, line: next } : x)))}
                      onMove={(from, to, dir) => {
                        // An open catalogue's gap number would be stale once lines move.
                        setPicker(null);
                        setDraft((d) => moveLine(d, from, to));
                        setFocusAfter(`${item.id}-${dir}`);
                      }}
                      onRemove={onRemove}
                    />
                    {canEdit ? <AddButtons at={i + 1} onAdd={onAdd} testId={`note-template-add-${i + 1}`} /> : null}
                    {canEdit && picker?.at === i + 1 ? (
                      <CataloguePicker kind={picker.kind} visitType={visitType} lines={lines} onPick={onPick} onCancel={() => setPicker(null)} />
                    ) : null}
                  </div>
                ))}
              </div>
            </DndContext>
          </>
        )}
      </div>

      <div className="space-y-5">
        {effective.ok ? (
          <SampleNote visitType={visitType} lines={lines} officeLines={officeLines} officeLinesFailed={officeLinesFailed} />
        ) : (
          <p className="text-xs text-muted-foreground" data-testid="note-template-sample-none">
            No sample: this template can&rsquo;t be used.
          </p>
        )}

        <section className="space-y-2" data-testid="note-template-history">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <History className="h-3.5 w-3.5" aria-hidden /> Version history
          </h2>
          {canEdit && (canReset || (ownSaved && otherOffices.length > 0)) ? (
            <div className="flex flex-wrap gap-2">
              {canReset ? (
                <Button size="sm" variant="outline" className="gap-1.5" onClick={onReset} data-testid="note-template-reset">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset to CareIN&rsquo;s template
                </Button>
              ) : null}
              {ownSaved
                ? otherOffices.map((o) => (
                    <Button key={o} size="sm" variant="outline" onClick={() => onCopy(o)} data-testid={`note-template-copy-${o}`}>
                      Copy to {officeName(o)}
                    </Button>
                  ))
                : null}
            </div>
          ) : null}
          {versionsError ? (
            <p role="alert" className="text-xs text-red-700 dark:text-red-300">
              Could not load the history: {versionsError}
            </p>
          ) : versions === null ? (
            <p className="text-xs text-muted-foreground">Loading history…</p>
          ) : versions.length === 0 ? (
            <p className="text-xs text-muted-foreground" data-testid="note-template-history-empty">
              No saved versions. {here} uses CareIN&rsquo;s template.
            </p>
          ) : (
            <ol className="divide-y divide-border rounded-lg border border-border text-xs">
              {versions.map((v) => {
                const isCurrent = v.action !== "reset" ? v.version === currentVersion : false;
                return (
                  <li key={v.version} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2.5 py-2" data-testid={`note-template-version-${v.version}`}>
                    <span className="font-mono font-semibold text-foreground">v{v.version}</span>
                    <span className="text-foreground">{versionWhat(v, officeName)}</span>
                    {isCurrent ? <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">current</span> : null}
                    <span className="basis-full text-muted-foreground">
                      {v.createdBy} · {formatWhen(v.createdAt)}
                    </span>
                    {canEdit && v.action !== "reset" && !isCurrent ? (
                      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => onRestore(v.version)} data-testid={`note-template-restore-${v.version}`}>
                        Restore this version
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The page
// ─────────────────────────────────────────────────────────────────────────────

type TemplatesState = { status: "loading" } | { status: "failed"; message: string } | { status: "loaded"; map: NoteTemplateMap; canEdit: boolean };
type NoteLinesState = { status: "loading" } | { status: "failed" } | { status: "loaded"; lines: HygNoteLineState[] };
type Pending = { kind: "switch"; office: OfficeId; type: VisitType } | { kind: "leave"; href: string };

export default function HygNoteTemplates() {
  const { office: selection, offices, loading: rosterLoading, error: rosterError } = useOffice();
  const search = useSearch();
  const [, navigate] = useLocation();
  const query = useMemo(() => new URLSearchParams(search), [search]);
  const served = servedOfficeKeys(offices);
  const officeName = useCallback(
    (id: string) => offices.find((o) => o.officeId === id)?.officeName ?? HYG_OFFICE_LABELS[id] ?? id,
    [offices],
  );

  const asked = query.get("office");
  const office: OfficeId | null =
    asked && served.includes(asked as OfficeId)
      ? (asked as OfficeId)
      : selection !== ALL_OFFICES && served.includes(selection as OfficeId)
        ? (selection as OfficeId)
        : (served[0] ?? null);
  const askedType = query.get("type");
  const visitType: VisitType = askedType && isEditableVisitType(askedType) ? askedType : DEFAULT_TYPE;

  // PIN what was resolved into the address, so the header's office selector (or
  // a roster that arrives late) can never swap the office under a draft: from
  // here on only this page's own pickers change it, through the guard.
  useEffect(() => {
    if (office && (asked !== office || askedType !== visitType)) navigate(noteTemplatesHref(office, visitType), { replace: true });
  }, [office, asked, askedType, visitType, navigate]);

  const [templates, setTemplates] = useState<TemplatesState>({ status: "loading" });
  const [noteLines, setNoteLines] = useState<NoteLinesState>({ status: "loading" });
  const [generation, setGeneration] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  const reloadTemplates = useCallback(
    (signal?: AbortSignal) => {
      if (!office) return;
      void loadNoteTemplates(office, signal).then((res) => {
        if (signal?.aborted) return;
        setTemplates(res.status === "loaded" ? res : { status: "failed", message: res.message });
        setGeneration((g) => g + 1);
      });
    },
    [office],
  );

  useEffect(() => {
    if (!office) return undefined;
    const controller = new AbortController();
    setTemplates({ status: "loading" });
    setNoteLines({ status: "loading" });
    reloadTemplates(controller.signal);
    fetchNoteLines(office).then(
      (lines) => {
        if (!controller.signal.aborted) setNoteLines({ status: "loaded", lines });
      },
      () => {
        if (!controller.signal.aborted) setNoteLines({ status: "failed" });
      },
    );
    return () => controller.abort();
  }, [office, reloadTemplates]);

  // Leaving with unsaved changes: closing or reloading the tab…
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // …and following a link elsewhere in the app (the sidebar, the header).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === PATH) return;
      e.preventDefault();
      e.stopPropagation();
      setPending({ kind: "leave", href: url.pathname + url.search + url.hash });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  const go = useCallback(
    (nextOffice: OfficeId, nextType: VisitType) => {
      setNotice(null);
      navigate(noteTemplatesHref(nextOffice, nextType), { replace: true });
    },
    [navigate],
  );
  const switchTo = (nextOffice: OfficeId, nextType: VisitType) => {
    if (nextOffice === office && nextType === visitType) return;
    if (dirty) setPending({ kind: "switch", office: nextOffice, type: nextType });
    else go(nextOffice, nextType);
  };

  const onDirtyChange = useCallback((d: boolean) => setDirty(d), []);

  const loaded = templates.status === "loaded" ? templates : null;
  const effective = loaded?.map[visitType];
  const otherOffices = served.filter((o) => o !== office);

  return (
    <div className="mx-auto max-w-6xl p-6" data-testid="hyg-note-templates">
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground">
          <FileText className="h-5 w-5 text-muted-foreground" aria-hidden /> Hygiene note templates
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          The lines each visit type&rsquo;s note is made from, per office, in the order they print. Saving goes live at once,
          every save is kept, and any version can be restored.
        </p>
      </div>

      {rosterLoading ? (
        <p className="text-sm text-muted-foreground">Loading offices…</p>
      ) : rosterError ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          Could not load the office list: {rosterError}
        </p>
      ) : !office ? (
        <p className="text-sm text-muted-foreground" data-testid="note-template-no-office">
          Templates are kept per office. Choose an office in the office menu.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            {served.length > 1 ? (
              <div className="flex flex-wrap items-center gap-2" data-testid="note-template-office-choice">
                <span className="text-xs text-muted-foreground">Office:</span>
                {served.map((o) => (
                  <Button
                    key={o}
                    size="sm"
                    variant={o === office ? "default" : "outline"}
                    aria-pressed={o === office}
                    onClick={() => switchTo(o, visitType)}
                    data-testid={`note-template-office-${o}`}
                  >
                    {officeName(o)}
                  </Button>
                ))}
              </div>
            ) : (
              <span className="text-sm text-foreground">{officeName(office)}</span>
            )}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Visit type
              <select
                value={visitType}
                onChange={(e) => {
                  if (isEditableVisitType(e.target.value)) switchTo(office, e.target.value);
                }}
                className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground"
                data-testid="note-template-visit-type"
              >
                {EDITABLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {isDraftFor(t, loaded?.map[t]) ? `${VISIT_TYPE_LABELS[t]} (draft)` : VISIT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {loaded && !loaded.canEdit ? (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground" data-testid="note-template-read-only">
              You can view these templates but not change them. An administrator can give you access on the Users page.
            </p>
          ) : null}

          {templates.status === "loading" ? (
            <div className="flex justify-center py-10 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />
            </div>
          ) : templates.status === "failed" ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300" data-testid="note-template-load-failed">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> Could not load the note templates: {templates.message}
              </span>
              <Button size="sm" variant="outline" onClick={() => reloadTemplates()}>
                Retry
              </Button>
            </div>
          ) : !effective ? (
            <p role="alert" className="text-sm text-red-700 dark:text-red-300">
              The server did not answer a template for {VISIT_TYPE_LABELS[visitType]}.
            </p>
          ) : (
            <TemplateEditor
              key={`${office}:${visitType}:${generation}`}
              office={office}
              visitType={visitType}
              effective={effective}
              canEdit={templates.canEdit}
              officeLines={noteLines.status === "loaded" ? noteLines.lines : []}
              officeLinesFailed={noteLines.status === "failed"}
              officeName={officeName}
              otherOffices={otherOffices}
              initialNotice={notice}
              onDirtyChange={onDirtyChange}
              onWritten={(template, next) => {
                setTemplates((s) => (s.status === "loaded" ? { ...s, map: { ...s.map, [template.visitType]: template } } : s));
                setNotice(next);
                setGeneration((g) => g + 1);
              }}
              onReload={() => {
                setNotice(null);
                reloadTemplates();
              }}
              askConfirm={setConfirm}
            />
          )}
        </div>
      )}

      <ConfirmDialog spec={confirm} onClose={() => setConfirm(null)} />
      <ConfirmDialog
        spec={
          pending
            ? {
                title: "Leave without saving?",
                body: <p>Your changes to this template have not been saved. If you go on, they are lost.</p>,
                confirmLabel: "Discard changes",
                run: () => {
                  const p = pending;
                  setDirty(false);
                  dirtyRef.current = false;
                  if (p.kind === "switch") go(p.office, p.type);
                  else navigate(p.href);
                },
              }
            : null
        }
        onClose={() => setPending(null)}
      />
    </div>
  );
}
