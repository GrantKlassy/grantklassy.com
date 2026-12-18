import {
  Box3,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three/webgpu'
import { chargeRings, edgeColor, lighting, reducedMotion, restingLink } from '../constants/rendering'
import type { Settings } from '../constants/tuning'
import { settings } from '../tuning'
import { makeBurst } from './burst'
import type { bindInput } from './input'
import { makeLight } from './light'
import { disposeWord, type Word } from './model'

// Own the render resources separately from camera commands and physics.
export function createStage(word: Word, camera: PerspectiveCamera, target: Vector3, reduced: MediaQueryList) {
  const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!
  const group = new Group()
  const { light, letters, backdrop } = makeLight()
  const quad = new PlaneGeometry(2, 2)
  const sky = new Mesh(quad, backdrop)
  sky.frustumCulled = false
  sky.renderOrder = -10
  const burst = makeBurst()
  const circle = new RingGeometry(chargeRings.innerRadius, 1, chargeRings.segments)
  const halo = new MeshBasicMaterial({ transparent: true, depthWrite: false })
  const rings = Array.from({ length: chargeRings.count }, () => {
    const ring = new Mesh(circle, halo)
    ring.visible = false
    return ring
  })
  const bounds = new Box3()
  const meshes = word.map<Mesh>(({ geometry, home }) => {
    const mesh = new Mesh(geometry, letters)
    mesh.position.copy(home)
    bounds.expandByObject(mesh)
    return mesh
  })
  const { min, max } = bounds
  const wordWidth = max.x - min.x
  const line = new MeshBasicMaterial({ color: restingLink.color, transparent: true, depthWrite: false })
  const underline = new Mesh(quad, line)
  underline.scale.set(wordWidth / 2, restingLink.thickness / 2, 1)
  underline.position.set((min.x + max.x) / 2, min.y - restingLink.gap - restingLink.thickness / 2, 0)
  group.add(sky, ...meshes, underline, burst.mesh, ...rings)

  let hue = settings().hue / 360
  let flash = 0
  let time = 0
  const hit = new Vector3()
  const source = new Vector3()
  const lamp = new Vector3()
  let spin = 0

  function configure(next: Settings, prev: Settings) {
    if (next.hue !== prev.hue) hue = next.hue / 360
    light.brightness.value = next.brightness
    light.edges.value = next.chrome
    light.highlights.value = next.highlights
  }

  function explode(at: Vector3, power: number, first: boolean) {
    const cfg = settings()
    if (first) hue = cfg.hue / 360
    hue = (hue + cfg.colorStep / 360) % 1
    // Only the letters collide with the walls. Light, sparks and force share the actual hit.
    hit.copy(at)
    flash = reduced.matches ? reducedMotion.flash : power
    burst.spawn(hit, power, Math.round(cfg.count * (reduced.matches ? reducedMotion.sparks : power)))
  }

  // Safari extends the page background behind its bars. Follow the top and
  // bottom of the canvas gradient without flashing the bars on every hit.
  function setPageBackground(reveal: number) {
    const channel = (dark: number) => Math.round(MathUtils.lerp(255, dark, reveal))
    const color = `rgb(${edgeColor.map(channel).join(', ')})`
    document.documentElement.style.backgroundColor = color
    theme.content = color
  }

  function update(
    input: ReturnType<typeof bindInput>,
    frame: {
      charge: number
      delta: number
      simulationDelta: number
      reveal: number
      link: number
      underlineOpacity: number
    },
  ) {
    const { charge, delta, simulationDelta: dt, reveal, link } = frame
    const cfg = settings()
    time += dt
    light.link.value = link
    line.opacity = frame.underlineOpacity
    underline.visible = line.opacity > 0
    if (light.reveal.value !== reveal) {
      light.reveal.value = reveal
      setPageBackground(reveal)
    }
    const transition = Math.min(1, delta * lighting.followRate)
    flash *= Math.exp(-dt * cfg.decay)
    light.flash.value = (flash + charge) * cfg.flash
    light.strength.value = input.lightStrength * cfg.pointer
    spin = charge ? spin + dt * charge * chargeRings.hueRate : 0
    light.tint.value = hue * 2 * Math.PI + spin
    light.pointer.value.set(input.pointer.x * 0.5 + 0.5, 0.5 - input.pointer.y * 0.5)
    source.copy(charge ? input.point : input.focus).lerp(hit, Math.min(1, flash * 2))
    lamp.copy(camera.position).sub(target).setLength(cfg.lamp).add(source)
    lamp.y += (1 - Math.min(1, flash + charge)) * lighting.lampLift
    light.lamp.value.lerp(lamp, transition)
    halo.opacity = charge * cfg.ringOpacity
    if (halo.opacity > 0) halo.color.setHSL(hue, 1, chargeRings.lightness)
    for (const [i, ring] of rings.entries()) {
      ring.visible = halo.opacity > 0
      if (!ring.visible) continue
      ring.position.copy(input.point)
      ring.scale.setScalar((chargeRings.radius + i * chargeRings.gap) * (1 - charge * chargeRings.contraction))
      ring.rotation.set(
        time * chargeRings.pitchRate + i * chargeRings.pitchOffset,
        time * chargeRings.yawRate + i * chargeRings.yawOffset,
        time,
      )
    }
    burst.update(dt, camera.quaternion, reveal)
  }

  return {
    group,
    meshes,
    wordWidth,
    nearRestingWord(point: Vector3) {
      return bounds.distanceToPoint(point) <= wordWidth / word.length
    },
    configure,
    explode,
    update,
    resize(aspect: number) {
      light.aspect.value = aspect
    },
    clear() {
      burst.clear()
      flash = 0
    },
    dispose() {
      setPageBackground(0)
      burst.dispose()
      for (const asset of [quad, backdrop, letters, line, circle, halo]) asset.dispose()
      disposeWord(word)
    },
  }
}
