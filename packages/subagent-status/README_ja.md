# subagent-status

[English](README.md)

実行中のサブエージェントを、入力欄のすぐ上に1つ1行で並べるOpenCodeのTUI plugin。

![3つのExploreサブエージェントを並べた入力欄の上の一覧](images/screenshot.png)

OpenCodeの標準の表示は入力欄の下の「↓ N subagents」だけで、何が動いているかは一覧を開くまで分からない。このpluginを入れると、サブエージェントごとの状態と直近の動作を、入力欄から目を離さずに追える。

## Installation

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/subagent-status'
```

TUIだけのpluginなので、`cli.json` の `plugins` に登録される。installの後にOpenCodeのTUIを起動し直すと表示される。

## Usage

設定や操作は要らない。サブエージェントが動き始めると、入力欄の上に一覧が現れる。見出しには実行中の数が出て、全て終わると「No agents running」に変わる。終わったサブエージェントの行は結果を読めるように3秒間残り、行が無くなると一覧ごと消える。

各行には、左から次の項目が並ぶ。

| 項目       | 例                              | 内容                                                                                 |
| ---------- | ------------------------------- | ------------------------------------------------------------------------------------ |
| 状態       | `⠋` `✓` `✗`                     | 実行中はスピナー。終了後は成功なら `✓`、失敗か中断なら赤の `✗`                       |
| agent名    | `Explore`                       | サブエージェントのagent                                                              |
| title      | `Trace retries and backoff`     | サブエージェントのsessionのtitle                                                     |
| モデル     | `Muse Ember 1.1 Free (default)` | モデル名と、括弧内にvariant                                                          |
| token数    | `75.0k`                         | 最後の応答の時点でコンテキストに載っているtoken数                                    |
| 経過時間   | `1m 23s`                        | 起動してからの時間。親が追加の指示を送っても数え直さない                             |
| 直近の動作 | `Grep: #runRetry`               | 直近に呼んだtoolと、その最初の文字列の入力。終了後は `done`、`failed`、`interrupted` |

端末の幅が足りないときは、直近の動作、titleの順に後ろを省略する。

サブエージェントの画面を開いているときは、そのサブエージェントが起動したものだけを並べる。各サブエージェントの会話を読むには、OpenCode標準の操作で `↓` を押してサブエージェントの一覧を開き、そこから選ぶ。

## Requirements

OpenCode 2.4.6で動作を確認している。
