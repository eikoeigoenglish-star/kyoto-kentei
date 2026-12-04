# 700問対応：変更ファイル（この更新分のみ）

## アプリ動作
- `mock.js`：第6・7回を読み込み対象に追加。総問数・進捗バー計算を動的化。
- `index.html`：`mock.js` のキャッシュ対策（`?v=5.2.0`）。

## テスト・ドキュメント
- `tools/test_mock.js`：第6・7回の絞込、200問セッション、7回分の進捗分母、個別リセットなどの追加。38件を実行。
- `tools/audit_mocks.py`：模試7回、全1,900問の検証へ拡張。第6・7回の収録形式の違い（任意の典拠URL等）を考慮。
- `MOCKS.md`：700問仕様・互換性を記載。
- `qa/manual-acceptance.md`：実ブラウザの受入確認を7回仕様に更新。
- `qa/data-audit.json`、`qa/answer-collisions.csv`、`qa/literal-hints.csv`、`qa/similarity-top3.csv`、`qa/node-test-results.txt`：更新後の検査出力。
- `qa/changed-files.md`：この一覧。

## 変更していないもの
- `app.js`、`theme.js`、`style.css`、過去問・公開テーマ・模試1〜7回の全JSON。保存キーと既存進捗スキーマは維持。

**補足：** JSONのGA候補メタデータは更新していない。問題内容・史実の再査読は本作業の対象外。
