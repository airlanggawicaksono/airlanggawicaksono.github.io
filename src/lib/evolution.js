/**
 * Evolution animation drawn as a white silhouette on a small canvas, every frame.
 * With WebGL the box grid reads the canvas as a mask and draws the figure with glyphs;
 * without WebGL the canvas itself is shown.
 *
 * One cycle: a hairy ape knuckle-walks from left to right. While it walks, the fur fades,
 * the back straightens and the body turns into a cowboy with a hat, a long coat and boots.
 * At the end the cowboy stops, draws the gun from the holster, fires once, smokes and laughs.
 * The stride follows the distance walked, so the feet never slide on the ground.
 */

const WIDTH = 640;
const HEIGHT = 240;
/** Canvas y of the ground line. */
const GROUND = 226;
const WALK_SECONDS = 9;
const HOLD_SECONDS = 5;
const START_X = 80;
const END_X = 400;
/** Pixels walked per radian of the stride cycle. */
const STEP_PIXELS = 9;
const LAUGH_FONT = '400 20px "Press Start 2P"';

const lerp = (from, to, share) => from + (to - from) * share;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (value) => {
  const share = clamp(value, 0, 1);
  return share * share * (3 - 2 * share);
};
/** Ease that shoots a little past the target and settles back, for a fast gun draw. */
const easeOutBack = (value) => {
  const share = clamp(value, 0, 1) - 1;
  return 1 + 2.70158 * share * share * share + 1.70158 * share * share;
};
const mix = (from, to, share) => [lerp(from[0], to[0], share), lerp(from[1], to[1], share)];
const add = (point, offset) => [point[0] + offset[0], point[1] + offset[1]];

/**
 * Elbow or knee of a two-part limb from start to end.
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

/** Short hair strands along a body part, on one side, slanted backward. */
function fur(context, a, b, side, count, length) {
  if (length < 1) return;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const size = Math.hypot(dx, dy) || 1;
  const tangent = [dx / size, dy / size];
  const normal = [(-tangent[1]) * side, tangent[0] * side];
  context.lineWidth = 4;
  for (let index = 1; index <= count; index += 1) {
    const share = index / (count + 1);
    const base = [a[0] + dx * share, a[1] + dy * share];
    const strand = length * (0.65 + 0.35 * (((index * 37) % 10) / 10));
    context.beginPath();
    context.moveTo(base[0], base[1]);
    context.lineTo(base[0] + (normal[0] - tangent[0] * 0.5) * strand, base[1] + (normal[1] - tangent[1] * 0.5) * strand);
    context.stroke();
  }
}

/**
 * Draw one frame.
 * @param {CanvasRenderingContext2D} context
 * @param {number} seconds time since start
 * @param {boolean} isStill true for reduced motion: one final pose, no movement
 */
function drawFrame(context, seconds, isStill) {
  const cycle = isStill ? WALK_SECONDS + 2 : seconds % (WALK_SECONDS + HOLD_SECONDS);
  const walk = Math.min(1, cycle / WALK_SECONDS);
  const hold = Math.max(0, cycle - WALK_SECONDS);

  // How far each change has gone: body shape, fur, cowboy clothes, stop, gun draw, laugh.
  const evolve = smoothstep(walk * 1.05);
  const hair = 1 - smoothstep(walk / 0.55);
  const cowboy = smoothstep((walk - 0.62) / 0.3);
  const cigarette = smoothstep((walk - 0.8) / 0.15);
  const stop = smoothstep(hold / 0.35);
  const reach = smoothstep((hold - 0.15) / 0.3);
  const aim = hold > 0.45 ? easeOutBack((hold - 0.45) / 0.35) : 0;
  const gunOut = hold > 0.35 ? 1 : 0;
  const isFiring = hold > 0.95 && hold < 1.1;
  const laugh = smoothstep((hold - 1.2) / 0.4);
  const shake = laugh * Math.sin(seconds * 17);

  // The stride follows the distance, so the legs slow down when the walk slows down.
  const x = lerp(START_X, END_X, smoothstep(walk));
  const phase = (x - START_X) / STEP_PIXELS;

  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#ffffff';
  context.strokeStyle = '#ffffff';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(16, GROUND + 8);
  context.lineTo(WIDTH - 16, GROUND + 8);
  context.stroke();

  // Body measures change from ape to man.
  const legLength = lerp(58, 84, evolve);
  const kneeBend = lerp(0.7, 0.15, evolve);
  const walkSwing = lerp(0.5, 0.42, evolve) * (1 - stop);
  const spineLength = lerp(54, 70, evolve);
  const lean = lerp(1.1, 0.06, evolve) + 0.03 * Math.sin(phase * 2) * (1 - stop);
  const hunch = lerp(20, 3, evolve);
  const armLength = lerp(96, 66, evolve);
  const headRadius = lerp(16, 12, evolve);
  const furLength = hair * 12;

  // Legs relative to the hip. In the stop the feet open into a wide stance.
  const legs = [0, Math.PI].map((offset, index) => {
    const swing = walkSwing * Math.sin(phase + offset) + stop * (index === 0 ? 0.24 : -0.18);
    const lift = 0.5 * Math.max(0, Math.sin(phase + offset + Math.PI / 2)) * (1 - stop);
    const knee = [Math.sin(swing) * legLength * 0.5, Math.cos(swing) * legLength * 0.5];
    const shinAngle = swing - kneeBend - lift;
    const foot = [knee[0] + Math.sin(shinAngle) * legLength * 0.5, knee[1] + Math.cos(shinAngle) * legLength * 0.5];
    return { knee, foot };
  });
  const bob = 2 * Math.cos(phase * 2) * (1 - stop);
  const hip = [x, GROUND - 5 - Math.max(legs[0].foot[1], legs[1].foot[1]) - bob];
  legs.forEach(({ knee, foot }) => {
    const kneePoint = add(hip, knee);
    const footPoint = add(hip, foot);
    segment(context, hip, kneePoint, lerp(20, 17, evolve), lerp(15, 13, evolve));
    segment(context, kneePoint, footPoint, lerp(15, 13, evolve), lerp(11, 10, evolve));
    fur(context, hip, kneePoint, -1, 3, furLength);
    // Ape feet become cowboy boots with a heel.
    segment(context, footPoint, add(footPoint, [lerp(10, 18, cowboy), 2]), lerp(9, 12, cowboy), lerp(7, 9, cowboy));
    if (cowboy > 0) dot(context, add(footPoint, [-3, 5]), 5 * cowboy);
  });

  // Torso: a thick curve from the waist to the chest that straightens up.
  const shoulder = [hip[0] + Math.sin(lean) * spineLength, hip[1] - Math.cos(lean) * spineLength + shake * 1.5];
  const back = [
    (hip[0] + shoulder[0]) / 2 - Math.cos(lean) * hunch,
    (hip[1] + shoulder[1]) / 2 - Math.sin(lean) * hunch,
  ];
  const waistWidth = lerp(30, 22, evolve);
  const chestWidth = lerp(38, 30, evolve);
  let previous = hip;
  for (let index = 1; index <= 6; index += 1) {
    const share = index / 6;
    const point = [
      (1 - share) * (1 - share) * hip[0] + 2 * (1 - share) * share * back[0] + share * share * shoulder[0],
      (1 - share) * (1 - share) * hip[1] + 2 * (1 - share) * share * back[1] + share * share * shoulder[1],
    ];
    segment(context, previous, point, lerp(waistWidth, chestWidth, share - 1 / 6), lerp(waistWidth, chestWidth, share));
    fur(context, previous, point, -1, 2, furLength * 1.2);
    previous = point;
  }

  // Long coat: a back tail and a front flap that flutter while walking.
  if (cowboy > 0) {
    const flutter = Math.sin(phase) * (1 - stop);
    segment(context, add(hip, [-6, -12]), add(hip, [-24 - flutter * 6, 44 * cowboy]), 26 * cowboy, 6);
    segment(context, add(hip, [8, -8]), add(hip, [16 + flutter * 4, 36 * cowboy]), 16 * cowboy, 4);
  }

  // Neck and head; the laugh throws the head back in short bursts.
  const laughTilt = 0.35 * laugh * (0.5 + 0.5 * Math.sin(seconds * 16));
  const neckLean = lerp(1.3, 0.12, evolve) - laughTilt;
  const neckLength = lerp(10, 8, evolve) + headRadius;
  const head = [shoulder[0] + Math.sin(neckLean) * neckLength, shoulder[1] - Math.cos(neckLean) * neckLength];
  segment(context, shoulder, head, lerp(18, 11, evolve), lerp(16, 10, evolve));
  dot(context, head, headRadius);
  // The ape snout shrinks; a jaw grows for the man.
  dot(context, add(head, [headRadius * 0.85, headRadius * 0.3]), headRadius * 0.65 * (1 - evolve));
  dot(context, add(head, [headRadius * 0.3, headRadius * 0.6]), headRadius * 0.6 * evolve);
  fur(context, add(head, [-headRadius, 0]), add(head, [headRadius * 0.6, -headRadius]), -1, 3, furLength);
  const mouth = add(head, [headRadius * 0.85, headRadius * 0.45]);

  // Cowboy hat: a wide brim and a round crown, tipped forward a little.
  if (cowboy > 0) {
    const tilt = neckLean * 0.6 - 0.12;
    const brim = add(head, [0, -headRadius * 0.55]);
    context.beginPath();
    context.ellipse(brim[0], brim[1], headRadius * 2.1 * cowboy, headRadius * 0.32, tilt, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(brim[0], brim[1] - headRadius * 0.55, headRadius * 1.05 * cowboy, headRadius * 0.7 * cowboy, tilt, 0, Math.PI * 2);
    context.fill();
  }

  // Arms: they swing while walking. In the stop the front hand goes to the holster and draws;
  // the back hand rests on the belt.
  const holster = add(hip, [12, 8]);
  const hands = [Math.PI, 0].map((offset, index) => {
    const swing = lerp(0.35, 0.05, evolve) - walkSwing * 0.9 * Math.sin(phase + offset);
    const walkHand = [shoulder[0] + Math.sin(swing) * armLength, Math.min(GROUND - 4, shoulder[1] + Math.cos(swing) * armLength)];
    let hand;
    if (index === 0) {
      const aimPoint = add(shoulder, [armLength * 0.98, -6 - laugh * (8 + 5 * Math.sin(seconds * 16))]);
      hand = mix(mix(walkHand, holster, reach), aimPoint, aim);
    } else {
      hand = mix(walkHand, add(hip, [-14, -2]), stop);
    }
    const elbow = solveJoint(shoulder, hand, armLength * 0.5, armLength * 0.5);
    segment(context, shoulder, elbow, lerp(17, 12, evolve), lerp(14, 10, evolve));
    segment(context, elbow, hand, lerp(14, 10, evolve), lerp(11, 8, evolve));
    dot(context, hand, lerp(8, 6, evolve));
    fur(context, shoulder, elbow, -1, 3, furLength);
    fur(context, elbow, hand, -1, 3, furLength);
    return hand;
  });

  // The gun waits in the holster, then sits in the front hand pointing along the arm.
  if (cowboy > 0 && !gunOut) segment(context, holster, add(holster, [4, 14]), 9 * cowboy, 7 * cowboy);
  if (gunOut) {
    const gunHand = hands[0];
    const angle = Math.atan2(gunHand[1] - shoulder[1], gunHand[0] - shoulder[0]);
    const forward = [Math.cos(angle), Math.sin(angle)];
    const down = [-forward[1], forward[0]];
    const muzzle = add(gunHand, [forward[0] * 32, forward[1] * 32]);
    segment(context, gunHand, muzzle, 9, 6);
    dot(context, add(gunHand, [forward[0] * 8, forward[1] * 8]), 6);
    segment(context, gunHand, add(gunHand, [down[0] * 13 - forward[0] * 4, down[1] * 13 - forward[1] * 4]), 9, 8);
    if (isFiring) {
      context.lineWidth = 4;
      for (let ray = 0; ray < 6; ray += 1) {
        const rayAngle = angle + ((ray - 2.5) * Math.PI) / 7;
        context.beginPath();
        context.moveTo(muzzle[0], muzzle[1]);
        context.lineTo(muzzle[0] + Math.cos(rayAngle) * 16, muzzle[1] + Math.sin(rayAngle) * 16);
        context.stroke();
      }
    }
  }

  // Cigarette and rising smoke rings.
  if (cigarette > 0) {
    const tip = add(mouth, [14 * cigarette, -3 * cigarette]);
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(mouth[0], mouth[1]);
    context.lineTo(tip[0], tip[1]);
    context.stroke();
    for (let puff = 0; puff < 4; puff += 1) {
      const share = (seconds * 0.5 + puff / 4) % 1;
      context.globalAlpha = cigarette * (1 - share);
      context.beginPath();
      context.arc(tip[0] + share * 22 + Math.sin(share * 9 + puff) * 5, tip[1] - share * 56, 3 + share * 8, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  // The laugh: three bouncing words up and left of the head.
  if (laugh > 0) {
    context.globalAlpha = laugh;
    context.font = LAUGH_FONT;
    ['HA', 'HA', 'HA'].forEach((word, index) => {
      const bounce = Math.abs(Math.sin(seconds * 12 + index * 1.3)) * 8;
      context.fillText(word, head[0] - 190 + index * 48, head[1] - 4 - bounce);
    });
    context.globalAlpha = 1;
  }
}

/**
 * Put the evolution canvas into an element and animate it.
 * @param {HTMLElement | null} element
 * @param {boolean} reducedMotion true shows one final pose and does not move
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
