/**
 * A referral's history, oldest first (queue item 56, R6) — every status move
 * and every edit, who, when, and the note. Rows written before R6 carry no
 * verb; they read by the status they moved to, as they always did.
 */
import {
  REFERRAL_LINK_ACTORS,
  TC_REFERRAL_CHART_MILESTONE_LABELS,
  TC_REFERRAL_STATUS_LABELS,
  referralCorrespondenceLabel,
  verbalDoctorLabel,
  type TcReferralChartNoteRecord,
  type TcReferralEvent,
  type TcReferralEventVerb,
} from "@shared/tc/referrals";

export const REFERRAL_EVENT_LABELS: Record<TcReferralEventVerb, string> = {
  create: "Started",
  edit: "Edited",
  doctor_edit: "Edited by the doctor",
  submit: "Sent for the doctor's sign-off",
  withdraw: "Withdrawn to edit",
  cancel: "Cancelled",
  approve: "Approved",
  decline: "Declined",
  reopen: "Reopened — needs re-approval",
  return: "Returned by Dr.",
  mark_sent: "Marked sent (outside the app)",
  mark_acknowledged: "Marked acknowledged by the specialist (outside the app)",
  mark_patient_seen: "Marked patient seen by the specialist",
  close: "Closed",
  send: "Emailed to the specialist",
  send_failed: "Email not sent",
  send_conflict: "Emailed — but could not be marked sent",
  // R5b: from the links in the emails, and the patient's notice.
  patient_scheduled: "Patient scheduled with the specialist",
  patient_email_sent: "Patient emailed",
  patient_email_skipped: "Patient not emailed",
  patient_email_failed: "Patient email not sent",
  // R6.9: the line names which way, with whom and how (referralCorrespondenceLabel);
  // this is only the fallback for a row missing those.
  correspondence: "Correspondence",
  // R6.10: the line names the milestone and the commlog (referralChartNoteLabel);
  // this is only the fallback for a row missing those.
  chart_note_written: "Chart note written to Open Dental",
  // SP-1a: the first verified view of the secure page after a send.
  page_viewed: "Specialist viewed the referral on the secure page",
};

/** R6.10: "Chart note written: Referral sent (Open Dental note 51234)". Pure. */
export function referralChartNoteLabel(c: TcReferralChartNoteRecord): string {
  return `Chart note written: ${TC_REFERRAL_CHART_MILESTONE_LABELS[c.milestone]} (Open Dental note ${c.commLogNum})`;
}

/** R5b: the same move, when the specialist's link made it rather than a person. */
export const REFERRAL_ACKNOWLEDGED_BY_LINK_LABEL = "Specialist confirmed receipt (from the email link)";

/**
 * Verbal sign-off: the doctor's answer, as a tc.full user recorded it — both
 * people on the one line. "Approved — verbal OK from Dr. X, recorded by Y".
 * Pure; null for any event that is not a recorded verbal OK.
 */
export function referralVerbalLabel(e: TcReferralEvent): string | null {
  if (!e.verbal) return null;
  const dr = verbalDoctorLabel(e.verbal.providerName);
  if (e.verb === "approve") return `Approved — verbal OK from ${dr}, recorded by ${e.actor}`;
  if (e.verb === "decline") return `Declined — verbal decision from ${dr}, recorded by ${e.actor}`;
  if (e.verb === "return") return `Sent back — verbal question from ${dr}, recorded by ${e.actor}`;
  return null;
}

/** One history line's label. Pure. */
export function referralEventLabel(e: TcReferralEvent): string {
  const verbal = referralVerbalLabel(e);
  if (verbal) return verbal;
  if (e.verb === "mark_acknowledged" && e.actor === REFERRAL_LINK_ACTORS.specialist) {
    return REFERRAL_ACKNOWLEDGED_BY_LINK_LABEL;
  }
  // R6.9: "Phone call from specialist's office".
  if (e.verb === "correspondence" && e.correspondence) return referralCorrespondenceLabel(e.correspondence);
  if (e.verb === "chart_note_written" && e.chartNote) return referralChartNoteLabel(e.chartNote);
  if (e.verb) return REFERRAL_EVENT_LABELS[e.verb];
  return TC_REFERRAL_STATUS_LABELS[e.toStatus];
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function ReferralTimeline({ events }: { events: readonly TcReferralEvent[] | undefined }) {
  if (!events || events.length === 0) return null;
  return (
    <ol className="space-y-1.5 border-l border-border pl-3 text-xs" data-testid="referral-timeline">
      {events.map((e) => (
        <li key={e.eventId} className="relative">
          <span className="absolute -left-[17px] top-1 h-2 w-2 rounded-full bg-muted-foreground/50" aria-hidden />
          <span className="font-medium text-foreground">{referralEventLabel(e)}</span>
          <span className="text-muted-foreground">
            {" "}
            · {when(e.at)}
            {/* A verbal line already names the recorder. */}
            {e.verbal ? null : <> · {e.actor}</>}
          </span>
          {e.note && <p className="text-muted-foreground whitespace-pre-wrap">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}
