import { Mesh, Vector3 } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'

export async function loadWord() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const model = await loader.loadAsync('/letters.glb')
  return model.scene.children.map(child => {
    if (!(child instanceof Mesh)) throw new Error('Expected a letter mesh')
    const position = child.geometry.getAttribute('position')
    child.geometry.computeBoundingBox()
    const size = child.geometry.boundingBox!.getSize(new Vector3())
    // Sample the support points in the XY plane. Both ends of the extrusion
    // share the same outline, so the physics hull needs only a few dozen points.
    const points: number[] = []
    for (let i = 0; i < 32; i++) {
      const angle = (i * Math.PI) / 16
      const x = Math.cos(angle),
        y = Math.sin(angle)
      let best = -Infinity,
        j = 0
      for (let k = 0; k < position.count; k++) {
        const d = position.getX(k) * x + position.getY(k) * y
        if (d > best) {
          best = d
          j = k
        }
      }
      for (const side of [-1, 1]) points.push(position.getX(j), position.getY(j), (side * size.z) / 2)
    }
    child.material.dispose()
    return { home: child.position.clone(), hull: new Float32Array(points), size, geometry: child.geometry }
  })
}
export type Word = Awaited<ReturnType<typeof loadWord>>
