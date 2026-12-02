/**
 * HN-2 — the hygienist's long free-form "Additional notes", as note lines.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ONE FUNCTION DECIDES WHAT HER TEXT PRINTS AS
 * ═════════════════════════════════════════════════════════════════════════════
 * The templated note (`renderVisitNote`) and the generic note (the composer,
 * when no visit type is picked) both append the box through
 * `additionalNotesLines`, so the two notes can never shape the same words
 * differently. The preview she confirms is built from these lines, and the
 * GroupNote text is those same lines joined — the preview IS the write.
 *
 * WHAT THE SHAPING DOES, AND ONLY THIS:
 *   - `\r\n` and a bare `\r` become `\n` (a paste from Word or a Windows app);
 *   - trailing whitespace on each line is dropped (it is invisible in a chart);
 *   - a run of THREE OR MORE blank lines becomes one blank line, while one or
 *     two blank lines are kept as typed. Her paragraph breaks stay.
 *   - leading and trailing blank lines are dropped (not content);
 *   - leading indentation and every word are kept exactly as typed.
 * Nothing is shortened. The cap is the slip schema's
 * (`contract.ADDITIONAL_NOTES_MAX`), and an over-cap save is REFUSED there,
 * never truncated here.
 *
 * OD text safety is NOT done here. The composer's `line()` runs every composed
 * line, these included, through `backend/utils/sanitizeForOd` — the platform's
 * one sanitizer — before the preview is fingerprinted.
 *
 * Empty, whitespace-only, absent or not a string → no lines at all, so a note
 * with an empty box is byte-identical to the note before the box existed.
 */

/** The line her text prints under. One spelling, here. */
export const ADDITIONAL_NOTES_HEADING = "Additional notes:";

/**
 * Her text as note lines, shaped as described above, or `[]` when there is
 * nothing to print.
 */
export function additionalNotesBody(text: unknown): string[] {
  if (typeof text !== "string" || text.trim() === "") return [];
  const raw = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""));

  const body: string[] = [];
  let blanks = 0;
  const flushBlanks = () => {
    // 1 or 2 blank lines are kept as typed; 3+ become one.
    const keep = blanks >= 3 ? 1 : blanks;
    for (let i = 0; i < keep; i += 1) body.push("");
    blanks = 0;
  };
  for (const l of raw) {
    if (l === "") {
      blanks += 1;
      continue;
    }
    // A blank run BEFORE the first line of content is leading, not a break.
    if (body.length > 0) flushBlanks();
    else blanks = 0;
    body.push(l);
  }
  // A trailing blank run is never flushed: trailing blank lines are not content.
  return body;
}

/**
 * The block the note appends: one blank line, the heading, then her text.
 *
 * `previous` is the line the block will follow. When it is already blank, no
 * second blank line is added, so there is always exactly ONE blank line above
 * the heading. `[]` when there is nothing to print.
 */
export function additionalNotesLines(text: unknown, previous?: string): string[] {
  const body = additionalNotesBody(text);
  if (body.length === 0) return [];
  const gap = previous === undefined || previous.trim() === "" ? [] : [""];
  return [...gap, ADDITIONAL_NOTES_HEADING, ...body];
}
