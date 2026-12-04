/**
 * HN-2 — the visit's long free-form "Additional notes" box.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THREE PROPS, ON PURPOSE
 * ═════════════════════════════════════════════════════════════════════════════
 * `value` / `onChange` / `disabled` and nothing else, so the next slice can put
 * a dictation button beside it without this component learning about audio.
 * The page owns the slip, the autosave and the lock; this owns the typing.
 *
 * VD-1 added the dictation seam WITHOUT teaching this box about audio: an
 * optional `ref` exposing one function, `insert(text)`, an optional
 * `listening` flag that only changes how the box looks, and `children`, a slot
 * under the box for the microphone button. The box still knows nothing about
 * microphones, tokens or Azure; whatever is inserted goes through the SAME
 * cap and lock rules as typing and reaches the slip through the SAME
 * `onChange` (and from there the page's autosave). No other door exists.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE CAP STOPS HER, IT NEVER CUTS HER TEXT
 * ═════════════════════════════════════════════════════════════════════════════
 * No `maxLength`: a browser meets an over-long paste with `maxLength` by
 * silently dropping the tail, and a note that quietly lost its last paragraph
 * is the failure this box must not have. Instead a change that would go past
 * `ADDITIONAL_NOTES_MAX` is REFUSED whole — the box keeps what it had and says
 * why — so at the cap she cannot type further, and nothing she wrote is ever
 * shortened. The server refuses an over-cap save on its own (400, naming the
 * field), so this is the screen saying so first, not the only rail.
 *
 * The counter appears only past 80% of the cap: under that, a number is noise.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * IPAD
 * ═════════════════════════════════════════════════════════════════════════════
 * 16px text (Safari zooms a focused field under 16px), a 44px+ touch target,
 * the keyboard's own capitalisation/spell-check, and a box that grows with her
 * text up to most of the screen and then scrolls inside itself — so the
 * on-screen keyboard never hides the line she is typing. Locked, it is
 * `readOnly` rather than `disabled`, so a long note can still be scrolled and
 * read.
 */
import { useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ADDITIONAL_NOTES_MAX } from "@shared/hyg/contract";
import { cn } from "@/lib/utils";

/** The counter shows from here on. */
const COUNTER_FROM = Math.floor(ADDITIONAL_NOTES_MAX * 0.8);
const MAX_LABEL = ADDITIONAL_NOTES_MAX.toLocaleString("en-US");

/** What `insert` did. Nothing is ever partly inserted. */
export type NotesInsertOutcome = "inserted" | "over_cap" | "locked" | "empty";

/** VD-1: the one thing a caller beside the box may do to it. */
export interface AdditionalNotesHandle {
  /**
   * Put `phrase` in at the caret when the box is focused, or at the end when it
   * is not, with one space either side where the neighbours need it. Refused
   * WHOLE (the box keeps what it had and says why) when it would pass the cap,
   * exactly as an over-long paste is.
   */
  insert: (phrase: string) => NotesInsertOutcome;
}

/** No space goes before these: they attach to the word in front. */
const ATTACHES_LEFT = /^[.,;:!?%)\]}'’]/;

/** How many `\n` a string starts / ends with. */
const leadingBreaks = (s: string) => /^\n*/.exec(s)?.[0].length ?? 0;
const trailingBreaks = (s: string) => /\n*$/.exec(s)?.[0].length ?? 0;

/**
 * The text with `phrase` placed between [start, end), and where the caret lands.
 * Pure, so the spacing rule is tested on its own.
 *
 * VD-1b — LINE BREAKS ARE KEPT. In dictation mode "new paragraph" comes back as
 * line breaks in the display text, alone or at either end of a phrase. So only
 * spaces and tabs are trimmed from the ends; `\r\n` and `\r` become `\n`; a run
 * of breaks never makes more than one blank line (3+ `\n` become 2), counting
 * the breaks already beside the caret; no padding space goes next to a break;
 * and a break as the very first thing in an empty box is dropped. No word is
 * ever rewritten here — this keeps what the speech service sent, nothing more.
 */
export function spliceDictated(
  text: string,
  start: number,
  end: number,
  phrase: string,
): { next: string; caret: number } | null {
  const before = text.slice(0, start);
  const after = text.slice(end);
  let words = phrase
    .replace(/\r\n?/g, "\n")
    // Every whitespace but a line break, as trim() did before (spaces, tabs, NBSP…).
    .replace(/^[^\S\n]+|[^\S\n]+$/g, "")
    .replace(/\n{3,}/g, "\n\n");
  // A break at the very start of an empty box is not a paragraph, it is nothing.
  if (before === "" && after === "") words = words.replace(/^\n+/, "");
  // Never more than one blank line in a row, across the join on either side.
  if (/^\n*$/.test(words)) {
    // Breaks only: the breaks before the caret, these, and the breaks after it
    // are ONE run, so all three share the budget of 2.
    const keep = Math.max(0, 2 - trailingBreaks(before) - leadingBreaks(after));
    words = words.slice(0, Math.min(words.length, keep));
  } else {
    const extraLead = trailingBreaks(before) + leadingBreaks(words) - 2;
    if (extraLead > 0) words = words.slice(Math.min(extraLead, leadingBreaks(words)));
    const extraTrail = trailingBreaks(words) + leadingBreaks(after) - 2;
    if (extraTrail > 0) words = words.slice(0, words.length - Math.min(extraTrail, trailingBreaks(words)));
  }
  if (words === "") return null;
  const lead =
    before !== "" && !/\s$/.test(before) && !words.startsWith("\n") && !ATTACHES_LEFT.test(words) ? " " : "";
  const trail =
    after !== "" && !/^\s/.test(after) && !words.endsWith("\n") && !ATTACHES_LEFT.test(after) ? " " : "";
  const inserted = lead + words + trail;
  return { next: before + inserted + after, caret: before.length + lead.length + words.length };
}

export function AdditionalNotesField({
  value,
  onChange,
  disabled,
  listening = false,
  children,
  ref,
}: {
  value: string;
  onChange: (next: string) => void;
  /** True once the note is staged or sent: the box is read-only. */
  disabled: boolean;
  /** VD-1: the microphone beside the box is live. Looks only — the box does nothing different. */
  listening?: boolean;
  /** VD-1: a slot under the box (the dictation controls). */
  children?: ReactNode;
  /** VD-1: the insert handle (see AdditionalNotesHandle). */
  ref?: Ref<AdditionalNotesHandle>;
}) {
  // The box keeps its own text so a save's read-back arriving mid-sentence
  // cannot rewind what she is typing; the slip still receives every keystroke
  // (the page debounces the save). A different stored value (a reload, another
  // tab) replaces it — never while she is in the box.
  const [text, setText] = useState(value);
  const [refused, setRefused] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // The text as of the last change, for `insert`: two finals in one tick must
  // each see the text the one before left, not the last render's.
  const textRef = useRef(text);
  textRef.current = text;
  /** Where the caret goes after an insert into the focused box. */
  const pendingCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (document.activeElement !== box.current) setText(value);
  }, [value]);

  // Grow with the text. Height is set from scrollHeight after every change; the
  // CSS max-height then hands over to the box's own scrolling.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    if (pendingCaret.current !== null && document.activeElement === el) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
    }
    pendingCaret.current = null;
  }, [text]);

  const typed = (next: string) => {
    // `readOnly` stops a keyboard, not a programmatic input event (assistive
    // tech, a future dictation insert). Locked means nothing reaches the slip.
    if (disabled) return;
    if (next.length > ADDITIONAL_NOTES_MAX) {
      // Refused whole, not trimmed: see the header.
      setRefused(true);
      return;
    }
    setRefused(false);
    textRef.current = next;
    setText(next);
    onChange(next);
  };

  useImperativeHandle(
    ref,
    () => ({
      insert: (phrase: string): NotesInsertOutcome => {
        if (disabled) return "locked";
        const el = box.current;
        const current = textRef.current;
        const focused = el !== null && document.activeElement === el;
        const start = focused ? el.selectionStart : current.length;
        const end = focused ? el.selectionEnd : current.length;
        const spliced = spliceDictated(current, start, end, phrase);
        if (spliced === null) return "empty";
        if (spliced.next.length > ADDITIONAL_NOTES_MAX) {
          // The same rule as an over-long paste: nothing of it goes in.
          setRefused(true);
          return "over_cap";
        }
        if (focused) pendingCaret.current = spliced.caret;
        typed(spliced.next);
        return "inserted";
      },
    }),
    // No dependency list: the handle is rebuilt each render, so it always
    // sees this render's `disabled` and `onChange`.
  );

  const length = text.length;
  const atCap = length >= ADDITIONAL_NOTES_MAX;

  return (
    <section className="space-y-1.5" data-testid="hyg-additional-notes" data-listening={listening ? "true" : "false"}>
      <label htmlFor="hyg-additional-notes-text" className="block text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Additional notes
      </label>
      <p id="hyg-additional-notes-help" className="text-xs text-muted-foreground">
        Prints at the end of the chart note.
      </p>
      <textarea
        id="hyg-additional-notes-text"
        ref={box}
        value={text}
        onChange={(e) => typed(e.target.value)}
        readOnly={disabled}
        aria-readonly={disabled}
        aria-describedby="hyg-additional-notes-help hyg-additional-notes-status"
        rows={5}
        autoCapitalize="sentences"
        autoCorrect="on"
        spellCheck
        data-testid="hyg-additional-notes-text"
        className={cn(
          "block min-h-32 max-h-[70vh] w-full resize-none overflow-y-auto rounded-lg border border-border bg-background p-3 text-base leading-relaxed",
          listening && "border-2 border-red-600 ring-4 ring-red-600/25",
          disabled && "cursor-default bg-muted/40 text-muted-foreground",
        )}
      />
      {children}
      <div id="hyg-additional-notes-status" aria-live="polite" className="space-y-0.5">
        {disabled ? (
          <p className="text-xs text-muted-foreground" data-testid="hyg-additional-notes-locked">
            Locked: the note is staged or sent. Remove the staged note to change this; once it is
            sent, add an addendum instead.
          </p>
        ) : null}
        {refused ? (
          <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="hyg-additional-notes-refused">
            That would go past {MAX_LABEL} characters, so nothing was added.
          </p>
        ) : null}
        {length > COUNTER_FROM ? (
          <p
            className={cn("text-xs", atCap ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}
            data-testid="hyg-additional-notes-counter"
          >
            {length.toLocaleString("en-US")} / {MAX_LABEL} characters{atCap ? " — the limit" : ""}
          </p>
        ) : null}
      </div>
    </section>
  );
}
