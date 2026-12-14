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
// Brush stroke under the pointer: no glyph where the stroke is wet, glyphs at its edge move away.
const float BRUSH_HIDE = 0.45;         // wetness above this hides the glyph
const float BRUSH_EDGE_NOISE = 0.35;   // random change of that limit per box, so the edge is rough
const float BRUSH_SHIMMER = 0.08;      // the edge moves a little over time, like water
const float BRUSH_PUSH = 1.6;          // boxes a glyph moves per unit of wetness change
const float BRUSH_MAX_PUSH = 3.0;      // largest move in boxes
// Leak: in some columns, glyphs drip down from the bottom of the hero letters.
const int DRIP_MAX_CELLS = 20;
const float DRIP_COLUMN_SHARE = 0.35;  // share of columns that drip
const float DRIP_CYCLE = 4.0;          // seconds for one drip to grow, before the speed factor per column
const vec2 DRIP_TONE = vec2(0.75, 1.0);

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

// Drip strength 0..1: a letter above this cell leaks down; the drip grows, then starts again.
float dripAt(vec2 cell, vec2 center) {
  float columnSeed = glyphHash(cell.x * 12.9898 + 4.1);
  if (columnSeed > DRIP_COLUMN_SHARE) return 0.0;
  float phase = fract(uTime / (DRIP_CYCLE * (0.7 + columnSeed * 3.0)) + columnSeed * 7.0);
  float dripLength = floor(phase * phase * float(DRIP_MAX_CELLS) * (0.4 + 0.6 * glyphHash(cell.x * 3.7)));
  for (int offset = 1; offset <= DRIP_MAX_CELLS; offset++) {
    float cellsUp = float(offset);
    if (cellsUp > dripLength) break;
    if (heroAt(center - vec2(0.0, cellsUp * uCellSize)) > 0.5) {
      return 1.0 - cellsUp / (dripLength + 1.0);
    }
  }
  return 0.0;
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

  // Brush stroke: a wet box shows no glyph. The limit changes per box and over time, so the edge is rough and moves.
  float wet = wetAt(cell);
  float edgeNoise = glyphHash(cell.x * 7.13 + cell.y * 3.71) - 0.5;
  float shimmer = BRUSH_SHIMMER * sin(uTime * 6.0 + cell.x * 0.7 + cell.y * 0.5);
  if (wet > BRUSH_HIDE + edgeNoise * BRUSH_EDGE_NOISE + shimmer) {
    gl_FragColor = vec4(background, 1.0);
    return;
  }

  // Glyphs move away from the wet side. A box shows the glyph that came from closer to the stroke.
  vec2 gradient = vec2(
    wetAt(cell + vec2(1.0, 0.0)) - wetAt(cell - vec2(1.0, 0.0)) + 0.5 * (wetAt(cell + vec2(2.0, 0.0)) - wetAt(cell - vec2(2.0, 0.0))),
    wetAt(cell + vec2(0.0, 1.0)) - wetAt(cell - vec2(0.0, 1.0)) + 0.5 * (wetAt(cell + vec2(0.0, 2.0)) - wetAt(cell - vec2(0.0, 2.0)))
  );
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
  float drip = isText > 0.5 ? 0.0 : dripAt(sourceCell, center) * step(1.0, uIntro);

  vec3 color = background;
  if (isText > 0.5) {
    // Hero text: a bright changing glyph; at the stroke edge it changes faster.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, stir);
    float mask = glyphMask(glyphIndex(seed, uTime, rate), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, HERO_TONE)), mask);
  } else if (drip > 0.01) {
    // Leak below the letters: a changing glyph that gets dimmer toward the tip of the drip.
    float mask = glyphMask(glyphIndex(seed, uTime, HERO_CALM_RATE), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, DRIP_TONE)), mask * drip);
  } else if (life > 0.01) {
    // Live Game of Life cells: a gray changing glyph with a short fading trail.
    float mask = glyphMask(glyphIndex(seed, uTime, LIFE_GLYPH_RATE), glyphLocal) * box;
    color = mix(background, vec3(glyphTone(seed, LIFE_TONE)), mask * life);
  }

  gl_FragColor = vec4(color, 1.0);
}
