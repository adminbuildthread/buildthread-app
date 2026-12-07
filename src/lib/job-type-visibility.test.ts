import assert from 'node:assert/strict';
import test from 'node:test';

import { fieldsForJobType, JOB_TYPES, jobTypeById, readJobType, resolveJobType } from './job-types.ts';
import {
  chooseJobTypeVisibility,
  EMPTY_JOB_TYPE_VISIBILITY,
  isJobTypeShown,
  jobTypesForPicker,
  normalizeJobTypeVisibility,
  withJobTypeShown,
  type JobTypeVisibilityEntry,
  type JobTypeVisibilityPreference,
} from './job-type-visibility.ts';

const catalog: JobTypeVisibilityEntry[] = JOB_TYPES.map((item) => ({ id: item.id, hideable: item.hideable }));

function hidden(ids: string[], updatedAt = 1): JobTypeVisibilityPreference {
  return { hiddenIds: ids, updatedAt };
}

test('every job type is visible until the user hides it', () => {
  assert.deepEqual(
    jobTypesForPicker(EMPTY_JOB_TYPE_VISIBILITY).map((item) => item.id),
    JOB_TYPES.map((item) => item.id),
  );
  assert.deepEqual(
    jobTypesForPicker(null).map((item) => item.id),
    JOB_TYPES.map((item) => item.id),
  );
  assert.deepEqual(jobTypesForPicker(undefined).map((item) => item.id), JOB_TYPES.map((item) => item.id));
});

test('Quick Log stays on the picker and cannot be hidden', () => {
  const pinned = JOB_TYPES.filter((item) => item.hideable === false).map((item) => item.id);
  assert.deepEqual(pinned, ['quick-log']);

  const stored = normalizeJobTypeVisibility({ hiddenIds: ['quick-log', 'gas'], updatedAt: 4 });
  assert.deepEqual(stored.hiddenIds, ['gas']);
  assert.equal(isJobTypeShown('quick-log', stored), true);
  assert.equal(withJobTypeShown(stored, 'quick-log', false, 9), stored);

  const everyComplianceOff = JOB_TYPES.filter((item) => item.hideable !== false).reduce(
    (preference, item) => withJobTypeShown(preference, item.id, false, 3),
    EMPTY_JOB_TYPE_VISIBILITY,
  );
  assert.deepEqual(
    jobTypesForPicker(everyComplianceOff).map((item) => item.id),
    ['quick-log'],
  );
  assert.equal(isJobTypeShown('quick-log', hidden(['quick-log'])), true);
});

test('a hidden job type leaves the picker and saved jobs of that type still resolve', () => {
  const preference = withJobTypeShown(EMPTY_JOB_TYPE_VISIBILITY, 'gas', false, 6);
  assert.deepEqual(preference.hiddenIds, ['gas']);
  assert.equal(isJobTypeShown('gas', preference), false);
  assert.deepEqual(
    jobTypesForPicker(preference).map((item) => item.id),
    ['passive-fire', 'fire-doors', 'awaabs-law', 'electrical', 'quick-log'],
  );
  assert.equal(jobTypeById('gas').title, 'Gas');
  assert.equal(readJobType('gas'), 'gas');
  assert.equal(resolveJobType('gas'), 'gas');
  assert.ok(fieldsForJobType('gas').length > 0);
  assert.equal(JOB_TYPES.some((item) => item.id === 'gas'), true);

  const restored = withJobTypeShown(preference, 'gas', true, 7);
  assert.deepEqual(restored.hiddenIds, []);
  assert.equal(restored.updatedAt, 7);
  assert.equal(isJobTypeShown('gas', restored), true);
});

test('every hideable job type defaults to visible and can be turned off', () => {
  const before = JOB_TYPES.map((item) => item.id).join();
  JOB_TYPES.forEach((item) => {
    assert.equal(isJobTypeShown(item.id, EMPTY_JOB_TYPE_VISIBILITY), true);
    const hiddenPreference = withJobTypeShown(EMPTY_JOB_TYPE_VISIBILITY, item.id, false, 5);
    if (item.hideable === false) {
      assert.equal(hiddenPreference, EMPTY_JOB_TYPE_VISIBILITY);
      assert.equal(isJobTypeShown(item.id, hidden([item.id])), true);
      return;
    }
    assert.equal(isJobTypeShown(item.id, hiddenPreference), false);
    assert.equal(
      jobTypesForPicker(hiddenPreference).some((entry) => entry.id === item.id),
      false,
    );
    assert.equal(jobTypeById(item.id).id, item.id);
  });
  assert.equal(JOB_TYPES.map((item) => item.id).join(), before);
});

test('a job type added later stays visible unless that id was already hidden', () => {
  const withFuture: JobTypeVisibilityEntry[] = [...catalog, { id: 'social-housing' }, { id: 'damp-survey' }];
  const preference = normalizeJobTypeVisibility({ hiddenIds: ['electrical', 'social-housing'], updatedAt: 3 }, withFuture);
  const shown = jobTypesForPicker(preference, withFuture).map((item) => item.id);
  assert.equal(shown.includes('social-housing'), false);
  assert.equal(shown.includes('damp-survey'), true);
  assert.equal(shown.includes('awaabs-law'), true);
  assert.equal(shown.includes('electrical'), false);
  assert.equal(shown.includes('quick-log'), true);
  assert.deepEqual(shown, ['passive-fire', 'fire-doors', 'awaabs-law', 'gas', 'quick-log', 'damp-survey']);

  const hidingTheNewType = withJobTypeShown(preference, 'damp-survey', false, 8, withFuture);
  assert.deepEqual(hidingTheNewType.hiddenIds, ['electrical', 'social-housing', 'damp-survey']);
});

test('hiding one known type keeps a hidden id this version does not know', () => {
  const start = normalizeJobTypeVisibility({ hiddenIds: ['social-housing', 'quick-log'], updatedAt: 2 });
  assert.deepEqual(start.hiddenIds, ['social-housing']);
  const next = withJobTypeShown(start, 'gas', false, 3);
  assert.deepEqual(next.hiddenIds, ['gas', 'social-housing']);
  assert.equal(
    jobTypesForPicker(next).some((item) => item.id === 'social-housing'),
    false,
  );
  assert.equal(jobTypesForPicker(next).some((item) => item.id === 'gas'), false);
  assert.equal(jobTypesForPicker(next).some((item) => item.id === 'quick-log'), true);
});

test('stored visibility ignores junk and accepts the shapes we may already have saved', () => {
  assert.deepEqual(normalizeJobTypeVisibility(null), EMPTY_JOB_TYPE_VISIBILITY);
  assert.deepEqual(normalizeJobTypeVisibility(undefined), EMPTY_JOB_TYPE_VISIBILITY);
  assert.deepEqual(normalizeJobTypeVisibility('gas'), EMPTY_JOB_TYPE_VISIBILITY);
  assert.deepEqual(normalizeJobTypeVisibility(4), EMPTY_JOB_TYPE_VISIBILITY);
  assert.deepEqual(normalizeJobTypeVisibility({ hiddenIds: 'gas' }), EMPTY_JOB_TYPE_VISIBILITY);
  assert.deepEqual(normalizeJobTypeVisibility({ hiddenIds: ['gas', 'gas', 'Not A Type', 'quick-log', 4], updatedAt: 12.8 }), {
    hiddenIds: ['gas'],
    updatedAt: 12,
  });
  assert.equal(normalizeJobTypeVisibility({ hiddenIds: ['gas'], updatedAt: -5 }).updatedAt, 0);
  assert.equal(normalizeJobTypeVisibility({ hiddenIds: ['gas'], updatedAt: Number.POSITIVE_INFINITY }).updatedAt, 0);
  assert.deepEqual(normalizeJobTypeVisibility(['fire-doors', 'quick-log', 'kitchen sink']), {
    hiddenIds: ['fire-doors'],
    updatedAt: 0,
  });
  assert.deepEqual(
    normalizeJobTypeVisibility({
      gas: false,
      electrical: true,
      'quick-log': false,
      'not valid': false,
      'social-housing': false,
      updatedAt: 8,
    }),
    { hiddenIds: ['gas', 'social-housing'], updatedAt: 8 },
  );
  assert.deepEqual(normalizeJobTypeVisibility({ hidden: ['awaabs-law'], updatedAt: 2 }).hiddenIds, ['awaabs-law']);
  assert.deepEqual(
    normalizeJobTypeVisibility({ hiddenIds: ['gas'], electrical: false, updatedAt: 1 }).hiddenIds,
    ['gas'],
  );
});

test('the newer phone copy is pushed, and an equal or newer account copy is kept', () => {
  const emptyAccount = chooseJobTypeVisibility(EMPTY_JOB_TYPE_VISIBILITY, null);
  assert.equal(emptyAccount.pushLocal, false);
  assert.deepEqual(emptyAccount.preference, EMPTY_JOB_TYPE_VISIBILITY);

  const offlineEdit = chooseJobTypeVisibility(hidden(['gas'], 4), null);
  assert.equal(offlineEdit.pushLocal, true);
  assert.deepEqual(offlineEdit.preference.hiddenIds, ['gas']);

  const phoneWins = chooseJobTypeVisibility(hidden([], 20), hidden(['gas'], 10));
  assert.equal(phoneWins.pushLocal, true);
  assert.deepEqual(phoneWins.preference.hiddenIds, []);

  const accountWins = chooseJobTypeVisibility(hidden(['gas'], 5), hidden(['electrical'], 9));
  assert.equal(accountWins.pushLocal, false);
  assert.deepEqual(accountWins.preference.hiddenIds, ['electrical']);

  const tie = chooseJobTypeVisibility(hidden(['gas'], 4), hidden(['electrical'], 4));
  assert.equal(tie.pushLocal, false);
  assert.deepEqual(tie.preference.hiddenIds, ['electrical']);
});
