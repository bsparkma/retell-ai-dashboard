/**
 * The made-up visit every sample note on screen is drawn from — never a patient.
 *
 * ONE set of sample inputs, used by Administration → Hygiene note wording (HN-1)
 * and the note template editor (TE-2), so the two pages show the same note for
 * the same template and office lines. Both run the REAL renderVisitNote.
 *
 *   filled  the wording page's sample exactly: an STE/HTE/plaque/calculus/
 *           bleeding answer, "None" as the chief complaint, recall in 6 months,
 *           and every Done-today item that has an On office line ticked (so
 *           each office line prints where its placement says). Plus only what a
 *           visit type cannot render without: the SRP note's quad, the Laser
 *           note's quadrant.
 *   blank   nothing answered and nothing ticked: the note as it prints before
 *           she fills anything in — every label with its blank, no office line
 *           (none of their items is ticked), no recall interval.
 */
import { onNoteLines, sampleDoneTodayFor, type HygNoteLineState } from "@shared/hyg/noteLines";
import { renderVisitNote, type NoteLine, type RenderNoteInput, type VisitType } from "@shared/hyg/noteTemplates";

export type SampleKind = "blank" | "filled";

/** The renderer's input for a sample of this kind. `template` absent = CareIN's shipped lines. */
export function sampleNoteInput(
  kind: SampleKind,
  visitType: VisitType,
  officeLines: readonly HygNoteLineState[],
  template?: readonly NoteLine[],
): RenderNoteInput {
  const on = onNoteLines(officeLines);
  const withTemplate = template ? { template } : {};
  if (kind === "blank") {
    return {
      visitType,
      fields: {},
      chiefComplaint: "",
      findings: "",
      rtc: "",
      doneToday: [],
      xrayTypes: [],
      productsDispensed: [],
      recallMonths: null,
      perioChartUpdated: null,
      srpQuads: [],
      officeNoteLines: on,
      ...withTemplate,
    };
  }
  const extra = visitType === "laser" ? ["laser-ur"] : [];
  const doneToday = ["prophy", ...extra, ...sampleDoneTodayFor(on).filter((id) => id !== "prophy" && !extra.includes(id))];
  return {
    visitType,
    fields: {
      ste: { grades: ["WNL"], detail: "" },
      hte: { grades: ["WNL"], detail: "" },
      plaque: { grades: ["Minimal"], detail: "" },
      calculus: { grades: ["Slight"], detail: "" },
      bleeding: { grades: ["Minimal"], detail: "" },
    },
    chiefComplaint: "None",
    findings: "",
    rtc: "",
    doneToday,
    xrayTypes: [],
    productsDispensed: [],
    recallMonths: 6,
    perioChartUpdated: null,
    srpQuads: visitType === "srp" ? [1] : [],
    officeNoteLines: on,
    ...withTemplate,
  };
}

/** The sample note as one string, lines joined with "\n". */
export function sampleNote(
  kind: SampleKind,
  visitType: VisitType,
  officeLines: readonly HygNoteLineState[],
  template?: readonly NoteLine[],
): string {
  return renderVisitNote(sampleNoteInput(kind, visitType, officeLines, template)).join("\n");
}
