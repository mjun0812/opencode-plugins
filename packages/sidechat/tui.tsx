import { Plugin } from "@opencode/plugin/tui";
import { createSignal, Show, For, createEffect } from "solid-js";
import { PANEL, SIDE_PREFIX, reviewPermission, setup, type Views } from "./chat";

type Panel = Parameters<Views["panel"]>[0];

export default Plugin.define({
  id: "mjun.sidechat",
  setup(ctx) {
    const [panel, setPanel] = createSignal<Panel>();
    setup(ctx, {
      history(view) {
        ctx.ui.dialog.show(() => {
          ctx.keymap.layer(() => ({
            mode: "global",
            priority: 200,
            commands: [
              { bind: "left", run: view.previous },
              { bind: "right", run: view.next },
              { bind: "c", run: view.copy },
              { bind: "x", run: view.clear },
              { bind: "s", run: view.side },
            ],
          }));
          return (
            <box paddingLeft={2} paddingRight={2} gap={1}>
              <text fg={ctx.theme.text.base}>
                BTW {view.position} · {view.entry.question}
              </text>
              <scrollbox height={Math.max(3, Math.floor(ctx.renderer.height / 2))} focused>
                <text fg={ctx.theme.text.base}>{view.entry.answer}</text>
              </scrollbox>
              <text fg={ctx.theme.text.muted}>
                ← → history · c copy · x clear · s side · esc close
              </text>
            </box>
          );
        });
        ctx.ui.dialog.set({ size: "large" });
      },
      panel: setPanel,
    });
    return ctx.ui.slot({
      append: "session.panel",
      render: (props) => (
        <Show when={props.name === PANEL && panel()?.parent === props.sessionID && panel()}>
          {(view) => (
            <SidePanel ctx={ctx} view={view()} close={props.close} focused={props.focused} />
          )}
        </Show>
      ),
    });
  },
});

function SidePanel(props: {
  ctx: Plugin.Context;
  view: Panel;
  close: () => void;
  focused: boolean;
}) {
  const { ctx } = props;
  const messages = ctx.data.session.message;
  const permissions = ctx.data.session.permission;
  const pending = () => permissions.list(props.view.sessionID)?.[0];
  const report = (error: unknown) =>
    ctx.ui.toast.show({ message: String(error), variant: "error" });
  createEffect(() => {
    void messages.sync(props.view.sessionID).catch(report);
    void permissions.sync(props.view.sessionID).catch(report);
  });
  ctx.keymap.layer(() => ({
    commands: [
      { bind: "a", enabled: !pending(), run: props.view.ask },
      {
        bind: "p",
        enabled: !!pending(),
        run: () => {
          const request = pending();
          if (request) return reviewPermission(ctx, request).catch(report);
        },
      },
      { bind: "d", run: props.view.discard },
      { bind: "escape", run: props.close },
    ],
  }));
  const transcript = () => {
    const all = messages.list(props.view.sessionID);
    const start = all.findIndex((m) => m.id === props.view.first);
    if (start < 0) return [];
    return all.slice(start).flatMap((m) => {
      if (m.type === "user")
        return [`You: ${m.id === props.view.first ? m.text.slice(SIDE_PREFIX.length) : m.text}`];
      if (m.type === "assistant")
        return m.content.flatMap((p) => (p.type === "text" ? [p.text] : []));
      if (m.type === "idle" && m.outcome !== "succeeded") return [`Response ${m.outcome}`];
      return [];
    });
  };
  return (
    <box flexGrow={1} padding={1} gap={1}>
      <text fg={ctx.theme.text.base}>Side chat · read only</text>
      <scrollbox flexGrow={1} focused={props.focused} stickyScroll stickyStart="bottom">
        <For each={transcript()}>
          {(line) => (
            <text marginBottom={1} fg={ctx.theme.text.base}>
              {line}
            </text>
          )}
        </For>
        <Show when={props.view.entry}>
          {(item) => (
            <text fg={ctx.theme.text.base}>
              {item().question}
              {"\n"}
              {item().answer}
            </text>
          )}
        </Show>
      </scrollbox>
      <Show
        when={pending()}
        fallback={<text fg={ctx.theme.text.muted}>a ask · d discard · esc close</text>}
      >
        {(request) => (
          <text fg={ctx.theme.text.base}>
            Approval needed: {request().action} · p review · d discard · esc close
          </text>
        )}
      </Show>
    </box>
  );
}
