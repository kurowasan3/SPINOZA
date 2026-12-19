# 構造化解説の制作・確認環境の使い方（v0.16〜）

手元のパソコンだけで動かす画面です。公開するアプリ（`dist/`）には入りません。

## 起動

```sh
node tools/author_server.mjs            # → http://127.0.0.1:8790/author/
node tools/author_server.mjs --port 9000
```

127.0.0.1 だけで待ち受けるので、ほかの機械からは開けません。止めるには Ctrl+C。

## 画面

| 場所 | できること |
|---|---|
| 左：一覧 | 解説の一覧（確認待ち／人が確認済み／誤りの数／下書きあり）。「骨組みから作る」で新しい解説を始める |
| 中：編集 | JSON を直接編集。テンプレート（ブロック・図の見本・グラフの見本）を「選んだブロックの後ろ」に入れる。ブロックの並べ替え・削除。検査の誤りをクリックすると、そのブロックへ |
| 中の下：問題文 | 問題文と答え、出自と権利の状態（読むだけ） |
| 右：プレビュー | アプリと同じ描画。スマホ幅／広い幅、ライト／ダーク。選んだブロックを強調 |
| 右の下：人の確認 | 確認済みにする・取り消す |

## 流れ

1. **骨組みから作る**：問題 ID と作成者を入れる。AI が書く場合、作成者は「AI（モデル名）」のように書く。骨組みは `private/drafts/explanations/<問題 ID>.json`（公開しない）に置かれる。
2. 「【要記入】」をすべて書く。図とグラフの見本は形と数値が正しい例なので、問題の数値に合わせて直し、`alt`（図の内容を文で）と `caption` を書く。
3. 検査の誤りが 0 になったら**保存**。ここではじめて `content/explanations/<問題 ID>.json` に入る（確認待ち）。誤りが残っているうちは「下書きとして置く」で private/ に置ける。
4. `python3 tools/build_app_data.py` で `data/x/` を作り直し、`python3 tools/build_app_data.py --check-x` で整合を確かめ、`node tests/run.mjs` で検査してからコミットする。

## 人の確認

- 確認済みにできるのは**人だけ**です。AI が読んだ、検査やテストに通った、は確認になりません。
- 名前を入れ、「全ブロックを読み、式の変形・図・グラフの数値を自分で確かめた」に印を付けると押せます。保存していない変更がある・検査の誤りがある・ほかで書き換えられた、のときは押せません。
- 確認済みの解説の中身を変えて保存すると、確認は外れて「確認待ち」に戻ります（その前に確かめます）。
- 確認・取り消し・作成の記録は `content/explanation_review_log.jsonl` に 1 行ずつ足されます（消しません）。
- この仕組みは誤って確認済みになるのを防ぐためのもので、偽りの記録を技術的に不可能にするものではありません（JSON を手で書き換えることはできます）。

## 図の部品（v0.16 で追加）

| 要素 | 主な項目 | メモ |
|---|---|---|
| `charge` | `at`・`q`・`r`・`label`・`ghost` | 正は赤に「+」、負は青に「−」。`ghost: true` は実在しない電荷（鏡像）で破線の円 |
| `fieldlines` | `charges`（[{at, q}]）・`density`（電荷 1 あたりの本数）・`arrows`・`region`（描く範囲。v0.17） | 多いほうの符号の電荷から出す。平面の断面なので線の密度は 3 次元の場の強さに正確には比例しない |
| `equipotential` | `charges`・`levels`（電位の値。q/r の単位）・`grid`・`region` | 既定は紫の破線 |
| `element` | `el`（resistor・capacitor・inductor・battery・acsource・switch）・`from`・`to`・`label`・`size`・`shape`（box／zigzag）・`closed` | 電池は `to` の側が正極。ラベルは from→to の左に置く |
| `cycle` | `states`（[[V, P], …]）・`processes`（isothermal・adiabatic・isobaric・isochoric・line）・`gamma`・`names`・`closed` | 状態が過程の式（PV 一定・PV^γ 一定・P 一定・V 一定）と合わなければ検査の誤り。図に `aspect` を付けて縦横の縮尺を変える |
| `lens` | `x`・`h`・`f`（正は凸、負は凹）・`foci` | |
| `ray` | `from`・`slope` か `through`・`lenses`・`until`・`virtual` | 薄いレンズの近軸光線。`virtual` で最後の区間を逆にのばす（虚像） |

座標は物理の座標（y 上向き）、`view = [xmin, xmax, ymin, ymax]`。ラベルは KaTeX。
