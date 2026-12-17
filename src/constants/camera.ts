export const cameraLimits = {
  near: 0.05,
  far: 120,
  minDistance: 2.3,
  minOrbitRange: 46,
  frontMargin: 1.25,
  farPadding: 30,
  maxFrontFraction: 0.85,
  portraitHalfWidth: 5,
  landscapeHalfWidth: 6.25,
  minHalfHeight: 3,
} as const

export const keyOrbitRadians = { horizontal: 0.16, vertical: 0.14 } as const

export const liveDials = [
  { key: 'azimuth', label: 'Azimuth (°)', min: -180, max: 180, step: 0.1 },
  { key: 'elevation', label: 'Elevation (°)', min: -90, max: 90, step: 0.1 },
  { key: 'distance', label: 'Distance', min: cameraLimits.minDistance, max: undefined, step: 0.01 },
] as const

export type OrbitValue = (typeof liveDials)[number]['key']
