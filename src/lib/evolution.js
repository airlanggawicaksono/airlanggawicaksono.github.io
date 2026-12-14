/**
 * Evolution animation drawn as a white silhouette on a small canvas, every frame.
 * With WebGL the box grid reads the canvas as a mask and draws the figures with glyphs;
 * without WebGL the canvas itself is shown.
 *
 * One figure: a hairy ape knuckle-walks in from the left, stands up and jogs, turns into a cowboy,
 * stops, draws, fires, smokes and laughs. A horse gallops in, the cowboy jumps on it and rides
 * into the screen toward the horizon, getting smaller. A new ape starts every PERIOD seconds,
 * while the last rider is still far away, so the loop never jumps back.
 */

const WIDTH = 640;
const HEIGHT = 240;
/** Canvas y of the ground line. */
const GROUND = 226;
/** A new figure starts every PERIOD seconds; one figure lasts TOTAL seconds, so the rider and the next ape overlap. */
const PERIOD = 10;
const TOTAL = 14;
const START_X = -60;
const STOP_X = 330;
/** The walk and the jog end here; the stride follows the distance, so the feet never slide. */
const WALK_END = 6;
const STEP_PIXELS = 11;
const HORSE_X = 230;
const HORSE_ARRIVE = 7.2;
const MOUNT_START = 8.8;
const RIDE_START = 9.25;
/** Point on the horizon where the rider disappears. */
const VANISHING_POINT = [470, 58];
/** Depth at the end of the ride; the drawing scale is 1 / depth. */
const FAR_DEPTH = 17;
const GALLOP_PER_SECOND = 13;
/** Pose shown with reduced motion: the cowboy next to the horse. */
const STILL_TIME = 8.6;
const LAUGH_FONT = '400 20px "Press Start 2P"';
const SHOUT_FONT = '400 18px "Press Start 2P"';

const lerp = (from, to, share) => from + (to - from) * share;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (value) => {
  const share = clamp(value, 0, 1);
  return share * share * (3 - 2 * share);
};
const easeOutCubic = (value) => 1 - (1 - clamp(value, 0, 1)) ** 3;
/** Ease that shoots a little past the target and settles back, for a fast gun draw. */
const easeOutBack = (value) => {
  const share = clamp(value, 0, 1) - 1;
  return 1 + 2.70158 * share * share * share + 1.70158 * share * share;
};
const mix = (from, to, share) => [lerp(from[0], to[0], share), lerp(from[1], to[1], share)];
const add = (point, offset) => [point[0] + offset[0], point[1] + offset[1]];

/** Elbow or knee of a two-part limb from start to end. */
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
  const normal = [-tangent[1] * side, tangent[0] * side];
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

/** Cowboy hat: a wide brim and a round crown. */
function hat(context, head, headRadius, tilt, grow) {
  const brim = add(head, [0, -headRadius * 0.55]);
  context.beginPath();
  context.ellipse(brim[0], brim[1], headRadius * 2.1 * grow, headRadius * 0.32, tilt, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.ellipse(brim[0], brim[1] - headRadius * 0.55, headRadius * 1.05 * grow, headRadius * 0.7 * grow, tilt, 0, Math.PI * 2);
  context.fill();
}

/**
 * The figure on foot, from ape to cowboy. offset moves the whole figure (used for the jump onto the horse).
 * @param {CanvasRenderingContext2D} context
 * @param {number} time seconds since this figure started
 * @param {number} seconds clock for the small repeating motions
 * @param {number[]} offset
 */
function drawWalker(context, time, seconds, offset) {
  const pose = Math.min(time, MOUNT_START);
  const x = lerp(START_X, STOP_X, smoothstep(pose / WALK_END));
  const phase = (x - START_X) / STEP_PIXELS;

  // How far each change has gone.
  const evolve = smoothstep(pose / 5.2);
  const hair = 1 - smoothstep(pose / 3.2);
  const stop = smoothstep((pose - 5.5) / 0.6);
  const jog = smoothstep((pose - 2.6) / 1.2) * (1 - stop);
  const cowboy = smoothstep((pose - 4.4) / 1.3);
  const cigarette = smoothstep((pose - 5.2) / 0.6);
  const hold = Math.max(0, pose - WALK_END);
  const reach = smoothstep((hold - 0.1) / 0.3);
  const aim = hold > 0.4 ? easeOutBack((hold - 0.4) / 0.35) : 0;
  const gunOut = hold > 0.3;
  const isFiring = hold > 0.9 && hold < 1.05;
  const laugh = time < MOUNT_START ? smoothstep((hold - 1.2) / 0.4) : 0;
  const shake = laugh * Math.sin(seconds * 17);

  context.save();
  context.translate(offset[0], offset[1]);

  // Body measures change from ape to man; the jog swings the legs further and lifts the knees.
  const legLength = lerp(58, 84, evolve);
  const kneeBend = lerp(0.7, 0.15, evolve);
  const legSwing = lerp(lerp(0.5, 0.42, evolve), 0.72, jog) * (1 - stop);
  const kneeLift = lerp(0.5, 1.25, jog);
  const spineLength = lerp(54, 70, evolve);
  const lean = lerp(1.1, 0.06, evolve) + 0.14 * jog + 0.03 * Math.sin(phase * 2) * (1 - stop);
  const hunch = lerp(20, 3, evolve);
  const armLength = lerp(96, 66, evolve);
  const headRadius = lerp(16, 12, evolve);
  const furLength = hair * 12;

  // Legs relative to the hip. In the stop the feet open into a wide stance.
  const legs = [0, Math.PI].map((legOffset, index) => {
    const swing = legSwing * Math.sin(phase + legOffset) + stop * (index === 0 ? 0.24 : -0.18);
    const lift = kneeLift * Math.max(0, Math.sin(phase + legOffset + Math.PI / 2)) * (1 - stop);
    const knee = [Math.sin(swing) * legLength * 0.5, Math.cos(swing) * legLength * 0.5];
    const shinAngle = swing - kneeBend - lift;
    const foot = [knee[0] + Math.sin(shinAngle) * legLength * 0.5, knee[1] + Math.cos(shinAngle) * legLength * 0.5];
    return { knee, foot };
  });
  const bob = lerp(2, 5, jog) * Math.cos(phase * 2) * (1 - stop);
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

  // Long coat: a back tail and a front flap that flutter while moving.
  if (cowboy > 0) {
    const flutter = Math.sin(phase) * (1 - stop);
    segment(context, add(hip, [-6, -12]), add(hip, [-24 - flutter * 6 - jog * 8, 44 * cowboy]), 26 * cowboy, 6);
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
  if (cowboy > 0) hat(context, head, headRadius, neckLean * 0.6 - 0.12, cowboy);

  // Arms: they swing while walking, pump bent while jogging, then draw the gun and rest on the belt.
  const holster = add(hip, [12, 8]);
  const hands = [Math.PI, 0].map((armOffset, index) => {
    const swing = lerp(0.35, 0.05, evolve) - legSwing * 0.9 * Math.sin(phase + armOffset);
    const walkHand = [shoulder[0] + Math.sin(swing) * armLength, Math.min(GROUND - 4, shoulder[1] + Math.cos(swing) * armLength)];
    const pump = -0.3 - 0.9 * Math.sin(phase + armOffset);
    const jogHand = [shoulder[0] + Math.sin(-pump) * armLength * 0.62, shoulder[1] + Math.cos(pump) * armLength * 0.62];
    const moveHand = mix(walkHand, jogHand, jog);
    let hand;
    if (index === 0) {
      const aimPoint = add(shoulder, [armLength * 0.98, -6 - laugh * (8 + 5 * Math.sin(seconds * 16))]);
      hand = mix(mix(moveHand, holster, reach), aimPoint, aim);
    } else {
      hand = mix(moveHand, add(hip, [-14, -2]), stop);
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
    if (isFiring) flash(context, muzzle, angle);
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

  // The laugh: three bouncing words left of the head.
  if (laugh > 0) {
    context.globalAlpha = laugh;
    context.font = LAUGH_FONT;
    ['HA', 'HA', 'HA'].forEach((word, index) => {
      const bounce = Math.abs(Math.sin(seconds * 12 + index * 1.3)) * 8;
      context.fillText(word, head[0] - 190 + index * 48, head[1] - 4 - bounce);
    });
    context.globalAlpha = 1;
  }
  context.restore();
}

/** Rays around a gun muzzle for one shot. */
function flash(context, muzzle, angle) {
  context.lineWidth = 4;
  for (let ray = 0; ray < 6; ray += 1) {
    const rayAngle = angle + ((ray - 2.5) * Math.PI) / 7;
    context.beginPath();
    context.moveTo(muzzle[0], muzzle[1]);
    context.lineTo(muzzle[0] + Math.cos(rayAngle) * 16, muzzle[1] + Math.sin(rayAngle) * 16);
    context.stroke();
  }
}

/**
 * A galloping horse, with or without the cowboy, drawn around a ground point and scaled for distance.
 * @param {CanvasRenderingContext2D} context
 * @param {number[]} anchor canvas point on the ground under the middle of the horse
 * @param {number} scale 1 near, smaller far away
 * @param {number} gallop leg cycle in radians
 * @param {number} moving 0 standing still, 1 full gallop
 * @param {boolean} hasRider
 * @param {number} rideTime seconds since the ride started
 * @param {number} seconds clock for the small repeating motions
 */
function drawHorse(context, anchor, scale, gallop, moving, hasRider, rideTime, seconds) {
  context.save();
  context.translate(anchor[0], anchor[1]);
  context.scale(scale, scale);

  const bob = -5 * Math.abs(Math.sin(gallop)) * moving;
  const nod = 4 * Math.sin(gallop) * moving;

  // Legs: the front pair and the back pair move half a cycle apart; lower legs fold while lifted.
  [
    [[30, -50], 0, 1],
    [[22, -50], 0.6, 1],
    [[-32, -50], Math.PI, 0.6],
    [[-40, -50], Math.PI + 0.6, 0.6],
  ].forEach(([hipPoint, legOffset, foldShare]) => {
    const hip = add(hipPoint, [0, bob]);
    const angle = 0.55 * Math.sin(gallop + legOffset) * moving;
    const fold = 1.1 * Math.max(0, Math.sin(gallop + legOffset + Math.PI / 2)) * moving * foldShare;
    const knee = add(hip, [Math.sin(angle) * 26, Math.cos(angle) * 26]);
    const hoof = add(knee, [Math.sin(angle - fold) * 26, Math.cos(angle - fold) * 26]);
    segment(context, hip, knee, 12, 9);
    segment(context, knee, hoof, 8, 6);
    dot(context, hoof, 5);
  });

  // Body, chest, rump, neck, head, ear, mane and tail.
  context.beginPath();
  context.ellipse(0, -64 + bob, 48, 19, 0, 0, Math.PI * 2);
  context.fill();
  dot(context, [36, -64 + bob], 18);
  dot(context, [-36, -62 + bob], 19);
  const neckTop = [60, -106 + bob + nod];
  segment(context, [36, -72 + bob], neckTop, 22, 13);
  segment(context, neckTop, [84, -94 + bob + nod], 15, 9);
  segment(context, add(neckTop, [-2, -4]), add(neckTop, [-5, -16]), 6, 2);
  fur(context, [36, -76 + bob], neckTop, -1, 4, 9);
  segment(context, [-48, -70 + bob], [-72, -48 + bob + 6 * Math.sin(gallop)], 11, 4);

  if (hasRider) {
    const flutter = Math.sin(gallop * 2) * moving;
    const hip = [-4, -84 + bob];
    const shoulder = [2, -126 + bob];
    const knee = [14, -72 + bob];
    const boot = [12, -46 + bob];
    segment(context, hip, knee, 17, 14);
    segment(context, knee, boot, 13, 10);
    segment(context, boot, add(boot, [12, 0]), 10, 8);
    segment(context, add(hip, [-4, -8]), add(hip, [-28, 14 + flutter * 6]), 18, 5);
    segment(context, hip, shoulder, 22, 28);
    const head = [6, -142 + bob];
    segment(context, shoulder, head, 11, 10);
    dot(context, head, 11);
    dot(context, add(head, [4, 7]), 7);
    hat(context, head, 11, -0.1, 1);
    // One hand holds the reins; the other waves the gun in the air.
    const reinsHand = [30, -100 + bob + nod * 0.5];
    const reinsElbow = solveJoint(shoulder, reinsHand, 20, 20);
    segment(context, shoulder, reinsElbow, 12, 10);
    segment(context, reinsElbow, reinsHand, 10, 8);
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(reinsHand[0], reinsHand[1]);
    context.lineTo(70, -100 + bob + nod);
    context.stroke();
    const gunHand = [-8 + 6 * Math.sin(seconds * 6), -164 + bob];
    const gunElbow = solveJoint(shoulder, gunHand, 22, 22);
    segment(context, shoulder, gunElbow, 12, 10);
    segment(context, gunElbow, gunHand, 10, 8);
    const muzzle = add(gunHand, [6, -24]);
    segment(context, gunHand, muzzle, 8, 6);
    if (rideTime > 0.35 && rideTime < 0.47) flash(context, muzzle, -Math.PI / 2 + 0.25);
    if (rideTime > 0.2 && rideTime < 2.6) {
      context.font = SHOUT_FONT;
      context.fillText('YEEHAW', -54, -196 + bob);
    }
  }
  context.restore();
}

/**
 * Draw one figure at its own time: on foot, the horse arriving, the jump and the ride into the distance.
 * @param {CanvasRenderingContext2D} context
 * @param {number} time seconds since this figure started, 0 to TOTAL
 * @param {number} seconds clock for the small repeating motions
 */
function drawFigure(context, time, seconds) {
  if (time < RIDE_START) {
    if (time >= HORSE_ARRIVE) {
      const arrive = (time - HORSE_ARRIVE) / (MOUNT_START - HORSE_ARRIVE);
      const horseX = lerp(-120, HORSE_X, easeOutCubic(arrive));
      const moving = 1 - smoothstep((time - 8.1) / 0.7);
      drawHorse(context, [horseX, GROUND], 1, horseX / 14, moving, false, 0, seconds);
    }
    // The jump onto the horse: up in an arc and over to the saddle.
    const jump = smoothstep((time - MOUNT_START) / (RIDE_START - MOUNT_START));
    const offset = [lerp(0, HORSE_X - STOP_X, jump), 6 * jump - 44 * Math.sin(Math.PI * jump)];
    drawWalker(context, time, seconds, offset);
    return;
  }
  // Ride into the screen: true perspective, the drawing scale is 1 / depth toward the vanishing point.
  const ride = clamp((time - RIDE_START) / (TOTAL - RIDE_START), 0, 1);
  const depth = 1 + (FAR_DEPTH - 1) * ride ** 1.7;
  const scale = 1 / depth;
  const anchor = mix(VANISHING_POINT, [HORSE_X, GROUND], scale);
  const gallop = HORSE_X / 14 + (time - RIDE_START) * GALLOP_PER_SECOND;
  context.globalAlpha = 1 - smoothstep((ride - 0.85) / 0.15);
  drawHorse(context, anchor, scale, gallop, smoothstep((time - RIDE_START) / 0.4), true, time - RIDE_START, seconds);
  context.globalAlpha = 1;
}

/**
 * Draw one frame: the ground, the horizon, the last rider far away and the current figure.
 * @param {CanvasRenderingContext2D} context
 * @param {number} seconds time since start
 * @param {boolean} isStill true for reduced motion: one pose, no movement
 */
function drawFrame(context, seconds, isStill) {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#ffffff';
  context.strokeStyle = '#ffffff';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(16, GROUND + 8);
  context.lineTo(WIDTH - 16, GROUND + 8);
  context.moveTo(VANISHING_POINT[0] - 70, VANISHING_POINT[1]);
  context.lineTo(VANISHING_POINT[0] + 90, VANISHING_POINT[1]);
  context.stroke();

  if (isStill) {
    drawFigure(context, STILL_TIME, STILL_TIME);
    return;
  }
  const time = seconds % PERIOD;
  // The rider of the last figure is still on the way to the horizon while the next ape walks in.
  if (seconds >= PERIOD && time + PERIOD < TOTAL) drawFigure(context, time + PERIOD, seconds);
  drawFigure(context, time, seconds);
}

/**
 * Put the evolution canvas into an element and animate it.
 * @param {HTMLElement | null} element
 * @param {boolean} reducedMotion true shows one pose and does not move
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
