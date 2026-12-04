/**
 * HM-1 — a private "Message to checkout" from the hygienist.
 *
 * The hygienist writes it from the visit's "Ready to send" area; the front
 * desk sees it at the TOP of that patient's checkout page ("From hygiene") and
 * as a pill on the patient's card in the Checkout list and the workup rail.
 * "Got it" acknowledges exactly the messages the person was shown: the
 * client sends their ids, and a message that arrived after the page was read
 * stays unseen until it is shown and pressed on.
 *
 * PRIVATE, AND IN-APP ONLY. Unlike the slip's "For the front desk" note (which
 * prints on the Router), a message is never in the visit note, the Router, the
 * TC handoff, a TC case or its timeline, a commlog, an email or a text, and
 * nothing about it reaches Open Dental. A correction is a new message: the
 * server refuses edits and deletes, and the database does too.
 *
 * KEYED BY THE VISIT. A message can be sent before the patient's checkout card
 * exists; the card that appears later — from the hygiene handoff, from today's
 * schedule, or added by hand and then merged with the visit — shows it. The
 * server derives that mapping; no request names a card, an office or a visit.
 *
 *   GET  /api/hyg/visit/:aptNum/checkout-messages      HygCheckoutMessagesResponse
 *   POST /api/hyg/visit/:aptNum/checkout-messages      HygCheckoutMessagePost → 201 HygCheckoutMessagesResponse
 *   GET  /api/tc/checkout                              + hygieneMessages: handoffId → counts
 *   GET  /api/tc/checkout/:id                          + hygieneMessages: HygCheckoutMessage[]
 *   POST /api/tc/checkout/:id/hygiene-messages/acknowledge   TcHygieneMessagesAckRequest → TcHygieneMessagesAckResponse
 */
import { z } from "zod";

import { OfficeKeySchema } from "../officeKey";

/** The database CHECK's bound on a message (1796600000000). */
export const HYG_CHECKOUT_MESSAGE_MAX = 1000;

/** The refusal reasons the POST names, in the words a hygienist reads. */
export const HYG_CHECKOUT_MESSAGE_EMPTY = "Write a message for checkout first";
export const HYG_CHECKOUT_MESSAGE_TOO_LONG = `A message to checkout is at most ${HYG_CHECKOUT_MESSAGE_MAX} characters`;

/** The send's body: the words and nothing else. */
export const HygCheckoutMessagePost = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, HYG_CHECKOUT_MESSAGE_EMPTY)
      .max(HYG_CHECKOUT_MESSAGE_MAX, HYG_CHECKOUT_MESSAGE_TOO_LONG),
  })
  .strict();
export type HygCheckoutMessagePost = z.infer<typeof HygCheckoutMessagePost>;

/** One message, as either side reads it back. */
export const HygCheckoutMessage = z.object({
  messageId: z.string().uuid(),
  body: z.string(),
  createdAt: z.string(),
  /** The SSO identity that sent it. */
  authorEmail: z.string(),
  /** The office's hygiene roster name for that identity, else the email. */
  authorName: z.string(),
  acknowledgedAt: z.string().nullable(),
  acknowledgedBy: z.string().nullable(),
});
export type HygCheckoutMessage = z.infer<typeof HygCheckoutMessage>;

/** The hygiene side: this visit's messages (newest first) and whether its checkout card exists yet. */
export const HygCheckoutMessagesResponse = z.object({
  success: z.literal(true),
  office: OfficeKeySchema,
  aptNum: z.number().int().positive(),
  /** False until the patient's checkout card appears (by any origin). */
  cardExists: z.boolean(),
  messages: z.array(HygCheckoutMessage),
});
export type HygCheckoutMessagesResponse = z.infer<typeof HygCheckoutMessagesResponse>;

/** The Checkout list's per-card counts (cards with no messages are absent). */
export const TcHygieneMessageCounts = z.object({
  unacknowledged: z.number().int().min(0),
  total: z.number().int().min(1),
});
export type TcHygieneMessageCounts = z.infer<typeof TcHygieneMessageCounts>;

export const TcHygieneMessageCountMap = z.record(z.string(), TcHygieneMessageCounts);
export type TcHygieneMessageCountMap = z.infer<typeof TcHygieneMessageCountMap>;

/** GET /api/tc/checkout/:id/hygiene-messages: the card's messages, newest first. */
export const TcHygieneMessagesResponse = z.object({
  success: z.literal(true),
  messages: z.array(HygCheckoutMessage),
});
export type TcHygieneMessagesResponse = z.infer<typeof TcHygieneMessagesResponse>;

/** "Got it": how many it acknowledged now, and the card's messages read back. */
export const TcHygieneMessagesAckResponse = z.object({
  success: z.literal(true),
  acknowledged: z.number().int().min(0),
  messages: z.array(HygCheckoutMessage),
});
export type TcHygieneMessagesAckResponse = z.infer<typeof TcHygieneMessagesAckResponse>;

/** The most message ids one "Got it" may name. */
export const HYG_CHECKOUT_ACK_MAX = 50;

/**
 * The ack's body: the ids of the unseen messages on screen when "Got it" was
 * pressed — 1 to 50 of them, no repeats, nothing else. The server
 * acknowledges only those of them that belong to this card and are unseen.
 */
export const TcHygieneMessagesAckRequest = z
  .object({
    messageIds: z
      .array(z.string().uuid({ message: "Each message id must be a UUID" }))
      .min(1, { message: "Name at least one message" })
      .max(HYG_CHECKOUT_ACK_MAX, { message: `Name at most ${HYG_CHECKOUT_ACK_MAX} messages` })
      .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
        message: "A message id may appear only once",
      }),
  })
  .strict();
export type TcHygieneMessagesAckRequest = z.infer<typeof TcHygieneMessagesAckRequest>;

/** The pill's words: "Message from hygiene", with a count when more than one. */
export function hygieneMessagePillLabel(count: number): string {
  return count > 1 ? `Message from hygiene (${count})` : "Message from hygiene";
}

/**
 * What the pill shows for a card, or null for none: prominent while anything is
 * unacknowledged (counting those), muted after (counting all of them).
 */
export function hygieneMessagePill(
  counts: TcHygieneMessageCounts | undefined,
): { label: string; unacknowledged: boolean } | null {
  if (!counts || counts.total <= 0) return null;
  if (counts.unacknowledged > 0) return { label: hygieneMessagePillLabel(counts.unacknowledged), unacknowledged: true };
  return { label: hygieneMessagePillLabel(counts.total), unacknowledged: false };
}
