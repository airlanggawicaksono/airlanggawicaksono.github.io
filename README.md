# personal_web

Personal site with WebGL pixel effects. Built with Vite and Three.js.

- The background is one grid of small boxes that scrolls with the page (`src/webgl/city-life/`). Every box is one pixel: a letter of the hero text "Under construction", or a cell of Conway's Game of Life. Every box keeps the same background; only the glyph color changes. Text and life cells are ASCII glyphs that keep changing.
- Black and white only. Fonts: Press Start 2P and VT323 (SIL Open Font License), installed from `@fontsource`. The hero text uses Press Start 2P, the same font as the brand name. New Game of Life cells keep starting at the edge of the hero letters and fly away from them.
- The pointer paints a brush stroke into the grid. The wet paint pushes glyphs away, they push their neighbors, and they come back when the paint dries.

## Run

```sh
npm install
npm run dev      # local dev server with hot reload
npm run build    # production bundle in dist/
npm run preview  # serve dist/
```

Created in [T3 Code](https://t3.codes).
