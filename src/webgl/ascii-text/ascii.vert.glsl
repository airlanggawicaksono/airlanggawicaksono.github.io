attribute float aSeed;

uniform float uTime;
uniform float uIntro;          // 0..1, intro animation
uniform vec2 uSize;            // text element size in CSS pixels
uniform float uPointSize;      // glyph size in CSS pixels
uniform float uPixelRatio;
uniform vec2 uMouse;           // pointer in element pixels, origin at the element center, y up
uniform float uMouseStrength;  // 0..1, fades in while the pointer is on the page

varying float vSeed;
varying float vPush;
varying float vAlpha;

const float INTRO_OFFSET = 24.0;   // CSS px a glyph starts away from its place
const float POINTER_RADIUS = 70.0; // CSS px around the pointer
const float PUSH_SHARE = 0.25;     // share of the radius a glyph moves away
const float JITTER = 2.0;          // CSS px

void main() {
  vec2 target = position.xy * uSize;

  // Intro: each glyph slides in from a small random offset with its own delay.
  float arrival = clamp((uIntro - aSeed * 0.7) / 0.3, 0.0, 1.0);
  arrival = arrival * arrival * (3.0 - 2.0 * arrival);
  vec2 start = target + vec2(cos(aSeed * 91.7), sin(aSeed * 53.3)) * INTRO_OFFSET;
  vec2 point = mix(start, target, arrival);

  // Pointer: glyphs inside the radius move a little away and jitter.
  vec2 away = point - uMouse;
  float push = (1.0 - smoothstep(0.0, POINTER_RADIUS, length(away))) * uMouseStrength;
  point += normalize(away + 0.0001) * push * POINTER_RADIUS * PUSH_SHARE;
  point += vec2(sin(uTime * 3.0 + aSeed * 40.0), cos(uTime * 2.3 + aSeed * 30.0)) * push * JITTER;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 0.0, 1.0);
  gl_PointSize = uPointSize * uPixelRatio;

  vSeed = aSeed;
  vPush = push;
  vAlpha = arrival;
}
