/**
 * Draw an SVG string on a canvas and return its pixels. The alpha channel is the shape,
 * so the box grid can test which boxes the drawing covers.
 * @param {string} svg  SVG markup with its own width and height
 * @param {number} width  canvas pixels
 * @param {number} height  canvas pixels
 * @returns {Promise<ImageData>}
 */
export async function renderSvgMask(svg, width, height) {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}
