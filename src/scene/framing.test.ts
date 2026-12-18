import { expect, it } from 'vitest'
import { PerspectiveCamera, Vector2, Vector3 } from 'three'
import { createFraming } from './framing'

function setup() {
  const camera = new PerspectiveCamera()
  const orbit = { enabled: false, maxDistance: 46, enableDamping: true, target: new Vector3(), update() {} }
  const framing = createFraming(camera, orbit, 12)
  framing.resize(1280, 720)
  return { camera, orbit, framing }
}

it.each([100, 1000, 2500])('times the final fade against a %i ms return', duration => {
  const { framing } = setup()
  framing.move(false, 0)
  framing.move(true, duration, 100)
  const end = 100 + duration
  const fade = Math.min(200, duration)
  framing.update(end - fade)
  expect(framing.endProgress(200)).toBe(0)
  framing.update(end - fade / 2)
  expect(framing.endProgress(200)).toBeCloseTo(0.5)
  framing.update(end)
  expect(framing.endProgress(200)).toBe(1)
})

it('returns from a panned rear view without flying through the letters', () => {
  const { camera, orbit, framing } = setup()
  const front = camera.position.clone()
  framing.move(false, 0)
  orbit.target.set(2, 1, 0)
  camera.position.set(2, 1, -12)
  camera.zoom = 0.75
  framing.move(true, 1000, 0)
  expect(camera.position.z).toBeCloseTo(-12)
  framing.update(500)
  const distance = camera.position.distanceTo(orbit.target)
  expect(distance).toBeGreaterThan(12)
  expect(distance).toBeLessThan(front.z)
  expect(camera.zoom).toBeCloseTo(0.875)
  expect(framing.light).toBeCloseTo(0.5)
  framing.update(1000)
  expect(camera.position.distanceTo(front)).toBeLessThan(1e-8)
  expect(orbit.target.length()).toBe(0)
  expect(camera.zoom).toBe(1)
  expect(framing.light).toBe(0)
})

it('keeps the same apparent width in portrait and reverses a return in place', () => {
  const { camera, framing } = setup()
  for (const [w, h] of [
    [390, 844],
    [844, 390],
    [1920, 1080],
  ] as const) {
    framing.resize(w, h)
    expect(new Vector3(6, 0, 0).project(camera).x * w).toBeCloseTo(160)
    expect(camera.position.z).toBeLessThan(camera.far)
  }
  framing.move(false, 0)
  framing.move(true, 1000, 100)
  framing.update(540)
  const halfway = camera.position.clone()
  const intensity = framing.light
  framing.move(false, 860, 540)
  expect(camera.position.distanceTo(halfway)).toBeLessThan(1e-8)
  expect(framing.light).toBe(intensity)
  framing.update(1400)
  expect(camera.position.length()).toBeCloseTo(19)
})

it('frames larger letters on a tall screen while keeping the same resting word', () => {
  const { camera, framing } = setup()
  for (const [width, height, fraction] of [
    [393, 684, 0.1],
    [1280, 720, 0.08],
  ] as const) {
    framing.resize(width, height)
    framing.move(false, 860, 0)
    framing.update(860)
    // Project one camera-facing world unit at the center of the burst.
    const edge = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).project(camera)
    expect(edge.x / 2).toBeCloseTo(fraction, 4)
    framing.move(true, 0)
    expect(new Vector3(6, 0, 0).project(camera).x * width).toBeCloseTo(160)
  }
})

it('allows live camera edits at rest without changing the lighting or distance', () => {
  const { camera, orbit, framing } = setup()
  const distance = camera.position.length()
  expect(orbit.maxDistance).toBeGreaterThan(distance)
  framing.adjust('azimuth', 45)
  framing.adjust('elevation', 30)
  expect(camera.position.x).toBeCloseTo(camera.position.z)
  expect(camera.position.y).toBeCloseTo(distance / 2)
  expect(camera.position.length()).toBeCloseTo(distance)
  framing.adjust('distance', 25)
  expect(camera.position.length()).toBeCloseTo(25)
  expect(framing.light).toBe(0)
  framing.move(true, 0)
  expect(camera.position).toEqual(new Vector3(0, 0, distance))
})

it('keeps a background tap near the top of the window in view through the first zoom', () => {
  const { camera, framing } = setup()
  framing.resize(390, 844)
  const tap = new Vector2(0.7, 0.82)
  const point = framing.burstPoint(tap, new Vector3())
  expect(point.y).toBeGreaterThan(5)
  framing.move(false, 0)
  const screen = point.project(camera)
  expect(screen.x).toBeCloseTo(tap.x)
  expect(screen.y).toBeCloseTo(tap.y)
})

it('resets across the azimuth seam along the shorter arc', () => {
  const { camera, framing } = setup()
  framing.move(false, 0)
  framing.adjust('azimuth', 179)
  // At 20% of the duration the cubic approach has covered nearly half the arc.
  framing.move(false, 1000, 0)
  framing.update(200)
  expect(camera.position.x).toBeLessThan(0)
  framing.update(1000)
  expect((Math.atan2(camera.position.x, camera.position.z) * 180) / Math.PI).toBeCloseTo(-12)
})
