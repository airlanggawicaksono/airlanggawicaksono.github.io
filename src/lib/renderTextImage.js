/** Empty pixels kept around the text so the edge glyphs are not cut. */
const PADDING = 8;

/**
 * Draw lines of white text on a transparent canvas that is as wide as the widest line.
 * The width comes from the glyph ink box, so there is no empty space at the sides.
 * @param {string[]} lines
 * @param {number} lineHeight  canvas pixels per line
 * @param {string} font  CSS font shorthand
 * @param {string} letterSpacing  CSS length, for example "-16px"
 * @param {'left' | 'right'} [align]  which edge the lines line up on
 * @returns {ImageData}
 */
export function renderTextImage(lines, lineHeight, font, letterSpacing, align = 'left') {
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
    // Every line ink starts at the same left edge, or ends at the same right edge; the text element places the whole block on the page.
    const x =
      align === 'right'
        ? canvas.width - PADDING - metrics[index].actualBoundingBoxRight
        : PADDING + metrics[index].actualBoundingBoxLeft;
    context.fillText(line, x, lineHeight * (index + 0.5));
  });
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
