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
uniform sampler2D uAboutMask; // about text coverage in alpha (smooth edges), rows from the top
uniform vec4 uAboutRect;      // about element: left, top, width, height in viewport CSS pixels
uniform sampler2D uButterflyMask; // butterfly coverage in alpha (smooth edges), rows from the top
uniform vec4 uButterflyRect;  // butterfly element: left, top, width, height in viewport CSS pixels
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
// About text: normal text where the paint is dry, scattered glyphs where it is wet.
const float ABOUT_DISSOLVE_START = 0.02; // wetness where the text starts to break into glyphs
const float ABOUT_DISSOLVE_FULL = 0.2;   // wetness where the text is only glyphs
const float ABOUT_SCATTER = 3.0;         // largest random move of a glyph, in boxes
const float ABOUT_TEXT_TONE = 1.0;       // brightness of the normal text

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

// About text coverage 0..1 at a viewport point, with smooth edges.
float aboutCoverage(vec2 viewportPoint) {
  vec2 aboutUv = (viewportPoint - uAboutRect.xy) / uAboutRect.zw;
  vec2 inAbout = step(vec2(0.0), aboutUv) * step(aboutUv, vec2(1.0));
  return inAbout.x * inAbout.y * texture2D(uAboutMask, aboutUv).a;
}

// Butterfly coverage 0..1 at a viewport point.
float butterflyCoverage(vec2 viewportPoint) {
  vec2 butterflyUv = (viewportPoint - uButterflyRect.xy) / uButterflyRect.zw;
  vec2 inButterfly = step(vec2(0.0), butterflyUv) * step(butterflyUv, vec2(1.0));
  return inButterfly.x * inButterfly.y * texture2D(uButterflyMask, butterflyUv).a;
}

// Atlas indices of the line characters (src/webgl/shared/glyphAtlas.js).
const float BUTTERFLY_GLYPH_CROSS = 6.0;      // +
const float BUTTERFLY_GLYPH_FLAT = 8.0;       // -
const float BUTTERFLY_GLYPH_TIP = 10.0;       // .
const float BUTTERFLY_GLYPH_RISE = 13.0;      // /
const float BUTTERFLY_GLYPH_UPRIGHT = 32.0;   // |
const float BUTTERFLY_GLYPH_FALL = 33.0;      // \

// Highest butterfly coverage of five points in a box, so thin lines still light up the box.
float butterflyInBox(vec2 boxCenter) {
  float spread = uCellSize * 0.3;
  float coverage = butterflyCoverage(boxCenter);
  coverage = max(coverage, butterflyCoverage(boxCenter + vec2(spread, spread)));
  coverage = max(coverage, butterflyCoverage(boxCenter + vec2(-spread, spread)));
  coverage = max(coverage, butterflyCoverage(boxCenter + vec2(spread, -spread)));
  coverage = max(coverage, butterflyCoverage(boxCenter + vec2(-spread, -spread)));
  return coverage;
}

// How much the butterfly continues on both sides of a box along one direction (in boxes, y down).
float butterflyLineScore(vec2 boxCenter, vec2 direction) {
  vec2 near = direction * uCellSize;
  return butterflyInBox(boxCenter + near) + butterflyInBox(boxCenter - near)
    + 0.5 * (butterflyInBox(boxCenter + near * 2.0) + butterflyInBox(boxCenter - near * 2.0));
}

// Line character that follows the butterfly line through this box: - | / \, '.' at a tip, '+' where lines cross.
float butterflyGlyph(vec2 boxCenter) {
  // "flat" is a reserved word in GLSL ES 3.0 (WebGL2), so the score is called horizontal.
  float horizontal = butterflyLineScore(boxCenter, vec2(1.0, 0.0));
  float upright = butterflyLineScore(boxCenter, vec2(0.0, 1.0));
  float fall = butterflyLineScore(boxCenter, vec2(1.0, 1.0));   // down to the right
  float rise = butterflyLineScore(boxCenter, vec2(1.0, -1.0));  // up to the right
  float best = max(max(horizontal, upright), max(fall, rise));
  float weakest = min(min(horizontal, upright), min(fall, rise));
  if (best < 0.6) return BUTTERFLY_GLYPH_TIP;
  if (weakest > 1.6) return BUTTERFLY_GLYPH_CROSS;
  if (best == horizontal) return BUTTERFLY_GLYPH_FLAT;
  if (best == upright) return BUTTERFLY_GLYPH_UPRIGHT;
  if (best == fall) return BUTTERFLY_GLYPH_FALL;
  return BUTTERFLY_GLYPH_RISE;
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
  float isText = heroAt(center) * step(seed, uIntro);

  // About text breaks into glyphs where the paint is wet or the push is strong; each glyph jumps a random distance.
  float dissolve = smoothstep(ABOUT_DISSOLVE_START, ABOUT_DISSOLVE_FULL, max(wetAt(cell), stir));
  float seedHere = cellData(cell).b;
  vec2 scatter = vec2(glyphHash(seedHere * 7.3 + 0.1), glyphHash(seedHere * 11.7 + 0.3)) - 0.5;
  vec2 scatterCell = sourceCell + floor(scatter * ABOUT_SCATTER * dissolve + 0.5);
  vec2 scatterCenter = (scatterCell + 0.5) * uCellSize - vec2(0.0, uScroll);
  float isAboutGlyph = step(0.5, aboutCoverage(scatterCenter)) * step(0.01, dissolve);

  // Butterfly: one ASCII line character per box. The brush pushes them like glyphs.
  float butterfly = butterflyInBox(center);
  float isButterflyDot = step(0.15, butterfly) * step(seed, uIntro);

  vec3 color = background;
  if (isText > 0.5) {
    // Hero text: a bright changing glyph; at the stroke edge it changes faster.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, stir);
    float mask = glyphMask(glyphIndex(seed, uTime, rate), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, HERO_TONE)), mask);
  } else if (isAboutGlyph > 0.5) {
    // Broken about text: bright glyphs that change fast while the paint is wet.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, dissolve);
    float mask = glyphMask(glyphIndex(seed, uTime, rate), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, HERO_TONE)), mask);
  } else if (isButterflyDot > 0.5) {
    // Calm: the line character. Under the brush: random changing glyphs, like the hero text.
    float lineGlyph = butterflyGlyph(center);
    float glyph = stir > 0.15 ? glyphIndex(seed, uTime, HERO_SCRAMBLE_RATE) : lineGlyph;
    float mask = glyphMask(glyph, glyphLocal) * box;
    // Thin parts of the line are dimmer, so the drawing keeps a fine line look.
    float tone = glyphTone(seed, HERO_TONE) * mix(0.55, 1.0, butterfly);
    color = mix(background, vec3(tone), mask);
  } else if (life > 0.01) {
    // Live Game of Life cells: a gray changing glyph with a short fading trail.
    float mask = glyphMask(glyphIndex(seed, uTime, LIFE_GLYPH_RATE), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, LIFE_TONE)), mask * life);
  }

  // Dry parts of the about text are normal smooth text, drawn over the boxes and the gaps.
  vec2 viewportPoint = (device + 0.5) / uPixelRatio;
  float aboutInk = aboutCoverage(viewportPoint) * (1.0 - dissolve);
  color = mix(color, vec3(ABOUT_TEXT_TONE), aboutInk);

  gl_FragColor = vec4(color, 1.0);
}
