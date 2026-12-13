attribute vec3 aColor;
attribute float aSeed;

uniform float uTime;
uniform float uIntro;          // 0..1, intro animation
uniform float uScale;          // logo size in CSS pixels
uniform float uPointSize;      // point size in CSS pixels
uniform float uPixelRatio;
uniform vec2 uMouse;           // pointer in logo pixels, origin at logo center
uniform float uMouseStrength;  // 0..1, fades in when the pointer is on the page

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 target = position.xy * uScale;

  // Intro: each point flies in from a scattered spot with its own delay.
  float arrival = clamp((uIntro - aSeed * 0.6) / 0.4, 0.0, 1.0);
  arrival = arrival * arrival * (3.0 - 2.0 * arrival);
  vec2 scattered = vec2(cos(aSeed * 91.7), sin(aSeed * 53.3)) * uScale * (0.8 + aSeed);
  vec2 point = mix(scattered, target, arrival);

  // Mouse: points inside the radius move away from the pointer and jitter.
  vec2 away = point - uMouse;
  float radius = uScale * 0.28;
  float push = (1.0 - smoothstep(0.0, radius, length(away))) * uMouseStrength;
  point += normalize(away + 0.0001) * push * radius * 0.5;
  point += vec2(sin(uTime * 2.0 + aSeed * 40.0), cos(uTime * 1.7 + aSeed * 30.0)) * push * 6.0;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 0.0, 1.0);
  gl_PointSize = uPointSize * uPixelRatio * (1.0 - push * 0.5);

  vColor = mix(aColor, vec3(1.0), push * 0.6);
  vAlpha = arrival;
}
