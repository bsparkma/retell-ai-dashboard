/**
 * CO-8 — the unread count in the tab title ("(2) CareIN") while any checkout
 * arrival or hygiene-message line is unacknowledged, so a person scanning a
 * row of tabs (or the taskbar) sees it. The title is restored exactly when the
 * count reaches zero. A COUNT only: never a name.
 *
 * navigator.setAppBadge / clearAppBadge are used where they exist (Chrome and
 * Edge 81+ on Windows/macOS; Safari 17+ only for an installed web app) and
 * ignored where they don't.
 */
import { useEffect, useRef } from "react";

type BadgeNavigator = Navigator & {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** "(n) title", or the title itself for zero. A leading "(n) " already there is replaced, not stacked. */
export function titleWithCount(base: string, count: number): string {
  const bare = base.replace(/^\(\d+\) /, "");
  return count > 0 ? `(${count}) ${bare}` : bare;
}

function setBadge(count: number): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as BadgeNavigator;
  try {
    const p = count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.();
    // A refusal (no installed app, no permission) is not worth surfacing.
    void p?.catch(() => undefined);
  } catch {
    // Not supported here.
  }
}

export function useUnreadTitle(count: number): void {
  /** The title before this hook first prefixed it; null while nothing is prefixed. */
  const original = useRef<string | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (count > 0) {
      if (original.current === null) original.current = document.title;
      document.title = titleWithCount(original.current, count);
    } else if (original.current !== null) {
      document.title = original.current;
      original.current = null;
    }
    setBadge(count);
  }, [count]);

  // Leaving the shell restores the title too.
  useEffect(
    () => () => {
      if (original.current !== null && typeof document !== "undefined") {
        document.title = original.current;
        original.current = null;
      }
    },
    [],
  );
}
