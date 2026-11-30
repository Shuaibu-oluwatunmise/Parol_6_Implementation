/** parol6 tool key (+ variant) -> viewer.json tool id. Unknown keys fall back to the bare flange. */
const TABLE: Record<string, string | Record<string, string>> = {
  NONE: 'flange',
  PNEUMATIC: 'pneumatic',
  'SSG-48': { finger: 'ssg48', pinch: 'ssg48_stock', '': 'ssg48' },
  MSG: { '100mm': 'msg', '150mm': 'msg', '200mm': 'msg', tpu: 'msg_tpu_glue', '': 'msg' },
  VACUUM: 'flange',
}

export function viewerToolId(key: string | undefined, variant = '', available: string[] = []): string {
  const entry = TABLE[(key || 'NONE').toUpperCase()]
  let id: string
  if (!entry) id = 'flange'
  else if (typeof entry === 'string') id = entry
  else id = entry[variant] ?? entry[''] ?? 'flange'
  if (available.length && !available.includes(id)) id = available.includes('flange') ? 'flange' : available[0]
  return id
}
