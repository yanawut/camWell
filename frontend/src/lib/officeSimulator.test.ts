import { describe, expect, it } from 'vitest'
import { DEFAULT_THRESHOLDS } from '../types/posture'
import { DEFAULT_FALL_THRESHOLDS } from '../types/fall'
import { DEFAULT_BREAK_THRESHOLDS } from '../types/wellbeing'
import { clampSimPeople, MAX_SIM_PEOPLE, OfficeSimulator, SIM_FRAME } from './officeSimulator'
import { PostureEngine } from './postureEngine'

const FRAME_MS = 83

/** เดินห้องจำลองผ่าน PostureEngine ตัวจริง เหมือนที่ CameraStage ทำ */
function run(people: number, seconds: number, options: { fallAt?: number; neckThreshold?: number; frameMs?: number; backRow?: boolean } = {}) {
  const sim = new OfficeSimulator(people)
  if (options.backRow) sim.people.splice(0, 3)
  const engine = new PostureEngine('sim')
  const settings = {
    postureThresholds: { ...DEFAULT_THRESHOLDS, neckAngleThresholdDeg: options.neckThreshold ?? DEFAULT_THRESHOLDS.neckAngleThresholdDeg },
    postureBaseline: null,
    fallThresholds: DEFAULT_FALL_THRESHOLDS,
    breakThresholds: DEFAULT_BREAK_THRESHOLDS,
  }
  const started: string[] = []
  const falls: string[] = []
  const counts: number[] = []
  let open = 0
  let fallPending = options.fallAt !== undefined
  for (let t = 0; t < seconds * 1000; t += options.frameMs ?? FRAME_MS) {
    const now = 1_000_000 + t
    sim.step(now, settings.postureThresholds.sustainedMs)
    if (fallPending && t >= options.fallAt! * 1000) fallPending = !sim.triggerFall()
    const landmarks = sim.landmarks()
    const result = engine.processPoseFrame(landmarks, [], SIM_FRAME, now, settings)
    started.push(...result.startedEvents.map((e) => e.event.type))
    falls.push(...result.fallEvents.map((e) => e.event.type))
    open += result.startedEvents.length - result.endedEvents.length
    counts.push(result.people.length)
    for (const person of landmarks) expect(person).toHaveLength(33)
  }
  return { started, falls, counts, open }
}

describe('OfficeSimulator', () => {
  it('limits the number of people', () => {
    expect(clampSimPeople(0)).toBe(3)
    expect(clampSimPeople('4')).toBe(4)
    expect(clampSimPeople(99)).toBe(MAX_SIM_PEOPLE)
    expect(new OfficeSimulator(99).people).toHaveLength(MAX_SIM_PEOPLE)
  })

  it('triggers every posture alert, and nobody falls on their own', () => {
    for (let people = 1; people <= MAX_SIM_PEOPLE; people++) {
      const { started, falls } = run(people, 180)
      expect(new Set(started)).toEqual(new Set(['forward_head', 'slouching', 'leaning']))
      expect(falls).toEqual([])
    }
  })

  it('lets people leave the picture and come back', () => {
    const { counts } = run(1, 100)
    expect(counts).toContain(0)
    expect(counts.at(0)).toBe(1)
    expect(counts.lastIndexOf(1)).toBeGreaterThan(counts.indexOf(0))
  })

  it('raises one fall alert when told to, in either row', () => {
    for (let people = 1; people <= MAX_SIM_PEOPLE; people++) {
      for (const frameMs of [FRAME_MS, 150, 200]) {
        expect(run(people, 30, { fallAt: 3, frameMs }).falls).toEqual(['fall_detected'])
      }
    }
    expect(run(6, 30, { fallAt: 3, backRow: true }).falls).toEqual(['fall_detected'])
  })

  it('respects the thresholds: a loose neck limit gives no neck alert', () => {
    expect(run(1, 120, { neckThreshold: 60 }).started).not.toContain('forward_head')
  })
})
