export type EvidenceStage = 'before' | 'during' | 'after';
export type EvidenceSource = 'camera' | 'imported';

/** First photo plus up to two extras. Corrections do not count. */
export const MAX_STAGE_PHOTOS = 3;

export function addAnotherPrompt(photosTaken: number): string | null {
  if (photosTaken < 1 || photosTaken >= MAX_STAGE_PHOTOS) {
    return null;
  }
  return `Add another photo? (${photosTaken} of ${MAX_STAGE_PHOTOS})`;
}

export const STAGE_PHOTO_LIMIT_HINT = 'This stage already has 3 photos.';

export type EvidenceRecord = {
  id: string;
  locationId: string;
  stage: EvidenceStage;
  source: EvidenceSource;
  importedUnverified: boolean;
  originalUrl: string;
  stampedUrl: string;
  originalPath: string;
  stampedPath: string;
  originalSha256: string;
  deviceCapturedAt: string | null;
  serverCapturedAt: string | null;
  clockDriftMs: number | null;
  clockDriftFlag: boolean | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  operativeUid: string;
  operativeName: string;
  note: string;
  product: string;
  batch: string;
  itemCode: string;
  jobReference: string;
  correctionOf: string | null;
  /** 1-based position among the stage's own photos. Missing on records saved before extras existed. */
  sequence: number | null;
};

export function createEvidenceId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function evidenceObjectPaths(userId: string, projectId: string, locationId: string, evidenceId: string) {
  const base = `users/${userId}/projects/${projectId}/locations/${locationId}/evidence/${evidenceId}`;
  return {
    originalPath: `${base}/original.jpg`,
    stampedPath: `${base}/stamped.jpg`,
  };
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readOptionalText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readTime(value: unknown): string | null {
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    const date = value.toDate();
    if (date instanceof Date && !Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  return null;
}

export function readEvidence(id: string, value: unknown): EvidenceRecord | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const data = value as Record<string, unknown>;
  const stage = data.stage === 'before' || data.stage === 'during' || data.stage === 'after' ? data.stage : null;
  const locationId = readText(data.locationId);
  const originalSha256 = readText(data.originalSha256);
  if (!stage || !locationId || !originalSha256) {
    return null;
  }
  const source = data.source === 'imported' ? 'imported' : 'camera';
  return {
    id,
    locationId,
    stage,
    source,
    importedUnverified: data.importedUnverified === true || source === 'imported',
    originalUrl: readText(data.originalUrl),
    stampedUrl: readText(data.stampedUrl),
    originalPath: readText(data.originalPath),
    stampedPath: readText(data.stampedPath),
    originalSha256,
    deviceCapturedAt: readTime(data.deviceCapturedAt),
    serverCapturedAt: readTime(data.serverCapturedAt),
    clockDriftMs: readNumber(data.clockDriftMs),
    clockDriftFlag: typeof data.clockDriftFlag === 'boolean' ? data.clockDriftFlag : null,
    latitude: readNumber(data.latitude),
    longitude: readNumber(data.longitude),
    accuracy: readNumber(data.accuracy),
    operativeUid: readText(data.operativeUid),
    operativeName: readText(data.operativeName),
    note: readText(data.note),
    product: readText(data.product),
    batch: readText(data.batch),
    itemCode: readText(data.itemCode),
    jobReference: readText(data.jobReference),
    correctionOf: readOptionalText(data.correctionOf),
    sequence: readSequence(data.sequence),
  };
}

function readSequence(value: unknown): number | null {
  return value === 1 || value === 2 || value === 3 ? value : null;
}

export type StagePhotoRef = {
  id: string;
  correctionOf: string | null;
  sequence: number | null;
  deviceCapturedAt?: string | null;
  serverCapturedAt?: string | null;
};

function capturedMillis(record: StagePhotoRef): number {
  return Date.parse(record.deviceCapturedAt ?? '') || Date.parse(record.serverCapturedAt ?? '') || 0;
}

function displayedVersion<T extends StagePhotoRef>(primary: T, records: T[]): T {
  let current = primary;
  const seen = new Set<string>([primary.id]);
  for (let depth = 0; depth < 6; depth += 1) {
    const next = records
      .filter((record) => record.correctionOf === current.id && !seen.has(record.id))
      .sort((left, right) => capturedMillis(left) - capturedMillis(right))
      .at(-1);
    if (!next) {
      break;
    }
    seen.add(next.id);
    current = next;
  }
  return current;
}

/**
 * Photos that belong to the stage, oldest/sequence first, with corrections folded
 * into the photo they correct. Legacy records without `sequence` stay first.
 */
export function listStagePhotos<T extends StagePhotoRef>(records: T[]): { index: number; photo: T }[] {
  const primaries = records
    .filter((record) => !record.correctionOf)
    .sort((left, right) => {
      const sequenceDelta = (left.sequence ?? 1) - (right.sequence ?? 1);
      if (sequenceDelta !== 0) {
        return sequenceDelta;
      }
      return capturedMillis(left) - capturedMillis(right);
    })
    .slice(0, MAX_STAGE_PHOTOS);
  return primaries.map((primary, offset) => ({
    index: offset + 1,
    photo: displayedVersion(primary, records),
  }));
}

export function nextPhotoSequence(photosTaken: number): number {
  return Math.min(MAX_STAGE_PHOTOS, Math.max(1, photosTaken + 1));
}

export function latestEvidenceFor(
  records: EvidenceRecord[],
  locationId: string,
  stage: EvidenceStage,
): EvidenceRecord | null {
  const matches = records.filter((record) => record.locationId === locationId && record.stage === stage);
  if (matches.length === 0) {
    return null;
  }
  return matches.reduce((latest, record) => {
    const latestTime = Date.parse(latest.serverCapturedAt ?? latest.deviceCapturedAt ?? '') || 0;
    const recordTime = Date.parse(record.serverCapturedAt ?? record.deviceCapturedAt ?? '') || 0;
    return recordTime >= latestTime ? record : latest;
  });
}
