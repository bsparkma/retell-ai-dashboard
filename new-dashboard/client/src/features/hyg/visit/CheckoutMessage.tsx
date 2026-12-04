/**
 * HM-1 — "Message to checkout": a private heads-up from the hygienist to the
 * front desk, about something she cannot, or does not want to, put on the
 * Router or in the visit note.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ITS OWN IMMEDIATE ACTION
 * ═════════════════════════════════════════════════════════════════════════════
 * Send posts the words NOW. It is not a staged write, it is not part of the
 * note/Router confirm, it never reads or changes the slip draft, and a staged
 * or sent note never blocks it. The only thing it may do first is start the
 * visit (the same open every other action on this page does), because the
 * message belongs to the visit.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * NEVER THE CHART
 * ═════════════════════════════════════════════════════════════════════════════
 * The words are stored beside the visit and shown to checkout. They are not in
 * the note, the Router, its PDF, the TC handoff, a case, a commlog, an email or
 * a text — the server pins that. They travel in a request BODY, never a URL.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * HONEST STATES
 * ═════════════════════════════════════════════════════════════════════════════
 * The list on screen is the server's read-back, never the words typed. "Seen by
 * checkout" renders only from the stored acknowledgement. A refusal is said
 * here, in the server's words, and the typed words stay in the box.
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, MessageSquareText, Send } from "lucide-react";

import {
  HYG_CHECKOUT_MESSAGE_EMPTY,
  HYG_CHECKOUT_MESSAGE_MAX,
  HYG_CHECKOUT_MESSAGE_TOO_LONG,
  type HygCheckoutMessage,
} from "@shared/tc/checkoutMessages";
import type { OfficeId } from "@shared/hyg/contract";
import { fetchCheckoutMessages, HygApiError, sendCheckoutMessage } from "@/features/hyg/api";
import { cn } from "@/lib/utils";

export const CHECKOUT_MESSAGE_HELP =
  "Checkout sees this at the top of the patient's card. It is not saved to the chart or the Router. Use it for heads-ups, not clinical findings.";
export const CHECKOUT_MESSAGE_NO_CARD = "Checkout will see this when the patient's card appears.";

/** "3:41 PM" in the office's own reading of the instant. */
function clock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });
}

/** While anything is unseen, re-read this often so "Seen by checkout" appears without a reload. */
const SEEN_POLL_MS = 60_000;

export interface CheckoutMessageProps {
  office: OfficeId;
  aptNum: number;
  /** Whether a visit has been started for this appointment. */
  visitStarted: boolean;
  /** Start the visit (the page's usual open). Never touches the slip draft. */
  ensureVisit: () => Promise<void>;
}

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; cardExists: boolean; messages: HygCheckoutMessage[] };

export function CheckoutMessage({ office, aptNum, visitStarted, ensureVisit }: CheckoutMessageProps) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const read = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetchCheckoutMessages(office, aptNum, signal);
        setLoad({ status: "ready", cardExists: res.cardExists, messages: res.messages });
      } catch (err) {
        if (signal?.aborted) return;
        setLoad((prev) =>
          // A failed RE-read keeps what was shown; only a first read shows the error.
          prev.status === "ready"
            ? prev
            : { status: "error", message: err instanceof HygApiError ? err.message : "Messages to checkout could not be read." },
        );
      }
    },
    [office, aptNum],
  );

  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal);
    return () => controller.abort();
  }, [read]);

  const unseen = load.status === "ready" && load.messages.some((m) => m.acknowledgedAt === null);
  useEffect(() => {
    if (!unseen) return;
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void read();
    }, SEEN_POLL_MS);
    return () => clearInterval(timer);
  }, [unseen, read]);

  const trimmed = text.trim();
  const tooLong = trimmed.length > HYG_CHECKOUT_MESSAGE_MAX;

  const onSend = async () => {
    if (sending) return;
    if (trimmed.length === 0) {
      setError(HYG_CHECKOUT_MESSAGE_EMPTY);
      return;
    }
    if (tooLong) {
      setError(HYG_CHECKOUT_MESSAGE_TOO_LONG);
      return;
    }
    setSending(true);
    setError(null);
    try {
      if (!visitStarted) await ensureVisit();
      const res = await sendCheckoutMessage(office, aptNum, trimmed);
      setLoad({ status: "ready", cardExists: res.cardExists, messages: res.messages });
      setText("");
    } catch (err) {
      setError(err instanceof HygApiError ? err.message : "The message was not sent. It is still in the box; try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-3" data-testid="hyg-checkout-message">
      <div className="flex items-center gap-1.5">
        <MessageSquareText size={14} className="shrink-0 text-muted-foreground" />
        <span className="text-sm font-semibold text-foreground">Message to checkout</span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground" data-testid="hyg-checkout-message-help">
        {CHECKOUT_MESSAGE_HELP}
      </p>

      <label className="mt-2 block">
        <span className="sr-only">Message to checkout</span>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          rows={3}
          placeholder="A heads-up for the front desk"
          className={cn(
            "w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm text-foreground",
            tooLong ? "border-destructive" : "border-border",
          )}
          data-testid="hyg-checkout-message-input"
          aria-invalid={tooLong || undefined}
        />
      </label>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span
          className={cn("text-[11px]", tooLong ? "text-destructive" : "text-muted-foreground")}
          data-testid="hyg-checkout-message-count"
        >
          {trimmed.length}/{HYG_CHECKOUT_MESSAGE_MAX}
        </span>
        <button
          type="button"
          onClick={() => void onSend()}
          disabled={sending || trimmed.length === 0 || tooLong}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-primary bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          data-testid="hyg-checkout-message-send"
        >
          {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          Send
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-xs text-destructive" data-testid="hyg-checkout-message-error">
          {error}
        </p>
      ) : null}

      {load.status === "error" ? (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400" data-testid="hyg-checkout-message-load-error">
          {load.message}
        </p>
      ) : null}

      {load.status === "ready" && !load.cardExists ? (
        <p className="mt-2 text-xs text-muted-foreground" data-testid="hyg-checkout-message-no-card">
          {CHECKOUT_MESSAGE_NO_CARD}
        </p>
      ) : null}

      {load.status === "ready" && load.messages.length > 0 ? (
        <ul className="mt-2 space-y-2 border-t border-border/60 pt-2" data-testid="hyg-checkout-message-list">
          {load.messages.map((m) => (
            <li key={m.messageId} className="text-xs" data-testid="hyg-checkout-message-sent">
              <p className="whitespace-pre-wrap break-words text-foreground">{m.body}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-muted-foreground">
                <span data-testid="hyg-checkout-message-sent-at">Sent {clock(m.createdAt)}</span>
                {m.acknowledgedAt ? (
                  <span
                    className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
                    data-testid="hyg-checkout-message-seen"
                  >
                    <CheckCircle2 size={12} />
                    Seen by checkout
                  </span>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
