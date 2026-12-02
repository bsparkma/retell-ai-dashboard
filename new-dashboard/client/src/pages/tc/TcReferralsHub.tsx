/**
 * /tc/referrals — the Referrals hub (queue item 56, R6).
 *
 * Every referral for the office, grouped by where it stands: Drafts, Awaiting
 * sign-off, Ready to send, Sent, Patient seen, and a collapsed Closed /
 * declined / cancelled group. Filters: status, specialist, where it started,
 * how long it has sat. Open one for its history, its files (each view
 * audited), the edit form, and its next step.
 *
 * NEXT STEPS (R6.1). The panel offers exactly the moves the shared transition
 * table allows from the referral's status (features/tc/referrals/hubActions):
 * a draft can be submitted, edited or cancelled; one awaiting sign-off can be
 * withdrawn or cancelled. They go through the same routes the case panel uses.
 *
 * SIGN-OFF IN THE HUB (Beau's ruling; the separate "Awaiting sign-off" page is
 * gone). On a referral awaiting sign-off, a tc.referral_signoff holder (doctor,
 * admin) gets Approve, Decline and Send back in the panel — the EXISTING
 * sign-off routes, through features/tc/referrals/SignoffActions, which asks
 * before an approval that may email the specialist. Nobody else gets them.
 *
 * WHO SEES WHICH VIEW. The page is reachable with tc.full OR
 * tc.referral_signoff (lib/permissions); nothing on the server was widened.
 *  - tc.full: the hub as before, for the selected office.
 *  - tc.referral_signoff (`?view=signoff`, and always for a doctor, who holds
 *    nothing else): the SIGN-OFF VIEW — the referrals awaiting sign-off from
 *    every office in scope, oldest first, each badged (pre-IA fix F5), read
 *    ONLY through the sign-off routes. A doctor never touches a tc.full route
 *    here, so never gets a staff edit, Send, a mark, New referral or settings.
 *    `?office=&referral=` opens that referral, only for an office in scope —
 *    the sign-off alert and the old /tc/referrals/signoff path land there.
 *  - while /auth/me is in flight: a spinner, never a guess either way.
 *
 * Dark while referrals is off for the office; the server enforces it.
 *
 * SENDING (R5). Where the office has referral email switched on, an approved
 * referral can be EMAILED to its specialist: a Send button under its card
 * and in its panel, enabled only when the directory row has an email. It
 * reads as sent only once the server says ACS accepted it; a failure leaves
 * it approved with the reason and a retry. Where email is off, nothing here
 * sends, exactly as before: an approved referral goes out by hand, and the
 * marks — "Mark sent outside the app", "Specialist acknowledged", "Patient
 * seen" — are a person RECORDING that it happened. They email, fax and
 * trigger nothing, and they say so.
 *
 * CORRESPONDENCE (R6.9). Staff log a call / email / fax with the specialist's
 * office or the patient from the panel (features/tc/referrals/LogCorrespondence),
 * on any status but a draft. It is a history line — never a move, never a
 * send — and the card shows the latest as a muted "Last contact" line.
 *
 * CHART NOTES (R6.10). For each milestone the referral has reached, the panel
 * offers a drafted note (features/tc/referrals/ChartNotes) that staff may
 * edit; "Write to chart" writes the exact text shown above it to the patient's
 * Open Dental chart. Only that click writes — nothing here does on its own.
 *
 * MANUAL MOVES (referral-manual-moves). The TC side's moves — submit,
 * withdraw, reopen, the marks, cancel — are one "Move to…" menu
 * (features/tc/referrals/MoveMenu) listing exactly the shared table's moves
 * from here; each asks first, with an optional note. A never-sent draft offers
 * "Delete draft", which asks first and closes the panel on the server's yes.
 *
 * Every state shown is the server's answer: nothing reads as saved, moved,
 * marked or sent before the server confirms it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearch } from "wouter";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Loader2, Mail, Paperclip, Pencil, RefreshCw, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { TcApiError, tcErrorMessage } from "@/features/tc/api";
import { TcOfficeGate, TcPageHeader, TcPartialDataNotice, useTcOffice } from "@/features/tc/components/TcShell";
import { OfficeBadge } from "@/features/tc/components/OfficeBadge";
import {
  fanOutOfficeRows,
  hardErrorMessage,
  officeScopeKey,
  partialNotice,
  useTcOfficeScope,
  type WithOffice,
} from "@/features/tc/officeScope";
import {
  deleteReferral,
  editReferralFields,
  getReferral,
  getReferralSettings,
  getSignoffReferral,
  getReferralsStatus,
  listDirectory,
  listHub,
  listReferralAttachments,
  listSignoffQueue,
  markReferral,
  openReferralAttachment,
  referralVerb,
  reopenReferral,
  sendReferralEmail,
  uploadReferralAttachment,
  type ReferralMark,
} from "@/features/tc/referrals/referralsApi";
import {
  HUB_MARK_VERBS,
  hubActionPlan,
  hubCanAddFilesAfterSend,
  hubCanDeleteDraft,
  hubCanLogCorrespondence,
  hubCanWriteChartNotes,
  hubNotesWithVerbal,
  hubVerbalVerbs,
  isMarkVerb,
  signoffViewHref,
  type HubAction,
  type HubViewer,
} from "@/features/tc/referrals/hubActions";
import { MoveMenu } from "@/features/tc/referrals/MoveMenu";
import { SignoffActions, signoffDoneLine } from "@/features/tc/referrals/SignoffActions";
import { VerbalSignoffActions } from "@/features/tc/referrals/VerbalSignoffActions";
import { LogCorrespondence } from "@/features/tc/referrals/LogCorrespondence";
import { ChartNotes } from "@/features/tc/referrals/ChartNotes";
import {
  AttachmentList,
  SpecialistFileList,
  downloadAttachment,
  ReferralResponseSignals,
  ReferralStatusBadge,
  teethLabel,
  viewAttachment,
} from "@/features/tc/referrals/ReferralsPanel";
import { AddAttachments } from "@/features/tc/referrals/AddAttachments";
import { NewHubReferral } from "@/features/tc/referrals/NewHubReferral";
import { ReferralFieldsForm, type ReferralFieldsChange } from "@/features/tc/referrals/ReferralFieldsForm";
import { RequestedItemsLine } from "@/features/tc/referrals/RequestedItems";
import { ReferralTimeline } from "@/features/tc/referrals/ReferralTimeline";
import { listActiveProviders } from "@/features/tc/providers/providersApi";
import { OfficeId as OfficeIdSchema, type OfficeId } from "@shared/tc/contract";
import type { TcProviderEntry } from "@shared/tc/providers";
import {
  REFERRAL_FIELD_EDITABLE_STATUSES,
  REFERRAL_MARK_LABELS,
  REFERRAL_READY_TO_EMAIL_COPY,
  REFERRAL_READY_TO_SEND_COPY,
  TC_REFERRAL_HUB_GROUPS,
  TC_REFERRAL_STATUS_LABELS,
  TC_REFERRAL_URGENCY_LABELS,
  TcReferralSourceKind,
  TcReferralStatus,
  referralDateLabel,
  referralFindings,
  referralHubGroup,
  referralLastContactLine,
  referralNextStatus,
  referralResponseBadges,
  referralResponses,
  referralReturnedLine,
  referralSendBlocker,
  referralStatusAge,
  referralViewed,
  staffAttachments,
  type TcReferral,
  type TcReferralSentMethod,
  type TcReferralAttachment,
  type TcReferralDirectoryEntry,
  type TcReferralHubQuery,
  type TcReferralSignoffMode,
  type TcReferralSendOutcome,
  type TcReferralsStatus,
} from "@shared/tc/referrals";

/** R5: the office's referral-email state, as GET /status answered it (absent = off). */
export type ReferralEmailState = NonNullable<TcReferralsStatus["emailSend"]>;

export const SOURCE_LABELS: Record<TcReferralSourceKind, string> = {
  case: "TC case",
  checkout: "Checkout",
  hyg_visit: "Hygiene visit",
  call: "Call",
  // R6.2: started by hand on this page ("started from referrals hub").
  manual: "Referrals hub",
};

const AGE_OPTIONS = [
  { value: "", label: "Any age" },
  { value: "1", label: "1+ days" },
  { value: "3", label: "3+ days" },
  { value: "7", label: "7+ days" },
  { value: "14", label: "14+ days" },
];

/**
 * The next manual mark for a status, if any. Pure: the shared transition table
 * decides (no mark depends on the sign-off policy).
 */
export function nextMark(status: TcReferralStatus): ReferralMark | null {
  return HUB_MARK_VERBS.find((m) => referralNextStatus(status, m, { signoffRequired: true }) !== null) ?? null;
}

/** What a signed-in user holds, as far as the hub cares. Pure. UX only. */
export function hubViewerOf(user: { isSuperAdmin?: boolean; permissions?: readonly string[] }): HubViewer {
  const superAdmin = user.isSuperAdmin === true;
  return {
    tcFull: superAdmin || can(user.permissions, "tc.full"),
    signoff: superAdmin || can(user.permissions, "tc.referral_signoff"),
  };
}

/**
 * Who is looking, for the detail panel's buttons. UX only — every move is
 * re-checked by the server. Only HubInner reads this, and the page renders
 * HubInner only once /auth/me has answered with tc.full (see TcReferralsHub);
 * before an answer (tests that mount HubInner alone) it keeps R6.1's reading —
 * tc.full, never sign-off. The page itself decides nothing on a guess.
 */
export function useHubViewer(): HubViewer {
  const auth = useAuth();
  if (auth.status !== "authenticated") return { tcFull: true, signoff: false };
  return hubViewerOf(auth.user);
}

/** Referrals → the hub's groups, in page order, each newest status change first. Pure. */
export function groupForHub(referrals: readonly TcReferral[]) {
  return TC_REFERRAL_HUB_GROUPS.map((g) => ({
    ...g,
    referrals: referrals
      .filter((r) => referralHubGroup(r.status) === g.key)
      .sort((a, b) => (a.statusChangedAt < b.statusChangedAt ? 1 : -1)),
  }));
}

/**
 * The route. Which view is the viewer's decision, from what /auth/me says they
 * hold — and nothing at all is drawn until it has said (fail closed: no
 * tc.full route is asked for a doctor, no sign-off button drawn for a TC).
 */
export default function TcReferralsHub() {
  const auth = useAuth();
  const search = useSearch();
  const wantsSignoff = new URLSearchParams(search).get("view") === "signoff";
  if (auth.status !== "authenticated") {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground" data-testid="tc-hub-auth-loading">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading…
      </div>
    );
  }
  const viewer = hubViewerOf(auth.user);
  if (viewer.signoff && (wantsSignoff || !viewer.tcFull)) return <HubSignoffRoute viewer={viewer} />;
  if (!viewer.tcFull) {
    // Unreachable through the app (the route needs one of the two), said plainly if typed.
    return (
      <div className="p-6">
        <TcPageHeader title="Referrals" />
        <p className="text-sm text-muted-foreground" data-testid="tc-hub-no-access">
          {HUB_NO_ACCESS_COPY}
        </p>
      </div>
    );
  }
  return <HubOfficeRoute />;
}

export const HUB_NO_ACCESS_COPY = "Referrals are for the treatment coordinator, office manager, admin and doctor.";

function HubOfficeRoute() {
  const office = useTcOffice();
  if (!office) {
    return (
      <div className="p-6">
        <TcOfficeGate />
      </div>
    );
  }
  return <HubInner key={office} office={office} />;
}

/** The sign-off view's scope: every office in scope, like Checkout (F5). */
function HubSignoffRoute({ viewer }: { viewer: HubViewer }) {
  const scope = useTcOfficeScope();
  if (scope.offices.length === 0) {
    return (
      <div className="p-6">
        <TcOfficeGate loading={scope.loading} />
      </div>
    );
  }
  return (
    <HubSignoffView
      key={officeScopeKey(scope.offices)}
      offices={scope.offices}
      showOfficeBadges={scope.showOfficeBadges}
      viewer={viewer}
    />
  );
}

export function HubInner({ office, now = () => new Date() }: { office: OfficeId; now?: () => Date }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [emailSend, setEmailSend] = useState<ReferralEmailState | null>(null);
  const [referrals, setReferrals] = useState<TcReferral[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<TcReferralDirectoryEntry[]>([]);
  const [filter, setFilter] = useState<TcReferralHubQuery>({});
  const [showDone, setShowDone] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  /** The card's "Edit (re-approval needed)": open the panel straight into its reopen edit. */
  const [openReopen, setOpenReopen] = useState(false);
  /** The office's sign-off policy, only to say where Submit leads; null = unread. */
  const [signoffRequired, setSignoffRequired] = useState<boolean | null>(null);
  /** The office's auto-send-on-approval policy, for Approve's question; null = unread. */
  const [autosend, setAutosend] = useState<boolean | null>(null);
  /** The office's sign-off mode — 'verbal' offers recording the doctor's OK; null = unread (never offers it). */
  const [signoffMode, setSignoffMode] = useState<TcReferralSignoffMode | null>(null);
  const viewer = useHubViewer();

  const load = useCallback(() => {
    setError(null);
    listHub(office, filter)
      .then(setReferrals)
      .catch((e: unknown) => setError(tcErrorMessage(e)));
  }, [office, filter]);

  useEffect(() => {
    let cancelled = false;
    getReferralsStatus(office)
      .then((s) => {
        if (cancelled) return;
        setEnabled(s.enabled);
        setEmailSend(s.emailSend ?? null);
      })
      .catch(() => {
        if (!cancelled) setEnabled(false);
      });
    // Every specialist, inactive too: a filter has to find old referrals.
    listDirectory(office, true)
      .then((e) => {
        if (!cancelled) setEntries(e);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [office]);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);

  // Only once referrals is on (the route 403s otherwise). A policy that cannot
  // be read leaves Submit's label generic (the server decides where it goes)
  // and makes Approve ask whether it may email (the server decides that too).
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => getReferralSettings(office))
      .then((s) => {
        if (cancelled) return;
        setSignoffRequired(s.signoffRequired.value);
        setAutosend(s.autosendOnApproval.value);
        setSignoffMode(s.signoffMode?.value ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [office, enabled]);

  const groups = useMemo(() => groupForHub(referrals ?? []), [referrals]);
  const at = now();

  function setF<K extends keyof TcReferralHubQuery>(k: K, v: string) {
    setFilter((f) => ({ ...f, [k]: v === "" ? undefined : k === "minAgeDays" ? Number(v) : v }));
  }

  if (enabled === false) {
    return (
      <div className="p-6">
        <TcPageHeader title="Referrals" />
        <p className="text-sm text-muted-foreground" data-testid="tc-hub-off">
          Referrals are not switched on for this office.
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      <TcPageHeader
        title="Referrals"
        subtitle={
          emailSend?.enabled
            ? "Every referral for this office. Approved referrals can be emailed to their specialist from here."
            : "Every referral for this office. Nothing is sent from here — sending ships in a later update."
        }
        actions={
          <div className="flex items-center gap-2">
            {/* A signer also holding tc.full (admin) may switch to the every-office sign-off view. */}
            {viewer.signoff && (
              <Button variant="outline" size="sm" asChild>
                <Link href={signoffViewHref()} data-testid="tc-hub-to-signoff">
                  Awaiting sign-off
                </Link>
              </Button>
            )}
            {/* R6.2: start one by hand. tc.full, like every hub move; the server re-checks. */}
            {viewer.tcFull && (
              <NewHubReferral
                office={office}
                onCreated={(r) => {
                  load();
                  setOpenId(r.referralId);
                }}
              />
            )}
            <Button variant="outline" size="sm" onClick={load} aria-label="Refresh">
              <RefreshCw className="w-4 h-4" />
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-end gap-3" data-testid="tc-hub-filters">
        <FilterSelect
          id="hub-status"
          label="Status"
          value={filter.status ?? ""}
          onChange={(v) => setF("status", v)}
          options={[{ value: "", label: "Any status" }, ...TcReferralStatus.options.map((s) => ({ value: s, label: TC_REFERRAL_STATUS_LABELS[s] }))]}
        />
        <FilterSelect
          id="hub-specialist"
          label="Specialist"
          value={filter.directoryEntryId ?? ""}
          onChange={(v) => setF("directoryEntryId", v)}
          options={[{ value: "", label: "Any specialist" }, ...entries.map((e) => ({ value: e.entryId, label: e.practiceName }))]}
        />
        <FilterSelect
          id="hub-source"
          label="Started from"
          value={filter.sourceKind ?? ""}
          onChange={(v) => setF("sourceKind", v)}
          options={[{ value: "", label: "Anywhere" }, ...TcReferralSourceKind.options.map((s) => ({ value: s, label: SOURCE_LABELS[s] }))]}
        />
        <FilterSelect
          id="hub-age"
          label="Sat for"
          value={filter.minAgeDays === undefined ? "" : String(filter.minAgeDays)}
          onChange={(v) => setF("minAgeDays", v)}
          options={AGE_OPTIONS}
        />
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw className="w-4 h-4 mr-1" /> Retry
          </Button>
        </div>
      ) : referrals === null ? (
        <div className="flex items-center gap-2 py-12 justify-center text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading…
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3" data-testid="tc-hub-groups">
          {groups.map((g) => {
            const collapsed = g.key === "done" && !showDone;
            return (
              <section key={g.key} className="space-y-2 rounded-xl border border-border bg-card p-3" data-testid={`tc-hub-group-${g.key}`}>
                <h2 className="flex items-center justify-between text-sm font-semibold text-foreground">
                  {g.key === "done" ? (
                    <button
                      type="button"
                      className="flex items-center gap-1"
                      onClick={() => setShowDone((x) => !x)}
                      aria-expanded={showDone}
                    >
                      {showDone ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      {g.label}
                    </button>
                  ) : (
                    <span>{g.label}</span>
                  )}
                  <span className="text-xs font-normal text-muted-foreground" data-testid="tc-hub-group-count">
                    {g.referrals.length}
                  </span>
                </h2>
                {!collapsed && g.referrals.length === 0 && <p className="text-xs text-muted-foreground">None</p>}
                {!collapsed &&
                  g.referrals.map((r) => (
                    <div key={r.referralId} className="space-y-1">
                      <HubCard
                        referral={r}
                        now={at}
                        onOpen={() => {
                          setOpenReopen(false);
                          setOpenId(r.referralId);
                        }}
                      />
                      {/* Siblings of the card, never inside it: the card is itself a button. */}
                      <CardMove
                        office={office}
                        referral={r}
                        viewer={viewer}
                        signoffRequired={signoffRequired}
                        onDone={load}
                        onReopen={() => {
                          setOpenReopen(true);
                          setOpenId(r.referralId);
                        }}
                      />
                      {emailSend?.enabled && r.status === "approved" && (
                        <CardSend office={office} referral={r} email={emailSend} onDone={load} />
                      )}
                    </div>
                  ))}
              </section>
            );
          })}
        </div>
      )}

      <HubDetail
        office={office}
        referralId={openId}
        onClose={() => setOpenId(null)}
        onChanged={load}
        emailSend={emailSend}
        viewer={viewer}
        signoffRequired={signoffRequired}
        autosend={autosend}
        signoffMode={signoffMode}
        startWithReopen={openReopen}
      />
    </div>
  );
}

/**
 * R5: the send route's refusals are already a person's sentence naming the
 * cause ("…switched off…", "…unsubscribed…", "The email went out, but…"), so
 * show it as sent — the generic code mapping would hide which one it was.
 */
export function sendErrorMessage(e: unknown): string {
  return e instanceof TcApiError && e.message ? e.message : tcErrorMessage(e);
}

/** R5b: "Tue, Nov 3, 2026" for the 'YYYY-MM-DD' a link gave; the raw value if it does not parse. */
export function scheduledDateLabel(ymd: string): string {
  return referralDateLabel(ymd);
}

/**
 * R5b: the send's sentence, then what happened to the patient's email (sent,
 * skipped and why, or failed) — the server's words, both.
 */
export function sendOutcomeLine(outcome: TcReferralSendOutcome): string {
  return outcome.patientEmail ? `${outcome.message} ${outcome.patientEmail.message}` : outcome.message;
}

/**
 * R5: email it, and say what happened — only the server's answer. A refusal
 * or a conflict comes back as the server's own sentence.
 */
async function runSend(office: OfficeId, referralId: string): Promise<void> {
  try {
    const { outcome } = await sendReferralEmail(office, referralId);
    toast.success(sendOutcomeLine(outcome));
  } catch (e) {
    toast.error(sendErrorMessage(e));
  }
}

/** The send row under an approved card. */
/**
 * ONE place that turns a "Move to…" choice into its route, for the panel's
 * menu and the cards' alike, so the two can never call different routes:
 * the marks go to their mark route, submit / withdraw / cancel to the verb
 * route (with the note only when there is one). Reopen is not a move here —
 * it opens the edit form.
 */
export function runHubMove(
  office: OfficeId,
  referralId: string,
  action: HubAction,
  note: string,
  /** RF-1b: mark sent only — how it went, when staff said. */
  sentMethod?: TcReferralSentMethod,
): Promise<TcReferral> {
  const verb = action.verb;
  if (verb === "reopen") return Promise.reject(new Error("reopen opens the edit form; it is not a move"));
  if (isMarkVerb(verb)) {
    return verb === "mark_sent" && sentMethod
      ? markReferral(office, referralId, verb, note, sentMethod)
      : markReferral(office, referralId, verb, note);
  }
  return note ? referralVerb(office, referralId, verb, note) : referralVerb(office, referralId, verb);
}

/** The toast after a move, from the server's read-back. Pure. */
export function hubMoveDoneLine(action: HubAction, next: TcReferral): string {
  const verb = action.verb;
  if (isMarkVerb(verb)) return `${REFERRAL_MARK_LABELS[verb]}: recorded`;
  if (verb === "submit") return next.status === "approved" ? "Referral approved (sign-off not required)" : "Sent for the doctor's sign-off";
  if (verb === "withdraw") return "Back to draft";
  return "Referral cancelled";
}

/**
 * The "Move to…" menu on a hub CARD (referral-card-move-button): the panel's
 * menu, compact, as a SIBLING of the card (the card is itself a button), so
 * opening the card is untouched. Its actions are hubActionPlan's for this
 * viewer — a viewer without tc.full gets none, so nothing is drawn. Reopen
 * hands over to the detail panel, which opens straight into its edit form.
 * A refusal (a stale card: someone moved it first) shows the server's words —
 * where it stands now — with a Refresh.
 */
export function CardMove({
  office,
  referral: r,
  viewer,
  signoffRequired,
  onDone,
  onReopen,
}: {
  office: OfficeId;
  referral: TcReferral;
  viewer: HubViewer;
  signoffRequired: boolean | null;
  /** Re-read the list (after a move, or from Refresh). */
  onDone: () => void;
  /** Open the detail panel in its reopen edit. */
  onReopen: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = hubActionPlan(r.status, viewer, signoffRequired);
  if (plan.actions.length === 0) return null;

  async function move(action: HubAction, note: string, sentMethod?: TcReferralSentMethod) {
    setBusy(true);
    setError(null);
    try {
      const next = await runHubMove(office, r.referralId, action, note, sentMethod);
      toast.success(hubMoveDoneLine(action, next));
      onDone();
    } catch (e) {
      // Not re-read yet: the card keeps its place until the person presses
      // Refresh, so the message is not pulled out from under them.
      setError(tcErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1 px-1" data-testid="tc-hub-card-moves">
      <MoveMenu
        status={r.status}
        actions={plan.actions}
        busy={busy}
        onMove={(a, n, m) => void move(a, n, m)}
        onReopen={onReopen}
        placement="card"
      />
      {error && (
        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="tc-hub-card-move-error">
          <span className="text-destructive">{error}</span>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1"
            onClick={() => {
              setError(null);
              onDone();
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
        </div>
      )}
    </div>
  );
}

export function CardSend({
  office,
  referral: r,
  email,
  onDone,
}: {
  office: OfficeId;
  referral: TcReferral;
  email: ReferralEmailState;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const blocker = referralSendBlocker(r, email);
  const failed = r.sendProblem?.kind === "failed" ? r.sendProblem : null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-1 text-xs" data-testid="tc-hub-card-send">
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1"
        disabled={busy || blocker !== null}
        title={blocker ?? (r.specialistEmail ? `Email it to ${r.specialistEmail}` : undefined)}
        onClick={async () => {
          setBusy(true);
          await runSend(office, r.referralId);
          setBusy(false);
          onDone();
        }}
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
        {failed ? "Retry send" : "Send"}
      </Button>
      {blocker ? (
        <span className="text-muted-foreground" data-testid="tc-hub-card-send-blocked">
          {blocker}
        </span>
      ) : failed ? (
        <span className="text-amber-800 dark:text-amber-300" data-testid="tc-hub-card-send-failed">
          Last email did not go out — {failed.note}
        </span>
      ) : (
        <span className="text-muted-foreground truncate">to {r.specialistEmail}</span>
      )}
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <select
        id={id}
        className="h-9 min-w-40 rounded-md border border-input bg-background px-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function HubCard({ referral: r, now, onOpen }: { referral: TcReferral; now: Date; onOpen: () => void }) {
  const returned = referralReturnedLine(r.returned);
  const patientEmailLine = referralResponseBadges(r).patientEmail;
  const lastContact = referralLastContactLine(r.lastCorrespondence);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left rounded-lg border border-border bg-background p-2.5 hover:bg-muted/50 space-y-1"
      data-testid="tc-hub-card"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-foreground truncate">{r.patientName}</span>
        <span className="text-xs text-muted-foreground whitespace-nowrap" data-testid="tc-hub-age">
          {referralStatusAge(r.status, r.statusChangedAt, now)}
        </span>
      </div>
      <p className="text-sm text-muted-foreground truncate">{r.practiceName ?? "No specialist chosen yet"}</p>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <Badge variant="outline" data-testid="tc-hub-source">
          {SOURCE_LABELS[r.sourceKind]}
        </Badge>
        {r.urgency !== "routine" && <Badge variant="outline">{TC_REFERRAL_URGENCY_LABELS[r.urgency]}</Badge>}
        <span className="flex items-center gap-0.5 text-muted-foreground" data-testid="tc-hub-attachments">
          <Paperclip className="w-3 h-3" /> {r.attachmentCount ?? 0}
        </span>
        {/* The responses we collect, without opening the card. */}
        {/* The age line already says "acknowledged": no second "Received" (as the chip and case rows do). */}
        <ReferralResponseSignals referral={r} hideReceived={r.status === "acknowledged"} withPatientEmail={false} />
      </div>
      {patientEmailLine && (
        <p className="text-xs text-muted-foreground truncate" title={patientEmailLine} data-testid="referral-response-patient-email">
          {patientEmailLine}
        </p>
      )}
      {lastContact && (
        <p className="text-xs text-muted-foreground truncate" title={r.lastCorrespondence?.note} data-testid="referral-last-contact">
          {lastContact}
        </p>
      )}
      {returned && (
        <p className="text-xs font-medium text-amber-800 dark:text-amber-300" data-testid="tc-hub-returned">
          {returned}
        </p>
      )}
    </button>
  );
}

// ── The detail panel ────────────────────────────────────────────────────────

type Editing = null | "fields" | "reopen";

/**
 * Which routes the panel reads and acts through:
 *  - "hub": the tc.full routes (the hub's own list);
 *  - "signoff": ONLY the sign-off routes — the sign-off view, for a doctor who
 *    holds nothing else. No staff move, edit, mark or send is drawn there.
 */
export type HubDetailReader = "hub" | "signoff";

export function HubDetail({
  office,
  referralId,
  onClose,
  onChanged,
  emailSend = null,
  viewer = { tcFull: true, signoff: false },
  signoffRequired = null,
  autosend = null,
  signoffMode = null,
  startWithReopen = false,
  reader = "hub",
  onSigned,
}: {
  office: OfficeId;
  referralId: string | null;
  onClose: () => void;
  onChanged: () => void;
  /** R5: the office's referral-email state; null / off = no send UI, as before. */
  emailSend?: ReferralEmailState | null;
  /** R6.1: who is looking (UX only; the server re-checks every move). */
  viewer?: HubViewer;
  /** R6.1: the office's sign-off policy, for Submit's label; null = unread. */
  signoffRequired?: boolean | null;
  /** The office's auto-send-on-approval policy, for Approve's question; null = unread (it asks). */
  autosend?: boolean | null;
  /** The office's sign-off mode; only a READ 'verbal' offers recording a doctor's verbal OK. */
  signoffMode?: TcReferralSignoffMode | null;
  /** A card's "Edit (re-approval needed)": open in the reopen edit, if it is still approved. */
  startWithReopen?: boolean;
  reader?: HubDetailReader;
  /** After approve / decline / send back, with the server's read-back. */
  onSigned?: (next: TcReferral) => void;
}) {
  const viaSignoff = reader === "signoff";
  /** The stored files, through the route this panel reads by (the hub's call is unchanged). */
  const filesOf = (o: OfficeId, id: string) =>
    viaSignoff ? listReferralAttachments(o, id, true) : listReferralAttachments(o, id);
  const [r, setR] = useState<TcReferral | null>(null);
  const [files, setFiles] = useState<TcReferralAttachment[]>([]);
  const [entries, setEntries] = useState<TcReferralDirectoryEntry[]>([]);
  // Provider directory: null until (and unless) it answers — free text meanwhile.
  const [providers, setProviders] = useState<TcProviderEntry[] | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setR(null);
    setFiles([]);
    setEditing(null);
    setServerError(null);
    setLoadError(null);
    setConfirmDelete(false);
    if (!referralId) return;
    let cancelled = false;
    (viaSignoff ? getSignoffReferral(office, referralId) : getReferral(office, referralId))
      .then((x) => {
        if (cancelled) return;
        setR(x);
        // Only where the panel itself would offer it: an approved referral, a tc.full viewer.
        if (startWithReopen && !viaSignoff && viewer.tcFull && x.status === "approved") startEdit("reopen");
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(tcErrorMessage(e));
      });
    // R4: the X-rays attached. Each view is audited.
    filesOf(office, referralId)
      .then((x) => {
        if (!cancelled) setFiles(x);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [office, referralId, viaSignoff]);

  /** R6.2: re-read the stored files after an upload, so what shows is what landed. */
  function reloadFiles() {
    if (!referralId) return;
    filesOf(office, referralId)
      .then(setFiles)
      .catch(() => undefined);
  }

  function startEdit(kind: Exclude<Editing, null>) {
    setServerError(null);
    setEditing(kind);
    listDirectory(office, false)
      .then(setEntries)
      .catch(() => setEntries([]));
    listActiveProviders(office)
      .then(setProviders)
      .catch(() => setProviders(null));
  }

  /** Run a change; show only what the server answered. */
  async function act(run: () => Promise<TcReferral>, ok: string | ((next: TcReferral) => string)) {
    setBusy(true);
    setServerError(null);
    setConfirmDelete(false);
    try {
      const next = await run();
      setR(next);
      setEditing(null);
      toast.success(typeof ok === "string" ? ok : ok(next));
    } catch (e) {
      setServerError(tcErrorMessage(e));
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  /** R5: email it. Shows the server's answer; on a refusal, re-reads it so a send_failed / conflict row shows. */
  async function send() {
    if (!r) return;
    setBusy(true);
    setServerError(null);
    try {
      const { referral, outcome } = await sendReferralEmail(office, r.referralId);
      setR(referral);
      toast.success(sendOutcomeLine(outcome));
    } catch (e) {
      setServerError(sendErrorMessage(e));
      try {
        setR(await getReferral(office, r.referralId));
      } catch {
        // Keep what is shown; the error above already says it did not go.
      }
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  function save(change: ReferralFieldsChange) {
    if (!r) return;
    // Staff never write the doctor's note.
    const { doctorNote: _ignored, ...fields } = change;
    if (editing === "reopen") {
      void act(() => reopenReferral(office, r.referralId, fields), "Back with the doctor for re-approval");
    } else {
      void act(() => editReferralFields(office, r.referralId, fields), "Referral updated");
    }
  }

  /**
   * One "Move to…" choice, through the route that move already had: the marks
   * through their mark routes, submit / withdraw / cancel through theirs.
   * Reopen never comes here — it is the edit form.
   */
  function move(action: HubAction, note: string, sentMethod?: TcReferralSentMethod) {
    if (!r) return;
    if (action.verb === "reopen") return;
    // The same call the cards make (runHubMove): one mapping from a choice to its route.
    void act(() => runHubMove(office, r.referralId, action, note, sentMethod), (next) => hubMoveDoneLine(action, next));
  }

  /** Delete a never-sent draft. The panel closes only on the server's yes. */
  async function removeDraft() {
    if (!r) return;
    setBusy(true);
    setServerError(null);
    try {
      const out = await deleteReferral(office, r.referralId);
      toast.success(
        out.filesLeft > 0
          ? `Draft deleted (${out.filesLeft} attached file${out.filesLeft === 1 ? "" : "s"} could not be removed from storage)`
          : "Draft deleted",
      );
      setConfirmDelete(false);
      onChanged();
      onClose();
    } catch (e) {
      setServerError(tcErrorMessage(e));
      setConfirmDelete(false);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  // Through the sign-off routes nothing on the TC side is offered, whoever is looking.
  const asViewer: HubViewer = viaSignoff ? { tcFull: false, signoff: viewer.signoff } : viewer;
  const plan = r ? hubActionPlan(r.status, asViewer, signoffRequired) : null;
  // Verbal sign-off: through the hub's own (tc.full) routes only.
  const verbalVerbs = r && !viaSignoff ? hubVerbalVerbs(r.status, asViewer, signoffMode) : [];
  const moveNotes = plan ? hubNotesWithVerbal(plan.notes, verbalVerbs) : [];
  const canDelete = r ? !viaSignoff && hubCanDeleteDraft(r.status, r.events, asViewer) : false;
  const editable = r ? asViewer.tcFull && REFERRAL_FIELD_EDITABLE_STATUSES.includes(r.status) : false;
  // R6.9: through the hub's own (tc.full) routes only.
  const canLog = r ? !viaSignoff && hubCanLogCorrespondence(r.status, asViewer) : false;
  // R6.10: through the hub's own (tc.full) routes only.
  const canChartNote = r ? !viaSignoff && hubCanWriteChartNotes(r.events, asViewer) : false;
  // R6.9a: files after the referral went out, through the hub's own (tc.full) upload route.
  const canAddFiles = r ? !viaSignoff && hubCanAddFilesAfterSend(r.status, asViewer) : false;
  const returned = r ? referralReturnedLine(r.returned) : null;

  return (
    <Sheet open={referralId !== null} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <SheetContent className="w-full sm:max-w-xl overflow-y-auto" data-testid="tc-hub-detail">
        {loadError && <p className="p-4 text-sm text-destructive">{loadError}</p>}
        {!r && !loadError && (
          <div className="flex items-center gap-2 p-6 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        )}
        {r && (
          <div className="space-y-4 p-4">
            <SheetHeader className="p-0">
              <SheetTitle className="flex items-center gap-2">
                {r.patientName} <ReferralStatusBadge status={r.status} />
              </SheetTitle>
              <SheetDescription>
                Referral to {r.practiceName ?? "a specialist not yet chosen"}
                {r.specialty ? ` (${r.specialty})` : ""} · started from {SOURCE_LABELS[r.sourceKind].toLowerCase()}
              </SheetDescription>
            </SheetHeader>

            {/* The responses, as the card shows them — derived from this read's own history (SP-1b adds "Findings received"). */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="tc-hub-detail-responses">
              <ReferralResponseSignals
                referral={{
                  received: referralResponses(r.events).received,
                  scheduledDate: r.scheduledDate,
                  patientEmail: null,
                  viewed: referralViewed(r.events),
                  findings: referralFindings(r.events),
                }}
                hideReceived={r.status === "acknowledged"}
                withPatientEmail={false}
              />
            </div>

            {returned && (
              <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" data-testid="tc-hub-detail-returned">
                {returned}
              </p>
            )}

            <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Reason</dt>
              <dd>{r.reason}</dd>
              <dt className="text-muted-foreground">For the patient</dt>
              <dd data-testid="tc-hub-detail-patient-reason">{r.patientReason || "a specialist consultation (nothing written)"}</dd>
              <dt className="text-muted-foreground">Teeth</dt>
              <dd>{teethLabel(r.teeth) || "—"}</dd>
              <dt className="text-muted-foreground">How soon</dt>
              <dd>{TC_REFERRAL_URGENCY_LABELS[r.urgency]}</dd>
              <dt className="text-muted-foreground">Referring</dt>
              <dd>{r.referringProvider || "—"}</dd>
              {/* RF-2: what the specialist asks for (live), and what was confirmed. Read only. */}
              <RequestedItemsLine requested={r.requestedItems ?? []} confirmed={r.requestedItemsConfirmed ?? []} />
              <dt className="text-muted-foreground">Notes</dt>
              <dd className="whitespace-pre-wrap">{r.narrative || "—"}</dd>
              {r.doctorNote && (
                <>
                  <dt className="text-muted-foreground">Doctor's note</dt>
                  <dd className="whitespace-pre-wrap" data-testid="tc-hub-detail-doctor-note">
                    {r.doctorNote}
                  </dd>
                </>
              )}
              {r.scheduledDate && (
                <>
                  <dt className="text-muted-foreground">Appointment</dt>
                  <dd data-testid="tc-hub-detail-scheduled">{scheduledDateLabel(r.scheduledDate)} (from the email link)</dd>
                </>
              )}
            </dl>

            <AttachmentList
              attachments={files}
              onView={(a) =>
                void viewAttachment(() =>
                  viaSignoff
                    ? openReferralAttachment(office, r.referralId, a.attachmentId, true)
                    : openReferralAttachment(office, r.referralId, a.attachmentId),
                )
              }
            />
            {/* SP-1b: the specialist's files — download only (the sign-off route never lists them). */}
            {!viaSignoff && (
              <SpecialistFileList
                attachments={files}
                onDownload={(a) =>
                  void downloadAttachment(() => openReferralAttachment(office, r.referralId, a.attachmentId), a.fileName)
                }
              />
            )}

            {editing ? (
              <>
                <ReferralFieldsForm
                  referral={r}
                  entries={entries}
                  providers={providers}
                  saving={busy}
                  serverError={serverError}
                  saveLabel={editing === "reopen" ? "Save & send for re-approval" : "Save changes"}
                  hint={
                    editing === "reopen"
                      ? "This referral is approved. Saving sends it back to the doctor for sign-off first."
                      : undefined
                  }
                  onSave={save}
                  onCancel={() => {
                    setEditing(null);
                    setServerError(null);
                  }}
                />
                {/* R6.2: files only where staff may edit (draft / awaiting sign-off), never on a reopen. */}
                {editing === "fields" && editable && (
                  <AddAttachments
                    alreadyAttached={staffAttachments(files).length}
                    upload={(f) => uploadReferralAttachment(office, r.referralId, f)}
                    onDone={reloadFiles}
                    disabled={busy}
                  />
                )}
              </>
            ) : (
              <div className="space-y-3" data-testid="tc-hub-actions">
                {plan && (editable || canDelete || plan.actions.length > 0) && (
                  <div className="flex flex-wrap items-start gap-2" data-testid="tc-hub-moves">
                    {/* The TC side's moves: exactly the shared table's, in one menu. */}
                    <MoveMenu
                      status={r.status}
                      actions={plan.actions}
                      busy={busy}
                      onMove={move}
                      onReopen={() => startEdit("reopen")}
                    />
                    {editable && (
                      <Button size="sm" variant="outline" className="gap-1" onClick={() => startEdit("fields")}>
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </Button>
                    )}
                    {canDelete && !confirmDelete && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="gap-1 text-destructive"
                        onClick={() => setConfirmDelete(true)}
                        disabled={busy}
                        data-testid="tc-hub-delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete draft
                      </Button>
                    )}
                  </div>
                )}
                {canDelete && confirmDelete && (
                  <div
                    role="alertdialog"
                    aria-labelledby="hub-delete-title"
                    className="space-y-2 rounded-lg border border-destructive/40 p-3"
                    data-testid="tc-hub-delete-confirm"
                  >
                    <p id="hub-delete-title" className="text-sm font-medium">
                      Delete this draft?
                    </p>
                    <p className="text-xs text-muted-foreground">
                      It was never sent, so it can be deleted outright: the referral, its history and its attached files
                      ({files.length}). This cannot be undone.
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="destructive" onClick={() => void removeDraft()} disabled={busy}>
                        {busy && <Loader2 className="w-4 h-4 animate-spin" />} Yes, delete it
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>
                        Keep it
                      </Button>
                    </div>
                  </div>
                )}
                {/* The doctor's moves: tc.referral_signoff holders only, through the sign-off routes. */}
                {plan && plan.signoff.length > 0 && (
                  <SignoffActions
                    office={office}
                    referral={r}
                    verbs={plan.signoff}
                    autosend={autosend}
                    // The doctor's edit (with their note) where the staff edit is not offered.
                    doctorEdit={!editable}
                    filesAttached={staffAttachments(files).length}
                    onFilesChanged={reloadFiles}
                    onEdited={(next) => {
                      setR(next);
                      onChanged();
                    }}
                    onSigned={(next) => {
                      setR(next);
                      onChanged();
                      onSigned?.(next);
                    }}
                  />
                )}
                {/* Verbal sign-off: a tc.full user records a named doctor's OK, mode 'verbal' only. */}
                {verbalVerbs.length > 0 && (
                  <VerbalSignoffActions
                    office={office}
                    referral={r}
                    verbs={verbalVerbs}
                    autosend={autosend}
                    onSigned={(next) => {
                      setR(next);
                      onChanged();
                      onSigned?.(next);
                    }}
                  />
                )}
                {moveNotes.length > 0 && (
                  <div className="space-y-1 text-xs text-muted-foreground" data-testid="tc-hub-move-notes">
                    {moveNotes.map((n) => (
                      <p key={n}>{n}</p>
                    ))}
                  </div>
                )}
                {r.status === "approved" && (
                  <>
                    {emailSend?.enabled ? (
                      <SendBox referral={r} email={emailSend} busy={busy} onSend={() => void send()} />
                    ) : (
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{REFERRAL_READY_TO_SEND_COPY}</p>
                    )}
                  </>
                )}
                {!REFERRAL_FIELD_EDITABLE_STATUSES.includes(r.status) && r.status !== "approved" && (
                  <p className="text-xs text-muted-foreground" data-testid="tc-hub-readonly">
                    {["declined", "cancelled", "closed"].includes(r.status)
                      ? "This referral is finished and can no longer be edited."
                      : "This referral has gone to the specialist, so it can no longer be edited."}
                  </p>
                )}
                {canAddFiles && (
                  <AddAttachments
                    alreadyAttached={staffAttachments(files).length}
                    upload={(f) => uploadReferralAttachment(office, r.referralId, f)}
                    onDone={reloadFiles}
                    disabled={busy}
                  />
                )}
                {canLog && (
                  <LogCorrespondence
                    office={office}
                    referral={r}
                    filesAttached={staffAttachments(files).length}
                    onLogged={(next) => {
                      setR(next);
                      onChanged();
                    }}
                    onFilesChanged={reloadFiles}
                  />
                )}
                {serverError && <p className="text-sm text-destructive">{serverError}</p>}
              </div>
            )}

            {canChartNote && (
              <ChartNotes
                office={office}
                referral={r}
                onWritten={(next) => {
                  setR(next);
                  onChanged();
                }}
              />
            )}

            <div className="space-y-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">History</h3>
              <ReferralTimeline events={r.events} />
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/**
 * R5: the detail panel's send box — who it goes to, the last attempt's
 * trouble, and the button (disabled, with the reason, when it cannot go).
 */
function SendBox({
  referral: r,
  email,
  busy,
  onSend,
}: {
  referral: TcReferral;
  email: ReferralEmailState;
  busy: boolean;
  onSend: () => void;
}) {
  const blocker = referralSendBlocker(r, email);
  const problem = r.sendProblem ?? null;
  return (
    <div className="space-y-2 rounded-lg border border-border p-3" data-testid="tc-hub-send">
      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{REFERRAL_READY_TO_EMAIL_COPY}</p>
      {r.specialistEmail && (
        <p className="text-sm" data-testid="tc-hub-send-to">
          To: {r.practiceName ? `${r.practiceName} — ` : ""}
          {r.specialistEmail}
        </p>
      )}
      {problem?.kind === "failed" && (
        <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" data-testid="tc-hub-send-failed">
          The last email did not go out — {problem.note} You can try again.
        </p>
      )}
      {problem?.kind === "conflict" && (
        <p className="rounded-md bg-red-50 p-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-200" data-testid="tc-hub-send-conflict">
          {problem.note}
        </p>
      )}
      <Button size="sm" className="gap-1" onClick={onSend} disabled={busy || blocker !== null} data-testid="tc-hub-send-button">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
        {problem?.kind === "failed" ? "Retry send" : "Send to specialist"}
      </Button>
      {blocker && (
        <p className="text-xs text-muted-foreground" data-testid="tc-hub-send-blocked">
          {blocker}
        </p>
      )}
    </div>
  );
}

// ── The sign-off view ───────────────────────────────────────────────────────

/** True when `v` names an office a referral can live in. */
function isOfficeId(v: string | null): v is OfficeId {
  return OfficeIdSchema.safeParse(v).success;
}

/**
 * The hub's Awaiting sign-off view, for tc.referral_signoff holders: what the
 * retired /tc/referrals/signoff page was, opened in the hub's own panel.
 *
 * Pre-IA fix F5, kept: it fans out across every office in scope (the nav badge
 * counts every office), oldest first across the merge, each row badged when
 * more than one office is shown; one office failing still shows the other's
 * rows and names what is missing. Every read and write for a referral goes to
 * the office it was LISTED from. `?office=&referral=` opens that referral —
 * only for an office in scope; any other office is ignored.
 *
 * Reads only the sign-off routes, so a doctor (who holds nothing else) can use
 * it, and a tc.full route is never asked on their behalf.
 */
export function HubSignoffView({
  offices,
  showOfficeBadges,
  viewer,
}: {
  offices: OfficeId[];
  showOfficeBadges: boolean;
  viewer: HubViewer;
}) {
  const search = useSearch();
  const query = useMemo(() => new URLSearchParams(search), [search]);
  const [queue, setQueue] = useState<WithOffice<TcReferral>[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<{ office: OfficeId; referralId: string } | null>(null);
  const [done, setDone] = useState<TcReferral | null>(null);
  /** Approve's question per office: read only where the viewer may (tc.full); null = ask. */
  const [autosend, setAutosend] = useState<boolean | null>(null);
  const loadSeq = useRef(0);

  const load = useCallback(() => {
    const seq = ++loadSeq.current;
    setError(null);
    void fanOutOfficeRows(offices, (o) => listSignoffQueue(o)).then((res) => {
      if (seq !== loadSeq.current) return;
      // Each office answers oldest first; keep that across the merge.
      setQueue([...res.rows].sort((a, b) => a.statusChangedAt.localeCompare(b.statusChangedAt)));
      setError(hardErrorMessage(res));
      setNotice(partialNotice(res));
    });
  }, [offices]);

  useEffect(() => {
    load();
  }, [load]);

  // The sign-off alert and the old /tc/referrals/signoff path link here with
  // ?office=&referral= — open that referral. Only an office this view shows.
  useEffect(() => {
    const referralId = query.get("referral");
    const from = query.get("office");
    if (referralId && isOfficeId(from) && offices.includes(from)) {
      setDone(null);
      setOpen({ office: from, referralId });
    }
  }, [query, offices]);

  // The settings route is tc.full: a doctor cannot read the policy, so Approve asks.
  const openOffice = open?.office ?? null;
  useEffect(() => {
    setAutosend(null);
    if (!openOffice || !viewer.tcFull) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => getReferralSettings(openOffice))
      .then((s) => {
        if (!cancelled) setAutosend(s.autosendOnApproval.value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [openOffice, viewer.tcFull]);

  return (
    <div className="p-6 space-y-4">
      <TcPageHeader
        title="Referrals · Awaiting sign-off"
        subtitle={
          showOfficeBadges
            ? "Referrals waiting for the doctor's sign-off, from every office, oldest first."
            : "Referrals waiting for the doctor's sign-off, oldest first."
        }
        actions={
          <div className="flex items-center gap-2">
            {viewer.tcFull && (
              <Button variant="outline" size="sm" asChild>
                <Link href="/tc/referrals" data-testid="tc-hub-to-all">
                  All referrals
                </Link>
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={load} aria-label="Refresh">
              <RefreshCw className="w-4 h-4" />
            </Button>
          </div>
        }
      />

      {notice && <TcPartialDataNotice message={notice} />}

      {done && (
        <div
          className="rounded-lg border border-border bg-card p-3 text-sm flex items-center justify-between gap-2"
          data-testid="tc-hub-signoff-done"
        >
          <span>{signoffDoneLine(done)}</span>
          <ReferralStatusBadge status={done.status} />
        </div>
      )}

      {error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw className="w-4 h-4 mr-1" /> Retry
          </Button>
        </div>
      ) : queue === null ? (
        <div className="flex items-center gap-2 py-12 justify-center text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading…
        </div>
      ) : queue.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground" data-testid="tc-hub-signoff-empty">
          Nothing is waiting for sign-off.
        </p>
      ) : (
        <ul className="space-y-2" data-testid="tc-hub-signoff-queue">
          {queue.map((r) => (
            <li key={`${r.officeId}:${r.referralId}`}>
              <button
                type="button"
                onClick={() => {
                  setDone(null);
                  setOpen({ office: r.officeId, referralId: r.referralId });
                }}
                className="w-full text-left rounded-lg border border-border bg-card p-3 hover:bg-muted/50"
                data-testid="tc-hub-signoff-row"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{r.patientName}</span>
                    {showOfficeBadges && <OfficeBadge officeId={r.officeId} />}
                  </span>
                  <span className="text-xs text-muted-foreground">{TC_REFERRAL_URGENCY_LABELS[r.urgency]}</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[r.practiceName ?? "No specialist chosen", r.specialty, teethLabel(r.teeth)].filter(Boolean).join(" · ")}
                </p>
                <p className="text-sm text-foreground line-clamp-1">{r.reason}</p>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <HubDetail
          key={`${open.office}:${open.referralId}`}
          office={open.office}
          referralId={open.referralId}
          reader="signoff"
          viewer={viewer}
          autosend={autosend}
          onClose={() => setOpen(null)}
          onChanged={load}
          onSigned={(next) => {
            setDone(next);
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}
