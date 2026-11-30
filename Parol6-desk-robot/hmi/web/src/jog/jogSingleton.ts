import { JogController } from './JogController'
import { bridge } from '../ws/client'
import { useUi } from '../store/ui'

export const jog = new JogController(bridge, { hz: 20 })

// keep the controller in sync with UI selections
function sync(): void {
  const s = useUi.getState()
  jog.setMode(s.jogMode)
  jog.setFrame(s.frame)
  jog.speed = s.speedPct / 100
}
sync()
useUi.subscribe(sync)

if (typeof window !== 'undefined') {
  jog.attachSafety(window)
  bridge.onStatus((connected) => {
    if (!connected && jog.isJogging) jog.stopAll('disconnected')
  })
}
