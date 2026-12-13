varying vec3 vColor;
varying float vAlpha;

void main() {
  // Square points on purpose: each point is one logo pixel.
  gl_FragColor = vec4(vColor, vAlpha);
}
