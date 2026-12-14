import { expect, test } from "bun:test";
import type { Plugin } from "@opencode/plugin/tui";
import type { KeymapCommand } from "@opencode/plugin/tui/context";
import { reviewPermission, setup, type Views } from "./chat";

test.each([
  [true, "once"],
  [false, "reject"],
  [undefined, undefined],
] as const)("review only the pending side request: %s", async (answer, decision) => {
  const replies: unknown[] = [];
  const request = {
    sessionID: "child",
    id: "request",
    action: "grep",
    resources: ["hello", "world"],
  };
  let message = "";
  const ctx = {
    client: { permission: { reply: async (input: unknown) => replies.push(input) } },
    ui: {
      dialog: {
        confirm: async (options: { message: string }) => {
          message = options.message;
          return answer;
        },
      },
    },
  } as unknown as Plugin.Context;
  await reviewPermission(ctx, request);
  expect(message).toContain("hello");
  expect(message).toContain("world");
  expect(replies).toEqual(decision ? [{ sessionID: "child", requestID: "request", decision }] : []);
});

function fixture(answers: string[] = []) {
  let parent = "alpha";
  let agent = "build";
  let commands: readonly KeymapCommand[] = [];
  let dialog!: Parameters<Views["history"]>[0];
  let panel!: Parameters<Views["panel"]>[0];
  let opened = false;
  let input = "";
  let failure = "";
  const errors: string[] = [];
  const copies: string[] = [];
  const calls: {
    method: string;
    sessionID: string;
    prompt?: string;
    text?: string;
    permissions?: { action: string; effect: string; resource: string }[];
  }[] = [];
  let forks = 0;
  const deleted = new Set<string>();
  const agentRules = [{ action: "*", resource: "*", effect: "allow" }];
  const parentRules: typeof agentRules = [];
  const session = Object.fromEntries(
    ["generate", "get", "fork", "update", "prompt", "remove"].map((method) => [
      method,
      async (request: { sessionID: string }) => {
        if (deleted.has(request.sessionID))
          throw Object.assign(new Error("Session not found"), {
            _tag: "SessionNotFoundError",
            sessionID: request.sessionID,
          });
        if (method === "get")
          return {
            id: request.sessionID,
            agent: request.sessionID === parent ? agent : "build",
            permissions: parentRules,
          };
        calls.push({ method, ...request });
        if (failure === method) throw new Error(method);
        if (method === "fork") return { id: `child${++forks}`, agent: "build" };
        if (method === "generate") return { text: answers.shift() ?? `reply${calls.length}!` };
        return { id: `message${calls.length}` };
      },
    ]),
  );
  const ctx = {
    client: { session, agent: { get: async () => ({ data: { permissions: agentRules } }) } },
    renderer: { copyToClipboardOSC52: (text: string) => !!copies.push(text) },
    keymap: {
      layer: (make: () => { commands: readonly KeymapCommand[] }) => (commands = make().commands),
    },
    ui: {
      router: { current: () => ({ type: "session", sessionID: parent }) },
      toast: { show: ({ message }: { message: string }) => errors.push(message) },
      dialog: { prompt: async () => input, clear: () => {}, confirm: async () => true },
      panel: { open: () => (opened = true), close: () => (opened = false) },
    },
  } as unknown as Plugin.Context;
  const views: Views = { history: (value) => (dialog = value), panel: (value) => (panel = value) };
  setup(ctx, views);
  async function run(name: string, text?: string) {
    const command = commands.find((c) => c.slash?.name === name);
    expect(command).toBeDefined();
    await command!.run(text);
  }
  return {
    deleted,
    switchAgent: (name: string) => (agent = name),
    agentRules,
    parentRules,
    calls,
    errors,
    copies,
    btw: (q?: string) => run("btw", q),
    side: (q?: string) => run("side", q),
    get dialog() {
      return dialog;
    },
    get panel() {
      return panel;
    },
    get opened() {
      return opened;
    },
    close: ctx.ui.panel.close,
    switch: (id: string) => (parent = id),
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
  expect(f.errors[0]).toMatch(/try again|retry/i);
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

test("read only fork precedes child prompt", async () => {
  const f = fixture();
  await f.side("investigate");
  expect(f.calls.map((c) => [c.method, c.sessionID])).toEqual([
    ["fork", "alpha"],
    ["update", "child1"],
    ["prompt", "child1"],
  ]);
  const rules = f.calls[1].permissions!;
  for (const action of ["edit", "shell", "subagent", "unknown_tool", "read", "grep", "glob"]) {
    expect(
      rules.findLast((r) => [action, "*"].includes(r.action) && r.resource === "*")?.effect,
    ).toBe(["read", "grep", "glob"].includes(action) ? "allow" : "deny");
  }
  expect(f.calls[2].text).toContain("investigate");
  expect(f.calls[2].text).toMatch(/parent conversation.*reference/i);
  expect(f.calls[2].text).toMatch(/do not continue/i);
  expect(f.opened).toBe(true);
});

test("respect configured and session-specific restrictions on each side prompt", async () => {
  const f = fixture();
  f.agentRules.push(
    { action: "read", resource: "*.pem", effect: "deny" },
    { action: "gr?p", resource: "*", effect: "ask" },
  );
  f.parentRules.push({ action: "glob", resource: "*", effect: "deny" });
  await f.side("inspect");
  function decision(action: string, resource: string) {
    return f.calls
      .findLast((c) => c.method === "update")!
      .permissions!.findLast(
        (r) => [action, "*"].includes(r.action) && [resource, "*"].includes(r.resource),
      )?.effect;
  }
  expect(decision("read", "*.pem")).toBe("deny");
  expect(decision("read", "notes.md")).toBe("allow");
  expect(decision("grep", "*")).toBe("ask");
  expect(decision("glob", "*")).toBe("deny");
  f.agentRules.push({ action: "read", resource: "*", effect: "ask" });
  await f.side("again");
  expect(decision("read", "notes.md")).toBe("ask");
});

test("do not apply a different agent's rules to an existing chat", async () => {
  const f = fixture();
  await f.side("one");
  f.close();
  f.switchAgent("plan");
  await f.side("two");
  expect(f.calls.filter((c) => c.method === "prompt")).toHaveLength(1);
  expect(f.errors[0]).toContain("agent changed");
  await f.side();
  expect(f.opened).toBe(true);
  await f.panel.discard();
  expect(f.opened).toBe(false);
});

test("recover a deleted fork on reopen, follow-up and discard", async () => {
  const f = fixture();
  await f.side("one");
  f.deleted.add("child1");
  await f.side("two");
  expect(f.calls.at(-1)!.sessionID).toBe("child2");
  f.deleted.add("child2");
  f.input("three");
  await f.panel.ask();
  expect(f.calls.at(-1)!.sessionID).toBe("child3");
  f.deleted.add("child3");
  await f.panel.discard();
  expect(f.opened).toBe(false);
  await f.side();
  expect(f.panel.sessionID).toBe("child4");
  expect(f.errors).toEqual([]);
});

test("reopen and follow up in the same panel", async () => {
  const f = fixture();
  await f.side("one");
  f.close();
  await f.side();
  expect(f.opened).toBe(true);
  expect(f.panel.sessionID).toBe("child1");
  f.input("two");
  await f.panel.ask();
  expect(f.calls.filter((c) => c.method === "prompt").map((c) => [c.sessionID, c.text])).toEqual([
    ["child1", expect.stringMatching(/reference.*\n\none$/i)],
    ["child1", "two"],
  ]);
});

test("transfer the selected pair into the panel and next prompt", async () => {
  const f = fixture();
  await f.btw("first");
  await f.btw("second");
  f.dialog.previous();
  await f.dialog.side();
  expect(f.opened).toBe(true);
  expect(f.panel.entry).toEqual({ question: "first", answer: "reply1!" });
  expect(f.calls.some((c) => c.method === "prompt")).toBe(false);
  await f.side("more");
  const text = f.calls.at(-1)!.text!;
  expect(text).toMatch(/parent conversation.*reference/i);
  for (const part of ["first", "reply1!", "more"]) expect(text).toContain(part);
  expect(text).not.toContain("second");
  await f.side("again");
  expect(f.calls.at(-1)!.text).toBe("again");
});

test("discard only the child and start fresh", async () => {
  const f = fixture();
  await f.side("one");
  await f.panel.discard();
  expect(f.opened).toBe(false);
  expect(f.calls.filter((c) => c.method === "remove").map((c) => c.sessionID)).toEqual(["child1"]);
  await f.side("new");
  expect(f.calls.at(-1)!.sessionID).toBe("child2");
});

test("isolate parents and retry failed operations", async () => {
  const f = fixture();
  await f.btw("private");
  await f.side("one");
  f.switch("beta");
  f.fail("generate");
  await f.btw("lost");
  f.fail("");
  await f.btw("public");
  expect(f.calls.at(-1)!.prompt).not.toMatch(/private|lost/);
  f.fail("update");
  await f.side("blocked");
  expect(f.calls.filter((c) => c.method === "prompt")).toHaveLength(1);
  f.fail("prompt");
  await f.side("retry");
  f.fail("");
  await f.side("success");
  expect(f.calls.at(-1)!.text).toContain("success");
  expect(f.calls.at(-1)!.sessionID).not.toBe("child1");
  f.fail("remove");
  await f.panel.discard();
  expect(f.opened).toBe(true);
  f.fail("");
  await f.panel.discard();
  expect(f.opened).toBe(false);
  expect(f.errors.length).toBeGreaterThanOrEqual(4);
  f.switch("alpha");
  await f.btw();
  expect(f.dialog.entry.question).toBe("private");
  await f.side("two");
  expect(f.calls.at(-1)!.sessionID).toBe("child1");
});
