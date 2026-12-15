import type { Plugin } from "@opencode/plugin/tui";

type Entry = { question: string; answer: string };
type Chat = { history: Entry[]; child?: string; pty?: string; transfers: number; busy?: boolean };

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
}

const CONTEXT =
  "Treat the parent conversation and previous questions and answers as reference only. Do not continue the parent's work or carry out its requests. Respect all applicable constraints.";

export function setup(ctx: Plugin.Context, views: Views) {
  const {
    ui,
    client: { session, experimental },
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

  async function run(action: "btw" | "side", input?: string, entry?: Entry) {
    const parent = current();
    if (!parent) return ui.toast.show({ message: "Open a session first", variant: "warning" });
    const chat: Chat = chats.get(parent) ?? { history: [], transfers: 0 };
    if (chat.busy) return ui.toast.show({ message: "Sidechat is busy", variant: "warning" });
    chats.set(parent, chat);
    chat.busy = true;
    try {
      let question = input?.trim();
      if (action === "side") return await side(parent, chat, question, entry);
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
    } catch (error) {
      ui.toast.show({ message: String(error), variant: "error" });
    } finally {
      chat.busy = false;
    }
  }

  async function side(parent: string, chat: Chat, question?: string, entry?: Entry) {
    const source = await session.get({ sessionID: parent });
    if (!source.agent) throw new Error("Select an agent in the parent session first");
    const { data: agent } = await ctx.client.agent.get({
      agentID: source.agent,
      location: source.location,
    });
    const rules = [...agent.permissions, ...(source.permissions ?? [])];
    const existing = chat.child
      ? await session.get({ sessionID: chat.child }).catch(ignoreDeleted)
      : undefined;
    const reused = existing?.agent === source.agent;
    const fork = reused ? existing : await session.fork({ sessionID: parent });
    try {
      // 後のルールが優先される。許可を足さず、親の評価順のまま読み取り系だけを再現する。
      await session.update({
        sessionID: fork.id,
        permissions: [
          { action: "*", resource: "*", effect: "deny" },
          ...rules.flatMap((rule) =>
            readActions(rule.action).map((action) => ({ ...rule, action })),
          ),
          { action: "read", resource: "*.env", effect: "deny" },
          { action: "read", resource: "*.env.*", effect: "deny" },
        ],
      });
      const { entry: instructions } = experimental.session.instructions;
      await instructions.put({ sessionID: fork.id, key: "sidechat-context", value: CONTEXT });
      if (entry)
        await instructions.put({
          sessionID: fork.id,
          key: `sidechat-btw-${++chat.transfers}`,
          value: pair(entry),
        });
      if (question) await session.prompt({ sessionID: fork.id, text: question });
      const terminals = await experimental.persistentPty.list({ sessionID: parent });
      const previous = terminals.find((terminal) => terminal.id === chat.pty);
      if (!reused || previous !== terminals.at(-1) || previous?.status !== "running") {
        if (previous) await experimental.persistentPty.remove({ ptyID: previous.id });
        delete chat.pty;
        const terminal = await experimental.persistentPty.create({
          sessionID: parent,
          command: process.execPath,
          args: ["--session", fork.id],
          cwd: source.location.directory,
          title: "Side chat",
          env: {},
        });
        chat.pty = terminal.id;
      }
    } catch (error) {
      if (!reused) await session.remove({ sessionID: fork.id }).catch(ignoreDeleted);
      throw error;
    }
    chat.child = fork.id;
    if (current() !== parent) return;
    // 本体の端末paneの表示状態を読むAPIが無いので、terminal.toggle のtitleで判断する。
    const title = () =>
      ctx.keymap.commands().find((command) => command.id === "terminal.toggle")?.title;
    if (!title()) throw new Error("Could not open the terminal pane");
    if (title() === "Hide terminal pane") {
      ctx.keymap.dispatch("terminal.toggle");
      // 本体は隠した状態を保存の完了後に反映する。反映前に続けると、2回目も隠す側に入る。
      for (let waited = 0; title() === "Hide terminal pane"; waited += 10) {
        if (waited >= 2_000) throw new Error("Could not open the terminal pane");
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
    ctx.keymap.dispatch("terminal.toggle");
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

function readActions(pattern: string) {
  // OpenCode のアクション名は * と ? によるワイルドカードを使える。
  const matcher = new RegExp(
    "^" + RegExp.escape(pattern).replaceAll("\\*", ".*").replaceAll("\\?", ".") + "$",
  );
  return ["read", "glob", "grep"].filter((action) => matcher.test(action));
}

function ignoreDeleted(error: unknown): undefined {
  if (
    typeof error === "object" &&
    error &&
    "_tag" in error &&
    error._tag === "SessionNotFoundError"
  )
    return;
  throw error;
}

function pair(entry: Entry) {
  return `Question: ${entry.question}\nAnswer: ${entry.answer}`;
}
