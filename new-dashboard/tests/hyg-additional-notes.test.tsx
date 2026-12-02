/**
 * HN-2 — the visit's free-form "Additional notes" box, on screen.
 *
 *   The box: label + helper text, every keystroke reaches the slip, a counter
 *   only past 80% of the cap, and at the cap a change is REFUSED WHOLE (never
 *   trimmed — a paste that would overflow adds nothing). Locked, it is
 *   read-only and says so.
 *
 *   The page: the box sits between the note fields and the Router for every
 *   visit type (none picked included), autosaves like the rest of the slip,
 *   locks once a note is Staged / Sending / Written / Failed, and the tray
 *   shows the staged note's lines — hers included — exactly as stored.
 *
 *   The contract: 20,000 accepted, 20,001 refused by name, and a slip saved
 *   before the field parses and gains "".
 *
 * NO NETWORK, NO BACKEND, NO PHI (roland 12827 is the staging fixture).
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Route, Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

import {
  ADDITIONAL_NOTES_MAX,
  emptySlip,
  HygSlipSchema,
  type HygAppointment,
  type HygSlip,
  type HygVisit as HygVisitRow,
  type StagedWrite,
} from "@shared/hyg/contract";
import { additionalNotesBody, additionalNotesLines } from "@shared/hyg/additionalNotes";

(globalThis as Record<string, unknown>).React = React;
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

const server = vi.hoisted(() => ({
  visit: null as HygVisitRow | null,
  saved: [] as HygSlip[],
}));

const APPOINTMENT: HygAppointment = {
  aptNum: 900001,
  patNum: 12827,
  identity: "resolved",
  patientName: "Synthetic, Patient",
  start: "2026-09-08 08:00:00",
  lengthMin: 60,
  opNum: 2,
  opName: "Hygiene 1",
  isHygiene: true,
  opIsHygiene: true,
  provNum: 1,
  provHyg: 7,
  providerName: "HYG1",
  apptTypeLabel: "Prophy Adult",
  confirmedStatus: "Confirmed",
  aptStatus: "Scheduled",
  isNewPatient: false,
  flags: {
    premed: false,
    medicalAlerts: false,
    allergies: null,
    lastPerioDate: null,
    xraysDue: null,
    examNeeded: null,
    openTcCase: null,
  },
};

function baseVisit(slip: HygSlip, stagedWrites: StagedWrite[] = []): HygVisitRow {
  return {
    visitId: "visit-0001",
    office: "roland",
    aptNum: 900001,
    patNum: 12827,
    visitDate: "2026-09-08",
    slip,
    items: [],
    stagedWrites,
    orthoSend: null,
    checkoutSend: null,
    createdBy: "hygienist@carein.ai",
    createdAt: "2026-09-08T13:00:00.000Z",
    updatedBy: null,
    updatedAt: "2026-09-08T13:00:00.000Z",
  };
}

function stagedWrite(kind: StagedWrite["kind"], state: StagedWrite["state"], preview: string[]): StagedWrite {
  return {
    id: `staged-${kind}`,
    kind,
    state,
    title: kind === "note" ? "Visit note" : "Routing slip",
    summary: "The slip for 2026-09-08",
    preview,
    previewFingerprint: `fp-${kind}`,
    errorMessage: state === "Failed" ? "Open Dental refused the write" : null,
    writtenRef: state === "Written" ? "ref-1" : null,
    stagedBy: "hygienist@carein.ai",
    stagedAt: "2026-09-08T13:10:00.000Z",
    sentBy: state === "Written" ? "hygienist@carein.ai" : null,
    sentAt: state === "Written" ? "2026-09-08T13:20:00.000Z" : null,
    updatedAt: "2026-09-08T13:10:00.000Z",
  };
}

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  getCheckoutHandoff: vi.fn(async () => null),
  claimCheckout: vi.fn(),
  recordCheckoutOutcome: vi.fn(),
}));

vi.mock("@/features/hyg/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/hyg/api")>();
  const payload = () => ({
    success: true as const,
    visit: server.visit as HygVisitRow,
    recordsNeeded: [],
    handoffCategory: "Other" as const,
    doctorOptions: ["Drew Example"],
  });
  return {
    ...real,
    fetchVisit: vi.fn(async (office: string, _aptNum: number, date: string) => ({
      success: true as const,
      office: office as "roland",
      officeName: "Roland Family Dental",
      date,
      appointment: APPOINTMENT,
      flagSources: { premed: "od" as const },
      visit: server.visit,
      recordsNeeded: [],
      handoffCategory: "Other" as const,
      doctorOptions: ["Drew Example"],
      checkoutEnabled: false,
    })),
    openVisit: vi.fn(async () => {
      if (!server.visit) server.visit = baseVisit(emptySlip());
      return payload();
    }),
    saveSlip: vi.fn(async (_o: string, _a: number, slip: HygSlip) => {
      server.saved.push(slip);
      server.visit = { ...(server.visit as HygVisitRow), slip };
      return payload();
    }),
    fetchPerioSend: vi.fn(async () => {
      throw new real.HygApiError("CareIN could not be reached", 0, null);
    }),
    fetchPerio: vi.fn(async () => {
      throw new real.HygApiError("CareIN could not be reached", 0, null);
    }),
  };
});

import HygVisit from "@/pages/hyg/HygVisit";
import { AdditionalNotesField } from "@/features/hyg/visit/AdditionalNotesField";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { TooltipProvider } from "@/components/ui/tooltip";

beforeEach(() => {
  server.visit = baseVisit(emptySlip());
  server.saved = [];
});
afterEach(() => cleanup());

// ─────────────────────────────────────────────────────────────────────────────
// The component
// ─────────────────────────────────────────────────────────────────────────────

function Host({ initial = "", disabled = false, onValue }: { initial?: string; disabled?: boolean; onValue?: (v: string) => void }) {
  const [value, setValue] = React.useState(initial);
  return (
    <AdditionalNotesField
      value={value}
      disabled={disabled}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
    />
  );
}

const box = () => screen.getByTestId("hyg-additional-notes-text") as HTMLTextAreaElement;

describe("the Additional notes box", () => {
  it("is labelled, says where it prints, and every keystroke reaches the slip", () => {
    const seen: string[] = [];
    render(<Host onValue={(v) => seen.push(v)} />);
    expect(screen.getByLabelText("Additional notes")).toBe(box());
    expect(screen.getByTestId("hyg-additional-notes").textContent).toContain("Prints at the end of the chart note.");
    expect(box().readOnly).toBe(false);
    // No maxLength: the browser would silently drop the tail of a paste.
    expect(box().getAttribute("maxlength")).toBeNull();
    fireEvent.change(box(), { target: { value: "Para one.\n\nPara two." } });
    expect(seen).toEqual(["Para one.\n\nPara two."]);
    expect(box().value).toBe("Para one.\n\nPara two.");
  });

  it("shows a counter only past 80% of the cap", () => {
    render(<Host />);
    const at80 = "a".repeat(ADDITIONAL_NOTES_MAX * 0.8);
    fireEvent.change(box(), { target: { value: at80 } });
    expect(screen.queryByTestId("hyg-additional-notes-counter")).toBeNull();
    fireEvent.change(box(), { target: { value: at80 + "b" } });
    expect(screen.getByTestId("hyg-additional-notes-counter").textContent).toBe("16,001 / 20,000 characters");
  });

  it("at the cap she cannot type further, and an over-long paste adds NOTHING rather than a trimmed part", () => {
    const seen: string[] = [];
    render(<Host onValue={(v) => seen.push(v)} />);
    const full = "a".repeat(ADDITIONAL_NOTES_MAX);
    fireEvent.change(box(), { target: { value: full } });
    expect(box().value.length).toBe(ADDITIONAL_NOTES_MAX);
    expect(screen.getByTestId("hyg-additional-notes-counter").textContent).toMatch(/20,000 \/ 20,000 characters — the limit/);

    // One more character: refused, said so, nothing changed.
    fireEvent.change(box(), { target: { value: full + "x" } });
    expect(box().value).toBe(full);
    expect(seen[seen.length - 1]).toBe(full);
    expect(screen.getByTestId("hyg-additional-notes-refused").textContent).toMatch(/past 20,000 characters, so nothing was added/);

    // A paste that overflows from part-way: refused whole, never trimmed to fit.
    cleanup();
    const seen2: string[] = [];
    render(<Host initial={"b".repeat(19990)} onValue={(v) => seen2.push(v)} />);
    fireEvent.change(box(), { target: { value: "b".repeat(19990) + "c".repeat(50) } });
    expect(box().value).toBe("b".repeat(19990));
    expect(seen2).toEqual([]);
  });

  it("locked, it is read-only (still scrollable and selectable) and says why", () => {
    render(<Host initial={"Stored words."} disabled />);
    expect(box().readOnly).toBe(true);
    expect(box().getAttribute("aria-readonly")).toBe("true");
    expect(box().disabled).toBe(false);
    expect(box().value).toBe("Stored words.");
    expect(screen.getByTestId("hyg-additional-notes-locked").textContent).toMatch(/Locked: the note is staged or sent/);
  });

  it("is touch-friendly: 16px text so iPad Safari does not zoom, and it grows then scrolls", () => {
    render(<Host />);
    expect(box().className).toContain("text-base");
    expect(box().className).toContain("max-h-[70vh]");
    expect(box().className).toContain("overflow-y-auto");
    expect(box().getAttribute("autocapitalize")).toBe("sentences");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// The contract
// ─────────────────────────────────────────────────────────────────────────────

describe("the slip field", () => {
  it("accepts 20,000 characters and refuses 20,001 by name", () => {
    expect(ADDITIONAL_NOTES_MAX).toBe(20000);
    expect(HygSlipSchema.safeParse({ ...emptySlip(), additionalNotes: "a".repeat(20000) }).success).toBe(true);
    const over = HygSlipSchema.safeParse({ ...emptySlip(), additionalNotes: "a".repeat(20001) });
    expect(over.success).toBe(false);
    expect(over.error?.issues[0].path).toEqual(["additionalNotes"]);
    expect(over.error?.issues[0].message).toBe("Additional notes can be at most 20,000 characters");
  });

  it("an old slip with no key parses and gains '' — it is not read back blank", () => {
    const old: Record<string, unknown> = { ...emptySlip(), patientConcerns: "Synthetic concern" };
    delete old.additionalNotes;
    const parsed = HygSlipSchema.parse(old);
    expect(parsed.additionalNotes).toBe("");
    expect(parsed.patientConcerns).toBe("Synthetic concern");
    expect(emptySlip().additionalNotes).toBe("");
  });

  it("prints nothing when empty, and one blank line + the heading + her lines otherwise", () => {
    expect(additionalNotesLines("", "x")).toEqual([]);
    expect(additionalNotesLines("  \n ", "x")).toEqual([]);
    expect(additionalNotesLines("a\r\n\r\n\r\n\r\nb  ", "x")).toEqual(["", "Additional notes:", "a", "", "b"]);
    expect(additionalNotesBody("\n\na\n\nb\n\n")).toEqual(["a", "", "b"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// The page
// ─────────────────────────────────────────────────────────────────────────────

function renderVisit() {
  const memory = memoryLocation({ path: "/hyg/visit/900001?office=roland&date=2026-09-08" });
  render(
    <WouterRouter hook={memory.hook} searchHook={memory.searchHook}>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <Route path="/hyg/visit/:aptNum" component={HygVisit} />
        </TooltipProvider>
      </ThemeProvider>
    </WouterRouter>,
  );
}

/** a precedes b in the document. */
function precedes(a: Element, b: Element): boolean {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe("the box on the visit page", () => {
  for (const visitType of [null, "adult_prophy_recall", "perio_maint", "srp", "fl2"] as const) {
    it(`sits between the note fields and the Router (${visitType ?? "no visit type picked"})`, async () => {
      server.visit = baseVisit({
        ...emptySlip(),
        visitType,
        visitTypeSource: visitType ? "manual" : null,
        srpQuads: visitType === "srp" ? [1] : [],
        additionalNotes: "Stored words.",
      });
      renderVisit();
      const section = await screen.findByTestId("hyg-additional-notes");
      expect(precedes(screen.getByTestId("hyg-note-fields"), section)).toBe(true);
      expect(precedes(section, screen.getByTestId("hyg-router-slip"))).toBe(true);
      expect(box().value).toBe("Stored words.");
      expect(box().readOnly).toBe(false);
    });
  }

  it("autosaves what she types, with the rest of the slip, like every other box", async () => {
    renderVisit();
    await screen.findByTestId("hyg-additional-notes");
    fireEvent.change(box(), { target: { value: "Long note.\n\nSecond paragraph." } });
    await waitFor(() => expect(server.saved.length).toBeGreaterThan(0), { timeout: 3000 });
    const last = server.saved[server.saved.length - 1];
    expect(last.additionalNotes).toBe("Long note.\n\nSecond paragraph.");
    expect(HygSlipSchema.safeParse(last).success).toBe(true);
  });

  for (const state of ["Staged", "Sending", "Written", "Failed"] as const) {
    it(`is read-only once the note is ${state}`, async () => {
      server.visit = baseVisit({ ...emptySlip(), additionalNotes: "Stored words." }, [
        stagedWrite("note", state, ["Additional notes:", "Stored words."]),
      ]);
      renderVisit();
      await screen.findByTestId("hyg-additional-notes");
      expect(box().readOnly).toBe(true);
      expect(screen.getByTestId("hyg-additional-notes-locked")).toBeTruthy();
      fireEvent.change(box(), { target: { value: "Edited" } });
      // readOnly blocks a real keyboard; the controlled value is still the stored one.
      await new Promise((r) => setTimeout(r, 1000));
      expect(server.saved.some((s) => s.additionalNotes === "Edited")).toBe(false);
    });
  }

  it("stays editable while only the Router is staged — the Router never prints it", async () => {
    server.visit = baseVisit(emptySlip(), [stagedWrite("router", "Staged", ["Done today: Prophy"])]);
    renderVisit();
    await screen.findByTestId("hyg-additional-notes");
    expect(box().readOnly).toBe(false);
    expect(screen.queryByTestId("hyg-additional-notes-locked")).toBeNull();
  });

  it("the tray shows the staged note's lines exactly as stored, her paragraphs included", async () => {
    const preview = [
      "S:  Patient presents for recall appointment.  Chief complaint: None",
      "RTC: ",
      "",
      "Additional notes:",
      "First paragraph.",
      "",
      "Second paragraph, a long unbroken run: " + "x".repeat(200),
      "",
      "Entered in CareIN by hygienist@carein.ai. Unsigned.",
    ];
    server.visit = baseVisit({ ...emptySlip(), additionalNotes: "First paragraph.\n\nSecond" }, [
      stagedWrite("note", "Staged", preview),
    ]);
    renderVisit();
    const list = await screen.findByTestId("hyg-staged-preview-note");
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(preview.map((l) => l.trim()));
    // A blank line keeps its height; a long run wraps inside the tray.
    expect(items[5].className).toContain("h-3");
    expect(items[6].className).toContain("break-words");
  });
});
