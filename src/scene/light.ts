import { MeshBasicNodeMaterial, Vector2, Vector3 } from 'three/webgpu'
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalGeometry,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  screenUV,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { background } from '../constants/rendering'

// Everything in this studio is shaded in display space. The same nodes compile
// to WGSL and GLSL, including the moving light and the reflected strip lights.
export function makeLight() {
  const lamp = uniform(new Vector3(0, 3, 3))
  const pointer = uniform(new Vector2(0.5, 0.5))
  const aspect = uniform(1)
  const flash = uniform(0)
  const strength = uniform(0)
  const tint = uniform(0)
  const reveal = uniform(0)
  const brightness = uniform(1)
  const edges = uniform(1)
  const highlights = uniform(1)
  const opacity = uniform(0)
  const light = { lamp, pointer, aspect, flash, strength, tint, reveal, brightness, edges, highlights, opacity }

  const n = normalWorld
  const v = normalize(cameraPosition.sub(positionWorld))
  const r = reflect(v.negate(), n)
  const rim = pow(dot(v, n).saturate().oneMinus(), 2.4)
  const side = smoothstep(0.02, 0.46, abs(normalGeometry.z).oneMinus())
  const offset = lamp.sub(positionWorld)
  const luminosity = float(1).div(dot(offset, offset).mul(0.14).add(1))
  const spec = pow(max(0, dot(normalize(offset), r)), 18).mul(luminosity)
  const phase = r.y.mul(3.6).add(r.x.mul(2.6)).add(positionWorld.x.mul(0.6)).add(tint)
  const channels = vec3(0, 4.2, 2.1)
  const rainbow = cos(vec3(phase).add(channels)).mul(0.45).add(0.55)
  const strip = (axis: typeof r.y, center: number, halfWidth: number, fade: number) =>
    smoothstep(halfWidth, halfWidth + fade, abs(axis.sub(center))).oneMinus()
  const slant = r.y.add(r.x.mul(0.28))
  const bars = strip(slant, 0.61, 0.075, 0.07)
    .add(strip(slant, -0.56, 0.028, 0.07).mul(0.95))
    .add(strip(r.x, -0.82, 0.04, 0.11).mul(0.86))
    .mul(highlights)
  const chrome = rainbow
    .mul(0.64)
    .add(0.06)
    .mul(smoothstep(-0.7, 0.68, r.y).mul(0.76).add(0.42))
    .add(bars.mul(0.84))
    .add(rim.mul(0.29))
  const silver = vec3(0.54, 0.57, 0.67)
    .add(slant.mul(0.44))
    .add(rainbow.mul(0.23))
    .add(strip(slant, -0.12, 0.02, 0.14).mul(0.25))
  const moving = rainbow
    .mul(luminosity)
    .mul(flash.mul(1.65).add(strength.mul(0.11)))
    .add(spec.mul(0.74).mul(strength).mul(highlights))
    .add(rim.mul(0.21))
  const metal = new MeshBasicNodeMaterial()
  // At the front endpoint every surface, including the bevel, is pure black.
  metal.colorNode = mix(silver, chrome, side.mul(edges)).add(moving).mul(brightness).mul(reveal)

  const backdrop = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false })
  backdrop.vertexNode = vec4(positionLocal.xy, 0.999, 1)
  const p = screenUV.sub(0.5).mul(vec2(aspect, 1))
  const sky = length(p.mul(vec2(0.68, 1))).saturate()
  const dark = mix(vec3(...background.center), vec3(...background.outer), sky.mul(background.falloff).saturate())
  const d = length(screenUV.sub(pointer).mul(vec2(aspect, 1)))
  const aura = exp(d.mul(-4)).mul(flash.mul(0.68).add(strength.mul(0.09)))
  const glow = cos(vec3(tint).add(channels)).mul(0.5).add(0.5)
  backdrop.colorNode = mix(vec3(1), dark.add(glow.mul(aura)), reveal)

  const shadow = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const xy = uv().sub(0.5)
  const falloff = dot(xy, xy)
  shadow.colorNode = vec3(0)
  shadow.opacityNode = exp(falloff.mul(-24)).mul(opacity).mul(reveal)
  const pool = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  pool.colorNode = glow.mul(0.72).add(0.25)
  pool.opacityNode = exp(falloff.mul(-20))
    .mul(clamp(flash.add(strength.mul(0.12)), 0, 0.85))
    .mul(reveal)
  return { light, metal, backdrop, shadow, pool }
}
