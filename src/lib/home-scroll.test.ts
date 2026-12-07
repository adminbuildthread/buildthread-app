import assert from 'node:assert/strict';
import test from 'node:test';

import { homePageCanScroll, homePageStaysStill, nextCardOffset, obscuredScrollBottom } from './home-scroll.ts';

test('a home page that fits does not scroll, even with a tab bar inset', () => {
  assert.equal(homePageCanScroll(480, 780, 90), false);
  assert.equal(homePageCanScroll(480, 640, 0), false);
});

test('a home page scrolls when content is taller than the visible area', () => {
  assert.equal(homePageCanScroll(742, 785, 83), true);
  assert.equal(homePageCanScroll(700, 640, 0), true);
});

test('one pixel of measurement noise does not turn scrolling on', () => {
  assert.equal(homePageCanScroll(701, 700, 0), false);
  assert.equal(homePageCanScroll(702, 700, 0), true);
});

test('a few pixels of overflow do not let the home page move', () => {
  assert.equal(homePageStaysStill(712, 700, false), true);
  assert.equal(homePageStaysStill(760, 700, false), false);
  assert.equal(homePageStaysStill(720, 700, true), false);
  assert.equal(homePageStaysStill(704, 700, true), true);
  assert.equal(homePageStaysStill(0, 700, false), true);
});

test('missing measurements do not turn scrolling on', () => {
  assert.equal(homePageCanScroll(0, 700, 0), false);
  assert.equal(homePageCanScroll(500, 0, 80), false);
  assert.equal(homePageCanScroll(Number.NaN, 700, 0), false);
});

test('the next arrow moves one card and stops at the end of the row', () => {
  const stops = [0, 81, 265, 449];
  assert.equal(nextCardOffset(0, stops, 520), 81);
  assert.equal(nextCardOffset(81, stops, 520), 265);
  assert.equal(nextCardOffset(90, stops, 520), 265);
  assert.equal(nextCardOffset(449, stops, 520), 520);
  assert.equal(nextCardOffset(520, stops, 520), 520);
  assert.equal(nextCardOffset(40, [40 + 204], 500), 244);
  assert.equal(nextCardOffset(400, [604], 500), 500);
});

test('bottom inset only counts when the scroll port actually overlaps it', () => {
  assert.equal(obscuredScrollBottom(844, 100, 744, 83), 83);
  assert.equal(obscuredScrollBottom(800, 48, 672, 80), 0);
  assert.equal(obscuredScrollBottom(800, 48, 720, 80), 48);
  assert.equal(obscuredScrollBottom(0, 0, 700, 80), 0);
  assert.equal(obscuredScrollBottom(800, 40, 700, 0), 0);
});
