export function resolutionLimit(deviceScale: number, pixels: number) {
  return Math.max(0.6, Math.min(2, deviceScale, Math.sqrt(3_000_000 / pixels)))
}

export function adaptiveScale(limit: number) {
  let scale = limit
  let samples = 0
  let seconds = 0
  return (delta: number) => {
    // Discard idle gaps. Measure sustained load, with hysteresis to avoid oscillation.
    if (delta > 0.25 || delta <= 0) {
      samples = seconds = 0
      return
    }
    seconds += delta
    if (++samples < 30) return
    const average = seconds / samples
    samples = seconds = 0
    const next =
      average > 1 / 46
        ? Math.max(Math.min(0.7, limit), scale - 0.2)
        : average < 1 / 57
          ? Math.min(limit, scale + 0.1)
          : scale
    if (next !== scale) return (scale = next)
  }
}
