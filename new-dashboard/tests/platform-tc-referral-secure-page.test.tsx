/**
 * SP-1a: the secure referral page switch, beside the other referral switches.
 *
 *   - its own endpoint and setting, default off, per office;
 *   - described in the one plain sentence;
 *   - turning ON asks first; turning OFF is instant;
 *   - an env break-glass forcing an office off is said out loud;
 *   - the Platform page and the practice's Office settings both draw it,
 *     right after the patient email switch.
 */
import * as React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { TcReferralsSwitchState } from "@/lib/api";

(globalThis as Record<string, unknown>).React = React;
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver ??= ResizeObserverStub;

const state = vi.hoisted(() => ({
  view: null as TcReferralsSwitchState | null,
  sets: [] as [string, boolean][],
  otherCalls: 0,
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

function office(o: string, enabled: boolean, source: "env" | "db" | "default" = "db") {
  return {
    office: o,
    enabled,
    source,
    policyKnown: true,
    envValue: source === "env" ? false : null,
    settingKey: "tc_referral_secure_page_enabled",
    envVar: `TC_REFERRAL_SECURE_PAGE_ENABLED_${o.toUpperCase()}`,
    updatedAt: null,
    updatedBy: null,
  };
}

vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...real,
    api: {
      ...real.api,
      getTcReferralSecurePageOffices: vi.fn(async () => state.view),
      setTcReferralSecurePageOfficeEnabled: vi.fn(async (o: string, enabled: boolean) => {
        state.sets.push([o, enabled]);
        state.view = {
          ...(state.view as TcReferralsSwitchState),
          offices: (state.view as TcReferralsSwitchState).offices.map((x) =>
            x.office === o ? { ...x, enabled, source: "db" as const } : x,
          ),
        };
        return state.view;
      }),
      setTcReferralEmailOfficeEnabled: vi.fn(async () => {
        state.otherCalls += 1;
        return state.view;
      }),
      setTcReferralPatientEmailOfficeEnabled: vi.fn(async () => {
        state.otherCalls += 1;
        return state.view;
      }),
    },
  };
});

import { REFERRAL_SECURE_PAGE_SENTENCE, TcReferralSecurePagePanel } from "@/pages/platform/TcReferralsPanel";

beforeEach(() => {
  state.view = {
    offices: [office("roland", false, "default"), office("valley", true)],
    settingKey: "tc_referral_secure_page_enabled",
    controlPlaneError: null,
  };
  state.sets = [];
  state.otherCalls = 0;
});
afterEach(() => cleanup());

describe("TC secure referral page switch panel", () => {
  it("lists the real offices, default off, and says what it does in one plain sentence", async () => {
    render(<TcReferralSecurePagePanel />);
    expect((await screen.findByTestId("tc-referral-secure-page-office-roland")).textContent).toMatch(/Default \(off\)/);
    expect(screen.getByTestId("tc-referral-secure-page-office-valley")).toBeTruthy();
    expect(screen.queryByTestId("tc-referral-secure-page-office-unknown")).toBeNull();
    expect(REFERRAL_SECURE_PAGE_SENTENCE).toBe(
      "Specialists open referrals on a secure page with an emailed code, instead of receiving the letter and files by email.",
    );
    expect(screen.getByTestId("tc-referral-secure-page-panel").textContent).toContain(REFERRAL_SECURE_PAGE_SENTENCE);
  });

  it("turning ON asks first, then shows the server's answer — and touches no other switch", async () => {
    render(<TcReferralSecurePagePanel />);
    fireEvent.click(await screen.findByTestId("tc-referral-secure-page-switch-roland"));
    expect(state.sets).toEqual([]);
    fireEvent.click(await screen.findByTestId("tc-referral-secure-page-confirm-on"));
    await waitFor(() => expect(state.sets).toEqual([["roland", true]]));
    await waitFor(() =>
      expect(screen.getByTestId("tc-referral-secure-page-switch-roland").getAttribute("aria-checked")).toBe("true"),
    );
    expect(state.otherCalls).toBe(0);
  });

  it("turning OFF is instant — no confirmation", async () => {
    render(<TcReferralSecurePagePanel />);
    fireEvent.click(await screen.findByTestId("tc-referral-secure-page-switch-valley"));
    await waitFor(() => expect(state.sets).toEqual([["valley", false]]));
    expect(screen.queryByTestId("tc-referral-secure-page-confirm-on")).toBeNull();
  });

  it("an env break-glass forcing an office off is said out loud", async () => {
    state.view = { ...(state.view as TcReferralsSwitchState), offices: [office("roland", false, "env")] };
    render(<TcReferralSecurePagePanel />);
    expect((await screen.findByTestId("tc-referral-secure-page-office-roland")).textContent).toMatch(
      /TC_REFERRAL_SECURE_PAGE_ENABLED_ROLAND=false is forcing this office OFF/,
    );
  });

  it("both doors draw it right after the patient email switch", () => {
    for (const [file, patient, secure] of [
      ["../client/src/pages/Platform.tsx", "<TcReferralPatientEmailPanel />", "<TcReferralSecurePagePanel />"],
      [
        "../client/src/pages/AdminOfficeSettings.tsx",
        '<TcReferralPatientEmailPanel door="admin" />',
        '<TcReferralSecurePagePanel door="admin" />',
      ],
    ]) {
      const src = readFileSync(resolve(__dirname, file), "utf8");
      const a = src.indexOf(patient);
      const b = src.indexOf(secure);
      expect(a, file).toBeGreaterThan(-1);
      expect(b, file).toBeGreaterThan(a);
      expect(src.slice(a, b)).not.toMatch(/<\/TabsContent>|<\/>/);
    }
  });
});
