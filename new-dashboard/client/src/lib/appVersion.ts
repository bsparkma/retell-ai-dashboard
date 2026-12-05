/**
 * "Is the server now serving a newer build than this tab is running?"
 *
 * Staff keep CareIN open all day, and a tab keeps running the JavaScript it
 * loaded until somebody reloads it. After a release that changed a response
 * shape, an old tab can no longer read what the server sends back. So:
 *
 *   - every production build bakes its id into the bundle (`__CAREIN_BUILD_ID__`,
 *     defined by vite.config.ts) and writes the same id to /version.json
 *     (new-dashboard/buildVersion.ts);
 *   - Caddy serves /version.json (and index.html) with Cache-Control: no-cache;
 *   - the open tab re-reads /version.json when the person comes back to it, and
 *     at most every few minutes otherwise (useNewVersionAvailable), and when the
 *     ids differ it OFFERS a reload. It never reloads on its own — a hygienist
 *     may be mid-visit with an unsaved edit.
 *
 * The dev server and the test runner have no id ("") and never check.
 * A failed check (offline, 404, garbage) is silence, not an error: try later.
 */

declare const __CAREIN_BUILD_ID__: string | undefined;

/** This bundle's build id; "" outside a production build. */
export const BUILD_ID: string =
  typeof __CAREIN_BUILD_ID__ === "string" ? __CAREIN_BUILD_ID__ : "";

export const VERSION_URL = "/version.json";

/** The background cadence while the tab is visible. */
export const VERSION_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Coming back to the tab checks at once, but not more than once per this gap:
 * `focus` and `visibilitychange` usually fire together, and somebody flipping
 * between windows should not turn into a request per flip.
 */
export const VERSION_CHECK_MIN_GAP_MS = 30 * 1000;

/**
 * A check that has not answered by now is given up (silently) so the next one
 * can run — a request that never settles must not stop the checking for good.
 */
export const VERSION_CHECK_TIMEOUT_MS = 10 * 1000;

/**
 * The build id the server is publishing right now, or null when it cannot be
 * read (offline, not found, not JSON, no id, or no answer within
 * VERSION_CHECK_TIMEOUT_MS). Never throws.
 */
export async function fetchPublishedBuildId(): Promise<string | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, VERSION_CHECK_TIMEOUT_MS);
  });
  const read = (async (): Promise<string | null> => {
    try {
      const res = await globalThis.fetch(VERSION_URL, {
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const body: unknown = await res.json();
      if (!body || typeof body !== "object" || !("buildId" in body)) return null;
      const id: unknown = (body as { buildId: unknown }).buildId;
      return typeof id === "string" && id.trim() !== "" ? id : null;
    } catch {
      return null;
    }
  })();
  // Race the read against the timer as well as aborting it: a fetch that
  // ignores the signal still cannot hold the check open.
  try {
    return await Promise.race([read, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * "A new version was detected" — kept for the life of the page, not of one
 * component. DashboardLayout mounts the banner in more than one branch (the
 * module hub and the main shell), so moving between them remounts it; this
 * flag is what keeps the banner up across that navigation. Only a reload
 * clears it, which is exactly when it stops being true.
 */
let newVersionDetected = false;

export function isNewVersionDetected(): boolean {
  return newVersionDetected;
}

export function markNewVersionDetected(): void {
  newVersionDetected = true;
}

/** Tests only: forget a detection between test cases. */
export function resetNewVersionDetectedForTests(): void {
  newVersionDetected = false;
}
