// ASCII glyph atlas, shared by every shader that draws characters.
uniform sampler2D uGlyphs;
uniform vec2 uGlyphGrid;    // atlas columns and rows
uniform float uGlyphCount;  // number of glyphs in the atlas

float glyphHash(float value) {
  return fract(sin(value) * 43758.5453);
}

// Glyph index that changes `rate` times per second; the seed gives each cell its own sequence.
float glyphIndex(float seed, float time, float rate) {
  float tick = mod(floor(time * rate + seed * 17.0), 997.0);
  return floor(glyphHash(seed * 91.7 + tick * 13.1) * uGlyphCount);
}

// Coverage of one glyph at `local` (0..1 inside the cell, y down like the canvas).
float glyphMask(float index, vec2 local) {
  float column = mod(index, uGlyphGrid.x);
  float row = floor(index / uGlyphGrid.x);
  vec2 canvasUv = (vec2(column, row) + local) / uGlyphGrid;
  return texture2D(uGlyphs, vec2(canvasUv.x, 1.0 - canvasUv.y)).a;
}
