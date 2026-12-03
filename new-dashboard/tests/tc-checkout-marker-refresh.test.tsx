/**
 * CO-8 closes HM-1's gap: when the app-wide checkout watch sees a card's
 * hygiene-message marker change, the Checkout list's pill and an open patient
 * page's "From hygiene" block refresh themselves —
 *   - the list adopts the counts from the marker: ZERO requests;
 *   - the page re-reads the words only when the marker changed and no longer
 *     matches what is on screen; an unchanged (or matching) marker reads nothing.
 * Requests are counted. NO NETWORK. Synthetic names and words only.
 */
import * as React from "react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

import type { TcCheckoutHandoff } from "@shared/tc/checkout";
import type { HygCheckoutMessage, TcHygieneMessageCountMap } from "@shared/tc/checkoutMessages";

(globalThis as Record<string, unknown>).React = React;

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

const ID_A = "5d2a7e10-0000-4000-8000-c08000000a01";
const ID_B = "5d2a7e10-0000-4000-8000-c08000000a02";

const { state } = vi.hoisted(() => ({
  state: {
    rows: [] as TcCheckoutHandoff[],
    counts: {} as TcHygieneMessageCountMap,
    messages: [] as HygCheckoutMessage[],
    listCalls: 0,
    messageCalls: 0,
  },
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  listCheckout: vi.fn(async (_office: string, view: string) => {
    state.listCalls += 1;
    return { success: true, today: "2026-12-02", view, handoffs: state.rows, openQuestions: {}, hygieneMessages: state.counts };
  }),
  getCheckoutHandoff: vi.fn(async (_office: string, id: string) => state.rows.find((r) => r.handoffId === id)),
  getCheckoutHygieneMessages: vi.fn(async () => {
    state.messageCalls += 1;
    return state.messages;
  }),
  acknowledgeHygieneMessages: vi.fn(),
  claimCheckout: vi.fn(),
  dismissCheckout: vi.fn(),
  getScheduleCheck: vi.fn(async () => {
    throw new Error("not in this test");
  }),
}));
vi.mock("@/features/tc/checkout/CheckoutWorkup", () => ({
  CheckoutWorkup: () => <div data-testid="stub-workup">workup</div>,
}));

import { CheckoutInbox } from "@/pages/tc/TcCheckout";
import { CheckoutWorkupScreen } from "@/pages/tc/TcCheckoutWorkup";
import { publishCheckoutMarkers, resetCheckoutMarkersForTests } from "@/features/tc/checkout/checkoutMarkers";

function handoff(over: Partial<TcCheckoutHandoff> = {}): TcCheckoutHandoff {
  return {
    handoffId: ID_A,
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    provider: "DOC1",
    providerSeen: "HYG1",
    operatory: "Hyg 1",
    visitDate: "2026-12-02",
    snapshot: {
      procedures: [],
      priority: null,
      nextVisit: { type: null, intervalMonths: null, lengthMin: null, withDoctor: false, rtc: "" },
      notesPending: false,
      frontDeskNote: "",
      financialNote: "",
    },
    final: true,
    revision: 1,
    submittedBy: "hygienist@carein.ai",
    createdAt: "2026-12-02T15:00:00.000Z",
    updatedAt: "2026-12-02T15:00:00.000Z",
    status: "open",
    claimedBy: null,
    claimedAt: null,
    dismissedReason: null,
    dismissedBy: null,
    dismissedAt: null,
    outcomeBy: null,
    outcomeAt: null,
    appointmentNote: null,
    caseId: null,
    expiredAt: null,
    expiredBy: null,
    workup: { workedUp: {}, present: {}, collected: null, referrals: null },
    source: "hygiene",
    hygieneMergedAt: null,
    reopenedFrom: null,
    appointment: null,
    scheduleAppointment: null,
    ...over,
  };
}

function message(over: Partial<HygCheckoutMessage> = {}): HygCheckoutMessage {
  return {
    messageId: "7b000000-0000-4000-8000-c080000000b1",
    body: "Synthetic: the first heads-up",
    createdAt: "2026-12-02T15:10:00.000Z",
    authorEmail: "hygienist@carein.ai",
    authorName: "Synthetic Hygienist",
    acknowledgedAt: null,
    acknowledgedBy: null,
    ...over,
  };
}

const marker = (unacknowledged: number, total: number, newestAt: string) => ({ office: "roland" as const, unacknowledged, total, newestAt });

beforeEach(() => {
  state.rows = [];
  state.counts = {};
  state.messages = [];
  state.listCalls = 0;
  state.messageCalls = 0;
  resetCheckoutMarkersForTests();
});
afterEach(() => cleanup());

describe("the Checkout list's pill", () => {
  it("follows a changed marker with no request at all", async () => {
    state.rows = [handoff(), handoff({ handoffId: ID_B, patientName: "Test, MangoTest", odPatientId: 12828 })];
    state.counts = {};
    const memory = memoryLocation({ path: "/tc/checkout" });
    render(
      <WouterRouter hook={memory.hook}>
        <CheckoutInbox offices={["roland"]} showOfficeBadges={false} />
      </WouterRouter>,
    );
    await waitFor(() => expect(screen.getAllByTestId("checkout-row")).toHaveLength(2));
    expect(screen.queryByTestId("checkout-hygiene-message-pill")).toBeNull();
    const listCallsBefore = state.listCalls;

    act(() => publishCheckoutMarkers({ [ID_A]: marker(1, 1, "2026-12-02T15:10:00.000Z") }));
    const rowA = () => screen.getAllByTestId("checkout-row")[0] as HTMLElement;
    await waitFor(() => expect(within(rowA()).getByTestId("checkout-hygiene-message-pill").getAttribute("data-unacknowledged")).toBe("true"));

    // Seen elsewhere: the pill goes muted.
    act(() => publishCheckoutMarkers({ [ID_A]: marker(0, 1, "2026-12-02T15:10:00.000Z") }));
    await waitFor(() => expect(within(rowA()).getByTestId("checkout-hygiene-message-pill").getAttribute("data-unacknowledged")).toBe("false"));

    expect(state.listCalls).toBe(listCallsBefore);
    expect(state.messageCalls).toBe(0);
    // The other card never grew a pill.
    expect(within(screen.getAllByTestId("checkout-row")[1] as HTMLElement).queryByTestId("checkout-hygiene-message-pill")).toBeNull();
  });
});

describe("the open patient page's From hygiene block", () => {
  function renderScreen() {
    const memory = memoryLocation({ path: `/tc/checkout/${ID_A}?office=roland` });
    render(
      <WouterRouter hook={memory.hook}>
        <CheckoutWorkupScreen office="roland" handoffId={ID_A} showOfficeBadge={false} />
      </WouterRouter>,
    );
  }

  it("re-reads the words once when the marker changes, and never when nothing changed", async () => {
    state.rows = [handoff()];
    state.messages = [message()];
    // The marker the page opens with is its own load's: recorded, not re-read.
    publishCheckoutMarkers({ [ID_A]: marker(1, 1, "2026-12-02T15:10:00.000Z") });
    renderScreen();
    await screen.findByTestId("checkout-from-hygiene");
    await waitFor(() => expect(state.messageCalls).toBe(1));

    // The same marker published again: nothing changes, nothing is read.
    act(() => publishCheckoutMarkers({ [ID_A]: marker(1, 1, "2026-12-02T15:10:00.000Z") }));
    // Another card's marker changing: still nothing for this page.
    act(() =>
      publishCheckoutMarkers({ [ID_A]: marker(1, 1, "2026-12-02T15:10:00.000Z"), [ID_B]: marker(1, 1, "2026-12-02T15:20:00.000Z") }),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(state.messageCalls).toBe(1);

    // A new message from hygiene: one re-read, and the block shows it.
    state.messages = [
      message({ messageId: "7b000000-0000-4000-8000-c080000000b2", body: "Synthetic: the second heads-up", createdAt: "2026-12-02T15:30:00.000Z" }),
      message(),
    ];
    act(() => publishCheckoutMarkers({ [ID_A]: marker(2, 2, "2026-12-02T15:30:00.000Z") }));
    await waitFor(() => expect(screen.getByTestId("checkout-from-hygiene").textContent).toContain("Synthetic: the second heads-up"));
    expect(state.messageCalls).toBe(2);

    // Quiet ticks after that: no more reads.
    act(() => publishCheckoutMarkers({ [ID_A]: marker(2, 2, "2026-12-02T15:30:00.000Z") }));
    await new Promise((r) => setTimeout(r, 20));
    expect(state.messageCalls).toBe(2);
  });

  it("a changed marker that already matches the screen reads nothing", async () => {
    state.rows = [handoff()];
    state.messages = [message({ acknowledgedAt: "2026-12-02T15:12:00.000Z", acknowledgedBy: "tc@carein.ai" })];
    publishCheckoutMarkers({ [ID_A]: marker(1, 1, "2026-12-02T15:10:00.000Z") });
    renderScreen();
    await screen.findByTestId("checkout-from-hygiene");
    await waitFor(() => expect(state.messageCalls).toBe(1));
    // The watch catches up with the "Got it" this page already shows.
    act(() => publishCheckoutMarkers({ [ID_A]: marker(0, 1, "2026-12-02T15:10:00.000Z") }));
    await new Promise((r) => setTimeout(r, 20));
    expect(state.messageCalls).toBe(1);
  });
});
