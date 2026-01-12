import React from "react";
import { ScrollView, Text, TextInput, View } from "react-native";

import { ActionButton } from "../src/components/ActionButton";
import { StatusRow } from "../src/components/StatusRow";
import { useHealthkitPoc } from "../src/features/healthkit/hooks/useHealthkitPoc";
import { styles } from "../src/styles/pocStyles";

export default function Index() {
  const {
    isIOS,
    authStatus,
    bgDelivery,
    subscriptions,
    apiBaseUrl,
    apiBaseUrlInput,
    apiToken,
    apiTokenInput,
    lastEvent,
    lastEventCount,
    lastSync,
    logPath,
    logCount,
    statusMessage,
    setApiBaseUrlInput,
    saveApiBaseUrl,
    setApiTokenInput,
    saveApiToken,
    handleRequestAuthorization,
    toggleBackgroundDelivery,
    startSubscriptions,
    stopSubscriptions,
    handleManualSync,
    handleManualSyncHeartRate,
    handleManualSyncSleep,
    handleResetAnchors,
    handleClearLogs,
  } = useHealthkitPoc();

  const formatDate = (value: Date | null) =>
    value ? value.toLocaleString() : "-";

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>LifeSignal Console</Text>
      {!isIOS ? (
        <Text style={styles.warning}>
          iOS実機でのみ動作します（Expo Go不可）。
        </Text>
      ) : null}
      {statusMessage ? (
        <Text style={styles.statusMessage}>{statusMessage}</Text>
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>ステータス</Text>
        <StatusRow label="権限" value={authStatus} />
        <StatusRow
          label="最終イベント（心拍）"
          value={formatDate(lastEvent.heartRate)}
        />
        <StatusRow
          label="最終イベント（睡眠）"
          value={formatDate(lastEvent.sleep)}
        />
        <StatusRow
          label="最終同期（心拍）"
          value={formatDate(lastSync.heartRate)}
        />
        <StatusRow
          label="最終同期（睡眠）"
          value={formatDate(lastSync.sleep)}
        />
        <StatusRow
          label="直近イベント件数"
          value={`心拍 ${lastEventCount.heartRate} / 睡眠 ${lastEventCount.sleep}`}
        />
        <StatusRow label="ログ保存先" value={logPath} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>API送信先</Text>
        <StatusRow label="保存済みURL" value={apiBaseUrl || "(未設定)"} />
        <StatusRow
          label="保存済みトークン"
          value={apiToken ? "設定済み" : "(未設定)"}
        />
        <Text style={styles.helperText}>
          未入力の場合はAPI送信を行いません。
        </Text>
        <TextInput
          style={styles.textInput}
          placeholder="https://example.com"
          value={apiBaseUrlInput}
          onChangeText={setApiBaseUrlInput}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <ActionButton
          label="URLを保存"
          onPress={saveApiBaseUrl}
          disabled={apiBaseUrlInput.trim() === apiBaseUrl}
        />
        <Text style={styles.helperText}>
          トークン未入力の場合はAuthorizationヘッダーを付与しません。
        </Text>
        <TextInput
          style={styles.textInput}
          placeholder="Bearer トークン"
          value={apiTokenInput}
          onChangeText={setApiTokenInput}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <ActionButton
          label="トークンを保存"
          onPress={saveApiToken}
          disabled={apiTokenInput.trim() === apiToken}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>権限</Text>
        <ActionButton
          label="HealthKit 権限リクエスト"
          onPress={handleRequestAuthorization}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Background Delivery</Text>
        <ActionButton
          label="心拍: 有効化"
          onPress={() => toggleBackgroundDelivery("heartRate", true)}
          disabled={bgDelivery.heartRate}
        />
        <ActionButton
          label="心拍: 無効化"
          onPress={() => toggleBackgroundDelivery("heartRate", false)}
          disabled={!bgDelivery.heartRate}
          variant="secondary"
        />
        <ActionButton
          label="睡眠: 有効化"
          onPress={() => toggleBackgroundDelivery("sleep", true)}
          disabled={bgDelivery.sleep}
        />
        <ActionButton
          label="睡眠: 無効化"
          onPress={() => toggleBackgroundDelivery("sleep", false)}
          disabled={!bgDelivery.sleep}
          variant="secondary"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Subscribe</Text>
        <ActionButton
          label="Subscribe開始"
          onPress={startSubscriptions}
          disabled={subscriptions.heartRate || subscriptions.sleep}
        />
        <ActionButton
          label="Subscribe停止"
          onPress={stopSubscriptions}
          disabled={!subscriptions.heartRate && !subscriptions.sleep}
          variant="secondary"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>手動同期</Text>
        <ActionButton
          label="心拍を手動同期"
          onPress={handleManualSyncHeartRate}
        />
        <ActionButton label="睡眠を手動同期" onPress={handleManualSyncSleep} />
        <ActionButton label="両方同期" onPress={handleManualSync} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>アンカー</Text>
        <ActionButton
          label="アンカーをリセット"
          onPress={handleResetAnchors}
          variant="secondary"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>ログ</Text>
        <StatusRow label="当日ログ件数" value={`${logCount}`} />
        <ActionButton
          label="ログをクリア"
          onPress={handleClearLogs}
          variant="secondary"
        />
      </View>
    </ScrollView>
  );
}
