import { Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import vertexShader from './reveal.vert.glsl?raw';
import fragmentShader from './reveal.frag.glsl?raw';
import { rectToStage } from '../../lib/rectToStage.js';
import { revealProgress } from '../../lib/revealProgress.js';

/** How fast the shown progress follows the scroll progress (per second). */
const FOLLOW_SPEED = 4;

const sharedGeometry = new PlaneGeometry(1, 1);

/**
 * A plane that sits over a DOM element and reveals a texture with noisy pixels on scroll.
 * @param {HTMLElement} element
 * @param {import('three').Texture} texture
 * @param {{ reducedMotion: boolean }} options
 */
export function createPixelReveal(element, texture, { reducedMotion }) {
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    uniforms: {
      uTexture: { value: texture },
      uProgress: { value: reducedMotion ? 1 : 0 },
      uSize: { value: new Vector2(1, 1) },
      uImageSize: { value: new Vector2(texture.image.width, texture.image.height) },
      uSeed: { value: Math.random() * 100 },
    },
  });
  const mesh = new Mesh(sharedGeometry, material);

  /** @param {import('../stage.js').FrameState} frame */
  function update({ delta, viewport }) {
    const rect = element.getBoundingClientRect();
    mesh.visible = rect.bottom > 0 && rect.top < viewport.height;
    if (!mesh.visible) return;

    const box = rectToStage(rect, viewport);
    mesh.position.set(box.x, box.y, 0);
    mesh.scale.set(box.width, box.height, 1);

    const uniforms = material.uniforms;
    uniforms.uSize.value.set(box.width, box.height);
    const target = reducedMotion ? 1 : revealProgress(rect, viewport.height);
    uniforms.uProgress.value += (target - uniforms.uProgress.value) * Math.min(1, delta * FOLLOW_SPEED);
  }

  return { mesh, update };
}
