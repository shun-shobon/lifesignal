# HealthKit ダッシュボード計画（2026-01-11）

## 目的
- Web から心拍数・睡眠データを可視化できるダッシュボードを提供する。
- 心拍数: 過去24時間の折れ線グラフを表示。
- 睡眠: 今日の睡眠時間（合計）を表示。※質（ステージ内訳）は後回し。
- 睡眠: 直近1週間の睡眠区間（就寝〜起床）を日別に区間表示。

## 前提
- 既存のモバイル側は `apps/mobile` から HealthKit を取得し API に送信できている。
- API は `apps/api`（Hono + Cloudflare Workers）を継続利用。
- ワークスペース構成は `apps/*`。

## 全体アーキテクチャ（案）
- 収集: iOS → `apps/api` へ送信
- 保存: Cloudflare D1 + Drizzle ORM（時系列/サマリ）
- 集計: Workers 内でオンデマンド集計（必要なら定期集計を追加）
- 表示: `apps/api` を React + Vite 構成にし、同じ Workers 内で API と UI を提供
  - 静的配信は Workers の `assets` 設定で `dist` を配信
  - API ルートは `/api/...` に統一
- 共有スキーマ: `packages/schema` に Zod で request/response の型とバリデーションを共通化

## データ設計（案）
### 1) Heart Rate（時系列）
- テーブル: `heart_rate_samples`
- 主なカラム:
  - `id`（UUID or AUTOINCREMENT）
  - `sample_id`（HealthKit の UUID など）
  - `start_at` / `end_at`（ISO 8601）
  - `bpm`（数値）
  - `source_id`（例: com.apple.health.*）
  - `device`（簡易情報）
  - `created_at`
- インデックス: `start_at`, `source_id`
- 重複対策: `sample_id` の UNIQUE 制約（または `(source_id,start_at,end_at,bpm)` で UNIQUE）
- グラフ粒度: 生データをそのまま返却（間引きなし）

### 2) Sleep（ステージ）
- テーブル: `sleep_samples`
- 主なカラム:
  - `id`
  - `sample_id`
  - `start_at` / `end_at`
  - `stage`（asleep/deep/core/rem/awake など）
  - `source_id`
  - `device`
  - `created_at`
- 睡眠サマリ（今日分）
  - クエリで当日分を集計（合計時間のみ）
  - 必要なら `sleep_daily_summary` に保存（後で最適化可能）
  - 「今日」の境界は 18:00 を基準（ローカルタイム）

## API 設計（案）
### 送信
- `POST /api/health/heart-rate`（移行）
- `POST /api/health/sleep`（移行）
- 受信ペイロードはバッチ対応（配列）
- idempotency: `sample_id` で重複を無視
- 送信スキーマは Zod で検証し、モバイルと API で共有

### 参照（ダッシュボード用）
- `GET /api/dashboard/heart-rate?from=...&to=...`
  - 24時間を想定（生データ返却）
- `GET /api/dashboard/sleep/today`
  - 今日（18:00区切り）の睡眠合計、就寝/起床時刻
- `GET /api/dashboard/sleep/week`
  - 直近1週間の日別睡眠区間（就寝〜起床の区間配列）

## Web ダッシュボード（案）
- `apps/api` を React + Vite のフロント + Workers API の同居構成にする
  - `/api/*` は API、その他はフロントを返す
- 画面構成:
  - 直近24時間心拍数の折れ線グラフ
  - 今日の睡眠時間（合計）
  - 直近1週間の睡眠区間グラフ（1日ごとの区間表示）
  - 最終同期時刻・エラー表示
- グラフ: Recharts / Chart.js / ECharts などから選定

## セキュリティ / 運用
- API 認証: なし（当面は未認証）
- CORS: ダッシュボードのオリジンのみ許可
- レート制限: 必要に応じて追加
- 監視: Workers のログ（observability）
 - 保持期間: D1 は当面無制限

## 実装手順（提案）
1) DB スキーマ確定・Drizzle ORM 導入・D1 migrations 作成
2) `packages/schema` を追加し、Zod 共有スキーマ設計（HeartRate/Sleep/共通メタ）
3) 送信 API の insert / upsert 実装（重複排除）
4) 参照 API（heart-rate / sleep）実装
5) `apps/api` を React + Vite 構成へ拡張（UI + API を同一 Workers で提供）
   - `wrangler.toml` に `assets` 設定を追加
6) ダッシュボード UI 作成（折れ線 / 今日の睡眠時間）
7) 結合テスト（ダミーデータ → 表示）
8) 運用設定（CORS/環境変数）

## 受け入れ基準
- 心拍数: 24時間の折れ線がブラウザで表示される
- 睡眠: 今日の合計睡眠時間が表示される
- 睡眠: 直近1週間の睡眠区間が日別に可視化される
- API: ダッシュボード画面から必要データを取得できる

## 不明点（要確認）
- ダッシュボードの配布方法: Workers に統一（Pages は使わない）
