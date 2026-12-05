/**
 * CB-P1 — the patient's TREATMENT PLAN PAGE: its frozen snapshot, the one
 * function that builds it, and the one function that draws it.
 *
 * A treatment coordinator builds the consult (CB-1, CB-T), then SENDS the
 * patient a secure link. Sending FREEZES what the patient will see into a
 * snapshot (tc_plan_pages.content, tenant migration 1797000000000): the
 * personal note, the chosen approved content blocks' wording as of the send,
 * the plan lines in patient wording with fee / insurance estimate / patient
 * portion, the chosen monthly options with their computed amounts and the
 * pay-in-full figure, the chosen consented real-result gallery ids, the next
 * step, and the date the estimate is valid until. A later edit of the consult,
 * the case, the content library or the office's financing setup does NOT
 * change a page that was sent: the patient sees what the coordinator sent.
 *
 * WHAT NEVER ENTERS THE SNAPSHOT: the presenter notes (private to the
 * presenter), a gallery case's `title` (legacy titles embed patient names),
 * the patient's name, PatNum, phone or address, and anything not switched
 * on in the builder. TcPlanPageContent is strict: a snapshot carrying any
 * other key does not parse.
 *
 * (CB-P2, Beau's ruling 12/05) "WHAT WE FOUND" — the consult's findings (the
 * coordinator's patient-wording text and the teeth, exactly as the builder
 * stores and shows them) — enters the snapshot when the builder's "What we
 * found" section is on and there is at least one finding. The key is
 * OPTIONAL: a version sent before CB-P2 has no `findings` and still parses
 * and draws byte for byte as it did; an empty list is no key at all, never
 * an empty section.
 *
 * (CB-P2) THE OFFICE LOGO is not in the snapshot. The renderer takes an
 * optional `logoSrc` (the public page's own same-origin logo route, which
 * serves the office's CURRENT logo); without one the header is byte for byte
 * what it was.
 *
 * ONE BUILDER (buildPlanPageContent) — the server's send and the server's
 * preview both call it, with the same inputs. ONE RENDERER
 * (renderPlanPageDocument) — the public page (routes/planPageWebhooks.js) and
 * the coordinator's preview both draw the snapshot with it, so the preview
 * is the page. In the preview the photos are labelled boxes (the preview has
 * no patient session to serve them through); everything else is identical.
 *
 * Money: shared/tc/planMoney.ts, the deck's own math. Plain text only: every
 * value is escaped; nothing here emits a script, a style attribute from data,
 * or a URL other than the page's own image route, a tel: link and a video
 * link whose host passed videoUrlProblem (YouTube / Vimeo, https).
 */
import { z } from "zod";
import {
  CONSULT_BLOCKS_MAX,
  CONSULT_IF_WE_WAIT_NOTE,
  CONSULT_PERSONAL_NOTE_MAX,
  CONSULT_VIDEO_HOSTS,
  consultBlockFits,
  paragraphsOf,
  sha256Hex,
  videoUrlProblem,
  type ConsultCaseType,
  type TcConsultBlock,
} from "./consultContent";
import {
  CONSULT_FINANCING_MAX,
  CONSULT_FINDINGS_MAX,
  CONSULT_GALLERY_PICKS_MAX,
  TcConsultFinding,
  CONSULT_NEXT_STEP_MAX,
  type LibraryFinancingConfig,
  type LibraryFinancingProvider,
  type LibraryFinancingSettings,
  type TcCase,
  type TcConsultFinancingChoice,
} from "./contract";
import {
  casePatientPortionCents,
  cashDiscountCents,
  financingOptionsCents,
  itemPatientText,
} from "./planMoney";
import { teethText } from "../hyg/teeth";

// ── Fixed values ────────────────────────────────────────────────────────────

/** How long a sent link (and its estimate) is valid: the coordinator picks 7–90 days. */
export const PLAN_PAGE_EXPIRY_DAYS_DEFAULT = 30;
export const PLAN_PAGE_EXPIRY_DAYS_MIN = 7;
export const PLAN_PAGE_EXPIRY_DAYS_MAX = 90;
/** The choices the send panel offers (any whole number in range is accepted). */
export const PLAN_PAGE_EXPIRY_CHOICES = [7, 14, 30, 60, 90] as const;

/** How many sent versions the status list returns (newest first). */
export const PLAN_PAGE_HISTORY_MAX = 10;

/** The public path the link opens (routes/planPageWebhooks.js, mounted in server.js). */
export const PLAN_PAGE_PUBLIC_PATH = "/api/webhooks/plan-page";

/** Under "Your investment": the figures are estimates. */
export const PLAN_PAGE_ESTIMATE_NOTE =
  "These figures are estimates, not a guarantee of insurance payment. Your insurance decides what it pays.";

/** Next to a video link: it leaves the page ({host} is YouTube or Vimeo). */
export const PLAN_PAGE_VIDEO_NOTE = "The video opens on {host}, outside this page.";

/**
 * Sending moves a case to Presented only from these EARLIER stages (the order
 * of CaseStatus). A case at Presented or past it — or in nurture, lost or any
 * terminal status — is never moved, so a send never moves a case backwards.
 */
export const PLAN_PAGE_PRESENTS_FROM = ["hygiene_review", "diagnosed", "pending_tc", "pending_pt"] as const;

/** Where a sent page stands, for the coordinator. */
export const PLAN_PAGE_STATES = ["live", "expired", "revoked", "superseded"] as const;
export const PlanPageState = z.enum(PLAN_PAGE_STATES);
export type PlanPageState = z.infer<typeof PlanPageState>;

/** Why a page stopped working before it expired: a person pressed Revoke, or a re-send replaced it. */
export const PLAN_PAGE_REVOKE_REASONS = ["revoked", "superseded"] as const;
export const PlanPageRevokeReason = z.enum(PLAN_PAGE_REVOKE_REASONS);
export type PlanPageRevokeReason = z.infer<typeof PlanPageRevokeReason>;

/**
 * Refusal codes the plan page routes send (each with its HTTP status). The
 * client shows the server's sentence; adding one is a contract change.
 */
export const TC_PLAN_PAGE_ERROR_CODES = [
  "PLAN_PAGE_DISABLED", // 409 — the office's tc_plan_page_enabled switch is off
  "PLAN_PAGE_NO_CONSULT", // 400 — the consult was never saved
  "PLAN_PAGE_CONSULT_CHANGED", // 409 — the consult was saved since the panel loaded it (preview again)
  "PLAN_PAGE_BLOCK_UNUSABLE", // 400 — a chosen content block is no longer usable
  "PLAN_PAGE_GALLERY_UNUSABLE", // 400 — a picked gallery case is no longer presentable
  "PLAN_PAGE_UNPRICED_ITEM", // 400 — the plan has an item with no fee
  "PLAN_PAGE_FINANCING_UNAVAILABLE", // 400 — a chosen monthly option is no longer offered
  "PLAN_PAGE_NO_EMAIL", // 400 — no usable patient email address
  "PLAN_PAGE_EMAIL_OPTED_OUT", // 409 — the address unsubscribed from the office's email
  "PLAN_PAGE_EMAIL_UNAVAILABLE", // 503 — email cannot go out from this office right now
  "PLAN_PAGE_EMAIL_FAILED", // 502 — the email service did not take it; nothing was saved
  // CB-P1 fix round 1:
  "RECIPIENT_CONFIRM_REQUIRED", // 409 — the address differs from the case's; confirm it (confirmRecipient: true)
  "PLAN_CHANGED_SINCE_PREVIEW", // 409 — what a send would freeze is not what was previewed; preview again
] as const;
export type TcPlanPageErrorCode = (typeof TC_PLAN_PAGE_ERROR_CODES)[number];

/** The same codes by name, so the server never spells one by hand. */
export const TC_PLAN_PAGE_ERROR: { readonly [K in TcPlanPageErrorCode]: K } = {
  PLAN_PAGE_DISABLED: "PLAN_PAGE_DISABLED",
  PLAN_PAGE_NO_CONSULT: "PLAN_PAGE_NO_CONSULT",
  PLAN_PAGE_CONSULT_CHANGED: "PLAN_PAGE_CONSULT_CHANGED",
  PLAN_PAGE_BLOCK_UNUSABLE: "PLAN_PAGE_BLOCK_UNUSABLE",
  PLAN_PAGE_GALLERY_UNUSABLE: "PLAN_PAGE_GALLERY_UNUSABLE",
  PLAN_PAGE_UNPRICED_ITEM: "PLAN_PAGE_UNPRICED_ITEM",
  PLAN_PAGE_FINANCING_UNAVAILABLE: "PLAN_PAGE_FINANCING_UNAVAILABLE",
  PLAN_PAGE_NO_EMAIL: "PLAN_PAGE_NO_EMAIL",
  PLAN_PAGE_EMAIL_OPTED_OUT: "PLAN_PAGE_EMAIL_OPTED_OUT",
  PLAN_PAGE_EMAIL_UNAVAILABLE: "PLAN_PAGE_EMAIL_UNAVAILABLE",
  PLAN_PAGE_EMAIL_FAILED: "PLAN_PAGE_EMAIL_FAILED",
  RECIPIENT_CONFIRM_REQUIRED: "RECIPIENT_CONFIRM_REQUIRED",
  PLAN_CHANGED_SINCE_PREVIEW: "PLAN_CHANGED_SINCE_PREVIEW",
};

/**
 * (Fix round 1) The audit slug a refusal is recorded under (audit_log.prior_state,
 * slug-only by CHECK): the code, lower-cased, without its PLAN_PAGE_ prefix.
 */
export function planPageRefusalSlug(code: TcPlanPageErrorCode): string {
  return code.toLowerCase().replace(/^plan_page_/, "");
}

// ── The snapshot ────────────────────────────────────────────────────────────

const Text = (max: number) => z.string().max(max);
const NonNegInt = z.number().int().min(0);
const Iso = z.string().datetime({ offset: true });
const Uuid = z.string().uuid();

const PlanTextBlock = z
  .object({
    title: Text(200),
    paragraphs: z.array(Text(1200)).max(8),
  })
  .strict();

/**
 * (Fix round 1) The url must pass the content library's own video rule
 * (https, YouTube / Vimeo hosts, exactly as parsed): a snapshot carrying any
 * other link does not parse, so it is never drawn.
 */
const PlanVideo = z
  .object({
    url: Text(300).refine((u) => videoUrlProblem(u) === null, "Not an allowed video link"),
    host: Text(60),
  })
  .strict();

const PlanWaitBlock = z
  .object({
    condition: Text(100),
    stages: z.array(z.object({ label: Text(60), sentence: Text(300) }).strict()).max(4),
    note: Text(400),
  })
  .strict();

const PlanLine = z
  .object({
    text: Text(2000),
    tooth: Text(60),
    feeCents: NonNegInt,
    insuranceEstCents: NonNegInt,
    patientPortionCents: NonNegInt,
  })
  .strict();

const PlanOption = z
  .object({
    providerLabel: Text(80),
    months: z.number().int().min(1).max(120),
    apr: z.number().min(0).max(100),
    isPromo: z.boolean(),
    monthlyCents: NonNegInt,
  })
  .strict();

/**
 * What the patient sees, frozen at send (tc_plan_pages.content). STRICT: an
 * unknown key (presenter notes, a gallery title, a name) is a parse failure.
 */
export const TcPlanPageContent = z
  .object({
    schemaVersion: z.literal(1),
    office: z.object({ name: Text(200), phone: Text(60).nullable() }).strict(),
    personalNote: Text(CONSULT_PERSONAL_NOTE_MAX),
    welcome: PlanTextBlock.nullable(),
    education: PlanTextBlock.extend({ video: PlanVideo.nullable() }).strict().nullable(),
    plan: z
      .object({
        phases: z.array(z.object({ name: Text(200), lines: z.array(PlanLine).max(100) }).strict()).max(50),
        totals: z
          .object({ feeCents: NonNegInt, insuranceEstCents: NonNegInt, patientPortionCents: NonNegInt })
          .strict(),
      })
      .strict()
      .nullable(),
    investment: z
      .object({
        patientPortionCents: NonNegInt,
        options: z.array(PlanOption).max(CONSULT_FINANCING_MAX),
        payInFull: z
          .object({ cents: NonNegInt, savingsCents: NonNegInt, discountPercent: z.number().min(0).max(100) })
          .strict()
          .nullable(),
      })
      .strict()
      .nullable(),
    ifWeWait: z.array(PlanWaitBlock).max(CONSULT_BLOCKS_MAX),
    gallery: z
      .array(z.object({ galleryId: Uuid, category: Text(200), description: Text(4000) }).strict())
      .max(CONSULT_GALLERY_PICKS_MAX),
    nextSteps: z.object({ block: PlanTextBlock.nullable(), line: Text(CONSULT_NEXT_STEP_MAX) }).strict().nullable(),
    /**
     * (CB-P2) "What we found": the consult's findings, each the builder's own
     * shape and rules (TcConsultFinding: 1–300 characters, the teeth). Absent
     * on a snapshot sent before CB-P2, and absent (never empty) when the
     * section is off or has no finding.
     */
    findings: z.array(TcConsultFinding).min(1).max(CONSULT_FINDINGS_MAX).optional(),
    /** The estimate (and the link) is valid until this instant. */
    expiresAt: Iso,
  })
  .strict();
export type TcPlanPageContent = z.infer<typeof TcPlanPageContent>;

// ── The builder ─────────────────────────────────────────────────────────────

/** The consult as STORED (not narrowed by a read): what the coordinator chose. */
export interface PlanPageConsultInput {
  version: number;
  sectionsOn: readonly string[];
  caseType: string | null;
  personalNote: string;
  /** (CB-P2) The findings as stored; absent reads as none. */
  findings?: readonly TcConsultFinding[];
  blocks: readonly string[];
  galleryPicks: readonly string[];
  financingChoices: readonly TcConsultFinancingChoice[];
  showPayInFull: boolean;
  nextStep: string;
}

/** One picked gallery case of THIS office, with whether it may be presented now. */
export interface PlanPageGalleryInput {
  galleryId: string;
  category: string;
  description: string;
  /** A real result (not a smile simulation) with consent on file. */
  presentable: boolean;
}

export interface PlanPageBuildInput {
  consult: PlanPageConsultInput | null;
  tcCase: Pick<TcCase, "phases" | "caseValueCents">;
  /** The office's merged content library (effectiveConsultLibrary). */
  library: readonly TcConsultBlock[];
  /** The picked gallery cases found in this office (a missing pick is not here). */
  gallery: readonly PlanPageGalleryInput[];
  financing: {
    providers: readonly z.infer<typeof LibraryFinancingProvider>[];
    settings: z.infer<typeof LibraryFinancingSettings> | null;
    config: LibraryFinancingConfig | null;
  };
  office: { name: string; phone: string | null };
  expiresAt: string;
}

export type PlanPageBuildResult =
  | { ok: true; content: TcPlanPageContent }
  | { ok: false; code: TcPlanPageErrorCode; error: string };

function refuse(code: TcPlanPageErrorCode, error: string): PlanPageBuildResult {
  return { ok: false, code, error };
}

/** The video's host, when it is one of the allowed hosts; else null (the link is left out). */
function videoOf(raw: string | null | undefined): { url: string; host: string } | null {
  if (!raw || videoUrlProblem(raw) !== null) return null;
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!(CONSULT_VIDEO_HOSTS as readonly string[]).includes(host)) return null;
  return { url: raw, host: host.includes("vimeo") ? "Vimeo" : "YouTube" };
}

/**
 * Build the snapshot from what the coordinator chose. Pure. Refuses (a named
 * code and a sentence) rather than leaving something out silently:
 *   - no saved consult                              PLAN_PAGE_NO_CONSULT
 *   - a chosen block not usable now                 PLAN_PAGE_BLOCK_UNUSABLE
 *   - a picked gallery case not presentable now     PLAN_PAGE_GALLERY_UNUSABLE
 *   - plan or investment shown with a $0 item       PLAN_PAGE_UNPRICED_ITEM
 *   - a chosen monthly option no longer offered     PLAN_PAGE_FINANCING_UNAVAILABLE
 * Only sections switched on in the builder enter the snapshot.
 */
export function buildPlanPageContent(input: PlanPageBuildInput): PlanPageBuildResult {
  const consult = input.consult;
  if (!consult || consult.version < 1) {
    return refuse("PLAN_PAGE_NO_CONSULT", "Save the consult in the builder before sending it to the patient.");
  }
  const on = new Set(consult.sectionsOn);

  // Every chosen block must be usable NOW (approved current wording, enabled,
  // fitting the case type) — a block that stopped being usable is a refusal,
  // never a silent drop from what the patient was going to read.
  const byKey = new Map(input.library.map((b) => [b.key, b]));
  const chosen: TcConsultBlock[] = [];
  for (const key of consult.blocks) {
    const b = byKey.get(key);
    const fits = b && consult.caseType ? consultBlockFits(b, consult.caseType as ConsultCaseType) : false;
    if (!b || !b.usable || !b.content || !fits) {
      return refuse(
        "PLAN_PAGE_BLOCK_UNUSABLE",
        "A content block in this consult can no longer be used (its wording is not approved, it was disabled, or it does not fit the case type). Open the builder, swap or remove it, then send.",
      );
    }
    chosen.push(b);
  }
  const blocksOf = (kind: TcConsultBlock["kind"]) => chosen.filter((b) => b.kind === kind);
  const textBlock = (b: TcConsultBlock | undefined) => {
    if (!b || !b.content || b.content.kind === "if_we_wait") return null;
    return { title: b.content.title, paragraphs: paragraphsOf(b.content.body) };
  };

  const phases = input.tcCase.phases;
  const showsMoney = on.has("plan") || on.has("investment");
  if (showsMoney && phases.some((p) => p.items.some((i) => i.feeCents === 0))) {
    return refuse(
      "PLAN_PAGE_UNPRICED_ITEM",
      "The plan has a procedure with no fee. Price every procedure on the case (or switch off Your plan and Your investment), then send.",
    );
  }

  let gallery: TcPlanPageContent["gallery"] = [];
  if (on.has("patients_like_you")) {
    const found = new Map(input.gallery.map((g) => [g.galleryId, g]));
    for (const id of consult.galleryPicks) {
      const g = found.get(id);
      if (!g || !g.presentable) {
        return refuse(
          "PLAN_PAGE_GALLERY_UNUSABLE",
          "A picked before-and-after case can no longer be shown (consent was removed, or it was deleted). Open Patients like you, remove it, then send.",
        );
      }
    }
    gallery = consult.galleryPicks.map((id) => {
      const g = found.get(id) as PlanPageGalleryInput;
      return { galleryId: id, category: g.category, description: g.description };
    });
  }

  let investment: TcPlanPageContent["investment"] = null;
  if (on.has("investment")) {
    const portion = casePatientPortionCents(input.tcCase);
    const all = financingOptionsCents(portion, input.financing.providers, input.financing.settings);
    const options: z.infer<typeof PlanOption>[] = [];
    for (const c of consult.financingChoices) {
      const o = all.find((x) => x.providerKey === c.providerKey && x.months === c.termMonths);
      if (!o || !o.eligible || o.monthlyCents <= 0) {
        return refuse(
          "PLAN_PAGE_FINANCING_UNAVAILABLE",
          "A chosen monthly option is no longer offered for this amount. Open Your investment, choose again, then send.",
        );
      }
      options.push({
        providerLabel: o.providerLabel,
        months: o.months,
        apr: o.apr,
        isPromo: o.isPromo,
        monthlyCents: o.monthlyCents,
      });
    }
    // The deck's order: special terms first, then the smallest monthly.
    options.sort((a, b) => (a.isPromo !== b.isPromo ? (a.isPromo ? -1 : 1) : a.monthlyCents - b.monthlyCents));
    const cash = cashDiscountCents(portion, input.financing.config);
    investment = {
      patientPortionCents: Math.max(0, Math.round(portion)),
      options,
      payInFull: consult.showPayInFull
        ? { cents: cash.discountedCents, savingsCents: cash.savingsCents, discountPercent: cash.percent }
        : null,
    };
  }

  let plan: TcPlanPageContent["plan"] = null;
  if (on.has("plan")) {
    const outPhases = phases
      .filter((p) => p.items.length > 0)
      .map((p) => ({
        name: p.name,
        lines: p.items.map((i) => ({
          text: itemPatientText(i),
          tooth: i.tooth,
          feeCents: i.feeCents,
          insuranceEstCents: i.insuranceEstCents,
          patientPortionCents: i.patientPortionCents,
        })),
      }));
    const sum = (f: (l: { feeCents: number; insuranceEstCents: number; patientPortionCents: number }) => number) =>
      outPhases.reduce((s, p) => s + p.lines.reduce((t, l) => t + f(l), 0), 0);
    plan = {
      phases: outPhases,
      totals: {
        feeCents: sum((l) => l.feeCents),
        insuranceEstCents: sum((l) => l.insuranceEstCents),
        patientPortionCents: sum((l) => l.patientPortionCents),
      },
    };
  }

  const edu = blocksOf("education")[0];
  const education =
    on.has("education") && edu && edu.content && edu.content.kind === "education"
      ? {
          title: edu.content.title,
          paragraphs: paragraphsOf(edu.content.body),
          video: videoOf(edu.content.videoUrl),
        }
      : null;

  const ifWeWait = on.has("wait")
    ? blocksOf("if_we_wait").flatMap((b) =>
        b.content && b.content.kind === "if_we_wait"
          ? [
              {
                condition: b.content.condition,
                stages: b.content.stages.map((s) => ({ label: s.label, sentence: s.sentence })),
                note: CONSULT_IF_WE_WAIT_NOTE,
              },
            ]
          : [],
      )
    : [];

  // (CB-P2) What we found: only with its section on, and only when there is
  // one. No finding → no key (a snapshot without findings is what CB-P1 froze).
  const findings = on.has("found")
    ? (consult.findings ?? []).map((f) => ({ text: f.text, teeth: [...f.teeth] }))
    : [];

  const nextBlock = on.has("next_step") ? textBlock(blocksOf("next_steps")[0]) : null;
  const nextLine = on.has("next_step") ? consult.nextStep.trim() : "";

  const content = {
    schemaVersion: 1 as const,
    office: { name: input.office.name, phone: input.office.phone },
    personalNote: consult.personalNote.trim(),
    welcome: on.has("intro") ? textBlock(blocksOf("intro")[0]) : null,
    education,
    plan,
    investment,
    ifWeWait,
    gallery,
    nextSteps: nextBlock || nextLine ? { block: nextBlock, line: nextLine } : null,
    ...(findings.length ? { findings } : {}),
    expiresAt: input.expiresAt,
  };
  return { ok: true, content: TcPlanPageContent.parse(content) };
}

// ── Drawing it ──────────────────────────────────────────────────────────────

/** Escape text for HTML (element content and quoted attribute values). */
export function planPageEscape(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
const esc = planPageEscape;

const usdExact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** "$1,234.56". */
export function planPageMoney(cents: number): string {
  return usdExact.format(Math.round(cents) / 100);
}

/** "$123" — the monthly headline is "about" a whole dollar amount. */
export function planPageMonthly(cents: number): string {
  return usdWhole.format(Math.round(cents) / 100);
}

/** "January 4, 2027", in the offices' time zone (both are Central). */
export function planPageDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleDateString("en-US", {
    timeZone: "America/Chicago",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** The page's styles: mobile first, readable at 320px, no web font, no external anything. */
export const PLAN_PAGE_CSS =
  "*{box-sizing:border-box}" +
  'body{margin:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#0f172a;font-size:16px;line-height:1.55;overflow-wrap:anywhere}' +
  "main{max-width:640px;margin:0 auto;padding:20px 16px 40px;background:#fff;min-height:100vh}" +
  "@media (min-width:680px){main{margin:32px auto;border-radius:12px;min-height:0;padding:32px}}" +
  "h1{font-size:24px;line-height:1.25;margin:4px 0 16px}h2{font-size:19px;margin:0 0 10px}h3{font-size:16px;margin:16px 0 6px}" +
  "p{margin:0 0 12px}section{margin:0 0 24px;padding:0 0 4px}.office{color:#475569;font-size:14px;margin:0}" +
  ".note{background:#f8fafc;border-left:4px solid #0f766e;border-radius:6px;padding:12px 14px;white-space:pre-wrap}" +
  ".muted{color:#475569;font-size:14px}.lines{list-style:none;padding:0;margin:0}" +
  ".lines li{border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin:0 0 10px}" +
  ".line-name{font-weight:600;margin:0 0 6px}.tooth{font-weight:400;color:#475569;font-size:14px}" +
  ".money{display:grid;grid-template-columns:1fr auto;gap:2px 12px;font-size:14px;margin:0}.money dt{color:#475569}.money dd{margin:0;text-align:right}" +
  ".money .yours{font-weight:700;color:#0f172a}.totals{border-top:2px solid #0f172a;padding-top:10px}" +
  ".headline{font-size:34px;font-weight:800;line-height:1.15;margin:4px 0 4px;color:#0f766e}" +
  ".options{list-style:none;padding:0;margin:8px 0 12px}.options li{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:0 0 8px}" +
  ".total{font-size:18px;font-weight:700;margin:12px 0 6px}.payfull{border:2px solid #16a34a;border-radius:8px;padding:10px 12px;margin:10px 0}" +
  ".stages{padding-left:20px;margin:0 0 8px}.stages li{margin:0 0 6px}" +
  ".pair{margin:0 0 18px}.imgs{display:grid;grid-template-columns:1fr 1fr;gap:8px}" +
  ".imgs img,.ph{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px;background:#e2e8f0;display:block}" +
  ".ph{display:flex;align-items:center;justify-content:center;color:#475569;font-size:13px;text-align:center;padding:6px}" +
  ".cap{font-size:13px;color:#475569;margin:4px 0 0}" +
  ".valid{border-top:1px solid #e2e8f0;padding-top:16px}a{color:#1d4ed8}" +
  "label{display:block;font-size:15px;margin:0 0 6px}input[type=text]{font-size:20px;letter-spacing:4px;padding:10px;width:100%;max-width:220px;margin:0 0 14px;border:1px solid #cbd5e1;border-radius:6px}" +
  "button{font-size:16px;padding:12px 20px;border:0;border-radius:8px;background:#0f172a;color:#fff;cursor:pointer;width:100%;max-width:320px}" +
  "button.secondary{background:#e2e8f0;color:#0f172a}form{margin:0 0 14px}.err{color:#b91c1c}.ok{color:#166534}" +
  "footer{margin-top:28px;font-size:12px;color:#64748b}";

/**
 * The whole HTML document for a page shell: `<main>` with `inner`. Used for
 * every page the public router draws (plan, code, neutral) so they share one
 * look. No script, no external stylesheet, no web font.
 */
export function planPageShell(title: string, inner: string): string {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow">' +
    `<title>${esc(title)}</title><style>${PLAN_PAGE_CSS}</style></head><body><main>${inner}</main></body></html>`
  );
}

function paragraphs(list: readonly string[]): string {
  return list.map((p) => `<p>${esc(p)}</p>`).join("");
}

function telHref(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 7 ? `tel:${digits}` : null;
}

/**
 * How a before/after photo is drawn: the src of the page's own image route,
 * or null for a labelled box (the coordinator's preview).
 */
export type PlanPageImageSrc = (galleryId: string, side: "before" | "after") => string | null;

/**
 * (CB-P2) The logo's own scoped style, emitted only with a logo so the page's
 * stylesheet (PLAN_PAGE_CSS) — and every page without a logo — is unchanged.
 * Capped by CSS whatever the image's own size.
 */
export const PLAN_PAGE_LOGO_CSS =
  ".logo{display:block;max-width:220px;max-height:80px;width:auto;height:auto;margin:0 0 10px;object-fit:contain}";

/** (CB-P2) "tooth #30" / "teeth #3, #14" / "" — the builder's own tooth names. */
function findingTeeth(teeth: readonly number[]): string {
  if (!teeth.length) return "";
  return `${teeth.length === 1 ? "tooth" : "teeth"} ${teethText(teeth)}`;
}

/**
 * Draw the snapshot: the sections in the page's order, each escaped.
 * `after` is trusted HTML the caller adds at the end (the page's sign-out form).
 * (CB-P2) `logoSrc` is the same-origin src of the office's current logo; absent
 * or null, the header is exactly what it was.
 */
export function renderPlanPageDocument(
  content: TcPlanPageContent,
  { imageSrc, after = "", logoSrc = null }: { imageSrc: PlanPageImageSrc; after?: string; logoSrc?: string | null },
): string {
  const c = content;
  const parts: string[] = [];
  const logo = logoSrc
    ? `<style>${PLAN_PAGE_LOGO_CSS}</style><img class="logo" src="${esc(logoSrc)}" alt="">`
    : "";
  parts.push(
    `<header>${logo}<p class="office">${esc(c.office.name)}</p><h1>Your treatment plan</h1></header>`,
  );
  if (c.personalNote) parts.push(`<section class="note" data-section="note">${esc(c.personalNote)}</section>`);
  if (c.welcome) {
    parts.push(`<section data-section="welcome"><h2>${esc(c.welcome.title)}</h2>${paragraphs(c.welcome.paragraphs)}</section>`);
  }
  // (CB-P2) What we found — after the welcome, before the treatment, the plan and the fees.
  if (c.findings && c.findings.length) {
    parts.push(
      `<section data-section="found"><h2>What we found</h2><ul>` +
        c.findings
          .map((f) => {
            const teeth = findingTeeth(f.teeth);
            return `<li>${esc(f.text)}${teeth ? ` <span class="tooth">(${esc(teeth)})</span>` : ""}</li>`;
          })
          .join("") +
        "</ul></section>",
    );
  }
  if (c.education) {
    const v = c.education.video;
    parts.push(
      `<section data-section="education"><h2>About your treatment</h2><h3>${esc(c.education.title)}</h3>${paragraphs(c.education.paragraphs)}` +
        // The schema already refuses any other link; the renderer re-checks, so
        // it can never emit a non-allow-listed href whatever it is handed.
        (v && videoUrlProblem(v.url) === null
          ? `<p><a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">Watch a short video on ${esc(v.host)}</a></p>` +
            `<p class="muted">${esc(PLAN_PAGE_VIDEO_NOTE.replace("{host}", v.host))}</p>`
          : "") +
        "</section>",
    );
  }
  if (c.plan) {
    const phases = c.plan.phases
      .map(
        (p) =>
          `<h3>${esc(p.name)}</h3><ul class="lines">` +
          p.lines
            .map(
              (l) =>
                `<li><p class="line-name">${esc(l.text)}${l.tooth ? ` <span class="tooth">(tooth ${esc(l.tooth)})</span>` : ""}</p>` +
                `<dl class="money"><dt>Fee</dt><dd>${esc(planPageMoney(l.feeCents))}</dd>` +
                `<dt>Insurance estimate</dt><dd>${esc(planPageMoney(l.insuranceEstCents))}</dd>` +
                `<dt class="yours">Your portion</dt><dd class="yours">${esc(planPageMoney(l.patientPortionCents))}</dd></dl></li>`,
            )
            .join("") +
          "</ul>",
      )
      .join("");
    const t = c.plan.totals;
    parts.push(
      `<section data-section="plan"><h2>Your plan</h2>` +
        (c.plan.phases.length ? phases : '<p class="muted">We will go over your plan together.</p>') +
        `<dl class="money totals"><dt>Total fees</dt><dd>${esc(planPageMoney(t.feeCents))}</dd>` +
        `<dt>Insurance estimate</dt><dd>${esc(planPageMoney(t.insuranceEstCents))}</dd>` +
        `<dt class="yours">Your portion</dt><dd class="yours">${esc(planPageMoney(t.patientPortionCents))}</dd></dl></section>`,
    );
  }
  if (c.investment) {
    const inv = c.investment;
    const [first, ...rest] = inv.options;
    const termOf = (o: (typeof inv.options)[number]) =>
      `${o.months} months with ${o.providerLabel} · ${o.apr === 0 ? "0% interest" : `${o.apr}% APR`}`;
    parts.push(
      `<section data-section="investment"><h2>Your investment</h2>` +
        (first
          ? `<p class="headline">about ${esc(planPageMonthly(first.monthlyCents))}/month</p><p class="muted">${esc(termOf(first))}</p>` +
            (rest.length
              ? `<ul class="options">${rest
                  .map((o) => `<li>about ${esc(planPageMonthly(o.monthlyCents))}/month · ${esc(termOf(o))}</li>`)
                  .join("")}</ul>`
              : "")
          : "") +
        `<p class="total">Total for your plan: ${esc(planPageMoney(inv.patientPortionCents))}</p>` +
        (inv.payInFull
          ? `<p class="payfull">Pay in full: <strong>${esc(planPageMoney(inv.payInFull.cents))}</strong>` +
            (inv.payInFull.savingsCents > 0 ? ` · you save ${esc(planPageMoney(inv.payInFull.savingsCents))}` : "") +
            "</p>"
          : "") +
        `<p class="muted">${esc(PLAN_PAGE_ESTIMATE_NOTE)}</p></section>`,
    );
  }
  if (c.ifWeWait.length) {
    parts.push(
      `<section data-section="wait"><h2>If we wait</h2>` +
        c.ifWeWait
          .map(
            (w) =>
              `<h3>${esc(w.condition)}</h3><ol class="stages">${w.stages
                .map((s) => `<li><strong>${esc(s.label)}.</strong> ${esc(s.sentence)}</li>`)
                .join("")}</ol><p class="muted">${esc(w.note)}</p>`,
          )
          .join("") +
        "</section>",
    );
  }
  if (c.gallery.length) {
    const img = (id: string, side: "before" | "after") => {
      const src = imageSrc(id, side);
      const label = side === "before" ? "Before" : "After";
      return src
        ? `<img src="${esc(src)}" alt="${label}" loading="lazy">`
        : `<div class="ph" role="img" aria-label="${label} photo">${label} photo</div>`;
    };
    parts.push(
      `<section data-section="gallery"><h2>Patients like you</h2>` +
        c.gallery
          .map(
            (g) =>
              `<figure class="pair"><div class="imgs">${img(g.galleryId, "before")}${img(g.galleryId, "after")}</div>` +
              `<figcaption class="cap">${esc([g.category, g.description].filter(Boolean).join(" — "))}</figcaption></figure>`,
          )
          .join("") +
        "</section>",
    );
  }
  if (c.nextSteps) {
    const n = c.nextSteps;
    parts.push(
      `<section data-section="next"><h2>Next steps</h2>` +
        (n.block ? `<h3>${esc(n.block.title)}</h3>${paragraphs(n.block.paragraphs)}` : "") +
        (n.line ? `<p>${esc(n.line)}</p>` : "") +
        "</section>",
    );
  }
  const tel = c.office.phone ? telHref(c.office.phone) : null;
  parts.push(
    `<section class="valid" data-section="valid"><p>This estimate is valid until ${esc(planPageDate(c.expiresAt))}.</p>` +
      (c.office.phone
        ? `<p>Questions? Call ${esc(c.office.name)} at ${tel ? `<a href="${esc(tel)}">${esc(c.office.phone)}</a>` : esc(c.office.phone)}.</p>`
        : "") +
      "</section>",
  );
  parts.push(after);
  return planPageShell(`Your treatment plan — ${c.office.name}`, parts.join(""));
}

// ── The coordinator's side ──────────────────────────────────────────────────

/** A snapshot's content hash (see planPageContentHash). */
const ContentHash = z.string().regex(/^[0-9a-f]{64}$/, "Not a content hash");

/**
 * POST …/plan-pages/send — the address (corrected only for a typo), the
 * expiry, the consult version previewed and (fix round 1) the hash of the
 * snapshot the preview showed. An address that differs from the case's needs
 * `confirmRecipient: true`.
 */
export const TcPlanPageSendRequest = z
  .object({
    recipient: z.string().trim().min(3).max(320),
    expiryDays: z.number().int().min(PLAN_PAGE_EXPIRY_DAYS_MIN).max(PLAN_PAGE_EXPIRY_DAYS_MAX),
    consultVersion: z.number().int().min(1),
    previewHash: ContentHash,
    confirmRecipient: z.boolean().optional(),
  })
  .strict();
export type TcPlanPageSendRequest = z.infer<typeof TcPlanPageSendRequest>;

/** POST …/plan-pages/preview — what a send with these choices would freeze. */
export const TcPlanPagePreviewRequest = z
  .object({
    expiryDays: z.number().int().min(PLAN_PAGE_EXPIRY_DAYS_MIN).max(PLAN_PAGE_EXPIRY_DAYS_MAX),
    consultVersion: z.number().int().min(1),
  })
  .strict();
export type TcPlanPagePreviewRequest = z.infer<typeof TcPlanPagePreviewRequest>;

/** One sent version, as the coordinator sees it. No token, no snapshot. */
export const TcPlanPageSummary = z
  .object({
    pageId: Uuid,
    version: z.number().int().min(1),
    recipient: Text(320),
    sentAt: Iso,
    sentBy: Text(320),
    expiresAt: Iso,
    revokedAt: Iso.nullable(),
    revokedBy: Text(320).nullable(),
    revokeReason: PlanPageRevokeReason.nullable(),
    firstViewedAt: Iso.nullable(),
    lastViewedAt: Iso.nullable(),
    viewCount: NonNegInt,
    state: PlanPageState,
  })
  .strict();
export type TcPlanPageSummary = z.infer<typeof TcPlanPageSummary>;

/**
 * (CB-A) The preferred-time choices on "Request my appointment". Slugs are
 * stored (tc_plan_page_acceptances.preferred_times, CHECKed to this list by
 * tenant migration 1797100000000); the labels are what the patient and the TC
 * read.
 */
export const PLAN_ACCEPT_TIMES = ["mornings", "afternoons", "early_week", "late_week"] as const;
export const PlanAcceptTime = z.enum(PLAN_ACCEPT_TIMES);
export type PlanAcceptTime = z.infer<typeof PlanAcceptTime>;
export const PLAN_ACCEPT_TIME_LABELS: Record<PlanAcceptTime, string> = {
  mornings: "Mornings",
  afternoons: "Afternoons",
  early_week: "Early in the week",
  late_week: "Later in the week",
};

/**
 * (CB-A) A patient's acceptance of ONE sent version, as the coordinator sees
 * it. Immutable once written. `typedName` and `note` are the patient's own
 * words: shown to the TC, never audited or logged.
 */
export const TcPlanPageAcceptanceSummary = z
  .object({
    acceptanceId: Uuid,
    version: z.number().int().min(1),
    acceptedAt: Iso,
    typedName: Text(120),
    deviceLabel: Text(80),
    preferredTimes: z.array(PlanAcceptTime).max(PLAN_ACCEPT_TIMES.length),
    note: Text(300),
    consentVersion: z.number().int().min(1),
    /** The status the case was in when the patient accepted. */
    caseStatusBefore: Text(40),
    /** Did the acceptance move the case to Accepted (false: it was already past it, or terminal). */
    caseMoved: z.boolean(),
  })
  .strict();
export type TcPlanPageAcceptanceSummary = z.infer<typeof TcPlanPageAcceptanceSummary>;

/** (CB-A) The two plan events a TC may file a ready-made chart note for (review-then-send, AT-2). */
export const PLAN_CHART_EVENTS = ["sent", "accepted"] as const;
export const PlanChartEvent = z.enum(PLAN_CHART_EVENTS);
export type PlanChartEvent = z.infer<typeof PlanChartEvent>;

/** (CB-A) A chart-note item made for one plan event: the activity item id the "Log to chart" dialog opens. */
export const TcPlanChartItem = z
  .object({
    itemId: z.string().regex(/^case_event:[0-9a-f-]{36}$/),
    /** Already written to the Open Dental chart through Log to chart. */
    onChart: z.boolean(),
  })
  .strict();
export type TcPlanChartItem = z.infer<typeof TcPlanChartItem>;

/** (CB-A) One sent version with its acceptance and its chart-note items. */
export const TcPlanPageVersion = TcPlanPageSummary.extend({
  acceptance: TcPlanPageAcceptanceSummary.nullable(),
  chartItems: z
    .object({ sent: TcPlanChartItem.nullable(), accepted: TcPlanChartItem.nullable() })
    .strict(),
}).strict();
export type TcPlanPageVersion = z.infer<typeof TcPlanPageVersion>;

/** GET …/plan-pages — the office's switch and the case's sent versions, newest first. */
export const TcPlanPageStatus = z
  .object({
    enabled: z.boolean(),
    /**
     * (CB-A) Whether "Accept this plan" is offered on this office's pages: the
     * tc_plan_accept_enabled switch, and approved financial-consent wording.
     */
    accept: z.object({ enabled: z.boolean(), consentApproved: z.boolean() }).strict(),
    pages: z.array(TcPlanPageVersion).max(PLAN_PAGE_HISTORY_MAX),
  })
  .strict();
export type TcPlanPageStatus = z.infer<typeof TcPlanPageStatus>;

/** JSON with every object's keys sorted: one string for one value, whatever the key order. */
function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

/**
 * (Fix round 1) The hash of what a snapshot SHOWS — everything but its
 * expiry instant, which moves with the clock between a preview and a send
 * (the expiry DAYS are compared separately: they are in the request). Equal
 * hashes = the patient would see what the coordinator previewed. Pure.
 */
export function planPageContentHash(content: TcPlanPageContent): string {
  const { expiresAt: _expiresAt, ...shown } = content;
  return sha256Hex(canonicalJson(shown));
}

/** Is the typed address a different one from the case's (trimmed, case-insensitive)? Pure. */
export function planPageRecipientEdited(typed: string, onFile: string | null | undefined): boolean {
  return typed.trim().toLowerCase() !== String(onFile ?? "").trim().toLowerCase();
}

/** Where a sent page stands at `now`. Pure. */
export function planPageStateOf(
  row: { revokeReason: PlanPageRevokeReason | null; expiresAt: string },
  now: Date,
): PlanPageState {
  if (row.revokeReason) return row.revokeReason;
  return Date.parse(row.expiresAt) > now.getTime() ? "live" : "expired";
}

/** The link expiry for a send at `at`, `days` days later. */
export function planPageExpiresAt(at: Date, days: number): string {
  return new Date(at.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}
