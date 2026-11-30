/**
 * Screenshot DUMPS for feature/referral-forms-nudge.
 *
 *   pnpm exec vite build
 *   TC_SHOTS=1 pnpm exec vitest run tests/referral-forms-nudge-shots.test.tsx
 *   node scripts/shoot-tc-referral-forms.mjs
 *
 *   tcrefforms-01-dialog-form-link   the referral form with a specialist picked
 *                                    that has a form on file: the "View … referral
 *                                    form" link under the picker
 *   tcrefforms-02-form-panel         that link's side panel, open over the form
 *   tcrefforms-03-mark-sent-method   Move to… → Mark sent: "How was it sent?" =
 *                                    Fax, the note optional
 *   tcrefforms-04-followups-bucket   Follow-ups: "Referrals waiting on the
 *                                    specialist", two offices, the chip
 *   tcrefforms-05-settings-forms     Settings → specialist directory with the
 *                                    Referral form column (View / Replace / Upload)
 *
 * FAKE DATA ONLY: the designated test patients (roland 12827 "Test 2, Stedi",
 * valley 7115 "Stedi TestValley"), invented practice names, a drawn blank form.
 * NO NETWORK, NO BACKEND, NO PHI. Skipped unless TC_SHOTS=1.
 */
import * as React from "react";
import { afterEach, describe, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

(globalThis as Record<string, unknown>).React = React;

const { ref } = vi.hoisted(() => ({
  ref: {
    listWaitingReferrals: vi.fn(),
    listDirectory: vi.fn(),
    getReferralSettings: vi.fn(),
    getReferralTemplates: vi.fn(),
    uploadDirectoryForm: vi.fn(),
    openDirectoryForm: vi.fn(),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/tc/referrals/referralsApi", async (orig) => ({
  ...(await orig<typeof import("@/features/tc/referrals/referralsApi")>()),
  ...ref,
}));

import type { TcReferral, TcReferralDirectoryEntry, TcReferralDirectoryForm } from "@shared/tc/referrals";
import { ReferralDialog } from "@/features/tc/referrals/ReferralsPanel";
import { MoveMenu } from "@/features/tc/referrals/MoveMenu";
import { ReferralsWaitingBucket } from "@/features/tc/followups/ReferralsWaitingBucket";
import { ReferralsSection } from "@/features/tc/settings/ReferralsSection";
import { TcPageHeader } from "@/features/tc/components/TcShell";

const OUT = resolve(import.meta.dirname, ".shots");
function dump(name: string) {
  document.querySelectorAll("input").forEach((el) => el.setAttribute("value", (el as HTMLInputElement).value));
  document.querySelectorAll("select").forEach((sel) => {
    sel.querySelectorAll("option").forEach((o) => (o.selected ? o.setAttribute("selected", "") : o.removeAttribute("selected")));
  });
  mkdirSync(dirname(resolve(OUT, `${name}.html`)), { recursive: true });
  writeFileSync(resolve(OUT, `${name}.html`), document.body.innerHTML, "utf8");
}

/** A drawn, BLANK referral form — invented practice, no patient. */
const BLANK_FORM = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100" viewBox="0 0 850 1100">
<rect width="850" height="1100" fill="#fff"/>
<text x="60" y="90" font-family="Georgia" font-size="34" fill="#1f2937">River Endodontics</text>
<text x="60" y="125" font-family="Arial" font-size="18" fill="#4b5563">Patient Referral Form · Fax (555) 010-0199</text>
<line x1="60" y1="150" x2="790" y2="150" stroke="#9ca3af"/>
${["Patient name", "Date of birth", "Phone", "Referring doctor", "Tooth / area", "Reason for referral", "Radiographs enclosed  ☐ Yes  ☐ No", "Urgency  ☐ Routine  ☐ Soon  ☐ Urgent"]
  .map((l, i) => `<text x="60" y="${215 + i * 85}" font-family="Arial" font-size="18" fill="#111827">${l}</text><line x1="60" y1="${240 + i * 85}" x2="790" y2="${240 + i * 85}" stroke="#d1d5db"/>`)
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
    practiceName: "River Endodontics",
    specialistName: "Dr. Sample Endo",
    specialty: "Endodontics",
    contactPerson: "Front desk",
    email: "referrals@river-endo.invalid",
    phone: "(555) 010-0100",
    fax: "(555) 010-0199",
    notes: "",
    preferredFormatNotes: "",
    active: true,
    createdBy: "frontdesk@carein.ai",
    createdAt: "2026-11-01T15:00:00.000Z",
    updatedBy: "frontdesk@carein.ai",
    updatedAt: "2026-11-01T15:00:00.000Z",
    ...over,
  };
}

const ENTRIES = [
  entry({ form: FORM }),
  entry({ entryId: "2b3c4d5e-6f70-4a81-9b2c-3d4e5f6a7b8c", practiceName: "Lakeside Periodontics", specialistName: "Dr. Sample Perio", specialty: "Periodontics", email: "", phone: "(555) 010-0110" }),
  entry({ entryId: "3c4d5e6f-7081-4a92-8c3d-4e5f6a7b8c9d", practiceName: "Ridge Oral Surgery", specialistName: "", specialty: "Oral surgery", email: "", phone: "(555) 010-0120", form: { ...FORM, formId: "5c6d7e8f-9001-4b2c-8d3e-4f5a6b7c8d9e", version: 1, contentType: "application/pdf", fileName: "ROS referral card.pdf" } }),
];

function referral(over: Partial<TcReferral>): TcReferral {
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
    reason: "Endo evaluation #3",
    teeth: [3],
    urgency: "routine",
    narrative: "",
    status: "sent",
    statusChangedAt: "2026-11-18T15:00:00.000Z",
    statusChangedBy: "frontdesk@carein.ai",
    createdBy: "frontdesk@carein.ai",
    createdAt: "2026-11-16T15:00:00.000Z",
    updatedAt: "2026-11-18T15:00:00.000Z",
    ...over,
  };
}

// jsdom has no object URLs; the panel revokes what it made.
Object.assign(URL, { revokeObjectURL: vi.fn() });

afterEach(() => cleanup());

describe.skipIf(!process.env.TC_SHOTS)("referral forms + nudge shots", () => {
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
    await waitFor(() => within(select).getAllByRole("option").length === 4);
    await waitFor(() => {
      if (within(select).getAllByRole("option").length !== 4) throw new Error("directory not loaded");
    });
    fireEvent.change(select, { target: { value: ENTRIES[0].entryId } });
    fireEvent.change(screen.getByLabelText("Reason *"), { target: { value: "Possible cracked tooth, endo evaluation" } });
    fireEvent.change(screen.getByLabelText("Teeth"), { target: { value: "3" } });
  }

  it("01 dialog with the form link", async () => {
    await dialogWithPick();
    await screen.findByTestId("specialist-form-link");
    dump("tcrefforms-01-dialog-form-link@1280x1000");
  });

  it("02 the side panel", async () => {
    await dialogWithPick();
    fireEvent.click(await screen.findByTestId("specialist-form-link"));
    await screen.findByTestId("specialist-form-image");
    dump("tcrefforms-02-form-panel@1280x1000");
  });

  it("03 mark sent with a method", () => {
    render(
      <div className="mx-auto mt-10 max-w-md rounded-xl border border-border bg-card p-4">
        <p className="mb-3 text-sm font-semibold">Test 2, Stedi → River Endodontics · Approved</p>
        <MoveMenu
          status="approved"
          actions={[
            { verb: "mark_sent", to: "sent" },
            { verb: "cancel", to: "cancelled" },
          ]}
          busy={false}
          onMove={() => {}}
          onReopen={() => {}}
        />
      </div>,
    );
    fireEvent.click(screen.getByTestId("tc-hub-move-menu"));
    fireEvent.click(screen.getByTestId("tc-hub-move-mark_sent"));
    fireEvent.change(screen.getByLabelText("How was it sent?"), { target: { value: "fax" } });
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "Faxed to their front desk with the PA" } });
    dump("tcrefforms-03-mark-sent-method@1280x600");
  });

  it("04 the Follow-ups bucket", async () => {
    ref.listWaitingReferrals.mockImplementation(async (office: string) =>
      office === "roland"
        ? [referral({ quiet: { since: "2026-11-18T15:00:00.000Z", days: 11 } })]
        : [
            referral({
              referralId: "aa1c2d3e-4f50-4a61-8b72-938495a6b7c8",
              officeId: "valley",
              odPatientId: 7115,
              patientName: "Stedi TestValley",
              practiceName: "Valley Oral Surgery",
              statusChangedAt: "2026-11-13T15:00:00.000Z",
              quiet: { since: "2026-11-13T15:00:00.000Z", days: 16 },
            }),
          ],
    );
    const { hook } = memoryLocation({ path: "/tc/followups" });
    render(
      <WouterRouter hook={hook}>
        <div className="mx-auto max-w-4xl p-6">
          <TcPageHeader title="Follow-ups" subtitle="Every open case's next touch across every office: work top to bottom, and leave none without a next step" />
          <ReferralsWaitingBucket office={["roland", "valley"]} />
          <p className="text-sm text-muted-foreground">(Next touch / All due items tabs below, unchanged.)</p>
        </div>
      </WouterRouter>,
    );
    await screen.findAllByTestId("tc-referrals-waiting-row");
    dump("tcrefforms-04-followups-bucket@1280x600");
  });

  it("05 settings directory with forms", async () => {
    ref.listDirectory.mockResolvedValue(ENTRIES);
    ref.getReferralSettings.mockResolvedValue({
      success: true,
      office: "roland",
      signoffRequired: { value: true, source: "office" },
      signoffMode: { value: "doctor", source: "office" },
      autosendOnApproval: { value: false, source: "default" },
      canEdit: true,
      updatedBy: null,
      updatedAt: null,
    });
    ref.getReferralTemplates.mockResolvedValue({ success: true, office: "roland", canEdit: true, templates: [] });
    render(
      <div className="mx-auto max-w-5xl p-6">
        <ReferralsSection office="roland" />
      </div>,
    );
    await screen.findAllByTestId("tc-referral-entry-form");
    dump("tcrefforms-05-settings-forms@1280x1500");
  });
});
