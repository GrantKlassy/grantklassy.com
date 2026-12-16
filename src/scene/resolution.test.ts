import { expect, it } from 'vitest'
import { adaptiveScale, resolutionLimit } from './resolution'

it('caps high DPI and reduces resolution only under sustained pressure', () => {
  expect(resolutionLimit(3, 1e6)).toBeCloseTo(Math.sqrt(3))
  const sample = adaptiveScale(2)
  for (let i = 0; i < 29; i++) expect(sample(0.04)).toBeUndefined()
  expect(sample(1)).toBeUndefined()
  for (let i = 0; i < 29; i++) expect(sample(0.04)).toBeUndefined()
  expect(sample(0.04)).toBeCloseTo(1.8)
})
