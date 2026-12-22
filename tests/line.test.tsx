import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'usage-line',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const NOW = Date.parse('2026-12-22T21:11:00.000Z')
const in3h59 = '2026-12-23T01:10:00.000Z'
const in3d = '2026-12-26T09:00:00.000Z'

// Resets are shown in local time, so the expected words follow the machine's zone.
const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (iso: string) => `${pad(new Date(iso).getHours())}:${pad(new Date(iso).getMinutes())}`
const day = (iso: string) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(iso).getDay()]
const soon = `3h 59m → ${hhmm(in3h59)}`
const week = `3d 11h → ${day(in3d)} ${hhmm(in3d)}`

const usage = {
  startedAt: 0,
  rateLimits: [
    { kind: 'five_hour', percentUsed: 2.4, resetsAt: in3h59 },
    { kind: 'seven_day', percentUsed: 38, resetsAt: in3d },
  ],
  context: {
    window: 1000000,
    tokens: 111000,
    breakdown: { totalTokens: 115180, rawMaxTokens: 600000 },
  },
}

// On the desktop the words are inside the chips' SVG, in reading order.
const wordsIn = (sources: unknown[]) =>
  sources.flatMap(s => [...String(s).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]))

const measured = { context: { window: 1000000 }, rateLimits: [] }

test('rings with figures on graphical surfaces, glyphs in the terminal', async ($, on) => {
  on('clock.now', () => ({ value: NOW }))
  on('session.usage', () => ({ value: usage as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure({ ...measured, changed: ['context'] })

  const words = ['Context', '19%', '115k / 600k', '5h', '2%', soon, 'Week', '38%', week]

  for (const surface of ['vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).toEqual(words)
    const rings = await ui.findAll({ type: 'Svg' })
    expect(rings.map(r => r.props.alt)).toEqual(['Context: 19% used', '5h: 2% used', 'Week: 38% used'])
    expect(String(rings[2]?.props.source)).toContain('stroke-dasharray="38 100"')
    await ui.unmount()
  }

  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const lines = await desktop.findAll({ type: 'Svg' })
  expect(wordsIn(lines.map(c => c.props.source))).toEqual(words)
  expect(lines.map(c => c.props.alt)).toEqual([
    `Context 19% 115k / 600k, 5h 2% ${soon}, Week 38% ${week}`,
  ])
  // No width of its own: the surface stretches it to the slot.
  expect(lines[0]?.props.width).toBe(undefined)
  await desktop.unmount()

  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await terminal.findAll({ type: 'Text' })).map(t => t.text)).toEqual([
    '◔', 'Context', '19%', '115k / 600k', '○', '5h', '2%', soon, '◑', 'Week', '38%', week,
  ])
  await terminal.unmount()
})

test('before the first reading the band is left to the engine', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('without a clock the figures still show', async ($, on) => {
  on('session.usage', () => ({ value: usage as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure({ ...measured, changed: ['context'] })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(wordsIn((await ui.findAll({ type: 'Svg' })).map(c => c.props.source))).toEqual([
    'Context', '19%', '115k / 600k', '5h', '2%', 'Week', '38%',
  ])
  await ui.unmount()
})

test('a ring and its figure turn amber at 80% and red at 95%', async ($, on) => {
  let percent = 0
  on('session.usage', () => ({
    value: { ...usage, rateLimits: [{ kind: 'five_hour', percentUsed: percent }] } as never,
  }))
  on('session.measure', (_, e) => ({ changed: e.changed }))

  for (const [value, color, fill] of [
    [0, 'text', null],
    [79, 'text', 'calm'],
    [80, 'warning', 'warning'],
    [94, 'warning', 'warning'],
    [95, 'error', 'error'],
    [100, 'error', 'error'],
  ] as const) {
    percent = value
    await $.session.measure({ ...measured, changed: ['rateLimits'] })

    const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const line = String((await desktop.find({ type: 'Svg' }))?.props.source)
    // The context's arc stands first; an empty ring has a track and no arc.
    const arcs = [...line.matchAll(/<circle class="f-(\w+)"/g)].map(m => m[1])
    expect(arcs).toEqual(fill === null ? ['calm'] : ['calm', fill])
    const tones = [...line.matchAll(/<text class="v-(\w+)"/g)].map(m => m[1])
    expect(tones).toEqual(['calm', color === 'text' ? 'calm' : color])
    await desktop.unmount()

    const vscode = await $.ui.mount({ ...BAND, surface: 'vscode' })
    const figure = (await vscode.findAll({ type: 'Text' })).find(t => t.text === `${value}%`)
    expect(figure?.props.color).toBe(color)
    await vscode.unmount()
  }
})

test('the line takes two rows where one would be too small to read', async ($, on) => {
  on('clock.now', () => ({ value: NOW }))
  on('session.usage', () => ({ value: usage as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure({ ...measured, changed: ['context'] })

  for (const [bodyColumns, height] of [[100, 12], [40, 24]] as const) {
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'desktop' })
    const line = String((await ui.find({ type: 'Svg' }))?.props.source)
    expect(line.match(/viewBox="0 0 \d+ (\d+)"/)?.[1]).toBe(String(height))
    await ui.unmount()
  }
})

test('the app\'s own limits, Fable among them, win over the engine\'s', async ($, on) => {
  const windows = [
    { label: '5-hour limit', percentUsed: 3, resetsAt: in3h59 },
    { label: 'Weekly · all models', percentUsed: 6, resetsAt: in3d },
    { label: 'Weekly · Fable', percentUsed: 96, resetsAt: in3d },
  ]
  let calls = 0
  on('clock.now', () => ({ value: NOW }))
  on('mcp.call', () => {
    calls += 1
    return { value: { content: [{ type: 'text', text: JSON.stringify({ plan: { status: 'ok', windows } }) }] } as never }
  })
  on('session.usage', () => ({ value: { ...usage, cost: { usd: 1.234 } } as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  for (let i = 0; i < 2; i++) await $.session.measure({ ...measured, changed: ['context'] })
  expect(calls).toBe(1)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(wordsIn((await ui.findAll({ type: 'Svg' })).map(c => c.props.source))).toEqual([
    'Context', '19%', '115k / 600k',
    '5h', '3%', soon,
    'Week', '6%', week,
    'Fable', '96%',
    'Session', '~$1.23',
  ])
  await ui.unmount()
})

test('a reset reads by how far it is, and a model\'s own time shows when it differs', async ($, on) => {
  let limits: { kind: string; percentUsed: number; resetsAt: string }[] = []
  on('clock.now', () => ({ value: NOW }))
  on('session.usage', () => ({ value: { ...usage, rateLimits: limits } as never }))
  on('session.measure', (_, e) => ({ changed: e.changed }))

  const later = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString()
  limits = [
    { kind: 'a', percentUsed: 1, resetsAt: later(42) },
    { kind: 'b', percentUsed: 2, resetsAt: later(24 * 60) },
    { kind: 'c', percentUsed: 3, resetsAt: later(20 * 24 * 60) },
    { kind: 'd', percentUsed: 4, resetsAt: later(-5) },
  ]
  await $.session.measure({ ...measured, changed: ['rateLimits'] })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(wordsIn((await ui.findAll({ type: 'Svg' })).map(c => c.props.source)).slice(3)).toEqual([
    'a', '1%', `42m → ${hhmm(later(42))}`,
    'b', '2%', `1d 0h → ${day(later(24 * 60))} ${hhmm(later(24 * 60))}`,
    'c', '3%', `20d → Jan ${new Date(later(20 * 24 * 60)).getDate()}`,
    'd', '4%',
  ])
  await ui.unmount()
})
