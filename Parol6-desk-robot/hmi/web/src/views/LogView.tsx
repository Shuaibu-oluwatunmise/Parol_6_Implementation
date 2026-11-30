import { useMemo, useState } from 'react'
import { useRobot } from '../store/robot'

type Filter = 'all' | 'errors' | 'commands' | 'controller'

function fmt(ts: number): string {
  const d = new Date(ts * 1000)
  return d.toTimeString().slice(0, 8)
}

export function LogView() {
  const log = useRobot((s) => s.log)
  const clear = useRobot((s) => s.clearLog)
  const err = useRobot((s) => s.state?.error)
  const [filter, setFilter] = useState<Filter>('all')
  const items = useMemo(() => {
    const f = log.filter((i) => {
      if (filter === 'errors') return i.level === 'error' || i.level === 'warning'
      if (filter === 'commands') return i.source === 'robot' || i.source === 'io' || i.source === 'tool' || i.source === 'jog'
      if (filter === 'controller') return i.source === 'controller' || i.source === 'status'
      return true
    })
    return f.slice().reverse()
  }, [log, filter])
  return (
    <div className="page">
      {err && (
        <div className="banner danger">
          <div className="grow">
            <b>{err.title}</b> <span style={{ color: 'var(--fg-3)' }}>({err.code})</span>
            {err.cause && <div style={{ fontSize: '0.88rem' }}>Cause: {err.cause}</div>}
            {err.effect && <div style={{ fontSize: '0.88rem' }}>Effect: {err.effect}</div>}
            {err.remedy && <div style={{ fontSize: '0.88rem', color: 'var(--ok)' }}>Remedy: {err.remedy}</div>}
          </div>
        </div>
      )}
      <div className="row between">
        <div className="chips">
          {(['all', 'errors', 'commands', 'controller'] as Filter[]).map((f) => (
            <button key={f} className={'chip' + (filter === f ? ' active' : '')} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
        <button className="btn small" onClick={clear}>
          Clear
        </button>
      </div>
      <div className="log">
        {items.map((i) => (
          <div key={i.id} className={'item ' + i.level}>
            <span className="ts">{fmt(i.ts)}</span>
            <span className="src">{i.source}</span>
            <span>{i.text}</span>
          </div>
        ))}
        {!items.length && <div style={{ color: 'var(--fg-3)' }}>Nothing logged yet.</div>}
      </div>
    </div>
  )
}
