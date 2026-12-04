/**
 * CO-8 — desktop alerts for the checkout team (the Notification API mocked).
 *
 *   gate      silent / desktop alerts off / permission not granted → no pop-up
 *             and the poll stays visible-only; banner / sound_banner + on +
 *             granted → exactly one pop-up per arrival.
 *   PHI       the pop-up's title, body, tag and data carry no patient name, no
 *             message words and no id (distinctive fixture strings).
 *   first     the first summary answer announces nothing; a later arrival and a
 *             later hygiene message each announce once; a quiet tick nothing.
 *   hidden    the poll continues in a hidden window only while alerts are on.
 *   markers   the watch publishes each card's marker (counts + time only).
 *   banner    "New message from hygiene for <patient>" with Open / Acknowledge.
 *   CO-8b     an arrival whose card carries an unacknowledged message in the
 *             SAME answer: one pop-up / one line, "…, with a message from
 *             hygiene"; acknowledged-only or none: today's words.
 *   title     "(n) CareIN" while anything is unacknowledged; restored at zero.
 *   401       one "signed out" pop-up, not repeated until a poll succeeds;
 *             a hidden window holds the sign-in redirect meanwhile.
 *   click     focuses the window and navigates to the arrival href.
 *   settings  each state renders; permission is asked only on On; the test
 *             alert fires.
 *
 * NO NETWORK. Synthetic names and words only.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

import type { TcCheckoutSummary } from "@shared/tc/checkout";

(globalThis as Record<string, unknown>).React = React;

// Distinctive strings: if any of them reaches a pop-up, the PHI assertions fail.
const NAME = "Zqxname, Testpatient";
const LATER_NAME = "Vwyname, Testpatient";
const WORDS = "ZQXWORDS synthetic heads-up";
const ID_1 = "5d2a7e10-0000-4000-8000-c08000000001";
const ID_2 = "5d2a7e10-0000-4000-8000-c08000000002";

const { state, chime } = vi.hoisted(() => ({
  chime: vi.fn(() => true),
  state: {
    summaries: new Map<string, unknown[]>(),
    level: "banner" as "silent" | "banner" | "sound_banner",
    calls: 0,
  },
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/notifications/chime", () => ({ playChime: chime, resetChimeForTests: vi.fn() }));
vi.mock("@/features/tc/notifications/notificationsApi", () => ({
  getNotificationPrefs: vi.fn(async (office: string) => ({
    success: true,
    office,
    canEditOffice: false,
    events: [{ event: "checkout_handoff", level: state.level, source: "user", mine: state.level, officeDefault: null }],
  })),
}));
vi.mock("@/features/tc/checkout/checkoutApi", () => ({
  getCheckoutSummary: vi.fn(async (office: string) => {
    state.calls += 1;
    const queue = state.summaries.get(office) ?? [];
    // The last scripted answer repeats: "nothing new" on every later tick.
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (next instanceof Error) throw next;
    return next;
  }),
}));

import { TcApiError } from "@/features/tc/api";
import {
  DESKTOP_ALERT_TITLE,
  DESKTOP_ARRIVAL_BODY,
  DESKTOP_ARRIVAL_WITH_MESSAGE_BODY,
  DESKTOP_MESSAGE_BODY,
  DESKTOP_SIGNED_OUT_BODY,
  useCheckoutWatch,
} from "@/features/tc/checkout/useCheckoutWatch";
import { CheckoutArrivalBanner } from "@/features/tc/checkout/CheckoutArrivalBanner";
import { getCheckoutMarkers, resetCheckoutMarkersForTests } from "@/features/tc/checkout/checkoutMarkers";
import {
  DESKTOP_ALERTS_STORAGE_KEY,
  deferSignInWhileHidden,
  resetDesktopAlertsForTests,
  setHiddenWatchActive,
  signInDeferred,
} from "@/features/tc/notifications/desktopAlerts";
import { useUnreadTitle, titleWithCount } from "@/features/tc/notifications/useUnreadTitle";
import { DesktopAlertsSetting, DESKTOP_TEST_ALERT_BODY } from "@/features/tc/settings/DesktopAlertsSetting";

// ── the mocked Notification API ─────────────────────────────────────────────

interface Shown {
  title: string;
  options: NotificationOptions & { renotify?: boolean };
  onclick: ((this: unknown, ev: Event) => unknown) | null;
  close: ReturnType<typeof vi.fn>;
}
const shown: Shown[] = [];
const requestPermission = vi.fn(async (): Promise<NotificationPermission> => FakeNotification.permission);

class FakeNotification {
  static permission: NotificationPermission = "granted";
  static requestPermission = requestPermission;
  onclick: ((this: unknown, ev: Event) => unknown) | null = null;
  close = vi.fn();
  constructor(title: string, options: NotificationOptions = {}) {
    const record: Shown = { title, options, onclick: null, close: this.close };
    shown.push(record);
    // Mirror later onclick assignment into the record.
    Object.defineProperty(this, "onclick", {
      get: () => record.onclick,
      set: (fn) => {
        record.onclick = fn;
      },
    });
  }
}

let visibility: DocumentVisibilityState = "visible";
function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
}

function alertsOn(on = true, permission: NotificationPermission = "granted") {
  FakeNotification.permission = permission;
  window.localStorage.setItem(DESKTOP_ALERTS_STORAGE_KEY, on ? "true" : "false");
}

// ── fixtures ────────────────────────────────────────────────────────────────

type Marker = { unacknowledged: number; total: number; newestAt: string; patientName: string };

function summary(
  office: "roland" | "valley",
  newest: { id: string; name: string; at: string } | null,
  hygieneMessages: Record<string, Marker> = {},
): TcCheckoutSummary {
  return {
    success: true,
    office,
    enabled: true,
    today: "2026-12-02",
    waiting: newest ? 1 : 0,
    newest: newest ? { handoffId: newest.id, patientName: newest.name, createdAt: newest.at } : null,
    hygieneMessages,
  };
}
const FIRST = { id: ID_1, name: NAME, at: "2026-12-02T15:00:00.000Z" };
const LATER = { id: ID_2, name: LATER_NAME, at: "2026-12-02T16:00:00.000Z" };

function Shell({ offices }: { offices: ("roland" | "valley")[] }) {
  const w = useCheckoutWatch(offices);
  useUnreadTitle(w.unread);
  return (
    <CheckoutArrivalBanner
      arrivals={w.arrivals}
      onAcknowledge={w.acknowledge}
      messages={w.messages}
      onAcknowledgeMessage={w.acknowledgeMessage}
    />
  );
}

let memory: ReturnType<typeof memoryLocation>;
function renderShell(offices: ("roland" | "valley")[] = ["roland"]) {
  memory = memoryLocation({ path: "/calls", record: true });
  return render(
    <WouterRouter hook={memory.hook}>
      <Shell offices={offices} />
    </WouterRouter>,
  );
}

async function tick() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
}

/** Wait for the first answer (the backlog) to land. */
async function settleFirst() {
  await waitFor(() => expect(state.calls).toBeGreaterThan(0));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10);
  });
}

beforeEach(() => {
  state.summaries = new Map();
  state.level = "banner";
  state.calls = 0;
  chime.mockClear();
  shown.length = 0;
  requestPermission.mockClear();
  FakeNotification.permission = "granted";
  window.localStorage.clear();
  (window as unknown as { Notification: unknown }).Notification = FakeNotification;
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  document.title = "CareIN";
  resetDesktopAlertsForTests();
  resetCheckoutMarkersForTests();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  delete (window as unknown as { Notification?: unknown }).Notification;
});

// ── the gate ────────────────────────────────────────────────────────────────

describe("when a pop-up is raised", () => {
  for (const [label, setup] of [
    ["the preference is silent", () => { alertsOn(); state.level = "silent"; }],
    ["desktop alerts are off here", () => { alertsOn(false); }],
    ["the permission was never granted", () => { alertsOn(true, "default"); }],
    ["the browser blocked it", () => { alertsOn(true, "denied"); }],
  ] as const) {
    it(`never when ${label} — and the poll stays visible-only`, async () => {
      setup();
      state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
      renderShell();
      await settleFirst();
      await tick();
      expect(shown).toHaveLength(0);
      // Hidden: no more asks at all.
      setVisibility("hidden");
      const before = state.calls;
      await tick();
      await tick();
      expect(state.calls).toBe(before);
    });
  }

  for (const level of ["banner", "sound_banner"] as const) {
    it(`${level} + on + granted → exactly one pop-up per arrival`, async () => {
      alertsOn();
      state.level = level;
      state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
      renderShell();
      await settleFirst();
      expect(shown).toHaveLength(0); // first answer: backlog only
      await tick();
      await waitFor(() => expect(shown).toHaveLength(1));
      await tick();
      await tick();
      expect(shown).toHaveLength(1); // quiet ticks: nothing new
      expect(shown[0].title).toBe(DESKTOP_ALERT_TITLE);
      expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_BODY);
      expect(shown[0].options.requireInteraction).toBe(true);
      expect(chime).toHaveBeenCalledTimes(level === "sound_banner" ? 1 : 0);
      // The in-app banner is unchanged.
      expect(screen.getByTestId("checkout-arrival-name").textContent).toBe(LATER_NAME);
    });
  }

  it("names the office only when more than one is in scope", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
    state.summaries.set("valley", [summary("valley", null)]);
    renderShell(["roland", "valley"]);
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(`${DESKTOP_ARRIVAL_BODY} — Roland`);
  });
});

// ── PHI ─────────────────────────────────────────────────────────────────────

describe("what a pop-up carries", () => {
  it("no patient name, no message words, no id — in title, body, tag or data", async () => {
    alertsOn();
    const msg = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T16:30:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_1]: msg })]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(2));
    for (const n of shown) {
      const carried = JSON.stringify([n.title, n.options.body, n.options.tag, n.options.data ?? null]);
      for (const forbidden of [NAME, LATER_NAME, "Zqxname", "Vwyname", WORDS, "ZQXWORDS", ID_1, ID_2, "c08000000001", "c08000000002"]) {
        expect(carried).not.toContain(forbidden);
      }
      expect(n.options.data).toBeUndefined();
      expect(n.options.tag).toMatch(/^carein-[0-9a-f]{8}$/);
    }
    expect(shown.map((n) => n.options.body).sort()).toEqual([DESKTOP_ARRIVAL_BODY, DESKTOP_MESSAGE_BODY].sort());
    // Nothing identifying in storage either: the one key, holding true/false.
    expect(Object.keys(window.localStorage)).toEqual([DESKTOP_ALERTS_STORAGE_KEY]);
    expect(window.localStorage.getItem(DESKTOP_ALERTS_STORAGE_KEY)).toBe("true");
  });
});

// ── first answer, later events ──────────────────────────────────────────────

describe("announcing", () => {
  it("the first answer records a backlog (arrival AND message) without announcing", async () => {
    alertsOn();
    const msg = { unacknowledged: 2, total: 2, newestAt: "2026-12-02T14:00:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST, { [ID_1]: msg })]);
    renderShell();
    await settleFirst();
    await tick();
    expect(shown).toHaveLength(0);
    expect(screen.queryByTestId("checkout-arrival-banner")).toBeNull();
    // ...but the marker is published (counts + time; no name kept in the store).
    expect(getCheckoutMarkers()[ID_1]).toEqual({ office: "roland", unacknowledged: 2, total: 2, newestAt: msg.newestAt });
    expect(JSON.stringify(getCheckoutMarkers())).not.toContain("Zqxname");
  });

  it("a later hygiene message announces once: pop-up + banner line; a quiet tick nothing", async () => {
    alertsOn();
    const old = { unacknowledged: 0, total: 1, newestAt: "2026-12-02T14:00:00.000Z", patientName: NAME };
    const fresh = { unacknowledged: 1, total: 2, newestAt: "2026-12-02T16:30:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST, { [ID_1]: old }), summary("roland", FIRST, { [ID_1]: fresh })]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_MESSAGE_BODY);
    expect(screen.getByTestId("checkout-message-alert").textContent).toContain(`New message from hygiene for ${NAME}`);
    await tick();
    await tick();
    expect(shown).toHaveLength(1);
    expect(screen.getAllByTestId("checkout-message-alert")).toHaveLength(1);
    // Acknowledge (local) removes the line, and the same message never returns.
    fireEvent.click(screen.getByTestId("checkout-message-alert-ack"));
    expect(screen.queryByTestId("checkout-arrival-banner")).toBeNull();
    await tick();
    expect(screen.queryByTestId("checkout-arrival-banner")).toBeNull();
  });

  it("a message sent before the card existed rides on the card's arrival: one pop-up, one line", async () => {
    alertsOn();
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_2]: early })]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_WITH_MESSAGE_BODY);
    expect(screen.getAllByTestId("checkout-arrival")).toHaveLength(1);
    expect(screen.getByTestId("checkout-arrival").textContent).toContain(
      `${LATER_NAME} is headed to checkout, with a message from hygiene`,
    );
    expect(screen.queryByTestId("checkout-message-alert")).toBeNull();
    await tick();
    expect(shown).toHaveLength(1);
    expect(screen.queryByTestId("checkout-message-alert")).toBeNull();
  });

  // ── CO-8b ──

  it("CO-8b: an arrival with only acknowledged messages uses today's words", async () => {
    alertsOn();
    const seenAlready = { unacknowledged: 0, total: 2, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_2]: seenAlready })]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_BODY);
    expect(screen.getByTestId("checkout-arrival").querySelector("p")?.textContent).toBe(`${LATER_NAME} is headed to checkout`);
    expect(screen.queryByTestId("checkout-arrival-with-message")).toBeNull();
    expect(screen.queryByTestId("checkout-message-alert")).toBeNull();
  });

  it("CO-8b: an arrival with no message uses today's words", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_BODY);
    expect(screen.getByTestId("checkout-arrival").querySelector("p")?.textContent).toBe(`${LATER_NAME} is headed to checkout`);
  });

  it("CO-8b: a NEWER message on a later tick than the with-message arrival still raises 'New message from hygiene'", async () => {
    alertsOn();
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    const next = { unacknowledged: 2, total: 2, newestAt: "2026-12-02T16:10:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [
      summary("roland", FIRST),
      summary("roland", LATER, { [ID_2]: early }),
      summary("roland", LATER, { [ID_2]: next }),
    ]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_WITH_MESSAGE_BODY);
    await tick();
    await waitFor(() => expect(shown).toHaveLength(2));
    expect(shown[1].options.body).toBe(DESKTOP_MESSAGE_BODY);
    expect(screen.getByTestId("checkout-message-alert").textContent).toContain(`New message from hygiene for ${LATER_NAME}`);
    await tick();
    expect(shown).toHaveLength(2);
  });

  it("CO-8b: two offices in scope — the office suffix follows the new body", async () => {
    alertsOn();
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_2]: early })]);
    state.summaries.set("valley", [summary("valley", null)]);
    renderShell(["roland", "valley"]);
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(`${DESKTOP_ARRIVAL_WITH_MESSAGE_BODY} — Roland`);
  });

  it("CO-8b: two offices arriving on one tick — only the one with a message says so", async () => {
    alertsOn();
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [summary("roland", null), summary("roland", LATER, { [ID_2]: early })]);
    state.summaries.set("valley", [summary("valley", null), summary("valley", FIRST)]);
    renderShell(["roland", "valley"]);
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(2));
    expect(shown.map((n) => n.options.body).sort()).toEqual(
      [`${DESKTOP_ARRIVAL_WITH_MESSAGE_BODY} — Roland`, `${DESKTOP_ARRIVAL_BODY} — Valley`].sort(),
    );
    const words = screen.getAllByTestId("checkout-arrival").map((l) => l.querySelector("p")?.textContent);
    expect(words.sort()).toEqual(
      [`${LATER_NAME} is headed to checkout, with a message from hygiene`, `${NAME} is headed to checkout`].sort(),
    );
    expect(screen.queryByTestId("checkout-message-alert")).toBeNull();
  });

  it("CO-8b: the first answer with a with-message card announces nothing", async () => {
    alertsOn();
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T14:50:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST, { [ID_1]: early })]);
    renderShell();
    await settleFirst();
    await tick();
    await tick();
    expect(shown).toHaveLength(0);
    expect(screen.queryByTestId("checkout-arrival-banner")).toBeNull();
  });

  it("CO-8b: silent — a with-message arrival shows no banner and no pop-up", async () => {
    alertsOn();
    state.level = "silent";
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_2]: early })]);
    renderShell();
    await settleFirst();
    await tick();
    await tick();
    expect(shown).toHaveLength(0);
    expect(screen.queryByTestId("checkout-arrival-banner")).toBeNull();
    expect(chime).not.toHaveBeenCalled();
  });

  it("CO-8b: sound_banner chimes once for a with-message arrival", async () => {
    alertsOn();
    state.level = "sound_banner";
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_2]: early })]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    await tick();
    expect(chime).toHaveBeenCalledTimes(1);
  });

  it("CO-8b: the with-message pop-up carries no name, no message words, no id", async () => {
    alertsOn();
    const early = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T15:50:00.000Z", patientName: LATER_NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_2]: early })]);
    state.summaries.set("valley", [summary("valley", null)]);
    renderShell(["roland", "valley"]);
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    const n = shown[0];
    expect(n.options.body).toBe(`${DESKTOP_ARRIVAL_WITH_MESSAGE_BODY} — Roland`);
    const carried = JSON.stringify([n.title, n.options.body, n.options.tag, n.options.data ?? null]);
    for (const forbidden of [NAME, LATER_NAME, "Zqxname", "Vwyname", WORDS, "ZQXWORDS", ID_1, ID_2, "c08000000001", "c08000000002"]) {
      expect(carried).not.toContain(forbidden);
    }
    expect(n.options.data).toBeUndefined();
    expect(n.options.tag).toMatch(/^carein-[0-9a-f]{8}$/);
  });

  it("a message line goes away once that card has nothing unacknowledged (Got it on the page)", async () => {
    alertsOn(false);
    const fresh = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T16:30:00.000Z", patientName: NAME };
    const seen = { ...fresh, unacknowledged: 0 };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", FIRST, { [ID_1]: fresh }), summary("roland", FIRST, { [ID_1]: seen })]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(screen.getAllByTestId("checkout-message-alert")).toHaveLength(1));
    expect(document.title).toBe("(1) CareIN");
    await tick();
    await waitFor(() => expect(screen.queryByTestId("checkout-message-alert")).toBeNull());
    expect(document.title).toBe("CareIN");
  });

  it("an office that fails one tick keeps its last markers (no vanish-and-return)", async () => {
    alertsOn(false);
    const v = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T14:00:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST)]);
    state.summaries.set("valley", [summary("valley", null, { [ID_2]: v }), new Error("network"), summary("valley", null, { [ID_2]: v })]);
    renderShell(["roland", "valley"]);
    await settleFirst();
    await waitFor(() => expect(getCheckoutMarkers()[ID_2]?.office).toBe("valley"));
    const before = getCheckoutMarkers();
    await tick(); // valley fails, roland answers
    expect(getCheckoutMarkers()).toBe(before);
    expect(getCheckoutMarkers()[ID_2]?.total).toBe(1);
  });

  it("a newer message that someone already acknowledged elsewhere is not announced", async () => {
    alertsOn();
    const fresh = { unacknowledged: 0, total: 1, newestAt: "2026-12-02T16:30:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", FIRST, { [ID_1]: fresh })]);
    renderShell();
    await settleFirst();
    await tick();
    expect(shown).toHaveLength(0);
    expect(getCheckoutMarkers()[ID_1]?.total).toBe(1);
  });

  it("silent: the message is recorded, no line and no pop-up", async () => {
    alertsOn();
    state.level = "silent";
    const fresh = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T16:30:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", FIRST, { [ID_1]: fresh })]);
    renderShell();
    await settleFirst();
    await tick();
    expect(shown).toHaveLength(0);
    expect(screen.queryByTestId("checkout-message-alert")).toBeNull();
  });

  it("a second tab of this browser does not pop the same event again", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
    renderShell();
    renderShell(); // a second "tab" (same module memory = same browser)
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    await tick();
    expect(shown).toHaveLength(1);
  });
});

// ── hidden window ───────────────────────────────────────────────────────────

describe("a hidden or minimised window", () => {
  it("keeps polling at 60 s while desktop alerts are on, and pops the arrival", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", FIRST), summary("roland", LATER)]);
    renderShell();
    await settleFirst();
    setVisibility("hidden");
    const before = state.calls;
    await tick();
    expect(state.calls).toBe(before + 1);
    await tick();
    expect(state.calls).toBe(before + 2);
    await waitFor(() => expect(shown).toHaveLength(1));
  });

  it("turning alerts off mid-way returns the poll to visible-only", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST)]);
    renderShell();
    await settleFirst();
    act(() => {
      alertsOn(false);
      window.dispatchEvent(new Event("carein:desktop-alerts-changed"));
    });
    setVisibility("hidden");
    const before = state.calls;
    await tick();
    await tick();
    expect(state.calls).toBe(before);
  });
});

// ── click ───────────────────────────────────────────────────────────────────

describe("clicking a pop-up", () => {
  it("focuses the window and opens the arrival href", async () => {
    alertsOn();
    const focus = vi.spyOn(window, "focus").mockImplementation(() => undefined);
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    act(() => {
      shown[0].onclick?.call(null, new Event("click"));
    });
    expect(focus).toHaveBeenCalled();
    expect(shown[0].close).toHaveBeenCalled();
    expect(memory.history?.at(-1)).toBe(`/tc/checkout?office=roland&handoff=${ID_2}`);
    focus.mockRestore();
  });
});

// ── the tab title ───────────────────────────────────────────────────────────

describe("the tab title", () => {
  it("counts what is unacknowledged and returns to the original title", async () => {
    alertsOn(false);
    const fresh = { unacknowledged: 1, total: 1, newestAt: "2026-12-02T16:30:00.000Z", patientName: NAME };
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER, { [ID_1]: fresh })]);
    renderShell();
    await settleFirst();
    expect(document.title).toBe("CareIN");
    await tick();
    await waitFor(() => expect(document.title).toBe("(2) CareIN"));
    expect(document.title).not.toContain("Zqxname");
    fireEvent.click(screen.getByTestId("checkout-arrival-ack"));
    expect(document.title).toBe("(1) CareIN");
    fireEvent.click(screen.getByTestId("checkout-message-alert-ack"));
    expect(document.title).toBe("CareIN");
  });

  it("uses the app badge where it exists", () => {
    const setAppBadge = vi.fn(async () => undefined);
    const clearAppBadge = vi.fn(async () => undefined);
    Object.assign(navigator, { setAppBadge, clearAppBadge });
    const { rerender } = renderHook(({ n }) => useUnreadTitle(n), { initialProps: { n: 3 } });
    expect(setAppBadge).toHaveBeenCalledWith(3);
    rerender({ n: 0 });
    expect(clearAppBadge).toHaveBeenCalled();
    delete (navigator as unknown as Record<string, unknown>).setAppBadge;
    delete (navigator as unknown as Record<string, unknown>).clearAppBadge;
  });

  it("never stacks a second prefix", () => {
    expect(titleWithCount("(4) CareIN", 2)).toBe("(2) CareIN");
    expect(titleWithCount("(4) CareIN", 0)).toBe("CareIN");
  });
});

// ── session expiry ──────────────────────────────────────────────────────────

describe("a 401 while desktop alerts are on", () => {
  const expired = () => new TcApiError("Unauthorized", 401, null, null, []);

  it("raises ONE signed-out pop-up, not repeated until a poll succeeds", async () => {
    alertsOn();
    state.summaries.set("roland", [
      summary("roland", FIRST),
      expired(),
      expired(),
      expired(),
      summary("roland", FIRST),
      expired(),
    ]);
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_SIGNED_OUT_BODY);
    await tick();
    await tick();
    expect(shown).toHaveLength(1); // still out: not repeated
    await tick(); // a success re-arms it
    expect(shown).toHaveLength(1);
    await tick(); // a later outage pops once more
    await waitFor(() => expect(shown).toHaveLength(2));
    expect(shown[1].options.body).toBe(DESKTOP_SIGNED_OUT_BODY);
    // Clicking it focuses the window.
    const focus = vi.spyOn(window, "focus").mockImplementation(() => undefined);
    act(() => {
      shown[1].onclick?.call(null, new Event("click"));
    });
    expect(focus).toHaveBeenCalled();
    focus.mockRestore();
  });

  it("two tabs of one browser: one signed-out pop-up per outage, and again after a recovery", async () => {
    alertsOn();
    const script = () => [summary("roland", FIRST), expired(), expired(), summary("roland", FIRST), expired()];
    state.summaries.set("roland", script());
    renderShell();
    renderShell();
    await settleFirst();
    await tick();
    await waitFor(() => expect(shown.filter((n) => n.options.body === DESKTOP_SIGNED_OUT_BODY)).toHaveLength(1));
    await tick();
    await tick();
    await tick();
    await waitFor(() => expect(shown.filter((n) => n.options.body === DESKTOP_SIGNED_OUT_BODY)).toHaveLength(2));
    await tick();
    expect(shown.filter((n) => n.options.body === DESKTOP_SIGNED_OUT_BODY)).toHaveLength(2);
  });

  it("the hidden-poll flag the 401 hold depends on follows the watch", async () => {
    alertsOn();
    const signIn = vi.fn();
    state.summaries.set("roland", [summary("roland", FIRST)]);
    const { unmount } = renderShell();
    await settleFirst();
    setVisibility("hidden");
    expect(deferSignInWhileHidden(signIn, vi.fn())).toBe(true);
    resetDesktopAlertsForTests();
    unmount();
    expect(deferSignInWhileHidden(signIn, vi.fn())).toBe(false);
  });

  it("with alerts off, no pop-up", async () => {
    alertsOn(false);
    state.summaries.set("roland", [summary("roland", FIRST), expired()]);
    renderShell();
    await settleFirst();
    await tick();
    await tick();
    expect(shown).toHaveLength(0);
  });

  it("a hidden window holds the sign-in redirect until it is visible again; a recovery drops it", () => {
    alertsOn();
    const signIn = vi.fn();
    const relatch = vi.fn();
    // Visible: never deferred (redirect now, as always).
    setHiddenWatchActive(true);
    expect(deferSignInWhileHidden(signIn, relatch)).toBe(false);
    setVisibility("hidden");
    // Hidden, but the watch is NOT polling hidden (e.g. every office silent): no pop-up would come, so no hold.
    setHiddenWatchActive(false);
    expect(deferSignInWhileHidden(signIn, relatch)).toBe(false);
    setHiddenWatchActive(true);
    expect(deferSignInWhileHidden(signIn, relatch)).toBe(true);
    expect(signInDeferred()).toBe(true);
    setVisibility("visible");
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signInDeferred()).toBe(false);
    // Alerts off: never deferred, even hidden.
    setVisibility("hidden");
    alertsOn(false);
    expect(deferSignInWhileHidden(signIn, relatch)).toBe(false);
  });

  it("a poll that succeeds again cancels a held redirect and re-arms the 401 latch", async () => {
    alertsOn();
    const signIn = vi.fn();
    const relatch = vi.fn();
    state.summaries.set("roland", [summary("roland", FIRST)]);
    setVisibility("hidden");
    setHiddenWatchActive(true);
    expect(deferSignInWhileHidden(signIn, relatch)).toBe(true);
    renderShell();
    await settleFirst();
    expect(signInDeferred()).toBe(false);
    expect(relatch).toHaveBeenCalledTimes(1);
    setVisibility("visible");
    expect(signIn).not.toHaveBeenCalled();
  });
});

// ── settings ────────────────────────────────────────────────────────────────

describe('Settings: "Desktop alerts on this computer"', () => {
  const stateWords = () => screen.getByTestId("tc-desktop-alerts-state").textContent;

  it("Off (never asked): permission is NOT requested on render; On asks, then reads On; the test alert fires", async () => {
    FakeNotification.permission = "default";
    requestPermission.mockImplementationOnce(async () => {
      FakeNotification.permission = "granted";
      return "granted";
    });
    render(<DesktopAlertsSetting />);
    expect(stateWords()).toBe("Now: Off");
    expect(requestPermission).not.toHaveBeenCalled();
    expect(screen.getByTestId("tc-desktop-alerts").textContent).toContain("CareIN must be open on this computer. It can be minimised.");
    expect(screen.getByTestId("tc-desktop-alerts").textContent).toContain("Alerts never show a patient's name.");
    await act(async () => {
      fireEvent.click(screen.getByTestId("tc-desktop-alerts-on"));
    });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(stateWords()).toBe("Now: On"));
    expect(window.localStorage.getItem(DESKTOP_ALERTS_STORAGE_KEY)).toBe("true");
    fireEvent.click(screen.getByTestId("tc-desktop-alerts-test"));
    expect(shown).toHaveLength(1);
    expect(shown[0].options.body).toBe(DESKTOP_TEST_ALERT_BODY);
    // Off: the switch reads false; no permission request.
    fireEvent.click(screen.getByTestId("tc-desktop-alerts-off"));
    await waitFor(() => expect(stateWords()).toBe("Now: Off"));
    expect(window.localStorage.getItem(DESKTOP_ALERTS_STORAGE_KEY)).toBe("false");
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("a refused request stays Off", async () => {
    FakeNotification.permission = "default";
    requestPermission.mockImplementationOnce(async () => "default");
    render(<DesktopAlertsSetting />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("tc-desktop-alerts-on"));
    });
    expect(stateWords()).toBe("Now: Off");
    expect(window.localStorage.getItem(DESKTOP_ALERTS_STORAGE_KEY)).toBe("false");
  });

  it("On (granted + switch on)", () => {
    alertsOn();
    render(<DesktopAlertsSetting />);
    expect(stateWords()).toBe("Now: On");
    expect(screen.getByTestId("tc-desktop-alerts-test")).toBeTruthy();
  });

  it("Blocked by the browser, with how to allow it", () => {
    alertsOn(true, "denied");
    render(<DesktopAlertsSetting />);
    expect(stateWords()).toBe("Now: Blocked by the browser");
    expect(screen.getByTestId("tc-desktop-alerts-blocked-help").textContent).toContain("set Notifications to Allow");
    expect((screen.getByTestId("tc-desktop-alerts-on") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId("tc-desktop-alerts-test")).toBeNull();
  });

  it("Not supported in this browser", () => {
    delete (window as unknown as { Notification?: unknown }).Notification;
    render(<DesktopAlertsSetting />);
    expect(stateWords()).toBe("Now: Not supported in this browser");
    expect(screen.queryByTestId("tc-desktop-alerts-on")).toBeNull();
  });
});
