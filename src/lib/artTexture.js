import { CanvasTexture } from 'three';

/** Placeholder palettes [dark, mid, light]. Replace the textures with real images later. */
const PALETTES = [
  ['#000000', '#3a3a3a', '#ffffff'],
  ['#000000', '#5a5a5a', '#ffffff'],
  ['#111111', '#2a2a2a', '#dddddd'],
];

const WIDTH = 1200;
const HEIGHT = 800;

/**
 * Draw a placeholder artwork on a canvas and return it as a texture.
 * The drawing depends only on index and label, so it is the same on every load.
 * @param {number} index
 * @param {string} label
 * @returns {CanvasTexture}
 */
export function createArtTexture(index, label) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  const [dark, mid, light] = PALETTES[index % PALETTES.length];

  const gradient = context.createLinearGradient(0, 0, WIDTH, HEIGHT);
  gradient.addColorStop(0, dark);
  gradient.addColorStop(1, mid);
  context.fillStyle = gradient;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.strokeStyle = light;
  context.lineWidth = 3;
  for (let ring = 0; ring < 14; ring += 1) {
    const x = WIDTH / 2 + Math.cos(ring * 0.9 + index) * (120 + ring * 28);
    const y = HEIGHT / 2 + Math.sin(ring * 1.3 + index) * (80 + ring * 18);
    context.globalAlpha = 0.15 + ring * 0.04;
    context.beginPath();
    context.arc(x, y, 40 + ring * 6, 0, Math.PI * 2);
    context.stroke();
  }

  context.globalAlpha = 1;
  context.fillStyle = light;
  context.font = '600 140px ui-sans-serif, system-ui, sans-serif';
  context.fillText(label, 70, HEIGHT - 80);

  return new CanvasTexture(canvas);
}
