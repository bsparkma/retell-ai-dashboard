/**
 * RF-1: a specialist's own blank referral form — never a new tab of the app,
 * never a nav item. Two ways to look at it:
 *
 *  - SpecialistFormPane (RF-2): INSIDE the referral dialog, beside the fields
 *    (below them on a narrow screen), so the fields stay typeable while the
 *    form is on screen. The dialog is one Radix modal; a second modal (the
 *    Sheet below) on top of it would make the fields inert, which is why the
 *    drafting surfaces no longer open the Sheet. "Open in new window" hands the
 *    same object URL to a second window, for a second monitor.
 *  - SpecialistFormPanel: a SIDE PANEL (Sheet), for Administration →
 *    Referrals, where there are no fields to keep typing in.
 *
 * Either way the bytes come through the authenticated, audited backend route
 * as an object URL (`load`), revoked when the view closes; the server answers
 * `no-store`, so every look is a fresh, audited read. A PDF shows in an
 * iframe, an image as an image. A blank form carries no patient.
 */
import { useEffect, useState } from "react";
import { ExternalLink, FileText, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { tcErrorMessage } from "@/features/tc/api";
import type { TcReferralDirectoryForm } from "@shared/tc/referrals";

/** "View River Endodontics's referral form" — the link's words. Pure. */
export function specialistFormLinkLabel(practiceName: string): string {
  return `View ${practiceName}'s referral form`;
}

/**
 * The form's bytes as an object URL while `open`, through `load`. Revoked when
 * it closes, when the form changes, and if it arrives after the view closed.
 */
export function useSpecialistFormUrl(
  open: boolean,
  form: TcReferralDirectoryForm | null,
  load: () => Promise<string>,
): { url: string | null; error: string | null } {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const formId = form?.formId ?? null;

  useEffect(() => {
    setUrl(null);
    setError(null);
    if (!open || formId === null) return undefined;
    let live = true;
    let made: string | null = null;
    load()
      .then((u) => {
        made = u;
        if (live) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch((e: unknown) => {
        if (live) setError(tcErrorMessage(e));
      });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
    // `load` is a fresh closure each render; the view opening (or the form changing) is the trigger.
  }, [open, formId]);

  return { url, error };
}

/** The form itself: loading, an error, an iframe (PDF) or an image. */
function SpecialistFormBody({
  practiceName,
  form,
  url,
  error,
  onClose,
}: {
  practiceName: string;
  form: TcReferralDirectoryForm;
  url: string | null;
  error: string | null;
  onClose: () => void;
}) {
  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center" role="alert">
        <p className="text-sm text-destructive">The form could not be opened: {error}</p>
        <Button variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  }
  if (!url) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> <span className="text-sm">Opening the form…</span>
      </div>
    );
  }
  if (form.contentType === "application/pdf") {
    return (
      <iframe
        src={url}
        title={`${practiceName}'s referral form`}
        className="h-full w-full rounded-md border border-border bg-white dark:bg-neutral-900"
        data-testid="specialist-form-frame"
      />
    );
  }
  return (
    <div className="h-full overflow-auto rounded-md border border-border bg-white dark:bg-neutral-900">
      <img src={url} alt={`${practiceName}'s referral form`} className="mx-auto max-w-full" data-testid="specialist-form-image" />
    </div>
  );
}

export interface SpecialistFormPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  practiceName: string;
  form: TcReferralDirectoryForm;
  /** Fetch the bytes as an object URL, through whichever surface may read them. */
  load: () => Promise<string>;
}

/** The side panel (Sheet) — Administration → Referrals. */
export function SpecialistFormPanel({ open, onOpenChange, practiceName, form, load }: SpecialistFormPanelProps) {
  const { url, error } = useSpecialistFormUrl(open, form, load);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-3 sm:max-w-2xl" data-testid="specialist-form-panel">
        <SheetHeader className="pb-0 pr-10">
          <SheetTitle>{practiceName}&apos;s referral form</SheetTitle>
          <SheetDescription>
            Their blank form, for reference — {form.fileName}, version {form.version}. Nothing is sent from here.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 px-4 pb-4">
          <SpecialistFormBody practiceName={practiceName} form={form} url={url} error={error} onClose={() => onOpenChange(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * RF-2: the form INSIDE the referral dialog, beside (or below) its fields.
 * Mounted only while shown; unmounting revokes the object URL.
 */
export function SpecialistFormPane({
  practiceName,
  form,
  load,
  onHide,
}: {
  practiceName: string;
  form: TcReferralDirectoryForm;
  load: () => Promise<string>;
  onHide: () => void;
}) {
  const { url, error } = useSpecialistFormUrl(true, form, load);
  return (
    <section
      aria-label={`${practiceName}'s referral form`}
      className="flex min-h-[28rem] flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3 lg:h-full lg:min-h-0"
      data-testid="specialist-form-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{practiceName}&apos;s referral form</h3>
          <p className="text-xs text-muted-foreground">
            Their blank form, for reference — {form.fileName}, version {form.version}. Nothing is sent from here.
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            disabled={!url}
            onClick={() => {
              if (url) window.open(url, "_blank", "noopener,noreferrer");
            }}
            data-testid="specialist-form-new-window"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open in new window
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={onHide}
            data-testid="specialist-form-hide"
          >
            <X className="h-3.5 w-3.5" aria-hidden /> Hide
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <SpecialistFormBody practiceName={practiceName} form={form} url={url} error={error} onClose={onHide} />
      </div>
    </section>
  );
}

/**
 * The link a drafting surface shows when the picked specialist has a form on
 * file. RF-2: it opens the form BESIDE the fields (onOpen), not over them.
 * Renders nothing when there is no form or the surface cannot read one.
 */
export function SpecialistFormLink({
  entry,
  canLoad,
  onOpen,
}: {
  entry: { practiceName: string; form?: TcReferralDirectoryForm } | null;
  canLoad: boolean;
  onOpen: () => void;
}) {
  if (!entry || !entry.form || !canLoad) return null;
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="h-auto gap-1 px-0 text-xs"
      onClick={onOpen}
      data-testid="specialist-form-link"
    >
      <FileText className="h-3.5 w-3.5" aria-hidden /> {specialistFormLinkLabel(entry.practiceName)}
    </Button>
  );
}
