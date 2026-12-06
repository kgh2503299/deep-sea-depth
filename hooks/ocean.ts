// Pure logic and the SVG scene: no `$` here, so tests can call it directly.

export type Reading = { pct: number; resetsAt?: string }
export type Week = { pct: number; maxPct: number; resetsAt?: string }
export type View = {
  hasData: boolean
  pct: number // weekly usage, 0..100
  maxPct: number // highest weekly usage seen this week
  oxygen?: number // 5-hour window left, 0..100; undefined when unknown
  refillMs?: number // until the 5-hour window resets
}

// Each zone takes 20% of the weekly limit; depths are the real zone bounds.
const BOUNDS = [0, 200, 1000, 4000, 6000, 11000]
export const ZONES = ['햇빛층', '박명층', '자정층', '심해층', '초심해층']
// Water colours [top, bottom] at 0, 20, 40, 60, 80, 100% usage.
const WATER: [string, string][] = [
  ['#5fd3e6', '#1588c0'],
  ['#1d86c0', '#0b4a7e'],
  ['#0c3f6e', '#062448'],
  ['#061c38', '#030e20'],
  ['#030c1a', '#01050c'],
  ['#01060e', '#000000'],
]

const HOUR = 3_600_000
const at = <T>(xs: readonly T[], i: number): T => xs[Math.max(0, Math.min(xs.length - 1, i))] as T

export const clampPct = (p: number) => Math.min(100, Math.max(0, Number.isFinite(p) ? p : 0))
export const zoneOf = (pct: number) => Math.min(4, Math.floor(clampPct(pct) / 20))

export function depthFromPct(pct: number): number {
  const p = clampPct(pct)
  const i = zoneOf(p)
  const lo = at(BOUNDS, i)
  const hi = at(BOUNDS, i + 1)
  return Math.round(lo + ((hi - lo) * (p - i * 20)) / 20)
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
  }
}

export const meters = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}m`

export function refillText(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000))
  const h = Math.floor(min / 60)
  const m = min % 60
  return h > 0 ? `${h}시간 ${m}분 뒤` : `${m}분 뒤`
}

export function altOf(v: View): string {
  if (!v.hasData) return '바다 수면 배경, 사용량 정보 없음'
  const o = v.oxygen === undefined ? '' : `, 산소 ${Math.round(v.oxygen)}%`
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
  const p = clampPct(pct) / 20
  const i = Math.min(4, Math.floor(p))
  const a = at(WATER, i)
  const b = at(WATER, i + 1)
  return [mix(a[0], b[0], p - i), mix(a[1], b[1], p - i)]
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

const fish = (c: string) =>
  `<ellipse rx="30" ry="13" fill="${c}"/><path d="M-26 0L-46-13L-46 13Z" fill="${c}"/><circle cx="17" cy="-3" r="2.6" fill="#012"/>`

const turtle =
  `<ellipse cx="62" rx="13" ry="10" fill="#79b57d"/><ellipse cx="20" cy="-30" rx="26" ry="9" fill="#79b57d" transform="rotate(-25 20 -30)"/>` +
  `<ellipse cx="20" cy="30" rx="26" ry="9" fill="#79b57d" transform="rotate(25 20 30)"/><ellipse cx="-40" cy="-18" rx="14" ry="6" fill="#79b57d"/>` +
  `<ellipse cx="-40" cy="18" rx="14" ry="6" fill="#79b57d"/><ellipse rx="52" ry="32" fill="#3f7a4c"/>` +
  `<path d="M-30 0H30M-15-24L-15 24M15-24L15 24" stroke="#2c5a37" stroke-width="3"/><circle cx="68" cy="-3" r="2.4" fill="#012"/>`

const diver =
  `<path d="M-60-6L-118-20M-60 6L-118 18" stroke="#1d2b3a" stroke-width="14" stroke-linecap="round"/>` +
  `<path d="M-116-20L-150-38L-142-8ZM-116 18L-150 4L-142 34Z" fill="#f5c84b"/>` +
  `<rect x="-62" y="-15" width="96" height="30" rx="15" fill="#1d2b3a"/><rect x="-50" y="-32" width="62" height="17" rx="8" fill="#f2a93b"/>` +
  `<path d="M20 8L60 26" stroke="#1d2b3a" stroke-width="10" stroke-linecap="round"/>` +
  `<circle cx="46" cy="-2" r="16" fill="#1d2b3a"/><rect x="48" y="-11" width="15" height="11" rx="3" fill="#9fe7ff"/>`

const shark =
  `<path d="M-112 0L-162-46L-142 0L-162 40Z" fill="#5f7385"/><path d="M-10-26L12-72L32-28Z" fill="#5f7385"/>` +
  `<path d="M-120 0C-80-30 40-34 110-6L132 0L110 8C40 26-80 22-120 0Z" fill="#6b8193"/>` +
  `<path d="M-90 8C-30 22 50 22 108 6C50 14-30 14-90 8Z" fill="#c8d6df"/><path d="M10 14L-6 52L34 16Z" fill="#5f7385"/>` +
  `<path d="M70-6v12M78-7v12M86-7v11" stroke="#46586a" stroke-width="2"/><circle cx="96" cy="-6" r="3" fill="#0b1520"/>`

const whale =
  `<path d="M-290 0L-380-62L-352 0L-380 60Z" fill="#284766"/>` +
  `<path d="M-300 0C-240-90 120-112 280-22C304 0 292 32 252 42C100 82-200 72-300 0Z" fill="#2f5277"/>` +
  `<path d="M-200 30C-60 70 120 66 250 40" stroke="#9fb9d1" stroke-width="3" fill="none" opacity=".5"/>` +
  `<path d="M-180 42C-60 74 110 70 230 50" stroke="#9fb9d1" stroke-width="3" fill="none" opacity=".4"/>` +
  `<path d="M60 40L0 112L104 52Z" fill="#284766"/><circle cx="200" cy="10" r="5" fill="#0b1520"/>`

const sub = (lit: boolean) =>
  (lit ? `<path d="M140-10L560-130L560 130L140 10Z" fill="#fff6c2" opacity=".14"/>` : '') +
  `<ellipse cx="-152" rx="10" ry="30" fill="#7b6a2a"/><rect x="-146" y="-6" width="12" height="12" fill="#7b6a2a"/>` +
  `<rect x="-140" y="-40" width="280" height="80" rx="40" fill="#f2c230"/><rect x="-30" y="-82" width="72" height="46" rx="10" fill="#e0ae1c"/>` +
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
  `<path d="M0 0C40-26 130-24 200 0C130 24 40 26 0 0Z" fill="#b8575a"/><path d="M200 0L236-26L232 26Z" fill="#b8575a"/>` +
  `<circle cx="22" cy="-6" r="9" fill="#f6e7b0"/><circle cx="24" cy="-6" r="4" fill="#111"/>`

const angler =
  `<path d="M40-40Q90-110 130-60" stroke="#3a2f26" stroke-width="4" fill="none"/>` +
  `<g class="glow"><circle cx="132" cy="-58" r="22" fill="#7ff6ff" opacity=".25"/><circle cx="132" cy="-58" r="9" fill="#cffcff"/></g>` +
  `<path d="M-90 0L-140-34L-128 0L-140 34Z" fill="#2a211b"/>` +
  `<path d="M-100 0C-90-60 40-74 90-20L60 6L96 30C40 70-90 56-100 0Z" fill="#33281f"/>` +
  `<path d="M60 6L96 30L90-20Z" fill="#100b08"/>` +
  [66, 74, 82].map(x => `<path d="M${x} ${-14 + (x - 66) / 2}l4 10l4-10Z" fill="#f2efe6"/>`).join('') +
  `<circle cx="40" cy="-24" r="6" fill="#d9f7ff"/>`

const jelly = (c: string) =>
  `<g class="glow">` +
  [-28, -12, 4, 20].map(x => `<path d="M${x} 0q10 30 0 60t0 60" stroke="${c}" stroke-width="3" fill="none" opacity=".6"/>`).join('') +
  `<path d="M-46 0C-46-60 46-60 46 0Q23 10 0 0Q-23 10-46 0Z" fill="${c}" opacity=".55"/></g>`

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

// ---------- scene ----------

const CSS =
  `.swimR{animation:swimR 80s linear -40s infinite}@keyframes swimR{from{transform:translateX(-1300px)}to{transform:translateX(1300px)}}` +
  `.swimL{animation:swimL 110s linear -55s infinite}@keyframes swimL{from{transform:translateX(1300px)}to{transform:translateX(-1300px)}}` +
  `.bob{animation:bob 7s ease-in-out infinite}@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}` +
  `.bub{animation:bub 5.5s ease-in infinite}@keyframes bub{from{transform:translateY(0);opacity:.85}to{transform:translateY(-240px);opacity:0}}` +
  `.snow{animation:snow 40s linear infinite}@keyframes snow{from{transform:translateY(-1000px)}to{transform:translateY(1000px)}}` +
  `.ray{animation:ray 10s ease-in-out infinite}@keyframes ray{0%,100%{opacity:.16}50%{opacity:.3}}` +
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

function life(zone: number, pct: number, oxygen: number | undefined): string {
  const nb = oxygen === undefined ? 3 : Math.ceil(oxygen / 20)
  const parts: string[] = []
  const seabed = (c: string) =>
    parts.push(`<path d="M0 905Q400 870 800 905T1600 895V1000H0Z" fill="${c}"/>`)

  if (zone <= 1) {
    const rays = [120, 420, 760, 1080].map(
      (x, i) => `<path class="ray" style="animation-delay:-${i * 2.5}s" d="M${x} 0H${x + 90}L${x + 260} 1000H${x + 60}Z" fill="#ffffff"/>`,
    )
    parts.push(`<g opacity="${zone === 0 ? 1 : 0.35}">${rays.join('')}</g>`)
  }
  if (zone === 0) {
    if (pct < 4) parts.push(`<path d="M0 34Q100 14 200 34T400 34T600 34T800 34T1000 34T1200 34T1400 34T1600 34V0H0Z" fill="#bff3ff" opacity=".7"/>`)
    parts.push(`<path d="M0 930Q300 900 640 935T1300 925T1600 930V1000H0Z" fill="#e8d39a"/>`)
    parts.push(g(140, 945, 1, coral), g(560, 955, 0.8, coral), g(1180, 950, 0.9, coral))
    const school = [[0, 0], [70, -30], [60, 34], [140, 6], [130, -50], [200, 30]]
      .map(([x, y], i) => g(x ?? 0, y ?? 0, 0.8, fish(i % 2 ? '#ffb02e' : '#3fd0ff')))
      .join('')
    parts.push(`<g transform="translate(500 620)"><g class="swimR">${school}</g></g>`)
    parts.push(g(900, 300, 1, turtle, 'swimL', true))
    parts.push(g(330, 420, 1, `<g class="bob">${diver}</g>`))
    parts.push(bubbles(400, 385, nb))
  } else if (zone === 1) {
    parts.push(g(700, 250, 0.9, whale, 'swimL', true))
    parts.push(g(500, 560, 1.1, shark, 'swimR'))
    parts.push(g(1000, 760, 0.6, fish('#456d8f'), 'swimR'), g(1060, 790, 0.5, fish('#456d8f'), 'swimR'))
    parts.push(g(330, 760, 0.9, `<g class="bob">${sub(false)}</g>`))
    parts.push(bubbles(355, 680, nb))
  } else {
    // Marine snow everywhere below the twilight zone; glowing specks deeper still.
    const snow = scatter(70, 7)
      .map(([x, y, r]) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(1 + r * 2).toFixed(1)}" fill="${zone >= 3 && r > 0.7 ? '#8ff7ff' : '#d8e6f0'}" opacity="${(0.25 + r * 0.45).toFixed(2)}"/>`)
      .join('')
    parts.push(`<g class="snow">${snow}</g><g class="snow" style="animation-delay:-20s">${snow}</g>`)
    if (zone === 2) {
      seabed('#0b1a2a')
      parts.push(g(110, 880, 1, wreck))
      parts.push(g(900, 360, 0.9, squid, 'swimL', true))
      parts.push(g(420, 300, 0.8, `<g class="bob">${sub(true)}</g>`))
      parts.push(bubbles(440, 230, nb))
    } else if (zone === 3) {
      seabed('#050a12')
      parts.push(g(320, 720, 1.2, `<g class="bob">${angler}</g>`))
      parts.push(g(720, 230, 1, `<g class="bob">${jelly('#b98cff')}</g>`))
      parts.push(g(1080, 430, 0.8, `<g class="bob" style="animation-delay:-3s">${jelly('#6ff0e0')}</g>`))
      parts.push(g(300, 330, 0.7, sub(true), 'swimR'))
    } else {
      parts.push(`<path d="M0 1000V660L240 720L330 860L520 1000Z" fill="#05070c"/><path d="M1600 1000V640L1330 720L1180 860L1040 1000Z" fill="#05070c"/>`)
      parts.push(g(900, 900, 0.9, snailfish, 'swimL', true), g(1100, 940, 0.7, snailfish, 'swimL', true), g(700, 860, 0.6, snailfish, 'swimL', true))
      parts.push(g(560, 300, 0.7, `<g class="bob" style="animation-delay:-2s">${jelly('#ff8fd0')}</g>`))
      parts.push(g(480, 520, 0.7, `<g class="bob">${sub(true)}</g>`))
      parts.push(bubbles(500, 470, nb))
    }
  }
  return parts.join('')
}

function hud(v: View): string {
  const top = 225
  const len = 450
  const y = (p: number) => (top + (len * clampPct(p)) / 100).toFixed(1)
  const stops = WATER.map((c, i) => `<stop offset="${i / 5}" stop-color="${c[0]}"/>`).join('')
  const ticks = BOUNDS.map(
    (d, i) => `<path d="M100 ${top + 90 * i}H122" stroke="#cfe8ff" stroke-width="2"/><text x="94" y="${top + 90 * i + 5}" font-size="13" fill="#cfe8ff" text-anchor="end">${meters(d)}</text>`,
  ).join('')
  const depth = v.hasData
    ? `<path d="M96 ${y(v.maxPct)}H126" stroke="#ffd166" stroke-width="3"/><path d="M96 ${y(v.maxPct)}l-12-7v14Z" fill="#ffd166"/>` +
      `<path d="M96 ${y(v.pct)}H126" stroke="#ffffff" stroke-width="3"/><path d="M126 ${y(v.pct)}l16-9v18Z" fill="#ffffff"/>` +
      `<text x="150" y="725" font-size="21" font-weight="bold" fill="#ffffff" text-anchor="middle">현재 ${meters(depthFromPct(v.pct))}</text>` +
      `<text x="150" y="751" font-size="14" fill="#cfe8ff" text-anchor="middle">${ZONES[zoneOf(v.pct)]}</text>` +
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
    (v.refillMs !== undefined
      ? `<text x="230" y="645" font-size="12" fill="#cfe8ff" text-anchor="middle">${refillText(v.refillMs)}</text><text x="230" y="663" font-size="12" fill="#cfe8ff" text-anchor="middle">충전</text>`
      : '')

  return (
    `<g class="hud"><svg x="1360" y="100" width="240" height="800" viewBox="0 0 300 1000">` +
    `<linearGradient id="zg" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>` +
    `<rect x="16" y="160" width="268" height="660" rx="20" fill="#020c18" fill-opacity=".72" stroke="#ffffff" stroke-opacity=".15"/>` +
    `<text x="110" y="198" font-size="18" font-weight="bold" fill="#ffffff" text-anchor="middle">수심</text>` +
    `<text x="230" y="198" font-size="18" font-weight="bold" fill="#ffffff" text-anchor="middle">산소</text>` +
    `<rect x="104" y="${top}" width="14" height="${len}" rx="7" fill="url(#zg)" stroke="#cfe8ff" stroke-opacity=".4"/>` +
    ticks + depth + tank +
    `</svg></g>`
  )
}

export function sceneSvg(v: View): string {
  const [topC, bottomC] = water(v.pct)
  // Tint the light veil with the water so deep zones read as a pale sea, not a grey band.
  const veil = mix(topC, '#ffffff', 0.86)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">` +
    `<style>${CSS}</style>` +
    `<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${topC}"/><stop offset="1" stop-color="${bottomC}"/></linearGradient>` +
    `<rect width="1600" height="1000" fill="url(#sea)"/>` +
    life(zoneOf(v.pct), v.pct, v.oxygen) +
    // The desktop app frosts its side panels but not the transcript, so the scene veils the
    // middle itself, in the app's mode: light veil for dark text, dark veil for light text.
    `<linearGradient id="veilL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${veil}" stop-opacity="0"/><stop offset=".14" stop-color="${veil}" stop-opacity=".82"/><stop offset=".86" stop-color="${veil}" stop-opacity=".82"/><stop offset="1" stop-color="${veil}" stop-opacity="0"/></linearGradient>` +
    `<linearGradient id="veilD" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#030b16" stop-opacity="0"/><stop offset=".14" stop-color="#030b16" stop-opacity=".78"/><stop offset=".86" stop-color="#030b16" stop-opacity=".78"/><stop offset="1" stop-color="#030b16" stop-opacity="0"/></linearGradient>` +
    `<rect class="veil" x="380" y="0" width="940" height="1000"/>` +
    hud(v) +
    `</svg>`
  )
}
