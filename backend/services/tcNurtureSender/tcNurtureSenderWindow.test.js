'use strict';

/**
 * EL-2d — the scheduled sender's window, with an injected clock (every
 * instant is passed in; window.js has no clock of its own).
 *
 *   Monday–Friday, 08:00 (inclusive) to 17:00 (exclusive) America/Chicago,
 *   never on a US federal holiday (observed date).
 *
 * Edges are pinned in BOTH offsets (CST −6, CDT −5) and on the weekdays around
 * both 2026 DST changes, so a wall-clock rule cannot drift by an hour.
 */

const assert = require('node:assert/strict');
const test = require('node:test');

const { sendWindowAt, federalHolidays, holidayOn, localDayStart } = require('./window');

const TZ = 'America/Chicago';
const at = (iso) => new Date(iso);
const open = (iso) => sendWindowAt(TZ, at(iso));

test('window edges in CST: 07:59 waits, 08:00 sends, 16:59 sends, 17:00 waits (Tue 2026-12-01)', () => {
  assert.deepEqual(open('2026-12-01T13:59:00Z'), { open: false, reason: 'before_hours', localDate: '2026-12-01' });
  assert.deepEqual(open('2026-12-01T14:00:00Z'), { open: true, reason: null, localDate: '2026-12-01' });
  assert.equal(open('2026-12-01T22:59:00Z').open, true, '16:59 CST');
  assert.equal(open('2026-12-01T22:59:59Z').open, true, '16:59:59 CST');
  assert.deepEqual(open('2026-12-01T23:00:00Z'), { open: false, reason: 'after_hours', localDate: '2026-12-01' });
});

test('window edges in CDT: the same wall clock, one hour earlier in UTC (Wed 2026-07-15)', () => {
  assert.equal(open('2026-07-15T12:59:00Z').open, false, '07:59 CDT');
  assert.equal(open('2026-07-15T13:00:00Z').open, true, '08:00 CDT');
  assert.equal(open('2026-07-15T21:59:00Z').open, true, '16:59 CDT');
  assert.equal(open('2026-07-15T22:00:00Z').open, false, '17:00 CDT');
});

test('Saturday and Sunday are closed all day', () => {
  for (const iso of ['2026-12-05T14:00:00Z', '2026-12-05T18:00:00Z', '2026-12-06T16:00:00Z']) {
    assert.equal(open(iso).reason, 'weekend', iso);
  }
});

test('a federal holiday is closed all day, even at noon on a weekday', () => {
  assert.deepEqual(open('2026-11-26T18:00:00Z'), { open: false, reason: 'holiday', localDate: '2026-11-26' }); // Thanksgiving
  assert.equal(open('2026-12-25T18:00:00Z').reason, 'holiday'); // Christmas, a Friday
  assert.equal(open('2026-07-03T17:00:00Z').reason, 'holiday', 'July 4 2026 is a Saturday: observed Friday July 3');
  assert.equal(open('2026-11-27T18:00:00Z').open, true, 'the Friday after Thanksgiving is not a federal holiday');
});

test('DST start week (Sun 2026-03-08): Friday before in CST, Sunday closed, Monday after in CDT', () => {
  assert.equal(open('2026-03-06T13:59:00Z').open, false, 'Fri 07:59 CST');
  assert.equal(open('2026-03-06T14:00:00Z').open, true, 'Fri 08:00 CST');
  for (let h = 0; h < 24; h++) {
    assert.equal(open(`2026-03-08T${String(h).padStart(2, '0')}:30:00Z`).open, false, `Sun ${h}:30Z`);
  }
  assert.equal(open('2026-03-09T12:59:00Z').open, false, 'Mon 07:59 CDT');
  assert.equal(open('2026-03-09T13:00:00Z').open, true, 'Mon 08:00 CDT');
  assert.equal(open('2026-03-09T22:00:00Z').open, false, 'Mon 17:00 CDT');
});

test('DST end week (Sun 2026-11-01): Monday after is back in CST — 13:00Z is 07:00, closed', () => {
  assert.equal(open('2026-10-30T13:00:00Z').open, true, 'Fri 08:00 CDT');
  assert.equal(open('2026-11-01T15:00:00Z').reason, 'weekend');
  assert.equal(open('2026-11-02T13:00:00Z').open, false, 'Mon 07:00 CST (would be 08:00 under CDT)');
  assert.equal(open('2026-11-02T13:59:00Z').open, false, 'Mon 07:59 CST');
  assert.equal(open('2026-11-02T14:00:00Z').open, true, 'Mon 08:00 CST');
  assert.equal(open('2026-11-02T23:00:00Z').open, false, 'Mon 17:00 CST');
});

test('the holiday rules give the observed dates OPM publishes (2026, 2027, 2028)', () => {
  assert.deepEqual(Object.keys(federalHolidays(2026)).sort(), [
    '2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-03',
    '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25',
  ]);
  // 2027: Juneteenth and Christmas on a Saturday (observed Friday), July 4 on a
  // Sunday (observed Monday), and New Year's Day 2028 — a Saturday — observed
  // on Friday December 31, 2027.
  assert.deepEqual(Object.keys(federalHolidays(2027)).sort(), [
    '2027-01-01', '2027-01-18', '2027-02-15', '2027-05-31', '2027-06-18', '2027-07-05',
    '2027-09-06', '2027-10-11', '2027-11-11', '2027-11-25', '2027-12-24', '2027-12-31',
  ]);
  // 2028 holds no January 1 (observed in 2027), and Veterans Day (a Saturday) is Friday the 10th.
  assert.deepEqual(Object.keys(federalHolidays(2028)).sort(), [
    '2028-01-17', '2028-02-21', '2028-05-29', '2028-06-19', '2028-07-04',
    '2028-09-04', '2028-10-09', '2028-11-10', '2028-11-23', '2028-12-25',
  ]);
  assert.equal(holidayOn('2027-12-31'), "New Year's Day");
  assert.equal(holidayOn('2028-01-03'), null);
  assert.equal(open('2027-12-31T18:00:00Z').reason, 'holiday');
});

test('an invalid instant is closed (fails closed), and the local day starts at local midnight', () => {
  assert.equal(sendWindowAt(TZ, new Date('nope')).open, false);
  assert.equal(localDayStart(TZ, at('2026-12-01T20:00:00Z')).toISOString(), '2026-12-01T06:00:00.000Z');
  assert.equal(localDayStart(TZ, at('2026-07-15T20:00:00Z')).toISOString(), '2026-07-15T05:00:00.000Z');
  // 23:30 CST on Dec 1 is still Dec 1 locally (05:30Z on Dec 2).
  assert.equal(localDayStart(TZ, at('2026-12-02T05:30:00Z')).toISOString(), '2026-12-01T06:00:00.000Z');
});
