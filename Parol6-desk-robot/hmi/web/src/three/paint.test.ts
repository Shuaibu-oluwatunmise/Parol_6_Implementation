import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { centroidInLink, nearestTriangle, origTriangle, paintTriangles, regionFromTriangle, setLinkFrame } from './paint'

/** A box: 6 flat faces of 2 triangles each; a flood fill from one triangle must paint exactly its face. */
function makeBoxMesh(): { mesh: THREE.Mesh; link: THREE.Group } {
  const geom = new THREE.BoxGeometry(0.1, 0.2, 0.3)
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: '#ffffff' }))
  const link = new THREE.Group()
  const inner = new THREE.Group()
  inner.position.set(0.5, 0, 0)
  inner.rotation.z = Math.PI / 2
  link.add(inner)
  inner.add(mesh)
  mesh.position.set(0, 0.1, 0)
  setLinkFrame(mesh, link)
  return { mesh, link }
}

describe('paint', () => {
  it('flood-fills one flat face of a box', () => {
    const { mesh } = makeBoxMesh()
    const region = regionFromTriangle(mesh, 0)
    expect(region.length).toBe(2)
  })

  it('round-trips a seed through link coordinates after repainting', () => {
    const { mesh } = makeBoxMesh()
    const tri = 4 // some triangle on another face
    const p = centroidInLink(mesh, tri)
    expect(nearestTriangle(mesh, p)).toBe(tri)
    paintTriangles(mesh, regionFromTriangle(mesh, tri), '#1c1c1e')
    // after the index was reordered the seed must still resolve to the same original triangle
    expect(nearestTriangle(mesh, p)).toBe(tri)
    const mats = mesh.material as THREE.Material[]
    expect(mats.length).toBe(2)
    const geom = mesh.geometry as THREE.BufferGeometry
    expect(geom.groups.length).toBe(2)
    const painted = geom.groups.find((g) => g.materialIndex === 1)!
    expect(painted.count).toBe(6)
    // the rendered face index inside the painted group maps back to original triangles of that face
    const first = origTriangle(mesh, painted.start / 3)
    expect(regionFromTriangle(mesh, tri)).toContain(first)
  })

  it('reset repaints with the base material', () => {
    const { mesh } = makeBoxMesh()
    paintTriangles(mesh, regionFromTriangle(mesh, 0), '#1c1c1e')
    paintTriangles(mesh, regionFromTriangle(mesh, 0), null)
    const geom = mesh.geometry as THREE.BufferGeometry
    expect(geom.groups.filter((g) => g.count > 0).map((g) => g.materialIndex)).toEqual([0])
  })
})
