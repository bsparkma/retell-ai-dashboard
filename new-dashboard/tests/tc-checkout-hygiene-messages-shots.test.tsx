/**
 * Screenshot DUMPS for HM-1, the hygienist's private "Message to checkout".
 *
 *   pnpm exec vite build
 *   TC_SHOTS=1 pnpm exec vitest run tests/tc-checkout-hygiene-messages-shots.test.tsx
 *   node scripts/shoot-tc-checkout.mjs
 *
 *   tccheckout-hm1-01-list          the Checkout list: an unseen pill with a
 *                                   count, a muted (seen) pill, a card with none
 *   tccheckout-hm1-02-workup        the patient's Checkout page: "From hygiene"
 *                                   at the top, above "No hygiene visit data"
 *   tccheckout-hm1-03-workup-seen   the same after "Got it": calmer, still there
 *   tccheckout-hm1-04-hyg-tray      the hygienist's Ready to send: the message
 *                                   row beside the note and the Router, sent
 *                                   and "Seen by checkout"
 *   tccheckout-hm1-05-hyg-no-card   the row before checkout has a card
 *
 * NO NETWORK, NO BACKEND, NO PHI. Synthetic names and words; roland fixture
 * PatNums. Skipped unless TC_SHOTS=1.
 */
import * as React from "react";
import { afterEach, describe, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { emptyCheckoutSnapshot, type TcCheckoutHandoff } from "@shared/tc/checkout";
import type { StagedWrite } from "@shared/hyg/contract";
import type { HygCheckoutMessage, HygCheckoutMessagesResponse, TcHygieneMessageCountMap } from "@shared/tc/checkoutMessages";

(globalThis as Record<string, unknown>).React = React;
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

const ID_A = "5d2a7e10-0000-4000-8000-0000000000e1";
const ID_B = "5d2a7e10-0000-4000-8000-0000000000e2";
const ID_C = "5d2a7e10-0000-4000-8000-0000000000e3";
const SEEN_AT = "2026-12-01T21:52:00.000Z";

const { state } = vi.hoisted(() => ({
  state: {
    rows: [] as TcCheckoutHandoff[],
    counts: {} as TcHygieneMessageCountMap,
    messages: [] as HygCheckoutMessage[],
    hyg: null as HygCheckoutMessagesResponse | null,
  },
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  listCheckout: vi.fn(async (_o: string, view: string) => ({
    success: true,
    today: "2026-12-01",
    view,
    handoffs: state.rows,
    openQuestions: {},
    hygieneMessages: state.counts,
  })),
  getCheckoutHandoff: vi.fn(async (_o: string, id: string) => state.rows.find((r) => r.handoffId === id)),
  getCheckoutHygieneMessages: vi.fn(async () => state.messages),
  acknowledgeHygieneMessages: vi.fn(async () => {
    state.messages = state.messages.map((m) => ({ ...m, acknowledgedAt: SEEN_AT, acknowledgedBy: "tc@carein.ai" }));
    return { success: true, acknowledged: 2, messages: state.messages };
  }),
  getCheckoutQuestions: vi.fn(async () => ({ handoffId: ID_A, open: 0, messages: [] })),
  getCheckoutSummary: vi.fn(async () => ({ success: true })),
  setCheckoutWorkup: vi.fn(),
  claimCheckout: vi.fn(),
  dismissCheckout: vi.fn(),
  recordCheckoutOutcome: vi.fn(),
  listCheckoutAppointments: vi.fn(async () => ({ success: true, appointments: [] })),
  getScheduleCheck: vi.fn(async () => {
    throw new Error("not in this dump");
  }),
}));
vi.mock("@/features/tc/referrals/referralsApi", () => ({
  getReferralsStatus: vi.fn(async () => ({ enabled: false })),
  listDirectory: vi.fn(async () => []),
  listReferrals: vi.fn(async () => []),
  listReferralAttachments: vi.fn(async () => []),
}));
vi.mock("@/features/tc/providers/providersApi", () => ({ listActiveProviders: vi.fn(async () => []) }));
vi.mock("@/features/hyg/api", () => ({
  HygApiError: class extends Error {},
  fetchCheckoutMessages: vi.fn(async () => state.hyg),
  sendCheckoutMessage: vi.fn(),
}));

import { CheckoutInbox } from "@/pages/tc/TcCheckout";
import { CheckoutWorkupLayout } from "@/pages/tc/TcCheckoutWorkup";
import { TcPageHeader } from "@/features/tc/components/TcShell";
import { StagedWritesTray } from "@/features/hyg/visit/StagedWritesTray";
import { CheckoutMessage } from "@/features/hyg/visit/CheckoutMessage";

const OUT = resolve(import.meta.dirname, ".shots");
function dump(name: string) {
  mkdirSync(dirname(resolve(OUT, `${name}.html`)), { recursive: true });
  writeFileSync(resolve(OUT, `${name}.html`), document.body.innerHTML, "utf8");
}

function card(over: Partial<TcCheckoutHandoff> = {}): TcCheckoutHandoff {
  return {
    handoffId: ID_A,
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    provider: "",
    providerSeen: "HYG1",
    operatory: "Hyg 1",
    visitDate: "2026-12-01",
    snapshot: emptyCheckoutSnapshot(),
    final: false,
    revision: 1,
    submittedBy: "system:auto_checkout",
    createdAt: "2026-12-01T21:30:00.000Z",
    updatedAt: "2026-12-01T21:30:00.000Z",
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
    source: "schedule",
    hygieneMergedAt: null,
    reopenedFrom: null,
    appointment: null,
    scheduleAppointment: null,
    ...over,
  };
}

const MESSAGES: HygCheckoutMessage[] = [
  {
    messageId: "7b000000-0000-4000-8000-0000000000e2",
    body: "Their ride is picking them up at 4:15 — please keep checkout quick.",
    createdAt: "2026-12-01T21:45:00.000Z",
    authorEmail: "hygienist@carein.ai",
    authorName: "Synthetic Hygienist",
    acknowledgedAt: null,
    acknowledgedBy: null,
  },
  {
    messageId: "7b000000-0000-4000-8000-0000000000e1",
    body: "Prefers a phone call, not a text, for the next appointment reminder.",
    createdAt: "2026-12-01T21:41:00.000Z",
    authorEmail: "hygienist@carein.ai",
    authorName: "Synthetic Hygienist",
    acknowledgedAt: null,
    acknowledgedBy: null,
  },
];

function stagedWrite(kind: StagedWrite["kind"], over: Partial<StagedWrite> = {}): StagedWrite {
  return {
    id: `staged-${kind}`,
    kind,
    state: "Written",
    title: kind === "note" ? "Visit note" : "Router",
    summary: kind === "note" ? "The note for 2026-12-01" : "The Router for 2026-12-01",
    preview: [],
    previewFingerprint: `fp-${kind}`,
    errorMessage: null,
    writtenRef: kind === "note" ? "Commlog 90001" : "Document 90002",
    stagedBy: "hygienist@carein.ai",
    stagedAt: "2026-12-01T21:20:00.000Z",
    sentBy: "hygienist@carein.ai",
    sentAt: "2026-12-01T21:38:00.000Z",
    updatedAt: "2026-12-01T21:38:00.000Z",
    existingTxStale: false,
    ...over,
  };
}

function tray() {
  render(
    <div className="p-6 max-w-[380px]">
      <StagedWritesTray
        staged={[stagedWrite("note"), stagedWrite("router")]}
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
        checkoutEnabled
        checkoutMessage={<CheckoutMessage office="roland" aptNum={900001} visitStarted ensureVisit={async () => {}} />}
      />
    </div>,
  );
}

const SHOOT = process.env.TC_SHOTS === "1";
afterEach(cleanup);

describe.skipIf(!SHOOT)("HM-1 screenshot dumps", () => {
  it("dumps the list, the workup (unseen, then seen) and the hygiene row", async () => {
    state.rows = [
      card(),
      card({ handoffId: ID_B, patientName: "Test, MangoTest", odPatientId: 12828, createdAt: "2026-12-01T21:10:00.000Z" }),
      card({ handoffId: ID_C, patientName: "Test 3, Synthetic", odPatientId: 12829, createdAt: "2026-12-01T20:50:00.000Z" }),
    ];
    state.counts = { [ID_A]: { unacknowledged: 2, total: 2 }, [ID_B]: { unacknowledged: 0, total: 1 } };
    state.messages = MESSAGES;

    const list = memoryLocation({ path: "/tc/checkout" });
    render(
      <WouterRouter hook={list.hook} searchHook={list.searchHook}>
        <div className="p-6 max-w-4xl mx-auto">
          <TcPageHeader title="Checkout" subtitle="Patients the hygiene visit sent to the front desk today" />
          <CheckoutInbox offices={["roland"]} showOfficeBadges={false} />
        </div>
      </WouterRouter>,
    );
    await waitFor(() => screen.getAllByTestId("checkout-hygiene-message-pill"));
    dump("tccheckout-hm1-01-list");
    cleanup();

    const page = memoryLocation({ path: `/tc/checkout/${ID_A}?office=roland` });
    render(
      <WouterRouter hook={page.hook} searchHook={page.searchHook}>
        <CheckoutWorkupLayout offices={["roland"]} office="roland" handoffId={ID_A} showOfficeBadges={false} />
      </WouterRouter>,
    );
    await screen.findByTestId("checkout-from-hygiene");
    await waitFor(() => screen.getByText(/No hygiene visit data/));
    dump("tccheckout-hm1-02-workup@1280x1100");
    fireEvent.click(screen.getByTestId("checkout-from-hygiene-ack"));
    await waitFor(() => {
      if (screen.queryByTestId("checkout-from-hygiene-ack")) throw new Error("still unseen");
    });
    dump("tccheckout-hm1-03-workup-seen@1280x1100");
    cleanup();

    state.hyg = {
      success: true,
      office: "roland",
      aptNum: 900001,
      cardExists: true,
      messages: [
        { ...MESSAGES[0] },
        { ...MESSAGES[1], acknowledgedAt: SEEN_AT, acknowledgedBy: "tc@carein.ai" },
      ],
    };
    tray();
    await screen.findAllByTestId("hyg-checkout-message-sent");
    dump("tccheckout-hm1-04-hyg-tray@1180x1300");
    cleanup();

    state.hyg = { success: true, office: "roland", aptNum: 900001, cardExists: false, messages: [] };
    tray();
    await screen.findByTestId("hyg-checkout-message-no-card");
    dump("tccheckout-hm1-05-hyg-no-card@1180x1100");
  });
});
