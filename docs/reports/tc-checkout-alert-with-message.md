# CO-8b — the arrival alert says when hygiene left a message

Branch `feature/tc-checkout-alert-with-message` off `origin/develop` (`ec8c75c`, which contains `a12e2f9`).
Dashboard only. No backend change, no migration, no route, no new event or level, no new localStorage key, no `.github/` change.

**Real pop-ups were NOT tested.** Every pop-up claim below is from a mocked `Notification` in vitest. The staging walk at the end is still owed.

---

## Step 0 — read-only

### a) What a checkout user sees today (before this PR)

How it works: `useCheckoutWatch` polls `GET /api/tc/checkout/summary` every 60 s. The summary carries `newest` (the newest waiting card) and `hygieneMessages`, a marker per **waiting card** with `{ unacknowledged, total, newestAt, patientName }` (`backend/routes/tc/checkout.js:437-474`).

A message belongs to the hygiene **visit**. A card finds its visit by its `hyg-visit:<id>:checkout` source key, or by its origin appointment (`backend/services/hyg/checkoutMessageStore.js:12-27, 162-195`). So a message has no marker until a card for that visit is on the waiting list.

| Ordering | Pop-up | In-app banner |
| --- | --- | --- |
| (1) Message sent **before** the patient is sent to checkout | The card and its marker first appear in the **same** answer. The arrival is pushed, and the message loop skips the card because it arrived this tick (`useCheckoutWatch.ts:230-232`, before this PR). The message is recorded as seen (`:228`). **One pop-up: "A patient is headed to checkout".** Nothing mentions a message, and no message pop-up ever follows. | One line: "<patient> is headed to checkout". No message line, now or later. |
| (2) Message sent **after**, inside the same 60 s poll as the arrival | Identical to (1): both reach the watch in one answer. | Identical to (1). |
| (3) Message sent on a **later** poll than the arrival | Tick N: "A patient is headed to checkout". Tick N+1: the marker's `newestAt` is newer than seen and `unacknowledged > 0`, so a **second** pop-up, "New message from hygiene" (a different tag, `<id>:message` vs `<id>:arrival`). | Two lines: "<patient> is headed to checkout" and "New message from hygiene for <patient>". |

So hygiene's normal order, message first and then send, lands in (1). Checkout was never told a message was waiting.

### c) My reading versus the PM's

**It matches.** I did not stop. Edge cases outside the three orderings, which this PR does not change and records only for the PM:

- **A card added by hand, then merged.** A hand-added card has no visit link until a hygiene handoff merges onto it. The merge keeps the card's `created_at` (`checkoutStore.mergeHygieneOntoManual`), so it is not a new arrival. A message written before the merge first shows up on the merge tick for a card announced earlier, so it raises "New message from hygiene" as in (3). That already tells checkout, so nothing is lost.
- **Two cards arriving in one tick for one office.** Only `newest` is announced as an arrival, which is existing behaviour. The older card's unacknowledged message, if any, raises its own "New message from hygiene" alert because that card is not in `fresh`.
- **A CO-5b schedule card.** These are made only from non-hygiene appointments (`IsHygiene === false`), so the normal hygiene flow does not reach this path.

### b) Ordering (3): can the second pop-up be swallowed while the first (`requireInteraction: true`) is on screen?

**Not documented.** I found no MDN, Chromium or Chrome developer documentation on whether Chrome on Windows or macOS hides, queues or drops a second web notification with a **different tag** while an earlier `requireInteraction` one is still showing.

What is documented:

- `requireInteraction` keeps a notification active until the user clicks or dismisses it, instead of closing automatically. On desktop Chrome, a notification without it is dismissed after a timeout. Sources: [MDN — Notification.requireInteraction](https://developer.mozilla.org/en-US/docs/Web/API/Notification/requireInteraction), [Chrome for Developers — Notification requireInteraction](https://developer.chrome.com/blog/notification-requireInteraction), [web.dev — Notification behavior](https://web.dev/articles/push-notifications-notification-behaviour).
- `tag` replaces a notification **with the same tag**. `renotify` makes that replacement alert the user again; without it the replacement is silent. Sources: [MDN — Notification.renotify](https://developer.mozilla.org/fr/docs/Web/API/Notification/renotify), [WHATWG Notifications API](https://notifications.spec.whatwg.org/), [web.dev — Notification behavior](https://web.dev/articles/push-notifications-notification-behaviour). In ordering (3) the arrival and message tags differ (`alertTag("<id>:arrival")` vs `alertTag("<id>:message")`), so tag replacement does **not** apply. The spec has no rule that one notification on screen suppresses another.
- Chrome on Windows and macOS hands web notifications to the operating system's notification system, so how several are shown together is up to the OS. Neither Chromium nor MDN documents it for this case. Non-authoritative user reports (for example [Mozilla bug 1346375](https://bugzilla.mozilla.org/show_bug.cgi?id=1346375)) describe Windows toasts moving to the Action Center after a few seconds; that is about display, not swallowing.

Per the brief, **no** change to `requireInteraction`, `renotify`, tags or polling cadence in this PR. The only way to settle this is a real two-pop-up walk on each OS. It is listed in the staging walk below.

---

## What changed

| File | Change |
| --- | --- |
| `new-dashboard/client/src/features/tc/checkout/useCheckoutWatch.ts` | `CheckoutArrival.withMessage?: boolean`. It is set when the same answer's marker for the arriving card has `unacknowledged > 0`. New fixed constant `DESKTOP_ARRIVAL_WITH_MESSAGE_BODY = "A patient is headed to checkout, with a message from hygiene"`, used as the pop-up body for such an arrival; the existing ` — <Office>` suffix still applies. The message loop is unchanged: same skip, same record-as-seen. Header comment updated. |
| `new-dashboard/client/src/features/tc/checkout/CheckoutArrivalBanner.tsx` | When `withMessage`, the arrival line reads "<patient> is headed to checkout, with a message from hygiene" (`data-testid="checkout-arrival-with-message"` on the suffix). Still one line. |
| `new-dashboard/tests/tc-checkout-desktop-alerts.test.tsx` | One premise edit (below) and 9 new tests. |
| `new-dashboard/tests/tc-checkout-arrival-banner.test.tsx` | 1 new test. |
| `docs/reports/tc-checkout-alert-with-message.md` | This report. |

`withMessage` is optional, so every other place that builds a `CheckoutArrival` still compiles unchanged (the banner test's literal at `tc-checkout-arrival-banner.test.tsx:153`).

What stays the same:

- One alert per card per tick.
- The message is still recorded as seen, so it never raises a second alert.
- The first answer per office records only.
- `silent` shows nothing.
- `sound_banner` chimes once per tick.
- A message on a later poll still raises "New message from hygiene".
- Pop-up title, tag, `data`, `requireInteraction`, `renotify` and cadence are untouched.

### Every existing-test edit

Exactly one, in `tests/tc-checkout-desktop-alerts.test.tsx`, test *"a message sent before the card existed rides on the card's arrival: one pop-up, one line"*. Its premise is exactly "a card that arrives with a message is announced with the plain arrival words".

| Old | New |
| --- | --- |
| `expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_BODY);` | `expect(shown[0].options.body).toBe(DESKTOP_ARRIVAL_WITH_MESSAGE_BODY);` |

Assertions added to that test, none removed:

- exactly one `checkout-arrival` line;
- that line reads `"<name> is headed to checkout, with a message from hygiene"`;
- still no `checkout-message-alert` after the next tick.

The other assertions are kept as they were: one pop-up, no message line, still one pop-up after the next tick.

The import list gained `DESKTOP_ARRIVAL_WITH_MESSAGE_BODY`, and the file's header comment gained a CO-8b line.

**The PHI test** (*"no patient name, no message words, no id — in title, body, tag or data"*) is **unchanged and passes**. Its fixture puts the message on a card that is not the one arriving, so it cannot produce the new body. Editing it would have broken "must pass unchanged". The new body is covered instead by a sibling test, *"CO-8b: the with-message pop-up carries no name, no message words, no id"*. It uses the same forbidden-string list, the same tag/`data` checks and two offices, so the suffixed body is covered too.

No other existing test needed a change. `tc-checkout.test.tsx:363` and `tc-alerts-app-wide.test.tsx:194` use `toContain("… is headed to checkout")` and have no message fixtures, and they pass.

### Proof (new tests)

| Required | Test |
| --- | --- |
| Arrives with one unacknowledged message: one pop-up with the new body, one banner line with the new words, no message alert on the next tick | the edited *"…rides on the card's arrival…"* test |
| Only acknowledged messages: today's words | *CO-8b: an arrival with only acknowledged messages uses today's words* |
| No message: today's words | *CO-8b: an arrival with no message uses today's words* (plus the existing banner / sound_banner arrival tests) |
| Message on a later tick: "New message from hygiene" | existing *"a later hygiene message announces once…"*, plus *CO-8b: a NEWER message on a later tick than the with-message arrival still raises 'New message from hygiene'* |
| First answer announces nothing | existing *"the first answer records a backlog…"*, plus *CO-8b: the first answer with a with-message card announces nothing* |
| `silent` announces nothing | existing *"silent: the message is recorded…"*, plus *CO-8b: silent — a with-message arrival shows no banner and no pop-up* |
| `sound_banner` chimes once | *CO-8b: sound_banner chimes once for a with-message arrival* |
| Two offices: suffix follows the new body | *CO-8b: two offices in scope — the office suffix follows the new body* |
| Two offices on one tick, only one with a message: only that one says so (reviewer's gap) | *CO-8b: two offices arriving on one tick — only the one with a message says so* |
| New body carries no name / words / id | *CO-8b: the with-message pop-up carries no name, no message words, no id* |
| Banner words | `tc-checkout-arrival-banner.test.tsx` — *CO-8b: an arrival with a message reads '<patient> is headed to checkout, with a message from hygiene'* |

Red-before check: with the two source files reset to `HEAD`, 5 of the new or edited tests fail: the edited test, later-tick, two-office, PHI and banner-words. They pass with the change. The rest pin behaviour that is meant not to change.

---

## Gates

Local, Node 22, Windows 11. All runs were clean on the first try, with no flake re-runs.

| Gate | Result |
| --- | --- |
| dashboard `pnpm install --frozen-lockfile` | ok |
| dashboard `pnpm run check` (tsc --noEmit) | exit 0 |
| dashboard `pnpm run test` | **254 files passed, 49 skipped; 3690 tests passed, 283 skipped, 0 failed** |
| the one test added after the reviewer round, run on its own with both touched test files | 47 / 47 passed |
| backend `npm ci && node --check server.js` | ok |
| backend `node --test` | **5519 tests: 5516 pass, 0 fail, 3 skipped** |

Reviewer: one fresh-context reviewer round over the diff found no correctness bugs, PHI leaks or rule violations. Of the three minor test gaps it listed, I added a test for one: two offices arriving on one tick with only one carrying a message. The other two are already covered by the per-arrival lookup and the edited test, and I left them as noted.

---

## Staging walk — Stedi Test 2 (PatNum 12827, roland)

Owed. Use real Chrome, desktop alerts **On** (Settings → "Desktop alerts on this computer"), preference `banner`, and Roland in scope. Do each step on Windows, and on macOS if available.

1. **Message first, then send (ordering 1).** In Hygiene, open the visit for *Test 2, Stedi* (12827). Write a "Message to checkout", then Send to checkout. Within 60 s, expect exactly one pop-up, "A patient is headed to checkout, with a message from hygiene", and one banner line, "Test 2, Stedi is headed to checkout, with a message from hygiene". No "New message from hygiene" pop-up should follow on the next minute.
2. **Same poll (ordering 2).** Dismiss, reset the card, then Send to checkout and write the message within a few seconds of each other. Expect the same as step 1.
3. **Later poll (ordering 3).** Send to checkout, wait for the arrival pop-up and **leave it on screen**, then write a message more than 60 s later. Expect a second pop-up, "New message from hygiene", and a "New message from hygiene for Test 2, Stedi" banner line. Record whether the second pop-up was **visible** while the first was still up (this answers Step 0 b on real hardware), with the window minimised and with it in front.
4. **No message.** A plain Send to checkout reads "A patient is headed to checkout" exactly.
5. **Acknowledged first.** Write a message and press Got it on the patient page before sending, then send. Expect today's plain words.
6. **Both offices in scope.** Expect the step 1 body with " — Roland".
7. Confirm no pop-up showed the patient's name or the message words.
