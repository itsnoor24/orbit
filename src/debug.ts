export type PerfSample = {
  fps: number
  calls: number
  triangles: number
  dpr: number
  shadows: boolean
  x: number
  y: number
  z: number
}

export const debugSink: { onSample: ((sample: PerfSample) => void) | null } = {
  onSample: null,
}

export const qualitySink = {
  dpr: 1,
  shadows: true,
}
