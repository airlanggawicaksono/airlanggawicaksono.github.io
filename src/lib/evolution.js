/**
 * Horse in motion: three horses gallop in place, each at its own point of the stride,
 * while stones on the ground slide back. The loop never ends and never jumps.
 * The canvas is redrawn every frame. With WebGL the box grid reads it as a mask and draws
 * the horses with glyphs; without WebGL the canvas itself is shown.
 */

const WIDTH = 640;
const HEIGHT = 180;
/** Canvas y of the ground line. */
const GROUND = 166;
const HORSE_SCALE = 1.1;
/** Ground point under the middle of each horse. */
const HORSE_X = [112, 322, 532];
/** Stride offset of each horse, so the three show different moments of the gallop. */
const HORSE_PHASE = [0, 2.1, 4.2];
/** Gallop cycle speed in radians per second. */
const GALLOP_PER_SECOND = 9;
/** Pixels per second that the ground stones slide back. */
const GROUND_SPEED = 260;
const STONE_SPACING = 46;

const add = (point, offset) => [point[0] + offset[0], point[1] + offset[1]];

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

/** Mane strands along the neck, slanted backward. */
function mane(context, a, b, count, length) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const size = Math.hypot(dx, dy) || 1;
  const tangent = [dx / size, dy / size];
  const normal = [tangent[1], -tangent[0]];
  context.lineWidth = 4;
  for (let index = 1; index <= count; index += 1) {
    const share = index / (count + 1);
    const base = [a[0] + dx * share, a[1] + dy * share];
    context.beginPath();
    context.moveTo(base[0], base[1]);
    context.lineTo(base[0] + (normal[0] - tangent[0]) * length, base[1] + (normal[1] - tangent[1]) * length);
    context.stroke();
  }
}

/**
 * One galloping horse around a ground point.
 * @param {CanvasRenderingContext2D} context
 * @param {number} anchorX canvas x on the ground under the middle of the horse
 * @param {number} gallop stride cycle in radians
 */
function drawHorse(context, anchorX, gallop) {
  context.save();
  context.translate(anchorX, GROUND);
  context.scale(HORSE_SCALE, HORSE_SCALE);

  // The body rises when all legs leave the ground and dips when they land.
  const bob = -5 * Math.abs(Math.sin(gallop));
  const nod = 4 * Math.sin(gallop);

  // Legs: the front pair and the back pair move half a cycle apart; lower legs fold while lifted.
  [
    [[30, -50], 0, 1],
    [[22, -50], 0.6, 1],
    [[-32, -50], Math.PI, 0.6],
    [[-40, -50], Math.PI + 0.6, 0.6],
  ].forEach(([hipPoint, legOffset, foldShare]) => {
    const hip = add(hipPoint, [0, bob]);
    const angle = 0.55 * Math.sin(gallop + legOffset);
    const fold = 1.1 * Math.max(0, Math.sin(gallop + legOffset + Math.PI / 2)) * foldShare;
    const knee = add(hip, [Math.sin(angle) * 26, Math.cos(angle) * 26]);
    const hoof = add(knee, [Math.sin(angle - fold) * 26, Math.cos(angle - fold) * 26]);
    segment(context, hip, knee, 12, 9);
    segment(context, knee, hoof, 8, 6);
    dot(context, hoof, 5);
  });

  // Body, chest, rump, neck, head, ear, mane and a tail that streams back.
  context.beginPath();
  context.ellipse(0, -64 + bob, 48, 19, 0, 0, Math.PI * 2);
  context.fill();
  dot(context, [36, -64 + bob], 18);
  dot(context, [-36, -62 + bob], 19);
  const neckTop = [60, -106 + bob + nod];
  segment(context, [36, -72 + bob], neckTop, 22, 13);
  segment(context, neckTop, [84, -94 + bob + nod], 15, 9);
  segment(context, add(neckTop, [-2, -4]), add(neckTop, [-5, -16]), 6, 2);
  mane(context, [36, -76 + bob], neckTop, 4, 9);
  segment(context, [-48, -70 + bob], [-74, -56 + bob + 6 * Math.sin(gallop)], 11, 4);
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

  // Ground line and stones that slide back, so the horses look like they move forward.
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(0, GROUND + 6);
  context.lineTo(WIDTH, GROUND + 6);
  context.stroke();
  const shift = (seconds * GROUND_SPEED) % STONE_SPACING;
  for (let x = -shift; x < WIDTH; x += STONE_SPACING) dot(context, [x, GROUND + 12], 2.5);

  HORSE_X.forEach((x, index) => drawHorse(context, x, seconds * GALLOP_PER_SECOND + HORSE_PHASE[index]));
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
