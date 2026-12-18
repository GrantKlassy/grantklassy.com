import { afterEach, expect, it, vi } from 'vitest'
import { defaults, keys, parameters, storageKey } from './constants/tuning'
import { loadSettings, saveSettings, settings, tune, useTuning } from './tuning'

afterEach(() => {
  vi.unstubAllGlobals()
  useTuning.setState(defaults)
})

function mockStorage(initial: string) {
  let saved = initial
  const storage = {
    getItem: vi.fn(() => saved),
    setItem: vi.fn((_key: string, value: string) => {
      saved = value
    }),
  }
  vi.stubGlobal('window', { localStorage: storage })
  vi.stubGlobal('localStorage', storage)
  return storage
}

it('keeps every default and endpoint reachable using the slider step', () => {
  for (const key of keys) {
    const { min, max, step, value } = parameters[key]
    expect(step, key).toBeGreaterThan(0)
    expect(value, key).toBeGreaterThanOrEqual(min)
    expect(value, key).toBeLessThanOrEqual(max)
    for (const target of [value, max]) {
      const steps = (target - min) / step
      expect(steps, key).toBeCloseTo(Math.round(steps), 8)
    }
  }
})

it('rounds and bounds edits without notifying subscribers about unchanged values', () => {
  const listener = vi.fn()
  const stop = useTuning.subscribe(listener)
  try {
    tune('panSpeed', 1.024)
    tune('panSpeed', NaN)
    tune('panSpeed', Infinity)
    expect(listener).not.toHaveBeenCalled()
    tune('panSpeed', 1.026)
    expect(settings().panSpeed).toBe(1.05)
    tune('panSpeed', 99)
    expect(settings().panSpeed).toBe(parameters.panSpeed.max)
    tune('panSpeed', -1)
    expect(settings().panSpeed).toBe(parameters.panSpeed.min)
  } finally {
    stop()
  }
})

it('reads older settings, migrates the old palette and saves only known values on request', () => {
  const storage = mockStorage(
    JSON.stringify({
      launch: 1,
      sparkHue: 28,
      spread: 40,
      zoom: 1.127,
      gravity: -500,
      idle: '9',
      impactSparks: 12.5,
      shadows: 0.8,
      unknown: 42,
    }),
  )
  const loaded = loadSettings()
  expect(loaded).toEqual({ ...defaults, zoom: 1.13 })
  useTuning.setState(loaded)
  tune('spread', 12)
  tune('throwSpin', 0)
  expect(storage.setItem).not.toHaveBeenCalled()
  expect(saveSettings()).toBe(true)
  expect(storage.setItem).toHaveBeenCalledWith(storageKey, JSON.stringify(settings()))
  expect(loadSettings()).toEqual(settings())
})

it.each(['null', '{', '42', '[]'])('ignores invalid saved settings (%s)', json => {
  mockStorage(json)
  expect(loadSettings()).toEqual(defaults)
})

it('keeps live edits usable when browser storage is unavailable', () => {
  const storage = mockStorage('')
  const unavailable = () => {
    throw new Error('Storage disabled')
  }
  storage.getItem.mockImplementation(unavailable)
  storage.setItem.mockImplementation(unavailable)
  expect(loadSettings()).toEqual(defaults)
  tune('trailRate', 50)
  expect(saveSettings()).toBe(false)
  expect(settings().trailRate).toBe(50)
})
