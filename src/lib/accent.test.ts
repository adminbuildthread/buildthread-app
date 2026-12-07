import assert from 'node:assert/strict';
import test from 'node:test';

import { accentInk, accentProfile, ACCENT_PROFILES } from './accent.ts';

test('colour profiles keep the app blue and the four tool colours', () => {
  assert.deepEqual(
    ACCENT_PROFILES.map((profile) => profile.id),
    ['blue', 'yellow', 'red', 'teal', 'green'],
  );
  assert.equal(accentProfile('yellow').color, '#FEBD17');
  assert.equal(accentProfile('red').color, '#DB011C');
  assert.equal(accentProfile('teal').color, '#008A97');
  assert.equal(accentProfile('green').color, '#46B82E');
  assert.equal(accentProfile('missing').id, 'blue');
});

test('yellow buttons use dark text and the other button colours use white', () => {
  assert.equal(accentInk('#FEBD17'), '#11181C');
  assert.equal(accentInk('#208AEF'), '#FFFFFF');
  assert.equal(accentInk('#DB011C'), '#FFFFFF');
  assert.equal(accentInk('#008A97'), '#FFFFFF');
  assert.equal(accentInk('#46B82E'), '#FFFFFF');
});
