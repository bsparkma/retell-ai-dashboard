import { useEffect, useState } from "react";

import {
  BUILD_ID,
  VERSION_CHECK_INTERVAL_MS,
  VERSION_CHECK_MIN_GAP_MS,
  fetchPublishedBuildId,
  isNewVersionDetected,
  markNewVersionDetected,
} from "@/lib/appVersion";

/**
 * True once the server publishes a build id different from `buildId` (this
 * bundle's, by default). See lib/appVersion.ts for the why.
 *
 * When it checks:
 *   - when the person comes back to the tab (window `focus`, or the document
 *     becoming visible again), at most once per VERSION_CHECK_MIN_GAP_MS;
 *   - every VERSION_CHECK_INTERVAL_MS while the tab is visible (a hidden tab is
 *     skipped — it is checked the moment it is looked at again);
 *   - never with an empty `buildId` (dev server, tests).
 *
 * Once true it stays true and stops checking — for the whole page, not just
 * this component: the detection lives in a module-level flag
 * (lib/appVersion.ts), so a banner remounted by navigation starts out shown.
 * It only ever reports; reloading is the person's decision.
 */
export function useNewVersionAvailable(buildId: string = BUILD_ID): boolean {
  const [available, setAvailable] = useState(() => buildId !== "" && isNewVersionDetected());

  useEffect(() => {
    if (!buildId || available) return;
    let cancelled = false;
    let inFlight = false;
    let lastCheckAt: number | null = null;

    const check = async () => {
      if (inFlight) return;
      const now = Date.now();
      if (lastCheckAt !== null && now - lastCheckAt < VERSION_CHECK_MIN_GAP_MS) return;
      lastCheckAt = now;
      inFlight = true;
      const published = await fetchPublishedBuildId();
      inFlight = false;
      if (published !== null && published !== buildId) {
        markNewVersionDetected();
        if (!cancelled) setAvailable(true);
      }
    };

    const isHidden = () =>
      typeof document !== "undefined" && document.visibilityState === "hidden";
    const onReturn = () => {
      if (isHidden()) return;
      void check();
    };
    const timer = window.setInterval(() => {
      if (isHidden()) return;
      void check();
    }, VERSION_CHECK_INTERVAL_MS);

    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [buildId, available]);

  return available;
}
