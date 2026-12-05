/**
 * /tc/cases/:id/consult — the Consult Builder (CB-1).
 *
 * One saved consult per case that the treatment coordinator fills in a few
 * minutes and later presents on the consult-room screen. Replaces Consult
 * Prep (whose picks were never saved; /tc/cases/:id/prep now redirects here).
 *
 * Left: the sections in presenting order, each with an on/off switch.
 * Right: the selected section's editor. Every edit autosaves the whole
 * document (useConsultAutosave) and the header says honestly where that
 * stands — never "Saved" before the server confirms.
 *
 * The plan is read live from the case, never copied into the consult. The
 * gallery shows category and description only, never a gallery case's
 * title. Nothing here writes to Open Dental, calls AI, or shows a patient's
 * own images (those are CB-2).
 *
 * CB-T: at the top, "What kind of case is this?" — picking a case type fills
 * the consult from the office's APPROVED template blocks; her only typing is
 * the personal note. Blocks show read-only in the Welcome, About your
 * treatment, If we wait and Next step sections, each with on/off and Swap.
 * Blocks waiting for approval are shown as unavailable; only the content
 * library (Settings → Consult content, tc.consult_content) changes wording.
 *
 * CB-P1: under the sections, "Send to patient" (PlanPagePanel) — preview the
 * patient's secure plan page, send it, see when it was viewed, revoke it.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "wouter";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Images,
  ListPlus,
  Loader2,
  Lock,
  Plus,
  SearchX,
  Trash2,
} from "lucide-react";
import {
  CONSULT_FINANCING_MAX,
  CONSULT_FINDING_TEXT_MAX,
  CONSULT_FINDINGS_MAX,
  CONSULT_NEXT_STEP_MAX,
  CONSULT_PRESENTER_NOTES_MAX,
  CONSULT_SECTION_LABELS,
  CONSULT_SECTIONS,
  isConsultSectionBuilt,
  type ConsultSectionKey,
  type OfficeId,
  type TcCase,
  type TcConsult,
  type TcConsultDocument,
  type TcGalleryCase,
} from "@shared/tc/contract";
import {
  CONSULT_BLOCK_KIND_LABELS,
  CONSULT_CASE_TYPE_LABELS,
  CONSULT_CASE_TYPES,
  CONSULT_PERSONAL_NOTE_MAX,
  consultBlockDisplayTitle,
  plainTextProblem,
  type ConsultBlockKind,
  type ConsultCaseType,
  type TcConsultBlock,
  type TcConsultContentLibrary,
} from "@shared/tc/consultContent";
import { unpricedCheckoutPhases } from "@shared/tc/checkout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  getCase,
  getConsult,
  getConsultContent,
  getLibrary,
  listGallery,
  markGalleryConsent,
  TcApiError,
  tcErrorMessage,
  type TcLibrary,
} from "@/features/tc/api";
import { TcOfficeGate, useTcOffice } from "@/features/tc/components/TcShell";
import { formatCents } from "@/features/tc/money";
import { cashDiscountCents, financingOptionsCents } from "@/features/tc/lib/financing";
import { casePatientPortionCents, itemPatientText, pickPresentationOptions } from "@/features/tc/present/slides";
import { suggestedGalleryCases } from "@/features/tc/consult/galleryMap";
import { GalleryPicker, GalleryTile } from "@/features/tc/consult/GalleryPicker";
import {
  canPick,
  choiceOf,
  findingsFromPlan,
  moveItem,
  offerableOptions,
  parseTeeth,
  sameChoice,
  setSectionOn,
  teethInputText,
  togglePick,
  toggleChoice,
} from "@/features/tc/consult/consultBuilder";
import {
  useConsultAutosave,
  type ConsultSaveState,
  type SaveConsultFn,
} from "@/features/tc/consult/useConsultAutosave";
import {
  applyCaseType,
  blockTitles,
  canTurnOn,
  caseTypeChangeNeedsConfirm,
  setBlockOn,
  slotsFor,
  swapBlock,
  swapChoices,
} from "@/features/tc/consult/consultBlocks";
import { BlockWording } from "@/features/tc/consult/BlockWording";
import { tcSettingsHref } from "@/features/tc/settings/paths";
import { PLAN_PAGE_API, PlanPagePanel, type PlanPageApi } from "@/features/tc/consult/PlanPagePanel";

type Update = (fn: (d: TcConsultDocument) => TcConsultDocument) => void;

export default function TcConsultBuilder() {
  const office = useTcOffice();
  if (!office) {
    return (
      <div className="p-6">
        <TcOfficeGate />
      </div>
    );
  }
  return <ConsultBuilderLoader office={office} />;
}

function ConsultBuilderLoader({ office }: { office: OfficeId }) {
  const { id } = useParams<{ id: string }>();
  const caseId = id ?? "";
  const [tcCase, setTcCase] = useState<TcCase | null>(null);
  const [consult, setConsult] = useState<TcConsult | null>(null);
  const [library, setLibrary] = useState<TcLibrary>({});
  const [gallery, setGallery] = useState<TcGalleryCase[]>([]);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [content, setContent] = useState<TcConsultContentLibrary | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // CB-T: the office's content library. Until it is here the case types are
  // disabled (the builder says why and offers Try again on a failure).
  const loadContent = useCallback(() => {
    let cancelled = false;
    setContentError(null);
    getConsultContent(office)
      .then((lib) => {
        if (!cancelled) setContent(lib);
      })
      .catch((e: unknown) => {
        if (!cancelled) setContentError(tcErrorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [office]);
  useEffect(() => loadContent(), [loadContent]);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    Promise.all([getCase(office, caseId), getConsult(office, caseId)])
      .then(([c, k]) => {
        if (cancelled) return;
        setTcCase(c);
        setConsult(k);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof TcApiError && e.status === 404) setNotFound(true);
        else setLoadError(tcErrorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    // The library feeds the financing list only; a failure hides those options.
    getLibrary(office)
      .then((lib) => {
        if (!cancelled) setLibrary(lib);
      })
      .catch(() => {});
    listGallery(office)
      .then((g) => {
        if (!cancelled) setGallery(g);
      })
      .catch((e: unknown) => {
        if (!cancelled) setGalleryError(tcErrorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [office, caseId]);

  if (loading) {
    return (
      <div className="p-6 space-y-4 max-w-6xl mx-auto">
        <Skeleton className="h-10 w-full" />
        <div className="grid grid-cols-1 md:grid-cols-[16rem_1fr] gap-6">
          <Skeleton className="h-80 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  }

  if (notFound || (!loadError && (!tcCase || !consult))) {
    return (
      <div className="p-6">
        <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
          <SearchX size={32} className="text-muted-foreground" />
          <h2 className="text-lg font-semibold text-foreground" style={{ fontFamily: "Sora, sans-serif" }}>
            Case not found
          </h2>
          <p className="text-sm text-muted-foreground max-w-sm">
            This case doesn't exist for the selected office.
          </p>
          <Button asChild variant="outline">
            <Link href="/tc">
              <ArrowLeft size={14} />
              Back to cases
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!tcCase || !consult) {
    return (
      <div className="p-6">
        <p className="py-24 text-center text-sm text-red-600 dark:text-red-400">{loadError}</p>
      </div>
    );
  }

  return (
    <ConsultBuilder
      office={office}
      tcCase={tcCase}
      initial={consult}
      library={library}
      gallery={gallery}
      galleryError={galleryError}
      onGalleryChange={setGallery}
      contentLibrary={content}
      contentError={contentError}
      onRetryContent={() => void loadContent()}
      planPageApi={PLAN_PAGE_API}
    />
  );
}

export interface ConsultBuilderProps {
  office: OfficeId;
  tcCase: TcCase;
  initial: TcConsult;
  library: TcLibrary;
  gallery: TcGalleryCase[];
  galleryError: string | null;
  onGalleryChange: (g: TcGalleryCase[]) => void;
  /** CB-T: the office's content library (null while loading or when it failed). */
  contentLibrary?: TcConsultContentLibrary | null;
  contentError?: string | null;
  /** CB-T: load the content library again after a failure. */
  onRetryContent?: () => void;
  /** Test seam; defaults to the real save. */
  save?: SaveConsultFn;
  /** Test seam; defaults to 800 ms. */
  autosaveDelayMs?: number;
  /**
   * CB-P1: the "Send to patient" panel's calls. The page passes the real ones;
   * without it the panel is not drawn (the builder's own tests stay offline).
   */
  planPageApi?: PlanPageApi;
}

export function ConsultBuilder({
  office,
  tcCase,
  initial,
  library,
  gallery,
  galleryError,
  onGalleryChange,
  contentLibrary = null,
  contentError = null,
  onRetryContent,
  save,
  autosaveDelayMs,
  planPageApi,
}: ConsultBuilderProps) {
  const { doc, state, update, seed, retry, savedVersion } = useConsultAutosave({
    office,
    caseId: tcCase.caseId,
    initial,
    ...(save ? { save } : {}),
    ...(autosaveDelayMs !== undefined ? { delayMs: autosaveDelayMs } : {}),
  });
  const [selected, setSelected] = useState<ConsultSectionKey>("found");

  // Money: the live patient portion, the office's financing setup.
  const portionCents = useMemo(() => casePatientPortionCents(tcCase), [tcCase]);
  const allOptions = useMemo(() => {
    const providers = library.financing_providers;
    if (!providers || providers.length === 0 || portionCents <= 0) return [];
    return financingOptionsCents(portionCents, providers, library.financing_settings ?? null);
  }, [library, portionCents]);

  // A never-saved consult starts from the deck's own pick (saved with the first edit).
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (seeded || initial.version !== 0 || allOptions.length === 0) return;
    setSeeded(true);
    const defaults = pickPresentationOptions(allOptions).map(choiceOf);
    seed((d) => (d.financingChoices.length === 0 ? { ...d, financingChoices: defaults } : d));
  }, [seeded, initial.version, allOptions, seed]);

  const setOn = useCallback(
    (key: ConsultSectionKey, value: boolean) =>
      update((d) => ({ ...d, sectionsOn: setSectionOn(CONSULT_SECTIONS, d.sectionsOn, key, value) })),
    [update],
  );

  return (
    <div className="p-6 space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8">
            <Link href={`/tc/cases/${tcCase.caseId}`} aria-label="Back to case">
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-bold text-foreground" style={{ fontFamily: "Sora, sans-serif" }}>
              Consult builder
            </h1>
            <p className="text-xs text-muted-foreground">{tcCase.patientName}</p>
          </div>
        </div>
        <SaveIndicator state={state} />
      </div>

      <SaveBanner state={state} onRetry={retry} />

      <CaseTypeCard
        doc={doc}
        update={update}
        library={contentLibrary}
        contentError={contentError}
        onRetryContent={onRetryContent}
        dropped={initial.droppedBlocks ?? []}
      />

      <div className="grid grid-cols-1 md:grid-cols-[16rem_1fr] gap-6">
        <nav aria-label="Consult sections" className="space-y-1">
          {CONSULT_SECTIONS.map((key) => {
            const built = isConsultSectionBuilt(key);
            const on = doc.sectionsOn.includes(key);
            return (
              <div
                key={key}
                data-testid={`consult-section-${key}`}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                  selected === key ? "border-primary bg-primary/5" : "border-border"
                }`}
              >
                <button
                  type="button"
                  className="flex-1 text-left text-sm font-medium text-foreground disabled:text-muted-foreground"
                  onClick={() => setSelected(key)}
                  aria-current={selected === key ? "true" : undefined}
                >
                  {CONSULT_SECTION_LABELS[key]}
                  {!built && <span className="ml-1 text-[10px] font-normal text-muted-foreground">Coming soon</span>}
                </button>
                <Switch
                  checked={built && on}
                  disabled={!built}
                  onCheckedChange={(v) => setOn(key, v)}
                  aria-label={`Show ${CONSULT_SECTION_LABELS[key]}`}
                />
              </div>
            );
          })}
        </nav>

        <section className="bg-card rounded-xl border border-border p-5 shadow-sm min-h-80">
          <h2 className="text-base font-semibold text-foreground mb-4" style={{ fontFamily: "Sora, sans-serif" }}>
            {CONSULT_SECTION_LABELS[selected]}
          </h2>
          {!isConsultSectionBuilt(selected) ? (
            <p className="text-sm text-muted-foreground">
              Coming soon. This section can't be switched on yet.
            </p>
          ) : selected === "intro" || selected === "education" || selected === "wait" ? (
            <BlocksEditor
              kind={selected === "intro" ? "intro" : selected === "education" ? "education" : "if_we_wait"}
              doc={doc}
              update={update}
              library={contentLibrary}
              contentError={contentError}
            />
          ) : selected === "found" ? (
            <FoundEditor tcCase={tcCase} doc={doc} update={update} />
          ) : selected === "patients_like_you" ? (
            <PatientsLikeYouEditor
              office={office}
              tcCase={tcCase}
              doc={doc}
              update={update}
              gallery={gallery}
              galleryError={galleryError}
              onGalleryChange={onGalleryChange}
            />
          ) : selected === "plan" ? (
            <PlanView tcCase={tcCase} portionCents={portionCents} />
          ) : selected === "investment" ? (
            <InvestmentEditor
              doc={doc}
              update={update}
              portionCents={portionCents}
              options={allOptions}
              library={library}
            />
          ) : (
            <div className="space-y-5">
              <BlocksEditor kind="next_steps" doc={doc} update={update} library={contentLibrary} contentError={contentError} />
              <NextStepEditor doc={doc} update={update} />
            </div>
          )}
        </section>
      </div>

      {planPageApi && (
        <PlanPagePanel
          office={office}
          tcCase={tcCase}
          consultVersion={savedVersion}
          saved={state.kind === "saved"}
          api={planPageApi}
        />
      )}
    </div>
  );
}

// ── Case type + personal note (CB-T) ────────────────────────────────────────

function CaseTypeCard({
  doc,
  update,
  library,
  contentError,
  onRetryContent,
  dropped,
}: {
  doc: TcConsultDocument;
  update: Update;
  library: TcConsultContentLibrary | null;
  contentError: string | null;
  onRetryContent?: () => void;
  dropped: readonly string[];
}) {
  const [confirming, setConfirming] = useState<ConsultCaseType | null>(null);
  const noteProblem = plainTextProblem(doc.personalNote);

  const fill = (t: ConsultCaseType) => {
    if (!library) {
      update((d) => ({ ...d, caseType: t }));
      return;
    }
    update((d) => applyCaseType(d, t, library));
  };
  const pick = (t: ConsultCaseType) => {
    if (caseTypeChangeNeedsConfirm(doc, t)) setConfirming(t);
    else if (doc.blocks.length === 0) fill(t);
  };
  const filledNothing = doc.caseType !== null && doc.blocks.length === 0 && library !== null;

  return (
    <section className="bg-card rounded-xl border border-border p-5 shadow-sm space-y-4" data-testid="consult-case-type">
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground" style={{ fontFamily: "Sora, sans-serif" }}>
            What kind of case is this?
          </h2>
          <Link href="/tc/consult-content" className="text-xs text-muted-foreground underline">
            See your office's consult content
          </Link>
        </div>
        <div role="radiogroup" aria-label="Case type" className="flex flex-wrap gap-2">
          {CONSULT_CASE_TYPES.map((t) => {
            const on = doc.caseType === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`case-type-${t}`}
                // Disabled until the office's library is loaded, so a pick can
                // never fill from nothing and save a consult it would refuse.
                disabled={library === null}
                onClick={() => pick(t)}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  on ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border text-foreground hover:bg-muted"
                }`}
              >
                {CONSULT_CASE_TYPE_LABELS[t]}
              </button>
            );
          })}
        </div>
        {library === null &&
          (contentError ? (
            <p className="flex flex-wrap items-center gap-2 text-xs text-red-600 dark:text-red-400" data-testid="consult-content-load-failed">
              Couldn't load this office's wording: {contentError}
              {onRetryContent && (
                <Button type="button" size="sm" variant="outline" className="h-7" onClick={onRetryContent}>
                  Try again
                </Button>
              )}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="consult-content-loading">
              Loading this office's wording…
            </p>
          ))}
        {filledNothing && (
          <p className="text-xs text-muted-foreground" data-testid="consult-nothing-approved">
            None of this case type's content is approved for your office yet, so nothing was filled in. An office manager
            approves it in Settings → Consult content.
          </p>
        )}
        {dropped.length > 0 && (
          <div
            role="status"
            data-testid="consult-dropped-blocks"
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          >
            Removed from this consult because it can no longer be used (not approved, disabled or removed):{" "}
            {blockTitles(dropped, library).join("; ")}. It stays out once you make your next change.
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="consult-personal-note" className="text-sm font-medium text-foreground">
          Personal note <span className="text-xs font-normal text-muted-foreground">(shown to the patient)</span>
        </label>
        <Textarea
          id="consult-personal-note"
          rows={3}
          maxLength={CONSULT_PERSONAL_NOTE_MAX}
          placeholder="e.g. It was great to meet you today. Call me with any questions."
          value={doc.personalNote}
          onChange={(e) => {
            const personalNote = e.target.value;
            update((d) => ({ ...d, personalNote }));
          }}
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span className={noteProblem ? "text-red-600 dark:text-red-400" : ""}>
            {noteProblem ?? "Plain text only. This is the only thing you type; everything else comes from approved content."}
          </span>
          <span>
            {doc.personalNote.length}/{CONSULT_PERSONAL_NOTE_MAX}
          </span>
        </div>
      </div>

      <AlertDialog open={confirming !== null} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change the case type?</AlertDialogTitle>
            <AlertDialogDescription>
              This replaces the content you picked with the approved{" "}
              {confirming ? CONSULT_CASE_TYPE_LABELS[confirming] : ""} content. Your personal note and the rest of the
              consult stay as they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my picks</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirming) fill(confirming);
                setConfirming(null);
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

// ── Content blocks in a section (CB-T) ──────────────────────────────────────

function BlocksEditor({
  kind,
  doc,
  update,
  library,
  contentError,
}: {
  kind: ConsultBlockKind;
  doc: TcConsultDocument;
  update: Update;
  library: TcConsultContentLibrary | null;
  contentError: string | null;
}) {
  if (!doc.caseType) {
    return (
      <p className="text-sm text-muted-foreground">Pick a case type at the top to fill this from your office's content.</p>
    );
  }
  if (!library) {
    return (
      <p className="text-sm text-muted-foreground">
        {contentError ? `Couldn't load the content library: ${contentError}` : "Loading your office's content…"}
      </p>
    );
  }
  const slots = slotsFor(kind, doc, library);
  return (
    <div className="space-y-3" data-testid={`consult-blocks-${kind}`}>
      <p className="text-xs text-muted-foreground">
        {CONSULT_BLOCK_KIND_LABELS[kind]} — your office's approved wording, shown to the patient as written.
      </p>
      {slots.length === 0 ? (
        <p className="text-sm text-muted-foreground">No content of this kind fits this case type.</p>
      ) : (
        slots.map(({ block, on }) => (
          <BlockSlotCard key={block.key} block={block} on={on} doc={doc} update={update} library={library} />
        ))
      )}
    </div>
  );
}

function BlockSlotCard({
  block,
  on,
  doc,
  update,
  library,
}: {
  block: TcConsultBlock;
  on: boolean;
  doc: TcConsultDocument;
  update: Update;
  library: TcConsultContentLibrary;
}) {
  const [swapping, setSwapping] = useState(false);
  const title = consultBlockDisplayTitle(block);
  const available = block.usable;
  const choices = swapChoices(doc, block, library);
  return (
    <div
      data-testid={`consult-block-${block.key}`}
      className={`rounded-lg border p-3 space-y-2 ${available ? "border-border" : "border-dashed border-border opacity-70"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {block.content && <BlockWording content={block.content} />}
        </div>
        <Switch
          checked={on}
          disabled={!on && !canTurnOn(doc, block, library)}
          onCheckedChange={(v) => update((d) => setBlockOn(d, block, v, library))}
          aria-label={`Show ${title}`}
        />
      </div>
      {!available && (
        <p className="text-xs text-amber-800 dark:text-amber-300" data-testid="consult-block-unavailable">
          Waiting for an office manager to approve this wording.{" "}
          {library.canEdit && (
            <Link href={tcSettingsHref("consult_content")} className="underline">
              Open the content library
            </Link>
          )}
        </p>
      )}
      {choices.length > 0 && (
        <div>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setSwapping((v) => !v)}>
            Swap
          </Button>
          {swapping && (
            <ul className="mt-1 space-y-1" aria-label={`Swap ${title}`}>
              {choices.map((c) => (
                <li key={c.key}>
                  <button
                    type="button"
                    className="w-full rounded-md border border-border px-2 py-1.5 text-left text-xs hover:bg-muted"
                    onClick={() => {
                      update((d) => swapBlock(d, block, c, library));
                      setSwapping(false);
                    }}
                  >
                    Use “{consultBlockDisplayTitle(c)}”
                    {c.source === "custom" ? " (your office's own)" : ""}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ── Save state ──────────────────────────────────────────────────────────────

function SaveIndicator({ state }: { state: ConsultSaveState }) {
  const base = "inline-flex items-center gap-1.5 text-xs";
  switch (state.kind) {
    case "unsaved":
      return (
        <span data-testid="consult-save-state" className={`${base} text-muted-foreground`}>
          Not saved yet
        </span>
      );
    case "pending":
      return (
        <span data-testid="consult-save-state" className={`${base} text-muted-foreground`}>
          Unsaved changes
        </span>
      );
    case "saving":
      return (
        <span data-testid="consult-save-state" className={`${base} text-muted-foreground`}>
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Saving…
        </span>
      );
    case "saved":
      return (
        <span data-testid="consult-save-state" className={`${base} text-emerald-700 dark:text-emerald-300`}>
          <Check className="w-3.5 h-3.5" />
          Saved
        </span>
      );
    case "failed":
      return (
        <span data-testid="consult-save-state" className={`${base} text-red-600 dark:text-red-400`}>
          Not saved
        </span>
      );
    case "conflict":
      return (
        <span data-testid="consult-save-state" className={`${base} text-red-600 dark:text-red-400`}>
          Not saved — changed elsewhere
        </span>
      );
  }
}

function SaveBanner({ state, onRetry }: { state: ConsultSaveState; onRetry: () => void }) {
  if (state.kind === "failed") {
    return (
      <div
        role="alert"
        data-testid="consult-save-failed"
        className="flex items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
      >
        <span>Your last change was NOT saved: {state.message}</span>
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (state.kind === "conflict") {
    return (
      <div
        role="alert"
        data-testid="consult-save-conflict"
        className="flex items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
      >
        <span>
          Someone saved this consult in another window, so your changes here were NOT saved. Reload to see the
          newest version.
        </span>
        <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }
  return null;
}

// ── What we found ───────────────────────────────────────────────────────────

function FoundEditor({ tcCase, doc, update }: { tcCase: TcCase; doc: TcConsultDocument; update: Update }) {
  const [confirmReplace, setConfirmReplace] = useState(false);
  const fromPlan = useMemo(() => findingsFromPlan(tcCase), [tcCase]);
  const findings = doc.findings;

  const fill = () => {
    update((d) => ({ ...d, findings: fromPlan }));
    setConfirmReplace(false);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Short, plain-language findings, in the order you'll talk about them. Shown to the patient.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={fromPlan.length === 0}
          onClick={() => (findings.length === 0 ? fill() : setConfirmReplace(true))}
        >
          <ListPlus className="w-3.5 h-3.5" />
          Start from the plan
        </Button>
        {fromPlan.length === 0 && (
          <span className="text-xs text-muted-foreground">This case has no plan procedures yet.</span>
        )}
      </div>
      {confirmReplace && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Replace your {findings.length} finding{findings.length === 1 ? "" : "s"} with {fromPlan.length} from the
          plan?
          <Button size="sm" variant="outline" className="h-7" onClick={fill}>
            Replace
          </Button>
          <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirmReplace(false)}>
            Cancel
          </Button>
        </div>
      )}

      <ol className="space-y-2">
        {findings.map((f, i) => (
          <li key={i} data-testid="consult-finding" className="flex items-start gap-2 rounded-lg border border-border p-2">
            <span className="mt-2 w-5 text-xs font-semibold text-muted-foreground">{i + 1}.</span>
            <div className="flex-1 space-y-1.5">
              <input
                aria-label={`Finding ${i + 1}`}
                value={f.text}
                maxLength={CONSULT_FINDING_TEXT_MAX}
                onChange={(e) => {
                  const text = e.target.value;
                  update((d) => ({
                    ...d,
                    findings: d.findings.map((x, j) => (j === i ? { ...x, text } : x)),
                  }));
                }}
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <TeethInput
                index={i}
                teeth={f.teeth}
                onChange={(teeth) =>
                  update((d) => ({
                    ...d,
                    findings: d.findings.map((x, j) => (j === i ? { ...x, teeth } : x)),
                  }))
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Move finding ${i + 1} up`}
                disabled={i === 0}
                onClick={() => update((d) => ({ ...d, findings: moveItem(d.findings, i, -1) }))}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Move finding ${i + 1} down`}
                disabled={i === findings.length - 1}
                onClick={() => update((d) => ({ ...d, findings: moveItem(d.findings, i, 1) }))}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={`Remove finding ${i + 1}`}
              onClick={() => update((d) => ({ ...d, findings: d.findings.filter((_, j) => j !== i) }))}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </li>
        ))}
      </ol>

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={findings.length >= CONSULT_FINDINGS_MAX}
        onClick={() => update((d) => ({ ...d, findings: [...d.findings, { text: "New finding", teeth: [] }] }))}
      >
        <Plus className="w-3.5 h-3.5" />
        Add finding
      </Button>
      {findings.length >= CONSULT_FINDINGS_MAX && (
        <p className="text-xs text-muted-foreground">Up to {CONSULT_FINDINGS_MAX} findings.</p>
      )}
    </div>
  );
}

/** Teeth as typed text; parsed into stored numbers when the field is left. */
function TeethInput({
  index,
  teeth,
  onChange,
}: {
  index: number;
  teeth: readonly number[];
  onChange: (teeth: number[]) => void;
}) {
  const [text, setText] = useState(() => teethInputText(teeth));
  useEffect(() => setText(teethInputText(teeth)), [teeth]);
  return (
    <input
      aria-label={`Teeth for finding ${index + 1}`}
      placeholder="Teeth (optional), e.g. 3, 14"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const parsed = parseTeeth(text);
        setText(teethInputText(parsed));
        if (parsed.join(",") !== teeth.join(",")) onChange(parsed);
      }}
      className="w-48 rounded-md border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
    />
  );
}

// ── Patients like you ───────────────────────────────────────────────────────

function PatientsLikeYouEditor({
  office,
  tcCase,
  doc,
  update,
  gallery,
  galleryError,
  onGalleryChange,
}: {
  office: OfficeId;
  tcCase: TcCase;
  doc: TcConsultDocument;
  update: Update;
  gallery: TcGalleryCase[];
  galleryError: string | null;
  onGalleryChange: (g: TcGalleryCase[]) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirming, setConfirming] = useState<TcGalleryCase | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markError, setMarkError] = useState<string | null>(null);
  const picks = doc.galleryPicks;

  const picked = useMemo(
    () => picks.map((id) => gallery.find((g) => g.galleryId === id)).filter((g): g is TcGalleryCase => !!g),
    [picks, gallery],
  );
  const suggested = useMemo(
    () =>
      suggestedGalleryCases(tcCase.caseType, tcCase.category, gallery, new Set(picks))
        .filter((g) => !g.fromSimulation)
        .slice(0, 6),
    [tcCase, gallery, picks],
  );

  const toggle = (g: TcGalleryCase) => update((d) => ({ ...d, galleryPicks: togglePick(g, d.galleryPicks) }));

  const confirmConsent = async () => {
    const g = confirming;
    setConfirming(null);
    if (!g) return;
    setMarkingId(g.galleryId);
    setMarkError(null);
    try {
      const marked = await markGalleryConsent(office, g.galleryId);
      onGalleryChange(gallery.map((x) => (x.galleryId === marked.galleryId ? marked : x)));
    } catch (e: unknown) {
      setMarkError(tcErrorMessage(e));
    } finally {
      setMarkingId(null);
    }
  };

  const tile = (g: TcGalleryCase) => (
    <GalleryTile
      key={g.galleryId}
      office={office}
      g={g}
      picked={picks.includes(g.galleryId)}
      pickable={canPick(g, picks)}
      onToggle={toggle}
      onMarkConsent={setConfirming}
      marking={markingId === g.galleryId}
    />
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Real before &amp; after cases from your office's gallery (never AI simulations). Only cases with the
          patient's consent on file can be shown — teeth only, never faces.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
          <Images className="w-3.5 h-3.5" />
          Browse gallery
        </Button>
      </div>
      {galleryError && <p className="text-xs text-red-600 dark:text-red-400">Couldn't load the gallery: {galleryError}</p>}
      {markError && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          Consent was NOT marked: {markError}
        </p>
      )}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Picked</h3>
        {picked.length === 0 ? (
          <p className="text-xs text-muted-foreground">No cases picked yet.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{picked.map(tile)}</div>
        )}
      </div>

      {suggested.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
            Suggested for this case
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{suggested.map(tile)}</div>
        </div>
      )}

      <GalleryPicker
        office={office}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        gallery={gallery}
        picks={picks}
        onToggle={toggle}
        onMarkConsent={setConfirming}
        markingId={markingId}
      />

      <AlertDialog open={confirming !== null} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark consent on file?</AlertDialogTitle>
            <AlertDialogDescription>
              Confirm the office has this patient's written consent on file to show these photos, and that they show
              teeth only — never a face. Your name and the time are recorded.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmConsent()}>Consent is on file</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Your plan (read-only, live from the case) ───────────────────────────────

function PlanView({ tcCase, portionCents }: { tcCase: TcCase; portionCents: number }) {
  const unpriced = unpricedCheckoutPhases(tcCase.phases);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Read live from the case — change the plan on the case, and this updates.
        </p>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/tc/cases/${tcCase.caseId}`}>Edit the plan</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/tc/cases/${tcCase.caseId}`}>Pull from Open Dental</Link>
          </Button>
        </div>
      </div>

      {unpriced.length > 0 && (
        <div
          data-testid="consult-plan-unpriced"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            This plan has unpriced hygiene-visit items — set fees before presenting. {unpriced.join(", ")} still{" "}
            {unpriced.length === 1 ? "has" : "have"} items at $0.
          </span>
        </div>
      )}

      {tcCase.phases.length === 0 ? (
        <p className="text-sm text-muted-foreground">No phases on this case yet.</p>
      ) : (
        <div className="space-y-3">
          {tcCase.phases.map((phase, idx) => (
            <div key={phase.phaseId} className="rounded-lg border border-border p-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-foreground">
                  {idx + 1}. {phase.name}
                </div>
                <div className="text-xs text-muted-foreground">
                  Patient portion {formatCents(phase.items.reduce((s, i) => s + i.patientPortionCents, 0))}
                </div>
              </div>
              <ul className="mt-2 space-y-1">
                {phase.items.map((item) => (
                  <li key={item.itemId} className="flex justify-between gap-3 text-xs text-foreground">
                    <span>
                      {itemPatientText(item)}
                      {item.tooth && <span className="text-muted-foreground"> · {item.tooth}</span>}
                    </span>
                    <span className="text-muted-foreground">{formatCents(item.patientPortionCents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end text-sm font-semibold text-foreground">
        Patient portion: {formatCents(portionCents)}
      </div>
    </div>
  );
}

// ── Your investment ─────────────────────────────────────────────────────────

function InvestmentEditor({
  doc,
  update,
  portionCents,
  options,
  library,
}: {
  doc: TcConsultDocument;
  update: Update;
  portionCents: number;
  options: ReturnType<typeof financingOptionsCents>;
  library: TcLibrary;
}) {
  const offerable = useMemo(() => offerableOptions(options), [options]);
  const choices = doc.financingChoices;
  const full = choices.length >= CONSULT_FINANCING_MAX;
  const unavailable = choices.filter((c) => !offerable.some((o) => sameChoice(choiceOf(o), c)));
  const cash = cashDiscountCents(portionCents, library.financing_config ?? null);

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Patient portion {formatCents(portionCents)}. Pick up to {CONSULT_FINANCING_MAX} monthly options to show. Amounts
        follow the plan — if the plan changes, they update.
      </p>

      {offerable.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No financing options apply to this patient portion. Set up providers in Library → Financing.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {offerable.map((o) => {
            const choice = choiceOf(o);
            const checked = choices.some((c) => sameChoice(c, choice));
            const disabled = !checked && full;
            return (
              <li key={`${o.providerKey}-${o.months}`}>
                <label
                  className={`flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm ${
                    disabled ? "opacity-60" : "cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => update((d) => ({ ...d, financingChoices: toggleChoice(d.financingChoices, choice) }))}
                    aria-label={`${o.providerLabel} ${o.months} months`}
                  />
                  <span className="flex-1">
                    {o.providerLabel} · {o.months} months{o.isPromo ? " · promo" : ""}
                  </span>
                  <span className="font-semibold">{formatCents(o.monthlyCents)}/mo</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && <p className="text-xs text-muted-foreground">Up to {CONSULT_FINANCING_MAX} options — untick one to pick another.</p>}

      {unavailable.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {unavailable.length} saved option{unavailable.length === 1 ? " no longer applies" : "s no longer apply"} to this
          patient portion and won't be shown.{" "}
          <button
            type="button"
            className="underline"
            onClick={() =>
              update((d) => ({
                ...d,
                financingChoices: d.financingChoices.filter((c) => offerable.some((o) => sameChoice(choiceOf(o), c))),
              }))
            }
          >
            Remove {unavailable.length === 1 ? "it" : "them"}
          </button>
        </div>
      )}

      <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
        <span>
          Show pay in full
          <span className="block text-xs text-muted-foreground">
            {cash.enabled
              ? `${formatCents(cash.discountedCents)} with the ${cash.percent}% pay-in-full discount`
              : formatCents(portionCents)}
          </span>
        </span>
        <Switch
          checked={doc.showPayInFull}
          onCheckedChange={(v) => update((d) => ({ ...d, showPayInFull: v }))}
          aria-label="Show pay in full"
        />
      </label>
    </div>
  );
}

// ── Next step ───────────────────────────────────────────────────────────────

function NextStepEditor({ doc, update }: { doc: TcConsultDocument; update: Update }) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="consult-next-step" className="text-sm font-medium text-foreground">
          Next step <span className="text-xs font-normal text-muted-foreground">(shown to the patient)</span>
        </label>
        <Textarea
          id="consult-next-step"
          rows={3}
          maxLength={CONSULT_NEXT_STEP_MAX}
          placeholder="e.g. Schedule your first visit — we'll start with the upper right."
          value={doc.nextStep}
          onChange={(e) => {
            const nextStep = e.target.value;
            update((d) => ({ ...d, nextStep }));
          }}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="consult-presenter-notes" className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          <Lock className="w-3.5 h-3.5" />
          Presenter notes{" "}
          <span className="text-xs font-normal text-muted-foreground">(private — never shown to the patient)</span>
        </label>
        <Textarea
          id="consult-presenter-notes"
          rows={5}
          maxLength={CONSULT_PRESENTER_NOTES_MAX}
          value={doc.presenterNotes}
          onChange={(e) => {
            const presenterNotes = e.target.value;
            update((d) => ({ ...d, presenterNotes }));
          }}
        />
      </div>
    </div>
  );
}
