export const FIREBASE_PUBLIC_FIELDS = [
  ['apiKey', 'EXPO_PUBLIC_FIREBASE_API_KEY'],
  ['authDomain', 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'],
  ['projectId', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID'],
  ['storageBucket', 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET'],
  ['messagingSenderId', 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID'],
  ['appId', 'EXPO_PUBLIC_FIREBASE_APP_ID'],
] as const;

export type FirebasePublicField = (typeof FIREBASE_PUBLIC_FIELDS)[number][0];
export type FirebaseEnvKey = (typeof FIREBASE_PUBLIC_FIELDS)[number][1];

export type FirebaseWebConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
};

export type FirebasePublicSource = Partial<Record<FirebasePublicField | 'databaseId', unknown>>;

export function presentPublicValue(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function resolveFirebasePublicConfig(sources: {
  env: FirebasePublicSource;
  manifest?: FirebasePublicSource | null;
}): {
  options: FirebaseWebConfig | null;
  databaseId: string | undefined;
  missing: FirebaseEnvKey[];
} {
  const missing: FirebaseEnvKey[] = [];
  const resolved: Partial<FirebaseWebConfig> = {};

  for (const [field, envKey] of FIREBASE_PUBLIC_FIELDS) {
    const value = presentPublicValue(sources.env[field]) ?? presentPublicValue(sources.manifest?.[field]);
    if (!value) {
      missing.push(envKey);
      continue;
    }
    resolved[field] = value;
  }

  const databaseId =
    presentPublicValue(sources.env.databaseId) ?? presentPublicValue(sources.manifest?.databaseId);

  if (missing.length > 0) {
    return { options: null, databaseId, missing };
  }

  return { options: resolved as FirebaseWebConfig, databaseId, missing };
}

export function firebaseSetupMessage(missing: readonly string[]): string | null {
  if (missing.length === 0) {
    return null;
  }
  return [
    'Firebase is not configured. These keys are missing from .env.local:',
    ...missing,
    'Copy them from .env.example, then restart with npx expo start -c --go.',
  ].join('\n');
}
