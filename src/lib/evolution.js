/**
 * The Horse in Motion, after the 1878 photo sequence by Eadweard Muybridge: a film strip of four frames
 * fills the width and moves right to left without end, like a camera pan. In every frame a horse with
 * a jockey gallops forward at another moment of the same stride, while the ground slides back.
 * The gait is a transverse gallop: hind left, hind right, fore left, fore right touch down one after
 * the other, then all four hooves leave the ground with the legs gathered under the body.
 * The canvas is redrawn every frame. With WebGL the box grid reads it as a mask and draws the horses
 * with glyphs; without WebGL the canvas itself is shown.
 */

const WIDTH = 800;
const HEIGHT = 200;
/** Canvas y of the ground line inside each frame. */
const GROUND = 178;
const HORSE_SCALE = 0.95;
/** Four film frames fill the canvas width; the strip moves right to left like a camera pan. */
const FRAME_COUNT = 4;
const FRAME_WIDTH = WIDTH / FRAME_COUNT;
const FRAME_GAP = 10;
/** Pixels per second that the film strip moves to the left. */
const STRIP_SPEED = 60;
/** Stride offset between two neighbour frames, so each frame shows another moment. */
const FRAME_PHASE = 1 / FRAME_COUNT;
/** Strides per second; a real gallop is about two. */
const STRIDES_PER_SECOND = 1.6;
/** Share of the cycle that one hoof stays on the ground. */
const STANCE = 0.3;
/** Half of the distance a hoof moves back while it is on the ground, in horse units. */
const STRIDE_HALF = 30;
/** Ground speed that matches the hooves on the ground, so nothing slides. */
const GROUND_SPEED = ((2 * STRIDE_HALF * STRIDES_PER_SECOND) / STANCE) * HORSE_SCALE;
const STONE_SPACING = 46;
const UPPER_LEG = 34;
const LOWER_LEG = 34;

/**
 * Legs: hip point, touchdown time in the cycle, hoof lift, joint side.
 * Joint side -1 puts the knee forward (front legs), 1 puts the hock back (hind legs).
 */
const LEGS = [
  { hip: [-36, -60], touchdown: 0, lift: 24, side: 1 },
  { hip: [-30, -60], touchdown: 0.1, lift: 24, side: 1 },
  { hip: [30, -60], touchdown: 0.3, lift: 30, side: -1 },
  { hip: [36, -60], touchdown: 0.4, lift: 30, side: -1 },
];

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (value) => {
  const share = clamp(value, 0, 1);
  return share * share * (3 - 2 * share);
};
const add = (point, offset) => [point[0] + offset[0], point[1] + offset[1]];
const fract = (value) => value - Math.floor(value);

/** Knee or hock of a two-part leg from start to end; side picks the bend direction. */
function solveJoint(start, end, upper, lower, side) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const distance = Math.min(Math.hypot(dx, dy), upper + lower - 0.01) || 0.01;
  const angle = Math.atan2(dy, dx);
  const bend = Math.acos(clamp((upper * upper + distance * distance - lower * lower) / (2 * upper * distance), -1, 1));
  return [start[0] + Math.cos(angle + bend * side) * upper, start[1] + Math.sin(angle + bend * side) * upper];
}

/** @param {CanvasRenderingContext2D} context */
function dot(context, point, radius) {
  context.beginPath();
  context.arc(point[0], point[1], Math.max(0.1, radius), 0, Math.PI * 2);
  context.fill();
}

/** A filled body part from a to b that is wa wide at a and wb wide at b, with round ends. */
function segment(context, a, b, wa, wb) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  context.beginPath();
  context.moveTo(a[0] + (nx * wa) / 2, a[1] + (ny * wa) / 2);
  context.lineTo(b[0] + (nx * wb) / 2, b[1] + (ny * wb) / 2);
  context.lineTo(b[0] - (nx * wb) / 2, b[1] - (ny * wb) / 2);
  context.lineTo(a[0] - (nx * wa) / 2, a[1] - (ny * wa) / 2);
  context.closePath();
  context.fill();
  dot(context, a, wa / 2);
  dot(context, b, wb / 2);
}

/**
 * Hoof position relative to the ground point under the hip.
 * On the ground the hoof moves straight back; in the air it lifts and swings forward.
 */
function hoofAt(leg, cycle) {
  const time = fract(cycle - leg.touchdown);
  if (time < STANCE) return [STRIDE_HALF - (2 * STRIDE_HALF * time) / STANCE, 0];
  const swing = (time - STANCE) / (1 - STANCE);
  return [-STRIDE_HALF + 2 * STRIDE_HALF * smoothstep(swing), -leg.lift * Math.sin(Math.PI * swing)];
}

/**
 * One galloping horse with a jockey around a ground point.
 * @param {CanvasRenderingContext2D} context
 * @param {number} anchorX canvas x on the ground under the middle of the horse
 * @param {number} cycle stride position, one unit per stride
 */
function drawHorse(context, anchorX, cycle) {
  context.save();
  context.translate(anchorX, GROUND);
  context.scale(HORSE_SCALE, HORSE_SCALE);

  // The body is highest while all hooves are in the air and dips when the front legs land.
  const time = fract(cycle);
  const lift = -5 * Math.cos(2 * Math.PI * (time - 0.85));
  const pitch = 4 * Math.sin(2 * Math.PI * (time - 0.45));
  const nod = 5 * Math.sin(2 * Math.PI * (time - 0.35));

  // Legs on the far side first, so the near legs cover them.
  LEGS.forEach((leg) => {
    const front = leg.hip[0] > 0;
    const hip = add(leg.hip, [0, lift + (front ? pitch : -pitch)]);
    const hoof = add(hoofAt(leg, cycle), [leg.hip[0], -4]);
    const joint = solveJoint(hip, hoof, UPPER_LEG, LOWER_LEG, leg.side);
    segment(context, hip, joint, 13, 9);
    segment(context, joint, hoof, 8, 6);
    dot(context, hoof, 5);
  });

  // Body, chest, rump, neck, head, ear, mane and a tail that streams back.
  const y = (front) => (front ? pitch : -pitch) + lift;
  context.beginPath();
  context.ellipse(0, -72 + lift, 50, 20, (pitch * 2) / 100, 0, Math.PI * 2);
  context.fill();
  dot(context, [36, -72 + y(true)], 19);
  dot(context, [-36, -70 + y(false)], 20);
  const neckTop = [64, -112 + y(true) + nod];
  segment(context, [38, -80 + y(true)], neckTop, 22, 13);
  segment(context, neckTop, [90, -98 + y(true) + nod], 15, 9);
  segment(context, add(neckTop, [-2, -4]), add(neckTop, [-5, -16]), 6, 2);
  context.lineWidth = 4;
  for (let index = 1; index <= 4; index += 1) {
    const share = index / 5;
    const base = [38 + (neckTop[0] - 38) * share, -84 + y(true) + (neckTop[1] + 4 - (-84 + y(true))) * share];
    context.beginPath();
    context.moveTo(base[0], base[1]);
    context.lineTo(base[0] - 11, base[1] - 4);
    context.stroke();
  }
  segment(context, [-50, -78 + y(false)], [-80, -66 + y(false) + 5 * Math.sin(2 * Math.PI * time)], 11, 4);

  // Jockey crouched forward over the withers, knees high, hands on the reins.
  const seat = [8, -94 + lift];
  const knee = [24, -86 + lift];
  const stirrup = [16, -66 + lift];
  segment(context, seat, knee, 15, 12);
  segment(context, knee, stirrup, 11, 9);
  segment(context, stirrup, add(stirrup, [10, 1]), 8, 6);
  const shoulder = [34, -116 + lift];
  segment(context, seat, shoulder, 18, 20);
  const head = [44, -126 + lift];
  dot(context, head, 9);
  segment(context, add(head, [-6, -5]), add(head, [10, -6]), 7, 4);
  const hand = [62, -104 + lift + nod * 0.5];
  const elbow = solveJoint(shoulder, hand, 18, 18, 1);
  segment(context, shoulder, elbow, 9, 8);
  segment(context, elbow, hand, 8, 6);
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(hand[0], hand[1]);
  context.lineTo(90, -98 + y(true) + nod);
  context.stroke();
  context.restore();
}

/**
 * Draw one frame.
 * @param {CanvasRenderingContext2D} context
 * @param {number} seconds time since start
 */
function drawFrame(context, seconds) {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#ffffff';
  context.strokeStyle = '#ffffff';
  context.lineCap = 'round';
  context.lineJoin = 'round';

  // The strip moves left; every frame keeps its number, so its horse keeps galloping as it moves.
  const travel = seconds * STRIP_SPEED;
  const firstFrame = Math.floor(travel / FRAME_WIDTH);
  const offset = travel - firstFrame * FRAME_WIDTH;
  for (let slot = 0; slot <= FRAME_COUNT; slot += 1) {
    const frameNumber = firstFrame + slot;
    const left = slot * FRAME_WIDTH - offset;
    drawFilmFrame(context, left, seconds, frameNumber);
  }
}

/**
 * One film frame: a border, sprocket holes, the ground and one horse at its own moment of the stride.
 * @param {CanvasRenderingContext2D} context
 * @param {number} left canvas x of the frame
 * @param {number} seconds time since start
 * @param {number} frameNumber position of the frame on the strip
 */
function drawFilmFrame(context, left, seconds, frameNumber) {
  const x = left + FRAME_GAP / 2;
  const width = FRAME_WIDTH - FRAME_GAP;
  context.save();
  context.lineWidth = 3;
  context.strokeRect(x, 14, width, HEIGHT - 28);
  // Sprocket holes above and below the picture, like a film strip.
  for (let hole = 0; hole < 5; hole += 1) {
    const holeX = x + 10 + hole * ((width - 28) / 4);
    context.fillRect(holeX, 2, 8, 6);
    context.fillRect(holeX, HEIGHT - 8, 8, 6);
  }
  context.beginPath();
  context.rect(x + 2, 16, width - 4, HEIGHT - 32);
  context.clip();

  // Ground line and stones that slide back at the same speed as the hooves on the ground.
  context.beginPath();
  context.moveTo(x, GROUND + 4);
  context.lineTo(x + width, GROUND + 4);
  context.stroke();
  const shift = (seconds * GROUND_SPEED) % STONE_SPACING;
  for (let stone = x - shift; stone < x + width + STONE_SPACING; stone += STONE_SPACING) dot(context, [stone, GROUND + 10], 2.5);

  const phase = seconds * STRIDES_PER_SECOND + frameNumber * FRAME_PHASE;
  drawHorse(context, x + width / 2 - 4, phase);
  context.restore();
}

/**
 * Put the horse canvas into an element and animate it.
 * @param {HTMLElement | null} element
 * @param {boolean} reducedMotion true shows one still frame
 * @returns {HTMLCanvasElement | null} the canvas, for the glyph grid
 */
export function startEvolution(element, reducedMotion) {
  if (!element) return null;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  element.append(canvas);
  const context = canvas.getContext('2d');
  const startTime = performance.now();
  function tick(now) {
    drawFrame(context, reducedMotion ? 0 : (now - startTime) / 1000);
    if (!reducedMotion) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  return canvas;
}
