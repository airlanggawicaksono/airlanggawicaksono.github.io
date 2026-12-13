uniform sampler2D uCells;     // per cell: r = city kind, g = life (with fading trail), b = random seed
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

// Black and white only: every color is a gray between pitch black and bright white.
const vec3 BOX_COLOR = vec3(0.075);
const vec3 ROAD_COLOR = vec3(0.04);
const vec3 BUILDING_COLOR = vec3(0.13);
const vec3 WINDOW_OFF_COLOR = vec3(0.17);
const vec3 WINDOW_ON_COLOR = vec3(0.7);
const float WINDOW_ON_SHARE = 0.25;
const float LIFE_GLYPH_RATE = 14.0;
const float HERO_CALM_RATE = 6.0;
const float HERO_SCRAMBLE_RATE = 40.0;
const float TONE_RATE = 2.0;           // glyph brightness changes per second
const float RIPPLE_SPEED = 160.0;      // CSS px per second
const float RIPPLE_LIFETIME = 0.9;     // seconds
const float RIPPLE_WIDTH = 14.0;       // CSS px, ring thickness
const float RIPPLE_SHIFT = 0.25;       // share of a box a glyph moves on the ring
const float RIPPLE_GLYPH_ALPHA = 0.6;  // glyph shown in empty boxes on the ring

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

// Glyph brightness between `low` and white, changing over time per cell.
float glyphTone(float seed, float low) {
  return mix(low, 1.0, glyphHash(seed * 3.1 + floor(uTime * TONE_RATE + seed * 5.0)));
}

void main() {
  vec2 pixel = vec2(vUv.x, 1.0 - vUv.y) * uViewport;  // y down, like the cell data
  vec2 page = pixel + vec2(0.0, uScroll);
  vec2 cell = floor(page / uCellSize);
  vec2 local = fract(page / uCellSize);
  vec2 dataCell = vec2(cell.x, mod(cell.y, uGrid.y));
  vec4 data = texture2D(uCells, (dataCell + 0.5) / uGrid);
  float kind = floor(data.r * 255.0 + 0.5);
  float life = data.g;
  float seed = data.b;

  // Every cell is one box with a 1px black gap on the right and bottom.
  vec2 inside = step(local * uCellSize, vec2(uCellSize - 1.0));
  float box = inside.x * inside.y;

  vec3 boxColor = BOX_COLOR;
  if (kind == 1.0) {
    boxColor = ROAD_COLOR;
  } else if (kind == 2.0) {
    boxColor = BUILDING_COLOR;
  } else if (kind == 3.0) {
    float isOn = step(1.0 - WINDOW_ON_SHARE, glyphHash(seed * 31.0 + floor(uTime * 0.2 + seed * 7.0)));
    boxColor = mix(WINDOW_OFF_COLOR, WINDOW_ON_COLOR, isOn);
  }
  vec3 background = boxColor * box;

  // Water ripple: glyphs on a ring move a little outward.
  vec3 wave = rippleAt((cell + 0.5) * uCellSize);
  vec2 glyphLocal = clamp(local - wave.xy * RIPPLE_SHIFT, 0.0, 1.0);

  vec2 center = (cell + 0.5) * uCellSize - vec2(0.0, uScroll);
  vec2 heroUv = (center - uHeroRect.xy) / uHeroRect.zw;
  vec2 inHero = step(vec2(0.0), heroUv) * step(heroUv, vec2(1.0));
  float isText = inHero.x * inHero.y * step(0.5, texture2D(uHeroMask, heroUv).a) * step(seed, uIntro);

  vec3 color = background;
  if (isText > 0.5) {
    // Hero text: a changing glyph on a black box; on a ripple ring it changes faster.
    float rate = mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, wave.z);
    float mask = glyphMask(glyphIndex(seed, uTime, rate), glyphLocal) * box;
    color = vec3(glyphTone(seed, 0.6)) * mask;
  } else if (life > 0.01) {
    // Live Game of Life cells: a changing glyph on a black box. The fading trail keeps the normal box.
    float mask = glyphMask(glyphIndex(seed, uTime, LIFE_GLYPH_RATE), glyphLocal) * box;
    vec3 behind = background * (1.0 - step(0.99, life));
    color = mix(behind, vec3(glyphTone(seed, 0.3)), mask * life);
  } else if (wave.z > 0.01) {
    // Empty boxes on a ripple ring show a glyph.
    float mask = glyphMask(glyphIndex(seed, uTime, HERO_SCRAMBLE_RATE), glyphLocal) * box;
    color = mix(background, vec3(1.0), mask * wave.z * RIPPLE_GLYPH_ALPHA);
  }

  gl_FragColor = vec4(color, 1.0);
}
