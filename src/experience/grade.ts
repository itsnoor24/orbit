import { COURTYARD_SCALE } from './courtyardExpansion'

/**
 * Garden light and the sky share one sun direction so the glow
 * and the light on the courtyard come from the same place.
 * Fog distances stretch with the courtyard so the new walls stay readable.
 * The colors are unchanged.
 */
const fogStretch = COURTYARD_SCALE - 1

export const grade = {
  fog: '#c8bddc',
  fogNear: 6 + fogStretch * 2,
  fogFar: 18 + fogStretch * 20,
  exposure: 1.1,
  clear: '#d9c8dc',
  hemiSky: '#cbb8e6',
  hemiGround: '#e7d2c4',
  hemiIntensity: 0.82,
  ambient: 0.3,
  ambientColor: '#b7a6d6',
  sun: '#ffe7cf',
  sunIntensity: 1.55,
  /** Direction the light travels from, in world space. */
  sunDir: [2.6, 4.8, 14] as const,
  fill: '#cfc4e6',
  fillIntensity: 0.42,
}
