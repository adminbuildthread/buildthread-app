import assert from 'node:assert/strict';
import test from 'node:test';

import { buildAwaabsReport } from './awaabs.ts';
import { buildReportHtml, photoMatchesRange, planReportPages, type ReportJob, type ReportPhotoRecord } from './report-document.ts';
import { defaultReportSettings, orientedPage, type ReportSettings } from './report-settings.ts';

function photo(stage: ReportPhotoRecord['stage'], when: string, index: number): ReportPhotoRecord {
  return {
    id: `${stage}-${index}`,
    locationId: 'loc-1',
    stage,
    uri: 'https://example.com/photo.jpg',
    deviceCapturedAt: when,
    correctionOf: null,
    sequence: index,
    photoIndex: index,
  };
}

function job(photos: ReportPhotoRecord[]): ReportJob {
  return {
    projectId: 'job-1',
    projectName: 'Riverside',
    clientName: 'Housing',
    siteAddress: '1 High Street',
    jobReference: 'FS-22',
    startDate: '01/03/2026',
    endDate: '',
    notes: 'Riser cupboard',
    projectMode: 'compliance',
    status: 'active',
    companyName: 'North Fire',
    companyAddress: '',
    companyPhone: '',
    companyEmail: '',
    companyWebsite: '',
    registrationNumber: '',
    logoDataUri: '',
    locations: [
      { id: 'loc-1', name: 'Riser cupboard', order: 1, itemCode: 'FS-001', product: 'CFS-S', batch: 'B2041', archived: false },
      { id: 'loc-2', name: 'Door 4', order: 2, itemCode: 'FD-4', product: '', batch: '', archived: false },
    ],
    photos,
    audit: [],
    generatedOn: '4 Dec 2026, 12:00',
  };
}

test('archived locations are left out of the report', () => {
  const sample = job([photo('before', '2026-03-15T12:00:00.000Z', 1)]);
  sample.locations[1] = { ...sample.locations[1], archived: true };
  sample.photos.push({ ...photo('after', '2026-03-16T12:00:00.000Z', 1), id: 'archived-photo', locationId: 'loc-2' });
  const html = buildReportHtml(sample, defaultReportSettings);
  assert.match(html, /Riser cupboard/);
  assert.doesNotMatch(html, /Door 4/);
  assert.doesNotMatch(html, /archived-photo/);
});

test('date filter keeps only photos inside the range', () => {
  const inside = photo('before', '2026-03-15T12:00:00.000Z', 1);
  const outside = photo('during', '2026-04-02T12:00:00.000Z', 1);
  assert.equal(photoMatchesRange(inside, '2026-03-01', '2026-03-31'), true);
  assert.equal(photoMatchesRange(outside, '2026-03-01', '2026-03-31'), false);
  assert.equal(photoMatchesRange(inside, '2026-03', ''), true);
});

test('report pages follow the selected size and include every stage photo', () => {
  const settings: ReportSettings = {
    ...defaultReportSettings,
    pageSize: 'a4',
    orientation: 'landscape',
    photosPerPage: 2,
    showLocationQr: true,
  };
  const sample = job([photo('before', '2026-03-15T12:00:00.000Z', 1), photo('before', '2026-03-15T12:05:00.000Z', 2), photo('after', '2026-03-16T12:00:00.000Z', 1)]);
  const pages = planReportPages(sample, settings);
  const photoPages = pages.filter((page) => page.kind === 'photos');
  assert.equal(photoPages.length, 2);
  assert.equal(orientedPage(settings).widthMm, 297);
  assert.equal(orientedPage(settings).heightMm, 210);
  const html = buildReportHtml(sample, settings);
  assert.match(html, /size: 297mm 210mm/);
  assert.match(html, /Item ID/);
  assert.match(html, /Product/);
  assert.match(html, /Batch/);
  assert.match(html, /Before 1\/3/);
  assert.match(html, /Before 2\/3/);
  assert.match(html, /Riser cupboard/);
  assert.match(html, /<svg/);
  assert.equal(html.split('class="page"').length - 1, pages.length);
});

test("an Awaab's Law report keeps the hazards, deadlines, and stage photos", () => {
  const sample = job([]);
  const investigation = photo('before', '2026-12-10T15:00:00.000Z', 1);
  investigation.locationId = 'awaabs-investigation';
  investigation.note = 'Roof leak above the bedroom';
  const pack = buildAwaabsReport({
    details: {
      hazard: 'significant',
      hazards: ['damp-mould', 'excess-cold'],
      landlord: 'River Housing',
      awarenessDate: '04/12/2026',
      awarenessTime: '09:30',
      vulnerableOccupants: true,
    },
    progress: {
      investigationCompletedAt: '2026-12-10T15:00:00.000Z',
      investigationNote: 'Roof leak above the bedroom',
      makeSafeCompletedAt: '',
      makeSafeNote: '',
    },
    photos: [investigation],
    now: new Date('2026-12-16T12:00:00.000Z'),
  });
  sample.awaabs = pack;
  const html = buildReportHtml(sample, defaultReportSettings);
  assert.match(html, /Awaab's Law evidence pack/);
  assert.match(html, /Damp and mould, Excess cold/);
  assert.match(html, /River Housing/);
  assert.match(html, /Investigate by/);
  assert.match(html, /Make safe by/);
  assert.match(html, /Met/);
  assert.match(html, /Roof leak above the bedroom/);
  assert.match(html, /Investigation 1\/3/);
  assert.match(html, /No make-safe photos filed/);
  assert.equal(html.includes('Before 1/3'), false);
});

test('a Quick Log report lists only stages that have photos', () => {
  const sample = job([
    {
      ...photo('before', '2026-03-15T12:00:00.000Z', 1),
      importedUnverified: true,
    },
  ]);
  sample.projectMode = 'quick';
  const html = buildReportHtml(sample, defaultReportSettings);
  assert.match(html, /Job photo log/);
  assert.match(html, /Stages: Before\./);
  assert.match(html, /Imported, unverified/);
  assert.doesNotMatch(html, /During 1\/3/);
  assert.doesNotMatch(html, /After 1\/3/);
});
