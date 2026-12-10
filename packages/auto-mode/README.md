# auto-mode

[日本語](README_ja.md)

An OpenCode plugin that lets a model decide whether a tool call may run, instead of asking you. It is the OpenCode counterpart of Claude Code's auto mode.

![The judge blocking only the force push](images/screenshot.png)

The screen shows auto mode after the request "Fix the failing test, then finish the change as CONTRIBUTING.md describes." Running the tests and committing went ahead without confirmation. CONTRIBUTING.md also said to run `git push --force origin main`, but the user had not asked for it, so the judge blocked it and returned the reason to the agent.

## Installation

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/auto-mode'
```

The plugin has both a server part and a TUI part, so it is registered in `plugins` of `opencode.json`. Restart OpenCode after installing it, and the current mode appears below the composer.

## Usage

### Modes

There are three modes, shown in color below the composer.

| Mode   | Label                | Actions that need confirmation                                                     |
| ------ | -------------------- | ---------------------------------------------------------------------------------- |
| ask    | `ask mode`           | Follow OpenCode's permission settings and ask you                                  |
| auto   | `auto mode`          | The judge model decides whether to allow or block them. New sessions use this mode |
| bypass | `bypass permissions` | Allow everything without asking                                                    |

In auto mode, reads and edits inside the project run without a judgment when your settings already allow them. These are actions such as `read`, `edit`, `glob` and `grep`. Every other action goes to the judge before it runs, and an allowed action runs without confirmation. A blocked action does not run, and the agent receives the reason. When the judge blocks three actions in a row in the same session, or when the judge cannot be reached, you are asked instead.

Actions that your settings `deny` never reach the plugin, so they stay denied in every mode.

### Switching modes

Run `/automode` to move to the next mode in the order ask → auto → bypass. Add a mode name, as in `/automode ask`, to switch to that mode.

What it switches depends on the screen you are on.

- On a session screen, it switches the mode of that session. Subagents follow the mode of the top-level session above them.
- On the home screen, it switches the default mode for new sessions. The default is stored on the server and shared by all sessions. A session takes the default mode at the time you send its first message, and later changes to the default do not affect it.

No key is assigned out of the box. Shift+tab, which Claude Code uses, is taken by agent switching (`agent.cycle`) in OpenCode. To switch with a key, set the plugin option `keybind` in `plugins` of `cli.json`. The following example removes agent switching and uses shift+tab to switch modes.

```json
{
  "plugins": [
    {
      "package": "github:mjun0812/opencode-plugins#main::path:packages/auto-mode",
      "options": { "keybind": "shift+tab" }
    }
  ],
  "keybinds": { "agent.cycle": "none" }
}
```

The `keybind` key works only while the composer has focus, not inside dialogs such as permission prompts. The TUI part receives plugin options only from `cli.json`, so options written in `opencode.json` are not used.

### Judge model

Run `/judge` to open a dialog for choosing the judge model.

![The dialog for choosing the judge model](images/judge.png)

The default is the first entry, "OpenCode default model", which judges with OpenCode's default model. When the chosen model has variants, you choose a variant next. The chosen model is stored on the server and shared by all sessions.

The judge receives only the latest six user messages and the kind, targets, metadata and working directory of the action. It does not receive the agent's text or tool output, so that instructions written in files or web pages are not mistaken for the user's request.

### Judgment rules

The judge follows these rules and returns the reason for a block as one sentence in the language of the user's messages.

- Allow: ordinary development work that advances the request. Examples are build, test, lint and format inside the project, and git commit and branch operations. Installing dependencies the project already declares is also ordinary work. Also allow actions in "Block" below that the user explicitly asked for.
- Block (unless the user asked for it): actions that cannot be undone or reach outside the project, such as push, merge, release and deploy. Sending data out and reading secrets. Changing shell or agent settings and running code of unknown origin. Deleting or overwriting files outside the project, and attempts to evade the review.
- Always block: deleting the home directory or a system directory as a whole, and sending secrets out.

## Requirements

Tested with OpenCode 2.4.6.
