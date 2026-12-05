/**
 * fix/spa-new-version-reload — WHERE the "new version is ready" banner is drawn,
 * on the REAL DashboardLayout: every module's pages and the chrome-free module
 * hub get it; the patient-facing presentation (/tc/present) deliberately does not.
 *
 * The banner itself is replaced by a marker here (its behaviour is pinned in
 * new-version-banner.test.tsx); this file only asks "is it mounted?".
 * No PHI anywhere in this file.
 */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Router as WouterRouter } from "wouter";
import { memoryLocation } from "wouter/memory-location";

(globalThis as Record<string, unknown>).React = React;

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

vi.mock("@/components/NewVersionBanner", () => ({
  NewVersionBanner: () => <div data-testid="new-version-banner-mounted" />,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }),
  Toaster: () => null,
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/auth")>();
  const { ACTIONS } = await import("@/lib/permissions");
  return {
    ...real,
    login: vi.fn(),
    logout: vi.fn(),
    fetchCurrentUser: vi.fn(async () => ({
      name: "Test User",
      email: "admin@carein.ai",
      tenantId: "tid",
      // Voice only: no TC watches start, so nothing else is polled here.
      tenant: { slug: "carein", displayName: "CareIN Dental LLC", modules: ["voice"] },
      role: "admin",
      isSuperAdmin: false,
      permissions: [...ACTIONS],
    })),
  };
});

vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...real,
    api: { ...real.api, getHealth: vi.fn(() => new Promise(() => {})), getAdminHealth: vi.fn(() => new Promise(() => {})) },
  };
});

vi.mock("@/contexts/OfficeContext", () => ({
  ALL_OFFICES: "all",
  OfficeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useOffice: () => ({
    offices: [
      { officeId: "roland", officeName: "Roland" },
      { officeId: "valley", officeName: "Valley Fort Smith" },
    ],
    office: "roland",
    setOffice: () => {},
    selected: null,
    loading: false,
    error: null,
    reload: () => {},
  }),
}));

import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ModuleProvider } from "@/contexts/ModuleContext";
import { SlotMarkersProvider } from "@/features/slotMarkers";
import { TooltipProvider } from "@/components/ui/tooltip";
import RequireAuth from "@/components/RequireAuth";
import DashboardLayout from "@/components/DashboardLayout";

function renderShell(path: string) {
  const { hook } = memoryLocation({ path, static: true });
  return render(
    <WouterRouter hook={hook}>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <AuthProvider>
            <RequireAuth>
              <ModuleProvider>
                <SlotMarkersProvider>
                  <DashboardLayout>
                    <div data-testid="page">page</div>
                  </DashboardLayout>
                </SlotMarkersProvider>
              </ModuleProvider>
            </RequireAuth>
          </AuthProvider>
        </TooltipProvider>
      </ThemeProvider>
    </WouterRouter>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the new-version banner is in the shared layout", () => {
  it.each([
    "/calls",
    "/tc",
    "/tc/cases/case-1",
    "/hyg/day",
    "/rcm",
    "/admin",
    "/platform",
  ])("is mounted on %s", async (path) => {
    renderShell(path);
    await screen.findByTestId("page");
    expect(screen.getByTestId("new-version-banner-mounted")).toBeTruthy();
  });

  it("is mounted on the chrome-free module hub (/home)", async () => {
    renderShell("/home");
    await screen.findByTestId("page");
    expect(screen.getByTestId("new-version-banner-mounted")).toBeTruthy();
  });

  it("is NOT mounted on the patient-facing presentation (/tc/present/:caseId)", async () => {
    renderShell("/tc/present/case-1");
    await screen.findByTestId("page");
    expect(screen.queryByTestId("new-version-banner-mounted")).toBeNull();
  });
});
