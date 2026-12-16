import { expect, it, vi } from 'vitest'
import { Color, Quaternion, Vector3 } from 'three'
import { makeBurst } from './burst'
import { defaults } from '../tuning'

it('samples independent rainbow hues on the first and subsequent bursts', () => {
  const burst = makeBurst()
  const color = new Color()
  const hsl = { h: 0, s: 0, l: 0 }
  let seed = 123
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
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
