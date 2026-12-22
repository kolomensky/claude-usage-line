import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { levelOf, lineSource, ringSource } from './chip'
import type { Figure } from './chip'
import type { Limit, Usage } from '../types'

const usage = atom({ plugin: 'usage-line', key: 'usage' } as const, null, {
  shape: 'usage-3',
})
const now = atom({ plugin: 'usage-line', key: 'now' } as const, null)

const RING_PX = 14
const MINUTE_MS = 60_000
const PLAN_MAX_AGE_MS = MINUTE_MS
const LABELS: Record<string, string> = {
  five_hour: '5h',
  seven_day: 'Week',
  spend_limit: 'Budget',
}

// A terminal draws no SVG: a quarter-filled glyph stands for the ring there.
const ringGlyph = (percent: number) =>
  ['○', '◔', '◑', '◕', '●'][Math.min(4, Math.max(0, Math.round(percent / 25)))] ?? '○'

const short = (n: number) => `${Math.round(n / 1000)}k`

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number) => String(n).padStart(2, '0')

// Time left, then the local moment of the reset: '3h 59m → 04:10',
// '3d 11h → Sat 12:00', '20d → Jan 11'.
const resetText = (resetsAt: string | null, at: number | null) => {
  if (resetsAt === null || at === null) return ''
  const reset = new Date(resetsAt)
  const minutes = Math.floor((reset.getTime() - at) / MINUTE_MS)
  if (Number.isNaN(minutes) || minutes < 0) return ''

  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const clock = `${pad(reset.getHours())}:${pad(reset.getMinutes())}`
  if (hours < 1) return `${minutes}m → ${clock}`
  if (days < 1) return `${hours}h ${minutes % 60}m → ${clock}`
  if (days < 7) return `${days}d ${hours % 24}h → ${DAYS[reset.getDay()]} ${clock}`

  return `${days}d → ${MONTHS[reset.getMonth()]} ${reset.getDate()}`
}

// '5-hour limit' -> '5h', 'Weekly · all models' -> 'Week', 'Weekly · Fable' -> 'Fable'
const planLabel = (label: string) => {
  if (label.startsWith('5-hour')) return '5h'
  const model = label.split('·')[1]?.trim()

  return model === undefined ? label : model === 'all models' ? 'Week' : model
}

const parsePlan = (text: string): Limit[] | null => {
  const { plan } = JSON.parse(text) as {
    plan?: { windows?: { label: string; percentUsed: number; resetsAt?: string }[] }
  }
  if (!plan?.windows?.length) return null

  return plan.windows.map(w => ({
    label: planLabel(w.label),
    percent: Math.round(w.percentUsed),
    resetsAt: w.resetsAt ?? null,
  }))
}

let plan: { at: number; limits: Limit[] } | null = null

// The desktop app's own usage tool: it alone knows the per-model limits. A
// terminal session has no such server, and the engine's figures stand in.
const planLimits = async ($: EngineInterface): Promise<Limit[] | null> => {
  try {
    const at = await $.clock.now()
    if (plan !== null && at - plan.at < PLAN_MAX_AGE_MS) return plan.limits
    const { content } = await $.mcp.call('ccd_session_mgmt', 'get_usage', {})
    const limits = parsePlan(content.map(c => (c.type === 'text' ? c.text : '')).join(''))
    if (limits !== null) plan = { at, limits }

    return limits
  } catch {
    return null
  }
}

const tick = async ($: EngineInterface) => {
  const at = await $.clock.now()
  await update($, now, () => at)
}

const measure = async ($: EngineInterface) => {
  const fromApp = await planLimits($)
  const { context, rateLimits, cost } = await $.session.usage({ breakdown: 'summary' })
  const b = context.breakdown
  const next: Usage = {
    // The compaction window, not the model's: the one the app's own ring uses.
    used: b?.totalTokens ?? context.tokens ?? null,
    window: b?.rawMaxTokens ?? context.window,
    limits:
      fromApp ??
      rateLimits.map(l => ({
        label: LABELS[l.kind] ?? l.kind,
        percent: Math.round(l.percentUsed),
        resetsAt: l.resetsAt ?? null,
      })),
    usd: cost?.usd ?? null,
  }
  await update($, usage, () => next)
  await tick($)
}

// The line only observes: a failed reading leaves the last figures standing.
const refresh = ($: EngineInterface) => measure($).catch(() => undefined)

let timer: { cancel: () => void } | null = null

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    void refresh($)
    timer?.cancel()
    timer = $.clock.every(MINUTE_MS, () => tick($).catch(() => undefined))

    return started
  })

  on('session.measure', async ($, e, next) => {
    await refresh($)

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    void refresh($)

    return ran
  })

  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    void refresh($)

    return done
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const u = await read($, usage)
    if (u === null || e.props.hasSurvey) return next(e)

    const at = await read($, now)
    const fill = u.used === null ? null : Math.round((u.used / u.window) * 100)
    const parts = [
      ...(fill === null || u.used === null
        ? []
        : [{ label: 'Context', percent: fill, detail: `${short(u.used)} / ${short(u.window)}` }]),
      // A limit that resets together with the one before it (a model's week and
      // the whole week) does not repeat the time, to keep the line short.
      ...u.limits.map((l, i) => {
        const text = resetText(l.resetsAt, at)
        const before = u.limits[i - 1]
        const isRepeated = before !== undefined && resetText(before.resetsAt, at) === text

        return { label: l.label, percent: l.percent, detail: isRepeated ? '' : text }
      }),
    ]

    // `usd` is a list-price estimate; inside the plan nothing is billed for it.
    if (e.surface === 'desktop') {
      const { Box, Svg } = $.ui.resolve(e)
      const figures: Figure[] = [...parts]
      if (u.usd !== null) {
        figures.push({ label: 'Session', percent: null, detail: `~$${u.usd.toFixed(2)}` })
      }
      const alt = figures
        .map(f => [f.label, f.percent === null ? '' : `${f.percent}%`, f.detail].filter(Boolean).join(' '))
        .join(', ')

      // The negative margin takes back part of the padding the app puts around
      // the band.
      return (
        <Box width="100%" marginY={-0.25}>
          <Svg source={lineSource(figures, e.props.bodyColumns)} alt={alt} />
        </Box>
      )
    }

    const { Box, Text } = $.ui.resolve(e)
    const ring = (label: string, percent: number) => {
      if (e.surface === 'terminal') {
        const level = levelOf(percent)

        return <Text color={level === 'calm' ? 'success' : level}>{ringGlyph(percent)}</Text>
      }
      const { Svg } = $.ui.resolve(e)

      return (
        <Box flexShrink={0}>
          <Svg
            source={ringSource(percent)}
            alt={`${label}: ${percent}% used`}
            width={RING_PX}
            height={RING_PX}
          />
        </Box>
      )
    }

    return (
      <Box flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={2}>
        {parts.map(p => {
          const level = levelOf(p.percent)

          // Never shrinks, so a part that does not fit moves down whole.
          return (
            <Box flexDirection="row" flexShrink={0} alignItems="center" columnGap={1}>
              {ring(p.label, p.percent)}
              <Text size="caption" wrap="truncate-end" dimColor>{p.label}</Text>
              <Text
                size="caption"
                wrap="truncate-end"
                weight="semibold"
                tabular
                color={level === 'calm' ? 'text' : level}
              >
                {p.percent}%
              </Text>
              {p.detail !== '' && (
                <Text size="caption" wrap="truncate-end" dimColor tabular>{p.detail}</Text>
              )}
            </Box>
          )
        })}
        {u.usd !== null && (
          <Box flexShrink={0}>
            <Text size="caption" wrap="truncate-end" dimColor tabular>
              {`Session ~$${u.usd.toFixed(2)}`}
            </Text>
          </Box>
        )}
      </Box>
    )
  })
}
