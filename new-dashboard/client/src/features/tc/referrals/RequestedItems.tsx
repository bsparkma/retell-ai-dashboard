/**
 * RF-2: what a specialist asks for with a referral, from a FIXED list of ten
 * (TC_REFERRAL_REQUESTED_ITEMS).
 *
 *  - RequestedItemsChecklist: a group of checkboxes. In Administration →
 *    Referrals it shows all ten ("What they ask for"); in the referral dialog
 *    only the ones the picked specialist asks for ("What <practice> asks
 *    for"), ticked = confirmed. Both carry the same muted line under them.
 *  - RequestedItemsLine: the read-only "Asked for / confirmed" row on the
 *    sign-off view and the referral detail.
 *
 * A reminder for whoever drafts the referral. Nothing here is sent: not in an
 * email, a letter or the secure referral page.
 */
import { Check } from "lucide-react";

import {
  REFERRAL_REQUESTED_ITEMS_AUTO_LINE,
  TC_REFERRAL_REQUESTED_ITEM_LABELS,
  orderRequestedItems,
  type TcReferralRequestedItem,
} from "@shared/tc/referrals";

export function RequestedItemsChecklist({
  idPrefix,
  legend,
  items,
  checked,
  onChange,
  disabled = false,
  testId,
}: {
  idPrefix: string;
  legend: string;
  /** Which checkboxes to show, in the fixed order. */
  items: readonly TcReferralRequestedItem[];
  checked: readonly TcReferralRequestedItem[];
  onChange: (next: TcReferralRequestedItem[]) => void;
  disabled?: boolean;
  testId: string;
}) {
  const ticked = new Set(checked);
  function toggle(key: TcReferralRequestedItem, on: boolean) {
    const next = new Set(ticked);
    if (on) next.add(key);
    else next.delete(key);
    onChange(orderRequestedItems(Array.from(next)));
  }
  return (
    <fieldset className="space-y-2" data-testid={testId}>
      <legend className="text-sm font-medium leading-none text-foreground">{legend}</legend>
      <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 pt-1 sm:grid-cols-2">
        {orderRequestedItems(items).map((key) => {
          const id = `${idPrefix}-${key}`;
          return (
            <label key={key} htmlFor={id} className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
              <input
                id={id}
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={ticked.has(key)}
                disabled={disabled}
                onChange={(e) => toggle(key, e.target.checked)}
                data-testid={`${testId}-${key}`}
              />
              {TC_REFERRAL_REQUESTED_ITEM_LABELS[key]}
            </label>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground" data-testid={`${testId}-auto`}>
        {REFERRAL_REQUESTED_ITEMS_AUTO_LINE}
      </p>
    </fieldset>
  );
}

/**
 * The read-only line, as a <dt>/<dd> pair for a detail <dl>. Renders nothing
 * when the specialist asks for nothing. Confirmed items carry a check; the
 * rest say "not confirmed" in words, never by colour alone.
 */
export function RequestedItemsLine({
  requested,
  confirmed,
}: {
  requested: readonly TcReferralRequestedItem[];
  confirmed: readonly TcReferralRequestedItem[];
}) {
  const asked = orderRequestedItems(requested);
  if (asked.length === 0) return null;
  const ticked = new Set(confirmed);
  return (
    <>
      <dt className="text-muted-foreground">Asked for / confirmed</dt>
      <dd data-testid="referral-requested-items">
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {asked.map((k) =>
            ticked.has(k) ? (
              <li key={k} className="flex items-center gap-1 text-foreground" data-testid={`referral-requested-item-${k}`} data-confirmed="true">
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-label="confirmed" />
                {TC_REFERRAL_REQUESTED_ITEM_LABELS[k]}
              </li>
            ) : (
              <li key={k} className="text-muted-foreground" data-testid={`referral-requested-item-${k}`} data-confirmed="false">
                {TC_REFERRAL_REQUESTED_ITEM_LABELS[k]} — not confirmed
              </li>
            ),
          )}
        </ul>
      </dd>
    </>
  );
}
