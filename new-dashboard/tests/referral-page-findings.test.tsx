/**
 * SP-1b, the office side of findings sent back through the secure referral page.
 *
 *   1. The shared vocabulary: 'secure_page' is a RECORDED channel staff can
 *      never pick; referralFindings takes the LATEST submission since the last
 *      send; a submission is a reply (it clears "No reply 7+ days"); its label
 *      is "From specialist · Secure page" on the history and the card line.
 *   2. The hub card shows "Findings received <date>" beside the other badges.
 *   3. The files: AttachmentList lists STAFF files only (View); the
 *      specialist's are their own group "From the specialist's office", each
 *      tagged "External file", and they DOWNLOAD — never window.open.
 *   (The staff channel picker iterates TC_REFERRAL_CORRESPONDENCE_CHANNELS: the four.)
 *
 * No PHI: the patients are the synthetic fixtures.
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

(globalThis as Record<string, unknown>).React = React;

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import {
  REFERRAL_EXTERNAL_FILE_TAG,
  REFERRAL_FINDINGS_LABEL,
  REFERRAL_PAGE_ACTOR,
  REFERRAL_SPECIALIST_FILES_HEADING,
  TC_REFERRAL_CORRESPONDENCE_CHANNELS,
  TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS,
  TcReferral as TcReferralSchema,
  TcReferralAttachment as TcReferralAttachmentSchema,
  TcReferralCorrespondenceRequest,
  referralCorrespondenceLabel,
  referralFindings,
  referralFindingsBadge,
  referralLastContactLine,
  referralQuiet,
  specialistAttachments,
  staffAttachments,
  type TcReferralAttachment,
  type TcReferralEvent,
} from "@shared/tc/referrals";
import { HubCard } from "@/pages/tc/TcReferralsHub";
import { AttachmentList, SpecialistFileList, downloadAttachment } from "@/features/tc/referrals/ReferralsPanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

let n = 0;
function ev(over: Partial<TcReferralEvent>): TcReferralEvent {
  n += 1;
  return {
    eventId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    fromStatus: "sent",
    toStatus: "sent",
    actor: "tc@carein.ai",
    at: "2026-11-10T15:00:00.000Z",
    note: "",
    verb: null,
    ...over,
  };
}
const SEND = (at: string) => ev({ fromStatus: "approved", toStatus: "sent", verb: "send", at });
const FINDINGS = (at: string, note = "") =>
  ev({ verb: "correspondence", actor: REFERRAL_PAGE_ACTOR, at, note, correspondence: { direction: "from", party: "specialist", channel: "secure_page" } });

const REF_ID = "9b1c2d3e-4f50-4a61-8b72-938495a6b7c8";
const file = (over: Partial<TcReferralAttachment>): TcReferralAttachment =>
  TcReferralAttachmentSchema.parse({
    attachmentId: `00000000-0000-4000-8000-${String((n += 1)).padStart(12, "0")}`,
    referralId: REF_ID,
    fileName: "bitewing #3.png",
    contentType: "image/png",
    sizeBytes: 1200,
    uploadedBy: "tc@carein.ai",
    uploadedAt: "2026-11-20T14:00:00.000Z",
    ...over,
  });

describe("1: the shared vocabulary", () => {
  it("'secure_page' is recorded, never a staff channel; a staff request naming it is refused", () => {
    expect([...TC_REFERRAL_CORRESPONDENCE_CHANNELS]).toEqual(["phone", "email", "fax", "other"]);
    expect([...TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS]).toEqual(["phone", "email", "fax", "other", "secure_page"]);
    expect(TcReferralCorrespondenceRequest.safeParse({ direction: "from", party: "specialist", channel: "secure_page", note: "x" }).success).toBe(false);
    expect(TcReferralCorrespondenceRequest.safeParse({ direction: "from", party: "specialist", channel: "fax", note: "x" }).success).toBe(true);
  });

  it("referralFindings: the latest submission since the LAST send; none before a send counts", () => {
    expect(referralFindings([SEND("2026-11-01T15:00:00.000Z")])).toBeNull();
    expect(
      referralFindings([SEND("2026-11-01T15:00:00.000Z"), FINDINGS("2026-11-02T15:00:00.000Z"), FINDINGS("2026-11-04T15:00:00.000Z")]),
    ).toEqual({ at: "2026-11-04T15:00:00.000Z" });
    expect(
      referralFindings([FINDINGS("2026-11-02T15:00:00.000Z"), SEND("2026-11-05T15:00:00.000Z")]),
    ).toBeNull();
    // Staff's own logged email from the specialist is not "findings".
    expect(
      referralFindings([
        SEND("2026-11-01T15:00:00.000Z"),
        ev({ verb: "correspondence", at: "2026-11-02T15:00:00.000Z", correspondence: { direction: "from", party: "specialist", channel: "email" } }),
      ]),
    ).toBeNull();
  });

  it("a submission is a reply: it clears the quiet chip", () => {
    const r = { status: "sent" as const, statusChangedAt: "2026-11-01T15:00:00.000Z" };
    const now = new Date("2026-11-12T15:00:00.000Z");
    expect(referralQuiet(r, [SEND(r.statusChangedAt)], now)).not.toBeNull();
    expect(referralQuiet(r, [SEND(r.statusChangedAt), FINDINGS("2026-11-09T15:00:00.000Z")], now)).toBeNull();
  });

  it("the label: 'From specialist · Secure page' on the history and the card line; the badge text", () => {
    expect(REFERRAL_FINDINGS_LABEL).toBe("From specialist · Secure page");
    expect(referralCorrespondenceLabel({ direction: "from", party: "specialist", channel: "secure_page" })).toBe(REFERRAL_FINDINGS_LABEL);
    expect(referralCorrespondenceLabel({ direction: "to", party: "patient", channel: "phone" })).toBe("Phone call to the patient");
    expect(
      referralLastContactLine({ direction: "from", party: "specialist", channel: "secure_page", note: "", actor: REFERRAL_PAGE_ACTOR, at: "2026-11-30T16:00:00.000Z" }, "America/Chicago"),
    ).toBe("Last contact: From specialist · Secure page, Nov 30");
    expect(referralFindingsBadge({ findings: { at: "2026-12-01T03:30:00.000Z" } })).toBe("Findings received Nov 30");
    expect(referralFindingsBadge({ findings: null })).toBeNull();
  });

  it("an attachment without a source reads as staff; the two helpers split them", () => {
    const old = file({});
    expect(old.source).toBe("staff");
    const theirs = file({ fileName: "consult.pdf", contentType: "application/pdf", source: "specialist_page" });
    expect(staffAttachments([old, theirs])).toEqual([old]);
    expect(specialistAttachments([old, theirs])).toEqual([theirs]);
  });
});

describe("2: the hub card badge", () => {
  const base = {
    referralId: REF_ID,
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    tcCaseId: null,
    sourceKind: "manual",
    sourceRef: "",
    referringProvider: "",
    directoryEntryId: null,
    practiceName: "River Endodontics",
    specialty: "Endodontics",
    reason: "Possible cracked tooth",
    teeth: [3],
    urgency: "routine",
    narrative: "",
    status: "sent",
    statusChangedAt: "2026-11-24T15:00:00.000Z",
    statusChangedBy: "tc@carein.ai",
    createdBy: "tc@carein.ai",
    createdAt: "2026-11-20T14:00:00.000Z",
    updatedAt: "2026-11-24T16:00:00.000Z",
  };

  it('shows "Findings received <date>" beside Viewed, and the card line names the secure page', () => {
    const r = TcReferralSchema.parse({
      ...base,
      viewed: { at: "2026-11-24T16:00:00.000Z" },
      findings: { at: "2026-11-26T18:00:00.000Z" },
      lastCorrespondence: { direction: "from", party: "specialist", channel: "secure_page", note: "Consult done.", actor: REFERRAL_PAGE_ACTOR, at: "2026-11-26T18:00:00.000Z" },
    });
    render(<HubCard referral={r} now={new Date("2026-11-30T15:00:00.000Z")} onOpen={() => {}} />);
    expect(screen.getByTestId("referral-response-findings").textContent).toBe("Findings received Nov 26");
    expect(screen.getByTestId("referral-response-viewed")).toBeTruthy();
    expect(screen.getByText(/Last contact: From specialist · Secure page/)).toBeTruthy();
  });

  it("no findings → no badge", () => {
    render(<HubCard referral={TcReferralSchema.parse(base)} now={new Date("2026-11-30T15:00:00.000Z")} onOpen={() => {}} />);
    expect(screen.queryByTestId("referral-response-findings")).toBeNull();
  });
});

describe("3: the files", () => {
  const staffFile = () => file({ fileName: "bitewing #3.png" });
  const theirFile = () => file({ fileName: "consult letter.pdf", contentType: "application/pdf", source: "specialist_page" });

  it("AttachmentList shows staff files only; SpecialistFileList the specialist's, headed and tagged, as downloads", () => {
    const files = [staffFile(), theirFile()];
    const onView = vi.fn();
    const onDownload = vi.fn();
    render(
      <>
        <AttachmentList attachments={files} onView={onView} />
        <SpecialistFileList attachments={files} onDownload={onDownload} />
      </>,
    );
    const staff = screen.getByTestId("referral-attachments");
    expect(within(staff).getByRole("button", { name: "View bitewing #3.png" })).toBeTruthy();
    expect(within(staff).queryByText(/consult letter/)).toBeNull();
    const group = screen.getByTestId("referral-specialist-files");
    expect(within(group).getByText(REFERRAL_SPECIALIST_FILES_HEADING)).toBeTruthy();
    expect(REFERRAL_SPECIALIST_FILES_HEADING).toBe("From the specialist's office");
    expect(within(group).getByTestId("referral-external-file-tag").textContent).toBe(REFERRAL_EXTERNAL_FILE_TAG);
    expect(REFERRAL_EXTERNAL_FILE_TAG).toBe("External file");
    expect(within(group).queryByRole("button", { name: /^View / })).toBeNull();
    fireEvent.click(within(group).getByRole("button", { name: "Download consult letter.pdf" }));
    expect(onDownload).toHaveBeenCalledWith(files[1]);
    expect(onView).not.toHaveBeenCalled();
  });

  it("no specialist files → no group; only specialist files → no staff list", () => {
    const { container } = render(<SpecialistFileList attachments={[staffFile()]} onDownload={() => {}} />);
    expect(container.innerHTML).toBe("");
    cleanup();
    const r = render(<AttachmentList attachments={[theirFile()]} onView={() => {}} />);
    expect(r.container.innerHTML).toBe("");
  });

  it("downloadAttachment saves through an <a download>, never window.open", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    await downloadAttachment(async () => "blob:fake-url", "consult letter.pdf");
    expect(open).not.toHaveBeenCalled();
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe("consult letter.pdf");
    expect(clicked[0].getAttribute("href")).toBe("blob:fake-url");
    expect(document.body.contains(clicked[0])).toBe(false);
  });

  it("a failed download is a toast, not a silent nothing", async () => {
    await downloadAttachment(async () => {
      throw new Error("HTTP 502");
    }, "x.pdf");
    expect(toastMock.error).toHaveBeenCalled();
  });
});
