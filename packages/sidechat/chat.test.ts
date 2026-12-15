import { expect, test } from "bun:test";
import type { Plugin } from "@opencode/plugin/tui";
import type { KeymapCommand } from "@opencode/plugin/tui/context";
import { setup, type Views } from "./chat";

type Rule = { action: string; resource: string; effect: string };
type Call = {
  method: string;
  sessionID?: string;
  prompt?: string;
  text?: string;
  permissions?: Rule[];
  key?: string;
  value?: unknown;
  command?: string;
  args?: string[];
  cwd?: string;
  ptyID?: string;
  id?: string;
};
type Terminal = { id: string; sessionID: string; status: "running" | "exited" };

// 本体が保存の完了後に反映する端末paneの状態を、画面に出た後の値として読むために待つ。
const settle = () => new Promise((resolve) => setTimeout(resolve));

function fixture(answers: string[] = []) {
  let parent = "alpha";
  let route = "session";
  let agent = "build";
  let commands: readonly KeymapCommand[] = [];
  let dialog!: Parameters<Views["history"]>[0];
  let input = "";
  let failure = "";
  let shown: string | undefined;
  let forks = 0;
  let ptys = 0;
  const toasts: { message: string; variant: string }[] = [];
  const copies: string[] = [];
  const calls: Call[] = [];
  const deleted = new Set<string>();
  const forkAgents = new Map<string, string>();
  const terminals: Terminal[] = [];
  const agentRules: Rule[] = [{ action: "*", resource: "*", effect: "allow" }];
  const parentRules: Rule[] = [];
  function record(method: string, request: object) {
    calls.push({ method, ...request });
    if (failure === method) throw new Error(method);
  }
  function exists(sessionID: string) {
    if (deleted.has(sessionID))
      throw Object.assign(new Error("Session not found"), {
        _tag: "SessionNotFoundError",
        sessionID,
      });
  }
  const session = {
    get: async ({ sessionID }: { sessionID: string }) => {
      exists(sessionID);
      return {
        id: sessionID,
        agent: forkAgents.get(sessionID) ?? agent,
        permissions: parentRules,
        location: { directory: `/work/${sessionID}` },
      };
    },
    fork: async (request: { sessionID: string }) => {
      record("fork", request);
      const id = `child${++forks}`;
      forkAgents.set(id, agent);
      return { id, agent };
    },
    update: async (request: { sessionID: string }) => {
      exists(request.sessionID);
      record("update", request);
    },
    prompt: async (request: { sessionID: string }) => {
      exists(request.sessionID);
      record("prompt", request);
      return { id: `message${calls.length}` };
    },
    remove: async (request: { sessionID: string }) => {
      exists(request.sessionID);
      record("remove", request);
      deleted.add(request.sessionID);
    },
    generate: async (request: { sessionID: string }) => {
      record("generate", request);
      return { text: answers.shift() ?? `reply${calls.length}!` };
    },
  };
  const persistentPty = {
    list: async ({ sessionID }: { sessionID: string }) =>
      terminals.filter((t) => t.sessionID === sessionID),
    create: async (request: { sessionID: string }) => {
      record("pty.create", request);
      const terminal: Terminal = {
        id: `pty${++ptys}`,
        sessionID: request.sessionID,
        status: "running",
      };
      terminals.push(terminal);
      return terminal;
    },
    remove: async (request: { ptyID: string }) => {
      record("pty.remove", request);
      const index = terminals.findIndex((t) => t.id === request.ptyID);
      if (index < 0) throw new Error("PTY not found");
      terminals.splice(index, 1);
    },
  };
  const ctx = {
    client: {
      session,
      agent: { get: async () => ({ data: { permissions: agentRules } }) },
      experimental: {
        persistentPty,
        session: {
          instructions: {
            entry: {
              put: async (request: { sessionID: string }) => {
                exists(request.sessionID);
                record("instructions.put", request);
              },
            },
          },
        },
      },
    },
    renderer: { copyToClipboardOSC52: (text: string) => !!copies.push(text) },
    keymap: {
      layer: (make: () => { commands: readonly KeymapCommand[] }) => (commands = make().commands),
      // 本体の terminal.toggle と同じく、表示中なら隠し、それ以外は親sessionの最後の端末を出す。
      // 本体は隠した状態を保存の完了後に反映するので、反映までは表示中のままに見える。
      commands: () => [
        {
          id: "terminal.toggle",
          title: shown ? "Hide terminal pane" : "Show terminal pane",
          run: () => {},
        },
        ...commands,
      ],
      dispatch: (id: string) => {
        calls.push({ method: "dispatch", id });
        if (id !== "terminal.toggle") return;
        if (shown) setTimeout(() => (shown = undefined));
        else shown = terminals.filter((t) => t.sessionID === parent).at(-1)?.id;
      },
    },
    ui: {
      router: {
        current: () =>
          route === "session" ? { type: "session", sessionID: parent } : { type: route },
      },
      toast: { show: (toast: { message: string; variant: string }) => toasts.push(toast) },
      dialog: { prompt: async () => input, clear: () => {} },
    },
  } as unknown as Plugin.Context;
  setup(ctx, { history: (value) => (dialog = value) });
  async function run(name: string, text?: string) {
    const command = commands.find((c) => c.slash?.name === name);
    expect(command).toBeDefined();
    await command!.run(text);
    await settle();
  }
  return {
    calls,
    toasts,
    terminals,
    deleted,
    agentRules,
    parentRules,
    copies,
    of: (method: string) => calls.filter((c) => c.method === method),
    btw: (q?: string) => run("btw", q),
    side: (q?: string) => run("side", q),
    get dialog() {
      return dialog;
    },
    get shown() {
      return shown;
    },
    openTerminal(id: string) {
      terminals.push({ id, sessionID: parent, status: "running" });
    },
    showTerminal: (id: string) => (shown = id),
    hideTerminal: () => (shown = undefined),
    switchAgent: (name: string) => (agent = name),
    switch: (id: string) => (parent = id),
    leave: () => (route = "home"),
    input: (s: string) => (input = s),
    fail: (s: string) => (failure = s),
  };
}

test("recent history reaches generate without writing to the parent", async () => {
  const f = fixture();
  for (let i = 1; i <= 22; i++) await f.btw(`ask${i}!`);
  expect(f.calls.map((c) => [c.method, c.sessionID])).toEqual(
    Array(22).fill(["generate", "alpha"]),
  );
  const prompt = f.calls.at(-1)!.prompt!;
  expect(prompt).toMatch(/parent conversation.*reference/i);
  expect(prompt).toMatch(/do not continue/i);
  expect(prompt).toMatch(/without calling tools/i);
  expect(prompt).toMatch(/applicable constraints/i);
  expect(prompt).toMatch(/current question:\s*ask22!$/i);
  expect(prompt).not.toContain("ask1!");
  expect(prompt).not.toContain("reply1!");
  for (let i = 2; i <= 21; i++) {
    expect(prompt).toContain(`ask${i}!`);
    expect(prompt).toContain(`reply${i}!`);
  }
  expect(prompt).toContain("ask22!");
  expect(f.dialog.entry.answer).toBe("reply22!");
});

test.each(["", " \n\t"])("empty answer %j allows a clean retry", async (empty) => {
  const f = fixture([empty, "ok"]);
  await f.btw("check files");
  expect(f.dialog).toBeUndefined();
  expect(f.toasts[0].message).toMatch(/try again|retry/i);
  await f.btw("retry");
  expect(f.dialog.position).toBe("1/1");
  expect(f.dialog.entry).toEqual({ question: "retry", answer: "ok" });
  expect(f.calls[1].prompt).not.toContain("check files");
});

test("browse copy clear and prompt again", async () => {
  const f = fixture();
  f.input("first");
  await f.btw();
  await f.btw("second");
  await f.btw();
  expect(f.dialog.entry.question).toBe("second");
  f.dialog.previous();
  f.dialog.copy();
  expect(f.copies[0]).toContain("reply1!");
  f.dialog.next();
  expect(f.dialog.entry.answer).toBe("reply2!");
  f.dialog.clear();
  f.input("third");
  await f.btw();
  expect(f.calls).toHaveLength(3);
  expect(f.calls[2].prompt).toContain("third");
  expect(f.calls[2].prompt).not.toContain("second");
});

test("side forks the parent with read-only rules and the reference instruction", async () => {
  const f = fixture();
  await f.side();
  expect(f.of("fork").map((c) => c.sessionID)).toEqual(["alpha"]);
  const update = f.of("update");
  expect(update.map((c) => c.sessionID)).toEqual(["child1"]);
  const rules = update[0].permissions!;
  for (const action of ["edit", "shell", "subagent", "unknown_tool", "read", "grep", "glob"]) {
    expect(
      rules.findLast((r) => [action, "*"].includes(r.action) && r.resource === "*")?.effect,
    ).toBe(["read", "grep", "glob"].includes(action) ? "allow" : "deny");
  }
  expect(rules.findLast((r) => r.action === "read" && r.resource === "*.env")?.effect).toBe("deny");
  const instructions = f.of("instructions.put");
  expect(instructions.map((c) => c.sessionID)).toEqual(["child1"]);
  expect(instructions[0].value).toMatch(/parent conversation.*reference/i);
  expect(instructions[0].value).toMatch(/do not continue/i);
  expect(f.toasts).toEqual([]);
});

test("side opens the fork with OpenCode in a terminal of the parent session", async () => {
  const f = fixture();
  await f.side();
  expect(f.of("pty.create")).toEqual([
    expect.objectContaining({
      sessionID: "alpha",
      command: process.execPath,
      args: ["--session", "child1"],
      cwd: "/work/alpha",
    }),
  ]);
});

test.each([
  ["Show terminal pane", undefined, 1],
  ["Hide terminal pane", "shell", 2],
] as const)("side shows its terminal when the toggle reads %s", async (_, visible, times) => {
  const f = fixture();
  if (visible) {
    f.openTerminal(visible);
    f.showTerminal(visible);
  }
  await f.side();
  expect(f.of("dispatch").map((c) => c.id)).toEqual(Array(times).fill("terminal.toggle"));
  expect(f.shown).toBe("pty1");
  expect(f.calls.findIndex((c) => c.method === "pty.create")).toBeLessThan(
    f.calls.findIndex((c) => c.method === "dispatch"),
  );
});

test.each(["hidden", "shown"])(
  "reopening a running last terminal while %s only shows it again",
  async (pane) => {
    const f = fixture();
    await f.side();
    if (pane === "hidden") f.hideTerminal();
    const before = f.calls.length;
    await f.side();
    const after = f.calls.slice(before).map((c) => c.method);
    expect(after).not.toContain("fork");
    expect(after).not.toContain("pty.create");
    expect(after).not.toContain("pty.remove");
    expect(after).toContain("dispatch");
    expect(f.shown).toBe("pty1");
    expect(f.terminals.map((t) => t.id)).toEqual(["pty1"]);
  },
);

test.each(["exited", "not last"])(
  "reopening replaces a terminal that is %s but keeps the fork",
  async (state) => {
    const f = fixture();
    await f.side();
    if (state === "exited") f.terminals[0].status = "exited";
    else f.openTerminal("shell");
    await f.side();
    expect(f.of("fork")).toHaveLength(1);
    expect(f.of("pty.remove").map((c) => c.ptyID)).toEqual(["pty1"]);
    expect(f.of("pty.create").map((c) => c.args)).toEqual([
      ["--session", "child1"],
      ["--session", "child1"],
    ]);
    expect(f.terminals.map((t) => t.id).at(-1)).toBe("pty2");
    expect(f.shown).toBe("pty2");
    expect(f.toasts).toEqual([]);
  },
);

test("side with a question sends it unchanged before showing the terminal", async () => {
  const f = fixture();
  await f.side("investigate");
  expect(f.of("prompt")).toEqual([
    expect.objectContaining({ sessionID: "child1", text: "investigate" }),
  ]);
  expect(f.calls.findIndex((c) => c.method === "prompt")).toBeLessThan(
    f.calls.findIndex((c) => c.method === "dispatch"),
  );
  expect(f.shown).toBe("pty1");
});

test("an agent change starts a new fork in a new terminal", async () => {
  const f = fixture();
  await f.side();
  f.switchAgent("plan");
  await f.side();
  expect(f.of("fork")).toHaveLength(2);
  expect(f.of("pty.create").at(-1)!.args).toEqual(["--session", "child2"]);
  expect(f.of("update").at(-1)!.sessionID).toBe("child2");
  expect(f.shown).toBe(f.terminals.at(-1)!.id);
  expect(f.toasts).toEqual([]);
});

test("a fork deleted elsewhere is replaced on the next side", async () => {
  const f = fixture();
  await f.side();
  f.deleted.add("child1");
  await f.side("again");
  expect(f.of("fork")).toHaveLength(2);
  expect(f.of("prompt").map((c) => c.sessionID)).toEqual(["child2"]);
  expect(f.of("pty.create").at(-1)!.args).toEqual(["--session", "child2"]);
  expect(f.toasts).toEqual([]);
});

test.each(["hidden", "shown"])(
  "s moves the shown pair into the fork instructions and shows the terminal while the pane is %s",
  async (pane) => {
    const f = fixture();
    if (pane === "shown") {
      f.openTerminal("shell");
      f.showTerminal("shell");
    }
    await f.btw("first");
    await f.btw("second");
    f.dialog.previous();
    await f.dialog.side();
    await settle();
    const instructions = f.of("instructions.put");
    expect(instructions.length).toBeGreaterThan(0);
    expect(instructions.every((c) => c.sessionID === "child1")).toBe(true);
    const context = instructions.find((c) => /reference/i.test(String(c.value)))!;
    const pair = instructions.find((c) => String(c.value).includes("first"))!;
    expect(pair.key).not.toBe(context.key);
    expect(pair.value).toContain("reply1!");
    expect(pair.value).not.toContain("second");
    expect(f.of("prompt")).toEqual([]);
    expect(f.shown).toBe("pty1");
  },
);

test("restrictions are reapplied from the parent on each side", async () => {
  const f = fixture();
  f.agentRules.push(
    { action: "read", resource: "*.pem", effect: "deny" },
    { action: "gr?p", resource: "*", effect: "ask" },
  );
  f.parentRules.push({ action: "glob", resource: "*", effect: "deny" });
  await f.side();
  function decision(action: string, resource: string) {
    return f
      .of("update")
      .at(-1)!
      .permissions!.findLast(
        (r) => [action, "*"].includes(r.action) && [resource, "*"].includes(r.resource),
      )?.effect;
  }
  expect(decision("read", "*.pem")).toBe("deny");
  expect(decision("read", "notes.md")).toBe("allow");
  expect(decision("grep", "*")).toBe("ask");
  expect(decision("glob", "*")).toBe("deny");
  f.agentRules.push({ action: "read", resource: "*", effect: "ask" });
  await f.side();
  expect(f.of("update").map((c) => c.sessionID)).toEqual(["child1", "child1"]);
  expect(decision("read", "notes.md")).toBe("ask");
});

test("side outside a session warns without forking or opening a terminal", async () => {
  const f = fixture();
  f.leave();
  await f.side("question");
  expect(f.toasts).toEqual([expect.objectContaining({ variant: "warning" })]);
  expect(f.of("fork")).toEqual([]);
  expect(f.of("pty.create")).toEqual([]);
});

test("a failed terminal reports an error and removes the new fork", async () => {
  const f = fixture();
  f.fail("pty.create");
  await f.side();
  expect(f.toasts).toEqual([expect.objectContaining({ variant: "error" })]);
  expect(f.of("remove").map((c) => c.sessionID)).toEqual(["child1"]);
  expect(f.of("dispatch")).toEqual([]);
  f.fail("");
  await f.side();
  expect(f.of("pty.create").at(-1)!.args).toEqual(["--session", "child2"]);
  expect(f.shown).toBe("pty1");
});

test("parents keep separate history and forks", async () => {
  const f = fixture();
  await f.btw("private");
  await f.side("one");
  f.switch("beta");
  await f.btw("public");
  expect(f.of("generate").at(-1)!.prompt).not.toContain("private");
  await f.side("two");
  expect(f.of("fork").map((c) => c.sessionID)).toEqual(["alpha", "beta"]);
  expect(f.of("pty.create").at(-1)).toEqual(
    expect.objectContaining({ sessionID: "beta", args: ["--session", "child2"] }),
  );
  f.switch("alpha");
  await f.btw();
  expect(f.dialog.entry.question).toBe("private");
  await f.side("three");
  expect(f.of("prompt").at(-1)!.sessionID).toBe("child1");
  expect(f.of("fork")).toHaveLength(2);
});
