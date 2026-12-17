// Only clicks and taps extend the deadline. A held gesture owns the scene
// until release, even when the pointer is stationary during a charge.
export function watchIdle(onIdle: () => void, idleMs: number) {
  const controller = new AbortController()
  const options = { signal: controller.signal, passive: true, capture: true }
  const held = new Set<number>()
  let timer: number
  let deadline = 0

  function restart() {
    window.clearTimeout(timer)
    if (held.size) return
    deadline = Date.now() + idleMs
    timer = window.setTimeout(onIdle, idleMs)
  }

  function release(event: PointerEvent) {
    held.delete(event.pointerId)
    restart()
  }

  window.addEventListener(
    'pointerdown',
    event => {
      held.add(event.pointerId)
      window.clearTimeout(timer)
    },
    options,
  )
  window.addEventListener('pointerup', release, options)
  window.addEventListener('pointercancel', release, options)
  window.addEventListener('click', restart, options)
  window.addEventListener(
    'blur',
    () => {
      if (!held.size) return
      held.clear()
      restart()
    },
    { signal: controller.signal },
  )
  // Background tabs can have their timers suspended.
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!document.hidden && !held.size && Date.now() >= deadline) onIdle()
    },
    options,
  )
  restart()
  return () => {
    controller.abort()
    window.clearTimeout(timer)
  }
}
