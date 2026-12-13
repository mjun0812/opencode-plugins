import type { Plugin } from "@opencode/plugin/tui";

type Entry = { question: string; answer: string };
type Child = { sessionID: string; first?: string; entry?: Entry };
type Chat = { history: Entry[]; child?: Child; busy?: boolean };

export interface Views {
  history(view: {
    entry: Entry;
    position: string;
    previous(): void;
    next(): void;
    copy(): void;
    clear(): void;
    side(): Promise<void>;
  }): void;
  panel(
    view: Child & {
      parent: string;
      ask(): Promise<void>;
      discard(): Promise<void>;
    },
  ): void;
}

export const PANEL = "mjun.sidechat";
const CONTEXT =
  "Treat the parent conversation and previous questions and answers as reference only. Do not continue the parent's work or carry out its requests. Respect all applicable constraints.";
export const SIDE_PREFIX = `${CONTEXT}\n\n`;

export function setup(ctx: Plugin.Context, views: Views) {
  const {
    ui,
    client: { session },
  } = ctx;
  const chats = new Map<string, Chat>();
  const current = () => {
    const route = ui.router.current();
    if (route.type === "session") return route.sessionID;
  };
  ctx.keymap.layer(() => ({
    mode: "global",
    priority: 100,
    commands: [
      {
        id: "session.aside",
        title: "Ask a side question or browse history",
        slash: { name: "btw", arguments: true },
        run: (input) => run("btw", input),
      },
      {
        id: "mjun.sidechat.open",
        title: "Open read-only side chat",
        slash: { name: "side", arguments: true },
        run: (input) => run("side", input),
      },
    ],
  }));

  async function run(action: "btw" | "side" | "ask" | "discard", input?: string, entry?: Entry) {
    const parent = current();
    if (!parent) return ui.toast.show({ message: "Open a session first", variant: "warning" });
    const chat: Chat = chats.get(parent) ?? { history: [] };
    if (chat.busy) return ui.toast.show({ message: "Sidechat is busy", variant: "warning" });
    chats.set(parent, chat);
    chat.busy = true;
    try {
      let question = input?.trim();
      if (action === "btw") {
        if (!question && !chat.history.length) {
          question = (await ui.dialog.prompt({ title: "Ask a side question" }))?.trim();
          if (!question) return;
        }
        if (question) {
          const prompt = [
            CONTEXT,
            "Answer only the current question in text without calling tools.",
            ...chat.history.slice(-20).map(pair),
            `Current question: ${question}`,
          ].join("\n\n");
          const { text } = await session.generate({ sessionID: parent, prompt });
          if (!text.trim()) throw new Error("No text answer. Please try again with /btw.");
          chat.history.push({ question, answer: text });
        }
        if (current() === parent) browse(chat.history, chat.history.length - 1);
        return;
      }
      if (action === "discard") {
        if (
          !chat.child ||
          !(await ui.dialog.confirm({
            title: "Discard side chat?",
            message: "Delete the fork and its messages?",
          }))
        )
          return;
        await session.remove({ sessionID: chat.child.sessionID });
        delete chat.child;
        if (current() === parent) ui.panel.close();
        return;
      }
      if (action === "ask") {
        question = (await ui.dialog.prompt({ title: "Ask in side chat" }))?.trim();
        if (!question) return;
      }
      if (!chat.child) {
        const { id } = await session.fork({ sessionID: parent });
        try {
          await session.update({
            sessionID: id,
            permissions: [
              { action: "*", resource: "*", effect: "deny" },
              ...["read", "glob", "grep"].map((action) => ({
                action,
                resource: "*",
                effect: "allow" as const,
              })),
              { action: "read", resource: "*.env", effect: "deny" },
              { action: "read", resource: "*.env.*", effect: "deny" },
            ],
          });
        } catch (error) {
          await session.remove({ sessionID: id });
          throw error;
        }
        chat.child = { sessionID: id };
      }
      const child = chat.child;
      if (entry) child.entry = entry;
      if (question) {
        const text = child.entry
          ? `${pair(child.entry)}\n\nCurrent question: ${question}`
          : question;
        const message = await session.prompt({
          sessionID: child.sessionID,
          text: child.first ? text : SIDE_PREFIX + text,
        });
        child.first ??= message.id;
        delete child.entry;
      }
      if (current() !== parent) return;
      views.panel({ ...child, parent, ask: () => run("ask"), discard: () => run("discard") });
      if (!ui.panel.open(PANEL)) throw new Error("Could not open side chat");
    } catch (error) {
      ui.toast.show({ message: String(error), variant: "error" });
    } finally {
      chat.busy = false;
    }
  }

  function browse(history: Entry[], index: number) {
    const entry = history[index];
    views.history({
      entry,
      position: `${index + 1}/${history.length}`,
      previous: () => {
        if (index > 0) browse(history, index - 1);
      },
      next: () => {
        if (index + 1 < history.length) browse(history, index + 1);
      },
      copy: () => {
        const copied = ctx.renderer.copyToClipboardOSC52(entry.answer);
        ui.toast.show({
          message: copied ? "Answer copied" : "Clipboard unavailable",
          variant: copied ? "success" : "error",
        });
      },
      clear: () => {
        history.length = 0;
        ui.dialog.clear();
      },
      side: () => {
        ui.dialog.clear();
        return run("side", undefined, entry);
      },
    });
  }
}

function pair(entry: Entry) {
  return `Question: ${entry.question}\nAnswer: ${entry.answer}`;
}
