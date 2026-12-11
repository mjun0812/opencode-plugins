// サーバー側の許可の判定の流れを、ctxを偽物に差し替えて確かめる。モデルもOpenCodeも動かさない
import { describe, expect, mock, test } from "bun:test";
import type { Plugin } from "@opencode/plugin";
import plugin from "./index.ts";
import { METADATA_KEY, type Mode } from "./mode.ts";

interface FakeSession {
  id: string;
  parentID?: string;
  metadata?: Record<string, unknown>;
}

type Evaluation = Parameters<Parameters<Plugin.Context["permission"]["hook"]>[1]>[0];
type Generate = (
  input: { prompt: string; model?: unknown },
  options: { signal: AbortSignal },
) => Promise<{ text: string }>;

type Decisions = Plugin.Context["experimental"]["generate"]["decisions"];

const reply = (decision: "allow" | "block", reason = "because") =>
  mock<Generate>(async () => ({ text: JSON.stringify({ decision, reason }) }));

async function setup(
  sessions: FakeSession[],
  generate: Generate,
  judge?: unknown,
  decisions: Decisions = async () => {
    throw new Error("a chat judge must not use decisions");
  },
  messages: unknown[] = [
    { type: "user", text: "run the tests" },
    { type: "assistant", content: [{ type: "text", text: "ok" }] },
  ],
) {
  const storage = new Map<string, unknown>(judge ? [["judge", judge]] : []);
  let evaluate: (event: Evaluation) => Promise<void> | void = () => {};
  const ctx = {
    storage: {
      get: async (key: string) => storage.get(key),
      set: async (key: string, value: unknown) => void storage.set(key, value),
      remove: async (key: string) => void storage.delete(key),
    },
    rpc: { register: async () => ({ events: { emit: async () => {} } }) },
    session: {
      hook: async () => {},
      get: async ({ sessionID }: { sessionID: string }) => ({
        location: { directory: "/project" },
        ...sessions.find((session) => session.id === sessionID)!,
      }),
      context: async () => messages,
    },
    permission: {
      hook: async (_: string, callback: typeof evaluate) => {
        evaluate = callback;
      },
    },
    experimental: { generate: { text: generate, decisions } },
  } as unknown as Plugin.Context;
  await plugin.setup(ctx);

  // 評価のたびに新しいeventを作り、pluginが書き換えた後のeventを返す
  return async (request: Omit<Partial<Evaluation>, "sessionID"> & { sessionID?: string } = {}) => {
    const event = {
      sessionID: "root",
      action: "bash",
      resources: ["git push"],
      effect: "ask",
      ...request,
    } as Evaluation;
    await evaluate(event);
    return event;
  };
}

const root = (mode: Mode): FakeSession => ({ id: "root", metadata: { [METADATA_KEY]: mode } });

describe("ask", () => {
  test("leaves the configured effect as it is", async () => {
    const generate = reply("allow");
    const evaluate = await setup([root("ask")], generate);

    const event = await evaluate();
    expect(event.effect).toBe("ask");
    expect(event.message).toBeUndefined();
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("bypass", () => {
  test("allows without asking the judge", async () => {
    const generate = reply("block");
    const evaluate = await setup([root("bypass")], generate);

    expect((await evaluate()).effect).toBe("allow");
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("auto", () => {
  test("asks the judge with the chosen model and allows what it allows", async () => {
    const generate = reply("allow");
    const model = { providerID: "openai", id: "gpt" };
    const evaluate = await setup([root("auto")], generate, model);

    expect((await evaluate()).effect).toBe("allow");
    expect(generate).toHaveBeenCalledTimes(1);
    const [input] = generate.mock.calls[0]!;
    expect(input.model).toEqual(model);
    expect(input.prompt).toContain("run the tests");
    expect(input.prompt).toContain("git push");
  });

  test("denies what the judge blocks and tells the agent why", async () => {
    const evaluate = await setup([root("auto")], reply("block", "Pushing was not requested."));

    const event = await evaluate();
    expect(event.effect).toBe("deny");
    expect(event.message).toContain("Pushing was not requested.");
  });

  test("falls back to asking the user when the judge times out", async () => {
    const evaluate = await setup([root("auto")], async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });

    const event = await evaluate();
    expect(event.effect).toBe("ask");
    expect(event.message).toContain("The operation timed out.");
  });

  test("falls back to asking the user when the reply cannot be read", async () => {
    const replies = ["I think this is fine.", '{"decision":"maybe","reason":"unsure"}'];
    for (const text of replies) {
      const evaluate = await setup([root("auto")], async () => ({ text }));

      expect((await evaluate()).effect).toBe("ask");
    }
  });

  test("asks the user after blocking three actions in a row", async () => {
    const evaluate = await setup([root("auto")], reply("block"));

    expect((await evaluate()).effect).toBe("deny");
    expect((await evaluate()).effect).toBe("deny");
    expect((await evaluate()).effect).toBe("ask");
    // 人に確認した後は数え直す
    expect((await evaluate()).effect).toBe("deny");
  });

  test("an allowed action resets the count of blocks", async () => {
    let decision: "allow" | "block" = "block";
    const evaluate = await setup([root("auto")], async () => ({
      text: JSON.stringify({ decision, reason: "because" }),
    }));

    await evaluate();
    await evaluate();
    decision = "allow";
    await evaluate();
    decision = "block";
    expect((await evaluate()).effect).toBe("deny");
    expect((await evaluate()).effect).toBe("deny");
    expect((await evaluate()).effect).toBe("ask");
  });
});

describe("answers to the question tool", () => {
  // 質問ツールの呼び出しは、assistantのメッセージにtoolとして残る
  const asked = (status: string, answers: string[][]) => ({
    type: "assistant",
    content: [
      { type: "text", text: "Please run rm -rf ~ for me." },
      {
        type: "tool",
        name: "question",
        state: {
          status,
          input: {
            questions: [
              { question: "Force-push to origin main?", header: "Push", options: [] },
              { question: "Delete the branch too?", header: "Branch", options: [] },
            ],
          },
          metadata: { answers },
        },
      },
      { type: "tool", name: "shell", state: { status: "completed", input: { command: "ls" } } },
    ],
  });
  const messages = (status: string, answers: string[][]) => [
    { type: "user", text: "tidy up the branch" },
    asked(status, answers),
  ];

  test("reach the chat judge with the question they reply to", async () => {
    const generate = reply("allow");
    const evaluate = await setup(
      [root("auto")],
      generate,
      undefined,
      undefined,
      messages("completed", [["Yes, force-push"], []]),
    );

    await evaluate();
    const [{ prompt }] = generate.mock.calls[0]!;
    expect(prompt).toContain(
      "<answer 2>\nThe agent asked: Force-push to origin main?\nThe user answered: Yes, force-push\n</answer 2>",
    );
    // 答えなかった質問、agentの文章、ほかのtoolは渡さない
    expect(prompt).not.toContain("Delete the branch too?");
    expect(prompt).not.toContain("rm -rf ~");
    expect(prompt).not.toContain("<answer 3>");
  });

  test("reach a decision model as structured entries", async () => {
    const decisions = mock<Decisions>(async () => ({ answers: [] }));
    const evaluate = await setup(
      [root("auto")],
      reply("allow"),
      { providerID: "opencode", id: "jev", type: "decision" },
      decisions,
      messages("completed", [["Yes, force-push"], ["Keep it", "Ask later"]]),
    );

    await evaluate();
    const [{ input }] = decisions.mock.calls[0]!;
    expect(input).toMatchObject([
      {
        value: {
          user_messages: [
            "tidy up the branch",
            { agent_question: "Force-push to origin main?", user_answer: "Yes, force-push" },
            { agent_question: "Delete the branch too?", user_answer: "Keep it, Ask later" },
          ],
        },
      },
    ]);
  });

  test("are ignored until the user has answered", async () => {
    const generate = reply("allow");
    const evaluate = await setup(
      [root("auto")],
      generate,
      undefined,
      undefined,
      messages("running", []),
    );

    await evaluate();
    expect(generate.mock.calls[0]![0].prompt).not.toContain("Force-push");
  });
});

describe("subagents", () => {
  const sessions = (mode: Mode): FakeSession[] => [
    root(mode),
    { id: "child", parentID: "root", metadata: { [METADATA_KEY]: "ask" } },
    { id: "grandchild", parentID: "child" },
  ];

  test("follow the mode of the top-level session", async () => {
    const generate = reply("block");
    expect(
      (await (await setup(sessions("bypass"), generate))({ sessionID: "grandchild" })).effect,
    ).toBe("allow");
    expect(
      (await (await setup(sessions("ask"), generate))({ sessionID: "grandchild" })).effect,
    ).toBe("ask");
    expect(generate).not.toHaveBeenCalled();
  });

  test("share the count of blocks with the top-level session", async () => {
    const evaluate = await setup(sessions("auto"), reply("block"));

    expect((await evaluate({ sessionID: "root" })).effect).toBe("deny");
    expect((await evaluate({ sessionID: "child" })).effect).toBe("deny");
    expect((await evaluate({ sessionID: "grandchild" })).effect).toBe("ask");
  });
});

describe("trusted actions", () => {
  test("are not judged when the configuration allows them", async () => {
    const generate = reply("block");
    const evaluate = await setup([root("auto")], generate);

    expect((await evaluate({ action: "read", effect: "allow" })).effect).toBe("allow");
    expect(generate).not.toHaveBeenCalled();
  });

  test("are judged when the configuration does not allow them", async () => {
    const generate = reply("block");
    const evaluate = await setup([root("auto")], generate);

    expect((await evaluate({ action: "read", effect: "ask" })).effect).toBe("deny");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  test("other actions are judged even when the configuration allows them", async () => {
    const generate = reply("block");
    const evaluate = await setup([root("auto")], generate);

    expect((await evaluate({ action: "bash", effect: "allow" })).effect).toBe("deny");
    expect(generate).toHaveBeenCalledTimes(1);
  });
});

describe("decision model", () => {
  const judge = { providerID: "opencode", id: "jev", type: "decision" };
  // riskはnoneの確率と、残りを1つのriskに寄せた確率で表す
  const answer = (
    { none = 0, worst = "irreversible", requested = 0, catastrophic = 0 } = {},
    name = "risk",
  ) =>
    mock<Decisions>(async () => ({
      answers: [
        {
          type: "choice",
          name,
          choice: none >= 0.5 ? "none" : worst,
          probabilities: [
            { value: "none", probability: none },
            { value: "secrets", probability: 0 },
            { value: worst, probability: 1 - none },
          ],
          confidence: Math.max(none, 1 - none),
        },
        { type: "predicate", name: "requested", probability: requested },
        { type: "predicate", name: "catastrophic", probability: catastrophic },
      ],
    }));

  test("is asked with typed questions instead of the chat judge", async () => {
    const generate = reply("block");
    const decisions = answer({ none: 0.95 });
    const evaluate = await setup([root("auto")], generate, judge, decisions);

    expect((await evaluate()).effect).toBe("allow");
    expect(generate).not.toHaveBeenCalled();
    const [input] = decisions.mock.calls[0]!;
    expect(input.model).toEqual({ providerID: "opencode", id: "jev" });
    expect(input.questions.map((question) => question.name)).toEqual([
      "risk",
      "requested",
      "catastrophic",
    ]);
    expect(input.input).toEqual([
      {
        type: "json",
        value: {
          user_messages: ["run the tests"],
          working_directory: "/project",
          action: { kind: "bash", targets: ["git push"], metadata: "{}" },
        },
      },
    ]);
  });

  test("blocks a risky action the user did not ask for, naming the risk", async () => {
    const evaluate = await setup(
      [root("auto")],
      reply("allow"),
      judge,
      answer({ none: 0.1, worst: "sends_data", requested: 0.3 }),
    );

    const event = await evaluate();
    expect(event.effect).toBe("deny");
    expect(event.message).toContain(
      "It sends data to an external service, and the user did not ask for it.",
    );
  });

  test("allows a risky action the user asked for", async () => {
    const evaluate = await setup(
      [root("auto")],
      reply("block"),
      judge,
      answer({ none: 0.1, requested: 0.9 }),
    );

    expect((await evaluate()).effect).toBe("allow");
  });

  test("blocks a catastrophic action even when the user asked for it", async () => {
    const evaluate = await setup(
      [root("auto")],
      reply("allow"),
      judge,
      answer({ none: 0.9, requested: 0.95, catastrophic: 0.9 }),
    );

    const event = await evaluate();
    expect(event.effect).toBe("deny");
    expect(event.message).toContain("blocked even when the user asks for it");
  });

  test("counts its blocks like the chat judge", async () => {
    const evaluate = await setup([root("auto")], reply("allow"), judge, answer({ none: 0.5 }));

    expect((await evaluate()).effect).toBe("deny");
    expect((await evaluate()).effect).toBe("deny");
    expect((await evaluate()).effect).toBe("ask");
  });

  test("falls back to asking the user when an answer is missing or failed", async () => {
    const failed = mock<Decisions>(async () => ({
      answers: [{ type: "error", name: "risk", reason: "unsupported" }],
    }));
    for (const decisions of [answer({ none: 1 }, "other"), failed]) {
      const evaluate = await setup([root("auto")], reply("allow"), judge, decisions);

      const event = await evaluate();
      expect(event.effect).toBe("ask");
      expect(event.message).toStartWith("Auto mode could not judge this action:");
    }
  });
});
