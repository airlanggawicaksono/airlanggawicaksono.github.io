/**
 * Pixel glass along the header, the footer and the screen sides. Every pane has exactly the size of one box
 * of the background glyph grid (src/webgl/city-life/cityLife.js), with the same 1 device pixel gap.
 * Each panel is a fixed div: an opaque mask of the panes limits the backdrop blur to the panes, and a canvas
 * inside it draws the grey panes. The greys drift slowly like fog; panes behind header and footer text stay still.
 */

/** Same box sizes as the background grid in src/webgl/city-life/cityLife.js (CELL_SIZE, CELL_SIZE_NARROW). */
const GRID_CELL_SIZE = 8;
const GRID_CELL_SIZE_NARROW = 6;
const NARROW_WIDTH = 760;
/** Room between the text and the glass edge, in CSS pixels. */
const TEXT_MARGIN = 16;
/** Base opacity of the grey of every pane. */
const PANE_OPACITY = 0.3;

/** Shades of grey only, so the glass matches the black and white page. */
const DARK_GREY = [70, 70, 70];
const MID_GREY = [140, 140, 140];
const LIGHT_GREY = [210, 210, 210];

/** Header: light grey at the top, dark grey toward the page. */
const HEADER_STOPS = [LIGHT_GREY, DARK_GREY];
/** Footer: dark grey at the bottom, light grey toward the top. */
const FOOTER_STOPS = [DARK_GREY, LIGHT_GREY];
/** Sides: light grey at the top, mid grey in the middle, dark grey at the bottom. */
const SIDE_STOPS = [LIGHT_GREY, MID_GREY, DARK_GREY];

/** The glass drops by this many panes at every stair step. */
const STEP_DROP = 2;

/** Fog drift speed in panes per second, and how often the panes are redrawn. */
const DRIFT_X = 4;
const DRIFT_Y = 2;
const FRAMES_PER_SECOND = 20;
/** The glass mask is redrawn only when the page leave progress moves by one of these steps. */
const LEAVE_STEPS = 40;

/** Seeded random numbers, so the same layout always gives the same panes. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth noise from 0 to 1 at a pane position: random values on a coarse lattice, blended with a smooth curve,
 * in two layers of different size. Neighbouring panes get close values, so the glass changes softly.
 */
function smoothNoise(column, row, seed) {
  const latticeValue = (x, y) => createRandom(seed * 7919 + x * 374761 + y * 668265)();
  const layer = (size) => {
    const x = column / size;
    const y = row / size;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fadeX = (x - x0) * (x - x0) * (3 - 2 * (x - x0));
    const fadeY = (y - y0) * (y - y0) * (3 - 2 * (y - y0));
    const top = latticeValue(x0, y0) + (latticeValue(x0 + 1, y0) - latticeValue(x0, y0)) * fadeX;
    const bottom = latticeValue(x0, y0 + 1) + (latticeValue(x0 + 1, y0 + 1) - latticeValue(x0, y0 + 1)) * fadeX;
    return top + (bottom - top) * fadeY;
  };
  return layer(9) * 0.65 + layer(3) * 0.35;
}

/**
 * Glass height in panes for every column of the header or footer: a staircase that starts high in both corners,
 * drops by STEP_DROP panes every few columns, and is empty in the middle of the screen.
 * @param {number} columnCount
 * @param {number} startRows  height in the corners, a multiple of STEP_DROP
 * @returns {number[]}
 */
function createStaircaseRows(columnCount, startRows) {
  const steps = startRows / STEP_DROP;
  // One more step than needed, so the last step is the empty middle.
  const stepWidth = Math.max(2, Math.floor(columnCount / 2 / (steps + 1)));
  return Array.from({ length: columnCount }, (_, column) => {
    const fromEdge = Math.min(column, columnCount - 1 - column);
    return Math.max(0, startRows - STEP_DROP * Math.floor(fromEdge / stepWidth));
  });
}

/**
 * Glass width in panes for every row of a side strip, counted from the bottom of the screen: empty where the
 * header and footer staircases cover the corners, then staircases that narrow toward the middle of the screen.
 * @param {number} rowCount  rows of the whole screen
 * @param {number} footerRows  rows the footer staircase covers in the corner
 * @param {number} headerRows  rows the header staircase covers in the corner
 * @param {number} startColumns  width next to the corners, a multiple of STEP_DROP
 * @returns {number[]}
 */
function createSideStaircase(rowCount, footerRows, headerRows, startColumns) {
  const steps = startColumns / STEP_DROP;
  const half = Math.floor(rowCount / 2);
  const bottomStep = Math.max(2, Math.floor(Math.max(1, half - footerRows) / (steps + 1)));
  const topStep = Math.max(2, Math.floor(Math.max(1, half - headerRows) / (steps + 1)));
  return Array.from({ length: rowCount }, (_, row) => {
    // Row 0 is the bottom of the screen. The lower half steps up from the footer, the upper half down from the header.
    const fromTop = rowCount - 1 - row;
    if (row < footerRows || fromTop < headerRows) return 0;
    if (row < half) return Math.max(0, startColumns - STEP_DROP * Math.floor((row - footerRows) / bottomStep));
    return Math.max(0, startColumns - STEP_DROP * Math.floor((fromTop - headerRows) / topStep));
  });
}

/** Color at position t (0 to 1) of a gradient with evenly spaced stops. */
function colorAt(stops, t) {
  const position = Math.min(Math.max(t, 0), 1) * (stops.length - 1);
  const index = Math.min(Math.floor(position), stops.length - 2);
  const mix = position - index;
  return stops[index].map((value, channel) => value + (stops[index + 1][channel] - value) * mix);
}

function clampChannel(value) {
  return Math.round(Math.min(Math.max(value, 0), 255));
}

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * One frosted pane, drawn like a grid box: filled square with a 1 device pixel gap on the right and bottom.
 * The smooth noise moves its grey and opacity; the values fixed per pane keep neighbours different.
 */
function paintPane(context, pane, size, smooth) {
  const noise = (smooth - 0.5) * 140 + pane.jitter * 100 + pane.jump;
  const [red, green, blue] = pane.base.map((value) => clampChannel(value + noise));
  const opacity = Math.min(0.9, Math.max(0.04, PANE_OPACITY * pane.thin * (0.3 + smooth * 1.2 + pane.opacityJitter * 1.4)));
  context.fillStyle = `rgba(${red}, ${green}, ${blue}, ${opacity})`;
  context.fillRect(pane.x, pane.y, size - 1, size - 1);
}

/** True when a pane (viewport CSS pixels) lies on a text box, with TEXT_MARGIN around the text. */
function isOnText(left, top, size, textBoxes) {
  return textBoxes.some(
    (box) =>
      left < box.right + TEXT_MARGIN &&
      left + size > box.left - TEXT_MARGIN &&
      top < box.bottom + TEXT_MARGIN &&
      top + size > box.top - TEXT_MARGIN,
  );
}

/**
 * Place one panel on the screen, draw its static mask and return its panes and canvas for the animation.
 * @param {HTMLElement} element
 * @param {{ anchorX: 'left' | 'right', anchorY: 'top' | 'bottom', columns: number, rows: number,
 *   columnRows?: number[], rowColumns?: number[], stops: number[][], seed: number }} spec
 * @param {{ device: number, css: number }} cell  pane size in device pixels and in CSS pixels
 * @param {{ width: number, height: number, textBoxes: DOMRect[] }} screen
 */
function buildPanel(element, spec, cell, screen) {
  const { columns, rows } = spec;
  const panelLeft = spec.anchorX === 'left' ? 0 : screen.width - columns * cell.css;
  const panelTop = spec.anchorY === 'top' ? 0 : screen.height - rows * cell.css;
  const maskCanvas = createCanvas(columns * cell.device, rows * cell.device);
  const maskContext = maskCanvas.getContext('2d');
  maskContext.fillStyle = '#000';
  const random = createRandom(spec.seed);
  const panes = [];

  // Column and row count from the anchored screen corner.
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (spec.columnRows && row >= spec.columnRows[column]) continue;
      if (spec.rowColumns && column >= spec.rowColumns[row]) continue;
      const gridX = spec.anchorX === 'left' ? column : columns - 1 - column;
      const gridY = spec.anchorY === 'top' ? row : rows - 1 - row;
      const x = gridX * cell.device;
      const y = gridY * cell.device;
      maskContext.fillRect(x, y, cell.device - 1, cell.device - 1);
      const jumps = random() < 0.3;
      panes.push({
        x,
        y,
        column,
        row,
        base: colorAt(spec.stops, gridY / rows),
        jitter: random() - 0.5,
        jump: jumps ? (random() - 0.5) * 200 : 0,
        thin: random() < 0.15 ? 0.25 : 1,
        opacityJitter: random() - 0.5,
        still: isOnText(panelLeft + gridX * cell.css, panelTop + gridY * cell.css, cell.css, screen.textBoxes),
      });
    }
  }

  const style = element.style;
  style.width = `${columns * cell.css}px`;
  style.height = `${rows * cell.css}px`;
  style.left = spec.anchorX === 'left' ? '0' : '';
  style.right = spec.anchorX === 'right' ? '0' : '';
  style.top = spec.anchorY === 'top' ? '0' : '';
  style.bottom = spec.anchorY === 'bottom' ? '0' : '';
  const mask = `url(${maskCanvas.toDataURL()})`;
  style.webkitMaskImage = mask;
  style.maskImage = mask;
  // Every pane goes out at its own random point of the page leave (setLeave below).
  const leaveRandom = createRandom(spec.seed * 7919);
  panes.forEach((pane) => {
    pane.leaveThreshold = leaveRandom();
  });

  const canvas = createCanvas(columns * cell.device, rows * cell.device);
  element.replaceChildren(canvas);
  return { canvas, context: canvas.getContext('2d'), panes, seed: spec.seed, size: cell.device, element, maskCanvas, maskContext };
}

/** Redraw the blur mask with only the panes that have not gone out at this page leave progress. */
function applyPanelMask(panel, leave) {
  const { maskCanvas, maskContext } = panel;
  maskContext.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
  panel.panes.forEach((pane) => {
    if (pane.leaveThreshold < leave) return;
    maskContext.fillRect(pane.x, pane.y, panel.size - 1, panel.size - 1);
  });
  const mask = `url(${maskCanvas.toDataURL()})`;
  panel.element.style.webkitMaskImage = mask;
  panel.element.style.maskImage = mask;
}

/**
 * Draw every pane of a panel at a time in seconds; panes on text always use time 0, so they never change.
 * Panes whose leave threshold is below the page leave progress are gone and are not drawn.
 */
function drawPanel(panel, time, leave) {
  panel.context.clearRect(0, 0, panel.canvas.width, panel.canvas.height);
  panel.panes.forEach((pane) => {
    if (pane.leaveThreshold < leave) return;
    const shift = pane.still ? 0 : time;
    const smooth = smoothNoise(pane.column + shift * DRIFT_X, pane.row + shift * DRIFT_Y, panel.seed);
    paintPane(panel.context, pane, panel.size, smooth);
  });
}

/**
 * Add the glass staircases under the header and footer texts and on both sides. Redraws on resize.
 * @param {boolean} reducedMotion  true: draw once, no drifting fog
 * @returns {{ setLeave: (progress: number) => void }}  page leave progress 0..1; at 1 every pane is gone
 */
export function startPixelGlass(reducedMotion) {
  const header = document.querySelector('.topbar');
  const footer = document.querySelector('.bottombar');
  const names = ['header', 'footer', 'side-left', 'side-right'];
  const elements = names.map((name) => {
    const element = document.createElement('div');
    element.className = `pixel-glass pixel-glass-${name}`;
    element.setAttribute('aria-hidden', 'true');
    document.body.append(element);
    return element;
  });
  let panels = [];
  /** Page leave progress, in steps of 1 / LEAVE_STEPS, and the fog time of the last drawing. */
  let leave = 0;
  let lastTime = 0;

  const textBoxesOf = (parent) =>
    [...parent.children].map((child) => child.getBoundingClientRect()).filter((box) => box.width > 0);

  function layout() {
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    // The same rounding as the background grid: whole device pixels per box (src/webgl/city-life/cityLife.js).
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const target = width < NARROW_WIDTH ? GRID_CELL_SIZE_NARROW : GRID_CELL_SIZE;
    const device = Math.max(3, Math.round(target * pixelRatio));
    const cell = { device, css: device / pixelRatio };

    const columnCount = Math.ceil(width / cell.css);
    const rowCount = Math.ceil(height / cell.css);
    const headerBoxes = textBoxesOf(header);
    const footerBoxes = textBoxesOf(footer);
    // The staircases start in the corners as deep as the furthest text, rounded up to a whole step.
    const headerDepth = Math.max(...headerBoxes.map((box) => box.bottom)) + TEXT_MARGIN;
    const headerRows = Math.ceil(headerDepth / cell.css / STEP_DROP) * STEP_DROP;
    const footerDepth = Math.max(...footerBoxes.map((box) => height - box.top)) + TEXT_MARGIN;
    const footerRows = Math.ceil(footerDepth / cell.css / STEP_DROP) * STEP_DROP;

    // The sides are staircases too: wide next to the header and footer corners, empty in the middle of the screen.
    const sideColumns = width < NARROW_WIDTH ? 4 : 6;
    const sideRows = createSideStaircase(rowCount, footerRows, headerRows, sideColumns);

    const specs = [
      { anchorX: 'left', anchorY: 'top', columns: columnCount, rows: headerRows, columnRows: createStaircaseRows(columnCount, headerRows), stops: HEADER_STOPS, seed: 1 },
      { anchorX: 'left', anchorY: 'bottom', columns: columnCount, rows: footerRows, columnRows: createStaircaseRows(columnCount, footerRows), stops: FOOTER_STOPS, seed: 2 },
      { anchorX: 'left', anchorY: 'bottom', columns: sideColumns, rows: rowCount, rowColumns: sideRows, stops: SIDE_STOPS, seed: 4 },
      { anchorX: 'right', anchorY: 'bottom', columns: sideColumns, rows: rowCount, rowColumns: sideRows, stops: SIDE_STOPS, seed: 5 },
    ];
    const screen = { width, height, textBoxes: [...headerBoxes, ...footerBoxes] };
    panels = specs.map((spec, index) => buildPanel(elements[index], spec, cell, screen));
    panels.forEach((panel) => {
      if (leave > 0) applyPanelMask(panel, leave);
      drawPanel(panel, lastTime, leave);
    });
  }

  /** Page leave (src/lib/pageLeave.js): panes go out one by one in random order as progress goes 0..1. */
  const api = {
    setLeave(progress) {
      const stepped = Math.round(Math.min(1, Math.max(0, progress)) * LEAVE_STEPS) / LEAVE_STEPS;
      if (stepped === leave) return;
      leave = stepped;
      panels.forEach((panel) => {
        applyPanelMask(panel, leave);
        drawPanel(panel, lastTime, leave);
      });
    },
  };

  layout();
  let resizeFrame = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(layout);
  });
  // The header and footer sizes change when the pixel font arrives.
  document.fonts.ready.then(layout);

  if (reducedMotion) return api;
  // The fog drifts at a low frame rate; the browser pauses this loop while the tab is hidden.
  let lastDraw = 0;
  function animate(now) {
    if (now - lastDraw >= 1000 / FRAMES_PER_SECOND) {
      lastDraw = now;
      lastTime = now / 1000;
      panels.forEach((panel) => drawPanel(panel, lastTime, leave));
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
  return api;
}
