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
import { chargeRings, edgeColor, lighting, reducedMotion, restingLink, spark } from '../constants/rendering'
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
  const { light, metal, backdrop, pool, shadow } = makeLight()
  const quad = new PlaneGeometry(2, 2)
  const sky = new Mesh(quad, backdrop)
  sky.frustumCulled = false
  sky.renderOrder = -10
  const glow = new Mesh(quad, pool)
  glow.visible = false
  glow.rotation.x = -Math.PI / 2
  glow.scale.set(lighting.poolWidth, lighting.poolDepth, 1)
  const burst = makeBurst()
  const circle = new RingGeometry(chargeRings.innerRadius, 1, chargeRings.segments)
  const halo = new MeshBasicMaterial({ transparent: true, depthWrite: false })
  const rings = Array.from({ length: chargeRings.count }, () => {
    const ring = new Mesh(circle, halo)
    ring.visible = false
    return ring
  })
  const link = new MeshBasicMaterial({ color: restingLink.color })
  const bounds = new Box3()
  const meshes = word.map<Mesh>(({ geometry, home }) => {
    const mesh = new Mesh(geometry, link)
    mesh.position.copy(home)
    bounds.expandByObject(mesh)
    return mesh
  })
  const { min, max } = bounds
  const wordWidth = max.x - min.x
  const underline = new Mesh(quad, link)
  underline.scale.set(wordWidth / 2, restingLink.thickness / 2, 1)
  underline.position.set((min.x + max.x) / 2, min.y - restingLink.gap - restingLink.thickness / 2, 0)
  const shadows = word.map(() => {
    const footprint = new Mesh(quad, shadow)
    footprint.visible = false
    footprint.rotation.x = -Math.PI / 2
    return footprint
  })
  group.add(sky, ...meshes, underline, ...shadows, glow, burst.mesh, ...rings)

  let hue = settings().hue / 360
  let flash = 0
  let time = 0
  const hit = new Vector3()
  const source = new Vector3()
  const lamp = new Vector3()
  let spin = 0

  function onImpact(speed: number, position: Vector3) {
    if (reduced.matches) return
    const { impactPower, impactSparks, impactFlash, count } = settings()
    burst.spawn(position, impactPower, Math.round((count * impactSparks) / 100), true)
    const pulse = Math.min(impactFlash, speed * spark.impactFlashPerSpeed)
    if (pulse > flash) {
      hit.copy(position)
      flash = pulse
    }
  }

  function configure(next: Settings, prev: Settings) {
    if (next.hue !== prev.hue) hue = next.hue / 360
    light.brightness.value = next.brightness
    light.edges.value = next.chrome
    light.highlights.value = next.highlights
    light.opacity.value = next.shadows
  }

  function setResting(resting: boolean) {
    underline.visible = resting
    for (const mesh of meshes) mesh.material = resting ? link : metal
  }

  function explode(at: Vector3, power: number, first: boolean) {
    const cfg = settings()
    if (first) {
      setResting(false)
      hue = cfg.hue / 360
    }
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
      visibleHeightRatio: number
    },
  ) {
    const { charge, delta, simulationDelta: dt, reveal, visibleHeightRatio } = frame
    // Anchor the horizontal light pool to the bottom of the view at the orbit target.
    const floor =
      target.y - (camera.position.distanceTo(target) * visibleHeightRatio) / camera.projectionMatrix.elements[5]
    const cfg = settings()
    time += dt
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
    glow.visible = reveal > 0
    glow.position.set(source.x, floor, source.z)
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
    for (const [i, shade] of shadows.entries()) {
      const pos = meshes[i]!.position
      shade.visible = reveal > 0 && cfg.shadows > 0 && camera.position.y > floor && pos.y < lighting.shadowCeiling
      if (!shade.visible) continue
      const h = Math.max(0, pos.y - floor - word[i]!.size.y / 2)
      shade.position.set(
        pos.x + (pos.x - lamp.x) * lighting.shadowOffset * h,
        floor,
        pos.z - h * lighting.shadowRecession,
      )
      shade.scale.set(
        word[i]!.size.x * lighting.shadowWidth + lighting.shadowPadding + h * lighting.shadowWidthGrowth,
        lighting.shadowDepth + h * lighting.shadowDepthGrowth,
        1,
      )
    }
    burst.update(dt, camera.quaternion, reveal)
  }

  return {
    group,
    meshes,
    wordWidth,
    onImpact,
    configure,
    explode,
    update,
    resize(aspect: number) {
      light.aspect.value = aspect
    },
    clear() {
      setResting(true)
      burst.clear()
      flash = 0
    },
    dispose() {
      setPageBackground(0)
      burst.dispose()
      for (const asset of [quad, backdrop, link, metal, pool, shadow, circle, halo]) asset.dispose()
      disposeWord(word)
    },
  }
}
