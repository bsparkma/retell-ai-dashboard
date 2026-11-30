/**
 * RF-1c: "Referrals waiting on the specialist" — a bucket on the Follow-Ups
 * page. Every referral in this scope's office(s) that was SENT (emailed, or
 * marked sent by hand) and has had nothing back for 7+ days: no
 * acknowledgement, no contact logged, no later status.
 *
 * DERIVED ON READ by the server (GET /api/tc/referrals/waiting, the same rule
 * as the hub's "No reply 7+ days" chip); no job writes it, and NOTHING IS SENT
 * to anyone because of it. A referral leaves the bucket the moment anything
 * lands on it. Dark with referrals: an office with referrals switched off
 * answers REFERRALS_DISABLED, which reads here as "nothing waiting", and the
 * bucket draws nothing at all when nothing is waiting.
 *
 * `office` accepts an ARRAY for the all-offices view: one request per office,
 * merged, each row tagged with its office badge; one office failing leaves the
 * rest behind a partial notice.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Hourglass } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { TcApiError } from "@/features/tc/api";
import { listWaitingReferrals } from "@/features/tc/referrals/referralsApi";
import { REFERRAL_QUIET_CHIP, type TcReferral } from "@shared/tc/referrals";
import type { OfficeId } from "@shared/tc/contract";
import { TcPartialDataNotice } from "../components/TcShell";
import { OfficeBadge } from "../components/OfficeBadge";
import {
  fanOutOfficeRows,
  hardErrorMessage,
  officesOf,
  partialNotice,
  showsOfficeBadges,
  type TcOfficeSelection,
  type WithOffice,
} from "../officeScope";

/** One office's waiting list; referrals switched off there is "nothing waiting", not an error. */
export async function waitingForOffice(office: OfficeId): Promise<TcReferral[]> {
  try {
    return await listWaitingReferrals(office);
  } catch (e) {
    if (e instanceof TcApiError && e.code === "REFERRALS_DISABLED") return [];
    throw e;
  }
}

/** "Sent Nov 18 · 11 days, nothing back" — the row's quiet line. Pure. */
export function waitingLine(r: Pick<TcReferral, "statusChangedAt" | "quiet">): string {
  const sent = new Date(r.statusChangedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });
  const days = r.quiet ? r.quiet.days : null;
  return days === null ? `Sent ${sent}` : `Sent ${sent} · ${days} days, nothing back`;
}

export function ReferralsWaitingBucket({ office }: { office: TcOfficeSelection }) {
  const offices = useMemo(() => officesOf(office), [office]);
  const showOfficeBadges = showsOfficeBadges(office);
  const [rows, setRows] = useState<WithOffice<TcReferral>[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fanOutOfficeRows(offices, waitingForOffice);
    // Quietest first across offices, as each office already answers.
    setRows([...res.rows].sort((a, b) => (a.quiet?.since ?? "").localeCompare(b.quiet?.since ?? "")));
    setNotice(partialNotice(res));
    setError(hardErrorMessage(res));
  }, [offices]);

  useEffect(() => {
    void load();
  }, [load]);

  if (rows === null) return null;
  if (error) {
    return (
      <p className="mb-4 text-xs text-muted-foreground" data-testid="tc-referrals-waiting-error">
        Referrals waiting on the specialist could not be loaded: {error}
      </p>
    );
  }
  if (rows.length === 0) return null;

  return (
    <section
      aria-label="Referrals waiting on the specialist"
      className="mb-5 rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/30"
      data-testid="tc-referrals-waiting"
    >
      <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
        <Hourglass className="h-4 w-4" aria-hidden />
        Referrals waiting on the specialist
        <span className="rounded-full bg-background px-2 py-0.5 text-xs font-medium">{rows.length}</span>
      </h2>
      <p className="mb-2 text-xs text-muted-foreground">
        Sent, and nothing back for 7 days or more. Nothing has been sent to anyone about these — a call or a note is yours to make.
      </p>
      {notice && <TcPartialDataNotice message={notice} />}
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={`${r.officeId}:${r.referralId}`} className="flex items-center justify-between gap-3 py-2" data-testid="tc-referrals-waiting-row">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate text-sm font-semibold text-foreground">{r.patientName}</span>
              <span className="text-xs text-muted-foreground">→ {r.practiceName ?? "No specialist chosen"}</span>
              <Badge
                variant="outline"
                className="border-transparent bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300"
              >
                {REFERRAL_QUIET_CHIP}
              </Badge>
              {showOfficeBadges && <OfficeBadge officeId={r.officeId} />}
              <span className="text-xs text-muted-foreground">{waitingLine(r)}</span>
            </div>
            <Link href="/tc/referrals" className="shrink-0 text-xs font-medium text-primary hover:underline">
              Open in Referrals
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
