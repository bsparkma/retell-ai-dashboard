'use strict';

/**
 * The scheduled nurture sender — the scheduler (EL-2d). Beside the nightly
 * generator (services/tcNurture/scheduler.js), and the same shape:
 *
 * EVERY 15 MINUTES (config/tcNurtureSend.CRON_SCHEDULE, fixed), in the office
 * zone. Each run decides, per office, whether scheduled sending is running
 * (state.officeSendState: the send switch, the nurture switch, the email
 * channel, the office identity — ALL on) and only then runs that office's
 * pass (sender.runForOffice), which itself sends nothing outside Mon–Fri
 * 08:00–17:00 office time or on a federal holiday.
 *
 * DARK UNTIL SWITCHED ON, PER OFFICE: office_setting tc_nurture_send_enabled,
 * literal true; no row = off. TC_NURTURE_SEND_ENABLED=false is the
 * break-glass: start() arms nothing and runNow() does nothing.
 *
 * SINGLE REPLICA, ONE TENANT — the generator's two invariants and its refusal:
 * the re-entrancy guard is in-process (the container apps run at maxReplicas =
 * 1), and a run happens only when EXACTLY ONE active tenant is entitled to
 * `tc` (AMBIGUOUS_TC_TENANT otherwise). The conditional claim inside
 * sendMessage is what makes two runners — two processes, or a doubled run —
 * send each approved email at most once regardless.
 *
 * Does NOT run a pass at boot: a deploy (or a crash loop) never sends.
 */

const cron = require('node-cron');

const sendCfg = require('../../config/tcNurtureSend');
const nurtureCfg = require('../../config/tcNurture');
const { officeSendState } = require('./state');
const { runForOffice } = require('./sender');

class TcNurtureSenderScheduler {
  /**
   * @param {{ registry?: any, now?: () => Date, runForOffice?: typeof runForOffice,
   *           officeSendState?: typeof officeSendState }} [deps]
   */
  constructor(deps = {}) {
    this.deps = deps;
    /** @type {{ stop: () => void }|null} */
    this.job = null;
    this.running = false;
    /** @type {object|null} */
    this.lastRun = null;
  }

  get registry() {
    return this.deps.registry || require('../../platform/registry');
  }

  /** @returns {Promise<{ tenant: { tenant_id: string, slug?: string }|null, reason: string|null }>} */
  async resolveTenant() {
    let tenants;
    try {
      tenants = await this.registry.listTenants();
    } catch (err) {
      return { tenant: null, reason: `CONTROL_PLANE_UNREADABLE: ${(err && err.message) || err}` };
    }
    const entitled = [];
    for (const t of (tenants || []).filter((x) => x && x.status === 'active')) {
      try {
        const modules = await this.registry.getEnabledModules(t.tenant_id);
        if (Array.isArray(modules) && modules.includes('tc')) entitled.push(t);
      } catch {
        // An unreadable entitlement is NOT entitled.
      }
    }
    if (entitled.length === 0) return { tenant: null, reason: 'NO_TC_TENANT' };
    if (entitled.length > 1) return { tenant: null, reason: 'AMBIGUOUS_TC_TENANT' };
    return { tenant: entitled[0], reason: null };
  }

  /**
   * One run over every office whose scheduled sending is on. Never throws.
   * @returns {Promise<{ skipped?: string, offices: object[], at: string }>}
   */
  async runNow() {
    const now = this.deps.now ? this.deps.now() : new Date();
    const at = now.toISOString();
    if (this.running) return { skipped: 'ALREADY_RUNNING', offices: [], at };
    this.running = true;
    try {
      if (sendCfg.isKilled()) {
        const r = { skipped: 'KILLED_BY_ENV', offices: [], at };
        this.lastRun = r;
        return r;
      }
      const { tenant, reason } = await this.resolveTenant();
      if (!tenant) {
        const r = { skipped: reason || 'NO_TC_TENANT', offices: [], at };
        this.lastRun = r;
        return r;
      }
      const tenantSlug = typeof tenant.slug === 'string' ? tenant.slug : null;
      // The candidates: offices with the SEND switch on. Each is then asked
      // the whole question (state.officeSendState) before anything is read.
      const sw = await sendCfg.switchedOnOffices(this.registry, tenantSlug);
      if (sw.offices.length === 0) {
        const r = { skipped: sw.reason || 'NO_OFFICE_SWITCHED_ON', offices: [], at };
        this.lastRun = r;
        return r;
      }
      const stateOf = this.deps.officeSendState || officeSendState;
      const run = this.deps.runForOffice || runForOffice;
      const tz = nurtureCfg.timezone();
      const results = [];
      for (const office of sw.offices) {
        try {
          const state = await stateOf(this.registry, tenantSlug, office);
          if (!state.on) {
            // Off for this office: nothing sent, nothing skipped, rows wait.
            results.push({ office, off: state.reason });
            continue;
          }
          const o = await run({ tenant, office, now, tz });
          results.push(o);
          // ONE LINE PER OFFICE PER RUN, only when something was due. Counts
          // only — never a name, an address or a body.
          if (o.due || o.ceiling || o.stoppedEarly) {
            console.log(
              `[tcNurtureSender] office=${office} due=${o.due} sent=${o.sent} deferred=${o.deferred} paused=${o.paused} ` +
                `skipped=${o.skipped} opted_out=${o.optedOut} problems=${o.problems} lost_claim=${o.lostClaim} ` +
                `failed=${o.failed} errors=${o.errors} sms_untouched=${o.smsUntouched} ceiling=${o.ceiling || 'none'} ` +
                `stopped_early=${o.stoppedEarly || 'no'} ms=${o.durationMs}`
            );
          }
        } catch (err) {
          // A failed read fails THIS office closed for this run; the next office still runs.
          results.push({ office, error: (err && err.message) || String(err) });
          console.error(`[tcNurtureSender] office=${office} run failed: ${(err && err.message) || err}`);
        }
      }
      const r = { offices: results, at };
      this.lastRun = r;
      return r;
    } catch (err) {
      const r = { skipped: `RUN_FAILED: ${(err && err.message) || err}`, offices: [], at };
      this.lastRun = r;
      console.error(`[tcNurtureSender] run failed: ${r.skipped}`);
      return r;
    } finally {
      this.running = false;
    }
  }

  /** The only node-cron touchpoint, isolated for tests. */
  createJob(schedule, timezone, handler) {
    return cron.schedule(schedule, handler, { timezone });
  }

  /** Arm the 15-minute job. Harmless while dark. @returns {boolean} */
  start() {
    if (sendCfg.isKilled()) {
      console.log(`⏸️  TC nurture scheduled sender disabled (${sendCfg.KILL_ENV_KEY}=false)`);
      return false;
    }
    if (this.job) return false;
    const timezone = nurtureCfg.timezone();
    this.job = this.createJob(sendCfg.CRON_SCHEDULE, timezone, () => {
      void this.runNow();
    });
    console.log(
      `⏰ TC nurture scheduled sender armed: '${sendCfg.CRON_SCHEDULE}' (${timezone}) — sends APPROVED emails only, ` +
        `Mon–Fri 08:00–17:00 office time; dark until an office's office_setting '${sendCfg.SETTING_KEY}' is true`
    );
    return true;
  }

  stop() {
    if (this.job) {
      this.job.stop();
      this.job = null;
    }
  }
}

module.exports = new TcNurtureSenderScheduler();
module.exports.TcNurtureSenderScheduler = TcNurtureSenderScheduler;
