/**
 * CO-8 — Settings → Notifications → "Desktop alerts on this computer".
 *
 * On / Off for THIS browser on THIS computer (the browser's permission plus
 * one local true/false switch), the current state in plain words, and "Send a
 * test alert". The browser's permission is asked for ONLY from the On click.
 * Desktop alerts follow the person's Checkout arrivals preference above: Badge
 * only never pops up.
 */
import { useState } from "react";
import { BellRing, MonitorSmartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  raiseDesktopAlert,
  turnDesktopAlertsOff,
  turnDesktopAlertsOn,
  useDesktopAlertState,
  type DesktopAlertState,
} from "@/features/tc/notifications/desktopAlerts";

export const DESKTOP_TEST_ALERT_BODY = "This is a test alert from CareIN.";

const STATE_WORDS: Record<DesktopAlertState, string> = {
  on: "On",
  off: "Off",
  blocked: "Blocked by the browser",
  unsupported: "Not supported in this browser",
};

export function DesktopAlertsSetting() {
  const state = useDesktopAlertState();
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState<boolean | null>(null);

  const turnOn = async () => {
    setBusy(true);
    setTested(null);
    try {
      await turnDesktopAlertsOn();
    } finally {
      setBusy(false);
    }
  };

  const sendTest = () => {
    setTested(
      raiseDesktopAlert({
        title: "CareIN Checkout",
        body: DESKTOP_TEST_ALERT_BODY,
        // Each press is its own test, so a second press shows again.
        key: `test:${Date.now()}`,
        replaceKey: "test",
      }),
    );
  };

  return (
    <div className="rounded-lg border border-border p-3 space-y-2" data-testid="tc-desktop-alerts">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <MonitorSmartphone className="w-4 h-4" aria-hidden /> Desktop alerts on this computer
          </p>
          <p className="text-xs text-muted-foreground" data-testid="tc-desktop-alerts-state" data-state={state}>
            Now: {STATE_WORDS[state]}
          </p>
        </div>
        {state !== "unsupported" && (
          <div className="flex items-center gap-2" role="group" aria-label="Desktop alerts on this computer">
            <Button
              size="sm"
              variant={state === "on" ? "default" : "outline"}
              disabled={busy || state === "blocked"}
              aria-pressed={state === "on"}
              onClick={() => void turnOn()}
              data-testid="tc-desktop-alerts-on"
            >
              On
            </Button>
            <Button
              size="sm"
              variant={state === "on" ? "outline" : "default"}
              disabled={busy || state === "blocked"}
              aria-pressed={state !== "on"}
              onClick={() => {
                setTested(null);
                turnDesktopAlertsOff();
              }}
              data-testid="tc-desktop-alerts-off"
            >
              Off
            </Button>
          </div>
        )}
      </div>

      {state === "blocked" && (
        <p className="text-xs text-amber-800 dark:text-amber-300" data-testid="tc-desktop-alerts-blocked-help">
          To allow them, click the lock or site icon beside the address bar, set Notifications to Allow, then reload
          CareIN and turn this on.
        </p>
      )}
      {state === "unsupported" && (
        <p className="text-xs text-muted-foreground" data-testid="tc-desktop-alerts-unsupported-help">
          Use Chrome or Edge on Windows, or Chrome, Edge or Safari on a Mac.
        </p>
      )}

      <ul className="text-xs text-muted-foreground list-disc pl-5 space-y-0.5">
        <li>A pop-up on this computer when a patient is headed to checkout, or hygiene sends a message.</li>
        <li>CareIN must be open on this computer. It can be minimised.</li>
        <li>Alerts never show a patient&apos;s name.</li>
        <li>They follow your Checkout arrivals choice above: Badge only never pops up.</li>
      </ul>

      {state === "on" && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={sendTest} data-testid="tc-desktop-alerts-test">
            <BellRing className="w-4 h-4" aria-hidden /> Send a test alert
          </Button>
          {tested === false && (
            <span className="text-xs text-amber-800 dark:text-amber-300" data-testid="tc-desktop-alerts-test-failed">
              The browser did not show it. Check that this computer allows notifications from your browser.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
