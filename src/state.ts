import { create } from 'zustand'
import type { OrbitValue } from './constants/camera'

export type Tap = Pick<MouseEvent, 'clientX' | 'clientY'>
export type Action = 'enter' | 'close' | 'reset' | 'blast' | 'left' | 'right' | 'up' | 'down' | 'in' | 'out'
type State = {
  active: boolean
  returning: boolean
  ready: boolean
  failed: boolean
  showBounds: boolean
  debug: boolean
  pin: boolean
  forceWebGL?: boolean
  backend?: 'WebGPU' | 'WebGL2'
  adjustCamera: (key: OrbitValue, value: number) => void
  command: (action: Action, tap?: Tap) => void
}
export const useStudio = create<State>(() => ({
  active: false,
  returning: false,
  ready: false,
  failed: false,
  showBounds: false,
  debug: new URLSearchParams(location.search).has('debug'),
  pin: false,
  command() {},
  adjustCamera() {},
}))
export const change = useStudio.setState
export const studio = useStudio.getState
