import { useEffect, useMemo, useState } from 'react'
import { ArmView } from '../components/ArmView'
import { ConfirmModal, PromptModal } from '../components/Modal'
import { useRobot } from '../store/robot'
import { useUi } from '../store/ui'
import { useCommand } from '../hooks/useCommand'
import { bridge, BridgeError } from '../ws/client'
import type { Pose } from '../ws/protocol'

const CHIPS = [10, 25, 50, 100]

function when(ts: number): string {
  if (!ts) return 'built in'
  const d = new Date(ts * 1000)
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' }) + ' ' + d.toTimeString().slice(0, 5)
}

export function PosesView() {
  const poses = useRobot((s) => s.poses)
  const state = useRobot((s) => s.state)
  const toast = useRobot((s) => s.toast)
  const speed = useUi((s) => s.poseSpeedPct)
  const setSpeed = useUi((s) => s.setPoseSpeedPct)
  const { run, busy } = useCommand()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [updating, setUpdating] = useState(false)

  const selected = useMemo(() => poses.find((p) => p.id === selectedId) ?? null, [poses, selectedId])
  useEffect(() => {
    if (!selected && poses.length) setSelectedId(poses[0].id)
  }, [poses, selected])

  const live = !!state && !state.conn.stale && state.angles != null
  const control = !!state?.lease.you
  const canMove = live && control && !!state?.enabled && !!state?.homed && !state?.io?.estop_pressed && !state?.homing?.active && busy == null

  const distance = (p: Pose) => {
    if (!state?.angles) return null
    return Math.max(...p.angles.map((a, i) => Math.abs(a - state.angles![i])))
  }

  const rename = async (name: string) => {
    if (!selected) return
    setRenameError(null)
    try {
      await bridge.command('pose.rename', { id: selected.id, name })
      setRenaming(false)
    } catch (e) {
      setRenameError((e as BridgeError).message)
    }
  }

  return (
    <div className="poselib">
      <div className="list">
        {poses.map((p) => {
          const d = distance(p)
          return (
            <button key={p.id} className={'item' + (p.id === selectedId ? ' active' : '')} onClick={() => setSelectedId(p.id)}>
              <span className="name">{p.name}</span>
              {p.builtin ? <span className="tag">built in</span> : d != null && d < 1 ? <span className="tag">here</span> : <span />}
              <span className="meta">
                {p.angles.map((a) => a.toFixed(0).padStart(4)).join(' ')}° · {when(p.updated)}
              </span>
            </button>
          )
        })}
        {poses.length === 0 && <div className="empty" style={{ padding: 20 }}>No poses yet.</div>}
      </div>

      <div className="preview">
        <ArmView ghost={selected?.angles ?? null} showHandles={false} />
        {selected ? (
          <div className="detail">
            <div className="row between">
              <div>
                <b style={{ fontSize: '1.05rem' }}>{selected.name}</b>
                <span className="legend" style={{ marginLeft: 14 }}>
                  <i style={{ background: '#3da5ff' }} /> target pose
                </span>
                <span className="legend" style={{ marginLeft: 10 }}>
                  <i style={{ background: '#19b3b0' }} /> live robot
                </span>
              </div>
              <div className="kv" style={{ fontSize: '0.8rem' }}>
                {selected.xyz && (
                  <>
                    <span>XYZ mm</span>
                    <b>{selected.xyz.map((v) => v.toFixed(0)).join(', ')}</b>
                  </>
                )}
              </div>
            </div>
            <div className="row between">
              <div className="row">
                <button className="btn primary" disabled={!canMove} onClick={() => void run('pose.go', { id: selected.id, speed: speed / 100 })}>
                  Go to pose
                </button>
                <div className="chips">
                  {CHIPS.map((c) => (
                    <button key={c} className={'chip' + (speed === c ? ' active' : '')} onClick={() => setSpeed(c)}>
                      {c}%
                    </button>
                  ))}
                </div>
              </div>
              <div className="row">
                <button className="btn small" disabled={!live || !control || !state?.homed || busy != null} onClick={() => setUpdating(true)}>
                  Update to current
                </button>
                <button className="btn small" disabled={selected.builtin || !control} onClick={() => { setRenameError(null); setRenaming(true) }}>
                  Rename
                </button>
                <button className="btn small danger" disabled={selected.builtin || !control} onClick={() => setDeleting(true)}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="detail empty">Select a pose</div>
        )}
      </div>

      {renaming && selected && (
        <PromptModal title="Rename pose" initial={selected.name} confirmLabel="Rename" error={renameError} onCancel={() => setRenaming(false)} onConfirm={(n) => void rename(n)} />
      )}
      {deleting && selected && (
        <ConfirmModal
          title={`Delete "${selected.name}"?`}
          body="This cannot be undone."
          confirmLabel="Delete"
          danger
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false)
            void run('pose.delete', { id: selected.id }).then((r) => r !== undefined && toast('info', `Deleted "${selected.name}"`))
          }}
        />
      )}
      {updating && selected && (
        <ConfirmModal
          title={`Update "${selected.name}"?`}
          body="Replace the saved angles with the robot's current position."
          confirmLabel="Update"
          onCancel={() => setUpdating(false)}
          onConfirm={() => {
            setUpdating(false)
            void run('pose.update', { id: selected.id }).then((r) => r !== undefined && toast('info', `Updated "${selected.name}"`))
          }}
        />
      )}
    </div>
  )
}
