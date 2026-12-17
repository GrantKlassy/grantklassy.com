import { create } from 'zustand'
import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three'
import type { Orbit } from './input'
import { settings } from '../tuning'

export type OrbitValue = 'azimuth' | 'elevation' | 'distance'
type View = Record<OrbitValue, number> & {
  maxDistance: number
  zoom: number
  position: string
  target: string
}

// Rendered values have their own store. Moving the camera never writes to the
// tuning preset or causes the canvas and the other controls to re-render.
export const useLiveCamera = create<View>(() => ({
  azimuth: 0,
  elevation: 0,
  distance: 0,
  maxDistance: 46,
  zoom: 0,
  position: '',
  target: '',
}))

const spherical = new Spherical()
const offset = new Vector3()
const xyz = (v: Vector3) => [v.x, v.y, v.z].map(n => n.toFixed(2)).join('  ')

export function publishCamera(
  camera: PerspectiveCamera,
  { target, maxDistance }: Pick<Orbit, 'target' | 'maxDistance'>,
) {
  spherical.setFromVector3(offset.subVectors(camera.position, target))
  const { perspective, zoom } = settings()
  const distance = spherical.radius
  const view: View = {
    azimuth: +MathUtils.radToDeg(spherical.theta).toFixed(1),
    elevation: +(90 - MathUtils.radToDeg(spherical.phi)).toFixed(1),
    distance: +distance.toFixed(2),
    maxDistance,
    zoom: +((zoom * perspective * camera.zoom) / distance).toFixed(2),
    position: xyz(camera.position),
    target: xyz(target),
  }
  const last = useLiveCamera.getState()
  for (const key in view) {
    if (view[key as keyof View] !== last[key as keyof View]) {
      useLiveCamera.setState(view)
      break
    }
  }
}
