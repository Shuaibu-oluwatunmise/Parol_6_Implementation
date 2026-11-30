import { useRobot } from '../store/robot'

const LBL = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz']

export function PoseReadout() {
  const pose = useRobot((s) => s.state?.pose)
  const vals = pose ? [...pose.xyz, ...pose.rpy] : null
  return (
    <div className="card">
      <h3>Tool pose (world)</h3>
      <div className="readout">
        {LBL.map((l, i) => (
          <div className="cell" key={l}>
            <small>
              {l} {i < 3 ? 'mm' : '°'}
            </small>
            <b>{vals ? vals[i].toFixed(1) : '–'}</b>
          </div>
        ))}
      </div>
    </div>
  )
}
