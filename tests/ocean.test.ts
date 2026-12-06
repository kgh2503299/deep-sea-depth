import { expect, mock, test } from 'claude-code/testing'

import { depthFromPct, nextWeek, sceneSvg, viewOf, zoneOf } from '../hooks/ocean'

const WEEK_A = '2026-12-07T00:00:00Z'
const WEEK_B = '2026-12-14T00:00:00Z'

test('usage maps to zone depths, 20% per zone', async () => {
  expect(depthFromPct(0)).toBe(0)
  expect(depthFromPct(10)).toBe(100)
  expect(depthFromPct(20)).toBe(200)
  expect(depthFromPct(40)).toBe(1000)
  expect(depthFromPct(50)).toBe(2500)
  expect(depthFromPct(100)).toBe(11000)
  expect(depthFromPct(130)).toBe(11000)
  expect(zoneOf(19.9)).toBe(0)
  expect(zoneOf(100)).toBe(4)
})

test('the weekly max keeps its peak within a week and resets with a new one', async () => {
  let w = nextWeek(undefined, { pct: 30, resetsAt: WEEK_A })
  w = nextWeek(w, { pct: 45, resetsAt: '2026-12-07T00:00:20Z' }) // drifted seconds: same week
  expect(w.maxPct).toBe(45)
  w = nextWeek(w, { pct: 10, resetsAt: WEEK_B })
  expect(w).toEqual({ pct: 10, maxPct: 10, resetsAt: WEEK_B })
})

test('expired windows read as a fresh week and a full tank', async () => {
  const after = Date.parse(WEEK_A) + 1
  const v = viewOf({ pct: 70, maxPct: 70, resetsAt: WEEK_A }, { pct: 90, resetsAt: WEEK_A }, after)
  expect(v.pct).toBe(0)
  expect(v.maxPct).toBe(0)
  expect(v.oxygen).toBe(100)
  const live = viewOf(undefined, { pct: 85, resetsAt: WEEK_A }, Date.parse(WEEK_A) - 2 * 3_600_000)
  expect(live.oxygen).toBe(15)
  expect(live.refillMs).toBe(2 * 3_600_000)
})

test('every zone draws a scene under the size limit', async () => {
  for (const pct of [0, 25, 50, 70, 95]) {
    const svg = sceneSvg({ hasData: true, pct, maxPct: pct, oxygen: 40, refillMs: 60_000 })
    expect(svg.length < 131_072).toBe(true)
    expect(svg.includes('NaN')).toBe(false)
  }
})

test('the backdrop draws on desktop and mobile from a usage reading', async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: Date.parse('2098-12-31T22:00:00Z') })
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200_000 },
      rateLimits: [
        { kind: 'seven_day', percentUsed: 50, resetsAt: '2099-01-01T00:00:00Z' },
        { kind: 'five_hour', percentUsed: 85, resetsAt: '2099-01-01T00:00:00Z' },
      ],
    },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({
      plugin: 'deep-sea-depth',
      surface,
      component: 'Backdrop',
      requestId: 'bg',
      props: { scene: 'deep-sea', plugin: 'deep-sea-depth', glass: false },
    } as never)
    const svg = await ui.find({ type: 'Svg' })
    expect(String((svg as { props?: { alt?: string } })?.props?.alt ?? JSON.stringify(svg))).toContain('2,500m')
    await ui.unmount()
  }
})
