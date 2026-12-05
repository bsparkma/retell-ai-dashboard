/**
 * CB-P1 — "Send to patient": the Consult Builder's panel that sends the
 * patient a secure link to their treatment plan.
 *
 *   1. The patient's email, from the case. Editable only to correct a typo —
 *      the address in this box is what is snapshotted and emailed.
 *   2. How long the estimate is valid (7–90 days; 30 by default).
 *   3. Preview: the server builds the snapshot a send would freeze and draws it
 *      with the patient page's own renderer; it shows here in a sandboxed
 *      frame (no scripts, no same-origin). Photos are labelled boxes in the
 *      preview; the patient sees the photos.
 *   4. Send: only after a preview of the CURRENT saved consult and expiry. The
 *      send carries the preview's content hash; the server refuses if the
 *      consult was saved since, or if what it would freeze now is not what the
 *      preview showed (the panel then drops the preview and asks for a new one).
 *   5. An address other than the one on the case takes one more, explicit step:
 *      a confirm that says the link and code go to the typed address, not the
 *      one on file. Only then is the send made, with confirmRecipient.
 *
 * After a send: each version with when it was sent, first and last viewed and
 * the number of views; Revoke on a working link; Send again replaces it.
 *
 * Honest states: "Sent" only after the server says the email was accepted and
 * the version stored. Nothing here writes to Open Dental.
 *
 * CB-A — ACCEPT. A version the patient accepted online shows when, the name
 * they typed, the device, the times that suit them and whether the case moved
 * to Accepted. Each version offers a ready-made chart note for "plan sent" and,
 * once accepted, "plan accepted": the button opens the EXISTING "Log to chart"
 * dialog (AT-2) on that note — the TC reads it, may edit it, and only their
 * Confirm writes it, through the existing human-approved path (the office's
 * "CareIN TC" type, the case's office and patient). "Viewed" stays in CareIN.
 * An accepted version opens its printable "Accepted plan" record in a new tab
 * (the browser's Print / Save as PDF).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, FileText, Loader2, NotebookPen, Send, ShieldOff } from "lucide-react";
import type { OfficeId, TcCase } from "@shared/tc/contract";
import {
  PLAN_PAGE_EXPIRY_CHOICES,
  PLAN_PAGE_EXPIRY_DAYS_DEFAULT,
  planPageRecipientEdited,
  PLAN_ACCEPT_TIME_LABELS,
  type PlanChartEvent,
  type TcPlanChartItem,
  type TcPlanPageAcceptanceSummary,
  type TcPlanPageStatus,
  type TcPlanPageSummary,
} from "@shared/tc/planPage";
import { Button } from "@/components/ui/button";
import {
  getPlanPages,
  makePlanChartItem,
  openPlanAcceptRecord,
  previewPlanPage,
  revokePlanPage,
  sendPlanPage,
  TcApiError,
  tcErrorMessage,
} from "@/features/tc/api";
import { LogToChartDialog } from "@/features/tc/caseview/LogToChartDialog";

/** The calls, as a seam for the tests. (CB-A's two are optional: the real ones by default.) */
export interface PlanPageApi {
  get: typeof getPlanPages;
  preview: typeof previewPlanPage;
  send: typeof sendPlanPage;
  revoke: typeof revokePlanPage;
  chartItem?: typeof makePlanChartItem;
  record?: typeof openPlanAcceptRecord;
}

/** The real calls (the Consult Builder page passes these). */
export const PLAN_PAGE_API: PlanPageApi = {
  get: getPlanPages,
  preview: previewPlanPage,
  send: sendPlanPage,
  revoke: revokePlanPage,
  // CB-A's two, read lazily: a test mocking the api module without them is not broken on import.
  chartItem: (...a) => Promise.resolve().then(() => makePlanChartItem(...a)),
  record: (...a) => Promise.resolve().then(() => openPlanAcceptRecord(...a)),
};

/** How long an opened record's object URL lives (the new tab has loaded it by then). */
const RECORD_URL_LIFETIME_MS = 5 * 60 * 1000;

const CHART_LABELS: Record<PlanChartEvent, string> = {
  sent: "Chart note: plan sent",
  accepted: "Chart note: plan accepted",
};

const STATE_LABELS: Record<TcPlanPageSummary["state"], string> = {
  live: "Link works",
  expired: "Expired",
  revoked: "Revoked",
  superseded: "Replaced by a newer send",
};

function when(iso: string | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  return new Date(t).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export interface PlanPagePanelProps {
  office: OfficeId;
  tcCase: Pick<TcCase, "caseId" | "email">;
  /** The consult version the server last confirmed (0 = never saved). */
  consultVersion: number;
  /** The builder's save state: a send waits for "saved". */
  saved: boolean;
  api?: PlanPageApi;
}

export function PlanPagePanel({ office, tcCase, consultVersion, saved, api = PLAN_PAGE_API }: PlanPagePanelProps) {
  const [status, setStatus] = useState<TcPlanPageStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState(() => (tcCase.email ?? "").trim());
  const [days, setDays] = useState<number>(PLAN_PAGE_EXPIRY_DAYS_DEFAULT);
  const [preview, setPreview] = useState<{ html: string; key: string; hash: string } | null>(null);
  /** The typed address differs from the case's, and Send was pressed: waiting for the confirm. */
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<null | "preview" | "send" | string>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** CB-A: the Log-to-chart dialog's item, when open. */
  const [chartItemId, setChartItemId] = useState<string | null>(null);
  /** CB-A: the last record opened (a link, in case the browser blocked the new tab). */
  const [recordUrl, setRecordUrl] = useState<string | null>(null);

  const load = useCallback(() => {
    let cancelled = false;
    setLoadError(null);
    api
      .get(office, tcCase.caseId)
      .then((s) => {
        if (!cancelled) setStatus(s);
      })
      .catch((e: unknown) => {
        if (!cancelled) setLoadError(tcErrorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [api, office, tcCase.caseId]);
  useEffect(() => load(), [load]);

  // A preview is for ONE (consult version, expiry): anything else needs a new one.
  const key = `${consultVersion}|${days}`;
  const previewIsCurrent = preview !== null && preview.key === key;
  const canPreview = consultVersion >= 1 && saved && busy === null;
  const emailLooksRight = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const canSend = canPreview && previewIsCurrent && emailLooksRight;
  const recipientEdited = planPageRecipientEdited(email, tcCase.email);
  const live = useMemo(() => status?.pages.find((p) => p.state === "live") ?? null, [status]);

  const doPreview = async () => {
    setBusy("preview");
    setError(null);
    setNotice(null);
    try {
      const p = await api.preview(office, tcCase.caseId, { expiryDays: days, consultVersion });
      setPreview({ html: p.html, key, hash: p.previewHash });
    } catch (e: unknown) {
      setPreview(null);
      setError(tcErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  /** Send pressed: an edited address stops at the confirm; otherwise it goes. */
  const onSend = () => {
    if (recipientEdited) {
      setError(null);
      setNotice(null);
      setConfirming(true);
      return;
    }
    void doSend(false);
  };

  const doSend = async (confirmRecipient: boolean) => {
    if (!preview) return;
    setConfirming(false);
    setBusy("send");
    setError(null);
    setNotice(null);
    try {
      const r = await api.send(office, tcCase.caseId, {
        recipient: email.trim(),
        expiryDays: days,
        consultVersion,
        previewHash: preview.hash,
        ...(confirmRecipient ? { confirmRecipient: true } : {}),
      });
      setStatus(r.status);
      setPreview(null);
      setNotice(
        `Sent to ${r.page.recipient}. The link works until ${when(r.page.expiresAt)}.` +
          (r.movedToPresented ? " The case moved to Presented." : ""),
      );
    } catch (e: unknown) {
      if (e instanceof TcApiError && (e.code === "PLAN_CHANGED_SINCE_PREVIEW" || e.code === "PLAN_PAGE_CONSULT_CHANGED")) {
        // The preview no longer shows what a send would freeze: drop it, ask for a new one.
        setPreview(null);
        setError("The plan changed after your preview. Preview it again, then send.");
      } else if (e instanceof TcApiError && e.code === "RECIPIENT_CONFIRM_REQUIRED") {
        setConfirming(true);
      } else {
        setError(tcErrorMessage(e));
      }
    } finally {
      setBusy(null);
    }
  };

  const doRevoke = async (pageId: string) => {
    setBusy(pageId);
    setError(null);
    setNotice(null);
    try {
      setStatus(await api.revoke(office, tcCase.caseId, pageId));
      setNotice("Revoked. That link no longer opens.");
    } catch (e: unknown) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  /** CB-A: make (or find) the ready-made note item, then open the existing Log-to-chart dialog on it. */
  const openChartNote = async (pageId: string, event: PlanChartEvent) => {
    setBusy(`chart:${pageId}:${event}`);
    setError(null);
    setNotice(null);
    try {
      const r = await (api.chartItem ?? PLAN_PAGE_API.chartItem ?? makePlanChartItem)(office, tcCase.caseId, pageId, event);
      setChartItemId(r.itemId);
    } catch (e: unknown) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  /** CB-A: the printable record, in a new tab (and as a link here). */
  const openRecord = async (pageId: string) => {
    setBusy(`record:${pageId}`);
    setError(null);
    try {
      const url = await (api.record ?? PLAN_PAGE_API.record ?? openPlanAcceptRecord)(office, tcCase.caseId, pageId);
      setRecordUrl(url);
      window.setTimeout(() => URL.revokeObjectURL(url), RECORD_URL_LIFETIME_MS);
      window.open(url, "_blank", "noopener");
    } catch (e: unknown) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const acceptLine = (() => {
    const a = status?.accept;
    if (!status?.enabled || !a?.enabled) return null;
    return a.consentApproved
      ? "Patients can accept this plan online. You will be alerted when they open it and when they accept."
      : "Online acceptance is switched on, but this office's financial consent wording is not approved yet, so patients are not offered it.";
  })();

  return (
    <section data-testid="plan-page-panel" className="bg-card rounded-xl border border-border p-5 shadow-sm space-y-4">
      <div>
        <h2 className="text-base font-semibold text-foreground" style={{ fontFamily: "Sora, sans-serif" }}>
          Send to patient
        </h2>
        <p className="text-xs text-muted-foreground">
          Emails the patient a secure link to this plan. They open it with a one-time code sent to the same address.
        </p>
      </div>

      {loadError && (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {loadError}{" "}
          <button type="button" className="underline" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {!status && !loadError && <p className="text-sm text-muted-foreground">Loading…</p>}

      {status && !status.enabled && (
        <p data-testid="plan-page-off" className="text-sm text-muted-foreground">
          Sending plans to patients is switched off for this office. An admin can turn it on in Office settings.
        </p>
      )}

      {acceptLine && (
        <p data-testid="plan-page-accept-line" className="text-xs text-muted-foreground">
          {acceptLine}
        </p>
      )}

      {status && status.enabled && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <label className="text-sm text-foreground">
              Patient email
              <input
                data-testid="plan-page-email"
                type="email"
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setConfirming(false);
                }}
                autoComplete="off"
              />
              <span className="block text-xs text-muted-foreground mt-1">
                From the case. Correct only a typo: the plan and its code go to this address.
              </span>
            </label>
            <label className="text-sm text-foreground">
              Estimate valid for
              <select
                data-testid="plan-page-expiry"
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
              >
                {PLAN_PAGE_EXPIRY_CHOICES.map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </select>
            </label>
          </div>

          {consultVersion < 1 && (
            <p className="text-sm text-muted-foreground">Make a change in the builder first: the consult has not been saved yet.</p>
          )}
          {consultVersion >= 1 && !saved && (
            <p className="text-sm text-muted-foreground">Waiting for your last change to save…</p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!canPreview} onClick={() => void doPreview()} data-testid="plan-page-preview">
              {busy === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
              Preview what the patient sees
            </Button>
            <Button type="button" disabled={!canSend || confirming} onClick={onSend} data-testid="plan-page-send">
              {busy === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {live ? "Send again (replaces the current link)" : "Send to patient"}
            </Button>
          </div>
          {confirming && (
            <div
              data-testid="plan-page-confirm-recipient"
              role="alertdialog"
              aria-label="Confirm the address"
              className="rounded-lg border border-amber-500/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm space-y-2"
            >
              <p className="text-foreground">
                This address is not the one on file for this case. The link and its code will go to{" "}
                <strong>{email.trim()}</strong>, not to the address on file.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={!canSend}
                  onClick={() => void doSend(true)}
                  data-testid="plan-page-confirm-send"
                >
                  Send to this address
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(false)} data-testid="plan-page-confirm-cancel">
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {!previewIsCurrent && consultVersion >= 1 && saved && (
            <p className="text-xs text-muted-foreground">Preview first: Send uses exactly what the preview shows.</p>
          )}

          {error && (
            <p data-testid="plan-page-error" className="text-sm text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p data-testid="plan-page-notice" className="text-sm text-emerald-700 dark:text-emerald-400">
              {notice}
            </p>
          )}

          {previewIsCurrent && preview && (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">
                Exactly what the patient will see (photos show as boxes here). A phone is about this wide.
              </p>
              <iframe
                data-testid="plan-page-frame"
                title="Patient plan page preview"
                sandbox=""
                srcDoc={preview.html}
                className="w-full max-w-[390px] h-[640px] rounded-lg border border-border"
              />
            </div>
          )}
        </div>
      )}

      {status && status.pages.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Sent</h3>
          <ul className="space-y-2">
            {status.pages.map((p) => (
              <li key={p.pageId} data-testid={`plan-page-version-${p.version}`} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">
                    Version {p.version} · {STATE_LABELS[p.state]}
                  </span>
                  {p.state === "live" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => void doRevoke(p.pageId)}
                      data-testid={`plan-page-revoke-${p.version}`}
                    >
                      <ShieldOff className="w-4 h-4" />
                      Revoke
                    </Button>
                  )}
                </div>
                <dl className="mt-1 grid grid-cols-[8rem_1fr] gap-x-3 text-xs text-muted-foreground">
                  <dt>Sent</dt>
                  <dd>
                    {when(p.sentAt)} to {p.recipient}
                  </dd>
                  <dt>Valid until</dt>
                  <dd>{when(p.expiresAt)}</dd>
                  <dt>First viewed</dt>
                  <dd>{p.firstViewedAt ? when(p.firstViewedAt) : "Not yet"}</dd>
                  <dt>Last viewed</dt>
                  <dd>{p.lastViewedAt ? when(p.lastViewedAt) : "—"}</dd>
                  <dt>Views</dt>
                  <dd data-testid={`plan-page-views-${p.version}`}>{p.viewCount}</dd>
                </dl>
                <AcceptanceBlock version={p.version} acceptance={p.acceptance ?? null} />
                <div className="mt-2 flex flex-wrap gap-2">
                  {/* (F3) The chart-note buttons are "Accept this plan"'s: none while the office's accept switch is off. */}
                  {(["sent", "accepted"] as const)
                    .filter(() => status.accept?.enabled === true)
                    .filter((ev) => ev === "sent" || (p.acceptance ?? null) !== null)
                    .map((ev) => {
                      const item: TcPlanChartItem | null = p.chartItems?.[ev] ?? null;
                      return item?.onChart ? (
                        <span
                          key={ev}
                          data-testid={`plan-page-chart-${ev}-${p.version}`}
                          className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> {ev === "sent" ? "Plan sent" : "Plan accepted"}: on the chart
                        </span>
                      ) : (
                        <Button
                          key={ev}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy !== null}
                          onClick={() => void openChartNote(p.pageId, ev)}
                          data-testid={`plan-page-chart-${ev}-${p.version}`}
                        >
                          {busy === `chart:${p.pageId}:${ev}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <NotebookPen className="w-4 h-4" />}
                          {CHART_LABELS[ev]}
                        </Button>
                      );
                    })}
                  {p.acceptance && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => void openRecord(p.pageId)}
                      data-testid={`plan-page-record-${p.version}`}
                    >
                      {busy === `record:${p.pageId}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                      Accepted plan record
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {recordUrl && (
            <p data-testid="plan-page-record-link" className="text-xs text-muted-foreground">
              The record opened in a new tab (use Print, then Save as PDF).{" "}
              <a href={recordUrl} target="_blank" rel="noopener noreferrer" className="underline">
                Open it again
              </a>
            </p>
          )}
        </div>
      )}

      {chartItemId && (
        <LogToChartDialog
          office={office}
          caseId={tcCase.caseId}
          itemId={chartItemId}
          open={chartItemId !== null}
          onOpenChange={(o) => {
            if (!o) setChartItemId(null);
          }}
          onWritten={() => {
            setChartItemId(null);
            setNotice("Written to the patient's chart.");
            load();
          }}
        />
      )}
    </section>
  );
}

/** CB-A: what the patient did on one version, for the TC. Their own words, shown as text. */
function AcceptanceBlock({ version, acceptance }: { version: number; acceptance: TcPlanPageAcceptanceSummary | null }) {
  if (!acceptance) return null;
  const times = acceptance.preferredTimes.map((t) => PLAN_ACCEPT_TIME_LABELS[t]).join(", ");
  return (
    <div
      data-testid={`plan-page-accepted-${version}`}
      className="mt-2 rounded-md border border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/30 p-2 text-xs space-y-1"
    >
      <p className="font-semibold text-emerald-800 dark:text-emerald-300">
        Accepted online {when(acceptance.acceptedAt)} · typed name: {acceptance.typedName}
      </p>
      <p className="text-muted-foreground">
        {acceptance.caseMoved
          ? "The case moved to Accepted. A “Schedule this patient” follow-up is on the case."
          : `The case was already ${acceptance.caseStatusBefore.replace(/_/g, " ")}, so it was not moved. A “Schedule this patient” follow-up is on the case.`}
      </p>
      <p className="text-muted-foreground">Preferred times: {times || "No preference given"}</p>
      {acceptance.note && <p className="text-muted-foreground">Note from the patient: {acceptance.note}</p>}
      <p className="text-muted-foreground">Device: {acceptance.deviceLabel}</p>
    </div>
  );
}
