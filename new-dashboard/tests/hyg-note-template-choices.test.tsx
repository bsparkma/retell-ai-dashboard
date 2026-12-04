/**
 * TE-3b — an office edits a fill-in's CHOICES; two label rules at SAVE only;
 * the catalogue's Add buttons get names and the catalogue closes on a move.
 *
 *   1. The shared rules (the ones the save route runs, through the bundle):
 *      `options` absent is valid; 1-12 choices; each plain one-line wording of
 *      at most 60 characters; none empty; none the same ignoring case and
 *      surrounding spaces; never on a typed fill-in. templateWording carries
 *      the choices. effectiveOptions is the one answer to "what may be picked".
 *   2. The renderer (fix round 1, ONE RULE): a stored pick that is not among
 *      the row's current effective choices (the office's own or CareIN's) is
 *      not printed; valid picks print byte-identically; the typed detail is
 *      kept; typed fill-ins and the doctor are exempt.
 *   3. The label rules (templateSaveProblems): surrounding spaces, a trailing
 *      colon, two lines printing the same label. Every shipped template passes,
 *      and templateProblems (the load path) never reports them.
 *   4. The editor page: rename / add / remove / reorder choices, problems
 *      beside the row and Save disabled, "Use CareIN's choices", the sample
 *      stays truthful, the label tidy-up on leaving the field, duplicate
 *      labels, the catalogue's accessible names and closing on a move,
 *      read-only viewers.
 *   5. The visit form: the office's choices, and a stored answer that is no
 *      longer a choice is named on its row.
 *
 * The server half (save route refusals, end to end through the composer, a
 * stored template breaking the label rules still stages) is
 * backend/routes/hyg/hygNoteTemplateChoices.test.js.
 *
 * NO NETWORK: the hyg API functions and the office context are mocked. No PHI.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { HYG_NOTE_LINE_TRIGGERS } from "@shared/hyg/noteLines";
import {
  NOTE_CONTROLS,
  NOTE_TEMPLATES,
  VISIT_TYPES,
  effectiveOptions,
  renderVisitNote,
  type NoteLine,
  type RenderNoteInput,
  type VisitType,
} from "@shared/hyg/noteTemplates";
import {
  NoteTemplateLinesSchema,
  NoteTemplateSaveRequestSchema,
  TemplateProblemCodeSchema,
  templateProblems,
  templateSaveProblems,
  templateWording,
  type EffectiveNoteTemplate,
} from "@shared/hyg/noteTemplateData";
import { emptySlip, type HygSlip } from "@shared/hyg/contract";

(globalThis as Record<string, unknown>).React = React;

vi.mock("sonner", () => ({ toast: { error: () => {}, success: () => {} } }));

const VT: VisitType = "adult_prophy_recall";

const state = vi.hoisted(() => ({
  canEdit: true,
  map: {} as Record<string, unknown>,
  saveBodies: [] as unknown[],
  offices: [
    { officeId: "roland", officeName: "Roland" },
    { officeId: "valley", officeName: "Riley" },
  ] as Array<{ officeId: string; officeName: string }>,
}));

vi.mock("@/contexts/OfficeContext", () => ({
  ALL_OFFICES: "all",
  useOffice: () => ({ office: "roland", offices: state.offices, loading: false, error: null }),
}));

vi.mock("@/features/hyg/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/hyg/api")>();
  return {
    ...real,
    loadNoteTemplates: vi.fn(async () => ({ status: "loaded", map: state.map, canEdit: state.canEdit })),
    fetchNoteLines: vi.fn(async () =>
      HYG_NOTE_LINE_TRIGGERS.map((trigger) => ({ trigger, text: "", enabled: false, saved: false, updatedAt: null, updatedBy: null })),
    ),
    fetchNoteTemplateVersions: vi.fn(async () => []),
    saveNoteTemplate: vi.fn(async (_office: string, vt: VisitType, body: { lines: NoteLine[] }) => {
      state.saveBodies.push(body);
      return { success: true, office: "roland", version: 1, template: officeTpl(vt, body.lines, 1) };
    }),
  };
});

import {
  choicesOf,
  draftProblems,
  setChoices,
  setWording,
  tidyLines,
  withCareInChoices,
} from "@/features/hyg/noteTemplates/editorModel";
import { sampleNote } from "@/features/hyg/sampleNote";
import HygNoteTemplates from "@/pages/hyg/HygNoteTemplates";
import { VisitNoteFields } from "@/features/hyg/visit/VisitNoteFields";

function shippedTpl(vt: VisitType): EffectiveNoteTemplate {
  return { ok: true, visitType: vt, source: "shipped", version: null, isDraft: false, lines: NOTE_TEMPLATES[vt].lines.slice() };
}
function officeTpl(vt: VisitType, lines: NoteLine[], version: number): EffectiveNoteTemplate {
  return { ok: true, visitType: vt, source: "office", version, isDraft: false, lines };
}

beforeEach(() => {
  state.canEdit = true;
  state.map = Object.fromEntries(VISIT_TYPES.map((vt) => [vt, shippedTpl(vt)]));
  state.saveBodies = [];
  window.history.replaceState(null, "", `/hyg/note-templates?office=roland&type=${VT}`);
});
afterEach(() => cleanup());

const recall = (): NoteLine[] => NOTE_TEMPLATES[VT].lines.slice();
const PLAQUE = recall().findIndex((l) => l.t === "control" && l.id === "plaque");
const CALCULUS = recall().findIndex((l) => l.t === "control" && l.id === "calculus");
/** The recall template with the plaque fill-in's choices set. */
const withPlaqueChoices = (options: string[]): NoteLine[] =>
  recall().map((l, i) => (i === PLAQUE && l.t === "control" ? { ...l, options } : l));
const parse = (lines: NoteLine[]) => NoteTemplateSaveRequestSchema.safeParse({ lines });

function input(over: Partial<RenderNoteInput>): RenderNoteInput {
  return {
    visitType: VT,
    fields: {},
    chiefComplaint: "",
    findings: "",
    rtc: "",
    doneToday: [],
    xrayTypes: [],
    productsDispensed: [],
    recallMonths: null,
    perioChartUpdated: null,
    ...over,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. The shared rules
// ─────────────────────────────────────────────────────────────────────────────

describe("a fill-in's own choices: the shared schema and rules", () => {
  it("`options` absent is valid (every shipped template), and a valid list passes the save schema and templateProblems", () => {
    for (const vt of VISIT_TYPES) expect(parse(NOTE_TEMPLATES[vt].lines.slice()).success).toBe(true);
    for (const options of [["Light"], ["Light", "Moderate", "Heavy", "None"], Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)]) {
      const lines = withPlaqueChoices(options);
      expect(parse(lines).success).toBe(true);
      expect(templateProblems(VT, lines)).toEqual([]);
      expect(templateSaveProblems(VT, lines)).toEqual([]);
    }
  });

  it("refuses too many, none, an empty one, two the same ignoring case and spaces, too long, and not plain one-line", () => {
    const refused: Array<[string, string[]]> = [
      ["13 choices", Array.from({ length: 13 }, (_, i) => `Grade ${i + 1}`)],
      ["no choices", []],
      ["an empty choice", ["Light", ""]],
      ["a choice of spaces", ["Light", "   "]],
      ["two the same, ignoring case", ["Light", "LIGHT"]],
      ["a leading space (F5)", ["Light", " Heavy"]],
      ["a trailing space (F5)", ["Light", "Heavy "]],
      ["over 60 characters", ["Light", "x".repeat(61)]],
      ["a curly quote", ["Light", "Patient’s"]],
      ["a long dash", ["Light — heavy"]],
      ["a line break", ["Light\nHeavy"]],
      ["a tab", ["Light\tHeavy"]],
    ];
    for (const [why, options] of refused) {
      expect(parse(withPlaqueChoices(options)).success, why).toBe(false);
    }
    // Exactly 60 is fine.
    expect(parse(withPlaqueChoices(["x".repeat(60)])).success).toBe(true);
  });

  it("refuses own choices on a typed fill-in (and the doctor) by a named problem, on its line", () => {
    const lines: NoteLine[] = [...recall(), { t: "control", id: "anesthetic", options: ["Septocaine"] }];
    expect(parse(lines).success).toBe(true);
    const p = templateProblems(VT, lines);
    expect(p.map((x) => x.code)).toEqual(["CONTROL_OPTIONS_NOT_ALLOWED"]);
    expect(p[0].lines).toEqual([lines.length - 1]);
    expect(draftProblems(VT, lines).byLine.get(lines.length - 1)?.[0]).toMatch(/typed fill-in has no choices/);
    const inflammation: NoteLine[] = [...recall(), { t: "control", id: "inflammation", options: ["Mild"] }];
    expect(templateProblems(VT, inflammation).map((x) => x.code)).toContain("CONTROL_OPTIONS_NOT_ALLOWED");
  });

  it("templateWording carries every choice, so the route's Open Dental-safe check covers them", () => {
    const words = templateWording(withPlaqueChoices(["Light", "Heavier build-up"]));
    expect(words).toContain("Light");
    expect(words).toContain("Heavier build-up");
    // Without options, exactly as before: no built-in choice is in the wording.
    expect(templateWording(recall())).not.toContain("Minimal");
  });

  it("effectiveOptions: the line's own choices, else CareIN's", () => {
    expect(effectiveOptions(VT, "plaque")).toEqual(NOTE_CONTROLS.plaque.options);
    expect(effectiveOptions(VT, "plaque", recall())).toEqual(NOTE_CONTROLS.plaque.options);
    expect(effectiveOptions(VT, "plaque", withPlaqueChoices(["Light", "Heavy"]))).toEqual(["Light", "Heavy"]);
    expect(effectiveOptions(VT, "calculus", withPlaqueChoices(["Light", "Heavy"]))).toEqual(NOTE_CONTROLS.calculus.options);
  });

  it("the problem-code vocabulary gains exactly the four TE-3b codes", () => {
    expect(TemplateProblemCodeSchema.options).toEqual([
      "SMART_BLOCK_MISSING",
      "SMART_BLOCK_DUPLICATED",
      "SMART_BLOCK_ADDED",
      "SMART_BLOCK_LOGIC_CHANGED",
      "CONTROL_RESERVED",
      "CONTROL_DUPLICATED",
      "FREE_FIELD_DUPLICATED",
      "CONTROL_OPTIONS_NOT_ALLOWED",
      "LABEL_SPACES",
      "LABEL_TRAILING_COLON",
      "LABEL_DUPLICATED",
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. The renderer
// ─────────────────────────────────────────────────────────────────────────────

describe("the renderer prints only current choices", () => {
  it("with CareIN's choices, a pick outside the built-in list is not printed (its detail is); a valid pick is unchanged", () => {
    const stray = { plaque: { grades: ["Not a built-in grade"], detail: "lower ant" } };
    for (const template of [undefined, recall()]) {
      const out = renderVisitNote(input({ fields: stray, ...(template ? { template } : {}) }));
      expect(out).toContain("Plaque: lower ant");
      expect(out.join("\n")).not.toContain("Not a built-in grade");
    }
    const valid = renderVisitNote(input({ fields: { plaque: { grades: ["Minimal"], detail: "lower ant" } } }));
    expect(valid).toContain("Plaque: Minimal lower ant");
    // STE/HTE (CareIN's choices, printed on the A: line) follow the same rule.
    const a = renderVisitNote(input({ fields: { ste: { grades: ["WNL", "Stray"], detail: "" }, hte: { grades: ["RD"], detail: "" } } }));
    expect(a.join("\n")).toContain("STE: WNL  HTE: RD");
    expect(a.join("\n")).not.toContain("Stray");
  });

  it("EXEMPT: the doctor (runtime choices) and a typed fill-in still print whatever is stored", () => {
    const out = renderVisitNote(input({ fields: { drs: { grades: ["Drew Example"], detail: "" } } })).join("\n");
    expect(out).toContain("Dr. Drew Example performed periodic exam.");
    const typed: NoteLine[] = [...recall(), { t: "control", id: "anesthetic" }];
    const t = renderVisitNote(input({ fields: { anesthetic: { grades: ["Stored value"], detail: "2 carps synthetic" } }, template: typed }));
    expect(t).toContain("Anesthetic: Stored value 2 carps synthetic");
  });

  it("the visit-type switch: a pick valid on one type's own choices is not printed on a type using CareIN's", () => {
    const fields = { plaque: { grades: ["Light"], detail: "" } };
    expect(renderVisitNote(input({ fields, template: withPlaqueChoices(["Light", "Heavy"]) }))).toContain("Plaque: Light");
    const pm = renderVisitNote(input({ visitType: "perio_maint", fields })).join("\n");
    expect(pm).toContain("Plaque: ");
    expect(pm).not.toContain("Light");
  });

  it("with `options`, a pick that is no longer a choice is not printed; a current one is", () => {
    const template = withPlaqueChoices(["Light", "Heavy"]);
    const stale = renderVisitNote(input({ fields: { plaque: { grades: ["Minimal"], detail: "" } }, template }));
    expect(stale).toContain("Plaque: ");
    expect(stale.join("\n")).not.toContain("Minimal");
    const current = renderVisitNote(input({ fields: { plaque: { grades: ["Light"], detail: "lower ant" } }, template }));
    expect(current).toContain("Plaque: Light lower ant");
    // The detail she typed is kept when only the pick is dropped.
    expect(renderVisitNote(input({ fields: { plaque: { grades: ["Minimal"], detail: "lower ant" } }, template }))).toContain("Plaque: lower ant");
  });

  it("the Filled sample stays truthful: a choice the office removed is not printed (the sample's inputs are unchanged)", () => {
    const lines = HYG_NOTE_LINE_TRIGGERS.map((trigger) => ({ trigger, text: "", enabled: false, saved: false, updatedAt: null, updatedBy: null }));
    expect(sampleNote("filled", VT, lines)).toContain("Plaque: Minimal");
    const edited = sampleNote("filled", VT, lines, withPlaqueChoices(["Light", "Heavy"])).split("\n");
    expect(edited).toContain("Plaque: ");
    expect(edited.join("\n")).not.toContain("Plaque: Minimal");
    // Bleeding's own "Minimal" is untouched.
    expect(edited).toContain("Bleeding: Minimal");
    // Kept, it still prints.
    expect(sampleNote("filled", VT, lines, withPlaqueChoices(["Minimal", "Heavy"]))).toContain("Plaque: Minimal");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. The label rules (save only)
// ─────────────────────────────────────────────────────────────────────────────

describe("the label rules, at save only", () => {
  const relabel = (i: number, label: string) => recall().map((l, j) => (j === i ? setWording(l, "label", label) : l));

  it("every shipped template passes both rule sets untouched", () => {
    for (const vt of VISIT_TYPES) {
      expect(templateProblems(vt, NOTE_TEMPLATES[vt].lines)).toEqual([]);
      expect(templateSaveProblems(vt, NOTE_TEMPLATES[vt].lines)).toEqual([]);
    }
  });

  it("refuses surrounding spaces, a trailing colon, and two lines printing the same label (ignoring case)", () => {
    expect(templateSaveProblems(VT, relabel(PLAQUE, " Plaque level")).map((p) => p.code)).toEqual(["LABEL_SPACES"]);
    expect(templateSaveProblems(VT, relabel(PLAQUE, "Plaque level ")).map((p) => p.code)).toEqual(["LABEL_SPACES"]);
    expect(templateSaveProblems(VT, relabel(PLAQUE, "Plaque level:")).map((p) => p.code)).toEqual(["LABEL_TRAILING_COLON"]);
    // The EFFECTIVE label: Calculus renamed to "plaque" collides with Plaque's built-in label.
    const dup = templateSaveProblems(VT, relabel(CALCULUS, "plaque"));
    expect(dup.map((p) => p.code)).toEqual(["LABEL_DUPLICATED"]);
    expect(dup[0].lines).toEqual([PLAQUE, CALCULUS]);
    // A typed box can collide too.
    const rtc = recall().findIndex((l) => l.t === "free");
    expect(templateSaveProblems(VT, relabel(rtc, "PLAQUE")).map((p) => p.code)).toEqual(["LABEL_DUPLICATED"]);
  });

  it("templateProblems (the load path) never reports them: a stored template breaking them still loads", () => {
    // "PLAQUE " on Calculus: surrounding space AND the same label as Plaque.
    const dup = relabel(CALCULUS, "PLAQUE ");
    expect(templateSaveProblems(VT, dup).map((p) => p.code).sort()).toEqual(["LABEL_DUPLICATED", "LABEL_SPACES"]);
    expect(templateProblems(VT, dup)).toEqual([]);
    expect(NoteTemplateLinesSchema.safeParse(dup).success).toBe(true);
    const colon = relabel(PLAQUE, "Plaque level:");
    expect(templateSaveProblems(VT, colon).map((p) => p.code)).toEqual(["LABEL_TRAILING_COLON"]);
    expect(templateProblems(VT, colon)).toEqual([]);
  });

  it("tidyLines is the editor's tidy-up: it clears the spaces and colon rules, and keeps own choices", () => {
    const dirty = recall().map((l, i) =>
      i === PLAQUE && l.t === "control" ? { ...l, label: "  Plaque level:: ", options: [" Light ", "Heavy"] } : l,
    );
    const tidy = tidyLines(dirty);
    expect(tidy[PLAQUE]).toEqual({ t: "control", id: "plaque", label: "Plaque level", options: ["Light", "Heavy"] });
    expect(templateSaveProblems(VT, tidy)).toEqual([]);
    expect(draftProblems(VT, tidy).ok).toBe(true);
    // A fill-in label that tidies to nothing is removed; its choices survive.
    const gone = tidyLines(recall().map((l, i) => (i === PLAQUE && l.t === "control" ? { ...l, label: " : ", options: ["Light"] } : l)));
    expect(gone[PLAQUE]).toEqual({ t: "control", id: "plaque", options: ["Light"] });
    // Untouched lines are the same objects.
    const shipped = recall();
    tidyLines(shipped).forEach((l, i) => expect(l).toBe(shipped[i]));
  });

  it("clearing a fill-in's label keeps its own choices; Use CareIN's choices removes only `options`", () => {
    const line: NoteLine = { t: "control", id: "plaque", label: "Plaque level", options: ["Light"] };
    expect(setWording(line, "label", "")).toEqual({ t: "control", id: "plaque", options: ["Light"] });
    const back = withCareInChoices(line);
    expect(back).toEqual({ t: "control", id: "plaque", label: "Plaque level" });
    expect("options" in back).toBe(false);
    expect(choicesOf(back)).toEqual(NOTE_CONTROLS.plaque.options);
    // Never on a typed fill-in.
    const typed: NoteLine = { t: "control", id: "anesthetic" };
    expect(setChoices(typed, ["x"])).toBe(typed);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. The editor page
// ─────────────────────────────────────────────────────────────────────────────

async function openPage() {
  render(<HygNoteTemplates />);
  return screen.findByTestId("note-template-lines");
}
const sample = () => screen.getByTestId("note-template-sample").textContent ?? "";
const choiceInput = (i: number, j: number) => screen.getByTestId(`note-template-choice-${i}-${j}`) as HTMLInputElement;
const saveButton = () => screen.getByTestId("note-template-save") as HTMLButtonElement;
async function save() {
  fireEvent.click(saveButton());
  const dialog = await screen.findByTestId("note-template-confirm");
  const text = dialog.textContent ?? "";
  fireEvent.click(within(dialog).getByTestId("note-template-confirm-ok"));
  await screen.findByTestId("note-template-saved");
  return { body: state.saveBodies.at(-1) as { lines: NoteLine[] }, confirm: text };
}

describe("the editor page: a fill-in's choices", () => {
  it("rename, add, remove and reorder choices; the sample stays truthful; the save body carries exactly the list", async () => {
    await openPage();
    expect(sample()).toContain("Plaque: Minimal");
    // Rename "Minimal" to "Light": the sample's made-up "Minimal" is no longer a choice, so it is not printed.
    fireEvent.change(choiceInput(PLAQUE, 0), { target: { value: "Light" } });
    expect(sample().split("\n")).toContain("Plaque: ");
    expect(sample()).not.toContain("Plaque: Minimal");
    // Add one, type it.
    fireEvent.click(screen.getByRole("button", { name: "Add a choice to Plaque" }));
    fireEvent.change(choiceInput(PLAQUE, 4), { target: { value: "Trace" } });
    // Remove "none" (index 3), move "Trace" (now index 3) to the top.
    fireEvent.click(screen.getByRole("button", { name: "Remove Plaque choice 4" }));
    for (let j = 3; j > 0; j--) fireEvent.click(screen.getByTestId(`note-template-choice-up-${PLAQUE}-${j}`));
    expect(screen.getByTestId(`note-template-line-choices-${PLAQUE}`).textContent).toContain("Trace, Light, Moderate, Heavy");
    expect(screen.getByTestId(`note-template-line-choices-${PLAQUE}`).textContent).toContain("this office's own");

    const { body, confirm } = await save();
    expect(confirm).toMatch(/no longer a choice/);
    expect(body.lines[PLAQUE]).toEqual({ t: "control", id: "plaque", options: ["Trace", "Light", "Moderate", "Heavy"] });
    // Nothing else changed.
    expect(body.lines.filter((_, i) => i !== PLAQUE)).toEqual(recall().filter((_, i) => i !== PLAQUE));
  });

  it("an empty choice and a repeated one show beside the row and disable Save; a trimmed choice saves trimmed", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Add a choice to Plaque" }));
    expect(screen.getByTestId(`note-template-line-problems-${PLAQUE}`).textContent).toMatch(/Choice 5: A choice cannot be empty/);
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(choiceInput(PLAQUE, 4), { target: { value: "  MODERATE " } });
    expect(screen.getByTestId(`note-template-line-problems-${PLAQUE}`).textContent).toMatch(/Two choices are the same/);
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(choiceInput(PLAQUE, 4), { target: { value: " Trace " } });
    expect(screen.queryByTestId(`note-template-line-problems-${PLAQUE}`)).toBeNull();
    fireEvent.blur(choiceInput(PLAQUE, 4));
    expect(choiceInput(PLAQUE, 4).value).toBe("Trace");
    const { body } = await save();
    expect(body.lines[PLAQUE]).toEqual({ t: "control", id: "plaque", options: ["Minimal", "Moderate", "Heavy", "none", "Trace"] });
  });

  it("\"Use CareIN's choices\" removes `options` from the save body", async () => {
    state.map = { ...state.map, [VT]: officeTpl(VT, withPlaqueChoices(["Light", "Heavy"]), 3) };
    await openPage();
    expect(screen.getByTestId(`note-template-line-choices-${PLAQUE}`).textContent).toContain("Light, Heavy");
    expect(sample().split("\n")).toContain("Plaque: ");
    fireEvent.click(screen.getByTestId(`note-template-choices-builtin-${PLAQUE}`));
    expect(screen.queryByTestId(`note-template-choices-builtin-${PLAQUE}`)).toBeNull();
    expect(sample()).toContain("Plaque: Minimal");
    const { body } = await save();
    expect(body.lines[PLAQUE]).toEqual({ t: "control", id: "plaque" });
    expect("options" in body.lines[PLAQUE]).toBe(false);
  });

  it("F2: after Use CareIN's choices, the Save confirm's sentence is shown and is true", async () => {
    state.map = { ...state.map, [VT]: officeTpl(VT, withPlaqueChoices(["Light", "Heavy"]), 3) };
    await openPage();
    fireEvent.click(screen.getByTestId(`note-template-choices-builtin-${PLAQUE}`));
    const { confirm } = await save();
    expect(confirm).toMatch(/the note will not print it until she picks again/);
    // True: a visit holding "Light" no longer prints it under CareIN's choices.
    const out = renderVisitNote(input({ fields: { plaque: { grades: ["Light"], detail: "" } }, template: recall() }));
    expect(out).toContain("Plaque: ");
    expect(out.join("\n")).not.toContain("Light");
  });

  it("F4: focus stays on a moved choice; after a remove it goes to the previous choice (or the first)", async () => {
    await openPage();
    fireEvent.click(screen.getByTestId(`note-template-choice-down-${PLAQUE}-1`));
    expect(document.activeElement).toBe(choiceInput(PLAQUE, 2));
    expect(choiceInput(PLAQUE, 2).value).toBe("Moderate");
    fireEvent.click(screen.getByTestId(`note-template-choice-up-${PLAQUE}-2`));
    expect(document.activeElement).toBe(choiceInput(PLAQUE, 1));
    fireEvent.click(screen.getByTestId(`note-template-choice-remove-${PLAQUE}-2`));
    expect(document.activeElement).toBe(choiceInput(PLAQUE, 1));
    fireEvent.click(screen.getByTestId(`note-template-choice-remove-${PLAQUE}-0`));
    expect(document.activeElement).toBe(choiceInput(PLAQUE, 0));
  });

  it("F4: a choice named by a problem is marked aria-invalid", async () => {
    await openPage();
    fireEvent.change(choiceInput(PLAQUE, 2), { target: { value: "" } });
    expect(choiceInput(PLAQUE, 2).getAttribute("aria-invalid")).toBe("true");
    expect(choiceInput(PLAQUE, 1).getAttribute("aria-invalid")).toBe("false");
  });

  it("a typed fill-in offers no choice editing", async () => {
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-0-control"));
    fireEvent.click(screen.getByRole("button", { name: "Add Anesthetic fill-in" }));
    expect(screen.getByTestId("note-template-line-title-0").textContent).toBe("Fill-in: Anesthetic");
    expect(screen.queryByTestId("note-template-choices-editor-0")).toBeNull();
    expect(screen.getByTestId("note-template-line-choices-0").textContent).toMatch(/No choices/);
  });

  it("read-only viewers see the office's choices as text and no way to change them", async () => {
    state.canEdit = false;
    state.map = { ...state.map, [VT]: officeTpl(VT, withPlaqueChoices(["Light", "Heavy"]), 3) };
    await openPage();
    expect(screen.getByTestId(`note-template-line-choices-${PLAQUE}`).textContent).toContain("Light, Heavy");
    expect(screen.queryAllByTestId(/^note-template-choices-editor-/)).toHaveLength(0);
    expect(screen.queryAllByTestId(/^note-template-choice-/)).toHaveLength(0);
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("the editor page: labels", () => {
  it("a label is tidied as she leaves it, so she never meets the save-time refusal", async () => {
    await openPage();
    const label = () => screen.getByTestId(`note-template-line-input-${PLAQUE}-label`) as HTMLInputElement;
    fireEvent.change(label(), { target: { value: " Plaque level: " } });
    // While she types, no refusal for spaces or the colon is shown.
    expect(screen.queryByTestId(`note-template-line-problems-${PLAQUE}`)).toBeNull();
    expect(saveButton().disabled).toBe(false);
    fireEvent.blur(label());
    expect(label().value).toBe("Plaque level");
    expect(sample()).toContain("Plaque level: Minimal");
    const { body } = await save();
    expect(body.lines[PLAQUE]).toEqual({ t: "control", id: "plaque", label: "Plaque level" });
  });

  it("two lines printing the same label show the problem on both and disable Save", async () => {
    await openPage();
    fireEvent.change(screen.getByTestId(`note-template-line-input-${CALCULUS}-label`), { target: { value: "PLAQUE" } });
    expect(screen.getByTestId(`note-template-line-problems-${PLAQUE}`).textContent).toMatch(/Two lines print the label "Plaque"/);
    expect(screen.getByTestId(`note-template-line-problems-${CALCULUS}`).textContent).toMatch(/Two lines print the label/);
    expect(saveButton().disabled).toBe(true);
  });
});

describe("the editor page: the catalogue (TE-3a review fixes)", () => {
  it("each Add button names what it adds", async () => {
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-8-control"));
    expect(screen.getByRole("button", { name: "Add OH fill-in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Bone Loss fill-in" })).toBeTruthy();
    cleanup();
    window.history.replaceState(null, "", "/hyg/note-templates?office=roland&type=laser");
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-1-free"));
    expect(screen.getByRole("button", { name: "Add Findings typed box" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Chief complaint typed box" })).toBeTruthy();
  });

  it("moving a line closes an open catalogue (its gap number would be stale)", async () => {
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-8-control"));
    expect(screen.getByTestId("note-template-catalogue")).toBeTruthy();
    fireEvent.click(screen.getByTestId("note-template-line-down-0"));
    expect(screen.queryByTestId("note-template-catalogue")).toBeNull();
    fireEvent.click(screen.getByTestId("note-template-add-3-free"));
    expect(screen.getByTestId("note-template-catalogue")).toBeTruthy();
    fireEvent.click(screen.getByTestId("note-template-line-up-2"));
    expect(screen.queryByTestId("note-template-catalogue")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. The visit form
// ─────────────────────────────────────────────────────────────────────────────

describe("the visit form offers the office's choices", () => {
  const slipWith = (grades: string[]): HygSlip => ({
    ...emptySlip(),
    visitType: VT,
    visitTypeSource: "manual",
    noteFields: { plaque: { grades, detail: "" } },
  });
  function form(slip: HygSlip, lines?: NoteLine[], onChange: (s: HygSlip) => void = () => {}) {
    return render(
      <VisitNoteFields
        slip={slip}
        doctorOptions={["Drew Example"]}
        suggestion={null}
        onChange={onChange}
        templates={lines ? { [VT]: officeTpl(VT, lines, 2) } : undefined}
      />,
    );
  }
  const chips = () =>
    Array.from(within(screen.getByTestId("hyg-note-row-plaque")).getAllByRole("button"))
      .filter((b) => b.hasAttribute("aria-pressed"))
      .map((b) => b.textContent);

  it("with CareIN's choices and a valid pick, the row is what it always was", () => {
    form(slipWith(["Minimal"]));
    expect(chips()).toEqual([...NOTE_CONTROLS.plaque.options]);
    expect(screen.queryByTestId("hyg-note-plaque-stale")).toBeNull();
    expect(screen.getByTestId("hyg-note-plaque-minimal").getAttribute("aria-pressed")).toBe("true");
  });

  it("with CareIN's choices and a pick outside them: named on the row; Clear it removes it", () => {
    const changes: HygSlip[] = [];
    form(slipWith(["Not a built-in grade"]), undefined, (s) => changes.push(s));
    expect(screen.getByTestId("hyg-note-plaque-stale").textContent).toContain("“Not a built-in grade” is not one of this row’s choices");
    fireEvent.click(screen.getByTestId("hyg-note-plaque-stale-clear"));
    expect(changes.at(-1)?.noteFields.plaque).toEqual({ grades: [], detail: "" });
  });

  it("the visit-type switch: a pick from Adult Prophy's own choices, carried to Perio Maint (CareIN's), is named on the row", () => {
    const slip: HygSlip = { ...slipWith(["Light"]), visitType: "perio_maint" };
    render(
      <VisitNoteFields
        slip={slip}
        doctorOptions={["Drew Example"]}
        suggestion={null}
        onChange={() => {}}
        templates={{ [VT]: officeTpl(VT, withPlaqueChoices(["Light", "Heavy"]), 2), perio_maint: shippedTpl("perio_maint") }}
      />,
    );
    expect(chips()).toEqual([...NOTE_CONTROLS.plaque.options]);
    expect(screen.getByTestId("hyg-note-plaque-stale").textContent).toContain("“Light” is not one of this row’s choices, so the note does not print it. Pick again.");
  });

  it("the doctor row never shows the notice (runtime choices)", () => {
    const slip: HygSlip = { ...slipWith([]), noteFields: { drs: { grades: ["Someone Not Listed"], detail: "" } } };
    form(slip);
    expect(screen.queryByTestId("hyg-note-drs-stale")).toBeNull();
  });

  it("with the office's own, the chips are exactly those; an earlier answer no longer a choice is named on the row", () => {
    const changes: HygSlip[] = [];
    form(slipWith(["Minimal"]), withPlaqueChoices(["Light", "Heavy"]), (s) => changes.push(s));
    expect(chips()).toEqual(["Light", "Heavy"]);
    const stale = screen.getByTestId("hyg-note-plaque-stale");
    expect(stale.textContent).toContain("The earlier answer “Minimal” is not one of this row’s choices");
    expect(stale.textContent).toMatch(/does not print it\. Pick again\./);
    // Picking a current choice replaces it.
    fireEvent.click(screen.getByTestId("hyg-note-plaque-light"));
    expect(changes.at(-1)?.noteFields.plaque).toEqual({ grades: ["Light"], detail: "" });
    // "Clear it" drops only the stale pick.
    fireEvent.click(screen.getByTestId("hyg-note-plaque-stale-clear"));
    expect(changes.at(-1)?.noteFields.plaque).toEqual({ grades: [], detail: "" });
    cleanup();
    // A current answer: no notice.
    form(slipWith(["Heavy"]), withPlaqueChoices(["Light", "Heavy"]));
    expect(screen.queryByTestId("hyg-note-plaque-stale")).toBeNull();
    expect(screen.getByTestId("hyg-note-plaque-heavy").getAttribute("aria-pressed")).toBe("true");
  });

  it("a multi-pick row stops at the slip's limit of 8 picks", () => {
    const options = Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`);
    const lines = recall().map((l) => l);
    lines.splice(PLAQUE, 0, { t: "control", id: "perioClass", options });
    const slip: HygSlip = { ...emptySlip(), visitType: VT, visitTypeSource: "manual", noteFields: { perioClass: { grades: options.slice(0, 8), detail: "" } } };
    form(slip, lines);
    expect(screen.getByTestId("hyg-note-perioClass-full").textContent).toMatch(/At most 8/);
    expect((screen.getByTestId("hyg-note-perioClass-class-9") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("hyg-note-perioClass-class-1") as HTMLButtonElement).disabled).toBe(false);
  });
});
