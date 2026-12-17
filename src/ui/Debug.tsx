import { useEffect, useState } from 'react'
import { change, useStudio } from '../state'
import { useLiveCamera } from '../scene/liveCamera'
import { defaults, keys, parameters, saveSettings, settings, tune, useTuning, type Parameter } from '../tuning'

const groups = [...new Set(keys.map(k => parameters[k].group))]

export function DebugButton() {
  const { debug, returning } = useStudio()
  return (
    <button
      className="debug-toggle"
      aria-label="Debug settings"
      aria-expanded={debug}
      aria-controls={debug ? 'debug-panel' : undefined}
      aria-keyshortcuts="D"
      disabled={returning}
      onClick={() => change({ debug: !debug })}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9" />
        <circle cx="8" cy="6" r="2" />
        <circle cx="16" cy="12" r="2" />
        <circle cx="10" cy="18" r="2" />
      </svg>
    </button>
  )
}

const liveDials = [
  { key: 'azimuth', label: 'Azimuth (°)', min: -180, max: 180, step: 0.1 },
  { key: 'elevation', label: 'Elevation (°)', min: -90, max: 90, step: 0.1 },
  { key: 'distance', label: 'Distance', min: 2.3, max: undefined, step: 0.01 },
] as const

function LiveCamera() {
  const view = useLiveCamera()
  const { ready, adjustCamera, command } = useStudio()
  return (
    <>
      <div className="live-camera" role="group" aria-label="Live camera">
        <div className="live-title">
          Live camera
          <button disabled={!ready} onClick={() => command('reset')}>
            Reset view
          </button>
          <output aria-label="Live zoom">{view.zoom.toFixed(2)}×</output>
        </div>
        {liveDials.map(({ key, label, min, max, step }) => (
          <label className="dial" key={key}>
            {label}
            <input
              type="range"
              aria-label={label}
              min={min}
              max={max ?? view.maxDistance}
              step={step}
              disabled={!ready}
              value={view[key]}
              onChange={e => adjustCamera(key, e.target.valueAsNumber)}
            />
            <output aria-label={label + ' reading'}>{view[key]}</output>
          </label>
        ))}
        <div className="coords">
          Position XYZ <output aria-label="Camera position">{view.position}</output>
        </div>
        <div className="coords">
          Target XYZ <output aria-label="Camera target">{view.target}</output>
        </div>
      </div>
      <div className="settings-heading">Camera settings</div>
    </>
  )
}

function Dial({ id }: { id: Parameter }) {
  const value = useTuning(state => state[id])
  const { title, min, max, step } = parameters[id]
  const [draft, setDraft] = useState<string>()
  const changed = value !== defaults[id]
  return (
    <div className="dial">
      <button
        title={'Reset to ' + defaults[id]}
        aria-label={'Reset ' + title}
        disabled={!changed}
        onClick={() => tune(id, defaults[id])}
      >
        {title}
      </button>
      <input
        type="range"
        aria-label={title}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => tune(id, e.target.valueAsNumber)}
      />
      <input
        type="number"
        aria-label={title + ' value'}
        min={min}
        max={max}
        step={step}
        value={draft ?? value}
        onChange={e => {
          const n = e.target.valueAsNumber
          setDraft(e.target.value)
          if (n >= min && n <= max) tune(id, n)
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={() => setDraft(undefined)}
      />
    </div>
  )
}

export function Debug({ burst, front }: { burst: () => void; front: () => void }) {
  const { active, ready, pin, backend, showBounds } = useStudio()
  const hiddenDepth = active ? 'frontDepth' : 'playDepth'
  const [group, setGroup] = useState('Camera')
  const [notice, notify] = useState('')
  const [fallback, setFallback] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => notify(''), 2400)
    return () => window.clearTimeout(timer)
  }, [notice])
  async function copy() {
    const json = JSON.stringify(settings(), null, 2)
    try {
      await navigator.clipboard.writeText(json)
      notify('Copied all settings as JSON')
    } catch {
      setFallback(json)
      notify('Select and copy the JSON below')
    }
  }
  return (
    <section id="debug-panel" className="debug" aria-label="Scene settings">
      <header>
        <strong>Scene settings</strong>
        <small>{backend}</small>
        <button aria-label="Close settings" onClick={() => change({ debug: false })}>
          ×
        </button>
      </header>
      <div className="actions">
        <button disabled={!ready} onClick={front} aria-pressed={!active}>
          Front
        </button>
        <button disabled={!ready} onClick={() => burst()} aria-pressed={active}>
          Burst
        </button>
        <label>
          <input type="checkbox" checked={pin} onChange={e => change({ pin: e.target.checked })} /> Hold open
        </label>
      </div>
      <div className="groups" role="group" aria-label="Settings category">
        {groups.map(name => (
          <button key={name} aria-pressed={group === name} onClick={() => setGroup(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="dials" key={group}>
        {group === 'Camera' && <LiveCamera />}
        {group === 'Physics' && (
          <label className="bounds">
            <input
              type="checkbox"
              aria-label="Show bounding box"
              checked={showBounds}
              onChange={e => change({ showBounds: e.target.checked })}
            />
            <span>
              Show bounding box
              <small>Follows the edges of the window</small>
            </span>
          </label>
        )}
        {keys
          .filter(k => parameters[k].group === group && k !== hiddenDepth)
          .map(k => (
            <Dial key={k} id={k} />
          ))}
      </div>
      <footer>
        <div role="status">{notice || 'Click a changed label to reset it.'}</div>
        {fallback && (
          <textarea
            aria-label="Settings JSON"
            readOnly
            value={fallback}
            onFocus={e => e.target.select()}
            onBlur={() => setFallback('')}
          />
        )}
        <div className="actions">
          <button
            onClick={() => {
              useTuning.setState(defaults)
              notify('Defaults restored for this session')
            }}
          >
            Defaults
          </button>
          <button onClick={() => notify(saveSettings() ? 'Saved in this browser' : 'Storage unavailable')}>
            Save locally
          </button>
          <button className="copy" onClick={copy}>
            Copy settings
          </button>
        </div>
      </footer>
    </section>
  )
}
