import assert from 'node:assert/strict';
import test from 'node:test';

import { labelTextLines } from './label-document.ts';
import { defaultLabelSettings } from './label-settings.ts';

const fields = {
  locationName: 'Side gate',
  itemCode: 'L1',
  jobName: 'Quick Log',
  companyName: 'North Fire',
  printedOn: '4 Dec 2026',
  instruction: '',
  idText: '',
};

test('a Quick Log label names only the stages that have photos', () => {
  const lines = labelTextLines({ ...fields, stages: 'Before · After' }, { ...defaultLabelSettings, showInstruction: false });
  assert.equal(lines.includes('Before · After'), true);
  assert.equal(lines.some((line) => line.includes('During')), false);
});

test('a label with no photos does not invent a stage line', () => {
  const lines = labelTextLines({ ...fields, stages: '   ' }, { ...defaultLabelSettings, showInstruction: false });
  assert.equal(lines.some((line) => line.trim() === ''), false);
  assert.equal(lines.some((line) => /Before|During|After/.test(line)), false);
});
