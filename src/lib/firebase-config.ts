import Constants from 'expo-constants';

import {
  firebaseSetupMessage,
  resolveFirebasePublicConfig,
  type FirebasePublicSource,
  type FirebaseWebConfig,
} from '@/lib/firebase-public-config';
import type { JobTypeId } from '@/lib/job-types';
import type { PendingCompliancePhoto } from '@/utils/pendingCompliance';

/**
 * Web config from Firebase console → Project settings → Your apps.
 * Production and EAS bundles inline these `process.env.EXPO_PUBLIC_*` reads.
 * Expo Go reads the same fields from the dev manifest (`extra.firebase`),
 * which `app.config.js` fills from `.env.local`. A blank inlined value falls
 * through to the manifest.
 */
function manifestFirebase(): FirebasePublicSource | null {
  const extra = Constants.expoConfig?.extra;
  if (!extra || typeof extra !== 'object') {
    return null;
  }
  const firebase = (extra as { firebase?: unknown }).firebase;
  if (!firebase || typeof firebase !== 'object') {
    return null;
  }
  return firebase as FirebasePublicSource;
}

function currentFirebaseConfig() {
  return resolveFirebasePublicConfig({
    env: {
      apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
      databaseId: process.env.EXPO_PUBLIC_FIREBASE_DATABASE_ID,
    },
    manifest: manifestFirebase(),
  });
}

export function readFirebaseOptions(): FirebaseWebConfig | null {
  return currentFirebaseConfig().options;
}

export function isFirebaseConfigured(): boolean {
  return readFirebaseOptions() !== null;
}

export function firebaseConfigError(): string | null {
  return firebaseSetupMessage(currentFirebaseConfig().missing);
}

/** Blank means the project's (default) database. */
export function readFirestoreDatabaseId(): string | undefined {
  return currentFirebaseConfig().databaseId;
}

export type ProjectRecord = {
  id: string;
  name: string;
  clientName?: string;
  siteName?: string;
  address?: string;
  jobReference?: string;
  /** Resolved job type. Missing stored values are passive fire. */
  jobType?: JobTypeId;
  locationNames?: string[];
  archivedLocationCount?: number;
  coverPhotoUrl?: string;
  projectMode?: 'compliance' | 'quick';
  pendingCompliance?: PendingCompliancePhoto[];
  status?: 'active' | 'completed' | 'archived';
  endDate?: string;
};
