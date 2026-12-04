import type { MillimetreSize } from '@/lib/page-size';
import { safeAccentColor } from '@/lib/html';

export const REPORT_PAGE_SIZES = {
  a4: { widthMm: 210, heightMm: 297, label: 'A4' },
  a3: { widthMm: 297, heightMm: 420, label: 'A3' },
  letter: { widthMm: 215.9, heightMm: 279.4, label: 'Letter' },
} as const;

export const ACCENT_COLORS = ['#208AEF', '#111827', '#067647', '#B54708', '#7A2E0E', '#6941C6'] as const;

export const IMAGE_QUALITY = {
  high: { maxEdge: 1600, compress: 0.82, label: 'High' },
  standard: { maxEdge: 1100, compress: 0.68, label: 'Standard' },
  small: { maxEdge: 720, compress: 0.52, label: 'Small file' },
} as const;

export type ReportPageSizeId = keyof typeof REPORT_PAGE_SIZES;
export type ReportOrientation = 'portrait' | 'landscape';
export type PhotosPerPage = 1 | 2 | 4 | 6;
export type ImageQualityId = keyof typeof IMAGE_QUALITY;
export type ReportStage = 'before' | 'during' | 'after';

export type ReportSettings = {
  pageSize: ReportPageSizeId;
  orientation: ReportOrientation;
  coverPage: boolean;
  showCompanyName: boolean;
  showLogo: boolean;
  showProjectDetails: boolean;
  showSummary: boolean;
  showLocationList: boolean;
  showPhotos: boolean;
  showGpsTimestamps: boolean;
  showNotes: boolean;
  showSignOff: boolean;
  showLocationQr: boolean;
  photosPerPage: PhotosPerPage;
  imageQuality: ImageQualityId;
  stages: Record<ReportStage, boolean>;
  dateFrom: string;
  dateTo: string;
  locationIds: string[] | 'all';
  footerText: string;
  accentColor: string;
  signatoryName: string;
};

export const defaultReportSettings: ReportSettings = {
  pageSize: 'a4',
  orientation: 'portrait',
  coverPage: true,
  showCompanyName: true,
  showLogo: true,
  showProjectDetails: true,
  showSummary: true,
  showLocationList: true,
  showPhotos: true,
  showGpsTimestamps: true,
  showNotes: true,
  showSignOff: false,
  showLocationQr: true,
  photosPerPage: 2,
  imageQuality: 'standard',
  stages: { before: true, during: true, after: true },
  dateFrom: '',
  dateTo: '',
  locationIds: 'all',
  footerText: 'Evidence times are stored in UTC and shown in UK time. Produced by BuildThread.',
  accentColor: '#208AEF',
  signatoryName: '',
};

const PHOTOS_PER_PAGE: PhotosPerPage[] = [1, 2, 4, 6];

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function normalizeReportSettings(value: unknown): ReportSettings {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const pageSize = record.pageSize === 'a3' || record.pageSize === 'letter' || record.pageSize === 'a4' ? record.pageSize : 'a4';
  const orientation = record.orientation === 'landscape' ? 'landscape' : 'portrait';
  const photosPerPage = PHOTOS_PER_PAGE.includes(record.photosPerPage as PhotosPerPage)
    ? (record.photosPerPage as PhotosPerPage)
    : defaultReportSettings.photosPerPage;
  const imageQuality =
    record.imageQuality === 'high' || record.imageQuality === 'small' || record.imageQuality === 'standard'
      ? record.imageQuality
      : defaultReportSettings.imageQuality;
  const stages = record.stages && typeof record.stages === 'object' ? (record.stages as Record<string, unknown>) : {};
  let dateFrom = typeof record.dateFrom === 'string' && isIsoDate(record.dateFrom) ? record.dateFrom : '';
  let dateTo = typeof record.dateTo === 'string' && isIsoDate(record.dateTo) ? record.dateTo : '';
  if (dateFrom && dateTo && dateFrom > dateTo) {
    const swap = dateFrom;
    dateFrom = dateTo;
    dateTo = swap;
  }
  let locationIds: string[] | 'all' = 'all';
  if (Array.isArray(record.locationIds)) {
    locationIds = record.locationIds.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, 500);
  }
  const footer = typeof record.footerText === 'string' ? record.footerText.trim().slice(0, 400) : defaultReportSettings.footerText;
  return {
    pageSize,
    orientation,
    coverPage: booleanSetting(record.coverPage, defaultReportSettings.coverPage),
    showCompanyName: booleanSetting(record.showCompanyName, defaultReportSettings.showCompanyName),
    showLogo: booleanSetting(record.showLogo, defaultReportSettings.showLogo),
    showProjectDetails: booleanSetting(record.showProjectDetails, defaultReportSettings.showProjectDetails),
    showSummary: booleanSetting(record.showSummary, defaultReportSettings.showSummary),
    showLocationList: booleanSetting(record.showLocationList, defaultReportSettings.showLocationList),
    showPhotos: booleanSetting(record.showPhotos, defaultReportSettings.showPhotos),
    showGpsTimestamps: booleanSetting(record.showGpsTimestamps, defaultReportSettings.showGpsTimestamps),
    showNotes: booleanSetting(record.showNotes, defaultReportSettings.showNotes),
    showSignOff: booleanSetting(record.showSignOff, defaultReportSettings.showSignOff),
    showLocationQr: booleanSetting(record.showLocationQr, defaultReportSettings.showLocationQr),
    photosPerPage,
    imageQuality,
    stages: {
      before: booleanSetting(stages.before, true),
      during: booleanSetting(stages.during, true),
      after: booleanSetting(stages.after, true),
    },
    dateFrom,
    dateTo,
    locationIds,
    footerText: footer,
    accentColor: safeAccentColor(typeof record.accentColor === 'string' ? record.accentColor : undefined),
    signatoryName: typeof record.signatoryName === 'string' ? record.signatoryName.trim().slice(0, 80) : '',
  };
}

export function userDefaultReportSettings(settings: ReportSettings): ReportSettings {
  return {
    ...settings,
    locationIds: 'all',
    dateFrom: '',
    dateTo: '',
  };
}

export function orientedPage(settings: Pick<ReportSettings, 'pageSize' | 'orientation'>): MillimetreSize {
  const size = REPORT_PAGE_SIZES[settings.pageSize];
  if (settings.orientation === 'landscape') {
    return { widthMm: Math.max(size.widthMm, size.heightMm), heightMm: Math.min(size.widthMm, size.heightMm) };
  }
  return { widthMm: Math.min(size.widthMm, size.heightMm), heightMm: Math.max(size.widthMm, size.heightMm) };
}

export function reportHasPrintableSection(settings: ReportSettings): boolean {
  return (
    settings.coverPage ||
    settings.showSummary ||
    settings.showLocationList ||
    settings.showPhotos ||
    settings.showSignOff ||
    settings.showLocationQr ||
    settings.showProjectDetails
  );
}
