import { expect, mock, test } from 'claude-code/testing'

import { CATALOG, LEGEND_BY_ZONE, RARE_BY_ZONE, collectionText, depthFromPct, moonDayOf, nextWeek, pickPreview, sceneSvg, viewOf, visitorOf, visitorsOf, zoneOf } from '../hooks/ocean'

const WEEK_A = '2026-12-07T00:00:00Z'
const WEEK_B = '2026-12-14T00:00:00Z'

test('usage maps to zone depths, shallow zones taking most of the week', async () => {
  expect(depthFromPct(0)).toBe(0)
  expect(depthFromPct(17.5)).toBe(100)
  expect(depthFromPct(35)).toBe(200)
  expect(depthFromPct(60)).toBe(1000)
  expect(depthFromPct(80)).toBe(4000)
  expect(depthFromPct(92)).toBe(6000)
  expect(depthFromPct(100)).toBe(11000)
  expect(depthFromPct(130)).toBe(11000)
  expect(zoneOf(34.9)).toBe(0)
  expect(zoneOf(35)).toBe(1)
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
    const svg = sceneSvg({ hasData: true, pct, maxPct: pct, oxygen: 40, refillMs: 60_000, hour: 0 })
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
  on('command.register', () => ({ value: { command: 'deep-sea' } }))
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
    expect(String((svg as { props?: { alt?: string } })?.props?.alt ?? JSON.stringify(svg))).toContain('680m')
    await ui.unmount()
  }
})

test('a click picks a shallower zone, the current one, or nothing', async () => {
  // Bar spans y 0.28..0.64 of the window; at 70% you are in the midnight zone.
  expect(pickPreview(0.9, 0.3, 70)).toBe(17.5) // sunlit
  expect(pickPreview(0.9, 0.45, 70)).toBe(47.5) // twilight
  expect(pickPreview(0.9, 0.1, 70)).toBe(17.5) // above the bar counts as the surface
  expect(pickPreview(0.9, 0.55, 70)).toBe('current')
  expect(pickPreview(0.9, 0.6, 70)).toBe('ignore') // deeper than now
  expect(pickPreview(0.9, 0.9, 70)).toBe('ignore') // below the bar
  expect(pickPreview(0.3, 0.3, 70)).toBe('ignore') // not on the gauge side
})

test('special visitors follow the tank and the hour', async () => {
  expect(visitorsOf(0, 10, { hour: 1, oxygen: 95 })).toContain('돌고래 무리')
  expect(visitorsOf(1, 40, { hour: 1, oxygen: 10 })).toContain('상어')
  expect(visitorsOf(3, 85, { hour: 1, oxygen: 10 })).toEqual([])
  // Over a day, some hours bring a visitor to the sunlit zone and some do not.
  const day = Array.from({ length: 24 }, (_, h) => visitorOf(0, 500_000 + h))
  expect(day.some(v => v !== undefined)).toBe(true)
  expect(day.some(v => v === undefined)).toBe(true)
  expect(sceneSvg({ hasData: true, pct: 10, maxPct: 10, oxygen: 95, hour: 0 }).includes('특별 손님')).toBe(true)
})

test('more special conditions: weekend, night, treasure, trench, pearl', async () => {
  expect(visitorsOf(0, 10, { hour: 1, oxygen: 60, weekday: 6, kstHour: 12 })).toContain('아기 바다거북')
  expect(visitorsOf(0, 10, { hour: 1, oxygen: 60, weekday: 3, kstHour: 12 }).includes('아기 바다거북')).toBe(false)
  expect(visitorsOf(0, 10, { hour: 1, oxygen: 60, weekday: 3, kstHour: 22 })).toContain('산호 산란')
  expect(visitorsOf(0, 10, { hour: 1, oxygen: 60, weekday: 3, kstHour: 9 }).includes('산호 산란')).toBe(false)
  expect(visitorsOf(2, 70, { hour: 1, oxygen: 60 })).toContain('난파선 보물')
  expect(visitorsOf(2, 70, { hour: 1, oxygen: 30 }).includes('난파선 보물')).toBe(false)
  expect(visitorsOf(4, 99.5, { hour: 1, oxygen: 60 })).toContain('챌린저 해연 깃발')
  expect(visitorsOf(4, 93, { hour: 1, oxygen: 60 }).includes('챌린저 해연 깃발')).toBe(false)
  const day = Array.from({ length: 48 }, (_, h) => visitorsOf(0, 10, { hour: 600_000 + h, oxygen: 60, weekday: 3, kstHour: 12 }))
  expect(day.some(l => l.includes('진주조개'))).toBe(true)
  expect(day.some(l => !l.includes('진주조개'))).toBe(true)
  // Korea time: 2026-12-05 15:00 UTC is Sunday 00:00 KST.
  const v = viewOf(undefined, undefined, Date.parse('2026-12-05T15:00:00Z'))
  expect(v.weekday).toBe(0)
  expect(v.kstHour).toBe(0)
})

test('rare guests come about 5% of hours, legends about 0.3%', async () => {
  const hours = Array.from({ length: 40_000 }, (_, i) => 400_000 + i)
  const share = (zone: number, name: string) => hours.filter(h => visitorsOf(zone, zone * 20 + 1, { hour: h }).includes(name)).length / hours.length
  for (const [zone, names] of RARE_BY_ZONE.entries()) for (const n of names) {
    const p = share(zone, n)
    expect(p > 0.035 && p < 0.065).toBe(true)
  }
  for (const [zone, n] of LEGEND_BY_ZONE.entries()) {
    const p = share(zone, n)
    expect(p > 0.0012 && p < 0.005).toBe(true)
  }
})

test('calendar and moon guests', async () => {
  const base = { hour: 1, oxygen: 60 }
  expect(visitorsOf(0, 10, { ...base, kstHour: 22 })).toContain('야광 플랑크톤')
  expect(visitorsOf(1, 40, { ...base, weekday: 5, kstHour: 19 })).toContain('불금 퍼레이드')
  expect(visitorsOf(0, 10, { ...base, month: 7 })).toContain('해파리 대발생')
  expect(visitorsOf(0, 10, { ...base, month: 1 })).toContain('방어 떼')
  expect(visitorsOf(0, 10, { ...base, month: 12, date: 24 })).toContain('크리스마스 산호')
  expect(visitorsOf(0, 10, { ...base, month: 12, date: 10 }).includes('크리스마스 산호')).toBe(false)
  // 2026-12-24 is a full moon; 2026-12-09 a new moon.
  const full = moonDayOf(Date.UTC(2026, 11, 24, 1))
  expect(Math.abs(full - 14.77) < 1.5).toBe(true)
  expect(visitorsOf(0, 10, { ...base, kstHour: 23, moonDay: full })).toContain('보름달')
  expect(moonDayOf(Date.UTC(2026, 11, 9)) < 1.5 || moonDayOf(Date.UTC(2026, 11, 9)) > 28).toBe(true)
})

test('the foreground follows the light: plants only in the sunlit zone', async () => {
  const at = (pct: number) => sceneSvg({ hasData: true, pct, maxPct: pct, oxygen: 60, hour: 7 })
  expect(at(10).includes('leafG')).toBe(true)
  expect(at(10).includes('url(#leafG)')).toBe(true)
  expect(at(45).includes('url(#leafG)')).toBe(false)
  expect(at(70).includes('url(#leafG)')).toBe(false)
  expect(at(96).includes('url(#leafG)')).toBe(false)
})

test('the collection counts who you met and hides who you have not', async () => {
  const text = collectionText(['인어', '상어'])
  expect(text).toContain(`2/${CATALOG.length}`)
  expect(text).toContain('✓ 인어')
  expect(text).toContain('· ???')
})

test('the busiest scenes stay under the size limit', async () => {
  for (let h = 0; h < 3000; h++) {
    for (const pct of [10, 45, 70, 86, 99.5]) {
      const v = { hasData: true, pct, maxPct: pct, oxygen: 95, hour: h, kstHour: 22, weekday: 5, month: 12, date: 24, moonDay: 14.7, refilled: true, previewPct: undefined }
      const n = sceneSvg(v).length
      if (n >= 131_072) throw new Error(`scene at ${pct}% hour ${h} is ${n} chars`)
    }
  }
})

test('a zone change crossfades the old water and slides the new scene in', async () => {
  const svg = sceneSvg({ hasData: true, pct: 40, maxPct: 40, oxygen: 60, hour: 1, enter: 'down', fromPct: 30 })
  expect(svg).toContain('seaFrom')
  expect(svg).toContain('enDown')
  expect(sceneSvg({ hasData: true, pct: 40, maxPct: 40, oxygen: 60, hour: 1 }).includes('seaFrom')).toBe(false)
})

test('/deep-sea off and on answer without reaching the model', async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: Date.parse('2098-12-31T22:00:00Z') })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [] } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'deep-sea' } }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'bg' } }))
  on('theme.clear', () => ({ value: { isDrawn: false, reason: 'cleared' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const off = await $.command.run({ command: 'deep-sea', args: 'off' } as never)
  expect(String((off as { text?: string }).text)).toContain('껐어요')
  expect((off as { isTextDisplayOnly?: boolean }).isTextDisplayOnly).toBe(true)
  const book = await $.command.run({ command: 'deep-sea', args: '' } as never)
  expect(String((book as { text?: string }).text)).toContain('심해 도감')
})
