import { DataTexture, LinearFilter } from 'three'

export function glowTexture(alpha: (x: number, y: number) => number, size = 96) {
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      pixels[(y * size + x) * 4 + 3] = 255 * Math.min(1, alpha(
        2 * (x + 0.5) / size - 1, 2 * (y + 0.5) / size - 1,
      ))
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
