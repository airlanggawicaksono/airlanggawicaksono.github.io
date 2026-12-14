import { CanvasTexture, NearestFilter, Vector2 } from 'three';

/** Characters a box can show. 32 glyphs fill an 8 x 4 atlas. */
const GLYPHS = '@#%&$*+=-:.!?/013457ABEFJKPRTX<>';
const ATLAS_COLUMNS = 8;
/** Press Start 2P is designed on an 8 px grid; a whole multiple of 8 px puts every stroke on a device pixel. */
const FONT_FAMILY = '"Press Start 2P", ui-monospace, monospace';
const FONT_GRID = 8;

/**
 * @typedef {object} GlyphUniforms  uniforms read by src/webgl/shared/glyph.glsl
 * @property {{ value: import('three').Texture }} uGlyphs
 * @property {{ value: Vector2 }} uGlyphGrid
 * @property {{ value: number }} uGlyphCount
 */

/** @param {number} cellDevice box size in device pixels, gap included */
function fontSizeFor(cellDevice) {
  return cellDevice >= FONT_GRID ? Math.floor(cellDevice / FONT_GRID) * FONT_GRID : cellDevice;
}

/**
 * Draw every glyph in white, one atlas cell per box, at the exact device pixel size of a box.
 * The shader then reads one texel per screen pixel, so no glyph is scaled or blurred.
 * @param {number} cellDevice box size in device pixels, gap included
 */
function drawAtlas(cellDevice) {
  const rows = Math.ceil(GLYPHS.length / ATLAS_COLUMNS);
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLUMNS * cellDevice;
  canvas.height = rows * cellDevice;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#ffffff';
  context.font = `400 ${fontSizeFor(cellDevice)}px ${FONT_FAMILY}`;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';

  // The last row and column of a box are the black gap, so glyphs are centered in the rest.
  const inner = cellDevice - 1;
  // Every glyph uses the cap height for its vertical place, so "-" and "." sit where a terminal puts them.
  const capMetrics = context.measureText('X');
  const capHeight = capMetrics.actualBoundingBoxAscent + capMetrics.actualBoundingBoxDescent;
  const capTop = Math.round((inner - capHeight) / 2);

  [...GLYPHS].forEach((glyph, index) => {
    const metrics = context.measureText(glyph);
    const inkWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
    const left = (index % ATLAS_COLUMNS) * cellDevice + Math.round((inner - inkWidth) / 2);
    const top = Math.floor(index / ATLAS_COLUMNS) * cellDevice + capTop;
    context.fillText(
      glyph,
      left + Math.round(metrics.actualBoundingBoxLeft),
      top + Math.round(capMetrics.actualBoundingBoxAscent),
    );
  });

  // Full or empty pixels only: every glyph pixel is pure white, with no gray antialiased edge.
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 3; index < image.data.length; index += 4) {
    image.data[index] = image.data[index] >= 128 ? 255 : 0;
  }
  context.putImageData(image, 0, 0);

  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  return { texture, rows };
}

/**
 * Create the glyph uniforms. The uniform objects can be shared by several materials.
 * @param {number} [cellDevice] box size in device pixels, gap included
 * @returns {GlyphUniforms}
 */
export function createGlyphUniforms(cellDevice = 16) {
  const { texture, rows } = drawAtlas(cellDevice);
  return {
    uGlyphs: { value: texture },
    uGlyphGrid: { value: new Vector2(ATLAS_COLUMNS, rows) },
    uGlyphCount: { value: GLYPHS.length },
  };
}

/**
 * Redraw the atlas for a new box size. Every material that shares the uniforms gets the new texture.
 * @param {GlyphUniforms} glyphs
 * @param {number} cellDevice box size in device pixels, gap included
 */
export function resizeGlyphAtlas(glyphs, cellDevice) {
  const { texture } = drawAtlas(cellDevice);
  glyphs.uGlyphs.value.dispose();
  glyphs.uGlyphs.value = texture;
}
