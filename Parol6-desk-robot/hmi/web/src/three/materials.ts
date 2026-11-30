import * as THREE from 'three'

export type Appearance = 'live' | 'stale' | 'fault' | 'estop' | 'disabled'

const TINT: Record<Appearance, { emissive: number; intensity: number; opacity: number }> = {
  live: { emissive: 0x000000, intensity: 0, opacity: 1 },
  disabled: { emissive: 0x2a3b55, intensity: 0.25, opacity: 1 },
  fault: { emissive: 0xf08a24, intensity: 0.45, opacity: 1 },
  estop: { emissive: 0xd0342c, intensity: 0.6, opacity: 1 },
  stale: { emissive: 0x000000, intensity: 0, opacity: 0.35 },
}

/** Applies an appearance to every mesh under root (not just printed bodies). */
export function applyAppearance(root: THREE.Object3D, mode: Appearance): void {
  const t = TINT[mode]
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const sm = m as THREE.MeshStandardMaterial
      if (sm.emissive) {
        sm.emissive.setHex(t.emissive)
        sm.emissiveIntensity = t.intensity
      }
      sm.transparent = t.opacity < 1
      sm.opacity = t.opacity
      sm.depthWrite = t.opacity >= 1
      sm.needsUpdate = true
    }
  })
}

export function paintBodies(bodies: THREE.Mesh[], hex: string): void {
  for (const b of bodies) (b.material as THREE.MeshStandardMaterial).color?.set(hex)
}
