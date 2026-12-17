import { resolution } from '../constants/rendering'

export function resolutionLimit(deviceScale: number, pixels: number) {
  const { minScale, maxScale, pixelBudget } = resolution
  return Math.max(minScale, Math.min(maxScale, deviceScale, Math.sqrt(pixelBudget / pixels)))
}

export function adaptiveScale(limit: number) {
  const floor = Math.min(resolution.motionFloor, limit)
  let scale = limit
  let samples = 0
  let seconds = 0
  return (delta: number) => {
    // Discard idle gaps. Measure sustained load, with hysteresis to avoid oscillation.
    if (delta > resolution.idleGap || delta <= 0) {
      samples = seconds = 0
      return
    }
    seconds += delta
    if (++samples < resolution.samples) return
    const average = seconds / samples
    samples = seconds = 0
    const previous = scale
    if (average > 1 / resolution.slowFps) scale = Math.max(floor, scale - resolution.stepDown)
    else if (average < 1 / resolution.fastFps) scale = Math.min(limit, scale + resolution.stepUp)
    if (scale !== previous) return scale
  }
}
