# sidechat

[日本語README](README_ja.md)

An OpenCode TUI plugin for asking questions without adding messages to your main conversation. It adds history to the built-in `/btw` command. Press `s` to take a question and its answer into a separate panel for further investigation.

## Installation

Requires OpenCode 2.5.1 or later. This TUI-only plugin is registered in `plugins` in `cli.json`.

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/sidechat'
```

## Usage

### `/btw`

Open a session and enter `/btw What does this function return?`. The plugin asks the model to answer in text without using tools, using the parent conversation and the last 20 questions and answers as context. The answer appears in a dialog. Empty answers are not saved. Use `/btw` to try again.

Use `/btw` alone to reopen the latest answer. If the history is empty, a prompt opens instead.

| Key       | Action                                                                                         |
| --------- | ---------------------------------------------------------------------------------------------- |
| `←` / `→` | Browse previous and next answers                                                               |
| `c`       | Copy the answer (requires a terminal with OSC 52 support)                                      |
| `x`       | Clear question history for this session                                                        |
| `s`       | Show the current question and answer in the side panel and include them with the next question |
| `Esc`     | Close                                                                                          |

### `/side`

Enter `/side Find the callers`. On first use, the plugin forks the parent session and sends the question only to the child. The first question asks the model to use the parent conversation as context without continuing the parent's work. The child can only use `read`, `glob`, and `grep`. After closing the panel, use `/side` to reopen the same conversation or `/side question` to ask a follow-up.

| Key   | Action                                                                   |
| ----- | ------------------------------------------------------------------------ |
| `a`   | Enter a question                                                         |
| `p`   | Review a pending action and its targets, then allow it once or reject it |
| `d`   | Confirm deletion of the child session. The next use creates a new fork   |
| `Esc` | Close the panel and keep the conversation                                |

Each question uses the read restrictions of the parent agent and session. If you switch agents, open `/side` and press `d` to discard the old chat before asking another question. If you delete the child session elsewhere, the next `/side` starts a new conversation.

The TUI keeps question history and child session links in memory for each parent. Exiting the TUI drops those links, but OpenCode retains any child sessions you did not discard.
