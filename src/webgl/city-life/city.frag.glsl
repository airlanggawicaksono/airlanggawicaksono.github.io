uniform sampler2D uCells;     // per cell: r = city kind, g = life (with fading trail), b = random seed
uniform sampler2D uHeroMask;  // hero text coverage in alpha, rows from the top
uniform vec2 uGrid;           // columns, rows of the cell data
uniform vec2 uViewport;       // CSS pixels
uniform float uCellSize;      // CSS pixels
uniform float uScroll;        // page scroll in CSS pixels; the grid moves with the page
uniform vec4 uHeroRect;       // hero element: left, top, width, height in viewport CSS pixels
uniform float uIntro;         // 0..1, hero cells appear when their seed is below this value
uniform vec2 uPointer;        // viewport CSS pixels, y down
uniform float uPointerStrength;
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
const float POINTER_RADIUS = 90.0;
// Game of Life glyphs are gray and the hero boxes are lighter, so the hero text stays readable.
const float LIFE_BRIGHTNESS = 0.45;
const vec3 HERO_BOX_COLOR = vec3(0.22);
const float POINTER_GLYPH_ALPHA = 0.35;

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
  vec3 color = boxColor * box;

  vec2 center = (cell + 0.5) * uCellSize - vec2(0.0, uScroll);
  float near = (1.0 - smoothstep(0.0, POINTER_RADIUS, length(center - uPointer))) * uPointerStrength;

  vec2 heroUv = (center - uHeroRect.xy) / uHeroRect.zw;
  vec2 inHero = step(vec2(0.0), heroUv) * step(heroUv, vec2(1.0));
  float isText = inHero.x * inHero.y * step(0.5, texture2D(uHeroMask, heroUv).a) * step(seed, uIntro);

  if (isText > 0.5) {
    // Hero text: a white glyph that keeps changing; near the pointer it changes faster and some boxes invert.
    float mask = glyphMask(glyphIndex(seed, uTime, mix(HERO_CALM_RATE, HERO_SCRAMBLE_RATE, near)), local) * box;
    float isInverted = step(glyphHash(seed * 7.0 + floor(uTime * 10.0)), near * 0.5);
    vec3 normal = mix(HERO_BOX_COLOR * box, vec3(1.0), mask);
    vec3 inverted = mix(vec3(box), vec3(0.0), mask);
    color = mix(normal, inverted, isInverted);
  } else if (life > 0.01) {
    // Live Game of Life cells: fast-changing white glyphs with a fading trail.
    float mask = glyphMask(glyphIndex(seed, uTime, LIFE_GLYPH_RATE), local) * box;
    color = mix(color, vec3(LIFE_BRIGHTNESS), mask * life);
  } else if (near > 0.01) {
    // Empty boxes near the pointer show a faint glyph.
    float mask = glyphMask(glyphIndex(seed, uTime, HERO_SCRAMBLE_RATE), local) * box;
    color = mix(color, vec3(1.0), mask * near * POINTER_GLYPH_ALPHA);
  }

  gl_FragColor = vec4(color, 1.0);
}
