/**
 * Referrals on a TC case, or on a checkout (queue item 53, R2).
 *
 * ONE component for both places, the way the checkout sidebar is one
 * component for the row and the toast:
 *  - on the case page: the case's referrals, "New referral", and each one's
 *    next step (Submit for sign-off / Withdraw / Cancel / Edit a draft);
 *  - in the checkout sidebar (`compact`): the chip item 50 left as a
 *    placeholder goes live — None / Staged / Pending Dr. sign-off / Approved —
 *    with "Start referral" beside it.
 *
 * The PATIENT is never chosen here: the server takes it from the case or the
 * checkout. NOTHING SENDS: an approved referral says so honestly. Every state
 * shown is what the server answered after it stored the change. Dark while
 * referrals is off for the office (compact mode keeps the old "None" line, so
 * the sidebar reads the same as before).
 */
import { useCallback, useEffect, useState } from "react";
import { teethText } from "@shared/hyg/teeth";
import { toast } from "sonner";
import { Download, Loader2, Paperclip, Plus, Send } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { tcErrorMessage } from "@/features/tc/api";
import {
  createReferral,
  getReferralsStatus,
  getReferralTemplates,
  listDirectory,
  listReferralAttachments,
  listReferrals,
  openDirectoryForm,
  openReferralAttachment,
  referralVerb,
  updateReferral,
  uploadReferralAttachment,
} from "@/features/tc/referrals/referralsApi";
import { AttachmentZone } from "@/features/tc/referrals/AttachmentZone";
import { SpecialistFormLink, SpecialistFormPane } from "@/features/tc/referrals/SpecialistFormPanel";
import { RequestedItemsChecklist } from "@/features/tc/referrals/RequestedItems";
import {
  REFERRAL_DIALOG_BODY_CLASS,
  REFERRAL_DIALOG_CONTENT_CLASS,
  REFERRAL_LONG_TEXT_CLASS,
} from "@/features/tc/referrals/longText";
import { ProviderPicker } from "@/features/tc/providers/ProviderPicker";
import { listActiveProviders } from "@/features/tc/providers/providersApi";
import type { OfficeId } from "@shared/tc/contract";
import type { TcProviderEntry } from "@shared/tc/providers";
import {
  REFERRAL_EXTERNAL_FILE_TAG,
  REFERRAL_QUIET_CHIP,
  REFERRAL_READY_TO_SEND_COPY,
  REFERRAL_SPECIALIST_FILES_HEADING,
  TC_REFERRAL_CHIP_LABELS,
  TC_REFERRAL_STATUS_LABELS,
  TC_REFERRAL_URGENCY_LABELS,
  TcReferralInput,
  TcReferralUrgency,
  keepAskedFor,
  referralChipTop,
  referralFindingsBadge,
  referralLastContactLine,
  referralResponseBadges,
  referralViewedBadge,
  referralReturnedLine,
  specialistAttachments,
  staffAttachments,
  uncheckedAskedFor,
  uncheckedConfirmText,
  type TcReferral,
  type TcReferralAttachment,
  type TcReferralDirectoryEntry,
  type TcReferralRequestedItem,
  type TcReferralStatus,
  type TcReferralTeeth,
} from "@shared/tc/referrals";
import { fillReferralTemplate, templateBody, type ReferralTemplateState } from "@shared/tc/referralTemplates";
import { templateValuesFromForm } from "@/features/tc/referrals/referralTemplatePrefill";

type Source = { caseId: string } | { handoffId: string };

const STATUS_TONE: Partial<Record<TcReferralStatus, string>> = {
  draft: "bg-muted text-foreground",
  pending_signoff: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  declined: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  // R6: reachable now through the manual marks.
  sent: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300",
  acknowledged: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300",
  patient_seen: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-300",
};

/**
 * The responses a referral has collected, shown without opening it: a
 * "Received" badge (the specialist confirmed, from their link or marked by
 * staff), a "Patient scheduled <date>" badge, and — quiet, a line, not a
 * badge — what happened to the patient's email. RF-1c adds the quiet chip,
 * "No reply 7+ days", on a sent referral nothing has come back on (derived by
 * the server on read; it sends nothing). Renders nothing when there is
 * nothing to say. `hideReceived` drops the badge where the status already
 * says "Acknowledged"; `withPatientEmail` false leaves the line out where
 * there is no room. SP-1b adds "Findings received <date>": the specialist
 * sent findings back through the secure page since the send.
 */
export function ReferralResponseSignals({
  referral,
  hideReceived = false,
  withPatientEmail = true,
}: {
  referral: Pick<TcReferral, "received" | "scheduledDate" | "patientEmail" | "quiet" | "viewed" | "findings">;
  hideReceived?: boolean;
  withPatientEmail?: boolean;
}) {
  const b = { ...referralResponseBadges(referral), viewed: referralViewedBadge(referral), findings: referralFindingsBadge(referral) };
  const received = hideReceived ? null : b.received;
  const line = withPatientEmail ? b.patientEmail : null;
  const quiet = referral.quiet ?? null;
  if (!received && !b.scheduled && !b.viewed && !b.findings && !line && !quiet) return null;
  return (
    <>
      {(received || b.scheduled || b.viewed || b.findings || quiet) && (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {quiet && (
            <Badge
              variant="outline"
              className="border-transparent bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300"
              title={`Nothing back from the specialist in ${quiet.days} days. Nothing is sent automatically.`}
              data-testid="referral-quiet-chip"
            >
              {REFERRAL_QUIET_CHIP}
            </Badge>
          )}
          {b.viewed && (
            <Badge
              variant="outline"
              className="border-transparent bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-300"
              title="The specialist's office opened the referral on the secure page, after the emailed code"
              data-testid="referral-response-viewed"
            >
              {b.viewed}
            </Badge>
          )}
          {b.findings && (
            <Badge
              variant="outline"
              className="border-transparent bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-300"
              title="The specialist's office sent findings back through the secure referral page"
              data-testid="referral-response-findings"
            >
              {b.findings}
            </Badge>
          )}
          {received && (
            <Badge
              variant="outline"
              className="border-transparent bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300"
              title={b.receivedTitle ?? undefined}
              data-testid="referral-response-received"
            >
              {received}
            </Badge>
          )}
          {b.scheduled && (
            <Badge
              variant="outline"
              className="border-transparent bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              data-testid="referral-response-scheduled"
            >
              {b.scheduled}
            </Badge>
          )}
        </span>
      )}
      {line && (
        <p className="w-full text-xs text-muted-foreground" data-testid="referral-response-patient-email">
          {line}
        </p>
      )}
    </>
  );
}

export function ReferralStatusBadge({ status }: { status: TcReferralStatus }) {
  return (
    <Badge variant="outline" className={`border-transparent ${STATUS_TONE[status] ?? ""}`} data-testid="tc-referral-status">
      {TC_REFERRAL_STATUS_LABELS[status]}
    </Badge>
  );
}

/** "#3, #14" / "B, I" (primary) / "Whole mouth" / "" */
export function teethLabel(t: TcReferralTeeth): string {
  if (t === "mouth") return "Whole mouth";
  return t.length ? teethText(t) : "";
}

// ── Attachments (item 55) ───────────────────────────────────────────────────

/**
 * Upload chosen files one by one onto a saved referral. Every file's own
 * result is kept: what landed, and what did not and why — never "uploaded"
 * for a file the server did not store.
 */
export async function uploadAll(
  files: readonly File[],
  uploadOne: (file: File) => Promise<TcReferralAttachment>,
): Promise<{ stored: TcReferralAttachment[]; failed: { name: string; message: string }[] }> {
  const stored: TcReferralAttachment[] = [];
  const failed: { name: string; message: string }[] = [];
  for (const f of files) {
    try {
      stored.push(await uploadOne(f));
    } catch (e) {
      failed.push({ name: f.name, message: tcErrorMessage(e) });
    }
  }
  return { stored, failed };
}

/** Say what did not attach, file by file. */
export function reportFailedUploads(failed: { name: string; message: string }[]) {
  for (const f of failed) toast.error(`${f.name} was not attached: ${f.message}`);
}

/**
 * After a referral is saved from the form: its files, THEN the submit when
 * asked. Files go first so the doctor sees them at sign-off; a file that did
 * not land keeps the referral a draft — nothing goes to the doctor missing an
 * X-ray someone meant to attach. Says what happened; throws only if the
 * submit itself is refused.
 */
export async function attachThenSubmit(
  office: OfficeId,
  referralId: string,
  submit: boolean,
  chosen: readonly File[],
): Promise<void> {
  const { failed } = await uploadAll(chosen, (f) => uploadReferralAttachment(office, referralId, f));
  if (failed.length > 0) {
    reportFailedUploads(failed);
    if (submit) toast.error("Kept as a draft so the missing file can be added before sign-off");
    return;
  }
  if (submit) {
    const moved = await referralVerb(office, referralId, "submit");
    toast.success(moved.status === "approved" ? "Referral approved (sign-off not required)" : "Sent for the doctor's sign-off");
  } else {
    toast.success("Referral saved as a draft");
  }
}

/** Open a file (an audited view on the server) in a new tab. */
export async function viewAttachment(open: () => Promise<string>) {
  try {
    const url = await open();
    window.open(url, "_blank", "noopener");
    // The tab has its own copy once it loads; the URL itself is not kept.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    toast.error(tcErrorMessage(e));
  }
}

/**
 * SP-1b: save one EXTERNAL file (sent by the specialist from the secure page)
 * as a download — never opened in a tab, never embedded. The bytes come
 * through the same audited view (`open`); the server also answers it with
 * `Content-Disposition: attachment`, `nosniff` and `CSP: sandbox`.
 */
export async function downloadAttachment(open: () => Promise<string>, fileName: string) {
  try {
    const url = await open();
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    toast.error(tcErrorMessage(e));
  }
}

/**
 * A referral's files, each a View button. STAFF files only (SP-1b): a file the
 * specialist sent is never viewed inline — SpecialistFileList downloads it.
 */
export function AttachmentList({
  attachments,
  onView,
}: {
  attachments: readonly TcReferralAttachment[];
  onView: (a: TcReferralAttachment) => void;
}) {
  const own = staffAttachments(attachments);
  if (own.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" data-testid="referral-attachments">
      {own.map((a) => (
        <li key={a.attachmentId}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={() => onView(a)}
            aria-label={`View ${a.fileName}`}
          >
            <Paperclip className="w-3 h-3" /> {a.fileName}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/**
 * SP-1b: the files the specialist sent from the secure page, in their own
 * group, "From the specialist's office", each tagged "External file" and
 * offered ONLY as a download. They are never virus-scanned: the download is
 * the safety rule. Renders nothing when there are none.
 */
export function SpecialistFileList({
  attachments,
  onDownload,
}: {
  attachments: readonly TcReferralAttachment[];
  onDownload: (a: TcReferralAttachment) => void;
}) {
  const theirs = specialistAttachments(attachments);
  if (theirs.length === 0) return null;
  return (
    <section className="space-y-1.5" data-testid="referral-specialist-files">
      <p className="text-xs font-medium text-muted-foreground">{REFERRAL_SPECIALIST_FILES_HEADING}</p>
      <ul className="flex flex-wrap gap-1.5">
        {theirs.map((a) => (
          <li key={a.attachmentId} className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => onDownload(a)}
              aria-label={`Download ${a.fileName}`}
            >
              <Download className="w-3 h-3" /> {a.fileName}
            </Button>
            <Badge
              variant="outline"
              className="border-transparent bg-amber-50 text-amber-900 text-[10px] dark:bg-amber-950 dark:text-amber-300"
              title="Sent from outside the practice through the secure referral page. Not virus-scanned; it downloads, it is never opened here."
              data-testid="referral-external-file-tag"
            >
              {REFERRAL_EXTERNAL_FILE_TAG}
            </Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── The form ────────────────────────────────────────────────────────────────

interface Draft {
  directoryEntryId: string;
  referringProvider: string;
  specialty: string;
  reason: string;
  teeth: string;
  wholeMouth: boolean;
  urgency: TcReferralUrgency;
  narrative: string;
  /** RF-2: the picked specialist's asked-for items that are ticked. */
  requestedItemsConfirmed: TcReferralRequestedItem[];
}

function draftOf(r: TcReferral | null): Draft {
  return {
    directoryEntryId: r?.directoryEntryId ?? "",
    referringProvider: r?.referringProvider ?? "",
    specialty: r?.specialty ?? "",
    reason: r?.reason ?? "",
    teeth: r && r.teeth !== "mouth" ? r.teeth.join(", ") : "",
    wholeMouth: r?.teeth === "mouth",
    urgency: r?.urgency ?? "routine",
    narrative: r?.narrative ?? "",
    // `?? []`: an object built without the contract's defaults reads as none.
    requestedItemsConfirmed: [...(r?.requestedItemsConfirmed ?? [])],
  };
}

/** "3, 14" → [3, 14]; anything not a tooth 1–32 is an error, not a guess. */
function parseTeeth(text: string): number[] | null {
  const parts = text.split(/[\s,]+/).map((p) => p.replace(/^#/, "")).filter(Boolean);
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 32)) return null;
  return nums;
}

export interface ReferralDialogProps {
  open: boolean;
  editing: TcReferral | null;
  onClose: () => void;
  onSave: (input: TcReferralInput, submit: boolean, files: File[]) => void;
  saving: boolean;
  /** Files the referral already carries (count toward the 5). */
  alreadyAttached?: number;
  /** The office's active specialists, from whichever surface may read them. */
  loadDirectory: () => Promise<TcReferralDirectoryEntry[]>;
  /**
   * The office's active providers (provider directory) for the referring
   * provider pick, from whichever surface may read them. Absent, or a failed
   * read, leaves the field free text.
   */
  loadProviders?: () => Promise<TcProviderEntry[]>;
  /**
   * Chairside (item 54): one button, "Send for Dr. sign-off" — the hygienist
   * does not keep drafts. Otherwise Save draft / Save & submit.
   */
  submitOnly?: boolean;
  /** "this case", "this call", "this visit" — where the patient comes from. */
  sourceLabel?: string;
  /**
   * The office's referral note templates (Settings → Referrals). When the
   * "message to the specialist" one is set, it prefills "Notes for the
   * specialist" — filled from the form as it changes, until someone types in
   * the field; a referral that already has notes is never overwritten. Absent,
   * or a failed read, means no prefill.
   */
  loadTemplates?: () => Promise<ReferralTemplateState[]>;
  /**
   * RF-1: open the picked specialist's own blank referral form (an object URL
   * over the audited route this surface may read). When the picked entry has a
   * form on file, "View <practice>'s referral form" opens it — RF-2: in a pane
   * BESIDE the fields (below them on a narrow screen), inside this dialog, so
   * the fields stay typeable. Absent: no link.
   */
  loadSpecialistForm?: (entryId: string) => Promise<string>;
}

/**
 * The referral form, shared by TC (case + checkout), the hub's New referral,
 * the hygiene visit and the call detail (items 53/54). It never asks for the
 * patient.
 *
 * RF-2: when the picked specialist asks for things, "What <practice> asks
 * for" lists them, ticked = confirmed; switching specialist drops ticks the
 * new one does not ask for. Submitting with any unticked asks "Send anyway?"
 * first — a warning, never a block (Save draft never asks).
 */
export function ReferralDialog({
  open,
  editing,
  onClose,
  onSave,
  saving,
  loadDirectory,
  loadProviders,
  submitOnly = false,
  sourceLabel,
  alreadyAttached = 0,
  loadTemplates,
  loadSpecialistForm,
}: ReferralDialogProps) {
  const [d, setD] = useState<Draft>(draftOf(null));
  const [files, setFiles] = useState<File[]>([]);
  const [entries, setEntries] = useState<TcReferralDirectoryEntry[]>([]);
  // null until (and unless) the provider directory answers: free text meanwhile.
  const [providers, setProviders] = useState<TcProviderEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The office's "message to the specialist" template; "" = none (no prefill).
  const [template, setTemplate] = useState("");
  // Once someone types in the notes field (or the referral already had notes),
  // the template stops filling it: a prefill is a starting point, never an overwrite.
  const [notesOwned, setNotesOwned] = useState(false);
  // RF-2: the specialist's form, shown beside the fields; and the pending
  // "Send anyway?" (the unticked items), or null.
  const [formShown, setFormShown] = useState(false);
  const [confirming, setConfirming] = useState<TcReferralRequestedItem[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setD(draftOf(editing));
    setFiles([]);
    setError(null);
    setFormShown(false);
    setConfirming(null);
    setTemplate("");
    setNotesOwned((editing?.narrative ?? "").trim() !== "");
    loadDirectory()
      .then(setEntries)
      .catch(() => setEntries([]));
    setProviders(null);
    if (loadProviders) {
      loadProviders()
        .then(setProviders)
        .catch(() => setProviders(null));
    }
    if (loadTemplates) {
      // Optional: a read that throws or fails just means no prefill.
      Promise.resolve()
        .then(loadTemplates)
        .then((t) => setTemplate(templateBody(t, "specialist_message")))
        .catch(() => setTemplate(""));
    }
    // loadDirectory / loadProviders / loadTemplates are fresh closures each render; `open` is the trigger.
  }, [open, editing]);

  // The prefill: the template, filled from what the form says now — kept in
  // step with the form until the notes are someone's own.
  const chosenEntry = entries.find((x) => x.entryId === d.directoryEntryId) ?? null;
  const prefill =
    template.trim() === ""
      ? null
      : fillReferralTemplate(
          template,
          templateValuesFromForm({
            specialistName: chosenEntry?.specialistName,
            practiceName: chosenEntry?.practiceName,
            specialty: d.specialty,
            referringProvider: d.referringProvider,
            teeth: d.wholeMouth ? "mouth" : parseTeeth(d.teeth),
            reason: d.reason,
          }),
        );
  useEffect(() => {
    if (!open || notesOwned || prefill === null) return;
    setD((x) => (x.narrative === prefill ? x : { ...x, narrative: prefill }));
  }, [open, notesOwned, prefill]);

  function set<K extends keyof Draft>(k: K, v: Draft[K]) {
    setD((x) => ({ ...x, [k]: v }));
    setError(null);
    setConfirming(null);
  }

  function pickEntry(id: string) {
    const e = entries.find((x) => x.entryId === id);
    setD((x) => ({
      ...x,
      directoryEntryId: id,
      specialty: x.specialty || e?.specialty || "",
      // RF-2: only ticks the new specialist also asks for survive the switch.
      requestedItemsConfirmed: keepAskedFor(x.requestedItemsConfirmed, e?.requestedItems ?? []),
    }));
    setConfirming(null);
    // The pane follows the pick: the new specialist's form, or closed when none.
    if (!e?.form) setFormShown(false);
  }

  // RF-2: what the picked specialist asks for (live from the directory).
  const askedFor: TcReferralRequestedItem[] = chosenEntry?.requestedItems ?? [];
  const confirmedNow = keepAskedFor(d.requestedItemsConfirmed, askedFor);
  const paneShown = formShown && !!chosenEntry?.form && !!loadSpecialistForm;

  function save(submit: boolean, sendAnyway = false) {
    const teeth: TcReferralTeeth | null = d.wholeMouth ? "mouth" : parseTeeth(d.teeth);
    if (teeth === null) {
      setError("Teeth are numbers 1–32, separated by commas");
      return;
    }
    const parsed = TcReferralInput.safeParse({
      directoryEntryId: d.directoryEntryId || null,
      referringProvider: d.referringProvider,
      specialty: d.specialty,
      reason: d.reason,
      teeth,
      urgency: d.urgency,
      narrative: d.narrative,
      // RF-2: only what the picked specialist asks for. While the directory is
      // still loading (an entry chosen, its list unknown) say nothing, and the
      // server keeps what it stored that this specialist still asks for.
      requestedItemsConfirmed: !d.directoryEntryId ? [] : chosenEntry ? confirmedNow : undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form");
      return;
    }
    // RF-2: submitting with asked-for items unticked asks first. A warning,
    // never a block: "Send anyway" goes ahead; Save draft never asks.
    const unchecked = uncheckedAskedFor(askedFor, confirmedNow);
    if (submit && !sendAnyway && unchecked.length > 0) {
      setConfirming(unchecked);
      return;
    }
    setConfirming(null);
    onSave(parsed.data, submit, files);
  }

  const fields = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="sm:col-span-2 space-y-1">
        <Label htmlFor="rf-entry">Specialist</Label>
        <select
          id="rf-entry"
          className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={d.directoryEntryId}
          onChange={(e) => pickEntry(e.target.value)}
        >
          <option value="">Choose later</option>
          {entries.map((e) => (
            <option key={e.entryId} value={e.entryId}>
              {e.practiceName}
              {e.specialty ? ` — ${e.specialty}` : ""}
            </option>
          ))}
        </select>
        <SpecialistFormLink entry={chosenEntry} canLoad={!!loadSpecialistForm} onOpen={() => setFormShown(true)} />
      </div>
      {chosenEntry && askedFor.length > 0 && (
        <div className="sm:col-span-2 rounded-md border border-border p-3">
          <RequestedItemsChecklist
            idPrefix="rf-asks"
            legend={`What ${chosenEntry.practiceName} asks for`}
            items={askedFor}
            checked={confirmedNow}
            onChange={(v) => set("requestedItemsConfirmed", v)}
            disabled={saving}
            testId="tc-referral-asks"
          />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="rf-specialty">Specialty</Label>
        <Input id="rf-specialty" value={d.specialty} onChange={(e) => set("specialty", e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="rf-urgency">How soon</Label>
        <select
          id="rf-urgency"
          className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={d.urgency}
          onChange={(e) => set("urgency", e.target.value as TcReferralUrgency)}
        >
          {TcReferralUrgency.options.map((u) => (
            <option key={u} value={u}>
              {TC_REFERRAL_URGENCY_LABELS[u]}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2 space-y-1">
        <Label htmlFor="rf-reason">Reason *</Label>
        <Input id="rf-reason" value={d.reason} onChange={(e) => set("reason", e.target.value)} placeholder="e.g. Possible cracked tooth, endo evaluation" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="rf-teeth">Teeth</Label>
        <Input id="rf-teeth" value={d.teeth} disabled={d.wholeMouth} onChange={(e) => set("teeth", e.target.value)} placeholder="3, 14" />
      </div>
      <div className="flex items-end gap-2 pb-2">
        <input
          id="rf-mouth"
          type="checkbox"
          checked={d.wholeMouth}
          onChange={(e) => set("wholeMouth", e.target.checked)}
        />
        <Label htmlFor="rf-mouth">Whole mouth</Label>
      </div>
      <div className="sm:col-span-2 space-y-1">
        <Label htmlFor="rf-provider">Referring provider</Label>
        <ProviderPicker
          id="rf-provider"
          value={d.referringProvider}
          onChange={(v) => set("referringProvider", v)}
          providers={providers}
        />
      </div>
      <div className="sm:col-span-2 space-y-1">
        <Label htmlFor="rf-narrative">Notes for the specialist</Label>
        <Textarea
          id="rf-narrative"
          rows={3}
          className={REFERRAL_LONG_TEXT_CLASS}
          value={d.narrative}
          onChange={(e) => {
            setNotesOwned(true);
            set("narrative", e.target.value);
          }}
        />
        {prefill !== null && !notesOwned && (
          <p className="text-[11px] text-muted-foreground" data-testid="tc-referral-notes-prefilled">
            Started from this office&apos;s template. Edit it freely; what you save is what is sent.
          </p>
        )}
      </div>
      <div className="sm:col-span-2 space-y-1">
        <Label>X-rays and files</Label>
        <AttachmentZone files={files} onChange={setFiles} alreadyAttached={alreadyAttached} disabled={saving} />
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      {/* Header / scrolling body / action row: a long note scrolls the body, never pushes the buttons off screen. */}
      <DialogContent
        className={`${REFERRAL_DIALOG_CONTENT_CLASS} sm:max-w-xl${paneShown ? " lg:max-w-6xl" : ""}`}
        data-testid="tc-referral-dialog"
      >
        <DialogHeader className="shrink-0 px-6 pt-6 pb-4 pr-12">
          <DialogTitle>{editing ? "Edit referral" : "New referral"}</DialogTitle>
          <DialogDescription>
            The patient comes from {sourceLabel ?? (editing?.sourceKind === "checkout" ? "this checkout" : "this record")}. Nothing
            is sent to the specialist from here.
          </DialogDescription>
        </DialogHeader>
        {paneShown && chosenEntry?.form && loadSpecialistForm ? (
          // RF-2: the form BESIDE the fields on a wide screen (two columns, each
          // scrolling on its own), BELOW them on a narrow one (one scroll). Both
          // are in this one dialog, so the fields stay typeable.
          <div
            className="min-h-0 flex-1 overflow-y-auto lg:grid lg:h-[calc(100dvh-12rem)] lg:grid-cols-2 lg:grid-rows-1 lg:overflow-hidden"
            data-testid="tc-referral-dialog-split"
          >
            <div className="px-6 pb-4 lg:min-h-0 lg:overflow-y-auto" data-testid="tc-referral-dialog-body">
              {fields}
            </div>
            <div className="px-6 pb-4 lg:min-h-0 lg:pl-0">
              <SpecialistFormPane
                practiceName={chosenEntry.practiceName}
                form={chosenEntry.form}
                load={() => loadSpecialistForm(chosenEntry.entryId)}
                onHide={() => setFormShown(false)}
              />
            </div>
          </div>
        ) : (
          <div className={REFERRAL_DIALOG_BODY_CLASS} data-testid="tc-referral-dialog-body">
            {fields}
          </div>
        )}
        {/* Outside the scroll region, so a refusal is seen next to the buttons. */}
        {error && <p className="shrink-0 px-6 pb-2 text-sm text-destructive">{error}</p>}
        {confirming ? (
          // RF-2: the "Send anyway?" confirm, in place of the action row — not a
          // second modal over this one. Cancel returns to the form.
          <div
            role="alertdialog"
            aria-labelledby="rf-asks-confirm-text"
            className="shrink-0 space-y-3 border-t bg-amber-50 px-6 py-4 dark:bg-amber-950/40"
            data-testid="tc-referral-asks-confirm"
          >
            <p id="rf-asks-confirm-text" className="text-sm text-amber-900 dark:text-amber-200">
              {uncheckedConfirmText(confirming)}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setConfirming(null)} disabled={saving} data-testid="tc-referral-asks-cancel">
                Cancel
              </Button>
              <Button onClick={() => save(true, true)} disabled={saving} autoFocus data-testid="tc-referral-asks-send-anyway">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Send anyway
              </Button>
            </div>
          </div>
        ) : (
          <DialogFooter className="shrink-0 gap-2 border-t px-6 py-4" data-testid="tc-referral-dialog-actions">
            <Button variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            {!submitOnly && (
              <Button variant="outline" onClick={() => save(false)} disabled={saving}>
                Save draft
              </Button>
            )}
            <Button onClick={() => save(true)} disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitOnly ? "Send for Dr. sign-off" : "Save & submit"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── The panel ───────────────────────────────────────────────────────────────

export interface ReferralsPanelProps {
  office: OfficeId;
  source: Source;
  /** The checkout sidebar: a chip line and a Start button, no full list. */
  compact?: boolean;
}

/** R5: the approved line when referral email is on for the office — sending happens in the hub. */
export const REFERRAL_SEND_FROM_HUB_COPY = "Approved — send it from the Referrals hub.";

export function ReferralsPanel({ office, source, compact = false }: ReferralsPanelProps) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  // R5: tc_referral_email_enabled for the office (absent from the answer = off).
  const [emailOn, setEmailOn] = useState(false);
  const [referrals, setReferrals] = useState<TcReferral[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TcReferral | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<string, TcReferralAttachment[]>>({});
  const sourceKey = "caseId" in source ? `case:${source.caseId}` : `checkout:${source.handoffId}`;

  const load = useCallback(() => {
    setError(null);
    listReferrals(office, source)
      .then(async (list) => {
        setReferrals(list);
        if (compact) return;
        // Each referral's files (item 55). A list that cannot be read shows none.
        const entries = await Promise.all(
          list.map(
            async (r) =>
              [
                r.referralId,
                await Promise.resolve()
                  .then(() => listReferralAttachments(office, r.referralId))
                  .catch((): TcReferralAttachment[] => []),
              ] as const,
          ),
        );
        setFiles(Object.fromEntries(entries));
      })
      .catch((e: unknown) => setError(tcErrorMessage(e)));
    // `source` is described by sourceKey.
  }, [office, sourceKey, compact]);

  useEffect(() => {
    let cancelled = false;
    getReferralsStatus(office)
      .then((s) => {
        if (cancelled) return;
        setEnabled(s.enabled);
        setEmailOn(s.emailSend?.enabled === true);
        if (s.enabled) load();
      })
      .catch(() => {
        if (!cancelled) setEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [office, load]);

  async function save(input: TcReferralInput, submit: boolean, chosen: File[]) {
    setSaving(true);
    try {
      const saved = editing
        ? await updateReferral(office, editing.referralId, input)
        : await createReferral(office, source, input);
      await attachThenSubmit(office, saved.referralId, submit, chosen);
      setDialogOpen(false);
      setEditing(null);
      load();
    } catch (e) {
      toast.error(tcErrorMessage(e));
      load();
    } finally {
      setSaving(false);
    }
  }

  async function verb(r: TcReferral, v: "submit" | "withdraw" | "cancel") {
    setBusy(`${r.referralId}:${v}`);
    try {
      await referralVerb(office, r.referralId, v);
      toast.success(v === "submit" ? "Submitted" : v === "withdraw" ? "Back to draft" : "Referral cancelled");
    } catch (e) {
      toast.error(tcErrorMessage(e));
    } finally {
      setBusy(null);
      load();
    }
  }

  const dialog = (
    <ReferralDialog
      loadDirectory={() => listDirectory(office, false)}
      loadSpecialistForm={(entryId) => openDirectoryForm(office, entryId)}
      loadProviders={() => listActiveProviders(office)}
      loadTemplates={() => getReferralTemplates(office).then((r) => r.templates)}
      sourceLabel={"caseId" in source ? "this case" : "this checkout"}
      open={dialogOpen}
      editing={editing}
      saving={saving}
      onClose={() => {
        setDialogOpen(false);
        setEditing(null);
      }}
      alreadyAttached={editing ? staffAttachments(files[editing.referralId] ?? []).length : 0}
      onSave={(input, submit, chosen) => void save(input, submit, chosen)}
    />
  );

  if (compact) {
    // The chip names the newest referral's real status; beside it, room
    // allowing, the same received / scheduled signals the hub shows.
    const top = enabled && referrals ? referralChipTop(referrals) : null;
    const chip = top?.chip ?? "none";
    return (
      <section
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border p-2.5 text-sm"
        data-testid="checkout-referral"
      >
        <span className="text-muted-foreground">Referral</span>
        <span className="flex flex-wrap items-center gap-2">
          <span data-testid="checkout-referral-chip">{TC_REFERRAL_CHIP_LABELS[chip]}</span>
          {top && (
            <ReferralResponseSignals
              referral={top.referral}
              hideReceived={top.chip === "acknowledged"}
              withPatientEmail={false}
            />
          )}
          {enabled && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Send className="w-3.5 h-3.5" /> Start referral
            </Button>
          )}
        </span>
        {enabled && dialog}
      </section>
    );
  }

  if (!enabled) return null;

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="tc-case-referrals">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Referrals</h3>
        <Button
          size="sm"
          variant="outline"
          className="gap-1"
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
        >
          <Plus className="w-4 h-4" /> New referral
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {referrals && referrals.length === 0 && <p className="text-sm text-muted-foreground">No referrals for this patient yet.</p>}
      {referrals?.map((r) => (
        <div key={r.referralId} className="rounded-lg border border-border p-3 space-y-1" data-testid="tc-referral-row">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-medium text-foreground">{r.practiceName ?? "No specialist chosen yet"}</span>
            <span className="flex flex-wrap items-center gap-1.5">
              <ReferralStatusBadge status={r.status} />
              <ReferralResponseSignals referral={r} hideReceived={r.status === "acknowledged"} withPatientEmail={false} />
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            {[r.specialty, teethLabel(r.teeth), TC_REFERRAL_URGENCY_LABELS[r.urgency]].filter(Boolean).join(" · ")}
          </p>
          {referralResponseBadges(r).patientEmail && (
            <p className="text-xs text-muted-foreground" data-testid="referral-response-patient-email">
              {referralResponseBadges(r).patientEmail}
            </p>
          )}
          {/* R6.9: the latest contact staff logged, muted. */}
          {referralLastContactLine(r.lastCorrespondence) && (
            <p className="text-xs text-muted-foreground" title={r.lastCorrespondence?.note} data-testid="referral-last-contact">
              {referralLastContactLine(r.lastCorrespondence)}
            </p>
          )}
          <p className="text-sm text-foreground">{r.reason}</p>
          {referralReturnedLine(r.returned) && (
            <p
              className="rounded-md bg-amber-50 px-2 py-1 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
              data-testid="tc-referral-returned"
            >
              {referralReturnedLine(r.returned)}
            </p>
          )}
          <AttachmentList
            attachments={files[r.referralId] ?? []}
            onView={(a) => void viewAttachment(() => openReferralAttachment(office, r.referralId, a.attachmentId))}
          />
          <SpecialistFileList
            attachments={files[r.referralId] ?? []}
            onDownload={(a) => void downloadAttachment(() => openReferralAttachment(office, r.referralId, a.attachmentId), a.fileName)}
          />
          {r.status === "approved" && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {emailOn ? REFERRAL_SEND_FROM_HUB_COPY : REFERRAL_READY_TO_SEND_COPY}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {r.status === "draft" && (
              <>
                <Button size="sm" onClick={() => void verb(r, "submit")} disabled={busy !== null}>
                  Submit for sign-off
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditing(r);
                    setDialogOpen(true);
                  }}
                >
                  Edit
                </Button>
              </>
            )}
            {r.status === "pending_signoff" && (
              <Button size="sm" variant="outline" onClick={() => void verb(r, "withdraw")} disabled={busy !== null}>
                Withdraw to edit
              </Button>
            )}
            {(r.status === "draft" || r.status === "pending_signoff") && (
              <Button size="sm" variant="ghost" onClick={() => void verb(r, "cancel")} disabled={busy !== null}>
                Cancel referral
              </Button>
            )}
          </div>
        </div>
      ))}
      {dialog}
    </section>
  );
}
