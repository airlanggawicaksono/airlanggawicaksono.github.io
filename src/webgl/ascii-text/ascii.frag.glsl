uniform float uTime;

varying float vSeed;
varying float vPush;
varying float vAlpha;

const float CALM_RATE = 5.0;       // glyph changes per second
const float SCRAMBLE_RATE = 40.0;  // glyph changes per second near the pointer

void main() {
  float index = glyphIndex(vSeed, uTime, mix(CALM_RATE, SCRAMBLE_RATE, vPush));
  float mask = glyphMask(index, gl_PointCoord);
  if (mask < 0.05) discard;
  gl_FragColor = vec4(vec3(1.0), mask * vAlpha);
}
