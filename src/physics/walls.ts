import RAPIER from '@dimforge/rapier3d-compat'
import { MathUtils, Quaternion, Vector3, type PerspectiveCamera } from 'three'
import { minWallHalfExtent } from '../constants/physics'

// In camera space the visible half-width and half-height are proportional to
// distance from the eye. Each screen edge therefore defines a sloping plane.
export function createWalls(world: RAPIER.World) {
  const axis = new Vector3(0, 0, 1)
  const wall = () => world.createCollider(new RAPIER.ColliderDesc(new RAPIER.HalfSpace(axis)))
  const left = wall(),
    right = wall(),
    bottom = wall(),
    top = wall(),
    front = wall(),
    back = wall()
  const eye = new Vector3()
  const orientation = new Quaternion()
  const inverse = new Quaternion()
  const normal = new Vector3()
  const rotation = new Quaternion()
  const point = new Vector3()
  let slopeX = 0,
    slopeY = 0,
    near = 0,
    far = 0

  function place(collider: RAPIER.Collider, x: number, y: number, z: number, depth = 0) {
    normal.set(x, y, z).normalize().applyQuaternion(orientation)
    collider.setRotation(rotation.setFromUnitVectors(axis, normal))
    collider.setTranslation(point.set(0, 0, -depth).applyQuaternion(orientation).add(eye))
  }

  function update(camera: PerspectiveCamera, focus: Vector3, visibleHeightRatio: number) {
    const projection = camera.projectionMatrix.elements
    const x = 1 / projection[0],
      y = visibleHeightRatio / projection[5]
    const distance = camera.position.distanceTo(focus)
    // Allow a letter at the long edge to swing into depth during a quarter
    // turn. Keep the near wall away from the lens and leave room behind the
    // target for the letters even when zoomed in very close.
    const radius = Math.max(x, y) * distance
    const start = Math.max(camera.near, distance - radius, distance / 2)
    const end = Math.min(camera.far, Math.max(distance + radius, minWallHalfExtent / Math.min(x, y)))
    if (
      eye.equals(camera.position) &&
      orientation.equals(camera.quaternion) &&
      slopeX === x &&
      slopeY === y &&
      near === start &&
      far === end
    )
      return false

    eye.copy(camera.position)
    orientation.copy(camera.quaternion)
    inverse.copy(orientation).invert()
    slopeX = x
    slopeY = y
    near = start
    far = end
    place(left, 1, 0, -x)
    place(right, -1, 0, -x)
    place(bottom, 0, 1, -y)
    place(top, 0, -1, -y)
    place(front, 0, 0, -1, near)
    place(back, 0, 0, 1, far)
    return true
  }

  // A resize or camera jump can sweep a wall right through a letter between
  // physics ticks. Find the allowed center range using its rotated hull.
  const center = new Vector3()
  function fit(position: Vector3, pose: Quaternion, hull: Float32Array, depth: number) {
    center.subVectors(position, eye).applyQuaternion(inverse)
    rotation.multiplyQuaternions(inverse, pose)
    let leftExtent = -Infinity,
      rightExtent = -Infinity,
      bottomExtent = -Infinity,
      topExtent = -Infinity
    let closest = -Infinity,
      furthest = Infinity
    for (let i = 0; i < hull.length; i += 3) {
      point.fromArray(hull, i)
      point.z *= depth
      const { x, y, z } = point.applyQuaternion(rotation)
      leftExtent = Math.max(leftExtent, z * slopeX - x)
      rightExtent = Math.max(rightExtent, z * slopeX + x)
      bottomExtent = Math.max(bottomExtent, z * slopeY - y)
      topExtent = Math.max(topExtent, z * slopeY + y)
      closest = Math.max(closest, z)
      furthest = Math.min(furthest, z)
    }
    const minDepth = Math.max(
      near + closest,
      (leftExtent + rightExtent) / (2 * slopeX),
      (bottomExtent + topExtent) / (2 * slopeY),
    )
    const distance = MathUtils.clamp(-center.z, minDepth, far + furthest)
    const x = MathUtils.clamp(center.x, leftExtent - slopeX * distance, slopeX * distance - rightExtent)
    const y = MathUtils.clamp(center.y, bottomExtent - slopeY * distance, slopeY * distance - topExtent)
    if (x === center.x && y === center.y && -distance === center.z) return false
    position.set(x, y, -distance).applyQuaternion(orientation).add(eye)
    return true
  }

  return { update, fit, bottom }
}
