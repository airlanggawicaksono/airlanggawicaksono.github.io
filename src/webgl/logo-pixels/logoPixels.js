import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector2 } from 'three';
import vertexShader from './logo.vert.glsl?raw';
import fragmentShader from './logo.frag.glsl?raw';
import { rectToStage } from '../../lib/rectToStage.js';

const INTRO_SECONDS = 1.6;
/** Share of a grid cell the point covers; the rest is the gap between pixels. */
const POINT_FILL = 0.82;
const MOUSE_FOLLOW_SPEED = 10;
const STRENGTH_FOLLOW_SPEED = 3;

/**
 * The logo as one point per sampled pixel. Points fly in on load and move away from the mouse.
 * @param {HTMLElement} element  square element that holds the logo
 * @param {import('../../lib/sampleLogoPixels.js').LogoSample} sample
 * @param {{ reducedMotion: boolean }} options
 */
export function createLogoPixels(element, sample, { reducedMotion }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(sample.positions, 3));
  geometry.setAttribute('aColor', new BufferAttribute(sample.colors, 3));
  geometry.setAttribute('aSeed', new BufferAttribute(sample.seeds, 1));

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: false,
    uniforms: {
      uTime: { value: 0 },
      uIntro: { value: reducedMotion ? 1 : 0 },
      uScale: { value: 1 },
      uPointSize: { value: 1 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uMouse: { value: new Vector2(1e5, 1e5) },
      uMouseStrength: { value: 0 },
    },
  });

  const points = new Points(geometry, material);
  points.frustumCulled = false;

  const pointer = { x: 0, y: 0, isInside: false };
  window.addEventListener(
    'pointermove',
    (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.isInside = true;
    },
    { passive: true },
  );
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
    uniforms.uScale.value = box.width;
    uniforms.uPointSize.value = (box.width / sample.columns) * POINT_FILL;
    if (!reducedMotion) {
      uniforms.uIntro.value = Math.min(1, uniforms.uIntro.value + delta / INTRO_SECONDS);
    }

    // Pointer in logo coordinates: origin at the logo center, y up.
    localPointer.set(pointer.x - (rect.left + rect.width / 2), rect.top + rect.height / 2 - pointer.y);
    uniforms.uMouse.value.lerp(localPointer, Math.min(1, delta * MOUSE_FOLLOW_SPEED));

    const targetStrength = pointer.isInside && !reducedMotion ? 1 : 0;
    uniforms.uMouseStrength.value +=
      (targetStrength - uniforms.uMouseStrength.value) * Math.min(1, delta * STRENGTH_FOLLOW_SPEED);
  }

  return { points, update };
}
