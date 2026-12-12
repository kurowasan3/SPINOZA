# SPINOZA データモデル（PHASE 0 設計）

既存の形（`docs/data-spec.md`・`docs/techniques.md`）を壊さずに足す。**既存の項目の意味は変えない。新しい項目はすべて任意**で、無ければ今と同じに動く。
JSON Schema は `tools/schema/` に足し、`tools/check_schema.py` で検査する（既存の仕組み）。

---

## 1. 問題（`content/problems/<分野キー>.json`）— 既存＋任意の項目

既存：`id`・`schema`・`kind`・`field`・`level`・`minutes`・`theme`・`topic`・`statement.tex`・`answer`・`solutions[].tex`・`idea`・`grading.{format,spec}`・`methods`・`tags`・`provenance.created`・`quality.{status,checks,verified}`・（任意）`figure`。

追加（すべて任意）：

```jsonc
{
  "concepts": ["harmonic-oscillator", "energy-conservation-law"],   // 明示の概念（管理表の新しい列「概念」）
  "diagrams": ["QM-01-005.1"],                                      // 構成の図（§5）
  "sims": ["quantum-well"],                                          // 関連シミュレーション
  "symbols": {                                                       // 問題で定義した記号と次元（次元の自動検査に使う）
    "m": { "dim": "M", "means": "粒子の質量" },
    "a": { "dim": "L" },
    "hbar": { "dim": "M L2 T-1" }
  },
  "skills": { "model": 2, "method": 2, "math": 3, "calc": 1, "concept": 1, "transfer": 0 },   // §8：この問題が主に求める力（0〜3）
  "provenance": {
    "created": "2026-11-24",
    "origin": "derived",            // original（自作）| derived（類題・翻案）| imported（他の教材をそのまま）| public（公開教材）
    "source": "src-irodov-1979",   // §6 の出典 ID（出典そのものの情報は非公開の別ファイル）
    "locator": "1.1",               // 問題番号・ページ（非公開でもよい：§6.2）
    "changes": ["numbers", "setting", "questions", "symbolic"],   // 改変の内容
    "rights": "unverified"          // own | licensed | public-domain | cc-by | unverified | excluded
  },
  "solutionSteps": [                 // §1.1：解説の段（任意。無ければ solutions[0].tex を今まで通り出す）
    { "k": "setup",  "tex": "…" }, { "k": "physics", "tex": "…" }, { "k": "method", "tex": "…", "techniques": ["energy-conservation"] },
    { "k": "law", "tex": "…" }, { "k": "equation", "tex": "…" }, { "k": "derive", "tex": "…" }, { "k": "calc", "tex": "…" },
    { "k": "result", "tex": "…" }, { "k": "check", "tex": "…" }, { "k": "meaning", "tex": "…" }, { "k": "further", "tex": "…" }
  ]
}
```

### 1.1 解説の段（`solutionSteps[].k`）

| k | 見出し | 必須の目安 |
|---|---|---|
| `setup` | 問題の整理 | 演習以上 |
| `physics` | 物理的考察 | 任意 |
| `method` | 解法の選択と理由（`techniques` で解法カードへ） | 演習以上 |
| `law` | 使う法則 | 任意 |
| `equation` | 立式 | 全問 |
| `derive` / `calc` | 導出・計算 | 全問 |
| `result` | 結果 | 全問 |
| `check` | 次元・極限・符号の検算 | 標準以上 |
| `meaning` | 物理的意味 | 任意 |
| `further` | 発展 | 院試以上は推奨 |

全問に強制しない。`tools/audit_explanations.py`（新）で「難易度ごとの必須の段の欠け」を一覧にするだけ。

### 1.2 アプリ用（`data/b/*.json` の各問題）に足す短い名前

`cn`（概念 ID の配列）・`dg`（図の描画データ）・`sm`（シミュレーション ID）・`ss`（解説の段）。`index.json` には**足さない**（起動時の量を増やさない）。概念・解法からの逆引きは `data/graph/` に置く（§7）。

## 2. 解法カード（`content/techniques.json`）— 既存形式（`lemma.techniques/2`）の拡張

### 2.1 既存の項目（そのまま使う）

`id`・`name`・`group`・`kind`（basic・theorem・standard・strategy・proof）・`summary`・`essence`・`when`・`cue`・`caution`・`pre`（必須の前提）・`rec`（推奨の前提）・`rel`（組み合わせて使う）・`alt`（代替）・`tags`・`weak`・`former`・`reviewed`。

### 2.2 要求項目との対応

| 要求 | 既存の項目 | 追加する項目（任意） |
|---|---|---|
| 一意な ID・タイトル | `id`・`name` | — |
| 分類 | `group`（A〜D を `groups` に）・`kind` | `category`：`principle`（A 法則・原理）・`technique`（B 問題解決）・`math`（C 数学的技法）・`domain`（D 分野固有） |
| 概要・発想 | `summary`・`essence` | — |
| 物理的な意味 | — | `meaning` |
| 適用条件・適用できないケース | `when` | `conditions`（配列）・`notFor`（配列） |
| 前提知識 | `pre`（解法）・`rec` | `concepts`（前提の概念 ID） |
| 着目すべきポイント | `cue` | — |
| 導出・数式 | — | `derivation`・`formulas`（`[{tex, means}]`） |
| 手順 | — | `steps`（配列） |
| 典型的な誤り | `caution` | `errors`（`[{wrong, why, fix}]`） |
| 具体例 | — | `examples`（問題 ID の配列。代表の例題） |
| 関連問題 | （タグ・管理表の「解法」列から自動） | — |
| 関連知識・シミュレーション | — | `concepts`・`sims` |
| 関連解法 | `pre`・`rec`・`rel`・`alt` | `see`（関連するが組み合わせではないもの） |
| 難易度 | — | `level`（0〜4：初めて学ぶ目安） |
| 習熟度 | `mastery.js` が記録から計算（保存しない） | — |
| 分野ごとの使い方 | — | `byField`：`{ "<分野キー>": { "how": "…", "examples": ["問題ID"] } }` |

関係の名前の対応：prerequisite＝`pre`、recommended＝`rec`、combination＝`rel`、alternative＝`alt`、related＝`see`（新）、application＝問題との結びつき（自動計算、保存しない）。

**共通 ID の原則**：フーリエ解析は1枚（`fourier-analysis`）で、波動・電磁気・量子での使い方は `byField` に書く。科目ごとにカードを分けない。

### 2.3 例

```json
{
  "id": "normal-modes", "name": "基準振動（固有値問題に帰着）", "group": "math-linear", "kind": "standard", "category": "math",
  "summary": "連成した線形の運動方程式を、行列の固有値問題に直して独立な振動に分ける。",
  "essence": "$M\\ddot{\\boldsymbol x}=-K\\boldsymbol x$ に $\\boldsymbol x=\\boldsymbol a e^{i\\omega t}$ を入れると $\\det(K-\\omega^2M)=0$。",
  "meaning": "互いに独立に振動する集団運動（基準モード）の重ね合わせで、どんな運動も表せる。",
  "when": "微小振動の連成系、線形の格子振動、量子の2準位系の結合。",
  "conditions": ["平衡点のまわりで線形化できる", "減衰が無いか、比例減衰"],
  "notFor": ["振幅が大きく非線形項が効く場合", "時間に依存する係数"],
  "cue": "自由度の数だけ座標があり、運動方程式が互いの座標を含む。",
  "steps": ["平衡点と一般化座標を決める", "T・U を2次まで展開し M・K を作る", "det(K−ω²M)=0 を解く", "固有ベクトルからモードの形を読む", "初期条件で係数を決める"],
  "formulas": [{ "tex": "\\det(K-\\omega^2 M)=0", "means": "固有振動数の方程式" }],
  "errors": [{ "wrong": "M を単位行列と思い込む", "why": "質量が違うと一般化固有値問題になる", "fix": "M^{-1/2} K M^{-1/2} に直す" }],
  "concepts": ["small-oscillations", "eigenvalue-problem"], "sims": ["coupled-oscillators"],
  "pre": ["linearization"], "rec": ["lagrange-equations"], "rel": ["symmetry-reduction"], "alt": [], "see": ["fourier-analysis"],
  "byField": { "WV-": { "how": "2質点・3質点のばね系" }, "SS-": { "how": "格子振動の分散関係（周期境界で波数ごとに対角化）" }, "QM-": { "how": "2準位系の結合（ハミルトニアン行列の対角化）" } },
  "tags": ["基準振動", "連成振動", "固有値"], "weak": ["固有値"], "level": 1, "reviewed": false
}
```

### 2.4 グループ（`groups`）

| category | group の例 |
|---|---|
| principle（A） | `laws-mechanics`（運動法則・保存則）・`laws-em`（ガウス・マクスウェル）・`laws-thermo`（熱力学の法則）・`variational`（変分原理・最小作用） |
| technique（B） | `modeling`（系の切り出し・自由物体図・座標の選択・近似）・`checks`（次元解析・極限・対称性） |
| math（C） | `math-linear`・`math-fourier`・`math-de`・`math-complex`・`math-vector`・`math-special`・`math-numerical`・`math-perturbation` |
| domain（D） | `dom-analytical`・`dom-em`・`dom-thermo`・`dom-stat`・`dom-qm`・`dom-solid`・`dom-fluid`・`dom-relativity`・`dom-nuclear`・`dom-field` |

## 3. 概念（`content/concepts.json`、新：schema `spinoza.concepts/1`）

```jsonc
{
  "schema": "spinoza.concepts/1",
  "kinds": ["quantity", "law", "model", "phenomenon", "principle", "math"],
  "concepts": [{
    "id": "harmonic-oscillator", "name": "調和振動子", "aliases": ["単振動", "harmonic oscillator"],
    "kind": "model",
    "parent": "oscillations",                       // 階層（木）。関係（グラフ）とは分ける
    "fields": ["WV-…", "QM-…"],                     // 主に扱う分野キー
    "definition": "復元力が変位に比例する系。", "meaning": "…", "math": [{ "tex": "m\\ddot x=-kx", "means": "運動方程式" }],
    "derivation": "…", "conditions": ["変位が小さい（線形の復元力）"], "examples": ["振り子の微小振動", "LC 回路", "格子振動"],
    "techniques": ["normal-modes", "energy-conservation"], "sims": ["damped-driven-oscillator", "quantum-harmonic"],
    "tags": ["単振動", "調和振動子"], "weak": [],
    "refs": [{ "work": "src-…", "note": "第2章" }],  // 出典は §6 の ID（自作の説明のみ。教科書の文章を写さない）
    "level": 0, "reviewed": false
  }],
  "links": [                                         // 関係（向きあり・種類あり）
    { "from": "harmonic-oscillator", "to": "hookes-law", "type": "requires" },
    { "from": "quantum-harmonic-oscillator", "to": "harmonic-oscillator", "type": "generalizes" },
    { "from": "lc-circuit", "to": "harmonic-oscillator", "type": "analogous" }
  ]
}
```

| link.type | 意味 | 向き | 循環 |
|---|---|---|---|
| `requires` | 前提（学ぶ順序に使う） | あり | 不可（検査） |
| `generalizes` / `special-case` | 一般化・特殊な場合 | あり | 不可 |
| `derives` | から導かれる | あり | 不可 |
| `analogous` | 類似・対応（LC 回路と単振動） | なし | — |
| `contrasts` | 対比（古典と量子） | なし | — |

数式から概念へ：`math[].tex` と概念の `aliases` から検索の索引を作る（`data/graph/concepts-search.json`）。

## 4. シミュレーション（`content/simulations.json`、新）

```jsonc
{
  "id": "damped-driven-oscillator", "name": "減衰・強制振動", "module": "js/sim/oscillator.js",
  "params": [
    { "key": "w0", "label": "固有角振動数 ω₀", "unit": "rad/s", "min": 0.1, "max": 10, "step": 0.1, "default": 2 },
    { "key": "zeta", "label": "減衰比 ζ", "unit": "", "min": 0, "max": 3, "step": 0.01, "default": 0.1 },
    { "key": "F", "label": "外力の振幅 F₀/m", "unit": "m/s²", "min": 0, "max": 5, "step": 0.1, "default": 1 },
    { "key": "w", "label": "外力の角振動数 ω", "unit": "rad/s", "min": 0, "max": 10, "step": 0.05, "default": 2 }
  ],
  "init": [{ "key": "x0", "label": "初期変位", "unit": "m", "default": 1 }, { "key": "v0", "label": "初速度", "unit": "m/s", "default": 0 }],
  "plots": ["x-t", "phase", "amplitude-response"],
  "formulas": [{ "tex": "\\ddot x+2\\zeta\\omega_0\\dot x+\\omega_0^2x=\\frac{F_0}{m}\\cos\\omega t" }],
  "concepts": ["harmonic-oscillator", "resonance"], "techniques": ["complex-amplitude"], "problems": [],
  "integrator": "rk4", "checks": [{ "case": "zeta=0,F=0", "expect": "period=2π/ω0", "tol": 1e-4 }]
}
```

`problems` は手で書かなくてよい（概念・タグから自動で結ぶ）。`checks` は `tests/sim.test.mjs` が解析解と比べる。

## 5. 物理図

- **関数の図**：既存の問題の `figure`（`{mode, exprs, after}`）と `content/figures.json`（答えの図）をそのまま使う。
- **構成の図**（新）：`content/diagrams/<科目コード>.json`

```jsonc
{
  "id": "ME-02-010.1", "problem": "ME-02-010", "kind": "static", "title": "斜面上の物体にはたらく力",
  "view": [-1, -0.2, 4, 2.5], "legend": true,
  "items": [
    { "t": "incline", "at": [0, 0], "angle": 30, "len": 3.5, "label": "θ" },
    { "t": "block", "on": "incline", "s": 1.8, "w": 0.6, "h": 0.4, "label": "m" },
    { "t": "force", "from": "block.c", "dir": -90, "len": 1.0, "label": "mg" },
    { "t": "force", "from": "block.bottom", "dir": "incline.normal", "len": 0.87, "label": "N" },
    { "t": "axes", "at": "block.c", "angle": 30, "labels": ["x", "y"] }
  ],
  "symbols": { "θ": "斜面の傾き", "m": "物体の質量" }
}
```

部品（`t`）：`body`・`block`・`incline`・`spring`・`string`・`pulley`・`pivot`・`wall`・`ground`・`force`・`velocity`・`axes`・`angle`・`charge`・`field-lines`・`equipotential`・`resistor`・`capacitor`・`inductor`・`battery`・`wire`・`switch`・`lens`・`ray`・`spacetime-axes`・`worldline`・`lattice`・`label`。色は CSS 変数（ライト／ダーク）。**外部画像は使わない**。

## 6. 出典・権利（`private/provenance.json` と公開の要約）

### 6.1 非公開（`private/`、リポジトリに入れない。今の `private/sources.json` を置き換える）

```jsonc
{
  "works": { "src-irodov-1979": { "title": "…", "authors": ["…"], "publisher": "…", "year": 1979, "edition": "…", "type": "book",
             "license": "all-rights-reserved", "permission": null, "commercialUse": "unknown", "note": "" } },
  "problems": { "<問題ID>": { "work": "src-irodov-1979", "locator": "1.1", "origTid": "IR-S11-001",
             "changes": ["numbers", "setting", "questions"], "similarity": null, "reviewedBy": null, "reviewedAt": null,
             "rights": "unverified", "method": "AI生成", "memo": "" } }
}
```

### 6.2 公開（`content/` に入れてよいもの）

問題の `provenance.origin`・`provenance.changes`・`provenance.rights` だけ。**書名・問題番号は公開データに入れない**（今の方針「参考元（非公開）」を維持）。

### 6.3 配信の絞り込み

`tools/build_dist.py --commercial`：`rights` が `own`・`licensed`・`public-domain`・`cc-by` の問題だけを出す。`unverified` を商用版に出さない。今の 7,650問は `derived` かつ `unverified` から始める。

### 6.4 実装（PHASE 1-1 で済）

- `tools/migrate_provenance.py`：`private/sources.json` → `private/provenance.json`（出典 34件・出典のある問題 7,650問）。content の `provenance.origin`・`rights` を入れる（既にある値は上書きしない）。
- 管理表に「出自」「権利」「改変」の列（`make_xlsx.py` が content から書き、`xlsx_to_content.py` が読む）。空なら、参考元があれば `derived`、なければ `original`。権利は空なら `unverified`。列の無い古い管理表は取り込みを止める。参考元の中身は読まず、「あるかどうか」だけ使う。
- `tools/audit_rights.py`（テストに登録）・`tools/build_dist.py --commercial`（出力 `dist-commercial/`。今は 1,773問・118分野）。
- 出典の許諾・商用の可否（`works[].license`・`commercialUse`）はすべて `unknown`。人が出典ごとに確かめて書き換える。

## 7. アプリ用の索引（`data/graph/`、新・遅延読み込み）

| ファイル | 中身 | 読むとき |
|---|---|---|
| `data/graph/concepts.json` | 概念の一覧・階層・関係・各概念の問題 ID（主・自動の別）・解法・シミュレーション | 図鑑を開いたとき |
| `data/graph/problem-links/<塊>.json` | 問題 → 概念・解法・シミュレーション（`data/b` と同じ塊の分け方） | 問題を開いたとき（本文の塊と一緒に） |
| `data/graph/roadmap.json` | ロードマップの段と、段ごとの概念・分野・代表問題 | ロードマップを開いたとき |

解法は既存の `data/techniques.json`（`ids`・`main`・`with`・`manual`）を拡張して使う。

## 8. 思考能力の多軸評価（記録の形は変えない）

- **問題側**：`skills`（§1、0〜3）。最初は分野・解法・難易度から推定した値（`tools/estimate_skills.py`）を「推定」として入れ、人が直したものだけ確定にする。
- **記録側**：既存の `log[]`（`js/app.js` の `state.log.push({ p, t, g, ...extra, k })`：問題 ID・時刻・結果・自信度などの任意項目・解法から始めた印）＋任意の `e`（解答後に「つまずいたのはどこ？」：`model`・`method`・`math`・`calc`・`concept`・`none`）。
- **計算**（`js/skill/index.js`）：軸ごとに「その軸の比重が高い問題での完答率」と「`e` の申告」を、**根拠の問題の一覧と一緒に**出す。問題数が少ない軸は「判定できる問題がない」と表示（`mastery.js` と同じ方針：断定しない）。

## 9. ロードマップ（`content/roadmap.json`、新）

```jsonc
{ "stages": [
  { "id": "L1-mechanics", "level": 1, "name": "力学の基礎", "concepts": ["newton-laws", "energy-conservation-law", "…"],
    "fields": ["ME-07", "ME-08"], "milestones": ["ME-02-010", "…"], "after": [] },
  { "id": "L2-qm-basics", "level": 2, "name": "量子力学の基礎", "concepts": ["wavefunction", "…"], "after": ["L1-waves", "L1-math-linear"] }
]}
```

学ぶ順序は `after`（段の前提）と概念の `requires` の両方から作る。不足している前提は「その概念に結びつく問題の完答状況」から判定する（新しい記録は持たない）。

## 10. 検査の追加

| 検査 | ツール | 中身 |
|---|---|---|
| 概念・解法・図・シミュレーションの参照 | `tools/audit_links.py` | 参照先の存在、`requires`・`pre`＋`rec` の循環、孤立 |
| 次元 | `tools/audit_dimensions.py` | `symbols` を宣言した問題で、入力用の答えと解答の次元を `js/calc/units.js` と同じ規則で比べる |
| 解説の段 | `tools/audit_explanations.py` | 難易度ごとの必須の段の欠け（一覧のみ） |
| 権利 | `tools/audit_rights.py` | `rights` の欠け、`unverified` の数、商用ビルドの対象数 |
| スキーマ | `tools/check_schema.py`（既存） | 新しいファイルのスキーマを `tools/schema/` に追加 |
