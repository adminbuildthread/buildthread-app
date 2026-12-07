import { awaabsHazardLabel, isAwaabsHazardId, type AwaabsHazardId } from '@/lib/awaabs-hazards';
import { parseUkDate } from '@/lib/job-types';
import {
  emergencyClockStatus,
  formatCivilDate,
  formatLondonDateTime,
  investigateDeadline,
  londonCivilDate,
  londonDateTime,
  makeSafeDeadline,
  workingDayStatus,
  type CivilDate,
  type DeadlineStatus,
  type DeadlineTone,
} from '@/lib/working-days';

export const AWAABS_INVESTIGATION_LOCATION = 'awaabs-investigation';
export const AWAABS_MAKE_SAFE_LOCATION = 'awaabs-make-safe';

export const AWAABS_RULE_NOTE =
  'Significant hazards: day 1 is the next working day after the landlord became aware, and the make-safe clock starts the next working day after the investigation. Emergency hazards: investigate and make safe within 24 hours of that time. Weekends and England and Wales bank holidays are not working days. The tenant is also due a written summary within 3 working days of the investigation. This record is the evidence pack; it does not send that summary.';

export type AwaabsSeverity = 'emergency' | 'significant';

export type AwaabsCase = {
  severity: AwaabsSeverity;
  hazardIds: AwaabsHazardId[];
  hazardLabels: string[];
  /** True when the job was saved before categories existed. Those jobs are damp and mould. */
  legacyHazards: boolean;
  landlord: string;
  propertyReference: string;
  vulnerableOccupants: boolean;
  awarenessDate: CivilDate | null;
  awarenessTime: string | null;
};

export type AwaabsProgress = {
  investigationCompletedAt: string;
  investigationNote: string;
  makeSafeCompletedAt: string;
  makeSafeNote: string;
};

export const EMPTY_AWAABS_PROGRESS: AwaabsProgress = {
  investigationCompletedAt: '',
  investigationNote: '',
  makeSafeCompletedAt: '',
  makeSafeNote: '',
};

export type StageClock = DeadlineStatus & {
  title: string;
  when: string;
};

export type AwaabsClocks = {
  investigate: StageClock;
  makeSafe: StageClock;
};

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function detailsOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function readHazardIds(value: unknown): { ids: AwaabsHazardId[]; explicit: boolean } {
  const raw = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : typeof value === 'string'
      ? value.split(',')
      : null;
  if (!raw) {
    return { ids: [], explicit: false };
  }
  const ids: AwaabsHazardId[] = [];
  raw.forEach((item) => {
    const id = item.trim();
    if (isAwaabsHazardId(id) && !ids.includes(id)) {
      ids.push(id);
    }
  });
  return { ids, explicit: true };
}

export function readAwaabsCase(jobDetails: unknown): AwaabsCase {
  const details = detailsOf(jobDetails);
  const storedHazards = readHazardIds(details.hazards);
  const hazardIds = storedHazards.explicit ? storedHazards.ids : (['damp-mould'] as AwaabsHazardId[]);
  const awareness = parseUkDate(readText(details.awarenessDate));
  const time = readText(details.awarenessTime);
  return {
    severity: details.hazard === 'emergency' ? 'emergency' : 'significant',
    hazardIds,
    hazardLabels: hazardIds.map(awaabsHazardLabel),
    legacyHazards: !storedHazards.explicit,
    landlord: readText(details.landlord),
    propertyReference: readText(details.propertyReference),
    vulnerableOccupants: details.vulnerableOccupants === true || details.vulnerableOccupants === 'yes',
    awarenessDate: awareness,
    awarenessTime: TIME.test(time) ? time : null,
  };
}

export function readAwaabsProgress(value: unknown): AwaabsProgress {
  const data = detailsOf(value);
  return {
    investigationCompletedAt: readText(data.investigationCompletedAt),
    investigationNote: readText(data.investigationNote),
    makeSafeCompletedAt: readText(data.makeSafeCompletedAt),
    makeSafeNote: readText(data.makeSafeNote),
  };
}

export function isAwaabsEvidenceLocation(locationId: string): boolean {
  return locationId === AWAABS_INVESTIGATION_LOCATION || locationId === AWAABS_MAKE_SAFE_LOCATION;
}

function parseInstant(value: string): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function awarenessInstant(awaabsCase: AwaabsCase): Date | null {
  if (!awaabsCase.awarenessDate) {
    return null;
  }
  const match = TIME.exec(awaabsCase.awarenessTime ?? '');
  const hour = match ? Number(match[1]) : 0;
  const minute = match ? Number(match[2]) : 0;
  return londonDateTime(awaabsCase.awarenessDate, hour, minute);
}

function completedOn(value: string): CivilDate | null {
  const instant = parseInstant(value);
  return instant ? londonCivilDate(instant) : null;
}

function waiting(title: string, detail: string): StageClock {
  return { title, when: 'Not set', tone: 'waiting', status: 'Not started', detail };
}

function fromStatus(title: string, when: string, status: DeadlineStatus): StageClock {
  return { title, when, ...status };
}

export function awaabsClocks(awaabsCase: AwaabsCase, progress: AwaabsProgress, now = new Date()): AwaabsClocks {
  const today = londonCivilDate(now);
  const investigationDone = completedOn(progress.investigationCompletedAt);
  const makeSafeDone = completedOn(progress.makeSafeCompletedAt);

  if (!awaabsCase.awarenessDate) {
    return {
      investigate: waiting('Investigate by', 'Add the date the landlord became aware.'),
      makeSafe: waiting('Make safe by', 'Add the date the landlord became aware.'),
    };
  }

  if (awaabsCase.severity === 'emergency') {
    const awareness = awarenessInstant(awaabsCase);
    if (!awareness) {
      return {
        investigate: waiting('Investigate by', 'Add the date the landlord became aware.'),
        makeSafe: waiting('Make safe by', 'Add the date the landlord became aware.'),
      };
    }
    const investigate = emergencyClockStatus({
      awareness,
      now,
      completedAt: parseInstant(progress.investigationCompletedAt),
    });
    const makeSafe = emergencyClockStatus({
      awareness,
      now,
      completedAt: parseInstant(progress.makeSafeCompletedAt),
    });
    const when = formatLondonDateTime(investigate.deadline);
    return {
      investigate: fromStatus('Investigate by', when, investigate),
      makeSafe: fromStatus('Make safe by', when, makeSafe),
    };
  }

  const investigateBy = investigateDeadline(awaabsCase.awarenessDate);
  const investigate = fromStatus(
    'Investigate by',
    formatCivilDate(investigateBy),
    workingDayStatus({ deadline: investigateBy, today, completedOn: investigationDone }),
  );
  if (!investigationDone) {
    if (makeSafeDone) {
      return {
        investigate,
        makeSafe: {
          title: 'Make safe by',
          when: 'After the investigation',
          tone: 'waiting',
          status: 'Recorded',
          detail: `Completed ${formatCivilDate(makeSafeDone)}. The 5 working days are counted once the investigation is marked complete.`,
        },
      };
    }
    return {
      investigate,
      makeSafe: {
        title: 'Make safe by',
        when: 'After the investigation',
        tone: 'waiting',
        status: 'Not started',
        detail: '5 working days after the investigation is marked complete.',
      },
    };
  }
  const makeSafeBy = makeSafeDeadline(investigationDone);
  return {
    investigate,
    makeSafe: fromStatus(
      'Make safe by',
      formatCivilDate(makeSafeBy),
      workingDayStatus({ deadline: makeSafeBy, today, completedOn: makeSafeDone }),
    ),
  };
}

export function awaabsDraftPreview(
  values: { awarenessDate?: string; awarenessTime?: string; hazard?: string },
  now = new Date(),
): string {
  const awaabsCase = readAwaabsCase({
    hazard: values.hazard,
    awarenessDate: values.awarenessDate,
    awarenessTime: values.awarenessTime,
    hazards: ['damp-mould'],
  });
  if (!values.hazard) {
    return 'Choose emergency or significant. The deadlines use the date the landlord became aware.';
  }
  if (!awaabsCase.awarenessDate) {
    return 'Enter the date the landlord became aware. Use DD/MM/YYYY.';
  }
  const clocks = awaabsClocks(awaabsCase, EMPTY_AWAABS_PROGRESS, now);
  if (awaabsCase.severity === 'emergency') {
    const timeNote = awaabsCase.awarenessTime ? '' : ' No time was entered, so this uses the start of that day.';
    return `Emergency hazard. Investigate and make safe by ${clocks.investigate.when}. That is 24 hours after the landlord became aware.${timeNote}`;
  }
  return `Significant hazard. Investigate by ${clocks.investigate.when}. That is 10 working days, starting the next working day after ${formatCivilDate(awaabsCase.awarenessDate)}. Make the home safe within 5 working days after the investigation is marked complete.`;
}

export type AwaabsReportPhoto = {
  locationId: string;
};

export type AwaabsReport<T> = {
  severityLabel: string;
  hazards: string;
  legacyHazards: boolean;
  landlord: string;
  propertyReference: string;
  vulnerable: string;
  aware: string;
  investigateBy: string;
  investigateStatus: string;
  investigateTone: DeadlineTone;
  investigateDetail: string;
  investigationNote: string;
  makeSafeBy: string;
  makeSafeStatus: string;
  makeSafeTone: DeadlineTone;
  makeSafeDetail: string;
  makeSafeNote: string;
  ruleNote: string;
  investigationPhotos: T[];
  makeSafePhotos: T[];
};

function awareLabel(awaabsCase: AwaabsCase): string {
  if (!awaabsCase.awarenessDate) {
    return 'Not recorded';
  }
  const date = formatCivilDate(awaabsCase.awarenessDate);
  return awaabsCase.awarenessTime ? `${date}, ${awaabsCase.awarenessTime}` : date;
}

export function buildAwaabsReport<T extends AwaabsReportPhoto>(input: {
  details: unknown;
  progress: unknown;
  photos: T[];
  now?: Date;
}): AwaabsReport<T> {
  const awaabsCase = readAwaabsCase(input.details);
  const progress = readAwaabsProgress(input.progress);
  const clocks = awaabsClocks(awaabsCase, progress, input.now ?? new Date());
  const investigationCompleted = parseInstant(progress.investigationCompletedAt);
  const makeSafeCompleted = parseInstant(progress.makeSafeCompletedAt);
  return {
    severityLabel: awaabsCase.severity === 'emergency' ? 'Emergency hazard' : 'Significant hazard',
    hazards: awaabsCase.hazardLabels.join(', ') || 'None recorded',
    legacyHazards: awaabsCase.legacyHazards,
    landlord: awaabsCase.landlord || 'Not recorded',
    propertyReference: awaabsCase.propertyReference || 'Not recorded',
    vulnerable: awaabsCase.vulnerableOccupants ? 'Yes' : 'No',
    aware: awareLabel(awaabsCase),
    investigateBy: clocks.investigate.when,
    investigateStatus: clocks.investigate.status,
    investigateTone: clocks.investigate.tone,
    investigateDetail: investigationCompleted
      ? `${clocks.investigate.detail}. Marked ${formatLondonDateTime(investigationCompleted)}.`
      : clocks.investigate.detail,
    investigationNote: progress.investigationNote,
    makeSafeBy: clocks.makeSafe.when,
    makeSafeStatus: clocks.makeSafe.status,
    makeSafeTone: clocks.makeSafe.tone,
    makeSafeDetail: makeSafeCompleted
      ? `${clocks.makeSafe.detail}. Marked ${formatLondonDateTime(makeSafeCompleted)}.`
      : clocks.makeSafe.detail,
    makeSafeNote: progress.makeSafeNote,
    ruleNote: AWAABS_RULE_NOTE,
    investigationPhotos: input.photos.filter((photo) => photo.locationId === AWAABS_INVESTIGATION_LOCATION),
    makeSafePhotos: input.photos.filter((photo) => photo.locationId === AWAABS_MAKE_SAFE_LOCATION),
  };
}
