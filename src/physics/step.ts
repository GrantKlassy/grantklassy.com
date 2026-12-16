// Inner faces of the six Rapier walls, in world units.
export const bounds = { halfWidth: 7, halfDepth: 4, floor: -1.38, ceiling: 5 } as const
export const { floor } = bounds
export const stepSeconds = 1 / 60

// Bound catch-up after stalls so a slow frame cannot start a spiral of work.
export function fixedStepper(step: () => void) {
  let remaining = 0
  return (delta: number) => {
    remaining += Math.min(Math.max(delta, 0), 6 * stepSeconds)
    while (remaining + 1e-10 >= stepSeconds) {
      step()
      remaining = Math.max(0, remaining - stepSeconds)
    }
    return remaining / stepSeconds
  }
}
