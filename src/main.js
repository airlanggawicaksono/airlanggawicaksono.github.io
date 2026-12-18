import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import './styles.css';
import { createStage } from './webgl/stage.js';
import { createCityLife } from './webgl/city-life/cityLife.js';
import { createGlyphUniforms } from './webgl/shared/glyphAtlas.js';
import { renderTextImage } from './lib/renderTextImage.js';
import { renderSvgMask } from './lib/renderSvgMask.js';
import butterflySvg from './assets/butterfly.svg?raw';
import { startEvolution } from './lib/evolution.js';
import { startMlVisuals } from './lib/mlVisuals.js';
import tuxSvg from './assets/tux.svg?raw';
import { startPixelGlass } from './lib/pixelGlass.js';
import { startPixelPhotoEdge } from './lib/pixelPhotoEdge.js';
import { createPageLeave } from './lib/pageLeave.js';
import { createPixelDissolve } from './lib/pixelDissolve.js';
import { startCircuitScene } from './lib/circuitScene.js';

/**
 * Hero text, drawn on a canvas as wide as the text. The background boxes read this canvas,
 * so every box inside a letter shows a glyph.
 * Font: Press Start 2P (SIL Open Font License), the same font as the brand name in the header.
 */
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

/** Fonts that canvas drawings need; canvas does not wait for web fonts by itself. */
const CANVAS_FONTS = [HERO_FONT, ABOUT_FONT];

/** The Tux logo is drawn on a canvas of this many pixels per side, then scaled up with hard pixel edges. */
const TUX_PIXELS = 24;
/** Alpha (0 to 255) from which a canvas pixel of the Tux counts as filled; lower keeps the thin lines. */
const TUX_ALPHA_THRESHOLD = 64;

/**
 * Replace the Tux SVG in an element with a small canvas of the same drawing, where every pixel is
 * fully white or empty. CSS scales the canvas up with image-rendering: pixelated.
 * @param {HTMLElement} element
 */
async function drawPixelTux(element) {
  // In an image, currentColor has no text color to follow, so the fill is set to white here.
  const svg = tuxSvg.replace('fill="currentColor"', 'fill="#ffffff"');
  const pixels = await renderSvgMask(svg, TUX_PIXELS, TUX_PIXELS);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const filled = pixels.data[index + 3] >= TUX_ALPHA_THRESHOLD;
    pixels.data[index] = 255;
    pixels.data[index + 1] = 255;
    pixels.data[index + 2] = 255;
    pixels.data[index + 3] = filled ? 255 : 0;
  }
  const canvas = document.createElement('canvas');
  canvas.width = TUX_PIXELS;
  canvas.height = TUX_PIXELS;
  canvas.getContext('2d').putImageData(pixels, 0, 0);
  element.replaceChildren(canvas);
}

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
  // Tux in the header brand and pixel glass in the corners; plain DOM and canvas, so they work without WebGL.
  // The SVG shows first; drawPixelTux then swaps it for a pixelated copy.
  const brandLogo = document.querySelector('.brand-logo');
  brandLogo.innerHTML = tuxSvg;
  drawPixelTux(brandLogo).catch((error) => console.warn('The pixel Tux could not be drawn, keeping the SVG.', error));
  const pixelGlass = startPixelGlass(reducedMotion);
  startPixelPhotoEdge(document.querySelector('.about-photo'));
  startCircuitScene(document.querySelector('.circuit-scene'), reducedMotion);
  // Scrolling into the new page clears the old page box by box; the DOM part works without WebGL too.
  const leavingElements = [...document.querySelectorAll('.topbar-col, .bottombar p')];
  const dissolves = leavingElements.map((element, index) => createPixelDissolve(element, 100 + index));
  const pageLeave = createPageLeave(document.querySelector('.next-page'), reducedMotion, (progress) => {
    dissolves.forEach((setProgress) => setProgress(progress));
    pixelGlass.setLeave(progress);
  });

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
  const heroLines = Array.from(heroElement.querySelectorAll('.hero-type-text > span'), line => line.textContent);
  const heroMask = renderTextImage(heroLines, HERO_LINE_HEIGHT, HERO_FONT, HERO_LETTER_SPACING);
  heroElement.style.aspectRatio = `${heroMask.width} / ${heroMask.height}`;
  // The butterfly next to the hero text reads this ratio, so it is exactly as tall as the two text lines.
  document.documentElement.style.setProperty('--hero-ratio', String(heroMask.width / heroMask.height));

  const aboutElement = document.querySelector('#about-type');
  // The about text sits right under its heading, so its lines start on the same left edge as the heading.
  const aboutMask = renderTextImage(ABOUT_LINES, ABOUT_LINE_HEIGHT, ABOUT_FONT, '0px', 'left');
  aboutElement.style.aspectRatio = `${aboutMask.width} / ${aboutMask.height}`;

  document.documentElement.classList.add('has-webgl');
  const butterflyMask = await renderSvgMask(butterflySvg, BUTTERFLY_WIDTH, BUTTERFLY_HEIGHT);

  const grid = createCityLife({
    glyphs: createGlyphUniforms(),
    reducedMotion,
    hero: { element: heroElement, mask: heroMask },
    about: { element: aboutElement, mask: aboutMask },
    butterfly: { element: butterflyElement, mask: butterflyMask },
    evolution: { element: evolutionElement, canvas: evolutionCanvas },
    leave: pageLeave.progress,
    beforeFrame: pageLeave.stepScroll,
    pixelRatio: stage.pixelRatio,
  });
  stage.add(grid.mesh, grid.update);
}

main();
