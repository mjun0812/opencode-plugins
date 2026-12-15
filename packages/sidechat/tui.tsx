import { Plugin } from "@opencode/plugin/tui";
import { setup } from "./chat";

export default Plugin.define({
  id: "mjun.sidechat",
  setup(ctx) {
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
    });
  },
});
