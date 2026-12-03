/**
 * HM-1 — the hygienist's private messages, on the checkout side.
 *
 *   - The list card AND the workup rail carry "Message from hygiene" (with a
 *     count when more than one): prominent while anything is unseen, muted
 *     after; absent for a card with none.
 *   - "From hygiene" sits at the TOP of the patient's Checkout page, above
 *     every other panel (the workup's "No hygiene visit data" included),
 *     newest first, with "Got it".
 *   - "Got it" adopts the server's read-back: the button goes, the messages
 *     stay (calmer), and the rail's pill goes muted without a reload. A
 *     refusal is said in words.
 *   - Nothing pops up: no toast, no banner.
 *
 * NO NETWORK, NO BACKEND. Synthetic text only; roland test patient 12827.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

const ID_A = "5d2a7e10-0000-4000-8000-0000000000d1";
const ID_B = "5d2a7e10-0000-4000-8000-0000000000d2";
const ID_C = "5d2a7e10-0000-4000-8000-0000000000d3";

const { state, toastMock } = vi.hoisted(() => ({
  toastMock: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  state: {
    rows: [] as TcCheckoutHandoff[],
    counts: {} as TcHygieneMessageCountMap,
    messages: [] as HygCheckoutMessage[],
    acks: [] as unknown[][],
    ackFail: false,
    /** A message the hygienist commits while "Got it" is in flight (never on screen). */
    arrivesMidPress: null as HygCheckoutMessage | null,
    slow: null as null | ((id: string) => Promise<HygCheckoutMessage[]>),
  },
}));

vi.mock("sonner", () => ({ toast: toastMock }));

const SEEN_AT = "2026-12-01T21:50:00.000Z";

vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  listCheckout: vi.fn(async (_office: string, view: string) => ({
    success: true,
    today: "2026-12-01",
    view,
    handoffs: state.rows,
    openQuestions: {},
    hygieneMessages: state.counts,
  })),
  getCheckoutHandoff: vi.fn(async (_office: string, id: string) => state.rows.find((r) => r.handoffId === id)),
  getCheckoutHygieneMessages: vi.fn(async (_o: string, id: string) => (state.slow ? state.slow(id) : state.messages)),
  // The server's rule: only the ids sent, and only while unseen.
  acknowledgeHygieneMessages: vi.fn(async (office: string, id: string, messageIds: string[]) => {
    state.acks.push([office, id, messageIds]);
    if (state.ackFail) throw new Error("Could not reach CareIN");
    if (state.arrivesMidPress) {
      state.messages = [state.arrivesMidPress, ...state.messages];
      state.arrivesMidPress = null;
    }
    const hit = (m: HygCheckoutMessage) => m.acknowledgedAt === null && messageIds.includes(m.messageId);
    const n = state.messages.filter(hit).length;
    state.messages = state.messages.map((m) => (hit(m) ? { ...m, acknowledgedAt: SEEN_AT, acknowledgedBy: "tc@carein.ai" } : m));
    return { success: true, acknowledged: n, messages: state.messages };
  }),
  claimCheckout: vi.fn(),
  dismissCheckout: vi.fn(),
  getScheduleCheck: vi.fn(async () => {
    throw new Error("not in this test");
  }),
}));

// The workup itself is not under test here — only that the block sits ABOVE it.
vi.mock("@/features/tc/checkout/CheckoutWorkup", () => ({
  CheckoutWorkup: () => <div data-testid="stub-workup">No hygiene visit data</div>,
}));

import { CheckoutInbox } from "@/pages/tc/TcCheckout";
import { CheckoutWorkupLayout, CheckoutWorkupScreen } from "@/pages/tc/TcCheckoutWorkup";
import { FromHygieneBlock, HygieneMessagePill } from "@/features/tc/checkout/CheckoutHygieneMessages";

function handoff(over: Partial<TcCheckoutHandoff> = {}): TcCheckoutHandoff {
  return {
    handoffId: ID_A,
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    provider: "DOC1",
    providerSeen: "HYG1",
    operatory: "Hyg 1",
    visitDate: "2026-12-01",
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
    createdAt: "2026-12-01T15:00:00.000Z",
    updatedAt: "2026-12-01T15:00:00.000Z",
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
    messageId: "7b000000-0000-4000-8000-0000000000b1",
    body: "Synthetic: prefers a call, not a text",
    createdAt: "2026-12-01T21:41:00.000Z",
    authorEmail: "hygienist@carein.ai",
    authorName: "Synthetic Hygienist",
    acknowledgedAt: null,
    acknowledgedBy: null,
    ...over,
  };
}

beforeEach(() => {
  state.rows = [];
  state.counts = {};
  state.messages = [];
  state.acks = [];
  state.ackFail = false;
  state.arrivesMidPress = null;
  state.slow = null;
  toastMock.mockClear();
  toastMock.success.mockClear();
  toastMock.error.mockClear();
});
afterEach(() => cleanup());

describe("the pill", () => {
  it('"Message from hygiene", with a count only when more than one (the unseen ones while any are unseen, else all); prominent while unseen, muted after; none = nothing', () => {
    const { rerender, container } = render(<HygieneMessagePill counts={{ unacknowledged: 1, total: 1 }} />);
    let pill = screen.getByTestId("checkout-hygiene-message-pill");
    expect(pill.textContent).toBe("Message from hygiene");
    expect(pill.getAttribute("data-unacknowledged")).toBe("true");
    // While anything is unseen, the count is what still needs reading.
    rerender(<HygieneMessagePill counts={{ unacknowledged: 2, total: 3 }} />);
    pill = screen.getByTestId("checkout-hygiene-message-pill");
    expect(pill.textContent).toBe("Message from hygiene (2)");
    expect(pill.getAttribute("data-unacknowledged")).toBe("true");
    rerender(<HygieneMessagePill counts={{ unacknowledged: 1, total: 3 }} />);
    pill = screen.getByTestId("checkout-hygiene-message-pill");
    expect(pill.textContent).toBe("Message from hygiene");
    expect(pill.getAttribute("data-unacknowledged")).toBe("true");
    rerender(<HygieneMessagePill counts={{ unacknowledged: 0, total: 2 }} />);
    pill = screen.getByTestId("checkout-hygiene-message-pill");
    expect(pill.textContent).toBe("Message from hygiene (2)");
    expect(pill.getAttribute("data-unacknowledged")).toBe("false");
    rerender(<HygieneMessagePill counts={undefined} />);
    expect(container.textContent).toBe("");
  });

  it("the Checkout list card carries it, from the list's counts — and only the cards with messages", async () => {
    state.rows = [handoff(), handoff({ handoffId: ID_B, patientName: "Test, MangoTest", odPatientId: 12828 }), handoff({ handoffId: ID_C })];
    state.counts = { [ID_A]: { unacknowledged: 2, total: 2 }, [ID_B]: { unacknowledged: 0, total: 1 } };
    const memory = memoryLocation({ path: "/tc/checkout" });
    render(
      <WouterRouter hook={memory.hook}>
        <CheckoutInbox offices={["roland"]} showOfficeBadges={false} />
      </WouterRouter>,
    );
    await waitFor(() => expect(screen.getAllByTestId("checkout-row")).toHaveLength(3));
    const rows = screen.getAllByTestId("checkout-row");
    const byRow = rows.map((r) => within(r).queryByTestId("checkout-hygiene-message-pill"));
    expect(byRow[0]?.textContent).toBe("Message from hygiene (2)");
    expect(byRow[0]?.getAttribute("data-unacknowledged")).toBe("true");
    expect(byRow[1]?.textContent).toBe("Message from hygiene");
    expect(byRow[1]?.getAttribute("data-unacknowledged")).toBe("false");
    expect(byRow[2]).toBeNull();
    expect(toastMock).not.toHaveBeenCalled();
  });
});

describe('"From hygiene" on the patient\'s Checkout page', () => {
  function renderLayout() {
    const memory = memoryLocation({ path: `/tc/checkout/${ID_A}?office=roland` });
    render(
      <WouterRouter hook={memory.hook}>
        <CheckoutWorkupLayout offices={["roland"]} office="roland" handoffId={ID_A} showOfficeBadges={false} />
      </WouterRouter>,
    );
  }

  it("sits ABOVE every other panel, newest first; the rail card carries the pill", async () => {
    state.rows = [handoff()];
    state.counts = { [ID_A]: { unacknowledged: 2, total: 2 } };
    state.messages = [
      message({ messageId: "7b000000-0000-4000-8000-0000000000b2", body: "Synthetic: newer", createdAt: "2026-12-01T21:45:00.000Z" }),
      message({ body: "Synthetic: older" }),
    ];
    renderLayout();
    const block = await screen.findByTestId("checkout-from-hygiene");
    const workup = await screen.findByTestId("stub-workup");
    expect(block.compareDocumentPosition(workup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.getAttribute("data-unacknowledged")).toBe("true");
    expect(within(block).getAllByTestId("checkout-from-hygiene-message").map((m) => m.querySelector("p")?.textContent)).toEqual([
      "Synthetic: newer",
      "Synthetic: older",
    ]);
    expect(block.textContent).toContain("Synthetic Hygienist");
    const rail = await screen.findByTestId("workup-rail");
    await waitFor(() => expect(within(rail).getByTestId("checkout-hygiene-message-pill").getAttribute("data-unacknowledged")).toBe("true"));
  });

  it('"Got it" adopts the read-back: the button goes, the messages stay calmer, the rail pill goes muted', async () => {
    state.rows = [handoff()];
    state.counts = { [ID_A]: { unacknowledged: 1, total: 1 } };
    state.messages = [message()];
    renderLayout();
    fireEvent.click(await screen.findByTestId("checkout-from-hygiene-ack"));
    await waitFor(() => expect(screen.queryByTestId("checkout-from-hygiene-ack")).toBeNull());
    expect(state.acks).toEqual([["roland", ID_A, ["7b000000-0000-4000-8000-0000000000b1"]]]);
    const block = screen.getByTestId("checkout-from-hygiene");
    expect(block.getAttribute("data-unacknowledged")).toBe("false");
    expect(within(block).getByTestId("checkout-from-hygiene-message").getAttribute("data-seen")).toBe("true");
    expect(block.textContent).toContain("Seen");
    const rail = screen.getByTestId("workup-rail");
    expect(within(rail).getByTestId("checkout-hygiene-message-pill").getAttribute("data-unacknowledged")).toBe("false");
    expect(toastMock).not.toHaveBeenCalled();
  });

  it('"Got it" sends exactly the unseen ids on screen; one that arrived mid-press shows New and highlighted, Got it stays, the pill stays prominent', async () => {
    const SEEN = message({ messageId: "7b000000-0000-4000-8000-0000000000b0", body: "Synthetic: seen earlier", acknowledgedAt: SEEN_AT, acknowledgedBy: "tc@carein.ai" });
    const SHOWN = message({ body: "Synthetic: on screen" });
    const LATE = message({ messageId: "7b000000-0000-4000-8000-0000000000b9", body: "Synthetic: arrived mid-press", createdAt: "2026-12-01T21:49:00.000Z" });
    state.rows = [handoff()];
    state.counts = { [ID_A]: { unacknowledged: 1, total: 2 } };
    state.messages = [SHOWN, SEEN];
    state.arrivesMidPress = LATE;
    renderLayout();
    fireEvent.click(await screen.findByTestId("checkout-from-hygiene-ack"));
    await waitFor(() => expect(screen.getAllByTestId("checkout-from-hygiene-message")).toHaveLength(3));
    // Only the unseen one on screen was named — not the seen one, not the late one.
    expect(state.acks).toEqual([["roland", ID_A, [SHOWN.messageId]]]);

    const block = screen.getByTestId("checkout-from-hygiene");
    const byBody = (b: string) =>
      within(block).getAllByTestId("checkout-from-hygiene-message").find((li) => li.textContent?.includes(b))!;
    const late = byBody("Synthetic: arrived mid-press");
    expect(late.getAttribute("data-seen")).toBe("false");
    expect(late.getAttribute("data-new")).toBe("true");
    expect(within(late).getByTestId("checkout-from-hygiene-new").textContent).toBe("New");
    expect(byBody("Synthetic: on screen").getAttribute("data-seen")).toBe("true");
    expect(byBody("Synthetic: on screen").getAttribute("data-new")).toBe("false");
    expect(byBody("Synthetic: seen earlier").getAttribute("data-new")).toBe("false");
    expect(block.getAttribute("data-unacknowledged")).toBe("true");
    const rail = screen.getByTestId("workup-rail");
    const pill = within(rail).getByTestId("checkout-hygiene-message-pill");
    expect(pill.getAttribute("data-unacknowledged")).toBe("true");
    expect(pill.textContent).toBe("Message from hygiene");

    // Pressed again: now it is on screen, so it — and only it — is named.
    fireEvent.click(screen.getByTestId("checkout-from-hygiene-ack"));
    await waitFor(() => expect(screen.queryByTestId("checkout-from-hygiene-ack")).toBeNull());
    expect(state.acks[1]).toEqual(["roland", ID_A, [LATE.messageId]]);
    expect(screen.queryByTestId("checkout-from-hygiene-new")).toBeNull();
    expect(within(rail).getByTestId("checkout-hygiene-message-pill").getAttribute("data-unacknowledged")).toBe("false");
  });

  it("no messages: no block at all (the workup is the top panel)", async () => {
    state.rows = [handoff()];
    renderLayout();
    await screen.findByTestId("stub-workup");
    expect(screen.queryByTestId("checkout-from-hygiene")).toBeNull();
  });
});

describe("FromHygieneBlock", () => {
  it("a refused \"Got it\" is said in words and the messages stay unseen", async () => {
    state.ackFail = true;
    const onAcknowledged = vi.fn();
    render(<FromHygieneBlock office="roland" handoffId={ID_A} messages={[message()]} onAcknowledged={onAcknowledged} />);
    fireEvent.click(screen.getByTestId("checkout-from-hygiene-ack"));
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(onAcknowledged).not.toHaveBeenCalled();
    expect(screen.getByTestId("checkout-from-hygiene").getAttribute("data-unacknowledged")).toBe("true");
  });

  it("more than 50 unseen: each press names the newest 50 on screen (the contract's cap), so a second press clears the rest", async () => {
    const many = Array.from({ length: 52 }, (_, i) =>
      message({
        messageId: `7b000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`,
        body: `Synthetic ${i}`,
        createdAt: new Date(Date.UTC(2026, 11, 1, 21, 0, 52 - i)).toISOString(),
      }),
    );
    state.messages = many;
    const Host = () => {
      const [list, setList] = React.useState(many);
      return <FromHygieneBlock office="roland" handoffId={ID_A} messages={list} onAcknowledged={setList} />;
    };
    render(<Host />);
    fireEvent.click(screen.getByTestId("checkout-from-hygiene-ack"));
    await waitFor(() => expect(state.acks).toHaveLength(1));
    expect(state.acks[0][2]).toEqual(many.slice(0, 50).map((m) => m.messageId));
    await waitFor(() => expect(screen.getAllByTestId("checkout-from-hygiene-message").filter((li) => li.getAttribute("data-seen") === "false")).toHaveLength(2));
    // Still rendered, so not New — and Got it is offered for them.
    expect(screen.queryByTestId("checkout-from-hygiene-new")).toBeNull();
    fireEvent.click(screen.getByTestId("checkout-from-hygiene-ack"));
    await waitFor(() => expect(screen.queryByTestId("checkout-from-hygiene-ack")).toBeNull());
    expect(state.acks[1][2]).toEqual(many.slice(50).map((m) => m.messageId));
  });

  it("all already seen: no Got it, still listed", () => {
    render(
      <FromHygieneBlock
        office="roland"
        handoffId={ID_A}
        messages={[message({ acknowledgedAt: SEEN_AT, acknowledgedBy: "tc@carein.ai" })]}
        onAcknowledged={() => {}}
      />,
    );
    expect(screen.queryByTestId("checkout-from-hygiene-ack")).toBeNull();
    expect(screen.getAllByTestId("checkout-from-hygiene-message")).toHaveLength(1);
  });
});

describe("a late answer for another card", () => {
  it("is never adopted: card A's words (and its Got it) never show under card B", async () => {
    state.rows = [handoff(), handoff({ handoffId: ID_B, patientName: "Test, MangoTest", odPatientId: 12828 })];
    let releaseA: (m: HygCheckoutMessage[]) => void = () => {};
    state.slow = (id) =>
      id === ID_A
        ? new Promise<HygCheckoutMessage[]>((r) => {
            releaseA = r;
          })
        : Promise.resolve([]);
    const memory = memoryLocation({ path: "/tc/checkout" });
    const view = (id: string) => (
      <WouterRouter hook={memory.hook}>
        <CheckoutWorkupScreen office="roland" handoffId={id} showOfficeBadge={false} />
      </WouterRouter>
    );
    const { rerender } = render(view(ID_A));
    rerender(view(ID_B));
    await screen.findByTestId("stub-workup");
    releaseA([message({ body: "Synthetic: card A only" })]);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId("checkout-from-hygiene")).toBeNull();
    expect(document.body.textContent).not.toContain("card A only");
  });
});
