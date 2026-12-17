import type { ComponentRef } from 'react'
import type { OrbitControls } from '@react-three/drei/core/OrbitControls.js'
import { Plane, Raycaster, Vector2, Vector3, type Mesh, type PerspectiveCamera } from 'three'
import { grab } from '../constants/physics'
import type { Letters } from '../physics/letters'
import { studio, type Tap } from '../state'
import { settings } from '../tuning'

export type Orbit = ComponentRef<typeof OrbitControls>
export function bindInput(
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  orbit: Orbit,
  meshes: Mesh[],
  physics: Letters,
  wake: () => void,
  finishApproach: () => void,
  explode: (at: Vector3, power: number) => void,
) {
  const abort = new AbortController()
  const options = { capture: true, signal: abort.signal }
  const ray = new Raycaster()
  const plane = new Plane()
  const normal = new Vector3()
  const offset = new Vector3()
  const point = new Vector3()
  const start = new Vector2()
  const previous = new Vector3()
  const velocity = new Vector3()
  const pointers = new Set<number>()
  const pointer = new Vector2()
  let primary = -1
  let index = -1
  let dragged = false
  let then = 0
  let downAt = 0
  let lastMove = -Infinity
  const focus = new Vector3()
  function charge() {
    if (primary === -1 || dragged) return 0
    const { chargeDelay, chargeTime } = settings()
    const held = (performance.now() - downAt) / 1000
    return Math.max(0, Math.min(1, (held - chargeDelay) / chargeTime))
  }

  function locate(e: Tap) {
    lastMove = performance.now()
    pointer.set((e.clientX * 2) / canvas.clientWidth - 1, 1 - (e.clientY * 2) / canvas.clientHeight)
    ray.setFromCamera(pointer, camera)
    camera.getWorldDirection(normal)
    plane.setFromNormalAndCoplanarPoint(normal, orbit.target)
    ray.ray.intersectPlane(plane, focus)
    wake()
  }

  function pick(tap: Tap) {
    locate(tap)
    const hit = ray.intersectObjects(meshes, false)[0]
    if (hit) focus.copy(hit.point)
    point.copy(focus)
    return hit
  }

  function cancel() {
    if (dragged && index !== -1) physics.throwLetter(velocity.setScalar(0))
    primary = index = -1
    dragged = false
    orbit.enabled = studio().active
    canvas.style.cursor = 'grab'
    wake()
  }

  canvas.addEventListener('wheel', finishApproach, { ...options, passive: true })
  canvas.addEventListener(
    'pointerdown',
    e => {
      if (!studio().active) return
      // Let OrbitControls track the pointer, but a tap must never finish the
      // current camera move. Only hand the camera over on an actual gesture.
      orbit.enabled = true
      pointers.add(e.pointerId)
      canvas.setPointerCapture(e.pointerId)
      if (pointers.size > 1 || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) {
        finishApproach()
        return cancel()
      }
      start.set(e.clientX, e.clientY)
      primary = e.pointerId
      then = downAt = performance.now()
      const hit = pick(e)
      if (hit) {
        index = meshes.findIndex(m => m === hit.object)
        const mesh = meshes[index]!
        offset.subVectors(mesh.position, hit.point)
        previous.copy(mesh.position)
        velocity.setScalar(0)
      } else {
        index = -1
      }
      canvas.style.cursor = 'grabbing'
    },
    options,
  )

  canvas.addEventListener(
    'pointermove',
    e => {
      if (!studio().active) return
      locate(e)
      if (primary !== e.pointerId) {
        if (pointers.size === 0 && e.pointerType === 'mouse') {
          canvas.style.cursor = ray.intersectObjects(meshes, false).length ? 'move' : 'grab'
        }
        return
      }
      if (!dragged && Math.hypot(e.clientX - start.x, e.clientY - start.y) > settings().dragThreshold) {
        dragged = true
        if (index < 0) finishApproach()
      }
      orbit.enabled = dragged && index < 0
      if (!dragged || index < 0) return
      plane.setFromNormalAndCoplanarPoint(normal, point)
      ray.ray.intersectPlane(plane, focus)
      focus.add(offset)
      const now = performance.now()
      velocity
        .multiplyScalar(1 - grab.velocityWeight)
        .addScaledVector(
          previous.subVectors(focus, previous),
          (1000 * grab.velocityWeight) / Math.max(grab.minSampleMs, now - then),
        )
      previous.copy(focus)
      then = now
      physics.grab(index, focus)
    },
    options,
  )

  canvas.addEventListener(
    'pointerup',
    e => {
      pointers.delete(e.pointerId)
      if (primary !== e.pointerId) return
      lastMove = performance.now()
      if (!dragged) {
        explode(point, 1 + charge() * settings().chargePower)
      } else if (index !== -1) {
        if (lastMove - then > grab.stationaryMs) velocity.setScalar(0)
        physics.throwLetter(velocity)
      }
      index = -1
      cancel()
    },
    options,
  )
  canvas.addEventListener(
    'pointercancel',
    e => {
      pointers.delete(e.pointerId)
      cancel()
    },
    options,
  )
  function reset() {
    pointers.clear()
    cancel()
    focus.setScalar(0)
    pointer.setScalar(0)
  }
  window.addEventListener('blur', reset, { signal: abort.signal })
  return {
    pointer,
    focus,
    point,
    charge,
    reset,
    pick,
    get lightStrength() {
      // Keep the pointer light on during a hold, then let it die away gradually.
      if (primary !== -1) return 1
      const t = Math.max(0, 1 - (performance.now() - lastMove) / (settings().fade * 1000))
      return t * t * (3 - 2 * t)
    },
    dispose: () => abort.abort(),
  }
}
