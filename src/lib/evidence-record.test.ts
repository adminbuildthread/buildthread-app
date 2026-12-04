import assert from 'node:assert/strict';
import test from 'node:test';

import { addAnotherPrompt, listStagePhotos, type StagePhotoRef } from './evidence-record.ts';

function photo(partial: Partial<StagePhotoRef> & Pick<StagePhotoRef, 'id'>): StagePhotoRef {
  return {
    correctionOf: null,
    sequence: null,
    deviceCapturedAt: null,
    serverCapturedAt: null,
    ...partial,
  };
}

test('legacy single photo is still photo 1 and corrections do not add a slot', () => {
  const listed = listStagePhotos([
    photo({ id: 'original', deviceCapturedAt: '2026-03-01T12:00:00.000Z' }),
    photo({ id: 'note', correctionOf: 'original', deviceCapturedAt: '2026-03-02T12:00:00.000Z' }),
    photo({ id: 'correction', correctionOf: 'original', deviceCapturedAt: '2026-03-03T12:00:00.000Z' }),
  ]);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].index, 1);
  assert.equal(listed[0].photo.id, 'correction');
});

test('extras stay in sequence and stop at 3', () => {
  const listed = listStagePhotos([
    photo({ id: 'a', sequence: 1, deviceCapturedAt: '2026-03-01T12:00:00.000Z' }),
    photo({ id: 'b', sequence: 2, deviceCapturedAt: '2026-03-01T13:00:00.000Z' }),
    photo({ id: 'c', sequence: 3, deviceCapturedAt: '2026-03-01T14:00:00.000Z' }),
    photo({ id: 'd', sequence: 4, deviceCapturedAt: '2026-03-01T15:00:00.000Z' }),
  ]);
  assert.deepEqual(
    listed.map((item) => [item.index, item.photo.id]),
    [
      [1, 'a'],
      [2, 'b'],
      [3, 'c'],
    ],
  );
});

test('the capture prompt is offered until the third photo', () => {
  assert.equal(addAnotherPrompt(1), 'Add another photo? (1 of 3)');
  assert.equal(addAnotherPrompt(2), 'Add another photo? (2 of 3)');
  assert.equal(addAnotherPrompt(3), null);
  assert.equal(addAnotherPrompt(0), null);
});
