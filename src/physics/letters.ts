import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { settings, type Settings } from '../tuning'
import { bounds, fixedStepper, floor, stepSeconds } from './step'

export type Glyph = { home: Vector3, hull: Float32Array }
type Impact = (speed: number, position: Vector3) => void
let init: Promise<void> | undefined
export const prepare = () => init ??= RAPIER.init()
const identity = new Quaternion()
const zero = new Vector3()

export function createLetters(glyphs: Glyph[], impact: Impact) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  world.timestep = stepSeconds
  function wall(x: number, y: number, z: number, w: number, h: number, d: number) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(w, h, d).setTranslation(x, y, z))
  }
  const { halfWidth, halfDepth, ceiling } = bounds
  const centerY = (ceiling + floor) / 2
  const halfHeight = (ceiling - floor) / 2
  wall(0, floor - 1, 0, halfWidth + 2, 1, halfDepth + 2)
  wall(0, ceiling + 1, 0, halfWidth + 2, 1, halfDepth + 2)
  for (const side of [-1, 1]) {
    wall((halfWidth + 1) * side, centerY, 0, 1, halfHeight + 2, halfDepth + 2)
    wall(0, centerY, (halfDepth + 1) * side, halfWidth + 2, halfHeight + 2, 1)
  }

  const letters = glyphs.map(({ home, hull }) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(home.x, home.y, home.z).setCcdEnabled(true))
    const shape = RAPIER.ColliderDesc.convexHull(hull)
    if (!shape) throw new Error('Invalid letter outline')
    const collider = world.createCollider(shape, body)
    return {
      body, home, hull, collider, position: home.clone(), previous: home.clone(),
      rotation: new Quaternion(), lastRotation: new Quaternion(), lastImpact: -1, verticalSpeed: 0,
    }
  })
  let config = settings()
  // Collisions only run during play. Keep the hulls ready for the next blast
  // while the visible letters flatten on their way back to the front.
  let hullDepth = 1
  function configure(next: Settings) {
    config = next
    world.gravity.y = config.gravity
    world.forEachCollider(c => {
      c.setRestitution(config.bounce)
      c.setFriction(config.friction)
    })
    for (const { body, collider, hull } of letters) {
      body.setLinearDamping(config.drag)
      body.setAngularDamping(config.spinDrag)
      if (hullDepth !== config.playDepth) {
        const points = hull.map((v, index) => index % 3 === 2 ? v * config.playDepth : v)
        collider.setShape(new RAPIER.ConvexPolyhedron(points))
      }
      body.wakeUp()
    }
    hullDepth = config.playDepth
  }
  configure(config)

  let moving = false
  let elapsed = 0
  let held = -1
  let pull = 0
  const well = new Vector3()
  const target = new Vector3()
  const force = new Vector3()
  const velocity = new Vector3()
  const spin = new Vector3()
  const direction = new Quaternion()

  // Freeze the exact interpolated poses seen on the last frame. While returning,
  // the camera's eased progress is the only clock. No collisions or gravity.
  function assemble(poses: { position: Vector3, quaternion: Quaternion }[]) {
    moving = false
    held = -1
    pull = 0
    for (const [i, l] of letters.entries()) {
      l.previous.copy(poses[i]!.position)
      l.lastRotation.copy(poses[i]!.quaternion)
      l.body.setLinvel(zero, true)
      l.body.setAngvel(zero, true)
    }
  }

  function returnStep(progress: number) {
    for (const l of letters) {
      if (progress === 1) {
        l.position.copy(l.home)
        l.previous.copy(l.home)
        l.rotation.identity()
        l.lastRotation.identity()
      } else {
        l.position.lerpVectors(l.previous, l.home, progress)
        l.rotation.slerpQuaternions(l.lastRotation, identity, progress)
      }
      l.body.setTranslation(l.position, true)
      l.body.setRotation(l.rotation, true)
    }
  }

  function blast(point: Vector3, power: number) {
    held = -1
    pull = 0
    moving = true
    for (const l of letters) {
      l.previous.copy(l.position)
      l.lastRotation.copy(l.rotation)
      const delta = force.subVectors(l.position, point)
      const sign = Math.sign(delta.x) || 1
      const strength = (0.48 + 0.62 * Math.exp(-delta.length() * 0.38)) * config.impulse
      const rand = () => Math.random() * 2 - 1
      velocity.set(sign * (2.3 + rand() * 3.4), 2 + rand() * 8, rand() * 8)
        .multiplyScalar(strength).addScaledVector(delta.normalize(), strength * 2.8)
      spin.set(rand(), rand(), rand()).multiplyScalar(14 * strength)
      l.body.setLinvel(velocity.multiplyScalar(power), true)
      l.body.setAngvel(spin.multiplyScalar(power * config.spin), true)
    }
  }

  const step = fixedStepper(() => {
    if (!moving) return
    elapsed += stepSeconds
    for (const [i, l] of letters.entries()) {
      const { body, position, rotation } = l
      l.previous.copy(position)
      l.lastRotation.copy(rotation)
      l.verticalSpeed = body.linvel().y
      if (pull) {
        force.subVectors(well, position)
        velocity.copy(body.linvel()).multiplyScalar(0.94)
        spin.set(-force.y, force.x, Math.sin(i + elapsed * 4))
        velocity.addScaledVector(force, pull * 0.58 * config.pull)
          .addScaledVector(spin, pull * 0.24 * config.swirl)
        body.setLinvel(velocity.clampLength(0, 17), true)
        body.setAngvel(spin.multiplyScalar(pull * 3 * config.swirl), true)
      } else if (i === held) {
        const frequency = config.grab
        velocity.copy(body.linvel()).multiplyScalar(1 - stepSeconds * frequency * 1.65)
        force.subVectors(target, position)
        velocity.addScaledVector(force, stepSeconds * frequency ** 2).clampLength(0, 32)
        body.setLinvel(velocity, true)
        direction.copy(rotation).invert()
        spin.set(direction.x, direction.y, direction.z).multiplyScalar(direction.w < 0 ? -6 : 6)
        spin.addScaledVector(force.set(velocity.y, -velocity.x, 0), 0.4)
        body.setAngvel(spin, true)
      } else if (config.drift) {
        const t = elapsed * 1.2 + i * 2.4
        force.set(Math.sin(t), Math.cos(t * 0.8), Math.sin(t * 1.1))
        velocity.copy(body.linvel()).addScaledVector(force, config.drift * stepSeconds)
        body.setLinvel(velocity, true)
      }
    }
    world.step()
    for (const l of letters) {
      l.position.copy(l.body.translation())
      l.rotation.copy(l.body.rotation())
      const speed = l.body.linvel().y - l.verticalSpeed
      if (speed > 3 && l.position.y < -0.4 && elapsed - l.lastImpact > 0.14) {
        impact(speed, l.position)
        l.lastImpact = elapsed
      }
    }
  })

  return {
    letters, step, blast, assemble, returnStep, configure,
    get moving() { return moving },
    attract(point: Vector3, amount: number) {
      pull = held < 0 ? amount : 0
      if (!pull) return
      moving = true
      well.copy(point)
    },
    grab(index: number, point: Vector3) {
      held = index
      moving = true
      target.copy(point)
      target.x = Math.max(-halfWidth, Math.min(halfWidth, target.x))
      target.y = Math.max(floor + 0.6, Math.min(ceiling - 1, target.y))
      target.z = Math.min(halfDepth - 1, Math.max(1 - halfDepth, target.z))
    },
    throwLetter(speed: Vector3) {
      if (held < 0) return
      const body = letters[held]!.body
      body.setLinvel(velocity.copy(speed).multiplyScalar(config.throwPower).clampLength(0, 24), true)
      body.setAngvel(spin.set(speed.y, -speed.x, speed.x * -0.6)
        .multiplyScalar(config.throwPower).clampLength(0, 16), true)
      held = -1
    },
    dispose: () => world.free(),
  }
}
export type Letters = ReturnType<typeof createLetters>
