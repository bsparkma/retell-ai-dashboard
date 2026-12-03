/**
 * HM-1 — "Message to checkout", the hygienist's side.
 *
 *   - The row says what it is for, in the agreed words, and, with no card yet,
 *     that checkout will see it when the card appears.
 *   - The sent list is the server's read-back: "Sent 3:41 PM", and "Seen by
 *     checkout" only from a stored acknowledgement.
 *   - Send is its own immediate action. With no visit yet it starts the visit
 *     first (the page's usual open), then posts; with a visit it just posts.
 *     It posts the trimmed words only, and the box clears only on success.
 *   - Empty or over 1000 cannot be sent; a refusal is said in words and the
 *     typed words stay.
 *   - In the tray it sits beside the note and the Router, and a staged or sent
 *     note never blocks it.
 *
 * NO NETWORK, NO BACKEND. Synthetic text only; roland test patient 12827.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { StagedWrite } from "@shared/hyg/contract";
import type { HygCheckoutMessage, HygCheckoutMessagesResponse } from "@shared/tc/checkoutMessages";

(globalThis as Record<string, unknown>).React = React;

const { state, HygApiErrorMock } = vi.hoisted(() => {
  class HygApiErrorMock extends Error {
    constructor(
      message: string,
      public status: number,
      public code: string,
    ) {
      super(message);
    }
  }
  return {
    HygApiErrorMock,
    state: {
      answer: null as HygCheckoutMessagesResponse | null,
      sends: [] as unknown[][],
      calls: [] as string[],
      sendFail: null as Error | null,
    },
  };
});

vi.mock("@/features/hyg/api", () => ({
  HygApiError: HygApiErrorMock,
  fetchCheckoutMessages: vi.fn(async () => {
    state.calls.push("fetch");
    return state.answer;
  }),
  sendCheckoutMessage: vi.fn(async (office: string, aptNum: number, body: string) => {
    state.calls.push("send");
    state.sends.push([office, aptNum, body]);
    if (state.sendFail) throw state.sendFail;
    const sent: HygCheckoutMessage = {
      messageId: `7b000000-0000-4000-8000-00000000000${state.sends.length}`,
      body,
      createdAt: "2026-12-01T21:41:00.000Z",
      authorEmail: "hygienist@carein.ai",
      authorName: "Synthetic Hygienist",
      acknowledgedAt: null,
      acknowledgedBy: null,
    };
    state.answer = { ...(state.answer as HygCheckoutMessagesResponse), messages: [sent, ...(state.answer?.messages ?? [])] };
    return state.answer;
  }),
}));

import { CheckoutMessage, CHECKOUT_MESSAGE_HELP, CHECKOUT_MESSAGE_NO_CARD } from "@/features/hyg/visit/CheckoutMessage";
import { StagedWritesTray } from "@/features/hyg/visit/StagedWritesTray";

const M_SEEN: HygCheckoutMessage = {
  messageId: "7b000000-0000-4000-8000-0000000000a1",
  body: "Synthetic: prefers a call, not a text",
  createdAt: "2026-12-01T21:41:00.000Z", // 3:41 PM Central
  authorEmail: "hygienist@carein.ai",
  authorName: "Synthetic Hygienist",
  acknowledgedAt: "2026-12-01T21:50:00.000Z",
  acknowledgedBy: "tc@carein.ai",
};
const M_UNSEEN: HygCheckoutMessage = {
  ...M_SEEN,
  messageId: "7b000000-0000-4000-8000-0000000000a2",
  body: "Synthetic: ride arrives at 4",
  createdAt: "2026-12-01T21:45:00.000Z",
  acknowledgedAt: null,
  acknowledgedBy: null,
};

function answer(over: Partial<HygCheckoutMessagesResponse> = {}): HygCheckoutMessagesResponse {
  return { success: true, office: "roland", aptNum: 900001, cardExists: true, messages: [], ...over };
}

beforeEach(() => {
  state.answer = answer();
  state.sends = [];
  state.calls = [];
  state.sendFail = null;
});
afterEach(() => cleanup());

function renderRow(props: Partial<React.ComponentProps<typeof CheckoutMessage>> = {}) {
  const ensureVisit = vi.fn(async () => {
    state.calls.push("open");
  });
  render(<CheckoutMessage office="roland" aptNum={900001} visitStarted ensureVisit={ensureVisit} {...props} />);
  return ensureVisit;
}

describe("Message to checkout (hygiene side)", () => {
  it("says what it is for, in the agreed words; with no card yet, that checkout will see it when the card appears", async () => {
    state.answer = answer({ cardExists: false });
    renderRow();
    expect(screen.getByTestId("hyg-checkout-message-help").textContent).toBe(
      "Checkout sees this at the top of the patient's card. It is not saved to the chart or the Router. Use it for heads-ups, not clinical findings.",
    );
    expect(CHECKOUT_MESSAGE_HELP).toContain("not clinical findings");
    await waitFor(() => expect(screen.getByTestId("hyg-checkout-message-no-card").textContent).toBe(CHECKOUT_MESSAGE_NO_CARD));
    expect(CHECKOUT_MESSAGE_NO_CARD).toBe("Checkout will see this when the patient's card appears.");
  });

  it('the sent list is the read-back: "Sent 3:41 PM", and "Seen by checkout" only when acknowledged', async () => {
    state.answer = answer({ messages: [M_UNSEEN, M_SEEN] });
    renderRow();
    const items = await screen.findAllByTestId("hyg-checkout-message-sent");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByTestId("hyg-checkout-message-sent-at").textContent).toBe("Sent 3:45 PM");
    expect(within(items[0]).queryByTestId("hyg-checkout-message-seen")).toBeNull();
    expect(within(items[1]).getByTestId("hyg-checkout-message-sent-at").textContent).toBe("Sent 3:41 PM");
    expect(within(items[1]).getByTestId("hyg-checkout-message-seen").textContent).toBe("Seen by checkout");
    expect(screen.queryByTestId("hyg-checkout-message-no-card")).toBeNull();
  });

  it("no visit yet: Send starts the visit FIRST, then posts the trimmed words; the box clears and the list is the read-back", async () => {
    const ensureVisit = renderRow({ visitStarted: false });
    await waitFor(() => expect(state.calls).toContain("fetch"));
    const input = screen.getByTestId("hyg-checkout-message-input") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "  Synthetic: patient asked about parking  " } });
    fireEvent.click(screen.getByTestId("hyg-checkout-message-send"));
    await waitFor(() => expect(state.sends).toHaveLength(1));
    expect(ensureVisit).toHaveBeenCalledTimes(1);
    expect(state.calls.filter((c) => c !== "fetch")).toEqual(["open", "send"]);
    expect(state.sends[0]).toEqual(["roland", 900001, "Synthetic: patient asked about parking"]);
    await waitFor(() => expect(input.value).toBe(""));
    expect(screen.getAllByTestId("hyg-checkout-message-sent")[0].textContent).toContain("Synthetic: patient asked about parking");
  });

  it("a visit already started: Send just posts — no second open", async () => {
    const ensureVisit = renderRow({ visitStarted: true });
    fireEvent.change(screen.getByTestId("hyg-checkout-message-input"), { target: { value: "Synthetic heads-up" } });
    fireEvent.click(screen.getByTestId("hyg-checkout-message-send"));
    await waitFor(() => expect(state.sends).toHaveLength(1));
    expect(ensureVisit).not.toHaveBeenCalled();
  });

  it("empty or over 1000 cannot be sent; the count says why", async () => {
    renderRow();
    const send = screen.getByTestId("hyg-checkout-message-send") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("hyg-checkout-message-input"), { target: { value: "   " } });
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("hyg-checkout-message-input"), { target: { value: "x".repeat(1001) } });
    expect(send.disabled).toBe(true);
    expect(screen.getByTestId("hyg-checkout-message-count").textContent).toBe("1001/1000");
    fireEvent.change(screen.getByTestId("hyg-checkout-message-input"), { target: { value: "x".repeat(1000) } });
    expect(send.disabled).toBe(false);
    expect(state.sends).toHaveLength(0);
  });

  it("a refusal is said in the server's words, and the typed words stay in the box", async () => {
    state.sendFail = new HygApiErrorMock("Checkout is not switched on for this office", 403, "CHECKOUT_DISABLED");
    renderRow();
    const input = screen.getByTestId("hyg-checkout-message-input") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "Synthetic heads-up" } });
    fireEvent.click(screen.getByTestId("hyg-checkout-message-send"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Checkout is not switched on for this office");
    expect(input.value).toBe("Synthetic heads-up");
  });
});

function stagedWrite(kind: StagedWrite["kind"], over: Partial<StagedWrite> = {}): StagedWrite {
  return {
    id: `staged-${kind}`,
    kind,
    state: "Staged",
    title: "Visit note",
    summary: "The note for 2026-12-01",
    preview: ["Medical history: reviewed, no changes"],
    previewFingerprint: `fp-${kind}`,
    errorMessage: null,
    writtenRef: null,
    stagedBy: "hygienist@carein.ai",
    stagedAt: "2026-12-01T13:10:00.000Z",
    sentBy: null,
    sentAt: null,
    updatedAt: "2026-12-01T13:10:00.000Z",
    existingTxStale: false,
    ...over,
  };
}

describe("in the Ready to send tray", () => {
  for (const [label, staged] of [
    ["a staged note", [stagedWrite("note")]],
    ["a sent note and Router", [stagedWrite("note", { state: "Written", writtenRef: "Commlog 1" }), stagedWrite("router", { state: "Written", writtenRef: "Document 2" })]],
  ] as const) {
    it(`sits beside the note and the Router, and ${label} never blocks it`, async () => {
      render(
        <StagedWritesTray
          staged={[...staged]}
          handoffCategory="Other"
          patientName="Test 2, Stedi"
          itemCount={0}
          busy={false}
          sending={false}
          onStage={() => {}}
          onUnstage={() => {}}
          onSend={() => {}}
          onRetry={() => {}}
          refusal={null}
          perioHref="#"
          perio={null}
          onResumePerio={() => {}}
          checkoutMessage={<CheckoutMessage office="roland" aptNum={900001} visitStarted ensureVisit={async () => {}} />}
        />,
      );
      const tray = screen.getByTestId("hyg-staged-tray");
      const row = within(tray).getByTestId("hyg-checkout-message");
      // After the note and the Router rows, inside the same list.
      expect(within(tray).getByTestId("hyg-staged-note").compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(tray).getByTestId("hyg-staged-router").compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.change(within(row).getByTestId("hyg-checkout-message-input"), { target: { value: "Synthetic heads-up" } });
      const send = within(row).getByTestId("hyg-checkout-message-send") as HTMLButtonElement;
      expect(send.disabled).toBe(false);
      fireEvent.click(send);
      await waitFor(() => expect(state.sends).toHaveLength(1));
    });
  }

  it("without the slot, the tray is as it was", () => {
    render(
      <StagedWritesTray
        staged={[]}
        handoffCategory="Other"
        patientName="Test 2, Stedi"
        itemCount={0}
        busy={false}
        sending={false}
        onStage={() => {}}
        onUnstage={() => {}}
        onSend={() => {}}
        onRetry={() => {}}
        refusal={null}
        perioHref="#"
        perio={null}
        onResumePerio={() => {}}
      />,
    );
    expect(screen.queryByTestId("hyg-checkout-message")).toBeNull();
  });
});
