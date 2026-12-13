import { DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, Vector2 } from 'three';
import glyphChunk from '../shared/glyph.glsl?raw';
import vertexShader from '../shared/plane.vert.glsl?raw';
import fragmentShader from './city.frag.glsl?raw';
import { generateCityMap } from '../../lib/city.js';
import { PATTERNS, createLifeGrid, placePattern, stepLife } from '../../lib/gameOfLife.js';

const CELL_SIZE = 14;
const LIFE_STEPS_PER_SECOND = 8;
/** A cell alive for this many steps dies, so still shapes disappear. */
const MAX_AGE = 48;
const SPAWN_MIN_SECONDS = 1.5;
const SPAWN_MAX_SECONDS = 4.5;
/** Share of the brightness a dead cell keeps per step. */
const TRAIL_FADE = 0.8;
const PATTERN_LIST = Object.values(PATTERNS);

/**
 * Full-screen background: a grid with small pixel towns and a sparse Game of Life drawn as ASCII glyphs.
 * The simulation runs on the CPU; the shader draws every cell from one data texture.
 * @param {{ glyphs: import('../shared/glyphAtlas.js').GlyphUniforms, accent: import('three').Color, reducedMotion: boolean }} options
 */
export function createCityLife({ glyphs, accent, reducedMotion }) {
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader: `${glyphChunk}\n${fragmentShader}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      ...glyphs,
      uCells: { value: null },
      uGrid: { value: new Vector2(1, 1) },
      uViewport: { value: new Vector2(1, 1) },
      uCellSize: { value: CELL_SIZE },
      uTime: { value: 0 },
      uAccent: { value: accent },
    },
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;

  /**
   * @type {{ width: number, height: number, data: Uint8Array, texture: DataTexture,
   *          life: import('../../lib/gameOfLife.js').LifeGrid, trail: Float32Array } | null}
   */
  let state = null;
  let stepTimer = 0;
  let spawnTimer = 0.5;

  /** @param {{ width: number, height: number }} viewport */
  function build(viewport) {
    const columns = Math.ceil(viewport.width / CELL_SIZE) + 1;
    const rows = Math.ceil(viewport.height / CELL_SIZE) + 1;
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

    state = {
      width: viewport.width,
      height: viewport.height,
      data,
      texture,
      life: createLifeGrid(columns, rows),
      trail: new Float32Array(columns * rows),
    };
    material.uniforms.uCells.value = texture;
    material.uniforms.uGrid.value.set(columns, rows);
  }

  function spawnPattern() {
    const { life } = state;
    const pattern = PATTERN_LIST[Math.floor(Math.random() * PATTERN_LIST.length)];
    const left = Math.floor(Math.random() * life.columns);
    const top = Math.floor(Math.random() * life.rows);
    state.life = placePattern(life, pattern, left, top, Math.random() < 0.5, Math.random() < 0.5);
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
    if (!state || state.width !== viewport.width || state.height !== viewport.height) build(viewport);
    mesh.scale.set(viewport.width, viewport.height, 1);
    material.uniforms.uViewport.value.set(viewport.width, viewport.height);
    material.uniforms.uTime.value = time;
    if (reducedMotion) return;

    spawnTimer -= delta;
    if (spawnTimer <= 0) {
      spawnPattern();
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
