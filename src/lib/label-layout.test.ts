import assert from 'node:assert/strict';
import test from 'node:test';

import { LABEL_PRESETS, customLabelPreset, pageCountForLabels, placeLabels, presetFitsPage, slotsPerPage } from './label-layout.ts';

test('sheet presets fit on the page', () => {
  for (const preset of LABEL_PRESETS) {
    assert.equal(presetFitsPage(preset), true, preset.id);
  }
});

test('21-up places a partly used sheet and extra copies onto later pages', () => {
  const preset = LABEL_PRESETS.find((item) => item.id === 'avery-l7160-21');
  assert.ok(preset);
  assert.equal(slotsPerPage(preset), 21);
  const placed = placeLabels(preset, 4, 20);
  assert.deepEqual(
    placed.map((slot) => [slot.pageIndex, slot.column, slot.row]),
    [
      [0, 1, 6],
      [0, 2, 6],
      [1, 0, 0],
      [1, 1, 0],
    ],
  );
  assert.equal(pageCountForLabels(preset, 4, 20), 2);
  assert.equal(placed[0].xMm, preset.marginLeftMm + preset.labelWidthMm + preset.gapXMm);
});

test('single labels ignore a start position and use one page each', () => {
  const preset = LABEL_PRESETS.find((item) => item.id === 'tape-62');
  assert.ok(preset);
  assert.equal(preset.widthMm, 62);
  assert.equal(preset.heightMm, 100);
  const placed = placeLabels(preset, 2, 5);
  assert.deepEqual(
    placed.map((slot) => slot.pageIndex),
    [0, 1],
  );
});

test('custom sizes stay inside a single label page', () => {
  const preset = customLabelPreset(80, 40);
  assert.ok(preset);
  assert.equal(preset.kind, 'single');
  assert.equal(preset.labelWidthMm, 80);
  assert.equal(customLabelPreset(10, 40), null);
});
