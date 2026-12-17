import { publishCamera, type OrbitValue } from './liveCamera'
import { createFraming } from './framing'
import {
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three/webgpu'
import { change, studio, useStudio, type Action, type Tap } from '../state'
import type { createLetters, Letters } from '../physics/letters'
import { useTuning, settings, type Settings } from '../tuning'
import { makeBurst } from './burst'
import { bindInput, type Orbit } from './input'
import { makeLight } from './light'
import type { Word } from './model'

const origin = new Vector3()

export function buildStudio(
  word: Word,
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  orbit: Orbit,
  wake: () => void,
) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!
  const group = new Group()
  const { light, metal, backdrop, pool, shadow } = makeLight()
  const quad = new PlaneGeometry(2, 2)
  const sky = new Mesh(quad, backdrop)
  sky.frustumCulled = false
  sky.renderOrder = -10
  const glow = new Mesh(quad, pool)
  glow.rotation.x = -Math.PI / 2
  glow.scale.set(5, 4, 1)
  const burst = makeBurst()
  const circle = new RingGeometry(0.98, 1, 96)
  const halo = new MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x7654fe })
  const rings = Array.from({ length: 3 }, () => {
    const ring = new Mesh(circle, halo)
    ring.visible = false
    return ring
  })
  const meshes = word.map(({ geometry, home }) => {
    const mesh = new Mesh(geometry, metal)
    mesh.position.copy(home)
    return mesh
  })
  const shadows = word.map(() => {
    const footprint = new Mesh(quad, shadow)
    footprint.rotation.x = -Math.PI / 2
    return footprint
  })
  group.add(sky, ...meshes, ...shadows, glow, burst.mesh, ...rings)

  let hue = settings().hue / 360
  let flash = 0
  let time = 0
  const hit = new Vector3()
  function onImpact(speed: number, position: Vector3) {
    if (reduced.matches) return
    burst.spawn(position, 0.48, Math.round(settings().count * 0.055), true)
    const pulse = Math.min(0.35, speed * 0.025)
    if (pulse > flash) {
      hit.copy(position)
      flash = pulse
    }
  }
  const first = word[0]!,
    last = word[word.length - 1]!
  const wordWidth = last.home.x - first.home.x + (first.size.x + last.size.x) / 2
  const framing = createFraming(camera, orbit, wordWidth)
  let simulation: { physics: Letters; input: ReturnType<typeof bindInput> } | undefined
  function connect(create: typeof createLetters) {
    const physics = create(word, onImpact, camera, orbit.target)
    const input = bindInput(canvas, camera, orbit, meshes, physics, wake, framing.finishApproach, explode)
    simulation = { physics, input }
  }
  const source = new Vector3()
  const lamp = new Vector3()
  let spin = 0

  let viewportWidth = 1,
    viewportHeight = 1,
    visibleHeightRatio = 1
  function size(width: number, height: number) {
    if (width <= 0 || height <= 0) return
    viewportWidth = width
    viewportHeight = height
    // On touch screens, the Safari tint strips cover both ends of the canvas.
    const inset = parseFloat(getComputedStyle(canvas).getPropertyValue('--edge-inset')) || 0
    visibleHeightRatio = Math.max(1, height - 2 * inset) / height
    light.aspect.value = width / height
    framing.resize(width, height)
    wake()
  }

  function configure(next: Settings, prev: Settings) {
    if (next.hue !== prev.hue) hue = next.hue / 360
    if (!simulation) {
      for (const mesh of meshes) mesh.scale.z = next.frontDepth
    }
    light.brightness.value = next.brightness
    light.edges.value = next.chrome
    light.highlights.value = next.highlights
    light.opacity.value = next.shadows
    orbit.rotateSpeed = next.rotateSpeed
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

  function explode(at: Vector3, power: number) {
    const cfg = settings()
    hue = (hue + cfg.colorStep / 360) % 1
    // Only the letters collide with the walls. Light, sparks and force share the actual hit.
    hit.copy(at)
    flash = reduced.matches ? 0.24 : power
    burst.spawn(hit, power, Math.round(cfg.count * (reduced.matches ? 0.1 : power)))
    simulation?.physics.blast(hit, power * (reduced.matches ? 0.24 : 1))
    wake()
  }

  function command(action: Action, tap?: Tap) {
    if (!simulation) return
    const { physics, input } = simulation
    const cfg = settings()
    switch (action) {
      case 'enter':
        input.reset()
        hue = cfg.hue / 360
        if (tap && !input.pick(tap) && framing.light === 0) {
          // A background tap in the distant front view would fly off screen
          // as the camera moves in. Aim it on the incoming view's open plane.
          framing.burstPoint(input.pointer, input.point)
          input.focus.copy(input.point)
        }
        framing.move(false, reduced.matches ? 0 : cfg.approach * 1000)
        explode(tap ? input.point : origin, 1)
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
        framing.move(!studio().active, reduced.matches ? 0 : 450)
        break
      case 'left':
      case 'right':
        framing.finishApproach()
        orbit.setAzimuthalAngle(orbit.getAzimuthalAngle() + (action === 'left' ? -0.16 : 0.16))
        break
      case 'up':
      case 'down':
        framing.finishApproach()
        orbit.setPolarAngle(orbit.getPolarAngle() + (action === 'up' ? -0.14 : 0.14))
        break
      case 'in':
      case 'out':
        framing.finishApproach()
        camera.position
          .sub(orbit.target)
          .multiplyScalar(action === 'in' ? 0.8 : 1.25)
          .add(orbit.target)
        orbit.update()
        break
    }
    wake()
  }

  // Safari extends the page background behind its bars. Follow the top and
  // bottom of the canvas gradient without flashing the bars on every hit.
  function setPageBackground(reveal: number) {
    const channel = (dark: number) => Math.round(MathUtils.lerp(255, dark, reveal))
    const color = `rgb(${channel(6)}, ${channel(7)}, ${channel(12)})`
    document.documentElement.style.backgroundColor = color
    theme.content = color
  }

  function frame(delta: number) {
    if (!simulation) return false
    const { physics, input } = simulation
    const state = studio()
    const cfg = settings()
    const dt = Math.min(delta, 0.052) * cfg.speed
    time += dt
    framing.update()
    if (light.reveal.value !== framing.light) {
      light.reveal.value = framing.light
      setPageBackground(framing.light)
    }
    if (state.returning) physics.returnStep(framing.progress)
    if (state.returning && framing.progress === 1) {
      burst.clear()
      flash = 0
      change({ returning: false })
    }

    const charge = input.charge()
    physics.attract(input.point, reduced.matches ? 0 : charge)
    if (state.debug) publishCamera(camera, orbit)
    const transition = Math.min(1, delta * 10)
    flash *= Math.exp(-dt * cfg.decay)
    light.flash.value = (flash + charge) * cfg.flash
    light.strength.value = input.lightStrength * cfg.pointer
    spin = charge ? spin + dt * charge * 4 : 0
    light.tint.value = hue * 2 * Math.PI + spin
    light.pointer.value.set(input.pointer.x * 0.5 + 0.5, 0.5 - input.pointer.y * 0.5)
    source.copy(charge ? input.point : input.focus).lerp(hit, Math.min(1, flash * 2))
    lamp.copy(camera.position).sub(orbit.target).setLength(cfg.lamp).add(source)
    lamp.y += (1 - Math.min(1, flash + charge)) * 2
    light.lamp.value.lerp(lamp, transition)
    // Anchor the horizontal light pool to the bottom of the view at the orbit target.
    const floor =
      orbit.target.y -
      (camera.position.distanceTo(orbit.target) * visibleHeightRatio) / camera.projectionMatrix.elements[5]
    glow.position.set(source.x, floor, source.z)
    halo.opacity = charge * 0.86
    halo.color.setHSL(hue, 1, 0.65)
    for (const [i, ring] of rings.entries()) {
      ring.visible = charge > 0
      if (!ring.visible) continue
      ring.position.copy(input.point)
      ring.scale.setScalar((1.6 + i * 0.24) * (1 - charge * 0.7))
      ring.rotation.set(time * 4 + i * 2, time * 3 + i * 1.2, time)
    }
    const alpha = physics.moving ? physics.step(dt, visibleHeightRatio) : 1
    const depth = state.returning
      ? MathUtils.lerp(cfg.playDepth, cfg.frontDepth, framing.progress)
      : state.active
        ? cfg.playDepth
        : cfg.frontDepth
    for (const [i, l] of physics.letters.entries()) {
      const mesh = meshes[i]!
      mesh.scale.z = depth
      mesh.position.lerpVectors(l.previous, l.position, alpha)
      mesh.quaternion.slerpQuaternions(l.lastRotation, l.rotation, alpha)
      const pos = mesh.position
      const shade = shadows[i]!
      const h = Math.max(0, pos.y - floor - word[i]!.size.y / 2)
      shade.position.set(pos.x + (pos.x - lamp.x) * 0.032 * h, floor, pos.z - h * 0.26)
      shade.scale.set(word[i]!.size.x * 1.25 + 0.65 + h * 0.46, 0.96 + h * 0.45, 1)
      shade.visible = camera.position.y > floor && pos.y < 3.6
    }
    const particles = burst.update(dt, camera.quaternion, framing.light)
    return (
      framing.progress < 1 ||
      (state.active &&
        (particles ||
          physics.moving ||
          input.pressing ||
          light.strength.value > 0 ||
          flash > 0.001 ||
          light.lamp.value.distanceToSquared(lamp) > 0.0001))
    )
  }

  return {
    group,
    command,
    adjustCamera,
    size,
    frame,
    connect,
    dispose() {
      setPageBackground(0)
      unsubscribe()
      stopDebug()
      simulation?.input.dispose()
      burst.dispose()
      simulation?.physics.dispose()
      for (const asset of [quad, backdrop, metal, pool, shadow, circle, halo]) asset.dispose()
      for (const glyph of word) glyph.geometry.dispose()
    },
  }
}
