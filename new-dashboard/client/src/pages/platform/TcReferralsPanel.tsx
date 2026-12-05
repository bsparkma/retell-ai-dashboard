/**
 * The TC referrals switches, per office: referrals itself (queue item 52),
 * referral EMAIL (R5) and (R5b) the PATIENT email after a send. The same
 * shape and the same honesty rules as TcCheckoutPanel (item 50), drawn by one
 * component with three configurations.
 *
 * Mirrors the Hygiene panel's honesty rules: the state shown is what the
 * server answered after the write (never the click), the layer that answered
 * is named, and an env break-glass that is overriding the switch is said out
 * loud. Turning an office ON asks for confirmation; turning it OFF does not —
 * the fast path is the safe one.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarCheck, CalendarClock, FileLock2, Loader2, Mail, Send, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";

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
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import type { OfficeSwitchDoor, TcCheckoutOfficeSwitch, TcOfficeSwitchPath, TcReferralsSwitchState } from "@/lib/api";

const OFFICE_LABELS: Record<string, string> = { roland: "Roland", valley: "Riley (valley)" };

const SOURCE_LABELS: Record<TcCheckoutOfficeSwitch["source"], string> = {
  db: "Set here",
  env: "Environment override",
  default: "Default (off)",
};

interface SwitchPanelConfig {
  /** data-testid prefix: `${prefix}-panel`, `${prefix}-office-<o>`, `${prefix}-switch-<o>`, `${prefix}-confirm-on`. */
  prefix: string;
  /** "Referrals" / "Referral email" — in toasts, labels and the dialog. */
  noun: string;
  icon: ReactNode;
  title: string;
  description: string;
  confirmDescription: string;
  /** The switch's URL segment, for the practice's /admin door (MT-2c). */
  path: TcOfficeSwitchPath;
  /** The Developer Console's own api methods — what the platform door calls, unchanged. */
  load: () => Promise<TcReferralsSwitchState>;
  save: (office: string, enabled: boolean) => Promise<TcReferralsSwitchState>;
}

/** Which door a panel talks through (MT-2c). The Developer Console is the default. */
export interface OfficeSwitchPanelProps {
  door?: OfficeSwitchDoor;
}

function OfficeSwitchPanel({ config, door = "platform" }: { config: SwitchPanelConfig; door?: OfficeSwitchDoor }) {
  const [state, setState] = useState<TcReferralsSwitchState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const noun = config.noun.toLowerCase();

  const load = useCallback(async () => {
    setError(null);
    try {
      setState(door === "platform" ? await config.load() : await api.getTcOfficeSwitch(door, config.path));
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not load the ${noun} switch`);
    }
  }, [config, noun, door]);

  useEffect(() => {
    void load();
  }, [load]);

  const commit = async (office: string, enabled: boolean) => {
    setSaving(office);
    try {
      const next =
        door === "platform"
          ? await config.save(office, enabled)
          : await api.setTcOfficeSwitch(door, config.path, office, enabled);
      setState(next);
      const now = next.offices.find((o) => o.office === office);
      toast.success(`${config.noun} ${now?.enabled ? "on" : "off"} for ${OFFICE_LABELS[office] ?? office}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : `Could not save the ${noun} switch`);
      await load();
    } finally {
      setSaving(null);
    }
  };

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950 p-4 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </span>
        <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="flex justify-center py-10 text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }

  return (
    <section className="space-y-4" data-testid={`${config.prefix}-panel`}>
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          {config.icon} {config.title}
        </h2>
        <p className="text-sm text-muted-foreground">{config.description}</p>
      </div>
      {state.controlPlaneError && (
        <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300">
          <ShieldAlert className="w-4 h-4" /> The control plane could not be read just now; what you see may be stale.
        </p>
      )}
      <div className="divide-y divide-border rounded-xl border border-border">
        {state.offices.map((o) => (
          <div key={o.office} className="flex items-center justify-between gap-3 p-3" data-testid={`${config.prefix}-office-${o.office}`}>
            <div>
              <p className="font-medium text-foreground">{OFFICE_LABELS[o.office] ?? o.office}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline">{SOURCE_LABELS[o.source]}</Badge>
                {o.source === "env" && !o.enabled && (
                  <span className="text-amber-700 dark:text-amber-300">
                    {o.envVar}=false is forcing this office OFF; this switch cannot override it.
                  </span>
                )}
                {o.source === "env" && o.enabled && (
                  <span className="text-amber-700 dark:text-amber-300">
                    On through the {o.envVar}=true fallback — nobody has chosen here yet.
                  </span>
                )}
                {o.updatedBy && <span>Last changed by {o.updatedBy}</span>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {saving === o.office && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
              <Switch
                checked={o.enabled}
                disabled={saving !== null}
                aria-label={`${config.noun} for ${OFFICE_LABELS[o.office] ?? o.office}`}
                onCheckedChange={(on) => (on ? setConfirming(o.office) : void commit(o.office, false))}
                data-testid={`${config.prefix}-switch-${o.office}`}
              />
            </div>
          </div>
        ))}
      </div>

      <Dialog open={confirming !== null} onOpenChange={(open) => (open ? undefined : setConfirming(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Turn {noun} on for {confirming ? OFFICE_LABELS[confirming] ?? confirming : ""}?
            </DialogTitle>
            <DialogDescription>{config.confirmDescription}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button
              onClick={() => {
                const office = confirming;
                setConfirming(null);
                if (office) void commit(office, true);
              }}
              data-testid={`${config.prefix}-confirm-on`}
            >
              Turn on
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

const REFERRALS: SwitchPanelConfig = {
  prefix: "tc-referrals",
  path: "tc-referrals-offices",
  noun: "Referrals",
  icon: <Send className="w-4 h-4" />,
  title: "TC referrals",
  description:
    "When on, this office uses referrals: the Referrals settings (specialist directory and policies), the Referrals hub, the Referrals panel on a case, Start referral on a hygiene visit, a call and a checkout, and the doctor's Awaiting sign-off queue. Nothing is emailed unless referral email (below) is on too. Per office. The TC module must also be bought.",
  confirmDescription:
    "This office's team will see referrals wherever they appear — Settings, the hub, cases, hygiene visits, calls and checkout — and the doctor gets the sign-off queue. Nothing is emailed to a specialist unless referral email is on too, and nothing is written to Open Dental. You can turn it off again at any time, instantly.",
  load: () => api.getTcReferralsOffices(),
  save: (office, enabled) => api.setTcReferralsOfficeEnabled(office, enabled),
};

const REFERRAL_EMAIL: SwitchPanelConfig = {
  prefix: "tc-referral-email",
  path: "tc-referral-email-offices",
  noun: "Referral email",
  icon: <Mail className="w-4 h-4" />,
  title: "TC referral email",
  description:
    "When on, approved referrals can be emailed to the specialist from the Referrals hub — and, where the office chose it, sent automatically when the doctor approves. Needs referrals on, and this office's own sending address and reply-to set up. Per office.",
  confirmDescription:
    "Approved referrals in this office can then be emailed to specialists, with their letter and files. Nothing is written to Open Dental. You can turn it off again at any time, instantly.",
  load: () => api.getTcReferralEmailOffices(),
  save: (office, enabled) => api.setTcReferralEmailOfficeEnabled(office, enabled),
};

const REFERRAL_PATIENT_EMAIL: SwitchPanelConfig = {
  prefix: "tc-referral-patient-email",
  path: "tc-referral-patient-email-offices",
  noun: "Patient referral email",
  icon: <UserRound className="w-4 h-4" />,
  title: "TC referral patient email",
  description:
    "When on, after a referral is emailed to the specialist, the patient also gets an email: who they're referred to, the specialist's phone, and an \"I've scheduled my appointment\" button. Only that email — the specialist's letter and its buttons follow the referral email switch above. The address is read from this office's Open Dental. Per office.",
  confirmDescription:
    "Patients in this office will be emailed each time one of their referrals is emailed to a specialist, at the address on file in Open Dental. Nothing is written to Open Dental. You can turn it off again at any time, instantly.",
  load: () => api.getTcReferralPatientEmailOffices(),
  save: (office, enabled) => api.setTcReferralPatientEmailOfficeEnabled(office, enabled),
};

/** The referrals switch (item 52). */
export function TcReferralsPanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={REFERRALS} door={door} />;
}

/** The referral email switch (R5). */
export function TcReferralEmailPanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={REFERRAL_EMAIL} door={door} />;
}

const OD_SYNC: SwitchPanelConfig = {
  prefix: "tc-od-sync",
  path: "tc-od-sync-offices",
  noun: "Open Dental sync",
  icon: <CalendarClock className="w-4 h-4" />,
  title: "TC Open Dental pipeline sync",
  description:
    "When on, the Pipeline's \"Sync now\" and the nightly pass read each Scheduled case's linked appointment from this office's Open Dental and act only on an unambiguous signal: Complete moves the case to Completed, Broken or Unscheduled moves it to Pending Patient, a new date or time updates the link. Anything else is flagged for a person. Every move has an Undo. Read-only — nothing is written to Open Dental. Per office.",
  confirmDescription:
    "Scheduled cases in this office with a linked appointment will follow Open Dental from the next sync: they can move to Completed or Pending Patient on their own, each with a badge and an Undo. Nothing is written to Open Dental. You can turn it off again at any time, instantly.",
  load: () => api.getTcOdSyncOffices(),
  save: (office, enabled) => api.setTcOdSyncOfficeEnabled(office, enabled),
};

/** The Open Dental pipeline sync switch (CO-4b). */
export function TcOdSyncPanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={OD_SYNC} door={door} />;
}

const AUTO_CHECKOUT: SwitchPanelConfig = {
  prefix: "tc-auto-checkout",
  path: "tc-auto-checkout-offices",
  noun: "checkout cards from the schedule",
  icon: <CalendarCheck className="w-4 h-4" />,
  title: "TC checkout cards from today's schedule",
  description:
    "When on (and checkout is on), the Checkout page reads this office's appointments today from Open Dental — at most once a minute, while the page is open, and on the Pipeline's \"Sync now\" — and puts each finished visit that is NOT a hygiene visit on the Checkout list as a Waiting card. Hygiene visits, and visits Open Dental has not marked either way, are left to the hygiene handoff. Never a second card for a patient who already has one today. Read-only — nothing is written to Open Dental. Per office.",
  confirmDescription:
    "From the next check, finished non-hygiene visits in this office will appear on the Checkout page by themselves, as Waiting cards marked \"From today's schedule\". Nothing is written to Open Dental. You can turn it off again at any time, instantly; cards already made stay.",
  load: () => api.getTcAutoCheckoutOffices(),
  save: (office, enabled) => api.setTcAutoCheckoutOfficeEnabled(office, enabled),
};

/** Checkout cards from today's schedule (CO-5b). */
export function TcAutoCheckoutPanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={AUTO_CHECKOUT} door={door} />;
}

/** The referral PATIENT email switch (R5b): only the patient's email after a send. */
export function TcReferralPatientEmailPanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={REFERRAL_PATIENT_EMAIL} door={door} />;
}

/** SP-1a: the one plain sentence the switch is described with. */
export const REFERRAL_SECURE_PAGE_SENTENCE =
  "Specialists open referrals on a secure page with an emailed code, instead of receiving the letter and files by email.";

const REFERRAL_SECURE_PAGE: SwitchPanelConfig = {
  prefix: "tc-referral-secure-page",
  path: "tc-referral-secure-page-offices",
  noun: "Secure referral page",
  icon: <ShieldCheck className="w-4 h-4" />,
  title: "TC secure referral page",
  description: REFERRAL_SECURE_PAGE_SENTENCE,
  confirmDescription:
    "From the next referral email, specialists in this office get a link and an emailed code instead of the letter and files. Nothing is written to Open Dental. You can turn it off again at any time, instantly.",
  load: () => api.getTcReferralSecurePageOffices(),
  save: (office, enabled) => api.setTcReferralSecurePageOfficeEnabled(office, enabled),
};

/** The secure referral page switch (SP-1a). */
export function TcReferralSecurePagePanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={REFERRAL_SECURE_PAGE} door={door} />;
}

/** CB-P1: the one plain sentence the patient plan page switch is described with. */
export const PLAN_PAGE_SENTENCE =
  "Treatment coordinators can send a patient a secure link to their treatment plan from the Consult Builder. The patient opens it with a code emailed to them.";

const PLAN_PAGE: SwitchPanelConfig = {
  prefix: "tc-plan-page",
  path: "tc-plan-page-offices",
  noun: "Patient plan page",
  icon: <FileLock2 className="w-4 h-4" />,
  title: "TC patient plan page",
  description: PLAN_PAGE_SENTENCE,
  confirmDescription:
    "Coordinators in this office will be able to email patients a secure link to their plan. Nothing is written to Open Dental. You can turn it off again at any time, instantly: every link sent from this office then stops opening.",
  load: () => api.getTcPlanPageOffices(),
  save: (office, enabled) => api.setTcPlanPageOfficeEnabled(office, enabled),
};

/** The patient plan page switch (CB-P1). */
export function TcPlanPagePanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={PLAN_PAGE} door={door} />;
}

/** CB-A: the one plain sentence the "Accept this plan" switch is described with. */
export const PLAN_ACCEPT_SENTENCE =
  "Patients can accept their treatment plan on the plan page: they read the office's financial consent, tick to accept and type their full name. Offered only once the office has approved its own consent wording.";

const PLAN_ACCEPT: SwitchPanelConfig = {
  prefix: "tc-plan-accept",
  path: "tc-plan-accept-offices",
  noun: "Accept this plan",
  icon: <FileLock2 className="w-4 h-4" />,
  title: "TC plan acceptance (patient page)",
  description: PLAN_ACCEPT_SENTENCE,
  confirmDescription:
    "Patients in this office will be able to accept their plan online once the office's financial consent wording is approved. An acceptance moves the case to Accepted and alerts the team. Nothing is written to Open Dental. You can turn it off again at any time, instantly.",
  load: () => api.getTcPlanAcceptOffices(),
  save: (office, enabled) => api.setTcPlanAcceptOfficeEnabled(office, enabled),
};

/** The "Accept this plan" switch (CB-A). */
export function TcPlanAcceptPanel({ door }: OfficeSwitchPanelProps = {}) {
  return <OfficeSwitchPanel config={PLAN_ACCEPT} door={door} />;
}
