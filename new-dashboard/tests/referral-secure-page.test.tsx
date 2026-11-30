/**
 * SP-1a, the office side of the secure referral page.
 *
 *   1. The shared vocabulary: page_viewed is the last verb, never a move,
 *      not a reply (the "No reply 7+ days" chip stays), and referralViewed
 *      takes the FIRST view since the latest send.
 *   2. The hub card and the referral detail show "Viewed <date>" beside the
 *      received / scheduled badges; nothing when there was no view.
 *   3. The history line names it.
 *   4. Settings → Referrals: "Sign out their devices" per specialist with an
 *      email, behind a confirm dialog; it calls the one endpoint.
 *
 * No PHI: the patients are the synthetic fixtures.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

(globalThis as Record<string, unknown>).React = React;

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

const ref = vi.hoisted(() => ({
  getReferralsStatus: vi.fn(),
  listReferrals: vi.fn(),
  listDirectory: vi.fn(),
  listReferralAttachments: vi.fn(),
  getReferralSettings: vi.fn(),
  signOutDirectoryDevices: vi.fn(),
}));
vi.mock("@/features/tc/referrals/referralsApi", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/tc/referrals/referralsApi")>();
  return { ...real, ...ref };
});

import {
  REFERRAL_PAGE_ACTOR,
  REFERRAL_QUIET_IGNORED_VERBS,
  TC_REFERRAL_ALL_EVENT_VERBS,
  TC_REFERRAL_R610_EVENT_VERBS,
  TcReferral as TcReferralSchema,
  TcReferralVerb,
  referralLastSendProblem,
  referralQuiet,
  referralViewed,
  referralViewedBadge,
  type TcReferral,
  type TcReferralDirectoryEntry,
  type TcReferralEvent,
} from "@shared/tc/referrals";
import { HubCard } from "@/pages/tc/TcReferralsHub";
import { REFERRAL_EVENT_LABELS } from "@/features/tc/referrals/ReferralTimeline";
import { ReferralsSection } from "@/features/tc/settings/ReferralsSection";

let n = 0;
function ev(over: Partial<TcReferralEvent>): TcReferralEvent {
  n += 1;
  return {
    eventId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    fromStatus: "sent",
    toStatus: "sent",
    actor: "tc@carein.ai",
    at: `2026-11-${String(10 + (n % 15)).padStart(2, "0")}T15:00:00.000Z`,
    note: "",
    verb: null,
    ...over,
  };
}
const SEND = (at?: string) => ev({ fromStatus: "approved", toStatus: "sent", verb: "send", ...(at ? { at } : {}) });
const VIEW = (at: string) => ev({ verb: "page_viewed", actor: REFERRAL_PAGE_ACTOR, at });

describe("1: the shared vocabulary", () => {
  it("page_viewed is the last verb, after R6.10's frozen list, and no route can name it", () => {
    expect([...TC_REFERRAL_ALL_EVENT_VERBS]).toEqual([...TC_REFERRAL_R610_EVENT_VERBS, "page_viewed"]);
    expect(TcReferralVerb.options.includes("page_viewed" as never)).toBe(false);
    expect(REFERRAL_PAGE_ACTOR).toBe("system:specialist-page");
  });

  it("a view is not a reply: the quiet chip stays", () => {
    expect(REFERRAL_QUIET_IGNORED_VERBS).toContain("page_viewed");
    const now = new Date("2026-11-30T15:00:00.000Z");
    const r = { status: "sent" as const, statusChangedAt: "2026-11-10T15:00:00.000Z" };
    expect(referralQuiet(r, [VIEW("2026-11-28T15:00:00.000Z")], now)).toEqual({ since: "2026-11-10T15:00:00.000Z", days: 20 });
  });

  it("a view never moves anything: it hides no send problem", () => {
    const failed = [ev({ verb: "send_failed", fromStatus: "approved", toStatus: "approved", note: "ACS down" })];
    expect(referralLastSendProblem([...failed, VIEW("2026-11-20T15:00:00.000Z")])).toEqual(referralLastSendProblem(failed));
  });

  it("referralViewed: the FIRST view since the latest send; nothing before a view", () => {
    expect(referralViewed(undefined)).toBeNull();
    expect(referralViewed([SEND()])).toBeNull();
    expect(referralViewed([SEND(), VIEW("2026-11-20T15:00:00.000Z"), VIEW("2026-11-21T15:00:00.000Z")])).toEqual({
      at: "2026-11-20T15:00:00.000Z",
    });
    // A later send starts clean.
    expect(referralViewed([SEND(), VIEW("2026-11-20T15:00:00.000Z"), SEND("2026-11-22T15:00:00.000Z")])).toBeNull();
  });

  it("referralViewedBadge: the office's day (Central), not UTC's", () => {
    expect(referralViewedBadge({ viewed: null })).toBeNull();
    expect(referralViewedBadge({})).toBeNull();
    expect(referralViewedBadge({ viewed: { at: "2026-11-30T15:00:00.000Z" } })).toBe("Viewed Nov 30");
    // 22:30 CST on Nov 29 is 04:30 UTC on Nov 30: the office's day is the 29th.
    expect(referralViewedBadge({ viewed: { at: "2026-11-30T04:30:00.000Z" } })).toBe("Viewed Nov 29");
  });
});

const CASE_ID = "1b1c2d3e-4f50-4a61-8b72-938495a6b7c8";
function referral(over: Partial<TcReferral> = {}): TcReferral {
  return TcReferralSchema.parse({
    referralId: "9b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    tcCaseId: CASE_ID,
    sourceKind: "case",
    sourceRef: CASE_ID,
    referringProvider: "DOC1",
    directoryEntryId: null,
    practiceName: "River Endodontics",
    specialty: "Endodontics",
    reason: "Possible cracked tooth",
    teeth: [3],
    urgency: "soon",
    narrative: "",
    status: "sent",
    statusChangedAt: "2026-11-20T15:00:00.000Z",
    statusChangedBy: "tc@carein.ai",
    createdBy: "tc@carein.ai",
    createdAt: "2026-11-20T14:00:00.000Z",
    updatedAt: "2026-11-20T15:00:00.000Z",
    ...over,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  ref.getReferralsStatus.mockResolvedValue({ success: true, office: "roland", enabled: true });
  ref.listDirectory.mockResolvedValue([]);
  ref.listReferralAttachments.mockResolvedValue([]);
});
afterEach(cleanup);

describe("2: the hub card shows Viewed beside the other response badges", () => {
  const NOW = new Date("2026-11-30T15:00:00.000Z");

  it("Viewed <date>, beside Patient scheduled", () => {
    render(
      <HubCard
        referral={referral({ viewed: { at: "2026-11-24T16:00:00.000Z" }, scheduledDate: "2026-12-03" })}
        now={NOW}
        onOpen={() => {}}
      />,
    );
    const card = screen.getByTestId("tc-hub-card");
    const viewed = within(card).getByTestId("referral-response-viewed");
    expect(viewed.textContent).toBe("Viewed Nov 24");
    expect(viewed.getAttribute("title")).toMatch(/secure page/);
    expect(within(card).getByTestId("referral-response-scheduled")).toBeTruthy();
    expect(viewed.parentElement).toBe(within(card).getByTestId("referral-response-scheduled").parentElement);
  });

  it("no view: no Viewed badge", () => {
    render(<HubCard referral={referral()} now={NOW} onOpen={() => {}} />);
    expect(screen.queryByTestId("referral-response-viewed")).toBeNull();
  });

  it("the schema accepts the field and omits it when absent", () => {
    expect(referral({ viewed: { at: "2026-11-24T16:00:00.000Z" } }).viewed).toEqual({ at: "2026-11-24T16:00:00.000Z" });
    expect("viewed" in referral()).toBe(false);
  });
});

describe("3: the history names it", () => {
  it("page_viewed has its own line", () => {
    expect(REFERRAL_EVENT_LABELS.page_viewed).toBe("Specialist viewed the referral on the secure page");
  });
});

describe("4: Settings → Referrals — Sign out their devices", () => {
  function entry(over: Partial<TcReferralDirectoryEntry> = {}): TcReferralDirectoryEntry {
    return {
      entryId: "8a1c2d3e-4f50-4a61-8b72-938495a6b7c8",
      officeId: "roland",
      practiceName: "River Endodontics",
      specialistName: "Dr. Endo Example",
      specialty: "Endodontics",
      contactPerson: "Front Desk",
      email: "referrals@endo.example.test",
      phone: "479-555-0100",
      fax: "",
      notes: "",
      preferredFormatNotes: "",
      active: true,
      createdBy: "tc@carein.ai",
      createdAt: "2026-10-15T15:00:00.000Z",
      updatedBy: "tc@carein.ai",
      updatedAt: "2026-10-15T15:00:00.000Z",
      ...over,
    };
  }
  beforeEach(() => {
    ref.getReferralSettings.mockResolvedValue({
      success: true,
      office: "roland",
      signoffRequired: { value: true, source: "default" },
      autosendOnApproval: { value: false, source: "default" },
      canEdit: true,
      updatedBy: null,
      updatedAt: null,
    });
  });

  it("asks first, then signs out that specialist's devices and says how many", async () => {
    ref.listDirectory.mockResolvedValue([entry(), entry({ entryId: "7a1c2d3e-4f50-4a61-8b72-938495a6b7c8", practiceName: "No Email Ortho", email: "" })]);
    ref.signOutDirectoryDevices.mockResolvedValue(2);
    render(<ReferralsSection office="roland" />);
    const buttons = await screen.findAllByTestId("tc-referral-sign-out-devices");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute("aria-label")).toBe("Sign out their devices: River Endodontics");
    fireEvent.click(buttons[0]);
    const dialog = await screen.findByTestId("tc-referral-sign-out-dialog");
    expect(dialog.textContent).toMatch(/referrals@endo\.example\.test/);
    expect(dialog.textContent).toMatch(/trust for 30 days/);
    expect(ref.signOutDirectoryDevices).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("tc-referral-sign-out-confirm"));
    await waitFor(() => expect(ref.signOutDirectoryDevices).toHaveBeenCalledWith("roland", "8a1c2d3e-4f50-4a61-8b72-938495a6b7c8"));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Signed out 2 devices"));
  });

  it("cancel changes nothing", async () => {
    ref.listDirectory.mockResolvedValue([entry()]);
    render(<ReferralsSection office="roland" />);
    fireEvent.click(await screen.findByTestId("tc-referral-sign-out-devices"));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByTestId("tc-referral-sign-out-dialog")).toBeNull());
    expect(ref.signOutDirectoryDevices).not.toHaveBeenCalled();
  });
});
