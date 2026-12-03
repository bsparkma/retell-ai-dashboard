/**
 * The checkout arrival BANNER (Beau's prominence ruling, with CO-6/CO-7).
 *
 * "<patient> is headed to checkout" used to be a toast that slid away on its
 * own. It is now a persistent, high-contrast banner at the top of every page
 * (DashboardLayout draws it app-wide, the way the toast was), with a subtle
 * pulse on its marker, and it STAYS until the person acknowledges it:
 *
 *   Open          go to that patient's card on the Checkout page (and acknowledge it)
 *   Acknowledge   that arrival's line goes away
 *   Acknowledge all   (two or more) every line goes away
 *
 * NO SOUND. The pulse respects reduced motion (motion-safe). The arrivals come
 * from useCheckoutWatch, which holds them in memory only.
 *
 * CO-8: the same banner also carries "New message from hygiene for <patient>"
 * lines (Open / Acknowledge), from the watch's memory too. Acknowledge only
 * dismisses the line here; marking the message seen stays the patient page's
 * "Got it", which is where the words are shown.
 *
 * CO-8b: an arrival whose card already had an unacknowledged message when it
 * was announced reads "<patient> is headed to checkout, with a message from
 * hygiene" — one line, not an arrival line plus a message line.
 */
import { BellRing, Check, DoorOpen, MessageSquareText } from "lucide-react";
import { useLocation } from "wouter";

import { Button } from "@/components/ui/button";
import type { CheckoutArrival, CheckoutMessageAlert } from "@/features/tc/checkout/useCheckoutWatch";

export function CheckoutArrivalBanner({
  arrivals,
  onAcknowledge,
  messages = [],
  onAcknowledgeMessage,
}: {
  arrivals: readonly CheckoutArrival[];
  /** One arrival by id, or all of them with no id. */
  onAcknowledge: (handoffId?: string) => void;
  /** CO-8: "new message from hygiene" lines. */
  messages?: readonly CheckoutMessageAlert[];
  /** CO-8: one message line by card id, or all of them with no id. */
  onAcknowledgeMessage?: (handoffId?: string) => void;
}) {
  const [, navigate] = useLocation();
  const total = arrivals.length + messages.length;
  if (total === 0) return null;
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex-shrink-0 border-b-2 border-amber-700 bg-amber-300 text-black dark:border-amber-200 dark:bg-amber-300 dark:text-black"
      data-testid="checkout-arrival-banner"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-1.5 px-4 py-2.5">
        {arrivals.map((a) => (
          <div key={a.handoffId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-testid="checkout-arrival">
            <span className="relative flex h-3 w-3 shrink-0" aria-hidden>
              <span className="absolute inline-flex h-full w-full rounded-full bg-red-600 opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-red-700" />
            </span>
            <BellRing className="h-4 w-4 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 text-sm font-semibold">
              <span data-testid="checkout-arrival-name">{a.patientName}</span> is headed to checkout
              {a.withMessage && <span data-testid="checkout-arrival-with-message">, with a message from hygiene</span>}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                className="h-8 gap-1.5 bg-black text-white hover:bg-black/80"
                onClick={() => {
                  onAcknowledge(a.handoffId);
                  navigate(a.href);
                }}
                data-testid="checkout-arrival-open"
              >
                <DoorOpen className="h-3.5 w-3.5" aria-hidden /> Open
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 border-black bg-transparent text-black hover:bg-black/10"
                onClick={() => onAcknowledge(a.handoffId)}
                data-testid="checkout-arrival-ack"
              >
                <Check className="h-3.5 w-3.5" aria-hidden /> Acknowledge
              </Button>
            </div>
          </div>
        ))}
        {messages.map((m) => (
          <div key={`msg-${m.handoffId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-testid="checkout-message-alert">
            <MessageSquareText className="h-4 w-4 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 text-sm font-semibold">
              New message from hygiene for <span data-testid="checkout-message-alert-name">{m.patientName}</span>
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                className="h-8 gap-1.5 bg-black text-white hover:bg-black/80"
                onClick={() => {
                  onAcknowledgeMessage?.(m.handoffId);
                  navigate(m.href);
                }}
                data-testid="checkout-message-alert-open"
              >
                <DoorOpen className="h-3.5 w-3.5" aria-hidden /> Open
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 border-black bg-transparent text-black hover:bg-black/10"
                onClick={() => onAcknowledgeMessage?.(m.handoffId)}
                data-testid="checkout-message-alert-ack"
              >
                <Check className="h-3.5 w-3.5" aria-hidden /> Acknowledge
              </Button>
            </div>
          </div>
        ))}
        {total > 1 && (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs text-black underline hover:bg-black/10"
              onClick={() => {
                onAcknowledge();
                onAcknowledgeMessage?.();
              }}
              data-testid="checkout-arrival-ack-all"
            >
              Acknowledge all {total}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
