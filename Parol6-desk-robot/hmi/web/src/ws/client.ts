import type { CommandType, JogCmd, ServerMsg, ServoCmd } from './protocol'

type Listener = (msg: ServerMsg) => void
type StatusListener = (connected: boolean) => void

interface Pending {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  timer: number
}

export class BridgeError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** Reconnecting WebSocket client with request/ack correlation. */
export class BridgeClient {
  private ws: WebSocket | null = null
  private url: string
  private listeners = new Set<Listener>()
  private statusListeners = new Set<StatusListener>()
  private pending = new Map<number, Pending>()
  private nextId = 1
  private jogSeq = 0
  private closed = false
  private retryMs = 500
  connected = false

  constructor(url?: string) {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    this.url = url ?? `${proto}://${location.host}/ws`
  }

  connect(): void {
    this.closed = false
    this.open()
  }

  close(): void {
    this.closed = true
    this.ws?.close()
  }

  onMessage(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  onStatus(fn: StatusListener): () => void {
    this.statusListeners.add(fn)
    return () => this.statusListeners.delete(fn)
  }

  private open(): void {
    const ws = new WebSocket(this.url)
    this.ws = ws
    ws.onopen = () => {
      this.connected = true
      this.retryMs = 500
      this.statusListeners.forEach((f) => f(true))
    }
    ws.onmessage = (ev) => {
      let msg: ServerMsg
      try {
        msg = JSON.parse(ev.data)
      } catch {
        return
      }
      if (msg.type === 'ack' || msg.type === 'error') {
        const id = msg.id
        if (id != null && this.pending.has(id)) {
          const p = this.pending.get(id)!
          this.pending.delete(id)
          clearTimeout(p.timer)
          if (msg.type === 'ack') p.resolve(msg.result)
          else p.reject(new BridgeError(msg.code, msg.message))
          if (msg.type === 'ack') return
        }
      }
      this.listeners.forEach((f) => f(msg))
    }
    ws.onclose = () => {
      this.connected = false
      this.statusListeners.forEach((f) => f(false))
      for (const p of this.pending.values()) {
        clearTimeout(p.timer)
        p.reject(new BridgeError('disconnected', 'bridge connection lost'))
      }
      this.pending.clear()
      if (!this.closed) {
        setTimeout(() => this.open(), this.retryMs)
        this.retryMs = Math.min(this.retryMs * 2, 5000)
      }
    }
    ws.onerror = () => {
      /* onclose follows */
    }
  }

  /** Fire-and-forget (jog frames). Returns false when not connected. */
  sendRaw(msg: object): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(msg))
    return true
  }

  sendJog(mode: JogCmd['mode'], frame: JogCmd['frame'], vec: number[]): boolean {
    return this.sendRaw({ type: 'jog', mode, frame, vec, seq: ++this.jogSeq } satisfies JogCmd)
  }

  sendServo(mode: ServoCmd['mode'], target: number[], speed: number): boolean {
    return this.sendRaw({ type: 'servo', mode, target, speed, seq: ++this.jogSeq } satisfies ServoCmd)
  }

  /** Command with ack. Rejects with BridgeError. */
  command<T = unknown>(type: CommandType, payload: Record<string, unknown> = {}, timeoutMs = 20000): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      // id last so no payload field can ever clobber the request id
      if (!this.sendRaw({ type, ...payload, id })) {
        reject(new BridgeError('disconnected', 'not connected to bridge'))
        return
      }
      const timer = window.setTimeout(() => {
        this.pending.delete(id)
        reject(new BridgeError('timeout', `${type} timed out`))
      }, timeoutMs)
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
    })
  }
}

export const bridge = new BridgeClient()
