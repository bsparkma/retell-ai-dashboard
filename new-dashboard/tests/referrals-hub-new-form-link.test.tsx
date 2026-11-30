/**
 * fix/hub-referral-form-link — RF-1's "View <practice>'s referral form" on the
 * Referrals hub's "New referral" dialog (NewHubReferral), the one drafting
 * surface that did not pass a loader.
 *
 *  - the picked directory entry carries a form → the link shows, and opens
 *    the side panel through the TC route (openDirectoryForm, this office);
 *  - the picked entry has none → no link.
 *
 * NO NETWORK (the referrals API, the OD search and the providers API are
 * mocked), NOTHING SENDS, NO PHI (test patient 12827 "Test 2, Stedi"; the
 * practices are fictional).
 */
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TcReferralDirectoryEntry, TcReferralDirectoryForm } from "@shared/tc/referrals";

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
  },
  od: { odAttachSearch: vi.fn(), odSearchPatients: vi.fn() },
  authState: { current: { status: "loading" } as unknown },
}));

vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/features/tc/referrals/referralsApi", () => ref);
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

import { HubInner } from "@/pages/tc/TcReferralsHub";

// jsdom has no object URLs; the side panel revokes what it opened.
Object.assign(URL, { revokeObjectURL: vi.fn() });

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

const FORM: TcReferralDirectoryForm = {
  formId: "4b5c6d7e-8f90-4a1b-9c2d-3e4f5a6b7c8d",
  version: 1,
  fileName: "River Endo referral form.pdf",
  contentType: "application/pdf",
  sizeBytes: 12_345,
  uploadedBy: "tc@carein.ai",
  uploadedAt: "2026-11-20T15:00:00.000Z",
};

function entry(over: Partial<TcReferralDirectoryEntry>): TcReferralDirectoryEntry {
  return {
    entryId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
    officeId: "roland",
    practiceName: "River Endodontics",
    specialistName: "",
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

const WITH_FORM = entry({ form: FORM });
const NO_FORM = entry({ entryId: "2b3c4d5e-6f70-4a81-9b2c-3d4e5f6a7b8c", practiceName: "Lakeside Periodontics", specialty: "Periodontics" });

beforeEach(() => {
  vi.clearAllMocks();
  authState.current = { status: "loading" };
  ref.getReferralsStatus.mockResolvedValue({ success: true, office: "roland", enabled: true });
  ref.getReferralSettings.mockResolvedValue({ signoffRequired: { value: true, source: "default" } });
  ref.getReferralTemplates.mockResolvedValue({ success: true, office: "roland", canEdit: false, templates: [] });
  ref.listDirectory.mockResolvedValue([WITH_FORM, NO_FORM]);
  ref.listHub.mockResolvedValue([]);
  ref.listReferralAttachments.mockResolvedValue([]);
  ref.openDirectoryForm.mockResolvedValue("blob:fake-form");
  od.odAttachSearch.mockResolvedValue({ query: "Test", matchMode: "prefix", truncated: false, notes: [], patients: [PATIENT] });
});
afterEach(() => cleanup());

/** Open the hub's New referral, pick the test patient, and wait for the directory in the form. */
async function openNewReferralForm() {
  render(<HubInner office="roland" />);
  fireEvent.click(await screen.findByTestId("tc-hub-new-referral"));
  const pick = await screen.findByTestId("tc-hub-new-referral-pick");
  fireEvent.change(within(pick).getByLabelText("Patient"), { target: { value: "Test" } });
  fireEvent.click(await within(pick).findByRole("button", { name: /Test 2, Stedi/ }, { timeout: 2000 }));
  const form = await screen.findByTestId("tc-referral-dialog");
  const select = within(form).getByLabelText("Specialist");
  await waitFor(() => expect(within(select).getAllByRole("option")).toHaveLength(3));
  return { form, select };
}

describe("hub New referral: the specialist's own referral form", () => {
  it("shows the link when the picked entry has a form, and opens it in the side panel through this office's route", async () => {
    const { form, select } = await openNewReferralForm();
    expect(within(form).queryByTestId("specialist-form-link")).toBeNull();

    fireEvent.change(select, { target: { value: WITH_FORM.entryId } });
    const link = within(form).getByTestId("specialist-form-link");
    expect(link.textContent).toContain("View River Endodontics's referral form");

    fireEvent.click(link);
    const panel = await screen.findByTestId("specialist-form-panel");
    await waitFor(() => expect(ref.openDirectoryForm).toHaveBeenCalledWith("roland", WITH_FORM.entryId));
    expect((await within(panel).findByTestId("specialist-form-frame")).getAttribute("src")).toBe("blob:fake-form");
  });

  it("shows no link when the picked entry has no form", async () => {
    const { form, select } = await openNewReferralForm();
    fireEvent.change(select, { target: { value: NO_FORM.entryId } });
    expect(within(form).queryByTestId("specialist-form-link")).toBeNull();
    expect(ref.openDirectoryForm).not.toHaveBeenCalled();
  });
});
