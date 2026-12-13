/**
 * @typedef {object} LogoSample
 * @property {Float32Array} positions  xyz per point, x and y in -0.5..0.5 (y up)
 * @property {Float32Array} colors     rgb per point, 0..1 (sRGB)
 * @property {Float32Array} seeds      one random value 0..1 per point
 * @property {number} count            number of points
 * @property {number} columns          grid columns, used for the point size
 */

/**
 * Read the logo image on a grid and keep one point per visible grid cell.
 * Pure function: the random source is passed in.
 * @param {ImageData} imageData
 * @param {number} step  grid cell size in image pixels
 * @param {() => number} random
 * @returns {LogoSample}
 */
export function sampleLogoPixels(imageData, step, random) {
  const { width, height, data } = imageData;
  const half = Math.floor(step / 2);
  const positions = [];
  const colors = [];
  const seeds = [];

  for (let y = 0; y + half < height; y += step) {
    for (let x = 0; x + half < width; x += step) {
      const index = ((y + half) * width + (x + half)) * 4;
      if (data[index + 3] < 128) continue;

      positions.push((x + half) / width - 0.5, 0.5 - (y + half) / height, 0);
      colors.push(data[index] / 255, data[index + 1] / 255, data[index + 2] / 255);
      seeds.push(random());
    }
  }

  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    seeds: new Float32Array(seeds),
    count: seeds.length,
    columns: Math.ceil(width / step),
  };
}
