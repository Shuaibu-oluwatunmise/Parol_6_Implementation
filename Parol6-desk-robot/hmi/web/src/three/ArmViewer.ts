import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { loadArmModel, setJointDeg, type ArmModel, type LinkColors } from './loadModel'
import linkColors from '../config/colors.json'
import { toViewerDeg, type JointMap, DEFAULT_JOINT_MAP } from './jointMap'
import { viewerToolId } from './toolSwap'
import { applyAppearance, type Appearance } from './materials'
import {
  centroidInLink,
  nearestTriangleInfo,
  origTriangle,
  paintTriangles,
  regionFromTriangle,
  type PaintSeed,
} from './paint'
import { JogHandles, type HandleTarget, type HandlesCallbacks, type TcpMode, type TcpSpace } from './handles'

export interface ArmViewerOptions {
  modelsBase?: string
  jointMap?: JointMap
  showTcpTriad?: boolean
  handles?: Partial<HandlesCallbacks>
}

/**
 * Render-on-demand three.js view of the arm. The scene is Z-up with the model
 * root at identity, so three.js world == the robot's world frame (metres).
 * Call setAngles() from the state stream; the scene is redrawn only when
 * something changed or the camera moves.
 */
export class ArmViewer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(35, 1, 0.005, 20)
  private controls: OrbitControls
  private model: ArmModel | null = null
  private dirty = true
  private raf = 0
  private resizeObs: ResizeObserver
  private appearance: Appearance = 'stale'
  private currentToolId: string | null = null
  private wantedToolId: string | null = null
  private toolObj: THREE.Object3D | null = null
  private tcpTriad: THREE.AxesHelper | null = null
  private worldTriad: THREE.AxesHelper
  private jointMap: JointMap
  private modelsBase: string
  private disposed = false
  private container: HTMLElement
  private canvas: HTMLCanvasElement
  private handles: JogHandles | null = null
  private handleCbs: HandlesCallbacks
  private lastViewerDeg: number[] | null = null
  private lastM16: number[] | null = null
  private raycaster = new THREE.Raycaster()
  ready: Promise<void>

  constructor(container: HTMLElement, canvas: HTMLCanvasElement, opts: ArmViewerOptions = {}) {
    this.container = container
    this.canvas = canvas
    this.jointMap = opts.jointMap ?? DEFAULT_JOINT_MAP
    this.modelsBase = opts.modelsBase ?? '/models/'
    this.handleCbs = {
      onJointTarget: opts.handles?.onJointTarget ?? (() => undefined),
      onCartTarget: opts.handles?.onCartTarget ?? (() => undefined),
      onDragging: opts.handles?.onDragging ?? (() => undefined),
      onSelect: opts.handles?.onSelect ?? (() => undefined),
    }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture
    this.camera.up.set(0, 0, 1)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.rotateSpeed = 0.7
    this.controls.maxDistance = 3
    this.controls.minDistance = 0.15
    this.controls.addEventListener('change', () => this.requestRender())
    this.worldTriad = new THREE.AxesHelper(0.08)
    this.worldTriad.visible = false
    this.resizeObs = new ResizeObserver(() => this.resize())
    this.resizeObs.observe(container)
    this.ready = this.init(opts.showTcpTriad ?? true)
    // debugging hook (headless checks, devtools): window.__hmi.viewer
    ;(window as unknown as { __hmi?: Record<string, unknown> }).__hmi = { viewer: this, THREE }
  }

  get armModel(): ArmModel | null {
    return this.model
  }

  private async init(showTcp: boolean): Promise<void> {
    const model = await loadArmModel(this.modelsBase, fetch, linkColors as LinkColors)
    if (this.disposed) return
    this.model = model
    model.root.rotation.set(0, 0, 0) // Z-up scene: keep the URDF frame as-is
    this.scene.add(model.root)
    model.frames[model.cfg.root].add(this.worldTriad)
    if (showTcp) {
      this.tcpTriad = new THREE.AxesHelper(0.06)
      this.tcpTriad.visible = false
      model.root.add(this.tcpTriad)
    }
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 64),
      new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 1, metalness: 0, transparent: true, opacity: 0.55 }),
    )
    ground.position.z = -0.0015
    this.scene.add(ground)
    const grid = new THREE.GridHelper(1.0, 20, 0x2d3a4e, 0x222c3b)
    grid.rotation.x = Math.PI / 2
    grid.position.z = -0.001
    this.scene.add(grid)
    model.joints.forEach((_, i) => setJointDeg(model, i, model.cfg.default.q_deg[i] || 0))
    applyAppearance(model.root, this.appearance)
    this.handles = new JogHandles(this.camera, this.canvas, this.scene, model, this.controls, {
      onJointTarget: (i, deg) => this.handleCbs.onJointTarget(i, deg),
      onCartTarget: (pose) => this.handleCbs.onCartTarget(pose),
      onDragging: (d) => {
        this.handleCbs.onDragging(d)
        this.requestRender()
      },
      onSelect: (t) => this.handleCbs.onSelect(t),
    })
    this.handles.controls.addEventListener('change', () => this.requestRender())
    this.resize()
    this.frameCamera()
    const wanted = this.wantedToolId ?? model.cfg.default.tool
    await this.setToolId(wanted)
    this.requestRender()
  }

  // -- public API ----------------------------------------------------------

  /** Controller joint angles in degrees (parol6 convention). */
  setAngles(ctrlDeg: ArrayLike<number> | null | undefined): void {
    if (!this.model || !ctrlDeg) return
    const v = toViewerDeg(ctrlDeg, this.jointMap)
    this.lastViewerDeg = v
    this.ghostLastCtrl = Array.from(ctrlDeg as ArrayLike<number>)
    let changed = false
    v.forEach((deg, i) => {
      if (Math.abs(this.model!.joints[i].deg - deg) > 1e-4) {
        setJointDeg(this.model!, i, deg)
        changed = true
      }
    })
    this.handles?.syncJoint(v)
    if (changed) this.requestRender()
  }

  /** Flattened row-major 4x4 from the controller (translation in mm). */
  setTcpMatrix(m16: number[] | undefined | null): void {
    if (!m16 || m16.length !== 16) {
      if (this.tcpTriad) this.tcpTriad.visible = false
      this.lastM16 = null
      return
    }
    this.lastM16 = m16
    this.handles?.syncTcp(m16)
    if (!this.tcpTriad) return
    const m = new THREE.Matrix4().set(
      m16[0], m16[1], m16[2], m16[3] / 1000,
      m16[4], m16[5], m16[6], m16[7] / 1000,
      m16[8], m16[9], m16[10], m16[11] / 1000,
      0, 0, 0, 1,
    )
    this.tcpTriad.matrixAutoUpdate = false
    this.tcpTriad.matrix.copy(m)
    if (this.tcpTriad.visible) this.requestRender()
  }

  setTcpTriadVisible(v: boolean): void {
    if (this.tcpTriad) {
      this.tcpTriad.visible = v
      this.requestRender()
    }
  }

  setWorldTriadVisible(v: boolean): void {
    this.worldTriad.visible = v
    this.requestRender()
  }

  setAppearance(mode: Appearance): void {
    if (mode === this.appearance) return
    this.appearance = mode
    if (this.model) {
      applyAppearance(this.model.root, mode)
      this.requestRender()
    }
  }

  /** From the controller's tool status. */
  setTool(key: string | undefined, variant = ''): void {
    const id = viewerToolId(key, variant, this.model?.cfg.tools.map((t) => t.id) ?? [])
    void this.setToolId(id)
  }

  async setToolId(id: string): Promise<void> {
    this.wantedToolId = id
    if (!this.model || id === this.currentToolId) return
    let obj: THREE.Object3D | null = null
    try {
      obj = await this.model.loadTool(id)
    } catch (e) {
      console.warn('arm viewer: tool', id, e)
    }
    if (this.wantedToolId !== id || !obj) return
    if (this.toolObj) this.model.toolFrame.remove(this.toolObj)
    this.model.toolFrame.add(obj)
    applyAppearance(obj, this.appearance)
    this.toolObj = obj
    this.currentToolId = id
    this.requestRender()
  }

  resetCamera(): void {
    this.frameCamera()
    this.requestRender()
  }

  // -- ghost preview of a saved pose ----------------------------------------

  private ghost: ArmModel | null = null
  private ghostLoading: Promise<ArmModel> | null = null
  private ghostTarget: number[] | null = null
  private ghostAnimStart = 0
  private ghostAnimRaf = 0
  private ghostLastCtrl: number[] | null = null

  /**
   * Show a translucent copy of the arm at the given controller angles and
   * animate a sweep from the live pose to it (the joint-space path a Go would
   * take). null hides it.
   */
  setGhostTarget(ctrlDeg: number[] | null): void {
    this.ghostTarget = ctrlDeg ? [...ctrlDeg] : null
    if (!ctrlDeg) {
      if (this.ghost) this.ghost.root.visible = false
      if (this.ghostAnimRaf) cancelAnimationFrame(this.ghostAnimRaf)
      this.ghostAnimRaf = 0
      this.requestRender()
      return
    }
    void this.ensureGhost().then(() => {
      if (!this.ghost || !this.ghostTarget) return
      this.ghost.root.visible = true
      this.ghostAnimStart = performance.now()
      if (!this.ghostAnimRaf) this.ghostAnimRaf = requestAnimationFrame((t) => this.ghostStep(t))
    })
  }

  private async ensureGhost(): Promise<ArmModel> {
    if (this.ghost) return this.ghost
    if (!this.ghostLoading) {
      this.ghostLoading = loadArmModel(this.modelsBase, fetch, { default: '#3da5ff', links: {}, tool: '#3da5ff' }).then((m) => {
        m.root.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh) return
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const mat of mats) {
            const sm = mat as THREE.MeshStandardMaterial
            sm.transparent = true
            sm.opacity = 0.42
            sm.depthWrite = false
            sm.color.set('#3da5ff')
            if (sm.emissive) {
              sm.emissive.set('#1f6fb5')
              sm.emissiveIntensity = 0.35
            }
          }
          mesh.renderOrder = 2
        })
        m.root.rotation.set(0, 0, 0)
        m.root.visible = false
        this.scene.add(m.root)
        this.ghost = m
        return m
      })
    }
    return this.ghostLoading
  }

  /** Ping-pong sweep live -> target -> live, 2.4 s per leg, with a hold at each end. */
  private ghostStep(now: number): void {
    this.ghostAnimRaf = 0
    if (!this.ghost || !this.ghostTarget || !this.ghost.root.visible) return
    const live = this.ghostLastCtrl ?? this.ghostTarget
    const LEG = 2400, HOLD = 700
    const period = 2 * (LEG + HOLD)
    const t = (now - this.ghostAnimStart) % period
    let u: number
    if (t < LEG) u = t / LEG
    else if (t < LEG + HOLD) u = 1
    else if (t < 2 * LEG + HOLD) u = 1 - (t - LEG - HOLD) / LEG
    else u = 0
    const s = u * u * (3 - 2 * u) // smoothstep
    const ctrl = live.map((a, i) => a + (this.ghostTarget![i] - a) * s)
    const v = toViewerDeg(ctrl, this.jointMap)
    v.forEach((deg, i) => setJointDeg(this.ghost!, i, deg))
    this.requestRender()
    this.ghostAnimRaf = requestAnimationFrame((tt) => this.ghostStep(tt))
  }

  // -- drag handles ----------------------------------------------------------

  /** Select the handle under a screen point (link -> joint ring, tool -> tcp gizmo). */
  selectAt(clientX: number, clientY: number): HandleTarget | null {
    if (!this.handles) return null
    const t = this.handles.pick(clientX, clientY, this.toolObj)
    this.handles.select(t, this.lastViewerDeg, this.lastM16)
    this.requestRender()
    return t
  }

  selectHandle(t: HandleTarget | null): void {
    this.handles?.select(t, this.lastViewerDeg, this.lastM16)
    this.requestRender()
  }

  get handleTarget(): HandleTarget | null {
    return this.handles?.target ?? null
  }

  get isDragging(): boolean {
    return !!this.handles?.dragging
  }

  setTcpMode(mode: TcpMode): void {
    this.handles?.setTcpMode(mode)
    this.requestRender()
  }

  setTcpSpace(space: TcpSpace): void {
    this.handles?.setTcpSpace(space)
    this.requestRender()
  }

  // -- painting of cover panels ---------------------------------------------

  /** Paint the smooth panel under a screen point. Returns the seed to persist, or null. */
  paintAt(clientX: number, clientY: number, color: string | null): PaintSeed | null {
    if (!this.model) return null
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(ndc, this.camera)
    const hits = this.raycaster.intersectObjects(this.model.bodies, false)
    const hit = hits.find((h) => h.faceIndex != null)
    if (!hit || hit.faceIndex == null) return null
    const mesh = hit.object as THREE.Mesh
    const tri = origTriangle(mesh, hit.faceIndex)
    const region = regionFromTriangle(mesh, tri)
    paintTriangles(mesh, region, color)
    this.requestRender()
    return { link: String(mesh.userData.link ?? ''), p: centroidInLink(mesh, tri), color }
  }

  /** Re-apply persisted paint seeds (after load). */
  applySeeds(seeds: PaintSeed[]): void {
    if (!this.model) return
    let applied = 0
    const misses: string[] = []
    for (const s of seeds) {
      let done = false
      let bestDist = Infinity
      for (const mesh of this.model.bodies) {
        if (mesh.userData.link !== s.link) continue
        const { tri, dist } = nearestTriangleInfo(mesh, s.p)
        bestDist = Math.min(bestDist, dist)
        if (dist >= 0.01) continue
        paintTriangles(mesh, regionFromTriangle(mesh, tri), s.color)
        done = true
        break
      }
      if (done) applied++
      else misses.push(`${s.link}@${(bestDist * 1000).toFixed(1)}mm`)
    }
    console.info(`arm viewer: paint seeds applied ${applied}/${seeds.length}`, misses.length ? misses : '')
    this.requestRender()
  }

  clearPaint(): void {
    if (!this.model) return
    for (const mesh of this.model.bodies) {
      const n = (mesh.geometry as THREE.BufferGeometry).getIndex()!.count / 3
      paintTriangles(mesh, Array.from({ length: n }, (_, i) => i), null)
    }
    this.requestRender()
  }

  get cameraDistance(): number {
    return this.camera.position.distanceTo(this.controls.target)
  }

  dispose(): void {
    this.disposed = true
    this.resizeObs.disconnect()
    cancelAnimationFrame(this.raf)
    this.handles?.dispose()
    this.controls.dispose()
    this.renderer.dispose()
  }

  // -- internals -----------------------------------------------------------

  private frameCamera(): void {
    if (!this.model) return
    const cfg = this.model.cfg
    const box = new THREE.Box3().setFromObject(this.model.root)
    const size = box.getSize(new THREE.Vector3()).length()
    const centre = box.getCenter(new THREE.Vector3())
    centre.z = Math.max(centre.z, 0.12)
    const dist = (size / 2) / Math.tan((this.camera.fov * Math.PI) / 360) * (cfg.camera.fill || 1.15)
    const az = (cfg.camera.azimuth_deg * Math.PI) / 180
    const po = (cfg.camera.polar_deg * Math.PI) / 180
    // Z-up: polar angle from +Z, azimuth around Z starting at -Y (front of the robot)
    this.camera.position.set(
      centre.x + dist * Math.sin(po) * Math.sin(az),
      centre.y - dist * Math.sin(po) * Math.cos(az),
      centre.z + dist * Math.cos(po),
    )
    this.controls.target.copy(centre)
    this.controls.update()
  }

  private resize(): void {
    const w = this.container.clientWidth || 1
    const h = this.container.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.requestRender()
  }

  requestRender(): void {
    this.dirty = true
    if (!this.raf) this.raf = requestAnimationFrame(() => this.loop())
  }

  private loop(): void {
    this.raf = 0
    if (this.disposed) return
    const moving = this.controls.update()
    if (this.dirty || moving || this.isDragging) {
      this.dirty = false
      this.renderer.render(this.scene, this.camera)
    }
    if (moving || this.isDragging) this.raf = requestAnimationFrame(() => this.loop())
  }
}
