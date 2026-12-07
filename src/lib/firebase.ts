import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, initializeFirestore, persistentLocalCache, type Firestore } from 'firebase/firestore';
import { Platform } from 'react-native';

import { firebaseConfigError, readFirebaseOptions, readFirestoreDatabaseId } from '@/lib/firebase-config';

let firestore: Firestore | undefined;

export function getFirebaseApp(): FirebaseApp {
  const options = readFirebaseOptions();
  if (!options) {
    throw new Error(
      firebaseConfigError() ??
        'Firebase is not configured. Add the EXPO_PUBLIC_FIREBASE_* values from your web app to .env.local.',
    );
  }

  return getApps().length > 0 ? getApp() : initializeApp(options);
}

export function getDb(): Firestore {
  if (!firestore) {
    firestore = openFirestore(getFirebaseApp(), readFirestoreDatabaseId());
  }

  return firestore;
}

function openFirestore(app: FirebaseApp, databaseId: string | undefined): Firestore {
  // IndexedDB persistence is available on web. Native offline evidence uses the
  // on-device photo queue and the last cached project snapshot.
  if (Platform.OS === 'web') {
    try {
      return databaseId
        ? initializeFirestore(app, { localCache: persistentLocalCache() }, databaseId)
        : initializeFirestore(app, { localCache: persistentLocalCache() });
    } catch {
      return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
    }
  }

  // Expo leaves Firestore's streaming connection open, so addDoc never settles
  // and every job type stays on "Creating". Long polling uses a normal request.
  try {
    const settings = { experimentalForceLongPolling: true };
    return databaseId ? initializeFirestore(app, settings, databaseId) : initializeFirestore(app, settings);
  } catch {
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
}
