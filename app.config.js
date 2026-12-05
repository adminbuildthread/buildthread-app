// Expo Go reads this manifest from the dev server. Development bundles do not
// reliably inline .env.local (on Windows, Metro's env loader never swaps in),
// so sign-in reads these fields from extra.firebase. EAS still supplies the
// same EXPO_PUBLIC_FIREBASE_* variables as environment variables, and a value
// already in the environment wins over a file.

const FIREBASE_EXTRA_FIELDS = [
  ['apiKey', 'EXPO_PUBLIC_FIREBASE_API_KEY'],
  ['authDomain', 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'],
  ['projectId', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID'],
  ['storageBucket', 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET'],
  ['messagingSenderId', 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID'],
  ['appId', 'EXPO_PUBLIC_FIREBASE_APP_ID'],
  ['databaseId', 'EXPO_PUBLIC_FIREBASE_DATABASE_ID'],
];

function present(value) {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function fillBlankPublicEnv(env, parsed) {
  const next = { ...env };
  for (const [key, value] of Object.entries(parsed)) {
    if (!key.startsWith('EXPO_PUBLIC_')) {
      continue;
    }
    if (present(next[key])) {
      continue;
    }
    const filled = present(value);
    if (filled) {
      next[key] = filled;
    }
  }
  return next;
}

function publicEnvFromProject(projectRoot, env, mode = process.env.NODE_ENV) {
  try {
    const { parseProjectEnv } = require('@expo/env');
    const parsed = parseProjectEnv(projectRoot, { silent: true, mode });
    return fillBlankPublicEnv(env, parsed.env);
  } catch {
    return { ...env };
  }
}

function firebaseExtraFromEnv(env) {
  const firebase = {};
  for (const [field, name] of FIREBASE_EXTRA_FIELDS) {
    const value = present(env[name]);
    if (value) {
      firebase[field] = value;
    }
  }
  return firebase;
}

function applyFirebaseExtra(config, env = process.env) {
  return {
    ...config,
    extra: {
      ...(config?.extra ?? {}),
      firebase: firebaseExtraFromEnv(env),
    },
  };
}

module.exports = ({ config } = {}) => {
  const env = publicEnvFromProject(__dirname, process.env);
  for (const [key, value] of Object.entries(env)) {
    if (present(value) && !present(process.env[key])) {
      process.env[key] = value;
    }
  }
  return applyFirebaseExtra(config ?? {}, env);
};

module.exports.FIREBASE_EXTRA_FIELDS = FIREBASE_EXTRA_FIELDS;
module.exports.applyFirebaseExtra = applyFirebaseExtra;
module.exports.firebaseExtraFromEnv = firebaseExtraFromEnv;
module.exports.publicEnvFromProject = publicEnvFromProject;
