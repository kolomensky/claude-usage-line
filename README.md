# usage-line

A [Claude Code](https://claude.com/claude-code) mod that keeps your context and plan limits in sight: one line above the prompt, always there, in the desktop app and in the terminal.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/line-dark.png">
  <img alt="The line: Context 19%, 115k of 600k; 5h 2%, resets in 3h 59m at 04:10; Week 6%, resets in 3d 11h on Sat 12:00; Fable 9%; Session about $1.23" src="docs/line-light.png">
</picture>

## What it shows

| Figure | Meaning |
|---|---|
| **Context** | How full the context window is, in percent and in tokens, measured against the window that auto-compact keeps to |
| **5h** | The 5-hour limit: percent used, time left, and the local time it resets |
| **Week** | The weekly limit for all models: percent used, time left, and the day and time it resets |
| **Fable** | The model's own weekly limit, if your plan has one. Its reset time shows only when it differs from the one before it |
| **Session** | What the session would cost at API list prices. An estimate: inside a subscription nothing is billed for it |

A ring and its figure turn amber at 80% and red at 95%:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/levels-dark.png">
  <img alt="The same line near the limits: Context 84% in amber, 5h 97% in red, Week 38% and Fable 62% in green" src="docs/levels-light.png">
</picture>

In the desktop app the line stretches to the full width, and its text grows with it. In a narrow window it takes two rows instead of shrinking:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/narrow-dark.png">
  <img alt="The line in a narrow window, in two rows" src="docs/narrow-light.png" width="420">
</picture>

The pictures are rendered with the mod's own drawing code and sample figures. In the app, the frame and the spacing around the line are the app's.

## Install

In the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `kolomensky/claude-usage-line`, then **Add plugin**.

At the prompt of a terminal session:

```
/plugin install usage-line --marketplace kolomensky/claude-usage-line
```

From a shell:

```bash
claude plugin install usage-line --marketplace kolomensky/claude-usage-line
```

New sessions show the line at once. Restart the ones that are already open.

You need a version of Claude Code that supports mods. The mod was built and tested on 2.1.354.

## Where it works

| Surface | Rings | Per-model limits |
|---|---|---|
| Desktop app | Yes | Yes |
| Terminal | As `○ ◔ ◑ ◕ ●` | No, Claude Code does not report them there |
| VS Code, mobile | Yes | No |

The desktop app is what the line was designed for. The other surfaces are covered by the tests only.

## How it works

- Context, limits and cost come from Claude Code itself, after each turn, tool call and compaction. The time left is recounted once a minute.
- Per-model limits come from the desktop app's own usage tool, at most once a minute. That tool is not a documented API: if it changes, the line falls back to the 5-hour and weekly limits.
- The mod only reads. It sends nothing anywhere, writes no files and does not touch your prompts or tool calls.

## Change it

| To change | Edit |
|---|---|
| The 80% and 95% thresholds | `WARN_AT` and `ALARM_AT` in `hooks/chip.ts` |
| The colors, for light and dark | `RING` and `FIGURE` in `hooks/chip.ts` |
| The largest text size | `MAX_SCALE` in `hooks/chip.ts` |

Check a change with:

```bash
claude plugin validate .
claude plugin test .
```

## License

[MIT](LICENSE)
