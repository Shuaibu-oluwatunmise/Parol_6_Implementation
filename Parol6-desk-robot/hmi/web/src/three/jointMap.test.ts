import { describe, expect, it } from 'vitest'
import { DEFAULT_JOINT_MAP, toControllerDeg, toViewerDeg } from './jointMap'

describe('jointMap', () => {
  it('maps the controller standby pose to the viewer pose (base turned 90)', () => {
    const standby = [90, -90, 180, 0, 0, 180]
    expect(toViewerDeg(standby)).toEqual([90, 0, 0, 0, 0, 0])
  })

  it('round-trips through the inverse mapping', () => {
    const ctrl = [12.5, -70, 200, -30, 45, 90]
    const back = toControllerDeg(toViewerDeg(ctrl))
    back.forEach((v, i) => expect(v).toBeCloseTo(ctrl[i], 9))
  })

  it('applies signs', () => {
    const map = { joints: DEFAULT_JOINT_MAP.joints.map((j) => ({ ...j, sign: -1 as const })) }
    const ctrl = [100, -80, 190, 10, 20, 200]
    const v = toViewerDeg(ctrl, map)
    expect(v).toEqual([-100, -10, -10, -10, -20, -20])
  })

  it('tolerates missing angles', () => {
    expect(toViewerDeg([] as number[])).toEqual([0, 0, 0, 0, 0, 0])
  })
})
