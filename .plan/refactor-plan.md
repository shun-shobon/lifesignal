# リファクタリング計画書（調査結果）

## 1. 調査対象と現状把握

### 主要ファイル（行数の多い順）
- `apps/mobile/app/_hooks/useHealthkitPoc.ts`（約1350行）
  - HealthKit同期、ログ出力、アップロード、永続化、UI状態管理が同居。
- `apps/api/src/App.tsx`（約646行）
  - データ取得/整形/描画/操作UIが1ファイルに密集。
- `apps/api/src/worker.ts`（約576行）
  - ルーティング、時刻処理、集計ロジック、DB操作が混在。

### 周辺ファイル
- `apps/mobile/app/index.tsx`
  - UIと状態の接続は薄いが、コンポーネント分割余地あり。
- `apps/mobile/app/_lib/constants.ts`
  - 定数集約済み。ただし用途別の分割余地あり。
- `packages/schema/src/index.ts`
  - 型定義は適切に共有されている。

## 2. 現状の課題（リファクタリング余地）

### Mobile（HealthKit PoC）
- **責務が混在**：`useHealthkitPoc`が「HealthKitのAPI」「ログ管理」「アップロード」「永続化」「UI状態更新」を全て担当。
- **重複ロジック**：心拍/睡眠の同期処理が構造的に同じで、抽象化余地が大きい。
- **I/O効率**：ログ出力で毎回ファイル読込→追記書き込みのためコストが高い。
- **状態管理の肥大化**：フラグ/日時/件数/ステータスメッセージ等が散在。
- **関数密度が高い**：ユーティリティ関数がフック内に集約されている。

### API（worker）
- **関心の分離不足**：APIハンドラと計算処理・DB操作が単一ファイル。
- **時刻・タイムゾーン処理が混在**：再利用可能な関数が散らばり、テストが難しい。
- **データ整形の重複**：心拍/睡眠のinsert・delete処理の構造が類似。

### API（Dashboard UI）
- **UI・データ取得が密結合**：ローディング/エラー/集計/描画が同一コンポーネント。
- **描画ロジックが肥大化**：SleepBarShape / Tooltip / chart data 変換が同一ファイルに散在。

## 3. リファクタリング方針

### 方針A：機能単位で分割し「責務の境界」を明確化
- HealthKit同期を「取得」「変換」「永続化」「アップロード」「ログ」の5要素に分割。
- APIでは「ルーティング」「集計ロジック」「DB操作」「時刻処理」を分割。
- Dashboardは「データ取得」「データ整形」「描画コンポーネント」分離。

### 方針B：重複を吸収し、共通化可能な処理をモジュール化
- HeartRate/Sleepの同期処理・アップロード処理の共通化。
- Sleep/HeartRate共通のバッチ挿入/削除処理をユーティリティ化。

### 方針C：外部I/Oはサービス層へ切り出す
- ファイルログ、AsyncStorage、fetchは薄いラッパーで分離。

## 4. 想定ディレクトリ構成（案）

### Mobile (`apps/mobile`)
```
app/                 # ルーティング専用（screen/routeのみ）
  _layout.tsx
  index.tsx

src/
  features/healthkit/
    hooks/
      useHealthkitPoc.ts  # orchestratorのみ
    services/
      healthkitQuery.ts   # queryWithAnchor / fallback / timeouts
      uploadClient.ts     # uploadInChunks / uploadBatch
      logService.ts       # appendLog / pruneLogs / refreshCount
      storage.ts          # AsyncStorage keys & persistence
    utils/
      date.ts             # formatDateKey, withTimeout など
      mapping.ts          # mapSleepStage, toSample
    types.ts

  components/
    ActionButton.tsx
    StatusRow.tsx

  styles/
    pocStyles.ts

  lib/
    constants.ts
```

### API (`apps/api/src`)
```
src/
  routes/
    health.ts
    dashboard.ts
    admin.ts
  services/
    db.ts
    sleepAggregation.ts
    heartRateAggregation.ts
  utils/
    timeZone.ts
    batching.ts
  App.tsx (UIのみ)
```

## 5. 優先度付き実施ステップ

### Phase 1: 安全な抽出（純粋関数・ユーティリティ化）
- Mobile: `mapSleepStage`, `chunkArray`, `withTimeout`, `hashString`, `formatDateKey` を `utils/` へ。
- API: 時刻関数・interval操作を `utils/timeZone.ts`, `utils/intervals.ts` へ。
- 影響が小さく、動作確認のコストが低い部分から分離。

### Phase 2: I/Oサービス層の切り出し
- Mobile: `logService` と `storage` を分割し、Hookからロジックを削減。
- API: `runInBatches`, `computeBatchSize`, `getChanges` を `services/db.ts` に移動。

### Phase 3: ドメインロジックの共通化
- HeartRate/Sleep同期フローを共通化する `syncEngine` を作成。
- APIの insert/delete も共通関数化し冗長コードを削減。

### Phase 4: UI分割
- Dashboardは `hooks/useDashboardData.ts` を作成。
- `SleepBarShape`, `HeartRateTooltip`, `SleepStageLegend` 等をコンポーネント化。

### Phase 4.5: ディレクトリ移動（Routeとロジックの分離）
- Expo Routerの方針に合わせて、`app/` にはルーティングファイルのみを残す。
- `app/_components`, `app/_hooks`, `app/_lib`, `app/_styles` は `src/` 配下へ移動。
- `index.tsx` は `src/components` / `src/styles` / `src/features` を参照する形へ更新。
- `tsconfig.json` の `paths` を `@/* -> ./src/*` に変更し、`@/` 経由で参照統一。
- 既存の相対importは可能な限り `@/` へ置換して依存方向を明確化。

### Phase 5: 状態管理の整理
- Mobile: `useReducer` 導入で状態更新を一元化。
- 依存するuseState群を段階的にまとめる。

## 6. リスクと検証項目

### リスク
- HealthKit同期の挙動変更（anchor処理・fallback）。
- ログ書き込みの方式変更によるデータ欠損。
- APIの集計結果が変わる可能性。
- ルーティング解決やimportパスが壊れる可能性（`app/` 外への移動）。

### 検証方法
- 既存のログ出力を比較して挙動差分を確認。
- APIレスポンスのサンプルを固定し、集計結果の一致を確認。
- Mobileは手動で「権限→BG Delivery→Subscribe→手動同期」確認。
- Expo Routerの画面遷移とビルドを確認（`npm run start` でroute解決）。

## 7. 追加で確認したい事項
- ログファイルの保存形式や後処理の利用予定（JSONLの活用有無）。
- APIが今後増える想定のエンドポイント（構成の最適化に影響）。
- HeartRate/Sleep以外のデータを追加予定か（拡張性の方針）。

---

この計画書に沿って、段階的に小さなリファクタリングを行えば、
動作を大きく崩さずに安全に分割できます。

次に進める場合は、Phase 1から着手するのが最もリスクが低いです。
