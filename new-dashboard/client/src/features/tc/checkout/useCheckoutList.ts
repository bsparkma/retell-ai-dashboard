/**
 * The Checkout list's data: one office-fanned `listCheckout` per tab, newest
 * first. Shared by the Checkout page and the workup view's patient rail
 * (CO-1 polish) so both read the list the same way — one fetch pattern, not
 * two.
 *
 * An office with checkout switched off answers CHECKOUT_DISABLED; that office
 * drops out of `enabledOffices` rather than reading as a failed load.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { TcApiError } from "@/features/tc/api";
import { fanOutOfficeValues } from "@/features/tc/officeScope";
import { listCheckout, type CheckoutView } from "@/features/tc/checkout/checkoutApi";
import { useCheckoutMarkers } from "@/features/tc/checkout/checkoutMarkers";
import type { TcCheckoutHandoff } from "@shared/tc/checkout";
import type { OfficeId } from "@shared/tc/contract";
import type { TcHygieneMessageCountMap, TcHygieneMessageCounts } from "@shared/tc/checkoutMessages";

/** The list's filters: the Checkout page's tabs, and the workup rail's. */
export const CHECKOUT_TABS: { id: CheckoutView; label: string }[] = [
  { id: "waiting", label: "Waiting" },
  { id: "done", label: "Done today" },
];

export interface CheckoutList {
  tab: CheckoutView;
  setTab: (tab: CheckoutView) => void;
  rows: TcCheckoutHandoff[];
  loading: boolean;
  error: string | null;
  notice: string | null;
  enabledOffices: OfficeId[] | null;
  load: () => Promise<void>;
  /** Put the server's read-back of one checkout in place (or drop it if it left this tab). */
  replace: (next: TcCheckoutHandoff) => void;
  /** CO-7: handoffId → open ask-hygiene questions (absent = none). */
  openQuestions: Record<string, number>;
  /** HM-1: handoffId → messages from hygiene { unacknowledged, total } (absent = none). */
  hygieneMessages: TcHygieneMessageCountMap;
  /** HM-1: after "Got it", mark one card's messages seen without a reload. */
  /** After "Got it": the card's counts from the server's read-back (an unseen one keeps the pill prominent). */
  adoptHygieneMessageCounts: (handoffId: string, counts: TcHygieneMessageCounts) => void;
}

export function useCheckoutList(offices: OfficeId[]): CheckoutList {
  const [tab, setTab] = useState<CheckoutView>("waiting");
  const [rows, setRows] = useState<TcCheckoutHandoff[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [enabledOffices, setEnabledOffices] = useState<OfficeId[] | null>(null);
  const [openQuestions, setOpenQuestions] = useState<Record<string, number>>({});
  const [hygieneMessages, setHygieneMessages] = useState<TcHygieneMessageCountMap>({});
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    const res = await fanOutOfficeValues(offices, async (office) => {
      try {
        const res = await listCheckout(office, tab);
        return { handoffs: res.handoffs, openQuestions: res.openQuestions, hygieneMessages: res.hygieneMessages };
      } catch (e) {
        // Off for this office is a fact about the office, not a failed load.
        if (e instanceof TcApiError && e.code === "CHECKOUT_DISABLED") return null;
        throw e;
      }
    });
    if (seq !== loadSeq.current) return;
    const on = res.values.filter((v) => v.value !== null);
    setEnabledOffices(on.map((v) => v.officeId));
    setRows(
      on
        .flatMap((v) => v.value?.handoffs ?? [])
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
    setOpenQuestions(Object.assign({}, ...on.map((v) => v.value?.openQuestions ?? {})));
    setHygieneMessages(Object.assign({}, ...on.map((v) => v.value?.hygieneMessages ?? {})));
    if (res.failed) setError(res.errors[0]?.message ?? "The checkout list could not be loaded.");
    else setNotice(res.partial ? `Some offices could not be loaded: ${res.errors.map((e) => e.officeId).join(", ")}` : null);
    setLoading(false);
  }, [offices, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = useCallback(
    (next: TcCheckoutHandoff) => {
      setRows((prev) => {
        const stillHere = tab === "waiting" ? next.status === "open" || next.status === "claimed" : !(next.status === "open" || next.status === "claimed");
        const without = prev.filter((r) => r.handoffId !== next.handoffId);
        if (!stillHere) return without;
        return prev.some((r) => r.handoffId === next.handoffId)
          ? prev.map((r) => (r.handoffId === next.handoffId ? next : r))
          : [next, ...without];
      });
    },
    [tab],
  );

  /**
   * CO-8: when the app-wide checkout watch publishes a changed marker, the
   * pills follow it — counts straight from the marker, so no request at all.
   * Runs only when the watch's snapshot changes (not on every local update),
   * so an older marker can never undo a fresher "Got it" read-back.
   */
  const markers = useCheckoutMarkers();
  useEffect(() => {
    const ids = Object.keys(markers);
    if (ids.length === 0) return;
    setHygieneMessages((prev) => {
      let next: TcHygieneMessageCountMap | null = null;
      for (const id of ids) {
        const m = markers[id];
        if (!m) continue;
        const was = prev[id];
        if (was && was.unacknowledged === m.unacknowledged && was.total === m.total) continue;
        next = { ...(next ?? prev), [id]: { unacknowledged: m.unacknowledged, total: m.total } };
      }
      return next ?? prev;
    });
  }, [markers]);

  const adoptHygieneMessageCounts = useCallback((handoffId: string, counts: TcHygieneMessageCounts) => {
    setHygieneMessages((prev) => {
      const was = prev[handoffId];
      if (was && was.unacknowledged === counts.unacknowledged && was.total === counts.total) return prev;
      return { ...prev, [handoffId]: counts };
    });
  }, []);

  return {
    tab,
    setTab,
    rows,
    loading,
    error,
    notice,
    enabledOffices,
    load,
    replace,
    openQuestions,
    hygieneMessages,
    adoptHygieneMessageCounts,
  };
}
