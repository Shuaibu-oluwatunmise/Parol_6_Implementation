import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { useRobot } from '../store/robot'
import { useUi } from '../store/ui'
import { jog } from '../jog/jogSingleton'
import { AXES, JOINT_NAMES, type Pair } from '../ws/protocol'

interface JogButtonProps {
  axis: number
  sign: 1 | -1
  label: string
  disabled?: boolean
  className?: string
}

/** Press-and-hold jog button. Pointer capture keeps the release even if the finger slides off. */
function JogButton({ axis, sign, label, disabled, className }: JogButtonProps) {
  const [pressed, setPressed] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const down = useCallback(
    (e: RPointerEvent<HTMLButtonElement>) => {
      if (disabled) return
      e.preventDefault()
      ref.current?.setPointerCapture(e.pointerId)
      setPressed(true)
      jog.press(axis, sign)
    },
    [axis, sign, disabled],
  )
  const up = useCallback(() => {
    if (!pressed) return
    setPressed(false)
    jog.release(axis)
  }, [axis, pressed])
  useEffect(() => {
    if (disabled && pressed) up()
  }, [disabled, pressed, up])
  return (
    <button
      ref={ref}
      className={'jog-btn' + (pressed ? ' pressed' : '') + (className ? ' ' + className : '')}
      disabled={disabled}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={label}
    >
      {label}
    </button>
  )
}

function useJogGate() {
  const state = useRobot((s) => s.state)
  const live = !!state && !state.conn.stale && state.angles != null
  const ok = live && !!state?.lease.you && !!state?.enabled && !state?.io?.estop_pressed && !state?.homing?.active
  return { state, ok }
}

export function JogPadJoint() {
  const { state, ok } = useJogGate()
  const limits = useRobot((s) => s.hello?.config.limits_deg)
  const masks: Pair[] | undefined = state?.enable?.joint
  return (
    <div className="jog-joint">
      {JOINT_NAMES.map((name, i) => {
        const a = state?.angles?.[i]
        const lim = limits?.[i]
        const frac = a != null && lim ? (a - lim[0]) / (lim[1] - lim[0]) : null
        const nearLimit = frac != null && (frac < 0.03 || frac > 0.97)
        return (
          <div className="jog-row" key={name}>
            <JogButton axis={i} sign={-1} label="−" disabled={!ok || masks?.[i]?.[1] === false} />
            <div className="jog-mid">
              <div className="name">
                <span>{name}</span>
                <b>{a != null ? a.toFixed(1) + '°' : '–'}</b>
              </div>
              <div className={'bar' + (nearLimit ? ' limit' : '')}>
                {frac != null && <div className="fill" style={{ left: `calc(${Math.max(0, Math.min(1, frac)) * 100}% - 1px)` }} />}
              </div>
            </div>
            <JogButton axis={i} sign={1} label="+" disabled={!ok || masks?.[i]?.[0] === false} />
          </div>
        )
      })}
    </div>
  )
}

export function JogPadCart() {
  const { state, ok } = useJogGate()
  const frame = useUi((s) => s.frame)
  const setFrame = useUi((s) => s.setFrame)
  const masks: Pair[] | undefined = frame === 'WRF' ? state?.enable?.wrf : state?.enable?.trf
  const homed = !!state?.homed
  const gate = ok && homed
  const col = (idx: number[], title: string) => (
    <div className="col">
      <h4>{title}</h4>
      {idx.map((i) => (
        <div className="jog-axis" key={i}>
          <JogButton axis={i} sign={-1} label={`${AXES[i]}−`} disabled={!gate || masks?.[i]?.[1] === false} />
          <div className="lbl">{AXES[i]}</div>
          <JogButton axis={i} sign={1} label={`${AXES[i]}+`} disabled={!gate || masks?.[i]?.[0] === false} />
        </div>
      ))}
    </div>
  )
  return (
    <>
      <div className="seg small">
        <button className={frame === 'WRF' ? 'active' : ''} onClick={() => setFrame('WRF')}>
          World frame
        </button>
        <button className={frame === 'TRF' ? 'active' : ''} onClick={() => setFrame('TRF')}>
          Tool frame
        </button>
      </div>
      {!homed && state && <div className="banner info">Home the robot before Cartesian jogging.</div>}
      <div className="jog-cart">
        {col([0, 1, 2], 'Move')}
        {col([3, 4, 5], 'Rotate')}
      </div>
    </>
  )
}
