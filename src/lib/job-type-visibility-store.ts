import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, runTransaction } from 'firebase/firestore';

import { getDb } from '@/lib/firebase';
import { getProjectAuth } from '@/lib/firebase-auth';
import {
  chooseJobTypeVisibility,
  EMPTY_JOB_TYPE_VISIBILITY,
  normalizeJobTypeVisibility,
  sameJobTypeVisibility,
  type JobTypeVisibilityPreference,
} from '@/lib/job-type-visibility';

const KEY_PREFIX = '@buildthread_job_type_visibility';

function storageKey(uid: string | null): string {
  return uid ? `${KEY_PREFIX}_${uid}` : KEY_PREFIX;
}

function readUid(): string | null {
  try {
    return getProjectAuth().currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

async function readLocal(uid: string | null): Promise<JobTypeVisibilityPreference> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(uid));
    if (!raw) {
      return EMPTY_JOB_TYPE_VISIBILITY;
    }
    return normalizeJobTypeVisibility(JSON.parse(raw));
  } catch {
    return EMPTY_JOB_TYPE_VISIBILITY;
  }
}

async function writeLocal(uid: string | null, preference: JobTypeVisibilityPreference): Promise<void> {
  await AsyncStorage.setItem(storageKey(uid), JSON.stringify(normalizeJobTypeVisibility(preference)));
}

function preferencePayload(preference: JobTypeVisibilityPreference): JobTypeVisibilityPreference {
  const normalized = normalizeJobTypeVisibility(preference);
  return { hiddenIds: normalized.hiddenIds, updatedAt: normalized.updatedAt };
}

async function readRemote(uid: string): Promise<JobTypeVisibilityPreference | null> {
  const snapshot = await getDoc(doc(getDb(), 'settings', uid));
  if (!snapshot.exists()) {
    return null;
  }
  const value = snapshot.get('jobTypeVisibility');
  if (value == null) {
    return null;
  }
  return normalizeJobTypeVisibility(value);
}

/**
 * Writes the preference onto the user's settings document without replacing
 * the company profile. A newer account copy is left in place.
 */
async function writeRemoteIfNewer(
  uid: string,
  preference: JobTypeVisibilityPreference,
): Promise<JobTypeVisibilityPreference> {
  const normalized = preferencePayload(preference);
  const settingsRef = doc(getDb(), 'settings', uid);
  return runTransaction(getDb(), async (transaction) => {
    const snapshot = await transaction.get(settingsRef);
    const existing = snapshot.exists() ? snapshot.get('jobTypeVisibility') : null;
    const remote = existing == null ? null : normalizeJobTypeVisibility(existing);
    if (remote && remote.updatedAt > normalized.updatedAt) {
      return remote;
    }
    transaction.set(settingsRef, { jobTypeVisibility: normalized }, { merge: true });
    return normalized;
  });
}

export async function loadJobTypeVisibility(): Promise<JobTypeVisibilityPreference> {
  const uid = readUid();
  const local = await readLocal(uid);
  if (!uid) {
    return local;
  }

  let remote: JobTypeVisibilityPreference | null;
  try {
    remote = await readRemote(uid);
  } catch {
    return readLocal(uid);
  }

  const latestLocal = await readLocal(uid);
  const choice = chooseJobTypeVisibility(latestLocal, remote);
  if (!choice.pushLocal) {
    const raced = await readLocal(uid);
    if (raced.updatedAt > choice.preference.updatedAt) {
      return raced;
    }
    try {
      await writeLocal(uid, choice.preference);
    } catch {
      // Show the account copy even when the phone cannot cache it.
    }
    return choice.preference;
  }

  try {
    const stored = await writeRemoteIfNewer(uid, choice.preference);
    const raced = await readLocal(uid);
    if (raced.updatedAt > stored.updatedAt) {
      return raced;
    }
    if (!sameJobTypeVisibility(raced, stored)) {
      try {
        await writeLocal(uid, stored);
      } catch {
        // The account copy is still the one we return.
      }
    }
    return stored;
  } catch {
    return readLocal(uid);
  }
}

export async function saveJobTypeVisibility(
  preference: JobTypeVisibilityPreference,
): Promise<JobTypeVisibilityPreference> {
  const uid = readUid();
  const normalized = preferencePayload(preference);
  try {
    await writeLocal(uid, normalized);
  } catch {
    // Still try the account. The next load can cache a successful write.
  }
  if (!uid) {
    return normalized;
  }
  try {
    const stored = await writeRemoteIfNewer(uid, normalized);
    if (!sameJobTypeVisibility(stored, normalized)) {
      try {
        await writeLocal(uid, stored);
      } catch {
        // The caller still receives the account copy.
      }
    }
    return stored;
  } catch {
    return normalized;
  }
}
