'use strict';

/**
 * The per-office settings in office_setting, and how each one's per-office
 * entries are judged: the ten MT-2 moved from platform_setting, then (SP-1a)
 * tc_referral_secure_page_enabled, (EL-2d) tc_nurture_send_enabled, (CB-P1)
 * tc_plan_page_enabled and (CB-A) tc_plan_accept_enabled, which were born in
 * office_setting and never had a
 * platform_setting map (so the MT-2a backfill does not name them).
 *
 * The CLOSED vocabulary is enforced twice: here, and by the CHECK in the
 * newest control migration that sets it (migrations/1790200000000_tc_plan_
 * accept_control.js, CB-A). officeSettingsSeed.test.js pins that the two lists
 * are the same.
 *
 * NOT HERE, DELIBERATELY: tc_email_enabled, tc_sms_enabled and
 * call_retention_days. They are process-wide and stay in platform_setting.
 *
 * mirrorEntries() is the twin of the backfill's frozen planBackfill(): the
 * per-office entries of a platform_setting map that the key's own reader would
 * honour. Since MT-2d nothing in the running server mirrors a map (writes are
 * one office_setting row each, registry.setOfficeSetting); it is kept for the
 * test suites that model a platform_setting-shaped store, and for the
 * backfill-equivalence proof (officeSettingsSeed.test.js).
 *
 * NO CYCLE. platform/registry.js requires this module lazily (inside
 * setPlatformSetting / setOfficeSetting), and this module requires the readers'
 * helpers lazily (inside mirrorEntries), because config/emailIdentity.js
 * requires the registry.
 */

/**
 * The tenant the MT-2a dual-write and backfill were for: the per-office maps
 * in platform_setting had no tenant dimension and were this tenant's settings.
 * Still (MT-2b, unchanged by MT-2d) the only tenant whose readers honour an env
 * `=true` FALLBACK, and the only tenant whose settings the persist functions
 * accept a write for.
 */
const MT2A_TENANT_SLUG = 'carein';

/**
 * @typedef {'switch'|'map'|'on'|'identity'} SettingKind
 *   switch    config/tcOfficeSwitch.js: an office absent from the map is "nobody
 *             chose" (null), and the env fallback answers.
 *   map       config/hygPilot.js: a usable row answers for EVERY office; absent
 *             from it means false. No row means null.
 *   on        config/tcNurture.js / config/tcOpportunities.js: an office is ON
 *             only when mapped to the literal true; everything else is OFF, and
 *             there is no layer below that can tell "absent" from "false".
 *   identity  config/emailIdentity.js: an object of normalized fields.
 */

/** @type {Readonly<Record<string, SettingKind>>} */
const KIND = Object.freeze({
  tc_checkout_enabled: 'switch',
  tc_od_sync_enabled: 'switch',
  tc_auto_checkout_enabled: 'switch',
  tc_referrals_enabled: 'switch',
  tc_referral_email_enabled: 'switch',
  tc_referral_patient_email_enabled: 'switch',
  hyg_od_enabled: 'map',
  tc_nurture_enabled: 'on',
  tc_opportunities_sync: 'on',
  tc_email_identity: 'identity',
  // SP-1a: the secure referral page, per office. Same factory and rules as
  // tc_referral_patient_email_enabled (config/tcOfficeSwitch.js).
  tc_referral_secure_page_enabled: 'switch',
  // EL-2d: the scheduled nurture sender, per office. ON only for a literal
  // true, like tc_nurture_enabled (config/tcNurtureSend.js); no env turns it on.
  tc_nurture_send_enabled: 'on',
  // CB-P1: the patient's treatment plan page, per office. Same factory and
  // rules as tc_referral_secure_page_enabled (config/tcOfficeSwitch.js): no
  // row = OFF; an env `=true` answers only as tenant carein's fallback.
  tc_plan_page_enabled: 'switch',
  // CB-A: "Accept this plan" on the plan page, per office. Same factory and
  // rules as tc_plan_page_enabled; default OFF.
  tc_plan_accept_enabled: 'switch',
});

const OFFICE_SETTING_KEYS = Object.freeze(Object.keys(KIND));

/** @param {unknown} key @returns {boolean} */
function isOfficeSettingKey(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(KIND, key);
}

/**
 * One tenant's real offices (MT-1c): platform/officeRegistry.tenantOfficeKeys.
 * The default is the dual-write tenant, whose answer is roland, valley.
 * @param {unknown} [tenantSlug]
 * @returns {string[]}
 */
function realOffices(tenantSlug = MT2A_TENANT_SLUG) {
  return require('./officeRegistry').tenantOfficeKeys(tenantSlug);
}

/** @param {unknown} v @returns {v is Record<string, unknown>} */
function isMap(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * One office's stored identity, normalized exactly as config/emailIdentity.js
 * parseStored() does for one entry. Fields the reader would drop are dropped.
 * @param {Record<string, unknown>} raw
 * @returns {Record<string, string>}
 */
function normalizeIdentity(raw) {
  const emailIdentity = require('../config/emailIdentity');
  /** @type {Record<string, string>} */
  const out = {};
  for (const [field, v] of Object.entries(raw)) {
    if (!emailIdentity.STORED_FIELDS.includes(field) || v === null) continue;
    // STORED_FIELDS.includes(field) above is what makes `field` a StoredField.
    const clean = emailIdentity.normalizeField(field, v);
    if (clean !== null) out[field] = clean;
  }
  return out;
}

/**
 * The per-office entries of a platform_setting value that this key's reader
 * honours today. Real offices only: 'unknown' never holds a setting.
 *
 * @param {string} settingKey
 * @param {unknown} value
 * @returns {Array<{ officeKey: string, value: boolean | Record<string, string> }>}
 */
function mirrorEntries(settingKey, value) {
  const kind = KIND[settingKey];
  if (!kind || !isMap(value)) return [];
  const offices = realOffices(MT2A_TENANT_SLUG);
  /** @type {Array<{ officeKey: string, value: boolean | Record<string, string> }>} */
  const out = [];
  for (const [officeKey, raw] of Object.entries(value)) {
    if (!offices.includes(officeKey)) continue;
    if (kind === 'identity') {
      if (isMap(raw)) out.push({ officeKey, value: normalizeIdentity(raw) });
      continue;
    }
    if (typeof raw === 'boolean') out.push({ officeKey, value: raw });
  }
  return out;
}

/**
 * THE stored-layer answer one reader serves for one office, from the SERVED
 * office_setting rows of its key (MT-2b). Every reader resolves through this,
 * (the retired MT-2b parity tripwire compared through it too; its comparator
 * now lives on, test-only, in officeSettingsCompareTestUtils.js).
 *
 *   switch    the office's boolean row, else null (nobody chose -> env fallback)
 *   map       hygPilot: when the tenant holds ANY row for the key, an office
 *             without one is false; no rows at all is null (-> the floor)
 *   on        nurture / opportunities: true only for a row holding true
 *   identity  every stored field, normalized by emailIdentity's own rules, or null
 *
 * `rows` null means nothing is served (never read, or no good read in 3 windows):
 * the same answer as "no rows", so it can never be ON.
 *
 * @param {string} settingKey
 * @param {Map<string, unknown>|null} rows officeKey -> stored value (this key, this tenant)
 * @param {string} officeKey
 * @returns {unknown}
 */
function answerFromRows(settingKey, rows, officeKey) {
  const kind = KIND[settingKey];
  const have = rows || new Map();
  const raw = have.has(officeKey) ? have.get(officeKey) : undefined;
  if (kind === 'switch') return typeof raw === 'boolean' ? raw : null;
  if (kind === 'map') return have.size > 0 ? raw === true : null;
  if (kind === 'on') return raw === true;
  // identity
  const emailIdentity = require('../config/emailIdentity');
  const identity = isMap(raw) ? normalizeIdentity(raw) : {};
  /** @type {Record<string, string|null>} */
  const out = {};
  for (const f of emailIdentity.STORED_FIELDS) out[f] = typeof identity[f] === 'string' ? identity[f] : null;
  return out;
}

module.exports = {
  answerFromRows,
  MT2A_TENANT_SLUG,
  KIND,
  OFFICE_SETTING_KEYS,
  isOfficeSettingKey,
  realOffices,
  normalizeIdentity,
  mirrorEntries,
};
