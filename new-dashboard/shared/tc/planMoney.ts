/**
 * The plan's money math, in ONE place for the dashboard and the server (CB-P1).
 *
 * Moved here unchanged from client/src/features/tc/lib/financing.ts (the
 * monthly options, the pay-in-full discount) and client/src/features/tc/
 * present/slides.tsx (the patient portion, the patient wording of an item, the
 * deck's pick of options). Those two files now re-export these, so the deck,
 * the Consult Builder and the patient plan page's snapshot (built on the
 * server, shared/tc/planPage.ts) compute every figure with the same code.
 *
 * All money in/out is integer CENTS. The amortization interior uses floats
 * (interest math), but results round to cents before leaving this module.
 */
import { z } from "zod";
import type {
  LibraryFinancingConfig,
  LibraryFinancingProvider,
  LibraryFinancingSettings,
  TcCase,
  TcCaseItem,
} from "./contract";

type FinancingProvider = z.infer<typeof LibraryFinancingProvider>;
type FinancingSettings = z.infer<typeof LibraryFinancingSettings>;

export interface MonthlyOptionCents {
  providerKey: string;
  providerLabel: string;
  months: number;
  apr: number;
  isPromo: boolean;
  monthlyCents: number;
  totalCents: number;
  interestCents: number;
  eligible: boolean;
  minAmountCents: number;
}

/** Standard amortized monthly payment, rounded to cents. 0% APR = principal/months. */
export function amortizeMonthlyCents(principalCents: number, aprPct: number, months: number): number {
  if (months <= 0 || principalCents <= 0) return 0;
  const r = aprPct / 100 / 12;
  if (r === 0) return Math.round(principalCents / months);
  const p = Math.round(principalCents);
  const m = (p * (r * Math.pow(1 + r, months))) / (Math.pow(1 + r, months) - 1);
  return Math.round(m);
}

function effectiveApr(
  provider: FinancingProvider,
  isPromo: boolean,
  settings: FinancingSettings | null,
): number {
  const override = settings?.providerOverrides[provider.key];
  if (isPromo) {
    if (override && !override.promoEnabled) return override.regularApr;
    return override?.promoApr ?? provider.promoApr;
  }
  return override?.regularApr ?? provider.regularApr;
}

function providerEnabled(provider: FinancingProvider, settings: FinancingSettings | null): boolean {
  if (!provider.enabled) return false;
  if (settings && provider.key in settings.enabledProviders) {
    return settings.enabledProviders[provider.key] === true;
  }
  return true;
}

/**
 * Every presentable monthly option for a patient portion, from enabled
 * providers only, promo terms first then regular terms, cheapest-monthly last
 * ordering left to the caller. Ineligible (below provider minimum) options are
 * returned flagged, not dropped — the UI shows them disabled with the minimum.
 */
export function financingOptionsCents(
  patientPortionCents: number,
  providers: readonly FinancingProvider[],
  settings: FinancingSettings | null,
): MonthlyOptionCents[] {
  const options: MonthlyOptionCents[] = [];
  for (const p of providers) {
    if (!providerEnabled(p, settings)) continue;
    const promoDisabled = settings?.providerOverrides[p.key]?.promoEnabled === false;
    const seen = new Set<number>();
    const push = (months: number, isPromo: boolean) => {
      if (months <= 0 || seen.has(months)) return;
      seen.add(months);
      const apr = effectiveApr(p, isPromo, settings);
      const monthlyCents = amortizeMonthlyCents(patientPortionCents, apr, months);
      const totalCents = monthlyCents * months;
      options.push({
        providerKey: p.key,
        providerLabel: p.label,
        months,
        apr,
        isPromo,
        monthlyCents,
        totalCents,
        interestCents: Math.max(0, totalCents - Math.round(patientPortionCents)),
        eligible: patientPortionCents >= p.minAmountCents,
        minAmountCents: p.minAmountCents,
      });
    };
    if (!promoDisabled) for (const months of p.promoTerms) push(months, true);
    for (const months of p.terms) push(months, false);
  }
  return options;
}

export interface CashDiscountCents {
  enabled: boolean;
  percent: number;
  discountedCents: number;
  savingsCents: number;
}

/**
 * Pay-in-full cash discount from server config (financing_config section).
 * Replaces the legacy hardcoded 5% — when the office hasn't enabled it, the
 * UI shows no discount line at all.
 */
export function cashDiscountCents(
  patientPortionCents: number,
  config: LibraryFinancingConfig | null,
): CashDiscountCents {
  const rounded = Math.round(patientPortionCents);
  if (!config?.cashDiscountEnabled) {
    return { enabled: false, percent: 0, discountedCents: rounded, savingsCents: 0 };
  }
  const savingsCents = Math.round((rounded * config.cashDiscountPercent) / 100);
  return {
    enabled: true,
    percent: config.cashDiscountPercent,
    discountedCents: rounded - savingsCents,
    savingsCents,
  };
}

/**
 * The case total the patient is asked to invest: the sum of per-item
 * patientPortionCents when itemized, else the case-level caseValueCents.
 */
export function casePatientPortionCents(c: Pick<TcCase, "phases" | "caseValueCents">): number {
  const itemized = c.phases.reduce(
    (sum, p) => sum + p.items.reduce((s, i) => s + i.patientPortionCents, 0),
    0,
  );
  return itemized > 0 ? itemized : c.caseValueCents;
}

/**
 * The 2–4 monthly options worth showing a patient: eligible only, promo terms
 * first, then cheapest monthly payment.
 */
export function pickPresentationOptions(options: MonthlyOptionCents[]): MonthlyOptionCents[] {
  return options
    .filter((o) => o.eligible && o.monthlyCents > 0)
    .sort((a, b) => {
      if (a.isPromo !== b.isPromo) return a.isPromo ? -1 : 1;
      return a.monthlyCents - b.monthlyCents;
    })
    .slice(0, 4);
}

/** Patient-facing display text for an item: patientDescription over the clinical name. */
export function itemPatientText(item: Pick<TcCaseItem, "patientDescription" | "procedureName">): string {
  const desc = item.patientDescription.trim();
  return desc || item.procedureName;
}
