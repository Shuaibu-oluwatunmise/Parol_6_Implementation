import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { setLinkFrame } from './paint'

export interface ViewerJoint {
  name: string
  type: string
  parent: string
  child: string
  xyz: [number, number, number]
  rpy: [number, number, number]
  axis: [number, number, number]
  lower_deg: number
  upper_deg: number
}

export interface ViewerTool {
  id: string
  label: string
  file: string
  source: string
}

export interface ViewerConfig {
  source: string
  version: string
  links: { name: string; file: string }[]
  joints: ViewerJoint[]
  root: string
  up: 'z' | 'y'
  tool_link: string
  tools: ViewerTool[]
  body_suffix: string
  colors: { body: Record<string, string> }
  default: { body: string; tool: string; q_deg: number[] }
  camera: { azimuth_deg: number; polar_deg: number; fill: number }
}

export interface JointNode {
  cfg: ViewerJoint
  node: THREE.Group
  axis: THREE.Vector3
  deg: number
}

export interface ArmModel {
  cfg: ViewerConfig
  root: THREE.Group
  frames: Record<string, THREE.Group>
  joints: JointNode[]
  toolFrame: THREE.Group
  bodies: THREE.Mesh[]
  loadTool: (id: string) => Promise<THREE.Object3D>
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

function loadGlb(url: string): Promise<THREE.Object3D> {
  return new Promise((ok, err) => loader.load(url, (g) => ok(g.scene), undefined, err))
}

/** Marks the printed-part meshes (under a node named <part>__body) so they can be recoloured. */
function adopt(
  obj: THREE.Object3D,
  suffix: string,
  bodies: THREE.Mesh[],
  color: string,
  regions: SplitRegion[] = [],
): THREE.Object3D {
  const bodyMeshes: THREE.Mesh[] = []
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    // the printed part is a mesh under a node named <part>__body; the GLB pack
    // also names the material that way
    let body = false
    for (let n: THREE.Object3D | null = o; n && !body; n = n.parent) body = n.name.endsWith(suffix)
    const mat = mesh.material as THREE.Material
    if (!body && mat && typeof mat.name === 'string' && mat.name.endsWith(suffix)) body = true
    mesh.material = mat.clone()
    if (body) {
      ;(mesh.material as THREE.MeshStandardMaterial).color?.set(color)
      bodies.push(mesh)
      bodyMeshes.push(mesh)
    }
    mesh.castShadow = false
    mesh.receiveShadow = false
  })
  if (regions.length) for (const m of bodyMeshes) splitBodyMesh(m, regions, obj)
  return obj
}

export interface SplitRegion {
  color: string
  x_min?: number
  x_max?: number
  y_min?: number
  y_max?: number
  z_min?: number
  z_max?: number
}

export interface LinkColors {
  links?: Record<string, string>
  splits?: Record<string, SplitRegion[] | unknown>
  tool?: string
  default?: string
}

function inRegion(p: THREE.Vector3, r: SplitRegion): boolean {
  if (r.x_min != null && p.x < r.x_min) return false
  if (r.x_max != null && p.x > r.x_max) return false
  if (r.y_min != null && p.y < r.y_min) return false
  if (r.y_max != null && p.y > r.y_max) return false
  if (r.z_min != null && p.z < r.z_min) return false
  if (r.z_max != null && p.z > r.z_max) return false
  return true
}

/**
 * Paints the triangles of a body mesh that fall inside the given regions
 * (link-frame coordinates) with the region's colour, by splitting the
 * geometry into material groups. Used where one printed link has two colours.
 */
function splitBodyMesh(mesh: THREE.Mesh, regions: SplitRegion[], root: THREE.Object3D): void {
  const geom = mesh.geometry as THREE.BufferGeometry
  const pos = geom.getAttribute('position')
  if (!pos || !regions.length) return
  root.updateMatrixWorld(true)
  const toLink = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld)
  const index = geom.getIndex()
  const triCount = index ? index.count / 3 : pos.count / 3
  const buckets: number[][] = Array.from({ length: regions.length + 1 }, () => [])
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
    a.fromBufferAttribute(pos, i0).applyMatrix4(toLink)
    b.fromBufferAttribute(pos, i1).applyMatrix4(toLink)
    c.fromBufferAttribute(pos, i2).applyMatrix4(toLink)
    a.add(b).add(c).multiplyScalar(1 / 3)
    let bucket = 0
    for (let r = 0; r < regions.length; r++) {
      if (inRegion(a, regions[r])) {
        bucket = r + 1
        break
      }
    }
    buckets[bucket].push(i0, i1, i2)
  }
  if (buckets.slice(1).every((bk) => bk.length === 0)) return
  const merged: number[] = []
  geom.clearGroups()
  buckets.forEach((bk, i) => {
    if (!bk.length) return
    geom.addGroup(merged.length, bk.length, i)
    merged.push(...bk)
  })
  geom.setIndex(merged)
  const base = mesh.material as THREE.MeshStandardMaterial
  mesh.material = [base, ...regions.map((r) => {
    const m = base.clone()
    m.color.set(r.color)
    return m
  })]
}

export async function loadArmModel(
  base: string,
  fetchImpl: typeof fetch = fetch,
  colors: LinkColors = {},
): Promise<ArmModel> {
  const cfg = (await (await fetchImpl(base + 'viewer.json')).json()) as ViewerConfig
  const suffix = cfg.body_suffix || '__body'
  const bodies: THREE.Mesh[] = []
  const fallback = colors.default ?? cfg.default.body
  const linkColor = (name: string) => colors.links?.[name] ?? fallback
  const toolColor = colors.tool ?? fallback
  const root = new THREE.Group()
  root.name = 'arm-root'
  if (cfg.up === 'z') root.rotation.x = -Math.PI / 2 // URDF Z-up -> three.js Y-up

  const frames: Record<string, THREE.Group> = { [cfg.root]: new THREE.Group() }
  frames[cfg.root].name = cfg.root
  root.add(frames[cfg.root])
  const joints: JointNode[] = cfg.joints.map((j) => {
    const frame = new THREE.Group()
    frame.name = j.name
    frame.position.fromArray(j.xyz)
    frame.quaternion.setFromEuler(new THREE.Euler(j.rpy[0], j.rpy[1], j.rpy[2], 'ZYX'))
    const link = new THREE.Group()
    link.name = j.child
    frame.add(link)
    frames[j.parent].add(frame)
    frames[j.child] = link
    return { cfg: j, node: link, axis: new THREE.Vector3().fromArray(j.axis).normalize(), deg: 0 }
  })
  const toolFrame = frames[cfg.tool_link] ?? frames[cfg.joints[cfg.joints.length - 1].child]

  await Promise.all(
    cfg.links.map(async (l) => {
      const regions = (colors.splits?.[l.name] as SplitRegion[] | undefined) ?? []
      const own: THREE.Mesh[] = []
      const obj = adopt(await loadGlb(base + l.file), suffix, own, linkColor(l.name), regions)
      frames[l.name].add(obj)
      for (const m of own) {
        m.userData.link = l.name
        setLinkFrame(m, frames[l.name])
        bodies.push(m)
      }
    }),
  )

  const toolCache = new Map<string, Promise<THREE.Object3D>>()
  const loadTool = (id: string): Promise<THREE.Object3D> => {
    if (!toolCache.has(id)) {
      const t = cfg.tools.find((x) => x.id === id)
      const p = t
        ? loadGlb(base + t.file).then((o) => adopt(o, suffix, bodies, toolColor))
        : Promise.reject(new Error('no tool ' + id))
      p.catch(() => toolCache.delete(id))
      toolCache.set(id, p)
    }
    return toolCache.get(id)!
  }

  return { cfg, root, frames, joints, toolFrame, bodies, loadTool }
}

export function setJointDeg(model: ArmModel, i: number, deg: number): void {
  const j = model.joints[i]
  if (!j) return
  j.deg = deg
  j.node.quaternion.setFromAxisAngle(j.axis, (deg * Math.PI) / 180)
}
