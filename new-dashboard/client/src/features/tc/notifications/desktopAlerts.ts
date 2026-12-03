/**
 * CO-8 — desktop alerts for the checkout team: an operating-system pop-up on
 * this computer when a patient is headed to checkout (or hygiene sent a
 * message), even when CareIN is not the window in front.
 *
 * PER PERSON, PER BROWSER. A pop-up is raised only when BOTH hold:
 *   1. the person's existing `checkout_handoff` preference is `banner` or
 *      `sound_banner` (the caller decides that — no new level or event), and
 *   2. desktop alerts are ON in this browser: the browser's notification
 *      permission is "granted" AND the local switch below reads true.
 *
 * The page's own Notification API only: NO service worker, NO push
 * subscription, NO web manifest. So CareIN must be open (it may be minimised)
 * for anything to appear.
 *
 * PHI: a pop-up NEVER carries a patient's name, a message's words, a PatNum or
 * a card id — not in its title, body, tag or data. The tag is a short hash of
 * the card and kind (so a second tab, or a repeat, replaces rather than
 * stacks); `data` is never set. The local switch holds only "true"/"false".
 *
 * BROWSER NOTES (Step 0, MDN browser-compat-data):
 *   - `new Notification()` from a page works in desktop Chrome 20+, Edge 14+,
 *     Safari 7+ (it throws on nearly all mobile browsers).
 *   - `requireInteraction` is honoured by Chrome 47+ and Edge 17+; Safari
 *     ignores it (the pop-up times out on its own there).
 *   - `tag` replaces in Chrome/Edge; Safari accepts it but it has no effect —
 *     which is why this module also de-duplicates in the tab, and across this
 *     browser's tabs over a BroadcastChannel.
 */
import { useEffect, useSyncExternalStore } from "react";

/** The ONE localStorage key this feature uses. It holds only "true" or "false". */
export const DESKTOP_ALERTS_STORAGE_KEY = "carein.checkoutDesktopAlerts.enabled";

/** Fired in this tab when the switch or the permission changes (storage events cover other tabs). */
const CHANGED_EVENT = "carein:desktop-alerts-changed";
const CHANNEL_NAME = "carein-desktop-alerts";

export type DesktopAlertState =
  /** No Notification API in this browser. */
  | "unsupported"
  /** The person (or a policy) blocked notifications for this site. */
  | "blocked"
  /** Permission granted and the switch is on. */
  | "on"
  /** Supported, and either the switch is off or permission was never asked. */
  | "off";

/** The Notification constructor, when this browser has one. */
function notificationApi(): typeof Notification | null {
  if (typeof window === "undefined") return null;
  const api = (window as { Notification?: typeof Notification }).Notification;
  return typeof api === "function" ? api : null;
}

function readSwitch(): boolean {
  try {
    return window.localStorage.getItem(DESKTOP_ALERTS_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeSwitch(on: boolean): void {
  try {
    window.localStorage.setItem(DESKTOP_ALERTS_STORAGE_KEY, on ? "true" : "false");
  } catch {
    // Storage refused (a locked-down profile): the switch simply stays off.
  }
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

/** This browser's state, read live (permission can change behind the page's back). */
export function desktopAlertState(): DesktopAlertState {
  const api = notificationApi();
  if (!api) return "unsupported";
  if (api.permission === "denied") return "blocked";
  return api.permission === "granted" && readSwitch() ? "on" : "off";
}

/** True when a pop-up may be raised in this browser (permission granted AND the switch on). */
export function desktopAlertsActive(): boolean {
  return desktopAlertState() === "on";
}

/**
 * The On click. The ONLY place permission is ever requested: asking needs the
 * person's own gesture, and asking unprompted is how sites get blocked.
 */
export async function turnDesktopAlertsOn(): Promise<DesktopAlertState> {
  const api = notificationApi();
  if (!api) return "unsupported";
  let permission: NotificationPermission = api.permission;
  if (permission === "default") {
    try {
      permission = await api.requestPermission();
    } catch {
      permission = api.permission;
    }
  }
  writeSwitch(permission === "granted");
  return desktopAlertState();
}

export function turnDesktopAlertsOff(): void {
  writeSwitch(false);
}

/** Subscribe to anything that may change desktopAlertState() (for useSyncExternalStore). */
export function subscribeDesktopAlerts(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === DESKTOP_ALERTS_STORAGE_KEY) onChange();
  };
  window.addEventListener(CHANGED_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  // A permission changed in the browser's own settings shows up on return.
  window.addEventListener("focus", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.removeEventListener(CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/**
 * This browser's desktop-alert state, kept current. While on, the tab also
 * listens for the alerts other tabs of this browser raise, so the same event
 * is not popped twice.
 */
export function useDesktopAlertState(): DesktopAlertState {
  const state = useSyncExternalStore(subscribeDesktopAlerts, desktopAlertState, () => "unsupported" as const);
  useEffect(() => {
    if (state === "on") sharedChannel();
  }, [state]);
  return state;
}

// ── raising one ─────────────────────────────────────────────────────────────

/**
 * A short, stable, NON-REVERSIBLE label for a key (FNV-1a, 32-bit). The same
 * card and kind give the same tag in every tab, so the operating system
 * replaces instead of stacking — without the card's id appearing in the tag.
 */
export function alertTag(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `carein-${h.toString(16).padStart(8, "0")}`;
}

const FORGET_PREFIX = "forget:";

/** Event keys already raised by this tab or announced by another (hashed; never an id). */
const raised = new Set<string>();
let channel: BroadcastChannel | null | undefined;

function sharedChannel(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  channel = null;
  if (typeof BroadcastChannel === "function") {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (e: MessageEvent<unknown>) => {
        if (typeof e.data !== "string") return;
        if (e.data.startsWith("carein-")) raised.add(e.data);
        else if (e.data.startsWith(FORGET_PREFIX)) raised.delete(e.data.slice(FORGET_PREFIX.length));
      };
    } catch {
      channel = null;
    }
  }
  return channel;
}

/** Test seam: forget what was raised and drop the channel. */
export function resetDesktopAlertsForTests(): void {
  raised.clear();
  channel?.close();
  channel = undefined;
  hiddenWatchActive = false;
  cancelDeferredSignIn({ resetLatch: false });
}

/**
 * Allow an event key to pop again (in this tab and the others of this
 * browser). For a recurring condition with one fixed key — "signed out" — once
 * it has cleared, so the NEXT outage pops once more.
 */
export function forgetDesktopAlert(key: string): void {
  const dedupe = alertTag(key);
  if (!raised.delete(dedupe)) return;
  try {
    sharedChannel()?.postMessage(FORGET_PREFIX + dedupe);
  } catch {
    // The other tabs keep their record; Chrome/Edge still replace by tag.
  }
}

export interface DesktopAlertSpec {
  /** Always "CareIN Checkout" or "CareIN" — never a name. */
  title: string;
  /** A fixed phrase (plus at most an office's display name) — never a name or message words. */
  body: string;
  /**
   * What makes this alert one thing: the card + kind (+ the event's time for a
   * message). Hashed before use; it never reaches the pop-up as written.
   */
  key: string;
  /** What OS-level replacement groups by (card + kind). Hashed too. Defaults to `key`. */
  replaceKey?: string;
  /** Clicking it: the window is focused first, then this runs (e.g. navigate). */
  onClick?: () => void;
}

/** NotificationOptions plus `renotify`, which some DOM libs no longer declare. */
type AlertOptions = NotificationOptions & { renotify?: boolean };

/**
 * Raise one pop-up if desktop alerts are on here and this event was not
 * already raised (in this tab, or announced by another tab of this browser).
 * Returns whether one was raised.
 */
export function raiseDesktopAlert(spec: DesktopAlertSpec): boolean {
  const api = notificationApi();
  if (!api || !desktopAlertsActive()) return false;
  const dedupe = alertTag(spec.key);
  sharedChannel();
  if (raised.has(dedupe)) return false;
  raised.add(dedupe);
  try {
    sharedChannel()?.postMessage(dedupe);
  } catch {
    // Another tab may then raise its own copy; the tag still replaces it in Chrome/Edge.
  }
  const options: AlertOptions = {
    body: spec.body,
    tag: alertTag(spec.replaceKey ?? spec.key),
    // A NEW event under a tag already on screen must alert again, not update silently.
    renotify: true,
    // Stay until dismissed where the browser supports it (Chrome, Edge; not Safari).
    requireInteraction: true,
  };
  try {
    const n = new api(spec.title, options);
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // Focus refused: the click still closes the pop-up and navigates.
      }
      n.close();
      spec.onClick?.();
    };
    return true;
  } catch {
    // A browser that refuses page notifications at construction time.
    return false;
  }
}

// ── a 401 while hidden (item 7) ─────────────────────────────────────────────

let pendingSignIn: (() => void) | null = null;
/** True while the checkout watch is polling in a hidden window (alerts on, a non-silent preference). */
let hiddenWatchActive = false;

/** The checkout watch reports whether it keeps polling when hidden. */
export function setHiddenWatchActive(active: boolean): void {
  hiddenWatchActive = active;
}
let onVisibleForSignIn: (() => void) | null = null;
let resetLatchFn: (() => void) | null = null;

/**
 * Called by the app's 401 reaction. When this window is HIDDEN and desktop
 * alerts are on, the full-page redirect to sign-in is held until the person
 * comes back to the window: redirecting a minimised window would unload the
 * page, and with it every checkout alert, silently. Returns true when the
 * redirect was deferred (the checkout watch raises the one "signed out"
 * pop-up); false means "redirect now, as always".
 *
 * @param run         the normal reaction (toast + redirect), run on return
 * @param resetLatch  re-arms the 401 latch if the session recovers meanwhile
 */
export function deferSignInWhileHidden(run: () => void, resetLatch: () => void): boolean {
  if (typeof document === "undefined" || document.visibilityState !== "hidden") return false;
  // Only when the watch is really polling hidden: otherwise no "signed out"
  // pop-up would ever come, and holding the redirect would just be silence.
  if (!desktopAlertsActive() || !hiddenWatchActive) return false;
  if (pendingSignIn) return true;
  pendingSignIn = run;
  resetLatchFn = resetLatch;
  onVisibleForSignIn = () => {
    if (document.visibilityState === "hidden") return;
    const go = pendingSignIn;
    cancelDeferredSignIn({ resetLatch: false });
    go?.();
  };
  document.addEventListener("visibilitychange", onVisibleForSignIn);
  return true;
}

/**
 * A poll succeeded again (the person signed in from another tab): forget the
 * held redirect, and re-arm the 401 latch so a LATER expiry is noticed.
 */
export function cancelDeferredSignIn({ resetLatch = true }: { resetLatch?: boolean } = {}): void {
  if (onVisibleForSignIn) document.removeEventListener("visibilitychange", onVisibleForSignIn);
  const hadPending = pendingSignIn !== null;
  const reset = resetLatchFn;
  pendingSignIn = null;
  onVisibleForSignIn = null;
  resetLatchFn = null;
  if (resetLatch && hadPending) reset?.();
}

/** Whether a sign-in redirect is being held (for tests and the watch). */
export function signInDeferred(): boolean {
  return pendingSignIn !== null;
}
