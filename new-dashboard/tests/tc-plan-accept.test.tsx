/**
 * CB-A — "Accept this plan": the shared pieces the server runs
 * (shared/tc/planAccept.ts) and the dashboard's parts of it.
 *
 *   S  the accept section and the record: escaped, no script, the right fields
 *   F  the patient's form is strict (tick, name, known times, short plain note)
 *   D  the device label is a coarse label, never the user-agent
 *   P  the plan panel: the accepted state, the chart-note buttons opening the
 *      EXISTING Log-to-chart dialog (nothing written until its Confirm), the
 *      printable record
 *   W  the alert watch: the first answer records; each new first-view /
 *      acceptance is announced once, with fixed words on the desktop
 *   K  the consent card: the draft placeholder, save then approve
 *
 * Fixtures only: "Test 2, Stedi" (roland 12827); addresses @example.test.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";

(globalThis as Record<string, unknown>).React = React;

vi.mock("@/features/tc/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../client/src/features/tc/api")>();
  return { ...actual, getActivityChartPreview: vi.fn(), logActivityToChart: vi.fn() };
});
vi.mock("@/features/tc/notifications/desktopAlerts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../client/src/features/tc/notifications/desktopAlerts")>();
  return { ...actual, raiseDesktopAlert: vi.fn(() => true) };
});
vi.mock("sonner", async (importOriginal) => {
  const actual = await importOriginal<typeof import("sonner")>();
  return { ...actual, toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) };
});

import { toast } from "sonner";
import { getActivityChartPreview, logActivityToChart } from "../client/src/features/tc/api";
import { raiseDesktopAlert } from "../client/src/features/tc/notifications/desktopAlerts";
import {
  PLAN_ACCEPT_DRAFT_CONSENT,
  PLAN_ACCEPT_DRAFT_MARKER,
  PLAN_ACCEPT_MOVES_FROM,
  PLAN_ACCEPT_RECORD_CSP,
  PLAN_ALERT_ACCEPTED_BODY,
  PLAN_ALERT_VIEWED_BODY,
  TcPlanAcceptForm,
  planAcceptConsentHash,
  planAcceptConsentProblem,
  planAcceptConsentIsDraft,
  planAcceptDeviceLabel,
  planChartNoteText,
  renderPlanAcceptRecordDocument,
  renderPlanAcceptSection,
  type TcPlanAcceptConsentState,
  type TcPlanActivity,
} from "@shared/tc/planAccept";
import {
  TcPlanPageContent,
  TcPlanPageStatus,
  type TcPlanPageAcceptanceSummary,
  type TcPlanPageVersion,
} from "@shared/tc/planPage";
import { OPEN_CASE_STATUSES, TERMINAL_CASE_STATUSES } from "@shared/tc/contract";
import { PlanPagePanel, type PlanPageApi } from "@/features/tc/consult/PlanPagePanel";
import { usePlanPageWatch } from "@/features/tc/consult/usePlanPageWatch";
import { PlanAcceptConsentCard, type PlanAcceptConsentApi } from "@/features/tc/settings/PlanAcceptConsentCard";

const previewMock = vi.mocked(getActivityChartPreview);
const writeMock = vi.mocked(logActivityToChart);
const desktopMock = vi.mocked(raiseDesktopAlert);
const toastMock = vi.mocked(toast);

beforeEach(() => {
  previewMock.mockReset();
  writeMock.mockReset();
  desktopMock.mockClear();
  toastMock.mockClear();
});
afterEach(() => cleanup());

const CASE = { caseId: "33333333-3333-4333-8333-333333333333", email: "stedi.test2@example.test" };
const PAGE_ID = "44444444-4444-4444-8444-444444444444";
const ITEM_ID = "case_event:66666666-6666-4666-8666-666666666666";

const CONTENT = TcPlanPageContent.parse({
  schemaVersion: 1,
  office: { name: "Roland Family Dental", phone: "(918) 555-0100" },
  personalNote: "",
  welcome: null,
  education: null,
  plan: {
    phases: [{ name: "Phase 1", lines: [{ text: "A crown", tooth: "30", feeCents: 100000, insuranceEstCents: 50000, patientPortionCents: 50000 }] }],
    totals: { feeCents: 100000, insuranceEstCents: 50000, patientPortionCents: 50000 },
  },
  investment: null,
  ifWeWait: [],
  gallery: [],
  nextSteps: null,
  expiresAt: "2027-01-06T16:00:00.000Z",
});

// ── S / F / D: the shared pieces ────────────────────────────────────────────

describe("S — the accept section and the record", () => {
  it("draws the form with the token, CSRF, the consent hash, the wording (escaped) and the four time choices", () => {
    const html = renderPlanAcceptSection({
      kind: "form",
      token: "tok",
      csrf: "c\"sr<f",
      consentText: "I agree <b>to pay</b> & more",
      consentHash: "a".repeat(64),
      values: { name: '<script>alert("x")</script>', times: ["afternoons"], note: "</textarea><b>" },
      error: "Tick <it>",
    });
    expect(html).toContain('action="/api/webhooks/plan-page/p/accept"');
    expect(html).toContain('name="csrf" value="c&quot;sr&lt;f"');
    expect(html).toContain(`name="consent" value="${"a".repeat(64)}"`);
    expect(html).toContain("I agree &lt;b&gt;to pay&lt;/b&gt; &amp; more");
    expect(html).toContain('name="agree" value="yes" required');
    expect(html).toContain("I accept this treatment plan and estimate");
    expect(html).not.toMatch(/<script>|<b>|<it>/);
    expect(html).toContain('value="afternoons" checked');
    expect(html).not.toContain('value="mornings" checked');
    expect(html.match(/name="times"/g)).toHaveLength(4);
    expect(html).toContain("&lt;/textarea&gt;&lt;b&gt;</textarea>");
  });

  it("the accepted state is a calm thank-you and no form", () => {
    const html = renderPlanAcceptSection({ kind: "accepted", acceptedAt: "2026-12-07T16:00:00.000Z" });
    expect(html).toMatch(/Thank you/);
    expect(html).toMatch(/The office will call you to schedule/);
    expect(html).not.toMatch(/<form|name="agree"/);
  });

  it("the record: the snapshot with photo boxes, the acceptance, its own strict policy, no script or image", () => {
    const doc = renderPlanAcceptRecordDocument({
      content: CONTENT,
      version: 2,
      sentAt: "2026-12-07T16:00:00.000Z",
      acceptedAt: "2026-12-08T16:00:00.000Z",
      typedName: "Stedi <Test>",
      deviceLabel: "iPhone · Safari",
      preferredTimes: ["late_week", "mornings"],
      note: "",
      consentText: "The office's wording",
      consentVersion: 3,
      consentHash: "b".repeat(64),
    });
    expect(doc).toContain(`<meta http-equiv="Content-Security-Policy" content="${PLAN_ACCEPT_RECORD_CSP.replace(/'/g, "&#39;")}">`);
    expect(doc).toContain("Accepted plan record");
    expect(doc).toContain("Stedi &lt;Test&gt;");
    expect(doc).toContain("Mornings, Later in the week");
    expect(doc).toContain("The office&#39;s wording");
    expect(doc).toContain('data-section="plan"');
    expect(doc).not.toMatch(/<script|<img /);
  });

  it("the ready-made chart notes say what happened, in plain words", () => {
    expect(planChartNoteText("sent", { version: 1, at: "2026-12-07T16:00:00.000Z", expiresAt: "2027-01-06T16:00:00.000Z" })).toMatch(
      /^Treatment plan sent to the patient by secure email link \(plan version 1\) on December 7, 2026.*Estimate valid until January 6, 2027\.$/,
    );
    // (PM interim ruling) No typed name in the ready-made note.
    expect(planChartNoteText("accepted", { version: 2, at: "2026-12-08T16:00:00.000Z", preferredTimes: [] })).toMatch(
      /^Patient accepted the treatment plan and estimate online \(plan version 2\).*\(typed signature on file in CareIN\)\. Preferred appointment times: No preference given\./,
    );
  });
});

describe("F — the patient's form and the consent wording", () => {
  const base = { t: "tok", csrf: "c", consent: "a".repeat(64), agree: "yes", name: "Stedi Test" };
  it("accepts a complete form; one time arrives as a string, many as an array; whitespace is folded", () => {
    expect(TcPlanAcceptForm.parse({ ...base, times: "mornings" }).times).toEqual(["mornings"]);
    expect(TcPlanAcceptForm.parse({ ...base, times: ["mornings", "late_week"], name: "  Stedi   Test " }).name).toBe("Stedi Test");
    expect(TcPlanAcceptForm.parse(base).note).toBe("");
  });
  it("refuses: no tick, a one-letter name, an unknown time, a long note, markup, any extra field", () => {
    for (const bad of [
      { ...base, agree: undefined },
      { ...base, name: "S" },
      { ...base, times: ["weekends"] },
      { ...base, note: "x".repeat(301) },
      { ...base, name: "<b>Stedi</b>" },
      { ...base, office: "valley" },
    ]) {
      expect(TcPlanAcceptForm.safeParse(bad).success).toBe(false);
    }
  });
  it("the draft placeholder is marked; the hash is of the exact wording; markup is refused", () => {
    expect(PLAN_ACCEPT_DRAFT_CONSENT.startsWith(PLAN_ACCEPT_DRAFT_MARKER)).toBe(true);
    // (F2) Disguised drafts are still drafts.
    expect(planAcceptConsentIsDraft(PLAN_ACCEPT_DRAFT_CONSENT.replace("-", "\u2013"))).toBe(true);
    expect(planAcceptConsentIsDraft(PLAN_ACCEPT_DRAFT_CONSENT.slice(PLAN_ACCEPT_DRAFT_MARKER.length))).toBe(true);
    expect(planAcceptConsentIsDraft("Our own approved wording.")).toBe(false);
    expect(planAcceptConsentHash("a")).not.toBe(planAcceptConsentHash("a "));
    expect(planAcceptConsentProblem("Fine wording.")).toBeNull();
    expect(planAcceptConsentProblem("<b>no</b>")).not.toBeNull();
    expect(planAcceptConsentProblem("   ")).not.toBeNull();
  });
  it("an acceptance moves only open statuses (not financing_pending) — never a terminal one", () => {
    expect([...PLAN_ACCEPT_MOVES_FROM]).toEqual(OPEN_CASE_STATUSES.filter((s) => s !== "financing_pending"));
    for (const s of TERMINAL_CASE_STATUSES) expect((PLAN_ACCEPT_MOVES_FROM as readonly string[]).includes(s)).toBe(false);
  });
});

describe("D — the device label", () => {
  it("is coarse and never the user-agent", () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0";
    expect(planAcceptDeviceLabel(ua)).toBe("Windows · Edge");
    expect(planAcceptDeviceLabel("Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36")).toBe("Android · Chrome");
    expect(planAcceptDeviceLabel("")).toBe("Other device · Other browser");
  });
});

// ── P: the plan panel ───────────────────────────────────────────────────────

const ACCEPTANCE: TcPlanPageAcceptanceSummary = {
  acceptanceId: "77777777-7777-4777-8777-777777777777",
  version: 1,
  acceptedAt: "2026-12-08T16:00:00.000Z",
  typedName: "Stedi Test Two",
  deviceLabel: "iPhone · Safari",
  preferredTimes: ["mornings", "early_week"],
  note: "Tuesdays are best",
  consentVersion: 1,
  caseStatusBefore: "presented",
  caseMoved: true,
};

function version(over: Partial<TcPlanPageVersion> = {}): TcPlanPageVersion {
  return {
    pageId: PAGE_ID,
    version: 1,
    recipient: "stedi.test2@example.test",
    sentAt: "2026-12-07T16:00:00.000Z",
    sentBy: "tc@carein.ai",
    expiresAt: "2027-01-06T16:00:00.000Z",
    revokedAt: null,
    revokedBy: null,
    revokeReason: null,
    firstViewedAt: "2026-12-08T15:00:00.000Z",
    lastViewedAt: "2026-12-08T15:00:00.000Z",
    viewCount: 1,
    state: "live",
    acceptance: null,
    chartItems: { sent: null, accepted: null },
    ...over,
  };
}

function panelApi(pages: TcPlanPageVersion[], accept = { enabled: true, consentApproved: true }) {
  const status = TcPlanPageStatus.parse({ enabled: true, accept, pages });
  const api: PlanPageApi = {
    get: vi.fn(async () => status) as unknown as PlanPageApi["get"],
    preview: vi.fn() as unknown as PlanPageApi["preview"],
    send: vi.fn() as unknown as PlanPageApi["send"],
    revoke: vi.fn() as unknown as PlanPageApi["revoke"],
    chartItem: vi.fn(async () => ({ itemId: ITEM_ID, created: true })) as unknown as PlanPageApi["chartItem"],
    record: vi.fn(async () => "blob:record") as unknown as PlanPageApi["record"],
  };
  return api;
}

describe("P — the plan panel after an acceptance", () => {
  it("shows the acceptance: when, the typed name, the times, the note, the device, the case moved", async () => {
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={panelApi([version({ acceptance: ACCEPTANCE })])} />);
    const box = await screen.findByTestId("plan-page-accepted-1");
    expect(box.textContent).toMatch(/Accepted online .* typed name: Stedi Test Two/);
    expect(box.textContent).toMatch(/moved to Accepted/);
    expect(box.textContent).toMatch(/Preferred times: Mornings, Early in the week/);
    expect(box.textContent).toMatch(/Note from the patient: Tuesdays are best/);
    expect(box.textContent).toMatch(/Device: iPhone · Safari/);
    expect(screen.getByTestId("plan-page-accept-line").textContent).toMatch(/Patients can accept this plan online/);
  });

  it("a case left alone says so; unapproved consent says acceptance is not offered", async () => {
    render(
      <PlanPagePanel
        office="roland"
        tcCase={CASE}
        consultVersion={3}
        saved
        api={panelApi([version({ acceptance: { ...ACCEPTANCE, caseMoved: false, caseStatusBefore: "partially_accepted" } })], {
          enabled: true,
          consentApproved: false,
        })}
      />,
    );
    expect((await screen.findByTestId("plan-page-accepted-1")).textContent).toMatch(/already partially accepted, so it was not moved/);
    expect(screen.getByTestId("plan-page-accept-line").textContent).toMatch(/not approved yet/);
  });

  it("(F3) with the office's accept switch OFF there is no chart-note button and no accept line — as CB-P1", async () => {
    render(
      <PlanPagePanel
        office="roland"
        tcCase={CASE}
        consultVersion={3}
        saved
        api={panelApi([version()], { enabled: false, consentApproved: true })}
      />,
    );
    expect(await screen.findByTestId("plan-page-version-1")).toBeTruthy();
    expect(screen.queryByTestId("plan-page-chart-sent-1")).toBeNull();
    expect(screen.queryByTestId("plan-page-chart-accepted-1")).toBeNull();
    expect(screen.queryByTestId("plan-page-accept-line")).toBeNull();
  });

  it("before acceptance only 'plan sent' is offered; nothing is offered for a view", async () => {
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={panelApi([version()])} />);
    expect(await screen.findByTestId("plan-page-chart-sent-1")).toBeTruthy();
    expect(screen.queryByTestId("plan-page-chart-accepted-1")).toBeNull();
    expect(screen.queryByTestId("plan-page-record-1")).toBeNull();
    expect(screen.queryByText(/viewed/i, { selector: "button" })).toBeNull();
  });

  it("the chart-note button opens the EXISTING Log-to-chart dialog on the item; only Confirm writes, then the panel reloads", async () => {
    previewMock.mockResolvedValue({
      itemId: ITEM_ID,
      chartable: { eligible: true, code: null, reason: null },
      defaultText: "CareIN TC - Note 12/08/2026 10:00 AM by tc@carein.ai\nPatient accepted the treatment plan and estimate online (plan version 1)",
      maxLength: 2000,
      office: { id: "roland", name: "Roland" },
      commType: { name: "CareIN TC" },
      hasPatient: true,
      availability: { available: true, code: null, message: null },
      onChart: null,
    });
    writeMock.mockResolvedValue({ itemId: ITEM_ID, commLogNum: 70001, writtenAt: "2026-12-08T16:30:00.000Z", chart: { onChart: true, via: "tc", commLogNum: 70001 } });
    const api = panelApi([version({ acceptance: ACCEPTANCE })]);
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.click(await screen.findByTestId("plan-page-chart-accepted-1"));
    const dialog = await screen.findByTestId("tc-log-to-chart-dialog");
    expect(api.chartItem).toHaveBeenCalledWith("roland", CASE.caseId, PAGE_ID, "accepted");
    await waitFor(() => expect(previewMock).toHaveBeenCalledWith("roland", CASE.caseId, ITEM_ID));
    expect(writeMock).not.toHaveBeenCalled();
    await waitFor(() => expect((within(dialog).getByTestId("tc-log-to-chart-confirm") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(dialog).getByTestId("tc-log-to-chart-confirm"));
    await waitFor(() => expect(writeMock).toHaveBeenCalledTimes(1));
    expect(writeMock.mock.calls[0]?.slice(0, 3)).toEqual(["roland", CASE.caseId, ITEM_ID]);
    await waitFor(() => expect(screen.getByTestId("plan-page-notice").textContent).toMatch(/Written to the patient's chart/));
    expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("an item already on the chart shows so, with no button", async () => {
    render(
      <PlanPagePanel
        office="roland"
        tcCase={CASE}
        consultVersion={3}
        saved
        api={panelApi([version({ acceptance: ACCEPTANCE, chartItems: { sent: { itemId: ITEM_ID, onChart: true }, accepted: null } })])}
      />,
    );
    const sent = await screen.findByTestId("plan-page-chart-sent-1");
    expect(sent.tagName).toBe("SPAN");
    expect(sent.textContent).toMatch(/on the chart/);
    expect(screen.getByTestId("plan-page-chart-accepted-1").tagName).toBe("BUTTON");
  });

  it("the printable record opens in a new tab, with a link kept here", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const api = panelApi([version({ acceptance: ACCEPTANCE })]);
    render(<PlanPagePanel office="roland" tcCase={CASE} consultVersion={3} saved api={api} />);
    fireEvent.click(await screen.findByTestId("plan-page-record-1"));
    await screen.findByTestId("plan-page-record-link");
    expect(api.record).toHaveBeenCalledWith("roland", CASE.caseId, PAGE_ID);
    expect(open).toHaveBeenCalledWith("blob:record", "_blank", "noopener");
    open.mockRestore();
  });
});

// ── W: the alert watch ──────────────────────────────────────────────────────

describe("W — plan alerts", () => {
  const EV = (kind: "viewed" | "accepted", pageId: string, at: string) => ({ kind, pageId, caseId: CASE.caseId, version: 1, at });
  const P2 = "88888888-8888-4888-8888-888888888888";

  it("the one-shot read records; then each new first view and acceptance is announced once, with fixed words", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let answer: TcPlanActivity = { enabled: true, events: [EV("viewed", PAGE_ID, "2026-12-08T15:00:00.000Z")] };
      const fetchActivity = vi.fn(async () => answer);
      renderHook(() => usePlanPageWatch(["roland"], fetchActivity));
      await waitFor(() => expect(fetchActivity).toHaveBeenCalled());
      await act(async () => {});
      expect(desktopMock).not.toHaveBeenCalled();
      expect(toastMock).not.toHaveBeenCalled();

      answer = {
        enabled: true,
        events: [EV("viewed", PAGE_ID, "2026-12-08T15:00:00.000Z"), EV("viewed", P2, "2026-12-08T16:00:00.000Z"), EV("accepted", PAGE_ID, "2026-12-08T16:05:00.000Z")],
      };
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      await waitFor(() => expect(desktopMock).toHaveBeenCalledTimes(2));
      const bodies = desktopMock.mock.calls.map((c) => c[0]);
      expect(bodies.map((b) => b.body)).toEqual([PLAN_ALERT_VIEWED_BODY, PLAN_ALERT_ACCEPTED_BODY]);
      expect(bodies.map((b) => b.title)).toEqual(["CareIN", "CareIN"]);
      expect(bodies.map((b) => b.key)).toEqual([`plan:${P2}:viewed`, `plan:${PAGE_ID}:accepted`]);
      for (const b of bodies) expect(`${b.title} ${b.body}`).not.toMatch(/Stedi|example\.test|[0-9a-f]{8}-/);
      expect(toastMock).toHaveBeenCalledTimes(2);

      // The same events again: nothing new.
      const calls = fetchActivity.mock.calls.length;
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      await waitFor(() => expect(fetchActivity.mock.calls.length).toBeGreaterThan(calls));
      await act(async () => {});
      expect(desktopMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("(F3) accept OFF: one read, then NO polling, no toast, no pop-up — as CB-P1", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const fetchActivity = vi.fn(async () => ({ enabled: false, events: [] }) as TcPlanActivity);
      renderHook(() => usePlanPageWatch(["roland", "valley"], fetchActivity));
      await waitFor(() => expect(fetchActivity).toHaveBeenCalledTimes(2));
      await act(async () => {
        vi.advanceTimersByTime(5 * 60_000);
      });
      await act(async () => {});
      expect(fetchActivity).toHaveBeenCalledTimes(2);
      expect(desktopMock).not.toHaveBeenCalled();
      expect(toastMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a failing feed or a switched-off office raises nothing", async () => {
    const fetchActivity = vi.fn(async (office: string) => {
      if (office === "valley") throw new Error("down");
      return { enabled: false, events: [EV("accepted", PAGE_ID, "2026-12-08T16:05:00.000Z")] };
    });
    renderHook(() => usePlanPageWatch(["roland", "valley"], fetchActivity as never));
    await waitFor(() => expect(fetchActivity).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(desktopMock).not.toHaveBeenCalled();
  });
});

// ── K: the consent card ─────────────────────────────────────────────────────

function consentState(over: Partial<TcPlanAcceptConsentState> = {}): TcPlanAcceptConsentState {
  return {
    text: PLAN_ACCEPT_DRAFT_CONSENT,
    version: 0,
    contentHash: planAcceptConsentHash(PLAN_ACCEPT_DRAFT_CONSENT),
    approved: false,
    approvedBy: null,
    approvedAt: null,
    updatedBy: null,
    updatedAt: null,
    isPlaceholder: true,
    acceptEnabled: false,
    canEdit: true,
    ...over,
  };
}

describe("K — the financial consent card", () => {
  it("starts from the marked draft, not approved; save then approve with the version and hash shown", async () => {
    const saved = consentState({ text: "Our own wording.", version: 1, contentHash: planAcceptConsentHash("Our own wording."), isPlaceholder: false });
    const api: PlanAcceptConsentApi = {
      get: vi.fn(async () => consentState()),
      save: vi.fn(async () => saved),
      approve: vi.fn(async () => ({ ...saved, approved: true, approvedBy: "office@carein.ai" })),
    };
    render(<PlanAcceptConsentCard office="roland" api={api} />);
    expect((await screen.findByTestId("plan-accept-consent-status")).textContent).toMatch(/Draft placeholder — not approved/);
    expect(screen.getByTestId("plan-accept-consent-status").textContent).toMatch(/switched off for this office/);
    expect((screen.getByTestId("plan-accept-consent-approve") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("plan-accept-consent-text"), { target: { value: "Our own wording." } });
    fireEvent.click(screen.getByTestId("plan-accept-consent-save"));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith("roland", { text: "Our own wording.", baseVersion: 0 }));
    await waitFor(() => expect((screen.getByTestId("plan-accept-consent-approve") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("plan-accept-consent-approve"));
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith("roland", { version: 1, contentHash: planAcceptConsentHash("Our own wording.") }));
    await waitFor(() => expect(screen.getByTestId("plan-accept-consent-status").textContent).toMatch(/Approved by office@carein.ai/));
  });

  it("someone who may not edit reads it with no buttons", async () => {
    const api: PlanAcceptConsentApi = { get: vi.fn(async () => consentState({ canEdit: false })), save: vi.fn(), approve: vi.fn() };
    render(<PlanAcceptConsentCard office="roland" api={api} />);
    await screen.findByTestId("plan-accept-consent-status");
    expect(screen.queryByTestId("plan-accept-consent-save")).toBeNull();
    expect((screen.getByTestId("plan-accept-consent-text") as HTMLTextAreaElement).readOnly).toBe(true);
  });
});
