/**
 * CO-9 — the live "Checkout changed" signal, owned by useCheckoutWatch.
 *
 * One stream per browser tab: GET /api/tc/checkout/events?office=a[,b]
 * (server-sent events; the server is backend/routes/tc/checkoutEvents.js). It
 * carries no patient, no id, no words — only "something changed in <office>".
 * On each one the watch runs its ORDINARY summary poll at once (at most once
 * every SIGNAL_MIN_GAP_MS), so every alert rule — the first-answer rule, the
 * arrival and message rules, the levels, the chime, the pop-ups — is the
 * poll's, unchanged. The 60 s poll keeps running underneath as the fallback:
 * with the stream down, alerts are slower, never lost.
 *
 * Read with fetch rather than EventSource so the request carries exactly the
 * poll's auth (the SSO cookie AND the bearer token, which EventSource cannot
 * send) and so a refusal's status is visible.
 *
 * NEVER SPINS. Any failure (network, a non-200, a stream the server ends
 * within MIN_HEALTHY_MS) waits RETRY_BASE_MS, doubling to RETRY_MAX_MS. A
 * healthy stream the server ends (it closes every stream after 10 minutes so
 * the browser re-authenticates) reconnects after RECONNECT_MS.
 *
 * 401: the stream does NOTHING about it — no redirect, no pop-up, no 401
 * reaction. The poll owns the signed-out path (one pop-up, one redirect) and
 * meets the same 401 on its own; the stream only backs off.
 *
 * Nothing is stored anywhere.
 */
import { useEffect, useRef, useState } from "react";

import type { OfficeId } from "@shared/tc/contract";

/** Signal-driven checks run at most this often. */
export const SIGNAL_MIN_GAP_MS = 2_000;
/** First retry after a failure; doubles each time. */
export const RETRY_BASE_MS = 2_000;
/** The longest wait between retries: no more often than the poll itself. */
export const RETRY_MAX_MS = 60_000;
/** After a healthy stream ends (the server's 10-minute close). */
export const RECONNECT_MS = 1_000;
/** A stream that ends sooner than this counts as a failure, so a flapping server cannot make it spin. */
export const MIN_HEALTHY_MS = 5_000;

// The TC transport's base URL and bearer token, read exactly as features/tc/api.ts reads them.
const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api";
const DASHBOARD_TOKEN = (import.meta.env.VITE_DASHBOARD_API_TOKEN ?? "").trim();

export interface LiveSignalConnection {
  close: () => void;
}

/** The wait before retry number `failures` (1-based). */
export function retryDelay(failures: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
}

/**
 * Open the stream for these offices and keep it open until close(). Calls
 * onSignal (with nothing) for every `event: checkout` it receives. Never
 * throws.
 */
export function connectCheckoutLiveSignal(
  offices: readonly OfficeId[],
  onSignal: () => void,
): LiveSignalConnection {
  let stopped = false;
  let failures = 0;
  /** Streams that have opened so far; every one after the first starts with a catch-up check. */
  let opened = 0;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (ms: number) => {
    if (stopped) return;
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, ms);
  };
  const failed = () => {
    failures += 1;
    schedule(retryDelay(failures));
  };

  const run = async () => {
    if (stopped) return;
    controller = new AbortController();
    const openedAt = Date.now();
    try {
      const url = new URL(`${BASE}/tc/checkout/events`, window.location.origin);
      url.searchParams.set("office", offices.join(","));
      const res = await fetch(url.toString(), {
        method: "GET",
        credentials: "include",
        headers: { Accept: "text/event-stream", ...(DASHBOARD_TOKEN ? { Authorization: `Bearer ${DASHBOARD_TOKEN}` } : {}) },
        signal: controller.signal,
      });
      const body = res.body;
      if (res.status !== 200 || !body || typeof body.getReader !== "function") {
        // Includes 401: the poll handles signing out; this only waits.
        try {
          await body?.cancel();
        } catch {
          // nothing to release
        }
        failed();
        return;
      }
      // A REconnect: changes made while the stream was down get their check now,
      // not at the next poll. (The first open follows the watch's own tick.)
      if (opened > 0) onSignal();
      opened += 1;
      const reader = body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done || stopped) break;
        // CRLF-tolerant: a proxy that rewrites line endings must not silence it.
        buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n?/g, "\n");
        let end = buffer.indexOf("\n\n");
        while (end >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (/^event: checkout$/m.test(block)) onSignal();
          end = buffer.indexOf("\n\n");
        }
      }
      if (stopped) return;
      if (Date.now() - openedAt < MIN_HEALTHY_MS) {
        failed();
      } else {
        failures = 0;
        schedule(RECONNECT_MS);
      }
    } catch {
      if (!stopped) failed();
    }
  };

  void run();
  return {
    close() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      controller?.abort();
    },
  };
}

function isVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

/**
 * Keep one live stream open for `offices` while `active`, and while the window
 * is visible — or hidden too when `whileHidden` (the watch passes the SAME
 * flag that keeps its poll running in a hidden window). On a signal, run
 * `check` at once, then at most once every SIGNAL_MIN_GAP_MS: a burst inside
 * the gap becomes one trailing check. Closed on unmount, when the scope
 * changes, and when the rule above says so.
 */
export function useCheckoutLiveSignal(
  offices: readonly OfficeId[],
  { active, whileHidden, check }: { active: boolean; whileHidden: boolean; check: () => void },
): void {
  const saved = useRef(check);
  useEffect(() => {
    saved.current = check;
  }, [check]);
  const [visible, setVisible] = useState(isVisible);
  useEffect(() => {
    const onChange = () => setVisible(isVisible());
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const key = [...offices].sort().join(",");
  const open = active && key !== "" && (whileHidden || visible);

  useEffect(() => {
    if (!open) return undefined;
    let last = -Infinity;
    let trailing: ReturnType<typeof setTimeout> | null = null;
    const fire = () => {
      last = Date.now();
      saved.current();
    };
    const onSignal = () => {
      if (trailing !== null) return;
      const since = Date.now() - last;
      if (since >= SIGNAL_MIN_GAP_MS) {
        fire();
        return;
      }
      trailing = setTimeout(() => {
        trailing = null;
        fire();
      }, SIGNAL_MIN_GAP_MS - since);
    };
    const conn = connectCheckoutLiveSignal(key.split(",") as OfficeId[], onSignal);
    return () => {
      conn.close();
      if (trailing !== null) clearTimeout(trailing);
    };
  }, [open, key]);
}
