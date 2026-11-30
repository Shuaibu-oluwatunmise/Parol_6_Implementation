import { useUi, type Tab } from '../store/ui'
import { useRobot } from '../store/robot'
import { useCommand, takeControl } from '../hooks/useCommand'

const TABS: { id: Tab; label: string }[] = [
  { id: 'operate', label: 'Operate' },
  { id: 'poses', label: 'Poses' },
  { id: 'log', label: 'Log' },
  { id: 'settings', label: 'Settings' },
]

export function TabBar() {
  const tab = useUi((s) => s.tab)
  const setTab = useUi((s) => s.setTab)
  const ws = useRobot((s) => s.wsConnected)
  const state = useRobot((s) => s.state)
  const { run } = useCommand()
  const conn = state?.conn
  const dotClass = !ws ? 'bad' : !conn?.alive ? 'warn' : conn.stale ? 'warn' : conn.hardware || conn.simulator ? 'ok' : 'warn'
  const dotTitle = !ws ? 'bridge offline' : !conn?.alive ? 'controller down' : conn.stale ? 'no status' : conn.hardware ? 'robot online' : conn.simulator ? 'simulator' : 'no robot'
  const lease = state?.lease
  return (
    <header className="tabbar">
      {TABS.map((t) => (
        <button key={t.id} className={'tab' + (tab === t.id ? ' active' : '')} onClick={() => setTab(t.id)}>
          {t.label}
        </button>
      ))}
      <div className="spacer" />
      <div className="right">
        <span className="pill" title={dotTitle}>
          <span className={'dot ' + dotClass} /> {dotTitle}
        </span>
        <span className={'pill' + (lease?.you ? ' you' : '')}>
          {lease?.you ? 'You have control' : lease?.holder_id ? 'Other screen has control' : 'No control'}
          {!lease?.you && <button onClick={() => void takeControl(!!lease?.holder_id)}>{lease?.holder_id ? 'Take' : 'Take control'}</button>}
        </span>
        <button className="btn-stop" onClick={() => void run('stop')} title="Stop all motion">
          STOP
        </button>
      </div>
    </header>
  )
}
