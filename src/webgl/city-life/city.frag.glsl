uniform sampler2D uCells;     // per cell: r = brush wetness, g = life (with fading trail), b = random seed
uniform sampler2D uHeroMask;  // hero text coverage in alpha, rows from the top
uniform vec2 uGrid;           // columns, rows of the cell data
uniform vec2 uViewport;       // CSS pixels
uniform float uCellSize;      // CSS pixels (uCellDevice / uPixelRatio)
uniform float uCellDevice;    // device pixels, a whole number, so every gap is exactly 1 device pixel
uniform float uPixelRatio;    // device pixels per CSS pixel of the canvas
uniform float uBufferHeight;  // canvas height in device pixels
uniform float uScroll;        // page scroll in CSS pixels; the grid moves with the page
uniform vec4 uHeroRect;       // hero element: left, top, width, height in viewport CSS pixels
uniform sampler2D uAboutMask; // about text coverage in alpha, one mask pixel per box, rows from the top
uniform vec2 uAboutSize;      // about mask size in pixels, which is also its size in boxes
uniform vec2 uAboutOrigin;    // page column and row of the top left about mask pixel
uniform float uIntro;         // 0..1, hero cells appear when their seed is below this value
uniform float uTime;

varying vec2 vUv;

// Every box has the same background. Only the glyph color changes.
const vec3 BOX_COLOR = vec3(0.075);
const float LIFE_GLYPH_RATE = 14.0;
const float HERO_CALM_RATE = 6.0;
const float HERO_SCRAMBLE_RATE = 40.0;
const float TONE_RATE = 2.0;           // glyph brightness changes per second
const vec2 HERO_TONE = vec2(0.85, 1.0);  // hero glyphs: bright white
const vec2 LIFE_TONE = vec2(0.6, 0.95);  // Game of Life glyphs: light gray to white
// Brush stroke under the pointer: glyphs move away from the wet paint and push their neighbors. No box is cleared.
const int BRUSH_REACH = 4;             // boxes on each side used to measure the wetness slope
const float BRUSH_PUSH = 2.2;          // boxes a glyph moves per unit of wetness slope
const float BRUSH_MAX_PUSH = 4.0;      // largest move in boxes

vec4 cellData(vec2 cell) {
  vec2 dataCell = vec2(mod(cell.x, uGrid.x), mod(cell.y, uGrid.y));
  return texture2D(uCells, (dataCell + 0.5) / uGrid);
}

float wetAt(vec2 cell) {
  return cellData(cell).r;
}

// Glyph brightness between tone.x and tone.y, changing over time per cell.
float glyphTone(float seed, vec2 tone) {
  return mix(tone.x, tone.y, glyphHash(seed * 3.1 + floor(uTime * TONE_RATE + seed * 5.0)));
}

// 1 when a viewport point is inside a hero letter.
float heroAt(vec2 viewportPoint) {
  vec2 heroUv = (viewportPoint - uHeroRect.xy) / uHeroRect.zw;
  vec2 inHero = step(vec2(0.0), heroUv) * step(heroUv, vec2(1.0));
  return inHero.x * inHero.y * step(0.5, texture2D(uHeroMask, heroUv).a);
}

// 1 when a box (page column and row) is a pixel of the about text.
float aboutAt(vec2 pageCell) {
  vec2 pixel = pageCell - uAboutOrigin;
  vec2 inAbout = step(vec2(0.0), pixel) * step(pixel, uAboutSize - 1.0);
  return inAbout.x * inAbout.y * step(0.5, texture2D(uAboutMask, (pixel + 0.5) / uAboutSize).a);
}

void main() {
  // The grid is counted in whole device pixels (y down), so every box and every gap has the same size on screen.
  vec2 device = floor(vec2(gl_FragCoord.x, uBufferHeight - gl_FragCoord.y));
  vec2 pageDevice = device + vec2(0.0, floor(uScroll * uPixelRatio + 0.5));
  vec2 cell = floor(pageDevice / uCellDevice);
  vec2 pixelInCell = pageDevice - cell * uCellDevice;  // 0 .. uCellDevice - 1
  vec2 glyphLocal = (pixelInCell + 0.5) / uCellDevice;

  // Every cell is one box with a 1 device pixel black gap on the right and bottom. Boxes never move.
  vec2 inside = step(pixelInCell + 0.5, vec2(uCellDevice - 1.0));
  float box = inside.x * inside.y;
  vec3 background = BOX_COLOR * box;

  // Brush stroke: glyphs move away from the wet side. A box shows the glyph that came from closer to the stroke,
  // so glyphs near the stroke push the glyphs behind them. The slope is measured over several boxes,
  // so the push fades smoothly into the surroundings.
  vec2 gradient = vec2(0.0);
  for (int offset = 1; offset <= BRUSH_REACH; offset++) {
    float distanceInCells = float(offset);
    float weight = 1.0 / distanceInCells;
    gradient.x += weight * (wetAt(cell + vec2(distanceInCells, 0.0)) - wetAt(cell - vec2(distanceInCells, 0.0)));
    gradient.y += weight * (wetAt(cell + vec2(0.0, distanceInCells)) - wetAt(cell - vec2(0.0, distanceInCells)));
  }
  vec2 move = gradient * BRUSH_PUSH;
  float moveLength = length(move);
  if (moveLength > BRUSH_MAX_PUSH) move *= BRUSH_MAX_PUSH / moveLength;
  vec2 sourceCell = floor(cell + 0.5 + move);
  float stir = clamp(length(gradient), 0.0, 1.0);

  vec4 data = cellData(sourceCell);
  float life = data.g;
  float seed = data.b;

  vec2 center = (sourceCell + 0.5) * uCellSize - vec2(0.0, uScroll);
  float isText = max(heroAt(center), aboutAt(sourceCell)) * step(seed, uIntro);

  vec3 color = background;
  if (isText > 0.5) {
    // Hero text: a bright changing glyph; at the stroke edge it changes faster.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, stir);
    float mask = glyphMask(glyphIndex(seed, uTime, rate), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, HERO_TONE)), mask);
  } else if (life > 0.01) {
    // Live Game of Life cells: a gray changing glyph with a short fading trail.
    float mask = glyphMask(glyphIndex(seed, uTime, LIFE_GLYPH_RATE), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, LIFE_TONE)), mask * life);
  }

  gl_FragColor = vec4(color, 1.0);
}
