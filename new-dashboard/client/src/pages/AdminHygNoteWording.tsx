/**
 * /admin/hyg-note-wording — Administration → Hygiene note wording (HN-1).
 *
 * Each office can save one line of its own wording per "Done today" item.
 * When a hygienist ticks that item, the line is added to the visit note — the
 * note she previews, stages and Sends herself. Nothing on this page writes to
 * Open Dental, and nothing is switched on until an admin saves it On.
 *
 * WHAT THE SERVER OWNS: what is saved (every save answers the row as read
 * back), the office (the validated ?office=, one of this practice's offices),
 * and every refusal — including wording Open Dental would not receive
 * unchanged. This page runs the same contract rules as you type so you see a
 * problem first; the server checks again regardless.
 *
 * THE SAMPLE NOTE is the real `renderVisitNote` on fixed, made-up sample data
 * (an Adult Prophy Recall with every item that has an On line ticked), drawn
 * from the rows as they stand on this page. It is never a patient.
 *
 * Under /admin, so admin.all is the route gate (ROUTE_PERMISSIONS) and the
 * server's PUT gate. A card on the hub; no nav tab.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, FileText, Loader2, RefreshCw, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ALL_OFFICES, useOffice } from "@/contexts/OfficeContext";
import { HygApiError, fetchNoteLines, saveNoteLine } from "@/features/hyg/api";
import { asOfficeKey, servedOfficeKeys } from "@/lib/officeKeys";
import {
  HYG_NOTE_LINE_MAX,
  HYG_NOTE_LINE_PROBLEM_MESSAGES,
  HYG_NOTE_LINE_SUGGESTIONS,
  HYG_NOTE_LINE_TRIGGER_LABELS,
  noteLineTextProblem,
  onNoteLines,
  sampleDoneTodayFor,
  type HygNoteLineState,
} from "@shared/hyg/noteLines";
import { renderVisitNote } from "@shared/hyg/noteTemplates";
import type { OfficeId } from "@shared/tc/contract";

function errorText(e: unknown): string {
  if (e instanceof HygApiError) return e.message;
  return e instanceof Error ? e.message : "Something went wrong";
}

/** The sample note: the real renderer, made-up data, every On line's item ticked. */
function sampleNote(lines: readonly HygNoteLineState[]): string {
  const on = onNoteLines(lines);
  const doneToday = ["prophy", ...sampleDoneTodayFor(on).filter((id) => id !== "prophy")];
  return renderVisitNote({
    visitType: "adult_prophy_recall",
    fields: {
      ste: { grades: ["WNL"], detail: "" },
      hte: { grades: ["WNL"], detail: "" },
      plaque: { grades: ["Minimal"], detail: "" },
      calculus: { grades: ["Slight"], detail: "" },
      bleeding: { grades: ["Minimal"], detail: "" },
    },
    chiefComplaint: "None",
    findings: "",
    rtc: "",
    doneToday,
    xrayTypes: [],
    productsDispensed: [],
    recallMonths: 6,
    perioChartUpdated: null,
    officeNoteLines: on,
  }).join("\n");
}

function LineRow({
  office,
  saved,
  draft,
  onDraft,
  onSaved,
}: {
  office: OfficeId;
  saved: HygNoteLineState;
  draft: HygNoteLineState;
  onDraft: (next: HygNoteLineState) => void;
  onSaved: (next: HygNoteLineState) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const text = draft.text.trim();
  const problem = draft.text.length === 0 && !draft.enabled ? null : noteLineTextProblem(text);
  const dirty = text !== saved.text || draft.enabled !== saved.enabled;
  const suggestion = HYG_NOTE_LINE_SUGGESTIONS[draft.trigger];
  const id = `hyg-note-line-${draft.trigger}`;

  async function save() {
    setBusy(true);
    setError(null);
    setJustSaved(false);
    try {
      const next = await saveNoteLine(office, draft.trigger, { text, enabled: draft.enabled });
      onSaved(next);
      setJustSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5 p-3" data-testid={`note-line-row-${draft.trigger}`}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="w-40 shrink-0 text-sm font-medium text-foreground">
          {HYG_NOTE_LINE_TRIGGER_LABELS[draft.trigger]}
        </label>
        <Input
          id={id}
          value={draft.text}
          maxLength={HYG_NOTE_LINE_MAX}
          placeholder="No wording — nothing is added to the note"
          onChange={(e) => {
            setJustSaved(false);
            onDraft({ ...draft, text: e.target.value });
          }}
          className="min-w-[16rem] flex-1"
          aria-invalid={problem !== null}
          aria-describedby={problem ? `${id}-problem` : undefined}
          data-testid={`note-line-text-${draft.trigger}`}
        />
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch
            checked={draft.enabled}
            onCheckedChange={(v) => {
              setJustSaved(false);
              onDraft({ ...draft, enabled: v });
            }}
            aria-label={`${HYG_NOTE_LINE_TRIGGER_LABELS[draft.trigger]} line on`}
            data-testid={`note-line-switch-${draft.trigger}`}
          />
          {draft.enabled ? "On" : "Off"}
        </label>
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={busy || !dirty || problem !== null || text.length === 0}
          className="gap-1.5"
          data-testid={`note-line-save-${draft.trigger}`}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Save className="h-3.5 w-3.5" aria-hidden />}
          Save
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3 pl-0 text-xs sm:pl-42">
        {suggestion && draft.text !== suggestion ? (
          <button
            type="button"
            className="text-primary underline-offset-2 hover:underline"
            onClick={() => {
              setJustSaved(false);
              onDraft({ ...draft, text: suggestion });
            }}
            data-testid={`note-line-suggest-${draft.trigger}`}
          >
            Use suggested wording
          </button>
        ) : null}
        {problem ? (
          <span id={`${id}-problem`} role="alert" className="text-red-700 dark:text-red-300">
            {HYG_NOTE_LINE_PROBLEM_MESSAGES[problem]}
          </span>
        ) : null}
        {error ? (
          <span role="alert" className="text-red-700 dark:text-red-300" data-testid={`note-line-error-${draft.trigger}`}>
            Not saved: {error}
          </span>
        ) : null}
        {justSaved && !dirty ? (
          <span className="text-emerald-700 dark:text-emerald-300" data-testid={`note-line-saved-${draft.trigger}`}>
            Saved{saved.enabled ? " — prints when this item is ticked" : " — Off, does not print"}
          </span>
        ) : dirty ? (
          <span className="text-amber-700 dark:text-amber-300">Not saved yet</span>
        ) : null}
      </div>
    </div>
  );
}

function OfficeNoteLines({ office }: { office: OfficeId }) {
  const [saved, setSaved] = useState<HygNoteLineState[] | null>(null);
  const [drafts, setDrafts] = useState<HygNoteLineState[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const lines = await fetchNoteLines(office);
      setSaved(lines);
      setDrafts(lines);
    } catch (e) {
      setError(errorText(e));
    }
  }, [office]);

  useEffect(() => {
    setSaved(null);
    void load();
  }, [load]);

  const preview = useMemo(() => sampleNote(drafts), [drafts]);

  if (error) {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> Could not load the note wording: {error}
        </span>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }
  if (!saved) {
    return (
      <div className="flex justify-center py-10 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="note-line-rows">
        {drafts.map((draft, i) => (
          <LineRow
            key={draft.trigger}
            office={office}
            saved={saved[i]}
            draft={draft}
            onDraft={(next) => setDrafts((d) => d.map((x) => (x.trigger === next.trigger ? next : x)))}
            onSaved={(next) => {
              setSaved((s) => (s ? s.map((x) => (x.trigger === next.trigger ? next : x)) : s));
              setDrafts((d) => d.map((x) => (x.trigger === next.trigger ? next : x)));
            }}
          />
        ))}
      </div>
      <div className="space-y-2">
        <div className="text-xs font-medium text-muted-foreground">
          Sample note — made-up Adult Prophy Recall with every item that has an On line ticked. Not a patient.
        </div>
        <pre
          className="max-h-[36rem] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed text-foreground"
          data-testid="note-line-sample"
        >
          {preview}
        </pre>
        <p className="text-xs text-muted-foreground">
          The sample shows the rows as they stand on this page. A row prints in real notes only once it is saved On. A note
          already staged or sent keeps the words it had.
        </p>
      </div>
    </div>
  );
}

export default function AdminHygNoteWording() {
  const { office, offices, loading, error } = useOffice();
  const inScope = servedOfficeKeys(offices);
  const [chosen, setChosen] = useState<OfficeId | null>(null);
  const [generation, setGeneration] = useState(0);
  const nameOf = (id: string) => offices.find((o) => o.officeId === id)?.officeName ?? id;

  const active: OfficeId | null =
    office === ALL_OFFICES ? (chosen && inScope.includes(chosen) ? chosen : inScope[0] ?? null) : asOfficeKey(office);

  return (
    <div className="mx-auto max-w-6xl p-6" data-testid="admin-hyg-note-wording">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground">
            <FileText className="h-5 w-5 text-muted-foreground" aria-hidden /> Hygiene note wording
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Optional wording for each &ldquo;Done today&rdquo; item. When a hygienist ticks the item, the line is added to
            the visit note she reviews and sends. Each office has its own; nothing is added until you save a line On.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setGeneration((n) => n + 1)} className="gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading offices…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          Could not load the office list: {error}
        </p>
      ) : !active ? (
        <p className="text-sm text-muted-foreground" data-testid="note-line-no-office">
          Note wording is kept per office. Choose an office in the office menu.
        </p>
      ) : (
        <div className="space-y-4" key={generation}>
          {office === ALL_OFFICES && inScope.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="note-line-office-choice">
              <span className="text-xs text-muted-foreground">Office:</span>
              {inScope.map((o) => (
                <Button key={o} size="sm" variant={o === active ? "default" : "outline"} onClick={() => setChosen(o)}>
                  {nameOf(o)}
                </Button>
              ))}
            </div>
          ) : null}
          <OfficeNoteLines key={active} office={active} />
        </div>
      )}
    </div>
  );
}
