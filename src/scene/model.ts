import { Mesh, Vector3, type BufferGeometry, type Material } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { hullSamples } from '../constants/physics'

function buildHull(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position')
  geometry.computeBoundingBox()
  const size = geometry.boundingBox!.getSize(new Vector3())
  // The extrusion has the same outline on both faces. Sample each XY
  // support point once, then include its front and back in the convex hull.
  const hull = new Float32Array(hullSamples * 2 * 3)
  let offset = 0
  for (let i = 0; i < hullSamples; i++) {
    const angle = (i * 2 * Math.PI) / hullSamples
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    let best = -Infinity
    let index = 0
    for (let k = 0; k < position.count; k++) {
      const d = position.getX(k) * x + position.getY(k) * y
      if (d > best) {
        best = d
        index = k
      }
    }
    for (const side of [-1, 1]) {
      hull[offset++] = position.getX(index)
      hull[offset++] = position.getY(index)
      hull[offset++] = (side * size.z) / 2
    }
  }
  return hull
}

export async function loadWord() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const model = await loader.loadAsync('/letters.glb')
  const hulls = new Map<BufferGeometry, Float32Array>()
  const materials = new Set<Material>()
  const word = model.scene.children.map(child => {
    if (!(child instanceof Mesh)) throw new Error('Expected a letter mesh')
    const { geometry, material, position } = child
    // Repeated letters share geometry, but each has its own transform and body.
    const hull = hulls.get(geometry) ?? buildHull(geometry)
    hulls.set(geometry, hull)
    for (const item of Array.isArray(material) ? material : [material]) materials.add(item)
    return { home: position.clone(), geometry, hull }
  })
  for (const material of materials) material.dispose()
  return word
}

export type Word = Awaited<ReturnType<typeof loadWord>>

export function disposeWord(word: Word) {
  for (const geometry of new Set(word.map(letter => letter.geometry))) geometry.dispose()
}
