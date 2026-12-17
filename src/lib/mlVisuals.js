/**
 * Small machine learning visuals made of ASCII characters, for the empty side of each CV section.
 * Each visual is a grid of characters redrawn about 12 times per second, only while it is on screen.
 * Kinds, one per section so no two look alike:
 * gradient (3D loss surface with floor contours, gradient descent and its update rule), arcs (attention between words),
 * surface (a turning 3D loss surface with a saddle and two minima), embedding (points of three languages)
 * and hessian (curvature matrix).
 */

/** Characters from light to dense; a weight 0..1 picks one. */
const RAMP = ' .-=+*#%@';
const CELL_WIDTH = 10;
const ROW_HEIGHT = 13;
const FONT_SIZE = 9;
const FRAME_MS = 80;
/** Colors of the characters: plain white, and red for the part each visual is about (gradient, minima, negative curvature). */
const COLORS = { white: '255, 255, 255', red: '255, 64, 64' };

/** Gradient descent: one run lasts DESCENT_SECONDS, then a new run starts from another point. */
const DESCENT_SECONDS = 7;
const DESCENT_STEPS_PER_SECOND = 7;
/** Learning rate of each run, in turn; a large rate makes the path overshoot and zigzag. */
const DESCENT_RATES = [0.08, 0.15, 0.3];
const DESCENT_STARTS = [[-1.7, -1.5], [1.7, 1.5], [-0.3, 1.8], [1.6, -1.7]];
const DESCENT_SPAN = 2;
/** Height of the floor with the contour lines, under the surface. */
const DESCENT_FLOOR = -1.5;
/** The surface is drawn flatter than the loss, so it and the floor fit the box. */
const DESCENT_Z_SCALE = 0.7;
/** Parameters shown in the Hessian matrix. */
const HESSIAN_SIZE = 7;

const DEFAULT_TOKENS = {
  gradient: [],
  arcs: ['apa', 'kabar', 'how', 'are', 'you', 'wie', 'gehts'],
  surface: [],
  embedding: [],
  hessian: [],
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (value) => {
  const share = clamp(value, 0, 1);
  return share * share * (3 - 2 * share);
};
/** Repeatable noise 0..1 for a number. */
const noise = (value) => {
  const x = Math.sin(value * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const rampChar = (weight) => RAMP[Math.round(clamp(weight, 0, 1) * (RAMP.length - 1))];

function softmax(scores) {
  const highest = Math.max(...scores);
  const exponents = scores.map((score) => Math.exp(score - highest));
  const sum = exponents.reduce((total, value) => total + value, 0);
  return exponents.map((value) => value / sum);
}

/** An empty character grid with a brightness 0..1 per character. */
function createScreen(columns, rows) {
  return {
    columns,
    rows,
    chars: Array.from({ length: rows }, () => Array(columns).fill(' ')),
    tones: Array.from({ length: rows }, () => Array(columns).fill(0)),
    colors: Array.from({ length: rows }, () => Array(columns).fill('white')),
  };
}

function put(screen, x, y, char, tone, color = 'white') {
  const column = Math.round(x);
  const row = Math.round(y);
  if (column < 0 || row < 0 || column >= screen.columns || row >= screen.rows) return;
  screen.chars[row][column] = char;
  screen.tones[row][column] = tone;
  screen.colors[row][column] = color;
}

function write(screen, x, y, text, tone, color = 'white') {
  [...text].forEach((char, index) => put(screen, x + index, y, char, tone, color));
}

/** Non-convex loss for the descent visual: a bump in the middle, two basins and a bowl around them. */
function descentLoss(x, y) {
  return 0.22 * (x * x + y * y)
    + 0.9 * Math.exp(-(x * x + y * y) / 0.35)
    - 1.1 * Math.exp(-((x - 1) ** 2 + (y + 0.7) ** 2) / 0.4)
    - 0.75 * Math.exp(-((x + 1) ** 2 + (y - 0.8) ** 2) / 0.35);
}

function descentGradient(x, y) {
  const step = 0.001;
  return [
    (descentLoss(x + step, y) - descentLoss(x - step, y)) / (2 * step),
    (descentLoss(x, y + step) - descentLoss(x, y - step)) / (2 * step),
  ];
}

/** Camera for the small 3D visuals: turn by yaw, tilt by pitch. Returns column, row and closeness. */
function createCamera(screen, yaw, pitch, span, centerRow) {
  const scaleX = (screen.columns - 2) / (2 * span);
  const scaleY = (scaleX * CELL_WIDTH) / ROW_HEIGHT;
  const center = [screen.columns / 2, centerRow];
  return (x, y, z) => {
    const turnedX = x * Math.cos(yaw) - y * Math.sin(yaw);
    const turnedY = x * Math.sin(yaw) + y * Math.cos(yaw);
    const up = z * Math.cos(pitch) + turnedY * Math.sin(pitch);
    const near = -turnedY * Math.cos(pitch) + z * Math.sin(pitch);
    return [center[0] + turnedX * scaleX, center[1] - up * scaleY, near];
  };
}

const createDepth = (screen) => Array.from({ length: screen.rows }, () => Array(screen.columns).fill(-Infinity));

/** Put a character only where nothing closer to the camera is drawn yet. */
function plotNearest(screen, depth, [column, row, near], char, tone, color = 'white') {
  const cellColumn = Math.round(column);
  const cellRow = Math.round(row);
  if (cellRow < 0 || cellRow >= screen.rows || cellColumn < 0 || cellColumn >= screen.columns) return;
  if (near <= depth[cellRow][cellColumn]) return;
  depth[cellRow][cellColumn] = near;
  put(screen, cellColumn, cellRow, char, tone, color);
}

const formatPair = ([x, y]) => `(${x.toFixed(2)}, ${y.toFixed(2)})`;
/** Arrow character for a direction on screen; rows are taller than columns. */
const arrowChar = (dx, dy) => {
  if (Math.abs(dx) * CELL_WIDTH > Math.abs(dy) * ROW_HEIGHT) return dx > 0 ? '>' : '<';
  return dy > 0 ? 'v' : '^';
};

/**
 * Gradient descent on a 3D loss surface: contour lines on the floor, a wireframe surface above,
 * the path with an arrow at its head, and the update rule with the numbers of the current step.
 */
function drawGradient(screen, seconds) {
  const textRows = 4;
  const camera = createCamera(screen, 0.65 + 0.2 * Math.sin(seconds * 0.15), 0.35, 3.2, textRows + (screen.rows - textRows - 2) / 2);
  const depth = createDepth(screen);
  const surfacePoint = (x, y) => camera(x, y, descentLoss(x, y) * DESCENT_Z_SCALE);

  // Contour lines on the floor.
  const grid = 24;
  for (let row = 0; row <= grid * 2; row += 1) {
    for (let column = 0; column <= grid * 2; column += 1) {
      const x = (column / grid - 1) * DESCENT_SPAN;
      const y = (row / grid - 1) * DESCENT_SPAN;
      const level = (descentLoss(x, y) + 1) * 4;
      if (level - Math.floor(level) < 0.16) plotNearest(screen, depth, camera(x, y, DESCENT_FLOOR), '.', 0.3);
    }
  }

  // Wireframe surface: low parts light characters, high parts dense ones.
  const lines = 11;
  const samples = 80;
  for (let line = 0; line < lines; line += 1) {
    const share = (line / (lines - 1)) * 2 - 1;
    for (let sample = 0; sample <= samples; sample += 1) {
      const along = (sample / samples) * 2 - 1;
      [[along * DESCENT_SPAN, share * DESCENT_SPAN], [share * DESCENT_SPAN, along * DESCENT_SPAN]].forEach(([x, y]) => {
        const level = clamp((descentLoss(x, y) + 0.8) / 2.6, 0, 1);
        plotNearest(screen, depth, surfacePoint(x, y), level < 0.2 ? '.' : level < 0.4 ? '-' : level < 0.65 ? '=' : '#', 0.3 + 0.4 * level);
      });
    }
  }

  // Plain gradient descent, the same rule as the formula: theta(t+1) = theta(t) - eta * grad F(theta(t)).
  const run = Math.floor(seconds / DESCENT_SECONDS);
  const rate = DESCENT_RATES[run % DESCENT_RATES.length];
  const steps = Math.floor((seconds % DESCENT_SECONDS) * DESCENT_STEPS_PER_SECOND);
  let theta = DESCENT_STARTS[run % DESCENT_STARTS.length];
  let previous = theta;
  const path = [theta];
  for (let step = 0; step < steps; step += 1) {
    const slope = descentGradient(theta[0], theta[1]);
    previous = theta;
    theta = [clamp(theta[0] - rate * slope[0], -DESCENT_SPAN, DESCENT_SPAN), clamp(theta[1] - rate * slope[1], -DESCENT_SPAN, DESCENT_SPAN)];
    path.push(theta);
  }

  // Shadow of the path on the floor, the path on the surface, then the arrow at its head.
  // The path and the gradient are red, so they stand out from the white surface.
  path.forEach(([x, y]) => {
    const [column, row] = camera(x, y, DESCENT_FLOOR);
    put(screen, column, row, '+', 0.6, 'red');
  });
  path.forEach(([x, y]) => {
    const [column, row] = surfacePoint(x, y);
    put(screen, column, row, 'o', 0.95, 'red');
  });
  const [headColumn, headRow] = surfacePoint(theta[0], theta[1]);
  const [backColumn, backRow] = surfacePoint(previous[0], previous[1]);
  put(screen, headColumn, headRow, steps > 0 ? arrowChar(headColumn - backColumn, headRow - backRow) : '@', 1, 'red');

  // The update rule and the numbers of the current step; the gradient term is red like the path.
  const slope = descentGradient(previous[0], previous[1]);
  write(screen, 0, 0, 'θ(t+1) = θ(t) - η', 1);
  write(screen, 17, 0, '∇F(θ(t))', 1, 'red');
  write(screen, 0, 1, `θ(t)   ${formatPair(previous)}`, 0.8);
  write(screen, 0, 2, `∇F     ${formatPair(slope)}`, 1, 'red');
  write(screen, 0, 3, `η ${rate.toFixed(2)}  t ${steps}  F ${descentLoss(theta[0], theta[1]).toFixed(3)}`, 0.8);
  write(screen, 0, screen.rows - 1, 'gradient descent', 0.5);
}

/** Attention from one word to all others, drawn as arcs; the query word moves along the sentence. */
function drawArcs(screen, seconds, words) {
  const count = words.length;
  const total = words.reduce((sum, word) => sum + word.length, 0) + 2 * (count - 1);
  const base = screen.rows - 2;
  let x = Math.max(0, Math.floor((screen.columns - total) / 2));
  const starts = words.map((word) => {
    const start = x;
    x += word.length + 2;
    return start;
  });
  const centers = words.map((word, index) => starts[index] + (word.length - 1) / 2);
  const query = Math.floor(seconds * 0.7) % count;
  const others = words.map((_, index) => index).filter((index) => index !== query);
  const weights = softmax(others.map((index) => 1.5 * Math.cos(query * 1.3 + index * 2.1 + seconds) - 0.15 * Math.abs(query - index)));
  const top = Math.max(...weights);
  const strength = new Map(others.map((index, position) => [index, weights[position] / top]));

  others.forEach((index) => {
    const share = strength.get(index);
    const dx = centers[index] - centers[query];
    const height = Math.min(base - 2, Math.abs(dx) * 0.35 + 1);
    const steps = Math.ceil(Math.abs(dx) * 2) + 2;
    const char = share > 0.66 ? '*' : share > 0.33 ? '+' : '.';
    // The strongest attention arc is red.
    const color = share > 0.99 ? 'red' : 'white';
    for (let step = 0; step <= steps; step += 1) {
      const along = step / steps;
      put(screen, centers[query] + dx * along, base - 1 - Math.sin(Math.PI * along) * height, char, 0.35 + 0.65 * share, color);
    }
  });
  words.forEach((word, index) => {
    const tone = index === query ? 1 : 0.4 + 0.5 * (strength.get(index) ?? 0);
    write(screen, starts[index], base, word, tone);
  });
  put(screen, centers[query], base + 1, '^', 1, 'red');
  write(screen, 0, 0, 'token attention', 0.5);
}

/**
 * 3D loss surface z = x^4/4 - x^2/2 + y^2/2 + 0.15x: a saddle between a local and a global minimum.
 * The gradient in x is x^3 - x + 0.15; its three roots are the global minimum, the saddle and the local minimum.
 */
const surfaceHeight = (x, y) => x ** 4 / 4 - x ** 2 / 2 + y ** 2 / 2 + 0.15 * x;
const surfaceGradient = (x, y) => [x ** 3 - x + 0.15, y];

/** Root of x^3 - x + 0.15 near a start value, by Newton steps. */
function surfaceRoot(start) {
  let x = start;
  for (let step = 0; step < 30; step += 1) x -= (x ** 3 - x + 0.15) / (3 * x * x - 1);
  return x;
}
const SURFACE_POINTS = [
  { label: 'global min', x: surfaceRoot(-1.1) },
  { label: 'saddle', x: surfaceRoot(0.15) },
  { label: 'local min', x: surfaceRoot(0.9) },
];
/** Start points of the optimizer; they take turns, so it reaches both minima and passes the saddle. */
const SURFACE_STARTS = [[0.25, 1.4], [0.02, -1.4], [1.7, 1.2], [-1.7, -1.1]];
const SURFACE_RUN_SECONDS = 8;
const SURFACE_SPAN = [1.8, 1.5];
/** Camera tilt down onto the surface, in radians. */
const SURFACE_PITCH = 0.6;

/** A wireframe loss surface that turns slowly, with a ball that rolls down by gradient descent with momentum. */
function drawSurface(screen, seconds) {
  const yaw = seconds * 0.25;
  const height = screen.rows - 2;
  const scaleX = (screen.columns - 2) / (2 * 2.3);
  const scaleY = (scaleX * CELL_WIDTH) / ROW_HEIGHT;
  const center = [screen.columns / 2, height * 0.62];
  const depth = Array.from({ length: screen.rows }, () => Array(screen.columns).fill(-Infinity));

  /** Screen column, row and closeness of a surface point. */
  const project = (x, y, z) => {
    const turnedX = x * Math.cos(yaw) - y * Math.sin(yaw);
    const turnedY = x * Math.sin(yaw) + y * Math.cos(yaw);
    const up = z * 0.8 * Math.cos(SURFACE_PITCH) + turnedY * Math.sin(SURFACE_PITCH);
    const near = -turnedY * Math.cos(SURFACE_PITCH) + z * 0.8 * Math.sin(SURFACE_PITCH);
    return [center[0] + turnedX * scaleX, center[1] - up * scaleY, near];
  };
  /** Put a character only if it is closer to the camera than what is already there. */
  const plot = (x, y, char, tone) => {
    const z = surfaceHeight(x, y);
    const [column, row, near] = project(x, y, z);
    const cellColumn = Math.round(column);
    const cellRow = Math.round(row);
    if (cellRow < 0 || cellRow >= height || cellColumn < 0 || cellColumn >= screen.columns) return;
    if (near <= depth[cellRow][cellColumn]) return;
    depth[cellRow][cellColumn] = near;
    put(screen, cellColumn, cellRow, char, tone);
  };

  // Wireframe: lines along x and along y; low parts use light characters, high parts dense ones.
  const lines = 9;
  const samples = 70;
  for (let line = 0; line < lines; line += 1) {
    const share = line / (lines - 1);
    for (let sample = 0; sample <= samples; sample += 1) {
      const along = (sample / samples) * 2 - 1;
      [
        [along * SURFACE_SPAN[0], (share * 2 - 1) * SURFACE_SPAN[1]],
        [(share * 2 - 1) * SURFACE_SPAN[0], along * SURFACE_SPAN[1]],
      ].forEach(([x, y]) => {
        const z = surfaceHeight(x, y);
        const level = clamp((z + 0.4) / 2.6, 0, 1);
        plot(x, y, level < 0.15 ? '.' : level < 0.35 ? '-' : level < 0.6 ? '=' : '#', 0.25 + 0.45 * level);
      });
    }
  }

  // Labels for the saddle and the two minima, in red. The saddle label sits below its point,
  // the minimum labels above theirs, so the saddle label and the local minimum label never touch.
  SURFACE_POINTS.forEach((point) => {
    const [column, row] = project(point.x, 0, surfaceHeight(point.x, 0));
    put(screen, column, row, 'x', 1, 'red');
    const labelRow = point.label === 'saddle' ? row + 1 : row - 1;
    write(screen, column - Math.floor(point.label.length / 2), labelRow, point.label, 1, 'red');
  });

  // The optimizer: gradient descent with momentum from the start point of this run.
  const run = Math.floor(seconds / SURFACE_RUN_SECONDS);
  const steps = Math.floor((seconds % SURFACE_RUN_SECONDS) * 8);
  let position = SURFACE_STARTS[run % SURFACE_STARTS.length];
  let velocity = [0, 0];
  const path = [position];
  for (let step = 0; step < steps; step += 1) {
    const slope = surfaceGradient(position[0], position[1]);
    velocity = [0.85 * velocity[0] - 0.05 * slope[0], 0.85 * velocity[1] - 0.05 * slope[1]];
    position = [position[0] + velocity[0], position[1] + velocity[1]];
    path.push(position);
  }
  path.forEach(([x, y]) => {
    const [column, row] = project(x, y, surfaceHeight(x, y));
    put(screen, column, row, 'o', 0.85, 'red');
  });
  const [ballColumn, ballRow] = project(position[0], position[1], surfaceHeight(position[0], position[1]));
  put(screen, ballColumn, ballRow, '@', 1, 'red');

  const slope = surfaceGradient(position[0], position[1]);
  write(screen, 0, screen.rows - 2, `z ${surfaceHeight(position[0], position[1]).toFixed(3)}  |grad| ${Math.hypot(...slope).toFixed(3)}`, 0.65);
  write(screen, 0, screen.rows - 1, 'loss surface z = f(x, y)', 0.5);
}

/** 3D cluster centers of the three languages in the embedding visual. */
const EMBEDDING_CLUSTERS = [
  { label: 'ID', char: 'i', center: [-0.6, -0.5, 0.4], color: 'red' },
  { label: 'EN', char: 'e', center: [0.65, -0.3, -0.35], color: 'white' },
  { label: 'DE', char: 'd', center: [0.05, 0.7, 0.3], color: 'white' },
];
const EMBEDDING_POINTS = 12;

/** A turning 3D embedding space with x, y and z axes; points of three languages spread out and gather again. */
function drawEmbedding(screen, seconds) {
  const camera = createCamera(screen, seconds * 0.3, 0.45, 1.9, (screen.rows - 1) * 0.52);
  const depth = createDepth(screen);
  const gather = smoothstep(0.5 + 0.8 * Math.sin(seconds * 0.45));

  // Points first, so they cover the axes where both meet; closer points are brighter.
  EMBEDDING_CLUSTERS.forEach((cluster, clusterIndex) => {
    for (let point = 0; point < EMBEDDING_POINTS; point += 1) {
      const id = clusterIndex * EMBEDDING_POINTS + point;
      const scatter = [0, 1, 2].map((axis) => noise(id + axis * 50) * 2 - 1);
      const offset = [0, 1, 2].map((axis) => (noise(id + 200 + axis * 31) * 2 - 1) * 0.22);
      const position = [0, 1, 2].map((axis) => scatter[axis] + (cluster.center[axis] + offset[axis] - scatter[axis]) * gather);
      const projected = camera(...position);
      plotNearest(screen, depth, projected, cluster.char, clamp(0.6 + 0.3 * gather + 0.2 * projected[2], 0.4, 1), cluster.color);
    }
  });

  // Axes through the origin, dim, with a bright letter at the positive end.
  [[[1, 0, 0], 'x'], [[0, 1, 0], 'y'], [[0, 0, 1], 'z']].forEach(([direction, label]) => {
    for (let sample = 0; sample <= 40; sample += 1) {
      const share = (sample / 40) * 2.4 - 1.2;
      plotNearest(screen, depth, camera(direction[0] * share, direction[1] * share, direction[2] * share), '.', 0.3);
    }
    const [column, row] = camera(direction[0] * 1.35, direction[1] * 1.35, direction[2] * 1.35);
    put(screen, column, row, label, 0.95);
  });

  if (gather > 0.6) {
    EMBEDDING_CLUSTERS.forEach((cluster) => {
      const [column, row] = camera(...cluster.center);
      write(screen, column - 0.5, row - 2, cluster.label, gather, cluster.color);
    });
  }
  write(screen, 0, screen.rows - 1, 'embedding space (x, y, z)', 0.5);
}

/** Largest eigenvalue of a symmetric matrix by power iteration. */
function largestEigenvalue(matrix) {
  let vector = matrix.map(() => 1);
  let value = 0;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const next = matrix.map((row) => row.reduce((sum, entry, index) => sum + entry * vector[index], 0));
    const size = Math.hypot(...next) || 1;
    value = next.reduce((sum, entry, index) => sum + entry * vector[index], 0) / vector.reduce((sum, entry) => sum + entry * entry, 0);
    vector = next.map((entry) => entry / size);
  }
  return value;
}

/** Hessian of the loss over seven weights: symmetric, strong diagonal, entries that drift during training. */
function drawHessian(screen, seconds) {
  const count = HESSIAN_SIZE;
  const matrix = Array.from({ length: count }, (_, row) => Array.from({ length: count }, (_, column) => (
    (row === column ? 1.6 : 0) + Math.cos((row + column) * 0.9 + seconds * 0.6) * Math.exp(-Math.abs(row - column) * 0.45)
  )));
  const top = Math.max(...matrix.flat().map(Math.abs));
  const labelWidth = 3;
  const cellWidth = Math.max(1, Math.min(
    Math.floor((screen.columns - labelWidth) / count),
    Math.floor((((screen.rows - 4) / count) * ROW_HEIGHT) / CELL_WIDTH),
  ));
  const cellHeight = Math.max(1, Math.round((cellWidth * CELL_WIDTH) / ROW_HEIGHT));
  const gap = cellWidth > 2 ? 1 : 0;
  const focus = Math.floor(seconds * 0.8) % count;

  for (let row = 0; row < count; row += 1) {
    write(screen, 0, row * cellHeight + Math.floor(cellHeight / 2), `w${row + 1}`, row === focus ? 1 : 0.5);
    for (let column = 0; column < count; column += 1) {
      const value = matrix[row][column];
      const share = Math.abs(value) / top;
      // Positive curvature is white, negative curvature is red; both use the dense ramp for the size.
      const char = rampChar(Math.max(share, 0.15));
      const tone = row === focus || column === focus ? 1 : 0.65;
      const color = value >= 0 ? 'white' : 'red';
      for (let dy = 0; dy < cellHeight; dy += 1) {
        for (let dx = 0; dx < cellWidth - gap; dx += 1) {
          put(screen, labelWidth + column * cellWidth + dx, row * cellHeight + dy, char, tone, color);
        }
      }
    }
  }
  const footer = count * cellHeight;
  for (let column = 0; column < count; column += 1) {
    put(screen, labelWidth + column * cellWidth + Math.floor((cellWidth - gap) / 2), footer, String(column + 1), column === focus ? 1 : 0.6);
  }
  const trace = matrix.reduce((sum, row, index) => sum + row[index], 0);
  write(screen, 0, footer + 2, `hessian  trace ${trace.toFixed(2)}  eig ${largestEigenvalue(matrix).toFixed(2)}`, 0.8);
  write(screen, 0, footer + 3, 'white +', 0.8);
  write(screen, 9, footer + 3, 'red -', 1, 'red');
}

const DRAWERS = {
  gradient: drawGradient,
  arcs: drawArcs,
  surface: drawSurface,
  embedding: drawEmbedding,
  hessian: drawHessian,
};

/** @param {CanvasRenderingContext2D} context */
function paint(context, screen) {
  context.font = `${FONT_SIZE}px "Press Start 2P", monospace`;
  context.textBaseline = 'top';
  for (let row = 0; row < screen.rows; row += 1) {
    for (let column = 0; column < screen.columns; column += 1) {
      const char = screen.chars[row][column];
      if (char === ' ') continue;
      context.fillStyle = `rgba(${COLORS[screen.colors[row][column]]}, ${screen.tones[row][column]})`;
      context.fillText(char, column * CELL_WIDTH, row * ROW_HEIGHT + 2);
    }
  }
}

/**
 * One frame of a visual as plain text, for quick checks outside the browser.
 * @param {string} kind
 * @param {number} columns
 * @param {number} rows
 * @param {number} seconds
 */
export function renderAsText(kind, columns, rows, seconds) {
  const screen = createScreen(columns, rows);
  DRAWERS[kind](screen, seconds, DEFAULT_TOKENS[kind], {});
  return screen.chars.map((row) => row.join('').trimEnd()).join('\n');
}

/**
 * Start one visual in an element with data-visual (and optional data-tokens, separated by spaces).
 * @param {HTMLElement} element
 * @param {boolean} reducedMotion true draws one still frame
 */
function startMlVisual(element, reducedMotion) {
  const kind = element.dataset.visual;
  const draw = DRAWERS[kind];
  if (!draw) return;
  const tokens = element.dataset.tokens ? element.dataset.tokens.split(' ') : DEFAULT_TOKENS[kind];
  const canvas = document.createElement('canvas');
  element.append(canvas);
  const context = canvas.getContext('2d');
  const state = {};
  const startTime = performance.now();
  let isVisible = false;
  let lastFrame = 0;

  function render(seconds) {
    const width = element.clientWidth;
    const height = element.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const screen = createScreen(Math.floor(width / CELL_WIDTH), Math.floor(height / ROW_HEIGHT));
    if (screen.columns < 4 || screen.rows < 4) return;
    draw(screen, seconds, tokens, state);
    paint(context, screen);
  }

  if (reducedMotion) {
    const still = () => render(3);
    new ResizeObserver(still).observe(element);
    document.fonts?.ready.then(still);
    return;
  }

  function tick(now) {
    if (!isVisible) return;
    if (now - lastFrame >= FRAME_MS) {
      lastFrame = now;
      render((now - startTime) / 1000);
    }
    requestAnimationFrame(tick);
  }
  // Animate only while the visual is on screen.
  new IntersectionObserver(([entry]) => {
    const wasVisible = isVisible;
    isVisible = entry.isIntersecting;
    if (isVisible && !wasVisible) requestAnimationFrame(tick);
  }).observe(element);
}

/** Start every visual on the page. @param {boolean} reducedMotion */
export function startMlVisuals(reducedMotion) {
  document.querySelectorAll('.cv-visual').forEach((element) => startMlVisual(element, reducedMotion));
}
