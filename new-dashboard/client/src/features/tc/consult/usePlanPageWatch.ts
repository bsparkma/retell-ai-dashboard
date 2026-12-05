/**
 * CB-A — the team's alerts for a patient's treatment plan page, inside CareIN:
 *
 *   "A patient opened their treatment plan"     the FIRST verified view of a
 *                                               sent version (once per version)
 *   "A patient accepted their treatment plan"   an acceptance
 *
 * The same shape as useSignoffWatch / useCheckoutWatch: polls
 * GET /api/tc/plan-accept/activity for each office in scope on the repo's
 * existing visible-tab cadence (usePolling, 60 s) — no new realtime machinery.
 * The FIRST answer per office only RECORDS what already happened, so opening
 * the app never announces a backlog; after that, each event not seen before
 * (by page id and kind) is announced ONCE:
 *   - in the app: a toast with Open → the case;
 *   - on the desktop (features/tc/notifications/desktopAlerts.ts), when desktop
 *     alerts are on in this browser: FIXED words only — "A patient opened /
 *     accepted their treatment plan" (+ the office when more than one is in
 *     scope). Never a name, never an id: a pop-up can show on a locked screen.
 *     Its key is the page id + kind, so another tab of this browser does not
 *     raise it again.
 * The server's feed itself carries ids and times only.
 *
 * Scope is the caller's: the layout passes the offices of someone holding
 * tc.full (the TC role and admins).
 *
 * (Fix round 1, F3) ACCEPT OFF ⇒ NO POLLING. The feed belongs to "Accept this
 * plan": an office whose accept switch (or plan page) is off answers
 * `enabled: false`. The watch reads each office ONCE when the scope is set
 * (like useReferralsOn) and polls ONLY the offices that answered enabled; with
 * none, no interval runs at all, so the dashboard behaves as CB-P1 did. A
 * switch turned on later is picked up on the next scope change or reload.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";

import { usePolling } from "@/hooks/usePolling";
import { getPlanActivity } from "@/features/tc/api";
import { raiseDesktopAlert } from "@/features/tc/notifications/desktopAlerts";
import { TC_OFFICE_LABELS } from "@/features/tc/officeScope";
import {
  PLAN_ALERT_ACCEPTED_BODY,
  PLAN_ALERT_TITLE,
  PLAN_ALERT_VIEWED_BODY,
  type TcPlanActivity,
} from "@shared/tc/planAccept";
import type { OfficeId } from "@shared/tc/contract";

/** Where an alert's Open lands: the case. */
export function planAlertHref(caseId: string): string {
  return `/tc/cases/${caseId}`;
}

/** One event's identity: a version's first view, or its acceptance. */
function eventKey(e: TcPlanActivity["events"][number]): string {
  return `plan:${e.pageId}:${e.kind}`;
}

export function usePlanPageWatch(offices: readonly OfficeId[], fetchActivity?: typeof getPlanActivity): void {
  const [, navigate] = useLocation();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const key = [...offices].sort().join("+");
  /** Offices whose first answer was recorded. */
  const primed = useRef<Set<OfficeId>>(new Set());
  /** Every event already recorded or announced. */
  const seen = useRef<Set<string>>(new Set());
  const currentKey = useRef(key);
  /** The offices whose one-shot read answered enabled — the only ones polled. */
  const [live, setLive] = useState<OfficeId[]>([]);
  const liveKey = [...live].sort().join("+");

  /** Announce what is new in one office's answer (the first answer per office only records). */
  const absorb = useCallback((office: OfficeId, value: TcPlanActivity, manyOffices: boolean) => {
    const first = !primed.current.has(office);
    primed.current.add(office);
    if (!value.enabled) return;
    for (const e of value.events) {
      const k = eventKey(e);
      if (seen.current.has(k)) continue;
      seen.current.add(k);
      if (first) continue; // the first answer only records
      const words = e.kind === "accepted" ? PLAN_ALERT_ACCEPTED_BODY : PLAN_ALERT_VIEWED_BODY;
      const href = planAlertHref(e.caseId);
      toast(words, { action: { label: "Open", onClick: () => navigateRef.current(href) } });
      raiseDesktopAlert({
        title: PLAN_ALERT_TITLE,
        body: manyOffices ? `${words} — ${TC_OFFICE_LABELS[office] ?? office}` : words,
        key: k,
        onClick: () => navigateRef.current(href),
      });
    }
  }, []);

  // Read lazily, inside the promise: a failed or missing call is one office's
  // rejected result, never a render error.
  const read = useCallback(
    (office: OfficeId) => Promise.resolve().then(() => (fetchActivity ?? getPlanActivity)(office)),
    [fetchActivity],
  );

  // The one-shot read per scope: it records what already happened and decides
  // which offices are polled at all.
  useEffect(() => {
    currentKey.current = key;
    primed.current = new Set();
    seen.current = new Set();
    setLive([]);
    if (offices.length === 0) return undefined;
    let cancelled = false;
    const manyOffices = offices.length > 1;
    void Promise.allSettled(offices.map((o) => read(o))).then((results) => {
      if (cancelled || key !== currentKey.current) return;
      const on: OfficeId[] = [];
      results.forEach((r, i) => {
        if (r.status !== "fulfilled") return;
        const office = offices[i] as OfficeId;
        absorb(office, r.value, manyOffices);
        if (r.value.enabled) on.push(office);
      });
      setLive(on);
    });
    return () => {
      cancelled = true;
    };
    // `offices` is described by `key`.
  }, [key, read, absorb]);

  const tick = useCallback(() => {
    if (live.length === 0) return;
    const asked = key;
    const manyOffices = offices.length > 1;
    void Promise.allSettled(live.map((o) => read(o))).then((results) => {
      if (asked !== currentKey.current) return;
      results.forEach((r, i) => {
        if (r.status === "fulfilled") absorb(live[i] as OfficeId, r.value, manyOffices);
      });
    });
    // `live` is described by `liveKey`, `offices` by `key`.
  }, [key, liveKey, read, absorb]);

  // No interval at all while no office in scope has "Accept this plan" on.
  usePolling(tick, live.length > 0 ? 60_000 : null);
}
