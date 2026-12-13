/**
 * Load an image (SVG or bitmap) and return its pixels drawn on a square canvas.
 * @param {string} url
 * @param {number} size  canvas width and height in pixels
 * @returns {Promise<ImageData>}
 */
export function loadImageData(url, size) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0, size, size);
      resolve(context.getImageData(0, 0, size, size));
    };
    image.onerror = () => reject(new Error(`Could not load image: ${url}`));
    image.src = url;
  });
}
