import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  FIREBASE_PUBLIC_FIELDS,
  firebaseSetupMessage,
  resolveFirebasePublicConfig,
} from './firebase-public-config.ts';

const require = createRequire(import.meta.url);
const {
  FIREBASE_EXTRA_FIELDS,
  applyFirebaseExtra,
  publicEnvFromProject,
} = require('../../app.config.js') as {
  FIREBASE_EXTRA_FIELDS: [string, string][];
  applyFirebaseExtra: (
    config: { name?: string; extra?: Record<string, unknown> },
    env?: Record<string, string | undefined>,
  ) => { name?: string; extra: { privacyPolicyUrl?: string; firebase: Record<string, string> } };
  publicEnvFromProject: (
    projectRoot: string,
    env: Record<string, string | undefined>,
    mode?: string,
  ) => Record<string, string | undefined>;
};

const completeEnv = {
  apiKey: 'api-key',
  authDomain: 'app.firebaseapp.com',
  projectId: 'buildthread',
  storageBucket: 'buildthread.appspot.com',
  messagingSenderId: '123',
  appId: '1:123:web:abc',
};

test('app config publishes every firebase field the app reads', () => {
  assert.deepEqual(
    FIREBASE_EXTRA_FIELDS.map(([field, key]) => [field, key]),
    [...FIREBASE_PUBLIC_FIELDS.map(([field, key]) => [field, key]), ['databaseId', 'EXPO_PUBLIC_FIREBASE_DATABASE_ID']],
  );
});

test('inlined env values are used, including over a different manifest', () => {
  const resolved = resolveFirebasePublicConfig({
    env: { ...completeEnv, databaseId: 'env-db' },
    manifest: { ...completeEnv, apiKey: 'from-manifest', databaseId: 'manifest-db' },
  });
  assert.equal(resolved.options?.apiKey, 'api-key');
  assert.equal(resolved.databaseId, 'env-db');
  assert.deepEqual(resolved.missing, []);
});

test('manifest values stand in when the dev bundle has no env', () => {
  const resolved = resolveFirebasePublicConfig({
    env: {},
    manifest: { ...completeEnv, databaseId: 'jobs' },
  });
  assert.deepEqual(resolved.options, completeEnv);
  assert.equal(resolved.databaseId, 'jobs');
  assert.deepEqual(resolved.missing, []);
});

test('a blank env value falls through to the manifest, and only missing keys are listed', () => {
  const resolved = resolveFirebasePublicConfig({
    env: { apiKey: '  ', authDomain: 'app.firebaseapp.com' },
    manifest: { apiKey: 'from-manifest', projectId: 'buildthread' },
  });
  assert.equal(resolved.options, null);
  assert.equal(resolved.missing.includes('EXPO_PUBLIC_FIREBASE_API_KEY'), false);
  assert.equal(resolved.missing.includes('EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN'), false);
  assert.equal(resolved.missing.includes('EXPO_PUBLIC_FIREBASE_PROJECT_ID'), false);
  assert.deepEqual(resolved.missing, [
    'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
    'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
    'EXPO_PUBLIC_FIREBASE_APP_ID',
  ]);
  const message = firebaseSetupMessage(resolved.missing);
  assert.match(message ?? '', /EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET/);
  assert.match(message ?? '', /EXPO_PUBLIC_FIREBASE_APP_ID/);
  assert.equal(message?.includes('EXPO_PUBLIC_FIREBASE_API_KEY'), false);
  assert.match(message ?? '', /\.env\.example/);
  assert.match(message ?? '', /npx expo start -c --go/);
});

test('a missing .env.local lists every required key', () => {
  const resolved = resolveFirebasePublicConfig({ env: {}, manifest: {} });
  assert.deepEqual(
    resolved.missing,
    FIREBASE_PUBLIC_FIELDS.map(([, key]) => key),
  );
  const message = firebaseSetupMessage(resolved.missing) ?? '';
  for (const [, key] of FIREBASE_PUBLIC_FIELDS) {
    assert.match(message, new RegExp(key));
  }
  assert.equal(message.includes('EXPO_PUBLIC_FIREBASE_DATABASE_ID'), false);
});

test('extra.firebase keeps other manifest fields and drops blank keys', () => {
  const config = applyFirebaseExtra(
    { name: 'BuildThread', extra: { privacyPolicyUrl: 'https://buildthread.app/privacy', eas: { projectId: 'eas-id' } } },
    {
      EXPO_PUBLIC_FIREBASE_API_KEY: ' api-key ',
      EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: '',
      EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'buildthread',
      EXPO_PUBLIC_FIREBASE_DATABASE_ID: '  ',
    },
  );
  assert.equal(config.name, 'BuildThread');
  assert.equal(config.extra.privacyPolicyUrl, 'https://buildthread.app/privacy');
  assert.deepEqual(config.extra.firebase, { apiKey: 'api-key', projectId: 'buildthread' });
  assert.equal((config.extra as { eas?: { projectId?: string } }).eas?.projectId, 'eas-id');
});

test('an environment value wins over .env.local, and a blank one is filled from the file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'buildthread-env-'));
  try {
    await writeFile(
      join(root, '.env.local'),
      [
        'EXPO_PUBLIC_FIREBASE_API_KEY=from-file',
        'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=file.firebaseapp.com',
        'SECRET_TOKEN=do-not-copy',
      ].join('\n'),
    );
    const kept = publicEnvFromProject(
      root,
      { EXPO_PUBLIC_FIREBASE_API_KEY: 'from-eas', EXPO_PUBLIC_FIREBASE_PROJECT_ID: '   ' },
      'development',
    );
    assert.equal(kept.EXPO_PUBLIC_FIREBASE_API_KEY, 'from-eas');
    assert.equal(kept.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN, 'file.firebaseapp.com');
    assert.equal(kept.EXPO_PUBLIC_FIREBASE_PROJECT_ID, '   ');
    assert.equal(kept.SECRET_TOKEN, undefined);

    const filled = publicEnvFromProject(root, { EXPO_PUBLIC_FIREBASE_API_KEY: '  ' }, 'development');
    assert.equal(filled.EXPO_PUBLIC_FIREBASE_API_KEY, 'from-file');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
