/** Reveal is complete when the element top reaches this share of the screen height. */
const REVEAL_END = 0.45;

/**
 * Scroll progress of an element: 0 when its top touches the screen bottom,
 * 1 when its top reaches REVEAL_END of the screen height.
 * @param {DOMRect} rect
 * @param {number} viewportHeight
 * @returns {number} value between 0 and 1
 */
export function revealProgress(rect, viewportHeight) {
  const start = viewportHeight;
  const end = viewportHeight * REVEAL_END;
  const value = (start - rect.top) / (start - end);
  return Math.min(1, Math.max(0, value));
}
