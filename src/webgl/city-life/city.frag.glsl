uniform sampler2D uCells;  // per cell: r = city kind, g = life (with fading trail), b = random seed
uniform vec2 uGrid;        // columns, rows
uniform vec2 uViewport;    // CSS pixels
uniform float uCellSize;   // CSS pixels
uniform float uTime;

varying vec2 vUv;

// Black and white only: every color is a gray between pitch black and bright white.
const vec3 GRID_COLOR = vec3(0.07);
const vec3 ROAD_COLOR = vec3(0.18);
const vec3 BUILDING_COLOR = vec3(0.11);
const vec3 WINDOW_OFF_COLOR = vec3(0.14);
const vec3 WINDOW_ON_COLOR = vec3(0.85);
const vec3 LIFE_COLOR = vec3(1.0);
const float WINDOW_ON_SHARE = 0.25;
const float LIFE_GLYPH_RATE = 14.0;

float insideBox(vec2 local, float inset) {
  vec2 inside = step(vec2(inset), local) * step(local, vec2(1.0 - inset));
  return inside.x * inside.y;
}

void main() {
  vec2 pixel = vec2(vUv.x, 1.0 - vUv.y) * uViewport;  // y down, like the cell data
  vec2 cell = floor(pixel / uCellSize);
  vec2 local = fract(pixel / uCellSize);
  vec4 data = texture2D(uCells, (cell + 0.5) / uGrid);
  float kind = floor(data.r * 255.0 + 0.5);
  float life = data.g;
  float seed = data.b;

  // 1px grid line on the top and left edge of every cell.
  vec3 color = GRID_COLOR;
  float alpha = max(step(local.x, 1.0 / uCellSize), step(local.y, 1.0 / uCellSize));

  if (kind == 1.0) {
    float roadMark = step(length(local - 0.5), 0.12);
    color = mix(color, ROAD_COLOR, roadMark);
    alpha = max(alpha, roadMark);
  } else if (kind == 2.0) {
    float box = insideBox(local, 0.18);
    color = mix(color, BUILDING_COLOR, box);
    alpha = max(alpha, box);
  } else if (kind == 3.0) {
    float box = insideBox(local, 0.25);
    float isOn = step(1.0 - WINDOW_ON_SHARE, glyphHash(seed * 31.0 + floor(uTime * 0.2 + seed * 7.0)));
    color = mix(color, mix(WINDOW_OFF_COLOR, WINDOW_ON_COLOR, isOn), box);
    alpha = max(alpha, box);
  }

  // Live Game of Life cells are fast-changing white ASCII glyphs.
  if (life > 0.01) {
    float mask = glyphMask(glyphIndex(seed, uTime, LIFE_GLYPH_RATE), local);
    color = mix(color, LIFE_COLOR, mask);
    alpha = max(alpha, mask * life);
  }

  gl_FragColor = vec4(color, alpha);
}
