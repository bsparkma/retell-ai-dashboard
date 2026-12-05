/**
 * CB-P2 — Admin → Office settings → "Office logo" (pages/admin/OfficeLogoPanel.tsx).
 *
 * The REAL api clients run against a stubbed fetch, so these pin the URLs:
 *   - the list comes through the practice's door, never naming a tenant;
 *   - an upload is ONE multipart POST of the file to ?office=<that office>;
 *   - replace shows the new logo; remove shows "No logo" again;
 *   - a refusal shows the server's sentence and claims nothing;
 *   - storage not set up: said, and no upload is offered.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import OfficeLogoPanel from "@/pages/admin/OfficeLogoPanel";

(globalThis as Record<string, unknown>).React = React;

type Logo = { logoId: string; contentType: string; byteSize: number; updatedAt: string; updatedBy: string };
const logo = (n: number, contentType = "image/png"): Logo => ({
  logoId: `0000000${n}-0000-4000-8000-000000000000`,
  contentType,
  byteSize: 1200 + n,
  updatedAt: "2026-12-05T12:00:00.000Z",
  updatedBy: "manager@example.test",
});

let calls: Array<{ method: string; path: string; body: unknown }>;
let server: { storageConfigured: boolean; logos: Record<string, Logo | null>; refuse: { status: number; code: string; error: string } | null };
let nextLogo: number;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  calls = [];
  nextLogo = 1;
  server = { storageConfigured: true, logos: { roland: null, valley: null }, refuse: null };
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:logo"), revokeObjectURL: vi.fn() }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ method, path: url.pathname + url.search, body: init?.body });
      const office = url.searchParams.get("office") ?? "";
      if (url.pathname === "/api/admin/office-settings/office-logos" && method === "GET") {
        return json({ success: true, storageConfigured: server.storageConfigured, offices: Object.entries(server.logos).map(([o, l]) => ({ office: o, logo: l })) });
      }
      if (url.pathname === "/api/admin/office-settings/office-logos/image") {
        return new Response(new Uint8Array([0x89, 0x50]), { status: 200, headers: { "Content-Type": "image/png" } });
      }
      if (url.pathname === "/api/admin/office-settings/office-logos" && method === "POST") {
        if (server.refuse) return json({ success: false, error: server.refuse.error, code: server.refuse.code }, server.refuse.status);
        server.logos[office] = logo(nextLogo++);
        return json({ success: true, office, logo: server.logos[office] }, 201);
      }
      if (url.pathname === "/api/admin/office-settings/office-logos/remove" && method === "POST") {
        server.logos[office] = null;
        return json({ success: true, office, logo: null });
      }
      return json({ success: false, error: "not stubbed" }, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function pick(office: string, file: File) {
  fireEvent.change(screen.getByTestId(`office-logo-input-${office}`), { target: { files: [file] } });
}
const pngFile = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "logo.png", { type: "image/png" });

describe("Office logo card", () => {
  it("lists each office through the practice's door, with no logo shown as the office name", async () => {
    render(<OfficeLogoPanel />);
    expect(await screen.findByTestId("office-logo-none-roland")).toBeTruthy();
    expect(screen.getByTestId("office-logo-none-valley")).toBeTruthy();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /api/admin/office-settings/office-logos"]);
    expect(calls.some((c) => /tenant|\/platform\//.test(c.path))).toBe(false);
  });

  it("uploads one multipart file to that office, then replaces it, then removes it", async () => {
    render(<OfficeLogoPanel />);
    await screen.findByTestId("office-logo-none-roland");
    pick("roland", pngFile());
    expect(await screen.findByTestId("office-logo-preview-roland")).toBeTruthy();
    const up = calls.find((c) => c.method === "POST");
    expect(up?.path).toBe("/api/admin/office-settings/office-logos?office=roland");
    expect(up?.body).toBeInstanceOf(FormData);
    expect([...(up?.body as FormData).keys()]).toEqual(["file"]);
    expect(calls.some((c) => c.path === "/api/admin/office-settings/office-logos/image?office=roland")).toBe(true);
    expect(screen.getByTestId("office-logo-none-valley")).toBeTruthy();
    expect(screen.getByText("Replace logo")).toBeTruthy();

    // Replace: a second upload to the same office.
    pick("roland", pngFile());
    await waitFor(() => expect(calls.filter((c) => c.method === "POST" && c.path.endsWith("office-logos?office=roland"))).toHaveLength(2));
    expect(server.logos.roland?.logoId).toBe(logo(2).logoId);

    fireEvent.click(screen.getByTestId("office-logo-remove-roland"));
    expect(await screen.findByTestId("office-logo-none-roland")).toBeTruthy();
    const removed = calls.find((c) => c.path === "/api/admin/office-settings/office-logos/remove?office=roland");
    expect(removed?.method).toBe("POST");
    expect(JSON.parse(String(removed?.body))).toEqual({});
  });

  it("shows the server's refusal and claims nothing", async () => {
    server.refuse = { status: 415, code: "OFFICE_LOGO_TYPE_NOT_ALLOWED", error: "A logo must be a PNG, JPEG or WEBP image (not SVG)." };
    render(<OfficeLogoPanel />);
    await screen.findByTestId("office-logo-none-valley");
    pick("valley", new File(["<svg/>"], "logo.png", { type: "image/png" }));
    expect((await screen.findByTestId("office-logo-error-valley")).textContent).toContain("not SVG");
    expect(screen.getByTestId("office-logo-none-valley")).toBeTruthy();
  });

  it("refuses a file over 500 KB before sending it", async () => {
    render(<OfficeLogoPanel />);
    await screen.findByTestId("office-logo-none-roland");
    pick("roland", new File([new Uint8Array(500 * 1024 + 1)], "big.png", { type: "image/png" }));
    expect((await screen.findByTestId("office-logo-error-roland")).textContent).toContain("500 KB");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("storage not set up: says so, and the upload control is disabled", async () => {
    server.storageConfigured = false;
    render(<OfficeLogoPanel />);
    expect(await screen.findByTestId("office-logo-unavailable")).toBeTruthy();
    expect((screen.getByTestId("office-logo-input-roland") as HTMLInputElement).disabled).toBe(true);
  });
});
