/**
 * Evolution animation drawn as a white silhouette on a small canvas, every frame.
 * With WebGL the box grid reads the canvas as a mask and draws the figure with glyphs;
 * without WebGL the canvas itself is shown.
 *
 * One cycle: an ape walks on four limbs from left to right. While it walks, the back
 * straightens, the legs grow, the arms shorten and the head moves on top of the spine.
 * At the end a man stops, raises a gun, smokes and laughs, then the cycle starts again.
 */

const WIDTH = 640;
const HEIGHT = 240;
/** Canvas y of the ground line. */
const GROUND = 222;
const WALK_SECONDS = 10;
const HOLD_SECONDS = 4;
const START_X = 70;
const END_X = 420;
/** Walk cycle speed in radians per second; one full cycle is two steps. */
const STRIDE_PER_SECOND = 4.2;
const LAUGH_FONT = '400 20px "Press Start 2P"';

const lerp = (from, to, share) => from + (to - from) * share;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (value) => {
  const share = clamp(value, 0, 1);
  return share * share * (3 - 2 * share);
};

/**
 * Elbow or knee of a two-part limb from start to end, bent to one side.
 * @param {number[]} start
 * @param {number[]} end
 * @param {number} upper length of the first part
 * @param {number} lower length of the second part
 */
function solveJoint(start, end, upper, lower) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const distance = Math.min(Math.hypot(dx, dy), upper + lower - 0.01) || 0.01;
  const angle = Math.atan2(dy, dx);
  const bend = Math.acos(clamp((upper * upper + distance * distance - lower * lower) / (2 * upper * distance), -1, 1));
  return [start[0] + Math.cos(angle + bend) * upper, start[1] + Math.sin(angle + bend) * upper];
}

/** @param {CanvasRenderingContext2D} context */
function drawLine(context, width, ...points) {
  context.lineWidth = width;
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  points.slice(1).forEach(([x, y]) => context.lineTo(x, y));
  context.stroke();
}

/**
 * Draw one frame.
 * @param {CanvasRenderingContext2D} context
 * @param {number} seconds time since start
 * @param {boolean} isStill true for reduced motion: the final pose, no movement
 */
function drawFrame(context, seconds, isStill) {
  const cycle = isStill ? WALK_SECONDS + 1 : seconds % (WALK_SECONDS + HOLD_SECONDS);
  const walk = Math.min(1, cycle / WALK_SECONDS);
  const evolve = smoothstep(walk);
  const laugh = isStill ? 1 : smoothstep((cycle - WALK_SECONDS) / 0.8);
  const phase = seconds * STRIDE_PER_SECOND;
  const x = lerp(START_X, END_X, walk);

  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#ffffff';
  context.strokeStyle = '#ffffff';
  context.lineCap = 'round';
  context.lineJoin = 'round';

  // Ground line under the walk.
  drawLine(context, 3, [16, GROUND + 8], [WIDTH - 16, GROUND + 8]);

  // Body measures change from ape to man.
  const legLength = lerp(62, 96, evolve);
  const kneeBend = lerp(0.6, 0.12, evolve);
  const legSwing = lerp(0.5, 0.4, evolve) * (1 - laugh);
  const spineLength = lerp(60, 80, evolve);
  const lean = lerp(1.15, 0.04, evolve);
  const hunch = lerp(22, 2, evolve);
  const armLength = lerp(104, 72, evolve);
  const headRadius = lerp(15, 13, evolve);
  const laughShake = laugh * Math.sin(seconds * 17);

  // Legs relative to the hip; the lower foot stands on the ground.
  const legs = [0, Math.PI].map((offset) => {
    const swing = legSwing * Math.sin(phase + offset);
    const lift = 0.45 * Math.max(0, Math.sin(phase + offset + Math.PI / 2)) * (1 - laugh);
    const knee = [Math.sin(swing) * legLength * 0.5, Math.cos(swing) * legLength * 0.5];
    const shinAngle = swing - kneeBend - lift;
    const foot = [knee[0] + Math.sin(shinAngle) * legLength * 0.5, knee[1] + Math.cos(shinAngle) * legLength * 0.5];
    return { knee, foot };
  });
  const hip = [x, GROUND - Math.max(legs[0].foot[1], legs[1].foot[1])];
  legs.forEach(({ knee, foot }) => {
    drawLine(context, 13, hip, [hip[0] + knee[0], hip[1] + knee[1]], [hip[0] + foot[0], hip[1] + foot[1]]);
  });

  // Spine: a curve that hunches up and back, then straightens.
  const shoulder = [hip[0] + Math.sin(lean) * spineLength, hip[1] - Math.cos(lean) * spineLength + laughShake * 1.5];
  const back = [
    (hip[0] + shoulder[0]) / 2 - Math.cos(lean) * hunch,
    (hip[1] + shoulder[1]) / 2 - Math.sin(lean) * hunch,
  ];
  context.lineWidth = lerp(30, 22, evolve);
  context.beginPath();
  context.moveTo(hip[0], hip[1]);
  context.quadraticCurveTo(back[0], back[1], shoulder[0], shoulder[1]);
  context.stroke();

  // Neck and head; the laugh tilts the head back in short bursts.
  const neckLean = lerp(1.35, 0.15, evolve) - 0.3 * laugh * (0.5 + 0.5 * Math.sin(seconds * 17));
  const neckLength = 16 + headRadius;
  const head = [shoulder[0] + Math.sin(neckLean) * neckLength, shoulder[1] - Math.cos(neckLean) * neckLength];
  drawLine(context, 12, shoulder, head);
  context.beginPath();
  context.arc(head[0], head[1], headRadius, 0, Math.PI * 2);
  context.fill();
  // The ape has a snout that shrinks away.
  if (evolve < 0.95) {
    context.beginPath();
    context.arc(head[0] + headRadius * 0.85, head[1] + headRadius * 0.35, headRadius * 0.6 * (1 - evolve), 0, Math.PI * 2);
    context.fill();
  }
  const mouth = [head[0] + headRadius * 0.75, head[1] + headRadius * 0.45];

  // Arms: hands swing while walking, then move to the gun and the cigarette.
  const armTargets = [
    [shoulder[0] + 58, shoulder[1] - 16],
    mouth,
  ];
  const hands = [Math.PI, 0].map((offset, index) => {
    const swing = lerp(0.35, 0.05, evolve) - legSwing * 0.9 * Math.sin(phase + offset);
    const walkHand = [shoulder[0] + Math.sin(swing) * armLength, shoulder[1] + Math.cos(swing) * armLength];
    const hand = [lerp(walkHand[0], armTargets[index][0], laugh), lerp(walkHand[1], armTargets[index][1], laugh)];
    const elbow = solveJoint(shoulder, hand, armLength * 0.5, armLength * 0.5);
    drawLine(context, 11, shoulder, elbow, hand);
    return hand;
  });

  if (laugh <= 0) return;

  // Gun in the front hand: barrel forward and a little up, grip down.
  const gunHand = hands[0];
  drawLine(context, 8, gunHand, [gunHand[0] + 34 * laugh, gunHand[1] - 8 * laugh]);
  drawLine(context, 9, gunHand, [gunHand[0] - 4, gunHand[1] + 13 * laugh]);

  // Cigarette and rising smoke rings.
  const tip = [mouth[0] + 14, mouth[1] + 2];
  drawLine(context, 4, mouth, tip);
  context.lineWidth = 4;
  for (let puff = 0; puff < 4; puff += 1) {
    const share = (seconds * 0.5 + puff / 4) % 1;
    const radius = 3 + share * 9;
    context.globalAlpha = laugh * (1 - share);
    context.beginPath();
    context.arc(tip[0] + share * 26 + Math.sin(share * 9 + puff) * 5, tip[1] - share * 60, radius, 0, Math.PI * 2);
    context.stroke();
  }
  context.globalAlpha = laugh;

  // The laugh: three bouncing words over the head.
  context.font = LAUGH_FONT;
  ['HA', 'HA', 'HA'].forEach((word, index) => {
    const bounce = Math.abs(Math.sin(seconds * 12 + index * 1.3)) * 8;
    context.fillText(word, head[0] - 46 + index * 44, head[1] - 34 - bounce);
  });
  context.globalAlpha = 1;
}

/**
 * Put the evolution canvas into an element and animate it.
 * @param {HTMLElement | null} element
 * @param {boolean} reducedMotion true shows the final pose and does not move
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
    drawFrame(context, (now - startTime) / 1000, reducedMotion);
    if (!reducedMotion) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  return canvas;
}
