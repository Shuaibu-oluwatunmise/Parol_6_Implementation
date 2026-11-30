import { useCallback, useState } from 'react'
import { bridge, BridgeError } from '../ws/client'
import type { CommandType } from '../ws/protocol'
import { useRobot } from '../store/robot'

/** Sends a command, shows errors as toasts, tracks a busy flag for the button. */
export function useCommand() {
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useRobot((s) => s.toast)
  const run = useCallback(
    async <T = unknown,>(type: CommandType, payload: Record<string, unknown> = {}): Promise<T | undefined> => {
      setBusy(type)
      try {
        return await bridge.command<T>(type, payload)
      } catch (e) {
        const err = e as BridgeError
        toast(err.code === 'not_lease_holder' ? 'warning' : 'error', err.message || String(e))
        return undefined
      } finally {
        setBusy(null)
      }
    },
    [toast],
  )
  return { run, busy }
}

export async function takeControl(force = false): Promise<boolean> {
  try {
    const r = await bridge.command<{ granted: boolean }>('lease.acquire', { force })
    return !!r?.granted
  } catch {
    return false
  }
}
