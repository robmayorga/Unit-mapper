import { encodePng } from '../scripts/png-lib.mjs';

/** A wide image so the app's resize step has to bring the long edge down to 1280. */
export function makeTestPng(width: number, height: number): Buffer {
  const rgba = new Uint8Array(width * height * 4);
  const colors = [
    [76, 141, 255],
    [243, 154, 46],
    [61, 206, 87],
    [255, 93, 82],
  ];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const band = Math.min(3, Math.floor((x / width) * 4));
      const color = colors[band];
      const i = (y * width + x) * 4;
      rgba[i] = color[0];
      rgba[i + 1] = color[1];
      rgba[i + 2] = color[2];
      rgba[i + 3] = 255;
    }
  }
  return encodePng(width, height, rgba);
}
