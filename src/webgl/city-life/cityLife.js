import { CanvasTexture, DataTexture, LinearFilter, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, Vector2, Vector4 } from 'three';
import glyphChunk from '../shared/glyph.glsl?raw';
import vertexShader from '../shared/plane.vert.glsl?raw';
import fragmentShader from './city.frag.glsl?raw';
import { PATTERNS, createLifeGrid, placePattern, placeRandomSoup, stepLife } from '../../lib/gameOfLife.js';
import { resizeGlyphAtlas } from '../shared/glyphAtlas.js';

/** Box size in CSS pixels. Every box is one pixel of the hero text or a Game of Life cell. */
const CELL_SIZE = 8;
const CELL_SIZE_NARROW = 6;
const NARROW_WIDTH = 760;

const LIFE_STEPS_PER_SECOND = 5;
/** A cell alive for this many steps dies, so still shapes disappear. */
const MAX_AGE = 48;
/** Share of all cells alive when the page opens. */
const START_DENSITY = 0.02;
/** New life starts at the edge of the letters this often, in seconds. 1.2 keeps the grid calm. */
const TEXT_SPAWN_SECONDS = 1.2;
/** Random tries to find a box on the edge of a letter for one spawn. */
const TEXT_SPAWN_TRIES = 40;
/** Share of text spawns that are a small burst (R-pentomino); the rest are gliders that fly away from the letter. */
const TEXT_BURST_SHARE = 0.25;
/** Share of the brightness a dead cell keeps per step. */
const TRAIL_FADE = 0.5;
const EDGE_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const INTRO_SECONDS = 1.2;

/** Brush radius in CSS pixels when the pointer moves slowly. */
const BRUSH_RADIUS = 26;
/** Brush radius in CSS pixels when the pointer moves fast. */
const BRUSH_MIN_RADIUS = 10;
/** Pointer speed in CSS pixels per second at which the brush is thinnest. */
const BRUSH_FAST_SPEED = 2500;
/** Wetness of fresh paint. 1 keeps a smooth slope from the stroke center to its edge. */
const BRUSH_WET = 1.0;
/** Wetness lost per second; fresh paint is dry after about 3 seconds. */
const BRUSH_DRY_PER_SECOND = 0.35;
/** A pointer pause longer than this starts a new stroke instead of a line from the old point. */
const BRUSH_NEW_STROKE_SECONDS = 0.15;
/** Width of one bristle lane in boxes; lanes give the stroke its streaks. */
const BRUSH_BRISTLE_CELLS = 0.8;

/** Repeatable noise 0..1 for a number. */
function noise(value) {
  const x = Math.sin(value * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * @param {ImageData} image text coverage in alpha, rows from the top
 * @param {number} filter NearestFilter for sharp box tests, LinearFilter for smooth text edges
 */
function createMaskTexture(image, filter) {
  const texture = new DataTexture(new Uint8Array(image.data.buffer), image.width, image.height, RGBAFormat);
  texture.magFilter = filter;
  texture.minFilter = filter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Full-screen grid of boxes that scrolls with the page. Each box shows one of:
 * a pixel of the hero text (a changing glyph) or a live Game of Life cell (a changing glyph).
 * The pointer paints a brush stroke into the grid; the wet paint pushes glyphs away and they come back when it dries.
 * The simulation and the brush run on the CPU; the shader draws every box.
 * @param {{ glyphs: import('../shared/glyphAtlas.js').GlyphUniforms, reducedMotion: boolean,
 *           hero: { element: HTMLElement, mask: ImageData },
 *           about: { element: HTMLElement, mask: ImageData },
 *           butterfly: { element: Element, mask: ImageData },
 *           evolution: { element: HTMLElement, canvas: HTMLCanvasElement }, pixelRatio: number }} options
 * The about text is drawn as normal smooth text; under wet paint it breaks into scattered glyphs.
 */
export function createCityLife({ glyphs, reducedMotion, hero, about, butterfly, evolution, end, pixelRatio }) {
  // Closing title under the film strip; smooth edges, the shader picks the boxes it covers.
  const endMask = createMaskTexture(end.mask, LinearFilter);
  // The evolution canvas changes every frame; rows stay top first, like the other masks.
  const evolutionMask = new CanvasTexture(evolution.canvas);
  evolutionMask.flipY = false;
  evolutionMask.generateMipmaps = false;
  evolutionMask.minFilter = LinearFilter;
  evolutionMask.magFilter = LinearFilter;
  const heroMask = createMaskTexture(hero.mask, NearestFilter);
  const aboutMask = createMaskTexture(about.mask, LinearFilter);
  const butterflyMask = createMaskTexture(butterfly.mask, LinearFilter);

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader: `${glyphChunk}\n${fragmentShader}`,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      ...glyphs,
      uCells: { value: null },
      uHeroMask: { value: heroMask },
      uGrid: { value: new Vector2(1, 1) },
      uViewport: { value: new Vector2(1, 1) },
      uCellSize: { value: CELL_SIZE },
      uCellDevice: { value: CELL_SIZE },
      uPixelRatio: { value: pixelRatio },
      uBufferHeight: { value: 1 },
      uScroll: { value: 0 },
      uHeroRect: { value: new Vector4(0, 0, 1, 1) },
      uButterflyMask: { value: butterflyMask },
      uAboutMask: { value: aboutMask },
      uAboutRect: { value: new Vector4(0, 0, 1, 1) },
      uEvolutionMask: { value: evolutionMask },
      uEvolutionRect: { value: new Vector4(0, 0, 1, 1) },
      uEndMask: { value: endMask },
      uEndRect: { value: new Vector4(0, 0, 1, 1) },
      uButterflyRect: { value: new Vector4(0, 0, 1, 1) },
      uIntro: { value: reducedMotion ? 1 : 0 },
      uTime: { value: 0 },
    },
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;

  /**
   * @type {{ width: number, height: number, cellSize: number, columns: number, rows: number, data: Uint8Array,
   *          texture: DataTexture, life: import('../../lib/gameOfLife.js').LifeGrid, trail: Float32Array,
   *          brush: Float32Array, hasWetPaint: boolean } | null}
   */
  let state = null;
  /** Box size in device pixels that the glyph atlas was drawn for. */
  let atlasCellDevice = 0;
  let stepTimer = 0;
  let spawnTimer = 0;

  /** Last pointer sample of the current stroke, in page CSS pixels (y down). */
  let lastSample = null;
  let brushRadius = BRUSH_RADIUS;
  let strokeSeed = 0;

  /**
   * Paint one round brush mark. Bristle lanes across the stroke direction and random speckles make the edge rough.
   * @param {number} x page CSS px
   * @param {number} y page CSS px
   * @param {number} radius CSS px
   * @param {number} directionX unit vector of the stroke
   * @param {number} directionY
   */
  function stamp(x, y, radius, directionX, directionY) {
    const { brush, columns, rows, cellSize } = state;
    const firstColumn = Math.max(0, Math.floor((x - radius) / cellSize));
    const lastColumn = Math.min(columns - 1, Math.floor((x + radius) / cellSize));
    const firstRow = Math.floor((y - radius) / cellSize);
    const lastRow = Math.floor((y + radius) / cellSize);
    for (let row = firstRow; row <= lastRow; row += 1) {
      const dataRow = ((row % rows) + rows) % rows;
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        const offsetX = (column + 0.5) * cellSize - x;
        const offsetY = (row + 0.5) * cellSize - y;
        const distance = Math.hypot(offsetX, offsetY);
        if (distance > radius) continue;
        const across = offsetX * -directionY + offsetY * directionX;
        const bristle = 0.55 + 0.45 * noise(Math.floor((across + radius) / (cellSize * BRUSH_BRISTLE_CELLS)) + strokeSeed);
        const falloff = Math.sqrt(1 - (distance / radius) ** 2);
        const speckle = 0.75 + 0.25 * Math.random();
        const index = dataRow * columns + column;
        brush[index] = Math.max(brush[index], BRUSH_WET * falloff * bristle * speckle);
      }
    }
    state.hasWetPaint = true;
  }

  /** @param {PointerEvent} event */
  function paint(event) {
    if (reducedMotion || !state) return;
    const x = event.clientX;
    const y = event.clientY + window.scrollY;
    const now = performance.now() / 1000;

    if (!lastSample || now - lastSample.time > BRUSH_NEW_STROKE_SECONDS) {
      strokeSeed = Math.random() * 1000;
      brushRadius = BRUSH_RADIUS;
      lastSample = { x, y, time: now };
      stamp(x, y, brushRadius * 0.6, 1, 0);
      return;
    }

    const distance = Math.hypot(x - lastSample.x, y - lastSample.y);
    if (distance < 1) return;
    const speed = distance / Math.max(now - lastSample.time, 1 / 240);
    // Fast moves give a thin stroke, slow moves a thick one; the radius changes smoothly.
    const targetRadius = BRUSH_RADIUS - (BRUSH_RADIUS - BRUSH_MIN_RADIUS) * Math.min(1, speed / BRUSH_FAST_SPEED);
    const startRadius = brushRadius;
    brushRadius += (targetRadius - brushRadius) * 0.35;

    const directionX = (x - lastSample.x) / distance;
    const directionY = (y - lastSample.y) / distance;
    const steps = Math.ceil(distance / (state.cellSize * 0.5));
    for (let step = 1; step <= steps; step += 1) {
      const share = step / steps;
      stamp(
        lastSample.x + (x - lastSample.x) * share,
        lastSample.y + (y - lastSample.y) * share,
        startRadius + (brushRadius - startRadius) * share,
        directionX,
        directionY,
      );
    }
    lastSample = { x, y, time: now };
  }
  window.addEventListener('pointermove', paint, { passive: true });
  window.addEventListener('pointerdown', paint, { passive: true });

  /**
   * @param {{ width: number, height: number }} viewport
   * @param {number} cellSize
   */
  function build(viewport, cellSize) {
    const columns = Math.ceil(viewport.width / cellSize) + 1;
    const rows = Math.ceil(viewport.height / cellSize) + 1;
    const data = new Uint8Array(columns * rows * 4);
    for (let index = 0; index < columns * rows; index += 1) {
      data[index * 4 + 2] = Math.floor(Math.random() * 256);
      data[index * 4 + 3] = 255;
    }

    state?.texture.dispose();
    const texture = new DataTexture(data, columns, rows, RGBAFormat);
    texture.magFilter = NearestFilter;
    texture.minFilter = NearestFilter;
    texture.needsUpdate = true;

    const emptyLife = createLifeGrid(columns, rows);
    state = {
      width: viewport.width,
      height: viewport.height,
      cellSize,
      columns,
      rows,
      data,
      texture,
      life: reducedMotion ? emptyLife : placeRandomSoup(emptyLife, 0, 0, columns, rows, START_DENSITY, Math.random),
      trail: new Float32Array(columns * rows),
      brush: new Float32Array(columns * rows),
      hasWetPaint: false,
    };
    lastSample = null;
    writeLifeToTexture();
    material.uniforms.uCells.value = texture;
    material.uniforms.uGrid.value.set(columns, rows);
    material.uniforms.uCellSize.value = cellSize;
  }

  /**
   * True when the center of a box (page column and row) is inside a letter of a text mask.
   * @param {number} column
   * @param {number} pageRow
   * @param {DOMRect} rect text element in viewport CSS pixels
   * @param {ImageData} mask
   */
  function isMaskCell(column, pageRow, rect, mask) {
    const x = (column + 0.5) * state.cellSize;
    const y = (pageRow + 0.5) * state.cellSize - window.scrollY;
    const u = (x - rect.left) / rect.width;
    const v = (y - rect.top) / rect.height;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
    const { width, height, data } = mask;
    return data[(Math.floor(v * height) * width + Math.floor(u * width)) * 4 + 3] >= 128;
  }

  /**
   * Start new life just outside the edge of a letter. Gliders fly away from the letter.
   * @param {DOMRect} rect text element in viewport CSS pixels
   * @param {(column: number, pageRow: number) => boolean} isInside true when a box is a pixel of the text
   */
  function spawnFromText(rect, isInside) {
    const { cellSize, columns, rows } = state;
    // The life grid only covers the screen, so skip while the hero text is scrolled away.
    if (rect.bottom < 0 || rect.top > state.height || rect.width <= 0) return;
    const firstColumn = Math.floor(rect.left / cellSize);
    const firstRow = Math.floor((rect.top + window.scrollY) / cellSize);
    const columnCount = Math.ceil(rect.width / cellSize);
    const rowCount = Math.ceil(rect.height / cellSize);

    for (let attempt = 0; attempt < TEXT_SPAWN_TRIES; attempt += 1) {
      const column = firstColumn + Math.floor(Math.random() * columnCount);
      const row = firstRow + Math.floor(Math.random() * rowCount);
      if (!isInside(column, row)) continue;
      const [directionX, directionY] = EDGE_DIRECTIONS[Math.floor(Math.random() * EDGE_DIRECTIONS.length)];
      if (isInside(column + directionX, row + directionY)) continue;

      const left = (((column + directionX * 2) % columns) + columns) % columns;
      const top = (((row + directionY * 2) % rows) + rows) % rows;
      if (Math.random() < TEXT_BURST_SHARE) {
        state.life = placePattern(state.life, PATTERNS.rPentomino, left, top, Math.random() < 0.5, Math.random() < 0.5);
      } else {
        // The glider moves right and down; mirror it so it moves away from the letter.
        const isFlippedX = directionX < 0 || (directionX === 0 && Math.random() < 0.5);
        const isFlippedY = directionY < 0 || (directionY === 0 && Math.random() < 0.5);
        state.life = placePattern(state.life, PATTERNS.glider, left, top, isFlippedX, isFlippedY);
      }
      return;
    }
  }

  function writeLifeToTexture() {
    const { life, trail, data, texture } = state;
    for (let index = 0; index < trail.length; index += 1) {
      trail[index] = life.alive[index] ? 1 : trail[index] * TRAIL_FADE;
      data[index * 4 + 1] = Math.round(trail[index] * 255);
    }
    texture.needsUpdate = true;
  }

  /** Dry the paint and write the wetness (shown up to 1) into the red channel. */
  function dryBrush(delta) {
    if (!state.hasWetPaint) return;
    const { brush, data, texture } = state;
    let isStillWet = false;
    for (let index = 0; index < brush.length; index += 1) {
      if (brush[index] > 0) {
        brush[index] = Math.max(0, brush[index] - delta * BRUSH_DRY_PER_SECOND);
        isStillWet ||= brush[index] > 0;
      }
      data[index * 4] = Math.round(Math.min(1, brush[index]) * 255);
    }
    state.hasWetPaint = isStillWet;
    texture.needsUpdate = true;
  }

  /** @param {import('../stage.js').FrameState} frame */
  function update({ time, delta, viewport }) {
    // Round the box to whole device pixels; on 125% or 150% screen scaling a CSS size would give uneven gaps.
    const targetCellSize = viewport.width < NARROW_WIDTH ? CELL_SIZE_NARROW : CELL_SIZE;
    const cellDevice = Math.max(3, Math.round(targetCellSize * pixelRatio));
    const cellSize = cellDevice / pixelRatio;
    // The atlas has one texel per device pixel of a box, so it is redrawn when the box size changes.
    if (cellDevice !== atlasCellDevice) {
      resizeGlyphAtlas(glyphs, cellDevice);
      atlasCellDevice = cellDevice;
    }
    if (!state || state.width !== viewport.width || state.height !== viewport.height || state.cellSize !== cellSize) {
      build(viewport, cellSize);
    }

    const uniforms = material.uniforms;
    mesh.scale.set(viewport.width, viewport.height, 1);
    uniforms.uViewport.value.set(viewport.width, viewport.height);
    uniforms.uCellDevice.value = cellDevice;
    // Three.js sizes the canvas buffer with Math.floor(height * pixelRatio).
    uniforms.uBufferHeight.value = Math.floor(viewport.height * pixelRatio);
    uniforms.uScroll.value = window.scrollY;
    uniforms.uTime.value = time;

    const rect = hero.element.getBoundingClientRect();
    uniforms.uHeroRect.value.set(rect.left, rect.top, rect.width, rect.height);

    const butterflyRect = butterfly.element.getBoundingClientRect();
    uniforms.uButterflyRect.value.set(butterflyRect.left, butterflyRect.top, butterflyRect.width, butterflyRect.height);
    const aboutRect = about.element.getBoundingClientRect();
    uniforms.uAboutRect.value.set(aboutRect.left, aboutRect.top, aboutRect.width, aboutRect.height);
    const evolutionRect = evolution.element.getBoundingClientRect();
    uniforms.uEvolutionRect.value.set(evolutionRect.left, evolutionRect.top, evolutionRect.width, evolutionRect.height);
    const endRect = end.element.getBoundingClientRect();
    uniforms.uEndRect.value.set(endRect.left, endRect.top, endRect.width, endRect.height);
    // Upload the new frame only while the animation is on screen.
    if (evolutionRect.bottom > 0 && evolutionRect.top < viewport.height) evolutionMask.needsUpdate = true;

    if (reducedMotion) return;
    uniforms.uIntro.value = Math.min(1, uniforms.uIntro.value + delta / INTRO_SECONDS);
    dryBrush(delta);

    // Life always starts again from the letters, so the text keeps feeding the Game of Life.
    spawnTimer -= delta;
    if (uniforms.uIntro.value >= 1 && spawnTimer <= 0) {
      spawnFromText(rect, (column, pageRow) => isMaskCell(column, pageRow, rect, hero.mask));
      spawnTimer = TEXT_SPAWN_SECONDS;
    }

    const stepSeconds = 1 / LIFE_STEPS_PER_SECOND;
    stepTimer += delta;
    if (stepTimer >= stepSeconds) {
      stepTimer %= stepSeconds;
      state.life = stepLife(state.life, MAX_AGE);
      writeLifeToTexture();
    }
  }

  return { mesh, update };
}
