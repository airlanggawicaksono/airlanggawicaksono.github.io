# personal_web

Personal site with WebGL pixel effects. Built with Vite and Three.js.

- Work images appear with a noisy pixel reveal while you scroll (`src/webgl/pixel-reveal/`).
- The background is one grid of small boxes that scrolls with the page (`src/webgl/city-life/`). Every box is one pixel: a letter of the hero text "SNAFU", or a cell of Conway's Game of Life. Every box keeps the same background; only the glyph color changes. Text and life cells are ASCII glyphs that keep changing; near the mouse or finger they change faster.
- Black and white only. Fonts: Press Start 2P and VT323 (SIL Open Font License), installed from `@fontsource`. The hero uses Archivo 900 italic (SIL Open Font License). Glyphs drip down from the hero letters.
- Pointer moves leave small water ripples in the grid.

## Run

```sh
npm install
npm run dev      # local dev server with hot reload
npm run build    # production bundle in dist/
npm run preview  # serve dist/
```

Created in [T3 Code](https://t3.codes).
