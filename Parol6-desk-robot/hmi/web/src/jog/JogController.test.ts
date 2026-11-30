import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JogController, type JogSink } from './JogController'

class FakeSink implements JogSink {
  frames: { mode: string; frame: string; vec: number[] }[] = []
  stops = 0
  sendJog(mode: 'joint' | 'cart', frame: 'WRF' | 'TRF', vec: number[]): boolean {
    this.frames.push({ mode, frame, vec: [...vec] })
    return true
  }
  command(): Promise<unknown> {
    this.stops++
    return Promise.resolve(1)
  }
}

describe('JogController', () => {
  let sink: FakeSink
  let jog: JogController
  beforeEach(() => {
    vi.useFakeTimers()
    sink = new FakeSink()
    jog = new JogController(sink, {
      hz: 20,
      setInterval: setInterval as unknown as typeof window.setInterval,
      clearInterval: clearInterval as unknown as typeof window.clearInterval,
    })
    jog.speed = 0.5
  })
  afterEach(() => vi.useRealTimers())

  it('streams at the configured rate while pressed and zeroes on release', () => {
    jog.press(0, 1)
    expect(sink.frames.length).toBe(1) // immediate first frame
    vi.advanceTimersByTime(1000)
    expect(sink.frames.length).toBeGreaterThanOrEqual(20)
    expect(sink.frames.at(-1)!.vec).toEqual([0.5, 0, 0, 0, 0, 0])
    jog.release(0)
    const last = sink.frames.at(-1)!
    expect(last.vec).toEqual([0, 0, 0, 0, 0, 0])
    expect(sink.stops).toBe(1)
    const n = sink.frames.length
    vi.advanceTimersByTime(500)
    expect(sink.frames.length).toBe(n) // ticker stopped
  })

  it('combines several held axes into one vector', () => {
    jog.setMode('cart')
    jog.setFrame('WRF')
    jog.press(0, 1)
    jog.press(2, -1)
    const f = sink.frames.at(-1)!
    expect(f.mode).toBe('cart')
    expect(f.frame).toBe('WRF')
    expect(f.vec).toEqual([0.5, 0, -0.5, 0, 0, 0])
    jog.release(0)
    expect(sink.frames.at(-1)!.vec).toEqual([0, 0, -0.5, 0, 0, 0])
    expect(sink.stops).toBe(0)
    jog.release(2)
    expect(sink.stops).toBe(1)
  })

  it('stops everything on a mode change while jogging', () => {
    jog.press(1, 1)
    jog.setMode('cart')
    expect(jog.isJogging).toBe(false)
    expect(sink.stops).toBe(1)
    expect(sink.frames.at(-1)!.vec).toEqual([0, 0, 0, 0, 0, 0])
  })
})
