/**
 * Butterfly in neo-tribal cybersigilism style: thick blades that swell and end in needle points,
 * with claw barbs, two struts that cross at the body, V antennae, a dagger body and scythe tails.
 * The blades are thick on purpose: each one covers one or two grid boxes, so the glyph grid can draw it.
 * The right wing is described once and mirrored for the left wing. Coordinates: center (0, 0), y down.
 */

const SAMPLES = 48;

/** Width along a blade, 0 at a sharp end and 1 at the widest place. t runs from 0 (start) to 1 (end). */
const PROFILES = {
  /** Thin start, widest early, long needle at the end. */
  swell: (t) => Math.sin(Math.PI * Math.pow(t, 0.6)),
  /** Sharp at both ends, widest in the middle. */
  needle: (t) => Math.pow(Math.sin(Math.PI * t), 0.7),
  /** Widest at the base, sharp at the tip. */
  thorn: (t) => Math.pow(1 - t, 1.1),
};

/**
 * Right wing blades. curve: cubic Bezier control points. width: widest width in SVG units.
 * barbs: [position on the blade 0..1, side 1 or -1, length], claws that grow out of the blade.
 */
const WING_BLADES = [
  // Leading edge of the forewing: a long sweep up and out to the wing tip.
  { curve: [[6, -24], [80, -160], [230, -190], [335, -150]], width: 46, profile: 'swell', barbs: [[0.62, 1, 46], [0.82, 1, 34]] },
  // Strut that starts left of the body and crosses it, so the two struts form an X at the thorax.
  { curve: [[-60, 60], [20, 10], [150, -70], [285, -92]], width: 32, profile: 'needle', barbs: [[0.7, -1, 30]] },
  // Lower forewing blade that ends in a hook.
  { curve: [[14, -6], [130, 14], [240, -4], [268, -58]], width: 30, profile: 'swell', barbs: [[0.5, 1, 30]] },
  // Outer loop of the hindwing.
  { curve: [[12, 18], [170, 34], [250, 120], [190, 190]], width: 38, profile: 'needle', barbs: [[0.55, -1, 36]] },
  // Scythe tail that curls back toward the bottom center.
  { curve: [[200, 150], [215, 230], [130, 262], [52, 236]], width: 28, profile: 'thorn', barbs: [] },
  // Inner hindwing blade; the gap between it and the outer loop is the teardrop opening.
  { curve: [[14, 30], [70, 70], [100, 130], [150, 160]], width: 20, profile: 'needle', barbs: [] },
  // Antenna with an angled bend near its tip.
  { curve: [[4, -60], [18, -120], [40, -160], [78, -196]], width: 12, profile: 'swell', barbs: [[0.88, 1, 22]] },
];

/** Body on the center axis; it is symmetric, so it is drawn once. */
const BODY_BLADES = [
  // Thorax.
  { curve: [[0, -80], [0, -30], [0, 30], [0, 70]], width: 46, profile: 'needle' },
  // Abdomen: a dagger that points down.
  { curve: [[0, 40], [0, 110], [0, 170], [0, 240]], width: 34, profile: 'thorn' },
];

function cubicPoint([p0, p1, p2, p3], t) {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function sampleCurve(curve) {
  const points = [];
  for (let index = 0; index <= SAMPLES; index += 1) points.push(cubicPoint(curve, index / SAMPLES));
  return points;
}

/** Unit normal of a sampled line at one point. */
function normalAt(points, index) {
  const previous = points[Math.max(0, index - 1)];
  const next = points[Math.min(points.length - 1, index + 1)];
  const dx = next[0] - previous[0];
  const dy = next[1] - previous[1];
  const length = Math.hypot(dx, dy) || 1;
  return [-dy / length, dx / length];
}

/** SVG path data of a filled shape around a line, with the width given by a profile. */
function taperedShape(points, width, profile) {
  const left = [];
  const right = [];
  points.forEach((point, index) => {
    const [normalX, normalY] = normalAt(points, index);
    const half = (width * profile(index / (points.length - 1))) / 2;
    left.push([point[0] + normalX * half, point[1] + normalY * half]);
    right.push([point[0] - normalX * half, point[1] - normalY * half]);
  });
  const outline = [...left, ...right.reverse()];
  return `M${outline.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
}

/** A claw that grows out of a blade at position t, bends forward and ends in a sharp point. */
function barbShape(curve, t, side, length, width) {
  const base = cubicPoint(curve, t);
  const ahead = cubicPoint(curve, Math.min(1, t + 0.01));
  const behind = cubicPoint(curve, Math.max(0, t - 0.01));
  const tangentLength = Math.hypot(ahead[0] - behind[0], ahead[1] - behind[1]) || 1;
  const tangentX = (ahead[0] - behind[0]) / tangentLength;
  const tangentY = (ahead[1] - behind[1]) / tangentLength;
  const normalX = -tangentY * side;
  const normalY = tangentX * side;
  const bend = [base[0] + normalX * length * 0.6, base[1] + normalY * length * 0.6];
  const tip = [
    base[0] + (normalX * 0.7 + tangentX * 0.7) * length,
    base[1] + (normalY * 0.7 + tangentY * 0.7) * length,
  ];
  return taperedShape(sampleCurve([base, bend, bend, tip]), width, PROFILES.thorn);
}

/** The same blade on the left wing. Mirroring flips the normal, so the barb sides flip too. */
function mirrorBlade(blade) {
  return {
    ...blade,
    curve: blade.curve.map(([x, y]) => [-x, y]),
    barbs: blade.barbs.map(([t, side, length]) => [t, -side, length]),
  };
}

function bladeShapes(blade) {
  const shapes = [taperedShape(sampleCurve(blade.curve), blade.width, PROFILES[blade.profile])];
  blade.barbs.forEach(([t, side, length]) => {
    shapes.push(barbShape(blade.curve, t, side, length, blade.width * 0.6));
  });
  return shapes;
}

/** SVG viewBox of the butterfly: left, top, width, height. index.html uses the same values. */
export const BUTTERFLY_VIEWBOX = [-360, -230, 720, 510];

/**
 * Draw the butterfly into a mask for the box grid.
 * @param {string} pathData from buildSigilButterflyPath()
 * @returns {ImageData}
 */
export function renderButterflyMask(pathData) {
  const [left, top, width, height] = BUTTERFLY_VIEWBOX;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.translate(-left, -top);
  const path = new Path2D(pathData);
  context.fillStyle = '#ffffff';
  context.strokeStyle = '#ffffff';
  // A thin stroke keeps the needle tips from breaking into single loose boxes.
  context.lineWidth = 2;
  context.lineJoin = 'round';
  context.fill(path);
  context.stroke(path);
  return context.getImageData(0, 0, width, height);
}

/** SVG path data of the whole butterfly, as one filled path. */
export function buildSigilButterflyPath() {
  const shapes = [];
  WING_BLADES.forEach((blade) => {
    shapes.push(...bladeShapes(blade), ...bladeShapes(mirrorBlade(blade)));
  });
  BODY_BLADES.forEach((blade) => {
    shapes.push(taperedShape(sampleCurve(blade.curve), blade.width, PROFILES[blade.profile]));
  });
  return shapes.join('');
}
