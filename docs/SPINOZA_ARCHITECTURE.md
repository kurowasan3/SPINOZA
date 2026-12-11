# SPINOZA アーキテクチャ設計（PHASE 0）

対象：v0.9 → PHASE 1〜5。現状は `docs/SPINOZA_COMPREHENSIVE_AUDIT.md`、データの形は `docs/SPINOZA_DATA_MODEL.md`、順序は `docs/SPINOZA_ROADMAP.md`。

## 1. 設計の原則

1. **エンジンは Lemma と共有したまま**：`store.js`・`scheduler.js`・`sync.js`・`catalog.js`・`answer.js`・`parser.js`・`graph*.js`・`sw.js` は Lemma の版上げを3方向マージで取り込み続ける。SPINOZA 独自の機能は**別モジュール**に置き、共通ファイルへの変更は「差し込み口（フック）」の数行に限る。
2. **教材の層を足す**：問題（既存）の上に、解法カード・概念・図・シミュレーションを置き、**共通 ID** でつなぐ。各層は `content/` の JSON（正規データ）→ `tools/build_app_data.py` → `data/` の流れに乗せる。
3. **遅延読み込み**：起動時に読むのは今の `index.json` だけ。図鑑・解法・シミュレーションは、その画面を開いたときに `import()` と `fetch` で読む。
4. **学習記録の形は変えない**：新しい評価（思考能力の多軸・概念の習得）は、既存の `log`（解答の記録）と問題・概念のメタデータから**計算**する。記録に足すのは任意の項目だけ（`SCHEMA` を上げずに済む範囲）。
5. **ビルド工程を入れない**：素の ES モジュールのまま。外部ライブラリは `vendor/` に固定版で置き、CSP の `script-src 'self'` を保つ。

## 2. 全体像

```
                       ┌──────────────── 共通 ID でつながる教材の層 ────────────────┐
  KNOWLEDGE           content/concepts.json ── links ──┐
  METHODS             content/techniques.json（既存形式を拡張）
  PROBLEMS            content/problems/*.json（既存）
  FIGURES             content/figures.json（既存「答えの図」）＋ content/diagrams/*.json（新：物理図）
  SIMULATION          content/simulations.json ＋ js/sim/<id>.js
  ROADMAP             content/roadmap.json
                       └──────────────── tools/build_app_data.py が双方向の索引を作る ──┘
                                   ▼
  data/index.json（既存・起動時）  data/graph/*.json（新・画面ごと遅延）  data/b/*.json（既存・本文の塊）
                                   ▼
  js/app.js（ルーターと既存画面） ─ import() ─▶ js/kb/（図鑑） js/tech/（解法カードの物理拡張） js/sim/（シミュレーション）
                                                js/fig/（物理図） js/calc/（計算ワークベンチ） js/skill/（多軸評価）
```

## 3. モジュールの割り当て

| 機能 | 置き場所 | 既存との関係 |
|---|---|---|
| ルーティング | `js/app.js` の `route()` に1行ずつ足す：`#kb`・`#con=`・`#sim=`・`#calc`・`#road` | 既存の `#techs`・`#tech=` はそのまま使う |
| 解法カード | 既存の `renderTechs`・`renderTech`（`app.js`）・`loadTechniques`（`catalog.js`）・`mastery.js` | **新規実装しない**。物理用の項目（適用条件・典型的な誤り・分野ごとの使い方）を表示する部分だけ `js/tech/physics.js` に足し、`renderTech` から呼ぶ |
| 物理図鑑 | `js/kb/index.js`（一覧・知識マップ）・`js/kb/concept.js`（概念ページ） | 数式は既存の KaTeX、検索は `catalog.js` の `normText` を使う |
| 物理図（静的） | `js/fig/render.js`：`content/diagrams` の宣言的な SVG 記述を描く | 既存の「図の式」（グラフで描ける図）はそのまま。描けない図（自由物体図・回路・時空図）だけ新しい部品 |
| シミュレーション | `js/sim/core.js`（時間発展・操作パネル・グラフ）＋ `js/sim/<id>.js`（1本1ファイル） | グラフは `graph.js` の `Graph` を再利用。数値積分は `js/sim/integrators.js` |
| 計算ワークベンチ | `js/calc/*.js`（`symbolic.js`・`ode.js`・`linalg.js`・`fourier.js`・`units.js`） | 式の読み取りは `parser.js` の AST、描画は `graph.js` |
| 多軸評価 | `js/skill/index.js` | `store.js` の `log`・`pstat` を読むだけ。`mastery.js` の考え方（根拠を区別して表示）を踏襲 |
| ロードマップ | `js/road/index.js` | 概念の前提グラフと `#map` の分野の定着度を使う |

`app.js` に新しい画面の本体を書かない（現在 2,978 行。T3）。

## 4. 教材の層をつなぐ仕組み

### 4.1 共通 ID

| 層 | 形式 | 例 | 不変性 |
|---|---|---|---|
| 問題 | `<科目>-<分野番号>-<連番>`（既存） | `QM-01-005` | 変えない（`tests/golden/ids.txt`） |
| 分野 | `<科目>-<番号>`（既存の taxonomy キー） | `QM-41` | 変えない |
| 解法 | 英小文字のケバブケース（既存の `techniques.json` の `id` と同じ形。Lemma のカード例：`case-split`） | `energy-conservation` | 変えない。改名・統合は `former`（既存の仕組みと `tests/golden/techniques.txt`） |
| 概念 | 同じ形（概念のファイルの中で一意） | `harmonic-oscillator` | 同上 |
| 物理図 | `<問題ID>.<n>`（問題専用）または ケバブケース（共有の図） | `QM-01-005.1`・`free-body-incline` | 同上 |
| シミュレーション | ケバブケース | `driven-oscillator` | 同上 |
| ロードマップの段 | `L1`〜`L4` ＋ ケバブケース | `L2-qm-basics` | 同上 |

種類の違う ID どうしは名前が重なってもよい（`harmonic-oscillator` という概念とシミュレーションが両方あってよい）。参照は必ず項目名で種類を決める（`concepts: [...]`、`techniques: [...]`、`sims: [...]`）。URL も種類ごと（`#con=`・`#tech=`・`#sim=`）。

### 4.2 結びつけ方（3段階）

1. **明示**：管理表の列（既存の「解法」列、新しい「概念」「図」「シミュレーション」列）。最優先。
2. **タグからの自動**：既存の `techniques.json` の `tags`/`weak` と同じ仕組みを概念にも使う（`concepts.json` の `tags`）。自動の結びつきには画面で「（自動）」と出す（既存の表示規則）。
3. **概念・解法側からの参照**：概念の `techniques`、解法の `concepts` など、教材どうしの参照。

`build_app_data.py` が 1〜3 から**双方向の索引**（問題→概念・解法・図・シミュレーション、概念→問題…）を作り、`data/graph/` に書き出す。画面は索引を読むだけで、結びつけの規則を持たない。

### 4.3 検査

`tools/audit_links.py`（新）：参照先の存在・前提グラフの循環（既存の `audit_techniques.py` と同じ方法）・孤立した概念・解法・問題に結ばれていない概念を数える。`tests/run.mjs` から毎回実行。

## 5. 物理図とシミュレーション

### 5.1 静的な図と動く図を分ける

| 種類 | 用途 | 技術 | データ |
|---|---|---|---|
| 関数の図 | ポテンシャル・波形・波動関数・バンド構造・状態密度・PV 線図 | 既存の「図の式」（`graph.js` で SVG/Canvas 描画） | 問題の `figure`（既存） |
| 構成の図 | 自由物体図・座標系・回路・電場/磁場の概形・時空図・結晶格子 | 宣言的な SVG（部品：物体・矢印・ばね・支点・抵抗・コンデンサ・コイル・電荷・場の線・座標軸・ラベル） | `content/diagrams/<科目>.json`（新） |
| 動く図 | 時間発展・パラメータ依存 | Canvas 2D（`js/sim/`） | `content/simulations.json`＋モジュール |

構成の図は**宣言的な JSON → SVG**にする。理由：管理表・JSON で差分を管理でき、ライト／ダークの色を CSS 変数で切り替えられ、外部画像の権利問題が起きない。図は問題の画面に `figure` と同じ場所（問題文の下）に出す。

### 5.2 シミュレーションの共通部（`js/sim/core.js`）

- 1本＝`export default { id, params, init(state, p), step(state, p, dt), observables(state, p), draw(ctx, state, p), plots }`。
- 時間発展：`requestAnimationFrame` で固定の物理時間刻み（描画と分ける）。画面が見えないときは止める（`document.visibilityState`）。
- 数値積分（`js/sim/integrators.js`）：保存系はシンプレクティック（速度ベルレ）、散逸・強制系は RK4、量子の時間発展は Crank–Nicolson（三重対角を Thomas 法）。各シミュレーションに**保存量の誤差の表示**（エネルギー・ノルム）を付ける。
- パラメータ：範囲・刻み・単位を宣言し、範囲外の入力は丸めて理由を出す（例：減衰比 ζ<0 は不可）。
- 操作：再生／一時停止／1コマ進む／リセット、初期条件の変更、グラフ（`graph.js` の `Graph` を再利用）、数値の表示（物理量＋単位）。
- 接続：シミュレーションの画面に、関連する数式・概念・解法・問題へのリンク（索引 `data/graph/` から）。
- テスト：`tests/sim.test.mjs` で各シミュレーションの解析解との比較（単振動の周期、減衰振動の包絡線、井戸のエネルギー準位など）と保存量の誤差の上限。

## 6. 計算ワークベンチ

### 6.1 ライブラリの比較

| 候補 | 範囲 | 大きさ（min） | ライセンス | 評価 |
|---|---|---|---|---|
| 自前（`parser.js` の AST） | 数値評価・記号微分（AST の規則で実装可能）・簡約は弱い | 0 | 自前 | **数値計算・微分・ODE・行列・FFT は自前で十分**。テスト済みのパーサを再利用できる |
| math.js | 数値・行列・単位・簡単な記号微分 | 約 600 KB | Apache-2.0 | 単位系は魅力だが、既存のパーサと文法が二重になる |
| Algebrite | 記号計算（積分・極限・級数） | 約 500 KB | MIT | 保守が止まりがち。精度に難 |
| Nerdamer | 記号計算 | 約 300 KB＋拡張 | MIT | 積分・極限が弱い |
| CortexJS Compute Engine | 記号計算・MathJSON | 1 MB 超 | MIT | 重い |
| Pyodide＋SymPy | 本格的な CAS | 初回 10 MB 超 | MPL/BSD | 正確だが重い。**任意の追加機能**として、使う人だけが読み込む形なら可 |

**推奨**：PHASE 3 は自前で、数値計算（ODE：RK45・固有値：対称行列はヤコビ法・一般は QR・FFT・数値積分：適応シンプソン/ガウス求積・数値微分）と記号微分・次元解析を実装する。不定積分・極限・級数展開などの本格的な記号計算は、PHASE 3b で **Pyodide＋SymPy を「計算」画面の中だけで遅延読み込み**（オフライン用に任意でキャッシュ）。数式処理エンジンを独自に作らない。

### 6.2 次元解析

`js/calc/units.js`：SI 基本次元（L・M・T・I・Θ・N・J）のベクトルで量を表し、式の次元を AST で伝播。問題の記号に次元を宣言すれば（`DATA_MODEL` §5 の `symbols`）、入力用の答えと解答の次元を自動で検査できる（品質監査に使う）。

## 7. 学習記録と同期への影響

| 新機能 | 記録への追加 | 互換性 |
|---|---|---|
| 解法の想起（既存） | `log[].r`・`log[].k`（Lemma で定義済み） | そのまま |
| 思考能力の多軸評価 | 任意の `log[].e`（つまずいた段階：`model`・`method`・`math`・`calc`・`concept`）を解答後に任意で記録 | `structural()` は未知のキーを許す。`mergeState` は `p|t` で和集合なので追加キーは保たれる。**要テスト：`store_edge.test.mjs` と `guard.sql` の許容キー** |
| 概念の習得 | 記録しない（問題の結果から計算） | 影響なし |
| シミュレーションの状態 | 端末のみ（`localStorage` の別キー `spinoza.sim.v1`）。同期しない | 影響なし |
| 計算の式 | `graphExprs` と同様に `calcExprs` を `LWW_KEYS` に追加（任意） | Lemma 側にも同じ追加が必要。差分を最小に |

## 8. 性能の予算

| 項目 | 予算 |
|---|---|
| 起動時の転送（gzip） | 600 KB 以下（現在：`index.json` 434 KB＋コード） |
| 画面を開いてからの読み込み | 図鑑・解法の索引は各 100 KB（gzip）以下 |
| シミュレーション | 中位のスマートフォンで 60fps、計算は 1 フレーム 4 ms 以下 |
| 検索 | `search.json`（gzip 1.6 MB）を科目ごとに分割して必要な分だけ読む（PHASE 5） |

## 9. リスク

| リスク | 対策 |
|---|---|
| Lemma の版上げと衝突する | 共通ファイルへの変更はフックだけ。物理の機能は別ファイル。マージの手順は既存の3方向マージ |
| 教材の層の品質が低いまま量だけ増える | カードと概念は少数を人が確認してから増やす（`reviewed`）。自動生成のものは「確認を受けていません」と出す（既存の表示） |
| 権利の未確認の問題が商用版に混ざる | `provenance.rights` で配信の対象を絞る（`build_dist.py --commercial`） |
| 記録の互換 | 追加は任意の項目だけ。`SCHEMA` を上げるときは `MIGRATIONS` と `tests/store*.test.mjs` |
