import { OrthographicCamera, Scene, WebGLRenderer } from 'three';

/**
 * @typedef {{ width: number, height: number }} Viewport  CSS pixels of the layout viewport.
 * @typedef {{ time: number, delta: number, viewport: Viewport }} FrameState
 * @typedef {(frame: FrameState) => void} FrameUpdate
 */

/**
 * One fixed full-screen WebGL canvas for every effect.
 * The orthographic camera works in CSS pixels with (0, 0) at the screen center,
 * so a mesh can be placed exactly over a DOM element.
 * @param {HTMLCanvasElement} canvas
 */
export function createStage(canvas) {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    powerPreference: 'high-performance',
  });
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
  /** @type {Viewport} */
  const viewport = { width: 0, height: 0 };
  /** @type {Set<FrameUpdate>} */
  const updates = new Set();

  function resize() {
    // clientWidth excludes the scrollbar, the same box that getBoundingClientRect uses.
    viewport.width = document.documentElement.clientWidth;
    viewport.height = document.documentElement.clientHeight;
    renderer.setSize(viewport.width, viewport.height, false);
    camera.left = -viewport.width / 2;
    camera.right = viewport.width / 2;
    camera.top = viewport.height / 2;
    camera.bottom = -viewport.height / 2;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  let frameId = 0;
  let lastTime = performance.now();

  function frame(now) {
    const delta = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    const state = { time: now / 1000, delta, viewport };
    for (const update of updates) update(state);
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(frame);
  }

  // Stop rendering while the tab is hidden.
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frameId);
    if (!document.hidden) {
      lastTime = performance.now();
      frameId = requestAnimationFrame(frame);
    }
  });
  frameId = requestAnimationFrame(frame);

  return {
    /** Device pixels per CSS pixel used by the renderer; point sizes need it. */
    pixelRatio,
    /**
     * @param {import('three').Object3D} object
     * @param {FrameUpdate} update
     */
    add(object, update) {
      scene.add(object);
      updates.add(update);
    },
  };
}
