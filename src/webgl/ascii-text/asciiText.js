import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector2 } from 'three';
import glyphChunk from '../shared/glyph.glsl?raw';
import vertexShader from './ascii.vert.glsl?raw';
import fragmentShader from './ascii.frag.glsl?raw';
import { rectToStage } from '../../lib/rectToStage.js';

const INTRO_SECONDS = 1.2;
/** Glyph size as a share of its grid cell; above 1 the glyphs overlap a little, so the text looks denser. */
const GLYPH_SCALE = 1.4;
const MOUSE_FOLLOW_SPEED = 10;
const STRENGTH_FOLLOW_SPEED = 3;

/**
 * Text drawn as points; every point is an ASCII glyph that keeps changing.
 * Glyphs slide in on load. Near the mouse or finger they move a little away and change faster.
 * @param {HTMLElement} element  element that holds the text, same aspect ratio as the sampled image
 * @param {import('../../lib/sampleImagePoints.js').ImagePoints} sample
 * @param {{ glyphs: import('../shared/glyphAtlas.js').GlyphUniforms, pixelRatio: number,
 *           reducedMotion: boolean }} options
 */
export function createAsciiText(element, sample, { glyphs, pixelRatio, reducedMotion }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(sample.positions, 3));
  geometry.setAttribute('aSeed', new BufferAttribute(sample.seeds, 1));

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader: `${glyphChunk}\n${fragmentShader}`,
    transparent: true,
    depthTest: false,
    uniforms: {
      ...glyphs,
      uTime: { value: 0 },
      uIntro: { value: reducedMotion ? 1 : 0 },
      uSize: { value: new Vector2(1, 1) },
      uPointSize: { value: 1 },
      uPixelRatio: { value: pixelRatio },
      uMouse: { value: new Vector2(1e5, 1e5) },
      uMouseStrength: { value: 0 },
    },
  });

  const points = new Points(geometry, material);
  points.frustumCulled = false;

  const pointer = { x: 0, y: 0, isInside: false };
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

  const localPointer = new Vector2();

  /** @param {import('../stage.js').FrameState} frame */
  function update({ time, delta, viewport }) {
    const rect = element.getBoundingClientRect();
    points.visible = rect.bottom > 0 && rect.top < viewport.height;
    if (!points.visible) return;

    const box = rectToStage(rect, viewport);
    points.position.set(box.x, box.y, 0);

    const uniforms = material.uniforms;
    uniforms.uTime.value = time;
    uniforms.uSize.value.set(box.width, box.height);
    uniforms.uPointSize.value = (box.width / sample.columns) * GLYPH_SCALE;
    if (!reducedMotion) {
      uniforms.uIntro.value = Math.min(1, uniforms.uIntro.value + delta / INTRO_SECONDS);
    }

    // Pointer in element coordinates: origin at the element center, y up.
    localPointer.set(pointer.x - (rect.left + rect.width / 2), rect.top + rect.height / 2 - pointer.y);
    uniforms.uMouse.value.lerp(localPointer, Math.min(1, delta * MOUSE_FOLLOW_SPEED));

    const targetStrength = pointer.isInside && !reducedMotion ? 1 : 0;
    uniforms.uMouseStrength.value +=
      (targetStrength - uniforms.uMouseStrength.value) * Math.min(1, delta * STRENGTH_FOLLOW_SPEED);
  }

  return { points, update };
}
