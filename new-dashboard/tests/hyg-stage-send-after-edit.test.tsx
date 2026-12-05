/**
 * Stage and Send must not race her own last edit.
 *
 * The server composes a staged unit from the STORED slip, and checks a staged
 * unit against the stored slip. The slip autosaves 800 ms after an edit, so:
 *
 *   - typing in Findings and pressing STAGE straight away used to stage the OLD
 *     words, and flip the fresh note to "Out of date" a moment later;
 *   - typing and pressing SEND straight away used to confirm and send the staged
 *     words while her edit was still unsaved.
 *
 * STAGE
 *   - an edit followed immediately by Stage is STORED FIRST, then staged: the
 *     staged words include it, and the note is current afterwards;
 *   - a save already in flight is waited for;
 *   - a save that fails REFUSES the stage: the page's own error, nothing
 *     staged, and the edit is not lost — the next Stage stores it and stages;
 *   - an autosave that failed earlier is retried by Stage, not forgotten;
 *   - with nothing pending, Stage saves nothing and stages as before.
 *
 * SEND
 *   - an edit followed immediately by Send is stored BEFORE the confirm opens.
 *     If it put a staged unit out of date: no confirm, "Out of date" on the
 *     card, and no send request at all;
 *   - if it did not, the confirm opens and sends exactly what an untouched page
 *     sends;
 *   - a save that fails refuses the send: the page's own error, no confirm,
 *     nothing sent;
 *   - an untouched page: the confirm opens in the same tick, no save, and the
 *     request is byte-for-byte what it was;
 *   - an edit that lands while the confirm is open is stored before the send,
 *     and a failed save there sends nothing.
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
  /** Every send request, exactly as the page made it: [office, aptNum, date, confirm]. */
  sends: [] as unknown[][],
  /**
   * Per-call behaviour for saveSlip, consumed in call order: wait for `gate`,
   * then fail if `fail`. Lets a test hold ONE save open while a later one lands.
   */
  saveScript: [] as Array<{ gate?: Promise<void>; fail?: boolean }>,
  /** The slip every saveSlip call was ASKED to store, in call order — stored or not. */
  saveAttempts: [] as HygSlip[],
  /** When set, sendVisit waits for it; with `sendRefuse`, it then refuses the send (409). */
  sendGate: null as null | Promise<void>,
  sendRefuse: false,
  /** When true the visit does not exist yet: fetchVisit answers `visit: null` until openVisit creates it. */
  noVisit: false,
  /** When > 0, that many openVisit calls fail. */
  failOpens: 0,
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
  const annotated = (): HygVisitRow | null => {
    if (server.noVisit) return null;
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
    visit: annotated() as HygVisitRow,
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
      if (server.failOpens > 0) {
        server.failOpens -= 1;
        throw new real.HygApiError("CareIN could not start the visit", 503, "OPEN_FAILED");
      }
      server.noVisit = false;
      return payload();
    }),
    unstageWrite: vi.fn(async (_o: string, _a: number, kind: StagedWrite["kind"]) => {
      server.calls.push("unstageWrite");
      const visit = server.visit as HygVisitRow;
      server.visit = { ...visit, stagedWrites: visit.stagedWrites.filter((w) => w.kind !== kind) };
      return payload();
    }),
    saveSlip: vi.fn(async (_o: string, _a: number, slip: HygSlip) => {
      server.calls.push("saveSlip");
      server.saveAttempts.push(slip);
      const step = server.saveScript.shift();
      if (step?.gate) await step.gate;
      if (step?.fail) throw new real.HygApiError("CareIN did not answer in time", 0, "TIMEOUT");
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
    sendVisit: vi.fn(async (office: string, aptNum: number, date: string, confirm: Array<{ kind: string }>) => {
      server.calls.push("sendVisit");
      server.sends.push([office, aptNum, date, confirm]);
      if (server.sendGate) await server.sendGate;
      // As the real server: a confirmed unit that is out of date refuses the whole send.
      const now = annotated() as HygVisitRow;
      if (server.sendRefuse || now.stagedWrites.some((w) => w.existingTxStale && confirm.some((c) => c.kind === w.kind))) {
        throw new real.HygApiError(
          "An answer it prints changed after the note was staged. Nothing was sent. Stage it again so it says what is on the visit now.",
          409,
          "PREVIEW_CHANGED",
        );
      }
      const visit = server.visit as HygVisitRow;
      server.visit = {
        ...visit,
        stagedWrites: visit.stagedWrites.map((w) =>
          confirm.some((c) => c.kind === w.kind) ? { ...w, state: "Written" as const, writtenRef: "GroupNote 60001" } : w,
        ),
      };
      const outcomes = (server.visit as HygVisitRow).stagedWrites
        .filter((w) => confirm.some((c) => c.kind === w.kind))
        .map((w) => ({ kind: w.kind, state: w.state, writtenRef: w.writtenRef, errorMessage: null, code: null }));
      return { ...payload(), outcomes, written: outcomes.length, failed: 0, perio: null, checkout: null };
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
  server.sends = [];
  server.saveScript = [];
  server.saveAttempts = [];
  server.sendGate = null;
  server.sendRefuse = false;
  server.noVisit = false;
  server.failOpens = 0;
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


// ─────────────────────────────────────────────────────────────────────────────
// Send
// ─────────────────────────────────────────────────────────────────────────────

/** A visit whose note is already staged, and current, from the stored findings. */
function visitWithStagedNote(findings = "Stored words"): HygVisitRow {
  const slip: HygSlip = {
    ...emptySlip(),
    visitType: "adult_prophy_recall",
    visitTypeSource: "manual",
    hygieneFindings: findings,
  };
  const note: StagedWrite = {
    id: "staged-note",
    kind: "note",
    state: "Staged",
    title: "Visit note",
    summary: "Composed from the stored slip",
    preview: [findingsLine(slip)],
    previewFingerprint: "fp-note-stored",
    errorMessage: null,
    writtenRef: null,
    stagedBy: "hygienist@carein.ai",
    stagedAt: "2026-09-08T13:10:00.000Z",
    sentBy: null,
    sentAt: null,
    updatedAt: "2026-09-08T13:10:00.000Z",
  };
  return { ...baseVisit(slip), stagedWrites: [note] };
}

/** What an untouched page sends for that note — the request, whole. */
const UNTOUCHED_SEND = ["roland", 900001, "2026-09-08", [{ kind: "note", previewFingerprint: "fp-note-stored" }]];

/** Type in the Patient concerns box and leave it — an answer this mock's note does not print. */
async function typeConcerns(text: string) {
  const box = (await screen.findByTestId("hyg-slip-concerns")) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: text } });
  fireEvent.blur(box, { target: { value: text } });
}

describe("Send, right after an edit", () => {
  it("an untouched page sends exactly as before: the confirm opens at once, nothing is saved, the request is unchanged", async () => {
    server.visit = visitWithStagedNote();
    renderVisit();
    const sendAll = (await screen.findByTestId("hyg-send-all")) as HTMLButtonElement;
    expect(sendAll.disabled).toBe(false);
    fireEvent.click(sendAll);
    // In the SAME tick — no waiting on anything.
    expect(screen.getByTestId("hyg-confirm-send")).toBeTruthy();
    expect(screen.getByTestId("hyg-confirm-send-body").textContent).toContain("Findings: Stored words");
    fireEvent.click(screen.getByTestId("hyg-confirm-send-accept"));
    await waitFor(() => expect(server.sends.length).toBe(1));
    await settle();
    expect(actions()).toEqual(["sendVisit"]);
    expect(server.sends[0]).toEqual(UNTOUCHED_SEND);
  });

  it("an edit followed immediately by Send is stored FIRST: the unit shows out of date, no confirm opens, and no send request is made", async () => {
    server.visit = visitWithStagedNote();
    renderVisit();
    await screen.findByTestId("hyg-send-all");
    await typeFindings("New words she just typed");
    // Inside the 800 ms debounce: on screen, not stored, and the note still reads current.
    expect(stored()).toBe("Stored words");
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();

    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]));
    await settle();

    // Her edit is stored, and the server's answer says the staged note no longer matches.
    expect(stored()).toBe("New words she just typed");
    expect(screen.getByTestId("hyg-stale-note").textContent).toMatch(/Out of date — an answer it prints changed/);
    // No confirm for words that no longer match, and the Send is held.
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
    expect((screen.getByTestId("hyg-send-all") as HTMLButtonElement).disabled).toBe(true);
    // Nothing was sent — not even asked for.
    expect(server.sends).toEqual([]);
    expect(actions()).toEqual(["saveSlip"]);

    // The cancelled debounce does not save again or open anything later.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    await settle();
    expect(actions()).toEqual(["saveSlip"]);
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
  });

  it("an edit that leaves the staged unit current: stored first, then the confirm, and the request is the untouched page's", async () => {
    server.visit = visitWithStagedNote();
    renderVisit();
    await screen.findByTestId("hyg-send-all");
    await typeConcerns("A synthetic concern");
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    // The confirm waits for the save, then opens from the rows as they are after it.
    const accept = await screen.findByTestId("hyg-confirm-send-accept");
    expect(actions()).toEqual(["saveSlip"]);
    expect((server.visit as HygVisitRow).slip.patientConcerns).toBe("A synthetic concern");
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
    expect(screen.getByTestId("hyg-confirm-send-body").textContent).toContain("Findings: Stored words");

    fireEvent.click(accept);
    await waitFor(() => expect(server.sends.length).toBe(1));
    await settle();
    expect(actions()).toEqual(["saveSlip", "sendVisit"]);
    expect(server.sends[0]).toEqual(UNTOUCHED_SEND);
  });

  it("a save that fails refuses the send: the page's own error, no confirm, nothing sent — and the edit is kept", async () => {
    server.visit = visitWithStagedNote();
    renderVisit();
    await screen.findByTestId("hyg-send-all");
    await typeFindings("Words that will not save");
    server.failSaves = 1;
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]));
    await settle();

    expect(screen.getByTestId("hyg-visit-inline-error").textContent).toContain("CareIN could not save the slip");
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
    expect(server.sends).toEqual([]);
    expect(stored()).toBe("Stored words");
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("Words that will not save");

    // Send again: the edit was kept, so it is stored now — and the note is out of date, not sent.
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await waitFor(() => expect(stored()).toBe("Words that will not save"));
    await settle();
    expect(screen.getByTestId("hyg-stale-note")).toBeTruthy();
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
    expect(server.sends).toEqual([]);
  });

  it("a save already in flight is waited for before the confirm can open", async () => {
    let open: () => void = () => {};
    server.visit = visitWithStagedNote();
    server.saveGate = new Promise<void>((resolve) => (open = resolve));
    renderVisit();
    await screen.findByTestId("hyg-send-all");
    await typeConcerns("A synthetic concern");
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]), { timeout: 3000 });

    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await settle();
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();

    open();
    await screen.findByTestId("hyg-confirm-send-accept");
    expect(actions()).toEqual(["saveSlip"]);
    expect(server.sends).toEqual([]);
  });

  it("at the confirm: an edit that landed while it was open is stored before the send, and the server's refusal is shown", async () => {
    server.visit = visitWithStagedNote();
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-send-all"));
    const accept = screen.getByTestId("hyg-confirm-send-accept");
    // Words arrive in the box while the confirm is open (dictation can do this).
    await typeFindings("Words that arrived late");
    fireEvent.click(accept);
    await waitFor(() => expect(server.calls).toContain("sendVisit"));
    await settle();

    // Stored first, then asked — and the server refused, because the note no longer matches.
    expect(actions().slice(0, 2)).toEqual(["saveSlip", "sendVisit"]);
    expect(stored()).toBe("Words that arrived late");
    expect((server.visit as HygVisitRow).stagedWrites[0].state).toBe("Staged");
    expect((await screen.findByTestId("hyg-send-refused")).textContent).toMatch(/Nothing was sent/);
  });

  it("at the confirm: a save that fails sends nothing", async () => {
    server.visit = visitWithStagedNote();
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-send-all"));
    const accept = screen.getByTestId("hyg-confirm-send-accept");
    await typeFindings("Words that will not save");
    server.failSaves = 1;
    fireEvent.click(accept);
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]));
    await settle();
    expect(server.sends).toEqual([]);
    expect(screen.getByTestId("hyg-visit-inline-error").textContent).toContain("CareIN could not save the slip");
    expect((server.visit as HygVisitRow).stagedWrites[0].state).toBe("Staged");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Never an older slip over a newer one
// ─────────────────────────────────────────────────────────────────────────────
//
// The debounce does not wait for a save in flight, so two saves can be out at
// once. THE INVARIANT: Stage and Send never send a slip older than the newest
// one she has typed — so never older than one the page has already sent or the
// server has already stored.

/** A save that stays out until the test fails it — a request that times out late. */
function slowSaveThatFails(): { fail: () => void; step: { gate: Promise<void>; fail: true } } {
  let fail: () => void = () => {};
  const gate = new Promise<void>((resolve) => (fail = resolve));
  return { fail, step: { gate, fail: true } };
}

describe("an older save that fails after a newer one was stored", () => {
  it("(a) Stage: the old slip is NOT sent again — the server keeps the newer slip and the staged words are its words", async () => {
    const a = slowSaveThatFails();
    server.saveScript = [a.step, {}];
    renderVisit();
    // A: typed, its autosave goes out and is slow.
    await typeFindings("A words");
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]), { timeout: 3000 });
    // B: typed while A is out. Its autosave waits behind A — one save at a
    // time (fix/hyg-slip-save-hardening) — and is stored once A has settled.
    await typeFindings("B words");
    // A fails (the client's timeout); then B is stored.
    a.fail();
    await waitFor(() => expect(stored()).toBe("B words"), { timeout: 3000 });
    await settle();
    expect(stored()).toBe("B words");
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("B words");

    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();

    // No third save: A is older than what the server holds, and is never sent again.
    expect(server.saveAttempts.map((slip) => slip.hygieneFindings)).toEqual(["A words", "B words"]);
    expect(actions()).toEqual(["saveSlip", "saveSlip", "stageWrite"]);
    expect(stored()).toBe("B words");
    expect(stagedNote()?.preview).toEqual(["Findings: B words"]);
    expect(screen.queryByTestId("hyg-stale-note")).toBeNull();
  });

  it("(b) Send: no save of the old slip; the confirm opens for the rows as the newer slip left them", async () => {
    const a = slowSaveThatFails();
    server.visit = visitWithStagedNote();
    server.saveScript = [a.step, {}];
    renderVisit();
    await screen.findByTestId("hyg-send-all");
    await typeConcerns("A concern");
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]), { timeout: 3000 });
    await typeConcerns("B concern");
    // B waits behind A (one save at a time); A fails, then B is stored.
    a.fail();
    await waitFor(() => expect((server.visit as HygVisitRow).slip.patientConcerns).toBe("B concern"), { timeout: 3000 });
    await settle();

    fireEvent.click(screen.getByTestId("hyg-send-all"));
    const accept = await screen.findByTestId("hyg-confirm-send-accept");
    await settle();
    expect(server.saveAttempts.map((slip) => slip.patientConcerns)).toEqual(["A concern", "B concern"]);
    expect((server.visit as HygVisitRow).slip.patientConcerns).toBe("B concern");
    expect(screen.getByTestId("hyg-confirm-send-body").textContent).toContain("Findings: Stored words");

    fireEvent.click(accept);
    await waitFor(() => expect(server.sends.length).toBe(1));
    await settle();
    expect(actions()).toEqual(["saveSlip", "saveSlip", "sendVisit"]);
    expect(server.sends[0]).toEqual(UNTOUCHED_SEND);
    expect((server.visit as HygVisitRow).slip.patientConcerns).toBe("B concern");
  });

  it("(a2) the NEWER save failing too: Stage stores the newest slip, never the older one", async () => {
    const a = slowSaveThatFails();
    server.saveScript = [a.step, { fail: true }];
    renderVisit();
    await typeFindings("A words");
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]), { timeout: 3000 });
    await typeFindings("B words");
    // B waits behind A (one save at a time); A fails, then B is sent and fails too.
    a.fail();
    await waitFor(() => expect(actions()).toEqual(["saveSlip", "saveSlip"]), { timeout: 3000 });
    await settle();
    expect(stored()).toBe("");

    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(server.saveAttempts.map((slip) => slip.hygieneFindings)).toEqual(["A words", "B words", "B words"]);
    expect(stagedNote()?.preview).toEqual(["Findings: B words"]);
  });

  it("(e) a page action's own slip save failing late does not put the old slip back in line", async () => {
    // The routing slip is staged, so there is something to take off the list.
    const a = slowSaveThatFails();
    const base = visitWithStagedNote("");
    server.visit = { ...base, stagedWrites: [{ ...base.stagedWrites[0], id: "staged-router", kind: "router", preview: ["Findings: "] }] };
    server.saveScript = [a.step, {}];
    renderVisit();
    await screen.findByTestId("hyg-unstage-router");
    // A is typed and, inside the debounce, she takes the slip off the list: the
    // action stores A first — slowly.
    await typeFindings("A words");
    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(actions()).toEqual(["saveSlip"]));
    // B is typed while that save is out; its own autosave waits behind it
    // (one save at a time).
    await typeFindings("B words");
    // The action's save of A fails afterwards; the action itself still runs,
    // and B is then stored by its own autosave.
    a.fail();
    await waitFor(() => expect(server.calls).toContain("unstageWrite"));
    await waitFor(() => expect(stored()).toBe("B words"), { timeout: 3000 });
    await settle();

    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(server.saveAttempts.map((slip) => slip.hygieneFindings)).toEqual(["A words", "B words"]);
    expect(stored()).toBe("B words");
    expect(stagedNote()?.preview).toEqual(["Findings: B words"]);

    // The draft was not replaced by the action's answer: the next edit's save
    // still carries B's findings (the Findings box itself is uncontrolled).
    await typeConcerns("A later concern");
    await waitFor(() => expect((server.visit as HygVisitRow).slip.patientConcerns).toBe("A later concern"), {
      timeout: 3000,
    });
    expect(stored()).toBe("B words");
  });
});

describe("when the screen is reloaded from the server", () => {
  it("(d) a failed autosave, then a send refusal reloads the page, then Stage: nothing stale is saved over what the screen shows", async () => {
    let answer: () => void = () => {};
    server.visit = visitWithStagedNote();
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-send-all"));
    // The send goes out and is slow; the server will refuse it.
    server.sendGate = new Promise<void>((resolve) => (answer = resolve));
    server.sendRefuse = true;
    fireEvent.click(screen.getByTestId("hyg-confirm-send-accept"));
    await waitFor(() => expect(server.calls).toContain("sendVisit"));

    // Words arrive while the send is out, and their autosave FAILS.
    server.failSaves = 1;
    await typeFindings("Words whose save failed");
    await waitFor(() => expect(actions()).toEqual(["sendVisit", "saveSlip"]), { timeout: 3000 });
    await settle();
    expect(stored()).toBe("Stored words");

    // The refusal arrives: the page re-reads the visit and the screen is the server's again.
    const reads = server.calls.filter((c) => c === "fetchVisit").length;
    answer();
    await waitFor(() => expect(server.calls.filter((c) => c === "fetchVisit").length).toBe(reads + 1));
    await settle();
    expect((await screen.findByTestId("hyg-send-refused")).textContent).toMatch(/Nothing was sent/);

    // Stage the routing slip: what is staged is what the reloaded screen shows.
    fireEvent.click(await screen.findByTestId("hyg-stage-router"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(actions()).toEqual(["sendVisit", "saveSlip", "stageWrite"]);
    expect(stored()).toBe("Stored words");
    const router = (server.visit as HygVisitRow).stagedWrites.find((w) => w.kind === "router");
    expect(router?.preview).toEqual(["Findings: Stored words"]);
  });
});

describe("a page whose edits are all stored", () => {
  it("F2: after an autosave has finished, Send opens the confirm in the same tick, with no extra save", async () => {
    server.visit = visitWithStagedNote();
    renderVisit();
    await screen.findByTestId("hyg-send-all");
    await typeConcerns("A synthetic concern");
    await waitFor(() => expect((server.visit as HygVisitRow).slip.patientConcerns).toBe("A synthetic concern"), {
      timeout: 3000,
    });
    await settle();
    expect(actions()).toEqual(["saveSlip"]);

    fireEvent.click(screen.getByTestId("hyg-send-all"));
    // In the SAME tick — nothing is waiting, so nothing is waited for.
    expect(screen.getByTestId("hyg-confirm-send")).toBeTruthy();
    fireEvent.click(screen.getByTestId("hyg-confirm-send-accept"));
    await waitFor(() => expect(server.sends.length).toBe(1));
    await settle();
    expect(actions()).toEqual(["saveSlip", "sendVisit"]);
    expect(server.sends[0]).toEqual(UNTOUCHED_SEND);
  });

  it("F2: after an autosave has finished, Stage saves nothing more", async () => {
    renderVisit();
    await typeFindings("Stored by the autosave");
    await waitFor(() => expect(stored()).toBe("Stored by the autosave"), { timeout: 3000 });
    await settle();
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(actions()).toEqual(["saveSlip", "stageWrite"]);
  });
});

describe("a flush that is rejected", () => {
  it("F3: the visit cannot be started — Stage is refused with the page's own error, nothing is staged, and the next Stage stores her edit", async () => {
    server.noVisit = true;
    server.failOpens = 1;
    renderVisit();
    await typeFindings("Typed before the visit existed");
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("openVisit"));
    await settle();

    expect(screen.getByTestId("hyg-visit-inline-error").textContent).toContain("CareIN could not start the visit");
    expect(actions()).toEqual([]);
    // Nothing is stuck: the button answers again, and her words are still on screen.
    expect((screen.getByTestId("hyg-stage-note") as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("Typed before the visit existed");

    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite"));
    await settle();
    expect(actions()).toEqual(["saveSlip", "stageWrite"]);
    expect(stagedNote()?.preview).toEqual(["Findings: Typed before the visit existed"]);
  });
});

