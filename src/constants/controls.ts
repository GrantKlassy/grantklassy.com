import type { Action } from '../state'

export const noticeDurationMs = 2400
export const shortcuts: Partial<Record<string, Action>> = {
  ArrowRight: 'right',
  ArrowLeft: 'left',
  ArrowUp: 'up',
  ArrowDown: 'down',
  '+': 'in',
  '=': 'in',
  '-': 'out',
  '0': 'reset',
  r: 'reset',
  ' ': 'blast',
}
