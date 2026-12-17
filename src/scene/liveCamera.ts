import { create } from 'zustand'
import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three'
import type { Orbit } from './input'
import { cameraLimits, type OrbitValue } from '../constants/camera'
import { settings } from '../tuning'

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
  maxDistance: cameraLimits.minOrbitRange,
  zoom: 0,
  position: '',
  target: '',
}))

const spherical = new Spherical()
const offset = new Vector3()
const previousPosition = new Vector3()
const previousTarget = new Vector3()
let previousZoom = 0
const xyz = (v: Vector3) => `${v.x.toFixed(2)}  ${v.y.toFixed(2)}  ${v.z.toFixed(2)}`

export function publishCamera(
  camera: PerspectiveCamera,
  { target, maxDistance }: Pick<Orbit, 'target' | 'maxDistance'>,
) {
  const { perspective, zoom } = settings()
  const zoomScale = zoom * perspective * camera.zoom
  const last = useLiveCamera.getState()
  // A burst can run for hundreds of frames without moving the camera.
  if (
    previousPosition.equals(camera.position) &&
    previousTarget.equals(target) &&
    previousZoom === zoomScale &&
    last.maxDistance === maxDistance
  )
    return
  previousPosition.copy(camera.position)
  previousTarget.copy(target)
  previousZoom = zoomScale
  spherical.setFromVector3(offset.subVectors(camera.position, target))
  const distance = spherical.radius
  const view: View = {
    azimuth: +MathUtils.radToDeg(spherical.theta).toFixed(1),
    elevation: +(90 - MathUtils.radToDeg(spherical.phi)).toFixed(1),
    distance: +distance.toFixed(2),
    maxDistance,
    zoom: +(zoomScale / distance).toFixed(2),
    position: xyz(camera.position),
    target: xyz(target),
  }
  for (const key in view) {
    if (view[key as keyof View] !== last[key as keyof View]) {
      useLiveCamera.setState(view)
      break
    }
  }
}
