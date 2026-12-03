/**
 * CO-8 — the checkout watch's latest hygiene-message markers, shared in this
 * tab's memory so the Checkout list's pills and an open patient page's "From
 * hygiene" block can refresh themselves when THEIR card's marker changes —
 * closing HM-1's gap (a message that arrived after the page was read stayed
 * invisible until a reload) without a new timer or new audit noise.
 *
 * The watch (useCheckoutWatch, app-wide) already asks /summary every 60 s; it
 * publishes the per-card markers here only when one changed. Consumers:
 *   - the list adopts the counts straight from the marker (no request at all);
 *   - the open page re-reads the words only when its card's marker changed and
 *     no longer matches what is on screen (one audited read per change).
 *
 * Memory only, never storage. A marker is counts and a time — the patient name
 * the summary sends alongside is kept out of this store.
 */
import { useSyncExternalStore } from "react";

import type { OfficeId } from "@shared/tc/contract";

export interface CheckoutMarker {
  office: OfficeId;
  unacknowledged: number;
  total: number;
  newestAt: string;
}

export type CheckoutMarkers = Readonly<Record<string, CheckoutMarker>>;

const EMPTY: CheckoutMarkers = Object.freeze({});
let current: CheckoutMarkers = EMPTY;
const listeners = new Set<() => void>();

function same(a: CheckoutMarker | undefined, b: CheckoutMarker | undefined): boolean {
  if (!a || !b) return a === b;
  return a.office === b.office && a.unacknowledged === b.unacknowledged && a.total === b.total && a.newestAt === b.newestAt;
}

/** Replace the snapshot; listeners hear about it only when something actually changed. */
export function publishCheckoutMarkers(next: Record<string, CheckoutMarker>): void {
  const ids = new Set([...Object.keys(current), ...Object.keys(next)]);
  let changed = false;
  for (const id of Array.from(ids)) {
    if (!same(current[id], next[id])) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  current = Object.freeze({ ...next });
  listeners.forEach((l) => l());
}

export function getCheckoutMarkers(): CheckoutMarkers {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Every card's marker, as last published (identity changes only on a real change). */
export function useCheckoutMarkers(): CheckoutMarkers {
  return useSyncExternalStore(subscribe, getCheckoutMarkers, getCheckoutMarkers);
}

/** A stable string for one card's marker ("" when it has none), for effect dependencies. */
export function markerKey(m: CheckoutMarker | undefined): string {
  return m ? `${m.office}|${m.unacknowledged}|${m.total}|${m.newestAt}` : "";
}

/** Test seam. */
export function resetCheckoutMarkersForTests(): void {
  current = EMPTY;
  listeners.forEach((l) => l());
}
