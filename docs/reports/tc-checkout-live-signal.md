# CO-9: instant checkout alerts (live signal)

Branch `feature/tc-checkout-live-signal`, off `origin/develop` at `b415eb1`. RED lane.

**What it does.** When something changes on Checkout, the server tells every open CareIN
window that is allowed to see that office. Each window then runs the checkout watch's
existing summary check straight away, without waiting up to 60 s for the next poll. The
signal itself carries no patient data. The 60 s poll is unchanged and is still the
fallback.

**Not tested through the real staging proxy.** Everything below was proven with unit and
route tests against in-process servers. Caddy and Azure Container Apps ingress were never
in the path. The staging walk at the end has not been done.

---

## Step 0 (read-only)

### (a) Signal points

These are every place a checkout card is created or reopened, and every place a hygiene
message is inserted or acknowledged.

| # | What | Write (inside the tx) | Signal (after COMMIT) |
| --- | --- | --- | --- |
| 1 | Hygiene "headed to checkout": the visit Send loops back to `POST /api/tc/hygiene-intakes` `kind: 'checkout'` (`services/hyg/tcHandoffClient.js` → `routes/tc/hygiene.js submitCheckout`) | `insertHandoff` `routes/tc/hygiene.js:180` | `routes/tc/hygiene.js:257` when `action` is `created` |
| 2 | A hygiene handoff that lands on a hand-added card (merge). If that card was already answered, the merge also reopens it. | `mergeHygieneOntoManual` `:158`, `reopenAnswered` `:169` (this is the only caller of `reopenAnswered`) | `routes/tc/hygiene.js:257` when `action` is `merged` |
| 3 | "Add patient" `POST /api/tc/checkout/manual` | `insertHandoff` `routes/tc/checkout.js:574` | `routes/tc/checkout.js:607` when `created` |
| 4 | Cards made from today's schedule (`sweepOffice`) | `insertHandoff` `services/tc/autoCheckout.js:327` | `services/tc/autoCheckout.js:389`, once per committed card (`made`) |
| 5 | A message from hygiene `POST /api/hyg/visit/:aptNum/checkout-messages` | `insertMessage` `routes/hyg/visit.js:3493` | `routes/hyg/visit.js:3514` |
| 6 | "Got it" `POST /api/tc/checkout/:id/hygiene-messages/acknowledge` | `acknowledgeForVisits` `routes/tc/checkoutHygieneMessages.js:87` | `routes/tc/checkoutHygieneMessages.js:104` when `acknowledged > 0` |

These do **not** signal: a snapshot update for an existing card (`updatePayload`, the visit
Send's final notes), a replay, claim, dismiss, outcome, and the day expiry. None of them is
a new arrival or message, and none was in the brief's list. They still reach other windows
through the 60 s poll, exactly as they do today.

### (b) Transport: one SSE stream, confirmed

The PM's preference holds. The stream is `GET /api/tc/checkout/events?office=…`, a
server-sent-events response mounted inside `/api/tc`. That gives it the existing chain with
no changes and no new auth code: `requireDashboardAuth` → `tenantContext` →
`requireModule('tc')` (in `server.js`) → `requirePermission('tc.full')` (in
`routes/tc/index.js`, the same guard `/checkout` has) → the registry office gate. Socket.IO
is not touched at all. The default namespace and `socketAuth` are unchanged.

The client reads the stream with `fetch`, not `EventSource`. `EventSource` cannot send the
`Authorization: Bearer` header that `tcRequest` sends, and it cannot see a 401. With
`fetch`, the stream sends exactly the poll's credentials: the SSO cookie plus the bearer
token when one is configured.

### (c) More than one office, one connection per tab

`?office=` takes one key or a comma-joined list (`roland,valley`). The new
`makeRequireOffices` in `platform/officeGate.js` checks every key with the same
`isSessionOffice`. It refuses the whole request with the byte-identical `INVALID_OFFICE`
body if any key is bad, if an entry is empty, if the value is an array, or if there are
more keys than the tenant has offices. The connection subscribes once for each
(tenant, office) pair. The client opens one stream for the whole sorted scope.

### (d) Proxy and middleware: unbuffered today

- **Caddyfile.** `handle /api/*` is a plain `reverse_proxy`. Caddy flushes
  `text/event-stream` responses immediately. The only `encode zstd gzip` is in the static
  SPA handle, not on `/api`.
- **Express** (`backend/server.js`). The order is helmet → cors → morgan → JSONL access log
  → `express.json` / `urlencoded` → `cookieParser` → `apiRateLimiter` → auth → tenant.
  - Compression: none on the backend (there is no `compression` dependency).
  - Body parsers: they don't touch a GET.
  - morgan and the access log: both write on `finish`, so they log a stream when it ends.
  - Rate limiter: counts one request per connection. That is about 6 an hour per tab from
    the 10-minute reconnect.
  - Timeouts: none are set on the server.
  - Audit middleware: there isn't one. Audit is per route.
- **Response headers.** The route sets `Content-Type: text/event-stream`,
  `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`, and calls
  `flushHeaders()`.
- **Heartbeat.** An SSE comment `: hb` every **25 s**, well inside the roughly 240 s idle
  close of Azure Container Apps ingress.

### (e) Nothing outside `backend/` and `new-dashboard/`

No Caddyfile, container, workflow or Azure change was needed or made, so there was no stop.

### (f) Audit

`GET /summary` writes no READ audit row for its own answer. It only audits the day-expiry
rows its sweep writes, as the SYSTEM. That is true even though its body carries a card's
`patientName`, which is worth knowing. The stream carries no PHI at all: just the event
name and an office key the connection asked for. So there is no disclosure to audit, and
the stream writes no audit row. That is the same call `/summary` makes. The PHI audit rule
("a failed audit write on a PHI path propagates") does not apply because this is not a PHI
path.

---

## What was built

**Server**

- `backend/services/tc/checkoutSignal.js`: `subscribe(tenant, office, send)` and
  `signal(tenant, office)`. The key is `tenant\0office`. Subscribers are called with no
  arguments.
  - Coalescing: at most one delivery per pair per second. The first signal goes out at
    once, and any later ones in that second collapse into one trailing delivery.
  - Failure handling: `signal()` is synchronous and never throws. A throwing subscriber is
    skipped and the rest still run.
  - The single-replica premise is in the header comment.
- `backend/routes/tc/checkoutEvents.js`: the stream.
  - Bytes on the wire, and nothing else: `: open`, `: hb` every 25 s, and
    `event: checkout\ndata: <office>` with an office this connection asked for.
  - The server closes each stream after **10 minutes**. The browser reconnects, so every
    gate runs again.
  - Cap of **5 live streams per signed-in user per tenant**. A sixth gets
    `429 CHECKOUT_STREAM_LIMIT` and opens nothing.
  - Cleanup runs on `req`/`res` `close` and on `error`, and is idempotent.
- `backend/platform/officeGate.js`: `makeRequireOffices`. The refusal body is now one
  `refuseOffice` function that both gates share, and its bytes are unchanged (the wiring
  test pins them).
- `backend/routes/tc/index.js`: `/checkout/events` is mounted with `tcFull` above
  `/checkout`.

**Client**

- `new-dashboard/client/src/features/tc/checkout/checkoutLiveSignal.ts`:
  `connectCheckoutLiveSignal` and the `useCheckoutLiveSignal` hook. The watch calls it once.
  - When it is open: while the watch is enabled for at least one office. In a hidden window
    it stays open only under the poll's own hidden rule (`pollHidden`: desktop alerts on and
    a non-silent preference).
  - On a signal it runs the existing `tick()` at once, then at most once every 2 s. A burst
    inside the gap becomes one trailing check.
  - A reconnect starts with one catch-up check. The parser also accepts CRLF line endings.
  - Failures back off 2 s → 4 s → … → 60 s. A stream that ends within 5 s counts as a
    failure. A healthy stream that the server ends at 10 minutes reconnects after 1 s.
  - It closes on unmount, on a scope change, and when the hidden rule says so.
  - **A 401 does nothing:** no redirect, no pop-up, no 401 handler call. It only backs off.
    The poll meets the same 401 and keeps its single signed-out path.
  - It stores nothing.
- `useCheckoutWatch.ts`: one `useCheckoutLiveSignal(...)` line plus a header paragraph.
  Nothing else changed. The first-answer rule, the arrival and message rules, the CO-8b
  wording, the levels, the chime and the signed-out pop-up are all as before.

**Caps and intervals**

| | Value |
| --- | --- |
| Heartbeat | 25 s |
| Server close | 10 min |
| Per-user cap | 5 streams per tenant |
| Server coalesce | 1 per (tenant, office) per s |
| Client check gap | 2 s |
| Client retry | 2 s doubling to 60 s |
| Reconnect after healthy close | 1 s |
| Healthy threshold | 5 s |

**Single replica.** The fan-out is in memory. That is correct only while the backend runs
with `maxReplicas = 1`. If it is ever scaled out, a signal raised in one replica never
reaches a stream held by another, and those alerts silently fall back to the 60 s poll. The
fan-out would then need a shared broker. There is no Redis, broker, secret, env var,
migration, permission, role, notification level or shared event name, and no Open Dental
call.

## Tests added

| File | Count | What it proves |
| --- | --- | --- |
| `backend/services/tc/checkoutSignal.test.js` | 7 | Isolation by exact pair (tenant B and office Y never hear); a key can't be forged; subscribers get no argument; burst coalescing and per-pair independence; a throwing subscriber; bad input; unsubscribe cleanup. |
| `backend/routes/tc/tcCheckoutLiveSignal.test.js` | 12 | Gates (see below); raw wire bytes; isolation over HTTP; heartbeat; lifetime close with no subscriber left; disconnect cleanup with other streams unaffected; per-user cap. |
| `backend/routes/tc/tcCheckoutLiveSignalPoints.test.js` | 10 | Every signal point fires with the last tx statement equal to `COMMIT`; a forced failure inside each transaction (`ROLLBACK`) sends none; end to end, a hygiene send reaches the roland stream only, and the bytes hold no PatNum, name or id; a throwing subscriber doesn't fail the request. |
| `new-dashboard/tests/tc-checkout-live-signal.test.tsx` | 11 | Client behaviour (see below). |

**Gate cases.** Each refusal is compared with `/summary`'s on status and bytes, and no
stream may open:

- no session
- a user with no tenant
- a user of another tenant asking for carein's offices
- a tenant without `tc`
- the `hygiene` role
- 11 bad office strings, including lists

**Client cases.** The test file covers:

- One signal → one immediate check, announced by the poll's rules.
- A burst → one now and at most one more at 2 s.
- One stream for two offices, with the same credentials as the poll.
- With the stream failing, the 60 s poll still announces, and the retry count is bounded.
- The server's 10-minute close reconnects; an instant close backs off.
- Hidden window: closes when desktop alerts are off; stays open when they are on; closes
  when the preference is silent.
- A 401 on the stream raises no pop-up and makes no 401 handler call; the poll's one
  signed-out pop-up is the only one.
- It closes on unmount and on a scope change.
- No storage is written.
- It stays closed while checkout is off.

**Existing wiring tests.** `backend/test/officeGateWiring.test.js`,
`moduleGateWiring.test.js` and `recordingsAuthGate.test.js` pass unchanged. The office-gate
walk reaches `GET /api/tc/checkout/events` and gets the legacy refusal bytes. No list
needed an entry: the route's office reader is `platform/officeGate.js`, which is already
inventoried, and `server.js` gained no mount. No existing test was edited.

## Suite counts (local, Node 22, pnpm 10)

| Gate | Result |
| --- | --- |
| `node --check server.js` | ok |
| `node --test` (backend) | 5548 tests: 5545 pass, 0 fail, 3 skipped |
| `pnpm run check` | clean |
| `pnpm run test` (dashboard) | 255 files / 3702 tests passed, 49 files / 283 tests skipped (the skips were already there before this change) |

**Review.** One fresh-context reviewer round found no blockers. I acted on four of its points: a stream is counted against the per-user cap only once its response is committed; the client reads CRLF-rewritten events; every reconnect starts with one catch-up check, so changes made while the stream was down don't wait for the poll; and a comment now says why a snapshot update (`updated`) deliberately does not signal. I left two as nits: the server doesn't watch `res.write` backpressure (only tiny heartbeats can queue, and the 10-minute close bounds it), and the office-gate wiring test walks only single bad offices (the list cases are pinned in `tcCheckoutLiveSignal.test.js` through the real gate).

## What I couldn't do

- **No run through Caddy or Azure ingress.** Buffering, the idle close and the heartbeat's
  effect are argued from config, not observed.
- **No browser run.** In particular, a minimised Chrome or Edge window keeping a `fetch`
  stream alive is not proven here.
- **The staging walk has not been done** (below).

## Staging walk (to do): Stedi Test 2 (PatNum 12827, roland)

Do this after merge, on staging. Use two machines or two browser profiles: a front-desk one
on Checkout, and a hygiene one.

1. **Front desk.** Sign in. In settings, turn desktop alerts on with the preference at
   Banner. Open Checkout for roland once, then **minimise** the window. In DevTools,
   Network, the `events?office=…` request should stay pending, showing type
   `text/event-stream`.
2. **Hygiene.** Open the visit for 12827 and press **Send to checkout**. Note the time on a
   stopwatch.
3. **Front desk.** Note when the pop-up "A patient is headed to checkout" appears.
   - **Expected: within about 2 s.** Before this change it was 20–60 s.
4. **Hygiene.** Send a message from hygiene on the same visit. Time the "New message from
   hygiene" pop-up the same way.
5. **Fallback.** Block `events` in DevTools (request blocking), and repeat step 2 on another
   test visit. The pop-up should still arrive, within 60 s.
6. **Reconnect.** Leave the window minimised for more than 10 minutes. The stream should
   reconnect by itself (a new `events` request), and another send should still pop up
   within about 2 s.
7. **Record.** Write down each time. Confirm that no pop-up names the patient.
