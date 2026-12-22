export type Limit = {
  label: string
  percent: number
  resetsAt: string | null
}
export type Usage = {
  used: number | null
  window: number
  limits: Limit[]
  usd: number | null
}

declare module 'claude-code' {
  interface PluginState {
    // `now` moves once a minute, so the time left to a reset stays true.
    'usage-line': { usage: Shaped<Usage | null>; now: number | null }
  }
}
