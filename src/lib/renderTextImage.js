/**
 * Draw lines of white text, centered, on a transparent canvas and return its pixels.
 * A line wider than the canvas is squeezed to fit.
 * @param {string[]} lines
 * @param {number} width
 * @param {number} height
 * @param {string} font  CSS font shorthand
 * @returns {ImageData}
 */
export function renderTextImage(lines, width, height, font) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#ffffff';
  context.font = font;
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  const lineHeight = height / lines.length;
  lines.forEach((line, index) => {
    context.fillText(line, width / 2, lineHeight * (index + 0.5), width * 0.98);
  });
  return context.getImageData(0, 0, width, height);
}
