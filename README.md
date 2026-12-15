# opencode-plugins

[日本語README](README_ja.md)

My [OpenCode](https://opencode.ai) plugins.

## Plugins

| Plugin                                                | Type        | Description                                                                                                                            |
| ----------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [auto-mode](packages/auto-mode/README.md)             | Server, TUI | Lets a model approve or block tool calls instead of asking you, like Claude Code's auto mode.                                          |
| [sidechat](packages/sidechat/README.md)               | TUI         | Browse question history with `/btw` and investigate further in a read-only OpenCode that `/side` opens on a fork in the terminal pane. |
| [subagent-status](packages/subagent-status/README.md) | TUI         | Lists running subagents above the composer, one per line.                                                                              |

![auto-mode blocking a force push the user did not ask for](packages/auto-mode/images/screenshot.png)

![sidechat's /side opening a read-only OpenCode in the right terminal pane](packages/sidechat/images/screenshot.png)

![Subagents listed above the composer by subagent-status](packages/subagent-status/images/screenshot.png)

## Installation

Each plugin lives in its own directory under `packages/` and is installed with a Git specifier. The plugins are not published to npm.

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

With `#main`, OpenCode checks for updates on startup and every 24 hours, and installs new commits by itself.

To pin a version, specify a tag from [Releases](https://github.com/mjun0812/opencode-plugins/releases). A plugin pinned to a tag is not updated automatically; update it with `opencode plugin update`.

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#v0.1.0::path:packages/subagent-status'
```

```bash
# List installed plugins
opencode plugin list
# Check for updates and apply them
opencode plugin check
opencode plugin update
# Remove
opencode plugin remove 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

## Development

Tools are managed with [mise](https://mise.jdx.dev).

```bash
mise install
bun install
prek run --all-files
```

To try a plugin from your checkout, put the absolute path of its directory in `plugins` of `cli.json` or `opencode.json`.

```json
{
  "plugins": ["/path/to/opencode-plugins/packages/subagent-status"]
}
```
