# subagent-status

[日本語](README_ja.md)

An OpenCode TUI plugin that lists running subagents right above the composer, one per line.

![Three Explore subagents listed above the composer](images/screenshot.png)

OpenCode itself only shows "↓ N subagents" below the composer, so you cannot tell what is running until you open the list. With this plugin, you can follow the state and latest activity of each subagent without taking your eyes off the composer.

## Installation

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

It is a TUI-only plugin, so it is registered in `plugins` of `cli.json`. Restart the OpenCode TUI after installing it.

## Usage

There is nothing to configure or operate. When a subagent starts, the list appears above the composer. The heading shows how many are running and changes to "No agents running" when all of them finish. A finished subagent stays in the list for three seconds so that you can read its outcome, and the list disappears once no rows are left.

Each row shows the following, from left to right.

| Item            | Example                         | Description                                                                                            |
| --------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| State           | `⠋` `✓` `✗`                     | A spinner while running. After it finishes, `✓` on success, or a red `✗` on failure or interruption    |
| Agent           | `Explore`                       | The agent of the subagent                                                                              |
| Title           | `Trace retries and backoff`     | The title of the subagent's session                                                                    |
| Model           | `Muse Ember 1.1 Free (default)` | The model name, with the variant in parentheses                                                        |
| Tokens          | `75.0k`                         | Tokens in the context as of the latest response                                                        |
| Elapsed         | `1m 23s`                        | Time since it started. It does not restart when the parent sends further instructions                  |
| Latest activity | `Grep: #runRetry`               | The latest tool call and its first string input. After it finishes, `done`, `failed`, or `interrupted` |

When the terminal is too narrow, the latest activity and then the title are truncated.

While you are viewing a subagent, the list shows only the subagents it started. To read the conversation of a subagent, press `↓` to open OpenCode's built-in list of subagents and pick it there.

## Requirements

Tested with OpenCode 2.4.6.
