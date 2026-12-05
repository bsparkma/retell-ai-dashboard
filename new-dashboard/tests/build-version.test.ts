/**
 * fix/spa-new-version-reload — the build id the bundle carries and the one
 * version.json publishes are the SAME value, from the real vite.config.ts.
 * A production build gets an id; the dev server gets none.
 */
import { describe, expect, it } from "vitest";
import type { Plugin, UserConfig } from "vite";

import viteConfig from "../vite.config";
import { VERSION_FILE, careinVersionJson, resolveBuildId, versionJsonSource } from "../buildVersion";

type ConfigFn = (env: { command: "build" | "serve"; mode: string }) => UserConfig;

function emitted(plugin: Plugin): { fileName: string; source: string }[] {
  const out: { fileName: string; source: string }[] = [];
  const hook = plugin.generateBundle;
  const fn = typeof hook === "function" ? hook : hook?.handler;
  if (!fn) throw new Error("plugin has no generateBundle");
  const ctx = {
    emitFile(file: { type: string; fileName: string; source: string }) {
      out.push({ fileName: file.fileName, source: file.source });
      return "ref";
    },
  };
  (fn as unknown as (this: typeof ctx) => void).call(ctx);
  return out;
}

function versionPlugin(config: UserConfig): Plugin {
  const plugin = (config.plugins ?? [])
    .flat()
    .find((p): p is Plugin => !!p && typeof p === "object" && "name" in p && p.name === "carein-version-json");
  if (!plugin) throw new Error("carein-version-json plugin not registered");
  return plugin;
}

describe("build id: bundle and version.json agree", () => {
  it("a production build defines a non-empty id and emits version.json with that same id", () => {
    const config = (viteConfig as unknown as ConfigFn)({ command: "build", mode: "production" });
    const defined = JSON.parse(String(config.define?.__CAREIN_BUILD_ID__)) as string;
    expect(defined).not.toBe("");
    const files = emitted(versionPlugin(config));
    expect(files).toHaveLength(1);
    expect(files[0].fileName).toBe(VERSION_FILE);
    expect(JSON.parse(files[0].source)).toEqual({ buildId: defined });
  });

  it("the dev server gets no id, and the plugin is build-only", () => {
    const config = (viteConfig as unknown as ConfigFn)({ command: "serve", mode: "development" });
    expect(JSON.parse(String(config.define?.__CAREIN_BUILD_ID__))).toBe("");
    expect(versionPlugin(config).apply).toBe("build");
  });

  it("each build gets its own id; CAREIN_BUILD_ID wins when a pipeline sets it", () => {
    const a = resolveBuildId({}, new Date("2026-12-04T15:00:00.000Z"));
    const b = resolveBuildId({}, new Date("2026-12-04T15:00:00.000Z"));
    expect(a).toMatch(/^20261204T150000Z-[a-z0-9]+$/);
    expect(a).not.toBe(b);
    expect(resolveBuildId({ CAREIN_BUILD_ID: " abc1234 " })).toBe("abc1234");
    expect(resolveBuildId({ CAREIN_BUILD_ID: "  " })).not.toBe("");
  });

  it("version.json is plain JSON naming the id", () => {
    expect(versionJsonSource("x-1")).toBe('{"buildId":"x-1"}\n');
    expect(emitted(careinVersionJson("x-1"))[0].source).toBe('{"buildId":"x-1"}\n');
  });
});
