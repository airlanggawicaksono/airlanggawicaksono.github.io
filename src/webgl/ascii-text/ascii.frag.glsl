uniform float uTime;
uniform vec3 uAccent;

varying float vSeed;
varying float vPush;
varying float vAlpha;

const float CALM_RATE = 5.0;       // glyph changes per second
const float SCRAMBLE_RATE = 40.0;  // glyph changes per second near the pointer
const vec3 TEXT_COLOR = vec3(0.93);

void main() {
  float index = glyphIndex(vSeed, uTime, mix(CALM_RATE, SCRAMBLE_RATE, vPush));
  float mask = glyphMask(index, gl_PointCoord);
  if (mask < 0.05) discard;
  vec3 color = mix(TEXT_COLOR, uAccent, smoothstep(0.05, 0.6, vPush));
  gl_FragColor = vec4(color, mask * vAlpha);
}
