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
 * The build id the server is publishing right now, or null when it cannot be
 * read (offline, not found, not JSON, no id). Never throws.
 */
export async function fetchPublishedBuildId(): Promise<string | null> {
  try {
    const res = await globalThis.fetch(VERSION_URL, {
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    if (!body || typeof body !== "object" || !("buildId" in body)) return null;
    const id: unknown = (body as { buildId: unknown }).buildId;
    return typeof id === "string" && id.trim() !== "" ? id : null;
  } catch {
    return null;
  }
}
