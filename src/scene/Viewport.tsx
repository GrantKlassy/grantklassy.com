import { memo, useLayoutEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei/core/OrbitControls.js'
import { PerspectiveCamera } from 'three/webgpu'
import { cameraLimits } from '../constants/camera'
import { resolution } from '../constants/rendering'
import { defaults } from '../constants/tuning'
import { change, studio } from '../state'
import { disposeWord, loadWord } from './model'
import { createRenderer, getRenderer } from './renderer'
import { resolutionLimit, adaptiveScale } from './resolution'
import { buildStudio } from './studio'
import type { Orbit } from './input'

function fail(error: unknown) {
  console.error(error)
  change({ failed: true, ready: false })
}

function World() {
  const renderer = getRenderer(useThree(s => s.gl))
  const scene = useThree(s => s.scene)
  const camera = useThree(s => s.camera)
  const invalidate = useThree(s => s.invalidate)
  const setDpr = useThree(s => s.setDpr)
  const size = useThree(s => s.size)
  const orbit = useRef<Orbit>(null)
  const content = useRef<ReturnType<typeof buildStudio>>(null)
  const adapt = useRef<ReturnType<typeof adaptiveScale>>(null)
  const motionScale = useRef(1)
  const get = useThree(s => s.get)
  useLayoutEffect(() => {
    let gone = false
    const canvas = renderer.domElement
    if (!(camera instanceof PerspectiveCamera)) throw new Error('Expected a perspective camera')
    renderer.onDeviceLost = info => fail(new Error(info.message))
    renderer.onError = fail
    loadWord()
      .then(async word => {
        if (gone) {
          disposeWord(word)
          return
        }
        const view = buildStudio(word, canvas, camera, orbit.current!, invalidate)
        const { width, height } = get().size
        view.size(width, height)
        scene.add(view.group)
        content.current = view
        invalidate()

        // Render the actual word while the larger physics bundle loads. A tap
        // during startup is remembered and starts the camera as soon as it's ready.
        const physics = await import('../physics/letters')
        await physics.prepare()
        if (gone) return
        view.connect(physics.createLetters)
        change({ command: view.command, adjustCamera: view.adjustCamera, ready: true })
        invalidate()
      })
      .catch(error => {
        if (!gone) fail(error)
      })
    const visibility = () => {
      get().setFrameloop(document.hidden ? 'never' : 'demand')
      if (!document.hidden) invalidate()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      gone = true
      renderer.onDeviceLost = renderer.onError = () => {}
      document.removeEventListener('visibilitychange', visibility)
      if (content.current) {
        scene.remove(content.current.group)
        content.current.dispose()
        content.current = null
      }
      change({ ready: false, command() {}, adjustCamera() {} })
    }
  }, [scene, camera, renderer, invalidate, get])

  useLayoutEffect(() => {
    const limit = resolutionLimit(window.devicePixelRatio, size.width * size.height)
    motionScale.current = limit
    setDpr(limit)
    adapt.current = adaptiveScale(limit)
    content.current?.size(size.width, size.height)
  }, [size, setDpr])

  useFrame((_, delta) => {
    const view = content.current
    if (!view || document.hidden || studio().failed) return
    try {
      const moving = view.frame(delta)
      if (moving) {
        motionScale.current = adapt.current?.(delta) ?? motionScale.current
        invalidate()
      }
      // Supersample the last idle frame without paying for it throughout a blast.
      const scale = !moving ? resolutionLimit(resolution.maxScale, size.width * size.height) : motionScale.current
      if (get().viewport.dpr !== scale) setDpr(scale)
      renderer.render(scene, camera)
    } catch (error) {
      fail(error)
    }
  }, 1)
  return (
    <OrbitControls
      enabled={false}
      ref={orbit}
      domElement={renderer.domElement}
      enableDamping
      minDistance={cameraLimits.minDistance}
    />
  )
}

const camera = {
  near: cameraLimits.near,
  far: cameraLimits.far,
  position: [0, 0, defaults.perspective] as [number, number, number],
}

// A parent update would reconfigure the canvas with the default DPR and
// clear the frame we just rendered. The scene listens to commands directly.
export default memo(function Viewport() {
  return (
    <Canvas frameloop="demand" gl={createRenderer} shadows={{ enabled: false }} camera={camera} flat linear>
      <World />
    </Canvas>
  )
})
