/**
 * "A new version of CareIN is ready. Reload to update."
 *
 * Calm and persistent: it appears when the server is serving a different build
 * than this tab is running (useNewVersionAvailable), stays until the person
 * reloads, and never reloads by itself — whoever is on the page may have an
 * unsaved edit. DashboardLayout draws it on every page except the
 * patient-facing presentation (/tc/present).
 */
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useNewVersionAvailable } from "@/hooks/useNewVersionAvailable";
import { BUILD_ID } from "@/lib/appVersion";

function reloadPage(): void {
  window.location.reload();
}

export function NewVersionBanner({
  buildId = BUILD_ID,
  onReload = reloadPage,
}: {
  /** This bundle's build id; "" (dev, tests) never checks. */
  buildId?: string;
  /** Only ever called from the button. */
  onReload?: () => void;
}) {
  const available = useNewVersionAvailable(buildId);
  if (!available) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex-shrink-0 border-b border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100"
      data-testid="new-version-banner"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2">
        <RefreshCw className="h-4 w-4 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 text-sm">A new version of CareIN is ready. Reload to update.</p>
        <Button size="sm" className="h-8 gap-1.5" onClick={() => onReload()} data-testid="new-version-reload">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Reload
        </Button>
      </div>
    </div>
  );
}
