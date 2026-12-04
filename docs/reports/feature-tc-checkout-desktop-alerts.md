# CO-8: desktop alerts for checkout

Branch `feature/tc-checkout-desktop-alerts`, cut from `origin/develop` at `49e1295`, which includes PR #382 (HM-1). RED lane. Auto-merge is **not** armed.

**I did not test real operating-system pop-ups.** Every Notification behaviour below was checked against a mocked Notification API in jsdom. The browser behaviour comes from the published sources cited in Step 0. The staging walk at the end is how a person confirms it on a real Windows PC and a real Mac.

---

## Step 0 (read-only, before building)

### a) `GET /api/tc/checkout/summary` today

- **Answer when the office is on:** `{ success, office, enabled: true, today, waiting, newest: { handoffId, patientName, createdAt } | null }`.
- **Answer when the office is off:** `{ success, office, enabled: false, today: null, waiting: 0, newest: null }`. `tcCheckoutPage.test.js` pins this with `deepEqual`. CO-8 leaves this answer unchanged.
- **Gates:** `requireDashboardAuth` → `tenantContext` → `requireModule('tc')` → `tcFull` on the `/checkout` mount → `requireOffice` (`?office=`).
- **Audited:** no. The read itself writes no audit row. The only audit rows are the SYSTEM's expiry rows (`source_ref` `checkout_day_expiry`), written when the sweep closes a past day's waiting cards. The answer already carries one patient name (`newest.patientName`) without an audit row. That was true before this change.
- **Cost per call, per office:**
  - `tcCheckout.isEnabled` (a cached platform setting)
  - the expiry sweep: two conditional UPDATEs, one per waiting status
  - one indexed `listForDay` SELECT (LIMIT 500)
- **Callers:** each tab with tc.full in scope asks every 60 s, alongside one `GET /api/tc/notification-prefs` per office.
- **What CO-8 adds per call:** at most two more indexed SELECTs.
  - `hyg_visit` by AptNum, only if a schedule-made card is waiting.
  - `hyg_checkout_messages` by visit id, only if some waiting card has a visit.
  - Both are scoped by office.

### b) usePolling, and what browsers do to timers when hidden

- **`usePolling` today:** runs `setInterval(fn, 60 000)` only while `document.visibilityState !== "hidden"`. On `visibilitychange` to hidden it clears the interval. On visible it fires once at once, then restarts the interval. A hidden or minimised window therefore polls **zero** times today.
- **Chrome and Edge** (both Chromium). Source: [Timer throttling in Chrome 88](https://developer.chrome.com/blog/timer-throttling-in-chrome-88).
  - **Intensive throttling** applies when all of these hold: *"The page has been hidden for more than 5 minutes"*, *"The chain count is 5 or greater"* (*"With setInterval, each iteration is part of the chain"*), *"The page has been silent for at least 30 seconds"*, and *"WebRTC is not in use"*. Then *"the browser will check timers in this group once per minute."*
  - **Expected worst case for a 60 s poll, my inference:** each tick can run up to about 60 s late. That means up to about 2 minutes between polls, and up to about 2 minutes from a handoff to its pop-up.
  - The post describes Chrome 88. I did not confirm that today's limits are unchanged.
- **Chrome Memory Saver** ([Google help](https://support.google.com/chrome/answer/12929150)):
  - *"Chrome deactivates tabs that you aren't currently using."* No time threshold is published.
  - *"add it to your 'Always keep these sites active' exclusion list."*
  - A deactivated tab runs no JavaScript ([Page Lifecycle](https://developer.chrome.com/docs/web-platform/page-lifecycle-api): *"No tasks, event callbacks, or JavaScript of any kind can run in this state"*).
- **Edge sleeping tabs** ([Microsoft support](https://support.microsoft.com/en-us/topic/learn-about-performance-features-in-microsoft-edge-7b36f363-2119-448a-8de6-375cfd88ab25)):
  - *"puts background tabs to sleep after two hours of inactivity"*, and *"Freezing pauses a tab's script timers"*.
  - *"The page is currently visible (active tab)"* prevents sleep. Minimised windows are **not documented**.
  - Exception list: "Always keep these sites active".
  - With Energy saver on, sleep can come *"after 30 minutes or less."*
- **Safari:** I found **no published figure** for timers in a hidden or minimised Safari window. The WebKit blog and release notes I searched said nothing on it. Safari's worst case is unknown until the Mac walk below measures it.
- **What the walk tells staff:** make CareIN the active tab in its own window, minimise that window rather than covering it with a tab, and add the CareIN site to the "always keep active" list in Chrome or Edge.

### c) `new Notification(...)` from the page (no service worker)

Source: MDN browser-compat-data, [api/Notification.json](https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Notification.json).

| | Chrome (desktop) | Edge (desktop) | Safari (macOS) |
| --- | --- | --- | --- |
| `new Notification()` from a page | yes, since 20 | yes, since 14 | yes, since 7 |
| `requireInteraction` | yes, since 47 | yes, since 17 | **no** (`version_added: false`): the pop-up times out on its own |
| `tag` (replace, don't stack) | yes, since 20 | yes, since 14 | **no effect**: *"The property can be set, but has no effect."* |
| `renotify` | yes, since 50 | mirrors Chrome | no |
| `requestPermission()` returning a promise | 47 | mirrors Chrome | 15 |

- **(c) holds for all three desktop browsers**, so the build went ahead.
- MDN says the constructor *"throws a TypeError when called in nearly all mobile browsers."* That is outside this scope.
- **Safari caveat 1, `tag`:** because Safari ignores `tag`, the code also de-duplicates each event inside the tab, and across this browser's tabs over a `BroadcastChannel`. The channel carries only hashed keys.
- **Safari caveat 2, `requireInteraction`:** Safari has none, so its pop-up disappears on its own. The in-app banner and the "(n)" in the tab title stay.
- **`navigator.setAppBadge`:** Chrome and Edge 81+ on Windows and macOS. Safari 17+ supports it only *"for installed web apps on macOS Sonoma and higher"*. It is used where present and otherwise ignored.

### d) What happens to the poll when the SSO session expires in a background tab (before CO-8)

1. `tcRequest` sees the 401 and calls `handleUnauthorized()`. That function is latched, so it fires once per page.
2. `App.tsx`'s handler shows a toast and runs `login()`, which is a **full-page navigation** to `/auth/login`. This happens in a background tab too.
3. The page unloads, so polling stops entirely. One of two things follows:
   - **Entra session still valid:** the redirect bounces straight back and the app reloads. Arrivals that were in memory are lost. The first-answer rule means a handoff created during the gap is never announced.
   - **Entra session also expired:** the tab sits on the Microsoft sign-in page and **no alert of any kind arrives, silently**.

**CO-8's answer is a narrow change to that handler.** When the window is **hidden** and desktop alerts are **on**:
- The redirect is held until the window is visible again.
- The poll keeps running, and the watch raises the one "signed out" pop-up.
- If a poll succeeds again (the person signed in from another tab), the held redirect is dropped and the 401 latch is re-armed, so a later expiry is still noticed.

When the window is visible, or desktop alerts are off, the redirect happens at once, exactly as before.

---

## What was built

1. **Gate.** A pop-up is raised for an event only when **both** of these hold:
   - The office's `checkout_handoff` preference resolves to `banner` or `sound_banner`.
   - Desktop alerts are on in this browser: permission is `granted` **and** `localStorage["carein.checkoutDesktopAlerts.enabled"] === "true"`. That key holds only `true` or `false`.

   No level, event or enum was added, and `shared/tc/notifications.ts` is untouched. A hygiene message obeys the same preference.
2. **Pop-up text.**
   - Arrival: title `CareIN Checkout`, body `A patient is headed to checkout`, plus ` — Roland` or ` — Valley` when more than one office is in scope.
   - Hygiene message: body `New message from hygiene`.
   - `tag` is an FNV-1a hash of `handoffId:kind`, such as `carein-1a2b3c4d`. It is stable across tabs, so Chrome and Edge replace rather than stack, and it is **not the id itself**. Item 2 asked for the id in the tag, but the proof list asked for no id in the tag. The hash satisfies both.
   - `data` is never set. `requireInteraction: true` and `renotify: true` are always requested.
   - Clicking runs `window.focus()`, closes the pop-up, and navigates to the existing arrival href `/tc/checkout?office=…&handoff=…`.
   - The banner and the chime are unchanged. `sound_banner` also chimes for a hygiene message, because it follows the same preference.
3. **Background polling.** `usePolling(fn, ms, { whileHidden })` takes a new option that defaults to off. Only the checkout watch passes it. It is true only while desktop alerts are on **and** some office's preference is not `silent`. The proof list requires `silent` to stay visible-only. With alerts off, the visible-tab-only behaviour is exactly as before. No other poll changed.
4. **Messages from hygiene.**
   - `GET /summary` gains `hygieneMessages: { [handoffId]: { unacknowledged, total, newestAt, patientName } }` for waiting cards that have a message.
   - It is read with `SELECT visit_id, created_at, acknowledged_at FROM hyg_checkout_messages WHERE office_id = $1 AND visit_id = ANY($2)`. That never touches the words or the author.
   - Announcing follows the arrival rule: the first answer per office only records. After that, a card whose `newestAt` is newer than this tab has seen, and which still has something unacknowledged, becomes a banner line, "New message from hygiene for <patient>", with Open and Acknowledge, plus a pop-up.
   - Acknowledge on that line only dismisses it locally. Marking messages seen stays the patient page's "Got it", where the words are shown.
5. **HM-1's gap.**
   - The watch publishes each card's marker (office, counts, time; **no name**) to an in-memory store (`checkoutMarkers.ts`), and only when a marker changed.
   - The Checkout list adopts the counts straight from the marker, with **zero** requests.
   - The open patient page re-reads the words (the existing audited `GET /:id/hygiene-messages`) **only** when its card's marker changed **and** no longer matches the screen. It never re-reads on a timer.
6. **Tab title.** `(n) CareIN` while arrival or message lines are unacknowledged, restored at zero. It also calls `navigator.setAppBadge` and `clearAppBadge` where they exist.
7. **Session expiry.** On a 401 while alerts are on: **one** pop-up, `CareIN signed out. Checkout alerts are paused.` Clicking it focuses the window. It is not raised again until a poll has succeeded. The held redirect is described in Step 0 (d).
8. **Settings.** Notifications gains a "Desktop alerts on this computer" row:
   - On and Off buttons.
   - The state in words: On, Off, Blocked by the browser (with a line on how to allow it), or Not supported in this browser.
   - "Send a test alert", shown when the state is On.
   - The texts "CareIN must be open on this computer. It can be minimised." and "Alerts never show a patient's name."
   - Permission is requested **only** from the On click.

### Two deliberate choices for review

- **The marker carries the card's `patientName`.** Item 4's banner line, "…for <patient>", needs a name, and the summary is the watch's only data source. This is the same kind of data the summary already returns for `newest`, behind the same gates, and it is not audited, like `newest`. The name goes only to the in-app banner. The pop-up never shows it, and the shared marker store drops it. If that is unwanted, the alternative is a per-alert detail read, which would audit.
- **The 401 handler change** in Step 0 (d). Item 7 cannot work otherwise, because the existing redirect unloads the page. It is limited to a hidden window with desktop alerts on.

## Files changed

| File | Change |
| --- | --- |
| `backend/services/hyg/checkoutMessageStore.js` | `markersForCards`: counts and newest time per card; SELECT names no words or author |
| `backend/routes/tc/checkout.js` | `/summary` adds `hygieneMessages` (when on only) |
| `new-dashboard/shared/tc/checkout.ts` | `TcCheckoutHygieneMarker`; `TcCheckoutSummary.hygieneMessages` (`.default({})`) |
| `backend/tc/contract.gen.cjs` | regenerated with the pinned esbuild and `--alias:zod` |
| `client/src/features/tc/notifications/desktopAlerts.ts` | new: state, the one key, permission on click, raise and de-dup, hashed tag, deferred sign-in |
| `client/src/features/tc/notifications/useUnreadTitle.ts` | new: `(n)` title and app badge |
| `client/src/features/tc/checkout/checkoutMarkers.ts` | new: in-memory marker store |
| `client/src/features/tc/checkout/useCheckoutWatch.ts` | pop-ups, message alerts, markers, hidden polling, 401 pop-up |
| `client/src/features/tc/checkout/CheckoutArrivalBanner.tsx` | message lines; Acknowledge all covers both kinds |
| `client/src/features/tc/checkout/useCheckoutList.ts` | pills follow published markers |
| `client/src/pages/tc/TcCheckoutWorkup.tsx` | block re-reads only on a changed, mismatching marker |
| `client/src/features/tc/settings/DesktopAlertsSetting.tsx` | new: the settings row |
| `client/src/features/tc/settings/NotificationsSection.tsx` | renders the row |
| `client/src/hooks/usePolling.ts` | optional `{ whileHidden }`, default off |
| `client/src/components/DashboardLayout.tsx` | title hook; banner gets message props |
| `client/src/App.tsx`, `client/src/lib/api.ts` | 401 redirect held while hidden with alerts on; `resetUnauthorizedLatch` |

**Not touched:** the hygiene visit page, the note renderer, `normalizeCall`, the call store, `maxReplicas`, secrets, `.github/`, the transcription breaker, and notification vocabularies, permissions and roles. No migration. No Open Dental call. No existing test was edited.

## Tests added

- `new-dashboard/tests/tc-checkout-desktop-alerts.test.tsx` (33 tests):
  - the gate: silent, off, never asked and blocked give no pop-up and visible-only polling; banner and sound_banner give exactly one pop-up per arrival
  - the office suffix
  - PHI: distinctive name, words and ids are absent from title, body, tag and data; `data` is undefined; storage holds only the one key
  - the first answer is silent; a later message announces once
  - a message sent before the card existed rides on the card's arrival: one pop-up, one line
  - a message line goes away once its card has nothing unacknowledged
  - an office that fails one tick keeps its last markers
  - an already-acknowledged message is not announced; silent records only
  - second-tab de-dup
  - hidden-window polling only when on; switching off mid-way
  - click focuses and navigates to the arrival href
  - title up and back; app badge; no double prefix
  - 401: one pop-up, re-armed only after a success; one per browser across two tabs; the held redirect only while the watch polls hidden, and its cancellation
  - settings: all four states; permission only on On; a refused request stays Off; the test alert fires
- `new-dashboard/tests/tc-checkout-marker-refresh.test.tsx` (3 tests), with request counts:
  - the list pill follows a marker with zero requests
  - the page block re-reads once per real change and never for an unchanged or another card's marker
  - a marker that already matches the screen reads nothing
- `backend/routes/tc/tcCheckoutSummaryMarkers.test.js` (4 tests):
  - marker shape, no words or author, no audit rows for messages, no Open Dental call, the marker SELECT's columns
  - a later message moves `newestAt`; "Got it" drops the unacknowledged count
  - office-scoped both ways with the same AptNum
  - hygiene role gets 403

## Review

A fresh-context reviewer subagent read the full diff. Round 1 found no PHI leak and no gate, SQL or spec violation. Its fixes, all applied in `bc0fc95`:

1. A message sent before the card existed double-alerted alongside the card's arrival. It now rides on the arrival.
2. A banner message line stuck after "Got it" was pressed on the page. It is now dropped.
3. One office's transient failure republished its markers as absent, which caused an extra audited read. Those markers are now kept.
4. The signed-out pop-up was not one per browser on Safari. There is now a shared key per outage, forgotten on recovery.
5. The 401 hold applied even when no hidden poll was running. It is now gated on the watch's hidden-poll flag.
6. A BroadcastChannel was created during render. That now happens in an effect.
7. `lib/api.ts` had line-ending churn. It is restored, and only the new function is added.

One finding was accepted rather than fixed: the 32-bit hash tag could in theory collide, which would suppress or replace an alert. That is negligible at checkout volumes.

Round 2 confirmed all seven fixes and found two low issues:

- **Fixed:** markers of an office that left the scope were carried forward forever. Only offices still in scope are carried now.
- **Accepted:** a tab opened in the middle of an outage has not heard the shared signed-out key, so it could pop a second signed-out alert. Such a tab loads signed-out and redirects to sign-in anyway.

## Suite counts (local, Node 22, pnpm 10.4.1)

- Backend: `node --check server.js` OK. `node --test`: **5519 tests, 5516 pass, 0 fail.** The remaining 3 are skipped or todo.
- Dashboard: `pnpm run check` is clean. `pnpm run test`: **254 files passed and 49 skipped; 3656 tests passed and 283 skipped; 0 failed.** The new files passed three repeat runs.

## Staging walk (synthetic patient: Stedi Test 2, PatNum 12827, roland)

**Before you start:** checkout must be switched on for roland on staging. You need a tc.full user (front desk) on the checkout computer and a hygiene user on another computer or browser.

### Windows PC (Chrome or Edge)

1. Check that Windows notifications are on for the browser (Settings → System → Notifications) and that Do not disturb / Focus is off.
2. Sign in as the front desk user and open Settings → Notifications. "Desktop alerts on this computer" reads **Off**.
3. Click **On** and choose **Allow** in the browser prompt. The row reads **On**.
4. Click **Send a test alert**. A Windows pop-up "CareIN Checkout / This is a test alert from CareIN." appears and stays until dismissed.
5. Confirm "Checkout arrivals" is Banner or Sound + banner.
6. Recommended: in Chrome (Settings → Performance) or Edge (System and performance), add the staging site to **Always keep these sites active**.
7. Minimise the CareIN window. Note the time.
8. As the hygienist, send a visit for **Stedi Test 2 (12827)**, roland, so its checkout card is created.
   - **Expected:** within about 1 minute, or up to about 2 minutes if the window has been minimised for more than 5 minutes, a pop-up "CareIN Checkout / A patient is headed to checkout" appears.
   - It names no patient.
9. Click the pop-up. CareIN comes to the front on `/tc/checkout?office=roland&handoff=…` with that card open.
   - The amber banner shows "Test 2, Stedi is headed to checkout".
   - The tab title reads "(1) …".
10. Minimise again. As the hygienist, send a **Message to checkout** on that visit.
    - **Expected:** a pop-up "New message from hygiene", and a banner line "New message from hygiene for Test 2, Stedi".
11. Restore the window and open the patient's Checkout page. The pill and the "From hygiene" block show the message **without a reload** (within a minute).
12. Acknowledge both banner lines. The tab title returns to its original text.
13. Optional sign-out check:
    - With the window minimised, sign out from another tab (or wait out the session).
    - **Expected:** a single pop-up "CareIN signed out. Checkout alerts are paused."
    - Restoring the window then goes to sign-in.
14. Turn the setting **Off**, minimise, and send another hand-off. **Expected:** no pop-up. The banner appears when you come back.

### Mac (Safari, then Chrome)

1. In System Settings → Notifications, allow notifications for Safari (and Chrome). Use the **Alerts** style if you want them to stay on screen.
2. Repeat steps 2–12 above in Safari. Expected differences:
   - The pop-up **does not stay** until dismissed, because Safari has no `requireInteraction`. It goes to Notification Center.
   - A repeat does not *replace* an earlier pop-up, because Safari ignores `tag`. CareIN still raises each event only once.
   - **Measure** the delay from Send to pop-up after the window has been minimised for more than 5 minutes. Safari's figure is not published, and this walk is how we learn it.
3. Repeat in Chrome on the Mac. It should behave like Windows Chrome.

## What I could not do

- **I did not test real operating-system pop-ups.** All Notification behaviour was verified with a mocked API in jsdom.
- No published worst-case timer figure exists for Safari when hidden or minimised. Whether a minimised window counts for Edge sleeping tabs is not documented either. Both need the walk.
- I could not verify that Chrome's intensive-throttling limits are unchanged since the Chrome 88 post.
- Markers cover **waiting** cards only, which is what the summary lists. A card in "Done today" does not refresh its pill until the list reloads.
