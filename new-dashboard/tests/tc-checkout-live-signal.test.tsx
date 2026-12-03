/**
 * CO-9 — the live "Checkout changed" signal in the checkout watch.
 *
 *   instant   a signal runs ONE summary check at once, and a new arrival it
 *             finds is announced by the poll's own rules (banner + pop-up)
 *   burst     five signals at once → one check now, at most one trailing check
 *             at the 2 s mark, never five
 *   one       one stream per tab for every office in scope (office=roland,valley)
 *   fallback  with the stream failing, the 60 s poll still announces; retries
 *             back off (never spin)
 *   hidden    hidden + desktop alerts off → the stream closes (and reopens on
 *             visible); hidden + alerts on + banner → it stays open
 *   401       a 401 on the stream raises nothing and redirects nothing: the
 *             poll's single signed-out pop-up is the only one
 *   lifecycle closed on unmount; reopened for a new scope; no storage written
 *
 * NO NETWORK: fetch is a fake. Synthetic names only.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

import type { TcCheckoutSummary } from "@shared/tc/checkout";

(globalThis as Record<string, unknown>).React = React;

const NAME = "Zqxname, Testpatient";
const LATER_NAME = "Vwyname, Testpatient";
const ID_1 = "5d2a7e10-0000-4000-8000-c09000000001";
const ID_2 = "5d2a7e10-0000-4000-8000-c09000000002";

const { state, unauthorized } = vi.hoisted(() => ({
  unauthorized: vi.fn(),
  state: {
    summaries: new Map<string, unknown[]>(),
    level: "banner" as "silent" | "banner" | "sound_banner",
    calls: 0,
  },
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/features/tc/notifications/chime", () => ({ playChime: vi.fn(() => true), resetChimeForTests: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  handleUnauthorized: unauthorized,
}));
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
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (next instanceof Error) throw next;
    return next;
  }),
}));

import { TcApiError } from "@/features/tc/api";
import { useCheckoutWatch, DESKTOP_ARRIVAL_BODY, DESKTOP_SIGNED_OUT_BODY } from "@/features/tc/checkout/useCheckoutWatch";
import { RETRY_BASE_MS, RETRY_MAX_MS, SIGNAL_MIN_GAP_MS, retryDelay } from "@/features/tc/checkout/checkoutLiveSignal";
import { resetCheckoutMarkersForTests } from "@/features/tc/checkout/checkoutMarkers";
import { DESKTOP_ALERTS_STORAGE_KEY, resetDesktopAlertsForTests } from "@/features/tc/notifications/desktopAlerts";

// ── the fake stream ─────────────────────────────────────────────────────────

class FakeStream {
  private chunks: Uint8Array[] = [];
  private waiting: ((r: { done: boolean; value?: Uint8Array }) => void) | null = null;
  private ended = false;
  push(text: string) {
    const value = new TextEncoder().encode(text);
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w({ done: false, value });
    } else this.chunks.push(value);
  }
  end() {
    this.ended = true;
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w({ done: true });
    }
  }
  body() {
    return {
      getReader: () => ({
        read: () =>
          new Promise<{ done: boolean; value?: Uint8Array }>((resolve) => {
            const next = this.chunks.shift();
            if (next) resolve({ done: false, value: next });
            else if (this.ended) resolve({ done: true });
            else this.waiting = resolve;
          }),
      }),
      cancel: async () => undefined,
    };
  }
}

interface StreamCall {
  url: string;
  init: RequestInit;
  stream: FakeStream;
}
let streams: StreamCall[] = [];
/** How the next event-stream request answers: a status, or "throw" for a network failure. */
let answer: number | "throw" = 200;

function installFetch() {
  streams = [];
  answer = 200;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if (!String(url).includes("/tc/checkout/events")) throw new Error(`unexpected request: ${url}`);
      if (answer === "throw") throw new TypeError("network down");
      const stream = new FakeStream();
      streams.push({ url: String(url), init, stream });
      return { status: answer, ok: answer === 200, body: stream.body() } as unknown as Response;
    }),
  );
}
const live = () => streams.filter((s) => !(s.init.signal as AbortSignal).aborted);

// ── fixtures ────────────────────────────────────────────────────────────────

function summary(office: "roland" | "valley", newest: { id: string; name: string; at: string } | null): TcCheckoutSummary {
  return {
    success: true,
    office,
    enabled: true,
    today: "2026-12-03",
    waiting: newest ? 1 : 0,
    newest: newest ? { handoffId: newest.id, patientName: newest.name, createdAt: newest.at } : null,
    hygieneMessages: {},
  };
}
const FIRST = { id: ID_1, name: NAME, at: "2026-12-03T15:00:00.000Z" };
const LATER = { id: ID_2, name: LATER_NAME, at: "2026-12-03T16:00:00.000Z" };

interface Shown {
  title: string;
  options: NotificationOptions;
}
const shown: Shown[] = [];
class FakeNotification {
  static permission: NotificationPermission = "granted";
  static requestPermission = vi.fn(async () => FakeNotification.permission);
  onclick: unknown = null;
  close = vi.fn();
  constructor(title: string, options: NotificationOptions = {}) {
    shown.push({ title, options });
  }
}

let visibility: DocumentVisibilityState = "visible";
function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
}
function alertsOn(on = true) {
  window.localStorage.setItem(DESKTOP_ALERTS_STORAGE_KEY, on ? "true" : "false");
}

let lastWatch: ReturnType<typeof useCheckoutWatch> | null = null;
function Shell({ offices }: { offices: ("roland" | "valley")[] }) {
  lastWatch = useCheckoutWatch(offices);
  return null;
}
function renderShell(offices: ("roland" | "valley")[] = ["roland"]) {
  const memory = memoryLocation({ path: "/calls", record: true });
  const view = render(
    <WouterRouter hook={memory.hook}>
      <Shell offices={offices} />
    </WouterRouter>,
  );
  return {
    ...view,
    memory,
    rerenderWith: (next: ("roland" | "valley")[]) =>
      view.rerender(
        <WouterRouter hook={memory.hook}>
          <Shell offices={next} />
        </WouterRouter>,
      ),
  };
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
/** The first answer lands and the stream opens. */
async function settleOpen() {
  await waitFor(() => expect(state.calls).toBeGreaterThan(0));
  await advance(10);
  await waitFor(() => expect(live().length).toBe(1));
}
async function signal(stream: FakeStream, text = "event: checkout\ndata: roland\n\n") {
  await act(async () => {
    stream.push(text);
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  state.summaries = new Map();
  state.level = "banner";
  state.calls = 0;
  unauthorized.mockClear();
  shown.length = 0;
  FakeNotification.permission = "granted";
  window.localStorage.clear();
  window.sessionStorage.clear();
  (window as unknown as { Notification: unknown }).Notification = FakeNotification;
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  resetDesktopAlertsForTests();
  resetCheckoutMarkersForTests();
  installFetch();
  lastWatch = null;
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (window as unknown as { Notification?: unknown }).Notification;
});

// ── tests ───────────────────────────────────────────────────────────────────

describe("a signal", () => {
  it("runs ONE check at once, and the poll's own rules announce what it finds", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
    renderShell();
    await settleOpen();
    expect(state.calls).toBe(1);
    expect(shown).toHaveLength(0); // the first answer only records the backlog

    await signal(live()[0].stream);
    await waitFor(() => expect(state.calls).toBe(2));
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_BODY);
    expect(lastWatch?.arrivals.map((a) => a.patientName)).toEqual([LATER_NAME]);
    // A CRLF-rewritten event still counts (after the 2 s gap).
    await advance(SIGNAL_MIN_GAP_MS + 10);
    await signal(live()[0].stream, "event: checkout\r\ndata: roland\r\n\r\n");
    await waitFor(() => expect(state.calls).toBe(3));
    // Comments (open, heartbeat) are not signals.
    await signal(live()[0].stream, ": hb\n\n");
    await advance(SIGNAL_MIN_GAP_MS + 10);
    expect(state.calls).toBe(3);
  });

  it("a burst is one check now and at most one more at the 2 s mark — never five", async () => {
    state.summaries.set("roland", [summary("roland", FIRST)]);
    renderShell();
    await settleOpen();
    const s = live()[0].stream;
    await signal(s, "event: checkout\ndata: roland\n\n".repeat(5));
    expect(state.calls).toBe(2);
    await advance(SIGNAL_MIN_GAP_MS - 50);
    await signal(s);
    await signal(s);
    expect(state.calls).toBe(2);
    await advance(100);
    expect(state.calls).toBe(3);
    await advance(10_000);
    expect(state.calls).toBe(3);
  });

  it("one stream per tab serves every office in scope, and carries the same auth as the poll", async () => {
    state.summaries.set("roland", [summary("roland", FIRST)]);
    state.summaries.set("valley", [summary("valley", null)]);
    renderShell(["valley", "roland"]);
    await settleOpen();
    expect(streams).toHaveLength(1);
    const url = new URL(streams[0].url);
    expect(url.pathname).toMatch(/\/tc\/checkout\/events$/);
    expect(url.searchParams.get("office")).toBe("roland,valley");
    expect(streams[0].init.credentials).toBe("include");
    // A signal checks both offices (the ordinary tick).
    await signal(streams[0].stream, "event: checkout\ndata: valley\n\n");
    expect(state.calls).toBe(4);
  });
});

describe("the fallback", () => {
  it("with the stream failing, the 60 s poll still announces; retries back off and never spin", async () => {
    alertsOn();
    answer = "throw";
    state.summaries.set("roland", [summary("roland", FIRST), summary("roland", LATER)]);
    renderShell();
    await waitFor(() => expect(state.calls).toBe(1));
    await advance(60_000);
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_BODY);
    const attempts = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    // 0, 2, 6, 14, 30 s … then at most once a minute.
    expect(attempts).toBeGreaterThanOrEqual(4);
    expect(attempts).toBeLessThanOrEqual(6);
    await advance(10 * 60_000);
    const later = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    expect(later - attempts).toBeLessThanOrEqual(11);
    expect(retryDelay(1)).toBe(RETRY_BASE_MS);
    expect(retryDelay(50)).toBe(RETRY_MAX_MS);
  });

  it("a stream the server ends at once counts as a failure (backs off); a healthy one reconnects promptly", async () => {
    state.summaries.set("roland", [summary("roland", FIRST)]);
    renderShell();
    await settleOpen();
    // Healthy for 10 minutes, then the server's lifetime close.
    await advance(600_000);
    await act(async () => {
      live()[0].stream.end();
      await vi.advanceTimersByTimeAsync(0);
    });
    const before = state.calls;
    await advance(1_100);
    expect(streams).toHaveLength(2);
    // The reconnect starts with one catch-up check for anything missed meanwhile.
    expect(state.calls).toBe(before + 1);
    // This one ends immediately: a failure, so the next try waits RETRY_BASE_MS.
    await act(async () => {
      streams[1].stream.end();
      await vi.advanceTimersByTimeAsync(0);
    });
    await advance(RETRY_BASE_MS - 100);
    expect(streams).toHaveLength(2);
    await advance(200);
    expect(streams).toHaveLength(3);
  });
});

describe("a hidden window", () => {
  it("desktop alerts off: the stream closes while hidden and reopens when visible", async () => {
    alertsOn(false);
    state.summaries.set("roland", [summary("roland", FIRST)]);
    renderShell();
    await settleOpen();
    act(() => setVisibility("hidden"));
    await advance(10);
    expect(live()).toHaveLength(0);
    expect((streams[0].init.signal as AbortSignal).aborted).toBe(true);
    await advance(120_000);
    expect(streams).toHaveLength(1);
    act(() => setVisibility("visible"));
    await waitFor(() => expect(live()).toHaveLength(1));
    expect(streams).toHaveLength(2);
  });

  it("desktop alerts on and a non-silent preference: the stream stays open while hidden", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST)]);
    renderShell();
    await settleOpen();
    act(() => setVisibility("hidden"));
    await advance(120_000);
    expect(streams).toHaveLength(1);
    expect(live()).toHaveLength(1);
    await signal(live()[0].stream);
    expect(state.calls).toBeGreaterThan(1);
  });

  it("desktop alerts on but silent: hidden closes it, exactly like the poll", async () => {
    alertsOn();
    state.level = "silent";
    state.summaries.set("roland", [summary("roland", FIRST)]);
    renderShell();
    await settleOpen();
    act(() => setVisibility("hidden"));
    await advance(10);
    expect(live()).toHaveLength(0);
  });
});

describe("a 401", () => {
  it("on the stream raises nothing and redirects nothing; the poll's one signed-out pop-up is the only one", async () => {
    alertsOn();
    state.summaries.set("roland", [summary("roland", FIRST)]);
    renderShell();
    await settleOpen();
    // The session expires: the stream's next connection and the poll both meet 401.
    answer = 401;
    state.summaries.set("roland", [new TcApiError("Unauthorized", 401, null, null, [])]);
    await act(async () => {
      live()[0].stream.end();
      await vi.advanceTimersByTimeAsync(0);
    });
    await advance(5 * 60_000);
    expect(unauthorized).not.toHaveBeenCalled(); // the poll's own 401 reaction lives in tcRequest (mocked away here)
    const signedOut = shown.filter((n) => n.options.body === DESKTOP_SIGNED_OUT_BODY);
    expect(signedOut).toHaveLength(1);
    expect(shown).toHaveLength(1);
  });
});

describe("lifecycle", () => {
  it("closes on unmount and reopens for a new scope; writes no storage", async () => {
    state.summaries.set("roland", [summary("roland", FIRST)]);
    state.summaries.set("valley", [summary("valley", null)]);
    const storageBefore = { local: { ...window.localStorage }, session: { ...window.sessionStorage } };
    const view = renderShell(["roland"]);
    await settleOpen();
    view.rerenderWith(["valley"]);
    // The old scope's stream closes at once; the watch forgets "enabled" for a
    // new scope and re-learns it at its next poll, and only then reopens.
    await advance(10);
    expect((streams[0].init.signal as AbortSignal).aborted).toBe(true);
    expect(live()).toHaveLength(0);
    await advance(60_000);
    await waitFor(() => expect(live()).toHaveLength(1));
    expect(new URL(live()[0].url).searchParams.get("office")).toBe("valley");
    view.unmount();
    expect(live()).toHaveLength(0);
    await advance(120_000);
    expect(live()).toHaveLength(0);
    expect({ ...window.localStorage }).toEqual(storageBefore.local);
    expect({ ...window.sessionStorage }).toEqual(storageBefore.session);
  });

  it("stays closed while no office in scope has checkout on", async () => {
    state.summaries.set("roland", [{ ...summary("roland", null), enabled: false }]);
    renderShell();
    await waitFor(() => expect(state.calls).toBe(1));
    await advance(120_000);
    expect(streams).toHaveLength(0);
  });
});
