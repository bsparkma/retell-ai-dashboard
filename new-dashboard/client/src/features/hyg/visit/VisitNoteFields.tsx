/**
 * The clinic note, as a form — the practice's auto note with its pick-lists.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE ROWS ARE GENERATED FROM THE TEMPLATE THE NOTE PRINTS
 * ═════════════════════════════════════════════════════════════════════════════
 * `controlsFor(visitType)` walks the same template `renderVisitNote` walks, in
 * the same order. Nothing here holds a hand-written list of rows, because a
 * hand-written list is one a template change leaves behind — and the shape of
 * that bug is a chip a hygienist fills in that no note ever prints.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * EVERY ROW HAS A SUFFIX, AND THAT IS THE POINT
 * ═════════════════════════════════════════════════════════════════════════════
 * Their real notes do not say "Calculus: Slight". They say *"Calculus:
 * Slight-mod Lower ant and U post"* — a grade and WHERE. A form that only took
 * the grade would be a form that made every note worse than the one it replaced,
 * so the free-text box beside each row is not an extra: it is half the content.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * A SUGGESTED VISIT TYPE SAYS THAT IT IS ONE
 * ═════════════════════════════════════════════════════════════════════════════
 * When the appointment type maps cleanly the row comes up pre-picked, and the
 * line under it names where that came from. One tap changes it. When it does
 * not map, nothing is picked and the row says so — a wrong template is a wrong
 * chart note, so an ambiguous label is a question rather than a guess.
 *
 * TE-3b: A ROW'S CHOICES ARE THE OFFICE'S. `effectiveOptions` (the template
 * line's own `options`, else CareIN's) decides the chips, with the same lines
 * the note is composed from. ONE RULE (fix round 1): a stored pick that is not
 * one of the row's CURRENT choices — the office's own or CareIN's — is not
 * printed (droppedGrades / printedField in the renderer), and the row says so
 * in plain words, with "Clear it", so she picks again. That covers a pick
 * carried across a visit-type change and one left behind by a Reset. Typed
 * fill-ins and the doctor row are exempt (droppedGrades returns nothing).
 *
 * The doctor list is a PROP. It arrives from the server, per office, from
 * `backend/config/hygStaff.js`; a name compiled into this file is a name that
 * eventually renders for the wrong practice.
 */
import {
  controlLabel,
  controlsFor,
  droppedGrades,
  effectiveOptions,
  emptyNoteField,
  hasPerioChartLine,
  NOTE_CONTROLS,
  NOTE_FIELD_MAX_GRADES,
  SRP_QUAD_LABELS,
  SRP_QUADS,
  srpQuadsProblem,
  VISIT_TYPE_LABELS,
  visitTypeChoices,
  type NoteControlId,
  type SrpQuad,
  type NoteField,
  type VisitType,
} from "@shared/hyg/noteTemplates";
import { effectiveLines, isDraftFor, isEditableVisitType } from "@shared/hyg/noteTemplateData";
import { noteTemplatesHref } from "@/features/hyg/noteTemplates/paths";
import type { NoteTemplateMap } from "@/features/hyg/api";
import { useEffect, useRef, useState } from "react";
import {
  MEDICAL_HISTORY_MAX,
  medicalHistoryLine,
  YesNoSchema,
  type HygSlip,
  type MedicalHistory,
  type YesNo,
} from "@shared/hyg/contract";
import { cn } from "@/lib/utils";

const TAP = "min-h-11 rounded-lg border px-3 text-sm font-medium transition-colors";

function Chip({
  label,
  active,
  onClick,
  testId,
  disabled = false,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  testId?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
      data-testid={testId}
      className={cn(
        TAP,
        active
          ? "border-primary bg-primary/10 text-foreground"
          : "border-border text-muted-foreground hover:bg-accent/40",
        disabled ? "cursor-not-allowed opacity-50" : "",
      )}
    >
      {label}
    </button>
  );
}

/**
 * One graded row: the picks, then where.
 *
 * A single-answer row toggles (tapping the active chip clears it, because an
 * answer given by accident must be removable — an unanswered row is a legible
 * state and a wrong one is not). A multi-answer row adds and removes.
 */
function GradeRow({
  id,
  label,
  options,
  multi,
  value,
  stale,
  onChange,
}: {
  id: NoteControlId;
  label: string;
  options: readonly string[];
  multi: boolean;
  value: NoteField;
  /** TE-3b: stored picks that are not among this row's choices (not printed). */
  stale: readonly string[];
  onChange: (next: NoteField) => void;
}) {
  // A slip holds at most NOTE_FIELD_MAX_GRADES picks per row; an office list can be longer.
  const current = value.grades.filter((g) => options.includes(g));
  const full = multi && current.length >= NOTE_FIELD_MAX_GRADES;
  const toggle = (option: string) => {
    const picked = value.grades.includes(option);
    if (multi) {
      onChange({
        ...value,
        grades: picked
          ? value.grades.filter((g) => g !== option)
          : // Kept in the template's own order, so `RD, XD` never comes out
            // `XD, RD` because of the order she happened to tap them.
            options.filter((o) => o === option || value.grades.includes(o)).map((o) => o),
      });
      return;
    }
    onChange({ ...value, grades: picked ? [] : [option] });
  };

  return (
    <div className="space-y-1.5" data-testid={`hyg-note-row-${id}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((option) => (
          <Chip
            key={option}
            label={option}
            active={value.grades.includes(option)}
            onClick={() => toggle(option)}
            disabled={full && !value.grades.includes(option)}
            testId={`hyg-note-${id}-${option.replace(/\s+/g, "-").toLowerCase()}`}
          />
        ))}
        {options.length === 0 && id === "drs" ? (
          // Only reachable for the doctor row before an office has answered.
          <span className="text-xs italic text-muted-foreground">
            No doctors are configured for this office.
          </span>
        ) : null}
        <input
          type="text"
          // The half of the line their notes actually carry. A TYPED row
          // (anesthetic, inflammation) has no chips, so this is the whole answer.
          placeholder={options.length === 0 && id !== "drs" ? "type it" : "where / detail"}
          defaultValue={value.detail}
          onBlur={(e) => onChange({ ...value, detail: e.target.value })}
          data-testid={`hyg-note-${id}-detail`}
          className="min-h-11 min-w-[10rem] flex-1 rounded-lg border border-border bg-background px-3 text-sm"
        />
      </div>
      {stale.length > 0 ? (
        <p
          role="status"
          className="flex flex-wrap items-center gap-2 text-xs text-amber-700 dark:text-amber-400"
          data-testid={`hyg-note-${id}-stale`}
        >
          <span>
            {stale.length === 1
              ? `The earlier answer “${stale[0]}” is not one of this row’s choices, so the note does not print it. Pick again.`
              : `The earlier answers ${stale.map((g) => `“${g}”`).join(", ")} are not among this row’s choices, so the note does not print them. Pick again.`}
          </span>
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => onChange({ ...value, grades: value.grades.filter((g) => !stale.includes(g)) })}
            data-testid={`hyg-note-${id}-stale-clear`}
          >
            Clear it
          </button>
        </p>
      ) : null}
      {full ? (
        <p className="text-xs text-muted-foreground" data-testid={`hyg-note-${id}-full`}>
          {`At most ${NOTE_FIELD_MAX_GRADES} can be picked on one row.`}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The medical-history update (checkout v2): "No changes", or what changed.
 *
 * ONE ANSWER. Tapping "No changes" empties the box, and typing in the box
 * un-picks "No changes" — both visibly, and the line under them says exactly
 * what the note will print. Unanswered prints nothing on the note; the Send
 * confirm reminds her, and nothing anywhere refuses on it.
 *
 * The box keeps its own text so a save's read-back arriving mid-sentence cannot
 * rewind what she is typing; the slip still receives every keystroke (the page
 * debounces the save).
 */
function MedicalHistoryField({
  value,
  onChange,
}: {
  value: MedicalHistory | null;
  onChange: (next: MedicalHistory | null) => void;
}) {
  const [text, setText] = useState(value?.status === "changes" ? value.text : "");
  const noChanges = value?.status === "no_changes";
  // A "No changes" that arrived from anywhere — her tap, or a reload — shows
  // an empty box, never a stale sentence beside the chip that contradicts it.
  useEffect(() => {
    if (noChanges) setText("");
  }, [noChanges]);
  // A different stored sentence (a reload, a reset) replaces the box's — but
  // never while she is in it, where the box is the newer of the two.
  const box = useRef<HTMLTextAreaElement>(null);
  const stored = value?.status === "changes" ? value.text : null;
  useEffect(() => {
    if (stored !== null && document.activeElement !== box.current) setText(stored);
  }, [stored]);

  const typed = (next: string) => {
    const capped = next.slice(0, MEDICAL_HISTORY_MAX);
    setText(capped);
    onChange(capped.trim() ? { status: "changes", text: capped } : null);
  };
  const printed = medicalHistoryLine(value);

  return (
    <div className="space-y-1.5" data-testid="hyg-medical-history">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Medical history update
      </div>
      <div className="flex flex-wrap items-start gap-1.5">
        <Chip
          label="No changes"
          active={noChanges}
          onClick={() => {
            setText("");
            onChange(noChanges ? null : { status: "no_changes" });
          }}
          testId="hyg-medical-history-none"
        />
        <textarea
          ref={box}
          value={text}
          maxLength={MEDICAL_HISTORY_MAX}
          onChange={(e) => typed(e.target.value)}
          placeholder="Or what changed — new medications, conditions, allergies…"
          aria-label="Medical history changes"
          data-testid="hyg-medical-history-text"
          className="min-h-11 min-w-[14rem] flex-1 rounded-lg border border-border bg-background p-2 text-sm"
        />
      </div>
      <p className="text-xs text-muted-foreground" data-testid="hyg-medical-history-prints">
        {printed
          ? `The note says: “${printed}”`
          : "Not recorded yet — the note prints no medical-history line. Send reminds you; it never stops you."}
      </p>
    </div>
  );
}

export function VisitNoteFields({
  slip,
  doctorOptions,
  suggestion,
  onChange,
  templates,
  templatesFailed = false,
  templateEditorOffice = null,
}: {
  slip: HygSlip;
  /** This office's supervising doctors, from the server. Never a constant. */
  doctorOptions: string[];
  /** What the appointment type mapped to, or null when it did not map. */
  suggestion: VisitType | null;
  onChange: (next: HygSlip) => void;
  /**
   * TE-1: this office's EFFECTIVE note templates, keyed by visit type. Absent
   * or null (not loaded, or the read failed) means the shipped templates — the
   * form then shows exactly what it always showed. The server composes the
   * staged note from the real template regardless.
   */
  templates?: NoteTemplateMap | null;
  /**
   * TE-2: the office's templates could NOT be loaded (not merely "still
   * loading"). The form then says its fields may not match the note instead of
   * quietly showing CareIN's. The server's refusal rules are unchanged.
   */
  templatesFailed?: boolean;
  /**
   * TE-2: the office whose template editor this person may open (the server
   * said canEdit), or null/absent for none. Offers "Edit this template", in a
   * NEW tab so the visit she is on is not lost.
   */
  templateEditorOffice?: string | null;
}) {
  const set = <K extends keyof HygSlip>(key: K, value: HygSlip[K]) =>
    onChange({ ...slip, [key]: value });

  const pickType = (type: VisitType) => {
    // Tapping is always a DECISION, even when it lands on what was suggested:
    // the note then carries a type somebody chose rather than one nothing
    // disagreed with.
    //
    // Leaving SRP clears its quads: the server refuses quads on any other type,
    // and a pick the new note never prints must not ride along on the slip.
    onChange(
      slip.visitType === type
        ? { ...slip, visitType: null, visitTypeSource: null, srpQuads: [] }
        : { ...slip, visitType: type, visitTypeSource: "manual", srpQuads: type === "srp" ? slip.srpQuads : [] },
    );
  };

  /** Toggle one SRP quad; the stored list stays unique and ascending, as the schema requires. */
  const toggleQuad = (quad: SrpQuad) => {
    const has = slip.srpQuads.includes(quad);
    const next = has ? slip.srpQuads.filter((q) => q !== quad) : [...slip.srpQuads, quad];
    set("srpQuads", [...next].sort((a, b) => a - b));
  };

  const setField = (id: NoteControlId, next: NoteField) =>
    set("noteFields", { ...slip.noteFields, [id]: next });

  const visitType = slip.visitType;
  const effective = visitType === null ? undefined : templates?.[visitType];
  // undefined = the shipped template, which every helper reads when given undefined.
  const lines = effectiveLines(effective);
  const unusable = effective !== undefined && !effective.ok;

  return (
    <section className="space-y-4" data-testid="hyg-note-fields">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          The clinic note
        </h2>
        {templateEditorOffice && visitType !== null && isEditableVisitType(visitType) ? (
          <a
            href={noteTemplatesHref(templateEditorOffice, visitType)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary underline-offset-2 hover:underline"
            data-testid="hyg-note-edit-template"
          >
            Edit this template <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </div>

      {templatesFailed ? (
        <p
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
          data-testid="hyg-note-templates-failed"
        >
          This office&rsquo;s note template could not be loaded. The fields below may not match the note. Reload before
          staging.
        </p>
      ) : null}

      <div className="space-y-1.5" data-testid="hyg-note-visit-type">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Visit type
        </div>
        <div className="flex flex-wrap gap-1.5">
          {/* Retired types (the per-quad SRPs) appear only on a slip that holds one. */}
          {visitTypeChoices(visitType).map((type) => (
            <Chip
              key={type}
              // A draft template says so on its chip: its wording is not yet the
              // practice's own (feedback round 1).
              label={isDraftFor(type, templates?.[type]) ? `${VISIT_TYPE_LABELS[type]} (draft)` : VISIT_TYPE_LABELS[type]}
              active={visitType === type}
              onClick={() => pickType(type)}
              testId={`hyg-note-type-${type}`}
            />
          ))}
        </div>
        {visitType === null ? (
          <p className="text-xs text-muted-foreground" data-testid="hyg-note-type-unpicked">
            {suggestion === null
              ? "This appointment’s type did not say which note this is, so nobody has picked one. Until you do, the visit note is a plain summary of what you recorded rather than your usual template."
              : "Pick one and the note CareIN writes reads like your auto note."}
          </p>
        ) : slip.visitTypeSource === "auto" ? (
          <p className="text-xs text-muted-foreground" data-testid="hyg-note-type-auto">
            Chosen from the appointment type. Tap a different one if it is wrong.
          </p>
        ) : null}
      </div>

      {visitType === "srp" ? (
        <div className="space-y-1.5" data-testid="hyg-note-srp-quads">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Quads scaled
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SRP_QUADS.map((quad) => (
              <Chip
                key={quad}
                label={SRP_QUAD_LABELS[quad]}
                active={slip.srpQuads.includes(quad)}
                onClick={() => toggleQuad(quad)}
                testId={`hyg-note-srp-quad-${quad}`}
              />
            ))}
          </div>
          {srpQuadsProblem(visitType, slip.srpQuads) ? (
            <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="hyg-note-srp-quads-needed">
              Pick at least one quad. Changes are held on this screen and saved as soon as one is picked.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Checkout v2: directly after the visit type, whichever type it is —
          the note prints it right after the type's opening line. */}
      <MedicalHistoryField
        value={slip.medicalHistory}
        onChange={(next) => set("medicalHistory", next)}
      />

      {unusable && visitType !== null ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
          data-testid="hyg-note-template-unusable"
        >
          This office&rsquo;s saved {VISIT_TYPE_LABELS[visitType]} note template can&rsquo;t be used, so this note can&rsquo;t
          be staged until an administrator saves, restores or resets it. The fields below are CareIN&rsquo;s template.
        </p>
      ) : null}

      {visitType === null ? null : (
        <>
          {controlsFor(visitType, lines).map((id) => (
            <GradeRow
              key={id}
              id={id}
              label={id === "drs" ? "Doctor who examined" : controlLabel(visitType, id, lines)}
              options={id === "drs" ? doctorOptions : effectiveOptions(visitType, id, lines)}
              multi={NOTE_CONTROLS[id].multi}
              value={slip.noteFields[id] ?? emptyNoteField()}
              stale={id === "drs" ? [] : droppedGrades(visitType, id, slip.noteFields[id], lines)}
              onChange={(next) => setField(id, next)}
            />
          ))}

          {hasPerioChartLine(visitType, lines) ? (
            <div className="space-y-1.5" data-testid="hyg-note-perio-chart">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Perio chart updated
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {YesNoSchema.options.map((v: YesNo) => (
                  <Chip
                    key={v}
                    label={v === "yes" ? "Yes" : "No"}
                    active={slip.perioChartUpdated === v}
                    onClick={() =>
                      set("perioChartUpdated", slip.perioChartUpdated === v ? null : v)
                    }
                    testId={`hyg-note-perio-chart-${v}`}
                  />
                ))}
                {slip.perioChartUpdated === null ? (
                  // Their template asserts this flatly. CareIN cannot see a
                  // perio chart, so unanswered stays unanswered on the note too.
                  <span className="text-xs text-muted-foreground">
                    Unanswered prints as a blank on the note, not as “updated”.
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              RTC
            </span>
            <input
              type="text"
              defaultValue={slip.rtc}
              onBlur={(e) => set("rtc", e.target.value)}
              placeholder="6 mo recall"
              data-testid="hyg-note-rtc"
              className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm"
            />
          </label>
        </>
      )}
    </section>
  );
}
