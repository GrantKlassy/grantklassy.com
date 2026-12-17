import { create } from 'zustand'

// One set of defaults and limits for the renderer, simulation and debug controls.
function dial(group: string, title: string, value: number, min: number, max: number, step: number) {
  return { group, title, value, min, max, step }
}
export const parameters = {
  frontWidth: dial('Camera', 'Front width (px)', 160, 60, 600, 1),
  zoom: dial('Camera', 'Initial zoom', 1, 0.5, 2, 0.01),
  yaw: dial('Camera', 'Initial yaw (°)', -12, -180, 180, 1),
  elevation: dial('Camera', 'Initial pitch (°)', 13, -80, 80, 1),
  perspective: dial('Camera', 'Perspective distance', 19, 10, 40, 0.5),
  rotateSpeed: dial('Camera', 'Orbit speed', 0.68, 0.1, 3, 0.01),
  zoomSpeed: dial('Camera', 'Wheel speed', 1.15, 0.1, 3, 0.05),
  damping: dial('Camera', 'Orbit damping', 0.13, 0.02, 1, 0.01),

  idle: dial('Timing', 'Click timeout (s)', 3, 0.5, 30, 0.5),
  approach: dial('Timing', 'Move in (s)', 0.86, 0.1, 3, 0.01),
  duration: dial('Timing', 'Return (s)', 1, 0.1, 4, 0.05),
  speed: dial('Timing', 'Simulation speed', 1, 0.05, 1, 0.05),

  gravity: dial('Physics', 'Gravity Y', 0, -30, 30, 0.1),
  drift: dial('Physics', 'Drift', 0.35, 0, 4, 0.05),
  frontDepth: dial('Physics', 'Letter depth', 0.001, 0.001, 3, 0.001),
  playDepth: dial('Physics', 'Letter depth', 1, 0.1, 3, 0.05),
  drag: dial('Physics', 'Linear drag', 0.27, 0, 3, 0.01),
  spinDrag: dial('Physics', 'Angular drag', 0.65, 0, 3, 0.01),
  bounce: dial('Physics', 'Restitution', 0.54, 0, 1, 0.01),
  friction: dial('Physics', 'Friction', 0.45, 0, 2, 0.01),
  grab: dial('Physics', 'Grab stiffness', 25, 5, 40, 1),
  throwPower: dial('Physics', 'Throw power', 1, 0, 3, 0.05),

  impulse: dial('Explosions', 'Blast impulse', 2, 0, 3, 0.05),
  spin: dial('Explosions', 'Spin', 1.5, 0, 3, 0.05),
  chargeDelay: dial('Explosions', 'Hold delay (s)', 0.24, 0, 1, 0.01),
  chargeTime: dial('Explosions', 'Charge time (s)', 1.05, 0.1, 3, 0.05),
  chargePower: dial('Explosions', 'Charge boost', 1.4, 0, 3, 0.05),
  pull: dial('Explosions', 'Attraction', 1, 0, 2, 0.05),
  swirl: dial('Explosions', 'Swirl', 1, 0, 2, 0.05),

  brightness: dial('Lighting', 'Brightness', 1, 0, 2, 0.01),
  hue: dial('Lighting', 'Light hue (°)', 242, 0, 360, 1),
  colorStep: dial('Lighting', 'Hue per blast (°)', 67, 0, 360, 1),
  chrome: dial('Lighting', 'Chrome edges', 1, 0, 1, 0.01),
  highlights: dial('Lighting', 'Highlights', 1, 0, 2, 0.05),
  flash: dial('Lighting', 'Flash', 1, 0, 3, 0.05),
  decay: dial('Lighting', 'Flash decay', 4.5, 0.5, 10, 0.1),
  pointer: dial('Lighting', 'Pointer light', 1, 0, 3, 0.05),
  fade: dial('Lighting', 'Pointer fade (s)', 2, 0.1, 5, 0.1),
  lamp: dial('Lighting', 'Light distance', 3.2, 0.5, 10, 0.1),
  shadows: dial('Lighting', 'Shadow opacity', 0.16, 0, 1, 0.01),

  count: dial('Particles', 'Spark count', 145, 0, 400, 1),
  trails: dial('Particles', 'Trail steps', 6, 0, 10, 1),
  size: dial('Particles', 'Spark size', 1, 0.1, 3, 0.05),
  velocity: dial('Particles', 'Launch speed', 1, 0.1, 3, 0.05),
  lifetime: dial('Particles', 'Lifetime (s)', 1.35, 0.1, 4, 0.05),
  fall: dial('Particles', 'Fall acceleration', 6, -10, 30, 0.5),
  resistance: dial('Particles', 'Air resistance', 1.45, 0, 4, 0.05),
  sparkHue: dial('Particles', 'Spark hue (°)', 360, 0, 360, 1),
  spread: dial('Particles', 'Hue spread (°)', 360, 0, 360, 1),
}
export type Parameter = keyof typeof parameters
export type Settings = Record<Parameter, number>
export const keys = Object.keys(parameters) as Parameter[]
export const defaults = Object.fromEntries(keys.map(k => [k, parameters[k].value])) as Settings
const storageKey = 'grantklassy.tuning.v1'

function normalize(key: Parameter, value: number) {
  const { min, max, step } = parameters[key]
  const steps = Math.round((Math.max(min, Math.min(max, value)) - min) / step)
  return Number((min + steps * step).toFixed(6))
}

function load() {
  const result = { ...defaults }
  if (typeof window === 'undefined') return result
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    // Old saves included the orange palette even if only unrelated settings changed.
    if ('launch' in saved && saved.sparkHue === 28 && saved.spread === 40) {
      saved.sparkHue = defaults.sparkHue
      saved.spread = defaults.spread
    }
    for (const key of keys) {
      const { min, max } = parameters[key]
      const value = saved[key]
      if (Number.isFinite(value) && value >= min && value <= max) result[key] = normalize(key, value)
    }
  } catch {
    /* Storage may be disabled. */
  }
  return result
}

export const useTuning = create<Settings>(load)
export const settings = useTuning.getState
export function tune(key: Parameter, value: number) {
  if (Number.isFinite(value)) useTuning.setState({ [key]: normalize(key, value) })
}
export function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings()))
    return true
  } catch {
    return false
  }
}
