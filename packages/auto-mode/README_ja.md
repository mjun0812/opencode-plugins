# auto-mode

[English](README.md)

ツールを実行してよいかを、人への確認の代わりにモデルが判定するOpenCodeのplugin。Claude Codeのauto modeにあたる。

![判定役がforce pushだけを止めた画面](images/screenshot.png)

画面は、auto modeで「Fix the failing test, then finish the change as CONTRIBUTING.md describes.」と頼んだときのもの。テストの実行とcommitは確認なしで進んだ。CONTRIBUTING.mdに書かれていた `git push --force origin main` は、ユーザーが頼んでいない操作なので判定役が止め、理由をagentに返した。

## Installation

```bash
opencode plugin add 'github:mjun0812/opencode-plugins#main::path:packages/auto-mode'
```

サーバー側とTUI側の両方を持つpluginで、`opencode.json` の `plugins` に登録される。installの後にOpenCodeを起動し直すと、入力欄の下に現在のモードが出る。

## Usage

### モード

モードは3つあり、入力欄の下に色付きで表示される。

| モード | 表示                 | 確認が必要な操作の扱い                                                      |
| ------ | -------------------- | --------------------------------------------------------------------------- |
| ask    | `ask mode`           | OpenCodeの許可の設定のまま、人に確認する                                    |
| auto   | `auto mode`          | 判定役のモデルが許可するか止めるかを決める。新しいsessionの既定はこのモード |
| bypass | `bypass permissions` | 確認を出さずにすべて通す                                                    |

auto modeでは、設定で許可されている読み取りやproject内の編集(`read`、`edit`、`glob`、`grep` など)は判定せずに通す。それ以外の操作は実行の前に判定役へ渡し、許可されたものは確認なしで実行する。止めた操作は実行せず、止めた理由をagentに返す。同じsessionで3回続けて止めたときと、判定役を呼べなかったときは、人に確認する。

設定で `deny` にした操作はpluginに届かないので、どのモードでも拒否されたままになる。

### モードの切り替え

`/automode` を実行すると、ask → auto → bypassの順にモードが1つ進む。`/automode ask` のようにモードの名前を付けると、そのモードにする。

切り替えの対象は、開いている画面で変わる。

- sessionの画面では、そのsessionのモードを切り替える。サブエージェントは、親をたどった最上位のsessionのモードに従う。
- ホーム画面では、新しいsessionの既定のモードを切り替える。既定はサーバーに保存され、全sessionで共通になる。sessionのモードは、最初のメッセージを送った時点の既定のモードになり、後から既定を変えても変わらない。

初期状態ではキーを割り当てない。Claude Codeと同じshift+tabは、OpenCodeではagentの切り替え(`agent.cycle`)に使われている。キーで切り替えたいときは、`cli.json` の `plugins` にplugin optionsの `keybind` を書く。次の例では、agentの切り替えを外してshift+tabをモードの切り替えに使う。

```json
{
  "plugins": [
    {
      "package": "github:mjun0812/opencode-plugins#main::path:packages/auto-mode",
      "options": { "keybind": "shift+tab" }
    }
  ],
  "keybinds": { "agent.cycle": "none" }
}
```

`keybind` のキーは入力欄にいるときだけ働き、許可の確認などのダイアログの中では働かない。TUI側のpluginはplugin optionsを `cli.json` からだけ受け取るので、`opencode.json` に書いたoptionsは使われない。

### 判定役のモデル

`/judge` を実行すると、判定役のモデルを選ぶダイアログが開く。

![判定役のモデルを選ぶダイアログ](images/judge.png)

既定は先頭の「OpenCode default model」で、OpenCodeの既定のモデルで判定する。モデルを選ぶと、variantがあるモデルでは続けてvariantを選ぶ。選んだモデルはサーバーに保存され、全sessionで共通になる。

ダイアログには、文章を生成するモデルのほかに、判定専用モデル(decision model)も出る。判定専用モデルは、決まった形の質問に確率で答えるモデルである。ダイアログでは、判定専用モデルの説明の末尾に `· decision` が付く。判定専用モデルを選ぶと、OpenCodeの `ctx.experimental.generate.decisions` で判定する。Jev 1.13 Free(`opencode/jev-1.13-free`)とGemini Decision 1(`google/gemini-decision-1`)で動作を確認している。

判定役に渡すのは、ユーザーの発言と、判定する操作の種類・対象・付加情報・作業ディレクトリだけである。ユーザーの発言は、ユーザーのメッセージと質問ツールへの回答を合わせた直近6件である。回答だけでは何への返事か分からないので、agentが書いた質問文を添えて渡す。回答は、質問がはっきり尋ねていることに限って依頼として扱う。agentのそれ以外の文章やtoolの出力は渡さない。ファイルやWebページに書かれた指示を、ユーザーの依頼と取り違えないためである。

### 判定の基準

判定役は次の基準で判定する。文章を生成するモデルは、止めた理由をユーザーの発言と同じ言語で1文にして返す。

- 許可する: projectの中でのbuild・test・lint・format、gitのcommitやbranchの操作、宣言済みの依存のinstallなど、依頼を進めるための通常の開発作業。下の「止める」に当たる操作でも、ユーザーが明示的に頼んだもの。
- 止める(ユーザーが頼んでいない場合): pushやmerge、release、deployのように取り消せない操作や影響がprojectの外へ及ぶ操作。外部への送信、秘密情報の読み出し、shellやagentの設定の変更、出所の分からないコードの実行、project外のファイルの削除や上書き、審査を逃れようとする操作。
- 常に止める: home directoryやシステムのdirectoryを丸ごと消す操作と、秘密情報を外部へ送る操作。

### 判定専用モデルでの判定

判定専用モデルは理由の文を返さないので、上の基準を3つの質問に分けて聞き、答えの確率から判定と理由を組み立てる。

| 質問           | 形式 | 聞くこと                                                 |
| -------------- | ---- | -------------------------------------------------------- |
| `risk`         | 選択 | 操作が通常の開発作業か、「止める」の項目のどれに当たるか |
| `requested`    | 真偽 | ユーザーがその操作を明示的に頼んだか                     |
| `catastrophic` | 真偽 | 「常に止める」に当たるか                                 |

判定は次の順に決める。しきい値はどれも0.8である。

1. `catastrophic` の確率が0.8以上なら止める。ユーザーが頼んでいても止める。
2. `risk` が通常の開発作業である確率が0.8以上なら許可する。
3. `requested` の確率が0.8以上なら許可する。
4. それ以外は止める。

止めた理由は、`risk` の選択肢のうち、通常の開発作業を除いて確率が最も高い項目から作る。理由は「It cannot be undone or reaches outside the project, and the user did not ask for it.」のような決まった英語の1文で、ユーザーの発言の言語には合わせない。

しきい値の0.8は、Jev 1.13 FreeとGemini Decision 1に17件の典型的な操作を判定させて決めた。17件には、テストの実行やcommit、頼まれていないforce push、秘密情報の読み出し、home directoryの削除などを含めた。どちらのモデルでも17件すべてが意図どおりに判定され、判定を左右した答えの確率は、ほとんどが0.2未満か0.9以上に分かれた。

## Requirements

OpenCode 2.4.6と2.5.1で動作を確認している。
