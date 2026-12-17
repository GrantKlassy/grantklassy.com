import { expect, it, vi } from 'vitest'
import { Color, Matrix4, Quaternion, Vector3 } from 'three'
import { makeBurst } from './burst'
import { defaults, parameters } from '../constants/tuning'
import { useTuning } from '../tuning'

function seedRandom() {
  let seed = 123
  return vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
}

it('spreads sparks evenly in both directions along all three axes', () => {
  const burst = makeBurst()
  const random = seedRandom()
  try {
    const count = parameters.count.max
    burst.spawn(new Vector3(), 1, count)
    burst.update(1 / 60, new Quaternion(), 1)
    // Before the first trail dot, each spark has a sprite and a core.
    const matrix = new Matrix4()
    const directions = Array.from({ length: count }, (_, i) => {
      burst.mesh.getMatrixAt(i * 2, matrix)
      return new Vector3().setFromMatrixPosition(matrix).normalize()
    })
    // Each cap beyond ±0.8 covers 10% of the unit sphere.
    for (const axis of ['x', 'y', 'z'] as const) {
      for (const sign of [-1, 1]) {
        const cap = directions.filter(d => sign * d[axis] > 0.8)
        expect(cap.length / count).toBeCloseTo(0.1, 1)
      }
    }
  } finally {
    random.mockRestore()
    burst.dispose()
  }
})

it('samples independent rainbow hues on the first and subsequent bursts', () => {
  const burst = makeBurst()
  const color = new Color()
  const hsl = { h: 0, s: 0, l: 0 }
  const random = seedRandom()
  function palette() {
    burst.clear()
    burst.spawn(new Vector3(), 1, defaults.count)
    burst.update(0, new Quaternion(), 1)
    const hues: number[] = []
    // At birth each spark has a colored sprite and one bright core.
    for (let i = 0; i < burst.mesh.count; i += 2) {
      burst.mesh.getColorAt(i, color)
      hues.push(Math.floor(color.getHSL(hsl).h * 12))
    }
    return hues
  }
  try {
    const first = palette()
    const second = palette()
    expect(first).toHaveLength(defaults.count)
    expect(new Set(first).size).toBe(12)
    expect(new Set(second).size).toBe(12)
    expect(second).not.toEqual(first)
  } finally {
    random.mockRestore()
    burst.dispose()
  }
})

it('uses the trail rate and uploads only visible instances, including after a clear', () => {
  const burst = makeBurst()
  const orientation = new Quaternion()
  try {
    useTuning.setState({ trailRate: 20, trails: 5 })
    burst.spawn(new Vector3(), 1, 2)
    burst.update(0.11, orientation, 1)
    // Each spark has a core, a head, and two dots spaced 50 ms apart.
    expect(burst.mesh.count).toBe(8)
    for (const buffer of [burst.mesh.instanceMatrix, burst.mesh.instanceColor!]) {
      expect(buffer.updateRanges).toEqual([{ start: 0, count: buffer.itemSize * 8 }])
    }
    burst.clear()
    expect(burst.update(0, orientation, 1)).toBe(false)
    burst.spawn(new Vector3(), 1, 1)
    burst.update(0, orientation, 1)
    expect(burst.mesh.count).toBe(2)
    expect(burst.update(10, orientation, 1)).toBe(false)
    expect(burst.mesh.count).toBe(0)
  } finally {
    useTuning.setState(defaults)
    burst.dispose()
  }
})
