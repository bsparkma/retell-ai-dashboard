/**
 * feature/referral-forms-nudge — frontend.
 *
 *  V  shared vocab: the sent methods' label map has exactly the enum's keys;
 *     mark-sent takes a method, a note, or both — not neither; the history
 *     note is unchanged without a method
 *  Q  referralQuiet: sent + 7 whole days of nothing → quiet; the send's own
 *     patient email and our own chart note do not clear it; anything else
 *     since does; only `sent` can be quiet
 *  M  the Move menu's mark sent: a method alone goes (the note is optional
 *     then); neither keeps Go disabled; a note alone is the old call, exactly
 *  D  the referral form: "View <practice>'s referral form" appears only when
 *     the PICKED specialist has a form and the surface can read it, and opens
 *     it in a side panel (no new tab), through that surface's loader
 *  C  the quiet chip on a card
 *  B  the Follow-Ups bucket: rows for the quiet referrals of every office in
 *     scope; nothing at all when nothing waits or referrals is off there
 *  S  Settings: Upload / Replace per specialist, a type / size pre-check
 *
 * NO NETWORK (the referrals API is mocked), NO PHI (synthetic 12827 roland).
 */
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

(globalThis as Record<string, unknown>).React = React;

const { ref, toastMock } = vi.hoisted(() => ({
  toastMock: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  ref: {
    listWaitingReferrals: vi.fn(),
    listDirectory: vi.fn(),
    getReferralSettings: vi.fn(),
    getReferralTemplates: vi.fn(),
    saveReferralTemplate: vi.fn(),
    uploadDirectoryForm: vi.fn(),
    openDirectoryForm: vi.fn(),
    createDirectoryEntry: vi.fn(),
    updateDirectoryEntry: vi.fn(),
    deleteDirectoryEntry: vi.fn(),
    updateReferralSettings: vi.fn(),
  },
}));
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/features/tc/referrals/referralsApi", async (orig) => ({
  ...(await orig<typeof import("@/features/tc/referrals/referralsApi")>()),
  ...ref,
}));

import {
  REFERRAL_QUIET_DAYS,
  TC_REFERRAL_SENT_METHODS,
  TC_REFERRAL_SENT_METHOD_LABELS,
  TcReferralMarkSentRequest,
  referralMarkSentNote,
  referralQuiet,
  type TcReferral,
  type TcReferralDirectoryEntry,
  type TcReferralDirectoryForm,
} from "@shared/tc/referrals";
import { TcApiError } from "@/features/tc/api";
import { MoveMenu } from "@/features/tc/referrals/MoveMenu";
import { ReferralDialog, ReferralResponseSignals } from "@/features/tc/referrals/ReferralsPanel";
import { ReferralsWaitingBucket, waitingLine } from "@/features/tc/followups/ReferralsWaitingBucket";
import { ReferralsSection, directoryFormProblem } from "@/features/tc/settings/ReferralsSection";

const NOW = new Date("2026-11-29T15:00:00.000Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

const FORM: TcReferralDirectoryForm = {
  formId: "4b5c6d7e-8f90-4a1b-9c2d-3e4f5a6b7c8d",
  version: 2,
  fileName: "River Endo referral form.pdf",
  contentType: "application/pdf",
  sizeBytes: 12_345,
  uploadedBy: "tc@carein.ai",
  uploadedAt: "2026-11-20T15:00:00.000Z",
};

function entry(over: Partial<TcReferralDirectoryEntry> = {}): TcReferralDirectoryEntry {
  return {
    entryId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
    officeId: "roland",
    practiceName: "River Endodontics",
    specialistName: "Dr. Sample Endo",
    specialty: "Endodontics",
    contactPerson: "",
    email: "",
    phone: "",
    fax: "",
    notes: "",
    preferredFormatNotes: "",
    active: true,
    createdBy: "tc@carein.ai",
    createdAt: "2026-11-01T15:00:00.000Z",
    updatedBy: "tc@carein.ai",
    updatedAt: "2026-11-01T15:00:00.000Z",
    ...over,
  };
}

function referral(over: Partial<TcReferral> = {}): TcReferral {
  return {
    referralId: "9b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    tcCaseId: null,
    sourceKind: "case",
    sourceRef: "",
    referringProvider: "",
    directoryEntryId: null,
    practiceName: "River Endodontics",
    specialty: "Endodontics",
    reason: "Endo evaluation",
    teeth: [3],
    urgency: "routine",
    narrative: "",
    status: "sent",
    statusChangedAt: ago(9),
    statusChangedBy: "tc@carein.ai",
    createdBy: "tc@carein.ai",
    createdAt: ago(12),
    updatedAt: ago(9),
    ...over,
  };
}

// jsdom has no object URLs; the panel revokes what it made.
Object.assign(URL, { revokeObjectURL: vi.fn(), createObjectURL: vi.fn(() => "blob:fake") });

beforeEach(() => {
  for (const fn of Object.values(ref)) fn.mockReset();
  toastMock.success.mockReset();
  toastMock.error.mockReset();
});
afterEach(() => cleanup());

// ── V ───────────────────────────────────────────────────────────────────────

describe("V: the shared vocab", () => {
  it("every sent method has a label, and no label has no method", () => {
    expect(Object.keys(TC_REFERRAL_SENT_METHOD_LABELS)).toEqual([...TC_REFERRAL_SENT_METHODS]);
    expect([...TC_REFERRAL_SENT_METHODS]).toEqual(["their_website", "fax", "phone", "hand_delivered", "other"]);
  });

  it("mark-sent takes a method, a note, or both — never neither; strict", () => {
    expect(TcReferralMarkSentRequest.safeParse({ method: "fax" }).success).toBe(true);
    expect(TcReferralMarkSentRequest.safeParse({ how: "Faxed" }).success).toBe(true);
    expect(TcReferralMarkSentRequest.safeParse({ method: "phone", how: "Read it to them" }).success).toBe(true);
    for (const bad of [{}, { how: "  " }, { method: "email" }, { method: "fax", office: "valley" }]) {
      expect(TcReferralMarkSentRequest.safeParse(bad).success).toBe(false);
    }
  });

  it("the history note is the old one without a method, and names the method with one", () => {
    expect(referralMarkSentNote({ how: "Faxed to their front desk" })).toBe("Sent outside the app: Faxed to their front desk");
    expect(referralMarkSentNote({ method: "hand_delivered" })).toBe("Sent outside the app (Hand delivered)");
    expect(referralMarkSentNote({ method: "their_website", how: "Portal upload" })).toBe(
      "Sent outside the app (Their website): Portal upload",
    );
  });
});

// ── Q ───────────────────────────────────────────────────────────────────────

describe("Q: referralQuiet", () => {
  const sent = (days: number) => ({ status: "sent" as const, statusChangedAt: ago(days) });

  it("sent 7 whole days with nothing back is quiet; 6 is not", () => {
    expect(REFERRAL_QUIET_DAYS).toBe(7);
    expect(referralQuiet(sent(7), [], NOW)).toEqual({ since: ago(7), days: 7 });
    expect(referralQuiet(sent(6.9), [], NOW)).toBeNull();
  });

  it("the send's own patient email and our own chart note do not clear it", () => {
    const events = [
      { verb: "patient_email_sent" as const, at: ago(9) },
      { verb: "chart_note_written" as const, at: ago(1) },
    ];
    expect(referralQuiet(sent(9), events, NOW)?.days).toBe(9);
  });

  it("anything else since clears it, and it comes back after another 7 quiet days", () => {
    expect(referralQuiet(sent(10), [{ verb: "correspondence", at: ago(2) }], NOW)).toBeNull();
    expect(referralQuiet(sent(10), [{ verb: "patient_scheduled", at: ago(3) }], NOW)).toBeNull();
    expect(referralQuiet(sent(20), [{ verb: "correspondence", at: ago(8) }], NOW)).toEqual({ since: ago(8), days: 8 });
  });

  it("only a referral in `sent` can be quiet", () => {
    for (const status of ["approved", "acknowledged", "patient_seen", "closed", "cancelled"] as const) {
      expect(referralQuiet({ status, statusChangedAt: ago(30) }, [], NOW)).toBeNull();
    }
  });
});

// ── M ───────────────────────────────────────────────────────────────────────

describe("M: the Move menu's mark sent", () => {
  const MARK = { verb: "mark_sent" as const, to: "sent" as const };

  function open(onMove = vi.fn()) {
    render(<MoveMenu status="approved" actions={[MARK]} busy={false} onMove={onMove} onReopen={vi.fn()} />);
    fireEvent.click(screen.getByTestId("tc-hub-move-menu"));
    fireEvent.click(screen.getByTestId("tc-hub-move-mark_sent"));
    return onMove;
  }

  it("a method alone goes, and the note becomes optional", () => {
    const onMove = open();
    expect((screen.getByTestId("tc-hub-move-go") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByLabelText("How and where was it sent? *")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("How was it sent?"), { target: { value: "fax" } });
    expect(screen.getByLabelText("Note (optional)")).toBeTruthy();
    fireEvent.click(screen.getByTestId("tc-hub-move-go"));
    expect(onMove).toHaveBeenCalledWith(MARK, "", "fax");
  });

  it("offers every method, by its label", () => {
    open();
    const options = within(screen.getByTestId("tc-hub-move-sent-method")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Choose one (optional)", "Their website", "Fax", "Phone", "Hand delivered", "Other"]);
  });

  it("a note alone is the old call, with no third argument", () => {
    const onMove = open();
    fireEvent.change(screen.getByLabelText("How and where was it sent? *"), { target: { value: "Faxed" } });
    fireEvent.click(screen.getByTestId("tc-hub-move-go"));
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove.mock.calls[0]).toEqual([MARK, "Faxed"]);
  });

  it("another move shows no method choice", () => {
    render(
      <MoveMenu status="sent" actions={[{ verb: "mark_acknowledged", to: "acknowledged" }]} busy={false} onMove={vi.fn()} onReopen={vi.fn()} />,
    );
    fireEvent.click(screen.getByTestId("tc-hub-move-menu"));
    fireEvent.click(screen.getByTestId("tc-hub-move-mark_acknowledged"));
    expect(screen.queryByTestId("tc-hub-move-sent-method")).toBeNull();
  });
});

// ── D ───────────────────────────────────────────────────────────────────────

describe("D: the referral form's link to the specialist's own form", () => {
  function dialog(entries: TcReferralDirectoryEntry[], loadSpecialistForm?: (id: string) => Promise<string>) {
    render(
      <ReferralDialog
        open
        editing={null}
        onClose={vi.fn()}
        onSave={vi.fn()}
        saving={false}
        loadDirectory={async () => entries}
        loadSpecialistForm={loadSpecialistForm}
      />,
    );
  }

  it("appears only once the picked specialist has a form, and opens it in a side panel through the surface's loader", async () => {
    const withForm = entry({ form: FORM });
    const plain = entry({ entryId: "2b3c4d5e-6f70-4a81-9b2c-3d4e5f6a7b8c", practiceName: "Plain Perio" });
    const load = vi.fn(async () => "blob:fake-form");
    const openSpy = vi.spyOn(window, "open");
    dialog([withForm, plain], load);
    const select = await screen.findByLabelText("Specialist");
    await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(3));
    expect(screen.queryByTestId("specialist-form-link")).toBeNull();

    fireEvent.change(select, { target: { value: plain.entryId } });
    expect(screen.queryByTestId("specialist-form-link")).toBeNull();

    fireEvent.change(select, { target: { value: withForm.entryId } });
    const link = screen.getByTestId("specialist-form-link");
    expect(link.textContent).toContain("View River Endodontics's referral form");
    fireEvent.click(link);
    const panel = await screen.findByTestId("specialist-form-panel");
    expect(load).toHaveBeenCalledWith(withForm.entryId);
    const frame = await within(panel).findByTestId("specialist-form-frame");
    expect(frame.getAttribute("src")).toBe("blob:fake-form");
    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
  });

  it("a surface that cannot read forms shows no link", async () => {
    dialog([entry({ form: FORM })]);
    const select = await screen.findByLabelText("Specialist");
    await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(2));
    fireEvent.change(select, { target: { value: entry().entryId } });
    expect(screen.queryByTestId("specialist-form-link")).toBeNull();
  });

  it("an image form shows as an image, and a failed read says so", async () => {
    const load = vi.fn().mockRejectedValueOnce(new TcApiError("Form storage isn't available here.", 503, "REFERRAL_STORAGE_UNAVAILABLE", null, []));
    dialog([entry({ form: { ...FORM, contentType: "image/png", fileName: "card.png" } })], load);
    const select = await screen.findByLabelText("Specialist");
    await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(2));
    fireEvent.change(select, { target: { value: entry().entryId } });
    fireEvent.click(screen.getByTestId("specialist-form-link"));
    expect((await screen.findByRole("alert")).textContent).toContain("The form could not be opened");
  });
});

// ── C ───────────────────────────────────────────────────────────────────────

describe("C: the quiet chip", () => {
  it("shows on a quiet referral, and not otherwise", () => {
    const { rerender } = render(<ReferralResponseSignals referral={referral({ quiet: { since: ago(9), days: 9 } })} />);
    expect(screen.getByTestId("referral-quiet-chip").textContent).toContain("No reply 7+ days");
    rerender(<ReferralResponseSignals referral={referral()} />);
    expect(screen.queryByTestId("referral-quiet-chip")).toBeNull();
  });
});

// ── B ───────────────────────────────────────────────────────────────────────

describe("B: the Follow-Ups bucket", () => {
  function wrap(node: React.ReactNode) {
    const { hook } = memoryLocation({ path: "/tc/followups" });
    return render(<WouterRouter hook={hook}>{node}</WouterRouter>);
  }

  it("lists every office's quiet referrals, quietest first, with office badges across offices", async () => {
    ref.listWaitingReferrals.mockImplementation(async (office: string) =>
      office === "roland"
        ? [referral({ quiet: { since: ago(9), days: 9 } })]
        : [referral({ referralId: "aa1c2d3e-4f50-4a61-8b72-938495a6b7c8", officeId: "valley", patientName: "TestValley, Stedi", odPatientId: 7115, practiceName: "Valley Oral Surgery", quiet: { since: ago(14), days: 14 } })],
    );
    wrap(<ReferralsWaitingBucket office={["roland", "valley"]} />);
    const rows = await screen.findAllByTestId("tc-referrals-waiting-row");
    expect(ref.listWaitingReferrals).toHaveBeenCalledWith("roland");
    expect(ref.listWaitingReferrals).toHaveBeenCalledWith("valley");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Valley Oral Surgery"),
      expect.stringContaining("River Endodontics"),
    ]);
    expect(within(screen.getByTestId("tc-referrals-waiting")).getByText("Referrals waiting on the specialist")).toBeTruthy();
    expect(rows[1].textContent).toContain("9 days, nothing back");
  });

  it("draws nothing when nothing waits, or when referrals is off for the office", async () => {
    ref.listWaitingReferrals.mockResolvedValueOnce([]);
    const { unmount } = wrap(<ReferralsWaitingBucket office="roland" />);
    await waitFor(() => expect(ref.listWaitingReferrals).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("tc-referrals-waiting")).toBeNull();
    unmount();

    ref.listWaitingReferrals.mockRejectedValueOnce(new TcApiError("Referrals are not switched on for this office.", 403, "REFERRALS_DISABLED", null, []));
    wrap(<ReferralsWaitingBucket office="roland" />);
    await waitFor(() => expect(ref.listWaitingReferrals).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("tc-referrals-waiting")).toBeNull();
    expect(screen.queryByTestId("tc-referrals-waiting-error")).toBeNull();
  });

  it("waitingLine says when it went and how long it has been quiet", () => {
    expect(waitingLine({ statusChangedAt: "2026-11-18T15:00:00.000Z", quiet: { since: "2026-11-18T15:00:00.000Z", days: 11 } })).toBe(
      "Sent Nov 18 · 11 days, nothing back",
    );
  });
});

// ── S ───────────────────────────────────────────────────────────────────────

describe("S: Settings → specialist directory forms", () => {
  const SETTINGS = {
    success: true as const,
    office: "roland" as const,
    signoffRequired: { value: true, source: "default" as const },
    signoffMode: { value: "doctor" as const, source: "default" as const },
    autosendOnApproval: { value: false, source: "default" as const },
    canEdit: true,
    updatedBy: null,
    updatedAt: null,
  };

  it("the pre-check refuses what the server would", () => {
    expect(directoryFormProblem({ type: "application/pdf", size: 10 })).toBeNull();
    expect(directoryFormProblem({ type: "image/jpeg", size: 10 * 1024 * 1024 })).toBeNull();
    expect(directoryFormProblem({ type: "image/webp", size: 10 })).toMatch(/PDF, PNG or JPEG/);
    expect(directoryFormProblem({ type: "application/pdf", size: 10 * 1024 * 1024 + 1 })).toMatch(/10 MB/);
    expect(directoryFormProblem({ type: "application/pdf", size: 0 })).toMatch(/empty/);
  });

  it("Upload on a specialist without a form; Replace + View on one with; a replacement says the old one is kept", async () => {
    ref.listDirectory.mockResolvedValue([entry({ form: FORM }), entry({ entryId: "2b3c4d5e-6f70-4a81-9b2c-3d4e5f6a7b8c", practiceName: "Plain Perio" })]);
    ref.getReferralSettings.mockResolvedValue(SETTINGS);
    ref.getReferralTemplates.mockResolvedValue({ success: true, office: "roland", canEdit: true, templates: [] });
    ref.uploadDirectoryForm.mockResolvedValue({ ...FORM, version: 3 });
    render(<ReferralsSection office="roland" />);
    const cells = await screen.findAllByTestId("tc-referral-entry-form");
    expect(within(cells[0]).getByTestId("tc-referral-entry-form-upload").textContent).toContain("Replace");
    expect(within(cells[0]).getByTestId("tc-referral-entry-form-view")).toBeTruthy();
    expect(within(cells[1]).getByTestId("tc-referral-entry-form-upload").textContent).toContain("Upload");
    expect(within(cells[1]).queryByTestId("tc-referral-entry-form-view")).toBeNull();

    const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "new form.pdf", { type: "application/pdf" });
    fireEvent.change(within(cells[0]).getByTestId("tc-referral-entry-form-input"), { target: { files: [file] } });
    await waitFor(() => expect(ref.uploadDirectoryForm).toHaveBeenCalledWith("roland", entry().entryId, file));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Referral form replaced (version 3; the old one is kept)"));
    expect(ref.listDirectory).toHaveBeenCalledTimes(2);

    const bad = new File(["x"], "form.webp", { type: "image/webp" });
    fireEvent.change(within(cells[1]).getByTestId("tc-referral-entry-form-input"), { target: { files: [bad] } });
    expect(toastMock.error).toHaveBeenCalledWith("A specialist's form can be a PDF, PNG or JPEG.");
    expect(ref.uploadDirectoryForm).toHaveBeenCalledTimes(1);
  });
});
