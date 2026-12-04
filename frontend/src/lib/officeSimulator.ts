// Simulator ของระบบ MediaPipe: ห้องจำลองที่มีคนนั่งทำงาน นั่งผิดท่า เดินออกจากภาพ และล้มเมื่อสั่ง
// ให้ landmark 33 จุดรูปแบบเดียวกับ Pose Landmarker แล้วส่งเข้า PostureEngine ตัวจริง
// จึงทดสอบเกณฑ์แจ้งเตือนได้โดยไม่ต้องมีกล้อง (คู่กับ OfficeSim ใน yolo-backend/room_analytics.py)
//
// พิกัดในไฟล์นี้: x คิดเป็นสัดส่วนความกว้างเฟรม ความยาวส่วนของร่างกายคิดเป็นสัดส่วนความสูงเฟรม

import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

export const SIM_FRAME = { width: 960, height: 720 }
export const MAX_SIM_PEOPLE = 6
export const DEFAULT_SIM_PEOPLE = 3

export function clampSimPeople(value: unknown): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_SIM_PEOPLE) : DEFAULT_SIM_PEOPLE
}

type ActKind = 'good' | 'forward_head' | 'slouching' | 'leaning' | 'leave' | 'away' | 'return' | 'fall'
type BadPosture = 'forward_head' | 'slouching' | 'leaning'

const ACT_LABELS: Record<ActKind, string> = {
  good: 'นั่งท่าดี',
  forward_head: 'ก้มคอ',
  slouching: 'หลังค่อม',
  leaning: 'นั่งเอียง',
  leave: 'เดินออก',
  away: '',
  return: 'เดินกลับ',
  fall: 'ล้ม',
}

/** มุมของแต่ละท่า (องศา) เกินเกณฑ์เริ่มต้นพอให้เตือน แต่ถ้าตั้งเกณฑ์หลวมกว่านี้ก็จะไม่เตือน เหมือนคนจริง */
const POSES: Record<'good' | BadPosture, { torso: number; neck: number; tilt: number }> = {
  good: { torso: 4, neck: 9, tilt: 2 },
  forward_head: { torso: 6, neck: 42, tilt: 2 },
  slouching: { torso: 26, neck: 24, tilt: 3 },
  leaning: { torso: 5, neck: 10, tilt: 20 },
}

const SCRIPT: ActKind[] = ['good', 'forward_head', 'good', 'slouching', 'good', 'leaning', 'good', 'leave', 'away', 'return']
const SCRIPT_STARTS = [0, 2, 4, 6, 0, 2]
const GOOD_SECONDS = 5
const AWAY_SECONDS = 5
const FALL_SECONDS = 7
/** ค้างท่าผิดนานกว่าเวลาที่ตั้งไว้เท่านี้ ให้เห็นการเตือนขึ้นแล้วหายเอง */
const HOLD_AFTER_ALERT_SECONDS = 5

const WALK_SPEED = 0.2 // ความกว้างเฟรมต่อวินาที
// แท็บที่ถูกพักไว้กลับมาแล้วเดินต่อจากเดิม ไม่กระโดด แต่ต้องยาวพอให้เครื่องช้า (ราว 5 fps) ยังเดินทันเวลาจริง ไม่งั้นล้มช้าจนไม่เข้าเกณฑ์
const MAX_STEP_SECONDS = 0.25

export interface SimPerson {
  seatX: number
  hipY: number
  /** ความยาวลำตัว = หน่วยวัดของคนนี้ */
  size: number
  deskFacing: 1 | -1
  color: string
  x: number
  facing: 1 | -1
  torso: number
  neck: number
  tilt: number
  /** 0 = นั่ง, 1 = ยืน */
  rise: number
  /** 0 = ปกติ, 1 = นอนราบกับพื้น */
  fallen: number
  walkPhase: number
  act: ActKind
  actSeconds: number
  scriptIndex: number
}

const SHIRTS = ['#5b8def', '#e07a5f', '#4fb286', '#c08be0', '#e0b34f', '#5fc3d1']

const approach = (value: number, target: number, maxStep: number) =>
  value + Math.max(-maxStep, Math.min(maxStep, target - value))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

export class OfficeSimulator {
  readonly people: SimPerson[]
  private lastStepAt: number | null = null

  constructor(count: number) {
    const total = clampSimPeople(count)
    const front = Math.min(total, 3)
    this.people = Array.from({ length: total }, (_, i) => {
      const isFront = i < front
      const inRow = isFront ? front : total - front
      const column = isFront ? i : i - front
      const deskFacing = column === inRow - 1 && inRow > 1 ? -1 : 1
      const seatX = inRow === 1 ? 0.45 : 0.16 + (0.68 * column) / (inRow - 1)
      return {
        seatX,
        hipY: isFront ? 0.74 : 0.45,
        size: isFront ? 0.2 : 0.15,
        deskFacing,
        color: SHIRTS[i],
        x: seatX,
        facing: deskFacing,
        ...POSES.good,
        rise: 0,
        fallen: 0,
        walkPhase: 0,
        act: SCRIPT[SCRIPT_STARTS[i]],
        // คนละจังหวะกัน การเตือนจึงไม่ขึ้นพร้อมกันทุกคน
        actSeconds: i * 0.9,
        scriptIndex: SCRIPT_STARTS[i],
      }
    })
  }

  /** ให้คนแรกที่นั่งอยู่ล้มจากเก้าอี้ คืน false ถ้าตอนนี้ไม่มีใครนั่ง */
  triggerFall(): boolean {
    const person = this.people.find((p) => p.act in POSES && p.rise < 0.05 && p.fallen === 0)
    if (!person) return false
    person.act = 'fall'
    person.actSeconds = 0
    return true
  }

  /** @param sustainedMs เวลาค้างก่อนเตือนที่ตั้งไว้ ท่าผิดจะค้างนานกว่านี้เสมอ */
  step(nowMs: number, sustainedMs: number) {
    const dt = this.lastStepAt === null ? 0 : Math.max(0, Math.min((nowMs - this.lastStepAt) / 1000, MAX_STEP_SECONDS))
    this.lastStepAt = nowMs
    for (const person of this.people) stepPerson(person, dt, sustainedMs / 1000 + HOLD_AFTER_ALERT_SECONDS)
  }

  /** landmark ของคนที่อยู่ในภาพ */
  landmarks(): NormalizedLandmark[][] {
    return this.people.filter(isInFrame).map(landmarksOf)
  }
}

const isInFrame = (p: SimPerson) => p.act !== 'away' && p.x > 0.02 && p.x < 0.98

function stepPerson(p: SimPerson, dt: number, badSeconds: number) {
  p.actSeconds += dt
  const exitX = p.seatX < 0.5 ? -0.1 : 1.1

  const walkTo = (x: number) => {
    p.rise = approach(p.rise, 1, 0.6 * dt)
    if (p.rise < 1) return false
    if (p.x !== x) p.facing = x > p.x ? 1 : -1
    p.x = approach(p.x, x, WALK_SPEED * dt)
    p.walkPhase += dt * 7
    return p.x === x
  }

  let done: boolean
  if (p.act === 'leave') done = walkTo(exitX)
  else if (p.act === 'return') done = walkTo(p.seatX)
  else if (p.act === 'away') done = p.actSeconds >= AWAY_SECONDS
  else if (p.act === 'fall') done = p.actSeconds >= FALL_SECONDS
  else {
    p.rise = approach(p.rise, 0, 0.6 * dt)
    p.facing = p.deskFacing
    done = p.actSeconds >= (p.act === 'good' ? GOOD_SECONDS : badSeconds)
  }

  // ล้มเร็ว (ราว 0.45 วินาที) ลุกช้า
  p.fallen = p.act === 'fall' ? approach(p.fallen, 1, 2.2 * dt) : approach(p.fallen, 0, 0.4 * dt)

  const pose = p.act in POSES ? POSES[p.act as keyof typeof POSES] : POSES.good
  p.torso = approach(p.torso, pose.torso, 30 * dt)
  p.neck = approach(p.neck, pose.neck, 40 * dt)
  p.tilt = approach(p.tilt, pose.tilt, 25 * dt)

  if (done) {
    if (p.act !== 'fall') p.scriptIndex = (p.scriptIndex + 1) % SCRIPT.length
    p.act = p.act === 'fall' ? 'good' : SCRIPT[p.scriptIndex]
    p.actSeconds = 0
  }
}

interface Vec {
  x: number
  y: number
}

/** ข้อต่อเป็นพิกเซลของ SIM_FRAME */
function jointsOf(p: SimPerson) {
  const unit = p.size * SIM_FRAME.height
  const f = p.facing
  const rad = Math.PI / 180
  const floorY = p.hipY * SIM_FRAME.height + unit * 0.75
  const at = (from: Vec, angleDeg: number, length: number): Vec => ({
    x: from.x + f * Math.sin(angleDeg * rad) * length * unit,
    y: from.y - Math.cos(angleDeg * rad) * length * unit,
  })
  const blend = (a: Vec, b: Vec, t: number): Vec => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) })

  const hip: Vec = {
    x: p.x * SIM_FRAME.width + f * 0.25 * p.fallen * unit,
    y: mix(floorY - unit * mix(0.75, 1.5, p.rise), floorY - unit * 0.1, p.fallen),
  }
  const shoulder = at(hip, mix(p.torso, 88, p.fallen), 1)
  const head = at(shoulder, mix(p.neck, 86, p.fallen), 0.5)

  const side = (sign: 1 | -1) => {
    const tilt = p.tilt * rad
    const shoulderSide: Vec = {
      x: shoulder.x + sign * Math.cos(tilt) * 0.26 * unit,
      y: shoulder.y + sign * Math.sin(tilt) * 0.26 * unit,
    }
    const hipSide: Vec = { x: hip.x + sign * 0.15 * unit, y: hip.y }
    const swing = p.rise === 1 && (p.act === 'leave' || p.act === 'return') ? Math.sin(p.walkPhase) * 0.28 * sign : 0

    const sitKnee: Vec = { x: hipSide.x + f * 0.7 * unit, y: hipSide.y + 0.06 * unit }
    const standKnee: Vec = { x: hipSide.x + swing * unit, y: hipSide.y + 0.75 * unit }
    const lieKnee: Vec = { x: hipSide.x - f * 0.6 * unit, y: hipSide.y - (sign > 0 ? 0.22 : 0.02) * unit }
    const knee = blend(blend(sitKnee, standKnee, p.rise), lieKnee, p.fallen)
    const standAnkle: Vec = { x: hipSide.x + swing * 1.6 * unit, y: floorY }
    const lieAnkle: Vec = { x: lieKnee.x - f * 0.6 * unit, y: floorY - 0.04 * unit }
    const ankle = blend(blend({ x: sitKnee.x, y: floorY }, standAnkle, p.rise), lieAnkle, p.fallen)

    // นั่ง: มืออยู่บนโต๊ะ, ยืน: แขนห้อยข้างตัว, ล้ม: แขนเหยียดไปข้างหน้า
    const elbow = blend(
      blend({ x: shoulderSide.x + f * 0.2 * unit, y: shoulderSide.y + 0.45 * unit }, { x: shoulderSide.x - swing * 0.6 * unit, y: shoulderSide.y + 0.5 * unit }, p.rise),
      { x: shoulderSide.x + f * 0.35 * unit, y: floorY - 0.12 * unit },
      p.fallen,
    )
    const wrist = blend(
      blend({ x: elbow.x + f * 0.42 * unit, y: elbow.y - 0.02 * unit }, { x: elbow.x - swing * 0.6 * unit, y: elbow.y + 0.42 * unit }, p.rise),
      { x: elbow.x + f * 0.35 * unit, y: floorY - 0.04 * unit },
      p.fallen,
    )
    return { shoulder: shoulderSide, hip: hipSide, knee, ankle, elbow, wrist }
  }

  return { unit, floorY, hip, shoulder, head, left: side(1), right: side(-1) }
}

function landmarksOf(p: SimPerson): NormalizedLandmark[] {
  const j = jointsOf(p)
  const f = p.facing
  const u = j.unit
  const near = (v: Vec, dx: number, dy: number): Vec => ({ x: v.x + dx * u, y: v.y + dy * u })
  const face = (dx: number, dy: number) => near(j.head, f * dx, dy)
  const { left: l, right: r } = j
  // ลำดับตาม BlazePose 33 จุด
  const points: Vec[] = [
    face(0.2, 0.02), // จมูก
    face(0.15, -0.05), face(0.14, -0.05), face(0.12, -0.05), // ตาซ้าย
    face(0.18, -0.05), face(0.17, -0.05), face(0.16, -0.05), // ตาขวา
    near(j.head, 0.03, 0), near(j.head, -0.03, 0), // หู
    face(0.15, 0.09), face(0.17, 0.09), // ปาก
    l.shoulder, r.shoulder, l.elbow, r.elbow, l.wrist, r.wrist,
    near(l.wrist, f * 0.08, 0.02), near(r.wrist, f * 0.08, 0.02),
    near(l.wrist, f * 0.1, 0), near(r.wrist, f * 0.1, 0),
    near(l.wrist, f * 0.06, -0.03), near(r.wrist, f * 0.06, -0.03),
    l.hip, r.hip, l.knee, r.knee, l.ankle, r.ankle,
    near(l.ankle, -f * 0.06, 0.02), near(r.ankle, -f * 0.06, 0.02),
    near(l.ankle, f * 0.16, 0.03), near(r.ankle, f * 0.16, 0.03),
  ]
  return points.map((v) => ({ x: v.x / SIM_FRAME.width, y: v.y / SIM_FRAME.height, z: 0, visibility: 1 }))
}

/** วาดห้องและคน (ไม่รวมโครงร่าง ซึ่ง CameraStage วาดทับเหมือนกล้องจริง) */
export function drawOffice(ctx: CanvasRenderingContext2D, sim: OfficeSimulator) {
  const { width, height } = SIM_FRAME
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.fillStyle = '#1b2420'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#26312b'
  ctx.fillRect(0, height * 0.4, width, height * 0.6)
  ctx.fillStyle = '#31443f'
  for (const x of [0.08, 0.39, 0.7]) ctx.fillRect(x * width, height * 0.05, width * 0.22, height * 0.17)

  // แถวหลังก่อน แถวหน้าทับ
  for (const p of [...sim.people].sort((a, b) => a.hipY - b.hipY)) {
    drawFurniture(ctx, p)
    if (isInFrame(p)) drawPerson(ctx, p)
  }
}

function drawFurniture(ctx: CanvasRenderingContext2D, p: SimPerson) {
  const u = p.size * SIM_FRAME.height
  const f = p.deskFacing
  const x = p.seatX * SIM_FRAME.width
  const seatY = p.hipY * SIM_FRAME.height + u * 0.14
  const floorY = p.hipY * SIM_FRAME.height + u * 0.75
  const line = (color: string, w: number, ...pts: [number, number][]) => {
    ctx.strokeStyle = color
    ctx.lineWidth = w * u
    ctx.beginPath()
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
    ctx.stroke()
  }
  // เก้าอี้
  line('#4b5a52', 0.08, [x - f * 0.36 * u, seatY - 0.75 * u], [x - f * 0.32 * u, seatY], [x + f * 0.28 * u, seatY])
  line('#4b5a52', 0.05, [x, seatY], [x, floorY])
  line('#4b5a52', 0.05, [x - 0.25 * u, floorY], [x + 0.25 * u, floorY])
  // โต๊ะและจอ
  const deskY = seatY - 0.42 * u
  line('#8a7256', 0.07, [x + f * 0.55 * u, deskY], [x + f * 1.3 * u, deskY])
  line('#6d5a44', 0.05, [x + f * 1.22 * u, deskY], [x + f * 1.22 * u, floorY])
  line('#0d1210', 0.06, [x + f * 1.1 * u, deskY - 0.12 * u], [x + f * 1.1 * u, deskY - 0.62 * u])
  line('#0d1210', 0.04, [x + f * 1.1 * u, deskY - 0.12 * u], [x + f * 1.1 * u, deskY])
}

function drawPerson(ctx: CanvasRenderingContext2D, p: SimPerson) {
  const j = jointsOf(p)
  const limb = (color: string, w: number, ...pts: Vec[]) => {
    ctx.strokeStyle = color
    ctx.lineWidth = w * j.unit
    ctx.beginPath()
    pts.forEach((v, i) => (i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y)))
    ctx.stroke()
  }
  const skin = '#d9a582'
  limb('#37424f', 0.2, j.right.hip, j.right.knee, j.right.ankle)
  limb(skin, 0.11, j.right.shoulder, j.right.elbow, j.right.wrist)
  limb(skin, 0.16, j.shoulder, j.head)
  ctx.fillStyle = p.color
  ctx.strokeStyle = p.color
  ctx.lineWidth = 0.18 * j.unit
  ctx.beginPath()
  ctx.moveTo(j.left.shoulder.x, j.left.shoulder.y)
  for (const v of [j.right.shoulder, j.right.hip, j.left.hip]) ctx.lineTo(v.x, v.y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  limb('#414d5c', 0.2, j.left.hip, j.left.knee, j.left.ankle)
  limb(skin, 0.11, j.left.shoulder, j.left.elbow, j.left.wrist)
  ctx.fillStyle = skin
  ctx.beginPath()
  ctx.arc(j.head.x, j.head.y, 0.23 * j.unit, 0, Math.PI * 2)
  ctx.fill()

  // ท่าที่จำลองอยู่จริง ไว้เทียบกับผลที่ระบบตรวจได้
  ctx.font = "600 32px 'Anuphan', sans-serif"
  ctx.textAlign = 'center'
  const label = ACT_LABELS[p.act]
  const w = ctx.measureText(label).width + 24
  const y = j.head.y - 0.23 * j.unit - 54
  ctx.fillStyle = 'rgb(10 15 12 / 0.8)'
  ctx.fillRect(j.head.x - w / 2, y, w, 46)
  ctx.fillStyle = '#f4f7ef'
  ctx.fillText(label, j.head.x, y + 34)
}
