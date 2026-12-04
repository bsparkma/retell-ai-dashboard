/**
 * The Checkout nav badge and the arrival BANNER (queue item 50; prominence
 * ruling with CO-6/CO-7).
 *
 * Polls GET /api/tc/checkout/summary for each office in scope on the repo's
 * existing visible-tab-only cadence (usePolling, 60s) — no new realtime
 * infrastructure. The FIRST answer per office only records what is already
 * waiting, so opening the app never announces a backlog; after that, a newest
 * handoff CREATED LATER than anything this tab has seen for that office
 * becomes an ARRIVAL: "<patient> is headed to checkout", whose Open lands on
 * the Checkout page with that handoff's sidebar open. Comparing arrival times —
 * not ids — is what keeps answering the top row from announcing the OLDER
 * patient beneath it as a new arrival.
 *
 * PROMINENCE (Beau's ruling): an arrival is no longer a toast that times out.
 * It is held in `arrivals` until the person ACKNOWLEDGES it (or opens it), and
 * the layout draws it as a persistent high-contrast banner, app-wide
 * (features/tc/checkout/CheckoutArrivalBanner.tsx). Sound stays OPT-IN: only
 * `sound_banner` chimes; the default and `banner` are silent.
 * Held in this tab's memory only — never in browser storage, because it
 * carries a patient's name — so a reload clears it; the badge still counts.
 *
 * ITEM 51: the arrival obeys the person's notification preference for
 * `checkout_handoff`, read each tick from /api/tc/notification-prefs:
 *   silent        the badge updates; no banner
 *   banner        the banner (the default)
 *   sound_banner  the banner plus a short chime (the person opted in)
 * A preference that cannot be read falls back to `banner` — the alert is
 * never lost because the preference was.
 *
 * `enabled` is false until some office in scope answers that checkout is on —
 * an unknown or switched-off office shows no nav item and no badge.
 *
 * CO-8 — DESKTOP ALERTS AND MESSAGES FROM HYGIENE:
 *   - A desktop pop-up (features/tc/notifications/desktopAlerts.ts) for each
 *     announced arrival and hygiene message, when the preference resolves to
 *     `banner`/`sound_banner` AND desktop alerts are on in this browser. The
 *     pop-up names no patient, no message words, no id; clicking it focuses
 *     this window and opens the arrival's Checkout href.
 *   - While desktop alerts are on (and the preference is not `silent`), the
 *     poll keeps its 60 s cadence when the window is hidden or minimised;
 *     otherwise it stays visible-tab-only.
 *   - The summary's per-card hygiene-message markers: the first answer per
 *     office only records them; a later newer UNACKNOWLEDGED message becomes a
 *     `messages` line in the banner ("New message from hygiene for <patient>"),
 *     held in memory only like arrivals. Every changed marker is published to
 *     checkoutMarkers so the list pill and an open page's block refresh.
 *   - A 401 while desktop alerts are on raises ONE "signed out" pop-up, not
 *     repeated until a poll succeeds again.
 *
 * CO-8b — AN ARRIVAL WITH A MESSAGE: hygiene usually writes the message before
 * sending the patient, so the marker first appears in the same answer as the
 * card's arrival. That is still ONE alert, but its words say so — "<patient>
 * is headed to checkout, with a message from hygiene" in the banner, "A patient
 * is headed to checkout, with a message from hygiene" in the pop-up (fixed
 * words; the office suffix as before). Only when the same answer counts
 * something unacknowledged for that card; otherwise today's words.
 *
 * CO-9 — INSTANT: a server-sent "Checkout changed" signal
 * (checkoutLiveSignal.ts) runs the same tick at once instead of waiting for
 * the next poll. It carries nothing but the office; every rule above is the
 * tick's, unchanged, and the 60 s poll stays as the fallback.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";

import { usePolling } from "@/hooks/usePolling";
import { TcApiError } from "@/features/tc/api";
import { getCheckoutSummary } from "@/features/tc/checkout/checkoutApi";
import { useCheckoutLiveSignal } from "@/features/tc/checkout/checkoutLiveSignal";
import { getCheckoutMarkers, publishCheckoutMarkers, type CheckoutMarker } from "@/features/tc/checkout/checkoutMarkers";
import { getNotificationPrefs } from "@/features/tc/notifications/notificationsApi";
import { playChime } from "@/features/tc/notifications/chime";
import {
  cancelDeferredSignIn,
  forgetDesktopAlert,
  raiseDesktopAlert,
  setHiddenWatchActive,
  useDesktopAlertState,
} from "@/features/tc/notifications/desktopAlerts";
import { TC_OFFICE_LABELS } from "@/features/tc/officeScope";
import { DEFAULT_NOTIFICATION_LEVEL, type TcNotificationLevel } from "@shared/tc/notifications";
import type { OfficeId } from "@shared/tc/contract";

/** One unacknowledged arrival, as the banner shows it. */
export interface CheckoutArrival {
  office: OfficeId;
  handoffId: string;
  patientName: string;
  createdAt: string;
  /** Where Open goes: the Checkout page with this handoff's sidebar open. */
  href: string;
  /**
   * CO-8b: the SAME summary answer that announced this arrival carried an
   * unacknowledged hygiene message for this card, so the line (and the pop-up)
   * says so — the one alert for this card on this tick.
   */
  withMessage?: boolean;
}

/** CO-8: one unacknowledged "new message from hygiene", as the banner shows it. Memory only. */
export interface CheckoutMessageAlert {
  office: OfficeId;
  handoffId: string;
  patientName: string;
  /** The newest message's created time this alert is for. */
  newestAt: string;
  /** The arrival href: the patient's card on the Checkout page. */
  href: string;
}

export interface CheckoutWatch {
  enabled: boolean;
  waiting: number;
  /** Unacknowledged arrivals, oldest first. */
  arrivals: CheckoutArrival[];
  /** Acknowledge one arrival (its banner line goes away), or every one with no id. */
  acknowledge: (handoffId?: string) => void;
  /** CO-8: unacknowledged "new message from hygiene" lines, oldest first. */
  messages: CheckoutMessageAlert[];
  /** CO-8: dismiss one message line (by card), or every one with no id. Local only. */
  acknowledgeMessage: (handoffId?: string) => void;
  /** CO-8: arrivals + message lines still unacknowledged (the tab-title count). */
  unread: number;
}

/** Where an arrival's Open lands. */
export function checkoutArrivalHref(office: OfficeId, handoffId: string): string {
  return `/tc/checkout?office=${office}&handoff=${handoffId}`;
}

/** The desktop pop-ups' fixed words. Never a name, never message text, never an id. */
export const DESKTOP_ALERT_TITLE = "CareIN Checkout";
export const DESKTOP_ARRIVAL_BODY = "A patient is headed to checkout";
/** CO-8b: an arrival whose card already carries an unacknowledged message from hygiene. */
export const DESKTOP_ARRIVAL_WITH_MESSAGE_BODY = "A patient is headed to checkout, with a message from hygiene";
export const DESKTOP_MESSAGE_BODY = "New message from hygiene";
export const DESKTOP_SIGNED_OUT_TITLE = "CareIN";
export const DESKTOP_SIGNED_OUT_BODY = "CareIN signed out. Checkout alerts are paused.";
/** One fixed key per outage, shared by every tab of this browser; forgotten once a poll succeeds. */
const SIGNED_OUT_KEY = "signed-out";

export function useCheckoutWatch(offices: readonly OfficeId[]): CheckoutWatch {
  const [state, setState] = useState<{ enabled: boolean; waiting: number }>({ enabled: false, waiting: 0 });
  const [arrivals, setArrivals] = useState<CheckoutArrival[]>([]);
  const [messages, setMessages] = useState<CheckoutMessageAlert[]>([]);
  const [, navigate] = useLocation();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const desktop = useDesktopAlertState();
  const desktopOn = desktop === "on";
  /**
   * Whether any office's `checkout_handoff` preference would pop up (banner /
   * sound_banner). `silent` everywhere keeps the poll visible-only even with
   * desktop alerts on. Assumed true until the first answer (the built-in
   * default is `banner`), so a window opened in the background still asks.
   */
  const [popupWanted, setPopupWanted] = useState(true);
  const key = [...offices].sort().join("+");
  /**
   * The latest arrival (createdAt) seen per office; absent = never asked yet,
   * "" = asked, and nobody was waiting.
   */
  const seen = useRef<Map<OfficeId, string>>(new Map());
  /** CO-8: per card, the newest message time already seen (recorded or announced). */
  const seenMessages = useRef<Map<string, string>>(new Map());
  /** CO-8: a 401 outage is under way (its one "signed out" pop-up raised) until a poll succeeds again. */
  const signedOutRaised = useRef(false);
  /** The scope the CURRENT render is for — a response for an older scope is dropped. */
  const currentKey = useRef(key);

  useEffect(() => {
    setPopupWanted(true);
    currentKey.current = key;
    seen.current = new Map();
    seenMessages.current = new Map();
    setState({ enabled: false, waiting: 0 });
    setArrivals([]);
    setMessages([]);
  }, [key]);

  const acknowledge = useCallback((handoffId?: string) => {
    setArrivals((prev) => (handoffId === undefined ? [] : prev.filter((a) => a.handoffId !== handoffId)));
  }, []);

  const acknowledgeMessage = useCallback((handoffId?: string) => {
    setMessages((prev) => (handoffId === undefined ? [] : prev.filter((m) => m.handoffId !== handoffId)));
  }, []);

  const tick = useCallback(() => {
    if (offices.length === 0) return;
    const asked = key;
    const manyOffices = offices.length > 1;
    void Promise.all([
      Promise.allSettled(offices.map((o) => getCheckoutSummary(o))),
      Promise.allSettled(offices.map((o) => getNotificationPrefs(o))),
    ]).then(([results, prefs]) => {
      if (asked !== currentKey.current) return;
      const fresh: CheckoutArrival[] = [];
      const freshMessages: CheckoutMessageAlert[] = [];
      const markers: Record<string, CheckoutMarker> = {};
      let enabled = false;
      let waiting = 0;
      let chime = false;
      let anyOk = false;
      let wantsPopup = false;
      /** Offices that answered this tick: only their markers and message lines are re-judged. */
      const answered = new Set<OfficeId>();
      let unauthorized = false;
      results.forEach((r, i) => {
        if (r.status !== "fulfilled") {
          if (r.reason instanceof TcApiError && r.reason.status === 401) unauthorized = true;
          return;
        }
        anyOk = true;
        const office = offices[i] as OfficeId;
        const s = r.value;
        answered.add(office);
        if (!s.enabled) return;
        enabled = true;
        waiting += s.waiting;
        const p = prefs[i];
        const level: TcNotificationLevel =
          p && p.status === "fulfilled"
            ? (p.value.events.find((e) => e.event === "checkout_handoff")?.level ?? DEFAULT_NOTIFICATION_LEVEL)
            : DEFAULT_NOTIFICATION_LEVEL;
        if (level !== "silent") wantsPopup = true;
        const known = seen.current.has(office);
        const latestSeen = seen.current.get(office) ?? "";
        const arrival = s.newest?.createdAt ?? "";
        if (arrival > latestSeen) seen.current.set(office, arrival);
        else if (!known) seen.current.set(office, latestSeen);
        if (known && s.newest && arrival > latestSeen && level !== "silent") {
          if (level === "sound_banner") chime = true;
          // CO-8b: hygiene normally writes the message BEFORE sending the
          // patient, so it lands in the same answer as the arrival — and the
          // loop below folds it into this alert. Say so here, or checkout is
          // never told a message is waiting.
          const withMessage = (s.hygieneMessages?.[s.newest.handoffId]?.unacknowledged ?? 0) > 0;
          fresh.push({
            office,
            handoffId: s.newest.handoffId,
            patientName: s.newest.patientName,
            createdAt: s.newest.createdAt,
            href: checkoutArrivalHref(office, s.newest.handoffId),
            withMessage,
          });
        }
        // CO-8: messages from hygiene. Same first-answer rule as arrivals: an
        // office's first answer only records; later, a card whose newest
        // message is newer than what this tab saw, with something still
        // unacknowledged, is announced once. `silent` records without a line.
        for (const [handoffId, m] of Object.entries(s.hygieneMessages ?? {})) {
          markers[handoffId] = { office, unacknowledged: m.unacknowledged, total: m.total, newestAt: m.newestAt };
          const before = seenMessages.current.get(handoffId) ?? "";
          if (m.newestAt > before) seenMessages.current.set(handoffId, m.newestAt);
          if (!known || m.newestAt <= before || m.unacknowledged === 0 || level === "silent") continue;
          // The card's own arrival this tick already sends them to it (where
          // the block shows the message), and its words say a message is
          // waiting (CO-8b): one event, one alert. Recorded as seen above, so
          // it never raises a second alert later.
          if (fresh.some((a) => a.handoffId === handoffId)) continue;
          if (level === "sound_banner") chime = true;
          freshMessages.push({
            office,
            handoffId,
            patientName: m.patientName,
            newestAt: m.newestAt,
            href: checkoutArrivalHref(office, handoffId),
          });
        }
      });
      // One chime per tick, however many offices had an arrival.
      if (chime) playChime();
      // CO-8: the desktop pop-ups — fixed words only (+ the office when more than one is in scope).
      for (const a of fresh) {
        const words = a.withMessage ? DESKTOP_ARRIVAL_WITH_MESSAGE_BODY : DESKTOP_ARRIVAL_BODY;
        raiseDesktopAlert({
          title: DESKTOP_ALERT_TITLE,
          body: manyOffices ? `${words} — ${TC_OFFICE_LABELS[a.office] ?? a.office}` : words,
          key: `${a.handoffId}:arrival`,
          onClick: () => navigateRef.current(a.href),
        });
      }
      for (const m of freshMessages) {
        raiseDesktopAlert({
          title: DESKTOP_ALERT_TITLE,
          body: DESKTOP_MESSAGE_BODY,
          key: `${m.handoffId}:message:${m.newestAt}`,
          replaceKey: `${m.handoffId}:message`,
          onClick: () => navigateRef.current(m.href),
        });
      }
      if (fresh.length > 0) {
        setArrivals((prev) => [...prev, ...fresh.filter((f) => !prev.some((p) => p.handoffId === f.handoffId))]);
      }
      // A newer message for a card already in the banner replaces its line;
      // a line whose card (in an office that answered) no longer has anything
      // unacknowledged — "Got it" pressed, or the card left the waiting list —
      // goes away, so the title count does not stick.
      setMessages((prev) => {
        const kept = prev.filter(
          (p) =>
            !freshMessages.some((f) => f.handoffId === p.handoffId) &&
            (!answered.has(p.office) || (markers[p.handoffId]?.unacknowledged ?? 0) > 0),
        );
        if (freshMessages.length === 0 && kept.length === prev.length) return prev;
        return [...kept, ...freshMessages];
      });
      // CO-8: session expiry. One pop-up per outage; a success re-arms it (and
      // drops a sign-in redirect the app was holding for a hidden window).
      if (anyOk) {
        if (signedOutRaised.current) forgetDesktopAlert(SIGNED_OUT_KEY);
        signedOutRaised.current = false;
        cancelDeferredSignIn();
        // An office in scope that did not answer keeps its last markers: a
        // transient failure must not read as "its messages vanished" (and
        // re-read words). An office no longer in scope is dropped.
        const previous = getCheckoutMarkers();
        for (const [id, m] of Object.entries(previous)) {
          if (offices.includes(m.office) && !answered.has(m.office) && !(id in markers)) markers[id] = m;
        }
        publishCheckoutMarkers(markers);
        if (enabled) setPopupWanted(wantsPopup);
      } else if (unauthorized && !signedOutRaised.current) {
        // Every tab records the outage (so each forgets the key on recovery);
        // the shared key means only one of this browser's tabs pops it.
        signedOutRaised.current = true;
        raiseDesktopAlert({
          title: DESKTOP_SIGNED_OUT_TITLE,
          body: DESKTOP_SIGNED_OUT_BODY,
          key: SIGNED_OUT_KEY,
          // Clicking it only focuses this window (raiseDesktopAlert does that first).
        });
      }
      setState({ enabled, waiting });
    });
    // `offices` is described by `key`.
  }, [key]);

  const pollHidden = offices.length > 0 && desktopOn && popupWanted;
  usePolling(tick, offices.length > 0 ? 60_000 : null, { whileHidden: pollHidden });
  // CO-9: the server's "Checkout changed" signal runs this same tick at once
  // (at most every 2 s), so an alert no longer waits for the next 60 s poll.
  // One stream for every office in scope, open while some office has checkout
  // on, and in a hidden window only under the rule that keeps the poll going
  // there. The poll above is unchanged and remains the fallback.
  useCheckoutLiveSignal(offices, { active: state.enabled, whileHidden: pollHidden, check: tick });
  // The app's 401 reaction holds a hidden window's redirect only while this is true.
  useEffect(() => {
    setHiddenWatchActive(pollHidden);
    return () => setHiddenWatchActive(false);
  }, [pollHidden]);

  return { ...state, arrivals, acknowledge, messages, acknowledgeMessage, unread: arrivals.length + messages.length };
}
