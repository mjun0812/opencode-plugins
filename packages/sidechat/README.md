# sidechat

[日本語README](README_ja.md)

An OpenCode TUI plugin for asking questions without adding messages to your main conversation. It adds history to the built-in `/btw` command. For further investigation, `/side` opens a read-only OpenCode on a fork of the conversation in the terminal pane on the right.

![A follow-up question on the forked conversation in the read-only OpenCode in the right terminal pane](images/screenshot.png)

## Installation

Requires OpenCode 2.5.1 or later. This TUI-only plugin is registered in `plugins` in `cli.json`.

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/sidechat'
```

## Usage

### `/btw`

Open a session and enter `/btw What does this function return?`. The plugin asks the model to answer in text without using tools, using the parent conversation and the last 20 questions and answers as context. The answer appears in a dialog. Empty answers are not saved. Use `/btw` to try again.

Use `/btw` alone to reopen the latest answer. If the history is empty, a prompt opens instead.

| Key       | Action                                                                           |
| --------- | -------------------------------------------------------------------------------- |
| `←` / `→` | Browse previous and next answers                                                 |
| `c`       | Copy the answer (requires a terminal with OSC 52 support)                        |
| `x`       | Clear question history for this session                                          |
| `s`       | Pass the current question and answer to the side chat and open the terminal pane |
| `Esc`     | Close                                                                            |

### `/side`

Enter `/side`. On first use, the plugin forks the parent session and starts OpenCode on the fork in the terminal pane on the right of the parent session. The terminal pane appears in the same place as the one opened with the built-in `/terminal`. In the nested OpenCode, you ask questions in the same prompt as the main one, and tool output and approval requests work the same way.

The fork is instructed to use the parent conversation as context without continuing the parent's work. The fork can only use `read`, `glob`, and `grep`, and cannot read `.env` files. Edits and shell commands are rejected.

Add a question, as in `/side Find the callers`, to send it to the fork before the terminal pane opens. After you hide the terminal pane, `/side` shows the same terminal again. If you exited the nested OpenCode or opened another terminal afterward, the plugin starts OpenCode on the same fork in a new terminal.

Each `/side` applies the read restrictions of the parent agent and session to the fork. If you switch agents or delete the fork elsewhere, the next `/side` creates a new fork.

The TUI keeps fork and terminal links in memory for each parent. Exiting the TUI drops those links, and the next `/side` creates a new fork. OpenCode retains the forked sessions.
