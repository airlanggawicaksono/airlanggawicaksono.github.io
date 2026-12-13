export const CITY_EMPTY = 0;
export const CITY_ROAD = 1;
export const CITY_BUILDING = 2;
export const CITY_WINDOW = 3;

/** One small town per this many grid cells. */
const CELLS_PER_TOWN = 1400;

/**
 * Generate small pixel towns on a grid: a road grid inside each town, buildings and lit windows between the roads.
 * Pure function: the random source is passed in.
 * @param {number} columns
 * @param {number} rows
 * @param {() => number} random
 * @returns {Uint8Array} one CITY_* kind per cell, row by row from the top
 */
export function generateCityMap(columns, rows, random) {
  const map = new Uint8Array(columns * rows);
  const townCount = Math.max(3, Math.round((columns * rows) / CELLS_PER_TOWN));

  for (let town = 0; town < townCount; town += 1) {
    const centerX = Math.floor(random() * columns);
    const centerY = Math.floor(random() * rows);
    const halfWidth = 3 + Math.floor(random() * 7);
    const halfHeight = 2 + Math.floor(random() * 5);
    const blockPeriod = 4 + Math.floor(random() * 2);

    for (let y = centerY - halfHeight; y <= centerY + halfHeight; y += 1) {
      for (let x = centerX - halfWidth; x <= centerX + halfWidth; x += 1) {
        if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
        const offsetX = (((x - centerX) % blockPeriod) + blockPeriod) % blockPeriod;
        const offsetY = (((y - centerY) % blockPeriod) + blockPeriod) % blockPeriod;
        const index = y * columns + x;
        if (offsetX === 0 || offsetY === 0) {
          map[index] = CITY_ROAD;
        } else if (random() < 0.8) {
          map[index] = random() < 0.3 ? CITY_WINDOW : CITY_BUILDING;
        }
      }
    }
  }
  return map;
}
