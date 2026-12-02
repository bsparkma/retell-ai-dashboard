/**
 * Screenshot DUMP for feature/referral-page-findings (SP-1b): the hub card's
 * "Findings received <date>" badge and the referral's files with the
 * specialist's own group ("From the specialist's office", "External file").
 *
 *   pnpm exec vite build
 *   TC_SHOTS=1 pnpm exec vitest run tests/referral-page-findings-shots.test.tsx
 *   (backend) SP_SHOTS_DIR=../new-dashboard/tests/.shots node --test routes/tc/tcReferralPageFindings.test.js
 *   node scripts/shoot-tc-page-findings.mjs
 *
 * The two server-rendered pages (the form and the "sent" state) are dumped by
 * the backend suite — standalone documents with their own CSS.
 *
 * FAKE DATA ONLY: roland 12827 "Test 2, Stedi", invented practice names.
 * NO NETWORK, NO BACKEND, NO PHI. Skipped unless TC_SHOTS=1.
 */
import * as React from "react";
import { afterEach, describe, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

(globalThis as Record<string, unknown>).React = React;
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { REFERRAL_PAGE_ACTOR, TcReferral as TcReferralSchema, TcReferralAttachment as TcReferralAttachmentSchema } from "@shared/tc/referrals";
import { HubCard } from "@/pages/tc/TcReferralsHub";
import { AttachmentList, SpecialistFileList } from "@/features/tc/referrals/ReferralsPanel";

const OUT = resolve(import.meta.dirname, ".shots");
function dump(name: string) {
  mkdirSync(dirname(resolve(OUT, `${name}.html`)), { recursive: true });
  writeFileSync(resolve(OUT, `${name}.html`), document.body.innerHTML, "utf8");
}

const CASE_ID = "1b1c2d3e-4f50-4a61-8b72-938495a6b7c8";
const REF_ID = "9b1c2d3e-4f50-4a61-8b72-938495a6b7c8";
const base = {
  officeId: "roland",
  odPatientId: 12827,
  patientName: "Test 2, Stedi",
  tcCaseId: CASE_ID,
  sourceKind: "case",
  sourceRef: CASE_ID,
  referringProvider: "DOC1",
  directoryEntryId: null,
  specialty: "Endodontics",
  reason: "Possible cracked tooth",
  teeth: [3],
  urgency: "soon",
  narrative: "",
  statusChangedBy: "tc@carein.ai",
  createdBy: "tc@carein.ai",
  createdAt: "2026-11-20T14:00:00.000Z",
  updatedAt: "2026-11-24T16:00:00.000Z",
};

afterEach(() => cleanup());

describe.skipIf(!process.env.TC_SHOTS)("referral page findings shots", () => {
  it("sp1b-03 hub card: Findings received beside the other badges; the files with the external group", () => {
    const NOW = new Date("2026-12-01T15:00:00.000Z");
    const card = TcReferralSchema.parse({
      ...base,
      referralId: REF_ID,
      practiceName: "River Endodontics",
      status: "acknowledged",
      statusChangedAt: "2026-11-25T15:00:00.000Z",
      viewed: { at: "2026-11-24T16:00:00.000Z" },
      findings: { at: "2026-11-30T18:00:00.000Z" },
      scheduledDate: "2026-12-03",
      attachmentCount: 2,
      lastCorrespondence: {
        direction: "from",
        party: "specialist",
        channel: "secure_page",
        note: "Consult done. Recommend RCT on #3.",
        actor: REFERRAL_PAGE_ACTOR,
        at: "2026-11-30T18:00:00.000Z",
      },
    });
    const file = (i: number, over: Record<string, unknown>) =>
      TcReferralAttachmentSchema.parse({
        attachmentId: `00000000-0000-4000-8000-00000000000${i}`,
        referralId: REF_ID,
        contentType: "image/png",
        sizeBytes: 182_000,
        uploadedBy: "tc@carein.ai",
        uploadedAt: "2026-11-20T14:00:00.000Z",
        ...over,
      });
    const files = [
      file(1, { fileName: "bitewing #3.png" }),
      file(2, { fileName: "periapical.pdf", contentType: "application/pdf" }),
      file(3, { fileName: "consult letter.pdf", contentType: "application/pdf", source: "specialist_page", uploadedBy: REFERRAL_PAGE_ACTOR }),
      file(4, { fileName: "post-op.png", source: "specialist_page", uploadedBy: REFERRAL_PAGE_ACTOR }),
    ];
    render(
      <div className="mx-auto mt-8 grid max-w-md gap-4 p-4">
        <HubCard referral={card} now={NOW} onOpen={() => {}} />
        <div className="space-y-3 rounded-lg border border-border p-3">
          <p className="text-sm font-medium">Files on this referral (detail)</p>
          <AttachmentList attachments={files} onView={() => {}} />
          <SpecialistFileList attachments={files} onDownload={() => {}} />
        </div>
      </div>,
    );
    dump("sp1b-03-hub-findings@1280x900");
  });
});
