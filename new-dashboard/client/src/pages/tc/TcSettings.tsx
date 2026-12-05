/**
 * /admin/tc/settings — the TC Settings shell. (Was /tc/settings until SC-1;
 * that address now redirects here. Gate unchanged: tc.full.)
 *
 * This is DentaFlow's Settings ARRANGEMENT over the platform's existing
 * capabilities: a sticky left section nav with hash deep links
 * (/admin/tc/settings#pricing), the same eight sections in the same order — plus
 * Notifications (item 51), which DentaFlow never had, Email identity (R5c),
 * shown to admin and office only, Referrals (item 52), which appears only
 * while referrals is switched on for the office, and Consult content (CB-T),
 * the Consult Builder's content library, shown to the people who change it
 * (tc.consult_content: admin + office). Everyone else with tc.full reads the
 * same library at /tc/consult-content.
 *
 * What is behind each section is platform reality, not a port:
 *  - Pricing / Financing / Stages / Library reuse the existing office-library
 *    editors, which own the only write path to that data;
 *  - Practice is read-only from the tenant record;
 *  - Team, Integrations, and Data & Backup explain what the platform owns
 *    elsewhere and render no controls, rather than faking capabilities.
 *
 * Library data is per-office, so the office gate applies to the whole page.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import type { OfficeId } from "@shared/tc/contract";
import { Button } from "@/components/ui/button";
import {
  getLibrary,
  tcErrorMessage,
  type TcLibrary,
} from "@/features/tc/api";
import {
  TcOfficeGate,
  TcPageHeader,
  useTcOffice,
} from "@/features/tc/components/TcShell";
import { DataSection } from "@/features/tc/settings/DataSection";
import { IntegrationsSection } from "@/features/tc/settings/IntegrationsSection";
import {
  FinancingSection,
  LibraryListsSection,
  PricingSection,
  StagesSection,
} from "@/features/tc/settings/LibrarySections";
import { PracticeSection } from "@/features/tc/settings/PracticeSection";
import { TeamSection } from "@/features/tc/settings/TeamSection";
import { NotificationsSection } from "@/features/tc/settings/NotificationsSection";
import { PlanAcceptConsentCard } from "@/features/tc/settings/PlanAcceptConsentCard";
import { ReferralsSection } from "@/features/tc/settings/ReferralsSection";
import { EmailIdentitySection } from "@/features/tc/settings/EmailIdentitySection";
import { ProvidersSection } from "@/features/tc/settings/ProvidersSection";
import { ConsultContentSection } from "@/features/tc/settings/ConsultContentSection";
import { useAuth } from "@/contexts/AuthContext";
import { can } from "@/lib/permissions";
import { getReferralsStatus } from "@/features/tc/referrals/referralsApi";
import {
  DEFAULT_TC_SETTINGS_SECTION,
  TC_SETTINGS_SECTIONS,
  currentSectionFromLocation,
  sectionMeta,
  type TcSettingsSectionKey,
} from "@/features/tc/settings/sections";

export default function TcSettings() {
  const office = useTcOffice();
  if (!office) {
    return (
      <div className="p-6">
        <TcOfficeGate />
      </div>
    );
  }
  // Keyed by office so switching offices remounts the library editors with
  // fresh drafts — a half-typed fee must never follow you to another office.
  return <SettingsInner key={office} office={office} />;
}

function SettingsInner({ office }: { office: OfficeId }) {
  const [active, setActive] = useState<TcSettingsSectionKey>(() =>
    currentSectionFromLocation(),
  );
  const [library, setLibrary] = useState<TcLibrary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Item 52: referrals is dark per office. Until /status says it is on, the
  // Referrals section is not in the nav; a failed check reads as off.
  const [referralsOn, setReferralsOn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getReferralsStatus(office)
      .then((s) => {
        if (!cancelled) setReferralsOn(s.enabled);
      })
      .catch(() => {
        if (!cancelled) setReferralsOn(false);
      });
    return () => {
      cancelled = true;
    };
  }, [office]);

  // R5c: a section that needs an action is shown only to a caller who holds it.
  const auth = useAuth();
  const permissions = auth.status === "authenticated" ? auth.user.permissions : undefined;
  const sections = TC_SETTINGS_SECTIONS.filter(
    (s) =>
      (!s.requiresReferrals || referralsOn) &&
      (!s.requiresPermission || can(permissions, s.requiresPermission)),
  );
  const shown: TcSettingsSectionKey = sections.some((s) => s.key === active) ? active : DEFAULT_TC_SETTINGS_SECTION;

  // Deep links: /admin/tc/settings#pricing opens Pricing, and Back/Forward between
  // sections works because picking one writes the hash.
  useEffect(() => {
    function onHash() {
      setActive(currentSectionFromLocation());
    }
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getLibrary(office)
      .then(setLibrary)
      .catch((e: unknown) => setError(tcErrorMessage(e)))
      .finally(() => setLoading(false));
  }, [office]);

  useEffect(() => {
    load();
  }, [load]);

  function pick(key: TcSettingsSectionKey) {
    setActive(key);
    if (typeof window !== "undefined") window.location.hash = key;
  }

  const meta = sectionMeta(shown);

  function patchLibrary(patch: TcLibrary) {
    setLibrary((prev) => ({ ...(prev ?? {}), ...patch }));
  }

  return (
    <div className="p-6">
      <TcPageHeader
        title="Settings"
        subtitle="Practice configuration and preferences for the Treatment Coordinator module"
      />

      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 items-start">
        <nav
          aria-label="Settings sections"
          className="bg-card rounded-xl border border-border p-2 shadow-sm md:sticky md:top-4"
        >
          <ul className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible">
            {sections.map(({ key, label, icon: Icon }) => {
              const isActive = key === shown;
              return (
                <li key={key} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => pick(key)}
                    aria-current={isActive ? "page" : undefined}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left whitespace-nowrap transition-colors ${
                      isActive
                        ? "bg-primary/10 text-primary font-semibold"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden />
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section
          role="region"
          aria-label={meta.label}
          className="min-w-0 w-full space-y-4"
        >
          {meta.needsLibrary ? (
            loading ? (
              <div className="flex items-center gap-2 py-16 justify-center text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
                <span className="text-sm">Loading settings…</span>
              </div>
            ) : error !== null || library === null ? (
              <div className="flex flex-col items-center gap-3 py-16 text-center">
                <p className="text-sm text-muted-foreground">
                  {error ?? "Couldn't load this office's settings."}
                </p>
                <Button variant="outline" size="sm" onClick={load}>
                  <RefreshCw className="w-4 h-4 mr-1" aria-hidden /> Retry
                </Button>
              </div>
            ) : (
              renderLibrarySection(shown, office, library, patchLibrary)
            )
          ) : (
            renderStaticSection(shown, office)
          )}
        </section>
      </div>
    </div>
  );
}

function renderLibrarySection(
  key: TcSettingsSectionKey,
  office: OfficeId,
  library: TcLibrary,
  onPatch: (patch: TcLibrary) => void,
) {
  const props = { office, library, onPatch };
  switch (key) {
    case "pricing":
      return <PricingSection {...props} />;
    case "financing":
      return <FinancingSection {...props} />;
    case "stages":
      return <StagesSection {...props} />;
    case "library":
      return <LibraryListsSection {...props} />;
    default:
      return null;
  }
}

function renderStaticSection(key: TcSettingsSectionKey, office: OfficeId) {
  switch (key) {
    case "practice":
      return <PracticeSection office={office} />;
    case "team":
      return <TeamSection />;
    case "integrations":
      return <IntegrationsSection office={office} />;
    case "data":
      return <DataSection office={office} />;
    case "notifications":
      return <NotificationsSection office={office} />;
    case "referrals":
      return <ReferralsSection office={office} />;
    case "email_identity":
      return <EmailIdentitySection office={office} />;
    case "providers":
      return <ProvidersSection office={office} />;
    case "consult_content":
      // CB-A: the financial-consent wording for online acceptance sits with the
      // patient-facing wording it is shown beside (same edit permission).
      return (
        <>
          <ConsultContentSection office={office} />
          <PlanAcceptConsentCard office={office} />
        </>
      );
    default:
      return null;
  }
}
