import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import { altOf, nextWeek, sceneSvg, viewOf, zoneOf, type Reading, type Week } from './ocean'

const NAME = 'deep-sea-depth'

// Module variables start over on a reload; session.start reloads them from $.store.
let week: Week | undefined
let five: Reading | undefined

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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    week = storedWeek(await $.store.get('week'))
    five = storedFive(await $.store.get('five'))
    isDark = undefined
    await apply($, (await $.session.usage()).rateLimits)
    await syncTheme($)
    // Redraw each minute so the refill countdown and window resets show without a new reply.
    $.clock.every(60_000, () => {
      $.ui.invalidate('ui.render')
      void syncTheme($)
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

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== NAME) return next(e)
    const { Svg } = $.ui.resolve(e)
    const v = viewOf(week, five, await $.clock.now())
    return <Svg source={sceneSvg(v)} alt={altOf(v)} isInteractive />
  })
}
