import { create } from 'zustand'
import { defaults, keys, parameters, storageKey, type Parameter, type Settings } from './constants/tuning'

function normalize(key: Parameter, value: number) {
  const { min, max, step } = parameters[key]
  const steps = Math.round((Math.max(min, Math.min(max, value)) - min) / step)
  return Number((min + steps * step).toFixed(6))
}

export function loadSettings() {
  const result = { ...defaults }
  if (typeof window === 'undefined') return result
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return result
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

export const useTuning = create<Settings>(loadSettings)
export const settings = useTuning.getState
export function tune(key: Parameter, value: number) {
  if (!Number.isFinite(value)) return
  const next = normalize(key, value)
  if (next !== settings()[key]) useTuning.setState({ [key]: next })
}
export function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings()))
    return true
  } catch {
    return false
  }
}
