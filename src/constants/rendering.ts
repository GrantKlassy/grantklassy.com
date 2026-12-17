// Use the full pixel budget at rest. During motion, adjust in small steps
// only after a sustained change in frame time.
export const resolution = {
  pixelBudget: 3_000_000,
  minScale: 0.6,
  maxScale: 2,
  motionFloor: 0.7,
  samples: 30,
  idleGap: 0.25,
  slowFps: 46,
  fastFps: 57,
  stepDown: 0.2,
  stepUp: 0.1,
} as const

// World units so the underline scales with the word.
export const restingLink = { color: 0x0000ff, gap: 0.16, thickness: 0.15 } as const

export const background = {
  center: [0.105, 0.107, 0.17],
  outer: [0.008, 0.009, 0.02],
  falloff: 1.65,
} as const

// Match the shader at the midpoint of the top and bottom viewport edges.
const edgeMix = Math.min(1, background.falloff / 2)
export const edgeColor = background.center.map((channel, i) =>
  Math.round(255 * (channel + (background.outer[i]! - channel) * edgeMix)),
)

export const lighting = {
  followRate: 10,
  lampLift: 2,
  poolWidth: 5,
  poolDepth: 4,
  shadowCeiling: 3.6,
  shadowOffset: 0.032,
  shadowRecession: 0.26,
  shadowWidth: 1.25,
  shadowPadding: 0.65,
  shadowDepth: 0.96,
  shadowWidthGrowth: 0.46,
  shadowDepthGrowth: 0.45,
} as const

export const reducedMotion = { impulse: 0.24, flash: 0.24, sparks: 0.1 } as const
export const chargeRings = {
  count: 3,
  innerRadius: 0.98,
  segments: 96,
  radius: 1.6,
  gap: 0.24,
  contraction: 0.7,
  lightness: 0.65,
  pitchRate: 4,
  yawRate: 3,
  pitchOffset: 2,
  yawOffset: 1.2,
  hueRate: 4,
} as const

export const spark = {
  minSpeed: 4,
  speedRange: 13,
  minLife: 0.55,
  lifeRange: 0.6,
  minSize: 0.09,
  sizeRange: 0.11,
  impactLifetime: 0.32,
  impactSize: 0.6,
  impactFlashPerSpeed: 0.025,
} as const
