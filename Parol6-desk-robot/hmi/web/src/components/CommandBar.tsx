import { useRobot } from '../store/robot'
import { useCommand } from '../hooks/useCommand'

export function CommandBar() {
  const state = useRobot((s) => s.state)
  const { run, busy } = useCommand()
  const live = !!state && !state.conn.stale && state.angles != null
  const control = !!state?.lease.you
  const enabled = !!state?.enabled
  const estop = !!state?.io?.estop_pressed
  const homing = !!state?.homing?.active
  return (
    <div className="cmdbar four">
      <button
        className={'btn' + (enabled ? '' : ' ok')}
        disabled={!live || !control || estop || busy != null}
        onClick={() => void run('enable')}
        title="Enable the drives and clear a latched stop"
      >
        Enable
      </button>
      <button className="btn warn" disabled={!live || !control || !enabled || busy != null} onClick={() => void run('disable')}>
        Disable
      </button>
      <button
        className="btn primary"
        disabled={!live || !control || !enabled || estop || homing || busy != null}
        onClick={() => void run('home')}
        title="Reference all joints. Keep the workspace clear."
      >
        {homing ? 'Homing…' : 'Home'}
      </button>
      <button
        className="btn"
        disabled={!live || !control || !enabled || estop || homing || !state?.homed || busy != null}
        onClick={() => void run('rest')}
        title="Move to the rest (park) pose now"
      >
        Rest
      </button>
      {state?.error && (
        <button className="btn wide" disabled={!live || !control || busy != null} onClick={() => void run('clear_error')}>
          Clear error: {state.error.title}
        </button>
      )}
    </div>
  )
}
