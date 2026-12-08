import assert from 'node:assert/strict';
import test from 'node:test';

import { searchJobs, type SearchLocation, type SearchProject } from './job-search.ts';

const projects: SearchProject[] = [
  { id: 'job-1', name: 'Riverside', address: '1 High Street, SW1A 1AA', jobReference: 'PO-9' },
  { id: 'job-2', name: 'Oak Street', address: '4 Oak Street, M1 1AE', jobReference: 'PO-2' },
];

const locations: SearchLocation[] = [
  { id: 'loc-1', projectId: 'job-1', name: 'Riser cupboard', itemCode: 'FS-001', product: 'CFS-S', batch: 'B2041', archived: false },
  { id: 'loc-2', projectId: 'job-1', name: 'Door 4', itemCode: 'FD-4', product: '', batch: '', archived: true },
];

test('search matches a postcode to the project and a location ref to the location', () => {
  const byPostcode = searchJobs('sw1a', projects, locations);
  assert.deepEqual(
    byPostcode.map((hit) => hit.kind),
    ['project'],
  );
  const byRef = searchJobs('fd-4', projects, locations);
  assert.equal(byRef[0]?.kind, 'location');
  assert.equal(byRef[0]?.locationId, 'loc-2');
});

test('a project search only returns locations on that project', () => {
  const hits = searchJobs('door', projects, locations, 'job-2');
  assert.equal(hits.length, 0);
});
