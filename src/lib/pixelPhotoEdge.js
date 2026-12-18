/**
 * Pixelated, ragged edge for the owner's photo. A CSS mask of square boxes hides random boxes near the
 * photo edge. Boxes have the size of the background grid boxes (src/webgl/city-life/cityLife.js).
 * The closer a box is to the edge, the more likely it is hidden. The middle of the photo stays whole.
 */
import { createRandom } from './pixelGlass.js';

/** Same box sizes as the background grid (CELL_SIZE, CELL_SIZE_NARROW in cityLife.js). */
const GRID_CELL_SIZE = 8;
const GRID_CELL_SIZE_NARROW = 6;
const NARROW_WIDTH = 760;
/** How many box rows from the edge can lose boxes. */
const EDGE_DEPTH = 4;
/** Fixed seed, so the edge has the same shape on every visit. */
const EDGE_SEED = 20261218;

/** Draws the mask for the current photo size and sets it on the image element. */
function drawPhotoMask(image) {
  const width = Math.round(image.clientWidth);
  const height = Math.round(image.clientHeight);
  if (width === 0 || height === 0) return;

  const cellSize = window.innerWidth < NARROW_WIDTH ? GRID_CELL_SIZE_NARROW : GRID_CELL_SIZE;
  const columnCount = Math.ceil(width / cellSize);
  const rowCount = Math.ceil(height / cellSize);
  const random = createRandom(EDGE_SEED);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#000';

  for (let row = 0; row < rowCount; row += 1) {
    for (let column = 0; column < columnCount; column += 1) {
      const distanceToEdge = Math.min(column, row, columnCount - 1 - column, rowCount - 1 - row);
      const keepChance = distanceToEdge >= EDGE_DEPTH ? 1 : (distanceToEdge + 1) / (EDGE_DEPTH + 1);
      if (random() < keepChance) {
        context.fillRect(column * cellSize, row * cellSize, cellSize, cellSize);
      }
    }
  }

  const maskUrl = `url(${canvas.toDataURL('image/png')})`;
  image.style.maskImage = maskUrl;
  image.style.webkitMaskImage = maskUrl;
}

/** Keeps the pixel edge on the photo and redraws it when the photo changes size. */
export function startPixelPhotoEdge(image) {
  if (!image) return;
  const redraw = () => drawPhotoMask(image);
  if (image.complete) redraw();
  image.addEventListener('load', redraw);
  new ResizeObserver(redraw).observe(image);
}
