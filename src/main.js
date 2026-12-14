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
const HERO_LINES = ['BEYOND', 'WONDER'];
/** Press Start 2P capitals are about 175px tall at 200px, so 184px leaves almost no gap between the rows. */
const HERO_LINE_HEIGHT = 184;
const HERO_FONT = '400 200px "Press Start 2P"';
/** Press Start 2P is a pixel font with its own spacing; the canvas width follows the text. */
const HERO_LETTER_SPACING = '0px';

/** Fonts that canvas drawings need; canvas does not wait for web fonts by itself. */
const CANVAS_FONTS = [HERO_FONT];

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

  document.documentElement.classList.add('has-webgl');
  const butterflyElement = document.querySelector('.butterfly');
  const butterflyMask = renderButterflyMask(butterflyPath);

  const grid = createCityLife({
    glyphs: createGlyphUniforms(),
    reducedMotion,
    hero: { element: heroElement, mask: heroMask },
    butterfly: { element: butterflyElement, mask: butterflyMask },
    pixelRatio: stage.pixelRatio,
  });
  stage.add(grid.mesh, grid.update);
}

main();
