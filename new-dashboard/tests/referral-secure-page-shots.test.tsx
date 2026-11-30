/**
 * Screenshot DUMP for feature/referral-secure-page (SP-1a): the hub card's
 * "Viewed <date>" badge beside the scheduled badge.
 *
 *   pnpm exec vite build
 *   TC_SHOTS=1 pnpm exec vitest run tests/referral-secure-page-shots.test.tsx
 *   node scripts/shoot-tc-secure-page.mjs
 *
 * The two server-rendered pages (the code page and the referral page) are
 * dumped by the backend suite instead (routes/tc/tcReferralSecurePage.test.js
 * with SP_SHOTS_DIR set) — they are standalone documents with their own CSS.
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

import { TcReferral as TcReferralSchema } from "@shared/tc/referrals";
import { HubCard } from "@/pages/tc/TcReferralsHub";

const OUT = resolve(import.meta.dirname, ".shots");
function dump(name: string) {
  mkdirSync(dirname(resolve(OUT, `${name}.html`)), { recursive: true });
  writeFileSync(resolve(OUT, `${name}.html`), document.body.innerHTML, "utf8");
}

const CASE_ID = "1b1c2d3e-4f50-4a61-8b72-938495a6b7c8";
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

describe.skipIf(!process.env.TC_SHOTS)("secure referral page shots", () => {
  it("03 hub cards: Viewed beside the other badges", () => {
    const NOW = new Date("2026-11-30T15:00:00.000Z");
    const cards = [
      TcReferralSchema.parse({
        ...base,
        referralId: "9b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
        practiceName: "River Endodontics",
        status: "sent",
        statusChangedAt: "2026-11-24T15:00:00.000Z",
        viewed: { at: "2026-11-24T16:00:00.000Z" },
        scheduledDate: "2026-12-03",
      }),
      TcReferralSchema.parse({
        ...base,
        referralId: "8b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
        practiceName: "Perio Partners",
        specialty: "Periodontics",
        status: "sent",
        statusChangedAt: "2026-11-26T15:00:00.000Z",
        viewed: { at: "2026-11-27T19:30:00.000Z" },
      }),
      TcReferralSchema.parse({
        ...base,
        referralId: "7b1c2d3e-4f50-4a61-8b72-938495a6b7c8",
        practiceName: "Lakeside Oral Surgery",
        specialty: "Oral surgery",
        status: "sent",
        statusChangedAt: "2026-11-29T15:00:00.000Z",
      }),
    ];
    render(
      <div className="mx-auto mt-8 grid max-w-md gap-3 p-4">
        {cards.map((r) => (
          <HubCard key={r.referralId} referral={r} now={NOW} onOpen={() => {}} />
        ))}
      </div>,
    );
    dump("tcsecpage-03-hub-viewed@1280x900");
  });
});
