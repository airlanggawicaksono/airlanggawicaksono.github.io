import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import './styles.css';
import { createStage } from './webgl/stage.js';
import { createPixelReveal } from './webgl/pixel-reveal/pixelReveal.js';
import { createAsciiText } from './webgl/ascii-text/asciiText.js';
import { createCityLife } from './webgl/city-life/cityLife.js';
import { createGlyphUniforms } from './webgl/shared/glyphAtlas.js';
import { createArtTexture } from './lib/artTexture.js';
import { loadTexture } from './lib/loadTexture.js';
import { renderTextImage } from './lib/renderTextImage.js';
import { sampleImagePoints } from './lib/sampleImagePoints.js';
import { setupMenu } from './ui/menu.js';

/**
 * Hero text, drawn on a canvas of HERO_CANVAS size and read every HERO_SAMPLE_STEP px.
 * Press Start 2P advances 1em per character: 18 characters x 125px = 2250px fits in 2400px.
 */
const HERO_LINES = ['SITUATION NORMAL :', 'ALL FUCKED UP'];
const HERO_CANVAS = { width: 2400, height: 440 };
const HERO_FONT = '400 125px "Press Start 2P"';
const HERO_SAMPLE_STEP = 8;

/** Fonts that canvas drawings need; canvas does not wait for web fonts by itself. */
const CANVAS_FONTS = [HERO_FONT, '400 56px "VT323"'];

function loadCanvasFonts() {
  return Promise.all(CANVAS_FONTS.map((font) => document.fonts.load(font)));
}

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

function setupHero(stage, options) {
  const element = document.querySelector('#hero-type');
  element.style.aspectRatio = `${HERO_CANVAS.width} / ${HERO_CANVAS.height}`;
  const imageData = renderTextImage(HERO_LINES, HERO_CANVAS.width, HERO_CANVAS.height, HERO_FONT);
  const sample = sampleImagePoints(imageData, HERO_SAMPLE_STEP, Math.random);
  const text = createAsciiText(element, sample, options);
  stage.add(text.points, text.update);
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

  // Photos start loading now; the glyph atlas and the hero text wait for the fonts.
  const work = setupWork(stage, reducedMotion);
  await loadCanvasFonts();

  const options = { glyphs: createGlyphUniforms(), pixelRatio: stage.pixelRatio, reducedMotion };
  const city = createCityLife(options);
  stage.add(city.mesh, city.update);
  setupHero(stage, options);

  await work;
}

main();
