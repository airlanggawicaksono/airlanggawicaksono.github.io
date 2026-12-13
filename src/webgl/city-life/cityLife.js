import { DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, Vector2, Vector4 } from 'three';
import glyphChunk from '../shared/glyph.glsl?raw';
import vertexShader from '../shared/plane.vert.glsl?raw';
import fragmentShader from './city.frag.glsl?raw';
import { generateCityMap } from '../../lib/city.js';
import { PATTERNS, createLifeGrid, placePattern, placeRandomSoup, stepLife } from '../../lib/gameOfLife.js';

/** Box size in CSS pixels. Every box is one pixel of the hero text, a Game of Life cell or a town cell. */
const CELL_SIZE = 12;
const CELL_SIZE_NARROW = 8;
const NARROW_WIDTH = 760;

const LIFE_STEPS_PER_SECOND = 8;
/** A cell alive for this many steps dies, so still shapes disappear. */
const MAX_AGE = 48;
/** Share of all cells alive when the page opens. */
const START_DENSITY = 0.22;
const SPAWN_MIN_SECONDS = 0.3;
const SPAWN_MAX_SECONDS = 0.9;
const SOUP = { width: 14, height: 10, density: 0.4 };
/** Share of the brightness a dead cell keeps per step. */
const TRAIL_FADE = 0.8;
const PATTERN_LIST = Object.values(PATTERNS);

const INTRO_SECONDS = 1.2;
const POINTER_FOLLOW_SPEED = 10;
const STRENGTH_FOLLOW_SPEED = 3;

/**
 * Full-screen grid of boxes that scrolls with the page. Each box shows one of:
 * a hero text pixel (a changing glyph), a live Game of Life cell (a changing glyph) or a town cell.
 * The simulation runs on the CPU; the shader draws every box from one data texture.
 * @param {{ glyphs: import('../shared/glyphAtlas.js').GlyphUniforms, reducedMotion: boolean,
 *           hero: { element: HTMLElement, mask: ImageData } }} options
 */
export function createCityLife({ glyphs, reducedMotion, hero }) {
  const heroMask = new DataTexture(new Uint8Array(hero.mask.data.buffer), hero.mask.width, hero.mask.height, RGBAFormat);
  heroMask.magFilter = NearestFilter;
  heroMask.minFilter = NearestFilter;
  heroMask.needsUpdate = true;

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
      uScroll: { value: 0 },
      uHeroRect: { value: new Vector4(0, 0, 1, 1) },
      uIntro: { value: reducedMotion ? 1 : 0 },
      uPointer: { value: new Vector2(-1e5, -1e5) },
      uPointerStrength: { value: 0 },
      uTime: { value: 0 },
    },
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;

  const pointer = { x: -1e5, y: -1e5, isInside: false };
  /** @param {PointerEvent} event */
  function trackPointer(event) {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.isInside = true;
  }
  /** @param {PointerEvent} event */
  function releaseTouch(event) {
    if (event.pointerType !== 'mouse') pointer.isInside = false;
  }
  window.addEventListener('pointermove', trackPointer, { passive: true });
  window.addEventListener('pointerdown', trackPointer, { passive: true });
  window.addEventListener('pointerup', releaseTouch);
  window.addEventListener('pointercancel', releaseTouch);
  window.addEventListener('pointerout', (event) => {
    if (!event.relatedTarget) pointer.isInside = false;
  });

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
    const city = generateCityMap(columns, rows, Math.random);
    const data = new Uint8Array(columns * rows * 4);
    for (let index = 0; index < city.length; index += 1) {
      data[index * 4] = city[index];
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
    if (Math.random() < 0.5) {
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
    const cellSize = viewport.width < NARROW_WIDTH ? CELL_SIZE_NARROW : CELL_SIZE;
    if (!state || state.width !== viewport.width || state.height !== viewport.height || state.cellSize !== cellSize) {
      build(viewport, cellSize);
    }

    const uniforms = material.uniforms;
    mesh.scale.set(viewport.width, viewport.height, 1);
    uniforms.uViewport.value.set(viewport.width, viewport.height);
    uniforms.uScroll.value = window.scrollY;
    uniforms.uTime.value = time;

    const rect = hero.element.getBoundingClientRect();
    uniforms.uHeroRect.value.set(rect.left, rect.top, rect.width, rect.height);

    if (reducedMotion) return;
    uniforms.uIntro.value = Math.min(1, uniforms.uIntro.value + delta / INTRO_SECONDS);

    uniforms.uPointer.value.lerp(new Vector2(pointer.x, pointer.y), Math.min(1, delta * POINTER_FOLLOW_SPEED));
    const targetStrength = pointer.isInside ? 1 : 0;
    uniforms.uPointerStrength.value +=
      (targetStrength - uniforms.uPointerStrength.value) * Math.min(1, delta * STRENGTH_FOLLOW_SPEED);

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
