import assert from 'node:assert/strict';
import test from 'node:test';

import { locationAppUrl, locationRecordUrl, parseLocationLink, parseLocationPath } from './location-links.ts';

test('location URLs use the configured buildthread.uk path', () => {
  assert.equal(locationRecordUrl('job_1', 'loc-2'), 'https://buildthread.uk/l/job_1/loc-2');
  assert.equal(locationAppUrl('job_1', 'loc-2'), 'buildthreadapp://l/job_1/loc-2');
});

test('parser accepts the web URL, the app scheme, and an in-app path', () => {
  const expected = { projectId: 'job_1', locationId: 'loc-2' };
  assert.deepEqual(parseLocationLink('https://buildthread.uk/l/job_1/loc-2'), expected);
  assert.deepEqual(parseLocationLink('https://buildthread.uk/l/job_1/loc-2/'), expected);
  assert.deepEqual(parseLocationLink('https://www.buildthread.uk/l/job_1/loc-2?src=qr'), expected);
  assert.deepEqual(parseLocationLink('buildthreadapp://l/job_1/loc-2'), expected);
  assert.deepEqual(parseLocationPath('/l/job_1/loc-2'), expected);
});

test('parser rejects foreign and incomplete codes', () => {
  assert.equal(parseLocationLink('https://example.com/l/job_1/loc-2'), null);
  assert.equal(parseLocationLink('https://buildthread.uk/privacy'), null);
  assert.equal(parseLocationLink('https://buildthread.uk/l/job_1/loc-2/extra'), null);
  assert.equal(parseLocationLink('not a code'), null);
  assert.equal(parseLocationLink(''), null);
});
