import { create } from 'zustand'
import type { Frame, JogMode } from '../ws/protocol'

export type Tab = 'operate' | 'poses' | 'log' | 'settings'

interface UiStore {
  tab: Tab
  jogMode: JogMode
  frame: Frame
  speedPct: number
  poseSpeedPct: number
  uiScale: number
  setTab: (t: Tab) => void
  setJogMode: (m: JogMode) => void
  setFrame: (f: Frame) => void
  setSpeedPct: (v: number) => void
  setPoseSpeedPct: (v: number) => void
  setUiScale: (v: number) => void
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function save(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* private mode */
  }
}

export const useUi = create<UiStore>((set) => ({
  tab: 'operate',
  jogMode: 'joint',
  frame: load<Frame>('hmi.frame', 'TRF'),
  speedPct: load<number>('hmi.speed', 25),
  poseSpeedPct: load<number>('hmi.poseSpeed', 25),
  uiScale: load<number>('hmi.scale', 1),
  setTab: (tab) => set({ tab }),
  setJogMode: (jogMode) => set({ jogMode }),
  setFrame: (frame) => {
    save('hmi.frame', frame)
    set({ frame })
  },
  setSpeedPct: (v) => {
    const speedPct = Math.max(5, Math.min(100, Math.round(v)))
    save('hmi.speed', speedPct)
    set({ speedPct })
  },
  setPoseSpeedPct: (v) => {
    const poseSpeedPct = Math.max(5, Math.min(100, Math.round(v)))
    save('hmi.poseSpeed', poseSpeedPct)
    set({ poseSpeedPct })
  },
  setUiScale: (v) => {
    save('hmi.scale', v)
    set({ uiScale: v })
  },
}))
