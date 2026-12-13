import './styles.css';
import logoUrl from '../assets/icon.svg?url';
import { createStage } from './webgl/stage.js';
import { createPixelReveal } from './webgl/pixel-reveal/pixelReveal.js';
import { createLogoPixels } from './webgl/logo-pixels/logoPixels.js';
import { createArtTexture } from './lib/artTexture.js';
import { loadImageData } from './lib/loadImageData.js';
import { sampleLogoPixels } from './lib/sampleLogoPixels.js';

/** Logo is drawn on a square canvas of this size, then read every LOGO_SAMPLE_STEP px. */
const LOGO_CANVAS_SIZE = 256;
const LOGO_SAMPLE_STEP = 4;

async function main() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let stage;
  try {
    stage = createStage(document.querySelector('#stage'));
  } catch (error) {
    console.warn('WebGL is not available, showing the static page.', error);
    document.documentElement.classList.add('no-webgl');
    return;
  }

  document.querySelectorAll('[data-reveal]').forEach((element, index) => {
    const texture = createArtTexture(index, element.dataset.label ?? '');
    const reveal = createPixelReveal(element, texture, { reducedMotion });
    stage.add(reveal.mesh, reveal.update);
  });

  const imageData = await loadImageData(logoUrl, LOGO_CANVAS_SIZE);
  const sample = sampleLogoPixels(imageData, LOGO_SAMPLE_STEP, Math.random);
  const logo = createLogoPixels(document.querySelector('#logo'), sample, { reducedMotion });
  stage.add(logo.points, logo.update);
}

main();
