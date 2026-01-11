# 実行計画書: HealthKitデータ外部送信（ベストエフォート更新）

## 目的
- iOS端末（Apple Watch中心のデータソース）から HealthKit の睡眠・心拍数などを外部APIへ送信する
- 目標遅延は「15分以内を目指す（保証なし）」
- iOS単体で完結（watchOSアプリは作らない）
- App Store配布は想定しない（ただしOS制約は遵守）

## 前提・制約
- 5分間隔などの厳密な定期実行は不可（バックグラウンド実行はOS裁量）
- WidgetKitは更新頻度が保証されず、定期実行エンジンにはならない
- 睡眠データは区間サンプルのため「今寝ているか」のリアルタイム判定は不可

## 目標アーキテクチャ（高リアルタイム寄りのベストエフォート）
- HealthKit変更通知:
  - `HKObserverQuery` + `enableBackgroundDelivery`（`.immediate`）で変更トリガを受ける
- 差分取得:
  - `HKAnchoredObjectQuery` でアンカー以降の変更のみ取得
- 送信:
  - 取得直後に外部APIへ送信（キュー/リトライあり）
- 補助的な同期:
  - `BGAppRefreshTask` は保険用途（まとめて追い上げ）
- Widget:
  - 「最終同期時刻の表示」や「ユーザーに開いてもらう導線」用途に限定

## 実装フェーズ
### 1) PoC（実測）
- 目的: HealthKitの変更通知が実際にどの程度の頻度で来るか測定する
- 対象データ:
  - 睡眠（`SleepAnalysis`）
  - 心拍数（`HeartRate`）
- 計測内容:
  - 変更通知の到達時刻
  - Anchored取得で取得できたサンプル件数
  - バックグラウンド/フォアグラウンドの差
- 計測期間: 24〜48時間
- 成果物:
  - 計測ログ（時刻・種別・件数）
  - 実測ベースの「期待遅延レンジ」

### 2) MVP実装
- HealthKitの権限取得（読み取りのみ）
- Observer/Anchoredの差分同期を実装
- 外部API送信（失敗時のリトライとバックオフ）
- 同期状態のローカル保存（最終アンカー・最終送信時刻）
- 簡易UI（同期状態/手動同期ボタン）

### 3) 運用強化
- 送信失敗時の再送設計（指数バックオフ）
- データ整合性チェック（重複/欠損の検知）
- 通知停止時の自己修復（Observer再登録）

## 成功基準
- 実機テストで「おおむね15分以内の更新」が多い（例: 70%以上）
- 遅延が大きいケースの原因が把握できる
- データ欠損・重複がなく外部API側で整合性が保てる

## リスクと対策
- 変更通知が来ない/遅い
  - 対策: フォアグラウンド起動時の追い上げ同期
- 送信失敗でデータ欠損
  - 対策: ローカルキュー＋再送
- iOSの省電力/バックグラウンド制限
  - 対策: ベストエフォート前提のUI/期待値調整

## 未決事項（確認が必要）
- 外部APIの仕様（認証方式、レート制限、リトライ規約）
- 送信フォーマット（時刻/タイムゾーン、重複判定キー）

## PoCログ設計（確定）
### 基本
- 形式: JSONL（1行1イベント）
- 保存先: `Application Support/Logs/healthkit/`
- 保持: 14日
- レスポンス本文: 最大2KBに切り詰め
- device情報: 簡易（name/model/software_version）
- 個別のサンプル値はログに記録しない

### 共通フィールド（全イベント）
- `ts` (ISO8601 + tz)
- `event`
- `session_id`
- `app_state` (`foreground`/`background`/`inactive`)
- `is_low_power_mode`
- `battery_level`, `battery_state`
- `network`
- `device_model`, `os_version`, `app_version`
- `tz`

### イベント種別
1) `hk_observer_fire`
- `sample_type` (`sleep`/`heartRate`)
- `delivery_frequency` (`immediate`)
- `completion_called_ms`
- `error`

2) `hk_anchor_query`
- `sample_type`
- `batch_id`
- `anchor_before`（ハッシュ）
- `anchor_after`（ハッシュ）
- `new_count`
- `deleted_count`
- `earliest_start`
- `latest_end`
- `sources`（例: `{ "com.apple.health": 12 }`）
- `error`

3) `hk_deleted_batch`
- `batch_id`
- `sample_type`
- `deleted_count`

4) `upload_attempt`
- `batch_id`
- `sample_type`
- `count`
- `payload_bytes`
- `endpoint`
- `method`
- `request_id`
- `request_headers_redacted`
- `request_body_hash`
- `duration_ms`
- `http_status`
- `response_headers`
- `response_body_trunc`（<=2KB）
- `retry_count`
- `error`

5) `bg_refresh`
- `task_id`
- `scheduled_earliest`
- `actual_run`
- `expired`

6) `manual_sync`
- `trigger`（ボタン/復帰/起動）

### 計測指標（ログから算出）
- Observer通知の間隔分布
- `latest_end` → `upload_attempt.ts` の遅延
- foreground vs background の通知頻度差

## 次のアクション
- PoC用の簡易プロジェクトを作成し、通知頻度を測定する
- 送信先API仕様を確定し、MVPのデータモデルを固める

## 実装計画（詳細・ライブラリ選定）
### 使用ライブラリ
- HealthKit: `@kingstinct/react-native-healthkit`
- ログ出力: `expo-file-system`（JSONL追記・日次ローテ）
- 状態保存: `@react-native-async-storage/async-storage`（アンカー/最終同期）
- HTTP送信: `fetch`（必要に応じて `axios`）
- Expo環境: `expo-dev-client`（ネイティブモジュール利用のため必須）

### Phase 0: Expo環境の下準備
1) `expo-dev-client` 導入
2) `npx expo prebuild` → `npx expo run:ios` で実機起動
3) `app.json` の `infoPlist` に `NSHealthShareUsageDescription` を追加
4) iOSのHealthKit capability 設定の要否を検証（自動設定か、手動/プラグインが必要か）

### Phase 1: HealthKit最小接続（読み取り）
5) 権限要求（睡眠・心拍数）
6) 読み取りができることを確認

### Phase 2: 差分取得設計
7) 心拍数: `queryQuantitySamplesWithAnchor` で増分取得（アンカーを保存）
8) 睡眠: `queryCategorySamples` を最終同期時刻〜現在で取得
   - 重複対策として短いオーバーラップ期間（例: 6〜12時間）を入れる
   - UUIDで重複排除

### Phase 3: 背景更新トリガ
9) `enableBackgroundDelivery` を心拍数に適用（`.immediate`）
10) 睡眠にも同様の設定が可能か検証
    - 不可ならフォアグラウンド同期 + BGAppRefreshで補助

### Phase 4: 送信・ログ
11) 取得バッチごとに外部APIへ送信
12) `upload_attempt` をJSONLに記録
13) Observer/Anchorの通知・件数・遅延もログ記録

### Phase 5: 実測（24〜48時間）
14) 通知頻度・遅延分布を集計
15) 「15分以内」割合を評価し調整

### 未確定項目（先に検証）
- JS側でObserverイベントを受け取れる仕組みの有無
  - 無い場合はネイティブ側の小さなブリッジ追加が必要
- 睡眠データのバックグラウンド配信可否

## 検証手順（Observer通知 & BackgroundDelivery）
### 検証ゴール
- `subscribeToQuantitySamples` / `subscribeToCategorySamples` がJS側で発火する
- `enableBackgroundDelivery` が心拍/睡眠で有効化でき、背景でも更新が拾える
- 15分以内をどの程度満たすかログで定量化できる

### 手順
1) 前提準備
   - iPhone実機 + Apple Watch
   - Expo dev client で実機起動（Expo Go不可）
   - `NSHealthShareUsageDescription` 設定済み

2) 検証用画面（簡易UI）
   - 権限リクエスト
   - BackgroundDelivery有効化（心拍/睡眠）
   - Subscribe開始/停止（心拍/睡眠）
   - 手動同期（Anchored/通常取得）
   - JSONLログ出力（確定スキーマ）

3) JSイベント受信の確認
   - 心拍: `subscribeToQuantitySamples('HKQuantityTypeIdentifierHeartRate', ...)`
   - Apple Watchで軽い運動 → コールバック発火を確認
   - 睡眠: `subscribeToCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', ...)`
   - AutoSleepの記録タイミングで発火確認

4) BackgroundDelivery検証
   - `enableBackgroundDelivery` を心拍/睡眠で実行し結果をログ
   - 背景移行・画面ロックで15〜60分放置
   - `hk_observer_fire`/`hk_anchor_query` 相当のログ発生を確認

5) 挙動差の確認
   - 前景 / 背景 / ロック中 / 低電力モード
   - 強制終了時の通知停止も確認
   - 指標: `latest_end → upload_attempt.ts` の遅延、通知回数

### 判定基準（目安）
- 心拍: 前景で安定的にイベントが来る
- 背景: 30〜60分内で複数回通知が入る
- 睡眠: 低頻度でも発火確認できればOK

## PoC UI設計（最小構成）
### 追加依存（予定）
- `@kingstinct/react-native-healthkit`（HealthKit本体）
- `expo-dev-client`（Expo Go不可のため必須）
- `expo-file-system`（JSONLログの追記・日次ローテ）
- `@react-native-async-storage/async-storage`（アンカー/最終同期の保存）
- `expo-device`（device_model取得）
- `expo-network`（network状態取得）
- `expo-battery`（battery/low power mode取得）

### 画面構成（`app/index.tsx` 1画面）
1) ステータス
   - HealthKit権限ステータス
   - 最終イベント時刻（heartRate / sleep）
   - ログ保存先パス

2) 権限
   - 「HealthKit 権限リクエスト」ボタン

3) Background Delivery
   - HeartRate: 有効化/無効化ボタン
   - SleepAnalysis: 有効化/無効化ボタン
   - 実行結果の表示

4) Subscribe（JS側イベント確認）
   - HeartRate: Subscribe開始/停止
   - SleepAnalysis: Subscribe開始/停止
   - 直近イベント件数（new_count）

5) 手動同期
   - 心拍を手動同期
   - 睡眠を手動同期
   - 両方同期

6) ログ
   - 当日ログ件数表示
   - 「ログをクリア」ボタン（任意）

### 状態管理（想定）
- `authStatus`
- `bgDelivery: { heartRate: boolean, sleep: boolean }`
- `subscription: { heartRate: boolean, sleep: boolean }`
- `lastEvent: { heartRate?: Date, sleep?: Date }`
- `lastSync: { heartRate?: Date, sleep?: Date }`
- `logPath: string`
