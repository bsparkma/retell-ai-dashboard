/**
 * EL-2d — the scheduled sender, as the screens say it.
 *
 *   - Review campaign: the top line reads "Next email: <date>" while scheduled
 *     sending runs for the office, and says PLAINLY that approved emails will
 *     NOT send by themselves while it does not (with the reason)
 *   - each email's chip: Scheduled for <date> · Sent automatically <date time>
 *     · Skipped (<reason>) · Failed (<reason>) · Needs review
 *   - a "needs review" email offers exactly two choices — It went out / Send
 *     again — and neither sends anything from the browser
 *   - an approved email aimed at an address the case no longer holds says so
 *   - the outbox and the case strip say the same thing as the Review screen
 *
 * NOTHING HERE SENDS: messagingApi.sendMessage is a mock that must never be
 * called. NO NETWORK: every API is mocked. Designated test-patient names only.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import {
  NURTURE_AUTO_SEND_OFF_REASONS,
  NURTURE_AUTO_SEND_ON_NOTE,
  NURTURE_AUTOMATIC_SENDING_NOTE,
  NURTURE_SEND_PROBLEM_WORDS,
  NURTURE_SENDER_ACTOR,
  type NurtureCampaignEmail,
} from "@shared/tc/nurture";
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
import { reviewChipText } from "@/features/tc/nurture/campaignCopy";

function wrap(node: React.ReactNode) {
  const { hook } = memoryLocation({ path: "/tc/cases/x" });
  return render(<WouterRouter hook={hook}>{node}</WouterRouter>);
}

/** The ten emails with EL-2d's per-email fields, and per-index overrides of those. */
function emails(extra: Record<number, Partial<NurtureCampaignEmail>> = {}, msg: Parameters<typeof campaignEmails>[0] = {}) {
  return campaignEmails(msg).map((x, i) => ({ needsReview: false, sendProblem: null, ...x, ...(extra[i] ?? {}) }));
}

const openReview = () =>
  wrap(<NurtureCampaignReview office="roland" enrollmentId={ENR_A} open onOpenChange={() => {}} onChanged={() => {}} />);

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
  api.getEmailLibraryCatalog.mockResolvedValue(CATALOG);
  api.renderEmail.mockImplementation(async () => rendered(3));
  api.sendMessage.mockImplementation(async () => {
    throw new Error("the browser never sends a scheduled email");
  });
});
afterEach(() => {
  cleanup();
  expect(api.sendMessage).not.toHaveBeenCalled();
});

describe("Review campaign — the top line", () => {
  it("while scheduled sending runs: 'Next email: <date>' (the earliest APPROVED email) and the one sentence", async () => {
    api.getNurtureCampaign.mockResolvedValue(campaignResponse({ emails: emails(), automaticSending: true, automaticSendingReason: null }));
    openReview();
    await screen.findAllByTestId("nurture-review-email");
    const note = screen.getByTestId("nurture-auto-send-note");
    expect(note.getAttribute("data-on")).toBe("true");
    expect(note.textContent).toContain("Next email: Tue, Dec 1 · 10:00 AM.");
    expect(note.textContent).toContain(NURTURE_AUTO_SEND_ON_NOTE);
    expect(note.textContent).not.toContain("will NOT");
  });

  it("while it does not: says plainly approved emails will NOT send by themselves, with the reason", async () => {
    api.getNurtureCampaign.mockResolvedValue(
      campaignResponse({ emails: emails(), automaticSending: false, automaticSendingReason: "identity_incomplete" })
    );
    openReview();
    await screen.findAllByTestId("nurture-review-email");
    const note = screen.getByTestId("nurture-auto-send-note");
    expect(note.getAttribute("data-on")).toBe("false");
    expect(note.textContent).toContain(NURTURE_AUTOMATIC_SENDING_NOTE);
    expect(note.textContent).toContain("will NOT send by themselves");
    expect(note.textContent).toContain(NURTURE_AUTO_SEND_OFF_REASONS.identity_incomplete);
  });

  it("before the campaign loads, the safe sentence (not running)", () => {
    api.getNurtureCampaign.mockReturnValue(new Promise(() => {}));
    openReview();
    expect(screen.getByTestId("nurture-auto-send-note").textContent).toContain(NURTURE_AUTOMATIC_SENDING_NOTE);
  });
});

describe("Review campaign — each email says where it stands", () => {
  it("Scheduled for · Sent automatically · Skipped (reason) · Failed (reason) · Needs review", async () => {
    api.getNurtureCampaign.mockResolvedValue(
      campaignResponse({
        automaticSending: true,
        emails: emails(
          { 6: { needsReview: true } },
          {
            3: { status: "sent", sentBy: NURTURE_SENDER_ACTOR, sentAt: "2026-12-01T16:00:00.000Z" },
            4: { status: "skipped", skipReason: "opted_out" },
            5: { status: "failed", error: "The email service did not send it (Busy)." },
            6: { status: "sending", sentBy: NURTURE_SENDER_ACTOR },
            7: { status: "sent", sentBy: "tc@carein.ai", sentAt: "2026-12-01T16:00:00.000Z" },
          }
        ),
      })
    );
    openReview();
    const rows = await screen.findAllByTestId("nurture-review-email");
    const chip = (i: number) => within(rows[i]).getByTestId("nurture-review-chip").textContent;
    expect(chip(0)).toBe("Scheduled for Dec 1");
    expect(chip(3)).toBe("Sent automatically Tue, Dec 1 · 10:00 AM");
    expect(chip(4)).toBe("Skipped (the patient opted out)");
    expect(chip(5)).toBe("Failed (The email service did not send it (Busy).)");
    expect(chip(6)).toBe("Needs review");
    expect(chip(7)).toBe("Sent", "a hand send is not called automatic");
  });

  it("a NEEDS REVIEW email explains itself and offers It went out / Send again — each one call, nothing sent", async () => {
    api.getNurtureCampaign.mockResolvedValue(
      campaignResponse({
        automaticSending: true,
        emails: emails({ 0: { needsReview: true } }, { 0: { status: "sending", sentBy: NURTURE_SENDER_ACTOR } }),
      })
    );
    api.reviewStuckNurtureEmail.mockResolvedValue(campaignEmails()[0].message);
    openReview();
    const rows = await screen.findAllByTestId("nurture-review-email");
    const row = rows[0];
    expect(within(row).getByTestId("nurture-review-needs-review").textContent).toMatch(/may or may not have gone out\. It will not\s+be sent again on its own/);
    expect(within(row).queryByTestId("nurture-review-approve")).toBeNull();
    expect(within(row).queryByTestId("nurture-review-unapprove")).toBeNull();
    fireEvent.click(within(row).getByTestId("nurture-review-mark-sent"));
    await waitFor(() =>
      expect(api.reviewStuckNurtureEmail).toHaveBeenCalledWith("roland", campaignEmails()[0].message.messageId, "mark_sent")
    );
    fireEvent.click(within(row).getByTestId("nurture-review-send-again"));
    await waitFor(() =>
      expect(api.reviewStuckNurtureEmail).toHaveBeenCalledWith("roland", campaignEmails()[0].message.messageId, "send_again")
    );
    // A send in flight (not stuck) offers neither.
    expect(within(rows[1]).queryByTestId("nurture-review-mark-sent")).toBeNull();
  });

  it("an approved email aimed at an address the case no longer holds says it will not be sent", async () => {
    api.getNurtureCampaign.mockResolvedValue(
      campaignResponse({ automaticSending: true, emails: emails({ 1: { sendProblem: "address_changed" } }) })
    );
    openReview();
    const rows = await screen.findAllByTestId("nurture-review-email");
    expect(within(rows[1]).getByTestId("nurture-review-send-problem").textContent).toBe(NURTURE_SEND_PROBLEM_WORDS.address_changed);
    expect(within(rows[0]).queryByTestId("nurture-review-send-problem")).toBeNull();
  });

  it("the chip words are a closed set over the statuses", () => {
    const base = { scheduledFor: "2026-12-01T16:00:00.000Z", skipReason: null } as const;
    expect(reviewChipText({ ...base, status: "draft" })).toBe("Needs approval");
    expect(reviewChipText({ ...base, status: "sending" })).toBe("Sending…");
    expect(reviewChipText({ ...base, status: "sending" }, true)).toBe("Needs review");
    expect(reviewChipText({ ...base, status: "failed", error: null })).toBe("Failed (not sent)");
    expect(reviewChipText({ ...base, status: "failed", error: "x".repeat(200) }).length).toBeLessThan(100);
  });
});

describe("the outbox and the case strip say the same thing", () => {
  it("outbox: 'Next email' while running; a stuck email reads Needs review; a changed address says it will not send", async () => {
    const box = outboxWithCampaigns();
    box.automaticSending = true;
    box.campaigns[0].emails = emails({ 0: { needsReview: true }, 1: { sendProblem: "address_changed" } }, { 0: { status: "sending" } });
    api.getNurtureOutbox.mockResolvedValue(box);
    wrap(<NurtureOutbox office="roland" />);
    const note = await screen.findByTestId("outbox-auto-send-note");
    expect(note.getAttribute("data-on")).toBe("true");
    expect(note.textContent).toMatch(/^ ?Next email: /);
    const chips = screen.getAllByTestId("outbox-campaign-email-chip").map((c) => c.textContent);
    expect(chips).toContain("Needs review");
    expect(chips).toContain("Will not send: the case's email changed");
  });

  it("outbox: while not running, the plain sentence", async () => {
    api.getNurtureOutbox.mockResolvedValue({ ...outboxWithCampaigns(), automaticSending: false, automaticSendingReason: "switched_off" });
    wrap(<NurtureOutbox office="roland" />);
    const note = await screen.findByTestId("outbox-auto-send-note");
    expect(note.getAttribute("data-on")).toBe("false");
    expect(note.textContent).toContain(NURTURE_AUTOMATIC_SENDING_NOTE);
  });

  it("case strip: the ON sentence while running, the plain OFF sentence otherwise", async () => {
    const tracks: never[] = [];
    api.getCaseNurture.mockResolvedValue({
      enabled: true,
      enrollments: [libraryEnrollment()],
      tracks,
      automaticSending: true,
      automaticSendingReason: null,
    });
    const first = wrap(<NurtureCampaignBar office="roland" caseId={CASE_A} onCaseChanged={() => {}} />);
    expect((await screen.findByTestId("nurture-strip-auto-note")).textContent).toBe(NURTURE_AUTO_SEND_ON_NOTE);
    first.unmount();
    api.getCaseNurture.mockResolvedValue({
      enabled: true,
      enrollments: [libraryEnrollment()],
      tracks,
      automaticSending: false,
      automaticSendingReason: "switched_off",
    });
    wrap(<NurtureCampaignBar office="roland" caseId={CASE_A} onCaseChanged={() => {}} />);
    expect((await screen.findByTestId("nurture-strip-auto-note")).textContent).toBe(NURTURE_AUTOMATIC_SENDING_NOTE);
  });
});
