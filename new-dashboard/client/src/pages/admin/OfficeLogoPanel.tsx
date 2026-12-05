/**
 * (CB-P2) Admin → Office settings → "Office logo": the image shown at the top
 * of the patient's treatment plan page, one per office. Upload, replace and
 * remove; the preview is the stored bytes, fetched with the usual auth.
 *
 * Every rule the card appears to follow is the server's: the type is decided
 * from the file's bytes (PNG, JPEG or WEBP — never SVG), the size cap, the
 * office (one of this practice's), and the admin gate. What the card shows
 * after a change is what the server read back.
 */
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ImagePlus, Loader2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { tcErrorMessage } from "@/features/tc/api";
import {
  fetchOfficeLogoUrl,
  getOfficeLogos,
  officeLogoFileProblem,
  removeOfficeLogo,
  uploadOfficeLogo,
} from "@/features/tc/officeLogoApi";
import type { TcOfficeLogo, TcOfficeLogosResponse } from "@shared/tc/officeLogo";
import type { OfficeId } from "@shared/tc/contract";

const OFFICE_LABELS: Record<string, string> = { roland: "Roland", valley: "Riley (valley)" };

function OfficeLogoRow({
  office,
  logo,
  storageConfigured,
  onChanged,
}: {
  office: string;
  logo: TcOfficeLogo | null;
  storageConfigured: boolean;
  onChanged: (office: string, logo: TcOfficeLogo | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const logoId = logo?.logoId ?? null;

  useEffect(() => {
    if (!logoId) {
      setPreviewUrl(null);
      return undefined;
    }
    let url: string | null = null;
    let live = true;
    fetchOfficeLogoUrl(office as OfficeId)
      .then((u) => {
        url = u;
        if (live) setPreviewUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (live) setPreviewUrl(null);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [office, logoId]);

  const onFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    const problem = officeLogoFileProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      onChanged(office, await uploadOfficeLogo(office as OfficeId, file));
    } catch (e) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async () => {
    setError(null);
    setBusy(true);
    try {
      onChanged(office, await removeOfficeLogo(office as OfficeId));
    } catch (e) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const canUpload = storageConfigured && !busy;
  return (
    <div className="flex flex-wrap items-center gap-3 p-3" data-testid={`office-logo-${office}`}>
      <div className="w-32 shrink-0">
        <p className="text-sm font-medium text-foreground">{OFFICE_LABELS[office] ?? office}</p>
      </div>
      <div className="flex h-14 w-44 items-center justify-center rounded-md border border-dashed border-border bg-muted/30">
        {logo && previewUrl ? (
          <img src={previewUrl} alt={`${OFFICE_LABELS[office] ?? office} logo`} className="max-h-12 max-w-40 object-contain" data-testid={`office-logo-preview-${office}`} />
        ) : logo ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          <span className="px-2 text-center text-xs text-muted-foreground" data-testid={`office-logo-none-${office}`}>
            No logo — the page shows the office name
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={`inline-flex ${canUpload ? "cursor-pointer" : "pointer-events-none opacity-50"}`}>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={!canUpload}
            onChange={(e) => {
              void onFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
            data-testid={`office-logo-input-${office}`}
          />
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            {logo ? "Replace logo" : "Upload logo"}
          </span>
        </label>
        {logo ? (
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5 text-xs"
            disabled={busy}
            onClick={() => void onRemove()}
            data-testid={`office-logo-remove-${office}`}
          >
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="w-full text-xs text-red-700 dark:text-red-300" data-testid={`office-logo-error-${office}`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The card: every office of the practice. */
export default function OfficeLogoPanel() {
  const [state, setState] = useState<TcOfficeLogosResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setState(await getOfficeLogos());
    } catch (e) {
      setError(tcErrorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onChanged = (office: string, logo: TcOfficeLogo | null) =>
    setState((s) => (s ? { ...s, offices: s.offices.map((o) => (o.office === office ? { ...o, logo } : o)) } : s));

  return (
    <section className="space-y-3" data-testid="office-logo-panel">
      <div>
        <h2 className="text-base font-semibold text-foreground">Office logo</h2>
        <p className="text-sm text-muted-foreground">
          Shown at the top of the treatment plan page patients open from their email. PNG, JPEG or WEBP, up to
          500 KB (SVG is not accepted). Without a logo the page shows the office name.
        </p>
      </div>
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
          </span>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}
      {!error && !state && (
        <div className="flex justify-center py-6 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}
      {state && !state.storageConfigured && (
        <p className="text-sm text-amber-700 dark:text-amber-300" data-testid="office-logo-unavailable">
          Logo storage is not set up for this environment yet, so a logo cannot be uploaded. The plan page shows the
          office name.
        </p>
      )}
      {state && (
        <div className="divide-y divide-border rounded-xl border border-border">
          {state.offices.map((o) => (
            <OfficeLogoRow key={o.office} office={o.office} logo={o.logo} storageConfigured={state.storageConfigured} onChanged={onChanged} />
          ))}
        </div>
      )}
    </section>
  );
}
