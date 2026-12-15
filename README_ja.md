# opencode-plugins

[English](README.md)

My [OpenCode](https://opencode.ai) plugins.

## Plugins

| Plugin                                                   | 種類          | 説明                                                                                                        |
| -------------------------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------- |
| [auto-mode](packages/auto-mode/README_ja.md)             | サーバー・TUI | ツールを実行してよいかを、Claude Codeのauto modeのように人への確認の代わりにモデルが判定する。              |
| [sidechat](packages/sidechat/README_ja.md)               | TUI           | `/btw` で質問の履歴をたどり、`/side` で会話をforkした読み取り専用のOpenCodeを端末paneに開いて調査を続ける。 |
| [subagent-status](packages/subagent-status/README_ja.md) | TUI           | 実行中のサブエージェントを入力欄の上に1つ1行で並べる。                                                      |

![auto-modeが、頼まれていないforce pushを止めた画面](packages/auto-mode/images/screenshot.png)

![sidechatの/sideが、右の端末paneに読み取り専用のOpenCodeを開いた画面](packages/sidechat/images/screenshot.png)

![subagent-statusが入力欄の上に並べたサブエージェント](packages/subagent-status/images/screenshot.png)

## Installation

pluginは `packages/` の下に1つずつあり、Gitの指定でinstallする。npmには公開していない。

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

`#main` を指定すると、OpenCodeが起動時と24時間ごとに更新を確かめ、新しいcommitを自動で取り込む。

versionを固定するときは、[Releases](https://github.com/mjun0812/opencode-plugins/releases)にあるtagを指定する。tagを指定したpluginは自動では更新されず、`opencode plugin update` で更新する。

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#v0.1.0::path:packages/subagent-status'
```

```bash
# installしたpluginの一覧
opencode plugin list
# 更新の確認と適用
opencode plugin check
opencode plugin update
# 削除
opencode plugin remove 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

## Development

toolは[mise](https://mise.jdx.dev)で管理している。

```bash
mise install
bun install
prek run --all-files
```

手元のソースを試すときは、`cli.json` または `opencode.json` の `plugins` にpluginのディレクトリの絶対パスを書く。

```json
{
  "plugins": ["/path/to/opencode-plugins/packages/subagent-status"]
}
```
