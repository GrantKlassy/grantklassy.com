import {
  Color,
  InstancedMesh,
  MeshBasicNodeMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
  type Quaternion,
} from 'three/webgpu'
import { dot, floor, smoothstep, uv } from 'three/tsl'
import { spark } from '../constants/rendering'
import { parameters } from '../constants/tuning'
import { settings } from '../tuning'

const capacity = parameters.count.max

// Low-resolution firework sprites with a stepped gradient, like a Flash emitter.
// Sample each spark's trajectory at fixed time intervals so its dotted trail
// keeps the same shape at any frame rate and simulation speed.
export function makeBurst() {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const pixel = floor(uv().mul(8)).sub(3.5)
  material.opacityNode = smoothstep(1, 17, dot(pixel, pixel)).oneMinus()
  const mesh = new InstancedMesh(new PlaneGeometry(1, 1), material, capacity * (parameters.trails.max + 2))
  mesh.count = 0
  mesh.frustumCulled = false
  const sprite = new Object3D()
  const tint = new Color()
  mesh.setColorAt(0, tint)
  const particles = Array.from({ length: capacity }, () => ({
    start: new Vector3(),
    velocity: new Vector3(),
    age: Infinity,
    life: 1,
    size: 0,
    hue: 0,
  }))
  let next = 0

  function spawn(at: Vector3, power: number, amount: number, impact = false) {
    const total = Math.min(capacity, amount)
    const powerScale = Math.sqrt(power)
    for (let i = 0; i < total; i++) {
      const bit = particles[next++ % capacity]!
      // Keep the projected spread close to the original front view as sparks travel in 3D.
      const speed = (spark.minSpeed + Math.random() * spark.speedRange) * powerScale
      bit.age = 0
      bit.life = (spark.minLife + Math.random() * spark.lifeRange) * (impact ? spark.impactLifetime : 1)
      bit.start.copy(at)
      bit.velocity.randomDirection().multiplyScalar(speed)
      bit.size = (spark.minSize + Math.random() * spark.sizeRange) * (impact ? spark.impactSize : 1)
      bit.hue = Math.random() - 0.5
    }
  }

  function stamp(size: number, hue: number, lightness: number) {
    sprite.scale.setScalar(size)
    sprite.updateMatrix()
    mesh.setMatrixAt(mesh.count, sprite.matrix)
    mesh.setColorAt(mesh.count++, tint.setHSL(hue, 1, lightness))
  }

  function clear() {
    next = 0
    mesh.count = 0
  }

  function update(dt: number, orientation: Quaternion, reveal: number) {
    if (!next) return false
    const { trails, trailRate, size, lifetime, resistance, velocity, fall, sparkHue, spread, count } = settings()
    if (!count) {
      clear()
      return false
    }
    const spacing = 1 / trailRate
    sprite.quaternion.copy(orientation)
    mesh.count = 0
    // Before the ring buffer wraps, only the first 'next' slots have been written.
    const used = Math.min(next, capacity)
    for (let index = 0; index < used; index++) {
      const p = particles[index]!
      p.age += dt
      const life = lifetime * p.life
      if (p.age >= life) continue
      const energy = 1 - p.age / life
      const width = p.size * size * Math.sqrt(energy) * reveal
      const hue = (sparkHue + spread * p.hue) / 360
      const steps = Math.min(trails, Math.floor(p.age * trailRate))
      for (let i = steps; i >= 0; i--) {
        const t = p.age - spacing * i
        const weight = 1 - i / (trails + 1)
        const travel = resistance ? -Math.expm1(-t * resistance) / resistance : t
        sprite.position.copy(p.start).addScaledVector(p.velocity, travel * velocity)
        sprite.position.y -= 0.5 * fall * t * t
        stamp(width * (0.25 + weight * 0.75), hue - i * 0.009, 0.28 + weight * 0.22)
      }
      stamp(width * 0.52, hue + 0.06, 0.78)
    }
    if (!mesh.count) {
      clear()
      return false
    }
    // The reserved capacity includes every possible trail dot and core.
    // Only upload the instances actually drawn on this frame.
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor!]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, mesh.count * attribute.itemSize)
      attribute.needsUpdate = true
    }
    return true
  }

  return {
    mesh,
    spawn,
    update,
    clear,
    dispose() {
      mesh.dispose()
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}
