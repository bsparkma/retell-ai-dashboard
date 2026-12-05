/**
 * fix/spa-new-version-reload — an open tab learns that a new version is live.
 *
 * The banner appears when /version.json names a different build than the one
 * the tab is running, and never otherwise (equal id, failed fetch, dev build).
 * It offers a Reload button and never reloads by itself. Checks run when the
 * person comes back to the tab, throttled, and every 5 minutes while visible.
 *
 * No PHI anywhere in this file.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

(globalThis as Record<string, unknown>).React = React;

import { NewVersionBanner } from "@/components/NewVersionBanner";
import {
  BUILD_ID,
  VERSION_CHECK_INTERVAL_MS,
  VERSION_CHECK_MIN_GAP_MS,
  VERSION_CHECK_TIMEOUT_MS,
  VERSION_URL,
  resetNewVersionDetectedForTests,
} from "@/lib/appVersion";

const RUNNING = "20261204T120000Z-aaaaaa";
const NEWER = "20261204T180000Z-bbbbbb";

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T15:00:00.000Z"));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  resetNewVersionDetectedForTests();
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The person comes back to the window. */
async function focusWindow() {
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("NewVersionBanner: when it shows", () => {
  it("shows the banner when version.json names a different build", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    expect(screen.queryByTestId("new-version-banner")).toBeNull();
    await focusWindow();
    const banner = screen.getByTestId("new-version-banner");
    expect(banner.textContent).toContain("A new version of CareIN is ready. Reload to update.");
    expect(screen.getByTestId("new-version-reload").textContent).toContain("Reload");
    expect(fetchMock).toHaveBeenCalledWith(VERSION_URL, expect.objectContaining({ cache: "no-store" }));
  });

  it("stays hidden when version.json names the same build", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: RUNNING }));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("new-version-banner")).toBeNull();
  });

  it("stays silent when the check fails (offline, 404, garbage), and tries again later", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await focusWindow();
    expect(screen.queryByTestId("new-version-banner")).toBeNull();

    fetchMock.mockResolvedValueOnce(new Response("Not Found", { status: 404 }));
    await advance(VERSION_CHECK_MIN_GAP_MS);
    await focusWindow();
    expect(screen.queryByTestId("new-version-banner")).toBeNull();

    fetchMock.mockResolvedValueOnce(new Response("<!doctype html>", { status: 200 }));
    await advance(VERSION_CHECK_MIN_GAP_MS);
    await focusWindow();
    expect(screen.queryByTestId("new-version-banner")).toBeNull();

    fetchMock.mockResolvedValueOnce(jsonResponse({ buildId: "" }));
    await advance(VERSION_CHECK_MIN_GAP_MS);
    await focusWindow();
    expect(screen.queryByTestId("new-version-banner")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Later the server answers properly: the banner appears.
    fetchMock.mockResolvedValueOnce(jsonResponse({ buildId: NEWER }));
    await advance(VERSION_CHECK_MIN_GAP_MS);
    await focusWindow();
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();
  });

  it("never checks in dev: no build id means no fetch, on focus or on the timer", async () => {
    // Under the test runner (as under `vite` dev) the bundle carries no id.
    expect(BUILD_ID).toBe("");
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    render(<NewVersionBanner onReload={vi.fn()} />);
    await focusWindow();
    document.dispatchEvent(new Event("visibilitychange"));
    await advance(VERSION_CHECK_INTERVAL_MS * 3);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("new-version-banner")).toBeNull();
  });
});

describe("NewVersionBanner: reloading is the person's decision", () => {
  it("the Reload button calls the reload", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    const onReload = vi.fn();
    render(<NewVersionBanner buildId={RUNNING} onReload={onReload} />);
    await focusWindow();
    fireEvent.click(screen.getByTestId("new-version-reload"));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it("by default the Reload button calls window.location.reload", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    render(<NewVersionBanner buildId={RUNNING} />);
    await focusWindow();
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("new-version-reload"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("never reloads on its own, however long the banner sits there", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const onReload = vi.fn();
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    render(<NewVersionBanner buildId={RUNNING} onReload={onReload} />);
    await focusWindow();
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();
    await advance(8 * 60 * 60 * 1000);
    await focusWindow();
    expect(onReload).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();
  });

  it("stops checking once it knows a new version is live", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(VERSION_CHECK_INTERVAL_MS * 4);
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("NewVersionBanner: when it checks", () => {
  it("runs on window focus and on the tab becoming visible again", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: RUNNING }));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    expect(fetchMock).not.toHaveBeenCalled();
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await advance(VERSION_CHECK_MIN_GAP_MS);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a tab being hidden does not check", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: RUNNING }));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    visibility = "hidden";
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await advance(VERSION_CHECK_INTERVAL_MS * 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is throttled: focus + visibility together, or flipping windows, is one request", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: RUNNING }));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(10_000);
    await focusWindow();
    await advance(10_000);
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(VERSION_CHECK_MIN_GAP_MS);
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("checks at most every 5 minutes while the tab just sits there", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: RUNNING }));
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await advance(VERSION_CHECK_INTERVAL_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await advance(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(VERSION_CHECK_INTERVAL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(VERSION_CHECK_INTERVAL_MS).toBe(5 * 60 * 1000);
  });
});

describe("NewVersionBanner: survives navigation that remounts it", () => {
  /** DashboardLayout mounts the banner in two branches: /home and the main shell. */
  function Shell({ onHome }: { onHome: boolean }) {
    return onHome ? (
      <section data-testid="hub">
        <NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />
      </section>
    ) : (
      <main data-testid="shell">
        <NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />
      </main>
    );
  }

  it("stays up moving from /home to the rest of the app and back, without re-asking", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    const view = render(<Shell onHome />);
    await focusWindow();
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    view.rerender(<Shell onHome={false} />);
    expect(screen.getByTestId("shell")).toBeTruthy();
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();

    view.rerender(<Shell onHome />);
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();
    await advance(VERSION_CHECK_INTERVAL_MS * 2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a fresh mount after an unmount starts out shown", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    const first = render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await focusWindow();
    first.unmount();
    expect(screen.queryByTestId("new-version-banner")).toBeNull();
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();
  });

  it("a detection never shows in a dev build (no id)", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ buildId: NEWER }));
    const first = render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await focusWindow();
    first.unmount();
    render(<NewVersionBanner buildId="" onReload={vi.fn()} />);
    expect(screen.queryByTestId("new-version-banner")).toBeNull();
  });
});

describe("NewVersionBanner: a check that never answers", () => {
  it("times out silently, aborts the request, and the next check runs", async () => {
    let seenSignal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url: string, init?: RequestInit) => {
      seenSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    render(<NewVersionBanner buildId={RUNNING} onReload={vi.fn()} />);
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(seenSignal?.aborted).toBe(false);

    await advance(VERSION_CHECK_TIMEOUT_MS - 1);
    expect(seenSignal?.aborted).toBe(false);
    await advance(1);
    expect(seenSignal?.aborted).toBe(true);
    expect(screen.queryByTestId("new-version-banner")).toBeNull();

    // The hung check no longer holds the lock: the next one runs and answers.
    fetchMock.mockResolvedValueOnce(jsonResponse({ buildId: NEWER }));
    await advance(VERSION_CHECK_MIN_GAP_MS);
    await focusWindow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("new-version-banner")).toBeTruthy();
  });

  it("the timeout is 10 seconds", () => {
    expect(VERSION_CHECK_TIMEOUT_MS).toBe(10_000);
  });
});
