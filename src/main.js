import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import '@fontsource/great-vibes';
import './styles.css';
import { createStage } from './webgl/stage.js';
import { createCityLife } from './webgl/city-life/cityLife.js';
import { createGlyphUniforms } from './webgl/shared/glyphAtlas.js';
import { renderTextImage } from './lib/renderTextImage.js';
import { renderSvgMask } from './lib/renderSvgMask.js';
import butterflySvg from './assets/butterfly.svg?raw';
import { startEvolution } from './lib/evolution.js';
import { startMlVisuals } from './lib/mlVisuals.js';
import { createPenguinSvg } from './lib/pixelPenguin.js';
import { startPixelGlass } from './lib/pixelGlass.js';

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

/** About text: normal smooth text that breaks into ASCII glyphs where the pointer passes. */
const ABOUT_LINES = ['im like a concept', 'or smthn haha.', 'In between times', 'Above Space.'];
/** Press Start 2P capitals are about 84px tall at 96px, so 88px keeps the rows close. */
const ABOUT_LINE_HEIGHT = 88;
const ABOUT_FONT = '400 96px "Press Start 2P"';

/** Size of the butterfly drawing, the same as the width and height in src/assets/butterfly.svg. */
const BUTTERFLY_WIDTH = 920;
const BUTTERFLY_HEIGHT = 570;

/** Closing title under the film strip, in a cursive signature font, drawn with glyphs. */
const END_LINES = ['The End'];
/** Great Vibes has tall loops above and below the letters, so the line height is larger than the font size. */
const END_LINE_HEIGHT = 230;
const END_FONT = '400 170px "Great Vibes"';

/** Fonts that canvas drawings need; canvas does not wait for web fonts by itself. */
const CANVAS_FONTS = [HERO_FONT, ABOUT_FONT, END_FONT];

function loadCanvasFonts() {
  return Promise.all(CANVAS_FONTS.map((font) => document.fonts.load(font)));
}

async function main() {
  // The SVG butterfly shows when WebGL is missing; with WebGL the grid draws it with glyphs.
  const butterflyElement = document.querySelector('.butterfly');
  butterflyElement.innerHTML = butterflySvg;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The canvas animates with or without WebGL; with WebGL the grid draws it with glyphs.
  const evolutionElement = document.querySelector('#evolution-stage');
  const evolutionCanvas = startEvolution(evolutionElement, reducedMotion);
  // ASCII machine learning visuals beside the CV sections; plain canvas text, so they work without WebGL.
  startMlVisuals(reducedMotion);
  // Pixel penguin in the header brand and pixel glass in the corners; plain DOM and canvas, so they work without WebGL.
  document.querySelector('.brand-logo').innerHTML = createPenguinSvg();
  startPixelGlass(reducedMotion);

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
  // The butterfly next to the hero text reads this ratio, so it is exactly as tall as the two text lines.
  document.documentElement.style.setProperty('--hero-ratio', String(heroMask.width / heroMask.height));

  const aboutElement = document.querySelector('#about-type');
  // The about text sits on the right side of the page, so its lines end on the same right edge.
  const aboutMask = renderTextImage(ABOUT_LINES, ABOUT_LINE_HEIGHT, ABOUT_FONT, '0px', 'right');
  aboutElement.style.aspectRatio = `${aboutMask.width} / ${aboutMask.height}`;

  const endElement = document.querySelector('#end-type');
  const endMask = renderTextImage(END_LINES, END_LINE_HEIGHT, END_FONT, '0px');
  endElement.style.aspectRatio = `${endMask.width} / ${endMask.height}`;

  document.documentElement.classList.add('has-webgl');
  const butterflyMask = await renderSvgMask(butterflySvg, BUTTERFLY_WIDTH, BUTTERFLY_HEIGHT);

  const grid = createCityLife({
    glyphs: createGlyphUniforms(),
    reducedMotion,
    hero: { element: heroElement, mask: heroMask },
    about: { element: aboutElement, mask: aboutMask },
    butterfly: { element: butterflyElement, mask: butterflyMask },
    evolution: { element: evolutionElement, canvas: evolutionCanvas },
    end: { element: endElement, mask: endMask },
    pixelRatio: stage.pixelRatio,
  });
  stage.add(grid.mesh, grid.update);
}

main();
