import assert from 'node:assert/strict';
import test from 'node:test';

import { awaabsClocks, awaabsDraftPreview, buildAwaabsReport, readAwaabsCase, readAwaabsProgress } from './awaabs.ts';

const significant = {
  hazard: 'significant',
  hazards: ['falls', 'domestic-hygiene'],
  landlord: 'River Housing',
  propertyReference: '100023456789',
  awarenessDate: '04/12/2026',
  awarenessTime: '09:30',
  vulnerableOccupants: false,
};

test('jobs saved before categories are still damp and mould', () => {
  const legacy = readAwaabsCase({
    hazard: 'emergency',
    landlord: 'River Housing',
    awarenessDate: '28/10/2026',
    vulnerableOccupants: true,
  });
  assert.equal(legacy.legacyHazards, true);
  assert.deepEqual(legacy.hazardIds, ['damp-mould']);
  assert.equal(legacy.severity, 'emergency');
  assert.equal(legacy.vulnerableOccupants, true);
  assert.equal(legacy.awarenessTime, null);

  const stored = readAwaabsCase({ ...significant, hazards: 'domestic-hygiene, falls' });
  assert.equal(stored.legacyHazards, false);
  assert.deepEqual(stored.hazardIds, ['domestic-hygiene', 'falls']);
  assert.deepEqual(readAwaabsProgress(undefined), {
    investigationCompletedAt: '',
    investigationNote: '',
    makeSafeCompletedAt: '',
    makeSafeNote: '',
  });
});

test('significant clocks use 10 then 5 working days', () => {
  const awaabsCase = readAwaabsCase(significant);
  const open = awaabsClocks(awaabsCase, readAwaabsProgress(undefined), new Date('2026-12-04T12:00:00.000Z'));
  assert.equal(open.investigate.when, '18 Dec 2026');
  assert.equal(open.investigate.status, 'On track');
  assert.equal(open.makeSafe.status, 'Not started');
  assert.equal(open.makeSafe.when, 'After the investigation');
  assert.match(open.makeSafe.detail, /5 working days/);

  const madeSafeFirst = awaabsClocks(
    awaabsCase,
    readAwaabsProgress({
      investigationCompletedAt: '',
      investigationNote: '',
      makeSafeCompletedAt: '2026-12-08T15:00:00.000Z',
      makeSafeNote: 'Temporary board',
    }),
    new Date('2026-12-08T16:00:00.000Z'),
  );
  assert.equal(madeSafeFirst.makeSafe.status, 'Recorded');
  assert.match(madeSafeFirst.makeSafe.detail, /8 Dec 2026/);

  const investigated = awaabsClocks(
    awaabsCase,
    readAwaabsProgress({
      investigationCompletedAt: '2026-12-18T15:00:00.000Z',
      investigationNote: 'Banister loose',
      makeSafeCompletedAt: '',
      makeSafeNote: '',
    }),
    new Date('2026-12-18T16:00:00.000Z'),
  );
  assert.equal(investigated.investigate.status, 'Met');
  assert.equal(investigated.makeSafe.when, '29 Dec 2026');

  const late = awaabsClocks(
    awaabsCase,
    readAwaabsProgress({
      investigationCompletedAt: '2026-12-21T10:00:00.000Z',
      investigationNote: '',
      makeSafeCompletedAt: '2026-12-30T10:00:00.000Z',
      makeSafeNote: 'Banister replaced',
    }),
    new Date('2026-12-30T12:00:00.000Z'),
  );
  assert.equal(late.investigate.status, 'Missed');
  assert.equal(late.makeSafe.when, '30 Dec 2026');
  assert.equal(late.makeSafe.status, 'Met');
});

test('emergency clocks are 24 hours from the awareness time', () => {
  const awaabsCase = readAwaabsCase({ ...significant, hazard: 'emergency' });
  const clocks = awaabsClocks(awaabsCase, readAwaabsProgress(undefined), new Date('2026-12-04T10:00:00.000Z'));
  assert.equal(clocks.investigate.when, clocks.makeSafe.when);
  assert.match(clocks.investigate.when, /5 Dec 2026/);
  assert.equal(clocks.investigate.status, 'On track');
  assert.match(awaabsDraftPreview({ awarenessDate: '04/12/2026', awarenessTime: '09:30', hazard: 'emergency' }), /24 hours/);
  assert.match(awaabsDraftPreview({ awarenessDate: '04/12/2026', hazard: 'significant' }, new Date('2026-12-04T12:00:00.000Z')), /18 Dec 2026/);
});

test('the evidence pack names both deadlines', () => {
  const report = buildAwaabsReport({
    details: significant,
    progress: {
      investigationCompletedAt: '2026-12-21T10:00:00.000Z',
      investigationNote: 'Late visit',
      makeSafeCompletedAt: '',
      makeSafeNote: '',
    },
    photos: [
      { locationId: 'awaabs-investigation' },
      { locationId: 'awaabs-make-safe' },
      { locationId: 'kitchen' },
    ],
    now: new Date('2026-12-21T12:00:00.000Z'),
  });
  assert.equal(report.hazards, 'Falls, Domestic hygiene');
  assert.equal(report.investigateStatus, 'Missed');
  assert.equal(report.makeSafeStatus, 'On track');
  assert.equal(report.investigationPhotos.length, 1);
  assert.equal(report.makeSafePhotos.length, 1);
  assert.match(report.ruleNote, /England and Wales/);
  assert.match(report.ruleNote, /24 hours/);
  assert.match(report.ruleNote, /3 working days/);
});
