// Pure logic and the SVG scene: no `$` here, so tests can call it directly.

import { BACKGROUNDS } from './backgrounds'
import { SPRITES } from './sprites'

export type Reading = { pct: number; resetsAt?: string }
export type Week = { pct: number; maxPct: number; resetsAt?: string }
// Which pictures may be AI sprites: all of them, only the common ones, or none (hand-drawn art everywhere).
export type Art = 'all' | 'common' | 'hand'
export type View = {
  hasData: boolean
  pct: number // weekly usage, 0..100
  maxPct: number // highest weekly usage seen this week
  oxygen?: number // 5-hour window left, 0..100; undefined when unknown
  refillMs?: number // until the 5-hour window resets
  previewPct?: number // a shallower depth the person clicked to look at; the scene shows it
  enter?: 'up' | 'down' // play the ascend / descend transition in this drawing
  fromPct?: number // with enter: the depth shown before, whose water fades out over the new one
  hour: number // hours since the epoch: picks this hour's special visitor
  kstHour?: number // 0..23 in Korea time (UTC+9): night conditions
  weekday?: number // 0 = Sunday, in Korea time: weekend conditions
  month?: number // 1..12, Korea time: seasonal guests
  date?: number // day of the month, Korea time
  moonDay?: number // days since the last new moon, 0..29.5
  refilled?: boolean // the 5-hour tank just refilled: play the refill burst
  lite?: boolean // thin out decorative extras so the painted background still fits
  art?: Art // undefined means 'all'
  backdrop?: boolean // a painted background layer is drawn under this scene: leave out the water, floor and frame
}

export const PREVIEW_MS = 10_000

// The gauge bar spans y 280..640 of the 1000-unit scene (hud svg at y=100, scale .8, bar 225..675).
// A click reports only fractions of the window, so this assumes no crop and snaps to a whole zone.
const BAR_TOP = 0.28
const BAR_LEN = 0.36

/**
 * What a click on the backdrop asks for: 'ignore' (not on the gauge side, or deeper than now),
 * 'current' (the zone you are in), or the zone-middle pct of a shallower zone to preview.
 */
export function pickPreview(x: number, y: number, currentPct: number): number | 'current' | 'ignore' {
  if (x < 0.6) return 'ignore'
  const pct = ((y - BAR_TOP) / BAR_LEN) * 100
  if (pct > 100) return 'ignore'
  const zone = zoneOf(pct)
  const now = zoneOf(currentPct)
  if (zone > now) return 'ignore'
  return zone === now ? 'current' : zoneMid(zone)
}

// Depths are the real zone bounds. The shallow, familiar zones get most of the week:
// surface 0-12% (0-10 m, sky above the waterline), sunlit 12-35%, twilight 35-60%, midnight 60-80%,
// abyss 80-92%, hadal 92-100%. Zone 0 is the surface; the sea zones are 1..5.
const BOUNDS = [0, 10, 200, 1000, 4000, 6000, 11000]
export const ZONE_PCT = [0, 12, 35, 60, 80, 92, 100]
export const ZONES = ['수면', '햇빛층', '박명층', '자정층', '심해층', '초심해층']
// Water colours [top, bottom] at each zone bound in ZONE_PCT.
const WATER: [string, string][] = [
  ['#6cc3d6', '#2a8fa3'],
  ['#3f9fae', '#0f5662'],
  ['#16607a', '#0a3448'],
  ['#0b3a5c', '#05203c'],
  ['#061a33', '#030d1e'],
  ['#030b18', '#01050b'],
  ['#01060d', '#000000'],
]

const HOUR = 3_600_000
const at = <T>(xs: readonly T[], i: number): T => xs[Math.max(0, Math.min(xs.length - 1, i))] as T

export const clampPct = (p: number) => Math.min(100, Math.max(0, Number.isFinite(p) ? p : 0))
export function zoneOf(pct: number): number {
  const p = clampPct(pct)
  let i = 0
  while (i < ZONES.length - 1 && p >= at(ZONE_PCT, i + 1)) i++
  return i
}

// How far through its zone a pct is, 0..1.
function zoneT(p: number, i: number): number {
  const lo = at(ZONE_PCT, i)
  return (p - lo) / (at(ZONE_PCT, i + 1) - lo)
}

export const zoneMid = (i: number) => (at(ZONE_PCT, i) + at(ZONE_PCT, i + 1)) / 2

export function depthFromPct(pct: number): number {
  const p = clampPct(pct)
  const i = zoneOf(p)
  const lo = at(BOUNDS, i)
  return Math.round(lo + (at(BOUNDS, i + 1) - lo) * zoneT(p, i))
}

// resetsAt can drift by seconds between responses, so an hour's slack counts as the same window.
const sameWindow = (a?: string, b?: string) =>
  a === b || (a !== undefined && b !== undefined && Math.abs(Date.parse(a) - Date.parse(b)) < HOUR)

export function nextWeek(prev: Week | undefined, r: Reading): Week {
  const pct = clampPct(r.pct)
  const maxPct = prev && sameWindow(prev.resetsAt, r.resetsAt) ? Math.max(prev.maxPct, pct) : pct
  return { pct, maxPct, resetsAt: r.resetsAt }
}

const expired = (resetsAt: string | undefined, now: number) =>
  resetsAt !== undefined && Date.parse(resetsAt) <= now

export function viewOf(week: Week | undefined, five: Reading | undefined, now: number): View {
  const weekOver = expired(week?.resetsAt, now)
  const fiveOver = expired(five?.resetsAt, now)
  const refillMs = five?.resetsAt && !fiveOver ? Date.parse(five.resetsAt) - now : undefined
  return {
    hasData: week !== undefined || five !== undefined,
    pct: week && !weekOver ? week.pct : 0,
    maxPct: week && !weekOver ? week.maxPct : 0,
    oxygen: five === undefined ? undefined : fiveOver ? 100 : 100 - clampPct(five.pct),
    refillMs,
    hour: Math.floor(now / HOUR),
    kstHour: new Date(now + 9 * HOUR).getUTCHours(),
    weekday: new Date(now + 9 * HOUR).getUTCDay(),
    month: new Date(now + 9 * HOUR).getUTCMonth() + 1,
    date: new Date(now + 9 * HOUR).getUTCDate(),
    moonDay: moonDayOf(now),
  }
}

/** The painted background of a zone (Flow picture traced with vtracer), nested to fill the 1600x1000 scene. */
export function backgroundLayer(zone: number): string {
  const b = at(BACKGROUNDS, zone)
  const stops = b.stops.map((c, i) => `<stop offset="${b.offsets?.[i] ?? i / (b.stops.length - 1)}" stop-color="${c}"/>`).join('')
  return (
    `<linearGradient id="bgW" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient><rect width="1600" height="1000" fill="url(#bgW)"/>` +
    `<svg x="0" y="0" width="1600" height="1000" viewBox="0 0 ${b.w} ${b.h}" preserveAspectRatio="xMidYMid slice">${b.body}</svg>`
  )
}

export const SVG_LIMIT = 131_072

// Mean synodic month from a known new moon (2000-01-06 18:14 UTC): accurate to within a day.
const DAY = 86_400_000
const SYNODIC = 29.530588853 * DAY
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14)
export const moonDayOf = (now: number) => ((((now - NEW_MOON) % SYNODIC) + SYNODIC) % SYNODIC) / DAY

export const meters = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}m`

// Coarse on purpose: the scene redraws only when its text changes, and a redraw restarts every motion.
export function refillText(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000))
  if (min < 60) return `${Math.max(5, Math.ceil(min / 5) * 5)}분 이내`
  const tens = Math.ceil(min / 10) * 10
  const h = Math.floor(tens / 60)
  const m = tens % 60
  return m === 0 ? `약 ${h}시간 뒤` : `약 ${h}시간 ${m}분 뒤`
}

export function altOf(v: View): string {
  if (!v.hasData) return '바다 수면 배경, 사용량 정보 없음'
  const o =
    (v.oxygen === undefined ? '' : `, 산소 ${Math.round(v.oxygen)}%`) +
    (v.previewPct === undefined ? '' : `, ${ZONES[zoneOf(v.previewPct)]} 미리보기 중`)
  return `바다 배경: 수심 ${meters(depthFromPct(v.pct))} ${ZONES[zoneOf(v.pct)]}, 이번 주 최대 ${meters(depthFromPct(v.maxPct))}${o}`
}

// ---------- colours ----------

const hex = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
const mix = (a: string, b: string, t: number) => {
  const x = hex(a)
  const y = hex(b)
  return `#${x.map((v, i) => Math.round(v + ((y[i] ?? v) - v) * t).toString(16).padStart(2, '0')).join('')}`
}
function water(pct: number): [string, string] {
  const p = clampPct(pct)
  const i = zoneOf(p)
  const t = zoneT(p, i)
  const a = at(WATER, i)
  const b = at(WATER, i + 1)
  return [mix(a[0], b[0], t), mix(a[1], b[1], t)]
}

// Deterministic scatter so the scene does not jump on each redraw.
function scatter(n: number, seed: number): [number, number, number][] {
  let s = seed
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  return Array.from({ length: n }, () => [r() * 1600, r() * 1000, r()])
}

// ---------- creatures (all face right; flip with scale(-1 1)) ----------

const g = (x: number, y: number, s: number, body: string, cls = '', flip = false) =>
  `<g transform="translate(${x} ${y})"><g class="${cls}"><g transform="scale(${flip ? -s : s} ${s})">${body}</g></g></g>`

const fishBody = (c: string) =>
  `<path d="M-26 0L-46-13L-46 13Z" fill="${c}" opacity=".85"/><path d="M-8-11Q4-24 16-10" fill="${c}" opacity=".75"/>` +
  `<ellipse rx="30" ry="13" fill="${c}"/><ellipse rx="30" ry="13" fill="url(#shade)"/>` +
  `<path d="M8-10Q12 0 8 10" stroke="#000000" stroke-opacity=".18" stroke-width="2" fill="none"/>` +
  `<circle cx="17" cy="-3" r="2.6" fill="#012"/><circle cx="17.8" cy="-3.8" r=".9" fill="#ffffff"/>`

// Fish are drawn many times (schools, shoals, parades): each colour is defined once and placed with <use>,
// which keeps a busy scene small enough to carry the painted background.
const FISH_COLOURS: string[] = []
const fish = (c: string) => {
  let i = FISH_COLOURS.indexOf(c)
  if (i < 0) i = FISH_COLOURS.push(c) - 1
  return `<use href="#fs${i}"/>`
}
const fishDefs = (scene: string) =>
  FISH_COLOURS.map((c, i) => (scene.includes(`#fs${i}"`) ? `<g id="fs${i}">${fishBody(c)}</g>` : '')).join('')

// An AI sprite is defined once (centred on the origin so g()'s turn and flip match the hand art) and placed with <use>.
// width is in hand-art units; the hand art comes back when the sprite is missing or the ladder asks for it.
const sprite = (v: View, name: string, width: number, hand: string, special = false) => {
  const sp = SPRITES[name]
  if (!sp || v.art === 'hand' || (special && v.art === 'common')) return hand
  return `<use href="#sp-${name}" transform="scale(${width / sp.w})"/>`
}
// Every sprite id the scenes can ask for (a test checks each is in SPRITES; keep in step with the sprite()/seated() calls).
export const SPRITE_NAMES = ['anemone', 'angler', 'atlantis', 'atolla', 'blueWhale', 'boat', 'chestClosed', 'chestOpen', 'clamClosed', 'clamOpen', 'clownfish', 'combJelly', 'crab', 'diver', 'dolphin', 'dumbo', 'flag', 'ghost', 'gull', 'humpback', 'jellyPink', 'jellyPurple', 'jellyTeal', 'kraken', 'lanternfish', 'manta', 'megalodon', 'mermaid', 'moonJelly', 'oarfish', 'octopus', 'orca', 'reefFish', 'sardine', 'seahorse', 'shark', 'siphon', 'snailfish', 'spermWhale', 'squid', 'starfish', 'stingray', 'sub', 'sunfish', 'turtle', 'vent', 'whale', 'whaleShark', 'wreck', 'xmasCoral', 'yellowtail']
// A guest standing on the floor: the sprite is centred, so its centre sits half its height above `floor`,
// and the hand art (which stands on its origin) is shifted down by the same half height; both rungs rest on the floor.
const seated = (v: View, name: string, width: number, hand: string, x: number, floor: number, s: number) => {
  const half = ((SPRITES[name] ? (SPRITES[name].h * width) / SPRITES[name].w : 0) / 2)
  return g(x, floor - half * s, s, sprite(v, name, width, `<g transform="translate(0 ${half.toFixed(1)})">${hand}</g>`, true))
}
const spriteDefs = (scene: string) => {
  const used = new Set([...scene.matchAll(/#sp-([A-Za-z]+)"/g)].map(m => m[1]))
  return Object.entries(SPRITES)
    .map(([name, { w, h, body }]) => (used.has(name) ? `<g id="sp-${name}"><g transform="translate(${-w / 2} ${-h / 2})">${body}</g></g>` : ''))
    .join('')
}

const turtle =
  `<ellipse cx="62" rx="13" ry="10" fill="#79b57d"/><ellipse cx="20" cy="-30" rx="26" ry="9" fill="#79b57d" transform="rotate(-25 20 -30)"/>` +
  `<ellipse cx="20" cy="30" rx="26" ry="9" fill="#79b57d" transform="rotate(25 20 30)"/><ellipse cx="-40" cy="-18" rx="14" ry="6" fill="#79b57d"/>` +
  `<ellipse cx="-40" cy="18" rx="14" ry="6" fill="#79b57d"/><ellipse rx="52" ry="32" fill="#3f7a4c"/><ellipse rx="52" ry="32" fill="url(#shade)"/>` +
  `<path d="M-30 0H30M-15-24L-15 24M15-24L15 24" stroke="#2c5a37" stroke-width="3"/><circle cx="68" cy="-3" r="2.4" fill="#012"/>`

const diver =
  `<path d="M-60-6L-118-20M-60 6L-118 18" stroke="#1d2b3a" stroke-width="14" stroke-linecap="round"/>` +
  `<path d="M-116-20L-150-38L-142-8ZM-116 18L-150 4L-142 34Z" fill="#f5c84b"/>` +
  `<rect x="-62" y="-15" width="96" height="30" rx="15" fill="#1d2b3a"/><rect x="-50" y="-32" width="62" height="17" rx="8" fill="#f2a93b"/>` +
  `<path d="M20 8L60 26" stroke="#1d2b3a" stroke-width="10" stroke-linecap="round"/>` +
  `<circle cx="46" cy="-2" r="16" fill="#1d2b3a"/><rect x="48" y="-11" width="15" height="11" rx="3" fill="#9fe7ff"/>`

const shark =
  `<path d="M-112 0L-162-46L-142 0L-162 40Z" fill="#5f7385"/><path d="M-10-26L12-72L32-28Z" fill="#5f7385"/>` +
  `<path d="M-120 0C-80-30 40-34 110-6L132 0L110 8C40 26-80 22-120 0Z" fill="#6b8193"/><path d="M-120 0C-80-30 40-34 110-6L132 0L110 8C40 26-80 22-120 0Z" fill="url(#shade)"/>` +
  `<path d="M-90 8C-30 22 50 22 108 6C50 14-30 14-90 8Z" fill="#c8d6df"/><path d="M10 14L-6 52L34 16Z" fill="#5f7385"/>` +
  `<path d="M70-6v12M78-7v12M86-7v11" stroke="#46586a" stroke-width="2"/><circle cx="96" cy="-6" r="3" fill="#0b1520"/>`

const whale =
  `<path d="M-290 0L-380-62L-352 0L-380 60Z" fill="#284766"/>` +
  `<path d="M-300 0C-240-90 120-112 280-22C304 0 292 32 252 42C100 82-200 72-300 0Z" fill="#2f5277"/><path d="M-300 0C-240-90 120-112 280-22C304 0 292 32 252 42C100 82-200 72-300 0Z" fill="url(#shade)"/>` +
  `<path d="M-200 30C-60 70 120 66 250 40" stroke="#9fb9d1" stroke-width="3" fill="none" opacity=".5"/>` +
  `<path d="M-180 42C-60 74 110 70 230 50" stroke="#9fb9d1" stroke-width="3" fill="none" opacity=".4"/>` +
  `<path d="M60 40L0 112L104 52Z" fill="#284766"/><circle cx="200" cy="10" r="5" fill="#0b1520"/>`

const subBeam = `<path d="M140-10L560-130L560 130L140 10Z" fill="#fff6c2" opacity=".14"/>`
const sub = (lit: boolean) =>
  `<ellipse cx="-152" rx="10" ry="30" fill="#7b6a2a"/><rect x="-146" y="-6" width="12" height="12" fill="#7b6a2a"/>` +
  `<rect x="-140" y="-40" width="280" height="80" rx="40" fill="url(#hullG)"/><rect x="-30" y="-82" width="72" height="46" rx="10" fill="#e0ae1c"/>` +
  `<path d="M20-82V-104H40" stroke="#9c8a3c" stroke-width="5" fill="none"/>` +
  [-70, -10, 50].map(x => `<circle cx="${x}" r="13" fill="${lit ? '#fff2a8' : '#bfe9ff'}" stroke="#a37c12" stroke-width="4"/>`).join('') +
  `<circle cx="138" r="7" fill="#fff6c2"/>`

const wreck =
  `<path d="M0 0L430-34L392 64L46 84Z" fill="#2b2620" stroke="#4a4035" stroke-width="4"/>` +
  `<path d="M120-10L110-180M260-22L262-200M110-150L190-158" stroke="#3a3229" stroke-width="9"/>` +
  [80, 150, 220, 290, 350].map((x, i) => `<circle cx="${x}" cy="${22 - i * 4}" r="8" fill="#14110d"/>`).join('') +
  `<path d="M40 84Q60 40 50 10M330 50Q350 0 340-20" stroke="#2f5a3a" stroke-width="5" fill="none"/>`

const squid =
  [-30, -16, -4, 8, 20, 32].map(
    (y, i) => `<path d="M0 ${y / 3}Q-80 ${y + (i % 2 ? 30 : -30)} -${150 + i * 14} ${y * 1.6}" stroke="#a5484a" stroke-width="${i < 2 ? 5 : 7}" fill="none" stroke-linecap="round"/>`,
  ).join('') +
  `<path d="M0 0C40-26 130-24 200 0C130 24 40 26 0 0Z" fill="#b8575a"/><path d="M0 0C40-26 130-24 200 0C130 24 40 26 0 0Z" fill="url(#shade)"/><path d="M200 0L236-26L232 26Z" fill="#b8575a"/>` +
  `<circle cx="22" cy="-6" r="9" fill="#f6e7b0"/><circle cx="24" cy="-6" r="4" fill="#111"/>`

const angler =
  `<path d="M40-40Q90-110 130-60" stroke="#3a2f26" stroke-width="4" fill="none"/>` +
  `<g class="glow" filter="url(#glowF)"><circle cx="132" cy="-58" r="22" fill="#7ff6ff" opacity=".25"/><circle cx="132" cy="-58" r="9" fill="#cffcff"/></g>` +
  `<path d="M-90 0L-140-34L-128 0L-140 34Z" fill="#2a211b"/>` +
  `<path d="M-100 0C-90-60 40-74 90-20L60 6L96 30C40 70-90 56-100 0Z" fill="#33281f"/>` +
  `<path d="M60 6L96 30L90-20Z" fill="#100b08"/>` +
  [66, 74, 82].map(x => `<path d="M${x} ${-14 + (x - 66) / 2}l4 10l4-10Z" fill="#f2efe6"/>`).join('') +
  `<circle cx="40" cy="-24" r="6" fill="#d9f7ff"/>`

const jellyHand = (c: string) =>
  [-28, -12, 4, 20].map(x => `<path d="M${x} 0q10 30 0 60t0 60" stroke="${c}" stroke-width="3" fill="none" opacity=".6"/>`).join('') +
  `<path d="M-46 0C-46-60 46-60 46 0Q23 10 0 0Q-23 10-46 0Z" fill="${c}" opacity=".55"/><path d="M-46 0C-46-60 46-60 46 0Q23 10 0 0Q-23 10-46 0Z" fill="url(#shade)"/>`

// The glow filter stays outside, on the sprite or the hand art alike.
const jelly = (v: View, c: string) =>
  `<g class="glow" filter="url(#glowF)">${sprite(v, c === '#b98cff' ? 'jellyPurple' : c === '#6ff0e0' ? 'jellyTeal' : 'jellyPink', 170, jellyHand(c))}</g>`

const snailfish =
  `<path d="M0 0C24-20 64-16 76 0C64 12 24 18 0 0Z" fill="#f2c4cf" opacity=".85"/>` +
  `<path d="M0 0Q-40-10-80 6Q-40 8 0 0Z" fill="#f2c4cf" opacity=".6"/><circle cx="62" cy="-3" r="3" fill="#3a1a22"/>`

const coral =
  `<path d="M0 0V-70M0-40L-26-74M0-30L24-62" stroke="#ff7a7a" stroke-width="10" stroke-linecap="round" fill="none"/>` +
  `<path d="M60 0V-50M60-30L80-60" stroke="#ffb35c" stroke-width="12" stroke-linecap="round" fill="none"/>` +
  `<ellipse cx="-50" cy="-12" rx="26" ry="16" fill="#c86bd6"/>`

const bubbles = (x: number, y: number, n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `<circle class="bub" style="animation-delay:-${i * 1.1}s" cx="${x + (i % 2 ? 8 : -6)}" cy="${y - i * 40}" r="${4 + (i % 3) * 2}" fill="none" stroke="#e6fbff" stroke-width="2" opacity=".85"/>`,
  ).join('')

// ---------- reference-based additions ----------

// Caustics (after shadcn's caustics background): a wavy cell pattern in two layers drifting
// against each other, brighter where they cross.
const CAUSTICS_DEFS =
  `<pattern id="cau" width="180" height="120" patternUnits="userSpaceOnUse">` +
  `<path d="M0 60Q45 22 90 60T180 60M0 0Q45 38 90 0T180 0M0 120Q45 82 90 120T180 120M45 0Q22 30 45 60T45 120M135 0Q158 30 135 60T135 120" stroke="#ffffff" stroke-width="3" fill="none"/></pattern>`
const caustics =
  `<g mask="url(#rayM)"><rect class="cauA" x="-200" y="-200" width="2000" height="1400" fill="url(#cau)" opacity=".055"/>` +
  `<g transform="scale(1.35) rotate(8)"><rect class="cauB" x="-300" y="-300" width="2000" height="1400" fill="url(#cau)" opacity=".045"/></g></g>`

// Lanternfish: counter-illumination, a row of belly lights that hides the silhouette from below (NOAA).
const lantern =
  `<ellipse rx="22" ry="8" fill="#1f3550"/><path d="M-18 0L-32-9L-32 9Z" fill="#1f3550"/>` +
  `<g filter="url(#glowF)">${[-11, -4, 3, 10].map(x => `<circle cx="${x}" cy="6" r="1.8" fill="#8ff7ff"/>`).join('')}</g>` +
  `<circle cx="14" cy="-2" r="2.2" fill="#cdefff"/>`

// Comb jelly: rows of beating cilia scatter light into moving rainbow bands, not bioluminescence (NOAA).
const combJelly =
  `<ellipse rx="34" ry="52" fill="#cfe9ff" opacity=".16" stroke="#cfe9ff" stroke-opacity=".45" stroke-width="2"/>` +
  ['#ff6b6b', '#ffd93d', '#6bff95', '#4dd2ff', '#b36bff', '#ff6bd6']
    .map((c, i) => {
      const x = -24 + i * 9.6
      return `<path class="comb" style="animation-delay:-${(i * 0.4).toFixed(1)}s" d="M${x.toFixed(1)}-46Q${(x * 1.3).toFixed(1)} 0 ${x.toFixed(1)} 46" stroke="${c}" stroke-width="3" stroke-dasharray="6 10" fill="none" opacity=".9"/>`
    })
    .join('')

// Black smoker with tube worms: mineral-black plume over a hot chimney (WHOI, NOAA vent fact sheet).
const vent =
  `<circle cx="0" cy="-160" r="60" fill="#ff7a2e" opacity=".12"/>` +
  `<g filter="url(#bFar)">${[0, 1, 2, 3].map(i => `<circle class="smoke" style="animation-delay:-${i * 2}s" cx="0" cy="-190" r="24" fill="#3a332c" opacity=".45"/>`).join('')}</g>` +
  `<path d="M-42 0L-22-150L22-150L42 0Z" fill="#1b1612"/><path d="M-22-150L-14-188L14-188L22-150Z" fill="#2a221b"/>` +
  `<path d="M-30-60L30-70M-26-110L24-118" stroke="#3a2e24" stroke-width="4"/>` +
  [-95, -78, -62, 62, 78, 96]
    .map(
      (x, i) =>
        `<g transform="translate(${x} 0)"><g class="sway" style="animation-delay:-${(i * 0.7).toFixed(1)}s">` +
        `<path d="M0 0V-${60 + (i % 3) * 14}" stroke="#ece5d2" stroke-width="7" stroke-linecap="round"/>` +
        `<ellipse cx="0" cy="-${68 + (i % 3) * 14}" rx="8" ry="12" fill="#d8323c"/></g></g>`,
    )
    .join('')

// Atolla jellyfish: a "burglar alarm" of lights chasing round its rim (Widder's e-jelly lure, NOAA).
const atollaBody =
  `<ellipse rx="40" ry="15" fill="#5a0f1c" opacity=".9"/><ellipse cy="-6" rx="22" ry="10" fill="#7a1a2a"/>` +
  Array.from({ length: 12 }, (_, i) => {
    const a = (i * 30 * Math.PI) / 180
    return `<circle class="chase" style="animation-delay:-${(i * 0.25).toFixed(2)}s" cx="${(Math.cos(a) * 54).toFixed(1)}" cy="${(Math.sin(a) * 20).toFixed(1)}" r="3.5" fill="#7fd8ff" opacity=".3"/>`
  }).join('')

// Siphonophore: a long colonial chain whose lights ripple along it.
const siphonBody =
  `<path d="M0 0${Array.from({ length: 22 }, (_, i) => `L${i * 26} ${(Math.sin(i / 3) * 18).toFixed(1)}`).join('')}" stroke="#9ff3ff" stroke-opacity=".25" stroke-width="2" fill="none"/>` +
  Array.from(
    { length: 22 },
    (_, i) =>
      `<circle class="chase" style="animation-delay:-${(i * 0.14).toFixed(2)}s" cx="${i * 26}" cy="${(Math.sin(i / 3) * 18).toFixed(1)}" r="${i === 0 ? 7 : 4}" fill="#9ff3ff" opacity=".3"/>`,
  ).join('')

// ---------- familiar shallow-water animals ----------

const clownfish =
  `<ellipse rx="18" ry="10" fill="#ff7b1c"/><ellipse rx="18" ry="10" fill="url(#shade)"/><path d="M-15 0L-27-9L-27 9Z" fill="#ff7b1c"/>` +
  `<path d="M6-9V9M-6-9V9" stroke="#ffffff" stroke-width="4"/><circle cx="12" cy="-2" r="2" fill="#111"/>`

const anemone =
  Array.from({ length: 9 }, (_, i) => {
    const x = -40 + i * 10
    return `<g transform="translate(${x} 0)"><g class="sway" style="animation-delay:-${(i * 0.5).toFixed(1)}s"><path d="M0 0Q${i % 2 ? 8 : -8}-30 0-${50 + (i % 3) * 8}" stroke="#e86fb0" stroke-width="7" stroke-linecap="round" fill="none"/></g></g>`
  }).join('') + `<ellipse cy="2" rx="46" ry="10" fill="#b84a8a"/>`

const starfish = `<path d="M0-22L6-7L22-7L9 3L14 19L0 9L-14 19L-9 3L-22-7L-6-7Z" fill="#ff9f43" stroke="#e07b1f" stroke-width="2" stroke-linejoin="round"/>`

const crab =
  `<path d="M-22 4L-34 14M-20 8L-30 20M22 4L34 14M20 8L30 20" stroke="#c0392b" stroke-width="4" stroke-linecap="round"/>` +
  `<path d="M-14-8L-26-24M14-8L26-24" stroke="#c0392b" stroke-width="5" stroke-linecap="round"/>` +
  `<circle cx="-28" cy="-27" r="7" fill="#e74c3c"/><circle cx="28" cy="-27" r="7" fill="#e74c3c"/>` +
  `<ellipse rx="24" ry="14" fill="#e74c3c"/><circle cx="-6" cy="-14" r="3" fill="#111"/><circle cx="6" cy="-14" r="3" fill="#111"/>`

const seahorse =
  `<path d="M0-40C14-44 18-30 8-26C18-20 16 0 6 10C0 18 4 30 12 30C4 38-8 30-4 18C0 6 2-10-6-18C-12-24-10-38 0-40Z" fill="#f7c948"/>` +
  `<path d="M2-38L14-46" stroke="#f7c948" stroke-width="5" stroke-linecap="round"/><circle cx="2" cy="-34" r="2" fill="#111"/>`

const octopus =
  Array.from({ length: 8 }, (_, i) => {
    const x = -28 + i * 8
    return `<path d="M${x} 0Q${x + (i % 2 ? 14 : -14)} 22 ${(x + (i - 3.5) * 6).toFixed(0)} 40" stroke="#b5476a" stroke-width="7" stroke-linecap="round" fill="none"/>`
  }).join('') +
  `<ellipse cy="-20" rx="32" ry="30" fill="#c8577c"/><circle cx="-10" cy="-18" r="5" fill="#fff"/><circle cx="10" cy="-18" r="5" fill="#fff"/>` +
  `<circle cx="-10" cy="-17" r="2.5" fill="#111"/><circle cx="10" cy="-17" r="2.5" fill="#111"/>`

const moonJelly =
  `<path d="M-40 0C-40-48 40-48 40 0Q20 8 0 2Q-20 8-40 0Z" fill="#e8f4ff" opacity=".45"/>` +
  [-14, 0, 14].map(x => `<circle cx="${x}" cy="-16" r="6" fill="none" stroke="#f2b6d6" stroke-width="2.5" opacity=".8"/>`).join('') +
  [-30, -12, 6, 24].map(x => `<path d="M${x} 2q6 20 0 40t0 30" stroke="#e8f4ff" stroke-width="1.5" fill="none" opacity=".5"/>`).join('')

const stingray =
  `<path d="M-60 0Q-30-34 0-38Q30-34 60 0Q30 22 0 24Q-30 22-60 0Z" fill="#8a7a64"/>` +
  `<path d="M0 22Q-10 60-40 90" stroke="#8a7a64" stroke-width="4" fill="none"/><circle cx="-8" cy="-20" r="3" fill="#2a241d"/><circle cx="8" cy="-20" r="3" fill="#2a241d"/>`

// ---------- special visitors ----------

const dolphin =
  `<path d="M-80 0L-108-22L-100 0L-108 22Z" fill="#6f8fa8"/><path d="M-10-24L6-50L18-24Z" fill="#6f8fa8"/>` +
  `<path d="M-90 0C-60-28 30-34 70-12L100-6L72 4C30 22-60 20-90 0Z" fill="#7d9db6"/><path d="M-90 0C-60-28 30-34 70-12L100-6L72 4C30 22-60 20-90 0Z" fill="url(#shade)"/>` +
  `<path d="M-70 8C-20 22 40 18 72 4" stroke="#dbe7f0" stroke-width="6" fill="none"/><circle cx="58" cy="-10" r="3" fill="#0b1520"/>`

const manta =
  `<g class="flap"><path d="M0-30C-40-30-120-10-150 20C-100 10-50 20 0 30C50 20 100 10 150 20C120-10 40-30 0-30Z" fill="#2c3e50"/><path d="M0-30C-40-30-120-10-150 20C-100 10-50 20 0 30C50 20 100 10 150 20C120-10 40-30 0-30Z" fill="url(#shade)"/>` +
  `<path d="M-60 12C-20 26 20 26 60 12" stroke="#ecf0f1" stroke-width="5" fill="none" opacity=".6"/></g>` +
  `<path d="M-22-26L-30-50M22-26L30-50" stroke="#2c3e50" stroke-width="8" stroke-linecap="round"/><path d="M0 30L-6 110" stroke="#2c3e50" stroke-width="4"/>`

const whaleShark =
  `<path d="M-250 0L-320-70L-300 0L-330 60Z" fill="#3d5468"/><path d="M-20-44L10-100L40-44Z" fill="#3d5468"/>` +
  `<path d="M-260 0C-200-70 140-80 250-20L260 10C140 50-200 50-260 0Z" fill="#47637a"/><path d="M-260 0C-200-70 140-80 250-20L260 10C140 50-200 50-260 0Z" fill="url(#shade)"/>` +
  scatter(26, 5)
    .map(([x, y]) => `<circle cx="${((x / 1600) * 420 - 200).toFixed(0)}" cy="${((y / 1000) * 60 - 34).toFixed(0)}" r="4" fill="#e8f1f7" opacity=".8"/>`)
    .join('') +
  `<path d="M250-6H190" stroke="#2a3a48" stroke-width="5"/><circle cx="215" cy="-18" r="4" fill="#0b1520"/>`

const humpback =
  `<path d="M-300 0L-390-60L-360 0L-390 60Z" fill="#26323d"/><path d="M40 30L-90 150L60 50Z" fill="#26323d"/>` +
  `<path d="M-300 0C-240-80 120-100 290-20C306 0 296 30 256 40C100 80-200 70-300 0Z" fill="#2f3e4b"/><path d="M-300 0C-240-80 120-100 290-20C306 0 296 30 256 40C100 80-200 70-300 0Z" fill="url(#shade)"/>` +
  `<path d="M-180 40C-40 74 120 70 250 44" stroke="#c9d4dc" stroke-width="4" fill="none" opacity=".5"/>` +
  [180, 210, 240].map(x => `<circle cx="${x}" cy="-22" r="5" fill="#3e5263"/>`).join('') +
  `<circle cx="200" cy="10" r="5" fill="#0b1520"/>`

const orca =
  `<path d="M-130 0L-170-36L-155 0L-170 34Z" fill="#111"/><path d="M-20-30L-6-110L26-30Z" fill="#111"/>` +
  `<path d="M-140 0C-100-44 60-50 140-12L156 2L140 12C60 40-100 36-140 0Z" fill="#141414"/>` +
  `<path d="M-100 10C-40 34 60 32 130 10C60 22-40 22-100 10Z" fill="#f4f4f4"/><ellipse cx="96" cy="-12" rx="16" ry="7" fill="#f4f4f4"/>`

const spermWhale =
  `<path d="M-280 0L-350-50L-330 0L-350 50Z" fill="#4a4f55"/>` +
  `<path d="M-290 0C-220-60 40-80 230-70C290-66 300 40 240 50C60 70-220 50-290 0Z" fill="#555b62"/>` +
  `<path d="M180 46L260 44" stroke="#3b4046" stroke-width="5"/><circle cx="170" cy="-20" r="4" fill="#0b1520"/>`

// This hour's visitor: a fixed pick per hour, so the scene changes at most hourly (4 hours in 10 bring one).
export function visitorOf(zone: number, hour: number): string | undefined {
  const h = Math.imul(hour, 2654435761) >>> 0
  const pool = zone === 0 ? ['혹등고래', '만타가오리', '고래상어', '범고래'] : zone === 1 ? ['만타가오리', '고래상어', '범고래'] : zone === 2 ? ['향고래'] : []
  return h % 10 < 4 && pool.length > 0 ? pool[(h >>> 8) % pool.length] : undefined
}

function visitorArt(v: View, name: string): string {
  switch (name) {
    case '혹등고래':
      return g(800, 240, 0.75, sprite(v, 'humpback', 696, humpback, true), 'swimL', true)
    case '만타가오리':
      return g(700, 500, 0.9, sprite(v, 'manta', 300, manta, true), 'swimR')
    case '고래상어':
      return g(800, 700, 0.8, sprite(v, 'whaleShark', 590, whaleShark, true), 'swimR')
    case '범고래':
      return g(700, 360, 0.8, sprite(v, 'orca', 326, orca, true), 'swimL', true) + g(880, 430, 0.65, sprite(v, 'orca', 326, orca, true), 'swimL', true)
    case '향고래':
      return g(800, 230, 0.8, sprite(v, 'spermWhale', 650, spermWhale, true), 'swimL', true)
    default:
      return ''
  }
}

/** Guests above and at the waterline: dolphins leaping at 90%+ oxygen, gulls by day, sunset, a humpback blowing. */
function surfaceGuestsOf(v: SpecialContext): string[] {
  const kh = v.kstHour ?? 12
  const list: string[] = []
  if (visitorOf(0, v.hour) === '혹등고래') list.push('혹등고래')
  if (v.oxygen !== undefined && v.oxygen >= 90) list.push('돌고래 점프')
  if (kh >= 6 && kh < 18) list.push('갈매기 떼')
  if (kh >= 17 && kh < 19) list.push('노을')
  return list
}

type SpecialContext = Pick<View, 'hour' | 'oxygen' | 'kstHour' | 'weekday' | 'month' | 'date' | 'moonDay'>

// Rare guests: real animals seldom seen, each 5% of hours in its zones. Legends: myths, 0.3% of hours.
export const RARE_BY_ZONE = [['흰수염고래', '개복치'], ['흰수염고래', '산갈치'], ['산갈치'], ['덤보문어'], ['덤보문어']]
export const LEGEND_BY_ZONE = ['인어', '메갈로돈', '크라켄', '아틀란티스 유적', '심해 유령']
export const RARE_PER_MILLE = 50
export const LEGEND_PER_MILLE = 3

// An independent roll per hour and salt, 0..999.
const roll = (hour: number, salt: number) => (Math.imul((hour ^ salt) >>> 0, 2246822519) >>> 0) % 1000

const isNight = (v: SpecialContext) => {
  const kh = v.kstHour ?? 12
  return kh >= 20 || kh < 5
}
const isFullMoon = (v: SpecialContext) => v.moonDay !== undefined && Math.abs(v.moonDay - 14.77) < 1.5

/**
 * The special guests a scene shows, legends first, then rare guests, then the rest:
 * legends (0.3% of hours) and rare guests (5%), each by zone; the hourly visitor (4 hours in 10);
 * dolphins at 90%+ oxygen; a shark below 20%; the pearl clam opening (2 hours in 10); baby turtles at
 * weekends; coral spawning, glowing plankton and, at full moon, moonlight, at night (20:00-05:00 Korea
 * time); the Friday-evening parade; a summer jellyfish bloom; winter yellowtail; Christmas coral
 * (Dec 20-26); the wreck's treasure at 50%+ oxygen; a flag at the bottom of the trench past 10,000 m.
 */
export function visitorsOf(full: number, pct: number, v: SpecialContext): string[] {
  const { hour, oxygen } = v
  if (full === 0) return surfaceGuestsOf(v)
  const zone = full - 1 // sea zones: 0 sunlit .. 4 hadal
  const legends: string[] = []
  const rares: string[] = []
  const list: string[] = []
  const legend = LEGEND_BY_ZONE[zone]
  if (legend && roll(hour, 0x9e37 + zone * 7919) < LEGEND_PER_MILLE) legends.push(legend)
  ;(RARE_BY_ZONE[zone] ?? []).forEach((name, i) => {
    if (roll(hour, 0x51ed + i * 977 + zone * 131) < RARE_PER_MILLE) rares.push(name)
  })
  const hourly = visitorOf(zone, hour)
  if (hourly) list.push(hourly)
  if (zone === 0 && oxygen !== undefined && oxygen >= 90) list.push('돌고래 무리')
  if (zone <= 1 && oxygen !== undefined && oxygen < 20) list.push('상어')
  const luck = (Math.imul(hour, 2654435761) >>> 0) % 10
  if (zone === 0 && (luck === 4 || luck === 5)) list.push('진주조개')
  const day = v.weekday ?? 3
  if (zone === 0 && (day === 0 || day === 6)) list.push('아기 바다거북')
  const night = isNight(v)
  if (zone === 0 && night) list.push('산호 산란')
  if (zone <= 1 && night) list.push('야광 플랑크톤')
  if (zone <= 1 && night && isFullMoon(v)) list.push('보름달')
  if (zone <= 1 && day === 5 && (v.kstHour ?? 0) >= 18) list.push('불금 퍼레이드')
  const m = v.month ?? 0
  if (zone === 0 && m >= 6 && m <= 8) list.push('해파리 대발생')
  if (zone === 0 && (m === 12 || (m >= 1 && m <= 2))) list.push('방어 떼')
  if (zone <= 1 && m === 12 && (v.date ?? 0) >= 20 && (v.date ?? 0) <= 26) list.push('크리스마스 산호')
  if (zone === 2 && oxygen !== undefined && oxygen >= 50) list.push('난파선 보물')
  if (zone === 4 && depthFromPct(pct) >= 10_000) list.push('챌린저 해연 깃발')
  return [...legends, ...rares, ...list]
}

export type Tier = 'legend' | 'rare' | 'normal'
export const tierOf = (name: string): Tier =>
  LEGEND_BY_ZONE.includes(name) ? 'legend' : RARE_BY_ZONE.some(z => z.includes(name)) ? 'rare' : 'normal'

// Every guest the collection counts, with the condition it says.
export const CATALOG: [string, string][] = [
  ['인어', '전설 · 햇빛층, 0.3% 확률'],
  ['메갈로돈', '전설 · 박명층, 0.3% 확률'],
  ['크라켄', '전설 · 자정층, 0.3% 확률'],
  ['아틀란티스 유적', '전설 · 심해층, 0.3% 확률'],
  ['심해 유령', '전설 · 초심해층, 0.3% 확률'],
  ['흰수염고래', '희귀 · 햇빛층·박명층, 5% 확률'],
  ['개복치', '희귀 · 햇빛층, 5% 확률'],
  ['산갈치', '희귀 · 박명층·자정층, 5% 확률'],
  ['덤보문어', '희귀 · 심해층·초심해층, 5% 확률'],
  ['혹등고래', '시간별 손님 · 수면·햇빛층'],
  ['돌고래 점프', '수면 · 산소 90% 이상'],
  ['갈매기 떼', '수면 · 낮 6시~18시'],
  ['노을', '수면 · 17시~19시'],
  ['만타가오리', '시간별 손님 · 햇빛층·박명층'],
  ['고래상어', '시간별 손님 · 햇빛층·박명층'],
  ['범고래', '시간별 손님 · 햇빛층·박명층'],
  ['향고래', '시간별 손님 · 자정층'],
  ['돌고래 무리', '햇빛층 · 산소 90% 이상'],
  ['상어', '햇빛층·박명층 · 산소 20% 미만'],
  ['진주조개', '햇빛층 · 10시간 중 약 2시간'],
  ['아기 바다거북', '햇빛층 · 토·일요일'],
  ['산호 산란', '햇빛층 · 밤 20시~새벽 5시'],
  ['야광 플랑크톤', '햇빛층·박명층 · 밤'],
  ['보름달', '햇빛층·박명층 · 보름달 전후 밤'],
  ['불금 퍼레이드', '햇빛층·박명층 · 금요일 18시 이후'],
  ['해파리 대발생', '햇빛층 · 6~8월'],
  ['방어 떼', '햇빛층 · 12~2월'],
  ['크리스마스 산호', '햇빛층·박명층 · 12월 20~26일'],
  ['난파선 보물', '자정층 · 산소 50% 이상'],
  ['챌린저 해연 깃발', '초심해층 · 수심 10,000m 이상'],
]

/** The /deep-sea collection: who you have met, and the conditions of those you have not. */
export function collectionText(seen: readonly string[]): string {
  const met = CATALOG.filter(([n]) => seen.includes(n)).length
  const mark = (n: string) => (seen.includes(n) ? '✓' : '·')
  const rows = CATALOG.map(([n, how]) => `${mark(n)} ${seen.includes(n) ? n : '???'}  —  ${how}`)
  return [`🌊 심해 도감 ${met}/${CATALOG.length}`, '', ...rows].join('\n')
}

// ---------- rare and legendary art ----------

const blueWhale =
  `<path d="M-420 0L-500-50L-480 0L-500 46Z" fill="#3d5a73"/><path d="M-200-38L-182-60L-162-40Z" fill="#3d5a73"/>` +
  `<path d="M-430 0C-360-50 200-70 400-24C432-14 432 18 400 26C200 56-360 44-430 0Z" fill="#56789a"/>` +
  `<path d="M-430 0C-360-50 200-70 400-24C432-14 432 18 400 26C200 56-360 44-430 0Z" fill="url(#shade)"/>` +
  scatter(22, 61).map(([x, y]) => `<ellipse cx="${((x / 1600) * 640 - 300).toFixed(0)}" cy="${((y / 1000) * 40 - 26).toFixed(0)}" rx="7" ry="4" fill="#8fadc6" opacity=".45"/>`).join('') +
  `<path d="M-120 30C40 46 240 40 390 18" stroke="#c4d3df" stroke-width="3" fill="none" opacity=".5"/>` +
  `<path d="M60 22L-20 86L90 32Z" fill="#3d5a73"/><circle cx="330" cy="-2" r="5" fill="#0b1520"/>`

const sunfish =
  `<path d="M0-130L24-60L-24-60Z" fill="#8a9aa6"/><path d="M0 130L24 60L-24 60Z" fill="#8a9aa6"/>` +
  `<ellipse rx="90" ry="80" fill="#a9b7c1"/><ellipse rx="90" ry="80" fill="url(#shade)"/>` +
  `<path d="M-88-40Q-122 0-88 40Z" fill="#8a9aa6"/><circle cx="52" cy="-18" r="8" fill="#20303a"/>` +
  `<path d="M84 4Q92 10 84 16" stroke="#20303a" stroke-width="3" fill="none"/>`

const oarWave = Array.from({ length: 9 }, (_, i) => `Q${-240 + i * 60} ${i % 2 ? 14 : -14} ${-210 + i * 60} 0`).join('')
const oarfish =
  `<path d="M-270 0${oarWave}" stroke="#d7dde3" stroke-width="18" stroke-linecap="round" fill="none"/>` +
  `<path d="M-270-9${oarWave.replace(/ 0/g, ' -9')}" stroke="#e5484d" stroke-width="4" fill="none"/>` +
  `<path d="M268-6Q288-60 318-80M274-8Q308-50 338-56" stroke="#e5484d" stroke-width="5" stroke-linecap="round" fill="none"/>` +
  `<circle cx="276" cy="0" r="4" fill="#1a2630"/>`

const dumbo =
  `<g class="flapX"><ellipse cx="-40" cy="-34" rx="20" ry="12" fill="#f0a3b5"/><ellipse cx="40" cy="-34" rx="20" ry="12" fill="#f0a3b5"/></g>` +
  `<path d="M-40-10C-40-74 40-74 40-10L46 30Q30 20 18 34Q8 22 0 36Q-8 22-18 34Q-30 20-46 30Z" fill="#f6b8c6"/>` +
  `<path d="M-40-10C-40-74 40-74 40-10L46 30Q30 20 18 34Q8 22 0 36Q-8 22-18 34Q-30 20-46 30Z" fill="url(#shade)"/>` +
  `<circle cx="-14" cy="-26" r="6" fill="#2a1a20"/><circle cx="14" cy="-26" r="6" fill="#2a1a20"/>`

const mermaid =
  `<path d="M-190 20L-244-12L-232 24L-252 52Z" fill="#5fe0c8"/>` +
  `<path d="M0 0C-40 10-90 6-130 30C-150 42-170 30-190 20L-196 4L-170 4C-150-4-120 0-90-6C-60-12-30-14 0-10Z" fill="#2bb5a0"/>` +
  `<path d="M0 0C-40 10-90 6-130 30C-150 42-170 30-190 20L-196 4L-170 4C-150-4-120 0-90-6C-60-12-30-14 0-10Z" fill="url(#shade)"/>` +
  `<path d="M-2-11C14-16 30-14 42-18L48-4C34 0 16 4-2 0Z" fill="#f2c7a5"/><path d="M30-8L58 10" stroke="#f2c7a5" stroke-width="6" stroke-linecap="round"/>` +
  `<path d="M58-30C34-40 6-34-20-20C8-26 30-18 48-8Z" fill="#d94f70"/><circle cx="56" cy="-20" r="11" fill="#f2c7a5"/>` +
  `<path d="M60-31C48-38 40-30 44-20" stroke="#d94f70" stroke-width="6" fill="none"/>`

const megalodon = shark.replace(/#6b8193/g, '#4a5a66').replace(/#5f7385/g, '#3e4c57').replace(/#c8d6df/g, '#9aa8b2') +
  `<path d="M96 6l5 7l5-7l5 7l5-7" stroke="#f4f4f4" stroke-width="2" fill="none"/><path d="M-40-8l30 6M-30 4l26-2" stroke="#2e3a43" stroke-width="2"/>`

// A tentacle rising from the floor at x, swaying from its base, with suckers.
const tentacle = (x: number, h: number, dir: number, d: number) => {
  const path = `M${x} 1010C${x + dir * 20} ${1000 - h * 0.4} ${x - dir * 70} ${1000 - h * 0.7} ${x + dir * 30} ${1000 - h}q${dir * 50}-34 ${dir * 14}-70`
  const suckers = [0.25, 0.4, 0.55, 0.7]
    .map(t => `<circle cx="${(x + dir * (20 - 60 * t)).toFixed(0)}" cy="${(1000 - h * t).toFixed(0)}" r="${(9 - t * 6).toFixed(1)}" fill="#e9b3a8" opacity=".7"/>`)
    .join('')
  return `<g class="sway" style="animation-duration:${7 + d}s;animation-delay:-${d}s"><path d="${path}" stroke="#4a1622" stroke-width="44" stroke-linecap="round" fill="none"/><path d="${path}" stroke="#7d2a3a" stroke-width="28" stroke-linecap="round" fill="none"/>${suckers}</g>`
}
const KRAKEN_AT = [300, 650] as const
const FLAG_W = 70
const kraken =
  tentacle(300, 640, 1, 0) + tentacle(430, 520, -1, 1.5) + tentacle(1250, 600, -1, 0.8) + tentacle(1130, 460, 1, 2.2) +
  `<g filter="url(#glowF)" class="glow"><ellipse cx="380" cy="990" rx="34" ry="20" fill="#ffd34d"/><ellipse cx="380" cy="990" rx="8" ry="18" fill="#2a1500"/></g>`

const atlantis =
  `<path d="M-160 0H200V-20H-160Z" fill="#4e5d66"/>` +
  [-130, -60, 10].map(x => `<rect x="${x}" y="-170" width="26" height="150" fill="#6b7c85"/><rect x="${x - 6}" y="-182" width="38" height="14" fill="#7d8f98"/>`).join('') +
  `<rect x="80" y="-90" width="26" height="70" fill="#6b7c85"/><path d="M76-90L110-100L106-86Z" fill="#7d8f98"/>` +
  `<path d="M-136-182Q-47-250 42-182" stroke="#7d8f98" stroke-width="12" fill="none"/>` +
  `<g filter="url(#glowF)">${[-118, -48, 22].map((x, i) => `<path class="chase" style="animation-delay:-${i}s" d="M${x}-120l6-12l6 12l-6 12Z" fill="#7ff6ff" opacity=".3"/>`).join('')}` +
  `<circle class="glow" cx="-47" cy="-215" r="10" fill="#9ff3ff"/></g>`

const ghost =
  `<g filter="url(#bMid)" class="glow"><path d="M0-120C40-120 60-80 60-30C60 20 70 60 90 100C60 90 40 110 20 96C0 120-20 96-40 110C-50 80-70 70-80 90C-70 40-60 0-60-30C-60-80-40-120 0-120Z" fill="#dff6ff" opacity=".4"/></g>` +
  `<g filter="url(#glowF)"><ellipse cx="-18" cy="-60" rx="8" ry="12" fill="#9ff3ff"/><ellipse cx="18" cy="-60" rx="8" ry="12" fill="#9ff3ff"/></g>`

const planktonOf = (n: number) =>
  `<g filter="url(#glowF)">` +
  scatter(n, 71)
    .map(([x, y, r]) => `<circle class="chase" style="animation-delay:-${(r * 3).toFixed(1)}s;animation-duration:${(3 + r * 3).toFixed(1)}s" cx="${x.toFixed(0)}" cy="${(y * 0.9).toFixed(0)}" r="${(1.5 + r * 1.5).toFixed(1)}" fill="#7ff6ff" opacity=".25"/>`)
    .join('') +
  `</g>`

const moonHalo = `<g filter="url(#bFar)"><circle cx="420" cy="-60" r="190" fill="#dfe9ff" opacity=".4"/></g>`

const parade = ['#ff6b6b', '#ffd93d', '#6bff95', '#4dd2ff', '#b36bff', '#ff6bd6', '#ff9f43', '#7ff6ff']
  .map((c, i) => g(-i * 80, Math.sin(i) * 26, 0.7, `<g class="porpoise" style="animation-duration:3s;animation-delay:-${(i * 0.4).toFixed(1)}s"><g filter="url(#glowF)">${fish(c)}</g></g>`))
  .join('')

const yellowtail = fish('#a7b6bd') + `<path d="M-26 0H26" stroke="#f2c94c" stroke-width="3"/>`

const xmasCoral =
  `<path d="M0 0L-60 0L-20-50L-48-50L-12-100L-34-100L0-160L34-100L12-100L48-50L20-50L60 0Z" fill="#2e7d4f"/>` +
  `<path d="M0 0L-60 0L-20-50L-48-50L-12-100L-34-100L0-160L34-100L12-100L48-50L20-50L60 0Z" fill="url(#shade)"/>` +
  `<g filter="url(#glowF)">${[[-30, -20, '#ff5252'], [20, -40, '#ffd34d'], [-14, -70, '#4dd2ff'], [16, -96, '#ff6bd6'], [-6, -124, '#6bff95'], [36, -10, '#4dd2ff']]
    .map(([x, y, c], i) => `<circle class="chase" style="animation-delay:-${(i * 0.5).toFixed(1)}s" cx="${x}" cy="${y}" r="5" fill="${c}" opacity=".3"/>`)
    .join('')}<path d="M0-178L5-166L18-166L8-158L12-146L0-153L-12-146L-8-158L-18-166L-5-166Z" fill="#ffd34d"/></g>`

// Pearl clam: closed most hours; open, a pearl glows inside.
const clam = (open: boolean) =>
  `<path d="M-34 0Q0 24 34 0Q0 8-34 0Z" fill="#a8957e"/>` +
  (open
    ? `<g class="glow" filter="url(#glowF)"><circle cx="2" cy="-4" r="8" fill="#fffaf0"/></g>` +
      `<g transform="rotate(-38 -34 0)"><path d="M-34 0Q0-32 34 0Q0-6-34 0Z" fill="#d8c8b4"/><path d="M-20-8Q0-22 20-8" stroke="#b8a690" stroke-width="2" fill="none"/></g>`
    : `<path d="M-34 0Q0-30 34 0Q0-6-34 0Z" fill="#d8c8b4"/><path d="M-20-8Q0-22 20-8M-10-4Q0-14 10-4" stroke="#b8a690" stroke-width="2" fill="none"/>`)

// Treasure chest by the wreck: shut, or open with gold glittering.
const chest = (open: boolean) =>
  `<rect x="-40" y="-30" width="80" height="40" rx="4" fill="#5a3a1c"/><path d="M-40-18H40M-40-4H40" stroke="#c9a227" stroke-width="3"/>` +
  (open
    ? `<g filter="url(#glowF)"><ellipse cx="0" cy="-32" rx="34" ry="9" fill="#ffd34d"/>` +
      [-20, -8, 6, 18].map((x, i) => `<circle class="chase" style="animation-delay:-${(i * 0.7).toFixed(1)}s" cx="${x}" cy="-${44 + (i % 2) * 8}" r="3" fill="#fff6c2" opacity=".3"/>`).join('') +
      `</g><g transform="rotate(-40 -40 -30)"><path d="M-40-30Q0-62 40-30Z" fill="#6b4422" stroke="#c9a227" stroke-width="3"/></g>`
    : `<path d="M-40-30Q0-62 40-30Z" fill="#6b4422" stroke="#c9a227" stroke-width="3"/>`)

// Coral spawning: after dark, pink eggs drift up from the reef.
const spawningOf = (n: number) =>
  `<g filter="url(#glowF)">` +
  scatter(n, 53)
    .map(([x, y, r]) => {
      // From the reef at the two edges people can see: beside the sidebar and beside the gauge.
      const base = r < 0.5 ? 380 : 1240
      return `<circle class="rise" style="animation-delay:-${(y / 1000 * 24).toFixed(1)}s" cx="${(base - 90 + (x / 1600) * 180).toFixed(0)}" cy="${(930 - (y / 1000) * 60).toFixed(0)}" r="${(3 + r * 3).toFixed(1)}" fill="#ffc2dc" opacity=".7"/>`
    })
    .join('') +
  `</g>`

// A flag planted at the bottom of the trench.
const flag = `<path d="M0 0V-90" stroke="#cfd8dc" stroke-width="4"/><g class="sway"><path d="M0-90H54L44-76L54-62H0Z" fill="#ff5252"/></g>`
const flagLabel = `<text x="0" y="18" font-size="13" fill="#e3f2fd" text-anchor="middle">챌린저 해연</text>`

// A minute of bubbles pouring up both visible edges when the 5-hour tank refills.
const refillBurst =
  `<g>` +
  scatter(30, 89)
    .map(([x, y, r]) => {
      const base = r < 0.5 ? 380 : 1240
      return `<circle class="rise" style="animation-duration:${(5 + r * 4).toFixed(1)}s;animation-delay:-${((y / 1000) * 8).toFixed(1)}s" cx="${(base - 80 + (x / 1600) * 160).toFixed(0)}" cy="${(980 - (y / 1000) * 40).toFixed(0)}" r="${(4 + r * 7).toFixed(1)}" fill="none" stroke="#e6fbff" stroke-width="2" opacity=".8"/>`
    })
    .join('') +
  `</g>`

// The burst of bubbles that streams past during a transition; hidden at rest (opacity 0).
const rush = (dir: 'up' | 'down') =>
  `<g opacity="0" class="${dir === 'up' ? 'rushD' : 'rushU'}">` +
  scatter(16, 23)
    .map(([x, y, r]) => `<circle cx="${x.toFixed(0)}" cy="${(y * 0.8 + 100).toFixed(0)}" r="${(4 + r * 6).toFixed(1)}" fill="none" stroke="#e6fbff" stroke-width="2"/>`)
    .join('') +
  `</g>`

// ---------- scene ----------

const CSS =
  `.cauA{animation:cauA 26s ease-in-out infinite alternate}@keyframes cauA{from{transform:translate(0,0)}to{transform:translate(90px,40px)}}` +
  `.cauB{animation:cauB 32s ease-in-out infinite alternate}@keyframes cauB{from{transform:translate(0,0)}to{transform:translate(-80px,50px)}}` +
  `.comb{animation:comb 2.4s linear infinite}@keyframes comb{to{stroke-dashoffset:-32}}` +
  `.smoke{transform-box:fill-box;transform-origin:center;animation:smoke 8s linear infinite}@keyframes smoke{0%{transform:translateY(0) scale(.5);opacity:.8}100%{transform:translateY(-260px) scale(2.4);opacity:0}}` +
  `.sway{transform-box:fill-box;transform-origin:50% 100%;animation:sway 5s ease-in-out infinite alternate}@keyframes sway{from{transform:rotate(-6deg)}to{transform:rotate(6deg)}}` +
  `.chase{animation:chase 3s linear infinite}@keyframes chase{0%,100%{opacity:.25}12%{opacity:1}35%{opacity:.25}}` +
  `.snowFar{animation:snow 70s linear infinite}.snowNear{animation:snow 28s linear infinite}` +
  `.enUp{animation:enUp 1.6s cubic-bezier(.2,.7,.2,1) both}@keyframes enUp{from{transform:translateY(-260px);opacity:0}to{transform:none;opacity:1}}` +
  `.enDown{animation:enDown 1.6s cubic-bezier(.2,.7,.2,1) both}@keyframes enDown{from{transform:translateY(260px);opacity:0}to{transform:none;opacity:1}}` +
  `.rushD{animation:rushD 1.6s ease-out both}@keyframes rushD{from{transform:translateY(-300px);opacity:.9}to{transform:translateY(500px);opacity:0}}` +
  `.rushU{animation:rushU 1.6s ease-out both}@keyframes rushU{from{transform:translateY(300px);opacity:.9}to{transform:translateY(-500px);opacity:0}}` +
  `.flap{transform-box:fill-box;transform-origin:center;animation:flap 4s ease-in-out infinite}@keyframes flap{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.55)}}` +
  `.porpoise{animation:porpoise 3.5s ease-in-out infinite}@keyframes porpoise{0%,100%{transform:translateY(0)}50%{transform:translateY(-40px)}}` +
  // Wandering paths with a turn when the direction flips, so swimmers do not glide in straight lines.
  `.wanderA{animation:wanderA 48s ease-in-out infinite}@keyframes wanderA{0%,100%{transform:translate(0,0)}22%{transform:translate(170px,-60px)}44%{transform:translate(300px,20px)}64%{transform:translate(150px,90px)}84%{transform:translate(-30px,30px)}}` +
  `.turnA{transform-box:fill-box;transform-origin:center;animation:turnA 48s linear infinite}@keyframes turnA{0%,43%{transform:scaleX(1)}46%,82%{transform:scaleX(-1)}85%,100%{transform:scaleX(1)}}` +
  `.wanderC{animation:wanderC 56s ease-in-out infinite}@keyframes wanderC{0%,100%{transform:translate(0,0)}30%{transform:translate(380px,-30px)}50%{transform:translate(420px,-60px)}80%{transform:translate(60px,-20px)}}` +
  `.turnC{transform-box:fill-box;transform-origin:center;animation:turnC 56s linear infinite}@keyframes turnC{0%,48%{transform:scaleX(1)}52%,97%{transform:scaleX(-1)}99%,100%{transform:scaleX(1)}}` +
  `.flapX{transform-box:fill-box;transform-origin:center;animation:flapX 3.2s ease-in-out infinite}@keyframes flapX{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.8)}}` +
  `.shoal{animation:shoal 13s ease-in-out infinite}@keyframes shoal{0%,100%{transform:translate(0,0)}25%{transform:translate(-30px,40px)}50%{transform:translate(10px,70px)}75%{transform:translate(30px,20px)}}` +
  `.rise{animation:rise 24s linear infinite}@keyframes rise{0%{transform:translateY(0);opacity:0}10%{opacity:.85}100%{transform:translateY(-700px);opacity:0}}` +
  `.fadeOut{animation:fadeOut 2.4s ease-out both}@keyframes fadeOut{from{opacity:1}to{opacity:0}}` +
  `.waveA{animation:waveA 7s linear infinite}@keyframes waveA{to{transform:translateX(200px)}}` +
  `.waveB{animation:waveB 11s linear infinite}@keyframes waveB{to{transform:translateX(-200px)}}` +
  `.leap{animation:leap 4.5s ease-in-out infinite}@keyframes leap{0%{transform:translate(0,90px) rotate(-40deg);opacity:0}15%{opacity:1}50%{transform:translate(170px,-130px) rotate(0deg)}85%{opacity:1}100%{transform:translate(340px,90px) rotate(40deg);opacity:0}}` +
  `.prog{transform-box:fill-box;transform-origin:left center;animation:prog ${PREVIEW_MS / 1000}s linear both}@keyframes prog{from{transform:scaleX(1)}to{transform:scaleX(0)}}` +
  `.swimR{animation:swimR 80s linear -40s infinite}@keyframes swimR{from{transform:translateX(-1300px)}to{transform:translateX(1300px)}}` +
  `.swimL{animation:swimL 110s linear -55s infinite}@keyframes swimL{from{transform:translateX(1300px)}to{transform:translateX(-1300px)}}` +
  `.bob{animation:bob 7s ease-in-out infinite}@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}` +
  `.bub{animation:bub 5.5s ease-in infinite}@keyframes bub{from{transform:translateY(0);opacity:.85}to{transform:translateY(-240px);opacity:0}}` +
  `.snow{animation:snow 40s linear infinite}@keyframes snow{from{transform:translateY(-1000px)}to{transform:translateY(1000px)}}` +
  `.ray{animation:ray 10s ease-in-out infinite}@keyframes ray{0%,100%{opacity:.18}50%{opacity:.38}}` +
  `.glow{animation:glow 5s ease-in-out infinite}@keyframes glow{0%,100%{opacity:.55}50%{opacity:1}}` +
  `text{font-family:sans-serif}` +
  `.veil{fill:url(#veilL)}@media (prefers-color-scheme:dark){.veil{fill:url(#veilD)}}` +
  // The root slices to fill the window, so on narrow or very wide windows the gauge would be cropped:
  // move it to the visible right edge (800 + 500 x aspect) and shrink it on phones.
  `.hud{transform-box:view-box;transform-origin:1600px 500px}` +
  `@media (min-aspect-ratio:2/1){.hud{transform:scale(.75)}}` +
  `@media (max-aspect-ratio:8/5){.hud{transform:translateX(-150px)}}` +
  `@media (max-aspect-ratio:13/10){.hud{transform:translateX(-300px)}}` +
  `@media (max-aspect-ratio:1/1){.hud{transform:translateX(-425px) scale(.8)}}` +
  `@media (max-aspect-ratio:3/4){.hud{transform:translateX(-525px) scale(.65)}}` +
  `@media (max-aspect-ratio:11/20){.hud{transform:translateX(-580px) scale(.55)}}`

// ---------- foreground frame: plants and rocks at both edges, in front of everything ----------

const DEFS =
  `<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".38"/><stop offset=".42" stop-color="#ffffff" stop-opacity="0"/><stop offset=".62" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity=".4"/></linearGradient>` +
  `<linearGradient id="rayG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>` +
  `<linearGradient id="rayFade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".85" stop-color="#000000"/></linearGradient>` +
  `<mask id="rayM"><rect width="1600" height="1000" fill="url(#rayFade)"/></mask>` +
  `<filter id="bFar" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>` +
  `<filter id="bMid" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5"/></filter>` +
  `<filter id="glowF" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
  `<radialGradient id="vig" cx=".5" cy=".45" r=".8"><stop offset=".5" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity=".62"/></radialGradient>` +
  `<linearGradient id="topLight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8fbff" stop-opacity=".45"/><stop offset="1" stop-color="#e8fbff" stop-opacity="0"/></linearGradient>` +
  `<linearGradient id="leafG" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#1d4a24"/><stop offset=".6" stop-color="#3f8a3a"/><stop offset="1" stop-color="#9ad46a"/></linearGradient>` +
  `<linearGradient id="leafD" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#0d2615"/><stop offset="1" stop-color="#2a5a2d"/></linearGradient>` +
  `<linearGradient id="rockG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5d6b68"/><stop offset="1" stop-color="#1a2223"/></linearGradient>` +
  `<linearGradient id="rockD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2630"/><stop offset="1" stop-color="#05080c"/></linearGradient>` +
  `<linearGradient id="sandG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8b48a"/><stop offset="1" stop-color="#7d6a48"/></linearGradient>` +
  `<linearGradient id="hullG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd95a"/><stop offset=".55" stop-color="#e6a917"/><stop offset="1" stop-color="#9c6b06"/></linearGradient>`

// A tapered blade of seagrass rooted at x, swaying from its base, with a light midrib.
const blade = (x: number, h: number, lean: number, w: number, fill: string, d: number) =>
  `<g transform="translate(${x.toFixed(0)} 1000)"><g class="sway" style="animation-delay:-${d.toFixed(1)}s;animation-duration:${(6 + (d % 3)).toFixed(1)}s">` +
  `<path d="M${-w} 0C${(-w + lean * 0.3).toFixed(0)} ${(-h * 0.35).toFixed(0)} ${(lean * 0.8 - w * 0.4).toFixed(0)} ${(-h * 0.7).toFixed(0)} ${lean.toFixed(0)} ${-h.toFixed(0)}C${(lean * 0.8 + w * 0.4).toFixed(0)} ${(-h * 0.7).toFixed(0)} ${(w + lean * 0.3).toFixed(0)} ${(-h * 0.35).toFixed(0)} ${w} 0Z" fill="${fill}"/>` +
  `<path d="M0 0Q${(lean * 0.5).toFixed(0)} ${(-h * 0.5).toFixed(0)} ${lean.toFixed(0)} ${-h.toFixed(0)}" stroke="#b9e88a" stroke-opacity=".3" stroke-width="1.5" fill="none"/></g></g>`

// A broad sword-plant leaf, angled out from the clump.
const leaf = (x: number, y: number, a: number, s: number, d: number) =>
  `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${a.toFixed(0)}) scale(${s.toFixed(2)})"><g class="sway" style="animation-delay:-${d.toFixed(1)}s">` +
  `<path d="M0 0C-30-40-26-120 0-170C26-120 30-40 0 0Z" fill="url(#leafG)"/><path d="M0 0C-30-40-26-120 0-170C26-120 30-40 0 0Z" fill="url(#shade)" opacity=".5"/>` +
  `<path d="M0 0V-165" stroke="#d6f0a8" stroke-opacity=".45" stroke-width="2"/></g></g>`

const rock = (x: number, w: number, h: number, fill: string) =>
  `<path d="M${x - w} 1000C${x - w} ${1000 - h * 0.7} ${x - w * 0.5} ${1000 - h} ${x} ${1000 - h}C${x + w * 0.6} ${1000 - h} ${x + w} ${1000 - h * 0.6} ${x + w} 1000Z" fill="${fill}"/>` +
  `<path d="M${x - w * 0.6} ${1000 - h * 0.8}Q${x} ${1000 - h * 1.02} ${x + w * 0.5} ${1000 - h * 0.85}" stroke="#ffffff" stroke-opacity=".12" stroke-width="3" fill="none"/>`

// Twilight: sea fans and sponges, filter feeders that need no light.
const seaFan = (x: number, h: number, c: string, d: number) =>
  `<g transform="translate(${x.toFixed(0)} 1000)"><g class="sway" style="animation-duration:10s;animation-delay:-${d.toFixed(1)}s">` +
  `<ellipse cy="${(-h * 0.6).toFixed(0)}" rx="${(h * 0.42).toFixed(0)}" ry="${(h * 0.4).toFixed(0)}" fill="${c}" opacity=".22"/>` +
  [-60, -40, -20, 0, 20, 40, 60]
    .map(a => {
      const r = (a * Math.PI) / 180
      const ex = Math.sin(r) * h * 0.45
      const ey = -h * 0.2 - Math.cos(r) * h * 0.8
      return `<path d="M0 ${(-h * 0.2).toFixed(0)}L${ex.toFixed(0)} ${ey.toFixed(0)}M${(ex * 0.55).toFixed(0)} ${(ey * 0.62).toFixed(0)}L${(ex * 0.8 + 14).toFixed(0)} ${(ey * 0.7).toFixed(0)}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`
    })
    .join('') +
  `<path d="M0 0V${(-h * 0.2).toFixed(0)}" stroke="${c}" stroke-width="8"/></g></g>`
const sponge = (x: number, h: number, c: string) =>
  `<path d="M${x - 16} 1000V${1000 - h}Q${x} ${1000 - h - 10} ${x + 16} ${1000 - h}V1000Z" fill="${c}"/><path d="M${x - 16} 1000V${1000 - h}Q${x} ${1000 - h - 10} ${x + 16} ${1000 - h}V1000Z" fill="url(#shade)"/>` +
  `<ellipse cx="${x}" cy="${1000 - h}" rx="13" ry="4" fill="#1a1010" opacity=".7"/>`
// Midnight: pale cold-water coral and glowing sea pens.
const coldCoral = (x: number, s: number) =>
  `<g transform="translate(${x} 1000) scale(${s})" opacity=".8"><path d="M0 0V-60M0-30L-30-70M-30-70L-40-100M-30-70L-14-104M0-60L24-96M24-96L16-124M24-96L44-118M0-45L36-60" stroke="#d9d2c3" stroke-width="7" stroke-linecap="round" fill="none"/></g>`
const seaPen = (x: number, h: number, d: number) =>
  `<g transform="translate(${x} 1000)"><g class="sway" style="animation-duration:8s;animation-delay:-${d}s"><g class="glow" filter="url(#glowF)">` +
  `<path d="M0 0V${-h}" stroke="#7fd8ff" stroke-width="3"/><path d="M0 ${(-h * 0.3).toFixed(0)}Q20 ${(-h * 0.65).toFixed(0)} 0 ${-h}Q-20 ${(-h * 0.65).toFixed(0)} 0 ${(-h * 0.3).toFixed(0)}Z" fill="#7fd8ff" opacity=".55"/></g></g></g>`
// Abyss: glass sponges, sea lilies on stalks, sea cucumbers on the mud.
const glassSponge = (x: number, h: number) =>
  `<g transform="translate(${x} 1000)"><path d="M-14 0Q-26 ${-h * 0.5} -10 ${-h}H10Q26 ${-h * 0.5} 14 0Z" fill="#cfe8f5" opacity=".18" stroke="#e6f6ff" stroke-opacity=".45" stroke-width="2"/>` +
  [0.25, 0.45, 0.65, 0.85].map(t => `<path d="M${(-16 - 6 * Math.sin(t * 3)).toFixed(0)} ${(-h * t).toFixed(0)}H${(16 + 6 * Math.sin(t * 3)).toFixed(0)}" stroke="#e6f6ff" stroke-opacity=".3" stroke-width="1.5"/>`).join('') + `</g>`
const seaLily = (x: number, h: number, d: number) =>
  `<g transform="translate(${x} 1000)"><g class="sway" style="animation-duration:12s;animation-delay:-${d}s"><path d="M0 0Q10 ${-h * 0.5} 0 ${-h}" stroke="#c9b48a" stroke-width="3" fill="none"/>` +
  [-70, -40, -15, 15, 40, 70].map(a => `<path d="M0 ${-h}q${(Math.sin((a * Math.PI) / 180) * 40).toFixed(0)} -30 ${(Math.sin((a * Math.PI) / 180) * 60).toFixed(0)} -10" stroke="#e8d3a6" stroke-width="3" fill="none"/>`).join('') + `</g></g>`
const seaCucumber = (x: number) =>
  `<g transform="translate(${x} 992)"><ellipse rx="26" ry="9" fill="#6b4a4a"/><ellipse rx="26" ry="9" fill="url(#shade)"/>${[-14, -4, 6, 16].map(b => `<circle cx="${b}" cy="-7" r="2.5" fill="#8a6060"/>`).join('')}</g>`

// One clump at the left edge; the right edge is the same clump mirrored. What grows there follows the light:
// seagrass in the sunlit zone, sea fans and sponges in twilight, cold coral and sea pens at midnight,
// glass sponges and sea lilies in the abyss, bare rock in the trench.
function clump(zone: number, seed: number): string {
  const r = scatter(16, seed)
  if (zone === 1)
    return rock(120, 170, 110, 'url(#rockG)') + seaFan(200, 260, '#a8494f', 0) + seaFan(330, 200, '#c9723c', 2) + sponge(110, 120, '#b7773a') + sponge(150, 90, '#9c5f33') + rock(330, 110, 55, 'url(#rockG)')
  if (zone === 2)
    return rock(120, 170, 120, 'url(#rockD)') + coldCoral(200, 1.4) + coldCoral(330, 1) + seaPen(260, 150, 0) + seaPen(380, 110, 3) + rock(330, 120, 60, 'url(#rockD)')
  if (zone === 3)
    return rock(120, 170, 110, 'url(#rockD)') + glassSponge(220, 170) + glassSponge(300, 120) + seaLily(380, 200, 1) + seaCucumber(330) + rock(330, 120, 50, 'url(#rockD)')
  if (zone >= 4) return rock(120, 170, 120, 'url(#rockD)') + rock(330, 120, 70, 'url(#rockD)')
  const back = r.slice(0, 7).map(([x, y], i) => blade(40 + (x / 1600) * 300, 330 + y * 0.25, ((y / 1000) - 0.5) * 120, 14, 'url(#leafD)', i * 0.9)).join('')
  const front = r.slice(7, 13).map(([x, y], i) => blade(20 + (x / 1600) * 260, 260 + y * 0.3, ((x / 1600) - 0.3) * 160, 11, 'url(#leafG)', i * 1.3)).join('')
  const leaves = r.slice(13).map(([x, y], i) => leaf(170 + (x / 1600) * 120, 1000, -35 + (y / 1000) * 70, 1.1 + (y / 1000) * 0.6, i * 1.7)).join('')
  return `<g filter="url(#bMid)" opacity=".85">${back}</g>` + rock(120, 170, 110, 'url(#rockG)') + front + leaves + rock(330, 110, 60, 'url(#rockG)')
}

const frame = (zone: number) =>
  clump(zone, 13) + `<g transform="translate(1600 0) scale(-1 1)">${clump(zone, 29)}</g>`

// ---------- the surface: sky, sun or moon, clouds and a boat above the waterline ----------

const cloud = (tint: string) =>
  `<g fill="${tint}" opacity=".85"><ellipse cx="0" cy="0" rx="70" ry="26"/><ellipse cx="-48" cy="10" rx="46" ry="20"/><ellipse cx="52" cy="8" rx="52" ry="22"/><ellipse cx="10" cy="-18" rx="40" ry="24"/></g>`

const boat =
  `<path d="M-90 0H90L70 26H-70Z" fill="#7a3f2a"/><path d="M-90 0H90L70 26H-70Z" fill="url(#shade)"/>` +
  `<rect x="-30" y="-34" width="56" height="34" rx="4" fill="#f2efe6"/><rect x="-20" y="-26" width="14" height="12" rx="2" fill="#9fd4e6"/>` +
  `<path d="M40 0V-90" stroke="#5b4636" stroke-width="5"/><path d="M42-86L92-20H42Z" fill="#f7f4ea"/>`

const gull = `<path d="M-16 0Q-8-10 0 0Q8-10 16 0" stroke="#2b3440" stroke-width="3" fill="none" stroke-linecap="round"/>`

// The waterline at 0 m, where the surface painting has it, and where it is at a depth: near the top at 10 m.
const SURFACE_LINE = 430
const surfaceLine = (pct: number) => Math.round(SURFACE_LINE - (Math.min(10, depthFromPct(pct)) / 10) * 380)

function surface(pct: number, v: View, specials: string[]): string {
  const wy = surfaceLine(pct)
  const painted = v.backdrop === true
  const kh = v.kstHour ?? 12
  const night = isNight(v)
  const dusk = specials.includes('노을')
  const sky = night ? ['#0b1430', '#2a3f6b'] : dusk ? ['#e9825a', '#ffd59e'] : ['#6fbfe6', '#e3f5fc']
  const sea = night ? ['#1d4a6b', '#071c30'] : ['#4fbcd0', '#0f6f8a']
  const parts: string[] = []
  parts.push(`<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>`)
  parts.push(`<linearGradient id="seaS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sea[0]}"/><stop offset="1" stop-color="${sea[1]}"/></linearGradient>`)
  if (!painted) parts.push(`<rect width="1600" height="${wy}" fill="url(#sky)"/>`)
  else if (night) parts.push(`<rect width="1600" height="${wy}" fill="#0b1430" opacity=".82"/><rect y="${wy}" width="1600" height="${1000 - wy}" fill="#061a33" opacity=".55"/>`)
  else if (dusk) parts.push(`<rect width="1600" height="${wy}" fill="#ff7a45" opacity=".35"/>`)
  const sx = 1120
  const sy = Math.max(60, wy * 0.38)
  if (painted && !night) {
    // the painting's own sun and clouds stand
  } else if (night) {
    parts.push(scatter(36, 101).map(([x, y, r]) => `<circle class="chase" style="animation-delay:-${(r * 3).toFixed(1)}s;animation-duration:${(4 + r * 4).toFixed(1)}s" cx="${x.toFixed(0)}" cy="${((y / 1000) * (wy - 20)).toFixed(0)}" r="${(1 + r * 1.4).toFixed(1)}" fill="#ffffff" opacity=".5"/>`).join(''))
    parts.push(`<g filter="url(#glowF)"><circle cx="${sx}" cy="${sy}" r="38" fill="#f4f1de"/></g><circle cx="${sx + 14}" cy="${sy - 8}" r="32" fill="${sky[0]}" opacity=".9"/>`)
  } else {
    const sun = dusk ? '#ff7b3a' : '#fff6c8'
    parts.push(`<circle cx="${sx}" cy="${sy}" r="150" fill="${sun}" opacity=".22"/><g filter="url(#glowF)"><circle cx="${sx}" cy="${sy}" r="56" fill="${sun}"/></g>`)
    const tint = dusk ? '#ffe0cf' : '#ffffff'
    parts.push(g(500, Math.max(70, wy * 0.3), 1, cloud(tint), 'swimL', false).replace('class="swimL"', 'class="swimL" style="animation-duration:260s"'))
    parts.push(g(1300, Math.max(110, wy * 0.55), 0.7, cloud(tint), 'swimL', false).replace('class="swimL"', 'class="swimL" style="animation-duration:320s;animation-delay:-120s"'))
  }
  if (specials.includes('갈매기 떼')) {
    const flock = [[0, 0], [40, -16], [80, 6]].map(([x, y]) => g(x ?? 0, y ?? 0, 1, `<g class="bob" style="animation-duration:2.5s">${sprite(v, 'gull', 32, gull, true)}</g>`)).join('')
    parts.push(`<g transform="translate(300 ${Math.max(60, wy * 0.45)})"><g class="swimR" style="animation-duration:70s">${flock}</g></g>`)
  }
  // The water, the light coming down through it, and the life just under the surface.
  if (!painted) parts.push(`<rect y="${wy}" width="1600" height="${1000 - wy}" fill="url(#seaS)"/>`)
  // the painting leaves its soft rays out (they trace badly), so these moving ones are drawn over it too
  parts.push(
    [120, 520, 900].map((x, i) => `<path class="ray" style="animation-delay:-${i * 3}s" d="M${x} ${wy}H${x + 140}L${x + 320} 1000H${x + 60}Z" fill="url(#rayG)" opacity="${painted ? 0.35 : 0.5}"/>`).join(''),
  )
  const sardines = scatter(10, 31).map(([x, y, r]) => g((x / 1600) * 200, (y / 1000) * 70, 0.35, `<g class="bob" style="animation-duration:${(2 + r * 2).toFixed(1)}s">${sprite(v, 'sardine', 76, fish('#c9d6df'))}</g>`, '', true)).join('')
  parts.push(`<g transform="translate(700 ${wy + 170})"><g class="swimL" style="animation-duration:70s"><g class="shoal" style="animation-duration:9s">${sardines}</g></g></g>`)
  parts.push(g(1240, wy + 300, 0.8, `<g class="bob" style="animation-duration:9s">${sprite(v, 'moonJelly', 80, moonJelly)}</g>`))
  parts.push(g(330, wy + 70, 0.9, `<g class="turnA"><g class="bob">${sprite(v, 'diver', 320, diver)}</g></g>${bubbles(20, -30, v.oxygen === undefined ? 3 : Math.ceil(v.oxygen / 20))}`, 'wanderA'))
  if (specials.includes('돌고래 점프')) {
    parts.push([0, 1, 2].map(i => `<g transform="translate(${420 + i * 60} ${wy})"><g class="leap" style="animation-delay:-${(i * 1.2).toFixed(1)}s">${g(0, 0, 0.6, sprite(v, 'dolphin', 208, dolphin, true))}</g></g>`).join(''))
  }
  if (specials.includes('혹등고래')) {
    parts.push(g(1000, wy + 30, 0.55, sprite(v, 'humpback', 696, humpback, true), 'swimL', true))
    parts.push(`<g class="glow"><ellipse cx="880" cy="${wy - 50}" rx="16" ry="44" fill="#ffffff" opacity=".7"/></g>`)
  }
  // The waterline: two drifting wave bands and a line of foam, drawn over sky and sea.
  const wave = (dy: number, amp: number) => `M-200 ${wy + dy}${Array.from({ length: 10 }, (_, i) => `q50 ${i % 2 ? amp : -amp} 100 0q50 ${i % 2 ? -amp : amp} 100 0`).join('')}V${wy + dy + 30}H-200Z`
  if (!painted) parts.push(`<path class="waveA" d="${wave(0, 7)}" fill="${sea[0]}" opacity=".9"/><path class="waveB" d="${wave(4, 5)}" fill="${sea[0]}"/>`)
  parts.push(`<path class="waveA" d="M-200 ${wy}${Array.from({ length: 20 }, (_, i) => `q50 ${i % 2 ? 7 : -7} 100 0`).join('')}" stroke="#ffffff" stroke-opacity=".7" stroke-width="3" fill="none"/>`)
  parts.push(g(260, wy + (SPRITES.boat && v.art !== 'hand' ? 8 - (SPRITES.boat.h * 182) / SPRITES.boat.w / 2 : -4), 1, sprite(v, 'boat', 182, boat), 'bob'))
  if (!night && !painted) parts.push(`<g class="glow">${[0, 1, 2, 3].map(i => `<path d="M${sx - 70 + i * 40} ${wy + 14 + (i % 2) * 10}h${30 - (i % 2) * 10}" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`).join('')}</g>`)
  return parts.join('')
}

function life(full: number, pct: number, v: View): string {
  const oxygen = v.oxygen
  const specials = visitorsOf(full, pct, v)
  if (full === 0) return surface(pct, v, specials)
  const zone = full - 1 // sea zones: 0 sunlit .. 4 hadal
  const nb = oxygen === undefined ? 3 : Math.ceil(oxygen / 20)
  const parts: string[] = []
  const painted = v.backdrop === true
  const seabed = (c: string) => {
    if (!painted) parts.push(`<path d="M0 905Q400 870 800 905T1600 895V1000H0Z" fill="${c}"/>`)
  }

  if (zone <= 1) {
    // Soft shafts: a gradient across each and a mask fading them with depth, instead of hard edges.
    const rays = [80, 380, 700, 1020].map(
      (x, i) => `<path class="ray" style="animation-delay:-${i * 2.5}s" d="M${x} 0H${x + 150}L${x + 360} 1000H${x + 70}Z" fill="url(#rayG)"/>`,
    )
    parts.push(`<g mask="url(#rayM)" opacity="${(zone === 0 ? 1 : 0.4) * (painted ? 0.5 : 1)}">${rays.join('')}</g>`)
    // Far, out-of-focus fish: depth of field like a camera's.
    const farFish = scatter(9, 41)
      .map(([x, y]) => g((x / 1600) * 520, (y / 1000) * 160, 0.9, fish(zone === 0 ? '#2b6f78' : '#123a52')))
      .join('')
    if (!painted) parts.push(`<g filter="url(#bFar)" opacity=".55"><g transform="translate(300 330)"><g class="swimL" style="animation-duration:150s">${farFish}</g></g></g>`)
  }
  if (zone === 0) {
    if (pct < 8) parts.push(`<path d="M0 34Q100 14 200 34T400 34T600 34T800 34T1000 34T1200 34T1400 34T1600 34V0H0Z" fill="#bff3ff" opacity=".7"/>`)
    if (!painted) parts.push(`<path d="M0 930Q300 900 640 935T1300 925T1600 930V1000H0Z" fill="url(#sandG)"/>`)
    if (!v.lite && !painted) parts.push(caustics) // a painting brings its own light
    if (!painted) parts.push(g(140, 945, 1, coral), g(560, 955, 0.8, coral), g(1180, 950, 0.9, coral))
    const school = [[0, 0], [70, -30], [60, 34], [140, 6], [130, -50], [200, 30]]
      .map(([x, y], i) => g(x ?? 0, y ?? 0, 0.8, `<g class="bob" style="animation-duration:${2.5 + (i % 3) * 0.8}s;animation-delay:-${i * 0.7}s">${sprite(v, 'reefFish', 76, fish(i % 2 ? '#ffb02e' : '#3fd0ff'))}</g>`))
      .join('')
    parts.push(`<g transform="translate(500 620)"><g class="swimR"><g class="shoal">${school}</g></g></g>`)
    parts.push(g(900, 300, 1, sprite(v, 'turtle', 130, turtle), 'swimL', true))
    // Familiar reef life on and over the sand.
    parts.push(g(300, 940, 1, sprite(v, 'anemone', 92, anemone)), g(290, 905, 1, `<g class="bob" style="animation-duration:4s">${sprite(v, 'clownfish', 45, clownfish)}</g>`), g(318, 890, 0.8, `<g class="bob" style="animation-duration:5s;animation-delay:-2s">${sprite(v, 'clownfish', 45, clownfish)}</g>`))
    parts.push(g(700, 962, 1, sprite(v, 'starfish', 44, starfish)), g(1130, 955, 1, `<g class="bob" style="animation-duration:3s">${sprite(v, 'crab', 70, crab)}</g>`), g(1280, 925, 0.9, sprite(v, 'octopus', 80, octopus)))
    parts.push(g(210, 840, 1, `<g class="bob" style="animation-duration:6s">${sprite(v, 'seahorse', 42, seahorse)}</g>`))
    parts.push(g(1180, 240, 1, `<g class="bob" style="animation-duration:9s">${sprite(v, 'moonJelly', 80, moonJelly)}</g>`), g(1260, 430, 0.7, `<g class="bob" style="animation-duration:8s;animation-delay:-3s">${sprite(v, 'moonJelly', 80, moonJelly)}</g>`))
    const sardines = scatter(v.lite || painted ? 7 : 14, 31)
      .map(([x, y, r]) => g((x / 1600) * 220, (y / 1000) * 80, 0.35, `<g class="bob" style="animation-duration:${(2 + r * 2).toFixed(1)}s;animation-delay:-${(r * 3).toFixed(1)}s">${sprite(v, 'sardine', 76, fish('#c9d6df'))}</g>`, '', true))
      .join('')
    parts.push(`<g transform="translate(700 170)"><g class="swimL" style="animation-duration:70s"><g class="shoal" style="animation-duration:9s">${sardines}</g></g></g>`)
    // The ray glides head-first along the floor, flapping, and turns round at the end of its run.
    parts.push(g(480, 885, 1, `<g class="turnC">${sprite(v, 'stingray', 128, `<g transform="rotate(90)"><g class="flapX">${stingray}</g></g>`)}</g>`, 'wanderC'))
    // The diver wanders, turning to face the way it swims; its bubbles rise from where it is.
    parts.push(g(300, 420, 1, `<g class="turnA"><g class="bob">${sprite(v, 'diver', 320, diver)}</g></g>${bubbles(20, -30, nb)}`, 'wanderA'))
    parts.push(g(420, 940, 1.5, sprite(v, specials.includes('진주조개') ? 'clamOpen' : 'clamClosed', 68, clam(specials.includes('진주조개')))))
  } else if (zone === 1) {
    parts.push(g(700, 250, 0.9, sprite(v, 'whale', 684, whale), 'swimL', true))
    parts.push(g(500, 560, 1.1, sprite(v, 'shark', 294, shark), 'swimR'))
    parts.push(g(1000, 760, 0.6, sprite(v, 'reefFish', 76, fish('#456d8f')), 'swimR'), g(1060, 790, 0.5, sprite(v, 'reefFish', 76, fish('#456d8f')), 'swimR'))
    const lanterns = [[0, 0], [50, -24], [44, 26], [100, 4], [150, -18], [140, 30], [200, 6]]
      .map(([x, y]) => g(x ?? 0, y ?? 0, 1, sprite(v, 'lanternfish', 54, lantern)))
      .join('')
    parts.push(`<g transform="translate(260 420)"><g class="swimR" style="animation-duration:95s">${lanterns}</g></g>`)
    parts.push(g(330, 760, 0.9, `<g class="bob">${sprite(v, 'sub', 340, sub(false))}</g>`))
    parts.push(bubbles(355, 680, nb))
  } else {
    // Marine snow everywhere below the twilight zone; glowing specks deeper still.
    // Two layers at different speeds give the marine snow depth (parallax).
    const flake = (n: number, seed: number, size: number, alpha: number) =>
      scatter(n, seed)
        .map(([x, y, r]) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(size * (0.6 + r)).toFixed(1)}" fill="${zone >= 3 && r > 0.7 ? '#8ff7ff' : '#d8e6f0'}" opacity="${(alpha * (0.5 + r * 0.5)).toFixed(2)}"/>`)
        .join('')
    const far = flake(60, 7, 1.2, 0.45)
    const near = flake(22, 11, 2.6, 0.7)
    parts.push(`<g class="snowFar">${far}</g><g class="snowFar" style="animation-delay:-35s">${far}</g>`)
    parts.push(`<g class="snowNear">${near}</g><g class="snowNear" style="animation-delay:-14s">${near}</g>`)
    if (zone === 2) {
      seabed('#0b1a2a')
      const treasure = specials.includes('난파선 보물')
      // The sprites are centred, the hand art stands on its origin: each hand art is shifted back so both sit in the same place.
      parts.push(g(335, 848, 1, sprite(v, 'wreck', 450, `<g transform="translate(-225 32)">${wreck}</g>`)))
      parts.push(g(430, 905 - (treasure ? 42 : 34), 1.4, sprite(v, treasure ? 'chestOpen' : 'chestClosed', treasure ? 100 : 90, `<g transform="translate(0 ${treasure ? 30 : 24})">${chest(treasure)}</g>`)))
      parts.push(g(900, 360, 0.9, sprite(v, 'squid', 440, squid), 'swimL', true))
      parts.push(g(1250, 300, 1, `<g class="bob" style="animation-delay:-2s">${sprite(v, 'combJelly', 96, combJelly)}</g>`))
      parts.push(g(420, 300, 0.8, `<g class="bob">${subBeam}${sprite(v, 'sub', 340, sub(true))}</g>`))
      parts.push(bubbles(440, 230, nb))
    } else if (zone === 3) {
      seabed('#050a12')
      parts.push(g(300, 790, 1, sprite(v, 'vent', 250, `<g transform="translate(0 115)">${vent}</g>`)))
      parts.push(g(1230, 720, 1, `<g class="bob">${sprite(v, 'angler', 280, angler)}</g>`))
      parts.push(g(1250, 330, 1, `<g class="bob" style="animation-delay:-4s"><g filter="url(#glowF)">${sprite(v, 'atolla', 130, atollaBody)}</g></g>`))
      parts.push(g(720, 230, 1, `<g class="bob">${jelly(v, '#b98cff')}</g>`))
      parts.push(g(1080, 430, 0.8, `<g class="bob" style="animation-delay:-3s">${jelly(v, '#6ff0e0')}</g>`))
      parts.push(g(300, 330, 0.7, subBeam + sprite(v, 'sub', 340, sub(true)), 'swimR'))
    } else {
      if (!painted) parts.push(`<path d="M0 1000V660L240 720L330 860L520 1000Z" fill="#05070c"/><path d="M1600 1000V640L1330 720L1180 860L1040 1000Z" fill="#05070c"/>`)
      const snail = sprite(v, 'snailfish', 156, snailfish)
      parts.push(g(900, 900, 0.9, snail, 'swimL', true), g(1100, 940, 0.7, snail, 'swimL', true), g(700, 860, 0.6, snail, 'swimL', true))
      parts.push(g(560, 300, 0.7, `<g class="bob" style="animation-delay:-2s">${jelly(v, '#ff8fd0')}</g>`))
      parts.push(g(535, 380, 1, `<g class="bob" style="animation-duration:11s"><g filter="url(#glowF)">${sprite(v, 'siphon', 500, `<g transform="translate(-275 0)">${siphonBody}</g>`)}</g></g>`))
      parts.push(g(480, 520, 0.7, `<g class="bob">${subBeam}${sprite(v, 'sub', 340, sub(true))}</g>`))
      parts.push(bubbles(500, 470, nb))
    }
  }
  for (const name of specials) {
    if (name === '진주조개' || name === '난파선 보물') {
      // drawn in place above: the clam opens, the chest glitters
    } else if (name === '아기 바다거북') {
      const babies = [0, 1, 2].map(i => g(-i * 70, (i % 2) * 18, 0.35, `<g class="bob" style="animation-duration:${3 + i}s">${sprite(v, 'turtle', 130, turtle, true)}</g>`)).join('')
      parts.push(`<g transform="translate(260 560)"><g class="swimR" style="animation-duration:62s">${babies}</g></g>`)
    } else if (name === '산호 산란') {
      parts.push(spawningOf(v.lite ? 14 : 44))
    } else if (name === '챌린저 해연 깃발') {
      parts.push(seated(v, 'flag', FLAG_W, flag, 1230, 950, 1.3), g(1230, 950, 1.3, flagLabel))
    } else if (name === '돌고래 무리') {
      const pod = [0, 1, 2].map(i => g(i * 150, (i % 2) * 40, 0.8, `<g class="porpoise" style="animation-delay:-${i * 1.1}s">${sprite(v, 'dolphin', 208, dolphin, true)}</g>`)).join('')
      parts.push(`<g transform="translate(450 150)"><g class="swimR" style="animation-duration:45s">${pod}</g></g>`)
    } else if (name === '상어') {
      parts.push(g(640, 600, 1.3, sprite(v, 'shark', 294, shark, true), 'swimL', true))
    } else if (name === '흰수염고래') {
      parts.push(g(820, 250, 0.95, sprite(v, 'blueWhale', 932, blueWhale, true), 'swimL', true))
    } else if (name === '개복치') {
      parts.push(g(1240, 340, 0.8, `<g class="bob" style="animation-duration:10s">${sprite(v, 'sunfish', 212, sunfish, true)}</g>`))
    } else if (name === '산갈치') {
      parts.push(g(700, 470, 0.9, `<g class="porpoise" style="animation-duration:9s">${sprite(v, 'oarfish', 608, oarfish, true)}</g>`, 'swimR'))
    } else if (name === '덤보문어') {
      parts.push(g(1240, 420, 1, `<g class="bob" style="animation-duration:5s">${sprite(v, 'dumbo', 120, dumbo, true)}</g>`))
    } else if (name === '인어') {
      parts.push(g(380, 380, 0.9, `<g class="porpoise" style="animation-duration:6s">${sprite(v, 'mermaid', 320, mermaid, true)}</g>`, 'wanderA'))
    } else if (name === '메갈로돈') {
      parts.push(g(820, 520, 2.4, sprite(v, 'megalodon', 294, megalodon, true), 'swimL', true))
    } else if (name === '크라켄') {
      parts.push(g(KRAKEN_AT[0], KRAKEN_AT[1], 1, sprite(v, 'kraken', 440, `<g transform="translate(${-KRAKEN_AT[0]} ${-KRAKEN_AT[1]})">${kraken}</g>`, true), 'bob'))
    } else if (name === '아틀란티스 유적') {
      parts.push(seated(v, 'atlantis', 360, atlantis, 1210, 960, 1), seated(v, 'atlantis', 360, atlantis, 490, 960, 0.6))
    } else if (name === '심해 유령') {
      parts.push(g(380, 420, 1, `<g class="porpoise" style="animation-duration:11s">${sprite(v, 'ghost', 170, ghost, true)}</g>`, 'wanderA'))
    } else if (name === '야광 플랑크톤') {
      parts.push(planktonOf(v.lite ? 8 : 60))
    } else if (name === '보름달') {
      parts.push(moonHalo)
    } else if (name === '불금 퍼레이드') {
      parts.push(`<g transform="translate(600 300)"><g class="swimR" style="animation-duration:40s">${parade}</g></g>`)
    } else if (name === '해파리 대발생') {
      parts.push(scatter(v.lite ? 3 : 8, 83).map(([x, y, r]) => g(300 + (x / 1600) * 1000, 120 + (y / 1000) * 500, 0.5 + r * 0.5, `<g class="bob" style="animation-duration:${(6 + r * 5).toFixed(1)}s">${sprite(v, 'moonJelly', 80, moonJelly, true)}</g>`)).join(''))
    } else if (name === '방어 떼') {
      const school = scatter(v.lite ? 8 : 16, 97).map(([x, y, r]) => g((x / 1600) * 320, (y / 1000) * 120, 0.8, `<g class="bob" style="animation-duration:${(2 + r * 2).toFixed(1)}s">${sprite(v, 'yellowtail', 76, yellowtail, true)}</g>`)).join('')
      parts.push(`<g transform="translate(400 500)"><g class="swimR" style="animation-duration:55s"><g class="shoal">${school}</g></g></g>`)
    } else if (name === '크리스마스 산호') {
      parts.push(seated(v, 'xmasCoral', 120, xmasCoral, 1250, 960, 1.1))
    } else {
      parts.push(visitorArt(v, name))
    }
  }
  if (!painted) parts.push(frame(zone))
  return parts.join('')
}

// A caption over the gauge naming the special visitors on screen.
function guests(v: View): string {
  const shown = v.previewPct ?? v.pct
  const names = visitorsOf(zoneOf(shown), shown, v)
  const colour = { legend: '#ff9ad5', rare: '#8ff3ff', normal: '#ffe08a' }
  const label = (n: string) => {
    const t = tierOf(n)
    return `<tspan fill="${colour[t]}">${t === 'legend' ? '★' : t === 'rare' ? '◆' : ''}${n}</tspan>`
  }
  const lines: string[] = []
  for (let i = 0; i < names.length; i += 2) lines.push(names.slice(i, i + 2).map(label).join(', '))
  return lines
    .map(
      (line, i) =>
        `<text x="150" y="${146 - (lines.length - 1 - i) * 17}" font-size="13" font-weight="bold" fill="#ffe08a" stroke="#02101c" stroke-width="3" paint-order="stroke" text-anchor="middle">${i === 0 ? '특별 손님: ' : ''}${line}</text>`,
    )
    .join('')
}

function hud(v: View): string {
  const top = 225
  const len = 450
  const y = (p: number) => (top + (len * clampPct(p)) / 100).toFixed(1)
  const stops = WATER.map((c, i) => `<stop offset="${at(ZONE_PCT, i) / 100}" stop-color="${c[0]}"/>`).join('')
  const ticks = BOUNDS.map(
    (d, i) => `<path d="M100 ${y(at(ZONE_PCT, i))}H122" stroke="#cfe8ff" stroke-width="2"/><text x="94" y="${(Number(y(at(ZONE_PCT, i))) + 5).toFixed(1)}" font-size="13" fill="#cfe8ff" text-anchor="end">${meters(d)}</text>`,
  ).join('')
  const depth = v.hasData
    ? `<path d="M96 ${y(v.maxPct)}H126" stroke="#ffd166" stroke-width="3"/><path d="M96 ${y(v.maxPct)}l-12-7v14Z" fill="#ffd166"/>` +
      `<path d="M96 ${y(v.pct)}H126" stroke="#ffffff" stroke-width="3"/><path d="M126 ${y(v.pct)}l16-9v18Z" fill="#ffffff"/>` +
      `<text x="150" y="725" font-size="21" font-weight="bold" fill="#ffffff" text-anchor="middle">현재 ${meters(depthFromPct(v.pct))}</text>` +
      (v.previewPct === undefined
        ? `<text x="150" y="751" font-size="14" fill="#cfe8ff" text-anchor="middle">${ZONES[zoneOf(v.pct)]}</text>` +
          `<text x="150" y="805" font-size="11" fill="#8fb3cc" text-anchor="middle">위쪽 층을 누르면 미리보기</text>`
        : `<path d="M96 ${y(v.previewPct)}H126" stroke="#7fe3ff" stroke-width="3" stroke-dasharray="4 3"/><path d="M126 ${y(v.previewPct)}l16-9v18Z" fill="#7fe3ff"/>` +
          `<text x="150" y="751" font-size="14" font-weight="bold" fill="#7fe3ff" text-anchor="middle">미리보기 · ${ZONES[zoneOf(v.previewPct)]}</text>` +
          `<rect class="prog" x="40" y="798" width="220" height="5" rx="2.5" fill="#7fe3ff"/>`) +
      `<text x="150" y="779" font-size="14" fill="#ffd166" text-anchor="middle">이번 주 최대 ${meters(depthFromPct(v.maxPct))}</text>`
    : `<text x="150" y="750" font-size="16" fill="#cfe8ff" text-anchor="middle">사용량 정보 없음</text>`

  const o = v.oxygen
  const tankTop = 238
  const tankH = 360
  const level = o === undefined ? 0 : (tankH * o) / 100
  const colour = o === undefined ? '#6b7c8c' : o > 50 ? '#3ddc97' : o >= 20 ? '#ffd166' : '#ff5d5d'
  const tank =
    `<clipPath id="tk"><rect x="200" y="${tankTop}" width="60" height="${tankH}" rx="30"/></clipPath>` +
    `<rect x="218" y="216" width="24" height="22" rx="4" fill="#9fb3c8"/>` +
    `<rect x="200" y="${tankTop}" width="60" height="${tankH}" rx="30" fill="#0a1a2a"/>` +
    `<rect x="200" y="${(tankTop + tankH - level).toFixed(1)}" width="60" height="${level.toFixed(1)}" fill="${colour}" clip-path="url(#tk)"/>` +
    `<rect x="200" y="${tankTop}" width="60" height="${tankH}" rx="30" fill="none" stroke="#cfe8ff" stroke-width="3"/>` +
    `<text x="230" y="424" font-size="17" font-weight="bold" fill="#ffffff" stroke="#02101c" stroke-width="3" paint-order="stroke" text-anchor="middle">${o === undefined ? '?' : `${Math.round(o)}%`}</text>` +
    `<text x="230" y="625" font-size="13" fill="#cfe8ff" text-anchor="middle">5시간 한도</text>` +
    (v.refilled
      ? `<text x="230" y="652" font-size="14" font-weight="bold" fill="#3ddc97" text-anchor="middle">충전 완료!</text>`
      : v.refillMs !== undefined
        ? `<text x="230" y="645" font-size="12" fill="#cfe8ff" text-anchor="middle">${refillText(v.refillMs)}</text><text x="230" y="663" font-size="12" fill="#cfe8ff" text-anchor="middle">충전</text>`
        : '')

  return (
    `<g class="hud"><svg x="1360" y="100" width="240" height="800" viewBox="0 0 300 1000">` +
    `<linearGradient id="zg" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>` +
    `<rect x="16" y="160" width="268" height="660" rx="20" fill="#020c18" fill-opacity=".72" stroke="#ffffff" stroke-opacity=".15"/>` +
    `<text x="110" y="198" font-size="18" font-weight="bold" fill="#ffffff" text-anchor="middle">수심</text>` +
    `<text x="230" y="198" font-size="18" font-weight="bold" fill="#ffffff" text-anchor="middle">산소</text>` +
    `<rect x="104" y="${top}" width="14" height="${len}" rx="7" fill="url(#zg)" stroke="#cfe8ff" stroke-opacity=".4"/>` +
    ticks + depth + tank + guests(v) +
    `</svg></g>`
  )
}

/**
 * The backdrop: the zone's painted background under the animated scene, in one Svg (the app draws only one).
 * A busy moment that would pass the Svg size limit falls back to the hand-drawn water for that drawing.
 */
export function sceneSvg(v: View): string {
  const shown = v.previewPct ?? v.pct
  const zone = zoneOf(shown)
  if (at(BACKGROUNDS, zone).body === '') return buildScene({ ...v, backdrop: false }, '')
  // The surface painting rides the waterline up as you sink; the water below it continues in its bottom colour.
  const bg =
    zone === 0
      ? `<rect width="1600" height="1000" fill="${at(at(BACKGROUNDS, 0).stops, at(BACKGROUNDS, 0).stops.length - 1)}"/><g transform="translate(0 ${surfaceLine(shown) - SURFACE_LINE})">${backgroundLayer(0)}</g>`
      : backgroundLayer(zone)
  // Fallback ladder: painting with all sprites, only common sprites, then the same with thinner extras (lite), then hand art, then no painting.
  const rungs: [boolean, Art][] = [[false, 'all'], [false, 'common'], [true, 'all'], [true, 'common'], [false, 'hand'], [true, 'hand']]
  const from = rungs.findIndex(([, art]) => art === (v.art ?? 'all'))
  let prev = Infinity
  for (const [lite, art] of rungs.slice(from)) {
    const painted = buildScene({ ...v, backdrop: true, lite, art }, bg)
    // A rung not smaller than the one before (guests drawn with <use> turn into hand copies) is skipped.
    if (painted.length >= prev) continue
    prev = painted.length
    if (painted.length < SVG_LIMIT) return painted
  }
  return buildScene({ ...v, backdrop: false, art: 'hand' }, '')
}

function buildScene(v: View, bgLayer: string): string {
  const shown = v.previewPct ?? v.pct
  const [topC, bottomC] = water(shown)
  // Tint the light veil with the water so deep zones read as a pale sea, not a grey band.
  const veil = mix(topC, '#ffffff', 0.86)
  const svg = (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">` +
    `<style>${CSS}</style>` +
    `<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${topC}"/><stop offset="1" stop-color="${bottomC}"/></linearGradient>` +
    CAUSTICS_DEFS +
    DEFS +
    (v.backdrop ? bgLayer : `<rect width="1600" height="1000" fill="url(#sea)"/>`) +
    // A zone change crossfades the water colour; at rest (or under Reduce Motion) the overlay is invisible.
    (v.enter && v.fromPct !== undefined
      ? `<linearGradient id="seaFrom" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${water(v.fromPct)[0]}"/><stop offset="1" stop-color="${water(v.fromPct)[1]}"/></linearGradient><rect class="fadeOut" width="1600" height="1000" fill="url(#seaFrom)" opacity="0"/>`
      : '') +
    (zoneOf(shown) === 1 || zoneOf(shown) === 2 ? `<rect width="1600" height="300" fill="url(#topLight)" opacity="${zoneOf(shown) === 1 ? 1 : 0.4}"/>` : '') +
    `<g class="${v.enter === 'up' ? 'enUp' : v.enter === 'down' ? 'enDown' : ''}">${life(zoneOf(shown), shown, v)}</g>` +
    // Night in the shallow zones (20:00-05:00 Korea time): a moonlit blue over the scene.
    (zoneOf(shown) >= 1 && zoneOf(shown) <= 2 && isNight(v) ? `<rect width="1600" height="1000" fill="#06123a" opacity="${isFullMoon(v) ? 0.3 : 0.45}"/>` : '') +
    `<rect width="1600" height="1000" fill="url(#vig)"/>` +
    (v.refilled ? refillBurst : '') +
    (v.enter ? rush(v.enter) : '') +
    // The desktop app frosts its side panels but not the transcript, so the scene veils the
    // middle itself, in the app's mode: light veil for dark text, dark veil for light text.
    `<linearGradient id="veilL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${veil}" stop-opacity="0"/><stop offset=".14" stop-color="${veil}" stop-opacity=".82"/><stop offset=".86" stop-color="${veil}" stop-opacity=".82"/><stop offset="1" stop-color="${veil}" stop-opacity="0"/></linearGradient>` +
    `<linearGradient id="veilD" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#030b16" stop-opacity="0"/><stop offset=".14" stop-color="#030b16" stop-opacity=".78"/><stop offset=".86" stop-color="#030b16" stop-opacity=".78"/><stop offset="1" stop-color="#030b16" stop-opacity="0"/></linearGradient>` +
    `<rect class="veil" x="380" y="0" width="940" height="1000"/>` +
    hud(v) +
    `</svg>`
  )
  return svg.replace('</style>', `</style><defs>${fishDefs(svg)}${spriteDefs(svg)}</defs>`)
}
