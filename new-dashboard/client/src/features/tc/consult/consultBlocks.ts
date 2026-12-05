/**
 * Consult Builder (CB-T) — content blocks, pure helpers. No React, no fetches.
 *
 * A coordinator picks a CASE TYPE; the consult fills from the office's
 * approved template blocks. She switches blocks on and off and swaps one for
 * another approved block of the same kind that fits the case type. She never
 * edits a block's wording (that is the content library, tc.consult_content).
 * The server re-checks every rule on save; these helpers only keep the screen
 * from offering what the server would refuse.
 */
import {
  CONSULT_BLOCK_KIND_MAX,
  CONSULT_BLOCK_KINDS,
  consultBlockDisplayTitle,
  consultBlockFits,
  orderConsultBlockKeys,
  templateFill,
  type ConsultBlockKind,
  type ConsultCaseType,
  type TcConsultBlock,
  type TcConsultContentLibrary,
} from "@shared/tc/consultContent";
import {
  CONSULT_BLOCK_KIND_SECTION,
  CONSULT_SECTIONS,
  type TcConsultDocument,
} from "@shared/tc/contract";

/** One row the builder shows for a kind: the block, and whether it is chosen. */
export interface BlockSlot {
  block: TcConsultBlock;
  on: boolean;
}

function byKey(lib: TcConsultContentLibrary): Map<string, TcConsultBlock> {
  return new Map(lib.blocks.map((b) => [b.key, b]));
}

/**
 * Pick a case type: the consult's blocks become the office's approved
 * template blocks for it, in order, and the sections those blocks live in are
 * switched on. (The builder asks before replacing picks she already made.)
 */
export function applyCaseType(
  doc: TcConsultDocument,
  caseType: ConsultCaseType,
  lib: TcConsultContentLibrary,
): TcConsultDocument {
  const blocks = templateFill(lib.blocks, lib.templates, caseType);
  const map = byKey(lib);
  const want = new Set(doc.sectionsOn);
  for (const k of blocks) {
    const b = map.get(k);
    if (b) want.add(CONSULT_BLOCK_KIND_SECTION[b.kind]);
  }
  return { ...doc, caseType, blocks, sectionsOn: CONSULT_SECTIONS.filter((s) => want.has(s)) };
}

/** Would picking `caseType` replace picks she made? (Asks before replacing.) */
export function caseTypeChangeNeedsConfirm(doc: TcConsultDocument, caseType: ConsultCaseType): boolean {
  return doc.blocks.length > 0 && doc.caseType !== caseType;
}

/** Usable blocks of `kind` that fit `caseType`, in library order. */
export function usableOfKind(
  lib: TcConsultContentLibrary,
  kind: ConsultBlockKind,
  caseType: ConsultCaseType,
): TcConsultBlock[] {
  return lib.blocks.filter((b) => b.kind === kind && b.usable && consultBlockFits(b, caseType));
}

/**
 * The rows to show for `kind`: the chosen blocks (in order), then the
 * template's blocks of that kind that are not chosen (switched off). For a
 * one-per-consult kind with nothing chosen and no template block, the first
 * usable fitting block is offered, switched off. Disabled blocks are never
 * shown; unapproved ones are shown as unavailable.
 */
export function slotsFor(
  kind: ConsultBlockKind,
  doc: TcConsultDocument,
  lib: TcConsultContentLibrary,
): BlockSlot[] {
  const caseType = doc.caseType;
  if (!caseType) return [];
  const map = byKey(lib);
  const out: BlockSlot[] = [];
  const seen = new Set<string>();
  for (const k of doc.blocks) {
    const b = map.get(k);
    if (b && b.kind === kind) {
      out.push({ block: b, on: true });
      seen.add(k);
    }
  }
  const max = CONSULT_BLOCK_KIND_MAX[kind];
  if (max === 1 && out.length === 1) return out;
  for (const k of lib.templates[caseType] ?? []) {
    const b = map.get(k);
    // Disabled blocks, and office wording that needs attention (no wording to
    // show), are not offered here; the library is where they are dealt with.
    if (!b || b.kind !== kind || b.disabled || !b.content || seen.has(k) || !consultBlockFits(b, caseType)) continue;
    out.push({ block: b, on: false });
    seen.add(k);
    if (max === 1) return out;
  }
  if (out.length === 0) {
    const first = usableOfKind(lib, kind, caseType)[0];
    if (first) out.push({ block: first, on: false });
  }
  return out;
}

/** How many blocks of `kind` the document carries. */
export function countOfKind(doc: TcConsultDocument, kind: ConsultBlockKind, lib: TcConsultContentLibrary): number {
  const map = byKey(lib);
  return doc.blocks.filter((k) => map.get(k)?.kind === kind).length;
}

/** Can this block be switched on now? (usable, fits, and room left in its kind) */
export function canTurnOn(doc: TcConsultDocument, block: TcConsultBlock, lib: TcConsultContentLibrary): boolean {
  if (!doc.caseType || !block.usable || !consultBlockFits(block, doc.caseType)) return false;
  if (doc.blocks.includes(block.key)) return true;
  const max = CONSULT_BLOCK_KIND_MAX[block.kind];
  return max === 1 || countOfKind(doc, block.kind, lib) < max;
}

/**
 * Switch a block on or off. On a one-per-consult kind, switching one on
 * replaces any other of that kind. The result is kept in presenting order.
 */
export function setBlockOn(
  doc: TcConsultDocument,
  block: TcConsultBlock,
  on: boolean,
  lib: TcConsultContentLibrary,
): TcConsultDocument {
  const map = byKey(lib);
  if (!on) return { ...doc, blocks: doc.blocks.filter((k) => k !== block.key) };
  if (doc.blocks.includes(block.key) || !canTurnOn(doc, block, lib)) return doc;
  const kept =
    CONSULT_BLOCK_KIND_MAX[block.kind] === 1 ? doc.blocks.filter((k) => map.get(k)?.kind !== block.kind) : doc.blocks;
  return { ...doc, blocks: orderConsultBlockKeys([...kept, block.key], lib.blocks) };
}

/**
 * Swap `from` (chosen or offered) for `to`, another usable block of the same
 * kind that fits. `to` takes `from`'s place; it is switched on.
 */
export function swapBlock(
  doc: TcConsultDocument,
  from: TcConsultBlock,
  to: TcConsultBlock,
  lib: TcConsultContentLibrary,
): TcConsultDocument {
  if (from.kind !== to.kind || !doc.caseType || !to.usable || !consultBlockFits(to, doc.caseType)) return doc;
  if (doc.blocks.includes(to.key)) return doc;
  if (doc.blocks.includes(from.key)) {
    return { ...doc, blocks: doc.blocks.map((k) => (k === from.key ? to.key : k)) };
  }
  return setBlockOn(doc, to, true, lib);
}

/** The alternatives a Swap offers for `from`: usable, fitting, same kind, not already chosen. */
export function swapChoices(
  doc: TcConsultDocument,
  from: TcConsultBlock,
  lib: TcConsultContentLibrary,
): TcConsultBlock[] {
  if (!doc.caseType) return [];
  return usableOfKind(lib, from.kind, doc.caseType).filter((b) => b.key !== from.key && !doc.blocks.includes(b.key));
}

/** Titles for keys (for the "removed" notice); an unknown key reads as a removed block. */
export function blockTitles(keys: readonly string[], lib: TcConsultContentLibrary | null): string[] {
  const map = lib ? byKey(lib) : new Map<string, TcConsultBlock>();
  return keys.map((k) => {
    const b = map.get(k);
    if (!b) return "A block that no longer exists";
    return consultBlockDisplayTitle(b);
  });
}

/** The kinds, in presenting order (re-exported for the page). */
export const BLOCK_KINDS: readonly ConsultBlockKind[] = CONSULT_BLOCK_KINDS;
