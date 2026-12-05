/**
 * Settings → Consult content → "Financial consent for online acceptance" (CB-A).
 *
 * The wording a patient reads beside "I accept this treatment plan and
 * estimate" on their plan page. CareIN ships NO approved wording: until the
 * office saves its own and approves it, the editor shows a clearly marked
 * draft placeholder and the plan page never offers "Accept this plan" (even
 * with the office's switch on). The placeholder can never be approved as it
 * stands — the server refuses it.
 *
 * Save stores new wording (and clears any approval); Approve names the exact
 * version and wording hash shown here, so the server refuses an approval of
 * anything else. Both need tc.consult_content (the server's `canEdit` decides
 * whether the buttons are drawn, and refuses everyone else regardless).
 * Plain text only — checked here with the same rule the server enforces.
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import type { OfficeId } from "@shared/tc/contract";
import {
  PLAN_ACCEPT_CONSENT_MAX,
  planAcceptConsentProblem,
  type TcPlanAcceptConsentState,
} from "@shared/tc/planAccept";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  approvePlanAcceptConsent,
  getPlanAcceptConsent,
  savePlanAcceptConsent,
  tcErrorMessage,
} from "@/features/tc/api";

/** The three calls, as a seam for the tests. */
export interface PlanAcceptConsentApi {
  get: typeof getPlanAcceptConsent;
  save: typeof savePlanAcceptConsent;
  approve: typeof approvePlanAcceptConsent;
}

/**
 * The real calls, read LAZILY (inside a promise): a test that mocks the api
 * module without these three gets a rejected call here, never a crash on import.
 */
export const PLAN_ACCEPT_CONSENT_API: PlanAcceptConsentApi = {
  get: (office) => Promise.resolve().then(() => getPlanAcceptConsent(office)),
  save: (office, body) => Promise.resolve().then(() => savePlanAcceptConsent(office, body)),
  approve: (office, body) => Promise.resolve().then(() => approvePlanAcceptConsent(office, body)),
};

export function PlanAcceptConsentCard({ office, api = PLAN_ACCEPT_CONSENT_API }: { office: OfficeId; api?: PlanAcceptConsentApi }) {
  const [state, setState] = useState<TcPlanAcceptConsentState | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<null | "save" | "approve">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    let live = true;
    setError(null);
    api
      .get(office)
      .then((s) => {
        if (!live) return;
        setState(s);
        setText(s.text);
      })
      .catch((e: unknown) => live && setError(tcErrorMessage(e)));
    return () => {
      live = false;
    };
  }, [api, office]);
  useEffect(() => load(), [load]);

  const dirty = state !== null && text !== state.text;
  const problem = text.trim() === "" ? "The wording is empty" : planAcceptConsentProblem(text);

  const save = async () => {
    if (!state) return;
    setBusy("save");
    setError(null);
    setNotice(null);
    try {
      const s = await api.save(office, { text, baseVersion: state.version });
      setState(s);
      setText(s.text);
      setNotice("Saved. Approve it to offer online acceptance.");
    } catch (e: unknown) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const approve = async () => {
    if (!state) return;
    setBusy("approve");
    setError(null);
    setNotice(null);
    try {
      const s = await api.approve(office, { version: state.version, contentHash: state.contentHash });
      setState(s);
      setText(s.text);
      setNotice("Approved. Patients see this wording when they accept a plan online.");
    } catch (e: unknown) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section data-testid="plan-accept-consent" className="bg-card rounded-xl border border-border p-5 shadow-sm space-y-3">
      <div>
        <h2 className="text-base font-semibold text-foreground">Financial consent for online acceptance</h2>
        <p className="text-xs text-muted-foreground">
          What a patient reads before they tick “I accept this treatment plan and estimate” on their plan page. Online
          acceptance is offered only once this office approves its own wording.
        </p>
      </div>
      {!state && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {state && (
        <>
          <p data-testid="plan-accept-consent-status" className="text-sm">
            {state.approved ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" /> Approved{state.approvedBy ? ` by ${state.approvedBy}` : ""}
              </span>
            ) : state.isPlaceholder ? (
              <span className="text-amber-700 dark:text-amber-400">
                Draft placeholder — not approved. Replace it with your office’s own wording.
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400">Not approved yet. Patients are not offered online acceptance.</span>
            )}
            {!state.acceptEnabled && (
              <span className="block text-xs text-muted-foreground">
                Online acceptance is also switched off for this office (Admin → Office settings).
              </span>
            )}
          </p>
          <Textarea
            data-testid="plan-accept-consent-text"
            value={text}
            maxLength={PLAN_ACCEPT_CONSENT_MAX}
            rows={7}
            readOnly={!state.canEdit}
            onChange={(e) => {
              setText(e.target.value);
              setNotice(null);
            }}
          />
          {state.canEdit && dirty && problem && (
            <p className="text-xs text-red-600 dark:text-red-400" role="alert">
              {problem}.
            </p>
          )}
          {state.canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!dirty || problem !== null || busy !== null}
                onClick={() => void save()}
                data-testid="plan-accept-consent-save"
              >
                {busy === "save" && <Loader2 className="w-4 h-4 animate-spin" />}
                Save wording
              </Button>
              <Button
                type="button"
                disabled={dirty || state.version < 1 || state.approved || busy !== null}
                onClick={() => void approve()}
                data-testid="plan-accept-consent-approve"
              >
                {busy === "approve" && <Loader2 className="w-4 h-4 animate-spin" />}
                Approve this wording
              </Button>
            </div>
          )}
        </>
      )}
      {error && (
        <p data-testid="plan-accept-consent-error" className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
    </section>
  );
}
