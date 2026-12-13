/**
 * @typedef {object} ImagePoints
 * @property {Float32Array} positions  xyz per point; x and y in -0.5..0.5 of the image size (y up)
 * @property {Float32Array} seeds      one random value 0..1 per point
 * @property {number} count            number of points
 * @property {number} columns          grid columns, used for the point size
 */

/**
 * Read an image on a grid and keep one point per grid cell whose center is visible.
 * Pure function: the random source is passed in.
 * @param {ImageData} imageData
 * @param {number} step  grid cell size in image pixels
 * @param {() => number} random
 * @returns {ImagePoints}
 */
export function sampleImagePoints(imageData, step, random) {
  const { width, height, data } = imageData;
  const half = Math.floor(step / 2);
  const positions = [];
  const seeds = [];

  for (let y = 0; y + half < height; y += step) {
    for (let x = 0; x + half < width; x += step) {
      const alpha = data[((y + half) * width + (x + half)) * 4 + 3];
      if (alpha < 128) continue;
      positions.push((x + half) / width - 0.5, 0.5 - (y + half) / height, 0);
      seeds.push(random());
    }
  }

  return {
    positions: new Float32Array(positions),
    seeds: new Float32Array(seeds),
    count: seeds.length,
    columns: Math.ceil(width / step),
  };
}
