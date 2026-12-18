import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3, type PerspectiveCamera } from 'three'
import { settings } from '../tuning'
import type { Settings } from '../constants/tuning'
import { attraction, grab, launch, stepSeconds } from '../constants/physics'
import { fixedStepper } from './step'
import { createWalls } from './walls'

export type Glyph = { home: Vector3; hull: Float32Array }
let init: Promise<void> | undefined
export const prepare = () => (init ??= RAPIER.init())
const identity = new Quaternion()
const zero = new Vector3()
const randomSigned = () => Math.random() * 2 - 1

export function createLetters(glyphs: Glyph[], camera: PerspectiveCamera, focus: Vector3) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  world.timestep = stepSeconds
  const walls = createWalls(world)

  const letters = glyphs.map(({ home, hull }) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z).setCcdEnabled(true),
    )
    const shape = RAPIER.ColliderDesc.convexHull(hull)
    if (!shape) throw new Error('Invalid letter outline')
    const collider = world.createCollider(shape, body)
    return {
      body,
      home,
      hull,
      collider,
      position: home.clone(),
      previous: home.clone(),
      rotation: new Quaternion(),
      lastRotation: new Quaternion(),
    }
  })
  // Keep settings used by the next step current, but only write through to
  // Rapier when a property of the world, colliders or bodies changed.
  let config = settings()
  let refit = true
  function applyProperties(next: Settings, prev?: Settings) {
    const gravityChanged = next.gravity !== prev?.gravity
    const materialChanged = next.bounce !== prev?.bounce || next.friction !== prev?.friction
    const dampingChanged = next.drag !== prev?.drag || next.spinDrag !== prev?.spinDrag
    // The original hull is unscaled. Only the play depth affects collisions.
    const depthChanged = next.playDepth !== (prev?.playDepth ?? 1)
    if (!gravityChanged && !materialChanged && !dampingChanged && !depthChanged) return

    if (gravityChanged) world.gravity.y = next.gravity
    if (materialChanged) {
      world.forEachCollider(collider => {
        collider.setRestitution(next.bounce)
        collider.setFriction(next.friction)
      })
    }
    if (depthChanged) refit = true
    for (const { body, collider, hull } of letters) {
      if (dampingChanged) {
        body.setLinearDamping(next.drag)
        body.setAngularDamping(next.spinDrag)
      }
      if (depthChanged) {
        const points = hull.map((v, index) => (index % 3 === 2 ? v * next.playDepth : v))
        collider.setShape(new RAPIER.ConvexPolyhedron(points))
      }
      body.wakeUp()
    }
  }
  applyProperties(config)

  let moving = false
  let elapsed = 0
  let held = -1
  let pull = 0
  const well = new Vector3()
  const target = new Vector3()
  const force = new Vector3()
  const blastAxis = new Vector3()
  const velocity = new Vector3()
  const spin = new Vector3()
  const direction = new Quaternion()

  // Freeze the exact interpolated poses seen on the last frame. While returning,
  // the camera's eased progress is the only clock. No collisions or gravity.
  function assemble(poses: { position: Vector3; quaternion: Quaternion }[]) {
    moving = false
    refit = true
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
    // Measure proximity to the tap ray. A letter can be right beside the
    // pointer on screen even when it's well behind the explosion in 3D.
    blastAxis.subVectors(point, camera.position).normalize()
    if (!blastAxis.lengthSq()) camera.getWorldDirection(blastAxis)
    for (const l of letters) {
      // Only reset interpolation when launching from rest or interrupting a return.
      if (!moving) {
        l.previous.copy(l.position)
        l.lastRotation.copy(l.rotation)
      }
      const delta = force.subVectors(l.position, point)
      delta.addScaledVector(blastAxis, -delta.dot(blastAxis))
      const distance = delta.length()
      if (distance < 1e-6) {
        // A dead-center hit still needs an outward direction.
        delta.set(0, 1, 0).applyQuaternion(camera.quaternion).cross(blastAxis)
        delta.applyAxisAngle(blastAxis, Math.random() * 2 * Math.PI)
      }
      delta.normalize()
      const falloff = Math.exp(-distance * config.falloff)
      const strength = (launch.baseStrength + launch.distanceStrength * falloff) * config.impulse * power
      // Randomize the sideways and depth components without cancelling the push.
      velocity
        .crossVectors(blastAxis, delta)
        .multiplyScalar(randomSigned() * launch.spread)
        .addScaledVector(blastAxis, randomSigned() * launch.spread)
        .addScaledVector(delta, launch.radialSpeed + launch.closeBoost * falloff)
        .multiplyScalar(strength)
      spin
        .set(randomSigned(), randomSigned(), randomSigned())
        .multiplyScalar(launch.spinSpeed * strength * config.spin)
      l.body.setLinvel(velocity.add(l.body.linvel()), true)
      l.body.setAngvel(spin.add(l.body.angvel()), true)
    }
    moving = true
  }

  function fitLetter(l: (typeof letters)[number]) {
    if (walls.fit(l.position, l.rotation, l.hull, config.playDepth)) l.body.setTranslation(l.position, true)
  }

  const advance = fixedStepper(() => {
    if (!moving) return
    elapsed += stepSeconds
    for (const [i, l] of letters.entries()) {
      const { body, position, rotation } = l
      l.previous.copy(position)
      l.lastRotation.copy(rotation)
      if (pull) {
        force.subVectors(well, position)
        velocity.copy(body.linvel()).multiplyScalar(attraction.damping)
        spin.set(-force.y, force.x, Math.sin(i + elapsed * 4))
        velocity
          .addScaledVector(force, pull * attraction.pull * config.pull)
          .addScaledVector(spin, pull * attraction.swirl * config.swirl)
        body.setLinvel(velocity.clampLength(0, attraction.maxSpeed), true)
        body.setAngvel(spin.multiplyScalar(pull * attraction.spin * config.swirl), true)
      } else if (i === held) {
        const frequency = config.grab
        velocity.copy(body.linvel()).multiplyScalar(1 - stepSeconds * frequency * grab.damping)
        force.copy(target)
        walls.fit(force, rotation, l.hull, config.playDepth)
        force.sub(position)
        velocity.addScaledVector(force, stepSeconds * frequency ** 2).clampLength(0, grab.maxSpeed)
        body.setLinvel(velocity, true)
        direction.copy(rotation).invert()
        spin
          .set(direction.x, direction.y, direction.z)
          .multiplyScalar(direction.w < 0 ? -grab.correction : grab.correction)
        spin.addScaledVector(force.set(velocity.y, -velocity.x, 0), grab.tilt)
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
      // A fast spin can carry a corner past the contact plane in one tick.
      // Correct the pose while leaving the rebound velocity to Rapier.
      fitLetter(l)
    }
  })

  function step(delta: number, visibleHeightRatio = 1) {
    if (moving && (walls.update(camera, focus, visibleHeightRatio) || refit)) {
      refit = false
      for (const l of letters) {
        fitLetter(l)
        walls.fit(l.previous, l.lastRotation, l.hull, config.playDepth)
      }
    }
    return advance(delta)
  }

  return {
    letters,
    step,
    blast,
    assemble,
    returnStep,
    configure(next: Settings) {
      applyProperties(next, config)
      config = next
    },
    get moving() {
      return moving
    },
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
    },
    throwLetter(speed: Vector3) {
      if (held < 0) return
      const body = letters[held]!.body
      body.setLinvel(
        velocity.copy(speed).multiplyScalar(config.throwPower).clampLength(0, config.throwSpeed),
        true,
      )
      body.setAngvel(
        spin
          .set(speed.y, -speed.x, -speed.x * grab.throwTwist)
          .multiplyScalar(config.throwPower)
          .clampLength(0, config.throwSpin),
        true,
      )
      held = -1
    },
    dispose: () => world.free(),
  }
}
export type Letters = ReturnType<typeof createLetters>
