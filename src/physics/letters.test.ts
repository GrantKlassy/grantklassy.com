import { describe, expect, it, beforeAll, vi } from 'vitest'
import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { defaults } from '../constants/tuning'
import { createLetters, prepare, type Letters } from './letters'
import { stepSeconds } from '../constants/physics'
import { fixedStepper } from './step'

const points: number[] = []
for (const x of [-0.4, 0.4]) for (const y of [-0.5, 0.5]) for (const z of [-0.25, 0.25]) points.push(x, y, z)
const hull = Float32Array.from(points)
const word = [-2, -1, 0, 1, 2].map(x => ({ home: new Vector3(x, 0, 0), hull }))
const center = new Vector3()

function view() {
  const camera = new PerspectiveCamera(30, 16 / 9, 0.05, 120)
  camera.position.z = 19
  camera.updateMatrixWorld()
  return camera
}

function projectedHull(camera: PerspectiveCamera, letter: Letters['letters'][number], previous = false) {
  const box = new Box3()
  for (let i = 0; i < letter.hull.length; i += 3) {
    const point = new Vector3().fromArray(letter.hull, i)
    point.applyQuaternion(previous ? letter.lastRotation : letter.rotation)
    point.add(previous ? letter.previous : letter.position)
    box.expandByPoint(point.project(camera))
  }
  return box
}

function advance(sim: Letters, frames: number) {
  for (let i = 0; i < frames; i++) sim.step(stepSeconds)
}

function expectHome(sim: Letters) {
  expect(sim.moving).toBe(false)
  for (const l of sim.letters) {
    expect(l.position.equals(l.home)).toBe(true)
    expect(l.rotation.w).toBe(1)
  }
}

beforeAll(async () => {
  await prepare()
})

describe('letter physics', () => {
  it.each([
    ['x', 1, 2],
    ['x', -1, -2],
    ['y', 1, -2],
    ['y', -1, 2],
  ] as const)('rebounds at the projected %s edge (sign %i, depth offset %i)', (axis, sign, depth) => {
    const camera = view()
    const focus = new Vector3(2, 3, -1)
    camera.position.set(12, 4, -14).add(focus)
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    const home = new Vector3(0, 0, depth).applyQuaternion(camera.quaternion).add(focus)
    const sim = createLetters([{ home, hull }], camera, focus)
    try {
      sim.configure({ ...defaults, drift: 0, drag: 0 })
      sim.blast(center, 0)
      const letter = sim.letters[0]!
      const direction = new Vector3()
      direction[axis] = sign
      direction.applyQuaternion(camera.quaternion)
      letter.body.setLinvel(direction.clone().multiplyScalar(10), true)
      let peak = 0
      for (let i = 0; i < 100; i++) {
        advance(sim, 1)
        const box = projectedHull(camera, letter)
        const edge = sign > 0 ? box.max[axis] : -box.min[axis]
        peak = Math.max(peak, edge)
        if (edge < peak - 0.05) break
      }
      expect(peak).toBeGreaterThan(0.975)
      expect(peak).toBeLessThan(1.025)
      expect(direction.dot(letter.body.linvel())).toBeLessThan(0)
    } finally {
      sim.dispose()
    }
  })

  it('gives a grabbed letter more room on zoom out and fits both poses after a sudden view change', () => {
    const camera = view()
    const focus = new Vector3()
    const sim = createLetters([{ home: center, hull }], camera, focus)
    const letter = sim.letters[0]!
    try {
      sim.grab(0, new Vector3(100, 0, 0))
      advance(sim, 90)
      const x = letter.position.x
      expect(projectedHull(camera, letter).max.x).toBeCloseTo(1, 2)
      camera.position.z *= 2
      camera.updateMatrixWorld()
      advance(sim, 120)
      expect(letter.position.x).toBeGreaterThan(1.9 * x)
      expect(projectedHull(camera, letter).max.x).toBeCloseTo(1, 2)
      sim.throwLetter(new Vector3(5, -2, 1))
      const velocity = letter.body.linvel()
      camera.aspect = 0.55
      camera.zoom = 1.5
      camera.updateProjectionMatrix()
      focus.set(-4, 2, 1)
      camera.position.set(-2, 3, 5)
      camera.lookAt(focus)
      camera.updateMatrixWorld()
      sim.step(0)
      const screen = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)).expandByScalar(1e-6)
      expect(screen.containsBox(projectedHull(camera, letter))).toBe(true)
      expect(screen.containsBox(projectedHull(camera, letter, true))).toBe(true)
      expect(letter.body.linvel()).toEqual(velocity)
    } finally {
      sim.dispose()
    }
  })

  it('tracks the visible top edge when a phone rotates during a drag', () => {
    const camera = view()
    const sim = createLetters([{ home: center, hull }], camera, center)
    try {
      sim.grab(0, new Vector3(0, 100, 0))
      for (const [width, height] of [
        [390, 844],
        [844, 390],
      ] as const) {
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        for (let i = 0; i < 90; i++) sim.step(stepSeconds, (height - 12) / height)
        const top = projectedHull(camera, sim.letters[0]!).max.y
        expect(((1 - top) * height) / 2).toBeCloseTo(6, 0)
      }
    } finally {
      sim.dispose()
    }
  })

  it('keeps the corners of fast-spinning letters on screen in a close portrait view', () => {
    const camera = view()
    camera.aspect = 393 / 684
    camera.fov = (2 * Math.atan(5 / (19 * camera.aspect)) * 180) / Math.PI
    camera.updateProjectionMatrix()
    const sim = createLetters(word, camera, center)
    try {
      sim.blast(center, 0)
      for (const [i, letter] of sim.letters.entries()) {
        letter.body.setLinvel(new Vector3(10 * (i - 2), 8 - i, i * 3), true)
        letter.body.setAngvel(new Vector3(15, -26, 34), true)
      }
      let peak = 0
      for (let i = 0; i < 180; i++) {
        advance(sim, 1)
        for (const letter of sim.letters) {
          const box = projectedHull(camera, letter)
          peak = Math.max(peak, box.max.x, -box.min.x, box.max.y, -box.min.y)
        }
      }
      expect(peak).toBeLessThan(1.005)
    } finally {
      sim.dispose()
    }
  })

  it('limits catch-up work and carries fractional time into the next frame', () => {
    let steps = 0
    const step = fixedStepper(() => steps++)
    expect(step(stepSeconds / 2)).toBeCloseTo(0.5)
    expect(step(10)).toBeCloseTo(0.5)
    expect(steps).toBe(6)
    expect(step(stepSeconds / 2)).toBeCloseTo(0)
    expect(steps).toBe(7)
  })

  it('floats across blasts and throws until the camera drives a single return', () => {
    const camera = view()
    const sim = createLetters(word, camera, center)
    try {
      sim.grab(2, new Vector3(0, 2, 0))
      advance(sim, 45)
      expect(sim.letters[2]!.position.y).toBeCloseTo(2, 1)
      sim.throwLetter(new Vector3(3, -16, 0))
      advance(sim, 40)
      expect(sim.letters[2]!.body.linvel().y).toBeGreaterThan(0)
      expect(sim.letters.every(l => l.position.clone().project(camera).y > -1)).toBe(true)
      advance(sim, 155)
      expect(sim.moving).toBe(true)

      sim.attract(new Vector3(0, 1, 0), 1)
      advance(sim, 90)
      sim.blast(center, 2.4)
      expect(sim.letters.every(l => l.body.linvel().x !== 0 || l.body.linvel().y !== 0)).toBe(true)
      advance(sim, 360)
      expect(sim.moving).toBe(true)
      const poses = sim.letters.map(l => ({ position: l.position.clone(), quaternion: l.rotation.clone() }))
      sim.assemble(poses)
      advance(sim, 90)
      sim.returnStep(0.5)
      for (const [i, l] of sim.letters.entries()) {
        expect(l.position).toEqual(poses[i]!.position.clone().lerp(l.home, 0.5))
        expect(l.rotation.angleTo(poses[i]!.quaternion)).toBeCloseTo(
          l.rotation.angleTo(l.lastRotation.clone().identity()),
        )
      }
      sim.returnStep(1)
      expectHome(sim)
    } finally {
      sim.dispose()
    }
  })

  it('uses zero gravity by default and accepts live gravity and depth edits', () => {
    const sim = createLetters(word, view(), center)
    try {
      sim.configure({ ...defaults, drift: 0 })
      sim.blast(center, 0)
      advance(sim, 120)
      expect(sim.letters[0]!.position.y).toBe(0)
      sim.configure({ ...defaults, gravity: -9.8, drift: 0, playDepth: 2 })
      advance(sim, 12)
      expect(sim.letters[0]!.position.y).toBeLessThan(-0.1)
      const z = sim.letters[0]!.collider.vertices().filter((_, i) => i % 3 === 2)
      expect(Math.max(...z)).toBeCloseTo(0.5)
    } finally {
      sim.dispose()
    }
  })
})

it('leaves sleeping bodies alone during visual edits and applies live throw limits', () => {
  const sim = createLetters([{ home: center, hull }], view(), center)
  const { body } = sim.letters[0]!
  try {
    body.sleep()
    sim.configure({ ...defaults, hue: 90, brightness: 0.8 })
    expect(body.isSleeping()).toBe(true)
    sim.configure({ ...defaults, throwSpeed: 7, throwSpin: 3 })
    sim.grab(0, center)
    sim.throwLetter(new Vector3(100, -80, 0))
    expect(new Vector3().copy(body.linvel()).length()).toBeCloseTo(7)
    expect(new Vector3().copy(body.angvel()).length()).toBeCloseTo(3)
    sim.configure({ ...defaults, throwSpin: 0 })
    sim.grab(0, center)
    sim.throwLetter(new Vector3(50, 10, 0))
    expect(new Vector3().copy(body.angvel()).length()).toBe(0)
  } finally {
    sim.dispose()
  }
})

it.each([
  ['x', 1, 4],
  ['x', -1, -4],
  ['y', 1, -4],
  ['y', -1, 4],
] as const)('launches a nearby letter away along %s (sign %i, depth offset %i)', (axis, sign, depth) => {
  const camera = view()
  camera.position.set(12, 4, -14)
  camera.lookAt(center)
  camera.updateMatrixWorld()
  const home = new Vector3(0, 0, depth)
  home[axis] = sign * 0.65
  home.applyQuaternion(camera.quaternion)
  const sim = createLetters([{ home, hull }], camera, center)
  try {
    sim.blast(center, 1)
    advance(sim, 6)
    const before = home.clone().project(camera)
    const after = sim.letters[0]!.position.clone().project(camera)
    // Cover more than a letter width in 100 ms, regardless of spin and depth.
    const travel = sign * (after[axis] - before[axis])
    expect(travel).toBeGreaterThan(0.13 * (axis === 'y' ? camera.aspect : 1))
  } finally {
    sim.dispose()
  }
})

it('launches center hits visibly and scales the outward push with proximity and power', () => {
  const camera = view()
  const sim = createLetters([{ home: center, hull }], camera, center)
  const { body } = sim.letters[0]!
  try {
    sim.blast(center, 1)
    expect(Math.hypot(body.linvel().x, body.linvel().y)).toBeGreaterThan(18)
    const push = (distance: number, power: number) => {
      const outward = new Vector3(camera.position.z, 0, -distance).normalize()
      const before = outward.dot(body.linvel())
      sim.blast(new Vector3(-distance, 0, 0), power)
      return outward.dot(body.linvel()) - before
    }
    const near = push(0.5, 1)
    expect(near).toBeGreaterThan(2 * push(5, 1))
    expect(push(0.5, 2)).toBeCloseTo(2 * near)
    expect(push(0.5, 0)).toBe(0)
  } finally {
    sim.dispose()
  }
})

it('adds rapid blasts to each letter’s velocity and spin before the next physics step', () => {
  const sim = createLetters(word, view(), center)
  // Repeat the same sideways kick and spin so each contribution is measurable.
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.75)
  try {
    sim.blast(center, 1)
    const first = sim.letters.map(({ body }) => ({
      velocity: new Vector3().copy(body.linvel()),
      spin: new Vector3().copy(body.angvel()),
    }))
    sim.blast(center, 1)
    sim.blast(center, 0.5)
    for (const [i, { body }] of sim.letters.entries()) {
      const { velocity, spin } = first[i]!
      expect(velocity.multiplyScalar(2.5).distanceTo(body.linvel())).toBeLessThan(0.0001)
      expect(spin.multiplyScalar(2.5).distanceTo(body.angvel())).toBeLessThan(0.0001)
    }
  } finally {
    random.mockRestore()
    sim.dispose()
  }
})

it('a blast opposing a throw slows the letter before another reverses it', () => {
  const home = new Vector3(0.8, 0, 0)
  const sim = createLetters([{ home, hull }], view(), center)
  const letter = sim.letters[0]!
  try {
    sim.grab(0, home)
    sim.throwLetter(new Vector3(-15, 0, 0))
    advance(sim, 1)
    const before = letter.body.linvel().x
    const previous = letter.previous.clone()
    sim.blast(center, 0.5)
    expect(letter.body.linvel().x).toBeGreaterThan(before)
    expect(letter.body.linvel().x).toBeLessThan(0)
    expect(letter.previous).toEqual(previous)
    sim.blast(center, 1)
    expect(letter.body.linvel().x).toBeGreaterThan(0)
  } finally {
    sim.dispose()
  }
})
