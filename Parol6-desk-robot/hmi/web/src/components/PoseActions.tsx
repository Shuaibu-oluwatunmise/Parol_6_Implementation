import { useEffect, useRef, useState } from 'react'
import { useRobot } from '../store/robot'
import { useUi } from '../store/ui'
import { useCommand } from '../hooks/useCommand'
import { PromptModal, ConfirmModal } from './Modal'
import { bridge, BridgeError } from '../ws/client'

/** Home / Save pose / Rest / Pose dropdown, shown under the tool pose card. */
export function PoseActions() {
  const state = useRobot((s) => s.state)
  const poses = useRobot((s) => s.poses)
  const toast = useRobot((s) => s.toast)
  const poseSpeed = useUi((s) => s.poseSpeedPct)
  const { run, busy } = useCommand()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [overwrite, setOverwrite] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const live = !!state && !state.conn.stale && state.angles != null
  const control = !!state?.lease.you
  const enabled = !!state?.enabled
  const estop = !!state?.io?.estop_pressed
  const homing = !!state?.homing?.active
  const homed = !!state?.homed
  const canMove = live && control && enabled && !estop && !homing && busy == null

  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu])

  const doSave = async (name: string, force = false) => {
    setSaveError(null)
    try {
      await bridge.command('pose.save', { name, overwrite: force })
      toast('info', `Saved pose "${name}"`)
      setSaving(false)
      setOverwrite(null)
    } catch (e) {
      const err = e as BridgeError
      if (err.code === 'exists' && !force) setOverwrite(name)
      else setSaveError(err.message)
    }
  }

  const goTo = (id: string, name: string) => {
    setMenu(false)
    void run('pose.go', { pose_id: id, speed: poseSpeed / 100 }).then((r) => {
      if (r !== undefined) toast('info', `Moving to "${name}"`)
    })
  }

  const library = poses.filter((p) => !p.builtin)

  return (
    <>
      <div className="pose-actions">
        <button className="btn primary" disabled={!canMove} onClick={() => void run('home')} title="Reference all joints. Keep the workspace clear.">
          {homing ? 'Homing…' : 'Home'}
        </button>
        <button className="btn" disabled={!live || !control || !homed || busy != null} onClick={() => { setSaveError(null); setSaving(true) }}>
          Save pose
        </button>
        <button className="btn" disabled={!canMove || !homed} onClick={() => goTo('rest', 'Rest')} title="Move to the rest pose">
          Rest
        </button>
        <div className="dropdown" ref={menuRef}>
          <button className="btn" disabled={!canMove || !homed} onClick={() => setMenu((v) => !v)}>
            Pose ▾
          </button>
          {menu && (
            <div className="menu">
              {library.length === 0 && <div className="empty">No saved poses yet. Use Save pose.</div>}
              {library.map((p) => (
                <button key={p.id} onClick={() => goTo(p.id, p.name)}>
                  <span>{p.name}</span>
                  <span style={{ color: 'var(--fg-3)', fontSize: '0.75rem' }}>{poseSpeed}%</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {state?.move && (
        <div className={'move-status ' + state.move.phase}>
          {state.move.phase === 'planning' && `Planning move to "${state.move.name}"…`}
          {state.move.phase === 'executing' && `Moving to "${state.move.name}"…`}
          {state.move.phase === 'done' && `Reached "${state.move.name}"`}
          {state.move.phase === 'failed' && `Move to "${state.move.name}" failed${state.move.detail ? ': ' + state.move.detail : ''}`}
          {state.move.phase === 'cancelled' && `Move to "${state.move.name}" stopped`}
        </div>
      )}
      {saving && !overwrite && (
        <PromptModal
          title="Save current pose"
          label="Give this position a name."
          confirmLabel="Save"
          error={saveError}
          onCancel={() => setSaving(false)}
          onConfirm={(name) => void doSave(name)}
        />
      )}
      {overwrite && (
        <ConfirmModal
          title={`Replace "${overwrite}"?`}
          body="A pose with this name exists. Replace it with the current position?"
          confirmLabel="Replace"
          danger
          onCancel={() => setOverwrite(null)}
          onConfirm={() => void doSave(overwrite, true)}
        />
      )}
    </>
  )
}
