/**
 * HN-1b: the Placement dropdown on Administration → Hygiene note wording.
 *
 * Each row picks where its line prints; the sample note follows the UNSAVED
 * values on the page (wording, On/Off, placement) through the real renderer;
 * a visit-type picker shows the same rows on any live visit type; Save sends
 * the placement with the line; the visit types with no assessment line are
 * named on the page, not hidden.
 *
 * NO NETWORK: the hyg API functions and the office context are mocked.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import {
  HYG_NOTE_LINE_PLACEMENTS,
  HYG_NOTE_LINE_PLACEMENT_LABELS,
  HYG_NOTE_LINE_TRIGGERS,
  type HygNoteLineSaveRequest,
  type HygNoteLineState,
  type HygNoteLineTrigger,
} from "@shared/hyg/noteLines";
import { RETIRED_VISIT_TYPES } from "@shared/hyg/noteTemplates";

const FLUORIDE = "5% sodium fluoride varnish applied.";

const calls = vi.hoisted(() => ({
  save: [] as Array<{ office: string; trigger: string; body: unknown }>,
}));

vi.mock("@/contexts/OfficeContext", () => ({
  ALL_OFFICES: "all",
  useOffice: () => ({
    office: "roland",
    offices: [{ officeId: "roland", officeName: "Roland" }],
    loading: false,
    error: null,
  }),
}));

vi.mock("@/features/hyg/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/hyg/api")>();
  const row = (trigger: HygNoteLineTrigger): HygNoteLineState =>
    trigger === "fluoride"
      ? { trigger, text: FLUORIDE, enabled: true, placement: "under_assessment", saved: true, updatedAt: "2026-12-01T15:00:00.000Z", updatedBy: "admin@example.invalid" }
      : { trigger, text: "", enabled: false, placement: "under_assessment", saved: false, updatedAt: null, updatedBy: null };
  return {
    ...real,
    fetchNoteLines: vi.fn(async () => HYG_NOTE_LINE_TRIGGERS.map(row)),
    saveNoteLine: vi.fn(async (office: string, trigger: HygNoteLineTrigger, body: HygNoteLineSaveRequest): Promise<HygNoteLineState> => {
      calls.save.push({ office, trigger, body });
      return {
        trigger,
        text: body.text,
        enabled: body.enabled,
        placement: body.placement ?? "under_assessment",
        saved: true,
        updatedAt: "2026-12-01T15:05:00.000Z",
        updatedBy: "admin@example.invalid",
      };
    }),
  };
});

import AdminHygNoteWording from "@/pages/AdminHygNoteWording";

beforeEach(() => {
  calls.save.length = 0;
});
afterEach(() => cleanup());

const sample = () => (screen.getByTestId("note-line-sample").textContent ?? "").split("\n");
const pick = (trigger: string, placement: string) =>
  fireEvent.change(screen.getByTestId(`note-line-placement-${trigger}`), { target: { value: placement } });

describe("placement dropdown", () => {
  it("every row has one, offering the four placements by their labels, defaulting to the saved one", async () => {
    render(<AdminHygNoteWording />);
    for (const t of HYG_NOTE_LINE_TRIGGERS) {
      const select = (await screen.findByTestId(`note-line-placement-${t}`)) as HTMLSelectElement;
      expect([...select.options].map((o) => o.value)).toEqual([...HYG_NOTE_LINE_PLACEMENTS]);
      expect([...select.options].map((o) => o.textContent)).toEqual(HYG_NOTE_LINE_PLACEMENTS.map((p) => HYG_NOTE_LINE_PLACEMENT_LABELS[p]));
      expect(select.value).toBe("under_assessment");
    }
  });

  it("the sample follows the UNSAVED placement live — all four, before anything is saved", async () => {
    render(<AdminHygNoteWording />);
    await screen.findByTestId("note-line-placement-fluoride");
    const expectations: Record<string, (lines: string[], a: number) => void> = {
      under_assessment: (l, a) => expect(l[a + 1]).toBe("    " + FLUORIDE),
      under_assessment_spaced: (l, a) => expect(l.slice(a + 1, a + 4)).toEqual(["", "    " + FLUORIDE, ""]),
      same_line: (l, a) => expect(l[a].endsWith("Findings:   " + FLUORIDE)).toBe(true),
      above_plan: (l, a) => {
        expect(l.slice(a + 1, a + 3)).toEqual(["", "    " + FLUORIDE]);
        expect(l[a + 3].startsWith("P:")).toBe(true);
      },
    };
    for (const p of ["under_assessment_spaced", "same_line", "above_plan", "under_assessment"]) {
      pick("fluoride", p);
      const lines = sample();
      expectations[p](lines, lines.findIndex((l) => l.startsWith("A:")));
      expect(lines.filter((l) => l.includes("sodium fluoride")).length).toBe(1);
    }
    expect(calls.save).toEqual([]);
  });

  it("changing it marks the row Not saved; Save sends it with the line, and the row reads as saved", async () => {
    render(<AdminHygNoteWording />);
    await screen.findByTestId("note-line-placement-fluoride");
    expect((screen.getByTestId("note-line-save-fluoride") as HTMLButtonElement).disabled).toBe(true);
    pick("fluoride", "under_assessment_spaced");
    expect(screen.getByTestId("note-line-row-fluoride").textContent).toContain("Not saved yet");
    fireEvent.click(screen.getByTestId("note-line-save-fluoride"));
    await waitFor(() => expect(calls.save.length).toBe(1));
    expect(calls.save[0]).toEqual({
      office: "roland",
      trigger: "fluoride",
      body: { text: FLUORIDE, enabled: true, placement: "under_assessment_spaced" },
    });
    expect(await screen.findByTestId("note-line-saved-fluoride")).toBeTruthy();
    expect((screen.getByTestId("note-line-placement-fluoride") as HTMLSelectElement).value).toBe("under_assessment_spaced");
  });

  it("switching the line Off removes it from the sample whatever its placement", async () => {
    render(<AdminHygNoteWording />);
    await screen.findByTestId("note-line-placement-fluoride");
    pick("fluoride", "same_line");
    fireEvent.click(screen.getByTestId("note-line-switch-fluoride"));
    expect(sample().join("\n")).not.toContain("sodium fluoride");
  });
});

describe("visit-type picker", () => {
  it("offers every live visit type and no retired one; the sample follows it", async () => {
    render(<AdminHygNoteWording />);
    const picker = (await screen.findByTestId("note-line-sample-visit-type")) as HTMLSelectElement;
    const values = [...picker.options].map((o) => o.value);
    expect(values[0]).toBe("adult_prophy_np");
    expect(picker.value).toBe("adult_prophy_recall");
    for (const retired of RETIRED_VISIT_TYPES) expect(values).not.toContain(retired);

    fireEvent.change(picker, { target: { value: "child_prophy_recall" } });
    const child = sample();
    const a = child.findIndex((l) => l.startsWith("A:"));
    expect(child[a]).toContain("Polished, flossed, scaled as needed, FL2TX.");
    expect(child[a + 1]).toBe("    " + FLUORIDE);
    expect(screen.queryByTestId("note-line-sample-fallback")).toBeNull();
  });

  it("names the visit types with no assessment line, and on one of them every placement prints the same sample", async () => {
    render(<AdminHygNoteWording />);
    expect((await screen.findByTestId("note-line-fallback-types")).textContent).toContain("Sealant, Laser, Fl2 notes have no assessment line");

    fireEvent.change(screen.getByTestId("note-line-sample-visit-type"), { target: { value: "sealant" } });
    expect(screen.getByTestId("note-line-sample-fallback").textContent).toMatch(/no assessment line.*just before the plan line/);
    const first = sample();
    expect(first).toContain("    " + FLUORIDE);
    for (const p of HYG_NOTE_LINE_PLACEMENTS) {
      pick("fluoride", p);
      expect(sample()).toEqual(first);
    }

    fireEvent.change(screen.getByTestId("note-line-sample-visit-type"), { target: { value: "laser" } });
    expect(screen.getByTestId("note-line-sample-fallback").textContent).toMatch(/just before the RTC line/);
  });
});
