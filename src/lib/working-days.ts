import {
  addCalendarDays,
  civilKey,
  compareCivil,
  formatCivilDate,
  isWorkingDay,
  type CivilDate,
} from '@/lib/england-wales-holidays';

export type { CivilDate };
export { addCalendarDays, civilKey, compareCivil, formatCivilDate, isWorkingDay };

export type DeadlineTone = 'on-track' | 'due-soon' | 'due-today' | 'overdue' | 'met' | 'missed' | 'waiting';

export type DeadlineStatus = {
  tone: DeadlineTone;
  /** Short label for the job and the PDF: Met, Missed, Overdue, and so on. */
  status: string;
  detail: string;
};

/**
 * The Nth working day on or after `start`. Day 1 is the first working day on
 * or after `start`, which is how Awaab's Law counts a period that begins the
 * day after the triggering event.
 */
export function nthWorkingDayOnOrAfter(start: CivilDate, count: number): CivilDate {
  if (count < 1) {
    throw new Error('Working-day count starts at 1.');
  }
  let cursor = start;
  let seen = 0;
  for (let step = 0; step < 400; step += 1) {
    if (isWorkingDay(cursor)) {
      seen += 1;
      if (seen === count) {
        return cursor;
      }
    }
    cursor = addCalendarDays(cursor, 1);
  }
  throw new Error('Could not find a working day.');
}

/** 10 working days beginning the day after the landlord became aware. */
export function investigateDeadline(awareness: CivilDate): CivilDate {
  return nthWorkingDayOnOrAfter(addCalendarDays(awareness, 1), 10);
}

/** 5 working days beginning the day after the investigation is completed. */
export function makeSafeDeadline(investigationCompletedOn: CivilDate): CivilDate {
  return nthWorkingDayOnOrAfter(addCalendarDays(investigationCompletedOn, 1), 5);
}

/** Working days strictly after `after` and on or before `through`. */
export function workingDaysAfterThrough(after: CivilDate, through: CivilDate): number {
  if (compareCivil(through, after) <= 0) {
    return 0;
  }
  let count = 0;
  let cursor = addCalendarDays(after, 1);
  while (compareCivil(cursor, through) <= 0) {
    if (isWorkingDay(cursor)) {
      count += 1;
    }
    cursor = addCalendarDays(cursor, 1);
  }
  return count;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function workingDayStatus(input: {
  deadline: CivilDate;
  today: CivilDate;
  completedOn: CivilDate | null;
}): DeadlineStatus {
  const deadlineLabel = formatCivilDate(input.deadline);
  if (input.completedOn) {
    const completedLabel = formatCivilDate(input.completedOn);
    if (compareCivil(input.completedOn, input.deadline) <= 0) {
      return { tone: 'met', status: 'Met', detail: `Completed ${completedLabel}` };
    }
    return { tone: 'missed', status: 'Missed', detail: `Completed ${completedLabel}, after ${deadlineLabel}` };
  }
  if (compareCivil(input.today, input.deadline) > 0) {
    const late = workingDaysAfterThrough(input.deadline, input.today);
    return {
      tone: 'overdue',
      status: 'Overdue',
      detail: late > 0 ? `Overdue by ${plural(late, 'working day')}` : 'Overdue',
    };
  }
  if (compareCivil(input.today, input.deadline) === 0) {
    return { tone: 'due-today', status: 'Due today', detail: 'Due today' };
  }
  const left = workingDaysAfterThrough(input.today, input.deadline);
  if (left <= 2) {
    return { tone: 'due-soon', status: 'Due soon', detail: `${plural(left, 'working day')} left` };
  }
  return { tone: 'on-track', status: 'On track', detail: `${plural(left, 'working day')} left` };
}

export function londonCivilDate(instant: Date): CivilDate {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  return { year, month, day };
}

function londonOffsetMs(utcMillis: number): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(utcMillis));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '0';
  const hour = pick('hour') === '24' ? 0 : Number(pick('hour'));
  const asUtc = Date.UTC(Number(pick('year')), Number(pick('month')) - 1, Number(pick('day')), hour, Number(pick('minute')), Number(pick('second')));
  return asUtc - utcMillis;
}

/** A UK civil date and clock time as an absolute instant. */
export function londonDateTime(date: CivilDate, hour: number, minute: number): Date {
  const utcGuess = Date.UTC(date.year, date.month - 1, date.day, hour, minute, 0);
  const offset = londonOffsetMs(utcGuess);
  let utc = utcGuess - offset;
  const corrected = londonOffsetMs(utc);
  if (corrected !== offset) {
    utc = utcGuess - corrected;
  }
  return new Date(utc);
}

export function formatLondonDateTime(instant: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instant);
}

export function emergencyDeadline(awareness: Date): Date {
  return new Date(awareness.getTime() + 24 * 60 * 60 * 1000);
}

function formatRemaining(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) {
    return `${plural(minutes, 'minute')} left`;
  }
  const hours = Math.ceil(minutes / 60);
  return `${plural(hours, 'hour')} left`;
}

/** Emergency hazards: both duties end 24 hours after the landlord became aware. */
export function emergencyClockStatus(input: { awareness: Date; now: Date; completedAt: Date | null }): DeadlineStatus & { deadline: Date } {
  const deadline = emergencyDeadline(input.awareness);
  const deadlineLabel = formatLondonDateTime(deadline);
  if (input.completedAt) {
    const completedLabel = formatLondonDateTime(input.completedAt);
    if (input.completedAt.getTime() <= deadline.getTime()) {
      return { tone: 'met', status: 'Met', detail: `Completed ${completedLabel}`, deadline };
    }
    return { tone: 'missed', status: 'Missed', detail: `Completed ${completedLabel}, after ${deadlineLabel}`, deadline };
  }
  const remaining = deadline.getTime() - input.now.getTime();
  if (remaining <= 0) {
    return { tone: 'overdue', status: 'Overdue', detail: 'Overdue', deadline };
  }
  if (remaining <= 4 * 60 * 60 * 1000) {
    return { tone: 'due-soon', status: 'Due soon', detail: formatRemaining(remaining), deadline };
  }
  return { tone: 'on-track', status: 'On track', detail: formatRemaining(remaining), deadline };
}
