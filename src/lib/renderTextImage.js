/** Empty pixels kept around the text so the edge glyphs are not cut. */
const PADDING = 8;

/**
 * Draw lines of white text, left aligned, on a transparent canvas that is as wide as the widest line.
 * The width comes from the glyph ink box, so there is no empty space at the sides.
 * @param {string[]} lines
 * @param {number} lineHeight  canvas pixels per line
 * @param {string} font  CSS font shorthand
 * @param {string} letterSpacing  CSS length, for example "-16px"
 * @returns {ImageData}
 */
export function renderTextImage(lines, lineHeight, font, letterSpacing) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });

  /** @param {CanvasRenderingContext2D} target */
  function applyTextStyle(target) {
    target.font = font;
    target.letterSpacing = letterSpacing;
    target.textAlign = 'left';
    target.textBaseline = 'middle';
    target.fillStyle = '#ffffff';
  }

  applyTextStyle(context);
  const metrics = lines.map((line) => context.measureText(line));
  const inkWidths = metrics.map((metric) => metric.actualBoundingBoxLeft + metric.actualBoundingBoxRight);

  // Changing the canvas size resets the context, so the style is applied again.
  canvas.width = Math.ceil(Math.max(...inkWidths)) + PADDING * 2;
  canvas.height = Math.ceil(lineHeight * lines.length);
  applyTextStyle(context);

  lines.forEach((line, index) => {
    // Every line starts at the same left edge; the hero element centers the whole block on the page.
    const x = PADDING + metrics[index].actualBoundingBoxLeft;
    context.fillText(line, x, lineHeight * (index + 0.5));
  });
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Press Start 2P is drawn on an 8 by 8 pixel grid, so at 8px one font pixel is one canvas pixel. */
export const PIXEL_FONT = '400 8px "Press Start 2P"';
/** Canvas pixels per character; Press Start 2P is monospaced. */
export const PIXEL_ADVANCE = 8;
/** Canvas pixels per line: 8 for the glyph and 3 for the gap. */
const PIXEL_LINE_HEIGHT = 11;

/**
 * Break lines at spaces so no line is longer than maxCharacters. A word longer than the limit keeps its own line.
 * @param {string[]} lines
 * @param {number} maxCharacters
 * @returns {string[]}
 */
export function wrapLines(lines, maxCharacters) {
  const wrapped = [];
  lines.forEach((line) => {
    let current = '';
    line.trim().split(/\s+/).forEach((word) => {
      const candidate = current ? `${current} ${word}` : word;
      if (current && candidate.length > maxCharacters) {
        wrapped.push(current);
        current = word;
      } else {
        current = candidate;
      }
    });
    wrapped.push(current);
  });
  return wrapped;
}

/**
 * Draw text where one font pixel is one canvas pixel, so the shader can show one font pixel per box.
 * @param {string[]} lines
 * @param {number} maxCharacters  longest line allowed; longer lines wrap at spaces
 * @returns {ImageData}
 */
export function renderPixelText(lines, maxCharacters) {
  const wrapped = wrapLines(lines, Math.max(1, maxCharacters));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.max(...wrapped.map((line) => line.length)) * PIXEL_ADVANCE);
  canvas.height = wrapped.length * PIXEL_LINE_HEIGHT;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.font = PIXEL_FONT;
  context.textAlign = 'left';
  context.textBaseline = 'top';
  context.fillStyle = '#ffffff';
  // Whole pixel positions keep the font grid on the canvas grid, so every pixel is fully on or off.
  wrapped.forEach((line, index) => context.fillText(line, 0, index * PIXEL_LINE_HEIGHT));
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
