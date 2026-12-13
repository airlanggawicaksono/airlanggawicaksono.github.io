import { CanvasTexture, Vector2 } from 'three';

/** Characters a point can show. 32 glyphs fill an 8 x 4 atlas. */
const GLYPHS = '@#%&$*+=-:.!?/013457ABEFJKPRTX<>';
const ATLAS_COLUMNS = 8;
const CELL_SIZE = 64;
const FONT = '700 50px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/**
 * @typedef {object} GlyphUniforms  uniforms read by src/webgl/shared/glyph.glsl
 * @property {{ value: import('three').Texture }} uGlyphs
 * @property {{ value: Vector2 }} uGlyphGrid
 * @property {{ value: number }} uGlyphCount
 */

/**
 * Draw every glyph in white on a transparent canvas and return the shader uniforms.
 * The uniform objects can be shared by several materials.
 * @returns {GlyphUniforms}
 */
export function createGlyphUniforms() {
  const rows = Math.ceil(GLYPHS.length / ATLAS_COLUMNS);
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLUMNS * CELL_SIZE;
  canvas.height = rows * CELL_SIZE;
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.font = FONT;
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  [...GLYPHS].forEach((glyph, index) => {
    const column = index % ATLAS_COLUMNS;
    const row = Math.floor(index / ATLAS_COLUMNS);
    context.fillText(glyph, (column + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE + 2);
  });

  return {
    uGlyphs: { value: new CanvasTexture(canvas) },
    uGlyphGrid: { value: new Vector2(ATLAS_COLUMNS, rows) },
    uGlyphCount: { value: GLYPHS.length },
  };
}
