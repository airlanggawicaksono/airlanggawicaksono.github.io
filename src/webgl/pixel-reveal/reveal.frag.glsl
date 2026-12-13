uniform sampler2D uTexture;
uniform float uProgress;   // 0 = hidden, 1 = sharp image
uniform vec2 uSize;        // plane size in CSS pixels
uniform vec2 uImageSize;   // texture size in pixels
uniform float uSeed;

varying vec2 vUv;

const float REVEAL_CELL = 12.0;   // size of the cells that appear one by one
const float MAX_BLOCK = 24.0;     // pixel size at the start of the reveal
const vec3 FLASH_COLOR = vec3(1.0);
const vec3 LUMINANCE = vec3(0.299, 0.587, 0.114);

float hash(vec2 point) {
  point = fract(point * vec2(123.34, 456.21));
  point += dot(point, point + 45.32 + uSeed);
  return fract(point.x * point.y);
}

// object-fit: cover for the texture inside the plane
vec2 coverUv(vec2 uv) {
  float planeRatio = uSize.x / uSize.y;
  float imageRatio = uImageSize.x / uImageSize.y;
  vec2 scale = planeRatio > imageRatio
    ? vec2(1.0, imageRatio / planeRatio)
    : vec2(planeRatio / imageRatio, 1.0);
  return (uv - 0.5) * scale + 0.5;
}

void main() {
  float progress = clamp(uProgress, 0.0, 1.0);
  vec2 pixel = vUv * uSize;

  // 1. Each reveal cell appears when its random value is below the progress.
  float noise = hash(floor(pixel / REVEAL_CELL));
  float lead = progress * 1.15 - noise;
  if (lead < 0.0) discard;

  // 2. The pixel size shrinks from MAX_BLOCK to 1 in the second half of the reveal.
  float block = mix(MAX_BLOCK, 1.0, smoothstep(0.35, 1.0, progress));
  vec2 blockUv = (floor(pixel / block) + 0.5) * block / uSize;
  vec2 sampleUv = block <= 1.01 ? vUv : blockUv;
  // Black and white only: the photo is shown as grays.
  vec3 color = vec3(dot(texture2D(uTexture, coverUv(sampleUv)).rgb, LUMINANCE));

  // 3. A cell that just appeared flashes white, then fades to the image.
  color = mix(FLASH_COLOR, color, smoothstep(0.0, 0.1, lead));

  gl_FragColor = vec4(color, 1.0);
}
