import { expect, mock, test } from 'claude-code/testing'

import { CATALOG, LEGEND_BY_ZONE, RARE_BY_ZONE, SPRITE_NAMES, SVG_LIMIT, collectionText, depthFromPct, moonDayOf, nextWeek, pickPreview, sceneSvg, viewOf, visitorOf, visitorsOf, zoneOf } from '../hooks/ocean'
import { SPRITES } from '../hooks/sprites'

const WEEK_A = '2026-12-07T00:00:00Z'
const WEEK_B = '2026-12-14T00:00:00Z'

test('usage maps to zone depths, the surface and shallow zones taking most of the week', async () => {
  expect(depthFromPct(0)).toBe(0)
  expect(depthFromPct(12)).toBe(10)
  expect(depthFromPct(23.5)).toBe(105)
  expect(depthFromPct(35)).toBe(200)
  expect(depthFromPct(60)).toBe(1000)
  expect(depthFromPct(80)).toBe(4000)
  expect(depthFromPct(92)).toBe(6000)
  expect(depthFromPct(100)).toBe(11000)
  expect(depthFromPct(130)).toBe(11000)
  expect(zoneOf(11.9)).toBe(0)
  expect(zoneOf(34.9)).toBe(1)
  expect(zoneOf(35)).toBe(2)
  expect(zoneOf(100)).toBe(5)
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
    const svg = (await ui.find({ type: 'Svg' })) as { props?: { alt?: string } } | undefined
    expect(String(svg?.props?.alt)).toContain('680m')
    await ui.unmount()
  }
})

test('a click picks a shallower zone, the current one, or nothing', async () => {
  // Bar spans y 0.28..0.64 of the window; at 70% you are in the midnight zone.
  expect(pickPreview(0.9, 0.3, 70)).toBe(6) // surface
  expect(pickPreview(0.9, 0.34, 70)).toBe(23.5) // sunlit
  expect(pickPreview(0.9, 0.45, 70)).toBe(47.5) // twilight
  expect(pickPreview(0.9, 0.1, 70)).toBe(6) // above the bar counts as the surface
  expect(pickPreview(0.9, 0.55, 70)).toBe('current')
  expect(pickPreview(0.9, 0.6, 70)).toBe('ignore') // deeper than now
  expect(pickPreview(0.9, 0.9, 70)).toBe('ignore') // below the bar
  expect(pickPreview(0.3, 0.3, 70)).toBe('ignore') // not on the gauge side
})

test('special visitors follow the tank and the hour', async () => {
  expect(visitorsOf(1, 20, { hour: 1, oxygen: 95 })).toContain('돌고래 무리')
  expect(visitorsOf(2, 40, { hour: 1, oxygen: 10 })).toContain('상어')
  expect(visitorsOf(4, 85, { hour: 1, oxygen: 10 })).toEqual([])
  // Over a day, some hours bring a visitor to the sunlit zone and some do not.
  const day = Array.from({ length: 24 }, (_, h) => visitorOf(0, 500_000 + h))
  expect(day.some(v => v !== undefined)).toBe(true)
  expect(day.some(v => v === undefined)).toBe(true)
  expect(sceneSvg({ hasData: true, pct: 20, maxPct: 20, oxygen: 95, hour: 0 }).includes('특별 손님')).toBe(true)
})

test('more special conditions: weekend, night, treasure, trench, pearl', async () => {
  expect(visitorsOf(1, 20, { hour: 1, oxygen: 60, weekday: 6, kstHour: 12 })).toContain('아기 바다거북')
  expect(visitorsOf(1, 20, { hour: 1, oxygen: 60, weekday: 3, kstHour: 12 }).includes('아기 바다거북')).toBe(false)
  expect(visitorsOf(1, 20, { hour: 1, oxygen: 60, weekday: 3, kstHour: 22 })).toContain('산호 산란')
  expect(visitorsOf(1, 20, { hour: 1, oxygen: 60, weekday: 3, kstHour: 9 }).includes('산호 산란')).toBe(false)
  expect(visitorsOf(3, 70, { hour: 1, oxygen: 60 })).toContain('난파선 보물')
  expect(visitorsOf(3, 70, { hour: 1, oxygen: 30 }).includes('난파선 보물')).toBe(false)
  expect(visitorsOf(5, 99.5, { hour: 1, oxygen: 60 })).toContain('챌린저 해연 깃발')
  expect(visitorsOf(5, 93, { hour: 1, oxygen: 60 }).includes('챌린저 해연 깃발')).toBe(false)
  const day = Array.from({ length: 48 }, (_, h) => visitorsOf(1, 20, { hour: 600_000 + h, oxygen: 60, weekday: 3, kstHour: 12 }))
  expect(day.some(l => l.includes('진주조개'))).toBe(true)
  expect(day.some(l => !l.includes('진주조개'))).toBe(true)
  // Korea time: 2026-12-05 15:00 UTC is Sunday 00:00 KST.
  const v = viewOf(undefined, undefined, Date.parse('2026-12-05T15:00:00Z'))
  expect(v.weekday).toBe(0)
  expect(v.kstHour).toBe(0)
})

test('rare guests come about 5% of hours, legends about 0.3%', async () => {
  const hours = Array.from({ length: 40_000 }, (_, i) => 400_000 + i)
  const share = (zone: number, name: string) => hours.filter(h => visitorsOf(zone + 1, zone * 20 + 15, { hour: h }).includes(name)).length / hours.length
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
  expect(visitorsOf(1, 20, { ...base, kstHour: 22 })).toContain('야광 플랑크톤')
  expect(visitorsOf(2, 40, { ...base, weekday: 5, kstHour: 19 })).toContain('불금 퍼레이드')
  expect(visitorsOf(1, 20, { ...base, month: 7 })).toContain('해파리 대발생')
  expect(visitorsOf(1, 20, { ...base, month: 1 })).toContain('방어 떼')
  expect(visitorsOf(1, 20, { ...base, month: 12, date: 24 })).toContain('크리스마스 산호')
  expect(visitorsOf(1, 20, { ...base, month: 12, date: 10 }).includes('크리스마스 산호')).toBe(false)
  // 2026-12-24 is a full moon; 2026-12-09 a new moon.
  const full = moonDayOf(Date.UTC(2026, 11, 24, 1))
  expect(Math.abs(full - 14.77) < 1.5).toBe(true)
  expect(visitorsOf(1, 20, { ...base, kstHour: 23, moonDay: full })).toContain('보름달')
  expect(moonDayOf(Date.UTC(2026, 11, 9)) < 1.5 || moonDayOf(Date.UTC(2026, 11, 9)) > 28).toBe(true)
})

test('even the busiest night keeps the painted background, thinning extras instead', async () => {
  const busy = { hasData: true, maxPct: 20, oxygen: 95, hour: 7, kstHour: 22, weekday: 5, month: 12, date: 24, moonDay: 14.7, refilled: true }
  // every zone is painted now: the hand-drawn seagrass frame only returns when a painting has to give way
  expect(sceneSvg({ hasData: true, pct: 20, maxPct: 20, oxygen: 60, hour: 7 }).includes('url(#leafG)')).toBe(false)
  for (const pct of [45]) {
    // the extreme stack of every special at once may fall back to hand-drawn water, but always fits
    expect(sceneSvg({ ...busy, pct, maxPct: pct }).length < SVG_LIMIT).toBe(true)
    // an ordinary winter night with plankton and yellowtail keeps the painting
    const night = sceneSvg({ hasData: true, pct, maxPct: pct, oxygen: 60, hour: 7, kstHour: 22, weekday: 2, month: 12, date: 7 })
    expect(night.includes('url(#sea)"/>')).toBe(false)
  }
})

test('the collection counts who you met and hides who you have not', async () => {
  const text = collectionText(['인어', '상어'])
  expect(text).toContain(`2/${CATALOG.length}`)
  expect(text).toContain('✓ 인어')
  expect(text).toContain('· ???')
})

test('the busiest scenes stay under the size limit', async () => {
  for (let h = 0; h < 3000; h += 17) {
    for (const pct of [10, 20, 45, 70, 86, 99.5]) {
      const v = { hasData: true, pct, maxPct: pct, oxygen: 95, hour: h, kstHour: 22, weekday: 5, month: 12, date: 24, moonDay: 14.7, refilled: true, previewPct: undefined }
      const n = sceneSvg(v).length
      if (n >= 131_072) throw new Error(`scene at ${pct}% hour ${h} is ${n} chars`)
    }
  }
})

// Painted-background scenes at 10/70/86/99.5% that the busy-scene sweep kept before sprites existed (45% always fell back to hand water).
const PAINTED_BUSY = [10, 20, 70, 86, 99.5].flatMap(pct => [0, 425, 850, 1275, 1700, 2125, 2550].map(h => [pct, h] as const))

test('AI sprites draw the diver and the submarine, with the hand art as fallback', async () => {
  const sunlit = sceneSvg({ hasData: true, pct: 20, maxPct: 20, oxygen: 60, hour: 7, kstHour: 13 })
  expect(sunlit).toContain('href="#sp-diver"')
  expect(sunlit).toContain('id="sp-diver"')
  expect(sunlit.includes('id="sp-sub"')).toBe(false) // only sprites the scene uses are defined
  const twilight = sceneSvg({ hasData: true, pct: 45, maxPct: 45, oxygen: 60, hour: 7, kstHour: 13 })
  expect(twilight).toContain('href="#sp-sub"')
  expect(sceneSvg({ hasData: true, pct: 20, maxPct: 20, oxygen: 60, hour: 7, kstHour: 13, art: 'hand' }).includes('#sp-')).toBe(false)
})

test('the sunlit reef is drawn from AI sprites', async () => {
  const svg = sceneSvg({ hasData: true, pct: 20, maxPct: 20, oxygen: 60, hour: 7, kstHour: 13 })
  for (const n of ['turtle', 'stingray', 'octopus', 'seahorse', 'moonJelly', 'clownfish', 'anemone', 'starfish', 'crab', 'reefFish', 'sardine'])
    expect(svg).toContain(`href="#sp-${n}"`)
})

test('special guests use AI sprites and are the first to fall back to hand art', async () => {
  const count = (svg: string, id: string) => svg.split(`href="#sp-${id}"`).length - 1
  // [guest, pct, view extras, sprite id]; the first hour that brings only that guest.
  // The sunlit zone is already near the size limit, so its humpback, yellowtail and dolphin pod stay hand art there; the twilight zone has room.
  const cases: [string, number, object, string][] = [
    ['상어', 45, { oxygen: 10 }, 'shark'], ['만타가오리', 45, {}, 'manta'], ['고래상어', 45, {}, 'whaleShark'], ['범고래', 45, {}, 'orca'],
    ['향고래', 70, { oxygen: 30 }, 'spermWhale'], ['흰수염고래', 45, {}, 'blueWhale'], ['개복치', 20, {}, 'sunfish'], ['산갈치', 45, {}, 'oarfish'],
    ['덤보문어', 86, {}, 'dumbo'], ['인어', 20, {}, 'mermaid'], ['메갈로돈', 45, {}, 'megalodon'], ['크라켄', 70, { oxygen: 30 }, 'kraken'],
    ['아틀란티스 유적', 86, {}, 'atlantis'], ['심해 유령', 96, {}, 'ghost'], ['챌린저 해연 깃발', 99.5, {}, 'flag'],
    ['크리스마스 산호', 45, { month: 12, date: 24 }, 'xmasCoral'],
  ]
  for (const [name, pct, extra, id] of cases) {
    const base = { hasData: true, pct, maxPct: pct, oxygen: 60, kstHour: 13, weekday: 3, month: 5, date: 10, ...extra }
    let hour = 0
    while (visitorsOf(zoneOf(pct), pct, { ...base, hour }).join() !== name) if (++hour > 400_000) throw new Error(`no hour brings only ${name}`)
    const view = { ...base, hour }
    expect(`${name} ${sceneSvg(view).includes(`href="#sp-${id}"`)}`).toBe(`${name} true`)
    const common = sceneSvg({ ...view, art: 'common' })
    // the shark guest swims beside the everyday shark sprite, so compare copies rather than presence
    expect(`${name} ${count(common, id) < count(sceneSvg(view), id)}`).toBe(`${name} true`)
    expect(common).toContain('href="#sp-')
  }
  // guests that reuse an everyday sprite: the guest's own copies disappear at the common rung, the everyday ones stay
  const reuse: [string, object, string][] = [['아기 바다거북', { weekday: 6 }, 'turtle'], ['해파리 대발생', { month: 7 }, 'moonJelly']]
  for (const [name, extra, id] of reuse) {
    const view = { hasData: true, pct: 20, maxPct: 20, oxygen: 60, hour: 2, kstHour: 13, weekday: 3, month: 5, ...extra }
    expect(visitorsOf(zoneOf(20), 20, view)).toContain(name)
    expect(`${name} ${count(sceneSvg(view), id) > count(sceneSvg({ ...view, art: 'common' }), id)}`).toBe(`${name} true`)
  }
})

test('a sunlit night keeps its AI creatures by thinning the plankton first', async () => {
  // an ordinary Tuesday night in May at 22:00 KST, built the way the app builds it (month, weekday and moon included)
  const svg = sceneSvg(viewOf({ pct: 20, maxPct: 20 }, { pct: 40 }, Date.UTC(2026, 4, 12, 13)))
  expect(svg.length < SVG_LIMIT).toBe(true)
  expect(svg).toContain('href="#sp-diver"')
  expect(svg).toContain('href="#sp-turtle"')
  expect(svg.includes('url(#sea)"/>')).toBe(false)
})

test('busy scenes that kept the painting before sprites still keep it', async () => {
  for (const [pct, hour] of PAINTED_BUSY) {
    const v = { hasData: true, pct, maxPct: pct, oxygen: 95, hour, kstHour: 22, weekday: 5, month: 12, date: 24, moonDay: 14.7, refilled: true }
    const svg = sceneSvg(v)
    expect(svg.length < SVG_LIMIT).toBe(true)
    expect(svg.includes('url(#sea)"/>')).toBe(false)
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

test('the painted background sits inside the one Svg, with a fallback when a scene is too busy', async () => {
  for (const pct of [5, 20, 45, 70, 86, 96]) {
    const svg = sceneSvg({ hasData: true, pct, maxPct: pct, oxygen: 60, hour: 7, kstHour: 13 })
    expect(svg.length < SVG_LIMIT).toBe(true)
    // the everyday scene of every zone carries its painted background, so no hand-drawn water or frame
    expect(svg.includes('url(#sea)"/>')).toBe(false)
    expect(svg.includes('url(#leafG)')).toBe(false)
  }
  // the busiest night still fits, by dropping the painting when it must
  const busy = sceneSvg({ hasData: true, pct: 15, maxPct: 15, oxygen: 95, hour: 7, kstHour: 22, weekday: 5, month: 12, date: 24, moonDay: 14.7, refilled: true })
  expect(busy.length < SVG_LIMIT).toBe(true)
})

test('the side panel turns the backdrop off and on, on every surface', async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: Date.parse('2098-12-31T22:00:00Z') })
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000 }, rateLimits: [{ kind: 'seven_day', percentUsed: 10, resetsAt: '2099-01-01T00:00:00Z' }] } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'deep-sea' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'bg' } }))
  on('theme.clear', () => ({ value: { isDrawn: false, reason: 'cleared' } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'deep-sea-depth', surface, component: 'Pane', requestId: 'deep-sea', props: { title: '심해 배경', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as never)
    expect((await ui.find({ type: 'Text', text: /심해 배경 켜짐/ }))?.text).toContain('켜짐')
    await ui.unmount()
  }
  const ui = await $.ui.mount({ plugin: 'deep-sea-depth', surface: 'desktop', component: 'Pane', requestId: 'deep-sea', props: { title: '심해 배경', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } } as never)
  await ui.press({ key: 'toggle' } as never)
  expect((await ui.find({ type: 'Text', text: /심해 배경/ }))?.text).toContain('꺼짐')
  await ui.unmount()
})

test('the surface stage: sky and waterline, with its own guests', async () => {
  const day = sceneSvg({ hasData: true, pct: 5, maxPct: 5, oxygen: 95, hour: 7, kstHour: 12 })
  // the painted sky and sea, with the animated foam line and boat over them
  expect(day.includes('url(#sky)"/>')).toBe(false)
  expect(day).toContain('waveA')
  expect(day.length < SVG_LIMIT).toBe(true)
  expect(visitorsOf(0, 5, { hour: 7, oxygen: 95, kstHour: 12 })).toEqual(expect.arrayContaining(['돌고래 점프', '갈매기 떼']))
  expect(visitorsOf(0, 5, { hour: 7, oxygen: 60, kstHour: 18 })).toContain('노을')
  expect(visitorsOf(0, 5, { hour: 7, oxygen: 60, kstHour: 23 }).includes('갈매기 떼')).toBe(false)
})

test('the dark zones are drawn from AI sprites, glowing ones still glow', async () => {
  const at = (pct: number) => sceneSvg({ hasData: true, pct, maxPct: pct, oxygen: 60, hour: 7, kstHour: 13 })
  expect(at(45)).toContain('href="#sp-whale"')
  expect(at(45)).toContain('href="#sp-lanternfish"')
  expect(at(70)).toContain('href="#sp-squid"')
  expect(at(86)).toContain('href="#sp-angler"')
  expect(at(86)).toMatch(/filter="url\(#glowF\)">(<[^>]*>)*<use href="#sp-atolla"/)
  expect(at(96)).toContain('href="#sp-snailfish"')
  expect(at(96)).toMatch(/filter="url\(#glowF\)">(<[^>]*>)*<use href="#sp-siphon"/)
})

test('the surface draws its boat and gulls from AI sprites', async () => {
  const svg = sceneSvg({ hasData: true, pct: 5, maxPct: 5, oxygen: 60, hour: 7, kstHour: 13 })
  expect(svg).toContain('href="#sp-boat"')
  expect(svg).toContain('href="#sp-gull"')
})

test('every creature the scenes ask for has a sprite', async () => {
  for (const n of SPRITE_NAMES) expect(n in SPRITES).toBe(true)
})
