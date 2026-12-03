# VD-1b — dictation keeps paragraph breaks

Branch `fix/hyg-dictation-paragraphs`, off `origin/develop` at `a12e2f9`. RED lane.
PR: #384 (not merged; auto-merge not armed). CI `build-test` on the pull_request merge ref: **pass** (7m02s, head 9b1ea5c).

## Step 0: what a FINAL's display text contains for "new paragraph" / "new line"

**Short answer:** neither the pinned SDK nor Microsoft's documentation says. Nothing
says the service returns the literal words, and nothing documents that it returns
`"\n\n"` / `"\n"`. The STOP condition ("the evidence says literal words") is **not**
met. The best evidence is the 12/03 staging walk, which points to a final with no
visible characters. I built the slice on that basis, and only the real-microphone walk
below can confirm it.

What I relied on:

1. **SDK 1.52.0 source** (`node_modules/.pnpm/microsoft-cognitiveservices-speech-sdk@1.52.0`):
   - `SpeechConfig.enableDictation()` does one thing:
     `privProperties.setProperty(ForceDictationPropertyName, "true")`
     (`distrib/lib/src/sdk/SpeechConfig.js:222-224`).
   - On a final, `SpeechServiceRecognizer.js:67` (Detailed output, which our session
     uses) builds the result text from `detailed.NBest[0].Display` **verbatim**, and
     `:61` (Simple) uses `simple.DisplayText` verbatim. The SDK does not trim, rewrite
     or map words. Whatever the service sends, `result.text` carries unchanged.
   - Nothing in the typings or source mentions paragraph or new line.
2. **Microsoft documentation**:
   - [Display text format](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/display-text-format):
     dictation mode makes the service "interpret word descriptions of sentence
     structures such as punctuation". Its examples are only punctuation and symbols
     ("dot dot dot", "question mark", "forward slash"). There is no line-break example.
   - [SpeechConfig.enableDictation](https://learn.microsoft.com/en-us/javascript/api/microsoft-cognitiveservices-speech-sdk/speechconfig?view=azure-node-latest):
     "Enable dictation. Only supported in speech continuous recognition." Nothing more.
   - [How to recognize speech (JS)](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-recognize-speech?pivots=programming-language-javascript):
     no mention of new line or new paragraph. This page was only partly read.
   - [Microsoft Q&A 5695120](https://learn.microsoft.com/en-in/answers/questions/5695120/azure-speech-recognition-normalizes-spoken-punctua):
     a Microsoft moderator writes that the paragraph command ("nieuwe alinea")
     "work[s] inconsistently in **Dutch** and may be returned as plain text". That treats
     "new paragraph" as a formatting command which can fail, and the failure it names is
     plain text. It says nothing about English output characters.
3. **The 12/03 staging walk (real microphone):** "new paragraph" appeared in the
   "hearing…" line (a partial), then **nothing** changed in the box. If the final had been
   the literal words ("New paragraph."), the old code would have inserted them, because
   it drops a final only when `text.trim() === ""`. So the final had no visible
   characters. It was either line breaks, which the old `trim()` discarded (the PM's
   reading), or an empty NoMatch.

**Why building is safe either way:** if the service actually returns `""` for "new
paragraph", this change does nothing new. An empty final is still a no-match exactly as
before. The slice only keeps line breaks the service already sends. It maps no words.

**PM's code reading: verified.** `NoteDictation.tsx` `onFinal` returned early on
`text.trim() === ""`, and `AdditionalNotesField.tsx` `spliceDictated` did `phrase.trim()`.
Both were exactly as described.

## What changed

Only `new-dashboard/client/src/features/hyg/visit/NoteDictation.tsx`,
`.../AdditionalNotesField.tsx` and `new-dashboard/tests/hyg-notes-dictation.test.tsx`
changed.

- **`onFinal`**: a final is a no-match only when it has no visible characters **and**
  no `\r`/`\n`. A break-only final now goes to `insert` and re-arms the 60-second silence
  timer. Empty or spaces/tabs-only finals are ignored exactly as before.
- **`spliceDictated`**:
  - `\r\n` and `\r` become `\n`.
  - Only spaces and tabs are trimmed at the ends.
  - Runs of 3+ `\n` inside the phrase become 2.
  - A leading break is dropped when the box is empty.
  - At each join, the phrase's own breaks are trimmed so that the breaks already beside
    the caret plus the phrase's breaks never exceed 2. It never touches the text already
    in the box.
  - No padding space is added on a side where the phrase starts or ends with a break.
  - The existing spacing rules (one space between words, punctuation attaching left) are
    unchanged.
- **Helper line** `data-testid="hyg-notes-dictation-help"`: "Pause and CareIN adds the
  punctuation. Say 'new paragraph' to start a new one." I read "while voice is on" as
  "whenever the server's voice flag shows the microphone", not only while listening, so
  she sees it before her first tap.
- Unchanged: the cap rule, the lock rule, caret handling, two finals in one tick, no
  storage, no logging. Not touched: `speechSession.ts`, the token route and budget, the
  note renderer, `shared/hyg`, `.github/`. No Open Dental calls. Nothing deleted.

## Existing-test edits

**None.** No existing assertion changed. The two closest existing tests still pass
unmodified, and their premises still hold:
- "replaces a selection, and trims Azure's surrounding spaces": `"  pink  "` still trims,
  because spaces at the ends are still trimmed.
- "an empty final is not an insert": `"   "` still gives `null`, because spaces-only is
  still a no-match.
- "a final resets the 60 seconds; a NoMatch (empty final) does not": unchanged and green.

## New tests (`tests/hyg-notes-dictation.test.tsx`)

16 of the first-round new tests fail when run against the old source. The remaining new tests are
guards (spaces-only, empty box, lock) that pass both before and after.

- `spliceDictated: VD-1b keeps line breaks`:
  - a break-only phrase after a sentence;
  - the next phrase lands on the new line with no leading space;
  - leading, trailing and inside breaks are kept, with the caret after a trailing break;
  - only spaces and tabs are trimmed;
  - `\r\n` and `\r` are normalised;
  - 4 breaks become 2;
  - breaks already beside the caret are counted;
  - a mid-line break adds no padding;
  - a break first in an empty box gives nothing;
  - spaces-only and empty phrases give nothing.
- `the microphone: VD-1b paragraph breaks`:
  - the help line;
  - sentence + `"\n\n"` + sentence gives two paragraphs through `onChange`;
  - breaks at both ends of a final are kept;
  - a break-only final into an empty box adds nothing;
  - a break-only final resets the silence timer;
  - spaces-only and empty finals do not;
  - cap: a break-only final past the cap inserts nothing and stops;
  - lock: dropped;
  - break + sentence in one tick;
  - focused: the caret lands on the new line.
- `on the visit page`: a dictated paragraph break is autosaved as
  `"Gums look healthy.\n\nHome care is good."`. The existing, unchanged
  `additionalNotesLines` prints it as `["", "Additional notes:", "Gums look healthy.", "", "Home care is good."]`.

## Gates

All green locally (Windows, Node 22, pnpm 10.4.1):
- dashboard: `pnpm install --frozen-lockfile` ✓, `pnpm run check` (tsc --noEmit) clean, `pnpm run test`: **254 files passed / 49 skipped; 3681 tests passed / 283 skipped, 0 failed** (final code).
- backend (no backend change): `npm ci` ✓, `node --check server.js` ✓, `node --test`: **5519 tests, 5516 pass, 0 fail, 3 skipped**.
- The two dictation files on their own: 89/89. voiceMediaGuard, every perio-voice and voice-lab test pass unchanged.
- No known flake fired.

## Reviewer

One round, fresh-context reviewer subagent over the diff. It found **one real bug**, now fixed:
- *Breaks on both sides of a break-only insert.* With a focused caret inside an existing gap
  (`spliceDictated("a\n\nb", 2, 2, "\n\n")`), the lead and trail trims each counted only
  their own side, giving `a\n\n\nb` (two blank lines). Fix: a break-only phrase now shares
  ONE budget of 2 with the breaks before and after the caret. A new test covers both of the
  reviewer's inputs.

Nits taken:
- The end-trim now strips every whitespace character except a line break (`[^\S\n]`), so
  NBSP and the rest are still trimmed, as the old `trim()` did.
- Added component tests for a single `\n` final and a `\r\n` final.

Nit left as is: a space already beside a break (e.g. `"foo \n\n"`, or a caret placed after
"pink. ") is not removed. The slice adds no padding but does not rewrite what is already
there, and the note renderer already drops trailing whitespace on each line.

## Staging walk (to do; a real microphone was NOT tested)

**A real microphone was not tested.** Every proof above uses the mocked speech
session. The walk below is what confirms Step 0.

Stedi Test 2 (PatNum 12827, Roland) → open today's hygiene visit → Additional notes →
**Dictate**:
1. Say "Gums look healthy." and pause.
2. Say "new paragraph" and pause.
3. Say "Home care is good." and pause.

Record exactly what the box shows.
- **Expected:** "Gums look healthy." then a blank line, then "Home care is good." on its
  own line.
- **If nothing changes after step 2** (same as 12/03): the service returned an empty
  final, not line breaks. The Step 0 inference was wrong, and a words-to-break mapping
  would need the PM's say-so.
- **If the words "New paragraph." appear:** the service returned literal words. Report
  it; do not build a mapping without the PM's say-so.

Also check the helper line appears under the box with the microphone off and on.
