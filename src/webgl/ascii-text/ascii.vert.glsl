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

void main() {
  vec2 target = position.xy * uSize;

  // Intro: each glyph flies in from a scattered spot with its own delay.
  float arrival = clamp((uIntro - aSeed * 0.6) / 0.4, 0.0, 1.0);
  arrival = arrival * arrival * (3.0 - 2.0 * arrival);
  vec2 scattered = vec2(cos(aSeed * 91.7), sin(aSeed * 53.3)) * uSize.x * (0.4 + aSeed * 0.6);
  vec2 point = mix(scattered, target, arrival);

  // Pointer: glyphs inside the radius move away and jitter.
  vec2 away = point - uMouse;
  float radius = uSize.y * 0.35;
  float push = (1.0 - smoothstep(0.0, radius, length(away))) * uMouseStrength;
  point += normalize(away + 0.0001) * push * radius * 0.6;
  point += vec2(sin(uTime * 3.0 + aSeed * 40.0), cos(uTime * 2.3 + aSeed * 30.0)) * push * 8.0;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 0.0, 1.0);
  gl_PointSize = uPointSize * uPixelRatio * (1.0 + push * 0.8);

  vSeed = aSeed;
  vPush = push;
  vAlpha = arrival;
}
