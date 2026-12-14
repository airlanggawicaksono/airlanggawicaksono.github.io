import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import './styles.css';
import { createStage } from './webgl/stage.js';
import { createCityLife } from './webgl/city-life/cityLife.js';
import { createGlyphUniforms } from './webgl/shared/glyphAtlas.js';
import { renderTextImage } from './lib/renderTextImage.js';
import { buildSigilButterflyPath, renderButterflyMask } from './lib/sigilButterfly.js';

/**
 * Hero text, drawn on a canvas as wide as the text. The background boxes read this canvas,
 * so every box inside a letter shows a glyph.
 * Font: Press Start 2P (SIL Open Font License), the same font as the brand name in the header.
 */
/** Two rows, left aligned with each other; the block is centered on the page. */
const HERO_LINES = ['WONDER', 'LIKE'];
/** Press Start 2P capitals are about 175px tall at 200px, so 184px leaves almost no gap between the rows. */
const HERO_LINE_HEIGHT = 184;
const HERO_FONT = '400 200px "Press Start 2P"';
/** Press Start 2P is a pixel font with its own spacing; the canvas width follows the text. */
const HERO_LETTER_SPACING = '0px';

/** Second text: normal smooth text that breaks into scattered ASCII glyphs under the brush. */
const ABOUT_LINES = ["I'm Like", 'A Concept.'];
/** Press Start 2P capitals are about 84px tall at 96px, so 88px leaves a small gap between the rows, like the hero. */
const ABOUT_LINE_HEIGHT = 88;
const ABOUT_FONT = '400 96px "Press Start 2P"';
/** Text on the right of the butterfly; same font, line height and effect as the about text. */
const ASIDE_LINES = ['In between times', 'Above Space.'];

/** Fonts that canvas drawings need; canvas does not wait for web fonts by itself. */
const CANVAS_FONTS = [HERO_FONT, ABOUT_FONT, '400 56px "VT323"'];

function loadCanvasFonts() {
  return Promise.all(CANVAS_FONTS.map((font) => document.fonts.load(font)));
}

async function main() {
  // The SVG butterfly shows when WebGL is missing; with WebGL the grid draws it as dots.
  const butterflyPath = buildSigilButterflyPath();
  document.querySelector('#butterfly-path')?.setAttribute('d', butterflyPath);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let stage;
  try {
    stage = createStage(document.querySelector('#stage'));
  } catch (error) {
    console.warn('WebGL is not available, showing the static page.', error);
    document.documentElement.classList.add('no-webgl');
    return;
  }

  // The glyph atlas and the hero text wait for the fonts.
  await loadCanvasFonts();

  const heroElement = document.querySelector('#hero-type');
  const heroMask = renderTextImage(HERO_LINES, HERO_LINE_HEIGHT, HERO_FONT, HERO_LETTER_SPACING);
  heroElement.style.aspectRatio = `${heroMask.width} / ${heroMask.height}`;

  const aboutElement = document.querySelector('#about-type');
  const aboutMask = renderTextImage(ABOUT_LINES, ABOUT_LINE_HEIGHT, ABOUT_FONT, '0px');
  aboutElement.style.aspectRatio = `${aboutMask.width} / ${aboutMask.height}`;
  // The CSS width scales with the mask width, so both texts have the same letter size.
  aboutElement.style.setProperty('--mask-width', String(aboutMask.width));

  const asideElement = document.querySelector('#aside-type');
  const asideMask = renderTextImage(ASIDE_LINES, ABOUT_LINE_HEIGHT, ABOUT_FONT, '0px');
  asideElement.style.aspectRatio = `${asideMask.width} / ${asideMask.height}`;
  asideElement.style.setProperty('--mask-width', String(asideMask.width));

  document.documentElement.classList.add('has-webgl');
  const butterflyElement = document.querySelector('.butterfly');
  const butterflyMask = renderButterflyMask(butterflyPath);

  const grid = createCityLife({
    glyphs: createGlyphUniforms(),
    reducedMotion,
    hero: { element: heroElement, mask: heroMask },
    about: { element: aboutElement, mask: aboutMask },
    aside: { element: asideElement, mask: asideMask },
    butterfly: { element: butterflyElement, mask: butterflyMask },
    pixelRatio: stage.pixelRatio,
  });
  stage.add(grid.mesh, grid.update);
}

main();
