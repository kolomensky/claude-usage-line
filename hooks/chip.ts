// The line as one SVG: a ring, a label, a percent and a detail for each figure.
// Drawn so, it scales with its words to the width the desktop gives it, which no
// size of Text does.

export type Level = 'calm' | 'warning' | 'error'

const LEVELS: readonly Level[] = ['calm', 'warning', 'error']

// Percent used from which a ring and its figure turn amber, then red.
const WARN_AT = 80
const ALARM_AT = 95

export const levelOf = (percent: number): Level =>
  percent >= ALARM_AT ? 'error' : percent >= WARN_AT ? 'warning' : 'calm'

// [light, dark]: the drawing follows the app's theme by itself.
type Pair = readonly [string, string]
const TRACK: Pair = ['#D9D9D5', '#454543']
const MUTED: Pair = ['#6A6A66', '#A3A39E']
const RING: Record<Level, Pair> = {
  calm: ['#0E9F8A', '#2CC9B0'],
  warning: ['#E59500', '#FFB938'],
  error: ['#E5484D', '#FF6B6F'],
}
const FIGURE: Record<Level, Pair> = {
  calm: ['#171716', '#F4F4F2'],
  warning: ['#8F5700', '#FFB938'],
  error: ['#C2292F', '#FF8A8D'],
}

const css = (at: 0 | 1) =>
  `.t{stroke:${TRACK[at]}}.m{fill:${MUTED[at]}}` +
  LEVELS.map(l => `.f-${l}{stroke:${RING[l][at]}}.v-${l}{fill:${FIGURE[l][at]}}`).join('')

const STYLE = `<style>${css(0)}@media (prefers-color-scheme: dark){${css(1)}}</style>`

const arc = (percent: number) => {
  const filled = Math.min(100, Math.max(0, percent))

  return filled === 0
    ? ''
    : `<circle class="f-${levelOf(percent)}" cx="10.5" cy="10.5" r="8.5" pathLength="100" stroke-dasharray="${filled} 100" transform="rotate(-90 10.5 10.5)"/>`
}

const ringBody = (percent: number) => `<circle class="t" cx="10.5" cy="10.5" r="8.5"/>${arc(percent)}`

export const ringSource = (percent: number) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 21 21" fill="none" stroke-width="3.5">' +
  `${STYLE}${ringBody(percent)}</svg>`

const FONT_PX = 10
const ROW_HEIGHT = 12
const RING_PX = 10
const GAP = 4
const CHIP_GAP = 14
// The line stops growing here, so a very wide window does not get a headline.
const MAX_SCALE = 1.6
// Under this the words are too small to read, and the line takes two rows.
const MIN_SCALE = 0.95
// A desktop cell's width, roughly: the surface tells its columns, not pixels.
const CELL_PX = 7.5

// Advance widths of the system font at 100px, for the characters 32 to 126.
const WIDTHS: Record<400 | 600, readonly number[]> = {
  400: [
    21, 27, 40, 60, 60, 81, 67, 25, 32, 32, 40, 60, 21, 43, 21, 28, 61, 44, 57, 59, 60, 58, 62, 55, 60, 62, 21, 21, 60,
    60, 60, 49, 87, 64, 60, 69, 68, 55, 53, 71, 70, 22, 50, 60, 52, 83, 70, 73, 58, 73, 60, 59, 58, 70, 63, 92, 63, 61,
    62, 32, 28, 32, 60, 53, 50, 50, 55, 50, 55, 51, 30, 55, 54, 21, 21, 49, 20, 80, 53, 53, 55, 55, 31, 47, 30, 53, 48,
    72, 47, 49, 47, 32, 22, 32, 60,
  ],
  600: [
    20, 30, 44, 63, 63, 86, 69, 26, 36, 36, 43, 63, 23, 44, 23, 29, 64, 47, 59, 62, 63, 61, 64, 56, 63, 64, 23, 23, 63,
    63, 63, 52, 88, 67, 63, 70, 69, 57, 54, 72, 72, 25, 54, 64, 54, 85, 71, 75, 60, 75, 63, 62, 59, 70, 66, 95, 67, 65,
    63, 36, 29, 36, 63, 56, 50, 53, 58, 53, 58, 54, 34, 58, 57, 23, 23, 52, 23, 84, 56, 56, 58, 58, 35, 50, 34, 56, 51,
    77, 51, 52, 49, 36, 23, 36, 63,
  ],
}
// The arrow, and a guess for any other character.
const WIDE = 92
// The font spaces its letters wider at small sizes than at 100px.
const SMALL_SIZE_FACTOR = { 400: 1.04, 600: 1.1 }

const widthOf = (text: string, weight: 400 | 600) => {
  const sum = [...text].reduce((w, c) => w + (WIDTHS[weight][c.charCodeAt(0) - 32] ?? WIDE), 0)

  return Math.round(sum * FONT_PX * SMALL_SIZE_FACTOR[weight]) / 100
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export type Figure = { label: string; percent: number | null; detail: string }
type Chip = { body: string; width: number }

// `percent` null draws the words alone. `textLength` holds each word to the
// width laid out for it, whatever font the surface falls back to.
const chip = ({ label, percent, detail }: Figure): Chip => {
  const level = percent === null ? 'calm' : levelOf(percent)
  let x = 0
  let body = ''
  if (percent !== null) {
    body += `<g transform="translate(0 ${(ROW_HEIGHT - RING_PX) / 2}) scale(${RING_PX / 21})" fill="none" stroke-width="3.5">${ringBody(percent)}</g>`
    x = RING_PX + GAP
  }
  const words: [string, string, 400 | 600][] = [
    [label, 'm', 400],
    [percent === null ? '' : `${percent}%`, `v-${level}`, 600],
    [detail, 'm', 400],
  ]
  for (const [text, tone, weight] of words) {
    if (text === '') continue
    const w = widthOf(text, weight)
    body += `<text class="${tone}" x="${x.toFixed(2)}" y="9.5" font-weight="${weight}" textLength="${w}">${escape(text)}</text>`
    x += w + GAP
  }

  return { body, width: x - GAP }
}

const rowWidth = (row: readonly Chip[]) =>
  row.reduce((w, c) => w + c.width, 0) + CHIP_GAP * Math.max(0, row.length - 1)

const widest = (rows: readonly (readonly Chip[])[]) => Math.max(...rows.map(rowWidth))

// The split whose longer row is the shortest, so the words stay largest.
const inTwoRows = (chips: readonly Chip[]) => {
  let best: (readonly Chip[])[] = [chips]
  for (let i = 1; i < chips.length; i++) {
    const rows = [chips.slice(0, i), chips.slice(i)]
    if (widest(rows) < widest(best)) best = rows
  }

  return best
}

const rowBody = (row: readonly Chip[], y: number) => {
  let x = 0
  let body = ''
  for (const c of row) {
    body += `<g transform="translate(${x.toFixed(2)} ${y})">${c.body}</g>`
    x += c.width + CHIP_GAP
  }

  return body
}

// The markup states the widest the line may grow to. Drawn with no width of its
// own, it takes the slot's up to that, its height in step.
export const lineSource = (figures: readonly Figure[], columns: number) => {
  const chips = figures.map(chip)
  const isTight = (columns * CELL_PX) / rowWidth(chips) < MIN_SCALE
  const rows = isTight ? inTwoRows(chips) : [chips]
  const width = Math.ceil(widest(rows))
  const height = ROW_HEIGHT * rows.length

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * MAX_SCALE)}" height="${Math.round(height * MAX_SCALE)}" viewBox="0 0 ${width} ${height}" ` +
    `font-family="-apple-system, system-ui, 'Segoe UI', sans-serif" font-size="${FONT_PX}">` +
    `${STYLE}${rows.map((row, i) => rowBody(row, i * ROW_HEIGHT)).join('')}</svg>`
  )
}
