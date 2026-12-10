# リポジトリガイド

## 概要

このリポジトリは、Gitの指定で配布するOpenCodeのpluginを管理する。
plugin本体、各pluginの `package.json`、英日READMEの一覧を常に一致させる。

## ディレクトリ構成

- `packages/<name>/`: pluginのpackage。`package.json`、ソース、英日READMEを含む。
- `scripts/`: releaseのscript。
- リポジトリ直下の `package.json` と `tsconfig.json`: 型チェックのための設定。配布するpackageには含まれない。

## pluginの配布方法

pluginはビルドせず、TypeScriptのソースをそのまま配る。利用者は次の指定でinstallする。

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/<name>'
```

`packages/<name>` のパスとpackage名は利用者の設定に書かれるので、公開した後は変えない。

## pluginの追加と変更

- pluginは `packages/<name>/` に置き、package名は `@mjun0812/opencode-<name>` にする。
- pluginの各部分は `package.json` の `exports` で公開する。サーバー側は `.`、TUI側は `./tui`、RPCの定義は `./rpc` に置く。
- `@opencode/plugin`、`@opentui/core`、`@opentui/solid`、`solid-js` はOpenCodeが実行時に用意する。pluginの `package.json` では `peerDependencies` に書き、`peerDependenciesMeta` で `optional` にする。`dependencies` に書くと、installのたびに約230MBの依存が利用者のキャッシュへ入る。
- 型チェックに使う上記のpackageは、直下の `package.json` の `devDependencies` に書く。
- 各pluginには `README.md`(英語)と `README_ja.md`(日本語)を置き、表示や設定などplugin単位の説明はここに書く。
- pluginを追加、削除、改名した場合は、直下の `README.md` と `README_ja.md` の一覧を同時に更新する。
- 依存を変えた場合は `bun install` を実行し、`bun.lock` も一緒にcommitする。

## 英日ドキュメント

`<name>_ja.md` がある文書は、日本語版を原本とする。

- 内容の追加・変更はまず `<name>_ja.md` に行い、英語版の `<name>.md` は日本語版からミラーする。
- 英語版だけを変更しない。英語版で見つけた誤りも、日本語版を直してから英語版へ反映する。
- 見出し・節の順序・表・リンク先は両者で揃え、リンク先は各言語版の文書にする。

## 開発

projectで使うtoolは `mise.toml` で管理する。
globalにinstallされたtoolへ依存せず、最初に次を実行する。

```bash
mise install
bun install
```

Markdown、JSON、YAML、TypeScriptは `oxfmt`、shell scriptは `shellcheck` と `shfmt` でチェックする。TypeScriptは `tsc` で型をチェックする。
テストは `bun test` で実行する。テストファイルはソースの隣に `<name>.test.ts` として置き、OpenCodeが渡す `ctx` を偽物に差し替えて、モデルもOpenCodeも動かさずに確かめる。

Issue, PRは英語で記述する。

## 検証

変更後は全hookを実行する。

```bash
mise exec -- prek run --all-files --show-diff-on-failure
```

pluginの動作は、OpenCodeに読み込ませて確かめる。手元のソースは、`cli.json` または `opencode.json` の `plugins` にpluginのディレクトリの絶対パスを書くと読み込まれる。

## Gitとrelease

- このrepositoryへPRを出せるのはowner(mjun0812)だけである。
- versionは全pluginで共通にし、Semantic Versioningに従う。tagには `v` prefixを付ける。
- releaseはcleanなworktreeで `mise run release <version>` を実行する。
- release taskは各 `package.json` のversion更新、commit、tag、pushまで行うため、明示的なrelease依頼がある場合だけ実行する。
- tagをpushすると、GitHub Actionsがrelease noteを自動生成してGitHub Releaseを作る。
