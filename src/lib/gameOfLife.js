/**
 * @typedef {Array<[number, number]>} Pattern  live cells as [x, y], y down
 * @typedef {object} LifeGrid
 * @property {number} columns
 * @property {number} rows
 * @property {Uint8Array} alive  1 = alive, row by row from the top
 * @property {Uint16Array} age   steps a cell has stayed alive
 */

/** @type {Record<string, Pattern>} */
export const PATTERNS = {
  glider: [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]],
  lightweightSpaceship: [[1, 0], [4, 0], [0, 1], [0, 2], [4, 2], [0, 3], [1, 3], [2, 3], [3, 3]],
  rPentomino: [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]],
};

/**
 * @param {number} columns
 * @param {number} rows
 * @returns {LifeGrid}
 */
export function createLifeGrid(columns, rows) {
  return { columns, rows, alive: new Uint8Array(columns * rows), age: new Uint16Array(columns * rows) };
}

/**
 * One step of Conway's Game of Life (birth with 3 neighbours, survival with 2 or 3) on a wrapping grid.
 * A cell that has stayed alive for maxAge steps dies, so still shapes do not fill the screen.
 * @param {LifeGrid} grid
 * @param {number} maxAge
 * @returns {LifeGrid}
 */
export function stepLife(grid, maxAge) {
  const { columns, rows, alive, age } = grid;
  const nextAlive = new Uint8Array(alive.length);
  const nextAge = new Uint16Array(age.length);

  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      let neighbours = 0;
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        const neighbourRow = (y + offsetY + rows) % rows;
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          if (offsetX === 0 && offsetY === 0) continue;
          neighbours += alive[neighbourRow * columns + ((x + offsetX + columns) % columns)];
        }
      }
      const index = y * columns + x;
      const isAlive = alive[index] === 1;
      const survives = isAlive ? (neighbours === 2 || neighbours === 3) && age[index] < maxAge : neighbours === 3;
      if (survives) {
        nextAlive[index] = 1;
        nextAge[index] = isAlive ? age[index] + 1 : 0;
      }
    }
  }
  return { columns, rows, alive: nextAlive, age: nextAge };
}

/**
 * Return a new grid with random live cells inside a box, so Game of Life gets dense material to work on.
 * Pure function: the random source is passed in. The box wraps around the grid edges.
 * @param {LifeGrid} grid
 * @param {number} left
 * @param {number} top
 * @param {number} width
 * @param {number} height
 * @param {number} density  share of cells that become alive, 0..1
 * @param {() => number} random
 * @returns {LifeGrid}
 */
export function placeRandomSoup(grid, left, top, width, height, density, random) {
  const alive = grid.alive.slice();
  const age = grid.age.slice();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (random() >= density) continue;
      const index = ((top + y) % grid.rows) * grid.columns + ((left + x) % grid.columns);
      alive[index] = 1;
      age[index] = 0;
    }
  }
  return { ...grid, alive, age };
}

/**
 * Return a new grid with the pattern added at (left, top), optionally mirrored to change its direction.
 * @param {LifeGrid} grid
 * @param {Pattern} pattern
 * @param {number} left
 * @param {number} top
 * @param {boolean} isFlippedX
 * @param {boolean} isFlippedY
 * @returns {LifeGrid}
 */
export function placePattern(grid, pattern, left, top, isFlippedX, isFlippedY) {
  const width = Math.max(...pattern.map(([x]) => x));
  const height = Math.max(...pattern.map(([, y]) => y));
  const alive = grid.alive.slice();
  const age = grid.age.slice();
  for (const [x, y] of pattern) {
    const column = (left + (isFlippedX ? width - x : x)) % grid.columns;
    const row = (top + (isFlippedY ? height - y : y)) % grid.rows;
    const index = row * grid.columns + column;
    alive[index] = 1;
    age[index] = 0;
  }
  return { ...grid, alive, age };
}
