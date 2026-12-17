export const stepSeconds = 1 / 60
export const maxCatchUpSteps = 6
export const maxFrameSeconds = 0.052
export const hullSamples = 32
export const minWallHalfExtent = 3

export const launch = {
  baseStrength: 0.48,
  distanceStrength: 0.62,
  lateralSpeed: 2.3,
  lateralSpread: 3.4,
  lift: 2,
  spread: 8,
  radialSpeed: 2.8,
  spinSpeed: 14,
} as const

export const attraction = {
  damping: 0.94,
  pull: 0.58,
  swirl: 0.24,
  spin: 3,
  maxSpeed: 17,
} as const

export const grab = {
  damping: 1.65,
  maxSpeed: 32,
  correction: 6,
  tilt: 0.4,
  throwTwist: 0.6,
  velocityWeight: 0.6,
  minSampleMs: 8,
  stationaryMs: 100,
} as const
