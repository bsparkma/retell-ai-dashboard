/**
 * Settings → Referrals (queue item 52, R1).
 *
 * Two things, for the front desk:
 *  - the SPECIALIST DIRECTORY: the 15–20 offices this practice refers to. Add,
 *    edit, mark inactive, delete one nobody has referred to yet. A simple
 *    form; the email is checked before it is sent and again by the server.
 *    RF-1: each specialist may carry their own BLANK referral form or card
 *    (PDF, PNG, JPEG, ≤ 10 MB). Replacing it keeps the old version on the
 *    server; View opens it in a side panel.
 *    RF-2: and what they ASK FOR with a referral, ticked from a fixed list of
 *    ten; the referral form then shows the same items as a checklist.
 *  - the two REFERRAL POLICIES for this office: Dr. sign-off required, and
 *    auto-send on approval. A practice admin changes them; everyone else sees
 *    what is in force and why.
 *  - the office's REFERRAL TEMPLATES (ReferralTemplatesCard): starting
 *    wording for the specialist message and the correspondence note, under
 *    the same admin rule.
 *
 * NOTHING SENDS from here, and nothing here reads or writes Open Dental.
 * Every row shown is what the server returned after it stored the change.
 * The section only appears when referrals is switched on for the office
 * (TcSettings asks /status first).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2, LogOut, Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { tcErrorMessage } from "@/features/tc/api";
import { ReferralTemplatesCard } from "@/features/tc/settings/ReferralTemplatesCard";
import { SpecialistFormPanel } from "@/features/tc/referrals/SpecialistFormPanel";
import { RequestedItemsChecklist } from "@/features/tc/referrals/RequestedItems";
import {
  createDirectoryEntry,
  deleteDirectoryEntry,
  getReferralSettings,
  listDirectory,
  openDirectoryForm,
  signOutDirectoryDevices,
  updateDirectoryEntry,
  updateReferralSettings,
  uploadDirectoryForm,
} from "@/features/tc/referrals/referralsApi";
import type { OfficeId } from "@shared/tc/contract";
import {
  TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES,
  TC_REFERRAL_DIRECTORY_FORM_TYPES,
  TC_REFERRAL_REQUESTED_ITEMS,
  TcReferralDirectoryInput,
  type TcReferralRequestedItem,
  type TcReferralDirectoryEntry,
  type TcReferralPolicy,
  type TcReferralSettingsResponse,
  type TcReferralSignoffMode,
} from "@shared/tc/referrals";

// ── The form ────────────────────────────────────────────────────────────────

interface Draft {
  practiceName: string;
  specialistName: string;
  specialty: string;
  contactPerson: string;
  email: string;
  phone: string;
  fax: string;
  notes: string;
  preferredFormatNotes: string;
  active: boolean;
  requestedItems: TcReferralRequestedItem[];
}

const EMPTY: Draft = {
  practiceName: "",
  specialistName: "",
  specialty: "",
  contactPerson: "",
  email: "",
  phone: "",
  fax: "",
  notes: "",
  preferredFormatNotes: "",
  active: true,
  requestedItems: [],
};

function draftOf(e: TcReferralDirectoryEntry): Draft {
  return {
    practiceName: e.practiceName,
    specialistName: e.specialistName,
    specialty: e.specialty,
    contactPerson: e.contactPerson,
    email: e.email,
    phone: e.phone,
    fax: e.fax,
    notes: e.notes,
    preferredFormatNotes: e.preferredFormatNotes,
    active: e.active,
    // `?? []`: an object built without the contract's default reads as none.
    requestedItems: [...(e.requestedItems ?? [])],
  };
}

type FieldErrors = Partial<Record<keyof Draft, string>>;

/** The same schema the server applies, so a typo is caught before the round trip. */
function validate(d: Draft): { ok: true; input: TcReferralDirectoryInput } | { ok: false; errors: FieldErrors } {
  const parsed = TcReferralDirectoryInput.safeParse(d);
  if (parsed.success) return { ok: true, input: parsed.data };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && key in EMPTY && !errors[key as keyof Draft]) {
      errors[key as keyof Draft] = issue.message;
    }
  }
  return { ok: false, errors };
}

const TEXT_FIELDS: { key: Exclude<keyof Draft, "active" | "notes" | "preferredFormatNotes" | "requestedItems">; label: string; type?: string; required?: boolean }[] = [
  { key: "practiceName", label: "Practice name", required: true },
  { key: "specialistName", label: "Specialist" },
  { key: "specialty", label: "Specialty" },
  { key: "contactPerson", label: "Contact person" },
  { key: "email", label: "Email", type: "email" },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "fax", label: "Fax", type: "tel" },
];

function EntryDialog({
  open,
  editing,
  saving,
  onCancel,
  onSave,
}: {
  open: boolean;
  editing: TcReferralDirectoryEntry | null;
  saving: boolean;
  onCancel: () => void;
  onSave: (input: TcReferralDirectoryInput) => void;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});

  useEffect(() => {
    if (open) {
      setDraft(editing ? draftOf(editing) : EMPTY);
      setErrors({});
    }
  }, [open, editing]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function submit() {
    const v = validate(draft);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    onSave(v.input);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onCancel() : undefined)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-xl overflow-y-auto" data-testid="tc-referral-entry-dialog">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit specialist" : "Add a specialist"}</DialogTitle>
          <DialogDescription>Only the practice name is required. Fill in what you know.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {TEXT_FIELDS.map(({ key, label, type, required }) => (
            <div key={key} className={key === "practiceName" ? "sm:col-span-2 space-y-1" : "space-y-1"}>
              <Label htmlFor={`ref-${key}`}>
                {label}
                {required ? " *" : ""}
              </Label>
              <Input
                id={`ref-${key}`}
                type={type ?? "text"}
                value={draft[key]}
                onChange={(e) => set(key, e.target.value)}
                aria-invalid={errors[key] ? true : undefined}
              />
              {errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>}
            </div>
          ))}
          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="ref-preferredFormatNotes">How they like referrals</Label>
            <Textarea
              id="ref-preferredFormatNotes"
              rows={2}
              placeholder="e.g. PDF with the periapical X-ray"
              value={draft.preferredFormatNotes}
              onChange={(e) => set("preferredFormatNotes", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <RequestedItemsChecklist
              idPrefix="ref-asks"
              legend="What they ask for"
              items={TC_REFERRAL_REQUESTED_ITEMS}
              checked={draft.requestedItems}
              onChange={(v) => set("requestedItems", v)}
              disabled={saving}
              testId="tc-referral-entry-asks"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="ref-notes">Notes</Label>
            <Textarea id="ref-notes" rows={2} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>
          <div className="sm:col-span-2 flex items-center gap-2">
            <Switch
              id="ref-active"
              checked={draft.active}
              onCheckedChange={(v) => set("active", v)}
            />
            <Label htmlFor="ref-active">Active (shows up when choosing a specialist)</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {editing ? "Save changes" : "Add specialist"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── The policies ────────────────────────────────────────────────────────────

function policyNote(p: TcReferralPolicy): string {
  if (p.source === "env") return "Locked by a safety setting";
  if (p.source === "office") return "Set for this office";
  return "Default";
}

function PolicyRow({
  id,
  label,
  help,
  policy,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  policy: TcReferralPolicy;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div>
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        <p className="text-xs text-muted-foreground">{help}</p>
        <p className="text-[11px] text-muted-foreground">{policyNote(policy)}</p>
      </div>
      <Switch
        id={id}
        checked={policy.value}
        disabled={disabled || policy.source === "env"}
        onCheckedChange={onChange}
        aria-label={label}
      />
    </div>
  );
}

/**
 * Verbal sign-off: HOW the doctor signs off, once sign-off is on. 'doctor' =
 * in the app (a doctor's own approve); 'verbal' = also a tc.full user may
 * record a named doctor's verbal OK from the hub. Locked under the env pin
 * (which forces 'doctor').
 */
export const SIGNOFF_HOW_CHOICES: ReadonlyArray<{ mode: "doctor" | "verbal"; label: string; help: string }> = [
  { mode: "doctor", label: "In the app", help: "The doctor approves it themselves, from their sign-off view." },
  {
    mode: "verbal",
    label: "Verbal OK, recorded by staff",
    help: "A treatment coordinator or office manager may also record the doctor's verbal OK — naming the doctor. The history shows both people.",
  },
];

function SignoffHowRow({
  mode,
  locked,
  disabled,
  onChange,
}: {
  mode: TcReferralSignoffMode;
  locked: boolean;
  disabled: boolean;
  onChange: (m: TcReferralSignoffMode) => void;
}) {
  return (
    <fieldset className="py-2 space-y-1" data-testid="ref-signoff-how">
      <legend className="text-sm font-medium">How the doctor signs off</legend>
      {SIGNOFF_HOW_CHOICES.map((c) => (
        <label key={c.mode} className="flex items-start gap-2 text-sm">
          <input
            type="radio"
            name="ref-signoff-how"
            className="mt-1"
            value={c.mode}
            checked={mode === c.mode}
            disabled={disabled || locked}
            onChange={() => onChange(c.mode)}
          />
          <span>
            {c.label}
            <span className="block text-xs text-muted-foreground">{c.help}</span>
          </span>
        </label>
      ))}
      {locked && <p className="text-[11px] text-muted-foreground">Locked by a safety setting</p>}
    </fieldset>
  );
}

// ── The section ─────────────────────────────────────────────────────────────

// ── RF-1: the specialist's own referral form ────────────────────────────────

const FORM_ACCEPT = TC_REFERRAL_DIRECTORY_FORM_TYPES.join(",");

/** Why a chosen file cannot be a specialist's form, before it is sent; null when it can. The server checks the bytes again. */
export function directoryFormProblem(file: { type: string; size: number }): string | null {
  if (!(TC_REFERRAL_DIRECTORY_FORM_TYPES as readonly string[]).includes(file.type)) return "A specialist's form can be a PDF, PNG or JPEG.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES) {
    return `That file is larger than the ${Math.round(TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES / 1024 / 1024)} MB limit.`;
  }
  return null;
}

/** One directory row's form: Upload, or View + Replace. Says what the server stored; never "uploaded" for a refusal. */
function DirectoryFormCell({ office, entry, onChanged }: { office: OfficeId; entry: TcReferralDirectoryEntry; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(false);

  async function chosen(file: File | undefined) {
    if (!file) return;
    const problem = directoryFormProblem(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    setBusy(true);
    try {
      const form = await uploadDirectoryForm(office, entry.entryId, file);
      toast.success(form.version > 1 ? `Referral form replaced (version ${form.version}; the old one is kept)` : "Referral form saved");
      onChanged();
    } catch (e) {
      toast.error(tcErrorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-1" data-testid="tc-referral-entry-form">
      <input
        ref={input}
        type="file"
        accept={FORM_ACCEPT}
        className="hidden"
        aria-label={`Referral form for ${entry.practiceName}`}
        onChange={(e) => void chosen(e.target.files?.[0])}
        data-testid="tc-referral-entry-form-input"
      />
      {entry.form && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => setViewing(true)}
          aria-label={`View ${entry.practiceName}'s referral form`}
          data-testid="tc-referral-entry-form-view"
        >
          <FileText className="w-3.5 h-3.5" /> View
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 gap-1 px-2 text-xs"
        disabled={busy}
        onClick={() => input.current?.click()}
        aria-label={`${entry.form ? "Replace" : "Upload"} ${entry.practiceName}'s referral form`}
        data-testid="tc-referral-entry-form-upload"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} {entry.form ? "Replace" : "Upload"}
      </Button>
      {entry.form && (
        <SpecialistFormPanel
          open={viewing}
          onOpenChange={setViewing}
          practiceName={entry.practiceName}
          form={entry.form}
          load={() => openDirectoryForm(office, entry.entryId)}
        />
      )}
    </div>
  );
}

export function ReferralsSection({ office }: { office: OfficeId }) {
  const [entries, setEntries] = useState<TcReferralDirectoryEntry[] | null>(null);
  const [settings, setSettings] = useState<TcReferralSettingsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TcReferralDirectoryEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<TcReferralDirectoryEntry | null>(null);
  // SP-1a: whose secure-page browsers are about to be signed out.
  const [signingOut, setSigningOut] = useState<TcReferralDirectoryEntry | null>(null);
  const [policyBusy, setPolicyBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    Promise.all([listDirectory(office, showInactive), getReferralSettings(office)])
      .then(([list, s]) => {
        setEntries(list);
        setSettings(s);
      })
      .catch((e: unknown) => setError(tcErrorMessage(e)));
  }, [office, showInactive]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(input: TcReferralDirectoryInput) {
    setSaving(true);
    try {
      if (editing) {
        await updateDirectoryEntry(office, editing.entryId, input);
        toast.success("Specialist saved");
      } else {
        await createDirectoryEntry(office, input);
        toast.success("Specialist added");
      }
      setDialogOpen(false);
      setEditing(null);
      load();
    } catch (e) {
      toast.error(tcErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function confirmSignOut() {
    if (!signingOut) return;
    setSaving(true);
    try {
      const n = await signOutDirectoryDevices(office, signingOut.entryId);
      toast.success(n === 0 ? "No devices were signed in" : `Signed out ${n} device${n === 1 ? "" : "s"}`);
      setSigningOut(null);
    } catch (e) {
      toast.error(tcErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setSaving(true);
    try {
      await deleteDirectoryEntry(office, deleting.entryId);
      toast.success("Specialist deleted");
      setDeleting(null);
      load();
    } catch (e) {
      toast.error(tcErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function changePolicy(change: { signoffRequired?: boolean; signoffMode?: TcReferralSignoffMode; autosendOnApproval?: boolean }) {
    setPolicyBusy(true);
    try {
      setSettings(await updateReferralSettings(office, change));
      toast.success("Referral settings saved");
    } catch (e) {
      toast.error(tcErrorMessage(e));
    } finally {
      setPolicyBusy(false);
    }
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center" data-testid="tc-referrals-section">
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={load}>
          <RefreshCw className="w-4 h-4 mr-1" aria-hidden /> Retry
        </Button>
      </div>
    );
  }
  if (!entries || !settings) {
    return (
      <div className="flex items-center gap-2 py-16 justify-center text-muted-foreground" data-testid="tc-referrals-section">
        <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
        <span className="text-sm">Loading referrals…</span>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="tc-referrals-section">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Referral settings</CardTitle>
          <p className="text-xs text-muted-foreground">
            {settings.canEdit
              ? "For this office."
              : "For this office. Only a practice admin can change these."}{" "}
            Nothing is sent from here yet.
          </p>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          <PolicyRow
            id="ref-signoff"
            label="Doctor signs off before a referral goes out"
            help="A referral waits for the doctor's approval before it can be sent."
            policy={settings.signoffRequired}
            disabled={!settings.canEdit || policyBusy}
            onChange={(v) => void changePolicy({ signoffRequired: v })}
          />
          {settings.signoffRequired.value && (
            <SignoffHowRow
              mode={settings.signoffMode?.value ?? "doctor"}
              locked={settings.signoffRequired.source === "env"}
              disabled={!settings.canEdit || policyBusy}
              onChange={(m) => void changePolicy({ signoffMode: m })}
            />
          )}
          <PolicyRow
            id="ref-autosend"
            label="Send automatically once approved"
            help="Off: someone presses Send after approval. (Sending ships in a later update.)"
            policy={settings.autosendOnApproval}
            disabled={!settings.canEdit || policyBusy}
            onChange={(v) => void changePolicy({ autosendOnApproval: v })}
          />
        </CardContent>
      </Card>

      <ReferralTemplatesCard office={office} />

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="text-sm font-semibold">Specialist directory</CardTitle>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Switch id="ref-show-inactive" checked={showInactive} onCheckedChange={setShowInactive} />
                <Label htmlFor="ref-show-inactive" className="text-xs">
                  Show inactive
                </Label>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
              >
                <Plus className="w-4 h-4" />
                Add specialist
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">The offices this practice refers patients to.</p>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No specialists yet. Add the offices you refer to, one at a time.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Practice</TableHead>
                  <TableHead>Specialist</TableHead>
                  <TableHead>Specialty</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Referral form</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.entryId} data-testid="tc-referral-entry">
                    <TableCell className="font-medium">{e.practiceName}</TableCell>
                    <TableCell>{e.specialistName || "—"}</TableCell>
                    <TableCell>{e.specialty || "—"}</TableCell>
                    <TableCell className="max-w-[16rem] whitespace-normal break-words text-xs text-muted-foreground">
                      {[e.contactPerson, e.phone, e.email].filter(Boolean).join(" · ") || "—"}
                    </TableCell>
                    <TableCell>
                      {e.active ? (
                        <Badge variant="outline" className="border-transparent bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          Active
                        </Badge>
                      ) : (
                        <Badge variant="outline">Inactive</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <DirectoryFormCell office={office} entry={e} onChanged={load} />
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${e.practiceName}`}
                        onClick={() => {
                          setEditing(e);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      {e.email && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Sign out their devices: ${e.practiceName}`}
                          title="Sign out their devices"
                          onClick={() => setSigningOut(e)}
                          data-testid="tc-referral-sign-out-devices"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${e.practiceName}`}
                        onClick={() => setDeleting(e)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <EntryDialog
        open={dialogOpen}
        editing={editing}
        saving={saving}
        onCancel={() => {
          setDialogOpen(false);
          setEditing(null);
        }}
        onSave={(input) => void save(input)}
      />

      <Dialog open={signingOut !== null} onOpenChange={(o) => (!o ? setSigningOut(null) : undefined)}>
        <DialogContent data-testid="tc-referral-sign-out-dialog">
          <DialogHeader>
            <DialogTitle>Sign out {signingOut?.practiceName}'s devices?</DialogTitle>
            <DialogDescription>
              Every computer that opened a secure referral page for {signingOut?.email} from this office will need a
              new emailed code, including ones they chose to trust for 30 days. Links already sent keep working.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSigningOut(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void confirmSignOut()} disabled={saving} data-testid="tc-referral-sign-out-confirm">
              Sign out their devices
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => (!o ? setDeleting(null) : undefined)}>
        <DialogContent data-testid="tc-referral-delete-dialog">
          <DialogHeader>
            <DialogTitle>Delete {deleting?.practiceName}?</DialogTitle>
            <DialogDescription>
              This removes the specialist from the directory. If a referral already names them, or their
              referral form is on file, it can't be deleted. Mark them inactive instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={saving}>
              Keep
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete()} disabled={saving}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
