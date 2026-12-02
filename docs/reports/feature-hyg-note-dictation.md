# VD-1 — dictate into the Additional notes box

Branch `feature/hyg-note-dictation`, off `origin/develop` 3c95246 (contains #378, the Additional notes box). RED lane: no auto-merge. **Do not merge until Beau says the production train has closed.**

**Real microphone accuracy was NOT tested.** Every test drives a mocked speech session. What Azure actually writes for dental words, spoken punctuation and "new paragraph" must be checked by a person with a real microphone on staging (walk script below).

## Step 0 — read-only findings

### a) How PerioVoiceEntry mints, arms, disarms and reports refusals

- **Mint.** On arm, `mintHygVoiceToken(office)` calls `POST /api/hyg/voice/token?office=…` with no body. The 10-minute clock is taken from `Date.now()` *after* the response.
- **Arm.**
  - The Speech SDK is loaded with `await import("@/lib/speech/speechSession")`, so it stays out of the bundle until someone arms.
  - It then calls `startSpeechSession(token, region, PERIO_VOICE_PHRASES, handlers)`.
  - A **generation counter** is captured before the awaits. Every event checks it, and a session that opens after a disarm is closed at once.
- **Disarm.** This happens on `visibilitychange → hidden`, `pagehide`, unmount, the chart locking, any recognition error, and a timer 9.5 minutes after the mint. Every disarm bumps the generation, clears the timer and awaits `session.stop()`.
- **Refusals.** `describeArmError` handles them:
  - a 404 means "not switched on";
  - any other `HygApiError` shows the server's message as is (budget used up 429, speech unconfigured 503);
  - a microphone denial is matched with `/permission|notallowed/i`.
- **Reused as is.**
  - The token route and the hyg voice budget: no new route, no body, no budget change.
  - `startSpeechSession`.
  - `/auth/me` `hygVoice` (the same `useAuth()` check the perio sheet uses).
  - The generation, timer and disarm pattern.
  - The 9.5-minute constant. A test pins `DICTATION_TOKEN_REUSE_MS === VOICE_AUTO_DISARM_MS`.
- **Shared.** The one speech session file. No perio file was changed.
- **Different on purpose.**
  - Dictation **rewords** the refusals (accepted). The server's budget text says "perio voice budget… Keep charting by keyboard", and `hygVoice.test.js` pins that wording, so it stays. Dictation shows the same facts (used and cap minutes, resets at midnight Central) and ends with "Typing still works."
  - Dictation dates its token from when the mint request was *sent*, not from the response. That slightly over-counts its age, which is the safe side.

### b) `SpeechConfig.enableDictation` in the pinned SDK 1.52.0

- **What the SDK code does.** `enableDictation()` only sets the `ForceDictation` property. `SpeechRecognizer.startContinuousRecognitionAsync` then runs in `RecognitionMode.Dictation`. `SpeechConnectionFactory` chooses the SDK's own path, `/speech/recognition/dictation/cognitiveservices/v1`, on the same region host.
- **What it does not do.** It sets no endpoint of ours, uses no custom model, and asks for no service property. None of the guard's forbidden names is involved.
- **Effect on the display text.**
  - Per Azure's dictation-mode documentation, spoken "period", "comma" and "question mark" become the punctuation mark. Automatic punctuation stays on (the SDK sets `Implicit` punctuation for Dictation mode).
  - **"New paragraph" is unconfirmed**: nothing in the SDK shows what the service does with it. No text rewriting was added for it (by ruling). It must be checked on staging.
- **Decision: used**, as an opt-in option `{ dictation: true }` passed only by the notes box.
- **Default path unchanged.** With the option absent, the configuration is call-for-call identical to before. This is pinned by `tests/speech-session-dictation.test.ts`, which records every SpeechConfig property set and method call through a Proxy.
- **Not used:** `setServiceProperty`, a custom endpoint, or any name the guard forbids.

### c) Pins in `hygVoice.test.js` and `voiceMediaGuard.test.js` this slice touches

- **`hygVoice.test.js`:** the route table is exactly `POST /token` with no router middleware. The other pins are no body (400 `HYG_VOICE_NO_PAYLOAD`), the response shape `{ success, token, region }`, the 60-minute default and fail-closed 0, the three independent budgets, zero Open Dental calls on any voice path, and the budget message's wording. **All unchanged.** I edited the header comment only (accepted).
- **`voiceMediaGuard.test.js`:**
  - `SDK_ALLOWED` is still the one entry, `lib/speech/speechSession.ts`.
  - The forbidden names are matched against raw source (comments included).
  - MediaRecorder is banned.
  - The no-persistence rule covers the files in `VOICE_FILES`.
  - **The only edit is the two VOICE_FILES additions** (`NoteDictation.tsx`, `dictationPhrases.ts`). The existing "every named voice file exists" test now covers them too.

## Gaps found against the full brief, and what was done

1. **`voiceMediaGuard.test.js` had more than the permitted edit.** The first pass also added a header paragraph, a `dictationAppend` parameter with a copy step in the existing `plantedTree` helper, and a new "VD-1 bites" test.
   - **Fixed:** the file was reset to `origin/develop` and only the two VOICE_FILES lines were added back.
   - The bite over the dictation file was then proven by hand instead. I planted `localStorage.setItem`, `new MediaRecorder` and a direct SDK import in `NoteDictation.tsx` one at a time. The guard failed each time with the right rule and passed again after the revert.
2. **Proofs that had no test, now added:**
   - `session.stop` asserted on the 9.5-minute stop and the recognition-error stop;
   - a partial she never finishes reaches neither the box nor any saved slip;
   - raw `fetch` bodies, `Storage.prototype.setItem` calls and `console.error` are checked for the spoken words and the token;
   - the "hears everyone in the room" line stays visible across partials and finals and disappears on stop.
3. **Review round 1, medium (real, fixed).** `HygVisit.run()` (treatment add, update and remove; unstage; retry; addendum) replaced the draft with the server's slip *without first storing a pending debounced edit*.
   - **The failure:** a final inserted into the unfocused box just before such a tap was rewound off the screen, and the next save from the rewound draft dropped it. Typing had the same race, but dictation made it likely.
   - **Fixed:** `run()` now uses the order `onOrthoSend` and `onCheckoutAlert` already use: clear the timer, await the in-flight save, store the pending slip, then run the action. It also keeps an edit made while the action was out.
   - **Test:** the new page test fails without the fix.
4. **Review round 1, low (fixed, tested).**
   - A stop then start during a mint could reserve the budget twice. There is now one shared in-flight mint.
   - A new session could open while the last one was still closing. A start now waits for the close.
   - A manual stop left an earlier notice on screen. It now clears it.

5. **Review round 2, high (real, fixed).** The round-1 guard (`pendingSlip === null`) could not tell "no edit arrived" from "an edit arrived and its 800 ms save already fired". So an action slower than 800 ms still rewound words dictated while it was out.
   - **Fixed:** `onSlipChange` now bumps a `slipEditSeq` counter on every edit. `run()` replaces the draft only if the counter is unchanged and nothing is pending or held.
   - **Test:** fails without the fix.
6. **Review round 2, medium (real, fixed).**
   - A failed pre-action slip save used to block the unrelated action and drop the pending edit. Now the edit stays pending, the error is shown, and the action still runs.
   - An edit held back because SRP has no quad yet (an older bug) could be wiped by an action's answer. It is now tracked in `heldSlip`, and the draft is not replaced while one is held. A reload clears it.
   - **Tests:** both fail without the fix.
7. **Review round 2, low (fixed).** A late dictation session's close is now waited for like any other.

**Left as found:** `onOrthoSend` still sets the draft from its answer without the edit-counter check. It already stores pending edits first, and an edit typed during that send is the same narrow race as before this slice. Not changed, to keep scope.

## What was built

| File | Change |
| --- | --- |
| `new-dashboard/client/src/lib/speech/speechSession.ts` | Optional 5th argument `{ dictation?: boolean }`; `true` adds one `enableDictation()` call. Header explains it. |
| `new-dashboard/client/src/features/hyg/visit/NoteDictation.tsx` (new) | `DictatedAdditionalNotes`: the plain box when `voice` is false; otherwise the box plus the microphone controls, the token-in-memory reuse, the self-stops and the refusal messages. |
| `new-dashboard/client/src/features/hyg/visit/dictationPhrases.ts` (new) | Static, synthetic dental phrase list. |
| `new-dashboard/client/src/features/hyg/visit/AdditionalNotesField.tsx` | Still audio-free. It gained an optional `ref` with `insert(text)`, which inserts at the caret (or the end when unfocused) with sensible spacing and applies the **same** cap and lock rules as typing. A refused insert adds nothing and shows the paste line. It also gained `listening` (styling only) and a `children` slot. `spliceDictated` is exported for unit tests. |
| `new-dashboard/client/src/pages/hyg/HygVisit.tsx` | Reads `hygVoice` from `useAuth()` and renders `DictatedAdditionalNotes`, keyed per visit. `run()` stores pending slip edits first, and replaces the draft from an action's answer only when no edit is newer, pending or held (gaps 3, 5, 6). |
| `new-dashboard/client/src/lib/auth.ts` | Comment only. |
| `backend/routes/hyg/voice.js`, `backend/config/hygVoice.js` | Header comments now name both callers. No logic change. |
| `backend/routes/hyg/hygVoice.test.js` | Header comment only (accepted). |
| `backend/test/voiceMediaGuard.test.js` | The two `VOICE_FILES` lines only. |

**What was not done, by rule:**

- **No backend behaviour changed:** no new route, no token-route body, and no change to `voiceBudget.js`, its default, the 120-min/day call-transcription breaker or the voice lab budget.
- **No Open Dental call.** Dictated text reaches a chart only inside the note she previews and sends herself.
- **No AI rewriting and no model call.** The box gets Azure's display text unchanged, apart from trimming surrounding spaces and adding one space where its neighbours need it.
- **Not touched:** `normalizeCall`, the call store, secrets, `.github/`, `shared/hyg/noteTemplates.ts` and the note renderer.

## Tests added

- **`new-dashboard/tests/speech-session-dictation.test.ts` (3).** The default, `{}` and `dictation:false` paths each give exactly today's configuration. `dictation:true` adds one `enableDictation()` and nothing else.
- **`new-dashboard/tests/hyg-notes-dictation.test.tsx` (44).** These include four page tests of `run()` ordering, each of which fails without its fix.
  - **Spacing:** the `spliceDictated` rules.
  - **Voice off:** no microphone, no voice UI, and no token request (component and page).
  - **Start and stop:** tap to start, one mint, dictation mode with the phrase list, and the Listening state. Tap to stop calls `session.stop`.
  - **Where words go:**
    - partials show only in the "hearing…" line;
    - finals go in through `onChange`;
    - two finals in one tick both land;
    - a focused box gets the words at the caret, and the button does not take focus;
    - dictated text can be edited like typed text.
  - **Cap:** a final over the cap adds nothing, stops and says why. A final that exactly fits goes in.
  - **Every stop condition** calls `session.stop` and shows its plain-words reason: 60 s with no final (and a NoMatch doesn't reset the clock), hidden, pagehide, lock (button disabled, a late final dropped), unmount, 9.5 minutes after the mint, a recognition error, and a late session opening after a stop.
  - **Token reuse:**
    - four start/stop cycles inside 9.5 minutes mint once;
    - a late start inside the window runs only until the 9.5-minute mark;
    - at 9.5 minutes or later the next start mints again;
    - a microphone refusal keeps the token;
    - a stop then start during a mint still mints once;
    - a new session waits for the old one to close.
  - **Refusals:** budget, unconfigured and 404 each show an honest message, and typing still works.
  - **Page:**
    - the words reach CareIN only in `saveSlip`, not in the mint, any other API call, a raw fetch body, storage or the console;
    - a staged note locks the box and disables the button;
    - a page action right after a final does not rewind the words;
    - words dictated during a slow action survive its answer;
    - a failed pre-action save does not block the action;
    - an SRP-held edit survives an action.

## Gates

| Gate | Result |
| --- | --- |
| backend `npm ci && node --check server.js && node --test` | 5,473 tests: 5,470 pass, 0 fail, 3 skipped |
| dashboard `pnpm install --frozen-lockfile && pnpm run check` | clean |
| dashboard `pnpm run test` | 250 files passed (48 skipped); 3,601 tests passed (282 skipped) |
| fresh-context review | round 1: no defect in the requirements; 1 medium + 3 low, all fixed. Round 2: 1 high, 2 medium, 1 low, all fixed with tests (max 2 rounds, so no third) |

## Staging walk — Stedi Test 2 (PatNum 12827, roland)

Prerequisites (an app-setting change, not code): `HYG_VOICE=1` on staging, Azure Speech configured, an iPad or laptop with a microphone, and a hyg user.

1. Open today's hygiene day for **roland** and open the visit for **12827 (Test 2, Stedi)**. If there is no appointment, use whichever staging hygiene appointment is set up for that patient.
2. **Off check (optional):** with `HYG_VOICE` unset, the notes box shows no microphone. In DevTools → Network, no `/voice/token` request is made.
3. With it on, tap **Dictate**. Allow the microphone when the browser asks. Expect the red **● Listening** badge, a red border on the box, the line "The microphone hears everyone in the room while it is on." and "hearing…".
4. Say slowly: "Gingiva pink and firm **period** light calculus on the lingual of the lower anteriors **comma** no bleeding on probing **period**".
   - **Record exactly** what appears in the box.
   - Check whether "period" and "comma" became `.` and `,` or stayed as words.
5. Say: "**new paragraph** Home care reviewed **period**". **Record exactly** what appears: a line break, the words "new paragraph", or nothing.
6. Say a few phrase-list words: "furcation", "subgingival", "Cavitron", "xerostomia", "scaling and root planing". **Record** each spelling.
7. Click into the middle of the text and say "mild recession". Expect it at the caret, with single spaces.
8. **Silence:** stay quiet for over a minute. Expect it to stop with "nothing was heard for a minute".
9. **Token reuse:** tap Dictate and Stop three times within a few minutes. In DevTools → Network, expect **one** `POST /api/hyg/voice/token` in total.
10. **Hidden:** while listening, switch tabs or lock the iPad. Expect "Dictation stopped: the page was hidden."
11. **Lock:** stage the note. Expect it to stop with the locked message and the button disabled. Then unstage.
12. **Autosave:** reload the page. Everything dictated is still in the box.
13. **Chart:** do **not** send unless that is the plan. If you do, the note preview shows the dictated words under Additional notes, exactly as on screen, and nothing goes to Open Dental before Send.
14. Record the answers to steps 4–6 in the PR.

## Not done / could not do

- **Real microphone accuracy:** not tested, for dental vocabulary, spoken punctuation or "new paragraph". This needs the staging walk above.
- **iPad Safari:** not checked on a device. Three behaviours need a real device: the microphone permission prompt, the button keeping the caret, and the keyboard staying up.
- **Raw-fetch check:** the hyg API is mocked in the page test, so the raw-fetch spy only sees requests that are not mocked. The proof that words stay out of API calls is the mocked call log; the fetch spy is a backstop.
- **IndexedDB:** checked by the source guard (`VOICE_FILES`), not at runtime (jsdom has no IndexedDB).
