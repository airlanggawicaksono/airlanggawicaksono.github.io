/**
 * ASCII march of progress: an ape walks, stands up step by step, and ends as a man
 * with a gun and a cigarette who laughs. Figures appear one by one from left to right.
 */

/** Characters per figure; every row is padded to this width. */
const FIGURE_WIDTH = 12;
const BODY_ROWS = 7;
const LEG_ROWS = 2;

/** Two leg frames so the figures look like they walk. */
const WALKING_LEGS = [
  ['   /   \\', '  ^     ^'],
  ['    | |', '    ^ ^'],
];

/** Each figure: one or two body frames (the second makes the smoke move) and two leg frames. */
const FIGURES = [
  {
    bodies: [['', '', '', '   .-.', '  (o o)__', '   \\=/   \\', '   /|____|\\']],
    legs: [
      ['  / /  \\ \\', ' ^ ^    ^ ^'],
      ['   | |  | |', '   ^ ^  ^ ^'],
    ],
  },
  {
    bodies: [['', '', '    .-.', '   (o o)', '    \\=/__', '    /    \\', '   ( |  ) \\']],
    legs: WALKING_LEGS,
  },
  {
    bodies: [['', '    .-.', '   (o o)', '    \\-/', '   /| |\\', '  / | | \\', '    |_|']],
    legs: WALKING_LEGS,
  },
  {
    bodies: [['    ___', '   (o o)', '    \\-/', '   /|_|\\', '  / | | \\', '    | |', '    |_|']],
    legs: WALKING_LEGS,
  },
  {
    bodies: [
      ['    ___  ~', '   (^ ^)-=', '    \\D/', '   /|_|\\__,=', '  / | |', '    | |', '    |_|'],
      ['    ___   ~', '   (^ ^)-=', '    \\D/', '   /|_|\\__,=', '  / | |', '    | |', '    |_|'],
    ],
    legs: WALKING_LEGS,
  },
];

/** Milliseconds per animation step. */
const STEP_MS = 400;
/** Steps between two new figures. */
const STEPS_PER_FIGURE = 4;
/** Steps the full line stays on screen before the march starts again. */
const HOLD_STEPS = 12;

const blankFigure = ' '.repeat(FIGURE_WIDTH);

/** @param {string} row */
function padRow(row) {
  return row.padEnd(FIGURE_WIDTH).slice(0, FIGURE_WIDTH);
}

/**
 * Text of one frame.
 * @param {number} visibleCount figures shown, from the left
 * @param {number} step animation step, picks the walking and smoke frames
 */
function renderFrame(visibleCount, step) {
  const rows = [];
  for (let row = 0; row < BODY_ROWS + LEG_ROWS; row += 1) {
    const parts = FIGURES.map((figure, index) => {
      if (index >= visibleCount) return blankFigure;
      const body = figure.bodies[step % figure.bodies.length];
      const legs = figure.legs[(step + index) % figure.legs.length];
      return padRow(row < BODY_ROWS ? body[row] : legs[row - BODY_ROWS]);
    });
    rows.push(parts.join('  ').trimEnd());
  }
  return rows.join('\n');
}

/**
 * Start the animation. With reduced motion the whole line shows at once and stays still.
 * @param {HTMLElement | null} art the pre element for the figures
 * @param {HTMLElement | null} caption the line for the laugh
 * @param {boolean} reducedMotion
 */
export function startEvolution(art, caption, reducedMotion) {
  if (!art || !caption) return;
  if (reducedMotion) {
    art.textContent = renderFrame(FIGURES.length, 0);
    caption.textContent = 'ha ha ha';
    return;
  }
  const cycleSteps = FIGURES.length * STEPS_PER_FIGURE + HOLD_STEPS;
  let step = 0;
  function draw() {
    const cycleStep = step % cycleSteps;
    const visibleCount = Math.min(FIGURES.length, Math.floor(cycleStep / STEPS_PER_FIGURE) + 1);
    art.textContent = renderFrame(visibleCount, step);
    caption.textContent = visibleCount === FIGURES.length ? (step % 2 ? 'HA HA HA' : 'ha ha ha') : '';
    step += 1;
  }
  draw();
  setInterval(draw, STEP_MS);
}
