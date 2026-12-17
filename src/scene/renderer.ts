import { ColorManagement, NoToneMapping, LinearSRGBColorSpace, WebGPURenderer } from 'three/webgpu'
import { change, studio } from '../state'

export function preferWebGL(search: string, secure: boolean, gpu: boolean) {
  return !secure || !gpu || new URLSearchParams(search).get('backend') === 'webgl2'
}

export async function createRenderer({ canvas }: { canvas: EventTarget }) {
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Expected a browser canvas')
  ColorManagement.enabled = true
  const renderer = new WebGPURenderer({
    canvas,
    alpha: false,
    antialias: true,
    forceWebGL: studio().forceWebGL || preferWebGL(location.search, window.isSecureContext, !!navigator.gpu),
  })
  // init() negotiates a device and handles adapter/device failure via Three's
  // built-in WebGL2 backend. Only report the actual, initialized backend.
  await renderer.init()
  renderer.setClearColor(0xffffff, 1)
  renderer.outputColorSpace = LinearSRGBColorSpace
  renderer.toneMapping = NoToneMapping
  change({ backend: 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL2' })
  return renderer
}

export function getRenderer(gl: unknown) {
  if (!(gl instanceof WebGPURenderer)) throw new Error('Unexpected graphics renderer')
  return gl
}
