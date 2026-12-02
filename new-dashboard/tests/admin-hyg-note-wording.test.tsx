/**
 * HN-1: Administration → Hygiene note wording.
 *
 * The hub card (hygiene practices only, under /admin's admin.all gate, no nav
 * tab) and the page: one row per Done-today item, "Use suggested wording"
 * fills the box and does nothing else, Save sends exactly the typed wording,
 * and the sample note is the real renderer on made-up data.
 *
 * NO NETWORK: the hyg API functions and the office context are mocked.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { HYG_NOTE_LINE_TRIGGERS, type HygNoteLineState, type HygNoteLineTrigger } from "@shared/hyg/noteLines";

const calls = vi.hoisted(() => ({
  fetch: [] as string[],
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
  const empty = (trigger: HygNoteLineTrigger): HygNoteLineState => ({
    trigger,
    text: "",
    enabled: false,
    saved: false,
    updatedAt: null,
    updatedBy: null,
  });
  return {
    ...real,
    fetchNoteLines: vi.fn(async (office: string) => {
      calls.fetch.push(office);
      return HYG_NOTE_LINE_TRIGGERS.map(empty);
    }),
    saveNoteLine: vi.fn(async (office: string, trigger: HygNoteLineTrigger, body: { text: string; enabled: boolean }) => {
      calls.save.push({ office, trigger, body });
      return { trigger, text: body.text, enabled: body.enabled, saved: true, updatedAt: "2026-12-01T15:00:00.000Z", updatedBy: "admin@example.invalid" };
    }),
  };
});

import AdminHygNoteWording from "@/pages/AdminHygNoteWording";
import { visibleHubCards } from "@/pages/admin/settingsHub";
import { requiredActionFor, canVisit } from "@/lib/permissions";

const FLUORIDE = "5% sodium fluoride varnish applied.";

beforeEach(() => {
  calls.fetch.length = 0;
  calls.save.length = 0;
});
afterEach(() => cleanup());

describe("hub card", () => {
  it("is shown to a hygiene practice, under Hygiene, linking to the page", () => {
    const card = visibleHubCards(["admin.all"], ["hyg"]).find((c) => c.id === "hyg-note-wording");
    expect(card).toBeDefined();
    expect(card?.href).toBe("/admin/hyg-note-wording");
    expect(card?.subgroup).toBe("Hygiene");
  });

  it("is not shown to a practice without hygiene", () => {
    expect(visibleHubCards(["admin.all"], ["voice", "tc"]).some((c) => c.id === "hyg-note-wording")).toBe(false);
  });

  it("the page inherits /admin's admin.all gate", () => {
    expect(requiredActionFor("/admin/hyg-note-wording")).toBe("admin.all");
    expect(canVisit(["hyg.read", "hyg.write"], "/admin/hyg-note-wording")).toBe(false);
    expect(canVisit(["admin.all"], "/admin/hyg-note-wording")).toBe(true);
  });
});

describe("page", () => {
  it("draws one row per Done-today item for the office", async () => {
    render(<AdminHygNoteWording />);
    for (const t of HYG_NOTE_LINE_TRIGGERS) expect(await screen.findByTestId(`note-line-row-${t}`)).toBeTruthy();
    expect(calls.fetch).toEqual(["roland"]);
  });

  it("'Use suggested wording' fills the box exactly, and saves and switches nothing", async () => {
    render(<AdminHygNoteWording />);
    fireEvent.click(await screen.findByTestId("note-line-suggest-fluoride"));
    expect((screen.getByTestId("note-line-text-fluoride") as HTMLInputElement).value).toBe(FLUORIDE);
    expect(screen.getByTestId("note-line-switch-fluoride").getAttribute("aria-checked")).toBe("false");
    expect(calls.save).toEqual([]);
    // Only Fluoride offers one.
    expect(screen.queryByTestId("note-line-suggest-prophy")).toBeNull();
    // Off: the sample note does not print it yet.
    expect(screen.getByTestId("note-line-sample").textContent).not.toContain("sodium fluoride");
  });

  it("switching it On shows it in the sample note under the A: line; Save sends exactly that", async () => {
    render(<AdminHygNoteWording />);
    fireEvent.click(await screen.findByTestId("note-line-suggest-fluoride"));
    fireEvent.click(screen.getByTestId("note-line-switch-fluoride"));
    const sample = screen.getByTestId("note-line-sample").textContent ?? "";
    const lines = sample.split("\n");
    const a = lines.findIndex((l) => l.startsWith("A:"));
    expect(lines[a]).toContain("Polished, flossed, scaled as needed.");
    expect(lines[a + 1]).toBe("    " + FLUORIDE);

    fireEvent.click(screen.getByTestId("note-line-save-fluoride"));
    await waitFor(() => expect(calls.save.length).toBe(1));
    // HN-1b: the save carries the row's placement, untouched here → the default.
    expect(calls.save[0]).toEqual({
      office: "roland",
      trigger: "fluoride",
      body: { text: FLUORIDE, enabled: true, placement: "under_assessment" },
    });
    expect(await screen.findByTestId("note-line-saved-fluoride")).toBeTruthy();
  });

  it("names a problem as you type and will not save it", async () => {
    render(<AdminHygNoteWording />);
    const box = await screen.findByTestId("note-line-text-prophy");
    fireEvent.change(box, { target: { value: "“Polished”" } });
    expect(screen.getByRole("alert").textContent).toMatch(/plain keyboard characters/i);
    expect((screen.getByTestId("note-line-save-prophy") as HTMLButtonElement).disabled).toBe(true);
  });
});
