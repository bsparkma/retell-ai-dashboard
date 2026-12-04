/**
 * TE-2 — the hygiene note template editor, and its entry points.
 *
 *   1. The model: every NoteLine variant is described in plain words; only the
 *      plain-wording fields are editable and an edit keeps every logic field;
 *      only text and blank lines can be added or removed; problems land on the
 *      line that causes them.
 *   2. The sample: the wording page's "filled" inputs exactly, and a "blank"
 *      one; both through the real renderVisitNote with the draft as template.
 *   3. The page: lines in order with locks; Move up/down; a problem disables
 *      Save; the save confirm says what changes; the save sends `baseVersion`
 *      and the page then shows the SERVER's read-back; a 409 is shown verbatim
 *      with a reload; read-only without canEdit; an unusable stored template
 *      offers Restore and Reset; copy only with another office and an own
 *      saved template; the unsaved-changes guard on switching visit type.
 *   4. Entry points: the hub card, the route permission, the visit page's
 *      "Edit this template" (new tab, only with canEdit) and its "could not be
 *      loaded" warning; the Users page checkbox visible without opening.
 *
 * NO NETWORK: the hyg API functions and the office context are mocked. No PHI:
 * synthetic staff only ("Avery Example").
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { emptySlip, type HygSlip } from "@shared/hyg/contract";
import { HYG_NOTE_LINE_TRIGGERS, onNoteLines, sampleDoneTodayFor, type HygNoteLineState } from "@shared/hyg/noteLines";
import {
  NOTE_TEMPLATES,
  PROPHY_PROCEDURE,
  VISIT_TYPES,
  renderVisitNote,
  type NoteLine,
  type VisitType,
} from "@shared/hyg/noteTemplates";
import { templateProblems, type EffectiveNoteTemplate, type NoteTemplateVersion } from "@shared/hyg/noteTemplateData";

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
  describeLine,
  draftProblems,
  insertLine,
  moveLine,
  removeLine,
  setWording,
  toDraft,
  wordingFields,
} from "@/features/hyg/noteTemplates/editorModel";
import { sampleNote } from "@/features/hyg/sampleNote";
import { noteTemplatesHref } from "@/features/hyg/noteTemplates/paths";
import { HygApiError } from "@/features/hyg/api";
import HygNoteTemplates from "@/pages/hyg/HygNoteTemplates";
import { visibleHubCards } from "@/pages/admin/settingsHub";
import { canVisit, requiredActionFor } from "@/lib/permissions";
import { VisitNoteFields } from "@/features/hyg/visit/VisitNoteFields";
import { TenantUserEditor, type UserDoor } from "@/components/users/TenantUserEditor";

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

// ─────────────────────────────────────────────────────────────────────────────
// 1. The model
// ─────────────────────────────────────────────────────────────────────────────

describe("the editor model", () => {
  it("describes every NoteLine variant in plain words, with a lock on the smart blocks", () => {
    expect(describeLine({ t: "text", text: "x" })).toMatchObject({ title: "Fixed text", locked: false, removable: true });
    expect(describeLine({ t: "blank" })).toMatchObject({ title: "Blank line", locked: false, removable: true });
    expect(describeLine({ t: "control", id: "plaque" })).toMatchObject({ title: "Fill-in: Plaque", locked: false, removable: true });
    expect(describeLine({ t: "control", id: "boneLoss", label: "SRP needed due to bone loss" }).title).toBe("Fill-in: SRP needed due to bone loss");
    expect(describeLine({ t: "free", field: "rtc", label: "RTC" })).toMatchObject({ title: "Typed box: RTC", locked: false, removable: true });
    const smart: Array<[NoteLine, string]> = [
      [{ t: "assessment", exam: "periodic", fluoride: true, findings: true }, "The A: line"],
      [{ t: "subjective", text: "x", ccLabel: "CC" }, "The S: line"],
      [{ t: "objective", same: true }, "The O: line"],
      [{ t: "plan" }, "The P: line"],
      [{ t: "doneAreas", prefix: "laser-", label: "Quadrants" }, "The areas line"],
      [{ t: "srpSites" }, "The anesthetic sites line"],
      [{ t: "srpScaled" }, "The scaled quadrants line"],
      [{ t: "perioChart" }, "The perio chart line"],
    ];
    for (const [line, title] of smart) {
      const d = describeLine(line);
      expect(d.title).toBe(title);
      expect(d.locked).toBe(true);
      expect(d.removable).toBe(false);
      expect(d.lockReason).toMatch(/fills itself in/i);
    }
  });

  it("offers only the plain-wording fields, and an edit keeps every logic field", () => {
    expect(wordingFields({ t: "control", id: "plaque", label: "Plaque" })).toEqual([{ key: "label", label: "Label the note prints", value: "Plaque", emptyPrints: "Plaque" }]);
    expect(wordingFields({ t: "free", field: "rtc", label: "RTC" })).toEqual([{ key: "label", label: "Label the note prints", value: "RTC" }]);
    expect(wordingFields({ t: "objective", same: true })).toEqual([]);
    expect(wordingFields({ t: "assessment", exam: null, fluoride: false, findings: false, procedure: null })).toEqual([]);
    // Absent procedure shows the sentence it prints.
    expect(wordingFields({ t: "assessment", exam: "periodic", fluoride: true, findings: true })[0]?.value).toBe(PROPHY_PROCEDURE);
    const a: NoteLine = { t: "assessment", exam: "comp", fluoride: true, findings: true, lead: false };
    expect(setWording(a, "procedure", "Polished and flossed")).toEqual({ ...a, procedure: "Polished and flossed" });
    const s: NoteLine = { t: "subjective", text: "Patient presents.", ccLabel: "CC" };
    expect(setWording(s, "ccLabel", "Chief complaint")).toEqual({ t: "subjective", text: "Patient presents.", ccLabel: "Chief complaint" });
    const d: NoteLine = { t: "doneAreas", prefix: "laser-", label: "Quadrants" };
    expect(setWording(d, "label", "Areas")).toEqual({ t: "doneAreas", prefix: "laser-", label: "Areas" });
    // TE-3a: a fill-in's label is its wording; a key the line has no slot for still changes nothing.
    const c: NoteLine = { t: "control", id: "plaque", label: "Plaque" };
    expect(setWording(c, "label", "Renamed")).toEqual({ t: "control", id: "plaque", label: "Renamed" });
    expect(setWording(c, "text", "Renamed")).toBe(c);
    expect(setWording({ t: "assessment", exam: null, fluoride: false, findings: false, procedure: null }, "procedure", "x")).toEqual({
      t: "assessment", exam: null, fluoride: false, findings: false, procedure: null,
    });
  });

  it("re-typing every wording field of every shipped template unchanged leaves it byte-identical", () => {
    for (const vt of VISIT_TYPES) {
      const lines = NOTE_TEMPLATES[vt].lines.map((l) =>
        wordingFields(l).reduce<NoteLine>((acc, f) => (f.key === "procedure" && l.t === "assessment" && l.procedure === undefined ? acc : setWording(acc, f.key, f.value)), l),
      );
      expect(JSON.stringify(lines)).toBe(JSON.stringify(NOTE_TEMPLATES[vt].lines));
    }
  });

  it("adds and removes text and blank lines, removes fill-ins, never smart blocks; moves any line", () => {
    const draft = toDraft(NOTE_TEMPLATES[VT].lines);
    const withText = insertLine(draft, 1, "text");
    expect(withText[1].line).toEqual({ t: "text", text: "" });
    expect(insertLine(draft, 999, "blank").at(-1)?.line).toEqual({ t: "blank" });
    const a = draft.findIndex((d) => d.line.t === "assessment");
    expect(removeLine(draft, a)).toHaveLength(draft.length);
    const ctl = draft.findIndex((d) => d.line.t === "control");
    expect(removeLine(draft, ctl)).toHaveLength(draft.length - 1);
    const blank = draft.findIndex((d) => d.line.t === "blank");
    expect(removeLine(draft, blank)).toHaveLength(draft.length - 1);
    expect(moveLine([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveLine([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    expect(moveLine([1, 2, 3], 0, 5)).toEqual([1, 2, 3]);
  });

  it("puts each problem beside the line that causes it", () => {
    const lines: NoteLine[] = [...NOTE_TEMPLATES[VT].lines];
    expect(draftProblems(VT, lines).ok).toBe(true);
    const blankText = [...lines.slice(0, 2), { t: "text", text: "  " } as NoteLine, ...lines.slice(2)];
    const p1 = draftProblems(VT, blankText);
    expect(p1.ok).toBe(false);
    expect(p1.byLine.get(2)?.[0]).toMatch(/cannot be blank/i);
    const curly = [{ t: "text", text: "Patient’s home care" } as NoteLine, ...lines];
    expect(draftProblems(VT, curly).byLine.get(0)?.[0]).toMatch(/plain keyboard characters/);
    // A logic change (not reachable from the screen, but the rule is shared) lands on the A: line.
    const a = lines.findIndex((l) => l.t === "assessment");
    const changed = lines.map((l, i) => (i === a && l.t === "assessment" ? { ...l, fluoride: !l.fluoride } : l));
    expect(templateProblems(VT, changed)[0]?.code).toBe("SMART_BLOCK_LOGIC_CHANGED");
    expect(draftProblems(VT, changed).byLine.get(a)?.[0]).toMatch(/Only the wording of the A: line/);
    // A missing smart block is no one line's fault: general.
    const noPlan = lines.filter((l) => l.t !== "plan");
    expect(draftProblems(VT, noPlan).general[0]).toMatch(/Keep the P: line/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. The sample
// ─────────────────────────────────────────────────────────────────────────────

describe("the sample", () => {
  const lines: HygNoteLineState[] = HYG_NOTE_LINE_TRIGGERS.map((trigger) => ({
    trigger, text: trigger === "fluoride" ? "5% sodium fluoride varnish applied." : "", enabled: trigger === "fluoride", saved: true, updatedAt: null, updatedBy: null,
  }));

  it("'filled' is the wording page's sample inputs exactly, through the real renderer", () => {
    // The wording page's inputs before TE-2 moved them, written out.
    const expected = renderVisitNote({
      visitType: VT,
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
      doneToday: ["prophy", "fluoride"],
      xrayTypes: [],
      productsDispensed: [],
      recallMonths: 6,
      perioChartUpdated: null,
      srpQuads: [],
      officeNoteLines: lines.filter((l) => l.enabled),
    }).join("\n");
    expect(sampleNote("filled", VT, lines)).toBe(expected);
    expect(sampleNote("filled", VT, lines)).toContain("5% sodium fluoride varnish applied.");
  });

  it("'filled' matches the wording page's old sample function for EVERY visit type, with and without a template", () => {
    // The wording page's sampleNote() exactly as it stood before TE-2 (69d385f), inlined.
    function oldWordingPageSample(ls: readonly HygNoteLineState[], visitType: VisitType, template?: readonly NoteLine[]): string {
      const on = onNoteLines(ls);
      const extra = visitType === "laser" ? ["laser-ur"] : [];
      const doneToday = ["prophy", ...extra, ...sampleDoneTodayFor(on).filter((id) => id !== "prophy" && !extra.includes(id))];
      return renderVisitNote({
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
        ...(template ? { template } : {}),
      }).join("\n");
    }
    for (const vt of VISIT_TYPES) {
      expect(sampleNote("filled", vt, lines)).toBe(oldWordingPageSample(lines, vt));
      const tpl: NoteLine[] = [{ t: "text", text: "Synthetic first line." }, ...NOTE_TEMPLATES[vt].lines];
      expect(sampleNote("filled", vt, lines, tpl)).toBe(oldWordingPageSample(lines, vt, tpl));
    }
  });

  it("'blank' answers nothing and ticks nothing: labels with blanks, no office line", () => {
    const text = sampleNote("blank", VT, lines);
    expect(text).toContain("STE: ");
    expect(text).toContain("P:  Return for Recall");
    expect(text).not.toContain("in 6 months");
    expect(text).not.toContain("sodium fluoride");
  });

  it("renders the draft lines it is given as the template", () => {
    const draft: NoteLine[] = [{ t: "text", text: "Synthetic first line." }, ...NOTE_TEMPLATES[VT].lines];
    expect(sampleNote("blank", VT, [], draft).split("\n")[0]).toBe("Synthetic first line.");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. The page
// ─────────────────────────────────────────────────────────────────────────────

async function openPage() {
  render(<HygNoteTemplates />);
  return screen.findByTestId("note-template-lines");
}

async function confirmDialog() {
  const dialog = await screen.findByTestId("note-template-confirm");
  return dialog;
}

describe("the editor page", () => {
  it("lists the lines in order, in plain words, with a lock on what cannot be added or removed", async () => {
    await openPage();
    const shipped = NOTE_TEMPLATES[VT].lines;
    shipped.forEach((l, i) => expect(screen.getByTestId(`note-template-line-title-${i}`).textContent).toBe(describeLine(l).title));
    const a = shipped.findIndex((l) => l.t === "assessment");
    expect(screen.getByTestId(`note-template-line-lock-${a}`).textContent).toMatch(/fills itself in/i);
    expect(screen.queryByTestId(`note-template-line-remove-${a}`)).toBeNull();
    expect(screen.getByTestId("note-template-source").textContent).toMatch(/CareIN's template/);
    expect(screen.getByTestId("note-template-no-changes")).toBeTruthy();
    expect(screen.queryByTestId("note-template-save")).toBeNull();
  });

  it("Move down reorders the line and the sample follows; Discard puts it back", async () => {
    await openPage();
    const first = screen.getByTestId("note-template-line-title-0").textContent;
    const before = screen.getByTestId("note-template-sample").textContent ?? "";
    fireEvent.click(screen.getByTestId("note-template-line-down-0"));
    expect(screen.getByTestId("note-template-line-title-1").textContent).toBe(first);
    const after = screen.getByTestId("note-template-sample").textContent ?? "";
    expect(after).not.toBe(before);
    expect(after.split("\n")[1]).toBe(before.split("\n")[0]);
    fireEvent.click(screen.getByTestId("note-template-discard"));
    expect(screen.getByTestId("note-template-sample").textContent).toBe(before);
  });

  it("Blank / Filled switch the sample", async () => {
    await openPage();
    expect(screen.getByTestId("note-template-sample").textContent).toContain("in 6 months");
    fireEvent.click(screen.getByTestId("note-template-sample-blank"));
    expect(screen.getByTestId("note-template-sample").textContent).not.toContain("in 6 months");
  });

  it("a problem shows beside its line and disables Save; fixing it enables Save", async () => {
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-1-text"));
    expect(screen.getByTestId("note-template-line-title-1").textContent).toBe("Fixed text");
    expect(screen.getByTestId("note-template-line-problems-1").textContent).toMatch(/cannot be blank/i);
    expect((screen.getByTestId("note-template-save") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("note-template-save-blocked")).toBeTruthy();
    fireEvent.change(screen.getByTestId("note-template-line-input-1-text"), { target: { value: "Reviewed home care." } });
    expect(screen.queryByTestId("note-template-line-problems-1")).toBeNull();
    expect((screen.getByTestId("note-template-save") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId("note-template-sample").textContent?.split("\n")[1]).toBe("Reviewed home care.");
  });

  it("Save confirms in plain words, sends baseVersion, and then shows the SERVER's read-back", async () => {
    // The server answers with wording that differs from the draft, so the page
    // can only show it by showing the read-back.
    const serverLines: NoteLine[] = [{ t: "text", text: "Synthetic server read-back." }, ...NOTE_TEMPLATES[VT].lines];
    state.saveImpl = () => ({ success: true, office: "roland", version: 1, template: officeTpl(VT, serverLines, 1) });
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-0-text"));
    fireEvent.change(screen.getByTestId("note-template-line-input-0-text"), { target: { value: "Local draft wording." } });
    fireEvent.click(screen.getByTestId("note-template-save"));
    const dialog = await confirmDialog();
    expect(dialog.textContent).toContain("every Adult Prophy Recall visit at Roland from now on");
    expect(dialog.textContent).toMatch(/already staged will say .out of date. and must be staged again/);
    fireEvent.click(within(dialog).getByTestId("note-template-confirm-ok"));
    await screen.findByTestId("note-template-saved");
    expect(state.saveBodies).toHaveLength(1);
    const body = state.saveBodies[0] as { lines: NoteLine[]; baseVersion: number | null };
    expect(body.baseVersion).toBeNull();
    expect(body.lines[0]).toEqual({ t: "text", text: "Local draft wording." });
    expect(screen.getByTestId("note-template-saved").textContent).toMatch(/Saved as version 1/);
    expect((screen.getByTestId("note-template-line-input-0-text") as HTMLInputElement).value).toBe("Synthetic server read-back.");
    expect(screen.getByTestId("note-template-source").textContent).toMatch(/version 1/);
  });

  it("an office version sends ITS number as baseVersion", async () => {
    state.map = { ...shippedMap(), [VT]: officeTpl(VT, NOTE_TEMPLATES[VT].lines.slice(), 7) };
    state.saveImpl = (b) => ({ success: true, office: "roland", version: 8, template: officeTpl(VT, (b as { lines: NoteLine[] }).lines, 8) });
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-0-blank"));
    fireEvent.click(screen.getByTestId("note-template-save"));
    fireEvent.click(within(await confirmDialog()).getByTestId("note-template-confirm-ok"));
    await screen.findByTestId("note-template-saved");
    expect((state.saveBodies[0] as { baseVersion: number }).baseVersion).toBe(7);
  });

  it("409 NOTE_TEMPLATE_CHANGED is shown verbatim, with a reload that loads their version", async () => {
    const message = "Someone else saved this template while you were editing. Reload to see their version.";
    state.saveImpl = () => {
      throw new HygApiError(message, 409, "NOTE_TEMPLATE_CHANGED", { currentVersion: 2 });
    };
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-0-blank"));
    fireEvent.click(screen.getByTestId("note-template-save"));
    fireEvent.click(within(await confirmDialog()).getByTestId("note-template-confirm-ok"));
    const err = await screen.findByTestId("note-template-error");
    expect(err.textContent).toContain(message);
    // Theirs is now version 2.
    state.map = { ...shippedMap(), [VT]: officeTpl(VT, [{ t: "text", text: "Their synthetic wording." }, ...NOTE_TEMPLATES[VT].lines], 2) };
    fireEvent.click(screen.getByTestId("note-template-reload"));
    await waitFor(() => expect((screen.getByTestId("note-template-line-input-0-text") as HTMLInputElement).value).toBe("Their synthetic wording."));
    expect(screen.queryByTestId("note-template-error")).toBeNull();
  });

  it("a server refusal's reasons are shown verbatim", async () => {
    state.saveImpl = () => {
      throw new HygApiError("Keep the P: line: it fills itself in from the visit.", 400, "NOTE_TEMPLATE_INVALID", {
        reasons: ["Keep the P: line: it fills itself in from the visit."],
      });
    };
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-0-blank"));
    fireEvent.click(screen.getByTestId("note-template-save"));
    fireEvent.click(within(await confirmDialog()).getByTestId("note-template-confirm-ok"));
    expect((await screen.findByTestId("note-template-error-reasons")).textContent).toBe("Keep the P: line: it fills itself in from the visit.");
  });

  it("without canEdit: the same page, read-only, one line about the Users page, and no Save at all", async () => {
    state.canEdit = false;
    state.versions = [version({ version: 1 })];
    state.map = { ...shippedMap(), [VT]: officeTpl(VT, NOTE_TEMPLATES[VT].lines.slice(), 1) };
    await openPage();
    expect(screen.getByTestId("note-template-read-only").textContent).toMatch(/administrator can give you access on the Users page/);
    expect(screen.queryByTestId("note-template-save")).toBeNull();
    expect(screen.queryByTestId("note-template-no-changes")).toBeNull();
    expect(screen.queryByTestId("note-template-line-up-1")).toBeNull();
    expect(screen.queryByTestId("note-template-add-0")).toBeNull();
    expect(screen.queryByTestId("note-template-reset")).toBeNull();
    expect(screen.queryByTestId("note-template-copy-valley")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText(/You can move it/)).toBeNull();
    // Still the full template and its sample and history.
    expect(screen.getByTestId("note-template-line-text-0-text").textContent).toBe(
      (NOTE_TEMPLATES[VT].lines[0] as Extract<NoteLine, { t: "subjective" }>).text,
    );
    expect(screen.getByTestId("note-template-sample")).toBeTruthy();
    await screen.findByTestId("note-template-version-1");
    expect(screen.queryByTestId("note-template-restore-1")).toBeNull();
  });

  it("history says what happened, who and when; Restore confirms and shows the server's answer", async () => {
    state.map = { ...shippedMap(), [VT]: officeTpl(VT, NOTE_TEMPLATES[VT].lines.slice(), 4) };
    state.versions = [
      version({ version: 4, action: "copy", copiedFromOffice: "valley" }),
      version({ version: 3, action: "reset" }),
      version({ version: 2, action: "restore", restoredFromVersion: 1 }),
      version({ version: 1 }),
    ];
    await openPage();
    expect((await screen.findByTestId("note-template-version-4")).textContent).toMatch(/Copied from Riley.*current/);
    expect(screen.getByTestId("note-template-version-3").textContent).toContain("Reset to CareIN's template");
    expect(screen.getByTestId("note-template-version-2").textContent).toContain("Restored from v1");
    expect(screen.getByTestId("note-template-version-1").textContent).toMatch(/Saved.*avery\.example@carein\.ai/);
    expect(screen.queryByTestId("note-template-restore-4")).toBeNull(); // current
    expect(screen.queryByTestId("note-template-restore-3")).toBeNull(); // a reset
    fireEvent.click(screen.getByTestId("note-template-restore-1"));
    const dialog = await confirmDialog();
    expect(dialog.textContent).toMatch(/Version 1 becomes the Adult Prophy Recall template at Roland again/);
    fireEvent.click(within(dialog).getByTestId("note-template-confirm-ok"));
    expect((await screen.findByTestId("note-template-saved")).textContent).toMatch(/Version 1 restored as version 9/);
    expect(state.restores).toEqual([1]);
  });

  it("Copy is offered only with another office AND this office's own saved template; it confirms", async () => {
    await openPage();
    expect(screen.queryByTestId("note-template-copy-valley")).toBeNull(); // shipped here
    cleanup();
    state.map = { ...shippedMap(), [VT]: officeTpl(VT, NOTE_TEMPLATES[VT].lines.slice(), 2) };
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-copy-valley"));
    const dialog = await confirmDialog();
    expect(dialog.textContent).toMatch(/becomes Riley's/);
    fireEvent.click(within(dialog).getByTestId("note-template-confirm-ok"));
    expect((await screen.findByTestId("note-template-saved")).textContent).toMatch(/Copied to Riley as version 4/);
    expect(state.copies).toEqual(["valley"]);
    cleanup();
    state.offices = [{ officeId: "roland", officeName: "Roland" }];
    await openPage();
    expect(screen.queryByTestId("note-template-copy-valley")).toBeNull(); // no other office
  });

  it("an unusable stored template shows its reasons and offers Restore and Reset", async () => {
    state.map = { ...shippedMap(), [VT]: { ok: false, visitType: VT, version: 2, code: "NOTE_TEMPLATE_INVALID", reasons: ["Keep the A: line: it fills itself in from the visit."] } };
    state.versions = [version({ version: 2 }), version({ version: 1 })];
    render(<HygNoteTemplates />);
    expect((await screen.findByTestId("note-template-unusable-reasons")).textContent).toContain("Keep the A: line");
    expect(screen.queryByTestId("note-template-lines")).toBeNull();
    expect(screen.getByTestId("note-template-sample-none")).toBeTruthy();
    expect(await screen.findByTestId("note-template-restore-1")).toBeTruthy();
    expect(screen.queryByTestId("note-template-restore-2")).toBeNull();
    fireEvent.click(screen.getByTestId("note-template-reset"));
    fireEvent.click(within(await confirmDialog()).getByTestId("note-template-confirm-ok"));
    await screen.findByTestId("note-template-saved");
    expect(state.resets).toBe(1);
  });

  it("unsaved changes: switching visit type asks first; Cancel keeps the draft, Discard switches", async () => {
    await openPage();
    fireEvent.click(screen.getByTestId("note-template-add-0-blank"));
    fireEvent.change(screen.getByTestId("note-template-visit-type"), { target: { value: "perio_maint" } });
    let dialog = await confirmDialog();
    expect(dialog.textContent).toMatch(/Leave without saving/);
    fireEvent.click(within(dialog).getByTestId("note-template-confirm-cancel"));
    await waitFor(() => expect(screen.queryByTestId("note-template-confirm")).toBeNull());
    expect(window.location.search).toContain(`type=${VT}`);
    expect(screen.getByTestId("note-template-line-title-0").textContent).toBe("Blank line");

    fireEvent.click(screen.getByTestId("note-template-office-valley"));
    dialog = await confirmDialog();
    fireEvent.click(within(dialog).getByTestId("note-template-confirm-ok"));
    await waitFor(() => expect(window.location.search).toContain("office=valley"));
  });

  it("no unsaved changes: switching visit type just switches", async () => {
    await openPage();
    fireEvent.change(screen.getByTestId("note-template-visit-type"), { target: { value: "perio_maint" } });
    await waitFor(() => expect(window.location.search).toContain("type=perio_maint"));
    expect(screen.queryByTestId("note-template-confirm")).toBeNull();
  });

  it("the picker offers editable visit types only, with (draft) from isDraftFor", async () => {
    state.map = { ...shippedMap(), srp: officeTpl("srp", NOTE_TEMPLATES.srp.lines.slice(), 1), sealant: { ...shippedTpl("sealant"), isDraft: true } };
    await openPage();
    const options = Array.from((screen.getByTestId("note-template-visit-type") as HTMLSelectElement).options).map((o) => [o.value, o.textContent]);
    expect(options.map(([v]) => v)).not.toContain("srp_quad_1");
    expect(options.find(([v]) => v === "srp")?.[1]).toBe("SRP");
    expect(options.find(([v]) => v === "sealant")?.[1]).toBe("Sealant (draft)");
  });

  it("an unknown ?type= opens the default; the resolved office and type are pinned in the address", async () => {
    window.history.replaceState(null, "", "/hyg/note-templates?type=srp_quad_1");
    await openPage();
    await waitFor(() => expect(window.location.search).toBe(`?office=roland&type=${VT}`));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Entry points
// ─────────────────────────────────────────────────────────────────────────────

describe("entry points", () => {
  it("the hub card: hygiene practices, under Hygiene, to /hyg/note-templates, for whoever may open that route", () => {
    const card = visibleHubCards(["admin.all", "hyg.read"], ["hyg"]).find((c) => c.id === "hyg-note-templates");
    expect(card?.href).toBe("/hyg/note-templates");
    expect(card?.subgroup).toBe("Hygiene");
    expect(card?.title).toBe("Hygiene note templates");
    expect(visibleHubCards(["admin.all", "hyg.read"], ["voice"]).some((c) => c.id === "hyg-note-templates")).toBe(false);
  });

  it("the route opens on hyg.read: the hygiene role and admins, not tc", () => {
    expect(requiredActionFor("/hyg/note-templates")).toBe("hyg.read");
    expect(canVisit(["hyg.read", "hyg.write"], "/hyg/note-templates?office=roland")).toBe(true);
    expect(canVisit(["tc.full"], "/hyg/note-templates")).toBe(false);
  });

  it("noteTemplatesHref", () => {
    expect(noteTemplatesHref("roland", "perio_maint")).toBe("/hyg/note-templates?office=roland&type=perio_maint");
    expect(noteTemplatesHref("valley")).toBe("/hyg/note-templates?office=valley");
  });

  const slip = (visitType: VisitType | null): HygSlip => ({ ...emptySlip(), visitType, visitTypeSource: visitType ? "manual" : null });
  const fields = (props: Partial<React.ComponentProps<typeof VisitNoteFields>>) =>
    render(<VisitNoteFields slip={slip(VT)} doctorOptions={["Drew Example"]} suggestion={null} onChange={() => {}} {...props} />);

  it("the visit page: 'Edit this template' opens THIS office and visit type in a new tab, only when allowed", () => {
    fields({ templateEditorOffice: "valley" });
    const link = screen.getByTestId("hyg-note-edit-template") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`/hyg/note-templates?office=valley&type=${VT}`);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    cleanup();
    fields({ templateEditorOffice: null });
    expect(screen.queryByTestId("hyg-note-edit-template")).toBeNull();
    cleanup();
    render(<VisitNoteFields slip={slip(null)} doctorOptions={[]} suggestion={null} onChange={() => {}} templateEditorOffice="roland" />);
    expect(screen.queryByTestId("hyg-note-edit-template")).toBeNull(); // no visit type picked yet
  });

  it("the visit page: a failed template read is SAID, above the note fields", () => {
    fields({ templatesFailed: true, templates: null });
    const warn = screen.getByTestId("hyg-note-templates-failed");
    expect(warn.getAttribute("role")).toBe("alert");
    expect(warn.textContent).toBe(
      "This office’s note template could not be loaded. The fields below may not match the note. Reload before staging.",
    );
    cleanup();
    fields({ templates: null });
    expect(screen.queryByTestId("hyg-note-templates-failed")).toBeNull(); // still loading is not a failure
  });

  it("the Users page: the grant checkbox is on the row without opening anything; an admin's reads 'Admins always can'", async () => {
    const view = (email: string, role: string) => ({
      success: true as const,
      templateEdit: { email, granted: false, viaRole: role === "admin", disabled: false, effective: role === "admin" },
    });
    const door: UserDoor = {
      list: async () => ({
        users: [
          { email: "avery.example@carein.ai", role: "hygiene", status: "active", lastLoginAt: null, homeOffice: null },
          { email: "admin.example@carein.ai", role: "admin", status: "active", lastLoginAt: null, homeOffice: null },
        ],
        roles: ["admin", "hygiene"],
        offices: [{ officeId: "roland", officeName: "Roland" }],
        actor: "boss.example@carein.ai",
      }),
      create: async () => {
        throw new Error("not used");
      },
      update: async () => {
        throw new Error("not used");
      },
      getSignature: async () => ({ success: true, office: "roland", signature: null, usingBuiltInList: false }),
      saveSignature: async () => {
        throw new Error("not used");
      },
      getTemplateEdit: async (email) => view(email, email.startsWith("admin") ? "admin" : "hygiene"),
      saveTemplateEdit: async () => {
        throw new Error("not used");
      },
    };
    render(<TenantUserEditor door={door} />);
    const avery = (await screen.findByTestId("template-edit-checkbox-avery.example@carein.ai")) as HTMLInputElement;
    expect(avery.checked).toBe(false);
    expect(avery.disabled).toBe(false);
    const admin = (await screen.findByTestId("template-edit-checkbox-admin.example@carein.ai")) as HTMLInputElement;
    expect(admin.checked).toBe(true);
    expect(admin.disabled).toBe(true);
    expect(screen.getByTestId("template-edit-status-admin.example@carein.ai").textContent).toBe("(Admins always can)");
    // Nothing was opened.
    expect(screen.queryByTestId("template-edit-row-avery.example@carein.ai")).toBeNull();
    // The toggle still opens the explanation.
    await act(async () => {
      fireEvent.click(screen.getByTestId("template-edit-toggle-avery.example@carein.ai"));
    });
    expect(screen.getByTestId("template-edit-hint-avery.example@carein.ai").textContent).toMatch(/Only admins/);
  });
});
