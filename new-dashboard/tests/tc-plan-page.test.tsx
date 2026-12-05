/**
 * CB-P1 — the patient plan page: the shared snapshot builder and renderer
 * (shared/tc/planPage.ts, the code the server runs), and the Consult Builder's
 * "Send to patient" panel (features/tc/consult/PlanPagePanel.tsx).
 *
 *   B  the builder: only switched-on sections, the deck's money, named refusals
 *   S  the snapshot is strict: presenter notes, a gallery title, a name cannot ride in it
 *   R  the renderer: escapes everything, no script, the section order, photos or boxes
 *   P  the panel: the case email (editable), the expiry, preview before send,
 *      the preview frame IS the rendered snapshot, send / status / revoke / re-send,
 *      switched off, refusals shown, waits for a saved consult
 *
 * Fixtures only: "Test 2, Stedi" (roland 12827); addresses @example.test.
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  CONSULT_IF_WE_WAIT_NOTE,
  SHIPPED_CONSULT_BLOCKS,
  consultBlockContentHash,
  type TcConsultBlock,
} from "@shared/tc/consultContent";
import {
  PLAN_PAGE_ESTIMATE_NOTE,
  PLAN_PAGE_PRESENTS_FROM,
  TC_PLAN_PAGE_ERROR,
  TC_PLAN_PAGE_ERROR_CODES,
  TcPlanPageContent,
  buildPlanPageContent,
  planPageExpiresAt,
  planPageStateOf,
  renderPlanPageDocument,
  type PlanPageBuildInput,
  type TcPlanPageStatus,
  type TcPlanPageSummary,
  type TcPlanPageVersion,
} from "@shared/tc/planPage";
import { CaseStatus } from "@shared/tc/contract";
import { PlanPagePanel, type PlanPageApi } from "@/features/tc/consult/PlanPagePanel";
import { TcApiError } from "@/features/tc/api";

(globalThis as Record<string, unknown>).React = React;

afterEach(() => cleanup());

const GALLERY_ID = "6f0c1c4e-2f7a-4d55-9d0e-1a2b3c4d5e6f";
const SECRET_NOTES = "Presenter note: spouse decides";

function block(key: string, over: Partial<TcConsultBlock> = {}): TcConsultBlock {
  const shipped = SHIPPED_CONSULT_BLOCKS.find((b) => b.key === key);
  if (!shipped) throw new Error(key);
  return {
    key,
    kind: shipped.content.kind,
    source: "careIn",
    wording: "careIn",
    caseTypes: [...shipped.caseTypes],
    content: shipped.content,
    contentHash: consultBlockContentHash(shipped.content),
    attention: null,
    approval: "approved",
    approvedBy: "office@example.test",
    approvedAt: "2026-12-01T12:00:00.000Z",
    disabled: false,
    usable: true,
    version: 1,
    updatedBy: null,
    updatedAt: null,
    ...over,
  };
}

const BLOCK_KEYS = ["intro_implant", "edu_implant", "wait_missing_tooth", "next_implant"];

function input(over: Partial<PlanPageBuildInput> = {}, consultOver: Record<string, unknown> = {}): PlanPageBuildInput {
  return {
    consult: {
      version: 3,
      sectionsOn: ["intro", "found", "education", "wait", "patients_like_you", "plan", "investment", "next_step"],
      caseType: "implant",
      personalNote: "It was good to see you <today> & we talked about everything.",
      blocks: BLOCK_KEYS,
      galleryPicks: [GALLERY_ID],
      financingChoices: [
        { providerKey: "carecredit", termMonths: 24 },
        { providerKey: "carecredit", termMonths: 12 },
      ],
      showPayInFull: true,
      nextStep: "Call us to book.",
      ...consultOver,
    },
    tcCase: {
      caseValueCents: 0,
      phases: [
        {
          phaseId: "11111111-1111-4111-8111-111111111111",
          position: 0,
          name: "Phase 1",
          description: "",
          items: [
            {
              itemId: "22222222-2222-4222-8222-222222222222",
              legacyItemId: null,
              odProcNum: null,
              position: 0,
              tooth: "30",
              procedureName: "D6010",
              patientDescription: "A titanium post",
              feeCents: 300_000,
              insuranceEstCents: 100_000,
              patientPortionCents: 200_000,
              urgency: "medium",
              timeEstimate: "",
              benefits: [],
              risksOfDelay: [],
              expectedOutcome: "",
            },
          ],
        },
      ],
    },
    library: BLOCK_KEYS.map((k) => block(k)),
    gallery: [{ galleryId: GALLERY_ID, category: "Implants", description: "Lower right", presentable: true }],
    financing: {
      providers: [
        {
          key: "carecredit",
          label: "CareCredit",
          logo: "CC",
          color: "#000",
          description: "",
          terms: [24],
          promoTerms: [12],
          minAmountCents: 20_000,
          promoApr: 0,
          regularApr: 14.9,
          enabled: true,
        },
      ],
      settings: null,
      config: { serviceFeeEnabled: false, serviceFeePercent: 0, cashDiscountEnabled: true, cashDiscountPercent: 5 },
    },
    office: { name: "Roland Family Dental", phone: "(918) 555-0100" },
    expiresAt: "2027-01-06T16:00:00.000Z",
    ...over,
  };
}

function built(over?: Partial<PlanPageBuildInput>, consultOver?: Record<string, unknown>) {
  const r = buildPlanPageContent(input(over, consultOver));
  if (!r.ok) throw new Error(`${r.code}: ${r.error}`);
  return r.content;
}

describe("B — the builder", () => {
  it("builds every switched-on section with the deck's money (special terms first, pay in full discounted)", () => {
    const c = built();
    expect(c.personalNote).toContain("<today>");
    expect(c.welcome?.title).toBeTruthy();
    expect(c.education?.title).toBeTruthy();
    expect(c.ifWeWait).toHaveLength(1);
    expect(c.ifWeWait[0].note).toBe(CONSULT_IF_WE_WAIT_NOTE);
    expect(c.plan?.totals).toEqual({ feeCents: 300_000, insuranceEstCents: 100_000, patientPortionCents: 200_000 });
    expect(c.plan?.phases[0].lines[0].text).toBe("A titanium post");
    expect(c.investment?.options.map((o) => [o.months, o.isPromo, o.monthlyCents])).toEqual([
      [12, true, 16_667],
      [24, false, 9_688],
    ]);
    expect(c.investment?.payInFull).toEqual({ cents: 190_000, savingsCents: 10_000, discountPercent: 5 });
    expect(c.gallery).toEqual([{ galleryId: GALLERY_ID, category: "Implants", description: "Lower right" }]);
    expect(c.nextSteps?.line).toBe("Call us to book.");
  });

  it("leaves out what is switched off (and no pay-in-full when it is not chosen)", () => {
    const c = built(undefined, { sectionsOn: ["plan"], showPayInFull: false });
    expect(c.welcome).toBeNull();
    expect(c.education).toBeNull();
    expect(c.investment).toBeNull();
    expect(c.ifWeWait).toEqual([]);
    expect(c.gallery).toEqual([]);
    expect(c.nextSteps).toBeNull();
    expect(c.plan).not.toBeNull();
    const d = built(undefined, { showPayInFull: false });
    expect(d.investment?.payInFull).toBeNull();
  });

  it("refuses by name: no consult, an unusable block, a pick no longer presentable, an unpriced item, an option no longer offered", () => {
    const code = (over?: Partial<PlanPageBuildInput>, c?: Record<string, unknown>) => {
      const r = buildPlanPageContent(input(over, c));
      return r.ok ? "ok" : r.code;
    };
    expect(code({ consult: null })).toBe("PLAN_PAGE_NO_CONSULT");
    expect(code(undefined, { version: 0 })).toBe("PLAN_PAGE_NO_CONSULT");
    expect(code({ library: BLOCK_KEYS.map((k) => block(k, k === "edu_implant" ? { usable: false, approval: "outdated" } : {})) })).toBe(
      "PLAN_PAGE_BLOCK_UNUSABLE",
    );
    expect(code({ library: BLOCK_KEYS.slice(1).map((k) => block(k)) })).toBe("PLAN_PAGE_BLOCK_UNUSABLE");
    expect(code(undefined, { caseType: "perio" })).toBe("PLAN_PAGE_BLOCK_UNUSABLE");
    expect(code({ gallery: [{ galleryId: GALLERY_ID, category: "x", description: "", presentable: false }] })).toBe("PLAN_PAGE_GALLERY_UNUSABLE");
    expect(code({ gallery: [] })).toBe("PLAN_PAGE_GALLERY_UNUSABLE");
    const unpriced = input();
    unpriced.tcCase.phases[0].items[0].feeCents = 0;
    expect(buildPlanPageContent(unpriced).ok ? "ok" : (buildPlanPageContent(unpriced) as { code: string }).code).toBe("PLAN_PAGE_UNPRICED_ITEM");
    expect(code(undefined, { financingChoices: [{ providerKey: "carecredit", termMonths: 36 }] })).toBe("PLAN_PAGE_FINANCING_UNAVAILABLE");
    expect(code(undefined, { financingChoices: [{ providerKey: "gone", termMonths: 12 }] })).toBe("PLAN_PAGE_FINANCING_UNAVAILABLE");
    // A $0 item is fine when no money is shown.
    const noMoney = input(undefined, { sectionsOn: ["intro", "next_step"] });
    noMoney.tcCase.phases[0].items[0].feeCents = 0;
    expect(buildPlanPageContent(noMoney).ok).toBe(true);
  });

  it("keeps a video link only for an allowed https host", () => {
    const edu = block("edu_implant");
    const withVideo = (url: string) =>
      built({
        library: BLOCK_KEYS.map((k) =>
          k === "edu_implant" && edu.content?.kind === "education" ? { ...edu, content: { ...edu.content, videoUrl: url } } : block(k),
        ),
      }).education?.video ?? null;
    expect(withVideo("https://www.youtube.com/watch?v=abc")).toEqual({ url: "https://www.youtube.com/watch?v=abc", host: "YouTube" });
    expect(withVideo("https://vimeo.com/123")).toEqual({ url: "https://vimeo.com/123", host: "Vimeo" });
    expect(withVideo("https://evil.example.test/youtube.com")).toBeNull();
    expect(withVideo("http://www.youtube.com/watch?v=abc")).toBeNull();
  });

  it("every refusal code is in the closed list; the forward-only statuses sit before Presented", () => {
    expect(Object.keys(TC_PLAN_PAGE_ERROR).sort()).toEqual([...TC_PLAN_PAGE_ERROR_CODES].sort());
    const order = CaseStatus.options;
    for (const s of PLAN_PAGE_PRESENTS_FROM) expect(order.indexOf(s)).toBeLessThan(order.indexOf("presented"));
    expect(PLAN_PAGE_PRESENTS_FROM).not.toContain("presented");
  });
});

describe("S — the snapshot is strict", () => {
  it("refuses presenter notes, a gallery title or any other extra key", () => {
    const c = built();
    expect(TcPlanPageContent.safeParse(c).success).toBe(true);
    expect(TcPlanPageContent.safeParse({ ...c, presenterNotes: SECRET_NOTES }).success).toBe(false);
    expect(TcPlanPageContent.safeParse({ ...c, patientName: "Test 2, Stedi" }).success).toBe(false);
    expect(TcPlanPageContent.safeParse({ ...c, gallery: [{ ...c.gallery[0], title: "A name" }] }).success).toBe(false);
    // The builder never puts them there.
    expect(JSON.stringify(c)).not.toContain("presenter");
    expect(JSON.stringify(c)).not.toContain('"title":"A name"');
  });
});

describe("R — the renderer", () => {
  it("escapes everything, draws no script, keeps the section order, and the estimate line", () => {
    const html = renderPlanPageDocument(built(), { imageSrc: (id, side) => `/img/${id}/${side}` });
    expect(html).toContain("It was good to see you &lt;today&gt; &amp; we talked");
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain(PLAN_PAGE_ESTIMATE_NOTE);
    expect(html).toContain("about $167/month");
    expect(html).toContain("Total for your plan: $2,000.00");
    expect(html).toContain(`<img src="/img/${GALLERY_ID}/before"`);
    expect(html).toContain("This estimate is valid until January 6, 2027.");
    const order = ["note", "welcome", "education", "plan", "investment", "wait", "gallery", "next", "valid"].map((s) =>
      html.indexOf(`data-section="${s}"`),
    );
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const boxes = renderPlanPageDocument(built(), { imageSrc: () => null });
    expect(boxes).not.toContain("<img");
    expect(boxes).toContain("Before photo");
  });

  it("an office name or line with markup is text, never HTML", () => {
    const html = renderPlanPageDocument(built({ office: { name: '<img src=x onerror="1">', phone: null } }), { imageSrc: () => null });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain("&lt;img src=x onerror=&quot;1&quot;&gt;");
  });

  it("states: live until it expires; a revoke or a re-send wins", () => {
    const at = new Date("2026-12-07T16:00:00.000Z");
    const exp = planPageExpiresAt(at, 7);
    expect(exp).toBe("2026-12-14T16:00:00.000Z");
    expect(planPageStateOf({ revokeReason: null, expiresAt: exp }, at)).toBe("live");
    expect(planPageStateOf({ revokeReason: null, expiresAt: exp }, new Date(exp))).toBe("expired");
    expect(planPageStateOf({ revokeReason: "superseded", expiresAt: exp }, at)).toBe("superseded");
  });
});

// ── P: the panel ────────────────────────────────────────────────────────────

const CASE = { caseId: "33333333-3333-4333-8333-333333333333", email: " stedi.test2@example.test " };

/** (CB-A fix round 1) The widened status shape: "Accept this plan" off, as CB-P1 behaves. */
const ACCEPT_OFF = { enabled: false, consentApproved: false };

function summary(over: Partial<TcPlanPageSummary> = {}): TcPlanPageVersion {
  return {
    pageId: "44444444-4444-4444-8444-444444444444",
    version: 1,
    recipient: "stedi.test2@example.test",
    sentAt: "2026-12-07T16:00:00.000Z",
    sentBy: "tc@carein.ai",
    expiresAt: "2027-01-06T16:00:00.000Z",
    revokedAt: null,
    revokedBy: null,
    revokeReason: null,
    firstViewedAt: null,
    lastViewedAt: null,
    viewCount: 0,
    state: "live",
    acceptance: null,
    chartItems: { sent: null, accepted: null },
    ...over,
  };
}

/** The fake preview's content hash (the real one is planPageContentHash of the snapshot). */
const PREVIEW_HASH = "a".repeat(64);

function fakeApi(status: TcPlanPageStatus): PlanPageApi & { calls: { get: unknown[]; preview: unknown[]; send: unknown[]; revoke: unknown[] } } {
  const calls = { get: [] as unknown[], preview: [] as unknown[], send: [] as unknown[], revoke: [] as unknown[] };
  const content = built();
  return {
    calls,
    get: vi.fn(async (...a: unknown[]) => {
      calls.get.push(a);
      return status;
    }) as unknown as PlanPageApi["get"],
    preview: vi.fn(async (...a: unknown[]) => {
      calls.preview.push(a);
      return { html: renderPlanPageDocument(content, { imageSrc: () => null }), content, previewHash: PREVIEW_HASH };
    }) as unknown as PlanPageApi["preview"],
    send: vi.fn(async (...a: unknown[]) => {
      calls.send.push(a);
      const page = summary();
      return { page, movedToPresented: true, status: { enabled: true, accept: ACCEPT_OFF, pages: [page] } };
    }) as unknown as PlanPageApi["send"],
    revoke: vi.fn(async (...a: unknown[]) => {
      calls.revoke.push(a);
      return { enabled: true, accept: ACCEPT_OFF, pages: [summary({ state: "revoked", revokeReason: "revoked", revokedAt: "2026-12-08T16:00:00.000Z", revokedBy: "tc@carein.ai" })] };
    }) as unknown as PlanPageApi["revoke"],
  };
}

describe("P — Send to patient", () => {
  it("shows the case email (trimmed, editable) and a 30-day default; Send waits for a preview", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    const email = (await screen.findByTestId("plan-page-email")) as HTMLInputElement;
    expect(email.value).toBe("stedi.test2@example.test");
    expect((screen.getByTestId("plan-page-expiry") as HTMLSelectElement).value).toBe("30");
    expect((screen.getByTestId("plan-page-send") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId("plan-page-frame")).toBeNull();
  });

  it("the preview frame IS the rendered snapshot, sandboxed; changing the expiry asks for a new preview", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.click(await screen.findByTestId("plan-page-preview"));
    const frame = (await screen.findByTestId("plan-page-frame")) as HTMLIFrameElement;
    expect(frame.getAttribute("srcdoc")).toBe(renderPlanPageDocument(built(), { imageSrc: () => null }));
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(api.calls.preview[0]).toEqual(["roland", CASE.caseId, { expiryDays: 30, consultVersion: 3 }]);
    expect((screen.getByTestId("plan-page-send") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(screen.getByTestId("plan-page-expiry"), { target: { value: "14" } });
    expect(screen.queryByTestId("plan-page-frame")).toBeNull();
    expect((screen.getByTestId("plan-page-send") as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends the corrected address, the expiry and the consult version; then shows the version and Revoke", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.change(await screen.findByTestId("plan-page-email"), { target: { value: "stedi.test2@example.test" } });
    fireEvent.change(screen.getByTestId("plan-page-expiry"), { target: { value: "60" } });
    fireEvent.click(screen.getByTestId("plan-page-preview"));
    await screen.findByTestId("plan-page-frame");
    fireEvent.click(screen.getByTestId("plan-page-send"));
    await screen.findByTestId("plan-page-notice");
    expect(api.calls.send[0]).toEqual(["roland", CASE.caseId, { recipient: "stedi.test2@example.test", expiryDays: 60, consultVersion: 3, previewHash: PREVIEW_HASH }]);
    expect(screen.getByTestId("plan-page-notice").textContent).toMatch(/Sent to stedi\.test2@example\.test\..*moved to Presented/);
    expect(screen.getByTestId("plan-page-version-1").textContent).toMatch(/Link works/);
    expect(screen.getByTestId("plan-page-send").textContent).toMatch(/Send again/);
    fireEvent.click(screen.getByTestId("plan-page-revoke-1"));
    await waitFor(() => expect(screen.getByTestId("plan-page-version-1").textContent).toMatch(/Revoked/));
    expect(api.calls.revoke[0]).toEqual(["roland", CASE.caseId, "44444444-4444-4444-8444-444444444444"]);
    expect(screen.queryByTestId("plan-page-revoke-1")).toBeNull();
  });

  it("shows views and first / last viewed; a replaced version says so and has no Revoke", async () => {
    const api = fakeApi({
      enabled: true,
      pages: [
        summary({ version: 2, pageId: "55555555-5555-4555-8555-555555555555", viewCount: 3, firstViewedAt: "2026-12-08T15:00:00.000Z", lastViewedAt: "2026-12-09T15:00:00.000Z" }),
        summary({ version: 1, state: "superseded", revokeReason: "superseded", revokedAt: "2026-12-08T14:00:00.000Z", revokedBy: "tc@carein.ai" }),
      ],
    });
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    expect((await screen.findByTestId("plan-page-views-2")).textContent).toBe("3");
    expect(screen.getByTestId("plan-page-version-1").textContent).toMatch(/Replaced by a newer send/);
    expect(screen.queryByTestId("plan-page-revoke-1")).toBeNull();
    expect(screen.getByTestId("plan-page-revoke-2")).toBeTruthy();
    expect(screen.getByTestId("plan-page-version-2").textContent).not.toMatch(/Not yet/);
  });

  it("says when the office has it switched off, and offers nothing to send", async () => {
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={fakeApi({ enabled: false, accept: ACCEPT_OFF, pages: [] })} />);
    expect(await screen.findByTestId("plan-page-off")).toBeTruthy();
    expect(screen.queryByTestId("plan-page-send")).toBeNull();
  });

  it("waits for a saved consult; shows a server refusal in words and does not claim a send", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    const { rerender } = render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={0} saved={false} api={api} />);
    expect(((await screen.findByTestId("plan-page-preview")) as HTMLButtonElement).disabled).toBe(true);
    rerender(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved={false} api={api} />);
    expect((screen.getByTestId("plan-page-preview") as HTMLButtonElement).disabled).toBe(true);
    rerender(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    api.send = vi.fn(async () => {
      throw new TcApiError("The plan has a procedure with no fee.", 400, "PLAN_PAGE_UNPRICED_ITEM", null, []);
    }) as unknown as PlanPageApi["send"];
    rerender(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={{ ...api }} />);
    fireEvent.click(screen.getByTestId("plan-page-preview"));
    await screen.findByTestId("plan-page-frame");
    fireEvent.click(screen.getByTestId("plan-page-send"));
    expect((await screen.findByTestId("plan-page-error")).textContent).toMatch(/no fee/);
    expect(screen.queryByTestId("plan-page-notice")).toBeNull();
    expect(screen.queryByTestId("plan-page-version-1")).toBeNull();
  });
  it("Y: an address other than the one on file stops at a confirm; Cancel sends nothing, Confirm sends with confirmRecipient", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.change(await screen.findByTestId("plan-page-email"), { target: { value: "stedi.other@example.test" } });
    fireEvent.click(screen.getByTestId("plan-page-preview"));
    await screen.findByTestId("plan-page-frame");
    fireEvent.click(screen.getByTestId("plan-page-send"));
    const confirm = await screen.findByTestId("plan-page-confirm-recipient");
    expect(confirm.textContent).toMatch(/link and its code will go to stedi\.other@example\.test, not to the address on file/);
    expect(api.calls.send).toHaveLength(0);
    fireEvent.click(screen.getByTestId("plan-page-confirm-cancel"));
    expect(screen.queryByTestId("plan-page-confirm-recipient")).toBeNull();
    expect(api.calls.send).toHaveLength(0);
    fireEvent.click(screen.getByTestId("plan-page-send"));
    fireEvent.click(await screen.findByTestId("plan-page-confirm-send"));
    await screen.findByTestId("plan-page-notice");
    expect(api.calls.send[0]).toEqual([
      "roland",
      CASE.caseId,
      { recipient: "stedi.other@example.test", expiryDays: 30, consultVersion: 3, previewHash: PREVIEW_HASH, confirmRecipient: true },
    ]);
  });

  it("Y: the address on file in other case or spacing is not an edit — no confirm, no confirmRecipient", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.change(await screen.findByTestId("plan-page-email"), { target: { value: "  STEDI.TEST2@example.test " } });
    fireEvent.click(screen.getByTestId("plan-page-preview"));
    await screen.findByTestId("plan-page-frame");
    fireEvent.click(screen.getByTestId("plan-page-send"));
    await screen.findByTestId("plan-page-notice");
    expect(screen.queryByTestId("plan-page-confirm-recipient")).toBeNull();
    expect(api.calls.send[0]).toEqual(["roland", CASE.caseId, { recipient: "STEDI.TEST2@example.test", expiryDays: 30, consultVersion: 3, previewHash: PREVIEW_HASH }]);
  });

  it("D: a plan that changed since the preview drops the preview and asks, in plain words, for a new one", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    api.send = vi.fn(async () => {
      throw new TcApiError("The plan changed since the preview.", 409, "PLAN_CHANGED_SINCE_PREVIEW", null, []);
    }) as unknown as PlanPageApi["send"];
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.click(await screen.findByTestId("plan-page-preview"));
    await screen.findByTestId("plan-page-frame");
    fireEvent.click(screen.getByTestId("plan-page-send"));
    expect((await screen.findByTestId("plan-page-error")).textContent).toBe("The plan changed after your preview. Preview it again, then send.");
    expect(screen.queryByTestId("plan-page-frame")).toBeNull();
    expect((screen.getByTestId("plan-page-send") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId("plan-page-notice")).toBeNull();
  });

  it("L: the content schema refuses a non-allow-listed video link, and the renderer never draws one", () => {
    const content = built();
    const bad = { ...content, education: { ...content.education, video: { url: "javascript:alert(1)", host: "YouTube" } } };
    expect(TcPlanPageContent.safeParse(bad).success).toBe(false);
    const html = renderPlanPageDocument(bad as typeof content, { imageSrc: () => null });
    expect(html).not.toContain("javascript:");
    expect(html).not.toMatch(/Watch a short video/);
  });
});

// ── CB-P2: "What we found" on the patient page ──────────────────────────────

const FINDINGS = [
  { text: "A cracked filling <img src=x onerror=alert(1)> & \"decay\"", teeth: [30] },
  { text: "Early gum disease", teeth: [3, 14] },
];

/** A CB-P1 snapshot (no findings key). */
const OLD_SNAPSHOT = {
  schemaVersion: 1,
  office: { name: "Roland Family Dental", phone: "(918) 555-0100" },
  personalNote: "It was good to see you today.",
  welcome: { title: "Welcome", paragraphs: ["We are glad you are here."] },
  education: { title: "Implants", paragraphs: ["An implant replaces the root."], video: null },
  plan: {
    phases: [{ name: "Phase 1", lines: [{ text: "Implant", tooth: "30", feeCents: 300000, insuranceEstCents: 100000, patientPortionCents: 200000 }] }],
    totals: { feeCents: 300000, insuranceEstCents: 100000, patientPortionCents: 200000 },
  },
  investment: {
    patientPortionCents: 200000,
    options: [{ providerLabel: "CareCredit", months: 12, apr: 0, isPromo: true, monthlyCents: 16667 }],
    payInFull: { cents: 190000, savingsCents: 10000, discountPercent: 5 },
  },
  ifWeWait: [],
  gallery: [{ galleryId: "11111111-1111-4111-8111-111111111111", category: "Implants", description: "Lower right" }],
  nextSteps: { block: null, line: "Call us to book." },
  expiresAt: "2027-01-04T18:00:00.000Z",
};
/** sha256 of develop 83b40fd5's renderer output for OLD_SNAPSHOT (the backend test pins the same value). */
const OLD_RENDER_SHA256 = "0885fed590603d164629363d02964601e6caa2eeb24d8f13254ab7bd3a6b95ac";

describe("CB-P2 — What we found", () => {
  it("enters the snapshot only with its section on and at least one finding", () => {
    expect(built(undefined, { findings: FINDINGS }).findings).toEqual(FINDINGS);
    expect("findings" in built(undefined, { findings: [] })).toBe(false);
    expect("findings" in built()).toBe(false);
    const off = built(undefined, { findings: FINDINGS, sectionsOn: ["intro", "education", "plan"] });
    expect("findings" in off).toBe(false);
  });

  it("is drawn escaped, under its own heading, after the welcome and before the treatment, the plan and the fees", () => {
    const html = renderPlanPageDocument(built(undefined, { findings: FINDINGS }), { imageSrc: () => null });
    expect(html).toContain('<section data-section="found"><h2>What we found</h2><ul>');
    expect(html).toContain(
      '<li>A cracked filling &lt;img src=x onerror=alert(1)&gt; &amp; &quot;decay&quot; <span class="tooth">(tooth #30)</span></li>',
    );
    expect(html).toContain('<li>Early gum disease <span class="tooth">(teeth #3, #14)</span></li>');
    expect(html).not.toMatch(/<img src=x/);
    const at = (s: string) => html.indexOf(`data-section="${s}"`);
    expect(at("welcome")).toBeLessThan(at("found"));
    expect(at("found")).toBeLessThan(at("education"));
    expect(at("found")).toBeLessThan(at("plan"));
    expect(at("found")).toBeLessThan(at("investment"));
  });

  it("an old snapshot without findings still parses and draws byte for byte as before (and with no logo)", async () => {
    const content = TcPlanPageContent.parse(OLD_SNAPSHOT);
    const opts = { imageSrc: (id: string, s: string) => `/img/${id}/${s}`, after: "<form>x</form>" };
    const sha = async (s: string) =>
      Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    expect(await sha(renderPlanPageDocument(content, opts))).toBe(OLD_RENDER_SHA256);
    expect(await sha(renderPlanPageDocument(content, { ...opts, logoSrc: null }))).toBe(OLD_RENDER_SHA256);
  });

  it("the strict snapshot refuses an empty list, a blank finding and a stray key", () => {
    const base = TcPlanPageContent.parse(OLD_SNAPSHOT);
    for (const findings of [[], [{ text: "", teeth: [] }], [{ text: "ok", teeth: [], presenterNote: "x" }]]) {
      expect(TcPlanPageContent.safeParse({ ...base, findings }).success).toBe(false);
    }
  });

  it("the coordinator's preview shows What we found (the frame is the rendered snapshot)", async () => {
    const api = fakeApi({ enabled: true, accept: ACCEPT_OFF, pages: [] });
    const content = built(undefined, { findings: FINDINGS });
    api.preview = vi.fn(async () => ({
      html: renderPlanPageDocument(content, { imageSrc: () => null }),
      content,
      previewHash: PREVIEW_HASH,
    })) as unknown as PlanPageApi["preview"];
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.click(await screen.findByTestId("plan-page-preview"));
    const frame = (await screen.findByTestId("plan-page-frame")) as HTMLIFrameElement;
    const srcdoc = frame.getAttribute("srcdoc") ?? "";
    expect(srcdoc).toBe(renderPlanPageDocument(content, { imageSrc: () => null }));
    expect(srcdoc).toContain("<h2>What we found</h2>");
    expect(srcdoc).toContain("Early gum disease");
  });
});
