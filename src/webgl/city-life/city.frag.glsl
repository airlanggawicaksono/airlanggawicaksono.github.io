uniform sampler2D uCells;     // per cell: g = life (with fading trail), b = random seed
uniform sampler2D uHeroMask;  // hero text coverage in alpha, rows from the top
uniform vec2 uGrid;           // columns, rows of the cell data
uniform vec2 uViewport;       // CSS pixels
uniform float uCellSize;      // CSS pixels
uniform float uScroll;        // page scroll in CSS pixels; the grid moves with the page
uniform vec4 uHeroRect;       // hero element: left, top, width, height in viewport CSS pixels
uniform float uIntro;         // 0..1, hero cells appear when their seed is below this value
uniform vec3 uRipples[RIPPLE_COUNT];  // x, y in page CSS pixels (y down), start time in seconds
uniform float uTime;

varying vec2 vUv;

// Every box has the same background. Only the glyph color changes.
const vec3 BOX_COLOR = vec3(0.075);
const float LIFE_GLYPH_RATE = 14.0;
const float HERO_CALM_RATE = 6.0;
const float HERO_SCRAMBLE_RATE = 40.0;
const float TONE_RATE = 2.0;           // glyph brightness changes per second
const vec2 HERO_TONE = vec2(0.85, 1.0);  // hero glyphs: bright white
const vec2 LIFE_TONE = vec2(0.25, 0.55); // Game of Life glyphs: gray
const float RIPPLE_SPEED = 160.0;      // CSS px per second
const float RIPPLE_LIFETIME = 0.9;     // seconds
const float RIPPLE_WIDTH = 14.0;       // CSS px, ring thickness
const float RIPPLE_SHIFT = 0.25;       // share of a box a glyph moves on the ring
const float RIPPLE_GLYPH_TONE = 0.5;   // glyph shown in empty boxes on the ring
// Leak: in some columns, glyphs drip down from the bottom of the hero letters.
const int DRIP_MAX_CELLS = 14;
const float DRIP_COLUMN_SHARE = 0.35;  // share of columns that drip
const float DRIP_CYCLE = 4.0;          // seconds for one drip to grow, before the speed factor per column
const vec2 DRIP_TONE = vec2(0.55, 0.95);

// Sum of all rings at a page point: xy = outward push, z = strength 0..1.
vec3 rippleAt(vec2 point) {
  vec2 push = vec2(0.0);
  float strength = 0.0;
  for (int index = 0; index < RIPPLE_COUNT; index++) {
    vec3 ripple = uRipples[index];
    float age = uTime - ripple.z;
    if (age < 0.0 || age > RIPPLE_LIFETIME) continue;
    vec2 offset = point - ripple.xy;
    float distanceToCenter = length(offset);
    float ring = 1.0 - smoothstep(0.0, RIPPLE_WIDTH, abs(distanceToCenter - age * RIPPLE_SPEED));
    float wave = ring * (1.0 - age / RIPPLE_LIFETIME);
    push += offset / max(distanceToCenter, 0.001) * wave;
    strength += wave;
  }
  return vec3(push, min(strength, 1.0));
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
  vec2 pixel = vec2(vUv.x, 1.0 - vUv.y) * uViewport;  // y down, like the cell data
  vec2 page = pixel + vec2(0.0, uScroll);
  vec2 cell = floor(page / uCellSize);
  vec2 local = fract(page / uCellSize);
  vec2 dataCell = vec2(cell.x, mod(cell.y, uGrid.y));
  vec4 data = texture2D(uCells, (dataCell + 0.5) / uGrid);
  float life = data.g;
  float seed = data.b;

  // Every cell is one box with a 1px black gap on the right and bottom.
  vec2 inside = step(local * uCellSize, vec2(uCellSize - 1.0));
  float box = inside.x * inside.y;
  vec3 background = BOX_COLOR * box;

  // Water ripple: glyphs on a ring move a little outward.
  vec3 wave = rippleAt((cell + 0.5) * uCellSize);
  vec2 glyphLocal = clamp(local - wave.xy * RIPPLE_SHIFT, 0.0, 1.0);

  vec2 center = (cell + 0.5) * uCellSize - vec2(0.0, uScroll);
  float isText = heroAt(center) * step(seed, uIntro);
  float drip = isText > 0.5 ? 0.0 : dripAt(cell, center) * step(1.0, uIntro);

  vec3 color = background;
  if (isText > 0.5) {
    // Hero text: a bright changing glyph; on a ripple ring it changes faster.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, wave.z);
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
  } else if (wave.z > 0.01) {
    // Empty boxes on a ripple ring show a glyph.
    float mask = glyphMask(glyphIndex(seed, uTime, HERO_SCRAMBLE_RATE), glyphLocal) * box;
    color = mix(background, vec3(RIPPLE_GLYPH_TONE), mask * wave.z);
  }

  gl_FragColor = vec4(color, 1.0);
}
