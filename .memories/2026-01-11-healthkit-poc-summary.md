# HealthKit PoC 作業まとめ（2026-01-11）

## 目的
- iOS（Apple Watch中心のデータ）をHealthKitから取得し、外部APIへ送信するPoCを構築。
- 心拍数と睡眠データを対象。
- 更新はベストエフォート、15分以内を目標。

## 主な設計方針
- 心拍: アンカー差分 + ページング + チャンク送信。
- 睡眠: アンカー差分 + ページング + チャンク送信（初回は全件取得になり得る）。
- フォールバック:
  - 心拍: manual時にアンカー結果が0件なら直近24時間の通常クエリで取得。
  - 睡眠: manual時にアンカー結果が0件なら時刻ベースでフォールバック。
- ログ: JSONLでローカル保存し、アップロード/クエリの挙動を追跡。

## 追加した依存関係
- @kingstinct/react-native-healthkit
- expo-dev-client
- expo-file-system
- expo-device
- expo-network
- expo-battery
- @react-native-async-storage/async-storage

## Expo / iOS 設定
- `app.json` に HealthKitの説明文を追加。
- `@kingstinct/react-native-healthkit` の config plugin に説明文を渡すよう修正。
- ファイル共有のため `UIFileSharingEnabled` と `LSSupportsOpeningDocumentsInPlace` を追加。

## 実装構成
- `app/index.tsx`
  - UIのみ（ボタン/ステータス表示）。
- `app/_hooks/useHealthkitPoc.ts`
  - HealthKitアクセス、差分取得、ログ出力、API送信を担当。
- `app/_lib/constants.ts`
  - 定数・キー管理。
- `app/_components/ActionButton.tsx`
  - ボタン共通UI。
- `app/_styles/pocStyles.ts`
  - 画面スタイル。

## 重要ロジック
- 心拍アンカー同期
  - `queryQuantitySamplesWithAnchor` でページング
  - `anchor_after` を保存し次回以降は差分のみ
  - `baseline` を保存してアンカーが重い場合の基準に
- 睡眠アンカー同期
  - `queryCategorySamplesWithAnchor` でページング
  - `sleepAnchor` を保存し次回以降は差分のみ
- アップロード
  - `UPLOAD_BATCH_SIZE` でチャンク分割
  - 送信結果は `upload_attempt` としてログ

## ログ仕様（確定）
- JSONL形式。
- 保存先: `Documents/Logs/healthkit/`（ファイル共有対応）
- 保持: 14日。
- 主要イベント:
  - `manual_sync`
  - `hk_sync_start`
  - `hk_sync_skipped`
  - `hk_query_timeout`
  - `hk_anchor_query`
  - `hk_deleted_batch`
  - `upload_attempt`

## 保存キー（AsyncStorage）
- `hk_anchor_heartRate`
- `hk_anchor_sleep`
- `hk_baseline_heartRate`
- `hk_last_sync_heartRate`
- `hk_last_sync_sleep`
- `hk_auth_status`
- `hk_poc_settings`

## 追加したチューニング定数（constants）
- `HEALTHKIT_QUERY_TIMEOUT_MS = 15000`
- `HEART_RATE_PAGE_LIMIT = 200`
- `HEART_RATE_MAX_PAGES = 10`
- `HEART_RATE_BASELINE_HOURS = 24`
- `HEART_RATE_FALLBACK_HOURS = 24`
- `SLEEP_PAGE_LIMIT = 200`
- `SLEEP_MAX_PAGES = 10`
- `UPLOAD_BATCH_SIZE = 200`

## 動作確認ログ例
- 心拍: アンカー取得→2チャンク送信でHTTP 200。
- 以前はアンカー取得がタイムアウトし送信に至らないケースがあったため、タイムアウトとページングを追加。

## 既知の注意点
- 初回アンカー無しの同期は重い。
- BackgroundDeliveryの挙動はOS裁量のため、リアルタイムは保証不可。
- API送信は `API_BASE_URL` が空の場合、`upload_disabled` としてログに出る。

## 追加でやったこと
- Lintと型チェックが通るように修正。
- app/index.tsx を大幅に分割。

