const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { apiRateLimiter } = require('./middleware/rateLimit');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const cookieParser = require('cookie-parser');
require('dotenv').config();

const { loadSecrets } = require('./config/secrets');
const { sanitizeUrlPath } = require('./utils/scrub');

/**
 * Async startup. Secrets are loaded FIRST (Key Vault in production via the
 * connector certificate, .env in dev). Modules that read process.env at
 * construction time — notably the Open Dental connector singleton — are
 * required INSIDE bootstrap(), after loadSecrets() has populated process.env,
 * so they never see unresolved configuration.
 */
async function bootstrap() {
  // 1) Resolve secrets before anything that depends on them.
  await loadSecrets();

  // 1b) Fail-closed (COMPLY): in production, refuse to start if the per-tenant
  //     audit store is unreachable for any active tenant — PHI must never be
  //     served without a working audit trail. No-op in non-production.
  const audit = require('./platform/audit');
  await audit.assertReady();

  // 2) Require secret-dependent routers/services (these transitively construct
  //    the OD connector, Retell, and Mango config from process.env).
  const callsRouter = require('./routes/calls');
  const agentsRouter = require('./routes/agents');
  const openDentalRouter = require('./routes/openDental');
  const openDentalSyncRouter = require('./routes/openDentalSync');
  const webhooksRouter = require('./routes/webhooks');
  const twilioWebhooksRouter = require('./routes/twilioWebhooks');
  const acsSmsWebhooksRouter = require('./routes/acsSmsWebhooks');
  const emailWebhooksRouter = require('./routes/emailWebhooks');
  const referralLinkWebhooksRouter = require('./routes/referralLinkWebhooks');
  const referralPageWebhooksRouter = require('./routes/referralPageWebhooks');
  const planPageWebhooksRouter = require('./routes/planPageWebhooks');
  const liveCallsRouter = require('./routes/liveCalls');
  const adminRouter = require('./routes/admin');
  const mangoRouter = require('./routes/mango');
  const callbacksRouter = require('./routes/callbacks');
  const unifiedCallsRouter = require('./routes/unifiedCalls');
  const analyticsRouter = require('./routes/analytics');
  const retellToolsRouter = require('./routes/retellTools');
  const retellToolsConfigRouter = require('./routes/retellToolsConfig');
  const agentConfigRouter = require('./routes/agentConfig');
  const notificationsConfigRouter = require('./routes/notificationsConfig');
  const slotMarkersRouter = require('./routes/slotMarkers');
  const authRouter = require('./routes/auth');
  const { initializeSocketHandlers } = require('./socket/socketHandler');
  const unifiedCallStore = require('./services/unifiedCallStore');
  const syncScheduler = require('./services/syncScheduler');
  const retentionScheduler = require('./services/retentionScheduler');
  const retentionConfig = require('./config/retention');
  const odHealthCheck = require('./services/odHealthCheck');
  const hygDayWarm = require('./services/hygDayWarm');
  const tcOpportunitiesSync = require('./services/tcOpportunities/scheduler');
  // Requiring it runs the nurture preset/cap assertion: a preset that breaks a
  // hard cap stops the server here, at boot (config/tcNurture.js).
  const tcNurtureGenerator = require('./services/tcNurture/scheduler');
  // EL-2d: the scheduled sender for APPROVED library campaign emails. Dark by
  // default (office_setting tc_nurture_send_enabled, no row = off).
  const tcNurtureSender = require('./services/tcNurtureSender/scheduler');
  const hygPilot = require('./config/hygPilot');
  const tcSms = require('./config/tcSms');
  const tcEmail = require('./config/tcEmail');
  const emailIdentity = require('./config/emailIdentity');
  const officeRegistry = require('./platform/officeRegistry');
  const { requireDashboardAuth, socketAuth } = require('./middleware/auth');
  const { tenantContext, requireModule } = require('./middleware/tenantContext');
  const { requirePermission, requireReadWrite, requireSuperAdmin } = require('./config/permissions');

  const app = express();
  // Default ports: 5003 in production, 5103 in dev. PORT env var overrides both.
  const PORT =
    process.env.PORT || (process.env.NODE_ENV === 'production' ? 5003 : 5103);

  // Parse CORS origins (supports comma-separated list in env). Always include new dashboard (3005).
  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(o => o.trim()).filter(Boolean)
    : ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:3004', 'http://localhost:3005'];
  if (!corsOrigins.includes('http://localhost:3005')) {
    corsOrigins.push('http://localhost:3005');
  }

  const PRODUCTION_DOMAINS = [
    'https://carein-do.flamingketchup.com',
    'http://carein-do.flamingketchup.com',
  ];
  PRODUCTION_DOMAINS.forEach(domain => {
    if (!corsOrigins.includes(domain)) corsOrigins.push(domain);
  });

  // Create HTTP server for Socket.IO
  const server = http.createServer(app);

  // Initialize Socket.IO with CORS settings
  const io = new Server(server, {
    cors: {
      origin: corsOrigins,
      methods: ['GET', 'POST'],
      credentials: true
    },
    pingTimeout: 60000,
    pingInterval: 25000
  });

  // Require DASHBOARD_API_TOKEN on Socket.IO connections so live transcripts
  // and call events aren't readable by anyone who can reach the server.
  io.use(socketAuth);

  // Initialize Socket.IO event handlers
  initializeSocketHandlers(io);

  // Trust proxy — how many hops sit in front of this process.
  //
  // Prod is Container Apps ingress → Caddy → backend, i.e. TWO proxies, and the old
  // value of 1 was one short: req.ip resolved to Caddy's internal address, so every
  // user in the practice shared one rate-limit bucket (see middleware/rateLimit.js).
  // Env-overridable because this is a deployment topology detail, not a code constant —
  // if a proxy is added or removed, that should not need a release.
  const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? '2', 10);
  app.set('trust proxy', Number.isFinite(trustProxyHops) ? trustProxyHops : 2);

  // Middleware (relax Helmet cross-origin so dashboard on 3005 can read API responses)
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginEmbedderPolicy: false
  }));
  // CORS: allow new dashboard (3005) and others; explicit methods/headers so preflight succeeds
  app.use(cors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept']
  }));
  // Redact PHI (query strings, name/phone path params) from request logs.
  morgan.token('url', (req) => sanitizeUrlPath(req.originalUrl || req.url));
  app.use(morgan('combined'));

  // Structured access log — append-only JSONL for HIPAA audit trail
  const _accessLogStream = fs.createWriteStream(
    path.join(__dirname, '..', 'data', 'access-log.jsonl'),
    { flags: 'a' }
  );

  app.use((req, res, next) => {
    if (req.path === '/api/health' || req.path.startsWith('/api/webhooks')) return next();
    const started = Date.now();
    res.on('finish', () => {
      const entry = {
        ts: new Date().toISOString(),
        method: req.method,
        path: sanitizeUrlPath(req.originalUrl || req.path),
        status: res.statusCode,
        ms: Date.now() - started,
        ip: req.ip || req.socket?.remoteAddress || null,
        ua: req.headers['user-agent'] || null,
      };
      _accessLogStream.write(JSON.stringify(entry) + '\n');
    });
    next();
  });

  // Capture raw body for HMAC signature verification (e.g. Retell webhooks).
  // Without this, signature verification cannot use the raw body Retell signed.
  app.use(express.json({
    verify: (req, _res, buf) => {
      if (buf && buf.length) req.rawBody = buf.toString('utf8');
    },
  }));
  // Same raw-body capture for form posts: Twilio's webhooks are
  // application/x-www-form-urlencoded and X-Twilio-Signature is computed over
  // the exact parameters sent (routes/twilioWebhooks.js validates against the
  // RAW body, not the extended parser's reshaping of it).
  app.use(express.urlencoded({
    extended: true,
    verify: (req, _res, buf) => {
      if (buf && buf.length) req.rawBody = buf.toString('utf8');
    },
  }));
  // Parse cookies so the Entra SSO session cookie is available to /auth and the gate.
  app.use(cookieParser());

  // Rate limiting. Mounted AFTER cookieParser — it buckets per signed-in user, and the
  // identity lives in the SSO session cookie. Mounted BEFORE /auth and /api so sign-in
  // traffic is covered too; it exempts webhooks, health and the live Retell tools path
  // itself (see middleware/rateLimit.js), rather than relying on where it sits.
  app.use(apiRateLimiter);

  // Entra SSO routes (sign-in/callback/logout/me). Mounted OUTSIDE the /api
  // bearer gate so unauthenticated users can reach the sign-in flow.
  app.use('/auth', authRouter);

  // Auth gate for /api/*: a valid Entra SSO session cookie OR the shared
  // dashboard bearer token. Webhooks (HMAC-authenticated) and the health check
  // are exempt so monitors and Retell can still reach them.
  app.use(
    '/api',
    requireDashboardAuth({
      // /retell-tools/* is authenticated via Retell's HMAC signature instead
      // of the dashboard bearer token; see backend/routes/retellTools.js.
      exempt: [/^\/webhooks(\/|$)/, /^\/health$/, /^\/retell-tools(\/|$)/],
    })
  );

  // Tenant context: resolve req.tenant from the authenticated user and fail
  // closed (403) if none resolves. Runs AFTER the auth gate, with the SAME
  // exempt paths — webhooks/health/retell-tools carry no user identity and
  // must not require a tenant. Prereq: carein_control reachable (CONTROL_DB_URL
  // in dev / Key Vault 'control-db-url' in prod, migrations applied).
  app.use(
    '/api',
    tenantContext({
      // /mango/dev/seed is a staging-only synthetic seeder (ALLOW_MANGO_DEV_SEED-gated,
      // 403 in prod). It still requires the shared bearer token (auth gate above) but
      // carries no user identity and needs no tenant, so it's tenant-exempt like webhooks.
      exempt: [/^\/webhooks(\/|$)/, /^\/health$/, /^\/retell-tools(\/|$)/, /^\/mango\/dev\/seed$/],
    })
  );

  // Routes.
  //
  // Module entitlement (LOGICAL gating, no URL changes): every tenant-scoped
  // route group belongs to a module and is guarded by requireModule(). The
  // guard runs after tenantContext, so req.tenant.modules is populated; it
  // fails closed (403 MODULE_NOT_ENTITLED) when the module isn't enabled OR
  // when tenant context is missing entirely.
  //
  // NEVER guarded (no tenant context by design — a module guard would 403 them):
  //   /api/webhooks/*     Retell/Mango webhooks (HMAC-verified)
  //   /api/retell-tools/* LIVE voice-agent tools (Retell HMAC-verified)
  //   /api/health         monitors
  //   /auth/*             SSO sign-in flow (mounted outside /api entirely)
  //   /api/mango/dev/seed staging-only seeder (tenant-exempt upstream)
  const voiceModule = requireModule('voice');

  // Role gating (Roles PR A). Module entitlement answers "does this PRACTICE
  // buy the product?"; permissions answer "may this PERSON do this?". Both are
  // fail-closed and both run before any handler.
  //
  // The voice surface is gated read-vs-write at the mount so the 'tc' role is
  // genuinely read-only across all of it rather than on the routes someone
  // remembered to decorate. Routes that cost money (sync, transcribe), write to
  // Open Dental, or cross into TC carry their OWN stronger gate inside their
  // router — the specific gate narrows this one, never the reverse.
  //
  // Action names live in ONE map (backend/config/permissions.js). No role
  // literal appears in this file or in any route file.
  const voiceSurface = requireReadWrite('voice.read', 'voice.write');

  // Legacy on-disk Mango recordings (MP3, scraper-era; current playback uses the
  // proxy GET /api/mango/calls/:callId/recording). Recordings are PHI audio, so
  // this static mount sits BELOW the auth gate + tenant context and carries the
  // voice module guard like the rest of /api/mango. It must never be registered
  // above the auth gate — that served recordings unauthenticated on the public
  // hostname (see backend/test/recordingsAuthGate.test.js).
  app.use(
    '/api/mango/recordings',
    voiceModule,
    voiceSurface,
    express.static(path.join(__dirname, 'recordings', 'mango'))
  );

  app.use('/api/calls', voiceModule, voiceSurface, callsRouter);
  app.use('/api/agents', voiceModule, voiceSurface, agentsRouter);
  app.use('/api/opendental', voiceModule, voiceSurface, openDentalRouter);
  // Triggering an OD sync is a sync action, not ordinary bookkeeping.
  app.use(
    '/api/opendental-sync',
    voiceModule,
    requireReadWrite('voice.read', 'voice.sync'),
    openDentalSyncRouter
  );
  // Twilio (TC text messaging, item 39). Registered BEFORE /api/webhooks so it
  // answers its own paths, and inside the /api/webhooks exemption from the SSO
  // gate, tenant gate and rate limiter: no user identity, no module guard.
  // It authenticates every request itself (X-Twilio-Signature) and resolves its
  // tenant from TWILIO_TENANT_SLUG through the registry — see the router header.
  app.use('/api/webhooks/twilio', twilioWebhooksRouter);
  // ACS SMS (TC text messaging, item 48 — the default provider). Same
  // placement and reasoning as Twilio: Event Grid carries no user identity, so
  // it rides the /api/webhooks exemptions with no module guard. It
  // authenticates every request itself (X-CareIN-Webhook-Token, a Key Vault
  // shared secret Event Grid sends as a secret delivery header) and resolves
  // its tenant from TC_SMS_ACS_TENANT_SLUG — see the router header. It never
  // sends.
  app.use('/api/webhooks/acs-sms', acsSmsWebhooksRouter);
  // TC email unsubscribe link (item 40). Same placement and the same reasoning
  // as Twilio: a patient's browser or mail client carries no user identity, so
  // it rides the /api/webhooks exemptions with no module guard. It needs no
  // signature because its token IS the credential (32 random bytes per email,
  // stored hashed); it answers every token outcome with one constant page and
  // resolves its tenant from TC_EMAIL_TENANT_SLUG — see the router header.
  app.use('/api/webhooks/email', emailWebhooksRouter);
  // Referral email links (R5b): the specialist's "We received this referral" /
  // "The patient is scheduled" and the patient's "I've scheduled my
  // appointment". Same placement and reasoning as the unsubscribe link: the
  // clicker carries no user identity, so it rides the /api/webhooks exemptions
  // with no module guard. Its token IS the credential (32 random bytes, stored
  // hashed, single use, 60 days); it answers every dead token with one
  // constant page, carries its OWN rate limiter (the app-wide one exempts
  // /api/webhooks), audits every hit, and resolves its tenant from
  // TC_EMAIL_TENANT_SLUG — see the router header.
  app.use('/api/webhooks/referral-link', referralLinkWebhooksRouter);
  // SP-1a: the secure referral page ("View referral securely"). Same placement
  // and reasoning as the referral links: a specialist's browser carries no user
  // identity, so no module guard; its token names its tenant (public_link_index,
  // no legacy fallback), it emails a one-time code to the address the referral
  // went to, carries its OWN rate limiter and session cookie, audits every hit,
  // and answers the neutral page for every dead token or switched-off office.
  app.use('/api/webhooks/referral-page', referralPageWebhooksRouter);
  // CB-P1: the patient's treatment plan page ("View your plan securely"). Same
  // placement and reasoning as the secure referral page: a patient's browser
  // carries no user identity, so no module guard; its token names its tenant
  // (public_link_index kind 'plan_page', no legacy fallback), it emails a
  // one-time code to the address the plan went to, carries its OWN rate
  // limiter and session cookie, audits every hit, and answers one calm page
  // for every dead, revoked or switched-off link.
  app.use('/api/webhooks/plan-page', planPageWebhooksRouter);
  app.use('/api/webhooks', webhooksRouter);
  app.use('/api/live-calls', voiceModule, voiceSurface, liveCallsRouter);
  // OB-1: the /admin hub's read-only "Practice setup" card. The hub's own gate
  // (admin.all) and NO module guard: whether a practice is set up is a property
  // of the practice, not of the voice product, so a TC-only practice gets it
  // too. MOUNTED ABOVE /api/admin on purpose, so this one path answers without
  // the voice guard and every other /api/admin path still meets it below.
  app.use('/api/admin/setup-status', requirePermission('admin.all'), require('./routes/setupStatus'));
  // MT-2c (ruling A): the practice's own per-office settings — the Developer
  // Console's switch handlers (routes/officeSwitches.js), behind /admin's gate
  // and each switch's module guard instead of requireSuperAdmin(). ABOVE
  // /api/admin for the same reason as setup-status: a TC-only practice has no
  // voice module. Tenant from the session, office checked against it.
  app.use('/api/admin/office-settings', requirePermission('admin.all'), require('./routes/adminOfficeSettings'));
  // The Admin page: scheduler start/stop, cost ceilings, queues, config. Tenant
  // 'admin' only — this is the one surface 'office' does not get.
  app.use('/api/admin', voiceModule, requirePermission('admin.all'), adminRouter);
  // Tenant user management (Roles PR B). Deliberately NOT behind the voice
  // module guard: managing who works here is a property of the practice, not
  // of any product they bought. A TC-only tenant still needs a Users page.
  app.use('/api/users', requirePermission('admin.all'), require('./routes/users'));
  // The Practice staff page (hygienists' names, licences, sign-ins) — the Users
  // page's gate, not the console's: the office manager edits these. MOUNTED
  // ABOVE /api/platform on purpose, so this one path answers under admin.all
  // and every other /api/platform path still meets requireSuperAdmin below.
  app.use('/api/platform/hyg-staff', requirePermission('admin.all'), require('./routes/hygStaff'));
  // Print templates (CO-3): the school/work excuse and appointment card wording
  // and letterhead, per office. Same gate and the same reason: the office
  // manager edits them, so this path also sits ABOVE the super_admin mount.
  app.use('/api/platform/print-templates', requirePermission('admin.all'), require('./routes/printTemplates'));
  // The Platform Console (PR C): the tenant catalog, module entitlements, and
  // the call-store retention policy. NO module guard, deliberately — entitlement
  // answers "did this practice buy the product?", and this is the surface that
  // decides the answer, so gating it on a module would be circular. Tenant
  // 'admin' is not enough: requireSuperAdmin() is the platform tier, and it does
  // not admit the shared machine token either.
  app.use('/api/platform', requireSuperAdmin(), require('./routes/platform'));
  // /dev/seed is tenant-exempt upstream, so it has no req.userRole to check and
  // must be permission-exempt for the same reason (it is ALLOW_MANGO_DEV_SEED-
  // gated and 403s in prod on its own).
  app.use(
    '/api/mango',
    requireModule('voice', { exempt: [/^\/dev\/seed$/] }),
    requireReadWrite('voice.read', 'voice.write', { exempt: [/^\/dev\/seed$/] }),
    mangoRouter
  );
  app.use('/api/callbacks', voiceModule, voiceSurface, callbacksRouter);
  // Two exempt paths, both SHELL CONFIG rather than call data:
  //
  //   /sync-status  the "last synced" caption, polled by every signed-in shell.
  //   /offices      the office roster (key, display name, odConnected). Every
  //                 office-scoped surface in the product has to know the
  //                 practice's offices before it can render a picker — including
  //                 the TC and hygiene pages, whose users hold no voice
  //                 permission at all. Gating this on voice.read is what made
  //                 every hygiene page show the zero-office dead end.
  //
  // Neither carries PHI. Everything else here is gated, and the paid/PHI-writing
  // routes carry stronger gates inside the router. The MODULE guard still applies
  // to both: this opens the roster to every USER, not to every tenant.
  app.use(
    '/api/unified-calls',
    voiceModule,
    requireReadWrite('voice.read', 'voice.write', { exempt: [/^\/sync-status$/, /^\/offices$/] }),
    unifiedCallsRouter
  );
  app.use('/api/analytics', voiceModule, voiceSurface, analyticsRouter);
  app.use('/api/retell-tools', retellToolsRouter);
  app.use('/api/retell-tools-config', voiceModule, voiceSurface, retellToolsConfigRouter);
  app.use('/api/agent-config', voiceModule, voiceSurface, agentConfigRouter);
  app.use('/api/notifications-config', voiceModule, voiceSurface, notificationsConfigRouter);
  app.use('/api/slot-markers', voiceModule, voiceSurface, slotMarkersRouter);

  // Voice lab (queue item 34) — a STAGING-ONLY measurement page's one token
  // route. Mounted only when VOICE_LAB=1 AND the process is not production
  // (config/voiceLab.js); otherwise /api/voicelab/* falls through to the 404.
  // No module guard and no entitlement row by design: it is not a product, it
  // touches no tenant data, and it sits below the auth gate + tenant context
  // like every other /api route. Audio never reaches this backend.
  require('./routes/voiceLab').mountVoiceLab(app);

  // TC (Treatment Coordinator) module — Slice 3 backend port. ONE mount for
  // the whole /api/tc/* surface, behind its own module guard. Ships DARK: no
  // tenant is entitled to 'tc' yet, so everything under it 403s until the
  // entitlement flips (intentional — see routes/tc/index.js).
  app.use('/api/tc', requireModule('tc'), require('./routes/tc'));

  /*
   * HYG (Hygiene) module — H1 slice 1. ONE mount for the whole /api/hyg/*
   * surface. Ships DARK for the same reason TC and RCM did: 'hyg' entered the
   * tenant_module vocabulary in migration 1788100000000 and no tenant is
   * entitled to it, so everything under it 403s MODULE_NOT_ENTITLED until the
   * entitlement flips from the Platform Console.
   *
   * requireReadWrite rather than a single read gate, and hyg.write exists in
   * config/permissions.js ahead of its first use, so the first mutation slice 2
   * adds demands the strong action BY CONSTRUCTION. Slice 1 has no non-GET
   * route at all, which is what makes that free to do now and awkward to
   * retrofit later.
   *
   * NO exemption list. Slice 1 needs none, and one added speculatively is one
   * nobody reviewed — see routes/hyg/index.js.
   *
   * Office scoping is router-wide one level down, so a route added under this
   * mount cannot forget it. Per-OFFICE readiness (hyg.odEnabled, default false
   * everywhere) is a third, narrower gate inside the routes: entitlement says
   * the practice bought it, permission says this person may use it, and the
   * office switch says this location has been switched on.
   */
  app.use(
    '/api/hyg',
    requireModule('hyg'),
    requireReadWrite('hyg.read', 'hyg.write'),
    require('./routes/hyg')
  );

  /*
   * FEES (Fee Schedule) module — slice 1: scaffold, parse, preview. ONE mount
   * for the whole /api/fees/* surface. Ships DARK for the same reason TC, RCM
   * and HYG did: 'fees' entered the tenant_module vocabulary in migration
   * 1788700000000 and no tenant is entitled to it, so everything under it 403s
   * MODULE_NOT_ENTITLED until the entitlement flips from the Platform Console.
   *
   * requireReadWrite, applied by HTTP METHOD, so POST /imports — the upload —
   * demands fees.write by construction rather than by the route remembering to
   * decorate itself.
   *
   * NO exemption list. Slice 1 needs none, and one added speculatively is one
   * nobody reviewed — see routes/fees/index.js.
   *
   * Office scoping is router-wide one level down, so a route added under this
   * mount cannot forget it. There is no third, per-office gate here as there is
   * for hygiene: this slice reaches no Open Dental database at all, so there is
   * no per-office readiness to check.
   */
  app.use(
    '/api/fees',
    requireModule('fees'),
    requireReadWrite('fees.read', 'fees.write'),
    require('./routes/fees')
  );

  // Required once, above the mount, because the mount's own guard needs the
  // router's exported QUEUE_PATHS — the exceptions belong to the module that
  // owns those routes, not to this file.
  const rcmRouter = require('./routes/rcm');

  // RCM (Revenue Cycle Management) module — Slice 3 mount. ONE mount for the
  // whole /api/rcm/* surface. Ships DARK for the same reason TC did: no tenant
  // is entitled to 'rcm' yet, so everything under it 403s MODULE_NOT_ENTITLED
  // until the entitlement flips from the Platform Console.
  //
  // requireReadWrite rather than a single read gate: a mutation this module
  // grows must demand rcm.write by construction rather than by whoever adds it
  // remembering. Office scoping is router-wide one level down — see
  // routes/rcm/index.js for the ordering constraint that keeps it so.
  //
  // QUEUE_PATHS are the module's own enumerated exceptions (D-9): POSTs a
  // read-tier reviewer must be able to press. `writeExempt`, not `exempt` — a
  // GET later added at one of those paths still needs rcm.read. They carry
  // requirePermission('rcm.queue') at the route.
  app.use(
    '/api/rcm',
    requireModule('rcm'),
    requireReadWrite('rcm.read', 'rcm.write', { writeExempt: rcmRouter.QUEUE_PATHS }),
    rcmRouter
  );

  // Health check endpoint
  app.get('/api/health', async (req, res) => {
    const liveCallManager = require('./services/liveCallManager');
    const { getConnectedClientCount } = require('./socket/socketHandler');

    let connectedClients = 0;
    try {
      connectedClients = await getConnectedClientCount();
    } catch (e) {
      // Ignore errors getting client count
    }

    // Open Dental status reflects the active integration mode. In 'api' mode
    // (CareIN's default) the service is configured when an API base URL is set;
    // only a direct-DB mode reports on OPENDENTAL_DB_URL.
    const odMode = (process.env.OPENDENTAL_INTEGRATION_MODE || '').trim().toLowerCase();
    const odApiBaseUrl = process.env.OPENDENTAL_API_BASE_URL || process.env.OD_API_URL;
    const odDirectDbModes = ['db', 'database', 'mysql', 'direct'];
    let openDentalStatus;
    if (odMode === 'api') {
      openDentalStatus = odApiBaseUrl ? 'api configured' : 'not configured';
    } else if (odDirectDbModes.includes(odMode)) {
      openDentalStatus = process.env.OPENDENTAL_DB_URL ? 'database configured' : 'not configured';
    } else {
      // No explicit mode: prefer API base URL, then a direct-DB URL.
      openDentalStatus = odApiBaseUrl ? 'api configured' :
                         process.env.OPENDENTAL_DB_URL ? 'database configured' : 'not configured';
    }

    res.json({
      status: 'OK',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      services: {
        retell: 'connected',
        openDental: openDentalStatus,
        socketIO: 'active'
      },
      realtime: {
        connected_clients: connectedClients,
        active_calls: liveCallManager.getActiveCount(),
        emergency_calls: liveCallManager.getEmergencyCalls().length
      }
    });
  });

  // Error handling middleware
  app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({
      message: 'Something went wrong!',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  });

  // 404 handler
  app.use('*', (req, res) => {
    res.status(404).json({ message: 'Route not found' });
  });

  // Retire EOB extractions a previous process was running when it died. A row
  // left at 'processing' claims work is happening when the in-process queue that
  // owned it no longer exists.
  //
  // MUST stay ABOVE server.listen(): the sweep marks EVERY 'processing' row
  // failed, so running it once the port is open would let it race an extraction
  // this process had just started. It also depends on maxReplicas=1 — see
  // services/rcm/eobStartupSweep.js. Never blocks startup.
  await require('./services/rcm/eobStartupSweep')
    .sweepInterruptedExtractions()
    .catch((err) => console.warn('[rcm/eob] startup sweep failed:', err && err.message));

  // RCM Slice 6c — re-home posting plans a dead process left mid-flight.
  //
  // A row stuck at 'posting' claims a chart write is under way in a process that
  // no longer exists. Unlike the extraction sweep above it does NOT fail those
  // rows: it puts them back to 'approved' so a human can press Drain again, and
  // draining re-reads Open Dental first and resumes from what the chart shows.
  //
  // IT DOES NOT DRAIN. A container restart must never post a payment nobody
  // asked for.
  //
  // Same two load-bearing conditions as the extraction sweep: it MUST stay above
  // server.listen(), so no request served by this process can have set a row to
  // 'posting' yet, and it depends on maxReplicas=1 — see
  // services/rcm/postingDrain.js. Never blocks startup.
  await require('./services/rcm/postingDrain')
    .sweepInterruptedPostings()
    .catch((err) => console.warn('[rcm/drain] startup sweep failed:', err && err.message));

  // Initialize unified call store and start server
  await unifiedCallStore.initialize().then(async () => {
    server.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
      console.log(`📊 Dashboard API ready at http://localhost:${PORT}/api`);
      console.log(`🔌 Socket.IO ready for real-time connections`);
      console.log(`📞 Webhook endpoint: http://localhost:${PORT}/api/webhooks/retell`);
      console.log(`📁 Unified call store initialized with ${unifiedCallStore.getStats().totalCalls} calls`);
    });

    // --- Post-startup sync pipeline (non-blocking) ---

    // 1. Immediate Retell sync on startup
    console.log('🔄 Running initial Retell sync...');
    syncScheduler.runRetellSync({ limit: 1000 }).catch(err =>
      console.error('Initial Retell sync error:', err.message)
    );

    // 2. Periodic Retell sync every 15 minutes. Same cadence as before; the timer now
    //    lives in the scheduler so it can report when the next automatic pull lands
    //    (the worklist's "next auto …" caption reads it via /unified-calls/sync-status).
    syncScheduler.startRetellAutoSync();

    // 3. Start Mango sync scheduler (cron-based, default: every hour at :15)
    syncScheduler.start();

    // 4. Start the nightly retention prune (default 3:30am America/Chicago).
    //    Kept separate from syncScheduler on purpose — see services/retentionScheduler.js.
    //    NOT run at startup: a container restart must never be the thing that
    //    destroys records, and the store has just finished loading.
    //
    //    The stored window is read from the control plane BEFORE start(), which
    //    decides whether to schedule at all: with a stored window of 60 and
    //    CALL_RETENTION_DAYS=0 in the environment, starting first would read the
    //    environment's kill switch and never arm the job. Awaited for the same
    //    reason. A failure here is not fatal — refreshFromDb() never throws, and
    //    runNow() refuses to prune on an unknown policy.
    await retentionConfig.refreshFromDb();
    retentionScheduler.start();

    //    The office registry (MT-1a). DARK: read once so the parity tripwire in
    //    config/officeAgents.js and config/odOffices.js can compare the control
    //    plane's `office` rows with the code maps and warn on any drift. Every
    //    consumer keeps answering from the code maps whatever this finds.
    //    refreshFromDb never throws; an unreachable control plane just logs.
    await officeRegistry.refreshFromDb();
    officeRegistry.startRefreshTimer();

    //    (MT-2d) The tripwire that compared office_setting with platform_setting
    //    is retired: office_setting is the only table the ten per-office
    //    settings are written to and served from, so there is no second copy
    //    to compare. The office REGISTRY's tripwire (config/officeAgents.js,
    //    config/odOffices.js) stays.

    // 5. Start the per-office Open Dental health check (default every 5 min).
    //    This is the DELIBERATE replacement for the 3-minute self-polling loop
    //    that used to live inside the OD client — a loop that made ~25,000 OD
    //    calls a day into an event with no listeners, and whose error spam was
    //    nonetheless our only outage detector. See services/odHealthCheck.js.
    //
    //    Started here rather than from the client's constructor so it can be
    //    stopped on SIGTERM like every other scheduled job, and so it covers
    //    EVERY office rather than whichever one the singleton happens to hold.
    odHealthCheck.start();

    // 6. Arm the hygiene morning warm (default 7:45am America/Chicago).
    //    Open Dental throttles at 1 req/s per credential and has no bulk patient
    //    read, so naming a 40-patient day from cold is 40+ seconds in front of
    //    somebody standing at a chair. This pre-fetches those records before the
    //    practice opens. See services/hygDayWarm.js.
    //
    //    Warms ONLY offices with hygiene switched on — which is none of them
    //    today, so on every current environment this schedules a job that finds
    //    nothing to do. That is the intended shape: the warm must never be the
    //    thing that starts talking to a practice.
    //
    //    Unlike the health check it does NOT fire a pass at startup: a deploy in
    //    the middle of the afternoon must not put a patient fan-out on a
    //    credential people are using.
    //    The pilot switch is read from the control plane FIRST, and awaited, so
    //    the warm's own "which offices are eligible" line is honest at boot
    //    rather than reporting the hardcoded floor. refreshFromDb never throws;
    //    a control plane that could not be reached leaves every office OFF,
    //    which is the safe direction. See config/hygPilot.js.
    //    MT-2b: the switch is read per TENANT from office_setting — every
    //    active tenant once now (officeSettings.refreshActiveTenants), which is
    //    also the read the email identity and the six TC switches serve from.
    await require('./platform/officeSettings').refreshActiveTenants();
    //    Then say so, once, if somebody has set HYG_OD_ENABLED_<OFFICE>=true:
    //    that variable can only DISABLE an office, so it is doing nothing —
    //    and a variable that quietly does nothing is its own incident.
    hygPilot.warnAboutInertEnvOverrides();
    //    Then keep it fresh, so a value written straight into the control DB by
    //    a runbook reaches the request path without a restart. A CONSOLE write
    //    does not wait for this — it refreshes inline and is in force for the
    //    next request.
    hygPilot.startRefreshTimer();

    //    TC text messaging kill switch (item 39). Same pattern: read the stored
    //    value before anything could send, then keep it fresh. It never throws;
    //    an unreachable control plane leaves texting OFF unless the env
    //    fallback says otherwise. The adapter also re-reads it before every send.
    await tcSms.refreshFromDb();
    tcSms.startRefreshTimer();
    console.log(`[tcSms] text messaging ${tcSms.smsEnabled() ? 'ON' : 'OFF'} (source=${tcSms.source()})`);

    //    TC email kill switch (item 40). The same pattern as texting.
    await tcEmail.refreshFromDb();
    tcEmail.startRefreshTimer();
    console.log(`[tcEmail] email sending ${tcEmail.emailEnabled() ? 'ON' : 'OFF'} (source=${tcEmail.source()})`);

    //    The offices' in-app email identity (R5c): reply-to, practice name and
    //    phone saved in Settings beat the app settings. Read before anything
    //    could send, then keep fresh (5 min); a save refreshes it inline.
    //    Never throws; an unreadable control plane leaves the app settings
    //    answering, exactly as before this existed.
    //    MT-2b: already read above with every other per-office setting (one
    //    shared office_setting read per tenant); this only arms its timer.
    emailIdentity.startRefreshTimer();

    hygDayWarm.start();

    // 7. Arm the nightly TC Opportunities sync (default 02:30 America/Chicago,
    //    item 41). DARK: each pass reads platform_setting['tc_opportunities_sync']
    //    first and does nothing until an office is switched on there. No pass at
    //    boot. See services/tcOpportunities/scheduler.js.
    tcOpportunitiesSync.start();

    // 8. Arm the nightly TC nurture generator (default 05:00 America/Chicago,
    //    item 47). DRAFTS ONLY — it writes tc_messages drafts a human approves;
    //    it never sends. DARK: each pass reads platform_setting['tc_nurture_enabled']
    //    first. No pass at boot. See services/tcNurture/scheduler.js.
    tcNurtureGenerator.start();

    // 9. Arm the TC nurture SCHEDULED SENDER (every 15 minutes, EL-2d). It
    //    sends only emails a person approved word for word, through
    //    messaging.sendMessage and every gate it runs, Mon–Fri 08:00–17:00
    //    office time, never on a federal holiday. DARK: an office runs only
    //    when its office_setting tc_nurture_send_enabled is true AND nurture
    //    and email are on. No pass at boot. See services/tcNurtureSender/.
    tcNurtureSender.start();

    // (M3) The startup `transcribeUntranscribedMango` backfill was removed: it keyed on
    // `recording_path`, which the API ingest path never sets, so it found zero candidates
    // on every run (diagnosis H2). Re-transcribing an already-ingested call is M4's
    // on-demand button over the store, not an automatic startup sweep.

  }).catch(error => {
    console.error('Failed to initialize unified call store:', error);
    process.exit(1);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    console.log('Received SIGTERM, shutting down gracefully...');
    retentionScheduler.stop();
    odHealthCheck.stop();
    hygDayWarm.stop();
    tcOpportunitiesSync.stop();
    tcNurtureGenerator.stop();
    tcNurtureSender.stop();
    hygPilot.stopRefreshTimer();
    tcSms.stopRefreshTimer();
    tcEmail.stopRefreshTimer();
    officeRegistry.stopRefreshTimer();
    await unifiedCallStore.shutdown();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    console.log('Received SIGINT, shutting down gracefully...');
    retentionScheduler.stop();
    odHealthCheck.stop();
    hygDayWarm.stop();
    tcOpportunitiesSync.stop();
    tcNurtureGenerator.stop();
    tcNurtureSender.stop();
    hygPilot.stopRefreshTimer();
    tcSms.stopRefreshTimer();
    tcEmail.stopRefreshTimer();
    officeRegistry.stopRefreshTimer();
    await unifiedCallStore.shutdown();
    process.exit(0);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err && err.message ? err.message : err);
  process.exit(1);
});
