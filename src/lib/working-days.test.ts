import assert from 'node:assert/strict';
import test from 'node:test';

import { englandWalesBankHolidayDates, isWorkingDay } from './england-wales-holidays.ts';
import {
  emergencyClockStatus,
  formatCivilDate,
  investigateDeadline,
  londonDateTime,
  makeSafeDeadline,
  workingDayStatus,
} from './working-days.ts';

test('England and Wales bank holidays match the GOV.UK list', () => {
  assert.deepEqual(englandWalesBankHolidayDates(2026), [
    '2026-01-01',
    '2026-04-03',
    '2026-04-06',
    '2026-05-04',
    '2026-05-25',
    '2026-08-31',
    '2026-12-25',
    '2026-12-28',
  ]);
  assert.deepEqual(englandWalesBankHolidayDates(2027), [
    '2027-01-01',
    '2027-03-26',
    '2027-03-29',
    '2027-05-03',
    '2027-05-31',
    '2027-08-30',
    '2027-12-27',
    '2027-12-28',
  ]);
  assert.deepEqual(englandWalesBankHolidayDates(2025), [
    '2025-01-01',
    '2025-04-18',
    '2025-04-21',
    '2025-05-05',
    '2025-05-26',
    '2025-08-25',
    '2025-12-25',
    '2025-12-26',
  ]);
  assert.equal(isWorkingDay({ year: 2026, month: 6, day: 15 }), true);
  assert.equal(isWorkingDay({ year: 2026, month: 12, day: 28 }), false);
  assert.equal(isWorkingDay({ year: 2026, month: 12, day: 29 }), true);
  assert.equal(isWorkingDay({ year: 2026, month: 12, day: 26 }), false);
  assert.equal(isWorkingDay({ year: 2022, month: 5, day: 30 }), true);
  assert.equal(isWorkingDay({ year: 2022, month: 6, day: 2 }), false);
  assert.equal(isWorkingDay({ year: 2022, month: 6, day: 3 }), false);
  assert.equal(isWorkingDay({ year: 2022, month: 9, day: 19 }), false);
  assert.equal(isWorkingDay({ year: 2023, month: 5, day: 1 }), false);
  assert.equal(isWorkingDay({ year: 2023, month: 5, day: 8 }), false);
});

test('the 10 working-day investigation starts the day after awareness', () => {
  const friday = investigateDeadline({ year: 2026, month: 12, day: 4 });
  assert.equal(formatCivilDate(friday), '18 Dec 2026');
  assert.equal(formatCivilDate(investigateDeadline({ year: 2026, month: 12, day: 5 })), '18 Dec 2026');
  assert.equal(formatCivilDate(investigateDeadline({ year: 2026, month: 12, day: 6 })), '18 Dec 2026');
  assert.equal(formatCivilDate(investigateDeadline({ year: 2026, month: 12, day: 7 })), '21 Dec 2026');
  assert.equal(formatCivilDate(investigateDeadline({ year: 2026, month: 12, day: 2 })), '16 Dec 2026');
  assert.equal(formatCivilDate(investigateDeadline({ year: 2026, month: 12, day: 24 })), '12 Jan 2027');
});

test('the 5 working-day make-safe clock starts the day after the investigation', () => {
  assert.equal(formatCivilDate(makeSafeDeadline({ year: 2026, month: 12, day: 8 })), '15 Dec 2026');
  assert.equal(formatCivilDate(makeSafeDeadline({ year: 2026, month: 12, day: 18 })), '29 Dec 2026');
  assert.equal(formatCivilDate(makeSafeDeadline({ year: 2026, month: 12, day: 29 })), '6 Jan 2027');
});

test('deadline status uses the UK calendar day and skips non-working days', () => {
  const deadline = { year: 2026, month: 12, day: 18 };
  assert.equal(workingDayStatus({ deadline, today: { year: 2026, month: 12, day: 4 }, completedOn: null }).status, 'On track');
  assert.equal(workingDayStatus({ deadline, today: { year: 2026, month: 12, day: 16 }, completedOn: null }).status, 'Due soon');
  assert.equal(workingDayStatus({ deadline, today: { year: 2026, month: 12, day: 16 }, completedOn: null }).detail, '2 working days left');
  assert.equal(workingDayStatus({ deadline, today: deadline, completedOn: null }).status, 'Due today');
  assert.equal(workingDayStatus({ deadline, today: { year: 2026, month: 12, day: 19 }, completedOn: null }).status, 'Overdue');
  assert.equal(
    workingDayStatus({ deadline, today: { year: 2026, month: 12, day: 21 }, completedOn: null }).detail,
    'Overdue by 1 working day',
  );
  assert.equal(workingDayStatus({ deadline, today: deadline, completedOn: deadline }).status, 'Met');
  assert.equal(
    workingDayStatus({ deadline, today: { year: 2026, month: 12, day: 21 }, completedOn: { year: 2026, month: 12, day: 21 } }).status,
    'Missed',
  );
});

test('London civil time keeps GMT and British Summer Time', () => {
  assert.equal(londonDateTime({ year: 2026, month: 12, day: 4 }, 12, 0).toISOString(), '2026-12-04T12:00:00.000Z');
  assert.equal(londonDateTime({ year: 2026, month: 7, day: 1 }, 12, 0).toISOString(), '2026-07-01T11:00:00.000Z');
});

test('an emergency hazard ends 24 hours after awareness', () => {
  const awareness = londonDateTime({ year: 2026, month: 12, day: 4 }, 9, 30);
  const onTime = emergencyClockStatus({
    awareness,
    now: new Date('2026-12-05T07:00:00.000Z'),
    completedAt: null,
  });
  assert.equal(onTime.status, 'Due soon');
  assert.equal(onTime.deadline.toISOString(), '2026-12-05T09:30:00.000Z');
  assert.equal(
    emergencyClockStatus({ awareness, now: new Date('2026-12-05T10:00:00.000Z'), completedAt: null }).status,
    'Overdue',
  );
  assert.equal(
    emergencyClockStatus({ awareness, now: awareness, completedAt: new Date('2026-12-05T09:30:00.000Z') }).status,
    'Met',
  );
  assert.equal(
    emergencyClockStatus({ awareness, now: awareness, completedAt: new Date('2026-12-05T09:31:00.000Z') }).status,
    'Missed',
  );
});
