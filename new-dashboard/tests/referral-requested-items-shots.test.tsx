/**
 * Screenshot DUMPS for feature/referral-requested-items (RF-2).
 *
 *   pnpm exec vite build
 *   TC_SHOTS=1 pnpm exec vitest run tests/referral-requested-items-shots.test.tsx
 *   node scripts/shoot-tc-referral-asks.mjs
 *
 *   tcrefasks-01-specialist-asks     Administration → Referrals → Edit
 *                                    specialist: "What they ask for", three ticked
 *   tcrefasks-02-checklist-form      New referral: "What … asks for" with two of
 *                                    three ticked, the form open BESIDE the fields
 *   tcrefasks-03-send-anyway         the same, after Save & submit: "Not ticked:
 *                                    Photos. Send anyway?"
 *   tcrefasks-04-signoff-line        the sign-off view: "Asked for / confirmed"
 *   tcrefasks-05-narrow-stacked      a phone-width dialog: the form stacked BELOW
 *                                    the fields, with Hide
 *
 * FAKE DATA ONLY: roland test patient 12827 "Test 2, Stedi", invented practice
 * names, a drawn blank form. NO NETWORK, NO BACKEND, NO PHI. Skipped unless
 * TC_SHOTS=1.
 */
import * as React from "react";
import { afterEach, describe, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

(globalThis as Record<string, unknown>).React = React;

const { ref } = vi.hoisted(() => ({
  ref: {
    listDirectory: vi.fn(),
    getReferralSettings: vi.fn(),
    getReferralTemplates: vi.fn(),
    getSignoffReferral: vi.fn(),
    listSignoffDirectory: vi.fn(),
    listReferralAttachments: vi.fn(),
    openDirectoryForm: vi.fn(),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/tc/referrals/referralsApi", async (orig) => ({
  ...(await orig<typeof import("@/features/tc/referrals/referralsApi")>()),
  ...ref,
}));
vi.mock("@/features/tc/providers/providersApi", () => ({
  listActiveProviders: vi.fn(async () => []),
  listSignoffProviders: vi.fn(async () => []),
}));

import type { TcReferral, TcReferralDirectoryEntry, TcReferralDirectoryForm } from "@shared/tc/referrals";
import { ReferralDialog } from "@/features/tc/referrals/ReferralsPanel";
import { ReferralsSection } from "@/features/tc/settings/ReferralsSection";
import { HubDetail } from "@/pages/tc/TcReferralsHub";

const OUT = resolve(import.meta.dirname, ".shots");
function dump(name: string) {
  document.querySelectorAll("input").forEach((el) => {
    const input = el as HTMLInputElement;
    el.setAttribute("value", input.value);
    if (input.type === "checkbox") {
      if (input.checked) el.setAttribute("checked", "");
      else el.removeAttribute("checked");
    }
  });
  document.querySelectorAll("textarea").forEach((el) => {
    el.textContent = (el as HTMLTextAreaElement).value;
  });
  document.querySelectorAll("select").forEach((sel) => {
    sel.querySelectorAll("option").forEach((o) => (o.selected ? o.setAttribute("selected", "") : o.removeAttribute("selected")));
  });
  mkdirSync(dirname(resolve(OUT, `${name}.html`)), { recursive: true });
  writeFileSync(resolve(OUT, `${name}.html`), document.body.innerHTML, "utf8");
}

/** A drawn, BLANK referral form — invented practice, no patient. */
const BLANK_FORM = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100" viewBox="0 0 850 1100">
<rect width="850" height="1100" fill="#fff"/>
<text x="60" y="90" font-family="Georgia" font-size="34" fill="#1f2937">Sample River Endodontics</text>
<text x="60" y="125" font-family="Arial" font-size="18" fill="#4b5563">Patient Referral Form · Fax (555) 010-0199</text>
<line x1="60" y1="150" x2="790" y2="150" stroke="#9ca3af"/>
${["Patient name", "Date of birth", "Referring doctor", "Tooth / area", "Reason for referral", "Please enclose:  ☐ PA X-rays  ☐ CBCT  ☐ Photos", "Urgency  ☐ Routine  ☐ Soon  ☐ Urgent"]
  .map((l, i) => `<text x="60" y="${215 + i * 95}" font-family="Arial" font-size="18" fill="#111827">${l}</text><line x1="60" y1="${240 + i * 95}" x2="790" y2="${240 + i * 95}" stroke="#d1d5db"/>`)
  .join("")}
<text x="60" y="1040" font-family="Arial" font-size="14" fill="#6b7280">Please fax with radiographs. Thank you for your referral.</text>
</svg>`)}`;

const FORM: TcReferralDirectoryForm = {
  formId: "4b5c6d7e-8f90-4a1b-9c2d-3e4f5a6b7c8d",
  version: 2,
  fileName: "River Endo referral form.png",
  contentType: "image/png",
  sizeBytes: 182_311,
  uploadedBy: "frontdesk@carein.ai",
  uploadedAt: "2026-11-20T15:00:00.000Z",
};

function entry(over: Partial<TcReferralDirectoryEntry> = {}): TcReferralDirectoryEntry {
  return {
    entryId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
    officeId: "roland",
    practiceName: "Sample River Endodontics",
    specialistName: "Dr. Sample Endo",
    specialty: "Endodontics",
    contactPerson: "Front desk",
    email: "referrals@river-endo.invalid",
    phone: "(555) 010-0100",
    fax: "(555) 010-0199",
    notes: "Closed Fridays",
    preferredFormatNotes: "PDF with the periapical X-ray; their own form attached",
    active: true,
    requestedItems: ["pa_xrays", "cbct", "photos"],
    createdBy: "frontdesk@carein.ai",
    createdAt: "2026-11-01T15:00:00.000Z",
    updatedBy: "frontdesk@carein.ai",
    updatedAt: "2026-11-01T15:00:00.000Z",
    ...over,
  };
}

const ENTRIES = [
  entry({ form: FORM }),
  entry({ entryId: "2b3c4d5e-6f70-4a81-9b2c-3d4e5f6a7b8c", practiceName: "Sample Lakeside Periodontics", specialistName: "", specialty: "Periodontics", requestedItems: ["perio_chart", "full_mouth_xrays"] }),
];

function referral(over: Partial<TcReferral> = {}): TcReferral {
  return {
    referralId: "9b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
    officeId: "roland",
    odPatientId: 12827,
    patientName: "Test 2, Stedi",
    tcCaseId: null,
    sourceKind: "case",
    sourceRef: "",
    referringProvider: "Dr. Sample Referrer",
    directoryEntryId: ENTRIES[0].entryId,
    practiceName: "Sample River Endodontics",
    specialty: "Endodontics",
    reason: "Possible cracked tooth, endo evaluation",
    teeth: [3],
    urgency: "soon",
    narrative: "Cold sensitivity on #3 for two weeks; no swelling.",
    status: "pending_signoff",
    statusChangedAt: "2026-11-30T15:00:00.000Z",
    statusChangedBy: "frontdesk@carein.ai",
    createdBy: "frontdesk@carein.ai",
    createdAt: "2026-11-30T14:00:00.000Z",
    updatedAt: "2026-11-30T15:00:00.000Z",
    events: [],
    requestedItems: ["pa_xrays", "cbct", "photos"],
    requestedItemsConfirmed: ["pa_xrays", "cbct"],
    ...over,
  };
}

Object.assign(URL, { revokeObjectURL: vi.fn() });
afterEach(() => cleanup());

describe.skipIf(!process.env.TC_SHOTS)("referral requested items shots", () => {
  async function dialogWithPick() {
    render(
      <ReferralDialog
        open
        editing={null}
        onClose={() => {}}
        onSave={() => {}}
        saving={false}
        sourceLabel="this case"
        loadDirectory={async () => ENTRIES}
        loadSpecialistForm={async () => BLANK_FORM}
      />,
    );
    const select = await screen.findByLabelText("Specialist");
    await waitFor(() => {
      if (within(select).getAllByRole("option").length !== 3) throw new Error("directory not loaded");
    });
    fireEvent.change(select, { target: { value: ENTRIES[0].entryId } });
    fireEvent.change(screen.getByLabelText("Reason *"), { target: { value: "Possible cracked tooth, endo evaluation" } });
    fireEvent.change(screen.getByLabelText("Teeth"), { target: { value: "3" } });
    fireEvent.click(screen.getByLabelText("PA X-rays"));
    fireEvent.click(screen.getByLabelText("3D scan (CBCT)"));
  }

  it("01 the specialist dialog's checkboxes", async () => {
    ref.listDirectory.mockResolvedValue([entry({ form: FORM })]);
    ref.getReferralSettings.mockResolvedValue({
      success: true,
      office: "roland",
      signoffRequired: { value: true, source: "default" },
      autosendOnApproval: { value: false, source: "default" },
      canEdit: true,
      updatedBy: null,
      updatedAt: null,
    });
    ref.getReferralTemplates.mockResolvedValue({ success: true, office: "roland", canEdit: true, templates: [] });
    render(<ReferralsSection office="roland" />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Sample River Endodontics" }));
    await screen.findByTestId("tc-referral-entry-asks");
    dump("tcrefasks-01-specialist-asks@1280x1300");
  });

  it("02 the checklist with the form beside the fields", async () => {
    await dialogWithPick();
    fireEvent.click(await screen.findByTestId("specialist-form-link"));
    await screen.findByTestId("specialist-form-image");
    dump("tcrefasks-02-checklist-form@1280x1000");
  });

  it("03 Send anyway?", async () => {
    await dialogWithPick();
    fireEvent.click(await screen.findByTestId("specialist-form-link"));
    await screen.findByTestId("specialist-form-image");
    fireEvent.click(screen.getByRole("button", { name: "Save & submit" }));
    await screen.findByTestId("tc-referral-asks-confirm");
    dump("tcrefasks-03-send-anyway@1280x1000");
  });

  it("04 the sign-off line", async () => {
    ref.getSignoffReferral.mockResolvedValue(referral());
    ref.listSignoffDirectory.mockResolvedValue(ENTRIES);
    ref.listReferralAttachments.mockResolvedValue([]);
    render(<HubDetail office="roland" referralId={referral().referralId} onClose={() => {}} onChanged={() => {}} reader="signoff" viewer={{ tcFull: false, signoff: true }} />);
    await screen.findByTestId("referral-requested-items");
    dump("tcrefasks-04-signoff-line@1280x1000");
  });

  it("05 narrow: the form stacked below the fields", async () => {
    await dialogWithPick();
    fireEvent.click(await screen.findByTestId("specialist-form-link"));
    await screen.findByTestId("specialist-form-image");
    dump("tcrefasks-05-narrow-stacked@390x1600");
  });
});
