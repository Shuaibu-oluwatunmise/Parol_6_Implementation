import { useRobot } from '../store/robot'
import { useUi } from '../store/ui'

export function StatusFooter() {
  const state = useRobot((s) => s.state)
  const ws = useRobot((s) => s.wsConnected)
  const setTab = useUi((s) => s.setTab)
  const conn = state?.conn
  const ctrl = !ws ? 'bridge offline' : conn?.controller === 'starting' ? `starting ${conn.since_s ?? 0}s` : conn?.controller ?? 'down'
  const hw = conn?.simulator ? 'simulator' : conn?.hardware ? conn.serial ?? 'USB' : 'no robot'
  return (
    <footer className="footer">
      <span className="item">
        <span className={'dot ' + (conn?.alive ? 'ok' : 'bad')} /> controller <b>{ctrl}</b>
      </span>
      <span className="item">
        robot <b>{hw}</b>
      </span>
      <span className="item">
        <b>{state?.enabled ? 'enabled' : 'disabled'}</b>
      </span>
      <span className="item">
        <b>{state?.homed ? 'homed' : state?.homing?.active ? `homing ${state.homing.step}` : 'not homed'}</b>
      </span>
      <span className="item">
        action <b>{state?.action?.current || 'idle'}</b>
      </span>
      {state?.io?.estop_ignored && (
        <span className="item" title="No E-stop switch is wired; the board's E-stop input is ignored (HMI_IGNORE_ESTOP)">
          <b style={{ color: 'var(--warn)' }}>no E-stop</b>
        </span>
      )}
      {state?.error && (
        <span className="err" onClick={() => setTab('log')} title={state.error.remedy}>
          ⚠ {state.error.title}
        </span>
      )}
      <span className="grow" />
      <span className="item" title="control loop 99th percentile period">
        loop <b>{state?.loop?.p99_period_ms != null ? `${state.loop.p99_period_ms.toFixed(1)} ms` : '–'}</b>
        {state?.loop?.overruns ? <b style={{ color: 'var(--warn)' }}>+{state.loop.overruns}</b> : null}
      </span>
      <span className="item" title="age of the last status frame">
        status <b>{conn?.status_age_ms != null ? `${Math.round(conn.status_age_ms)} ms` : '–'}</b>
      </span>
      <span className="item">
        TCP <b>{state?.tcp_speed != null ? `${state.tcp_speed.toFixed(0)} mm/s` : '–'}</b>
      </span>
    </footer>
  )
}
