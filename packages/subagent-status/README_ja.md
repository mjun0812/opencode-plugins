# subagent-status

[English](README.md)

実行中のサブエージェントを、入力欄のすぐ上に1つ1行で並べるOpenCodeのTUI plugin。

OpenCodeの標準の表示は入力欄の下の「↓ N subagents」だけで、何が動いているかは一覧を開くまで分からない。このpluginは、サブエージェントごとに次の項目を1行で表示する。

- 状態。実行中はスピナー、終了後は `✓` か `✗`
- agent名とsessionのtitle
- モデル名とvariant
- コンテキストに載っているtoken数
- 起動してからの経過時間
- 直近に呼んだtoolとその入力。終了後は結果

終わったサブエージェントの行は、結果を読めるように3秒間残る。

## Installation

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

TUIだけのpluginなので、`cli.json` の `plugins` に登録される。installの後にOpenCodeのTUIを起動し直すと表示される。

## Requirements

OpenCode 2.4.6で動作を確認している。

## mjun-orchestrateのworkerの表示

[mjun-orchestrate](https://github.com/mjun0812/skills) skillのorchestratorをHerdrのpaneで動かしているときは、workerの状態と直近の動作も同じ場所に並べる。環境変数 `HERDR_PANE_ID` が無い環境では、この表示は出ない。
