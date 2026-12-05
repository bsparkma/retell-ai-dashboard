import { lazy, Suspense, useEffect } from "react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch } from "wouter";
import { resetUnauthorizedLatch, setUnauthorizedHandler } from "@/lib/api";
import { deferSignInWhileHidden } from "@/features/tc/notifications/desktopAlerts";
import { login } from "@/lib/auth";
import Home from "@/pages/Home";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { canVisit, homeForRole } from "@/lib/permissions";
import { ModuleProvider } from "./contexts/ModuleContext";
import { OfficeProvider } from "./contexts/OfficeContext";
import RequireAuth from "./components/RequireAuth";
import DashboardLayout from "./components/DashboardLayout";
import Dashboard from "./pages/Dashboard";
import Calls from "./pages/Calls";
import CallDetail from "./pages/CallDetail";
import CareInCallDetail from "./pages/CareInCallDetail";
import AgentBuilder from "./pages/AgentBuilder";
import Scheduling from "./pages/Scheduling";
import Analytics from "./pages/Analytics";
import Admin from "./pages/Admin";
import AdminUsers from "./pages/AdminUsers";
import AdminPrintTemplates from "./pages/AdminPrintTemplates";
import AdminHygNoteWording from "./pages/AdminHygNoteWording";
import AdminOfficeSettings from "./pages/AdminOfficeSettings";
import AdminPatientEmails from "./pages/AdminPatientEmails";
import Platform from "./pages/Platform";
import Callbacks from "./pages/Callbacks";
import RcmToday from "./pages/rcm/RcmToday";
import BringInRedirect from "./pages/rcm/BringInRedirect";
import RemittanceList from "./pages/rcm/RemittanceList";
import RemittanceDetail from "./pages/rcm/RemittanceDetail";
import ApproveCheck from "./pages/rcm/ApproveCheck";
import FieldConfirm from "./pages/rcm/FieldConfirm";
import ClaimMatch from "./pages/rcm/ClaimMatch";
import PostingQueue from "./pages/rcm/PostingQueue";
import TakebackSop from "./pages/rcm/TakebackSop";
import { SlotMarkersProvider } from "./features/slotMarkers";
import { RcmShadowProvider } from "./features/rcm/shadowMode";
import { useLocation } from "wouter";
import TcPipeline from "./pages/tc/TcPipeline";
import TcCaseView from "./pages/tc/TcCaseView";
import TcFollowups from "./pages/tc/TcFollowups";
import TcHygieneInbox from "./pages/tc/TcHygieneInbox";
import TcOpportunities from "./pages/tc/TcOpportunities";
import TcCheckout from "./pages/tc/TcCheckout";
import TcCheckoutWorkup from "./pages/tc/TcCheckoutWorkup";
import TcReferralSignoffRedirect from "./pages/tc/TcReferralSignoffRedirect";
import TcReferralsHub from "./pages/tc/TcReferralsHub";
import TcPreauth from "./pages/tc/TcPreauth";
import TcTemplates from "./pages/tc/TcTemplates";
import TcTemplateEditor from "./pages/tc/TcTemplateEditor";
import TcCommunications from "./pages/tc/TcCommunications";
import TcTexts from "./pages/tc/TcTexts";
import TcGallery from "./pages/tc/TcGallery";
import TcPresentation from "./pages/tc/TcPresentation";
import TcLibrary from "./pages/tc/TcLibrary";
import TcCobCalculator from "./pages/tc/TcCobCalculator";
import TcFinancing from "./pages/tc/TcFinancing";
import TcSettings from "./pages/tc/TcSettings";
import TcSettingsRedirect from "./pages/tc/TcSettingsRedirect";
import TcDashboard from "./pages/tc/TcDashboard";
import TcConsultBuilder from "./pages/tc/TcConsultBuilder";
import TcConsultContent from "./pages/tc/TcConsultContent";
import TcPrepRedirect from "./pages/tc/TcPrepRedirect";
import TcPostConsult from "./pages/tc/TcPostConsult";
import TcNurture from "./pages/tc/TcNurture";
import TcGuide from "./pages/tc/TcGuide";
import HygDay from "./pages/hyg/HygDay";
import HygVisit from "./pages/hyg/HygVisit";
import HygPerio from "./pages/hyg/HygPerio";
import HygNoteTemplates from "./pages/hyg/HygNoteTemplates";
import FeesImports from "./pages/fees/FeesImports";
import FeesImportDetail from "./pages/fees/FeesImportDetail";
import TcReports from "./pages/tc/TcReports";
import TcFloatingCalc from "./features/tc/cob/FloatingCalc";
import { WinCelebrationProvider } from "./features/tc/wins/WinCelebrationProvider";

// Voice lab (queue item 34, staging only). LAZY on purpose: it is the one page
// that imports the Azure Speech SDK, and loading it on demand keeps that SDK
// out of every other page's bundle. The page renders NotFound itself unless
// /auth/me says the lab is mounted on this server.
const VoiceLab = lazy(() => import("./pages/voicelab/VoiceLab"));

// Exported for the routing tests (tests/module-home.test.tsx).
export function Router() {
  const [location] = useLocation();
  const auth = useAuth();
  const permissions = auth.status === "authenticated" ? auth.user.permissions : undefined;
  const role = auth.status === "authenticated" ? auth.user.role : null;
  const home = homeForRole(role);
  // The COB scratchpad floats over every TC page except the patient-facing deck.
  const showFloatingCalc =
    (location === "/tc" || location.startsWith("/tc/")) && !location.startsWith("/tc/present");

  // Roles PR B — CLIENT-SIDE COURTESY, not a gate. A hygienist who types
  // /analytics gets their own home instead of a page whose every request 403s.
  // The API refusal is the real boundary; this only avoids a broken screen.
  //
  // Deliberately requires a NON-EMPTY permission list. An empty or absent one
  // means we don't know what this user may do — auth still settling, or a
  // frontend deployed ahead of a backend that doesn't send `permissions` yet —
  // and bouncing someone off every page on a guess would turn a deploy skew
  // into an outage. A courtesy that can lock people out is not a courtesy.
  // (A user who genuinely holds nothing never reaches here: RequireAuth shows
  // them the access-request screen above this.)
  const knowPermissions = Array.isArray(permissions) && permissions.length > 0;
  if (
    auth.status === "authenticated" &&
    knowPermissions &&
    !canVisit(permissions, location) &&
    location !== home
  ) {
    return <Redirect to={home} replace />;
  }

  return (
    <DashboardLayout>
      <Switch>
        {/* Hub-first: login lands on the SPA origin, so "/" always redirects
            to the user's home — the module hub for office/admin, and the one
            page they can actually use for tc/hygiene. */}
        <Route path="/">
          <Redirect to={home} replace />
        </Route>
        <Route path="/home" component={Home} />
        <Route path="/dashboard" component={Dashboard} />
        <Route path="/calls" component={Calls} />
        <Route path="/calls/:id" component={CallDetail} />
        <Route path="/carein-calls/:id" component={CareInCallDetail} />
        <Route path="/callbacks" component={Callbacks} />
        <Route path="/agents" component={AgentBuilder} />
        <Route path="/scheduling" component={Scheduling} />
        <Route path="/analytics" component={Analytics} />
        <Route path="/admin" component={Admin} />
        <Route path="/admin/users" component={AdminUsers} />
        {/* Print templates (CO-3): the excuse and appointment card wording, per
            office. Under /admin: admin.all, a card on the hub, no nav tab. */}
        <Route path="/admin/print-templates" component={AdminPrintTemplates} />
        {/* HN-1: each office's Done-today note wording. Under /admin: admin.all,
            a card on the hub (hygiene practices only), no nav tab. */}
        <Route path="/admin/hyg-note-wording" component={AdminHygNoteWording} />
        {/* MT-2c (ruling A): this practice's per-office switches. Under
            /admin: admin.all, a card on the hub, no nav tab. */}
        <Route path="/admin/office-settings" component={AdminOfficeSettings} />
        {/* EL-1: the TC patient email library's wording + preview, per office.
            A card on the hub, no nav tab. Its OWN ROUTE_PERMISSIONS entry
            (tc.full) beats /admin's admin.all, so TC staff can read it; saving
            is admin.all, server-side. Nothing on it sends. */}
        <Route path="/admin/patient-emails" component={AdminPatientEmails} />
        {/* SC-1: the TC settings page, moved here from /tc/settings so /admin
            is the practice's one settings hub. Gated by its OWN
            ROUTE_PERMISSIONS entry carrying tc.full, exactly what /tc/settings
            needed, not by /admin's admin.all. Reached from the /admin cards. */}
        <Route path="/admin/tc/settings" component={TcSettings} />
        {/* Platform console. Deliberately absent from ROUTE_PERMISSIONS: the
            platform tier is not a permission action, and leaving it unlisted
            means the courtesy redirect above lets a non-super_admin ARRIVE, so
            the page can explain itself instead of bouncing them silently. Every
            endpoint behind it is requireSuperAdmin()-gated regardless. */}
        <Route path="/platform" component={Platform} />
        {/* RCM module — entitlement-gated server-side (requireModule('rcm')).
            Slice 6a added the review workbench: the list a biller opens a check
            from, the remittance itself, and the per-claim Open Dental match
            panel. All three inherit rcm.read from the /rcm prefix in
            ROUTE_PERMISSIONS; the mutations behind them demand rcm.write
            server-side, which no page needs to know to render. */}
        {/* `/rcm` IS TODAY, and it is the module's default landing route — the
            first item in the nav and the first screen of a biller's morning.
            Everything else in this module is reachable from it. */}
        <Route path="/rcm" component={RcmToday} />
        {/* BRING IN — the page is gone (ruling D-18), the PATH still answers.
            It was in the nav for a whole stage and is in somebody's bookmarks,
            so it redirects to Today's *Get work in* rather than 404ing. The one
            upload surface is now Today; `tests/rcm-shell.test.tsx` fails if a
            second page grows one. */}
        <Route path="/rcm/bring-in" component={BringInRedirect} />
        <Route path="/rcm/remittances" component={RemittanceList} />
        {/* APPROVING IS A PAGE (§6). More specific route FIRST — wouter
            matches in order, and `/rcm/remittances/:id` would otherwise swallow
            `/rcm/remittances/:id/approve` and render the check instead. */}
        <Route path="/rcm/remittances/:id/approve" component={ApproveCheck} />
        {/* THE CONFIRM STEP for a check read off a scan. Like /approve, it is
            more specific than `/rcm/remittances/:id` and must be registered
            ABOVE it — wouter matches in order, and the check page would
            otherwise swallow it and render the check instead. */}
        <Route path="/rcm/remittances/:id/confirm" component={FieldConfirm} />
        <Route path="/rcm/remittances/:id" component={RemittanceDetail} />
        <Route path="/rcm/claims/:id" component={ClaimMatch} />
        {/* Slice 6c — the posting queue and the one button in this product that
            writes to a patient's chart. It inherits rcm.read from the /rcm
            prefix in ROUTE_PERMISSIONS like every other page here, so a
            `reviewer` can WATCH plans post; the Drain button itself demands
            rcm.write server-side and the page renders the server's own
            `canDrain` answer rather than inspecting a role name. */}
        <Route path="/rcm/posting" component={PostingQueue} />
        {/* The manual route out of the one thing CareIN will not do. It is a
            real page rather than prose because Slice 6a promised "the practice's
            takeback procedure" and pointed nowhere. */}
        <Route path="/rcm/sop/takeback" component={TakebackSop} />
        {/* HYG module - entitlement-gated server-side (requireModule('hyg')).
            Slice 1 is the day view and an honest dead end behind it.

            `/hyg` redirects rather than rendering: the module's front door is
            the day, and a bare prefix that 404s is a link somebody will paste.

            /hyg/visit/:aptNum is a PLACEHOLDER on purpose. Every card on the day
            view is a link, and a link that 404s teaches a hygienist the app is
            broken; one that says "this ships in Slice 2" teaches her it is
            unfinished, which is true and cheaper to believe. */}
        <Route path="/hyg">
          <Redirect to="/hyg/day" replace />
        </Route>
        <Route path="/hyg/day" component={HygDay} />
        {/* TE-2: the note template editor. Under /hyg, so hyg.read opens it
            (admin, office, hygiene) and the page itself is read-only without
            the server's canEdit. Links and an Administration card; no nav tab. */}
        <Route path="/hyg/note-templates" component={HygNoteTemplates} />
        {/* The perio chart (H4 slice 10), reached from the visit's tray. Above
            the visit route so the longer path is matched first. */}
        <Route path="/hyg/visit/:aptNum/perio" component={HygPerio} />
        <Route path="/hyg/visit/:aptNum" component={HygVisit} />
        {/* FEES module - entitlement-gated server-side (requireModule('fees')).
            Slice 2 is the import list and the preview behind it.

            `/fees` RENDERS rather than redirecting, unlike `/hyg`: the import
            list IS this module's front door, so there is no second page to send
            a bare prefix to.

            The detail route is more specific and sits after the list, which is
            safe because wouter matches exact paths — `/fees` does not swallow
            `/fees/imports/:batchId`. Both inherit fees.read from the `/fees`
            prefix in ROUTE_PERMISSIONS; the upload demands fees.write
            server-side, which no page needs to know to render.

            NOTHING under here reaches Open Dental. The preview says so on its
            face, and it stays true until the posting slice. */}
        <Route path="/fees" component={FeesImports} />
        <Route path="/fees/imports/:batchId" component={FeesImportDetail} />
        {/* TC module — entitlement-gated server-side (requireModule('tc')). */}
        <Route path="/tc" component={TcPipeline} />
        <Route path="/tc/dashboard" component={TcDashboard} />
        <Route path="/tc/nurture" component={TcNurture} />
        <Route path="/tc/guide" component={TcGuide} />
        <Route path="/tc/reports" component={TcReports} />
        {/* Bare /tc/cases (no id) belongs to the Pipeline — stale links land
            there instead of the 404 page. */}
        <Route path="/tc/cases">
          <Redirect to="/tc" replace />
        </Route>
        <Route path="/tc/cases/:id" component={TcCaseView} />
        {/* CB-1: Consult Prep is retired; its old links land on the Consult Builder. */}
        <Route path="/tc/cases/:id/prep" component={TcPrepRedirect} />
        <Route path="/tc/cases/:id/consult" component={TcConsultBuilder} />
        {/* CB-T: the consult content library (tc.full reads; tc.consult_content changes). */}
        <Route path="/tc/consult-content" component={TcConsultContent} />
        <Route path="/tc/cases/:id/post-consult" component={TcPostConsult} />
        <Route path="/tc/followups" component={TcFollowups} />
        <Route path="/tc/opportunities" component={TcOpportunities} />
        <Route path="/tc/checkout" component={TcCheckout} />
        <Route path="/tc/checkout/:id" component={TcCheckoutWorkup} />
        <Route path="/tc/referrals" component={TcReferralsHub} />
        {/* The old sign-off page's path: now the hub's sign-off view (alerts, bookmarks). */}
        <Route path="/tc/referrals/signoff" component={TcReferralSignoffRedirect} />
        <Route path="/tc/inbox" component={TcHygieneInbox} />
        {/* CO-2: the TC app's Hygiene pages are gone — the hygiene app replaces
            them, and its visit Send still lands in TC exactly as before. Their
            old addresses (bookmarks, muscle memory) redirect rather than 404:
            the handoff form to Checkout, where a same-day hygiene send now
            lands; Submissions and the old Inbox path to the TC Inbox. */}
        <Route path="/tc/hygiene">
          <Redirect to="/tc/checkout" replace />
        </Route>
        <Route path="/tc/hygiene/submissions">
          <Redirect to="/tc/inbox" replace />
        </Route>
        <Route path="/tc/hygiene/inbox">
          <Redirect to="/tc/inbox" replace />
        </Route>
        <Route path="/tc/preauth" component={TcPreauth} />
        <Route path="/tc/templates" component={TcTemplates} />
        <Route path="/tc/templates/:id" component={TcTemplateEditor} />
        <Route path="/tc/communications" component={TcCommunications} />
        <Route path="/tc/texts" component={TcTexts} />
        <Route path="/tc/gallery" component={TcGallery} />
        <Route path="/tc/present/:caseId" component={TcPresentation} />
        <Route path="/tc/library" component={TcLibrary} />
        <Route path="/tc/cob" component={TcCobCalculator} />
        <Route path="/tc/financing" component={TcFinancing} />
        {/* SC-1: the old address of the TC settings page. A redirect, keeping a
            section hash (/tc/settings#pricing → /admin/tc/settings#pricing). */}
        <Route path="/tc/settings" component={TcSettingsRedirect} />
        <Route path="/voicelab">
          <Suspense fallback={null}>
            <VoiceLab />
          </Suspense>
        </Route>
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
      {showFloatingCalc && <TcFloatingCalc />}
    </DashboardLayout>
  );
}

/**
 * Wire the api client's 401 reaction once, at the root (Roles PR B).
 *
 * Registered here rather than inside lib/api so that module stays importable
 * from the node-environment tests without dragging in a toast library or a
 * `window`. The redirect is a full page navigation on purpose: the SSO flow
 * ends in a server redirect, and a client-side route change would leave stale
 * React state (and a stale AuthContext) behind it.
 */
function useUnauthorizedRedirect(): void {
  useEffect(() => {
    setUnauthorizedHandler(() => {
      const signIn = () => {
        toast.error("Signed out — sign in again");
        login();
      };
      // CO-8: a HIDDEN window with checkout desktop alerts on holds the
      // redirect until the person comes back, so the page (and its alerts)
      // is not silently unloaded; the checkout watch raises one "signed out"
      // pop-up instead. Visible, or alerts off: redirect now, as always.
      if (deferSignInWhileHidden(signIn, resetUnauthorizedLatch)) return;
      signIn();
    });
    return () => setUnauthorizedHandler(null);
  }, []);
}

function App() {
  useUnauthorizedRedirect();
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <AuthProvider>
            <RequireAuth>
              <ModuleProvider>
                <OfficeProvider>
                  {/* The RCM posting switch, read once per office in scope
                      and handed to the header pill and every RCM screen —
                      see features/rcm/shadowMode.tsx. It sits ABOVE the
                      router because the pill it feeds lives in the shell's
                      header, not on any one page. */}
                  <RcmShadowProvider>
                  <SlotMarkersProvider>
                    {/* Renders nothing until a confirmed accepted transition
                        fires it (TC only). */}
                    <WinCelebrationProvider>
                      <Toaster position="top-right" duration={4000} closeButton />
                      <Router />
                    </WinCelebrationProvider>
                  </SlotMarkersProvider>
                  </RcmShadowProvider>
                </OfficeProvider>
              </ModuleProvider>
            </RequireAuth>
          </AuthProvider>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
