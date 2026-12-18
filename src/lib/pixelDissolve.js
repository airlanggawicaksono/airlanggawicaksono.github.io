/**
 * Pixel dissolve for a DOM element. A CSS mask of square boxes, the size of the background grid boxes
 * (src/webgl/city-life/cityLife.js), hides the element box by box in random order as the progress goes 0..1.
 * Used by the page leave transition (src/lib/pageLeave.js) for the header columns and the footer text.
 */
import { createRandom } from './pixelGlass.js';

/** Same box sizes as the background grid (CELL_SIZE, CELL_SIZE_NARROW in cityLife.js). */
const GRID_CELL_SIZE = 8;
const GRID_CELL_SIZE_NARROW = 6;
const NARROW_WIDTH = 760;
/** The mask is redrawn only when the progress moves by one of these steps. */
const STEPS = 40;

/**
 * @param {HTMLElement} element  the element that dissolves
 * @param {number} seed  random seed, so each element has its own order of boxes
 * @returns {(progress: number) => void}  0: element whole, 1: every box gone
 */
export function createPixelDissolve(element, seed) {
  let lastStep = 0;
  /** @type {{ width: number, height: number, cellSize: number, columns: number, thresholds: Float32Array } | null} */
  let grid = null;

  function buildGrid(width, height) {
    const cellSize = window.innerWidth < NARROW_WIDTH ? GRID_CELL_SIZE_NARROW : GRID_CELL_SIZE;
    const columns = Math.ceil(width / cellSize);
    const rows = Math.ceil(height / cellSize);
    const random = createRandom(seed);
    const thresholds = new Float32Array(columns * rows);
    for (let index = 0; index < thresholds.length; index += 1) thresholds[index] = random();
    return { width, height, cellSize, columns, thresholds };
  }

  return function setProgress(progress) {
    const step = Math.round(Math.min(1, Math.max(0, progress)) * STEPS);
    if (step === lastStep) return;
    lastStep = step;
    if (step === 0) {
      element.style.maskImage = '';
      element.style.webkitMaskImage = '';
      return;
    }

    const width = Math.max(1, Math.ceil(element.offsetWidth));
    const height = Math.max(1, Math.ceil(element.offsetHeight));
    if (!grid || grid.width !== width || grid.height !== height) grid = buildGrid(width, height);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#000';
    const limit = step / STEPS;
    grid.thresholds.forEach((threshold, index) => {
      if (threshold < limit) return;
      const column = index % grid.columns;
      const row = Math.floor(index / grid.columns);
      context.fillRect(column * grid.cellSize, row * grid.cellSize, grid.cellSize, grid.cellSize);
    });
    const maskUrl = `url(${canvas.toDataURL('image/png')})`;
    element.style.maskImage = maskUrl;
    element.style.webkitMaskImage = maskUrl;
  };
}
