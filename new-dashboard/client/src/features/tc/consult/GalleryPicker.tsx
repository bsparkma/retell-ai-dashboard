/**
 * Before & after gallery picker for the Consult Builder's "Patients like
 * you" (CB-1; first written for the retired Consult Prep). Search + category
 * pills + a thumbnail grid. Media renders ONLY through the entitlement-checked
 * proxy via TcMediaPair, and category pills derive from the office's actual
 * gallery data (the gallery category is free text).
 *
 * Two CB-1 rules:
 *   - A gallery case's `title` is NEVER shown, searched or used as alt text —
 *     legacy titles carry other patients' names. Category and description
 *     only (galleryCaption).
 *   - Only a case with consent on file can be picked. An unmarked case shows
 *     "Mark consent on file (teeth only)" instead of a pick action.
 *   - A case saved from a smile simulation is an AI picture, not a real
 *     result (PM ruling): it is shown disabled, "AI simulation: not a real
 *     result", and can never be picked.
 *
 * Selection is owned by the parent (the saved consult).
 */
import { useMemo, useState } from "react";
import { CheckCircle2, Search as SearchIcon, ShieldCheck } from "lucide-react";
import { CONSULT_GALLERY_PICKS_MAX, type OfficeId, type TcGalleryCase } from "@shared/tc/contract";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TcMediaPair } from "../gallery/GalleryGrid";
import { canPick, galleryCaption } from "./consultBuilder";

export interface GalleryPickerProps {
  office: OfficeId;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gallery: TcGalleryCase[];
  picks: readonly string[];
  onToggle: (g: TcGalleryCase) => void;
  onMarkConsent: (g: TcGalleryCase) => void;
  /** Gallery id whose consent mark is being saved, if any. */
  markingId: string | null;
}

export function GalleryPicker({
  office,
  open,
  onOpenChange,
  gallery,
  picks,
  onToggle,
  onMarkConsent,
  markingId,
}: GalleryPickerProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    gallery.forEach((g) => {
      const c = g.category.trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [gallery]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gallery.filter((g) => {
      if (categoryFilter && g.category !== categoryFilter) return false;
      if (q) return g.category.toLowerCase().includes(q) || g.description.toLowerCase().includes(q);
      return true;
    });
  }, [gallery, categoryFilter, search]);

  const pillClass = (active: boolean) =>
    `text-[10px] px-2.5 py-1 rounded-full font-medium transition-colors ${
      active
        ? "bg-primary text-primary-foreground"
        : "bg-muted text-muted-foreground hover:bg-muted/80"
    }`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle style={{ fontFamily: "Sora, sans-serif" }}>
            Before &amp; After Gallery
          </DialogTitle>
        </DialogHeader>

        <div className="relative">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by category or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        {categories.length > 0 && (
          <div className="flex gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setCategoryFilter(null)}
              className={pillClass(categoryFilter === null)}
            >
              All
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(categoryFilter === cat ? null : cat)}
                className={pillClass(categoryFilter === cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto min-h-0">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filtered.map((g) => (
              <GalleryTile
                key={g.galleryId}
                office={office}
                g={g}
                picked={picks.includes(g.galleryId)}
                pickable={canPick(g, picks)}
                onToggle={onToggle}
                onMarkConsent={onMarkConsent}
                marking={markingId === g.galleryId}
              />
            ))}
          </div>
          {filtered.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-8">
              No cases match your search.
            </p>
          )}
        </div>

        <DialogFooter>
          <span className="text-xs text-muted-foreground mr-auto">
            {picks.length} of {CONSULT_GALLERY_PICKS_MAX} picked
          </span>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One gallery case: photos, category + description, and its one action. */
export function GalleryTile({
  office,
  g,
  picked,
  pickable,
  onToggle,
  onMarkConsent,
  marking,
}: {
  office: OfficeId;
  g: TcGalleryCase;
  picked: boolean;
  pickable: boolean;
  onToggle: (g: TcGalleryCase) => void;
  onMarkConsent: (g: TcGalleryCase) => void;
  marking: boolean;
}) {
  const caption = galleryCaption(g);
  return (
    <div
      data-testid={`gallery-tile-${g.galleryId}`}
      className={`relative rounded-lg border overflow-hidden text-left ${
        picked ? "border-2 border-primary ring-1 ring-primary/40 ring-offset-1" : "border-border"
      }`}
    >
      {picked && (
        <div className="absolute top-1.5 right-1.5 z-10 w-5 h-5 rounded-full flex items-center justify-center bg-primary text-primary-foreground">
          <CheckCircle2 className="w-3.5 h-3.5" />
        </div>
      )}
      <TcMediaPair
        office={office}
        beforeKey={g.beforeBlobKey}
        afterKey={g.afterBlobKey}
        beforeLabel="Before"
        afterLabel="After"
        altBase={caption.heading}
        heightClass="h-20"
      />
      <div className="px-2 py-1.5 space-y-1">
        <div className="text-[10px] font-semibold truncate text-foreground">{caption.heading}</div>
        {caption.detail && (
          <div className="text-[9px] text-muted-foreground line-clamp-2">{caption.detail}</div>
        )}
        {g.fromSimulation ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-auto min-h-6 w-full whitespace-normal py-1 text-[10px] leading-tight"
            disabled
          >
            AI simulation: not a real result
          </Button>
        ) : g.consentOnFile ? (
          <Button
            type="button"
            size="sm"
            variant={picked ? "secondary" : "outline"}
            className="h-6 w-full text-[10px]"
            disabled={!picked && !pickable}
            onClick={() => onToggle(g)}
          >
            {picked ? "Remove" : pickable ? "Pick" : `Up to ${CONSULT_GALLERY_PICKS_MAX}`}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-auto min-h-6 w-full whitespace-normal py-1 text-[10px] leading-tight"
            disabled={marking}
            onClick={() => onMarkConsent(g)}
          >
            <ShieldCheck className="w-3 h-3 shrink-0" />
            {marking ? "Saving…" : "Mark consent on file (teeth only)"}
          </Button>
        )}
      </div>
    </div>
  );
}
