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
import { useLayoutEffect, useRef, useState } from "react";
import { ADDITIONAL_NOTES_MAX } from "@shared/hyg/contract";
import { cn } from "@/lib/utils";

/** The counter shows from here on. */
const COUNTER_FROM = Math.floor(ADDITIONAL_NOTES_MAX * 0.8);
const MAX_LABEL = ADDITIONAL_NOTES_MAX.toLocaleString("en-US");

export function AdditionalNotesField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  /** True once the note is staged or sent: the box is read-only. */
  disabled: boolean;
}) {
  // The box keeps its own text so a save's read-back arriving mid-sentence
  // cannot rewind what she is typing; the slip still receives every keystroke
  // (the page debounces the save). A different stored value (a reload, another
  // tab) replaces it — never while she is in the box.
  const [text, setText] = useState(value);
  const [refused, setRefused] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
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
    setText(next);
    onChange(next);
  };

  const length = text.length;
  const atCap = length >= ADDITIONAL_NOTES_MAX;

  return (
    <section className="space-y-1.5" data-testid="hyg-additional-notes">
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
          disabled && "cursor-default bg-muted/40 text-muted-foreground",
        )}
      />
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
