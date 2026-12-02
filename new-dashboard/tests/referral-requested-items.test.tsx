/**
 * feature/referral-requested-items (RF-2).
 *
 *  V  the shared vocabulary: ten keys, ten labels, the fixed order, the pure helpers
 *  A  Administration → Referrals: "What they ask for" — ten checkboxes between
 *     "How they like referrals" and "Notes", the muted Open Dental line, sent
 *     in the fixed order, pre-ticked on edit
 *  C  the referral dialog's checklist: only what the picked specialist asks
 *     for; switching specialist drops ticks the new one does not ask for
 *  W  Save draft never asks; submitting with any unticked asks "Not ticked: …
 *     Send anyway?" — Cancel returns to the form, Send anyway goes ahead; all
 *     ticked asks nothing (it warns, never blocks)
 *  F  the specialist's form BESIDE the fields, inside the same dialog: the
 *     dialog widens, the fields stay typeable, Open in new window, Hide
 *     revokes the object URL
 *  H  the hub's New referral end to end: checklist, form beside, send anyway
 *  S  every drafting surface hands the dialog a form loader
 *  R  the read-only "Asked for / confirmed" line on the detail and sign-off views
 *
 * NO NETWORK, NOTHING SENDS, NO PHI: test patient 12827 "Test 2, Stedi";
 * invented practices.
 */
import * as React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as Record<string, unknown>).React = React;

const { toastMock, ref, od, authState } = vi.hoisted(() => ({
  toastMock: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  ref: {
    getReferralsStatus: vi.fn(),
    getReferralSettings: vi.fn(),
    getReferralTemplates: vi.fn(),
    listDirectory: vi.fn(),
    listHub: vi.fn(),
    getReferral: vi.fn(),
    getSignoffReferral: vi.fn(),
    listSignoffDirectory: vi.fn(),
    listSignoffQueue: vi.fn(),
    listReferralAttachments: vi.fn(),
    openReferralAttachment: vi.fn(),
    openDirectoryForm: vi.fn(),
    uploadReferralAttachment: vi.fn(),
    createReferral: vi.fn(),
    updateReferral: vi.fn(),
    referralVerb: vi.fn(),
    editReferralFields: vi.fn(),
    reopenReferral: vi.fn(),
    markReferral: vi.fn(),
    sendReferralEmail: vi.fn(),
    createDirectoryEntry: vi.fn(),
    updateDirectoryEntry: vi.fn(),
    deleteDirectoryEntry: vi.fn(),
    updateReferralSettings: vi.fn(),
    uploadDirectoryForm: vi.fn(),
    signOutDirectoryDevices: vi.fn(),
  },
  od: { odAttachSearch: vi.fn(), odSearchPatients: vi.fn() },
  authState: { current: { status: "loading" } as unknown },
}));

vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/features/tc/referrals/referralsApi", async (orig) => ({
  ...(await orig<typeof import("@/features/tc/referrals/referralsApi")>()),
  ...ref,
}));
vi.mock("@/features/tc/providers/providersApi", () => ({
  listActiveProviders: vi.fn(async () => []),
  listSignoffProviders: vi.fn(async () => []),
}));
vi.mock("@/features/tc/api", async (orig) => ({
  ...(await orig<typeof import("@/features/tc/api")>()),
  odAttachSearch: od.odAttachSearch,
  odSearchPatients: od.odSearchPatients,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => authState.current }));

import {
  REFERRAL_REQUESTED_ITEMS_AUTO_LINE,
  TC_REFERRAL_REQUESTED_ITEMS,
  TC_REFERRAL_REQUESTED_ITEM_LABELS,
  TcReferralDirectoryInput,
  TcReferralInput,
  keepAskedFor,
  orderRequestedItems,
  uncheckedAskedFor,
  uncheckedConfirmText,
  type TcReferral,
  type TcReferralDirectoryEntry,
  type TcReferralDirectoryForm,
  type TcReferralRequestedItem,
} from "@shared/tc/referrals";
import { ReferralDialog } from "@/features/tc/referrals/ReferralsPanel";
import { ReferralsSection } from "@/features/tc/settings/ReferralsSection";
import { HubDetail, HubInner } from "@/pages/tc/TcReferralsHub";

const revoke = vi.fn();
Object.assign(URL, { revokeObjectURL: revoke });

const FORM: TcReferralDirectoryForm = {
  formId: "4b5c6d7e-8f90-4a1b-9c2d-3e4f5a6b7c8d",
  version: 2,
  fileName: "Sample River Endo form.pdf",
  contentType: "application/pdf",
  sizeBytes: 12_345,
  uploadedBy: "tc@carein.ai",
  uploadedAt: "2026-11-20T15:00:00.000Z",
};

function entry(over: Partial<TcReferralDirectoryEntry> = {}): TcReferralDirectoryEntry {
  return {
    entryId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
    officeId: "roland",
    practiceName: "Sample River Endodontics",
    specialistName: "",
    specialty: "Endodontics",
    contactPerson: "",
    email: "",
    phone: "",
    fax: "",
    notes: "",
    preferredFormatNotes: "",
    active: true,
    requestedItems: [],
    createdBy: "tc@carein.ai",
    createdAt: "2026-11-01T15:00:00.000Z",
    updatedBy: "tc@carein.ai",
    updatedAt: "2026-11-01T15:00:00.000Z",
    ...over,
  };
}

const ENDO = entry({ requestedItems: ["pa_xrays", "cbct", "photos"], form: FORM });
const PERIO = entry({
  entryId: "2b3c4d5e-6f70-4a81-9b2c-3d4e5f6a7b8c",
  practiceName: "Sample Lakeside Periodontics",
  specialty: "Periodontics",
  requestedItems: ["perio_chart", "photos"],
});
const PLAIN = entry({ entryId: "3c4d5e6f-7081-4a92-8c3d-4e5f6a7b8c9d", practiceName: "Sample Ridge Oral Surgery", specialty: "Oral surgery" });

function referral(over: Partial<TcReferral> = {}): TcReferral {
  return {
    referralId: "9b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    tcCaseId: null,
    sourceKind: "manual",
    sourceRef: "",
    referringProvider: "",
    directoryEntryId: ENDO.entryId,
    practiceName: ENDO.practiceName,
    specialty: "Endodontics",
    reason: "Endo evaluation #3",
    teeth: [3],
    urgency: "routine",
    narrative: "",
    status: "pending_signoff",
    statusChangedAt: "2026-11-18T15:00:00.000Z",
    statusChangedBy: "tc@carein.ai",
    createdBy: "tc@carein.ai",
    createdAt: "2026-11-16T15:00:00.000Z",
    updatedAt: "2026-11-18T15:00:00.000Z",
    events: [],
    requestedItems: ["pa_xrays", "cbct", "photos"],
    requestedItemsConfirmed: ["cbct"],
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  authState.current = { status: "loading" };
  ref.getReferralsStatus.mockResolvedValue({ success: true, office: "roland", enabled: true });
  ref.getReferralSettings.mockResolvedValue({
    success: true,
    office: "roland",
    signoffRequired: { value: true, source: "default" },
    autosendOnApproval: { value: false, source: "default" },
    canEdit: true,
    updatedBy: null,
    updatedAt: null,
  });
  ref.getReferralTemplates.mockResolvedValue({ success: true, office: "roland", canEdit: false, templates: [] });
  ref.listDirectory.mockResolvedValue([ENDO, PERIO, PLAIN]);
  ref.listSignoffDirectory.mockResolvedValue([ENDO, PERIO, PLAIN]);
  ref.listHub.mockResolvedValue([]);
  ref.listSignoffQueue.mockResolvedValue([]);
  ref.listReferralAttachments.mockResolvedValue([]);
  ref.openDirectoryForm.mockResolvedValue("blob:fake-form");
  // A created referral opens in the detail; the R tests override these.
  ref.getReferral.mockResolvedValue(referral());
  ref.getSignoffReferral.mockResolvedValue(referral());
});
afterEach(() => cleanup());

// ── V ───────────────────────────────────────────────────────────────────────

describe("V: the shared vocabulary", () => {
  it("ten keys, ten labels, as written", () => {
    expect([...TC_REFERRAL_REQUESTED_ITEMS]).toEqual([
      "pa_xrays",
      "bitewings",
      "panoramic",
      "full_mouth_xrays",
      "cbct",
      "perio_chart",
      "photos",
      "medical_history",
      "medication_list",
      "treatment_plan",
    ]);
    expect(Object.values(TC_REFERRAL_REQUESTED_ITEM_LABELS)).toEqual([
      "PA X-rays",
      "Bitewings",
      "Panoramic X-ray",
      "Full-mouth X-rays",
      "3D scan (CBCT)",
      "Perio charting",
      "Photos",
      "Medical history",
      "Medication list",
      "Treatment plan",
    ]);
    expect(Object.keys(TC_REFERRAL_REQUESTED_ITEM_LABELS)).toEqual([...TC_REFERRAL_REQUESTED_ITEMS]);
  });

  it("a duplicate or unknown key is refused by both inputs; absent defaults", () => {
    const base = { reason: "x" };
    expect(TcReferralInput.safeParse({ ...base, requestedItemsConfirmed: ["cbct", "cbct"] }).success).toBe(false);
    expect(TcReferralInput.safeParse({ ...base, requestedItemsConfirmed: ["xrays"] }).success).toBe(false);
    expect(TcReferralInput.parse(base).requestedItemsConfirmed).toBeUndefined();
    expect(TcReferralDirectoryInput.safeParse({ practiceName: "P", requestedItems: ["photos", "photos"] }).success).toBe(false);
    expect(TcReferralDirectoryInput.parse({ practiceName: "P" }).requestedItems).toEqual([]);
  });

  it("the pure helpers keep the fixed order", () => {
    expect(orderRequestedItems(["photos", "pa_xrays"])).toEqual(["pa_xrays", "photos"]);
    expect(keepAskedFor(["photos", "cbct"], ["perio_chart", "photos"])).toEqual(["photos"]);
    expect(uncheckedAskedFor(["pa_xrays", "cbct", "photos"], ["cbct"])).toEqual(["pa_xrays", "photos"]);
    expect(uncheckedConfirmText(["pa_xrays", "photos"])).toBe("Not ticked: PA X-rays, Photos. Send anyway?");
  });
});

// ── A ───────────────────────────────────────────────────────────────────────

describe("A: the specialist dialog's \"What they ask for\"", () => {
  async function openAdd() {
    ref.listDirectory.mockResolvedValue([]);
    ref.createDirectoryEntry.mockImplementation(async (_o: string, input: unknown) => ({ ...entry(), ...(input as object) }));
    render(<ReferralsSection office="roland" />);
    fireEvent.click(await screen.findByRole("button", { name: /Add specialist/ }));
    return screen.findByTestId("tc-referral-entry-dialog");
  }

  it("ten checkboxes between \"How they like referrals\" and \"Notes\", with the muted Open Dental line", async () => {
    const dialog = await openAdd();
    const group = within(dialog).getByTestId("tc-referral-entry-asks");
    expect(within(group).getByText("What they ask for")).toBeTruthy();
    const boxes = within(group).getAllByRole("checkbox");
    expect(boxes).toHaveLength(10);
    expect(boxes.map((b) => (b.closest("label") as HTMLElement).textContent)).toEqual(Object.values(TC_REFERRAL_REQUESTED_ITEM_LABELS));
    expect(within(group).getByTestId("tc-referral-entry-asks-auto").textContent).toBe(
      "Added to every emailed letter automatically from Open Dental: patient phone and email, date of birth, insurance on file.",
    );
    // DOM order: How they like referrals → the group → Notes.
    const how = within(dialog).getByLabelText("How they like referrals");
    const notes = within(dialog).getByLabelText("Notes");
    expect(how.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(group.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("what is ticked is sent, in the fixed order", async () => {
    const dialog = await openAdd();
    fireEvent.change(within(dialog).getByLabelText(/Practice name/), { target: { value: "Sample Endo" } });
    fireEvent.click(within(dialog).getByLabelText("Photos"));
    fireEvent.click(within(dialog).getByLabelText("PA X-rays"));
    fireEvent.click(within(dialog).getByLabelText("3D scan (CBCT)"));
    fireEvent.click(within(dialog).getByLabelText("Photos")); // and untick
    fireEvent.click(within(dialog).getByRole("button", { name: "Add specialist" }));
    await waitFor(() => expect(ref.createDirectoryEntry).toHaveBeenCalled());
    expect(ref.createDirectoryEntry.mock.calls[0][1].requestedItems).toEqual(["pa_xrays", "cbct"]);
  });

  it("editing pre-ticks what the specialist asks for", async () => {
    ref.listDirectory.mockResolvedValue([ENDO]);
    render(<ReferralsSection office="roland" />);
    fireEvent.click(await screen.findByRole("button", { name: /edit sample river endodontics/i }));
    const dialog = await screen.findByTestId("tc-referral-entry-dialog");
    const ticked = within(dialog)
      .getAllByRole("checkbox")
      .filter((b) => (b as HTMLInputElement).checked)
      .map((b) => (b.closest("label") as HTMLElement).textContent);
    expect(ticked).toEqual(["PA X-rays", "3D scan (CBCT)", "Photos"]);
  });
});

// ── C / W / F: the referral dialog ──────────────────────────────────────────

function dialog(over: Partial<React.ComponentProps<typeof ReferralDialog>> = {}) {
  const onSave = vi.fn();
  const load = vi.fn(async () => "blob:fake-form");
  render(
    <ReferralDialog
      open
      editing={null}
      onClose={vi.fn()}
      onSave={onSave}
      saving={false}
      loadDirectory={async () => [ENDO, PERIO, PLAIN]}
      loadSpecialistForm={load}
      {...over}
    />,
  );
  return { onSave, load };
}

async function pick(entryId: string) {
  const select = await screen.findByLabelText("Specialist");
  await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(4));
  fireEvent.change(select, { target: { value: entryId } });
}

function asks(): HTMLElement | null {
  return screen.queryByTestId("tc-referral-asks");
}

describe("C: the checklist in the referral dialog", () => {
  it("shows only what the picked specialist asks for, ticked = confirmed, with the muted line", async () => {
    const { onSave } = dialog();
    await pick(PLAIN.entryId);
    expect(asks()).toBeNull();
    await pick(ENDO.entryId);
    const group = asks() as HTMLElement;
    expect(within(group).getByText("What Sample River Endodontics asks for")).toBeTruthy();
    expect(within(group).getAllByRole("checkbox").map((b) => (b.closest("label") as HTMLElement).textContent)).toEqual([
      "PA X-rays",
      "3D scan (CBCT)",
      "Photos",
    ]);
    expect(within(group).getByTestId("tc-referral-asks-auto").textContent).toBe(REFERRAL_REQUESTED_ITEMS_AUTO_LINE);
    fireEvent.click(within(group).getByLabelText("Photos"));
    fireEvent.click(within(group).getByLabelText("PA X-rays"));
    fireEvent.change(screen.getByLabelText("Reason *"), { target: { value: "Endo eval" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].requestedItemsConfirmed).toEqual(["pa_xrays", "photos"]);
    expect(onSave.mock.calls[0][1]).toBe(false);
  });

  it("switching specialist drops ticks the new one does not ask for, and keeps the shared one", async () => {
    const { onSave } = dialog();
    await pick(ENDO.entryId);
    fireEvent.click(screen.getByLabelText("PA X-rays"));
    fireEvent.click(screen.getByLabelText("Photos"));
    await pick(PERIO.entryId);
    const group = asks() as HTMLElement;
    expect(within(group).queryByLabelText("PA X-rays")).toBeNull();
    expect((within(group).getByLabelText("Photos") as HTMLInputElement).checked).toBe(true);
    expect((within(group).getByLabelText("Perio charting") as HTMLInputElement).checked).toBe(false);
    // Back to the first: PA X-rays was dropped, not hidden.
    await pick(ENDO.entryId);
    expect((screen.getByLabelText("PA X-rays") as HTMLInputElement).checked).toBe(false);
    fireEvent.change(screen.getByLabelText("Reason *"), { target: { value: "Endo eval" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(onSave.mock.calls[0][0].requestedItemsConfirmed).toEqual(["photos"]);
    // "Choose later" sends none.
    await pick("");
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(onSave.mock.calls[1][0].requestedItemsConfirmed).toEqual([]);
  });

  it("an edited draft starts from what it stored", async () => {
    dialog({ editing: referral({ status: "draft", requestedItemsConfirmed: ["cbct", "photos"] }) });
    await waitFor(() => expect(asks()).not.toBeNull());
    const ticked = within(asks() as HTMLElement)
      .getAllByRole("checkbox")
      .filter((b) => (b as HTMLInputElement).checked)
      .map((b) => (b.closest("label") as HTMLElement).textContent);
    expect(ticked).toEqual(["3D scan (CBCT)", "Photos"]);
  });
});

describe("W: it warns, never blocks", () => {
  it("Save draft never asks", async () => {
    const { onSave } = dialog();
    await pick(ENDO.entryId);
    fireEvent.change(screen.getByLabelText("Reason *"), { target: { value: "Endo eval" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.queryByTestId("tc-referral-asks-confirm")).toBeNull();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("submit with items unticked asks; Cancel returns to the form; Send anyway goes ahead", async () => {
    const { onSave } = dialog();
    await pick(ENDO.entryId);
    fireEvent.click(screen.getByLabelText("3D scan (CBCT)"));
    fireEvent.change(screen.getByLabelText("Reason *"), { target: { value: "Endo eval" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & submit" }));
    const confirm = screen.getByTestId("tc-referral-asks-confirm");
    expect(confirm.getAttribute("role")).toBe("alertdialog");
    expect(confirm.textContent).toContain("Not ticked: PA X-rays, Photos. Send anyway?");
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("tc-referral-asks-confirm")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    // Still the form, still editable.
    expect((screen.getByLabelText("3D scan (CBCT)") as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Save & submit" }));
    fireEvent.click(within(screen.getByTestId("tc-referral-asks-confirm")).getByRole("button", { name: "Send anyway" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][1]).toBe(true);
    expect(onSave.mock.calls[0][0].requestedItemsConfirmed).toEqual(["cbct"]);
  });

  it("everything ticked, or a specialist who asks for nothing, submits without asking (chairside too)", async () => {
    const { onSave } = dialog({ submitOnly: true });
    await pick(ENDO.entryId);
    for (const l of ["PA X-rays", "3D scan (CBCT)", "Photos"]) fireEvent.click(screen.getByLabelText(l));
    fireEvent.change(screen.getByLabelText("Reason *"), { target: { value: "Endo eval" } });
    fireEvent.click(screen.getByRole("button", { name: "Send for Dr. sign-off" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    await pick(PLAIN.entryId);
    fireEvent.click(screen.getByRole("button", { name: "Send for Dr. sign-off" }));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("tc-referral-asks-confirm")).toBeNull();
  });
});

describe("F: the specialist's form beside the fields", () => {
  it("opens inside the same dialog, widens it, and leaves every field typeable", async () => {
    const { onSave, load } = dialog();
    await pick(ENDO.entryId);
    const dlg = screen.getByTestId("tc-referral-dialog");
    expect(dlg.className).not.toContain("lg:max-w-6xl");
    fireEvent.click(screen.getByTestId("specialist-form-link"));
    const pane = await screen.findByTestId("specialist-form-panel");
    expect(dlg.contains(pane)).toBe(true);
    expect(dlg.className).toContain("lg:max-w-6xl");
    expect(screen.getByTestId("tc-referral-dialog-split").className).toContain("lg:grid-cols-2");
    expect(load).toHaveBeenCalledWith(ENDO.entryId);
    expect((await within(pane).findByTestId("specialist-form-frame")).getAttribute("src")).toBe("blob:fake-form");

    // Typeable while the form is up: text, a select, a checkbox.
    const reason = screen.getByLabelText("Reason *") as HTMLInputElement;
    expect(reason.disabled).toBe(false);
    expect(reason.closest("[inert]")).toBeNull();
    fireEvent.change(reason, { target: { value: "Typed with the form open" } });
    fireEvent.change(screen.getByLabelText("How soon"), { target: { value: "urgent" } });
    fireEvent.click(screen.getByLabelText("PA X-rays"));
    expect(screen.getByTestId("specialist-form-panel")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(onSave.mock.calls[0][0]).toMatchObject({ reason: "Typed with the form open", urgency: "urgent", requestedItemsConfirmed: ["pa_xrays"] });
  });

  it("Open in new window hands the same object URL to a new window; Hide closes it and revokes the URL", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    dialog();
    await pick(ENDO.entryId);
    fireEvent.click(screen.getByTestId("specialist-form-link"));
    const pane = await screen.findByTestId("specialist-form-panel");
    await within(pane).findByTestId("specialist-form-frame");
    fireEvent.click(within(pane).getByRole("button", { name: /open in new window/i }));
    expect(openSpy).toHaveBeenCalledWith("blob:fake-form", "_blank", "noopener,noreferrer");
    revoke.mockClear();
    fireEvent.click(within(pane).getByRole("button", { name: /hide/i }));
    expect(screen.queryByTestId("specialist-form-panel")).toBeNull();
    expect(revoke).toHaveBeenCalledWith("blob:fake-form");
    expect(screen.getByTestId("tc-referral-dialog").className).not.toContain("lg:max-w-6xl");
    openSpy.mockRestore();
  });

  it("switching to a specialist with no form closes the pane", async () => {
    dialog();
    await pick(ENDO.entryId);
    fireEvent.click(screen.getByTestId("specialist-form-link"));
    await screen.findByTestId("specialist-form-panel");
    await pick(PLAIN.entryId);
    expect(screen.queryByTestId("specialist-form-panel")).toBeNull();
  });
});

// ── H: the hub's New referral, end to end ───────────────────────────────────

describe("H: the hub's New referral", () => {
  it("checklist, the form beside the fields, and Send anyway → createReferral carries the ticks", async () => {
    const PATIENT = {
      patNum: 12827,
      firstName: "Stedi",
      lastName: "Test 2",
      displayName: "Test 2, Stedi",
      birthdate: "1980-01-01",
      phone: "",
      email: "",
      status: "",
    };
    od.odAttachSearch.mockResolvedValue({ query: "Test", matchMode: "prefix", truncated: false, notes: [], patients: [PATIENT] });
    ref.createReferral.mockResolvedValue(referral({ status: "draft" }));
    ref.referralVerb.mockResolvedValue(referral());
    render(<HubInner office="roland" />);
    fireEvent.click(await screen.findByTestId("tc-hub-new-referral"));
    const pickDlg = await screen.findByTestId("tc-hub-new-referral-pick");
    fireEvent.change(within(pickDlg).getByLabelText("Patient"), { target: { value: "Test" } });
    fireEvent.click(await within(pickDlg).findByRole("button", { name: /Test 2, Stedi/ }, { timeout: 2000 }));
    const form = await screen.findByTestId("tc-referral-dialog");
    const select = within(form).getByLabelText("Specialist");
    await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(4));
    fireEvent.change(select, { target: { value: ENDO.entryId } });

    fireEvent.click(within(form).getByTestId("specialist-form-link"));
    const pane = await within(form).findByTestId("specialist-form-panel");
    expect(ref.openDirectoryForm).toHaveBeenCalledWith("roland", ENDO.entryId);
    fireEvent.click(within(form).getByLabelText("Photos"));
    fireEvent.change(within(form).getByLabelText("Reason *"), { target: { value: "Endo eval" } });
    expect(form.contains(pane)).toBe(true);

    fireEvent.click(within(form).getByRole("button", { name: /save & submit/i }));
    const confirm = within(form).getByTestId("tc-referral-asks-confirm");
    expect(confirm.textContent).toContain("Not ticked: PA X-rays, 3D scan (CBCT). Send anyway?");
    fireEvent.click(within(confirm).getByRole("button", { name: "Send anyway" }));
    await waitFor(() => expect(ref.createReferral).toHaveBeenCalled());
    const [office, source, input] = ref.createReferral.mock.calls[0];
    expect(office).toBe("roland");
    expect(source).toEqual({ patNum: 12827 });
    expect((input as { requestedItemsConfirmed: TcReferralRequestedItem[] }).requestedItemsConfirmed).toEqual(["photos"]);
    await waitFor(() => expect(ref.referralVerb).toHaveBeenCalledWith("roland", referral().referralId, "submit"));
  });
});

// ── S: every drafting surface ───────────────────────────────────────────────

describe("S: every drafting surface hands the dialog a form loader", () => {
  const ROOT = resolve(import.meta.dirname, "..", "client", "src");
  const SURFACES: [string, RegExp][] = [
    // The case page AND the checkout sidebar/workup (compact) are one component.
    ["features/tc/referrals/ReferralsPanel.tsx", /loadSpecialistForm=\{\(entryId\) => openDirectoryForm\(office, entryId\)\}/],
    ["features/tc/referrals/NewHubReferral.tsx", /loadSpecialistForm=\{\(entryId\) => openDirectoryForm\(office, entryId\)\}/],
    ["features/hyg/visit/VisitReferral.tsx", /loadSpecialistForm=\{\(entryId\) => openVisitDirectoryForm\(office, aptNum, entryId\)\}/],
    ["pages/calls/CallReferralButton.tsx", /loadSpecialistForm=\{\(entryId\) => openDirectoryForm\(office, entryId\)\}/],
  ];
  it.each(SURFACES)("%s", (file, wiring) => {
    const src = readFileSync(resolve(ROOT, file), "utf8");
    expect(src).toMatch(/<ReferralDialog\b/);
    expect(src).toMatch(wiring);
  });
});

// ── R: the read-only line ───────────────────────────────────────────────────

describe("R: \"Asked for / confirmed\" on the detail and the sign-off view", () => {
  function items() {
    const line = screen.getByTestId("referral-requested-items");
    return TC_REFERRAL_REQUESTED_ITEMS.filter((k) => within(line).queryByTestId(`referral-requested-item-${k}`)).map((k) => [
      k,
      within(line).getByTestId(`referral-requested-item-${k}`).getAttribute("data-confirmed"),
      within(line).getByTestId(`referral-requested-item-${k}`).textContent,
    ]);
  }

  it.each([
    ["hub", "getReferral"],
    ["signoff", "getSignoffReferral"],
  ] as const)("reader %s", async (reader, loader) => {
    ref[loader].mockResolvedValue(referral());
    render(<HubDetail office="roland" referralId={referral().referralId} onClose={vi.fn()} onChanged={vi.fn()} reader={reader} />);
    await screen.findByTestId("referral-requested-items");
    expect(screen.getByText("Asked for / confirmed")).toBeTruthy();
    expect(items()).toEqual([
      ["pa_xrays", "false", "PA X-rays — not confirmed"],
      ["cbct", "true", "3D scan (CBCT)"],
      ["photos", "false", "Photos — not confirmed"],
    ]);
  });

  it("a specialist who asks for nothing shows no line", async () => {
    ref.getReferral.mockResolvedValue(referral({ requestedItems: [], requestedItemsConfirmed: [] }));
    render(<HubDetail office="roland" referralId={referral().referralId} onClose={vi.fn()} onChanged={vi.fn()} />);
    await screen.findByTestId("tc-hub-detail-patient-reason");
    expect(screen.queryByTestId("referral-requested-items")).toBeNull();
  });
});
