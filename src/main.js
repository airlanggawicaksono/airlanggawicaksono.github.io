import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import './styles.css';
import { createStage } from './webgl/stage.js';
import { createPixelReveal } from './webgl/pixel-reveal/pixelReveal.js';
import { createCityLife } from './webgl/city-life/cityLife.js';
import { createGlyphUniforms } from './webgl/shared/glyphAtlas.js';
import { createArtTexture } from './lib/artTexture.js';
import { loadTexture } from './lib/loadTexture.js';
import { renderTextImage } from './lib/renderTextImage.js';
import { setupMenu } from './ui/menu.js';

/**
 * Hero text, drawn on a canvas as wide as the text. The background boxes read this canvas,
 * so every box inside a letter shows a glyph.
 * Bold italic system sans (Helvetica on Mac, Arial on Windows), letter spacing 0 (the canvas default).
 * Arial Bold advances about 3.44em for SNAFU: 3.44 x 400px = 1376px fits in 1600px.
 */
const HERO_LINES = ['SNAFU'];
const HERO_LINE_HEIGHT = 400;
const HERO_FONT = 'italic 700 400px "Helvetica Neue", Helvetica, Arial, sans-serif';
/** Negative spacing (-0.04em of 400px) pulls the letters together; the canvas width follows the text. */
const HERO_LETTER_SPACING = '-16px';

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

  const heroElement = document.querySelector('#hero-type');
  const heroMask = renderTextImage(HERO_LINES, HERO_LINE_HEIGHT, HERO_FONT, HERO_LETTER_SPACING);
  heroElement.style.aspectRatio = `${heroMask.width} / ${heroMask.height}`;

  const grid = createCityLife({
    glyphs: createGlyphUniforms(),
    reducedMotion,
    hero: { element: heroElement, mask: heroMask },
  });
  stage.add(grid.mesh, grid.update);

  await work;
}

main();
