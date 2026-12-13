/**
 * @typedef {{ x: number, y: number, width: number, height: number }} StageBox
 *   Center and size in stage pixels (origin at screen center, y up).
 */

/**
 * Convert a DOM rect (origin top-left, y down) to the stage box used by the WebGL camera.
 * @param {DOMRect} rect
 * @param {{ width: number, height: number }} viewport
 * @returns {StageBox}
 */
export function rectToStage(rect, viewport) {
  return {
    x: rect.left + rect.width / 2 - viewport.width / 2,
    y: viewport.height / 2 - (rect.top + rect.height / 2),
    width: rect.width,
    height: rect.height,
  };
}
