/**
 * England and Wales bank holidays for Awaab's Law working days.
 *
 * The regulations exclude Saturdays, Sundays, Christmas Day, Good Friday, and
 * any day that is a bank holiday in England and Wales under the Banking and
 * Financial Dealings Act 1971. Scotland and Northern Ireland dates are not used.
 *
 * The regular holidays are calculated. One-off proclamations, and the 2022
 * spring bank holiday that was moved, are listed below. This matches the
 * GOV.UK England and Wales list for 2022–2029.
 */

export type CivilDate = {
  year: number;
  month: number;
  day: number;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Extra bank holidays that the regular rules do not generate. YYYY-MM-DD. */
const EXTRA_BANK_HOLIDAYS = [
  '2022-06-02',
  '2022-06-03',
  '2022-09-19',
  '2023-05-08',
] as const;

/** Regular dates that were not bank holidays because the holiday was moved. */
const NOT_BANK_HOLIDAYS = ['2022-05-30'] as const;

const holidayCache = new Map<number, Set<string>>();

export function civilKey(date: CivilDate): string {
  return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

export function compareCivil(left: CivilDate, right: CivilDate): number {
  return civilKey(left) < civilKey(right) ? -1 : civilKey(left) > civilKey(right) ? 1 : 0;
}

export function addCalendarDays(date: CivilDate, days: number): CivilDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

export function formatCivilDate(date: CivilDate): string {
  return `${date.day} ${MONTHS[date.month - 1]} ${date.year}`;
}

/** Sunday = 0, using the UTC calendar so the phone timezone cannot shift the day. */
export function weekday(date: CivilDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

function easterSunday(year: number): CivilDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year, month, day };
}

function firstMonday(year: number, month: number): CivilDate {
  const first = { year, month, day: 1 };
  const offset = (8 - weekday(first)) % 7;
  return addCalendarDays(first, offset);
}

function lastMonday(year: number, month: number): CivilDate {
  const last = new Date(Date.UTC(year, month, 0));
  const date = { year, month, day: last.getUTCDate() };
  return addCalendarDays(date, -((weekday(date) + 6) % 7));
}

function observedWeekday(date: CivilDate): CivilDate {
  const day = weekday(date);
  if (day === 6) {
    return addCalendarDays(date, 2);
  }
  if (day === 0) {
    return addCalendarDays(date, 1);
  }
  return date;
}

function christmasHolidays(year: number): CivilDate[] {
  const christmas = { year, month: 12, day: 25 };
  const boxing = { year, month: 12, day: 26 };
  const christmasDay = weekday(christmas);
  if (christmasDay === 6) {
    return [addCalendarDays(christmas, 2), addCalendarDays(boxing, 2)];
  }
  if (christmasDay === 0) {
    return [boxing, addCalendarDays(christmas, 2)];
  }
  if (weekday(boxing) === 6) {
    return [christmas, addCalendarDays(boxing, 2)];
  }
  if (weekday(boxing) === 0) {
    return [christmas, addCalendarDays(boxing, 1)];
  }
  return [christmas, boxing];
}

/** Observed England and Wales bank holidays for a year, matching the GOV.UK list. */
export function englandWalesBankHolidayDates(year: number): string[] {
  const cached = holidayCache.get(year);
  if (cached) {
    return [...cached].sort();
  }
  const easter = easterSunday(year);
  const dates = [
    observedWeekday({ year, month: 1, day: 1 }),
    addCalendarDays(easter, -2),
    addCalendarDays(easter, 1),
    firstMonday(year, 5),
    lastMonday(year, 5),
    lastMonday(year, 8),
    ...christmasHolidays(year),
  ];
  const keys = new Set(dates.map(civilKey));
  EXTRA_BANK_HOLIDAYS.forEach((key) => {
    if (key.startsWith(`${year}-`)) {
      keys.add(key);
    }
  });
  NOT_BANK_HOLIDAYS.forEach((key) => {
    if (key.startsWith(`${year}-`)) {
      keys.delete(key);
    }
  });
  holidayCache.set(year, keys);
  return [...keys].sort();
}

export function isWeekend(date: CivilDate): boolean {
  const day = weekday(date);
  return day === 0 || day === 6;
}

export function isEnglandWalesBankHoliday(date: CivilDate): boolean {
  return englandWalesBankHolidayDates(date.year).includes(civilKey(date));
}

/**
 * A working day is not a weekend, Christmas Day, Good Friday, or an England
 * and Wales bank holiday. Christmas Day and Good Friday are already bank
 * holidays; naming them here follows the regulation.
 */
export function isWorkingDay(date: CivilDate): boolean {
  if (isWeekend(date)) {
    return false;
  }
  if (date.month === 12 && date.day === 25) {
    return false;
  }
  return !isEnglandWalesBankHoliday(date);
}
