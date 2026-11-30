import defaultMap from '../config/jointmap.json'

export interface JointMapEntry {
  viewer: string
  ctrl_index: number
  sign: 1 | -1
  offset_deg: number
}

export interface JointMap {
  joints: JointMapEntry[]
}

export const DEFAULT_JOINT_MAP: JointMap = defaultMap as unknown as JointMap

/** Controller angles (deg) -> viewer joint angles (deg), in viewer joint order. */
export function toViewerDeg(ctrl: ArrayLike<number>, map: JointMap = DEFAULT_JOINT_MAP): number[] {
  return map.joints.map((j) => {
    const a = ctrl[j.ctrl_index]
    if (a == null || Number.isNaN(a)) return 0
    return j.sign * (a - j.offset_deg)
  })
}

/** Inverse mapping, for tests and for the TCP cross-check. */
export function toControllerDeg(viewer: ArrayLike<number>, map: JointMap = DEFAULT_JOINT_MAP): number[] {
  const out = new Array<number>(map.joints.length).fill(0)
  map.joints.forEach((j, k) => {
    out[j.ctrl_index] = viewer[k] / j.sign + j.offset_deg
  })
  return out
}

export const DEG = Math.PI / 180
