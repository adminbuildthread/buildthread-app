const FIT_SLACK_PX = 1;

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
