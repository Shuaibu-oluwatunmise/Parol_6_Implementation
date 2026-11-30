import { create } from 'zustand'
import type { HelloMsg, LogItem, Pose, ServerMsg, StateMsg } from '../ws/protocol'
import { bridge } from '../ws/client'

const MAX_LOG = 400

export interface Toast {
  id: number
  level: 'info' | 'warning' | 'error'
  text: string
}

interface RobotStore {
  wsConnected: boolean
  hello: HelloMsg | null
  state: StateMsg | null
  poses: Pose[]
  log: LogItem[]
  toasts: Toast[]
  lastStateAt: number
  setWsConnected: (v: boolean) => void
  handle: (msg: ServerMsg) => void
  toast: (level: Toast['level'], text: string) => void
  dismissToast: (id: number) => void
  clearLog: () => void
}

let toastId = 1

export const useRobot = create<RobotStore>((set, get) => ({
  wsConnected: false,
  hello: null,
  state: null,
  poses: [],
  log: [],
  toasts: [],
  lastStateAt: 0,
  setWsConnected: (v) => set({ wsConnected: v, ...(v ? {} : { state: null }) }),
  handle: (msg) => {
    switch (msg.type) {
      case 'hello':
        set({ hello: msg, poses: msg.poses ?? get().poses })
        break
      case 'poses':
        set({ poses: msg.items })
        break
      case 'state': {
        const prev = get().state?.move
        const cur = msg.move
        set({ state: msg, lastStateAt: performance.now() })
        // announce the end of a pose move once (same seq, phase changed to terminal)
        if (cur && (!prev || prev.seq !== cur.seq || prev.phase !== cur.phase)) {
          if (cur.phase === 'done') get().toast('info', `Reached "${cur.name}"`)
          else if (cur.phase === 'failed') get().toast('error', `Move to "${cur.name}" failed${cur.detail ? ': ' + cur.detail : ''}`)
          else if (cur.phase === 'cancelled') get().toast('warning', `Move to "${cur.name}" stopped`)
        }
        break
      }
      case 'log': {
        const { type: _t, ...item } = msg
        const log = [...get().log, item as LogItem]
        if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG)
        set({ log })
        if (item.level === 'error') get().toast('error', item.text)
        break
      }
      case 'log_replay':
        set({ log: msg.items.slice(-MAX_LOG) })
        break
      case 'error':
        if (msg.id == null) get().toast('warning', msg.message)
        break
      case 'lease':
        if (msg.reason === 'taken' && !msg.you) get().toast('warning', 'Another screen took control')
        break
      default:
        break
    }
  },
  toast: (level, text) => {
    const id = toastId++
    set({ toasts: [...get().toasts.slice(-3), { id, level, text }] })
    window.setTimeout(() => get().dismissToast(id), level === 'error' ? 6000 : 3500)
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  clearLog: () => set({ log: [] }),
}))

/** Wire the singleton bridge into the store once. */
let wired = false
export function connectStore(): void {
  if (wired) return
  wired = true
  bridge.onStatus((c) => useRobot.getState().setWsConnected(c))
  bridge.onMessage((m) => useRobot.getState().handle(m))
  bridge.connect()
}

// --- selectors -----------------------------------------------------------

export const selectHaveControl = (s: RobotStore) => !!s.state?.lease.you
export const selectRobotReady = (s: RobotStore) =>
  !!s.state && !s.state.conn.stale && s.state.angles != null
