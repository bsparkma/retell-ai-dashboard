'use strict';

/**
 * HM-1 — the private "Message to checkout", checkout side.
 *
 *   GET  /api/tc/checkout/:id/hygiene-messages   the card's messages, newest
 *        first (the "From hygiene" block's own read, so the workup page's card
 *        read stays what it was). The detail (GET /:id) carries the same list.
 *   POST /api/tc/checkout/:id/hygiene-messages/acknowledge   "Got it": every
 *        unacknowledged message on the card is marked seen (who, when). Idempotent.
 *
 * The list's per-card counts and the detail's "From hygiene" block are served
 * by routes/tc/checkout.js (GET / and GET /:id) through the same store.
 *
 * RULES. tc.full (the /checkout mount), the office from `?office=`, behind the
 * checkout switch and the day sweep. The card is read under the request's
 * office first; its messages are found through the server-side visit<->card
 * mapping (services/hyg/checkoutMessageStore.js), office-scoped on both sides —
 * another office's card is a 404 that changes nothing, and a card with no
 * hygiene visit has no messages. The update and its audit (ids, office, actor,
 * time — never the words) commit together. The answer is the card's messages
 * READ BACK. In-app only: no Open Dental, no email, no SMS.
 */

const { contract, actorEmail, parseBody, h, auditTc } = require('./helpers');
const tenantDb = require('../../platform/tenantDb');
const { withTenantTx } = require('./tx');
const checkoutStore = require('./checkoutStore');
const messageStore = require('../../services/hyg/checkoutMessageStore');

const { z, TcHygieneMessagesAckRequest } = contract;

const HandoffId = z.string().uuid();

/**
 * @param {import('express').Router} router
 * @param {{ enter: Function, clock: () => Date }} deps
 */
function mount(router, deps) {
  router.get(
    '/:id/hygiene-messages',
    h(async (req, res) => {
      const id = HandoffId.safeParse(req.params.id);
      if (!id.success) return res.status(400).json({ success: false, error: 'Invalid handoff id', code: 'INVALID_ID' });
      const today = await deps.enter(req, res);
      if (today === null) return undefined;
      const office = req.tcOffice;
      const found = await tenantDb.withTenantDb(req, async (pool) => {
        const card = await checkoutStore.findById(pool, office, id.data);
        return card ? messageStore.messagesForCard(pool, office, card) : null;
      });
      if (!found) return res.status(404).json({ success: false, error: 'Checkout handoff not found', code: 'NOT_FOUND' });
      // Disclosure of the words is audited (ids only) before they are sent.
      if (found.messages.length > 0) {
        await auditTc(req, 'READ', 'hyg_checkout_message', null, { office, sourceRef: `checkout:${id.data}` });
      }
      return res.json({ success: true, messages: found.messages });
    })
  );

  router.post(
    '/:id/hygiene-messages/acknowledge',
    h(async (req, res) => {
      const id = HandoffId.safeParse(req.params.id);
      if (!id.success) return res.status(400).json({ success: false, error: 'Invalid handoff id', code: 'INVALID_ID' });
      const body = parseBody(res, TcHygieneMessagesAckRequest, req.body ?? {});
      if (!body) return undefined;
      const today = await deps.enter(req, res);
      if (today === null) return undefined;
      const office = req.tcOffice;
      const card = await tenantDb.withTenantDb(req, (pool) => checkoutStore.findById(pool, office, id.data));
      if (!card) return res.status(404).json({ success: false, error: 'Checkout handoff not found', code: 'NOT_FOUND' });

      const at = deps.clock().toISOString();
      const actor = actorEmail(req);
      const { acknowledged, pressedOn } = await withTenantTx(req, async (client) => {
        const visitIds = (await messageStore.visitIdsForCards(client, card.office_id, [card])).get(String(card.handoff_id)) || [];
        // The messages this press is about: every one on the card right now.
        // The read-back checks THESE ids, not a time — a message the hygienist
        // commits a moment later is a new message and rightly waits.
        const before = (await messageStore.listForVisits(client, card.office_id, visitIds)).map((r) => String(r.message_id));
        const n = await messageStore.acknowledgeForVisits(client, { office: card.office_id, visitIds, actor, at });
        if (n > 0) {
          // Inside the transaction: no trail, no acknowledgement.
          await auditTc(req, 'UPDATE', 'hyg_checkout_message', String(card.handoff_id), {
            office,
            sourceRef: `checkout_hygiene_messages_acknowledged:${n}`,
          });
        }
        return { acknowledged: n, pressedOn: new Set(before) };
      });

      const { messages } = await tenantDb.withTenantDb(req, (pool) => messageStore.messagesForCard(pool, office, card));
      // Holds when every message the press was about reads back as seen. By id,
      // not by time: two clocks (and a commit landing mid-press) cannot make it lie.
      const stillOpen = messages.some((m) => m.acknowledgedAt === null && pressedOn.has(m.messageId));
      if (stillOpen) {
        return res.status(500).json({
          success: false,
          error: 'The messages could not be read back as seen. Reload before trusting it.',
          code: 'MESSAGE_NOT_PERSISTED',
        });
      }
      return res.json({ success: true, acknowledged, messages });
    })
  );
}

module.exports = { mount };
