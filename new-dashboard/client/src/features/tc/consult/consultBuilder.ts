/**
 * Consult Builder (CB-1) — pure helpers. No React, no fetches: everything
 * here is a function of the case, the gallery and the library, so the page
 * stays thin and the rules are tested directly.
 */
import {
  CONSULT_FINANCING_MAX,
  CONSULT_FINDING_TEXT_MAX,
  CONSULT_FINDINGS_MAX,
  CONSULT_GALLERY_PICKS_MAX,
  type ConsultSectionKey,
  type TcCase,
  type TcConsultFinancingChoice,
  type TcConsultFinding,
  type TcGalleryCase,
} from "@shared/tc/contract";
import { primaryToNumber, teethText } from "@shared/hyg/teeth";
import type { MonthlyOptionCents } from "../lib/financing";
import { itemPatientText } from "../present/slides";

// ── Teeth ───────────────────────────────────────────────────────────────────

/**
 * Teeth typed or read from a plan item ("3, 14", "#30", "B", "2-4" is NOT a
 * range) → stored numbers (shared/hyg/teeth.ts): permanent 1–32, primary
 * letters A–T → 101–120. Anything else is ignored; duplicates are dropped and
 * order kept.
 */
export function parseTeeth(text: string): number[] {
  const out: number[] = [];
  for (const raw of text.split(/[\s,;/]+/)) {
    const token = raw.replace(/^#/, "").trim();
    if (token === "") continue;
    let tooth: number | null = null;
    if (/^\d{1,2}$/.test(token)) {
      const n = Number(token);
      if (n >= 1 && n <= 32) tooth = n;
    } else if (/^[A-Ta-t]$/.test(token)) {
      tooth = primaryToNumber(token.toUpperCase());
    }
    if (tooth !== null && !out.includes(tooth)) out.push(tooth);
  }
  return out;
}

/** Stored teeth → the text a coordinator edits ("3, 14, B"). */
export function teethInputText(teeth: readonly number[]): string {
  return teethText(teeth).replace(/#/g, "");
}

// ── What we found ──────────────────────────────────────────────────────────

/**
 * "Start from the plan": one finding per plan procedure, in plan order, in
 * PATIENT wording (patientDescription over the clinical name — the deck's own
 * rule), with the item's teeth. Capped at the contract's limits.
 */
export function findingsFromPlan(tcCase: Pick<TcCase, "phases">): TcConsultFinding[] {
  const out: TcConsultFinding[] = [];
  for (const phase of tcCase.phases) {
    for (const item of phase.items) {
      if (out.length >= CONSULT_FINDINGS_MAX) return out;
      const text = itemPatientText(item).trim().slice(0, CONSULT_FINDING_TEXT_MAX).trim();
      if (text === "") continue;
      out.push({ text, teeth: parseTeeth(item.tooth) });
    }
  }
  return out;
}

/** Move one entry up (-1) or down (+1); out-of-range moves return the list unchanged. */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [moved] = next.splice(index, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

// ── Sections ────────────────────────────────────────────────────────────────

/** Switch a section on or off, keeping the list in presenting order. */
export function setSectionOn(
  order: readonly ConsultSectionKey[],
  on: readonly ConsultSectionKey[],
  key: ConsultSectionKey,
  value: boolean,
): ConsultSectionKey[] {
  const set = new Set(on);
  if (value) set.add(key);
  else set.delete(key);
  return order.filter((k) => set.has(k));
}

// ── Patients like you ───────────────────────────────────────────────────────

/**
 * Whether a gallery case may be picked: a REAL result (never a smile
 * simulation — PM ruling), consent on file, room left. The server refuses the
 * same cases (GALLERY_PICK_SIMULATED / _NOT_CONSENTED); this is the courtesy.
 */
export function canPick(g: TcGalleryCase, picks: readonly string[]): boolean {
  if (g.fromSimulation || !g.consentOnFile) return false;
  return picks.includes(g.galleryId) || picks.length < CONSULT_GALLERY_PICKS_MAX;
}

/** Toggle a pick; refuses (returns the list unchanged) an unpickable case. */
export function togglePick(g: TcGalleryCase, picks: readonly string[]): string[] {
  // Removing is always allowed, so a pick that became unpickable can be taken out.
  if (picks.includes(g.galleryId)) return picks.filter((id) => id !== g.galleryId);
  if (!canPick(g, picks)) return [...picks];
  return [...picks, g.galleryId];
}

/**
 * The words a gallery case is shown with: category and description ONLY. A
 * gallery case's `title` is never shown in the builder — legacy titles carry
 * other patients' names.
 */
export function galleryCaption(g: Pick<TcGalleryCase, "category" | "description">): {
  heading: string;
  detail: string;
} {
  const heading = g.category.trim() || "Before & after";
  return { heading, detail: g.description.trim() };
}

// ── Your investment ─────────────────────────────────────────────────────────

/** One option's identity — the stored choice shape. */
export function choiceOf(o: Pick<MonthlyOptionCents, "providerKey" | "months">): TcConsultFinancingChoice {
  return { providerKey: o.providerKey, termMonths: o.months };
}

export function sameChoice(a: TcConsultFinancingChoice, b: TcConsultFinancingChoice): boolean {
  return a.providerKey === b.providerKey && a.termMonths === b.termMonths;
}

/**
 * Every option worth offering the coordinator: eligible, a real monthly, in
 * the deck's order (promo first, then cheapest monthly) — pickPresentationOptions'
 * rule without its cut to four, since she chooses the four.
 */
export function offerableOptions(options: readonly MonthlyOptionCents[]): MonthlyOptionCents[] {
  return options
    .filter((o) => o.eligible && o.monthlyCents > 0)
    .sort((a, b) => {
      if (a.isPromo !== b.isPromo) return a.isPromo ? -1 : 1;
      return a.monthlyCents - b.monthlyCents;
    });
}

/** Tick or untick an option; a 5th tick is refused (list unchanged). */
export function toggleChoice(
  choices: readonly TcConsultFinancingChoice[],
  choice: TcConsultFinancingChoice,
): TcConsultFinancingChoice[] {
  if (choices.some((c) => sameChoice(c, choice))) return choices.filter((c) => !sameChoice(c, choice));
  if (choices.length >= CONSULT_FINANCING_MAX) return [...choices];
  return [...choices, choice];
}
