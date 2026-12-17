// Build-time dimensions in world units, before applying the live letter depth.
export const wordmark = {
  text: 'grantklassy',
  fontFile: 'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
  weight: 800,
  emSize: 2,
  tracking: 0.045,
  baseline: -0.5,
} as const

export const outline = {
  precision: 100_000,
  inset: 0.028,
  miterLimit: 4,
  arcTolerance: 40,
  cleanDistance: 23,
} as const

export const extrusion = {
  curveSegments: 10,
  depth: 0.48,
  bevelThickness: 0.052,
  bevelSize: 0.048,
  bevelSegments: 7,
} as const

export const vertexTolerance = 1e-5
export const capThreshold = extrusion.depth / 2 + extrusion.bevelThickness - vertexTolerance
