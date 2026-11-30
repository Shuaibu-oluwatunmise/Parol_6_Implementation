import { useUi } from '../store/ui'

const CHIPS = [10, 25, 50, 100]

export function SpeedSlider() {
  const pct = useUi((s) => s.speedPct)
  const set = useUi((s) => s.setSpeedPct)
  return (
    <div className="card">
      <h3>Jog speed</h3>
      <div className="speed">
        <input className="slider" type="range" min={5} max={100} step={5} value={pct} onChange={(e) => set(Number(e.target.value))} />
        <span className="val">{pct}%</span>
      </div>
      <div className="chips" style={{ marginTop: 6 }}>
        {CHIPS.map((c) => (
          <button key={c} className={'chip' + (pct === c ? ' active' : '')} onClick={() => set(c)}>
            {c}%
          </button>
        ))}
      </div>
    </div>
  )
}
