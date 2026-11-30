import { useRobot } from '../store/robot'
import { useCommand } from '../hooks/useCommand'

/** Enable / Disable, plus Clear error when the controller reports one. */
export function CommandBar() {
  const state = useRobot((s) => s.state)
  const { run, busy } = useCommand()
  const live = !!state && !state.conn.stale && state.angles != null
  const control = !!state?.lease.you
  const enabled = !!state?.enabled
  const estop = !!state?.io?.estop_pressed
  return (
    <div className="cmdbar two">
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
      {state?.error && (
        <button className="btn wide" disabled={!live || !control || busy != null} onClick={() => void run('clear_error')}>
          Clear error: {state.error.title}
        </button>
      )}
    </div>
  )
}
