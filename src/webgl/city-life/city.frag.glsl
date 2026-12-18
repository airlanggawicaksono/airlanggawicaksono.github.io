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
uniform sampler2D uButterflyMask; // butterfly coverage in alpha (smooth edges), rows from the top
uniform vec4 uButterflyRect;  // butterfly element: left, top, width, height in viewport CSS pixels
uniform sampler2D uAboutMask; // about text coverage in alpha (smooth edges), rows from the top
uniform vec4 uAboutRect;      // about element: left, top, width, height in viewport CSS pixels
uniform sampler2D uEvolutionMask; // evolution animation frame, coverage in alpha, rows from the top
uniform vec4 uEvolutionRect;  // evolution element: left, top, width, height in viewport CSS pixels
uniform float uIntro;         // 0..1, hero cells appear when their seed is below this value
uniform float uTime;
uniform float uLeave;         // 0..1 page leave progress; a box goes out when its seed is below this value

varying vec2 vUv;

// Every box has the same background. Only the glyph color changes.
const vec3 BOX_COLOR = vec3(0.075);
const float LIFE_GLYPH_RATE = 4.0;     // slow changes, so the background does not flicker
const float HERO_CALM_RATE = 6.0;
const float HERO_SCRAMBLE_RATE = 40.0;
const float TONE_RATE = 2.0;           // glyph brightness changes per second
const vec2 HERO_TONE = vec2(0.85, 1.0);  // hero glyphs: bright white
const vec2 LIFE_TONE = vec2(0.28, 0.45); // Game of Life glyphs: dim gray, so the texts and the butterfly stand out
// Brush stroke under the pointer: glyphs move away from the wet paint and push their neighbors. No box is cleared.
const int BRUSH_REACH = 4;             // boxes on each side used to measure the wetness slope
const float BRUSH_PUSH = 2.2;          // boxes a glyph moves per unit of wetness slope
const float BRUSH_MAX_PUSH = 4.0;      // largest move in boxes
// About text: normal text where the paint is dry, scattered glyphs where the pointer passed.
const float ABOUT_DISSOLVE_START = 0.02; // wetness where the text starts to break into glyphs
const float ABOUT_DISSOLVE_FULL = 0.2;   // wetness where the text is only glyphs
const float ABOUT_SCATTER = 3.0;         // largest random move of a glyph, in boxes
const float ABOUT_TEXT_TONE = 1.0;       // brightness of the normal text
// Page leave: boxes whose seed is just above uLeave scramble fast before they go out.
const float LEAVE_SCRAMBLE_BAND = 0.15;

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

// Evolution animation coverage 0..1 at a viewport point.
float evolutionCoverage(vec2 viewportPoint) {
  vec2 evolutionUv = (viewportPoint - uEvolutionRect.xy) / uEvolutionRect.zw;
  vec2 inEvolution = step(vec2(0.0), evolutionUv) * step(evolutionUv, vec2(1.0));
  return inEvolution.x * inEvolution.y * texture2D(uEvolutionMask, evolutionUv).a;
}

// Butterfly coverage 0..1 at a viewport point.
float butterflyCoverage(vec2 viewportPoint) {
  vec2 butterflyUv = (viewportPoint - uButterflyRect.xy) / uButterflyRect.zw;
  vec2 inButterfly = step(vec2(0.0), butterflyUv) * step(butterflyUv, vec2(1.0));
  return inButterfly.x * inButterfly.y * texture2D(uButterflyMask, butterflyUv).a;
}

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
  // The butterfly uses the same changing glyphs as the hero text, so both are drawn by the same branch.
  float isButterfly = step(0.15, butterflyInBox(center));
  // The evolution figure also uses the hero glyphs, so it walks as changing ASCII characters.
  float isEvolution = step(0.4, evolutionCoverage(center));
  float isText = max(max(heroAt(center), isButterfly), isEvolution) * step(seed, uIntro);

  // About text breaks into glyphs where the paint is wet or the push is strong; each glyph jumps a random distance.
  float dissolve = smoothstep(ABOUT_DISSOLVE_START, ABOUT_DISSOLVE_FULL, max(wetAt(cell), stir));
  float seedHere = cellData(cell).b;
  vec2 scatter = vec2(glyphHash(seedHere * 7.3 + 0.1), glyphHash(seedHere * 11.7 + 0.3)) - 0.5;
  vec2 scatterCell = sourceCell + floor(scatter * ABOUT_SCATTER * dissolve + 0.5);
  vec2 scatterCenter = (scatterCell + 0.5) * uCellSize - vec2(0.0, uScroll);
  float isAboutGlyph = step(0.5, aboutCoverage(scatterCenter)) * step(0.01, dissolve);

  // Page leave: every box goes out in random order (its own seed); boxes about to go out scramble first.
  float leaveOn = step(0.001, uLeave);
  float gone = step(seedHere, uLeave) * leaveOn;
  float leaving = (1.0 - smoothstep(0.0, LEAVE_SCRAMBLE_BAND, seedHere - uLeave)) * leaveOn;

  vec3 color = background;
  if (isText > 0.5) {
    // Hero text: a bright changing glyph; at the stroke edge it changes faster.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, max(stir, leaving));
    float mask = glyphMask(glyphIndex(seed, uTime, rate), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, HERO_TONE)), mask);
  } else if (isAboutGlyph > 0.5) {
    // Broken about text: bright glyphs that change fast while the paint is wet.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, max(dissolve, leaving));
    float mask = glyphMask(glyphIndex(seed, uTime, rate), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, HERO_TONE)), mask);
  } else if (life > 0.01) {
    // Live Game of Life cells: a gray changing glyph with a short fading trail.
    float lifeRate = mix(LIFE_GLYPH_RATE, HERO_SCRAMBLE_RATE, leaving);
    float mask = glyphMask(glyphIndex(seed, uTime, lifeRate), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, LIFE_TONE)), mask * life);
  }

  // Dry parts of the about text are normal smooth text, drawn over the boxes and the gaps.
  vec2 viewportPoint = (device + 0.5) / uPixelRatio;
  // When a font pixel is smaller than a grid cell, sampling just the cell center drops strokes.
  // Read the hero mask per pixel at that size and retain the same per-cell reveal.
  if (uHeroRect.w < 16.0 * uCellSize) {
    color = mix(color, vec3(1.0), heroAt(viewportPoint) * step(seed, uIntro));
  }
  float aboutInk = aboutCoverage(viewportPoint) * (1.0 - dissolve);
  color = mix(color, vec3(ABOUT_TEXT_TONE), aboutInk);
  // A box that has gone out shows only the empty box.
  color = mix(color, background, gone);

  gl_FragColor = vec4(color, 1.0);
}
