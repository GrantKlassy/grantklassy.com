// One set of defaults and limits for the renderer, simulation and debug controls.
function dial<Group extends string>(
  group: Group,
  title: string,
  value: number,
  min: number,
  max: number,
  step: number,
) {
  return { group, title, value, min, max, step }
}
export const parameters = {
  frontWidth: dial('Camera', 'Front width (px)', 160, 60, 600, 1),
  zoom: dial('Camera', 'Initial zoom', 1, 0.5, 2, 0.01),
  yaw: dial('Camera', 'Initial yaw (°)', -12, -180, 180, 1),
  elevation: dial('Camera', 'Initial pitch (°)', 13, -80, 80, 1),
  perspective: dial('Camera', 'Perspective distance', 19, 10, 40, 0.5),
  rotateSpeed: dial('Camera', 'Orbit speed', 0.68, 0.1, 3, 0.01),
  panSpeed: dial('Camera', 'Pan speed', 1, 0.1, 3, 0.05),
  zoomSpeed: dial('Camera', 'Wheel speed', 1.15, 0.1, 3, 0.05),
  keyOrbit: dial('Camera', 'Key orbit scale', 1, 0.1, 3, 0.05),
  keyZoom: dial('Camera', 'Key zoom factor', 1.25, 1.05, 2, 0.05),
  damping: dial('Camera', 'Orbit damping', 0.13, 0.02, 1, 0.01),

  idle: dial('Timing', 'Click timeout (s)', 3, 0.5, 30, 0.5),
  approach: dial('Timing', 'Move in (s)', 0.86, 0.1, 3, 0.01),
  resetDuration: dial('Timing', 'Reset view (s)', 0.45, 0, 3, 0.05),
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
  dragThreshold: dial('Physics', 'Drag threshold (px)', 5, 1, 24, 1),
  grab: dial('Physics', 'Grab stiffness', 25, 5, 40, 1),
  throwPower: dial('Physics', 'Throw power', 1, 0, 3, 0.05),
  throwSpeed: dial('Physics', 'Max throw speed', 24, 1, 48, 1),
  throwSpin: dial('Physics', 'Max throw spin', 16, 0, 32, 1),

  impulse: dial('Explosions', 'Blast impulse', 2, 0, 3, 0.05),
  spin: dial('Explosions', 'Spin', 1.5, 0, 3, 0.05),
  falloff: dial('Explosions', 'Blast falloff', 0.38, 0, 2, 0.01),
  chargeDelay: dial('Explosions', 'Hold delay (s)', 0.24, 0, 1, 0.01),
  chargeTime: dial('Explosions', 'Charge time (s)', 1.05, 0.1, 3, 0.05),
  chargePower: dial('Explosions', 'Charge boost', 1.4, 0, 3, 0.05),
  pull: dial('Explosions', 'Attraction', 1, 0, 2, 0.05),
  swirl: dial('Explosions', 'Swirl', 1, 0, 2, 0.05),
  ringOpacity: dial('Explosions', 'Ring opacity', 0.86, 0, 1, 0.01),
  impactThreshold: dial('Explosions', 'Impact threshold', 3, 0, 30, 0.5),
  impactCooldown: dial('Explosions', 'Impact cooldown (s)', 0.14, 0, 1, 0.01),

  brightness: dial('Lighting', 'Brightness', 1, 0, 2, 0.01),
  hue: dial('Lighting', 'Light hue (°)', 242, 0, 360, 1),
  colorStep: dial('Lighting', 'Hue per blast (°)', 67, 0, 360, 1),
  chrome: dial('Lighting', 'Chrome edges', 1, 0, 1, 0.01),
  highlights: dial('Lighting', 'Highlights', 1, 0, 2, 0.05),
  flash: dial('Lighting', 'Flash', 1, 0, 3, 0.05),
  impactFlash: dial('Lighting', 'Impact flash cap', 0.35, 0, 1, 0.01),
  decay: dial('Lighting', 'Flash decay', 4.5, 0.5, 10, 0.1),
  pointer: dial('Lighting', 'Pointer light', 1, 0, 3, 0.05),
  fade: dial('Lighting', 'Pointer fade (s)', 2, 0.1, 5, 0.1),
  lamp: dial('Lighting', 'Light distance', 3.2, 0.5, 10, 0.1),
  shadows: dial('Lighting', 'Shadow opacity', 0.16, 0, 1, 0.01),

  count: dial('Particles', 'Spark count', 145, 0, 400, 1),
  trails: dial('Particles', 'Trail steps', 6, 0, 10, 1),
  trailRate: dial('Particles', 'Trail rate (Hz)', 38, 5, 120, 1),
  impactSparks: dial('Particles', 'Impact sparks (%)', 5.5, 0, 100, 0.5),
  impactPower: dial('Particles', 'Impact power', 0.48, 0, 3, 0.01),
  size: dial('Particles', 'Spark size', 1, 0.1, 3, 0.05),
  velocity: dial('Particles', 'Launch speed', 1, 0.1, 3, 0.05),
  lifetime: dial('Particles', 'Lifetime (s)', 1.35, 0.1, 4, 0.05),
  fall: dial('Particles', 'Fall acceleration', 6, -10, 30, 0.5),
  resistance: dial('Particles', 'Air resistance', 1.45, 0, 4, 0.05),
  sparkHue: dial('Particles', 'Spark hue (°)', 360, 0, 360, 1),
  spread: dial('Particles', 'Hue spread (°)', 360, 0, 360, 1),
}
export type Parameter = keyof typeof parameters
export type Group = (typeof parameters)[Parameter]['group']
export type Settings = Record<Parameter, number>
export const keys = Object.keys(parameters) as Parameter[]
export const groups = [...new Set(keys.map(key => parameters[key].group))]
export const defaults = Object.fromEntries(keys.map(k => [k, parameters[k].value])) as Settings
export const storageKey = 'grantklassy.tuning.v1'
