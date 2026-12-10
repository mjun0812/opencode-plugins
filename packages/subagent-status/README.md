# subagent-status

[日本語](README_ja.md)

An OpenCode TUI plugin that lists running subagents right above the composer, one per line.

OpenCode itself only shows "↓ N subagents" below the composer, so you cannot tell what is running until you open the list. This plugin shows the following for each subagent on a single line.

- State: a spinner while running, `✓` or `✗` after it finishes
- Agent name and session title
- Model name and variant
- Tokens currently in the context
- Time elapsed since it started
- The latest tool call and its input, or the outcome after it finishes

A finished subagent stays in the list for three seconds so that you can read its outcome.

## Installation

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

It is a TUI-only plugin, so it is registered in `plugins` of `cli.json`. Restart the OpenCode TUI after installing it.

## Requirements

Tested with OpenCode 2.4.6.

## mjun-orchestrate workers

When the orchestrator of the [mjun-orchestrate](https://github.com/mjun0812/skills) skill runs in a Herdr pane, the plugin also lists the state and latest activity of its workers in the same place. Nothing is shown in an environment without the `HERDR_PANE_ID` environment variable.
