uniform sampler2D uCells;     // per cell: g = life (with fading trail), b = random seed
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
uniform vec3 uRipples[RIPPLE_COUNT];  // x, y in page CSS pixels (y down), start time in seconds
uniform vec3 uPointer;        // x, y in page CSS pixels (y down), z = strength 0..1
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
// Holes along the pointer path: no glyph inside a hole, glyphs around it move away and come back later.
const float HOLE_RADIUS = 22.0;        // CSS px, radius of one hole
const float HOLE_OPEN = 0.15;          // seconds for a hole to open
const float HOLE_HOLD = 1.2;           // seconds a hole stays fully open
const float HOLE_LIFETIME = 3.2;       // seconds until the glyphs are back in their boxes
const float HOLE_WOBBLE = 0.15;        // share of the radius the hole edge moves, like a water ripple
const float HOLE_WOBBLE_SPEED = 18.0;  // radians per second of the edge movement
// Leak: in some columns, glyphs drip down from the bottom of the hero letters.
const int DRIP_MAX_CELLS = 20;
const float DRIP_COLUMN_SHARE = 0.35;  // share of columns that drip
const float DRIP_CYCLE = 4.0;          // seconds for one drip to grow, before the speed factor per column
const vec2 DRIP_TONE = vec2(0.75, 1.0);

// Glyphs flow away from a hole like water. A glyph at distance s from the center moves to
// distance sqrt(s * s + radius * radius). The area is kept, so glyphs do not pile up in one box,
// and the glyphs around the hole move a little too. Works backwards: `point` becomes the source point.
// Returns false when the point is inside the hole, where no glyph is shown.
bool moveOutOfHole(inout vec2 point, inout float strength, vec2 center, float radius) {
  if (radius <= 0.0) return true;
  vec2 offset = point - center;
  float distanceSquared = dot(offset, offset);
  float radiusSquared = radius * radius;
  if (distanceSquared <= radiusSquared) return false;
  float distanceToCenter = sqrt(distanceSquared);
  point = center + offset * (sqrt(distanceSquared - radiusSquared) / distanceToCenter);
  strength = max(strength, 1.0 - smoothstep(radius, radius * 3.0, distanceToCenter));
  return true;
}

// Hole radius over its age: opens fast, stays open, then closes slowly; the edge moves like a ripple.
float holeRadius(float age) {
  if (age < 0.0 || age > HOLE_LIFETIME) return 0.0;
  float open = smoothstep(0.0, HOLE_OPEN, age) * (1.0 - smoothstep(HOLE_HOLD, HOLE_LIFETIME, age));
  float wobble = 1.0 + HOLE_WOBBLE * sin(age * HOLE_WOBBLE_SPEED) * exp(-age * 3.0);
  return HOLE_RADIUS * open * wobble;
}

// Source of the glyph shown at a page point: xy = source point in page CSS px,
// z = how close the point is to a hole edge 0..1, w = 0 when the point is inside a hole.
vec4 sourceAt(vec2 point) {
  float strength = 0.0;
  if (!moveOutOfHole(point, strength, uPointer.xy, HOLE_RADIUS * uPointer.z)) return vec4(point, 1.0, 0.0);
  for (int index = 0; index < RIPPLE_COUNT; index++) {
    vec3 hole = uRipples[index];
    if (!moveOutOfHole(point, strength, hole.xy, holeRadius(uTime - hole.z))) return vec4(point, 1.0, 0.0);
  }
  return vec4(point, strength, 1.0);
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

  // Pointer holes: boxes inside a hole stay empty; other boxes show the glyph of the box it came from.
  vec4 source = sourceAt((cell + 0.5) * uCellSize);
  if (source.w < 0.5) {
    gl_FragColor = vec4(background, 1.0);
    return;
  }
  vec3 wave = vec3(0.0, 0.0, source.z);
  vec2 sourceCell = floor(source.xy / uCellSize);

  vec2 dataCell = vec2(mod(sourceCell.x, uGrid.x), mod(sourceCell.y, uGrid.y));
  vec4 data = texture2D(uCells, (dataCell + 0.5) / uGrid);
  float life = data.g;
  float seed = data.b;

  vec2 center = (sourceCell + 0.5) * uCellSize - vec2(0.0, uScroll);
  float isText = heroAt(center) * step(seed, uIntro);
  float drip = isText > 0.5 ? 0.0 : dripAt(sourceCell, center) * step(1.0, uIntro);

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
  }

  gl_FragColor = vec4(color, 1.0);
}
