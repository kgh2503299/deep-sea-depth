import type { EngineInterface, Register, SessionRateLimit, Timer } from 'claude-code'

import { PREVIEW_MS, altOf, collectionText, nextWeek, pickPreview, sceneSvg, tierOf, viewOf, visitorsOf, zoneOf, type Reading, type View, type Week } from './ocean'

const NAME = 'deep-sea-depth'
const ENTER_MS = 2_000 // how long a drawing keeps its transition class

// Module variables start over on a reload; session.start reloads them from $.store.
let week: Week | undefined
let five: Reading | undefined
let preview: { pct: number; until: number } | undefined
let previewTimer: Timer | undefined
let enter: { dir: 'up' | 'down'; until: number; from: number } | undefined // from: the depth shown before, for the colour crossfade
let lastDrawn: string | undefined // the scene last drawn, without its transition, to skip needless redraws
let seen: string[] = [] // every special guest met so far, kept in $.store for the /deep-sea collection
let lastOxygen: number | undefined
let refillUntil = 0
const REFILL_MS = 60_000
let lastZone: number | undefined
let lastPct = 0
let enabled = true // /deep-sea off turns the backdrop off and leaves other theme mods alone; kept across sessions

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isStr = (x: unknown): x is string | undefined => x === undefined || typeof x === 'string'

// The store is a file on disk: take only values of the shape this code writes.
function storedWeek(x: unknown): Week | undefined {
  const w = x as Partial<Week> | undefined
  return w && isNum(w.pct) && isNum(w.maxPct) && isStr(w.resetsAt) ? { pct: w.pct, maxPct: w.maxPct, resetsAt: w.resetsAt } : undefined
}
function storedFive(x: unknown): Reading | undefined {
  const f = x as Partial<Reading> | undefined
  return f && isNum(f.pct) && isStr(f.resetsAt) ? { pct: f.pct, resetsAt: f.resetsAt } : undefined
}

function storedSeen(x: unknown): string[] {
  return Array.isArray(x) ? x.filter((n): n is string => typeof n === 'string').slice(0, 200) : []
}

// Records the guests on screen; a first legend or rare guest gets a toast (UI only, never the model).
async function noteSeen($: EngineInterface, v: View) {
  const shown = v.previewPct ?? v.pct
  const fresh = visitorsOf(zoneOf(shown), shown, v).filter(n => !seen.includes(n))
  if (fresh.length === 0) return
  seen = [...seen, ...fresh]
  await $.store.set('seen', seen)
  for (const n of fresh) {
    const t = tierOf(n)
    if (t !== 'normal') $.ui.toast(`${t === 'legend' ? '★ 전설의 손님' : '◆ 희귀 손님'} ${n}을(를) 처음 만났어요! /deep-sea 로 도감을 볼 수 있어요`)
  }
}

// When the real depth crosses into another zone, sink (or rise) into it with the same transition a preview uses.
function checkZone($: EngineInterface, now: number) {
  const pct = viewOf(week, five, now).pct
  const zone = zoneOf(pct)
  if (lastZone !== undefined && zone !== lastZone && !(preview && now < preview.until)) {
    enter = { dir: zone > lastZone ? 'down' : 'up', until: now + ENTER_MS, from: lastPct }
    $.ui.invalidate('ui.render')
  }
  lastZone = zone
  lastPct = pct
}

// A jump of 30+ points in the tank means the 5-hour window reset: play the refill burst for a minute.
function checkRefill($: EngineInterface, now: number) {
  const o = viewOf(week, five, now).oxygen
  if (o !== undefined && lastOxygen !== undefined && o - lastOxygen >= 30) {
    refillUntil = now + REFILL_MS
    $.clock.after(REFILL_MS + 500, () => $.ui.invalidate('ui.render'))
    $.ui.invalidate('ui.render')
  }
  lastOxygen = o
}

function reading(limits: readonly SessionRateLimit[], kind: string): Reading | undefined {
  const l = limits.find(x => x.kind === kind)
  return l && { pct: l.percentUsed, resetsAt: l.resetsAt }
}

// What the backdrop shows at `now`: the usage view, plus any live preview and transition.
function viewAt(now: number): View {
  const v = viewOf(week, five, now)
  const p = preview && now < preview.until && preview.pct < v.pct ? preview.pct : undefined
  const live = enter && now < enter.until ? enter : undefined
  return { ...v, previewPct: p, enter: live?.dir, fromPct: live?.from, refilled: now < refillUntil }
}

async function apply($: EngineInterface, limits: readonly SessionRateLimit[]) {
  const w = reading(limits, 'seven_day')
  const f = reading(limits, 'five_hour')
  if (w) {
    week = nextWeek(week, w)
    await $.store.set('week', week)
  }
  if (f) {
    five = f
    await $.store.set('five', five)
  }
  if (w || f) $.ui.invalidate('ui.render')
}

let isDark: boolean | undefined // the mode last set, so the theme is set only when it changes

// Below the sunlit zone the scene is dark, so the app switches to dark mode to keep its text readable.
// It follows the real depth, never a preview, so a 10-second look does not flip the whole app.
async function syncTheme($: EngineInterface) {
  if (!enabled) return
  const dark = zoneOf(viewOf(week, five, await $.clock.now()).pct) >= 1
  if (dark === isDark) return
  isDark = dark
  try {
    const set = await $.theme.set({ backdrop: { scene: 'deep-sea' }, ...(dark ? { overrideColorScheme: 'dark' as const } : {}) })
    if (!set.isDrawn) $.ui.status(`심해 배경: ${set.reason}`)
  } catch (err) {
    $.ui.status(`심해 배경을 켜지 못했어요: ${err instanceof Error ? err.message : String(err)}`)
  }
}

async function endPreview($: EngineInterface) {
  if (!preview) return
  const from = preview.pct
  preview = undefined
  enter = { dir: 'down', until: (await $.clock.now()) + ENTER_MS, from }
  $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    week = storedWeek(await $.store.get('week'))
    five = storedFive(await $.store.get('five'))
    isDark = undefined
    preview = undefined
    enter = undefined
    seen = storedSeen(await $.store.get('seen'))
    lastOxygen = undefined
    refillUntil = 0
    lastZone = undefined
    enabled = (await $.store.get('enabled')) !== false
    await apply($, (await $.session.usage()).rateLimits)
    await syncTheme($)
    checkRefill($, await $.clock.now())
    checkZone($, await $.clock.now())
    await noteSeen($, viewAt(await $.clock.now()))
    // The collection; its text is for the person alone and goes in no request, so it costs no tokens.
    await $.command.register({ name: 'deep-sea', description: '심해 배경: 도감 보기 · on 켜기 · off 끄기' })
    // Each minute, redraw only if what the scene shows changed (refill text, a reset window):
    // every redraw restarts the motion, so an unchanged scene is left alone.
    $.clock.every(60_000, () => {
      void (async () => {
        const now = await $.clock.now()
        checkRefill($, now)
        checkZone($, now)
        if (sceneSvg({ ...viewAt(now), enter: undefined }) !== lastDrawn) $.ui.invalidate('ui.render')
        await syncTheme($)
        await noteSeen($, viewAt(now))
      })()
    })
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await apply($, e.rateLimits)
      await syncTheme($)
      const now = await $.clock.now()
      checkRefill($, now)
      checkZone($, now)
      await noteSeen($, viewAt(now))
    }
    return next(e)
  })

  // A click on the gauge side previews a shallower zone for 10 seconds; deeper than now is ignored.
  on('ui.pointer', async ($, e, next) => {
    const now = await $.clock.now()
    const v = viewAt(now)
    const pick = v.hasData ? pickPreview(e.x, e.y, v.pct) : 'ignore'
    if (pick === 'current') {
      previewTimer?.cancel()
      await endPreview($)
    } else if (pick !== 'ignore' && pick !== v.previewPct) {
      previewTimer?.cancel()
      const dir = v.previewPct !== undefined && pick > v.previewPct ? 'down' : 'up'
      preview = { pct: pick, until: now + PREVIEW_MS }
      enter = { dir, until: now + ENTER_MS, from: v.previewPct ?? v.pct }
      previewTimer = $.clock.after(PREVIEW_MS, () => void endPreview($))
      $.ui.invalidate('ui.render')
      await noteSeen($, viewAt(now))
    }
    return next(e)
  })

  // Every answer is for the person alone (isTextDisplayOnly): it goes in no request, so it costs no tokens.
  on('command.run', { command: 'deep-sea' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'off') {
      enabled = false
      await $.store.set('enabled', false)
      try {
        await $.theme.clear()
      } catch {
        // nothing drawn to clear
      }
      return { text: '심해 배경을 껐어요. 다른 테마 mod가 있으면 그 테마가 보여요. /deep-sea on 으로 다시 켤 수 있어요.', isTextDisplayOnly: true as const }
    }
    if (arg === 'on') {
      enabled = true
      isDark = undefined
      await $.store.set('enabled', true)
      await syncTheme($)
      return { text: '심해 배경을 켰어요.', isTextDisplayOnly: true as const }
    }
    return { text: `${collectionText(seen)}

/deep-sea off 로 끄고, /deep-sea on 으로 켜요.`, isTextDisplayOnly: true as const }
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (!enabled || (e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== NAME) return next(e)
    const { Svg } = $.ui.resolve(e)
    const v = viewAt(await $.clock.now())
    lastDrawn = sceneSvg({ ...v, enter: undefined })
    return <Svg source={sceneSvg(v)} alt={altOf(v)} isInteractive />
  })
}
