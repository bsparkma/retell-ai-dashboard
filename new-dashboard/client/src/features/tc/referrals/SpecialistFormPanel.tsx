/**
 * RF-1: a specialist's own blank referral form, in a SIDE PANEL — never a new
 * tab, never a nav item. Opened from a referral drafting surface (the referral
 * form on a case, a checkout, a call, or the hygiene visit) and from Settings
 * → Referrals.
 *
 * The bytes come through the authenticated, audited backend route as an
 * object URL (`load`), which is revoked when the panel closes; the server
 * answers `no-store`, so every look is a fresh, audited read. A PDF shows in
 * an iframe, an image as an image. A blank form carries no patient.
 */
import { useEffect, useState } from "react";
import { FileText, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { tcErrorMessage } from "@/features/tc/api";
import type { TcReferralDirectoryForm } from "@shared/tc/referrals";

/** "View River Endodontics's referral form" — the link's words. Pure. */
export function specialistFormLinkLabel(practiceName: string): string {
  return `View ${practiceName}'s referral form`;
}

export interface SpecialistFormPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  practiceName: string;
  form: TcReferralDirectoryForm;
  /** Fetch the bytes as an object URL, through whichever surface may read them. */
  load: () => Promise<string>;
}

export function SpecialistFormPanel({ open, onOpenChange, practiceName, form, load }: SpecialistFormPanelProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    let made: string | null = null;
    setUrl(null);
    setError(null);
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
    // `load` is a fresh closure each render; the panel opening (or the form changing) is the trigger.
  }, [open, form.formId]);

  const isPdf = form.contentType === "application/pdf";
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
          {error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center" role="alert">
              <p className="text-sm text-destructive">The form could not be opened: {error}</p>
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </div>
          ) : !url ? (
            <div className="flex h-full items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> <span className="text-sm">Opening the form…</span>
            </div>
          ) : isPdf ? (
            <iframe
              src={url}
              title={`${practiceName}'s referral form`}
              className="h-full w-full rounded-md border border-border bg-white dark:bg-neutral-900"
              data-testid="specialist-form-frame"
            />
          ) : (
            <div className="h-full overflow-auto rounded-md border border-border bg-white dark:bg-neutral-900">
              <img src={url} alt={`${practiceName}'s referral form`} className="mx-auto max-w-full" data-testid="specialist-form-image" />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * The link a drafting surface shows when the picked specialist has a form on
 * file, and the panel it opens. Renders nothing when there is no form or the
 * surface cannot read one.
 */
export function SpecialistFormLink({
  entry,
  load,
}: {
  entry: { entryId: string; practiceName: string; form?: TcReferralDirectoryForm } | null;
  load?: (entryId: string) => Promise<string>;
}) {
  const [open, setOpen] = useState(false);
  if (!entry || !entry.form || !load) return null;
  const form = entry.form;
  return (
    <>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto gap-1 px-0 text-xs"
        onClick={() => setOpen(true)}
        data-testid="specialist-form-link"
      >
        <FileText className="h-3.5 w-3.5" aria-hidden /> {specialistFormLinkLabel(entry.practiceName)}
      </Button>
      <SpecialistFormPanel
        open={open}
        onOpenChange={setOpen}
        practiceName={entry.practiceName}
        form={form}
        load={() => load(entry.entryId)}
      />
    </>
  );
}
