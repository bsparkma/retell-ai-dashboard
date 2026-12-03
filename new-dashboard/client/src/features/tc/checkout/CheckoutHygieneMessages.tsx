/**
 * HM-1 — the hygienist's private messages to checkout, on the checkout side.
 *
 *   HygieneMessagePill  "Message from hygiene" (with a count when more than
 *                       one) on the list card and in the workup rail.
 *                       Prominent while anything is unseen, muted after.
 *   FromHygieneBlock    the highlighted block at the TOP of the patient's
 *                       Checkout page, newest first, with "Got it". Seen
 *                       messages stay, calmer.
 *
 * The words come from the card's own read (GET /api/tc/checkout/:id/hygiene-
 * messages); the list carries only counts. "Got it" sends exactly the ids of
 * the unseen messages ON SCREEN, so only what the person was shown is marked
 * seen. The block then shows the server's read-back — never a local guess —
 * and any message in it that was not on screen at the press is marked New,
 * highlighted, with "Got it" offered again for it.
 * Nothing here pops up, chimes or banners: the existing list refresh and the
 * page's own load pick new messages up.
 */
import { useState } from "react";
import { CheckCheck, Loader2, MessageSquareText } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { tcErrorMessage } from "@/features/tc/api";
import { checkoutClock } from "@/features/tc/checkout/CheckoutSidebar";
import { acknowledgeHygieneMessages } from "@/features/tc/checkout/checkoutApi";
import {
  HYG_CHECKOUT_ACK_MAX,
  hygieneMessagePill,
  type HygCheckoutMessage,
  type TcHygieneMessageCounts,
} from "@shared/tc/checkoutMessages";
import type { OfficeId } from "@shared/tc/contract";
import { cn } from "@/lib/utils";

export function HygieneMessagePill({ counts }: { counts: TcHygieneMessageCounts | undefined }) {
  const pill = hygieneMessagePill(counts);
  if (!pill) return null;
  return (
    <Badge
      className={cn(
        "gap-1",
        pill.unacknowledged
          ? "border-sky-800 bg-sky-600 text-white hover:bg-sky-600 dark:border-sky-300 dark:bg-sky-400 dark:text-black dark:hover:bg-sky-400"
          : "border-border bg-muted text-muted-foreground hover:bg-muted",
      )}
      data-testid="checkout-hygiene-message-pill"
      data-unacknowledged={pill.unacknowledged ? "true" : "false"}
    >
      <MessageSquareText className="w-3 h-3" aria-hidden />
      {pill.label}
    </Badge>
  );
}

export function FromHygieneBlock({
  office,
  handoffId,
  messages,
  onAcknowledged,
}: {
  office: OfficeId;
  handoffId: string;
  /** Newest first, as the server sent them. Empty renders nothing. */
  messages: HygCheckoutMessage[];
  /** The server's read-back after "Got it". */
  onAcknowledged: (messages: HygCheckoutMessage[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Every message id on screen at the last press; null before any press. */
  const [onScreenAtPress, setOnScreenAtPress] = useState<ReadonlySet<string> | null>(null);
  if (messages.length === 0) return null;
  const unseen = messages.some((m) => m.acknowledgedAt === null);
  const isNew = (m: HygCheckoutMessage) =>
    m.acknowledgedAt === null && onScreenAtPress !== null && !onScreenAtPress.has(m.messageId);

  const gotIt = async () => {
    // Exactly what is rendered right now: the unseen ones the person can read,
    // newest first, at most the contract's cap per press. Any beyond it stay
    // unseen and on screen, with "Got it" offered again for them.
    const shown = messages
      .filter((m) => m.acknowledgedAt === null)
      .slice(0, HYG_CHECKOUT_ACK_MAX)
      .map((m) => m.messageId);
    if (shown.length === 0) return;
    const onScreen = new Set(messages.map((m) => m.messageId));
    setBusy(true);
    setError(null);
    try {
      const res = await acknowledgeHygieneMessages(office, handoffId, shown);
      setOnScreenAtPress(onScreen);
      onAcknowledged(res.messages);
    } catch (e) {
      setError(tcErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="From hygiene"
      className={cn(
        "rounded-xl border p-4",
        unseen
          ? "border-sky-500 bg-sky-50 ring-1 ring-sky-500/40 dark:border-sky-400 dark:bg-sky-950/40"
          : "border-border bg-card",
      )}
      data-testid="checkout-from-hygiene"
      data-unacknowledged={unseen ? "true" : "false"}
    >
      <div className="flex items-center gap-2">
        <MessageSquareText
          className={cn("w-4 h-4 shrink-0", unseen ? "text-sky-700 dark:text-sky-300" : "text-muted-foreground")}
          aria-hidden
        />
        <h2 className={cn("text-sm font-semibold", unseen ? "text-foreground" : "text-muted-foreground")}>From hygiene</h2>
        {unseen && (
          <Button
            size="sm"
            className="ml-auto h-8 gap-1"
            disabled={busy}
            onClick={() => void gotIt()}
            data-testid="checkout-from-hygiene-ack"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCheck className="w-3.5 h-3.5" aria-hidden />}
            Got it
          </Button>
        )}
      </div>
      <ul className="mt-2 space-y-2">
        {messages.map((m) => (
          <li
            key={m.messageId}
            className={cn("text-sm", m.acknowledgedAt ? "text-muted-foreground" : "text-foreground")}
            data-testid="checkout-from-hygiene-message"
            data-seen={m.acknowledgedAt ? "true" : "false"}
            data-new={isNew(m) ? "true" : "false"}
          >
            {isNew(m) && (
              <Badge
                className="mb-1 border-sky-800 bg-sky-600 text-white hover:bg-sky-600 dark:border-sky-300 dark:bg-sky-400 dark:text-black dark:hover:bg-sky-400"
                data-testid="checkout-from-hygiene-new"
              >
                New
              </Badge>
            )}
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {m.authorName} · {checkoutClock(m.createdAt)}
              {m.acknowledgedAt ? ` · Seen ${checkoutClock(m.acknowledgedAt)}` : ""}
            </p>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300" data-testid="checkout-from-hygiene-error">
          {error}
        </p>
      )}
    </section>
  );
}
