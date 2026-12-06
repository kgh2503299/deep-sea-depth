import type { EngineInterface, Register, SessionRateLimit, Timer } from 'claude-code'

import { PREVIEW_MS, altOf, nextWeek, pickPreview, sceneSvg, viewOf, zoneOf, type Reading, type View, type Week } from './ocean'

const NAME = 'deep-sea-depth'
const ENTER_MS = 2_000 // how long a drawing keeps its transition class

// Module variables start over on a reload; session.start reloads them from $.store.
let week: Week | undefined
let five: Reading | undefined
let preview: { pct: number; until: number } | undefined
let previewTimer: Timer | undefined
let enter: { dir: 'up' | 'down'; until: number } | undefined
let lastDrawn: string | undefined // the scene last drawn, without its transition, to skip needless redraws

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

function reading(limits: readonly SessionRateLimit[], kind: string): Reading | undefined {
  const l = limits.find(x => x.kind === kind)
  return l && { pct: l.percentUsed, resetsAt: l.resetsAt }
}

// What the backdrop shows at `now`: the usage view, plus any live preview and transition.
function viewAt(now: number): View {
  const v = viewOf(week, five, now)
  const p = preview && now < preview.until && preview.pct < v.pct ? preview.pct : undefined
  const dir = enter && now < enter.until ? enter.dir : undefined
  return { ...v, previewPct: p, enter: dir }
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
  preview = undefined
  enter = { dir: 'down', until: (await $.clock.now()) + ENTER_MS }
  $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    week = storedWeek(await $.store.get('week'))
    five = storedFive(await $.store.get('five'))
    isDark = undefined
    preview = undefined
    enter = undefined
    await apply($, (await $.session.usage()).rateLimits)
    await syncTheme($)
    // Each minute, redraw only if what the scene shows changed (refill text, a reset window):
    // every redraw restarts the motion, so an unchanged scene is left alone.
    $.clock.every(60_000, () => {
      void (async () => {
        const now = await $.clock.now()
        if (sceneSvg({ ...viewAt(now), enter: undefined }) !== lastDrawn) $.ui.invalidate('ui.render')
        await syncTheme($)
      })()
    })
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await apply($, e.rateLimits)
      await syncTheme($)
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
      enter = { dir, until: now + ENTER_MS }
      previewTimer = $.clock.after(PREVIEW_MS, () => void endPreview($))
      $.ui.invalidate('ui.render')
    }
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== NAME) return next(e)
    const { Svg } = $.ui.resolve(e)
    const v = viewAt(await $.clock.now())
    lastDrawn = sceneSvg({ ...v, enter: undefined })
    return <Svg source={sceneSvg(v)} alt={altOf(v)} isInteractive />
  })
}
