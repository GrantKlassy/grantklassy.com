// Build nine unique meshes. Repeated letters share geometry but keep separate transforms.
import { readFileSync } from 'node:fs'
import { create, type Glyph } from 'fontkit'
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptEncoder } from 'meshoptimizer/encoder'
import clipper from 'clipper-lib'
import { ExtrudeGeometry, ShapePath } from 'three'
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

const source = create(
  readFileSync('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
)
if ('fonts' in source) throw new Error('Expected a single font')
const font = source.getVariation({ wght: 800 })
const word = 'grantklassy'
const run = font.layout(word)
const scale = 2 / font.unitsPerEm
const tracking = 0.045
const doc = new Document()
const scene = doc.createScene()
const buffer = doc.createBuffer()
const meshes = new Map<number, ReturnType<Document['createMesh']>>()

function build(glyph: Glyph) {
  const path = new ShapePath()
  for (const { command, args } of glyph.path.commands) {
    const [a, b, c, d, e, f] = args.map(x => x * scale)
    switch (command) {
      case 'moveTo':
        path.moveTo(a!, b!)
        break
      case 'lineTo':
        path.lineTo(a!, b!)
        break
      case 'quadraticCurveTo':
        path.quadraticCurveTo(a!, b!, c!, d!)
        break
      case 'bezierCurveTo':
        path.bezierCurveTo(a!, b!, c!, d!, e!, f!)
        break
      case 'closePath':
        path.currentPath?.closePath()
        break
    }
  }

  // Variable fonts contain overlapping strokes. Union them before bevelling
  // and triangulate the inset face so cap triangles cannot cross or flicker.
  const precision = 100000
  const outlines = path.subPaths.map(part =>
    part.getPoints(10).map(p => ({
      X: Math.round(p.x * precision),
      Y: Math.round(p.y * precision),
    })),
  )
  const union = clipper.Clipper.SimplifyPolygons(outlines, clipper.PolyFillType.pftNonZero)
  const inset = new clipper.ClipperOffset(4, 40)
  inset.AddPaths(union, clipper.JoinType.jtMiter, clipper.EndType.etClosedPolygon)
  const result: clipper.Paths = []
  inset.Execute(result, -0.028 * precision)
  const face = new ShapePath()
  for (const contour of clipper.Clipper.CleanPolygons(result, 23)) {
    for (const [i, { X, Y }] of contour.entries()) {
      if (i === 0) face.moveTo(X / precision, Y / precision)
      else face.lineTo(X / precision, Y / precision)
    }
    face.currentPath?.closePath()
  }
  const solid = new ExtrudeGeometry(face.toShapes(), {
    curveSegments: 10,
    depth: 0.48,
    bevelThickness: 0.052,
    bevelSize: 0.048,
    bevelSegments: 7,
  })
  solid.center()
  solid.deleteAttribute('uv')
  const shape = mergeVertices(toCreasedNormals(solid, Math.PI / 3), 1e-5)
  const points = shape.getAttribute('position')
  const normals = shape.getAttribute('normal')
  for (let i = 0; i < points.count; i++) {
    const z = points.getZ(i)
    if (Math.abs(z) > 0.29199) normals.setXYZ(i, 0, 0, Math.sign(z))
  }
  const primitive = doc.createPrimitive()
  for (const key of ['position', 'normal']) {
    const values = new Float32Array(shape.getAttribute(key).array)
    if (!values.every(Number.isFinite)) throw new Error('Invalid mesh')
    primitive.setAttribute(
      key.toUpperCase(),
      doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(values),
    )
  }
  primitive.setIndices(
    doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Uint16Array(shape.index!.array)),
  )
  return doc.createMesh().addPrimitive(primitive)
}

let x = -(run.advanceWidth * scale + (word.length - 1) * tracking) / 2
for (const [i, glyph] of run.glyphs.entries()) {
  const { minX, maxX, minY, maxY } = glyph.bbox
  const mesh = meshes.get(glyph.id) ?? build(glyph)
  meshes.set(glyph.id, mesh)
  const position = run.positions[i]!
  scene.addChild(
    doc
      .createNode(word[i] + '_' + i)
      .setMesh(mesh)
      .setTranslation([
        x + ((minX + maxX) / 2 + position.xOffset) * scale,
        ((minY + maxY) / 2 + position.yOffset) * scale - 0.5,
        0,
      ]),
  )
  x += position.xAdvance * scale + tracking
}

await MeshoptEncoder.ready
doc
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
await new NodeIO()
  .registerExtensions([EXTMeshoptCompression])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  .write('public/letters.glb', doc)
