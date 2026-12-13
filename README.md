# personal_web

Personal site with WebGL pixel effects. Built with Vite and Three.js.

- Work images appear with a noisy pixel reveal while you scroll (`src/webgl/pixel-reveal/`).
- The hero text is drawn with points; every point is an ASCII glyph that keeps changing and scatters near the mouse or finger (`src/webgl/ascii-text/`).
- The background is a grid of small pixel towns with a sparse Conway's Game of Life drawn as ASCII glyphs (`src/webgl/city-life/`).
- Black and white only. Fonts: Press Start 2P and VT323 (SIL Open Font License), installed from `@fontsource`.

## Run

```sh
npm install
npm run dev      # local dev server with hot reload
npm run build    # production bundle in dist/
npm run preview  # serve dist/
```

Created in [T3 Code](https://t3.codes).
