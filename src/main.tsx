import { Component, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { shortcuts } from './constants/controls'
import { change, studio, useStudio, type Tap } from './state'
import { useTuning } from './tuning'
import { Debug, DebugButton } from './ui/Debug'
import { watchIdle } from './idle'
import Viewport from './scene/Viewport'
import './ui/style.css'

const root = document.getElementById('root')!

let pendingTap: Tap | undefined
function burst(tap?: Tap) {
  if (studio().failed) return
  if (studio().active) return studio().command('blast', tap)
  pendingTap = tap
  change({ active: true, returning: false })
}

function returnToFront() {
  if (!studio().active) {
    if (!studio().returning) studio().command('reset')
    return
  }
  change({ active: false, returning: studio().ready })
  studio().command('close')
}

root.onclick = null
root.addEventListener(
  'click',
  event => {
    // Once active, the canvas already handles taps on pointerup.
    if (studio().active || !(event.target instanceof Element) || event.target.closest('section, button, .error'))
      return
    burst({ clientX: event.clientX, clientY: event.clientY })
  },
  { capture: true },
)
useStudio.subscribe((state, previous) => {
  if (state.active && state.ready && (!previous.active || !previous.ready)) {
    state.command('enter', pendingTap)
    pendingTap = undefined
  }
})
if (root.dataset.tapX) burst({ clientX: Number(root.dataset.tapX), clientY: Number(root.dataset.tapY) })

function retry() {
  change({ failed: false, forceWebGL: true, ready: false, active: true, returning: false })
}

window.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
  const { failed, debug, active, ready, returning, command } = studio()
  if (failed) return
  if (
    e.target instanceof HTMLTextAreaElement ||
    (e.target instanceof HTMLInputElement && e.target.type === 'number')
  ) {
    if (e.key === 'Escape') e.target.blur()
    return
  }
  if (e.key.toLowerCase() === 'd') {
    change({ debug: !debug })
    return
  }
  if (e.target instanceof HTMLElement && e.target.closest('button, input') && (e.key === ' ' || e.key === 'Enter'))
    return
  if (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow')) return
  const action = shortcuts[e.key.length === 1 ? e.key.toLowerCase() : e.key]
  if (!active) {
    if (action === 'reset' && ready && !returning) command('reset')
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      burst()
    }
    return
  }
  if (e.key === 'Escape') return returnToFront()
  if (ready && action) {
    e.preventDefault()
    command(action)
  }
})

class Boundary extends Component<{ children: ReactNode }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  componentDidCatch() {
    change({ failed: true, ready: false })
  }
  render() {
    return this.state.error ? null : this.props.children
  }
}

function App() {
  const { active, returning, ready, failed, backend, debug, pin, showBounds } = useStudio()
  const idle = useTuning(s => s.idle)
  const pinned = debug && pin
  useEffect(() => {
    if (active && ready && !pinned) return watchIdle(returnToFront, idle * 1000)
  }, [active, ready, pinned, idle])

  return (
    <div
      style={{ height: '100%' }}
      data-backend={backend}
      data-ready={ready}
      data-active={active}
      data-returning={returning}
    >
      {failed ? (
        <div className="error" role="alert">
          <p>Couldn’t start the 3D scene.</p>
          <button onClick={retry}>Retry with WebGL2</button>
        </div>
      ) : (
        <Boundary>
          <Viewport />
        </Boundary>
      )}
      {showBounds && !failed && <div className="wall-outline" aria-hidden="true" />}
      {debug && !failed && <Debug burst={burst} front={returnToFront} />}
      {(active || returning) && ready && <DebugButton />}
    </div>
  )
}
createRoot(root).render(<App />)
