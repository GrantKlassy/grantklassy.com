import { describe, expect, it, beforeAll } from 'vitest'
import { Vector3 } from 'three'
import { defaults } from '../tuning'
import { createLetters, prepare, type Letters } from './letters'
import { fixedStepper, floor, stepSeconds } from './step'

const points: number[] = []
for (const x of [-0.4, 0.4]) for (const y of [-0.5, 0.5]) for (const z of [-0.25, 0.25]) points.push(x, y, z)
const hull = Float32Array.from(points)
const word = [-2, -1, 0, 1, 2].map(x => ({ home: new Vector3(x, 0, 0), hull }))
const center = new Vector3()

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

beforeAll(async () => { await prepare() })

describe('letter physics', () => {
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
    const impacts: number[] = []
    const sim = createLetters(word, speed => impacts.push(speed))
    try {
      sim.grab(2, new Vector3(0, 2, 0))
      advance(sim, 45)
      expect(sim.letters[2]!.position.y).toBeCloseTo(2, 1)
      sim.throwLetter(new Vector3(3, -16, 0))
      advance(sim, 40)
      expect(impacts.length).toBeGreaterThan(0)
      expect(sim.letters.every(l => l.position.y > floor)).toBe(true)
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
        expect(l.rotation.angleTo(poses[i]!.quaternion)).toBeCloseTo(l.rotation.angleTo(l.lastRotation.clone().identity()))
      }
      sim.returnStep(1)
      expectHome(sim)
    } finally { sim.dispose() }
  })

  it('uses zero gravity by default and accepts live gravity and depth edits', () => {
    const sim = createLetters(word, () => {})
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
    } finally { sim.dispose() }
  })
})
