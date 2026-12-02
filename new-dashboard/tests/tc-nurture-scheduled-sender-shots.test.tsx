/**
 * Screenshot DUMPS for EL-2d (the scheduled nurture sender).
 *   pnpm exec vite build
 *   TC_SHOTS=1 pnpm exec vitest run tests/tc-nurture-scheduled-sender-shots.test.tsx
 *   node scripts/shoot-tc-nurture.mjs
 *
 *   tcnurture-20-review-sending-on    Review campaign while scheduled sending runs:
 *                                     "Next email: …", and every state an email can
 *                                     be in — Scheduled for, Sent automatically,
 *                                     Skipped (reason), Failed (reason), Needs review
 *                                     (with It went out / Send again), and an
 *                                     approved email whose case's address changed
 *   tcnurture-21-review-sending-off   the same campaign while it does not run: the
 *                                     plain "will NOT send by themselves" line
 *   tcnurture-22-outbox-sending-on    the outbox: the line, a Needs review chip and
 *                                     a "will not send" chip
 *   tcnurture-23-strip-sending-on     the case strip's one sentence while it runs
 *
 * The email text is the library's own composed text for the roland test
 * patient (tests/fixtures/tc-nurture-crown-campaign.json). NO NETWORK, NO
 * BACKEND, NO PHI: designated test-patient names only, a synthetic staff name.
 * Skipped unless TC_SHOTS=1.
 */
import * as React from "react";
import { afterEach, describe, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { NURTURE_SENDER_ACTOR, type NurtureCampaignEmail } from "@shared/tc/nurture";
import { CASE_A, CATALOG, ENR_A, campaignEmails, campaignResponse, libraryEnrollment, outboxWithCampaigns, rendered } from "./fixtures/tcNurtureCampaign";

(globalThis as Record<string, unknown>).React = React;

const api = vi.hoisted(() => ({
  getNurtureOutbox: vi.fn(),
  skipNurtureDraft: vi.fn(),
  getCaseNurture: vi.fn(),
  startNurture: vi.fn(),
  pauseNurture: vi.fn(),
  resumeNurture: vi.fn(),
  stopNurture: vi.fn(),
  getNurtureCampaign: vi.fn(),
  approveNurtureEmail: vi.fn(),
  unapproveNurtureEmail: vi.fn(),
  rescheduleNurtureEmail: vi.fn(),
  approveAllNurtureEmails: vi.fn(),
  markPatientReplied: vi.fn(),
  reviewStuckNurtureEmail: vi.fn(),
  getEmailLibraryCatalog: vi.fn(),
  editDraft: vi.fn(),
  renderEmail: vi.fn(),
  sendMessage: vi.fn(),
}));
vi.mock("@/features/tc/nurture/campaignApi", () => ({
  getNurtureOutbox: api.getNurtureOutbox,
  skipNurtureDraft: api.skipNurtureDraft,
  getCaseNurture: api.getCaseNurture,
  startNurture: api.startNurture,
  pauseNurture: api.pauseNurture,
  resumeNurture: api.resumeNurture,
  stopNurture: api.stopNurture,
  getNurtureCampaign: api.getNurtureCampaign,
  approveNurtureEmail: api.approveNurtureEmail,
  unapproveNurtureEmail: api.unapproveNurtureEmail,
  rescheduleNurtureEmail: api.rescheduleNurtureEmail,
  approveAllNurtureEmails: api.approveAllNurtureEmails,
  markPatientReplied: api.markPatientReplied,
  reviewStuckNurtureEmail: api.reviewStuckNurtureEmail,
}));
vi.mock("@/features/tc/messaging/messagingApi", () => ({
  editDraft: api.editDraft,
  renderEmail: api.renderEmail,
  sendMessage: api.sendMessage,
}));
vi.mock("@/features/tc/emailLibrary/emailLibraryApi", () => ({ getEmailLibraryCatalog: api.getEmailLibraryCatalog }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { NurtureCampaignBar } from "@/features/tc/nurture/NurtureCampaignBar";
import { NurtureCampaignReview } from "@/features/tc/nurture/NurtureCampaignReview";
import { NurtureOutbox } from "@/features/tc/nurture/NurtureOutbox";
import { TcPageHeader } from "@/features/tc/components/TcShell";

const OUT = resolve(import.meta.dirname, ".shots");
function dump(name: string) {
  mkdirSync(dirname(resolve(OUT, `${name}.html`)), { recursive: true });
  writeFileSync(resolve(OUT, `${name}.html`), document.body.innerHTML, "utf8");
}

function wrap(node: React.ReactNode) {
  const { hook } = memoryLocation({ path: "/tc/texts" });
  return render(<WouterRouter hook={hook}>{node}</WouterRouter>);
}

/** Every state at once: 0–2 scheduled, 3 sent automatically, 4 skipped, 5 failed, 6 needs review, 7 address changed. */
function mixed(): NurtureCampaignEmail[] {
  return campaignEmails({
    3: { status: "sent", sentBy: NURTURE_SENDER_ACTOR, sentAt: "2026-12-01T16:00:00.000Z", approvedBy: "tc@carein.ai" },
    4: { status: "skipped", skipReason: "opted_out" },
    5: { status: "failed", error: "The email service did not send it (Busy)." },
    6: { status: "sending", sentBy: NURTURE_SENDER_ACTOR },
    7: { status: "scheduled", approvedBy: "tc@carein.ai", approvedAt: "2026-11-30T17:00:00.000Z" },
  }).map((x, i) => ({ ...x, needsReview: i === 6, sendProblem: i === 7 ? ("address_changed" as const) : null }));
}

afterEach(() => cleanup());

describe.skipIf(!process.env.TC_SHOTS)("nurture scheduled sender shots", () => {
  api.getEmailLibraryCatalog.mockResolvedValue(CATALOG);
  api.renderEmail.mockImplementation(async () => rendered(3));

  it("20 review, sending on", async () => {
    api.getNurtureCampaign.mockResolvedValue(campaignResponse({ emails: mixed(), automaticSending: true, automaticSendingReason: null }));
    wrap(<NurtureCampaignReview office="roland" enrollmentId={ENR_A} open onOpenChange={() => {}} />);
    await screen.findAllByTestId("nurture-review-email");
    dump("tcnurture-20-review-sending-on@1280x2600");
  });

  it("21 review, sending off", async () => {
    api.getNurtureCampaign.mockResolvedValue(
      campaignResponse({ emails: campaignEmails(), automaticSending: false, automaticSendingReason: "switched_off" })
    );
    wrap(<NurtureCampaignReview office="roland" enrollmentId={ENR_A} open onOpenChange={() => {}} />);
    await screen.findAllByTestId("nurture-review-email");
    dump("tcnurture-21-review-sending-off@1280x1100");
  });

  it("22 outbox, sending on", async () => {
    const box = outboxWithCampaigns();
    box.automaticSending = true;
    box.campaigns[0].emails = mixed().filter((x) => ["scheduled", "draft", "sending"].includes(x.message.status)).slice(-3);
    api.getNurtureOutbox.mockResolvedValue(box);
    wrap(
      <div className="p-6">
        <NurtureOutbox office="roland" />
      </div>
    );
    await screen.findByTestId("outbox-auto-send-note");
    dump("tcnurture-22-outbox-sending-on@1280x1100");
  });

  it("23 case strip, sending on", async () => {
    api.getCaseNurture.mockResolvedValue({
      enabled: true,
      enrollments: [libraryEnrollment()],
      tracks: [],
      automaticSending: true,
      automaticSendingReason: null,
    });
    wrap(
      <div className="p-6">
        <TcPageHeader title="Test 2, Stedi" subtitle="Roland · Dental Crown" />
        <NurtureCampaignBar office="roland" caseId={CASE_A} onCaseChanged={() => {}} />
      </div>
    );
    await waitFor(() => screen.getByTestId("nurture-strip-auto-note"));
    dump("tcnurture-23-strip-sending-on");
  });
});
