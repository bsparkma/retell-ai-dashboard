/**
 * DashboardLayout — CareIn "Warm Clinic" Design
 * Fixed deep-navy sidebar + top header bar + main content area
 * Sidebar: 240px fixed, navy background, teal active indicators
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation, useSearchParams } from "wouter";
import { useTheme } from "@/contexts/ThemeContext";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  PhoneCall,
  PhoneIncoming,
  Bot,
  CalendarClock,
  CalendarDays,
  BarChart3,
  Settings,
  Building2,
  ChevronDown,
  Moon,
  Sun,
  Menu,
  X,
  Wifi,
  WifiOff,
  PlugZap,
  KanbanSquare,
  BellRing,
  Inbox,
  Telescope,
  ShieldCheck,
  Mail,
  MessagesSquare,
  Images,
  Calculator,
  BookOpen,
  LogOut,
  Heart,
  CreditCard,
  LibraryBig,
  Users,
  Loader2,
  AlertTriangle,
  Receipt,
  ScrollText,
  Banknote,
  Archive,
  EyeOff,
  MessageSquare,
  DoorOpen,
  Forward,
} from "lucide-react";
import { api, isRateLimited } from "@/lib/api";
import { usePolling } from "@/hooks/usePolling";
import { logout } from "@/lib/auth";
import { useAuth } from "@/contexts/AuthContext";
import { useModule } from "@/contexts/ModuleContext";
import { useOffice, ALL_OFFICES } from "@/contexts/OfficeContext";
import { isTcSharedRoute, resolveTcOfficeScope } from "@/features/tc/officeScope";
import { getUnseenTotal } from "@/features/tc/messaging/messagingApi";
import { useCheckoutWatch } from "@/features/tc/checkout/useCheckoutWatch";
import { NewVersionBanner } from "@/components/NewVersionBanner";
import { CheckoutArrivalBanner } from "@/features/tc/checkout/CheckoutArrivalBanner";
import { useUnreadTitle } from "@/features/tc/notifications/useUnreadTitle";
import { useSignoffWatch } from "@/features/tc/referrals/useSignoffWatch";
import { usePlanPageWatch } from "@/features/tc/consult/usePlanPageWatch";
import { useReferralsOn } from "@/features/tc/referrals/useReferralsOn";
import type { OfficeId } from "@shared/tc/contract";
import { TcGlobalSearch } from "@/features/tc/search/TcGlobalSearch";
import { can, canVisit } from "@/lib/permissions";
import { hasModule } from "@/lib/modules";
import { officeHealthDisplay } from "@/lib/odHealth";
import { useRcmShadow } from "@/features/rcm/shadowMode";
import type { ModuleId } from "@/lib/modules";

const LOGO_URL = "/carein-logo.webp";

interface NavItem {
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

/**
 * Hide the nav items this user cannot open, and drop any group left empty
 * (Roles PR B).
 *
 * UX ONLY — the server 403 is the gate. This exists so a hygienist isn't shown
 * eleven links that all fail, not to keep anyone out of anything.
 *
 * The required action per route lives in ONE map (lib/permissions.ts), keyed by
 * route prefix, so a new nav item inherits its permission from its path instead
 * of needing a second declaration someone can forget to update.
 */
export function visibleNav(groups: NavGroup[], permissions: readonly string[] | undefined): NavGroup[] {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((i) => canVisit(permissions, i.path)) }))
    .filter((group) => group.items.length > 0);
}

/**
 * Per-module sidebar nav. The module switcher picks the active module; this
 * map is the only other module-aware piece of the shell (the registry entry
 * alone changes nothing but the switcher label).
 */
const NAV_BY_MODULE: Partial<Record<ModuleId, NavGroup[]>> = {
  voice: [
    {
      title: "Operations",
      items: [
        { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
        { path: "/calls", label: "Calls", icon: PhoneCall },
        { path: "/callbacks", label: "Callbacks", icon: PhoneIncoming },
        { path: "/agents", label: "Agent Builder", icon: Bot },
        { path: "/scheduling", label: "Scheduling", icon: CalendarClock },
      ],
    },
    {
      title: "Insights",
      items: [
        { path: "/analytics", label: "Analytics", icon: BarChart3 },
        // Admin and Users moved to ADMIN_GROUP, which every module's nav gets.
      ],
    },
  ],
  /* RCM. The group exists so the module switcher can see a nav item for it —
     switchableModules filters on exactly this, so a module with an empty nav is
     unreachable from the switcher.

     ─────────────────────────────────────────────────────────────────────────
     ORDERED AROUND THE DAY, NOT AROUND THE SLICES THAT BUILT IT
     ─────────────────────────────────────────────────────────────────────────
     It used to read Remittances → Posting → Overview, which is the order the
     slices shipped in: 6a built the workbench, 6c built the monitor, and the
     overview came first historically so it went last. That put the module's
     front door at the bottom of its own nav.

     Today → Checks → Posting → History is a biller's morning. Today is where
     she starts and where work comes in; Checks is the list she works; Posting is
     the monitor she visits when something is waiting or stuck; the SOP is
     reference.

     "Checks" rather than "Remittances" because that is the word used at the
     desk. "Remittance" survives in body copy where precision needs it — a
     check number and a remittance are not the same object — but a nav item is
     read a hundred times a day and has to be the ordinary word. */
  rcm: [
    {
      title: "Revenue Cycle",
      items: [
        { path: "/rcm", label: "Today", icon: Receipt },
        { path: "/rcm/remittances", label: "Checks", icon: ScrollText },
        /* SET ASIDE is a TAB, reached by a query parameter — deliberately not a
           route of its own. The Checks page already reads `?view=` and follows
           it while mounted (RemittanceList), so this is the existing mechanism
           rather than a second one: no new route, no new page, and the link is
           the same one somebody can paste to a colleague.

           `view=set_aside` is the SERVER'S name for the population
           (REMITTANCE_VIEWS in routes/rcm/remittances.js), so the parameter is
           spelled the server's way and only the nav label is a person's. */
        { path: "/rcm/remittances?view=set_aside", label: "Set aside", icon: Archive },
        { path: "/rcm/sop/takeback", label: "Takeback SOP", icon: BookOpen },
      ],
    },
  ],
  /* Hygiene. One group, and in slice 1 one item: the group has to exist at all
     or the module switcher cannot see the module (switchableModules filters on
     exactly this, so a module with an empty nav is unreachable from it).

     The visit view is deliberately NOT a nav item. It is reached by tapping a
     card on the day, it needs an appointment number, and a nav link to it could
     only ever land somewhere with no appointment in hand. */
  hyg: [
    {
      title: "Hygiene",
      items: [{ path: "/hyg/day", label: "Today", icon: CalendarDays }],
    },
  ],
  /* Ordered to match DentaFlow's sidebar (Dashboard → Pipeline → Nurture →
     Tasks → Financing → Gallery → Pre-Auth → Email → Guide → Reports),
     adapted to the platform's grouped shell. */
  tc: [
    {
      title: "Casework",
      items: [
        { path: "/tc/dashboard", label: "Dashboard", icon: LayoutDashboard },
        { path: "/tc", label: "Pipeline", icon: KanbanSquare },
        { path: "/tc/nurture", label: "Nurture", icon: Heart },
        { path: "/tc/followups", label: "Follow-Ups", icon: BellRing },
        { path: "/tc/texts", label: "Texts", icon: MessageSquare },
        { path: "/tc/opportunities", label: "Opportunities", icon: Telescope },
        // CO-2: the TC Inbox stays (calls, walk-ins, doctor ops, and hygiene
        // sends that have no same-day checkout); the Hygiene group it sat in
        // is gone — the hygiene app replaces the handoff form and Submissions.
        { path: "/tc/inbox", label: "TC Inbox", icon: Inbox },
        // Item 50. Shown only while checkout is switched on for an office in
        // scope (see `checkout.enabled` below), with a waiting-count badge.
        { path: "/tc/checkout", label: "Checkout", icon: DoorOpen },
        // Item 56: the Referrals hub. tc.full OR tc.referral_signoff through
        // ROUTE_PERMISSIONS — sign-off lives in the hub now, so for a `doctor`
        // this is the whole TC nav and opens on the sign-off view. Shown only
        // while referrals is on for an office in scope (`referralsOn` for
        // tc.full, `signoff.enabled` for a signer), carrying the sign-off
        // waiting-count badge for a signer (item 53).
        { path: "/tc/referrals", label: "Referrals", icon: Forward },
        { path: "/tc/preauth", label: "Pre-Auth", icon: ShieldCheck },
      ],
    },
    {
      title: "Tools",
      items: [
        { path: "/tc/financing", label: "Financing", icon: CreditCard },
        { path: "/tc/gallery", label: "Gallery", icon: Images },
        { path: "/tc/templates", label: "Email Templates", icon: Mail },
        { path: "/tc/communications", label: "Communications", icon: MessagesSquare },
        { path: "/tc/guide", label: "TC Guide", icon: BookOpen },
        { path: "/tc/reports", label: "Reports", icon: BarChart3 },
        { path: "/tc/cob", label: "COB Calculator", icon: Calculator },
        { path: "/tc/library", label: "Library", icon: LibraryBig },
        // SC-1: "Settings" left this nav. The page lives at /admin/tc/settings
        // and is reached from the /admin settings hub. No nav tab replaces it
        // (the "no new nav tabs" ruling).
      ],
    },
  ],
};

/**
 * The Administration nav group — shared by EVERY module.
 *
 * NOT in NAV_BY_MODULE, for the same reason PLATFORM_GROUP isn't: the /admin
 * settings hub belongs to no module. It used to sit in Voice's "Insights"
 * group, so an admin working in TC, Hygiene, or RCM had no nav path to it —
 * and since SC-1 removed TC's own Settings tab, /admin is the only door.
 *
 * Unlike PLATFORM_GROUP it DOES go through `visibleNav`: both paths resolve to
 * admin.all via ROUTE_PERMISSIONS' prefix match, so a user without admin.all
 * sees no Administration group at all. One place decides.
 *
 * Kept out of `switchableModules` on purpose (that reads NAV_BY_MODULE only):
 * holding admin.all must not make every module look openable.
 */
const ADMIN_GROUP: NavGroup = {
  title: "Administration",
  items: [
    { path: "/admin", label: "Admin", icon: Settings },
    // Tenant user management. Sits under /admin so it inherits admin.all
    // from ROUTE_PERMISSIONS' prefix match — one place decides.
    // Also where each person's "Signature on notes" (name + licence) is
    // entered — the retired /admin/staff page's job, one door per person.
    { path: "/admin/users", label: "Users", icon: Users },
  ],
};

/**
 * The platform console's nav group (PR C).
 *
 * NOT in NAV_BY_MODULE, because it belongs to no module — it is the surface that
 * decides which modules a practice has. It is appended to whichever module nav
 * is showing, so a super_admin can reach it from anywhere in the shell.
 *
 * Gated on the platform TIER, not on a permission, which is why it is added
 * outside `visibleNav`: `/platform` is deliberately absent from
 * ROUTE_PERMISSIONS (a super_admin is not a role holding an action), so
 * `canVisit` would wave it through for everyone. UX only either way — every
 * endpoint behind the page is `requireSuperAdmin()`-gated.
 */
const PLATFORM_GROUP: NavGroup = {
  title: "Platform",
  // Labelled "Developer Console"; the route stays /platform so existing links
  // and bookmarks keep working.
  items: [{ path: "/platform", label: "Developer Console", icon: ShieldCheck }],
};

/**
 * POSTING HISTORY — in the nav for an administrator, and reachable by URL for
 * everybody.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY IT IS NOT IN `ROUTE_PERMISSIONS`
 * ─────────────────────────────────────────────────────────────────────────────
 * That map is the obvious place and it is the wrong one: `App.tsx` feeds the
 * SAME map to `canVisit` to bounce an unauthorized deep link back to the user's
 * home. Adding `/rcm/posting: admin.all` there would not demote the screen, it
 * would DELETE it for a biller — and this is the screen where an office-wide
 * post lives, where a stuck posting is retried, and where anybody debugging at
 * 9pm looks. The PM ruling was to demote it, not to take it away.
 *
 * So it is appended after the permission filter, exactly as `PLATFORM_GROUP`
 * is and for the mirror-image reason: that one is gated on a tier `canVisit`
 * would wave through, this one is hidden from a nav `canVisit` must keep
 * letting people INTO. Both are UX only — every endpoint behind the page is
 * gated server-side regardless, and typing the URL still works.
 */
const RCM_POSTING_HISTORY: NavItem = {
  path: "/rcm/posting",
  label: "Posting history",
  icon: Banknote,
};

/**
 * Longest-prefix active match so a shorter path doesn't light up while the
 * user is on a longer one beneath it. "/tc" only matches exactly, except it also
 * claims case-detail pages (they belong to Pipeline).
 */
export function activeNavPath(
  location: string,
  groups: NavGroup[],
  /** The current query string, without the "?". Only query-bearing items use it. */
  search = "",
): string | null {
  const current = new URLSearchParams(search);
  let best: string | null = null;
  for (const group of groups) {
    for (const { path } of group.items) {
      /*
       * A NAV ITEM MAY CARRY A QUERY — "Set aside" is `/rcm/remittances?view=
       * set_aside`, a tab on the Checks page rather than a route of its own.
       *
       * Two items then share one pathname, so the pathname alone cannot decide
       * which is lit. The rule: an item's query must be a SUBSET of the
       * address bar's. On `?view=set_aside` both items match and the longer
       * (query-bearing) one wins by the existing longest-wins rule; on the bare
       * page only Checks matches, which is why Checks does not go dark when
       * somebody opens the Set aside tab — it is still the page they are on.
       */
      const [pathname, query = ""] = path.split("?");
      const pathMatches =
        pathname === "/tc"
          ? location === pathname || location.startsWith("/tc/cases")
          : location === pathname || location.startsWith(`${pathname}/`);
      if (!pathMatches) continue;
      // `forEach` rather than spreading the iterator: this bundle's tsconfig
      // target does not permit iterating URLSearchParams directly.
      let queryMatches = true;
      new URLSearchParams(query).forEach((v, k) => {
        if (current.get(k) !== v) queryMatches = false;
      });
      if (!queryMatches) continue;
      if (best === null || path.length > best.length) best = path;
    }
  }
  return best;
}

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const [location, setLocation] = useLocation();
  const { theme, toggleTheme } = useTheme();
  const auth = useAuth();
  // Practice (tenant) name from /auth/me — single tenant today, so no selector.
  const practiceName = auth.status === "authenticated" ? auth.user.tenant?.displayName : undefined;
  // Global module selection (entitlement-driven; Voice-only today, so the
  // switcher stays hidden until a second module is entitled AND renderable).
  const { modules, module: activeModule, setModule } = useModule();
  const activeModuleLabel = modules.find((m) => m.id === activeModule)?.label ?? "Voice";
  const [moduleDropOpen, setModuleDropOpen] = useState(false);
  // Global office selection (shared across pages) — the real agent→office roster.
  const { offices, office, setOffice, selected } = useOffice();
  const selectedOfficeName = office === ALL_OFFICES ? "All Offices" : (selected?.officeName ?? "All Offices");
  // Open Dental reachability for the office currently in the picker, so an
  // outage is visible in the collapsed control rather than only in the dropdown.
  const selectedOfficeHealth = selected ? officeHealthDisplay(selected) : null;
  const [officeDropOpen, setOfficeDropOpen] = useState(false);
  /** The RCM posting switch, read once by the provider in App.tsx. */
  const shadow = useRcmShadow();
  // DentaFlow SHARED_ROUTES port: routes whose content isn't scoped by the
  // office picker hide it entirely (pages that still need one office prompt
  // inline via <TcOfficeGate />).
  const hideOfficePicker = isTcSharedRoute(location);
  const isTcRoute = location === "/tc" || location.startsWith("/tc/");
  const isRcmRoute = location === "/rcm" || location.startsWith("/rcm/");
  const isHygRoute = location === "/hyg" || location.startsWith("/hyg/");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  // Starts true: we have no evidence of trouble yet, and opening every session with a
  // red banner that clears a second later trains people to ignore it.
  const [isConnected, setIsConnected] = useState(true);
  /** Reachable but throttling us — a passing condition, not an outage. */
  const [isBusy, setIsBusy] = useState(false);
  const userEmail = auth.status === "authenticated" ? auth.user.email : undefined;
  /** The display name from /auth/me. Blank reads as absent, never as a name. */
  const userName =
    auth.status === "authenticated" && auth.user.name.trim() !== "" ? auth.user.name : undefined;

  /**
   * Received texts nobody has opened (item 39), for the TC nav's "Texts" badge.
   * NOT a new polling loop: it rides the connectivity probe's existing 60s,
   * visible-tab-only tick below, and only while the TC nav is showing for
   * someone who can open TC. null = unknown (never fetched, or the fetch
   * failed) — an unknown count shows no badge rather than a made-up zero.
   */
  const [unseenTexts, setUnseenTexts] = useState<{ count: number; capped: boolean } | null>(null);
  const permissionsForTexts = auth.status === "authenticated" ? auth.user.permissions : undefined;
  const tcTextsInScope =
    isTcRoute && can(permissionsForTexts, "tc.full")
      ? resolveTcOfficeScope({ selection: office, roster: offices }).offices
      : [];
  const tcTextsKey = tcTextsInScope.join("+");
  /** When the count was last asked for, per scope — so the tick and the on-enter fetch never double up. */
  const textsAskedAt = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const refreshUnseenTexts = useCallback(
    (key: string, scope: readonly OfficeId[]) => {
      const now = Date.now();
      if (textsAskedAt.current.key === key && now - textsAskedAt.current.at < 10_000) return;
      textsAskedAt.current = { key, at: now };
      getUnseenTotal(scope)
        .then((r) => {
          if (textsAskedAt.current.key === key) setUnseenTexts(r);
        })
        .catch(() => {
          if (textsAskedAt.current.key === key) setUnseenTexts(null);
        });
    },
    [],
  );

  // Connectivity probe.
  //
  // Three things were wrong with the old version and all three showed the same false
  // "Backend is offline" banner:
  //   - it polled /api/admin/health, which is behind `admin.all`, so every non-admin got
  //     a 403 every 30s and the banner never went away for them;
  //   - it treated a 429 as "offline", so being throttled looked like an outage;
  //   - it ran at 30s in every background tab, which is what exhausted the rate limit in
  //     the first place.
  // Now: an unprivileged, rate-limit-exempt endpoint, at a calmer cadence, only while
  // the tab is visible, and throttling is reported as "busy" rather than "down".
  const check = useCallback(() => {
    if (tcTextsKey) refreshUnseenTexts(tcTextsKey, tcTextsInScope);
    api.getHealth()
      .then(() => { setIsConnected(true); setIsBusy(false); })
      .catch((err) => {
        if (isRateLimited(err)) {
          // Reachable and answering — just asking us to slow down. Never the offline
          // banner: nothing is at risk and the next poll clears it.
          setIsBusy(true);
          setIsConnected(true);
          return;
        }
        setIsBusy(false);
        setIsConnected(false);
      });
    // tcTextsInScope is derived from tcTextsKey; the key is the dependency.
  }, [tcTextsKey]);

  // Entering the TC nav (or switching office) asks once straight away rather
  // than waiting out the tick; leaving it drops a stale count. One request per
  // change of scope; the cadence is still the probe's.
  useEffect(() => {
    if (!tcTextsKey) {
      textsAskedAt.current = { key: "", at: 0 };
      setUnseenTexts(null);
      return;
    }
    refreshUnseenTexts(tcTextsKey, tcTextsInScope);
    // tcTextsInScope is derived from tcTextsKey; the key is the dependency.
  }, [tcTextsKey, refreshUnseenTexts]);

  usePolling(check, 60_000);

  /**
   * Pre-IA fix F4 (Beau ratified): the checkout and sign-off alerts are about a
   * patient at the desk or a doctor's queue, so they run APP-WIDE — on Calls,
   * Home, Hygiene, anywhere — for whoever may act on them, not only on /tc
   * pages. The Texts badge above stays TC-only. Off a TC route nothing else
   * vouches for the module, so it is checked here: a voice-only practice must
   * not poll a TC endpoint that 403s every minute.
   */
  const tcEntitled = hasModule(auth.status === "authenticated" ? auth.user.tenant?.modules : undefined, "tc");
  const watchScopeFor = (action: "tc.full" | "tc.referral_signoff"): OfficeId[] =>
    tcEntitled && can(permissionsForTexts, action)
      ? resolveTcOfficeScope({ selection: office, roster: offices }).offices
      : [];

  /**
   * Item 50: the Checkout nav item, its badge and the arrival banner, for
   * someone holding tc.full (F4: on any route). An office with checkout
   * switched off contributes nothing; with none on, the nav item is not drawn
   * at all. The arrival alert still obeys the checkout_handoff preference.
   */
  const checkout = useCheckoutWatch(watchScopeFor("tc.full"));
  // CO-8: "(n) CareIN" in the tab title while arrivals / hygiene messages are unacknowledged.
  useUnreadTitle(checkout.unread);

  /**
   * CB-A: "A patient opened / accepted their treatment plan" — a toast and a
   * desktop alert (fixed words, no name) for whoever holds tc.full, app-wide
   * like Checkout. Offices whose plan page is off contribute nothing.
   */
  usePlanPageWatch(watchScopeFor("tc.full"));

  /**
   * Item 53: the sign-off waiting-count badge (on the Referrals item) and the
   * alert, on their OWN action: a doctor holds tc.referral_signoff and not
   * tc.full, so the tc.full scope would leave them with nothing. F4: on any
   * route, like Checkout.
   */
  const signoffInScope = watchScopeFor("tc.referral_signoff");
  const signoff = useSignoffWatch(signoffInScope, can(permissionsForTexts, "tc.full"));
  /** Item 56: the hub nav item, for tc.full holders while referrals is on somewhere in scope. */
  const referralsOn = useReferralsOn(tcTextsInScope);

  const handleNavClick = () => {
    setSidebarOpen(false);
  };

  // Which module's nav to render. The ROUTE wins over the stored selection:
  // standing on /tc/inbox and being shown the Voice sidebar is wrong
  // however you got there, and it became reachable in Roles PR B because a
  // hygienist lands on a TC route with 'voice' still remembered in
  // localStorage — which filtered to an empty sidebar.
  const routeModule: ModuleId | null = isTcRoute
    ? "tc"
    : isRcmRoute
      ? "rcm"
      : isHygRoute
        ? "hyg"
        : null;
  // Role-scoped nav (Roles PR B). While /auth/me is still in flight the
  // permission list is undefined, which filters everything out — correct, and
  // invisible in practice because RequireAuth holds the app on a spinner until
  // the fetch settles.
  const permissions = auth.status === "authenticated" ? auth.user.permissions : undefined;
  const navModule = routeModule ?? activeModule;
  // Appended AFTER the permission filter — see PLATFORM_GROUP. Reads false while
  // /auth/me is still in flight, which hides it for a moment rather than
  // flashing it at someone who turns out not to hold it.
  const isSuperAdmin = auth.status === "authenticated" && auth.user.isSuperAdmin === true;
  /*
   * Posting history rides on `admin.all` — the same action the Admin nav item
   * already uses, so no new permission was invented for this. `can()` reads
   * false while /auth/me is in flight, which hides the item for a moment
   * rather than flashing it at somebody who turns out not to hold it.
   */
  const showPostingHistory = navModule === "rcm" && can(permissions, "admin.all");
  const navGroups = [
    ...visibleNav(NAV_BY_MODULE[navModule] ?? NAV_BY_MODULE.voice ?? [], permissions)
      .map((g) =>
        showPostingHistory && g.title === "Revenue Cycle"
          ? { ...g, items: [...g.items, RCM_POSTING_HISTORY] }
          : g,
      )
      // Checkout ships dark per office: no office on ⇒ no nav item.
      .map((g) => ({ ...g, items: g.items.filter((i) => i.path !== "/tc/checkout" || checkout.enabled) }))
      // Referrals ships dark per office too: no office on ⇒ no Referrals item.
      .map((g) => ({ ...g, items: g.items.filter((i) => i.path !== "/tc/referrals" || referralsOn || signoff.enabled) }))
      .filter((g) => g.items.length > 0),
    // After the module's own groups, for every module — see ADMIN_GROUP.
    ...visibleNav([ADMIN_GROUP], permissions),
    // Below Administration, for every module — see PLATFORM_GROUP.
    ...(isSuperAdmin ? [PLATFORM_GROUP] : []),
  ];
  // wouter's `location` is the pathname only, so the query — which is what
  // tells the Set aside tab from the Checks page it lives on — is read
  // separately.
  const [navSearch] = useSearchParams();
  const activePath = activeNavPath(location, navGroups, navSearch.toString());

  // Only offer a module this user has at least one page in. The practice's
  // entitlement still decides what EXISTS (`modules` comes from /auth/me); this
  // narrows the switcher to what the person can actually open, so a hygienist
  // cannot switch to Voice and land on an empty sidebar with no way back.
  const switchableModules = modules.filter(
    (m) => visibleNav(NAV_BY_MODULE[m.id] ?? [], permissions).length > 0,
  );

  // Patient-facing presentation mode renders chrome-free (legacy /present).
  // The module hub is also chrome-free — the sidebar nav belongs to a module,
  // and on /home none is chosen yet (the page brings its own header).
  // The checkout arrival banner (prominence ruling): app-wide like the toast
  // it replaced, but never on the patient-facing presentation screen.
  const arrivalBanner = (
    <CheckoutArrivalBanner
      arrivals={checkout.arrivals}
      onAcknowledge={checkout.acknowledge}
      messages={checkout.messages}
      onAcknowledgeMessage={checkout.acknowledgeMessage}
    />
  );
  // The "new version is ready" banner: every page, including the chrome-free
  // module hub, but NOT the patient-facing presentation — a patient should not
  // be shown a software-update prompt, and that page returns before it.
  if (location.startsWith("/tc/present")) {
    return <>{children}</>;
  }
  if (location === "/home") {
    return (
      <>
        <NewVersionBanner />
        {arrivalBanner}
        {children}
      </>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 flex flex-col transition-transform duration-300 lg:translate-x-0 lg:static lg:z-auto ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{ backgroundColor: "var(--sidebar)" }}
      >
        {/* Sidebar header — the logo is the way back to the module hub. */}
        <div className="flex items-center gap-3 px-4 py-5 border-b" style={{ borderColor: "var(--sidebar-border)" }}>
          <Link
            href="/home"
            onClick={handleNavClick}
            title="Back to module hub"
            className="flex items-center gap-3 min-w-0 rounded-md transition-opacity hover:opacity-80"
          >
            <div className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0 bg-white/10 flex items-center justify-center">
              <img src={LOGO_URL} alt="CareIn" className="w-7 h-7 object-contain" />
            </div>
            <div className="min-w-0">
              <div className="text-white font-bold text-base leading-tight" style={{ fontFamily: "Sora, sans-serif" }}>
                CareIn
              </div>
              {/* DentaFlow showed the practice under the wordmark; the name
                  comes from the tenant record, never a hardcoded string. */}
              <div className="text-xs truncate" style={{ color: "oklch(0.65 0.1 186)" }}>
                {practiceName ?? "AI Operations Hub"}
              </div>
            </div>
          </Link>
          <button
            className="ml-auto lg:hidden text-white/60 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        {/* Module switcher — only rendered when this USER has >1 module they
            can actually open. A Voice-only tenant sees an unchanged shell, and
            so does a hygienist (whose only module is TC). */}
        {switchableModules.length > 1 && (
          <div className="px-3 py-3 border-b" style={{ borderColor: "var(--sidebar-border)" }}>
            <button
              onClick={() => setModuleDropOpen(!moduleDropOpen)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors hover:bg-white/5"
              style={{ color: "var(--sidebar-foreground)" }}
            >
              <LayoutDashboard size={14} className="flex-shrink-0" style={{ color: "oklch(0.65 0.1 186)" }} />
              <span className="truncate flex-1 text-left text-xs font-medium">{activeModuleLabel}</span>
              <ChevronDown size={12} className={`flex-shrink-0 transition-transform ${moduleDropOpen ? "rotate-180" : ""}`} />
            </button>
            {moduleDropOpen && (
              <div className="mt-1 rounded-md overflow-hidden" style={{ backgroundColor: "oklch(0.11 0.015 250)" }}>
                {switchableModules.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      const switching = m.id !== activeModule;
                      setModule(m.id);
                      setModuleDropOpen(false);
                      // Land on the module's home so the nav and page agree.
                      if (switching) setLocation(m.basePath);
                    }}
                    className="w-full flex items-center gap-1.5 text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors"
                    style={{ color: m.id === activeModule ? "oklch(0.75 0.08 186)" : "oklch(0.65 0.01 250)" }}
                  >
                    <span className="flex-1 truncate">{m.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Office selector — hidden on shared (office-agnostic) routes */}
        {!hideOfficePicker && (
        <div className="px-3 py-3 border-b" style={{ borderColor: "var(--sidebar-border)" }}>
          <button
            onClick={() => setOfficeDropOpen(!officeDropOpen)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors hover:bg-white/5"
            style={{ color: "var(--sidebar-foreground)" }}
          >
            <Building2 size={14} className="flex-shrink-0" style={{ color: "oklch(0.65 0.1 186)" }} />
            <span className="truncate flex-1 text-left text-xs font-medium">{selectedOfficeName}</span>
            {/*
              An Open Dental outage is worth seeing WITHOUT opening the dropdown —
              it is the difference between "my Send to chart button is broken" and
              "the office's connector is down". Only the selected office's alarm
              surfaces here; the per-office detail is one click away below.
            */}
            {selectedOfficeHealth?.tone === "down" && (
              <AlertTriangle
                size={12}
                className="flex-shrink-0"
                style={{ color: "oklch(0.75 0.15 70)" }}
                aria-label="Open Dental unreachable"
                data-testid="office-od-down"
              />
            )}
            <ChevronDown size={12} className={`flex-shrink-0 transition-transform ${officeDropOpen ? "rotate-180" : ""}`} />
          </button>
          {officeDropOpen && (
            <div className="mt-1 rounded-md overflow-hidden" style={{ backgroundColor: "oklch(0.11 0.015 250)" }}>
              {[{ officeId: ALL_OFFICES, officeName: "All Offices", odConnected: true }, ...offices].map((o) => {
                // "All Offices" is a filter, not a practice — it has no Open
                // Dental of its own to be reachable, so it gets no verdict.
                const health = o.officeId === ALL_OFFICES ? null : officeHealthDisplay(o);
                return (
                <button
                  key={o.officeId}
                  onClick={() => { setOffice(o.officeId); setOfficeDropOpen(false); }}
                  title={health?.title}
                  className="w-full flex items-center gap-1.5 text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors"
                  style={{ color: o.officeId === office ? "oklch(0.75 0.08 186)" : "oklch(0.65 0.01 250)" }}
                >
                  <span className="flex-1 truncate">{o.officeName}</span>
                  {/*
                    Two different problems, two different glyphs. A plug is a
                    CONFIGURATION gap somebody has to go and fix; a warning
                    triangle is a practice whose Open Dental is not answering
                    right now. Collapsing them into one icon would send an
                    operator to the wrong place. 'unknown' and 'up' both show
                    nothing — the tooltip still distinguishes them, because a
                    glyph for "we have not asked yet" would cry wolf every
                    deploy.
                  */}
                  {health?.tone === "not_connected" && (
                    <PlugZap size={11} className="opacity-60 flex-shrink-0" />
                  )}
                  {health?.tone === "down" && (
                    <AlertTriangle
                      size={11}
                      className="flex-shrink-0"
                      style={{ color: "oklch(0.75 0.15 70)" }}
                      data-testid={`office-od-down-${o.officeId}`}
                    />
                  )}
                </button>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Navigation (module-aware) */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {navGroups.map((group, groupIdx) => (
            <div key={group.title}>
              <div
                className={`text-xs font-semibold uppercase tracking-wider mb-2 px-3 ${groupIdx > 0 ? "mt-4" : ""}`}
                style={{ color: "oklch(0.5 0.02 250)" }}
              >
                {group.title}
              </div>
              {group.items.map(({ path, label, icon: Icon }) => {
                const isActive = path === activePath;
                return (
                  <Link key={path} href={path} onClick={handleNavClick}>
                    <div
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-all duration-150 ${
                        isActive ? "border-l-[3px]" : "border-l-[3px] border-transparent"
                      }`}
                      style={{
                        backgroundColor: isActive ? "oklch(0.52 0.12 186 / 0.2)" : "transparent",
                        borderLeftColor: isActive ? "oklch(0.65 0.1 186)" : "transparent",
                        color: isActive ? "oklch(0.75 0.08 186)" : "oklch(0.65 0.01 250)",
                      }}
                    >
                      <Icon size={16} className="flex-shrink-0" />
                      <span className="flex-1">{label}</span>
                      {path === "/tc/texts" && unseenTexts && unseenTexts.count > 0 && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                          style={{ backgroundColor: "oklch(0.62 0.15 186)", color: "oklch(0.15 0.02 250)" }}
                          data-testid="tc-texts-unseen"
                          aria-label={`${unseenTexts.capped ? "99 or more" : unseenTexts.count} unread texts`}
                        >
                          {unseenTexts.capped ? "99+" : unseenTexts.count}
                        </span>
                      )}
                      {path === "/tc/checkout" && checkout.waiting > 0 && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                          style={{ backgroundColor: "oklch(0.62 0.15 186)", color: "oklch(0.15 0.02 250)" }}
                          data-testid="tc-checkout-waiting"
                          aria-label={`${checkout.waiting} waiting at checkout`}
                        >
                          {checkout.waiting > 99 ? "99+" : checkout.waiting}
                        </span>
                      )}
                      {path === "/tc/referrals" && signoff.waiting > 0 && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                          style={{ backgroundColor: "oklch(0.62 0.15 186)", color: "oklch(0.15 0.02 250)" }}
                          data-testid="tc-signoff-waiting"
                          aria-label={`${signoff.waiting} awaiting sign-off`}
                        >
                          {signoff.waiting > 99 ? "99+" : signoff.waiting}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar footer */}
        <div className="px-4 py-4 border-t" style={{ borderColor: "var(--sidebar-border)" }}>
          <div className="flex items-center gap-2">
            <div
              className="flex items-center gap-1.5 text-xs"
              style={{ color: isConnected ? "oklch(0.65 0.18 155)" : "oklch(0.62 0.22 25)" }}
            >
              {isConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              <span>{isConnected ? "Connected" : "Offline"}</span>
            </div>
            <div className="ml-auto text-xs" style={{ color: "oklch(0.5 0.02 250)" }}>
              v2.0
            </div>
          </div>
          {/* User chip — opens upward into the account menu (email + sign out). */}
          {userMenuOpen && (
            <div
              className="mt-2 mb-1 rounded-md overflow-hidden"
              style={{ backgroundColor: "oklch(0.11 0.015 250)" }}
              data-testid="sidebar-user-menu"
            >
              {userEmail && (
                <div
                  className="px-3 py-2 text-xs truncate border-b"
                  style={{ color: "oklch(0.6 0.015 250)", borderColor: "var(--sidebar-accent)" }}
                  data-testid="sidebar-user-email"
                >
                  {userEmail}
                </div>
              )}
              <button
                onClick={() => void logout()}
                className="w-full flex items-center gap-2 text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors"
                style={{ color: "oklch(0.65 0.01 250)" }}
                data-testid="sidebar-signout"
              >
                <LogOut size={12} className="flex-shrink-0" />
                <span>Sign out</span>
              </button>
            </div>
          )}
          <button
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="mt-2 w-full flex items-center gap-2 rounded-md transition-colors hover:bg-white/5"
            data-testid="sidebar-user-chip"
          >
            <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0" style={{ backgroundColor: "var(--sidebar-primary)" }}>
              FD
            </div>
            {/*
              WHO IS SIGNED IN, AND WHERE THEY ARE LOOKING.

              This said "Front Desk" — a hardcoded string, the same for every
              person in the practice. On an RCM screen that is not cosmetic:
              every approve and every posting is attributed to a named human,
              and the chip above the sign-out button was the one place the app
              claimed to say who that was and did not.

              `auth.user.name` is already in the /auth/me payload and already
              required by `parseAuthUser`, so nothing server-side changed. It
              falls back to the old label only when auth has not settled.
            */}
            <div className="min-w-0 flex-1 text-left">
              <div
                className="text-xs font-medium truncate"
                style={{ color: "var(--sidebar-foreground)" }}
                data-testid="sidebar-user-name"
              >
                {userName ?? "Front Desk"}
              </div>
              <div className="text-xs truncate" style={{ color: "oklch(0.55 0.015 250)" }}>{selectedOfficeName}</div>
            </div>
            <ChevronDown
              size={12}
              className={`flex-shrink-0 transition-transform ${userMenuOpen ? "" : "rotate-180"}`}
              style={{ color: "oklch(0.55 0.015 250)" }}
            />
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top header */}
        <header className="flex-shrink-0 flex items-center gap-3 px-4 py-3 bg-card border-b border-border">
          <button
            className="lg:hidden text-muted-foreground hover:text-foreground"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={20} />
          </button>

          <div className="flex-1 flex items-center">
            {practiceName && (
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground truncate">
                <Building2 size={14} className="flex-shrink-0 text-muted-foreground" />
                {practiceName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {/*
              ── RCM header chrome ────────────────────────────────────────────
              Two things, on RCM screens only, and both are about not having to
              remember something while working money.

              IDENTITY. "Dana · Roland" — who is signed in, and whose chart this
              screen would write to. Every approve and every posting is
              attributed to a named human and scoped to one practice, and those
              are exactly the two facts that were nowhere on an RCM screen. The
              name is dropped, not faked, when auth has not settled; the office
              reads "All Offices" when the picker is wide, which is the honest
              answer rather than a practice nobody chose.
            */}
            {isRcmRoute && userName && (
              <span
                className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex"
                data-testid="rcm-header-identity"
              >
                <span className="font-medium text-foreground">{userName}</span>
                <span aria-hidden>·</span>
                <span>{selectedOfficeName}</span>
              </span>
            )}
            {/*
              THE SHADOW PILL. Posting is switched off for this practice, and
              that stays true across every screen in the module — so it is
              header chrome rather than a banner one page happens to carry.
              A biller can otherwise work a whole check, approve it, and only
              find out at the last step that nothing was going anywhere.

              It renders ONLY on a definite `true`. An office still loading, or
              one whose posting-queue read failed or 403'd, is `undefined` and
              says nothing — see features/rcm/shadowMode.tsx. The full
              explanation (what is safe, what changes, who can switch it on)
              stays on ShadowModeBanner; this is the persistent reminder, and it
              is deliberately the shorter of the two.
            */}
            {isRcmRoute && shadow.any && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                data-testid="rcm-shadow-pill"
              >
                <EyeOff size={12} className="shrink-0" aria-hidden />
                Shadow mode — nothing is sent to Open Dental yet
              </span>
            )}
            {/* Case search palette (⌘K) — TC surfaces only; it searches TC
                cases, so it stays out of the Voice header. */}
            {isTcRoute && <TcGlobalSearch />}
            {/* Theme toggle */}
            <button
              className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>

        {!isConnected ? (
          <div className="flex-shrink-0 flex items-center gap-2 px-4 py-2 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs">
            <WifiOff size={13} />
            <span>Backend is offline — changes won't save until reconnected.</span>
          </div>
        ) : isBusy ? (
          <div className="flex-shrink-0 flex items-center gap-2 px-4 py-2 bg-sky-50 border-b border-sky-200 text-sky-800 text-xs">
            <Loader2 size={13} className="animate-spin" />
            <span>Busy — the dashboard is retrying. Nothing is lost.</span>
          </div>
        ) : null}

        <NewVersionBanner />
        {arrivalBanner}

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <div className="page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
