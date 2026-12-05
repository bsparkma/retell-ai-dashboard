/**
 * The SPA's build id, and the `version.json` that publishes it.
 *
 * A browser tab keeps running the JavaScript it loaded until somebody reloads
 * it, and staff keep CareIN open all day. So every production build gets an id,
 * the bundle carries it (as `__CAREIN_BUILD_ID__`, see vite.config.ts), and the
 * same id is written to `dist/public/version.json`. A running tab compares the
 * two (client/src/lib/appVersion.ts) and offers a reload when they differ.
 *
 * Where the id comes from: the caddy image is built by `az acr build` with
 * `.git` excluded from the build context and no build args, so the git sha is
 * not visible inside the build. A build timestamp plus a short random suffix is
 * unique per image build, which is exactly the property needed — "is the server
 * now serving a different build than this tab?". `CAREIN_BUILD_ID`, when set in
 * the build environment, wins (so a pipeline can stamp a sha later without a
 * code change; nothing sets it today).
 *
 * The dev server (`vite`) gets NO id, and no id means the app never checks.
 */
import type { Plugin } from "vite";

export const VERSION_FILE = "version.json";

export function resolveBuildId(env: Record<string, string | undefined> = process.env, now: Date = new Date()): string {
  const fromEnv = env.CAREIN_BUILD_ID?.trim();
  if (fromEnv) return fromEnv;
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${stamp}-${suffix}`;
}

export function versionJsonSource(buildId: string): string {
  return `${JSON.stringify({ buildId })}\n`;
}

/** Emits version.json into the build output. Build only — never the dev server. */
export function careinVersionJson(buildId: string): Plugin {
  return {
    name: "carein-version-json",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: VERSION_FILE, source: versionJsonSource(buildId) });
    },
  };
}
