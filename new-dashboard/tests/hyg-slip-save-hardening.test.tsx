/**
 * The visit page's slip saves, hardened (fix/hyg-slip-save-hardening).
 *
 * The server keeps whichever slip save it processes LAST. So the page must
 * never have two out at once, must never send an older slip once a newer one
 * exists, must never let an action run over an edit it could not store, and
 * must never carry anything from one visit into the next.
 *
 *   1. ONE AT A TIME: every slip save on the page goes through one queue. A save
 *      starts only after the one before it settled, and sends the NEWEST unsaved
 *      slip at the moment it starts.
 *   2. A failed autosave is never dropped: a tray action (run) and the ortho send
 *      store it first, and refuse when that store fails.
 *   3. A held SRP edit (SRP, no quad yet) refuses Stage and Send, in words.
 *   4. Switching visits resets the save state at once; a visit-1 save in flight
 *      finishes against visit 1 and is not adopted into visit 2.
 *   5. The banner and the "Not saved yet" marker tell the truth.
 *   6. "Start the visit" refused (409/422) on Stage is said on the card.
 *   7. A page with nothing pending sends the same requests, in the same tick.
 *
 * NO NETWORK, NO BACKEND, NO PHI — the words below are synthetic; the patient
 * is the Roland fixture (12827).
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
import { emptyOrthoScreening } from "@shared/hyg/orthoScreening";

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

type SaveStep = { gate?: Promise<void>; fail?: boolean; throwPlain?: boolean };

const server = vi.hoisted(() => ({
  /** The stored visit row per appointment number; null = not started yet. */
  visits: {} as Record<number, unknown>,
  /** Every hyg API call, in order: "name:aptNum". */
  calls: [] as string[],
  /** Slip save lifecycle, in order: "start:<apt>:<findings>" / "end:<apt>:<findings>" / "fail:…". */
  saveEvents: [] as string[],
  /** Per-call saveSlip behaviour, consumed in call order. */
  saveScript: [] as SaveStep[],
  /** When > 0, that many saveSlip calls fail (after any script step). */
  failSaves: 0,
  /** openVisit refusals, consumed in call order. */
  openRefusals: [] as Array<{ status: number; code: string; message: string }>,
  /** fetchVisit waits for this, per appointment. */
  fetchGates: {} as Record<number, Promise<void>>,
  checkoutEnabled: false,
  /** When set, unstageWrite reads the visit, waits for this, then answers with the slip it READ. */
  actionGate: null as null | Promise<void>,
  /** When set, sendOrthoScreening waits for this. */
  orthoGate: null as null | Promise<void>,
  /** When set, sendVisit waits for this and then refuses the send (409). */
  sendRefuseGate: null as null | Promise<void>,
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  getCheckoutHandoff: vi.fn(async () => null),
  claimCheckout: vi.fn(),
  recordCheckoutOutcome: vi.fn(),
}));

function appointment(aptNum: number): HygAppointment {
  return {
    aptNum,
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
}

function slipWith(findings: string, extra: Partial<HygSlip> = {}): HygSlip {
  return { ...emptySlip(), visitType: "adult_prophy_recall", visitTypeSource: "manual", hygieneFindings: findings, ...extra };
}

function staged(kind: StagedWrite["kind"], findings: string): StagedWrite {
  return {
    id: `staged-${kind}`,
    kind,
    state: "Staged",
    title: kind === "note" ? "Visit note" : "Routing slip",
    summary: "Composed from the stored slip",
    preview: [`Findings: ${findings}`],
    previewFingerprint: `fp-${kind}-${findings}`,
    errorMessage: null,
    writtenRef: null,
    stagedBy: "hygienist@carein.ai",
    stagedAt: "2026-09-08T13:10:00.000Z",
    sentBy: null,
    sentAt: null,
    updatedAt: "2026-09-08T13:10:00.000Z",
  };
}

function visitRow(aptNum: number, slip: HygSlip, stagedWrites: StagedWrite[] = []): HygVisitRow {
  return {
    visitId: `visit-${aptNum}`,
    office: "roland",
    aptNum,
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

vi.mock("@/features/hyg/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/hyg/api")>();
  const row = (aptNum: number) => server.visits[aptNum] as HygVisitRow;
  const payload = (aptNum: number) => ({
    success: true as const,
    visit: row(aptNum),
    recordsNeeded: [],
    handoffCategory: "Other" as const,
    doctorOptions: ["Drew Example"],
  });
  return {
    ...real,
    fetchVisit: vi.fn(async (office: string, aptNum: number, date: string) => {
      server.calls.push(`fetchVisit:${aptNum}`);
      const gate = server.fetchGates[aptNum];
      if (gate) await gate;
      return {
        success: true as const,
        office: office as "roland",
        officeName: "Roland Family Dental",
        date,
        appointment: appointment(aptNum),
        flagSources: { premed: "od" as const },
        visit: (server.visits[aptNum] ?? null) as HygVisitRow | null,
        recordsNeeded: [],
        handoffCategory: "Other" as const,
        doctorOptions: ["Drew Example"],
        checkoutEnabled: server.checkoutEnabled,
      };
    }),
    openVisit: vi.fn(async (_o: string, aptNum: number) => {
      server.calls.push(`openVisit:${aptNum}`);
      const refusal = server.openRefusals.shift();
      if (refusal) throw new real.HygApiError(refusal.message, refusal.status, refusal.code);
      if (!server.visits[aptNum]) server.visits[aptNum] = visitRow(aptNum, emptySlip());
      return payload(aptNum);
    }),
    saveSlip: vi.fn(async (_o: string, aptNum: number, slip: HygSlip) => {
      server.calls.push(`saveSlip:${aptNum}`);
      const tag = `${aptNum}:${slip.hygieneFindings}`;
      server.saveEvents.push(`start:${tag}`);
      const step = server.saveScript.shift();
      if (step?.gate) await step.gate;
      if (step?.throwPlain) throw new Error("not a HygApiError");
      if (step?.fail) {
        server.saveEvents.push(`fail:${tag}`);
        throw new real.HygApiError("CareIN did not answer in time", 0, "TIMEOUT");
      }
      if (server.failSaves > 0) {
        server.failSaves -= 1;
        server.saveEvents.push(`fail:${tag}`);
        throw new real.HygApiError("CareIN could not save the slip", 503, "SAVE_FAILED");
      }
      // THE SERVER KEEPS WHICHEVER IT PROCESSES LAST.
      server.visits[aptNum] = { ...row(aptNum), slip };
      server.saveEvents.push(`end:${tag}`);
      return payload(aptNum);
    }),
    stageWrite: vi.fn(async (_o: string, aptNum: number, kind: StagedWrite["kind"]) => {
      server.calls.push(`stageWrite:${aptNum}`);
      const visit = row(aptNum);
      server.visits[aptNum] = {
        ...visit,
        stagedWrites: [...visit.stagedWrites.filter((w) => w.kind !== kind), staged(kind, visit.slip.hygieneFindings)],
      };
      return payload(aptNum);
    }),
    unstageWrite: vi.fn(async (_o: string, aptNum: number, kind: StagedWrite["kind"]) => {
      server.calls.push(`unstageWrite:${aptNum}`);
      // The slip this action will answer with is the one stored when it was READ.
      const read = row(aptNum).slip;
      if (server.actionGate) await server.actionGate;
      const visit = row(aptNum);
      server.visits[aptNum] = { ...visit, stagedWrites: visit.stagedWrites.filter((w) => w.kind !== kind) };
      return { ...payload(aptNum), visit: { ...row(aptNum), slip: read } };
    }),
    sendVisit: vi.fn(async (_o: string, aptNum: number) => {
      server.calls.push(`sendVisit:${aptNum}`);
      if (server.sendRefuseGate) {
        await server.sendRefuseGate;
        throw new real.HygApiError("Something changed after staging. Nothing was sent.", 409, "PREVIEW_CHANGED");
      }
      return { ...payload(aptNum), outcomes: [], written: 0, failed: 0, perio: null, checkout: null };
    }),
    sendOrthoScreening: vi.fn(async (_o: string, aptNum: number) => {
      server.calls.push(`sendOrthoScreening:${aptNum}`);
      // The slip this send answers with is the one stored when it was READ.
      const read = row(aptNum).slip;
      if (server.orthoGate) await server.orthoGate;
      server.visits[aptNum] = {
        ...row(aptNum),
        orthoSend: { caseId: "8f3c1d20-0000-4000-8000-0000000000aa", sentAt: "2026-09-08T14:42:00.000Z", sentBy: "hygienist@carein.ai" },
      };
      return { ...payload(aptNum), visit: { ...row(aptNum), slip: read }, alreadySent: false };
    }),
    alertCheckout: vi.fn(async (_o: string, aptNum: number) => {
      server.calls.push(`alertCheckout:${aptNum}`);
      server.visits[aptNum] = {
        ...row(aptNum),
        checkoutSend: {
          handoffId: "5d2a7e10-0000-4000-8000-0000000000c1",
          sentAt: "2026-09-08T14:42:00.000Z",
          sentBy: "hygienist@carein.ai",
          finalAt: null,
        },
      };
      return { ...payload(aptNum), alreadySent: false };
    }),
    fetchPerioSend: vi.fn(async () => {
      throw new real.HygApiError("CareIN could not be reached", 0, null);
    }),
    fetchPerio: vi.fn(async () => {
      throw new real.HygApiError("CareIN could not be reached", 0, null);
    }),
    fetchExistingTx: vi.fn(async () => {
      throw new real.HygApiError("CareIN could not be reached", 0, null);
    }),
  };
});

import HygVisit from "@/pages/hyg/HygVisit";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { TooltipProvider } from "@/components/ui/tooltip";
import * as hygApi from "@/features/hyg/api";

beforeEach(() => {
  server.visits = { 900001: visitRow(900001, slipWith("")) };
  server.calls = [];
  server.saveEvents = [];
  server.saveScript = [];
  server.failSaves = 0;
  server.openRefusals = [];
  server.fetchGates = {};
  server.checkoutEnabled = false;
  server.actionGate = null;
  server.orthoGate = null;
  server.sendRefuseGate = null;
  vi.mocked(hygApi.saveSlip).mockClear();
  vi.mocked(hygApi.stageWrite).mockClear();
  vi.mocked(hygApi.unstageWrite).mockClear();
  vi.mocked(hygApi.sendOrthoScreening).mockClear();
  vi.mocked(hygApi.alertCheckout).mockClear();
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

const PATH = (aptNum: number) => `/hyg/visit/${aptNum}?office=roland&date=2026-09-08`;

function renderVisit(aptNum = 900001) {
  const memory = memoryLocation({ path: PATH(aptNum), record: true });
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
  return memory;
}

async function typeConcerns(text: string) {
  const box = (await screen.findByTestId("hyg-slip-concerns")) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: text } });
  fireEvent.blur(box, { target: { value: text } });
}

async function typeFindings(text: string) {
  const box = (await screen.findByTestId("hyg-slip-findings")) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: text } });
  fireEvent.blur(box, { target: { value: text } });
}

function gate(): { open: () => void; promise: Promise<void> } {
  let open: () => void = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { open, promise };
}

const stored = (aptNum = 900001) => (server.visits[aptNum] as HygVisitRow).slip.hygieneFindings;
const actions = () => server.calls.filter((c) => !c.startsWith("fetchVisit") && !c.startsWith("openVisit"));
const waitDebounce = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });

// ─────────────────────────────────────────────────────────────────────────────
// 1. One at a time, newest first
// ─────────────────────────────────────────────────────────────────────────────

describe("1: slip saves go one at a time, and send the newest slip", () => {
  it("a newer autosave waits for the older one to settle — so the server can never end on the older slip", async () => {
    const a = gate();
    server.saveScript = [{ gate: a.promise }, {}];
    renderVisit();
    await typeFindings("A words");
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:A words"]), { timeout: 3000 });
    // B is typed while A is out, and its debounce fires.
    await typeFindings("B words");
    await waitDebounce();
    await settle();
    // B has NOT been sent while A is out.
    expect(server.saveEvents).toEqual(["start:900001:A words"]);

    a.open();
    await waitFor(() => expect(stored()).toBe("B words"), { timeout: 3000 });
    await settle();
    // In order, never overlapping — and the server holds the newest slip.
    expect(server.saveEvents).toEqual([
      "start:900001:A words",
      "end:900001:A words",
      "start:900001:B words",
      "end:900001:B words",
    ]);
    expect(stored()).toBe("B words");
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("B words");
  });

  it("coalesces: a queued save sends the NEWEST slip when it starts, never an older one", async () => {
    const a = gate();
    server.saveScript = [{ gate: a.promise }];
    renderVisit();
    await typeFindings("A words");
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:A words"]), { timeout: 3000 });
    await typeFindings("B words");
    await waitDebounce();
    await typeFindings("C words");
    await waitDebounce();
    await settle();

    a.open();
    await waitFor(() => expect(stored()).toBe("C words"), { timeout: 3000 });
    await settle();
    // B was never sent: by the time a save could start, C was the newest.
    expect(vi.mocked(hygApi.saveSlip).mock.calls.map((c) => (c[2] as HygSlip).hygieneFindings)).toEqual([
      "A words",
      "C words",
    ]);
  });

  it("a debounced save and Stage's own store never overlap: Stage waits for every queued save", async () => {
    const a = gate();
    server.saveScript = [{ gate: a.promise }, {}];
    renderVisit();
    await typeFindings("A words");
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:A words"]), { timeout: 3000 });
    await typeFindings("B words");
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await settle();
    expect(server.saveEvents).toEqual(["start:900001:A words"]);
    expect(actions()).toEqual(["saveSlip:900001"]);

    a.open();
    await waitFor(() => expect(server.calls).toContain("stageWrite:900001"));
    await settle();
    expect(actions()).toEqual(["saveSlip:900001", "saveSlip:900001", "stageWrite:900001"]);
    expect(stored()).toBe("B words");
    const note = (server.visits[900001] as HygVisitRow).stagedWrites.find((w) => w.kind === "note");
    expect(note?.preview).toEqual(["Findings: B words"]);
  });

  it("the checkout alert waits for every queued save, not only the last one out", async () => {
    server.checkoutEnabled = true;
    const a = gate();
    server.saveScript = [{ gate: a.promise }, {}];
    renderVisit();
    await typeFindings("A words");
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:A words"]), { timeout: 3000 });
    await typeFindings("B words");
    fireEvent.click(await screen.findByTestId("checkout-alert-button"));
    await settle();
    expect(server.calls).not.toContain("alertCheckout:900001");

    a.open();
    await screen.findByTestId("checkout-alerted");
    expect(actions()).toEqual(["saveSlip:900001", "saveSlip:900001", "alertCheckout:900001"]);
    expect(stored()).toBe("B words");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. A failed autosave is never silently dropped
// ─────────────────────────────────────────────────────────────────────────────

/** A visit whose routing slip is staged, so the tray offers "take it off" (a run() action). */
function withStagedRouter(findings = "") {
  server.visits[900001] = visitRow(900001, slipWith(findings), [staged("router", findings)]);
}

describe("2: a tray action and the ortho send store a failed autosave first", () => {
  it("run(): the edit whose autosave failed is stored BEFORE the action, and stays on screen", async () => {
    withStagedRouter();
    server.failSaves = 1;
    renderVisit();
    await screen.findByTestId("hyg-unstage-router");
    await typeFindings("Words whose autosave failed");
    await waitFor(() => expect(server.saveEvents).toContain("fail:900001:Words whose autosave failed"), {
      timeout: 3000,
    });
    await settle();

    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(server.calls).toContain("unstageWrite:900001"));
    await settle();
    expect(actions()).toEqual(["saveSlip:900001", "saveSlip:900001", "unstageWrite:900001"]);
    expect(stored()).toBe("Words whose autosave failed");
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe(
      "Words whose autosave failed",
    );
  });

  it("run(): when that store fails too, the action STILL runs — but the draft is not replaced; banner and marker stay", async () => {
    // PM ruling, fix round 1: run()'s actions do not read the slip.
    withStagedRouter();
    server.failSaves = 2;
    renderVisit();
    await screen.findByTestId("hyg-unstage-router");
    await typeFindings("Words that will not save");
    await waitFor(() => expect(server.saveEvents).toContain("fail:900001:Words that will not save"), {
      timeout: 3000,
    });
    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(server.calls).toContain("unstageWrite:900001"));
    await settle();
    expect(actions()).toEqual(["saveSlip:900001", "saveSlip:900001", "unstageWrite:900001"]);
    // The action landed…
    expect(screen.queryByTestId("hyg-unstage-router")).toBeNull();
    // …but her unsaved words are still on screen, and still said to be unsaved.
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("Words that will not save");
    expect(screen.getByTestId("hyg-visit-inline-error").textContent).toContain("CareIN could not save the slip");
    expect(screen.getByTestId("hyg-visit-not-saved").textContent).toBe("Not saved yet");
    // …and still waiting to be stored: the next Stage stores them first.
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite:900001"));
    await settle();
    expect(stored()).toBe("Words that will not save");
    expect(screen.queryByTestId("hyg-visit-not-saved")).toBeNull();
  });

  it("F2 run(): an edit typed while the action's store was out is never replaced by the action's slower answer", async () => {
    withStagedRouter();
    const a = gate();
    const action = gate();
    server.saveScript = [{ gate: a.promise }, {}];
    server.actionGate = action.promise;
    renderVisit();
    await screen.findByTestId("hyg-unstage-router");
    await typeFindings("A words");
    fireEvent.click(screen.getByTestId("hyg-unstage-router"));
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:A words"]));
    // B is typed while the action's store of A is out; its debounce queues B.
    await typeFindings("B words");
    await waitDebounce();
    a.open();
    // The action reads the visit (holding A) and is slow; B is stored meanwhile.
    await waitFor(() => expect(server.calls).toContain("unstageWrite:900001"));
    await waitFor(() => expect(stored()).toBe("B words"), { timeout: 3000 });
    await settle();
    action.open();
    await waitFor(() => expect(screen.queryByTestId("hyg-unstage-router")).toBeNull());
    await settle();
    // The answer carried A's slip. The draft must keep B: the Findings box is
    // uncontrolled, so the proof is the NEXT edit's save — it must not carry
    // A's findings back over B.
    expect(stored()).toBe("B words");
    await typeConcerns("A later concern");
    await waitFor(() => expect((server.visits[900001] as HygVisitRow).slip.patientConcerns).toBe("A later concern"), {
      timeout: 3000,
    });
    expect(stored()).toBe("B words");
  });

  it("ortho send: the screening tap whose autosave failed is stored before the send", async () => {
    server.failSaves = 1;
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-visit-tab-ortho"));
    fireEvent.click(await screen.findByTestId("ortho-interest-yes"));
    await waitFor(() => expect(server.saveEvents.some((e) => e.startsWith("fail:"))).toBe(true), { timeout: 3000 });
    await settle();

    fireEvent.click(screen.getByTestId("ortho-send"));
    await screen.findByTestId("ortho-sent");
    expect(actions()).toEqual(["saveSlip:900001", "saveSlip:900001", "sendOrthoScreening:900001"]);
    expect((server.visits[900001] as HygVisitRow).slip.orthoScreening?.interest).toBe("yes");
  });

  it("ortho send: when that store fails too, nothing is sent and the button says so", async () => {
    server.failSaves = 2;
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-visit-tab-ortho"));
    fireEvent.click(await screen.findByTestId("ortho-interest-yes"));
    await waitFor(() => expect(server.saveEvents.some((e) => e.startsWith("fail:"))).toBe(true), { timeout: 3000 });
    fireEvent.click(screen.getByTestId("ortho-send"));
    await screen.findByTestId("ortho-send-error");
    await settle();
    expect(server.calls).not.toContain("sendOrthoScreening:900001");
    expect(screen.queryByTestId("ortho-sent")).toBeNull();
    expect(screen.getByTestId("ortho-interest-yes").getAttribute("aria-pressed")).toBe("true");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. A held SRP edit
// ─────────────────────────────────────────────────────────────────────────────

describe("3: a held SRP edit blocks Stage and Send", () => {
  it("Stage refuses in words beside the card, and stages nothing; picking a quad then allows it", async () => {
    renderVisit();
    await screen.findByTestId("hyg-note-fields");
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    await screen.findByTestId("hyg-note-srp-quads-needed");

    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await settle();
    expect(screen.getByTestId("hyg-stage-refused-note").textContent).toContain(
      "Pick the SRP quadrants first, then stage",
    );
    expect(actions()).toEqual([]);

    fireEvent.click(screen.getByTestId("hyg-note-srp-quad-2"));
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite:900001"));
    await settle();
    expect(actions()).toEqual(["saveSlip:900001", "stageWrite:900001"]);
    expect((server.visits[900001] as HygVisitRow).slip).toMatchObject({ visitType: "srp", srpQuads: [2] });
    expect(screen.queryByTestId("hyg-stage-refused-note")).toBeNull();
  });

  it("Send refuses in words, opens no confirm and sends nothing; picking a quad then allows it", async () => {
    server.visits[900001] = visitRow(900001, slipWith("Stored words"), [staged("note", "Stored words")]);
    renderVisit();
    await screen.findByTestId("hyg-send-all");
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    await screen.findByTestId("hyg-note-srp-quads-needed");

    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await settle();
    expect(screen.getByTestId("hyg-send-refused").textContent).toContain("Pick the SRP quadrants first, then send");
    expect(screen.queryByTestId("hyg-confirm-send")).toBeNull();
    expect(actions()).toEqual([]);

    fireEvent.click(screen.getByTestId("hyg-note-srp-quad-3"));
    expect(screen.queryByTestId("hyg-send-refused")).toBeNull();
    fireEvent.click(screen.getByTestId("hyg-send-all"));
    await screen.findByTestId("hyg-confirm-send-accept");
    expect(actions()).toEqual(["saveSlip:900001"]);
    expect((server.visits[900001] as HygVisitRow).slip).toMatchObject({ visitType: "srp", srpQuads: [3] });
  });
});

describe("fix round 1: the hold, everywhere", () => {
  it("F1 ortho send refuses beside its button while an SRP edit is held, and sends once a quad is picked", async () => {
    server.visits[900001] = visitRow(900001, {
      ...slipWith(""),
      orthoScreening: { ...emptyOrthoScreening(), interest: "yes" },
    });
    renderVisit();
    await screen.findByTestId("hyg-note-fields");
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    await screen.findByTestId("hyg-note-srp-quads-needed");
    fireEvent.click(screen.getByTestId("hyg-visit-tab-ortho"));
    // A screening tap after the SRP pick is held with it.
    fireEvent.click(await screen.findByTestId("ortho-interest-maybe"));
    fireEvent.click(screen.getByTestId("ortho-send"));
    await settle();
    expect(screen.getByTestId("ortho-send-error").textContent).toContain(
      "Pick the SRP quadrants first, then send to TC",
    );
    expect(actions()).toEqual([]);

    fireEvent.click(screen.getByTestId("hyg-visit-tab-visit"));
    fireEvent.click(await screen.findByTestId("hyg-note-srp-quad-1"));
    fireEvent.click(screen.getByTestId("hyg-visit-tab-ortho"));
    fireEvent.click(await screen.findByTestId("ortho-send"));
    await screen.findByTestId("ortho-sent");
    expect(actions()).toEqual(["saveSlip:900001", "sendOrthoScreening:900001"]);
    expect((server.visits[900001] as HygVisitRow).slip.orthoScreening?.interest).toBe("maybe");
  });

  it("N1 a hold made while the ortho send was out SURVIVES its answer (the draft is not replaced); Stage refuses until a quad", async () => {
    // Fix round 2 replaced round 1's "the answer clears the hold": with run()'s
    // guard on the ortho send, an SRP pick made during the send stays on screen.
    server.visits[900001] = visitRow(900001, {
      ...slipWith("Stored words"),
      orthoScreening: { ...emptyOrthoScreening(), interest: "yes" },
    });
    const ortho = gate();
    server.orthoGate = ortho.promise;
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-visit-tab-ortho"));
    fireEvent.click(await screen.findByTestId("ortho-send"));
    await waitFor(() => expect(server.calls).toContain("sendOrthoScreening:900001"));
    fireEvent.click(screen.getByTestId("hyg-visit-tab-visit"));
    fireEvent.click(await screen.findByTestId("hyg-note-type-srp"));
    ortho.open();
    await settle();
    expect(screen.getByTestId("hyg-note-srp-quads-needed")).toBeTruthy();
    expect(screen.getByTestId("hyg-visit-not-saved")).toBeTruthy();
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await settle();
    expect(screen.getByTestId("hyg-stage-refused-note").textContent).toContain("Pick the SRP quadrants first");
    fireEvent.click(screen.getByTestId("hyg-note-srp-quad-2"));
    expect(screen.queryByTestId("hyg-stage-refused-note")).toBeNull();
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite:900001"));
    await settle();
    expect((server.visits[900001] as HygVisitRow).slip).toMatchObject({ visitType: "srp", srpQuads: [2] });
  });

  it("N1 an edit typed while the ortho send was out is not replaced by its answer; Sent is still shown", async () => {
    server.visits[900001] = visitRow(900001, {
      ...slipWith("Stored words"),
      orthoScreening: { ...emptyOrthoScreening(), interest: "yes" },
    });
    const ortho = gate();
    server.orthoGate = ortho.promise;
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-visit-tab-ortho"));
    fireEvent.click(await screen.findByTestId("ortho-send"));
    await waitFor(() => expect(server.calls).toContain("sendOrthoScreening:900001"));
    fireEvent.click(screen.getByTestId("hyg-visit-tab-visit"));
    await typeFindings("Typed during the send");
    await waitFor(() => expect(stored()).toBe("Typed during the send"), { timeout: 3000 });
    ortho.open();
    await waitFor(() => expect(screen.getByTestId("hyg-visit-tab-ortho").textContent).toMatch(/Sent/));
    await settle();
    // The next edit's save still carries what she typed (the box is uncontrolled).
    await typeConcerns("A later concern");
    await waitFor(() => expect((server.visits[900001] as HygVisitRow).slip.patientConcerns).toBe("A later concern"), {
      timeout: 3000,
    });
    expect(stored()).toBe("Typed during the send");
  });

  it("N2 the checkout alert refuses beside its button while an SRP edit is held; a quad then allows it", async () => {
    server.checkoutEnabled = true;
    renderVisit();
    await screen.findByTestId("hyg-note-fields");
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    fireEvent.click(await screen.findByTestId("checkout-alert-button"));
    await settle();
    expect(screen.getByTestId("checkout-error").textContent).toContain(
      "Pick the SRP quadrants first, then alert checkout",
    );
    expect(actions()).toEqual([]);
    fireEvent.click(screen.getByTestId("hyg-note-srp-quad-1"));
    expect(screen.queryByTestId("checkout-error")).toBeNull();
    fireEvent.click(screen.getByTestId("checkout-alert-button"));
    await screen.findByTestId("checkout-alerted");
    expect(actions()).toEqual(["saveSlip:900001", "alertCheckout:900001"]);
  });

  it("N2 the checkout alert re-checks the hold AFTER its store", async () => {
    server.checkoutEnabled = true;
    const a = gate();
    server.saveScript = [{ gate: a.promise }];
    renderVisit();
    await typeFindings("Typed first");
    fireEvent.click(await screen.findByTestId("checkout-alert-button"));
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:Typed first"]));
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    a.open();
    await settle();
    expect(screen.getByTestId("checkout-error").textContent).toContain(
      "Pick the SRP quadrants first, then alert checkout",
    );
    expect(server.calls).not.toContain("alertCheckout:900001");
  });

  it("N3 a quad tap clears the ortho send's and the checkout alert's hold refusals", async () => {
    server.checkoutEnabled = true;
    server.visits[900001] = visitRow(900001, {
      ...slipWith(""),
      orthoScreening: { ...emptyOrthoScreening(), interest: "yes" },
    });
    renderVisit();
    await screen.findByTestId("hyg-note-fields");
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    fireEvent.click(screen.getByTestId("checkout-alert-button"));
    fireEvent.click(screen.getByTestId("hyg-visit-tab-ortho"));
    fireEvent.click(await screen.findByTestId("ortho-send"));
    await settle();
    expect(screen.getByTestId("ortho-send-error").textContent).toContain("then send to TC");
    expect(screen.getByTestId("checkout-error").textContent).toContain("then alert checkout");
    fireEvent.click(screen.getByTestId("hyg-visit-tab-visit"));
    fireEvent.click(await screen.findByTestId("hyg-note-srp-quad-3"));
    expect(screen.queryByTestId("checkout-error")).toBeNull();
    fireEvent.click(screen.getByTestId("hyg-visit-tab-ortho"));
    await screen.findByTestId("ortho-send");
    expect(screen.queryByTestId("ortho-send-error")).toBeNull();
  });

  it("N3 a server answer that clears the hold (the reload after a refused Send) clears its refusals too", async () => {
    server.checkoutEnabled = true;
    server.visits[900001] = visitRow(900001, slipWith("Stored words"), [staged("note", "Stored words")]);
    const refused = gate();
    server.sendRefuseGate = refused.promise;
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-send-all"));
    fireEvent.click(screen.getByTestId("hyg-confirm-send-accept"));
    await waitFor(() => expect(server.calls).toContain("sendVisit:900001"));
    // While the send is out she picks SRP (held) and tries to alert checkout.
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    fireEvent.click(screen.getByTestId("checkout-alert-button"));
    await settle();
    expect(screen.getByTestId("checkout-error").textContent).toContain("then alert checkout");
    // The send is refused; the page re-reads the visit, which replaces the draft.
    refused.open();
    await waitFor(() => expect(server.calls.filter((c) => c.startsWith("fetchVisit")).length).toBe(2));
    await settle();
    expect(screen.queryByTestId("hyg-note-srp-quads-needed")).toBeNull();
    expect(screen.queryByTestId("checkout-error")).toBeNull();
    expect(screen.queryByTestId("hyg-visit-not-saved")).toBeNull();
  });

  it("F6 Stage re-checks the hold AFTER its store: an SRP pick made while the store was out refuses", async () => {
    const a = gate();
    server.saveScript = [{ gate: a.promise }];
    renderVisit();
    await typeFindings("Typed first");
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:Typed first"]));
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    a.open();
    await settle();
    expect(screen.getByTestId("hyg-stage-refused-note").textContent).toContain(
      "Pick the SRP quadrants first, then stage",
    );
    expect(server.calls).not.toContain("stageWrite:900001");
  });

  it("F6 Send at the confirm re-checks the hold AFTER its store: nothing is sent", async () => {
    server.visits[900001] = visitRow(900001, slipWith("Stored words"), [staged("note", "Stored words")]);
    const a = gate();
    server.saveScript = [{ gate: a.promise }];
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-send-all"));
    const accept = screen.getByTestId("hyg-confirm-send-accept");
    await typeConcerns("Arrived while the confirm was open");
    fireEvent.click(accept);
    await waitFor(() => expect(server.saveEvents.length).toBe(1));
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    a.open();
    await settle();
    expect(server.calls).not.toContain("sendVisit:900001");
    expect((await screen.findByTestId("hyg-send-refused")).textContent).toContain(
      "Pick the SRP quadrants first, then send",
    );
  });

  it("F4a holding an SRP edit does not clear Not saved yet when an earlier save failed", async () => {
    server.failSaves = 1;
    renderVisit();
    await typeFindings("Failed words");
    await waitFor(() => expect(screen.getByTestId("hyg-visit-not-saved")).toBeTruthy(), { timeout: 3000 });
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    await settle();
    expect(screen.getByTestId("hyg-visit-not-saved").textContent).toBe("Not saved yet");
    expect(screen.getByTestId("hyg-visit-save-state").textContent).not.toBe("Saved");
  });

  it("F4a a held edit alone is not shown as Saved", async () => {
    renderVisit();
    await screen.findByTestId("hyg-note-fields");
    await settle();
    expect(screen.getByTestId("hyg-visit-save-state").textContent).toBe("Saved");
    fireEvent.click(screen.getByTestId("hyg-note-type-srp"));
    await settle();
    expect(screen.getByTestId("hyg-visit-save-state").textContent).not.toBe("Saved");
    expect(screen.getByTestId("hyg-visit-not-saved")).toBeTruthy();
    fireEvent.click(screen.getByTestId("hyg-note-srp-quad-4"));
    await waitFor(() => expect(screen.getByTestId("hyg-visit-save-state").textContent).toBe("Saved"), {
      timeout: 3000,
    });
    expect(screen.queryByTestId("hyg-visit-not-saved")).toBeNull();
  });

  it("F3 a save that throws something unexpected never leaves the queue stuck", async () => {
    server.saveScript = [{ throwPlain: true }];
    renderVisit();
    await typeFindings("Throws once");
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:Throws once"]), { timeout: 3000 });
    await settle();
    expect(screen.getByTestId("hyg-visit-not-saved")).toBeTruthy();
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite:900001"));
    await settle();
    expect(stored()).toBe("Throws once");
    expect(screen.getByTestId("hyg-visit-save-state").textContent).toBe("Saved");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Switching visits
// ─────────────────────────────────────────────────────────────────────────────

describe("4: switching visits resets the save state at once", () => {
  it("a visit-1 save in flight finishes against visit 1 and is NOT adopted into visit 2", async () => {
    server.visits[900002] = visitRow(900002, slipWith("Visit two stored"), [staged("note", "Visit two stored")]);
    const a = gate();
    server.saveScript = [{ gate: a.promise }];
    const memory = renderVisit();
    await typeFindings("Visit one words");
    await waitFor(() => expect(server.saveEvents).toEqual(["start:900001:Visit one words"]), { timeout: 3000 });

    act(() => memory.navigate(PATH(900002)));
    // At once: the old visit is off the screen.
    expect(screen.queryByTestId("hyg-slip-findings")).toBeNull();
    const box = (await screen.findByTestId("hyg-slip-findings")) as HTMLTextAreaElement;
    expect(box.value).toBe("Visit two stored");

    a.open();
    await settle();
    await waitDebounce();
    await settle();
    // Visit 1's save landed on visit 1, and only there.
    expect(stored(900001)).toBe("Visit one words");
    expect(stored(900002)).toBe("Visit two stored");
    expect(vi.mocked(hygApi.saveSlip).mock.calls.map((c) => c[1])).toEqual([900001]);
    // And visit 2's screen is still visit 2's: its staged note, its words.
    expect(screen.getByTestId("hyg-staged-preview-note").textContent).toContain("Visit two stored");
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("Visit two stored");
    expect(screen.queryByTestId("hyg-visit-inline-error")).toBeNull();
  });

  it("an unsaved visit-1 edit is never stored into visit 2 — not by the debounce, not by Stage", async () => {
    server.visits[900002] = visitRow(900002, slipWith("Visit two stored"));
    const fetched = gate();
    server.fetchGates[900002] = fetched.promise;
    const memory = renderVisit();
    await typeFindings("Visit one unsaved");
    // Inside the debounce: switch visits while visit 2 is still loading.
    act(() => memory.navigate(PATH(900002)));
    expect(screen.getByTestId("hyg-visit-loading")).toBeTruthy();
    expect(screen.queryByTestId("hyg-stage-note")).toBeNull();
    await waitDebounce();
    await settle();
    fetched.open();
    await screen.findByTestId("hyg-slip-findings");
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite:900002"));
    await settle();

    expect(vi.mocked(hygApi.saveSlip)).not.toHaveBeenCalled();
    expect(stored(900002)).toBe("Visit two stored");
    const note = (server.visits[900002] as HygVisitRow).stagedWrites.find((w) => w.kind === "note");
    expect(note?.preview).toEqual(["Findings: Visit two stored"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. The banner and the marker
// ─────────────────────────────────────────────────────────────────────────────

describe("5: the save-failed banner and the Not saved yet marker", () => {
  it("a failed autosave shows the banner and the marker; a later successful store clears both", async () => {
    server.failSaves = 1;
    renderVisit();
    await screen.findByTestId("hyg-visit-save-state");
    expect(screen.queryByTestId("hyg-visit-not-saved")).toBeNull();
    await typeFindings("Words to keep");
    await waitFor(() => expect(screen.getByTestId("hyg-visit-inline-error").textContent).toContain("could not save"), {
      timeout: 3000,
    });
    expect(screen.getByTestId("hyg-visit-not-saved").textContent).toBe("Not saved yet");
    expect(screen.getByTestId("hyg-visit-save-state").textContent).not.toBe("Saved");

    // The same edit, stored by Stage.
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("stageWrite:900001"));
    await settle();
    expect(stored()).toBe("Words to keep");
    expect(screen.queryByTestId("hyg-visit-inline-error")).toBeNull();
    expect(screen.queryByTestId("hyg-visit-not-saved")).toBeNull();
  });

  it("the next autosave succeeding also clears them", async () => {
    server.failSaves = 1;
    renderVisit();
    await typeFindings("First try");
    await waitFor(() => expect(screen.getByTestId("hyg-visit-not-saved")).toBeTruthy(), { timeout: 3000 });
    await typeFindings("Second try");
    await waitFor(() => expect(stored()).toBe("Second try"), { timeout: 3000 });
    await settle();
    expect(screen.queryByTestId("hyg-visit-inline-error")).toBeNull();
    expect(screen.queryByTestId("hyg-visit-not-saved")).toBeNull();
  });

  it("a different error in the banner does not hide that the edit is still unsaved", async () => {
    server.failSaves = 1;
    renderVisit();
    await typeFindings("Unsaved words");
    await waitFor(() => expect(screen.getByTestId("hyg-visit-not-saved")).toBeTruthy(), { timeout: 3000 });
    // Stage tries again and the save times out — a different message.
    server.saveScript = [{ fail: true }];
    fireEvent.click(screen.getByTestId("hyg-stage-note"));
    await waitFor(() => expect(screen.getByTestId("hyg-visit-inline-error").textContent).toContain("did not answer"));
    await settle();
    expect(screen.getByTestId("hyg-visit-not-saved").textContent).toBe("Not saved yet");
    expect(server.calls).not.toContain("stageWrite:900001");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. "Start the visit" refused, on Stage
// ─────────────────────────────────────────────────────────────────────────────

describe("6: a refused visit start on Stage is said on the card", () => {
  it("409 from openVisit with nothing pending: the card's refusal, not the page banner", async () => {
    server.visits = {};
    server.openRefusals = [{ status: 409, code: "VISIT_NOT_OPENABLE", message: "This appointment cannot be started." }];
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("openVisit:900001"));
    await settle();
    expect(screen.getByTestId("hyg-stage-refused-note").textContent).toContain("This appointment cannot be started.");
    expect(screen.queryByTestId("hyg-visit-inline-error")).toBeNull();
    expect(server.calls).not.toContain("stageWrite:900001");
  });

  it("422 from openVisit while storing her edit: the card's refusal too, and the edit is kept", async () => {
    server.visits = {};
    server.openRefusals = [{ status: 422, code: "VISIT_NOT_OPENABLE", message: "This appointment cannot be started." }];
    renderVisit();
    await typeFindings("Typed first");
    fireEvent.click(await screen.findByTestId("hyg-stage-note"));
    await waitFor(() => expect(server.calls).toContain("openVisit:900001"));
    await settle();
    expect(screen.getByTestId("hyg-stage-refused-note").textContent).toContain("This appointment cannot be started.");
    expect(screen.queryByTestId("hyg-visit-inline-error")).toBeNull();
    expect((screen.getByTestId("hyg-slip-findings") as HTMLTextAreaElement).value).toBe("Typed first");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. A clean page
// ─────────────────────────────────────────────────────────────────────────────

describe("7: a page with nothing pending sends the same requests, in the same tick", () => {
  /** Only microtasks — no timer, no macrotask — between the tap and the request. */
  async function microtasks() {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  }

  it("Stage: one stageWrite with the same arguments, no save", async () => {
    renderVisit();
    const stage = await screen.findByTestId("hyg-stage-note");
    await settle();
    server.calls = [];
    fireEvent.click(stage);
    await microtasks();
    expect(vi.mocked(hygApi.stageWrite).mock.calls).toEqual([["roland", 900001, "note"]]);
    expect(server.calls).toEqual(["stageWrite:900001"]);
  });

  it("a tray action: one unstageWrite with the same arguments, no save", async () => {
    withStagedRouter();
    renderVisit();
    const unstage = await screen.findByTestId("hyg-unstage-router");
    await settle();
    server.calls = [];
    fireEvent.click(unstage);
    await microtasks();
    expect(vi.mocked(hygApi.unstageWrite).mock.calls).toEqual([["roland", 900001, "router"]]);
    expect(server.calls).toEqual(["unstageWrite:900001"]);
  });

  it("ortho send: one send, no save", async () => {
    server.visits[900001] = visitRow(900001, {
      ...slipWith(""),
      orthoScreening: { ...emptyOrthoScreening(), interest: "yes" },
    });
    renderVisit();
    fireEvent.click(await screen.findByTestId("hyg-visit-tab-ortho"));
    const send = await screen.findByTestId("ortho-send");
    await settle();
    server.calls = [];
    fireEvent.click(send);
    await microtasks();
    expect(vi.mocked(hygApi.sendOrthoScreening).mock.calls).toEqual([["roland", 900001]]);
    expect(server.calls).toEqual(["sendOrthoScreening:900001"]);
  });

  it("checkout alert: one alert, no save", async () => {
    server.checkoutEnabled = true;
    renderVisit();
    const alertButton = await screen.findByTestId("checkout-alert-button");
    await settle();
    server.calls = [];
    fireEvent.click(alertButton);
    await microtasks();
    expect(vi.mocked(hygApi.alertCheckout).mock.calls).toEqual([["roland", 900001]]);
    expect(server.calls).toEqual(["alertCheckout:900001"]);
  });

  it("Send: the confirm opens in the same tick and nothing is saved", async () => {
    server.visits[900001] = visitRow(900001, slipWith("Stored words"), [staged("note", "Stored words")]);
    renderVisit();
    const sendAll = await screen.findByTestId("hyg-send-all");
    await settle();
    server.calls = [];
    fireEvent.click(sendAll);
    expect(screen.getByTestId("hyg-confirm-send")).toBeTruthy();
    expect(server.calls).toEqual([]);
  });
});
