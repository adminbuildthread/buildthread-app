/**
 * Which job-type buttons appear when starting a project.
 *
 * The list comes from the job-type catalogue. A missing id stays visible, so a
 * type added later shows up until the user hides it. Quick Log, and any other
 * type marked `hideable: false`, always stays on the list.
 *
 * Hiding a type only affects that list. Saved jobs of a hidden type still
 * resolve through the catalogue.
 *
 * Stored shape on `settings/{uid}.jobTypeVisibility`:
 * `{ hiddenIds: string[], updatedAt: number }`.
 * `updatedAt` is the phone's clock in milliseconds. The newer copy wins.
 * An id this version does not know is kept, so a newer app's choice is not wiped.
 */

import { JOB_TYPES, type JobTypeDefinition } from '@/lib/job-types';

export type JobTypeVisibilityEntry = {
  id: string;
  hideable?: boolean;
};

export type JobTypeVisibilityPreference = {
  hiddenIds: string[];
  updatedAt: number;
};

export const EMPTY_JOB_TYPE_VISIBILITY: JobTypeVisibilityPreference = {
  hiddenIds: [],
  updatedAt: 0,
};

const MAX_HIDDEN = 40;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isStoredId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64 && ID_PATTERN.test(value);
}

function finiteTime(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

function readUpdatedAt(value: unknown): number {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 0;
  }
  return finiteTime((value as Record<string, unknown>).updatedAt);
}

function rawIdsFrom(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter(isStoredId);
  }
  if (!value || typeof value !== 'object') {
    return [];
  }
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.hiddenIds)) {
    return record.hiddenIds.filter(isStoredId);
  }
  if (Array.isArray(record.hidden)) {
    return record.hidden.filter(isStoredId);
  }
  return Object.entries(record)
    .filter(([key, entry]) => key !== 'updatedAt' && entry === false && isStoredId(key))
    .map(([key]) => key);
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

/**
 * Known hideable ids follow the catalogue order. Ids this version does not
 * know stay at the end, in the order they were stored.
 */
function orderHiddenIds(ids: readonly string[], catalog: readonly JobTypeVisibilityEntry[]): string[] {
  const unique: string[] = [];
  ids.forEach((id) => {
    if (isStoredId(id) && !unique.includes(id)) {
      unique.push(id);
    }
  });
  const known = catalog.filter((item) => item.hideable !== false && unique.includes(item.id)).map((item) => item.id);
  const unknown = unique.filter((id) => !catalog.some((item) => item.id === id));
  return [...known, ...unknown].slice(0, MAX_HIDDEN);
}

export function normalizeJobTypeVisibility(
  value: unknown,
  catalog: readonly JobTypeVisibilityEntry[] = JOB_TYPES,
): JobTypeVisibilityPreference {
  return {
    hiddenIds: orderHiddenIds(rawIdsFrom(value), catalog),
    updatedAt: readUpdatedAt(value),
  };
}

export function sameJobTypeVisibility(
  left: JobTypeVisibilityPreference,
  right: JobTypeVisibilityPreference,
): boolean {
  return left.updatedAt === right.updatedAt && sameList(left.hiddenIds, right.hiddenIds);
}

export function isJobTypeShown(
  id: string,
  preference: unknown,
  catalog: readonly JobTypeVisibilityEntry[] = JOB_TYPES,
): boolean {
  const entry = catalog.find((item) => item.id === id);
  if (!entry) {
    return false;
  }
  if (entry.hideable === false) {
    return true;
  }
  return !normalizeJobTypeVisibility(preference, catalog).hiddenIds.includes(id);
}

export function jobTypesForPicker(preference: unknown): JobTypeDefinition[];
export function jobTypesForPicker<T extends JobTypeVisibilityEntry>(
  preference: unknown,
  catalog: readonly T[],
): T[];
export function jobTypesForPicker(
  preference: unknown,
  catalog: readonly JobTypeVisibilityEntry[] = JOB_TYPES,
): JobTypeVisibilityEntry[] {
  const hidden = new Set(normalizeJobTypeVisibility(preference, catalog).hiddenIds);
  return catalog.filter((item) => item.hideable === false || !hidden.has(item.id));
}

export function withJobTypeShown(
  preference: JobTypeVisibilityPreference,
  id: string,
  shown: boolean,
  updatedAt: number,
  catalog: readonly JobTypeVisibilityEntry[] = JOB_TYPES,
): JobTypeVisibilityPreference {
  const current = normalizeJobTypeVisibility(preference, catalog);
  const entry = catalog.find((item) => item.id === id);
  const hidden = new Set(current.hiddenIds);
  if (entry && entry.hideable !== false) {
    if (shown) {
      hidden.delete(id);
    } else {
      hidden.add(id);
    }
  }
  const hiddenIds = orderHiddenIds([...hidden], catalog);
  if (sameList(hiddenIds, current.hiddenIds)) {
    return sameJobTypeVisibility(preference, current) ? preference : current;
  }
  return { hiddenIds, updatedAt: finiteTime(updatedAt) };
}

/**
 * The phone copy wins only when its clock is strictly newer, including when
 * the account has no preference yet and the phone has saved one.
 * Equal clocks keep the account copy so two phones do not bounce the write.
 */
export function chooseJobTypeVisibility(
  local: JobTypeVisibilityPreference,
  remote: JobTypeVisibilityPreference | null,
): { preference: JobTypeVisibilityPreference; pushLocal: boolean } {
  const localPreference = normalizeJobTypeVisibility(local);
  if (!remote) {
    return { preference: localPreference, pushLocal: localPreference.updatedAt > 0 };
  }
  const remotePreference = normalizeJobTypeVisibility(remote);
  if (localPreference.updatedAt > remotePreference.updatedAt) {
    return { preference: localPreference, pushLocal: true };
  }
  return { preference: remotePreference, pushLocal: false };
}
