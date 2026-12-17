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
import { parameters, settings } from '../tuning'

const capacity = parameters.count.max
const spacing = 1 / 38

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
    for (let i = 0; i < Math.min(capacity, amount); i++) {
      const bit = particles[next++ % capacity]!
      // Keep the projected spread close to the original front view as sparks travel in 3D.
      const speed = (4 + Math.random() * 13) * Math.sqrt(power)
      bit.age = 0
      bit.life = (0.55 + Math.random() * 0.6) * (impact ? 0.32 : 1)
      bit.start.copy(at)
      bit.velocity.randomDirection().multiplyScalar(speed)
      bit.size = (0.09 + Math.random() * 0.11) * (impact ? 0.6 : 1)
      bit.hue = Math.random() - 0.5
    }
  }

  function stamp(size: number, hue: number, lightness: number) {
    sprite.scale.setScalar(size)
    sprite.updateMatrix()
    mesh.setMatrixAt(mesh.count, sprite.matrix)
    mesh.setColorAt(mesh.count++, tint.setHSL(hue, 1, lightness))
  }

  function update(dt: number, orientation: Quaternion, reveal: number) {
    const { trails, size, lifetime, resistance, velocity, fall, sparkHue, spread, count } = settings()
    sprite.quaternion.copy(orientation)
    mesh.count = 0
    for (const p of particles) {
      p.age += dt
      const life = lifetime * p.life
      if (!count || p.age >= life) continue
      const energy = 1 - p.age / life
      const width = p.size * size * Math.sqrt(energy) * reveal
      const hue = (sparkHue + spread * p.hue) / 360
      for (let i = trails; i >= 0; i--) {
        const t = p.age - spacing * i
        if (t < 0) continue
        const weight = 1 - i / (trails + 1)
        const travel = resistance ? -Math.expm1(-t * resistance) / resistance : t
        sprite.position.copy(p.start).addScaledVector(p.velocity, travel * velocity)
        sprite.position.y -= 0.5 * fall * t * t
        stamp(width * (0.25 + weight * 0.75), hue - i * 0.009, 0.28 + weight * 0.22)
      }
      stamp(width * 0.52, hue + 0.06, 0.78)
    }
    if (mesh.count) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
    return mesh.count > 0
  }

  return {
    mesh,
    spawn,
    update,
    clear() {
      mesh.count = 0
      for (const p of particles) p.age = Infinity
    },
    dispose() {
      mesh.dispose()
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}
