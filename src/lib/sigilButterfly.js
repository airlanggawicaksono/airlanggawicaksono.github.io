/**
 * Butterfly in cybersigilism style: every line is a filled shape that swells and ends in a needle point,
 * with thorns that branch off the main lines and thin echo lines beside them.
 * The right wing is described once and mirrored for the left wing. Coordinates: center (0, 0), y down.
 */

const SAMPLES = 48;

/** Width along a line, 0 at a sharp end and 1 at the widest place. t runs from 0 (start) to 1 (end). */
const PROFILES = {
  /** Thin start, widest early, long needle at the end. */
  swell: (t) => Math.sin(Math.PI * Math.pow(t, 0.6)),
  /** Sharp at both ends, widest in the middle. */
  needle: (t) => Math.pow(Math.sin(Math.PI * t), 0.7),
  /** Widest at the base, sharp at the tip. */
  thorn: (t) => Math.pow(1 - t, 1.3),
};

/**
 * Right wing lines. curve: cubic Bezier control points. width: widest width in SVG units.
 * thorns: [position on the line 0..1, side 1 or -1, length]. echo: distance of a thin parallel line, or 0.
 */
const WING_STROKES = [
  // Upper edge of the forewing, ends in the long wing tip needle.
  { curve: [[4, -12], [50, -120], [150, -200], [262, -250]], width: 7, thorns: [[0.35, -1, 26], [0.55, 1, 34], [0.72, -1, 22]], echo: 9 },
  // Middle line of the forewing.
  { curve: [[6, -6], [70, -50], [150, -110], [226, -138]], width: 5, thorns: [[0.5, 1, 24], [0.8, -1, 18]], echo: -8 },
  // Lower edge of the forewing, long and flat.
  { curve: [[8, -2], [90, -14], [170, -30], [250, -58]], width: 4.5, thorns: [[0.6, 1, 20]], echo: 0 },
  // Upper line of the hindwing.
  { curve: [[6, 6], [70, 24], [150, 60], [200, 118]], width: 5, thorns: [[0.45, 1, 22], [0.75, -1, 26]], echo: 8 },
  // Tail of the hindwing, a long needle.
  { curve: [[4, 12], [30, 80], [60, 180], [112, 288]], width: 6, thorns: [[0.3, 1, 20], [0.6, -1, 30]], echo: -9 },
  // Short inner spike of the hindwing.
  { curve: [[6, 10], [50, 50], [80, 110], [96, 160]], width: 3, thorns: [], echo: 0 },
  // Antenna with a hook at the end.
  { curve: [[0, -70], [10, -120], [30, -160], [70, -190]], width: 2.5, thorns: [[0.85, -1, 14]], echo: 0 },
];

/**
 * Webbed wing parts, like a bat wing: thin lines fan out from the root to each tip,
 * and the edge between two tips sags toward the root, so the edge looks scalloped.
 */
const WING_WEBS = [
  { root: [12, -10], tips: [[262, -250], [262, -186], [256, -124], [236, -74], [196, -40]], hatchesBetween: 2 },
  { root: [12, 10], tips: [[200, 118], [196, 172], [168, 226], [112, 288]], hatchesBetween: 2 },
];
/** Share of the distance to the root that a scallop edge sags inward. */
const SCALLOP_SAG = 0.22;

/** Lines on the center axis; they are symmetric, so they are drawn once. */
const CENTER_STROKES = [
  { curve: [[0, -80], [0, -20], [0, 80], [0, 200]], width: 8 },
  { curve: [[-34, -30], [-10, -30], [10, -30], [34, -30]], width: 3 },
  { curve: [[-18, 60], [-6, 60], [6, 60], [18, 60]], width: 2 },
  { curve: [[-26, 10], [-8, 10], [8, 10], [26, 10]], width: 2 },
  { curve: [[-22, 110], [-7, 110], [7, 110], [22, 110]], width: 2 },
  { curve: [[-14, 150], [-5, 150], [5, 150], [14, 150]], width: 1.6 },
];

/** Broken rings, like eye spots on a wing. start: angle where the ring begins; sweep: share of a full circle. */
const WING_RINGS = [
  { center: [140, -118], radius: 26, width: 3, start: -1.2, sweep: 0.82 },
  { center: [140, -118], radius: 13, width: 2.4, start: 1.8, sweep: 0.7 },
  { center: [112, 118], radius: 22, width: 2.6, start: 0.4, sweep: 0.8 },
  { center: [112, 118], radius: 10, width: 2, start: 3.4, sweep: 0.7 },
];

/** Curls that wind inward near a wing edge. turns: number of full turns; the radius shrinks to 15%. */
const WING_CURLS = [
  { center: [224, -200], radius: 30, turns: 1.4, start: -2.4, width: 3 },
  { center: [176, 196], radius: 20, turns: 1.2, start: 0.6, width: 2.4 },
];

function cubicPoint([p0, p1, p2, p3], t) {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function sampleCurve(curve, from = 0, to = 1) {
  const points = [];
  for (let index = 0; index <= SAMPLES; index += 1) points.push(cubicPoint(curve, from + ((to - from) * index) / SAMPLES));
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

/** Move every point of a line sideways by the same distance, so the result runs parallel to it. */
function offsetPoints(points, distance) {
  return points.map((point, index) => {
    const [normalX, normalY] = normalAt(points, index);
    return [point[0] + normalX * distance, point[1] + normalY * distance];
  });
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

/** A thorn that grows out of a line at position t, bends forward and ends in a sharp point. */
function thornShape(curve, t, side, length, width) {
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

/** The same line on the left wing. Mirroring flips the normal, so thorn sides and echo distances flip too. */
function mirrorStroke(stroke) {
  return {
    curve: stroke.curve.map(([x, y]) => [-x, y]),
    width: stroke.width,
    thorns: stroke.thorns.map(([t, side, length]) => [t, -side, length]),
    echo: -stroke.echo,
  };
}

function wingStrokeShapes(stroke) {
  const shapes = [taperedShape(sampleCurve(stroke.curve), stroke.width, PROFILES.swell)];
  stroke.thorns.forEach(([t, side, length]) => {
    shapes.push(thornShape(stroke.curve, t, side, length, stroke.width * 0.8));
  });
  if (stroke.echo !== 0) {
    shapes.push(taperedShape(offsetPoints(sampleCurve(stroke.curve, 0.12, 0.82), stroke.echo), 1.4, PROFILES.needle));
  }
  return shapes;
}

/** Cubic control points of a straight line. */
function lineCurve(from, to) {
  const third = (share) => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
  return [from, third(1 / 3), third(2 / 3), to];
}

/** Cubic control points of a quadratic curve from `from` to `to` that bends toward `control`. */
function quadraticCurve(from, control, to) {
  return [
    from,
    [from[0] + ((control[0] - from[0]) * 2) / 3, from[1] + ((control[1] - from[1]) * 2) / 3],
    [to[0] + ((control[0] - to[0]) * 2) / 3, to[1] + ((control[1] - to[1]) * 2) / 3],
    to,
  ];
}

/** Fan lines and scalloped edges of one webbed wing part, as filled needle shapes. */
function webShapes({ root, tips, hatchesBetween }) {
  const shapes = [];
  tips.forEach((tip) => shapes.push(taperedShape(sampleCurve(lineCurve(root, tip)), 2.6, PROFILES.swell)));
  for (let index = 0; index < tips.length - 1; index += 1) {
    const start = tips[index];
    const end = tips[index + 1];
    const middle = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
    const sag = [middle[0] + (root[0] - middle[0]) * SCALLOP_SAG, middle[1] + (root[1] - middle[1]) * SCALLOP_SAG];
    const scallop = quadraticCurve(start, sag, end);
    shapes.push(taperedShape(sampleCurve(scallop), 3, PROFILES.needle));
    // Thin hatch lines from the root to the scallop edge give the wing its carved texture.
    for (let hatch = 1; hatch <= hatchesBetween; hatch += 1) {
      const edgePoint = cubicPoint(scallop, hatch / (hatchesBetween + 1));
      shapes.push(taperedShape(sampleCurve(lineCurve(root, edgePoint), 0.15, 0.97), 1.4, PROFILES.needle));
    }
  }
  return shapes;
}

function mirrorWeb(web) {
  const mirror = ([x, y]) => [-x, y];
  return { root: mirror(web.root), tips: web.tips.map(mirror), hatchesBetween: web.hatchesBetween };
}

/** Points of a ring that leaves a gap, so it ends in two needle points. */
function ringPoints({ center, radius, start, sweep }) {
  const points = [];
  for (let index = 0; index <= SAMPLES; index += 1) {
    const angle = start + (Math.PI * 2 * sweep * index) / SAMPLES;
    points.push([center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius]);
  }
  return points;
}

/** Points of a spiral that winds inward from its outer radius. */
function curlPoints({ center, radius, turns, start }) {
  const points = [];
  for (let index = 0; index <= SAMPLES; index += 1) {
    const share = index / SAMPLES;
    const angle = start + Math.PI * 2 * turns * share;
    const currentRadius = radius * (1 - 0.85 * share);
    points.push([center[0] + Math.cos(angle) * currentRadius, center[1] + Math.sin(angle) * currentRadius]);
  }
  return points;
}

const mirrorPoints = (points) => points.map(([x, y]) => [-x, y]);

/** SVG viewBox of the butterfly: left, top, width, height. */
export const BUTTERFLY_VIEWBOX = [-320, -290, 640, 600];

/**
 * Draw the butterfly into a mask for the box grid. Thin lines get a stroke on top,
 * so every line is at least about one box wide and still shows as dots.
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
  // A thin stroke keeps the lines fine: about one box wide, so each line is one row of characters.
  context.lineWidth = 2;
  context.lineJoin = 'round';
  context.fill(path);
  context.stroke(path);
  return context.getImageData(0, 0, width, height);
}

/** SVG path data of the whole butterfly, as one filled path. */
export function buildSigilButterflyPath() {
  const shapes = [];
  WING_STROKES.forEach((stroke) => {
    shapes.push(...wingStrokeShapes(stroke), ...wingStrokeShapes(mirrorStroke(stroke)));
  });
  WING_WEBS.forEach((web) => {
    shapes.push(...webShapes(web), ...webShapes(mirrorWeb(web)));
  });
  WING_RINGS.forEach((ring) => {
    const points = ringPoints(ring);
    shapes.push(taperedShape(points, ring.width, PROFILES.needle), taperedShape(mirrorPoints(points), ring.width, PROFILES.needle));
  });
  WING_CURLS.forEach((curl) => {
    const points = curlPoints(curl);
    shapes.push(taperedShape(points, curl.width, PROFILES.swell), taperedShape(mirrorPoints(points), curl.width, PROFILES.swell));
  });
  CENTER_STROKES.forEach((stroke) => {
    shapes.push(taperedShape(sampleCurve(stroke.curve), stroke.width, PROFILES.needle));
  });
  return shapes.join('');
}
