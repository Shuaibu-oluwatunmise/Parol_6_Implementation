import * as THREE from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { ArmModel } from './loadModel'

export type HandleTarget = { kind: 'joint'; index: number } | { kind: 'tcp' }
export type TcpMode = 'translate' | 'rotate'
export type TcpSpace = 'world' | 'local'

export interface HandlesCallbacks {
  /** viewer joint index and the dragged angle in viewer degrees */
  onJointTarget: (index: number, viewerDeg: number) => void
  /** dragged tool pose in the robot's world frame: [x,y,z] mm, [rx,ry,rz] deg (intrinsic XYZ) */
  onCartTarget: (pose: number[]) => void
  onDragging: (dragging: boolean) => void
  onSelect: (target: HandleTarget | null) => void
}

/**
 * Drag handles for the arm. The handle shows the TARGET; the model keeps
 * following the real robot, so you see it catch up with the handle.
 * The scene must be Z-up with the model root at identity (robot world frame).
 */
export class JogHandles {
  readonly controls: TransformControls
  readonly helper: THREE.Object3D
  private proxy = new THREE.Object3D()
  private jointAxis = new THREE.Vector3(0, 0, 1)
  target: HandleTarget | null = null
  dragging = false
  private raycaster = new THREE.Raycaster()
  private tcpMode: TcpMode = 'translate'
  private tcpSpace: TcpSpace = 'world'
  private camera: THREE.Camera
  private domElement: HTMLElement
  private scene: THREE.Scene
  private model: ArmModel
  private orbit: OrbitControls
  private cb: HandlesCallbacks

  constructor(
    camera: THREE.Camera,
    domElement: HTMLElement,
    scene: THREE.Scene,
    model: ArmModel,
    orbit: OrbitControls,
    cb: HandlesCallbacks,
  ) {
    this.camera = camera
    this.domElement = domElement
    this.scene = scene
    this.model = model
    this.orbit = orbit
    this.cb = cb
    this.proxy.name = 'handle-proxy'
    this.controls = new TransformControls(camera, domElement)
    this.controls.size = 0.9
    const c = this.controls as unknown as { getHelper?: () => THREE.Object3D }
    this.helper = c.getHelper ? c.getHelper() : (this.controls as unknown as THREE.Object3D)
    this.scene.add(this.helper)
    this.controls.addEventListener('dragging-changed', (e) => {
      const dragging = !!(e as unknown as { value: unknown }).value
      this.dragging = dragging
      this.orbit.enabled = !dragging
      this.cb.onDragging(dragging)
    })
    this.controls.addEventListener('objectChange', () => this.emit())
    this.controls.enabled = false
    this.helper.visible = false
  }

  // -- selection --------------------------------------------------------------

  /** Which handle a screen point would select: a link -> its joint, the tool -> tcp. */
  pick(clientX: number, clientY: number, toolObj: THREE.Object3D | null): HandleTarget | null {
    const rect = this.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    const objects: THREE.Object3D[] = [...this.model.bodies]
    if (toolObj) objects.push(toolObj)
    const hits = this.raycaster.intersectObjects(objects, true)
    if (!hits.length) return null
    let o: THREE.Object3D | null = hits[0].object
    for (; o; o = o.parent) {
      if (toolObj && o === toolObj) return { kind: 'tcp' }
      const link = o.userData?.link as string | undefined
      if (link) {
        const idx = this.model.joints.findIndex((j) => j.cfg.child === link)
        if (idx >= 0) return { kind: 'joint', index: idx }
        return { kind: 'tcp' }
      }
    }
    return null
  }

  select(target: HandleTarget | null, viewerDeg: ArrayLike<number> | null, m16: number[] | null): void {
    this.controls.detach()
    if (this.proxy.parent) this.proxy.parent.remove(this.proxy)
    this.target = target
    if (!target) {
      this.controls.enabled = false
      this.helper.visible = false
      this.cb.onSelect(null)
      return
    }
    if (target.kind === 'joint') {
      const j = this.model.joints[target.index]
      const frame = j.node.parent as THREE.Object3D
      frame.add(this.proxy)
      this.proxy.position.set(0, 0, 0)
      this.proxy.quaternion.copy(j.node.quaternion)
      this.proxy.scale.set(1, 1, 1)
      this.jointAxis.copy(j.axis)
      this.controls.setMode('rotate')
      this.controls.setSpace('local')
      const ax = j.axis
      this.controls.showX = Math.abs(ax.x) > 0.5
      this.controls.showY = Math.abs(ax.y) > 0.5
      this.controls.showZ = Math.abs(ax.z) > 0.5
      if (viewerDeg) this.syncJoint(viewerDeg)
    } else {
      this.model.root.add(this.proxy)
      this.proxy.scale.set(1, 1, 1)
      this.controls.setMode(this.tcpMode)
      this.controls.setSpace(this.tcpSpace)
      this.controls.showX = this.controls.showY = this.controls.showZ = true
      if (m16) this.syncTcp(m16)
    }
    this.controls.attach(this.proxy)
    this.controls.enabled = true
    this.helper.visible = true
    this.cb.onSelect(target)
  }

  setTcpMode(mode: TcpMode): void {
    this.tcpMode = mode
    if (this.target?.kind === 'tcp') this.controls.setMode(mode)
  }

  setTcpSpace(space: TcpSpace): void {
    this.tcpSpace = space
    if (this.target?.kind === 'tcp') this.controls.setSpace(space)
  }

  // -- live sync (only while not dragging) -------------------------------------

  syncJoint(viewerDeg: ArrayLike<number>): void {
    if (this.dragging || this.target?.kind !== 'joint') return
    const deg = viewerDeg[this.target.index] ?? 0
    this.proxy.quaternion.setFromAxisAngle(this.jointAxis, (deg * Math.PI) / 180)
  }

  syncTcp(m16: number[]): void {
    if (this.dragging || this.target?.kind !== 'tcp') return
    const m = new THREE.Matrix4().set(
      m16[0], m16[1], m16[2], m16[3] / 1000,
      m16[4], m16[5], m16[6], m16[7] / 1000,
      m16[8], m16[9], m16[10], m16[11] / 1000,
      0, 0, 0, 1,
    )
    m.decompose(this.proxy.position, this.proxy.quaternion, this.proxy.scale)
    this.proxy.scale.set(1, 1, 1)
  }

  // -- emit targets -------------------------------------------------------------

  private emit(): void {
    if (!this.target) return
    if (this.target.kind === 'joint') {
      const q = this.proxy.quaternion
      const a = this.jointAxis
      // signed angle about the joint axis
      const dot = q.x * a.x + q.y * a.y + q.z * a.z
      const angle = 2 * Math.atan2(dot, q.w)
      this.cb.onJointTarget(this.target.index, (angle * 180) / Math.PI)
    } else {
      const e = new THREE.Euler().setFromQuaternion(this.proxy.quaternion, 'XYZ')
      const p = this.proxy.position
      this.cb.onCartTarget([
        p.x * 1000, p.y * 1000, p.z * 1000,
        (e.x * 180) / Math.PI, (e.y * 180) / Math.PI, (e.z * 180) / Math.PI,
      ])
    }
  }

  dispose(): void {
    this.controls.detach()
    this.controls.dispose()
    this.scene.remove(this.helper)
  }
}
