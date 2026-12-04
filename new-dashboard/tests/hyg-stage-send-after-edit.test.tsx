/**
 * Stage must not race her own last edit.
 *
 * The server composes a staged unit from the STORED slip. The slip autosaves
 * 800 ms after an edit, so typing in Findings and pressing Stage straight away
 * used to stage the OLD words — and, now that a staged unit is checked against
 * the slip, flip the fresh note to "Out of date" a moment later when the queued
 * save landed.
 *
 *   - an edit followed immediately by Stage is STORED FIRST, then staged: the
 *     staged words include it, and the note is current afterwards;
 *   - a save already in flight is waited for;
 *   - a save that fails REFUSES the stage: the page's own error, nothing
 *     staged, and the edit is not lost — the next Stage stores it and stages;
 *   - an autosave that failed earlier is retried by Stage, not forgotten;
 *   - with nothing pending, Stage saves nothing and stages as before.
 *
 * The hyg API is mocked with a small server that composes the staged words
 * from what it has stored, as the real one does.
 * NO NETWORK, NO BACKEND, NO PHI — the names and words below are synthetic.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Route, Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

import {
  emptySlip,
  type HygAppointment,
  type HygSlip,
  type HygVisit as HygVisitRow,
  type StagedWrite,
} from "@shared/hyg/contract";

(globalThis as Record<string, unknown>).React = React;
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

vi.mock("@/lib/auth", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...real,
    fetchCurrentUser: vi.fn(async () => ({
      name: "Hyg User",
      email: "hygienist@carein.ai",
      tenant: { slug: "carein", displayName: "CareIN Dental", modules: ["hyg"] },
      role: "hygiene" as const,
      isSuperAdmin: false,
      permissions: ["hyg.read", "hyg.write"],
      homeOffice: null,
      voiceLab: false,
      hygVoice: false,
    })),
  };
});

const server = vi.hoisted(() => ({
  visit: null as unknown,
  /** Every hyg API call, in order, by name. */
  calls: [] as string[],
  /** When > 0, that many saveSlip calls fail. */
  failSaves: 0,
  /** When set, saveSlip waits for it — a save that is slow to answer. */
  saveGate: null as null | Promise<void>,
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  getCheckoutHandoff: vi.fn(async () => null),
  claimCheckout: vi.fn(),
  recordCheckoutOutcome: vi.fn(),
}));

const APPOINTMENT: HygAppointment = {
  aptNum: 900001,
  patNum: 12827,
  identity: "resolved",
  patientName: "Test 2, Stedi",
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

function baseVisit(slip: HygSlip): HygVisitRow {
  return {
    visitId: "visit-0001",
    office: "roland",
    aptNum: 900001,
    patNum: 12827,
    visitDate: "2026-09-08",
    slip,
    items: [],
    stagedWrites: [],
    orthoSend: null,
    checkoutSend: null,
    createdBy: "hygienist@carein.ai",
    createdAt: "2026-09-08T13:00:00.000Z",
    updatedBy: null,
    updatedAt: "2026-09-08T13:00:00.000Z",
  };
}

/** The words the mock server stages: the stored findings, as the real composer reads the stored slip. */
function findingsLine(slip: HygSlip): string {
  return `Findings: ${slip.hygieneFindings}`;
}

vi.mock("@/features/hyg/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/hyg/api")>();
  /**
   * What the real server answers with: every staged unit annotated against the
   * slip AS STORED NOW — out of date when its words no longer say the findings.
   */
  const annotated = (): HygVisitRow => {
    const visit = server.visit as HygVisitRow;
    return {
      ...visit,
      stagedWrites: visit.stagedWrites.map((w) => {
        const current = w.preview.includes(findingsLine(visit.slip));
        return current
          ? { ...w, existingTxStale: false, staleReason: undefined }
          : { ...w, existingTxStale: true, staleReason: "slip_answers" as const };
      }),
    };
  };
  const payload = () => ({
    success: true as const,
    visit: annotated(),
    recordsNeeded: [],
    handoffCategory: "Other" as const,
    doctorOptions: ["Drew Example"],
  });
  return {
    ...real,
    fetchVisit: vi.fn(async (office: string, _aptNum: number, date: string) => {
      server.calls.push("fetchVisit");
      return {
        success: true as const,
        office: office as "roland",
        officeName: "Roland Family Dental",
        date,
        appointment: APPOINTMENT,
        flagSources: { premed: "od" as const },
        visit: annotated(),
        recordsNeeded: [],
        handoffCategory: "Other" as const,
        doctorOptions: ["Drew Example"],
        checkoutEnabled: false,
      };
    }),
    openVisit: vi.fn(async () => {
      server.calls.push("openVisit");
      return payload();
    }),
    saveSlip: vi.fn(async (_o: string, _a: number, slip: HygSlip) => {
      server.calls.push("saveSlip");
      if (server.saveGate) await server.saveGate;
      if (server.failSaves > 0) {
        server.failSaves -= 1;
        throw new real.HygApiError("CareIN could not save the slip", 503, "SAVE_FAILED");
      }
      server.visit = { ...(server.visit as HygVisitRow), slip };
      return payload();
    }),
    stageWrite: vi.fn(async (_o: string, _a: number, kind: StagedWrite["kind"]) => {
      server.calls.push("stageWrite");
      const visit = server.visit as HygVisitRow;
      const staged: StagedWrite = {
        id: `staged-${kind}`,
        kind,
        state: "Staged",
        title: kind === "note" ? "Visit note" : "Routing slip",
        summary: "Composed from the stored slip",
        // FROM WHAT IS STORED — never from the page's draft.
        preview: [findingsLine(visit.slip)],
        previewFingerprint: `fp-${kind}-${visit.slip.hygieneFindings}`,
        errorMessage: null,
        writtenRef: null,
        stagedBy: "hygienist@carein.ai",
        stagedAt: "2026-09-08T13:10:00.000Z",
        sentBy: null,
        sentAt: null,
        updatedAt: "2026-09-08T13:10:00.000Z",
      };
      server.visit = { ...visit, stagedWrites: [...visit.stagedWrites.filter((w) => w.kind !== kind), staged] };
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
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { TooltipProvider } from "@/components/ui/tooltip";

beforeEach(() => {
  server.visit = baseVisit({ ...emptySlip(), visitType: "adult_prophy_recall", visitTypeSource: "manual" });
  server.calls = [];
  server.failSaves = 0;
  server.saveGate = null;
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function settle() {
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function renderVisit() {
  const memory = memoryLocation({ path: "/hyg/visit/900001?office=roland&date=2026-09-08" });
  render(
    <WouterRouter hook={memory.hook} searchHook={memory.searchHook}>
      <ThemeProvider defaultTheme="light" switchable>
        <AuthProvider>
          <TooltipProvider>
            <Route path="/hyg/visit/:aptNum" component={HygVisit} />
          </TooltipProvider>
        </AuthProvider>
      </ThemeProvider>
    </WouterRouter>,
  );
}

/** Type in the Findings box and leave it — the box stores on blur, as on the page. */
async function typeFindings(text: string) {
  const box = (await screen.findByTestId("hyg-slip-findings")) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: text } });
  fireEvent.blur(box, { target: { value: text } });
}

const stored = () => (server.visit as HygVisitRow).slip.hygieneFindings;
const stagedNote = () => (server.visit as HygVisitRow).stagedWrites.find((w) => w.kind === "note");
/** The calls since the page finished loading. */
const actions = () => server.calls.filter((c) => c !== "fetchVisit" && c !== "openVisit");

describe("Stage, right after an edit", () => {
  it("stores the edit FIRST, then stages: the staged words include it and the note is current", async () => {
    renderVisit();
    await typeFindings("Generalized light calculus");
    // Inside the 800 ms autosave debounce: on screen, not yet stored.
    expect(stored()).toBe("");
    expect(actions()).toEqual([]);

    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();

    // The order: the slip, then the stage — one of each.
    expect(actions()).toEqual(["saveSlip", "stageWrite"]);
    expect(stored()).toBe("Generalized light calculus");
    // The staged words say what she typed…
    expect(stagedNote()?.preview).toEqual(["Findings: Generalized light calculus"]);
    expect(screen.getByTestId("hyg-staged-preview-note").textContent).toContain("Generalized light calculus");
    // …and the note is current: no "Out of date" line, and the Send is offered.
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
    expect((screen.getByTestId("hyg-send-all") as HTMLButtonElement).disabled).toBe(false);

    // The debounce that was pending does NOT fire a second save afterwards.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    await settle();
    expect(actions()).toEqual(["saveSlip", "stageWrite"]);
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
  });

  it("waits for a save already in flight before it stages", async () => {
    let open: () => void = () => {};
    server.saveGate = new Promise<void>((resolve) => (open = resolve));
    renderVisit();
    await typeFindings("Bleeding on probing, lower anteriors");
    // Let the debounce fire: the save is out, and slow to answer.
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]), { timeout: 3000 });

    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await settle();
    expect(actions()).toEqual(["saveSlip"]);
    expect(stagedNote()).toBeUndefined();

    open();
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(actions()).toEqual(["saveSlip", "stageWrite"]);
    expect(stagedNote()?.preview).toEqual(["Findings: Bleeding on probing, lower anteriors"]);
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
  });

  it("a save that fails REFUSES the stage: the page's own error, nothing staged, and the edit is kept for the next try", async () => {
    renderVisit();
    await typeFindings("Recession on the upper right");
    server.failSaves = 1;
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("saveSlip"));
    await settle();

    // Nothing was staged, and the page says the save failed in its own words.
    expect(actions()).toEqual(["saveSlip"]);
    expect(stagedNote()).toBeUndefined();
    expect(screen.queryByTestId("hyg-staged-preview-note")).toBeNull();
    expect(screen.getByTestId("hyg-visit-inline-error").textContent).toContain("CareIN could not save the slip");
    // Her words are still on the screen.
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("Recession on the upper right");

    // Stage again: the edit was kept, so it is stored and then staged.
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(actions()).toEqual(["saveSlip", "saveSlip", "stageWrite"]);
    expect(stagedNote()?.preview).toEqual(["Findings: Recession on the upper right"]);
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
  });

  it("an autosave that already failed is stored by Stage, not forgotten", async () => {
    renderVisit();
    server.failSaves = 1;
    await typeFindings("Heavy stain, lower lingual");
    // The debounce fires and the save fails: nothing is pending any more.
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]), { timeout: 3000 });
    await settle();
    expect(stored()).toBe("");

    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(actions()).toEqual(["saveSlip", "saveSlip", "stageWrite"]);
    expect(stagedNote()?.preview).toEqual(["Findings: Heavy stain, lower lingual"]);
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
  });

  it("with nothing pending, Stage saves nothing and stages as before", async () => {
    server.visit = baseVisit({
      ...emptySlip(),
      visitType: "adult_prophy_recall",
      visitTypeSource: "manual",
      hygieneFindings: "Stored earlier",
    });
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(actions()).toEqual(["stageWrite"]);
    expect(stagedNote()?.preview).toEqual(["Findings: Stored earlier"]);
  });

  it("Stage again on an out-of-date note takes the same path: her pending edit is stored first", async () => {
    renderVisit();
    await typeFindings("First words");
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();

    // An edit after staging, saved by the autosave: the server says out of date.
    await typeFindings("Second words");
    await waitFor(() => expect(stored()).toBe("Second words"), { timeout: 3000 });
    await settle();
    expect(screen.getByTestId("hyg-stale-note").textContent).toMatch(/an answer it prints changed/);

    // One more edit, then "Stage again" straight away.
    await typeFindings("Third words");
    fireEvent.click(screen.getByTestId("hyg-restage-note"));
    await waitFor(() => expect(stagedNote()?.preview).toEqual(["Findings: Third words"]));
    await settle();
    expect(actions().slice(-2)).toEqual(["saveSlip", "stageWrite"]);
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
  });
});
