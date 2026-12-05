/**
 * Settings → Consult content (CB-T) — the office's content library.
 *
 * The patient-facing blocks the Consult Builder fills a consult from, grouped
 * by kind, filterable by case type. CareIN's wording starts NOT approved in
 * every office; a coordinator can only use a block once the office approved
 * its CURRENT wording.
 *
 * Everyone on the TC settings page (tc.full) reads it. Approve as written,
 * Edit (saving = approving), Use CareIN's wording, Disable / Enable and Add a
 * block need tc.consult_content (admin + office); the server's `canEdit`
 * decides whether the buttons are shown, and the server refuses everyone
 * else regardless.
 *
 * Plain text only: wording renders as text (BlockWording), and the editor
 * checks the same shared rules the server enforces before Save is enabled.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, RefreshCw } from "lucide-react";
import type { OfficeId } from "@shared/tc/contract";
import {
  CONSULT_BLOCK_KIND_LABELS,
  CONSULT_BLOCK_KINDS,
  CONSULT_CASE_TYPE_LABELS,
  CONSULT_CASE_TYPES,
  CONSULT_WAIT_STAGES_MAX,
  CONSULT_WAIT_STAGES_MIN,
  ConsultBlockContent,
  consultBlockDisplayTitle,
  consultEditableFromStored,
  type ConsultBlockContent as Content,
  type ConsultBlockKind,
  type ConsultCaseType,
  type TcConsultBlock,
  type TcConsultContentLibrary,
} from "@shared/tc/consultContent";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  addConsultBlock,
  approveConsultBlock,
  getConsultContent,
  resetConsultBlock,
  saveConsultBlock,
  setConsultBlockDisabled,
  tcErrorMessage,
} from "@/features/tc/api";
import { BlockWording } from "@/features/tc/consult/BlockWording";

type Filter = ConsultCaseType | "all";

function blockTitle(b: TcConsultBlock): string {
  return consultBlockDisplayTitle(b);
}

/** Wording that needs attention, shown as plain text exactly as stored (string fields only). */
function StoredWording({ stored }: { stored: unknown }) {
  const lines: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      if (v.trim() !== "" && v !== "intro" && v !== "education" && v !== "if_we_wait" && v !== "next_steps") lines.push(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v as Record<string, unknown>).forEach(walk);
  };
  walk(stored);
  return (
    <div className="space-y-1" data-testid="stored-wording">
      {lines.length === 0 ? (
        <p className="text-xs text-muted-foreground">(No readable wording is stored.)</p>
      ) : (
        lines.map((l, i) => (
          <p key={i} className="whitespace-pre-line text-sm text-foreground/90 break-words">
            {l}
          </p>
        ))
      )}
    </div>
  );
}

function shortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function ConsultContentSection({ office }: { office: OfficeId }) {
  const [lib, setLib] = useState<TcConsultContentLibrary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getConsultContent(office)
      .then(setLib)
      .catch((e: unknown) => setError(tcErrorMessage(e)))
      .finally(() => setLoading(false));
  }, [office]);
  useEffect(load, [load]);

  const run = async (key: string, fn: () => Promise<TcConsultContentLibrary>): Promise<boolean> => {
    setBusy(key);
    setActionError(null);
    try {
      setLib(await fn());
      return true;
    } catch (e: unknown) {
      setActionError(tcErrorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const shown = useMemo(
    () => (lib ? lib.blocks.filter((b) => filter === "all" || b.caseTypes.includes(filter)) : []),
    [lib, filter],
  );

  if (loading && !lib) {
    return (
      <div className="flex items-center gap-2 py-16 justify-center text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
        <span className="text-sm">Loading consult content…</span>
      </div>
    );
  }
  if (!lib) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm text-muted-foreground">{error ?? "Couldn't load the consult content."}</p>
        <Button variant="outline" size="sm" onClick={load}>
          <RefreshCw className="w-4 h-4 mr-1" aria-hidden /> Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="consult-content">
      <div className="bg-card rounded-xl border border-border p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">Consult content</h2>
            <p className="text-xs text-muted-foreground max-w-2xl">
              The wording a consult is filled from when a coordinator picks a case type. Patients read it, so each block
              must be approved by your office before coordinators can use it. Coordinators choose blocks; they can't
              change the wording.
            </p>
          </div>
          {lib.canEdit && (
            <Button size="sm" variant="outline" onClick={() => setAdding(true)} disabled={adding || lib.customCount >= lib.customMax}>
              <Plus className="w-4 h-4 mr-1" aria-hidden /> Add a block
            </Button>
          )}
        </div>
        <div
          role="status"
          data-testid="consult-content-banner"
          className={`rounded-lg border px-3 py-2 text-sm ${
            lib.needsApproval > 0
              ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
          }`}
        >
          {lib.needsApproval > 0
            ? `${lib.needsApproval} block${lib.needsApproval === 1 ? "" : "s"} still need${lib.needsApproval === 1 ? "s" : ""} approval before coordinators can use ${lib.needsApproval === 1 ? "it" : "them"}.`
            : "Every enabled block is approved."}
        </div>
        {!lib.canEdit && (
          <p className="text-xs text-muted-foreground" data-testid="consult-content-readonly">
            Read only. An admin or office manager approves and edits this wording.
          </p>
        )}
        {lib.canEdit && lib.customCount >= lib.customMax && (
          <p className="text-xs text-muted-foreground">Your office has {lib.customMax} blocks of its own, the most allowed.</p>
        )}
        {actionError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400" data-testid="consult-content-error">
            Not saved: {actionError}
          </p>
        )}
        <div role="radiogroup" aria-label="Show case type" className="flex flex-wrap gap-1.5">
          {(["all", ...CONSULT_CASE_TYPES] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={filter === t}
              onClick={() => setFilter(t)}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                filter === t ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              {t === "all" ? "All case types" : CONSULT_CASE_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </div>

      {adding && (
        <BlockEditor
          mode="new"
          onCancel={() => setAdding(false)}
          busy={busy === "new"}
          onSave={async (content, caseTypes) => {
            const ok = await run("new", () => addConsultBlock(office, { content, caseTypes: caseTypes ?? [] }));
            if (ok) setAdding(false);
          }}
        />
      )}

      {CONSULT_BLOCK_KINDS.map((kind) => {
        const blocks = shown.filter((b) => b.kind === kind);
        if (blocks.length === 0) return null;
        return (
          <section key={kind} className="space-y-2" aria-label={CONSULT_BLOCK_KIND_LABELS[kind]}>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{CONSULT_BLOCK_KIND_LABELS[kind]}</h3>
            {blocks.map((b) =>
              editing === b.key ? (
                <BlockEditor
                  key={b.key}
                  mode="edit"
                  block={b}
                  busy={busy === b.key}
                  onCancel={() => setEditing(null)}
                  onSave={async (content, caseTypes) => {
                    const ok = await run(b.key, () =>
                      saveConsultBlock(office, b.key, {
                        baseVersion: b.version,
                        content,
                        ...(b.source === "custom" && caseTypes ? { caseTypes } : {}),
                      }),
                    );
                    if (ok) setEditing(null);
                  }}
                />
              ) : (
                <BlockCard
                  key={b.key}
                  block={b}
                  canEdit={lib.canEdit}
                  busy={busy === b.key}
                  onApprove={() => {
                    const hash = b.contentHash;
                    if (hash) void run(b.key, () => approveConsultBlock(office, b.key, { baseVersion: b.version, contentHash: hash }));
                  }}
                  onEdit={() => setEditing(b.key)}
                  onReset={() => void run(b.key, () => resetConsultBlock(office, b.key, { baseVersion: b.version }))}
                  onToggleDisabled={() =>
                    void run(b.key, () => setConsultBlockDisabled(office, b.key, { baseVersion: b.version, disabled: !b.disabled }))
                  }
                />
              ),
            )}
          </section>
        );
      })}
    </div>
  );
}

function Chip({ tone, children, testId }: { tone: "amber" | "green" | "blue" | "grey"; children: React.ReactNode; testId?: string }) {
  const tones = {
    amber: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
    green: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
    blue: "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
    grey: "bg-muted text-muted-foreground",
  };
  return (
    <span data-testid={testId} className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

function BlockCard({
  block,
  canEdit,
  busy,
  onApprove,
  onEdit,
  onReset,
  onToggleDisabled,
}: {
  block: TcConsultBlock;
  canEdit: boolean;
  busy: boolean;
  onApprove: () => void;
  onEdit: () => void;
  onReset: () => void;
  onToggleDisabled: () => void;
}) {
  const [open, setOpen] = useState(false);
  const approved = block.approval === "approved";
  return (
    <div data-testid={`content-block-${block.key}`} className={`bg-card rounded-lg border border-border p-3 space-y-2 ${block.disabled ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">{blockTitle(block)}</p>
          <div className="flex flex-wrap gap-1">
            {block.caseTypes.map((t) => (
              <Chip key={t} tone="grey">
                {CONSULT_CASE_TYPE_LABELS[t]}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1" data-testid={`content-block-status-${block.key}`}>
          {block.disabled && <Chip tone="grey">Disabled</Chip>}
          {block.attention ? (
            <Chip tone="amber">This office's wording needs attention</Chip>
          ) : approved ? (
            <Chip tone="green">
              Approved by {block.approvedBy} on {shortDate(block.approvedAt)}
            </Chip>
          ) : block.approval === "outdated" ? (
            <Chip tone="amber">Wording changed since it was approved, not approved yet</Chip>
          ) : block.wording === "careIn" ? (
            <Chip tone="amber">CareIN's wording, not approved yet</Chip>
          ) : (
            <Chip tone="amber">Not approved yet</Chip>
          )}
          {block.source === "custom" ? (
            <Chip tone="blue">Added by this office</Chip>
          ) : block.wording === "office" ? (
            <Chip tone="blue">This office's own wording</Chip>
          ) : null}
        </div>
      </div>

      {block.attention ? (
        <div className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50/60 p-2 dark:border-amber-900 dark:bg-amber-950/30">
          <p className="text-xs text-amber-900 dark:text-amber-200" data-testid={`content-block-attention-${block.key}`}>
            Not usable until it is fixed: {block.attention.problem}. Your wording is kept exactly as saved — Edit to fix it
            {block.source === "careIn" ? ", or use CareIN's wording instead" : ""}.
          </p>
          <StoredWording stored={block.attention.stored} />
        </div>
      ) : block.content ? (
        open ? <BlockWording content={block.content} /> : <BlockWording content={block.content} compact />
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setOpen((v) => !v)}>
          {open ? "Show less" : "Read"}
        </Button>
        {canEdit && (
          <>
            {!approved && !block.disabled && !block.attention && (
              <Button type="button" size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={onApprove}>
                Approve as written
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={onEdit}>
              Edit
            </Button>
            {block.source === "careIn" && (block.wording === "office" || block.approval !== "not_approved") && (
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={onReset}>
                Use CareIN's wording
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={onToggleDisabled}>
              {block.disabled ? "Enable" : "Disable"}
            </Button>
          </>
        )}
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" aria-label="Saving" />}
      </div>
    </div>
  );
}

function emptyContent(kind: ConsultBlockKind): Content {
  switch (kind) {
    case "intro":
      return { kind, title: "", body: "" };
    case "next_steps":
      return { kind, title: "", body: "" };
    case "education":
      return { kind, title: "", body: "", videoUrl: null };
    case "if_we_wait":
      return { kind, condition: "", stages: Array.from({ length: CONSULT_WAIT_STAGES_MIN }, () => ({ label: "", sentence: "" })) };
  }
}

const field = "w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

/** Edit a block's wording (saving approves it), or add a block of the office's own. */
function BlockEditor({
  mode,
  block,
  busy,
  onSave,
  onCancel,
}: {
  mode: "edit" | "new";
  block?: TcConsultBlock;
  busy: boolean;
  onSave: (content: Content, caseTypes: ConsultCaseType[] | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [content, setContent] = useState<Content>(() =>
    !block
      ? emptyContent("intro")
      : block.content
        ? structuredClone(block.content)
        : consultEditableFromStored(block.kind, block.attention?.stored),
  );
  const [caseTypes, setCaseTypes] = useState<ConsultCaseType[]>(() => (block ? [...block.caseTypes] : []));
  const isCustom = mode === "new" || block?.source === "custom";

  const parsed = ConsultBlockContent.safeParse(content);
  const problem = parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the wording");
  const typesProblem = isCustom && caseTypes.length === 0 ? "Pick at least one case type" : null;

  return (
    <div className="bg-card rounded-lg border border-primary/40 p-3 space-y-3" data-testid={`content-editor-${block?.key ?? "new"}`}>
      <p className="text-sm font-semibold text-foreground">
        {mode === "new" ? "Add a block" : `Edit: ${block ? blockTitle(block) : ""}`}
      </p>
      {mode === "new" && (
        <div role="radiogroup" aria-label="Kind of block" className="flex flex-wrap gap-1.5">
          {CONSULT_BLOCK_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={content.kind === k}
              onClick={() => setContent(emptyContent(k))}
              className={`rounded-full border px-2.5 py-1 text-xs ${content.kind === k ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border"}`}
            >
              {CONSULT_BLOCK_KIND_LABELS[k]}
            </button>
          ))}
        </div>
      )}
      {isCustom && (
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium text-foreground">Fits these case types</legend>
          <div className="flex flex-wrap gap-3">
            {CONSULT_CASE_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={caseTypes.includes(t)}
                  onChange={(e) =>
                    setCaseTypes((prev) => (e.target.checked ? CONSULT_CASE_TYPES.filter((x) => x === t || prev.includes(x)) : prev.filter((x) => x !== t)))
                  }
                />
                {CONSULT_CASE_TYPE_LABELS[t]}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {content.kind === "if_we_wait" ? (
        <div className="space-y-2">
          <label className="block space-y-1 text-xs font-medium">
            Condition
            <input aria-label="Condition" className={field} value={content.condition} onChange={(e) => setContent({ ...content, condition: e.target.value })} />
          </label>
          {content.stages.map((st, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-[12rem_1fr_auto] gap-2 items-end">
              <label className="block space-y-1 text-xs font-medium">
                Stage {i + 1} label
                <input
                  aria-label={`Stage ${i + 1} label`}
                  className={field}
                  value={st.label}
                  onChange={(e) => setContent({ ...content, stages: content.stages.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                One sentence
                <input
                  aria-label={`Stage ${i + 1} sentence`}
                  className={field}
                  value={st.sentence}
                  onChange={(e) => setContent({ ...content, stages: content.stages.map((x, j) => (j === i ? { ...x, sentence: e.target.value } : x)) })}
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 text-xs"
                disabled={content.stages.length <= CONSULT_WAIT_STAGES_MIN}
                onClick={() => setContent({ ...content, stages: content.stages.filter((_, j) => j !== i) })}
              >
                Remove
              </Button>
            </div>
          ))}
          {content.stages.length < CONSULT_WAIT_STAGES_MAX && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setContent({ ...content, stages: [...content.stages, { label: "", sentence: "" }] })}
            >
              Add a stage
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            Every "If we wait" block is shown with a fixed note that it is a general example, not the patient's own teeth.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="block space-y-1 text-xs font-medium">
            Title
            <input aria-label="Title" className={field} value={content.title} onChange={(e) => setContent({ ...content, title: e.target.value })} />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            Wording (short paragraphs, a blank line between them)
            <Textarea aria-label="Wording" rows={6} value={content.body} onChange={(e) => setContent({ ...content, body: e.target.value })} />
          </label>
          {content.kind === "education" && (
            <label className="block space-y-1 text-xs font-medium">
              Video link (optional, YouTube or Vimeo; saved only, not shown to patients yet)
              <input
                aria-label="Video link"
                className={field}
                value={content.videoUrl ?? ""}
                onChange={(e) => setContent({ ...content, videoUrl: e.target.value.trim() === "" ? null : e.target.value.trim() })}
              />
            </label>
          )}
        </div>
      )}

      <p className={`text-xs ${problem || typesProblem ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`} data-testid="content-editor-problem">
        {problem ?? typesProblem ?? "Plain text only. Saving approves this wording in your name."}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy || !parsed.success || typesProblem !== null}
          onClick={() => parsed.success && void onSave(parsed.data, isCustom ? caseTypes : null)}
        >
          Save and approve
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
