const FIT_SLACK_PX = 1;
/** A few pixels of measurement noise must not let the home page move. */
const HOME_SCROLL_ENGAGE_PX = 48;
const HOME_SCROLL_RELEASE_PX = 8;
const CARD_SNAP_EPSILON = 12;

/**
 * The home page should stay still when its content fits in the space the
 * user can actually see. `obscuredBottom` is the part of the scroll port
 * that sits under the tab bar or system inset, so that content is not
 * treated as fitting when it would be hidden there.
 */
export function homePageCanScroll(contentHeight: number, viewportHeight: number, obscuredBottom = 0): boolean {
  if (!(contentHeight > 0) || !(viewportHeight > 0)) {
    return false;
  }
  const hidden = Number.isFinite(obscuredBottom) ? Math.max(0, obscuredBottom) : 0;
  const visibleHeight = Math.max(0, viewportHeight - hidden);
  return contentHeight - visibleHeight > FIT_SLACK_PX;
}

/**
 * The home page stays still until the content is clearly taller than the
 * screen. Releasing takes less overflow than engaging, so a one-pixel
 * measurement change cannot toggle the page back and forth.
 */
export function homePageStaysStill(contentHeight: number, viewportHeight: number, currentlyScrolls: boolean): boolean {
  if (!(contentHeight > 0) || !(viewportHeight > 0)) {
    return true;
  }
  const overflow = contentHeight - viewportHeight;
  if (currentlyScrolls) {
    return overflow <= HOME_SCROLL_RELEASE_PX;
  }
  return overflow <= HOME_SCROLL_ENGAGE_PX;
}

/**
 * How much of the scroll port is covered by the bottom safe area.
 * If the scroll port already ends above that inset, the overlap is zero.
 */
export function obscuredScrollBottom(
  windowHeight: number,
  pageY: number,
  viewportHeight: number,
  bottomInset: number,
): number {
  if (!(windowHeight > 0) || !(viewportHeight > 0) || !(bottomInset > 0)) {
    return 0;
  }
  const gapBelowScrollPort = windowHeight - (pageY + viewportHeight);
  return Math.max(0, Math.round(bottomInset - Math.max(0, gapBelowScrollPort)));
}

/**
 * The next horizontal stop, one card ahead of `current`.
 * `stops` are the row's card positions. The result never passes `maxOffset`.
 */
export function nextCardOffset(current: number, stops: readonly number[], maxOffset: number): number {
  const limit = Number.isFinite(maxOffset) ? Math.max(0, maxOffset) : 0;
  const here = Number.isFinite(current) ? Math.max(0, current) : 0;
  if (here >= limit - 1) {
    return limit;
  }
  const next = stops.find((stop) => Number.isFinite(stop) && stop > here + CARD_SNAP_EPSILON);
  if (next == null) {
    return limit;
  }
  return Math.min(next, limit);
}
