import { ArmView } from '../components/ArmView'
import { CommandBar } from '../components/CommandBar'
import { JogPadCart, JogPadJoint } from '../components/JogPads'
import { PoseReadout } from '../components/PoseReadout'
import { PoseActions } from '../components/PoseActions'
import { SpeedSlider } from '../components/SpeedSlider'
import { useRobot } from '../store/robot'
import { useUi } from '../store/ui'
import { takeControl } from '../hooks/useCommand'

export function OperateView() {
  const mode = useUi((s) => s.jogMode)
  const setMode = useUi((s) => s.setJogMode)
  const state = useRobot((s) => s.state)
  const ws = useRobot((s) => s.wsConnected)
  const lease = state?.lease
  return (
    <div className="operate">
      <ArmView />
      <aside className="panel">
        {!ws && <div className="banner danger">Bridge offline. Reconnecting…</div>}
        {ws && state && state.conn.controller !== 'up' && (
          <div className="banner info">
            Controller {state.conn.controller === 'starting' ? `starting (${state.conn.since_s ?? 0}s)…` : 'is down'}
            {state.conn.last_error && <span className="grow"> {state.conn.last_error}</span>}
          </div>
        )}
        {ws && state && state.conn.controller === 'up' && !state.conn.hardware && !state.conn.simulator && (
          <div className="banner">No robot on {state.conn.serial ?? 'USB'}. Check the cable and power, or pick the port in Settings.</div>
        )}
        {state && !lease?.you && (
          <div className="banner">
            <span className="grow">{lease?.holder_id ? 'Another screen has control.' : 'Take control to move the robot.'}</span>
            <button className="btn small primary" onClick={() => void takeControl(!!lease?.holder_id)}>
              {lease?.holder_id ? 'Take over' : 'Take control'}
            </button>
          </div>
        )}
        {state?.error && (
          <div className="banner danger">
            <div className="grow">
              <b>{state.error.title}</b>
              {state.error.remedy && <div style={{ fontSize: '0.85rem', color: 'var(--fg-2)' }}>{state.error.remedy}</div>}
            </div>
          </div>
        )}
        <CommandBar />
        <div className="seg">
          <button className={mode === 'joint' ? 'active' : ''} onClick={() => setMode('joint')}>
            Joint jog
          </button>
          <button className={mode === 'cart' ? 'active' : ''} onClick={() => setMode('cart')}>
            Cartesian jog
          </button>
        </div>
        {mode === 'joint' ? <JogPadJoint /> : <JogPadCart />}
        <SpeedSlider />
        <PoseReadout />
        <PoseActions />
      </aside>
    </div>
  )
}
