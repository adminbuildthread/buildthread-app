import assert from 'node:assert/strict';
import test from 'node:test';

import { accountName, greetingLine, timeGreeting } from './greeting.ts';

test('greeting follows the time of day', () => {
  assert.equal(timeGreeting(new Date(2026, 5, 1, 8, 30)), 'Good Morning');
  assert.equal(timeGreeting(new Date(2026, 5, 1, 11, 59)), 'Good Morning');
  assert.equal(timeGreeting(new Date(2026, 5, 1, 12, 0)), 'Good Afternoon');
  assert.equal(timeGreeting(new Date(2026, 5, 1, 16, 59)), 'Good Afternoon');
  assert.equal(timeGreeting(new Date(2026, 5, 1, 17, 0)), 'Good Evening');
  assert.equal(timeGreeting(new Date(2026, 5, 1, 23, 15)), 'Good Evening');
});

test('greeting uses the saved name, then the email name', () => {
  assert.equal(accountName('Kush Patel', 'kush@buildthread.uk'), 'Kush Patel');
  assert.equal(accountName('', 'kush.patel@buildthread.uk'), 'Kush Patel');
  assert.equal(accountName('  ', ''), '');
  assert.equal(greetingLine(new Date(2026, 5, 1, 9, 0), 'Kush'), 'Good Morning, Kush');
  assert.equal(greetingLine(new Date(2026, 5, 1, 21, 0), ''), 'Good Evening');
});
