import './styles.css';
import logoUrl from '../assets/icon.svg?url';
import { createStage } from './webgl/stage.js';
import { createPixelReveal } from './webgl/pixel-reveal/pixelReveal.js';
import { createLogoPixels } from './webgl/logo-pixels/logoPixels.js';
import { createArtTexture } from './lib/artTexture.js';
import { loadImageData } from './lib/loadImageData.js';
import { loadTexture } from './lib/loadTexture.js';
import { sampleLogoPixels } from './lib/sampleLogoPixels.js';
import { setupMenu } from './ui/menu.js';

/** Logo is drawn on a square canvas of this size, then read every LOGO_SAMPLE_STEP px. */
const LOGO_CANVAS_SIZE = 256;
const LOGO_SAMPLE_STEP = 4;

/**
 * Photo from data-image, or the placeholder artwork when the photo cannot load.
 * @param {HTMLElement} element
 * @param {number} index
 */
async function loadWorkTexture(element, index) {
  const label = element.dataset.label ?? '';
  if (!element.dataset.image) return createArtTexture(index, label);
  try {
    return await loadTexture(element.dataset.image);
  } catch (error) {
    console.warn(`Photo did not load, using the placeholder: ${element.dataset.image}`, error);
    return createArtTexture(index, label);
  }
}

async function setupWork(stage, reducedMotion) {
  const figures = [...document.querySelectorAll('[data-reveal]')];
  await Promise.all(
    figures.map(async (element, index) => {
      const texture = await loadWorkTexture(element, index);
      const reveal = createPixelReveal(element, texture, { reducedMotion });
      stage.add(reveal.mesh, reveal.update);
    }),
  );
}

async function setupLogo(stage, reducedMotion) {
  const imageData = await loadImageData(logoUrl, LOGO_CANVAS_SIZE);
  const sample = sampleLogoPixels(imageData, LOGO_SAMPLE_STEP, Math.random);
  const logo = createLogoPixels(document.querySelector('#logo'), sample, { reducedMotion });
  stage.add(logo.points, logo.update);
}

async function main() {
  setupMenu(document.querySelector('.menu-button'), document.querySelector('#menu'));

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let stage;
  try {
    stage = createStage(document.querySelector('#stage'));
  } catch (error) {
    console.warn('WebGL is not available, showing the static page.', error);
    document.documentElement.classList.add('no-webgl');
    return;
  }

  // Logo and photos load at the same time; the logo does not wait for the photos.
  await Promise.all([setupLogo(stage, reducedMotion), setupWork(stage, reducedMotion)]);
}

main();
