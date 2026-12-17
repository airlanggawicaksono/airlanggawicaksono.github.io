/**
 * Pixel penguin for the header brand, shaped like the Linux mascot: black head and back, white eyes with
 * pupils, yellow beak, white belly, flippers at the sides and orange feet.
 * One character is one pixel: K black, W white, Y yellow, O orange, "." empty.
 */
const PENGUIN_ROWS = [
  '......KKKK......',
  '....KKKKKKKK....',
  '...KKKKKKKKKK...',
  '...KWWKKKKWWK...',
  '...KWKKKKKKWK...',
  '...KKYYYYYYKK...',
  '..KKKKYYYYKKKK..',
  '..KKWWWWWWWWKK..',
  '.KKWWWWWWWWWWKK.',
  '.KWWWWWWWWWWWWK.',
  'KKWWWWWWWWWWWWKK',
  'KKWWWWWWWWWWWWKK',
  'KKWWWWWWWWWWWWKK',
  '.KWWWWWWWWWWWWK.',
  '.KKWWWWWWWWWWKK.',
  '.OOKWWWWWWWWKOO.',
  'OOOOKKKKKKKKOOOO',
  '.OOOO......OOOO.',
];

const PENGUIN_COLORS = { K: '#101010', W: '#ffffff', Y: '#ffc400', O: '#f08c00' };
const PENGUIN_WIDTH = 16;
const PENGUIN_HEIGHT = PENGUIN_ROWS.length;

/** @returns {string} SVG markup of the penguin, one rect per pixel. */
export function createPenguinSvg() {
  const rects = [];
  PENGUIN_ROWS.forEach((row, y) => {
    [...row].forEach((key, x) => {
      const fill = PENGUIN_COLORS[key];
      if (fill) rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`);
    });
  });
  return `<svg viewBox="0 0 ${PENGUIN_WIDTH} ${PENGUIN_HEIGHT}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}
