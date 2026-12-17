import { maxCatchUpSteps, stepSeconds } from '../constants/physics'

// Bound catch-up after stalls so a slow frame cannot start a spiral of work.
export function fixedStepper(step: () => void) {
  let remaining = 0
  return (delta: number) => {
    remaining += Math.min(Math.max(delta, 0), maxCatchUpSteps * stepSeconds)
    while (remaining + 1e-10 >= stepSeconds) {
      step()
      remaining = Math.max(0, remaining - stepSeconds)
    }
    return remaining / stepSeconds
  }
}
