import * as THREE from 'three'

/**
 * Per-triangle painting of a body mesh. A tap picks a triangle; the region is
 * grown across neighbouring triangles whose normals differ by less than a
 * crease angle, so a raised cover panel is selected as one piece. Paints are
 * stored as seeds (link name, triangle centroid in link frame, colour) and
 * re-applied after every load.
 */

export interface PaintSeed {
  link: string
  /** triangle centroid in link-frame metres */
  p: [number, number, number]
  color: string | null // null = reset to the link colour
}

interface PaintData {
  triCount: number
  /** original triangle vertex indices, 3 per triangle */
  orig: Uint32Array
  /** material slot per original triangle (0 = base) */
  slot: Uint8Array
  /** current render order -> original triangle id */
  curToOrig: Uint32Array
  adjacency: Int32Array[] | null
  normals: Float32Array | null
  centroids: Float32Array | null
  colors: string[] // slot index -> colour (slot 0 unused)
  toLink: THREE.Matrix4
}

const CREASE_DEG = 32

function data(mesh: THREE.Mesh): PaintData {
  let d = mesh.userData.paint as PaintData | undefined
  if (d) return d
  const geom = mesh.geometry as THREE.BufferGeometry
  const pos = geom.getAttribute('position')
  const idx = geom.getIndex()
  const triCount = idx ? idx.count / 3 : pos.count / 3
  const orig = new Uint32Array(triCount * 3)
  for (let i = 0; i < triCount * 3; i++) orig[i] = idx ? idx.getX(i) : i
  if (!idx) geom.setIndex(new THREE.BufferAttribute(orig.slice(), 1))
  const curToOrig = new Uint32Array(triCount)
  for (let t = 0; t < triCount; t++) curToOrig[t] = t
  d = {
    triCount,
    orig,
    slot: new Uint8Array(triCount),
    curToOrig,
    adjacency: null,
    normals: null,
    centroids: null,
    colors: [''],
    toLink: new THREE.Matrix4(),
  }
  mesh.userData.paint = d
  return d
}

/** Link-frame transform must be set once the mesh sits under its link group. */
export function setLinkFrame(mesh: THREE.Mesh, linkRoot: THREE.Object3D): void {
  // Walk the local chain mesh -> linkRoot so the result does not depend on
  // whether world matrices have been computed yet.
  const m = new THREE.Matrix4()
  for (let n: THREE.Object3D | null = mesh; n && n !== linkRoot; n = n.parent) {
    n.updateMatrix()
    m.premultiply(n.matrix)
  }
  data(mesh).toLink.copy(m)
}

function ensureTopology(mesh: THREE.Mesh): PaintData {
  const d = data(mesh)
  if (d.adjacency) return d
  const pos = (mesh.geometry as THREE.BufferGeometry).getAttribute('position')
  const n = d.triCount
  // Geometry may be quantised (meshopt stores integer positions with the
  // scale on the node), so normals and centroids are computed in the LINK
  // frame, in metres, via toLink.
  const M = d.toLink
  const normals = new Float32Array(n * 3)
  const centroids = new Float32Array(n * 3)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const ab = new THREE.Vector3(), ac = new THREE.Vector3()
  // edges keyed by quantised positions so duplicated vertices still connect
  const edgeMap = new Map<string, number[]>()
  const key = (v: THREE.Vector3) => `${Math.round(v.x * 1e5)},${Math.round(v.y * 1e5)},${Math.round(v.z * 1e5)}`
  const vkeys: string[] = new Array(3)
  for (let t = 0; t < n; t++) {
    a.fromBufferAttribute(pos, d.orig[t * 3]).applyMatrix4(M)
    b.fromBufferAttribute(pos, d.orig[t * 3 + 1]).applyMatrix4(M)
    c.fromBufferAttribute(pos, d.orig[t * 3 + 2]).applyMatrix4(M)
    ab.subVectors(b, a); ac.subVectors(c, a)
    const nrm = ab.cross(ac).normalize()
    normals[t * 3] = nrm.x; normals[t * 3 + 1] = nrm.y; normals[t * 3 + 2] = nrm.z
    centroids[t * 3] = (a.x + b.x + c.x) / 3
    centroids[t * 3 + 1] = (a.y + b.y + c.y) / 3
    centroids[t * 3 + 2] = (a.z + b.z + c.z) / 3
    vkeys[0] = key(a); vkeys[1] = key(b); vkeys[2] = key(c)
    for (let e = 0; e < 3; e++) {
      const k1 = vkeys[e], k2 = vkeys[(e + 1) % 3]
      const ek = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1
      let list = edgeMap.get(ek)
      if (!list) edgeMap.set(ek, (list = []))
      list.push(t)
    }
  }
  const adjLists: number[][] = Array.from({ length: n }, () => [])
  for (const tris of edgeMap.values()) {
    if (tris.length < 2) continue
    for (const t1 of tris) for (const t2 of tris) if (t1 !== t2) adjLists[t1].push(t2)
  }
  d.adjacency = adjLists.map((l) => Int32Array.from(l))
  d.normals = normals
  d.centroids = centroids
  return d
}

/** Grow a smooth region from a triangle. Returns original triangle ids. */
export function regionFromTriangle(mesh: THREE.Mesh, origTri: number, creaseDeg = CREASE_DEG): number[] {
  const d = ensureTopology(mesh)
  const cosLimit = Math.cos((creaseDeg * Math.PI) / 180)
  const seen = new Uint8Array(d.triCount)
  const out: number[] = []
  const stack = [origTri]
  seen[origTri] = 1
  const N = d.normals!
  while (stack.length) {
    const t = stack.pop()!
    out.push(t)
    const nx = N[t * 3], ny = N[t * 3 + 1], nz = N[t * 3 + 2]
    for (const u of d.adjacency![t]) {
      if (seen[u]) continue
      const dot = nx * N[u * 3] + ny * N[u * 3 + 1] + nz * N[u * 3 + 2]
      if (dot >= cosLimit) {
        seen[u] = 1
        stack.push(u)
      }
    }
    if (out.length > 20000) break // safety: never paint the whole link by accident
  }
  return out
}

/** The current (rendered) face index from a raycast -> original triangle id. */
export function origTriangle(mesh: THREE.Mesh, faceIndex: number): number {
  return data(mesh).curToOrig[faceIndex]
}

export function centroidInLink(mesh: THREE.Mesh, origTri: number): [number, number, number] {
  const d = ensureTopology(mesh)
  return [d.centroids![origTri * 3], d.centroids![origTri * 3 + 1], d.centroids![origTri * 3 + 2]]
}

export function nearestTriangleInfo(mesh: THREE.Mesh, pLink: [number, number, number]): { tri: number; dist: number } {
  const d = ensureTopology(mesh)
  const [px, py, pz] = pLink
  let best = 0, bestD = Infinity
  const C = d.centroids! // link frame, metres
  for (let t = 0; t < d.triCount; t++) {
    const dx = C[t * 3] - px, dy = C[t * 3 + 1] - py, dz = C[t * 3 + 2] - pz
    const dist = dx * dx + dy * dy + dz * dz
    if (dist < bestD) { bestD = dist; best = t }
  }
  return { tri: best, dist: Math.sqrt(bestD) }
}

export function nearestTriangle(mesh: THREE.Mesh, pLink: [number, number, number]): number {
  const { tri, dist } = nearestTriangleInfo(mesh, pLink)
  return dist < 0.01 ? tri : -1 // within 1 cm, else the model changed
}

/** Assign a colour (or null to reset) to a set of original triangles and rebuild groups. */
export function paintTriangles(mesh: THREE.Mesh, tris: number[], color: string | null): void {
  const d = data(mesh)
  let slot = 0
  if (color) {
    slot = d.colors.indexOf(color)
    if (slot < 0) { d.colors.push(color); slot = d.colors.length - 1 }
  }
  for (const t of tris) d.slot[t] = slot
  rebuild(mesh)
}

function rebuild(mesh: THREE.Mesh): void {
  const d = data(mesh)
  const geom = mesh.geometry as THREE.BufferGeometry
  const slots = d.colors.length
  const buckets: number[][] = Array.from({ length: slots }, () => [])
  for (let t = 0; t < d.triCount; t++) buckets[d.slot[t]].push(t)
  const index = new Uint32Array(d.triCount * 3)
  let w = 0, tw = 0
  geom.clearGroups()
  buckets.forEach((bk, s) => {
    if (!bk.length) return
    geom.addGroup(w, bk.length * 3, s)
    for (const t of bk) {
      d.curToOrig[tw++] = t
      index[w++] = d.orig[t * 3]; index[w++] = d.orig[t * 3 + 1]; index[w++] = d.orig[t * 3 + 2]
    }
  })
  geom.setIndex(new THREE.BufferAttribute(index, 1))
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  const base = mats[0] as THREE.MeshStandardMaterial
  const out: THREE.Material[] = [base]
  for (let s = 1; s < slots; s++) {
    const existing = mats[s] as THREE.MeshStandardMaterial | undefined
    const m = existing ?? base.clone()
    m.color.set(d.colors[s])
    out.push(m)
  }
  mesh.material = out
}
