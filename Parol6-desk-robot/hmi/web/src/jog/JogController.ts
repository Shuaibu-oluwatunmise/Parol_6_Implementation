import type { Frame, JogMode } from '../ws/protocol'

export interface JogSink {
  sendJog(mode: JogMode, frame: Frame, vec: number[]): boolean
  command(type: 'jog.stop'): Promise<unknown>
}

export interface JogControllerOptions {
  hz?: number
  now?: () => number
  setInterval?: typeof window.setInterval
  clearInterval?: typeof window.clearInterval
}

/**
 * Holds the set of pressed jog directions and streams one combined vector to
 * the bridge at a fixed rate while anything is pressed. Zeroes and stops on
 * release and on every "lost focus" path.
 */
export class JogController {
  private active = new Map<number, number>() // axis index -> sign
  private timer: number | null = null
  private period: number
  private seqSent = 0
  mode: JogMode = 'joint'
  frame: Frame = 'TRF'
  speed = 0.25 // 0..1
  private setI: typeof window.setInterval
  private clearI: typeof window.clearInterval
  private sink: JogSink

  constructor(sink: JogSink, opts: JogControllerOptions = {}) {
    this.sink = sink
    this.period = 1000 / (opts.hz ?? 20)
    this.setI = opts.setInterval ?? window.setInterval.bind(window)
    this.clearI = opts.clearInterval ?? window.clearInterval.bind(window)
  }

  get isJogging(): boolean {
    return this.active.size > 0
  }

  get sentCount(): number {
    return this.seqSent
  }

  press(axis: number, sign: 1 | -1): void {
    this.active.set(axis, sign)
    this.tick()
    if (this.timer == null) this.timer = this.setI(() => this.tick(), this.period)
  }

  release(axis: number): void {
    if (!this.active.has(axis)) return
    this.active.delete(axis)
    if (this.active.size === 0) this.stopAll('release')
    else this.tick()
  }

  /** Release everything (blur, visibility change, disconnect, mode switch). */
  stopAll(_reason = 'stopAll'): void {
    this.active.clear()
    if (this.timer != null) {
      this.clearI(this.timer)
      this.timer = null
    }
    this.sink.sendJog(this.mode, this.frame, [0, 0, 0, 0, 0, 0])
    void this.sink.command('jog.stop').catch(() => undefined)
  }

  setMode(mode: JogMode): void {
    if (mode !== this.mode) {
      if (this.isJogging) this.stopAll('mode change')
      this.mode = mode
    }
  }

  setFrame(frame: Frame): void {
    if (frame !== this.frame) {
      if (this.isJogging) this.stopAll('frame change')
      this.frame = frame
    }
  }

  vector(): number[] {
    const v = [0, 0, 0, 0, 0, 0]
    for (const [axis, sign] of this.active) v[axis] = sign * this.speed
    return v
  }

  private tick(): void {
    if (this.active.size === 0) return
    if (this.sink.sendJog(this.mode, this.frame, this.vector())) this.seqSent++
  }

  /** Attach global safety handlers. Returns a disposer. */
  attachSafety(target: Window = window): () => void {
    const stop = () => this.isJogging && this.stopAll('safety')
    const onVis = () => document.visibilityState !== 'visible' && stop()
    target.addEventListener('blur', stop)
    target.addEventListener('pointerup', stop)
    target.addEventListener('pointercancel', stop)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      target.removeEventListener('blur', stop)
      target.removeEventListener('pointerup', stop)
      target.removeEventListener('pointercancel', stop)
      document.removeEventListener('visibilitychange', onVis)
    }
  }
}
