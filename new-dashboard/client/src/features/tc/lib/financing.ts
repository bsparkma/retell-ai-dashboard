/**
 * Financing math — monthly-payment options computed from the server-owned
 * library config (financing_providers + financing_settings + financing_config
 * sections of tc_library_config). Replaces the legacy localStorage
 * financingSettings path and the hardcoded 9.99%/60mo estimate.
 *
 * All money in/out is integer CENTS. The amortization interior uses floats
 * (interest math), but results round to cents before leaving this module —
 * components never do float math.
 */
import type { LibraryFinancingConfig } from "@shared/tc/contract";

// CB-P1: the monthly options and the pay-in-full discount moved, unchanged, to
// shared/tc/planMoney.ts so the server builds the patient plan page's snapshot
// with the very same math. Re-exported here so every caller is unchanged.
export {
  amortizeMonthlyCents,
  cashDiscountCents,
  financingOptionsCents,
  type CashDiscountCents,
  type MonthlyOptionCents,
} from "@shared/tc/planMoney";

export interface ServiceFeeCents {
  enabled: boolean;
  percent: number;
  feeCents: number;
  totalWithFeeCents: number;
}

export function serviceFeeCents(
  patientPortionCents: number,
  config: Pick<LibraryFinancingConfig, "serviceFeeEnabled" | "serviceFeePercent"> | null,
): ServiceFeeCents {
  if (!config?.serviceFeeEnabled) {
    return { enabled: false, percent: 0, feeCents: 0, totalWithFeeCents: Math.round(patientPortionCents) };
  }
  const feeCents = Math.round((Math.round(patientPortionCents) * config.serviceFeePercent) / 100);
  return {
    enabled: true,
    percent: config.serviceFeePercent,
    feeCents,
    totalWithFeeCents: Math.round(patientPortionCents) + feeCents,
  };
}
