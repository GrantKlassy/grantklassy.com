import { MathUtils, Vector3, type PerspectiveCamera } from 'three/webgpu'
import { keyOrbitRadians, type OrbitValue } from '../constants/camera'
import { maxFrameSeconds } from '../constants/physics'
import { reducedMotion } from '../constants/rendering'
import type { Settings } from '../constants/tuning'
import type { createLetters, Letters } from '../physics/letters'
import { change, studio, useStudio, type Action, type Tap } from '../state'
import { useTuning, settings } from '../tuning'
import { createFraming } from './framing'
import { bindInput, type Orbit } from './input'
import { publishCamera } from './liveCamera'
import type { Word } from './model'
import { createStage } from './stage'

const origin = new Vector3()

export function buildStudio(
  word: Word,
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  orbit: Orbit,
  wake: () => void,
) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const stage = createStage(word, camera, orbit.target, reduced)
  const { group, meshes } = stage
  const first = word[0]!
  const last = word[word.length - 1]!
  const wordWidth = last.home.x - first.home.x + (first.size.x + last.size.x) / 2
  const framing = createFraming(camera, orbit, wordWidth)
  let simulation: { physics: Letters; input: ReturnType<typeof bindInput> } | undefined

  function connect(create: typeof createLetters) {
    const physics = create(word, stage.onImpact, camera, orbit.target)
    const input = bindInput(canvas, camera, orbit, meshes, physics, wake, framing.finishApproach, explode)
    simulation = { physics, input }
  }

  let viewportWidth = 1
  let viewportHeight = 1
  let visibleHeightRatio = 1

  function size(width: number, height: number) {
    if (width <= 0 || height <= 0) return
    viewportWidth = width
    viewportHeight = height
    // On touch screens, the Safari tint strips cover both ends of the canvas.
    const inset = parseFloat(getComputedStyle(canvas).getPropertyValue('--edge-inset')) || 0
    visibleHeightRatio = Math.max(1, height - 2 * inset) / height
    stage.resize(width / height)
    framing.resize(width, height)
    wake()
  }

  function configure(next: Settings, prev: Settings) {
    if (!simulation) {
      for (const mesh of meshes) mesh.scale.z = next.frontDepth
    }
    stage.configure(next, prev)
    orbit.rotateSpeed = next.rotateSpeed
    orbit.panSpeed = next.panSpeed
    orbit.zoomSpeed = next.zoomSpeed
    orbit.dampingFactor = next.damping
    const reframe =
      next.yaw !== prev.yaw || next.elevation !== prev.elevation || next.perspective !== prev.perspective
    if (reframe || next.frontWidth !== prev.frontWidth || next.zoom !== prev.zoom) {
      framing.resize(viewportWidth, viewportHeight, reframe)
    }
    simulation?.physics.configure(next)
    wake()
  }
  configure(settings(), settings())
  const unsubscribe = useTuning.subscribe(configure)
  const stopDebug = useStudio.subscribe((next, prev) => {
    if (next.debug && !prev.debug) publishCamera(camera, orbit)
  })

  function adjustCamera(key: OrbitValue, value: number) {
    framing.adjust(key, value)
    wake()
  }

  function explode(at: Vector3, power: number, first = false) {
    stage.explode(at, power, first)
    simulation?.physics.blast(at, power * (reduced.matches ? reducedMotion.impulse : 1))
    wake()
  }

  function command(action: Action, tap?: Tap) {
    if (!simulation) return
    const { physics, input } = simulation
    const cfg = settings()
    switch (action) {
      case 'enter':
        input.reset()
        if (tap && !input.pick(tap) && framing.light === 0) {
          // A background tap in the distant front view would fly off screen
          // as the camera moves in. Aim it on the incoming view's open plane.
          framing.burstPoint(input.pointer, input.point)
          input.focus.copy(input.point)
        }
        framing.move(false, reduced.matches ? 0 : cfg.approach * 1000)
        explode(tap ? input.point : origin, 1, true)
        break
      case 'blast':
        explode(origin, 1)
        break
      case 'close':
        input.reset()
        physics.assemble(meshes)
        framing.move(true, cfg.duration * 1000)
        break
      case 'reset':
        input.reset()
        framing.move(!studio().active, reduced.matches ? 0 : cfg.resetDuration * 1000)
        break
      case 'left':
      case 'right':
        framing.finishApproach()
        orbit.setAzimuthalAngle(
          orbit.getAzimuthalAngle() + (action === 'left' ? -1 : 1) * keyOrbitRadians.horizontal * cfg.keyOrbit,
        )
        break
      case 'up':
      case 'down':
        framing.finishApproach()
        orbit.setPolarAngle(
          orbit.getPolarAngle() + (action === 'up' ? -1 : 1) * keyOrbitRadians.vertical * cfg.keyOrbit,
        )
        break
      case 'in':
      case 'out':
        framing.finishApproach()
        camera.position
          .sub(orbit.target)
          .multiplyScalar(action === 'in' ? 1 / cfg.keyZoom : cfg.keyZoom)
          .add(orbit.target)
        orbit.update()
        break
    }
    wake()
  }

  function frame(delta: number) {
    if (!simulation) return false
    const { physics, input } = simulation
    const state = studio()
    const cfg = settings()
    const dt = Math.min(delta, maxFrameSeconds) * cfg.speed
    framing.update()
    if (state.returning) {
      physics.returnStep(framing.progress)
      if (framing.progress === 1) {
        stage.clear()
        change({ returning: false })
      }
    }
    const charge = input.charge()
    physics.attract(input.point, reduced.matches ? 0 : charge)
    if (state.debug) publishCamera(camera, orbit)
    const alpha = physics.moving ? physics.step(dt, visibleHeightRatio) : 1
    const depth = state.returning
      ? MathUtils.lerp(cfg.playDepth, cfg.frontDepth, framing.progress)
      : state.active
        ? cfg.playDepth
        : cfg.frontDepth
    for (const [i, letter] of physics.letters.entries()) {
      const mesh = meshes[i]!
      mesh.scale.z = depth
      mesh.position.lerpVectors(letter.previous, letter.position, alpha)
      mesh.quaternion.slerpQuaternions(letter.lastRotation, letter.rotation, alpha)
    }
    stage.update(input, { charge, delta, simulationDelta: dt, reveal: framing.light, visibleHeightRatio })
    // Physics runs from the opening burst until assembly takes over.
    return physics.moving || framing.progress < 1
  }

  return {
    group,
    command,
    adjustCamera,
    size,
    frame,
    connect,
    dispose() {
      unsubscribe()
      stopDebug()
      simulation?.input.dispose()
      simulation?.physics.dispose()
      stage.dispose()
    },
  }
}
