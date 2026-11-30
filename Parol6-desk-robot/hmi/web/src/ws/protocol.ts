// Mirrors hmi/server/parol6_hmi/{state_model,ws,robot_service}.py

export type Pair = [boolean, boolean] // [positive allowed, negative allowed]

export interface ConnView {
  controller: 'down' | 'starting' | 'up'
  attached: boolean
  supervised: boolean
  serial: string | null
  since_s: number | null
  last_error: string | null
  alive: boolean
  hardware: boolean
  simulator: boolean | null
  stale: boolean
  status_age_ms: number | null
}

export interface LeaseView {
  holder_id: string | null
  you: boolean
}

export interface RobotError {
  command_index: number
  code: string
  title: string
  cause: string
  effect: string
  remedy: string
}

export interface ToolView {
  key: string
  variant: string
  state: string
  engaged: boolean
  part_detected: boolean
  fault_code: number
  positions: number[]
  channels: number[]
}

export interface StateMsg {
  type: 'state'
  t: number
  seq: number
  session_id?: number
  conn: ConnView
  lease: LeaseView
  angles: number[] | null
  speeds?: number[]
  pose?: { xyz: number[]; rpy: number[]; m16: number[] }
  tcp_speed?: number
  io?: { in: boolean[]; out: boolean[]; estop_pressed: boolean; estop_input?: boolean; estop_ignored?: boolean }
  enabled?: boolean
  homed?: boolean
  homing?: { active: boolean; step: number; joints: boolean[] }
  action?: { current: string; state: string; params: string }
  queue?: { executing: number; completed: number; accepted: number; segments: number; duration: number }
  enable?: { joint: Pair[]; wrf: Pair[]; trf: Pair[] }
  error?: RobotError | null
  collision?: { active: boolean; pairs: string[][] }
  tool?: ToolView
  loop?: { p99_period_ms: number | null; overruns: number | null; status_age_ms: number | null }
  drive_faults?: string[][]
  simulator?: boolean
  motion_profile?: string | null
  exec_speed?: { target: number; applied: number; paused: boolean } | null
  /** feedback for the last pose move, cleared a few seconds after it ends */
  move?: MoveStatus | null
}

export interface MoveStatus {
  seq: number
  pose_id: string
  name: string
  index: number
  phase: 'planning' | 'executing' | 'done' | 'failed' | 'cancelled'
  detail: string
  t: number
}

export interface Pose {
  id: string
  name: string
  angles: number[]
  xyz: number[] | null
  rpy: number[] | null
  created: number
  updated: number
  builtin: boolean
}

export interface PosesMsg { type: 'poses'; items: Pose[] }

export interface ToolDef {
  key: string
  label: string
  description: string
  kind: string
  variants: { key: string; label: string }[]
}

export interface HelloMsg {
  type: 'hello'
  proto: number
  server_version: string
  parol6_version: string
  proto_version: number | null
  client_id: string
  config: {
    state_hz: number
    jog_hz: number
    jog_duration: number
    deadman_ms: number
    robot_host: string
    robot_port: number
    serial: string | null
    supervise: boolean
    fake_serial: boolean
    limits_deg: [number, number][]
    standby_deg: number[]
    tools: ToolDef[]
  }
  models_base: string
  lease: LeaseView
  poses?: Pose[]
}

export interface LogItem {
  id: number
  ts: number
  level: 'debug' | 'info' | 'warning' | 'error'
  source: string
  text: string
}

export type LogMsg = { type: 'log' } & LogItem
export interface LogReplayMsg { type: 'log_replay'; items: LogItem[] }
export interface AckMsg { type: 'ack'; id: number; result: unknown }
export interface ErrorMsg { type: 'error'; id: number | null; code: string; message: string }
export type LeaseMsg = { type: 'lease'; reason?: string | null } & LeaseView
export interface PongMsg { type: 'pong'; id?: number; t?: number }

export type ServerMsg = HelloMsg | StateMsg | LogMsg | LogReplayMsg | AckMsg | ErrorMsg | LeaseMsg | PongMsg | PosesMsg

export type JogMode = 'joint' | 'cart'
export type Frame = 'WRF' | 'TRF'

export interface JogCmd { type: 'jog'; mode: JogMode; frame: Frame; vec: number[]; seq: number }
/** Streamed position target from a drag handle: joint angles (deg) or a world pose [x,y,z mm, rx,ry,rz deg]. */
export interface ServoCmd { type: 'servo'; mode: JogMode; target: number[]; speed: number; seq: number }

export type CommandType =
  | 'lease.acquire' | 'lease.release'
  | 'jog.stop' | 'stop' | 'estop' | 'enable' | 'disable' | 'clear_error' | 'home' | 'rest'
  | 'pause' | 'resume' | 'set_speed' | 'io.write' | 'tool.select' | 'tool.action'
  | 'hw.connect' | 'hw.ports' | 'controller.restart' | 'ping'
  | 'pose.list' | 'pose.save' | 'pose.update' | 'pose.rename' | 'pose.delete' | 'pose.go'

export const AXES = ['X', 'Y', 'Z', 'RX', 'RY', 'RZ'] as const
export const JOINT_NAMES = ['J1 Base', 'J2 Shoulder', 'J3 Elbow', 'J4 Wrist 1', 'J5 Wrist 2', 'J6 Wrist 3']
