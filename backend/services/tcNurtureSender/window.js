'use strict';

/**
 * WHEN THE SCHEDULED NURTURE SENDER MAY SEND (EL-2d). PURE — no I/O, no clock
 * of its own: every function takes the instant it is asked about.
 *
 *   Monday–Friday, 08:00 (inclusive) to 17:00 (exclusive) office time
 *   (contract.NURTURE_AUTO_SEND_WINDOW), and NEVER on a US federal holiday.
 *
 * An approved email that comes due outside the window WAITS for the next
 * opening. Nothing here skips anything; it only answers "may a send start now?"
 *
 * THE HOLIDAYS are the eleven federal holidays of 5 U.S.C. 6103, by rule, on
 * the day they are OBSERVED (the day the office is closed): a holiday that
 * falls on a Saturday is observed the Friday before, on a Sunday the Monday
 * after. The actual date, when it is a weekend, is outside the window anyway.
 *   New Year's Day          January 1
 *   Martin Luther King Jr.  third Monday of January
 *   Washington's Birthday   third Monday of February
 *   Memorial Day            last Monday of May
 *   Juneteenth              June 19
 *   Independence Day        July 4
 *   Labor Day               first Monday of September
 *   Columbus Day            second Monday of October
 *   Veterans Day            November 11
 *   Thanksgiving Day        fourth Thursday of November
 *   Christmas Day           December 25
 * A Saturday New Year's Day is observed on December 31 of the year BEFORE, so
 * a year's closed days are computed from that year and the next.
 *
 * Local wall-clock reading is engine.localParts (Intl, DST-safe): the window is
 * a wall-clock rule, so a DST change day is 08:00–17:00 local like any other.
 */

const contract = require('../../tc/contract.gen.cjs');
const engine = require('../tcNurture/engine');

const WINDOW = contract.NURTURE_AUTO_SEND_WINDOW;

/** 'YYYY-MM-DD' of a calendar date. @param {number} y @param {number} m 1-12 @param {number} d */
function ymdOf(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

/** ISO weekday (1 = Mon … 7 = Sun). @param {number} y @param {number} m @param {number} d */
function weekdayOf(y, m, d) {
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return js === 0 ? 7 : js;
}

/** The nth (1-based) ISO weekday `wd` of a month. */
function nthWeekday(y, m, wd, n) {
  const first = weekdayOf(y, m, 1);
  return ymdOf(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7);
}

/** The last ISO weekday `wd` of a month. */
function lastWeekday(y, m, wd) {
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = weekdayOf(y, m, lastDay);
  return ymdOf(y, m, lastDay - ((last - wd + 7) % 7));
}

/** A fixed-date holiday, moved to the weekday it is observed on. */
function observed(y, m, d) {
  const wd = weekdayOf(y, m, d);
  if (wd === 6) return ymdOf(y, m, d - 1);
  if (wd === 7) return ymdOf(y, m, d + 1);
  return ymdOf(y, m, d);
}

/**
 * The federal holidays of one calendar year as { ymd: name }, by OBSERVED
 * date. The observed New Year's Day of `year + 1` is included when it lands on
 * December 31 of `year`.
 * @param {number} year
 * @returns {Record<string, string>}
 */
function federalHolidays(year) {
  /** @type {Record<string, string>} */
  const out = {
    [observed(year, 1, 1)]: "New Year's Day",
    [nthWeekday(year, 1, 1, 3)]: 'Martin Luther King Jr. Day',
    [nthWeekday(year, 2, 1, 3)]: "Washington's Birthday",
    [lastWeekday(year, 5, 1)]: 'Memorial Day',
    [observed(year, 6, 19)]: 'Juneteenth',
    [observed(year, 7, 4)]: 'Independence Day',
    [nthWeekday(year, 9, 1, 1)]: 'Labor Day',
    [nthWeekday(year, 10, 1, 2)]: 'Columbus Day',
    [observed(year, 11, 11)]: 'Veterans Day',
    [nthWeekday(year, 11, 4, 4)]: 'Thanksgiving Day',
    [observed(year, 12, 25)]: 'Christmas Day',
  };
  const nextNewYear = observed(year + 1, 1, 1);
  if (nextNewYear.startsWith(`${year}-`)) out[nextNewYear] = "New Year's Day";
  // A Saturday January 1 of THIS year is observed in the year before.
  if (!observed(year, 1, 1).startsWith(`${year}-`)) delete out[observed(year, 1, 1)];
  return out;
}

/**
 * The holiday observed on this local date, or null.
 * @param {string} ymd 'YYYY-MM-DD'
 * @returns {string|null}
 */
function holidayOn(ymd) {
  const year = Number(ymd.slice(0, 4));
  return federalHolidays(year)[ymd] ?? null;
}

/**
 * May a scheduled send START at `t` in office zone `tz`?
 * @param {string} tz
 * @param {Date} t
 * @returns {{ open: boolean, reason: null|'weekend'|'holiday'|'before_hours'|'after_hours'|'bad_time', localDate: string|null }}
 */
function sendWindowAt(tz, t) {
  if (!(t instanceof Date) || Number.isNaN(t.getTime())) return { open: false, reason: 'bad_time', localDate: null };
  const p = engine.localParts(tz, t);
  if (!WINDOW.weekdays.includes(/** @type {any} */ (p.weekday))) return { open: false, reason: 'weekend', localDate: p.ymd };
  if (holidayOn(p.ymd)) return { open: false, reason: 'holiday', localDate: p.ymd };
  if (p.minute < WINDOW.startMinute) return { open: false, reason: 'before_hours', localDate: p.ymd };
  if (p.minute >= WINDOW.endMinute) return { open: false, reason: 'after_hours', localDate: p.ymd };
  return { open: true, reason: null, localDate: p.ymd };
}

/**
 * The start of the office's local day containing `t`, as an instant (DST-safe).
 * The per-day ceiling counts claims from here.
 * @param {string} tz @param {Date} t
 */
function localDayStart(tz, t) {
  return engine.localInstant(tz, engine.localParts(tz, t).ymd, 0);
}

module.exports = { WINDOW, federalHolidays, holidayOn, sendWindowAt, localDayStart };
