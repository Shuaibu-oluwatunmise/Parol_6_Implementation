import { useCallback, useEffect, useRef, useState } from 'react'
import { ArmViewer } from '../three/ArmViewer'
import type { Appearance } from '../three/materials'
import type { PaintSeed } from '../three/paint'
import type { HandleTarget, TcpMode, TcpSpace } from '../three/handles'
import { toControllerDeg, toViewerDeg } from '../three/jointMap'
import { useRobot } from '../store/robot'
import { useUi } from '../store/ui'
import { bridge } from '../ws/client'
import { jog } from '../jog/jogSingleton'
import { JOINT_NAMES } from '../ws/protocol'
import colors from '../config/colors.json'

// Cover panels painted on the real robot's model (see colors.json "paint").
const BAKED_PAINT: PaintSeed[] = (colors as unknown as { paint?: PaintSeed[] }).paint ?? []
const SERVO_PERIOD_MS = 40 // 25 Hz to the bridge

interface ArmViewProps {
  /** controller joint angles of a pose to preview as a translucent ghost */
  ghost?: number[] | null
  /** show the drag-handle button (Operate) */
  showHandles?: boolean
}

export function ArmView({ ghost = null, showHandles = true }: ArmViewProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewerRef = useRef<ArmViewer | null>(null)
  const downRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const lastServoRef = useRef(0)
  const pendingRef = useRef<{ mode: 'joint' | 'cart'; target: number[] } | null>(null)
  const timerRef = useRef<number | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [showTcp, setShowTcp] = useState(false)
  const [dragMode, setDragMode] = useState(false)
  const [handle, setHandle] = useState<HandleTarget | null>(null)
  const [tcpMode, setTcpMode] = useState<TcpMode>('translate')
  const [tcpSpace, setTcpSpace] = useState<TcpSpace>('world')
  const modelsBase = useRobot((s) => s.hello?.models_base ?? '/models/')
  const toast = useRobot((s) => s.toast)

  // send the newest target at most every SERVO_PERIOD_MS
  const flush = useCallback(() => {
    timerRef.current = null
    const p = pendingRef.current
    if (!p) return
    pendingRef.current = null
    lastServoRef.current = performance.now()
    const speed = useUi.getState().speedPct / 100
    bridge.sendServo(p.mode, p.target, speed)
  }, [])
  const queueServo = useCallback(
    (mode: 'joint' | 'cart', target: number[]) => {
      pendingRef.current = { mode, target }
      const wait = SERVO_PERIOD_MS - (performance.now() - lastServoRef.current)
      if (wait <= 0) flush()
      else if (timerRef.current == null) timerRef.current = window.setTimeout(flush, wait)
    },
    [flush],
  )

  useEffect(() => {
    if (!boxRef.current || !canvasRef.current) return
    const v = new ArmViewer(boxRef.current, canvasRef.current, {
      modelsBase,
      handles: {
        onJointTarget: (index, viewerDeg) => {
          const st = useRobot.getState().state
          if (!st?.angles) return
          const viewer = toViewerDeg(st.angles)
          viewer[index] = viewerDeg
          queueServo('joint', toControllerDeg(viewer))
        },
        onCartTarget: (pose) => queueServo('cart', pose),
        onDragging: (d) => {
          if (d && jog.isJogging) jog.stopAll('drag')
          if (!d) {
            // final target already queued; nothing else to do, the controller brakes to rest
          }
        },
        onSelect: (t) => setHandle(t),
      },
    })
    viewerRef.current = v
    v.ready
      .then(() => {
        v.applySeeds(BAKED_PAINT)
        setReady(true)
      })
      .catch((e) => setFailed(String(e)))
    return () => {
      v.dispose()
      viewerRef.current = null
    }
  }, [modelsBase, queueServo])

  // feed state into the viewer without re-rendering React for every frame
  useEffect(
    () =>
      useRobot.subscribe((s) => {
        const v = viewerRef.current
        if (!v) return
        const st = s.state
        const live = !!st && !st.conn.stale && st.angles != null
        let mode: Appearance = 'stale'
        if (live) {
          if (st!.io?.estop_pressed) mode = 'estop'
          else if (st!.error) mode = 'fault'
          else if (!st!.enabled) mode = 'disabled'
          else mode = 'live'
        }
        v.setAppearance(mode)
        if (live) {
          v.setAngles(st!.angles)
          v.setTcpMatrix(st!.pose?.m16)
          v.setTool(st!.tool?.key, st!.tool?.variant)
        }
      }),
    [],
  )

  useEffect(() => {
    viewerRef.current?.setTcpTriadVisible(showTcp)
    viewerRef.current?.setWorldTriadVisible(showTcp)
  }, [showTcp, ready])

  useEffect(() => {
    if (!ready) return
    viewerRef.current?.setGhostTarget(ghost)
  }, [ghost, ready])

  useEffect(() => {
    viewerRef.current?.setTcpMode(tcpMode)
  }, [tcpMode])
  useEffect(() => {
    viewerRef.current?.setTcpSpace(tcpSpace)
  }, [tcpSpace])
  useEffect(() => {
    if (!dragMode) viewerRef.current?.selectHandle(null)
  }, [dragMode])

  const state = useRobot((s) => s.state)
  const live = !!state && !state.conn.stale && state.angles != null
  const canDrag = live && !!state?.lease.you && !!state?.enabled && !!state?.homed && !state?.io?.estop_pressed

  // a clean tap (no drag) in drag mode selects a handle
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    downRef.current = { x: e.clientX, y: e.clientY, t: performance.now() }
  }, [])
  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const d = downRef.current
      downRef.current = null
      if (!dragMode || !d) return
      if (viewerRef.current?.isDragging) return
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 600) return
      if (!canDrag) {
        toast('warning', 'Take control, enable and home the robot before dragging')
        return
      }
      viewerRef.current?.selectAt(e.clientX, e.clientY)
    },
    [dragMode, canDrag, toast],
  )

  const badge = !live
    ? { cls: 'bad', text: 'NO DATA' }
    : state!.io?.estop_pressed
      ? { cls: 'bad', text: 'E-STOP' }
      : state!.error
        ? { cls: 'warn', text: 'FAULT' }
        : state!.enabled
          ? { cls: 'live', text: 'LIVE' }
          : { cls: 'warn', text: 'DISABLED' }

  const handleLabel = handle ? (handle.kind === 'tcp' ? 'Tool' : JOINT_NAMES[handle.index]) : null

  return (
    <div className="viewer" ref={boxRef} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
      <canvas ref={canvasRef} />
      {!ready && !failed && <div className="loading">Loading robot model…</div>}
      {failed && <div className="loading">3D model failed to load: {failed}</div>}
      <div className="overlay">
        <span className={'badge ' + badge.cls}>{badge.text}</span>
        {state?.tool?.key && state.tool.key !== 'NONE' && (
          <span className="badge">
            {state.tool.key} {state.tool.variant}
          </span>
        )}
        {state?.collision?.active && <span className="badge warn">collision stop</span>}
      </div>
      {dragMode && (
        <div className="handlebar">
          {!handle && <span className="hint">{canDrag ? 'Tap a joint or the tool' : 'Take control, enable and home first'}</span>}
          {handle && <span className="hint">Dragging <b>{handleLabel}</b></span>}
          {handle?.kind === 'tcp' && (
            <>
              <div className="seg small" style={{ width: 170 }}>
                <button className={tcpMode === 'translate' ? 'active' : ''} onClick={() => setTcpMode('translate')}>Move</button>
                <button className={tcpMode === 'rotate' ? 'active' : ''} onClick={() => setTcpMode('rotate')}>Rotate</button>
              </div>
              <div className="seg small" style={{ width: 170 }}>
                <button className={tcpSpace === 'world' ? 'active' : ''} onClick={() => setTcpSpace('world')}>World</button>
                <button className={tcpSpace === 'local' ? 'active' : ''} onClick={() => setTcpSpace('local')}>Tool</button>
              </div>
            </>
          )}
          <button className="btn small" disabled={!canDrag} onClick={() => viewerRef.current?.selectHandle({ kind: 'tcp' })}>
            Tool handle
          </button>
          {handle && (
            <button className="btn small" onClick={() => viewerRef.current?.selectHandle(null)}>
              Done
            </button>
          )}
        </div>
      )}
      <div className="overlay-br">
        {showHandles && (
          <button className={'icon-btn' + (dragMode ? ' on' : '')} title="Drag handles" onClick={() => setDragMode((v) => !v)}>
            ✥
          </button>
        )}
        <button className={'icon-btn' + (showTcp ? ' on' : '')} title="Show frames" onClick={() => setShowTcp((v) => !v)}>
          ⌖
        </button>
        <button className="icon-btn" title="Reset view" onClick={() => viewerRef.current?.resetCamera()}>
          ⟲
        </button>
      </div>
      {live && state!.io?.estop_pressed && (
        <div className="estop-overlay">
          <span>E-STOP PRESSED</span>
        </div>
      )}
    </div>
  )
}
