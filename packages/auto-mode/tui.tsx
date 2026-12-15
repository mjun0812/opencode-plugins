// 許可のモード (mode.ts) を切り替えて入力欄の下に出し、auto modeの判定役のモデルを選ぶ。
// sessionの中ではそのsessionのモードを、ホーム画面では新しいsessionの既定のモードを切り替える。
// sessionのモードは最上位のsessionのmetadataに書き、サーバー側 (index.ts) はそれを読んで判定を変える。
import { Plugin } from "@opencode/plugin/tui";
import { Show, createSignal } from "solid-js";
import { METADATA_KEY, MODES, type Mode, modeOf } from "./mode.ts";
import { AutoModeRpc, type Judge } from "./rpc.ts";

export default Plugin.define({
  id: "mjun.auto-mode",
  setup(context) {
    const { data, ui, theme } = context;
    const rpc = context.client.rpc(AutoModeRpc);

    // 新しいsessionの既定のモード。サーバーから読むまではundefinedで、表示もしない
    const [defaultMode, setDefaultMode] = createSignal<Mode>();
    const loadDefault = async () => {
      // JSON Schemaで定義したRPCは、出力の型が推論されずunknownになる
      const { mode } = (await rpc.defaultMode({})) as { mode: Mode };
      setDefaultMode(mode);
      return mode;
    };
    // サーバーを起動した直後は、サーバー側のpluginがまだ読み込まれておらず、RPCが失敗する
    void (async () => {
      for (let attempt = 0; attempt < 10 && defaultMode() === undefined; attempt++) {
        try {
          await loadDefault();
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 1_000));
        }
      }
    })();
    // 別のTUIで既定を変えたときも、表示を合わせる
    const stopEvents = rpc.events.on("defaultModeChanged", (event) => {
      setDefaultMode(event.data.mode as Mode);
    });

    // 引数が無ければ ask → auto → bypass の順に1つ進め、モードの名前があればそれにする
    const setMode = async (input?: string) => {
      const route = ui.router.current();
      const root = route.type === "session" ? data.session.root(route.sessionID) : undefined;
      const metadata = root ? data.session.get(root)?.metadata : undefined;
      const current = modeOf(metadata) ?? defaultMode() ?? (await loadDefault());
      const name = input?.trim();
      const next = name
        ? MODES.find((mode) => mode === name)
        : MODES[(MODES.indexOf(current) + 1) % MODES.length];
      if (!next) {
        ui.toast.show({
          message: `The mode must be one of ${MODES.join(" / ")}`,
          variant: "error",
        });
        return;
      }
      if (root) {
        await context.client.session.update({
          sessionID: root,
          metadata: { ...metadata, [METADATA_KEY]: next },
        });
      } else {
        await rpc.setDefaultMode({ mode: next });
        setDefaultMode(next);
      }
      // 色は入力欄の下の表示に揃える。灰色のお知らせは無いので、askは情報の色にする
      ui.toast.show({
        message: `Mode: ${next}`,
        variant: ({ ask: "info", auto: "warning", bypass: "error" } as const)[next],
      });
    };

    const chooseJudge = async () => {
      const { judge: current } = (await rpc.judge({})) as { judge?: Judge };
      // 判定は文章を生成するモデルか判定専用モデル (decision model) で行う。種類を指定しないと、
      // 文章を生成するモデルしか返らない
      const { data: listed } = await context.client.model.list({
        location: { directory: data.location.default().directory },
        types: ["chat", "decision"],
      });
      const models = listed.filter((model) => model.enabled);
      // 先頭の「既定のモデル」はnullで表す。undefinedはダイアログを閉じたとき
      const model = await ui.dialog.select<(typeof models)[number] | null>({
        title: "Auto mode judge",
        options: [
          { title: "OpenCode default model", value: null },
          ...models.map((model) => ({
            title: model.name,
            value: model,
            description: `${model.providerID}/${model.id}${model.type === "decision" ? " · decision" : ""}`,
            category: model.providerID,
          })),
        ],
        current: current
          ? models.find(
              (model) => model.providerID === current.providerID && model.id === current.id,
            )
          : null,
      });
      if (model === undefined) return;
      if (model === null) {
        await rpc.setJudge({});
        ui.toast.show({ message: "Judge: OpenCode default model", variant: "success" });
        return;
      }
      let variant: string | undefined;
      if (model.variants.length > 0) {
        // 空の文字列はモデルの既定のvariant
        const picked = await ui.dialog.select({
          title: `Variant of ${model.name}`,
          options: [
            { title: "Default", value: "" },
            ...model.variants.map((item) => ({ title: item.id, value: item.id })),
          ],
          current: current?.variant ?? "",
        });
        if (picked === undefined) return;
        variant = picked || undefined;
      }
      await rpc.setJudge({
        judge: {
          providerID: model.providerID,
          id: model.id,
          ...(variant && { variant }),
          ...(model.type === "decision" && { type: "decision" }),
        },
      });
      ui.toast.show({
        message: `Judge: ${model.providerID}/${model.id}${variant ? ` (${variant})` : ""}`,
        variant: "success",
      });
    };

    context.keymap.layer(() => ({
      // 省くと、コマンドパレットにもslashの補完にも出ない
      mode: "global",
      commands: [
        {
          id: "mjun.auto-mode.cycle",
          title: "Cycle permission mode (ask / auto / bypass)",
          group: "Session",
          palette: true,
          // /mode は組み込みの /model と前方一致し、補完で /model が選ばれる
          slash: { name: "automode", arguments: true },
          run: (input) => setMode(input),
        },
        {
          id: "mjun.auto-mode.judge",
          title: "Choose the auto mode judge model",
          group: "Session",
          palette: true,
          slash: { name: "judge" },
          run: () => chooseJudge(),
        },
      ],
    }));
    // キーはplugin optionsのkeybindで指定されたときだけ割り当てる。Claude Codeと同じshift+tabは、組み込みの
    // agentの切り替え (agent.cycle) が使っている。cli.jsonのkeybindsは組み込みのコマンドにしか書けない。
    // 入力欄にいるときだけ効かせる。上のglobalの層に置くと、許可の確認などのダイアログの中でも切り替わる
    const keybind = context.options.keybind as string | undefined;
    if (keybind) {
      context.keymap.layer(() => ({
        commands: [{ title: "Cycle permission mode", bind: keybind, run: () => setMode() }],
      }));
    }

    // ホーム画面と、まだモードが書かれていないsessionでは既定のモードを出す。色はClaude Codeに合わせる。
    // footerの右側は実行中の表示やshellのjob数で伸び縮みするので、左端に置き、縮めずに位置と1行を保つ
    const stopSlot = ui.slot({
      prepend: "prompt.footer.status",
      render: (input) => {
        const mode = () =>
          (input.sessionID &&
            modeOf(data.session.get(data.session.root(input.sessionID))?.metadata)) ||
          defaultMode();
        return (
          <Show when={mode()}>
            {(current) => (
              <text
                flexShrink={0}
                fg={
                  {
                    ask: theme.text.muted,
                    auto: theme.text.feedback.warning.base,
                    bypass: theme.text.feedback.error.base,
                  }[current()]
                }
              >
                {{ ask: "ask mode", auto: "auto mode", bypass: "bypass permissions" }[current()]}
              </text>
            )}
          </Show>
        );
      },
    });
    return () => {
      stopSlot();
      stopEvents();
    };
  },
});
