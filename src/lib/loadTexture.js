import { TextureLoader } from 'three';

// TextureLoader requests images with crossOrigin "anonymous", so CORS images (Picsum) can be used in WebGL.
const loader = new TextureLoader();

/**
 * Load an image from a URL as a texture.
 * The color space stays the default, so the shader outputs the image colors unchanged.
 * @param {string} url
 * @returns {Promise<import('three').Texture>}
 */
export function loadTexture(url) {
  return loader.loadAsync(url);
}
