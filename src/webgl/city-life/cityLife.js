import { DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import glyphChunk from '../shared/glyph.glsl?raw';
import vertexShader from '../shared/plane.vert.glsl?raw';
import fragmentShader from './city.frag.glsl?raw';
import { PATTERNS, createLifeGrid, placePattern, placeRandomSoup, stepLife } from '../../lib/gameOfLife.js';

/** Box size in CSS pixels. Every box is one pixel of the hero text or a Game of Life cell. */
const CELL_SIZE = 8;
const CELL_SIZE_NARROW = 6;
const NARROW_WIDTH = 760;

const LIFE_STEPS_PER_SECOND = 8;
/** A cell alive for this many steps dies, so still shapes disappear. */
const MAX_AGE = 48;
/** Share of all cells alive when the page opens. */
const START_DENSITY = 0.05;
const SPAWN_MIN_SECONDS = 1.2;
const SPAWN_MAX_SECONDS = 3.0;
const SOUP = { width: 10, height: 8, density: 0.3 };
/** Share of spawns that are a block of random cells; the rest are single moving patterns. */
const SOUP_SHARE = 0.5;
/** Share of the brightness a dead cell keeps per step. */
const TRAIL_FADE = 0.5;
const PATTERN_LIST = Object.values(PATTERNS);

const INTRO_SECONDS = 1.2;
/** Holes along the pointer path that can be open at the same time; a new hole replaces the oldest one. */
const RIPPLE_COUNT = 24;
/** A new hole opens when the pointer has moved this many CSS pixels since the last hole. */
const RIPPLE_STEP = 24;
/** Glyphs stay pushed away while the pointer moved within this many seconds, then they start to return. */
const POINTER_HOLD_SECONDS = 1.2;
/** How fast the push away from the pointer grows, per second. */
const POINTER_EASE_IN = 8;
/** How fast glyphs return to their boxes, per second (about 2 seconds to return). */
const POINTER_EASE_OUT = 1.5;

/**
 * Full-screen grid of boxes that scrolls with the page. Each box shows one of:
 * a hero text pixel (a changing glyph), a live Game of Life cell (a changing glyph) or a town cell.
 * Pointer moves leave small water ripples. The simulation runs on the CPU; the shader draws every box.
 * @param {{ glyphs: import('../shared/glyphAtlas.js').GlyphUniforms, reducedMotion: boolean,
 *           hero: { element: HTMLElement, mask: ImageData } }} options
 */
export function createCityLife({ glyphs, reducedMotion, hero, pixelRatio }) {
  const heroMask = new DataTexture(new Uint8Array(hero.mask.data.buffer), hero.mask.width, hero.mask.height, RGBAFormat);
  heroMask.magFilter = NearestFilter;
  heroMask.minFilter = NearestFilter;
  heroMask.needsUpdate = true;

  /** Ring centers in page CSS pixels (y down) and start time in seconds; time -1 = unused. */
  const ripples = Array.from({ length: RIPPLE_COUNT }, () => new Vector3(0, 0, -1));
  /** Pointer in page CSS pixels (y down); z = how strongly glyphs move away from it, 0..1. */
  const pointer = new Vector3(-1e5, -1e5, 0);
  let lastPointerSeconds = -1e5;

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader: `${glyphChunk}\n${fragmentShader}`,
    defines: { RIPPLE_COUNT },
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
      uIntro: { value: reducedMotion ? 1 : 0 },
      uRipples: { value: ripples },
      uPointer: { value: pointer },
      uTime: { value: 0 },
    },
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;

  let nextRipple = 0;
  let lastRipple = { x: -1e5, y: -1e5 };
  /** @param {PointerEvent} event */
  function addRipple(event) {
    if (reducedMotion) return;
    const x = event.clientX;
    const y = event.clientY + window.scrollY;
    // Same clock as the frame time the shader receives (requestAnimationFrame time in seconds).
    const now = performance.now() / 1000;
    pointer.x = x;
    pointer.y = y;
    lastPointerSeconds = now;
    if (Math.hypot(x - lastRipple.x, y - lastRipple.y) < RIPPLE_STEP) return;
    lastRipple = { x, y };
    ripples[nextRipple].set(x, y, now);
    nextRipple = (nextRipple + 1) % RIPPLE_COUNT;
  }
  window.addEventListener('pointermove', addRipple, { passive: true });
  window.addEventListener('pointerdown', addRipple, { passive: true });

  /**
   * @type {{ width: number, height: number, cellSize: number, data: Uint8Array, texture: DataTexture,
   *          life: import('../../lib/gameOfLife.js').LifeGrid, trail: Float32Array } | null}
   */
  let state = null;
  let stepTimer = 0;
  let spawnTimer = 0;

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
      data,
      texture,
      life: reducedMotion ? emptyLife : placeRandomSoup(emptyLife, 0, 0, columns, rows, START_DENSITY, Math.random),
      trail: new Float32Array(columns * rows),
    };
    writeLifeToTexture();
    material.uniforms.uCells.value = texture;
    material.uniforms.uGrid.value.set(columns, rows);
    material.uniforms.uCellSize.value = cellSize;
  }

  function spawn() {
    const { life } = state;
    const left = Math.floor(Math.random() * life.columns);
    const top = Math.floor(Math.random() * life.rows);
    if (Math.random() < SOUP_SHARE) {
      state.life = placeRandomSoup(life, left, top, SOUP.width, SOUP.height, SOUP.density, Math.random);
    } else {
      const pattern = PATTERN_LIST[Math.floor(Math.random() * PATTERN_LIST.length)];
      state.life = placePattern(life, pattern, left, top, Math.random() < 0.5, Math.random() < 0.5);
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

  /** @param {import('../stage.js').FrameState} frame */
  function update({ time, delta, viewport }) {
    // Round the box to whole device pixels; on 125% or 150% screen scaling a CSS size would give uneven gaps.
    const targetCellSize = viewport.width < NARROW_WIDTH ? CELL_SIZE_NARROW : CELL_SIZE;
    const cellDevice = Math.max(3, Math.round(targetCellSize * pixelRatio));
    const cellSize = cellDevice / pixelRatio;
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

    if (reducedMotion) return;
    uniforms.uIntro.value = Math.min(1, uniforms.uIntro.value + delta / INTRO_SECONDS);

    const isPointerActive = performance.now() / 1000 - lastPointerSeconds < POINTER_HOLD_SECONDS;
    const ease = isPointerActive ? POINTER_EASE_IN : POINTER_EASE_OUT;
    pointer.z += ((isPointerActive ? 1 : 0) - pointer.z) * Math.min(1, delta * ease);

    spawnTimer -= delta;
    if (spawnTimer <= 0) {
      spawn();
      spawnTimer = SPAWN_MIN_SECONDS + Math.random() * (SPAWN_MAX_SECONDS - SPAWN_MIN_SECONDS);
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
