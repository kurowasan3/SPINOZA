# docs について

## SPINOZA の設計書（2026-12、PHASE 0）

- [SPINOZA_COMPREHENSIVE_AUDIT.md](SPINOZA_COMPREHENSIVE_AUDIT.md)：現状監査（実装済み・未実装・技術的負債・品質・権利・性能、優先順位）
- [SPINOZA_ARCHITECTURE.md](SPINOZA_ARCHITECTURE.md)：教材の層（解法・概念・図・シミュレーション）を足すときの構成と置き場所
- [SPINOZA_DATA_MODEL.md](SPINOZA_DATA_MODEL.md)：追加するデータの形（既存の形との対応）
- [SPINOZA_ROADMAP.md](SPINOZA_ROADMAP.md)：PHASE 1〜5 の作業・順序・コスト・完了条件

## 講義・学習カード・計算・導出物理の統合（2027-01、v0.20〜）

- [SPINOZA_LEARNING_PLAN.md](SPINOZA_LEARNING_PLAN.md)：設計の要点（既存の基盤の広げ方・ID・記録・確認の状態）と試作（解析力学 1 単元）の進み具合（AI 作成）

## v0.18：解説の行間・難易度の幅・導出問題（2026-12-25）

- [SPINOZA_V018_AUDIT.md](SPINOZA_V018_AUDIT.md)：量的監査（`tools/audit_depth.py`）・解説の標本監査・外部調査・難易度の 5 軸・導出問題の体系の設計・人の確認が必要な事項（AI 作成）

## 解法・関連付け・内容（2026-12-12）

- [SPINOZA_TECHNIQUE_AUDIT.md](SPINOZA_TECHNIQUE_AUDIT.md)：解法カードの評価・確認の状態・不足カード候補・改善結果
- [SPINOZA_REVIEW_WORKFLOW.md](SPINOZA_REVIEW_WORKFLOW.md)：人による確認の手順（6 観点・確認ワークベンチ `review/`・CSV の取り込み・進み具合）
- [SPINOZA_LINKAGE_QUALITY.md](SPINOZA_LINKAGE_QUALITY.md)：人の確認待ちの結びつきと、提案の評価（AI の標本判定・新しいカードの候補）
- [SPINOZA_LINKAGE_AUDIT.md](SPINOZA_LINKAGE_AUDIT.md)：問題と解法カードの関連付けの監査（妥当・要確認・不適切）と残る疑義。CSV は `audit/linkage/`
- [SPINOZA_CONTENT_ROADMAP.md](SPINOZA_CONTENT_ROADMAP.md)：今後追加する解法カード・分野別の不足・物理図の計画・優先順位
- [SPINOZA_CHANGELOG.md](SPINOZA_CHANGELOG.md)：変更の履歴（データ・機能・テスト）
- [techniques.md](techniques.md)：解法カードのデータの形と検査（SPINOZA の項目を含む）

## Lemma から引き継いだ設計書


ここの設計書は、受験数学アプリ Lemma（v0.26）のものです（techniques.md は SPINOZA の項目に書き直した）。SPINOZAは Lemma と同じエンジンで動くので、
データの形式（data-spec.md）・学習記録の保全（data-integrity.md）・解法カード（techniques.md）・品質確認（quality.md）・
Web サービス化の設計（architecture/）は、SPINOZAにもそのまま当てはまります。例に出てくる問題・分野は受験数学のものです。

SPINOZAで違う点は README.md の「SPINOZAだけのもの」「まだ無いもの」「アカウントと同期」を見てください。
