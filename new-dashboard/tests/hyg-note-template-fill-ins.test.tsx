/**
 * TE-3a — fill-ins and typed boxes in the note template editor: add, remove,
 * rename. Their CHOICES stay read-only (TE-3b).
 *
 *   1. The model: the catalogue offers only what the template does not already
 *      have, by the SAME counts templateProblems uses (controlsFor for fill-ins,
 *      freeFieldsFor for typed boxes), never the A: line's own STE/HTE/Doctor;
 *      a cleared fill-in label is REMOVED; the RTC box stays where it anchors
 *      the office lines (no P: line); a stored answer for a removed fill-in is
 *      ignored by the real renderer.
 *   2. The page: add at a chosen gap (the draft, the Filled sample and the
 *      save body), remove with a plain-words confirm, rename and clear, an
 *      empty typed-box label blocks Save on its line, smart blocks and choices
 *      stay locked, and a read-only viewer gets none of it.
 *
 * The server half (the visit stores the answer, the staged note prints it, and
 * the label wording rules are the server's) is
 * backend/routes/hyg/hygNoteTemplateFillIns.test.js.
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
  NoteControlIdSchema,
  NoteFreeFieldSchema,
  VISIT_TYPES,
  controlsFor,
  freeFieldsFor,
  renderVisitNote,
  type NoteLine,
  type VisitType,
} from "@shared/hyg/noteTemplates";
import { ASSESSMENT_CONTROLS, templateProblems, type EffectiveNoteTemplate, type NoteTemplateVersion } from "@shared/hyg/noteTemplateData";

(globalThis as Record<string, unknown>).React = React;

vi.mock("sonner", () => ({ toast: { error: () => {}, success: () => {} } }));

const VT: VisitType = "adult_prophy_recall";

const state = vi.hoisted(() => ({
  canEdit: true,
  map: {} as Record<string, unknown>,
  versions: [] as unknown[],
  noteLines: [] as unknown[],
  saveBodies: [] as unknown[],
  saveImpl: null as null | ((body: unknown) => unknown),
  restores: [] as number[],
  resets: 0,
  copies: [] as string[],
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
    fetchNoteLines: vi.fn(async () => state.noteLines),
    fetchNoteTemplateVersions: vi.fn(async () => state.versions),
    saveNoteTemplate: vi.fn(async (_office: string, _vt: string, body: unknown) => {
      state.saveBodies.push(body);
      if (state.saveImpl) return state.saveImpl(body);
      throw new Error("no save configured");
    }),
    restoreNoteTemplate: vi.fn(async (office: string, vt: VisitType, version: number) => {
      state.restores.push(version);
      return { success: true, office, version: 9, template: officeTpl(vt, NOTE_TEMPLATES[vt].lines.slice(), 9) };
    }),
    resetNoteTemplate: vi.fn(async (office: string, vt: VisitType) => {
      state.resets += 1;
      return { success: true, office, version: 9, template: shippedTpl(vt) };
    }),
    copyNoteTemplate: vi.fn(async (office: string, vt: VisitType, target: string) => {
      state.copies.push(target);
      return { success: true, office, targetOffice: target, version: 4, template: officeTpl(vt, NOTE_TEMPLATES[vt].lines.slice(), 4) };
    }),
  };
});


import {
  addableControls,
  addableFreeFields,
  describeLine,
  draftProblems,
  fromDraft,
  insertCatalogueLine,
  removeLine,
  setWording,
  toDraft,
} from "@/features/hyg/noteTemplates/editorModel";
import { sampleNote } from "@/features/hyg/sampleNote";
import HygNoteTemplates from "@/pages/hyg/HygNoteTemplates";

function shippedTpl(vt: VisitType): EffectiveNoteTemplate {
  return { ok: true, visitType: vt, source: "shipped", version: null, isDraft: false, lines: NOTE_TEMPLATES[vt].lines.slice() };
}
function officeTpl(vt: VisitType, lines: NoteLine[], version: number): EffectiveNoteTemplate {
  return { ok: true, visitType: vt, source: "office", version, isDraft: false, lines };
}
function shippedMap(): Record<string, EffectiveNoteTemplate> {
  return Object.fromEntries(VISIT_TYPES.map((vt) => [vt, shippedTpl(vt)]));
}
function version(over: Partial<NoteTemplateVersion> & { version: number }): NoteTemplateVersion {
  return {
    action: "save",
    restoredFromVersion: null,
    copiedFromOffice: null,
    createdAt: "2026-12-03T15:00:00.000Z",
    createdBy: "avery.example@carein.ai",
    ...over,
  };
}

beforeEach(() => {
  state.canEdit = true;
  state.map = shippedMap();
  state.versions = [];
  state.noteLines = HYG_NOTE_LINE_TRIGGERS.map((trigger) => ({ trigger, text: "", enabled: false, saved: false, updatedAt: null, updatedBy: null }));
  state.saveBodies = [];
  state.saveImpl = null;
  state.restores = [];
  state.resets = 0;
  state.copies = [];
  state.offices = [
    { officeId: "roland", officeName: "Roland" },
    { officeId: "valley", officeName: "Riley" },
  ];
  window.history.replaceState(null, "", `/hyg/note-templates?office=roland&type=${VT}`);
});
afterEach(() => cleanup());
const recall = (): NoteLine[] => NOTE_TEMPLATES[VT].lines.slice();
const indexOf = (lines: readonly NoteLine[], pred: (l: NoteLine) => boolean) => lines.findIndex(pred);
const MALLAMPATI = indexOf(recall(), (l) => l.t === "control" && l.id === "mallampati");
const PLAQUE = indexOf(recall(), (l) => l.t === "control" && l.id === "plaque");
const RTC = indexOf(recall(), (l) => l.t === "free" && l.field === "rtc");

// ─────────────────────────────────────────────────────────────────────────────
// 1. The model
// ─────────────────────────────────────────────────────────────────────────────

describe("the catalogue (model)", () => {
  it("never offers the A: line's own fill-ins or one the template already asks for, for EVERY visit type", () => {
    for (const vt of VISIT_TYPES) {
      const lines = NOTE_TEMPLATES[vt].lines;
      const offered = addableControls(vt, lines).map((c) => c.id);
      const have = new Set(controlsFor(vt, lines));
      for (const id of offered) {
        expect(ASSESSMENT_CONTROLS.has(id)).toBe(false);
        expect(have.has(id)).toBe(false);
      }
      // Everything else IS offered.
      const expected = NoteControlIdSchema.options.filter((id) => !ASSESSMENT_CONTROLS.has(id) && !have.has(id));
      expect(offered).toEqual(expected);
    }
  });

  it("agrees with the SERVER's rule: adding an offered fill-in is accepted, adding a present one is CONTROL_DUPLICATED", () => {
    for (const vt of VISIT_TYPES) {
      const lines = NOTE_TEMPLATES[vt].lines;
      for (const c of addableControls(vt, lines)) {
        expect(templateProblems(vt, [...lines, { t: "control", id: c.id }])).toEqual([]);
      }
      const present = lines.find((l): l is Extract<NoteLine, { t: "control" }> => l.t === "control");
      if (present) {
        expect(templateProblems(vt, [...lines, { t: "control", id: present.id }]).map((p) => p.code)).toContain("CONTROL_DUPLICATED");
      }
    }
  });

  it("each catalogue entry carries its built-in label and choices, read-only; typed ones say so", () => {
    const fmd = addableControls("fmd", NOTE_TEMPLATES.fmd.lines);
    const boneLoss = fmd.find((c) => c.id === "boneLoss");
    expect(boneLoss).toEqual({ id: "boneLoss", label: "Bone Loss", options: NOTE_CONTROLS.boneLoss.options, multi: false, typed: false });
    const recallOffered = addableControls(VT, recall());
    expect(recallOffered.find((c) => c.id === "anesthetic")).toMatchObject({ typed: true, options: [] });
    expect(recallOffered.map((c) => c.id)).toContain("oh");
    expect(recallOffered.map((c) => c.id)).not.toContain("plaque");
  });

  it("offers only typed boxes the note does not already PRINT, by the server's rule, for EVERY visit type", () => {
    for (const vt of VISIT_TYPES) {
      const lines = NOTE_TEMPLATES[vt].lines;
      const offered = addableFreeFields(vt, lines);
      const printed = freeFieldsFor(vt, lines);
      expect(offered).toEqual(NoteFreeFieldSchema.options.filter((f) => !printed.includes(f)));
      for (const f of offered) {
        const added = insertCatalogueLine(toDraft(lines), 0, { kind: "free", field: f });
        expect(templateProblems(vt, fromDraft(added))).toEqual([]);
      }
      for (const f of printed) {
        const codes = templateProblems(vt, [...lines, { t: "free", field: f, label: "X" }]).map((p) => p.code);
        expect(codes).toContain("FREE_FIELD_DUPLICATED");
      }
    }
    // Spelled out: the recall note prints all three (S: = chief complaint, A: = findings, RTC).
    expect(addableFreeFields(VT, recall())).toEqual([]);
    // Laser has no S: and no A:, so the chief complaint and findings can be added.
    expect(addableFreeFields("laser", NOTE_TEMPLATES.laser.lines)).toEqual(["chiefComplaint", "findings"]);
    // Perio Maint's A: line has no findings slot, but its own Findings box prints them.
    expect(addableFreeFields("perio_maint", NOTE_TEMPLATES.perio_maint.lines)).toEqual([]);
  });

  it("inserts the pick at the chosen position: a fill-in with no label of its own, a typed box with its default label", () => {
    const d = insertCatalogueLine(toDraft(recall()), 8, { kind: "control", id: "oh" });
    expect(d[8].line).toEqual({ t: "control", id: "oh" });
    const f = insertCatalogueLine(toDraft(NOTE_TEMPLATES.laser.lines), 1, { kind: "free", field: "findings" });
    expect(f[1].line).toEqual({ t: "free", field: "findings", label: "Findings" });
  });
});

describe("remove and rename (model)", () => {
  it("removes a fill-in and a typed box; never a smart block", () => {
    const d = toDraft(recall());
    expect(fromDraft(removeLine(d, MALLAMPATI)).some((l) => l.t === "control" && l.id === "mallampati")).toBe(false);
    expect(fromDraft(removeLine(d, RTC)).some((l) => l.t === "free")).toBe(false);
    for (let i = 0; i < d.length; i++) {
      if (describeLine(d[i].line).kind === "smart") expect(removeLine(d, i)).toHaveLength(d.length);
    }
  });

  it("the RTC box stays where it places the office lines (no P: line), with a plain reason; elsewhere it can go", () => {
    for (const vt of ["laser", "fmd", "d4346"] as const) {
      const lines = NOTE_TEMPLATES[vt].lines;
      const i = lines.findIndex((l) => l.t === "free" && l.field === "rtc");
      const desc = describeLine(lines[i], lines);
      expect(desc.removable).toBe(false);
      expect(desc.lockReason).toMatch(/no P: line/);
      expect(removeLine(toDraft(lines), i)).toHaveLength(lines.length);
    }
    for (const vt of VISIT_TYPES.filter((v) => NOTE_TEMPLATES[v].lines.some((l) => l.t === "plan"))) {
      const lines = NOTE_TEMPLATES[vt].lines;
      const i = lines.findIndex((l) => l.t === "free" && l.field === "rtc");
      expect(describeLine(lines[i], lines).removable).toBe(true);
    }
  });

  it("renaming a fill-in sets its label; clearing it (or spaces) REMOVES the property", () => {
    const c: NoteLine = { t: "control", id: "plaque", label: "Plaque level" };
    const cleared = setWording(c, "label", "");
    expect(cleared).toEqual({ t: "control", id: "plaque" });
    expect("label" in cleared).toBe(false);
    expect("label" in setWording(c, "label", "   ")).toBe(false);
    expect(JSON.stringify(setWording({ t: "control", id: "plaque" }, "label", "Plaque level"))).toBe(
      JSON.stringify({ t: "control", id: "plaque", label: "Plaque level" }),
    );
  });

  it("an empty typed-box label is a problem ON its line, and the save is blocked", () => {
    const lines = recall().map((l, i) => (i === RTC ? setWording(l, "label", "") : l));
    const p = draftProblems(VT, lines);
    expect(p.ok).toBe(false);
    expect(p.byLine.get(RTC)?.[0]).toMatch(/typed box needs a label/i);
    expect(p.general).toEqual([]);
  });

  it("a label that breaks the wording rules is a problem on its line (the same schema the server parses)", () => {
    const lines = recall().map((l, i) => (i === PLAQUE ? setWording(l, "label", "Plaque — level") : l));
    expect(draftProblems(VT, lines).byLine.get(PLAQUE)?.[0]).toMatch(/plain keyboard characters/);
  });

  it("a stored answer for a removed fill-in is ignored by the real renderer, never an error", () => {
    const lines = recall().filter((_, i) => i !== MALLAMPATI && i !== RTC);
    const out = renderVisitNote({
      visitType: VT,
      fields: { mallampati: { grades: ["Class 2"], detail: "" }, plaque: { grades: ["Minimal"], detail: "" } },
      chiefComplaint: "",
      findings: "",
      rtc: "6 mo synthetic",
      doneToday: [],
      xrayTypes: [],
      productsDispensed: [],
      recallMonths: null,
      perioChartUpdated: null,
      template: lines,
    }).join("\n");
    expect(out).not.toMatch(/Mallampati|Class 2|RTC:|6 mo synthetic/);
    expect(out).toContain("Plaque: Minimal");
  });

  it("the RTC lock is why: without the box, the office lines move to the very end of a laser note", () => {
    const lines = NOTE_TEMPLATES.laser.lines;
    const noRtc = lines.filter((l) => !(l.t === "free" && l.field === "rtc"));
    const office = [{ trigger: "laser" as const, text: "Synthetic office line.", placement: "under_assessment" as const }];
    const base = { visitType: "laser" as VisitType, fields: {}, chiefComplaint: "", findings: "", rtc: "", doneToday: ["laser-ur"], xrayTypes: [], productsDispensed: [], recallMonths: null, perioChartUpdated: null, officeNoteLines: office };
    const withBox = renderVisitNote({ ...base, template: lines });
    const without = renderVisitNote({ ...base, template: noRtc });
    // With the box: at the end of the body, above the blank and the RTC line.
    expect(withBox.slice(-3)).toEqual(["    Synthetic office line.", "", "RTC: "]);
    // Without it: after the blank, the very last line.
    expect(without.slice(-2)).toEqual(["", "    Synthetic office line."]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. The page
// ─────────────────────────────────────────────────────────────────────────────

async function openPage() {
  render(<HygNoteTemplates />);
  return screen.findByTestId("note-template-lines");
}
const sample = () => screen.getByTestId("note-template-sample").textContent ?? "";
const echoSave = () => {
  state.saveImpl = (b) => ({ success: true, office: "roland", version: 1, template: officeTpl(VT, (b as { lines: NoteLine[] }).lines, 1) });
};
async function save() {
  fireEvent.click(screen.getByTestId("note-template-save"));
  fireEvent.click(within(await screen.findByTestId("note-template-confirm")).getByTestId("note-template-confirm-ok"));
  await screen.findByTestId("note-template-saved");
  return state.saveBodies.at(-1) as { lines: NoteLine[]; baseVersion: number | null };
}

describe("the editor page: fill-ins and typed boxes", () => {
  it("adds a fill-in from the catalogue at the chosen gap: the draft, the Filled sample and the save body", async () => {
    echoSave();
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-8-control"));
    const cat = screen.getByTestId("note-template-catalogue");
    // Never the A: line's own, never one already present.
    for (const id of ["ste", "hte", "drs", "plaque", "calculus", "mallampati", "perioStatus"]) {
      expect(within(cat).queryByTestId(`note-template-catalogue-control-${id}`)).toBeNull();
    }
    // Its built-in label and its choices, read-only (no input inside the catalogue).
    const oh = within(cat).getByTestId("note-template-catalogue-control-oh");
    expect(oh.textContent).toContain("OH");
    expect(within(cat).getByTestId("note-template-catalogue-choices-oh").textContent).toContain("Good, Fair, Poor");
    expect(within(cat).getByTestId("note-template-catalogue-choices-anesthetic").textContent).toMatch(/No choices/);
    expect(within(cat).queryByRole("textbox")).toBeNull();

    fireEvent.click(within(cat).getByTestId("note-template-catalogue-add-oh"));
    expect(screen.queryByTestId("note-template-catalogue")).toBeNull();
    expect(screen.getByTestId("note-template-line-title-8").textContent).toBe("Fill-in: OH");
    expect(screen.getByTestId("note-template-line-choices-8").textContent).toContain("Good, Fair, Poor");
    const lines = sample().split("\n");
    expect(lines).toContain("OH: ");
    expect(lines.indexOf("OH: ")).toBe(lines.findIndex((l) => l.startsWith("Perio: ")) - 1);

    const body = await save();
    const expected = recall();
    expected.splice(8, 0, { t: "control", id: "oh" });
    expect(body.lines).toEqual(expected);
    expect(body.baseVersion).toBeNull();
  });

  it("adds a typed box the note does not print yet; the catalogue offers nothing the note already prints", async () => {
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-0-free"));
    expect(screen.getByTestId("note-template-catalogue-empty").textContent).toMatch(/already prints every typed box/);
    fireEvent.click(screen.getByTestId("note-template-catalogue-cancel"));
    expect(screen.queryByTestId("note-template-catalogue")).toBeNull();
    cleanup();

    window.history.replaceState(null, "", "/hyg/note-templates?office=roland&type=laser");
    state.saveImpl = (b) => ({ success: true, office: "roland", version: 1, template: officeTpl("laser", (b as { lines: NoteLine[] }).lines, 1) });
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-1-free"));
    const cat = screen.getByTestId("note-template-catalogue");
    expect(within(cat).queryByTestId("note-template-catalogue-free-rtc")).toBeNull();
    fireEvent.click(within(cat).getByTestId("note-template-catalogue-add-findings"));
    expect(screen.getByTestId("note-template-line-title-1").textContent).toBe("Typed box: Findings");
    expect(sample().split("\n")[1]).toBe("Findings: ");
    const body = await save();
    expect(body.lines[1]).toEqual({ t: "free", field: "findings", label: "Findings" });
    expect(body.lines).toHaveLength(NOTE_TEMPLATES.laser.lines.length + 1);
  });

  it("removes a fill-in after a plain-words confirm: gone from the draft, the sample and the save body", async () => {
    echoSave();
    await openPage();
    expect(sample()).toContain("Mallampati: ");
    fireEvent.click(screen.getByTestId(`note-template-line-remove-${MALLAMPATI}`));
    const dialog = await screen.findByTestId("note-template-confirm");
    expect(dialog.textContent).toContain("hygienists will no longer be asked for Mallampati on Adult Prophy Recall visits at Roland");
    expect(dialog.textContent).toContain("it will no longer print on the note");
    // Cancel keeps it.
    fireEvent.click(within(dialog).getByTestId("note-template-confirm-cancel"));
    expect(sample()).toContain("Mallampati: ");
    fireEvent.click(screen.getByTestId(`note-template-line-remove-${MALLAMPATI}`));
    fireEvent.click(within(await screen.findByTestId("note-template-confirm")).getByTestId("note-template-confirm-ok"));
    await screen.findByTestId("note-template-save");
    expect(sample()).not.toContain("Mallampati");
    const body = await save();
    expect(body.lines).toEqual(recall().filter((_, i) => i !== MALLAMPATI));
  });

  it("removes a typed box after a confirm that says the visit's box stays", async () => {
    echoSave();
    await openPage();
    fireEvent.click(screen.getByTestId(`note-template-line-remove-${RTC}`));
    const dialog = await screen.findByTestId("note-template-confirm");
    expect(dialog.textContent).toContain("will no longer print RTC");
    expect(dialog.textContent).toMatch(/box itself stays on the visit/);
    fireEvent.click(within(dialog).getByTestId("note-template-confirm-ok"));
    await screen.findByTestId("note-template-save");
    expect(sample()).not.toContain("RTC:");
    const body = await save();
    expect(body.lines.some((l) => l.t === "free")).toBe(false);
  });

  it("the RTC box of a note with no P: line offers no Remove, and says why", async () => {
    window.history.replaceState(null, "", "/hyg/note-templates?office=roland&type=laser");
    await openPage();
    const i = NOTE_TEMPLATES.laser.lines.findIndex((l) => l.t === "free");
    expect(screen.queryByTestId(`note-template-line-remove-${i}`)).toBeNull();
    expect(screen.getByTestId(`note-template-line-lock-${i}`).textContent).toMatch(/no P: line/);
    expect(screen.getByTestId(`note-template-line-input-${i}-label`)).toBeTruthy();
  });

  it("renames a fill-in (sample + save); clearing it restores the built-in label and saves NO label property", async () => {
    echoSave();
    await openPage();
    const input = screen.getByTestId(`note-template-line-input-${PLAQUE}-label`) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(input.placeholder).toBe("Plaque");
    fireEvent.change(input, { target: { value: "Plaque level" } });
    expect(sample()).toContain("Plaque level: Minimal");
    expect(screen.getByTestId(`note-template-line-title-${PLAQUE}`).textContent).toBe("Fill-in: Plaque level");
    let body = await save();
    expect(body.lines[PLAQUE]).toEqual({ t: "control", id: "plaque", label: "Plaque level" });

    // Cleared: the built-in label prints, and the saved line carries no label.
    fireEvent.change(screen.getByTestId(`note-template-line-input-${PLAQUE}-label`), { target: { value: "" } });
    expect(sample()).toContain("Plaque: Minimal");
    body = await save();
    expect(body.lines[PLAQUE]).toEqual({ t: "control", id: "plaque" });
    expect("label" in body.lines[PLAQUE]).toBe(false);
  });

  it("an empty typed-box label shows its problem on the line and disables Save", async () => {
    await openPage();
    fireEvent.change(screen.getByTestId(`note-template-line-input-${RTC}-label`), { target: { value: "" } });
    expect(screen.getByTestId(`note-template-line-problems-${RTC}`).textContent).toMatch(/typed box needs a label/i);
    expect((screen.getByTestId("note-template-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId(`note-template-line-input-${RTC}-label`), { target: { value: "Return" } });
    expect((screen.getByTestId("note-template-save") as HTMLButtonElement).disabled).toBe(false);
    expect(sample()).toContain("Return: ");
  });

  it("smart blocks still cannot be removed or have their logic changed; a fill-in's choices are shown as text", async () => {
    await openPage();
    recall().forEach((l, i) => {
      if (describeLine(l).kind === "smart") expect(screen.queryByTestId(`note-template-line-remove-${i}`)).toBeNull();
    });
    // TE-3b: a fill-in row's inputs are its label plus one per choice (Plaque has four).
    const row = screen.getByTestId(`note-template-line-${PLAQUE}`);
    expect(within(row).getAllByRole("textbox")).toHaveLength(1 + NOTE_CONTROLS.plaque.options.length);
    expect(within(row).getByTestId(`note-template-line-choices-${PLAQUE}`).textContent).toContain("Minimal, Moderate, Heavy, none");
  });

  it("read-only viewers see the labels and choices but no add, remove or rename control", async () => {
    state.canEdit = false;
    await openPage();
    expect(screen.queryByTestId("note-template-add-0")).toBeNull();
    expect(screen.queryByTestId("note-template-add-0-control")).toBeNull();
    expect(screen.queryByTestId("note-template-add-0-free")).toBeNull();
    expect(screen.queryAllByTestId(/^note-template-line-remove-/)).toHaveLength(0);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByTestId(`note-template-line-text-${PLAQUE}-label`).textContent).toBe("Plaque");
    expect(screen.getByTestId(`note-template-line-text-${RTC}-label`).textContent).toBe("RTC");
    expect(screen.getByTestId(`note-template-line-choices-${PLAQUE}`)).toBeTruthy();
  });

  it("the sample file's filled inputs still match the editor's (unchanged by this slice)", () => {
    const lines = HYG_NOTE_LINE_TRIGGERS.map((trigger) => ({ trigger, text: "", enabled: false, saved: false, updatedAt: null, updatedBy: null }));
    expect(sampleNote("filled", VT, lines)).toContain("Plaque: Minimal");
  });
});
