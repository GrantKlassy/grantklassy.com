import { MathUtils, Matrix4, Spherical, Vector3, type Vector2, type PerspectiveCamera } from 'three'
import { cameraLimits, type OrbitValue } from '../constants/camera'
import type { Orbit } from './input'
import { settings } from '../tuning'

const easeBack = (t: number) => (1 - Math.cos(Math.PI * t)) / 2
const easeApproach = (t: number) => 1 - (1 - t) ** 3

// The word stays at world scale. Interpolating inverse distance makes its
// projected width change smoothly even when the two camera radii differ by 20x.
export function createFraming(
  camera: PerspectiveCamera,
  orbit: Pick<Orbit, 'enabled' | 'enableDamping' | 'maxDistance' | 'target' | 'update'>,
  wordWidth: number,
) {
  const front = new Spherical(settings().perspective, Math.PI / 2, 0)
  const burst = new Spherical()
  const from = new Spherical()
  const offset = new Spherical()
  const pan = new Vector3()
  const relative = new Vector3()
  const center = new Vector3()
  let startZoom = 1
  let startLight = 0
  let light = 0
  let target = front
  let start = 0
  let duration = 0
  let elapsed = 0
  let progress = 1

  function apply(t: number) {
    progress = t
    const turn = target === front ? 1 - (1 - t) ** 2 : t
    offset.theta = MathUtils.lerp(from.theta, target.theta, turn)
    offset.phi = MathUtils.lerp(from.phi, target.phi, turn)
    offset.radius = 1 / MathUtils.lerp(1 / from.radius, 1 / target.radius, t)
    orbit.target.copy(pan).multiplyScalar(1 - turn)
    camera.position.setFromSpherical(offset).add(orbit.target)
    if (t === 1 && target === front) camera.position.set(0, 0, front.radius)
    camera.zoom = MathUtils.lerp(startZoom, 1, t)
    camera.lookAt(orbit.target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    light = MathUtils.lerp(startLight, target === front ? 0 : 1, t)
    if (t === 1) {
      orbit.enabled = target === burst
      if (orbit.enabled) orbit.update()
    }
  }

  function move(toFront: boolean, durationMs: number, now = performance.now()) {
    // Snapshot the actual view, including pan and manual zoom.
    pan.copy(orbit.target)
    from.setFromVector3(relative.subVectors(camera.position, pan))
    startZoom = camera.zoom
    startLight = light
    if (orbit.enabled) {
      orbit.enableDamping = false
      orbit.update()
      orbit.enableDamping = true
    }
    orbit.enabled = false
    target = toFront ? front : burst
    // Use the shorter arc when a reset crosses the ±180° seam.
    if (from.theta - target.theta > Math.PI) from.theta -= 2 * Math.PI
    if (target.theta - from.theta > Math.PI) from.theta += 2 * Math.PI
    start = now
    duration = durationMs
    elapsed = 0
    apply(duration ? 0 : 1)
  }

  function resize(width: number, height: number, reframe = false) {
    const { zoom, yaw, elevation, perspective, frontWidth } = settings()
    burst.set(perspective, MathUtils.degToRad(90 - elevation), MathUtils.degToRad(yaw))
    camera.aspect = width / height
    // Use the extra vertical room in portrait to show larger letters. Ease
    // into the tighter framing as the viewport narrows, up to a 25% boost.
    const { landscapeHalfWidth, portraitHalfWidth, minHalfHeight } = cameraLimits
    const halfWidth = MathUtils.clamp(
      landscapeHalfWidth * Math.sqrt(camera.aspect),
      portraitHalfWidth,
      landscapeHalfWidth,
    )
    const halfHeight = Math.max(minHalfHeight, halfWidth / camera.aspect) / zoom
    camera.fov = MathUtils.radToDeg(2 * Math.atan(halfHeight / burst.radius))
    // Front width is in CSS pixels, independent of the burst view and DPR.
    const pixels = Math.min(frontWidth, width * cameraLimits.maxFrontFraction)
    front.radius = (burst.radius * height * wordWidth) / (2 * halfHeight * pixels)
    // The front pose can be farther away than the old orbit limit. Keep the
    // whole distance range available when changing just one live camera axis.
    orbit.maxDistance = Math.max(cameraLimits.minOrbitRange, Math.ceil(front.radius * cameraLimits.frontMargin))
    camera.far = Math.max(cameraLimits.far, orbit.maxDistance + cameraLimits.farPadding)
    if (target === front || progress < 1 || reframe) apply(progress)
    else camera.updateProjectionMatrix()
  }

  return {
    resize,
    move,
    burstPoint(pointer: Vector2, out: Vector3) {
      const eye = new Vector3().setFromSpherical(burst)
      const basis = new Matrix4().lookAt(eye, new Vector3(), camera.up)
      const halfHeight = burst.radius * Math.tan(MathUtils.degToRad(camera.fov) / 2)
      return out
        .set(pointer.x * camera.aspect, pointer.y, 0)
        .multiplyScalar(halfHeight)
        .applyMatrix4(basis)
    },
    adjust(key: OrbitValue, value: number) {
      if (progress < 1) apply(1)
      // Flush any residual orbit damping before writing the requested pose.
      offset.setFromVector3(relative.subVectors(camera.position, orbit.target))
      center.copy(orbit.target)
      orbit.enableDamping = false
      orbit.update()
      orbit.target.copy(center)
      if (key === 'azimuth') offset.theta = MathUtils.degToRad(value)
      if (key === 'elevation') offset.phi = MathUtils.degToRad(90 - value)
      if (key === 'distance') offset.radius = value
      camera.position.setFromSpherical(offset).add(center)
      orbit.update()
      orbit.enableDamping = true
    },
    get light() {
      return light
    },
    get progress() {
      return progress
    },
    // Use real time for the last part of a move, independent of camera easing.
    endProgress(lastMs: number) {
      if (progress === 1) return 1
      return MathUtils.smoothstep(elapsed, Math.max(0, duration - lastMs), duration)
    },
    finishApproach() {
      if (target === burst && progress < 1) apply(1)
    },
    update(now = performance.now()) {
      if (progress === 1) return
      elapsed = now - start
      const t = Math.min(1, elapsed / duration)
      apply(t === 1 ? 1 : target === front ? easeBack(t) : easeApproach(t))
    },
  }
}
