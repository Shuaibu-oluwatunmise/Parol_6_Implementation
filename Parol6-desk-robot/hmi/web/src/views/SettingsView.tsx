import { useEffect, useState } from 'react'
import { useRobot } from '../store/robot'
import { useUi } from '../store/ui'
import { useCommand } from '../hooks/useCommand'

interface Port {
  device: string
  description: string
  likely_robot: boolean
}

export function SettingsView() {
  const state = useRobot((s) => s.state)
  const hello = useRobot((s) => s.hello)
  const scale = useUi((s) => s.uiScale)
  const setScale = useUi((s) => s.setUiScale)
  const { run, busy } = useCommand()
  const [ports, setPorts] = useState<Port[]>([])
  const [port, setPort] = useState('')
  const [speed, setSpeed] = useState(100)

  const refresh = async () => {
    const r = await run<{ ports: Port[] }>('hw.ports')
    if (r) {
      setPorts(r.ports)
      if (!port) setPort(r.ports.find((p) => p.likely_robot)?.device ?? state?.conn.serial ?? r.ports[0]?.device ?? '')
    }
  }
  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (state?.exec_speed) setSpeed(Math.round(state.exec_speed.target * 100))
  }, [state?.exec_speed?.target])

  const control = !!state?.lease.you
  return (
    <div className="page two">
      <div className="card">
        <h3>Robot connection</h3>
        <div className="kv" style={{ marginBottom: 10 }}>
          <span>Controller</span>
          <b>{state?.conn.controller ?? '–'} {state?.conn.attached ? '(external)' : ''}</b>
          <span>Robot</span>
          <b>{state?.conn.hardware ? `connected on ${state.conn.serial}` : state?.conn.simulator ? 'simulator' : 'not connected'}</b>
          <span>Status age</span>
          <b>{state?.conn.status_age_ms != null ? `${Math.round(state.conn.status_age_ms)} ms` : '–'}</b>
        </div>
        <div className="row">
          <select value={port} onChange={(e) => setPort(e.target.value)}>
            {ports.map((p) => (
              <option key={p.device} value={p.device}>
                {p.device} {p.likely_robot ? '· robot' : ''} {p.description ? `· ${p.description}` : ''}
              </option>
            ))}
            {!ports.length && <option value="">no serial ports found</option>}
          </select>
          <button className="btn small" onClick={() => void refresh()} disabled={busy != null}>
            Refresh
          </button>
          <button className="btn small primary" disabled={!port || !control || busy != null} onClick={() => void run('hw.connect', { port })}>
            Connect
          </button>
          <button
            className="btn small"
            disabled={!control || busy != null}
            onClick={() => void run('controller.restart', { port: port || undefined })}
            title="Restart the controller process"
          >
            Restart controller
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Program speed override</h3>
        <div className="speed">
          <input className="slider" type="range" min={10} max={100} step={5} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
          <span className="val">{speed}%</span>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn small primary" disabled={!control || busy != null} onClick={() => void run('set_speed', { scale: speed / 100 })}>
            Apply
          </button>
          <button className="btn small" disabled={!control || busy != null} onClick={() => void run(state?.exec_speed?.paused ? 'resume' : 'pause')}>
            {state?.exec_speed?.paused ? 'Resume queue' : 'Pause queue'}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Display</h3>
        <div className="row">
          <span style={{ color: 'var(--fg-2)' }}>UI scale</span>
          <div className="seg small" style={{ width: 260 }}>
            {[1, 1.15, 1.3].map((s) => (
              <button key={s} className={scale === s ? 'active' : ''} onClick={() => setScale(s)}>
                {Math.round(s * 100)}%
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <h3>About</h3>
        <div className="kv">
          <span>HMI</span>
          <b>{hello?.server_version ?? '–'}</b>
          <span>parol6 API</span>
          <b>{hello?.parol6_version ?? '–'} (proto {hello?.proto_version ?? '–'})</b>
          <span>Jog</span>
          <b>{hello ? `${hello.config.jog_hz} Hz, ${Math.round(hello.config.jog_duration * 1000)} ms, dead-man ${hello.config.deadman_ms} ms` : '–'}</b>
        </div>
        <p style={{ fontSize: '0.8rem', color: 'var(--fg-3)', marginBottom: 0 }}>
          PAROL6 robot model by Source Robotics, github.com/Source-Robotics/robot_descriptions, licensed under CC BY 4.0.
          Changes: decimated and converted to glTF for the web viewer.
        </p>
      </div>
    </div>
  )
}
