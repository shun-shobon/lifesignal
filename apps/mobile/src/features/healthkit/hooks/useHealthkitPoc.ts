import {
  disableBackgroundDelivery,
  enableBackgroundDelivery,
  requestAuthorization,
  subscribeToCategorySamples,
  subscribeToQuantitySamples,
  UpdateFrequency,
} from "@kingstinct/react-native-healthkit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import {
  DEFAULT_API_BASE_URL,
  DEFAULT_API_TOKEN,
  DEFAULT_SLEEP_LOOKBACK_DAYS,
  HEART_RATE_FALLBACK_HOURS,
  HEART_RATE_IDENTIFIER,
  HEART_RATE_MAX_PAGES,
  HEART_RATE_PAGE_LIMIT,
  HEALTHKIT_QUERY_TIMEOUT_MS,
  SLEEP_IDENTIFIER,
  SLEEP_MAX_PAGES,
  SLEEP_OVERLAP_HOURS,
  SLEEP_PAGE_LIMIT,
} from "../../../lib/constants";
import { createLogService } from "../services/logService";
import {
  queryCategoryFallback,
  queryCategorySamplesWithAnchorPaged,
  queryQuantityFallback,
  queryQuantitySamplesWithAnchorPaged,
} from "../services/healthkitQuery";
import {
  getOrCreateHeartRateBaseline,
  loadAnchor,
  loadAuthStatus,
  loadLastSyncTimes,
  loadSettings,
  persistAuthStatus,
  persistSettings,
  resetAnchors,
  saveAnchor,
  saveLastSync,
} from "../services/storage";
import { createUploadClient } from "../services/uploadClient";
import type {
  BgDeliveryState,
  LastEventCountState,
  LastEventState,
  LastSyncTimes,
  SampleType,
  SubscriptionsState,
  UseHealthkitPocResult,
} from "../types";
import { createBatchId, hashString } from "../utils/hash";
import {
  buildDeviceInfo,
  buildSampleSources,
  dedupeSamplesByUuid,
  getSampleRange,
} from "../utils/mapping";

const isIOS = Platform.OS === "ios";

export function useHealthkitPoc(): UseHealthkitPocResult {
  const [authStatus, setAuthStatus] = useState<
    "unknown" | "authorized" | "denied" | "requesting"
  >("unknown");
  const [bgDelivery, setBgDelivery] = useState<BgDeliveryState>({
    heartRate: false,
    sleep: false,
  });
  const [subscriptions, setSubscriptions] = useState<SubscriptionsState>({
    heartRate: false,
    sleep: false,
  });
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_BASE_URL);
  const [apiBaseUrlInput, setApiBaseUrlInput] = useState(DEFAULT_API_BASE_URL);
  const [apiToken, setApiToken] = useState(DEFAULT_API_TOKEN);
  const [apiTokenInput, setApiTokenInput] = useState(DEFAULT_API_TOKEN);
  const [lastEvent, setLastEvent] = useState<LastEventState>({
    heartRate: null,
    sleep: null,
  });
  const [lastEventCount, setLastEventCount] = useState<LastEventCountState>({
    heartRate: 0,
    sleep: 0,
  });
  const [lastSync, setLastSync] = useState<LastSyncTimes>({
    heartRate: null,
    sleep: null,
  });
  const [logCount, setLogCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const sessionIdRef = useRef(`session_${Date.now().toString(36)}`);
  const appStateRef = useRef(AppState.currentState);
  const syncLocksRef = useRef({ heartRate: false, sleep: false });
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgDeliveryRef = useRef(bgDelivery);

  const heartRateSubRef = useRef<{ remove: () => void } | null>(null);
  const sleepSubRef = useRef<{ remove: () => void } | null>(null);

  const deviceInfo = useMemo(() => buildDeviceInfo(), []);

  const logService = useMemo(
    () =>
      createLogService({
        sessionId: sessionIdRef.current,
        deviceInfo,
        getAppState: () => appStateRef.current,
        onCountChange: setLogCount,
      }),
    [deviceInfo]
  );

  const uploadClient = useMemo(
    () =>
      createUploadClient({
        deviceInfo,
        appendLog: logService.appendLog,
        baseUrl: apiBaseUrl,
        apiToken,
      }),
    [apiBaseUrl, apiToken, deviceInfo, logService]
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      appStateRef.current = state;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    bgDeliveryRef.current = bgDelivery;
  }, [bgDelivery]);

  useEffect(() => {
    void logService.pruneLogs();
    void logService.refreshLogCount();
    void loadLastSyncTimes().then((times) => setLastSync(times));
  }, [logService]);

  useEffect(() => {
    return () => {
      if (statusTimeoutRef.current) {
        clearTimeout(statusTimeoutRef.current);
      }
    };
  }, []);

  const updateStatus = useCallback((message: string) => {
    if (statusTimeoutRef.current) {
      clearTimeout(statusTimeoutRef.current);
    }
    setStatusMessage(message);
    statusTimeoutRef.current = setTimeout(() => setStatusMessage(null), 4000);
  }, []);

  const saveApiBaseUrl = useCallback(async () => {
    const nextBaseUrl = apiBaseUrlInput.trim();
    setApiBaseUrl(nextBaseUrl);
    setApiBaseUrlInput(nextBaseUrl);
    await persistSettings(bgDeliveryRef.current, subscriptions, nextBaseUrl);
    updateStatus(
      nextBaseUrl ? "API URLを保存しました" : "API URLをクリアしました"
    );
  }, [apiBaseUrlInput, subscriptions, updateStatus]);

  const saveApiToken = useCallback(async () => {
    const nextToken = apiTokenInput.trim();
    setApiToken(nextToken);
    setApiTokenInput(nextToken);
    await persistSettings(bgDeliveryRef.current, subscriptions, undefined, nextToken);
    updateStatus(
      nextToken ? "APIトークンを保存しました" : "APIトークンをクリアしました"
    );
  }, [apiTokenInput, subscriptions, updateStatus]);

  const handleRequestAuthorization = useCallback(async () => {
    if (!isIOS) {
      updateStatus("iOS実機のみ対応しています。");
      return;
    }
    setAuthStatus("requesting");
    try {
      const granted = await requestAuthorization({
        toShare: [],
        toRead: [HEART_RATE_IDENTIFIER, SLEEP_IDENTIFIER],
      });
      const nextStatus = granted ? "authorized" : "denied";
      setAuthStatus(nextStatus);
      await persistAuthStatus(nextStatus);
      updateStatus(granted ? "権限を取得しました" : "権限が拒否されました");
    } catch {
      setAuthStatus("denied");
      await persistAuthStatus("denied");
      updateStatus("権限の取得に失敗しました");
    }
  }, [updateStatus]);

  const logObserverFire = useCallback(
    async (sampleType: SampleType, count: number, error?: string) => {
      await logService.appendLog({
        event: "hk_observer_fire",
        sample_type: sampleType,
        delivery_frequency: "immediate",
        completion_called_ms: null,
        error: error ?? null,
      });
      setLastEvent((prev) => ({
        ...prev,
        [sampleType]: new Date(),
      }));
      setLastEventCount((prev) => ({
        ...prev,
        [sampleType]: count,
      }));
    },
    [logService]
  );

  const logManualSync = useCallback(
    async (trigger: string) => {
      await logService.appendLog({
        event: "manual_sync",
        trigger,
      });
    },
    [logService]
  );

  const syncHeartRate = useCallback(
    async (trigger: "observer" | "manual") => {
      if (!isIOS) {
        return;
      }
      if (syncLocksRef.current.heartRate) {
        await logService.appendLog({
          event: "hk_sync_skipped",
          sample_type: "heartRate",
          reason: "locked",
          trigger,
        });
        return;
      }
      syncLocksRef.current.heartRate = true;
      const batchId = createBatchId();
      let anchorHash: string | null = null;
      await logService.appendLog({
        event: "hk_sync_start",
        sample_type: "heartRate",
        batch_id: batchId,
        trigger,
      });
      try {
        const anchor = await loadAnchor("heartRate");
        anchorHash = anchor ? hashString(anchor) : null;
        const baselineDate = await getOrCreateHeartRateBaseline();

        const anchorResult = await queryQuantitySamplesWithAnchorPaged({
          identifier: HEART_RATE_IDENTIFIER,
          initialAnchor: anchor,
          limit: HEART_RATE_PAGE_LIMIT,
          maxPages: HEART_RATE_MAX_PAGES,
          timeoutMs: HEALTHKIT_QUERY_TIMEOUT_MS,
          labelPrefix: "heartRate_anchor",
          options: {
            unit: "count/min",
            filter: {
              date: {
                startDate: baselineDate,
              },
            },
          },
        });

        if (anchorResult.anchorError) {
          await logService.appendLog({
            event: "hk_query_timeout",
            sample_type: "heartRate",
            batch_id: batchId,
            query: "anchor",
            error: anchorResult.anchorError,
          });
        }

        let samples = anchorResult.samples;
        let deletedSamples = anchorResult.deletedSamples;
        let usedFallback = false;
        let queryMode: "anchor" | "fallback" = "anchor";
        if (trigger === "manual" && samples.length === 0) {
          const now = new Date();
          const fallbackStart = new Date(
            now.getTime() - HEART_RATE_FALLBACK_HOURS * 60 * 60 * 1000
          );
          try {
            const fallbackSamples = await queryQuantityFallback(
              HEART_RATE_IDENTIFIER,
              {
                startDate: fallbackStart,
                endDate: now,
                unit: "count/min",
                timeoutMs: HEALTHKIT_QUERY_TIMEOUT_MS,
                label: "heartRate_fallback",
              }
            );
            samples = fallbackSamples;
            deletedSamples = [];
            usedFallback = true;
            queryMode = "fallback";
          } catch (error) {
            const fallbackError =
              error instanceof Error ? error.message : String(error);
            await logService.appendLog({
              event: "hk_query_timeout",
              sample_type: "heartRate",
              batch_id: batchId,
              query: "fallback",
              error: fallbackError,
            });
          }
        }

        const sources = buildSampleSources(samples);
        const range = getSampleRange(samples);

        await logService.appendLog({
          event: "hk_anchor_query",
          sample_type: "heartRate",
          batch_id: batchId,
          anchor_before: anchorHash,
          anchor_after: anchorResult.newAnchor
            ? hashString(anchorResult.newAnchor)
            : null,
          new_count: samples.length,
          deleted_count: deletedSamples.length,
          earliest_start: range.earliest ? range.earliest.toISOString() : null,
          latest_end: range.latest ? range.latest.toISOString() : null,
          sources,
          fallback_used: usedFallback,
          query_mode: queryMode,
          anchor_error: anchorResult.anchorError,
          page_count: anchorResult.pageCount,
          truncated: anchorResult.truncated,
          baseline_start: baselineDate.toISOString(),
          error: null,
        });

        if (deletedSamples.length > 0) {
          await logService.appendLog({
            event: "hk_deleted_batch",
            batch_id: batchId,
            sample_type: "heartRate",
            deleted_count: deletedSamples.length,
          });
        }

        if (anchorResult.newAnchor) {
          await saveAnchor("heartRate", anchorResult.newAnchor);
        }
        const now = new Date().toISOString();
        await saveLastSync("heartRate", now);
        setLastSync((prev) => ({
          ...prev,
          heartRate: new Date(now),
        }));

        await uploadClient.uploadInChunks({
          sampleType: "heartRate",
          batchId,
          samples,
          deletedSamples,
          trigger,
        });
      } catch (error) {
        await logService.appendLog({
          event: "hk_anchor_query",
          sample_type: "heartRate",
          batch_id: batchId,
          anchor_before: anchorHash,
          anchor_after: null,
          new_count: 0,
          deleted_count: 0,
          earliest_start: null,
          latest_end: null,
          sources: {},
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        syncLocksRef.current.heartRate = false;
      }
    },
    [logService, uploadClient]
  );

  const syncSleep = useCallback(
    async (trigger: "observer" | "manual") => {
      if (!isIOS) {
        return;
      }
      if (syncLocksRef.current.sleep) {
        await logService.appendLog({
          event: "hk_sync_skipped",
          sample_type: "sleep",
          reason: "locked",
          trigger,
        });
        return;
      }
      syncLocksRef.current.sleep = true;
      const batchId = createBatchId();
      let anchorHash: string | null = null;
      await logService.appendLog({
        event: "hk_sync_start",
        sample_type: "sleep",
        batch_id: batchId,
        trigger,
      });
      try {
        const now = new Date();
        const overlapMs = SLEEP_OVERLAP_HOURS * 60 * 60 * 1000;
        const fallbackStart = new Date(
          now.getTime() - DEFAULT_SLEEP_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
        );
        const startDate = new Date(
          Math.max(fallbackStart.getTime() - overlapMs, 0)
        );
        const anchor = await loadAnchor("sleep");
        anchorHash = anchor ? hashString(anchor) : null;

        const anchorResult = await queryCategorySamplesWithAnchorPaged({
          identifier: SLEEP_IDENTIFIER,
          initialAnchor: anchor,
          limit: SLEEP_PAGE_LIMIT,
          maxPages: SLEEP_MAX_PAGES,
          timeoutMs: HEALTHKIT_QUERY_TIMEOUT_MS,
          labelPrefix: "sleep_anchor",
          options: {
            filter: {
              date: {
                startDate,
                endDate: now,
              },
            },
          },
        });

        if (anchorResult.anchorError) {
          await logService.appendLog({
            event: "hk_query_timeout",
            sample_type: "sleep",
            batch_id: batchId,
            query: "anchor",
            error: anchorResult.anchorError,
          });
        }

        let samples = anchorResult.samples;
        let deletedSamples = anchorResult.deletedSamples;
        let usedFallback = false;
        let queryMode: "anchor" | "fallback" = "anchor";
        if (trigger === "manual" && samples.length === 0) {
          try {
            const fallbackSamples = await queryCategoryFallback(
              SLEEP_IDENTIFIER,
              {
                startDate,
                endDate: now,
                timeoutMs: HEALTHKIT_QUERY_TIMEOUT_MS,
                label: "sleep_fallback",
              }
            );
            samples = fallbackSamples;
            deletedSamples = [];
            usedFallback = true;
            queryMode = "fallback";
          } catch (error) {
            const timeoutError =
              error instanceof Error ? error.message : String(error);
            await logService.appendLog({
              event: "hk_query_timeout",
              sample_type: "sleep",
              batch_id: batchId,
              query: "fallback",
              error: timeoutError,
            });
          }
        }

        const dedupedSamples = dedupeSamplesByUuid(samples);
        const sources = buildSampleSources(dedupedSamples);
        const range = getSampleRange(dedupedSamples);

        await logService.appendLog({
          event: "hk_anchor_query",
          sample_type: "sleep",
          batch_id: batchId,
          anchor_before: anchorHash,
          anchor_after: anchorResult.newAnchor
            ? hashString(anchorResult.newAnchor)
            : null,
          new_count: dedupedSamples.length,
          deleted_count: deletedSamples.length,
          earliest_start: range.earliest ? range.earliest.toISOString() : null,
          latest_end: range.latest ? range.latest.toISOString() : null,
          sources,
          fallback_used: usedFallback,
          query_mode: queryMode,
          anchor_error: anchorResult.anchorError,
          page_count: anchorResult.pageCount,
          truncated: anchorResult.truncated,
          error: null,
        });

        const nowIso = now.toISOString();
        await saveLastSync("sleep", nowIso);
        setLastSync((prev) => ({
          ...prev,
          sleep: new Date(nowIso),
        }));

        if (anchorResult.newAnchor) {
          await saveAnchor("sleep", anchorResult.newAnchor);
        }

        await uploadClient.uploadInChunks({
          sampleType: "sleep",
          batchId,
          samples: dedupedSamples,
          deletedSamples,
          trigger,
        });
      } catch (error) {
        await logService.appendLog({
          event: "hk_anchor_query",
          sample_type: "sleep",
          batch_id: batchId,
          anchor_before: anchorHash,
          anchor_after: null,
          new_count: 0,
          deleted_count: 0,
          earliest_start: null,
          latest_end: null,
          sources: {},
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        syncLocksRef.current.sleep = false;
      }
    },
    [logService, uploadClient]
  );

  const startSubscriptions = useCallback(async () => {
    if (!isIOS) {
      updateStatus("iOS実機のみ対応しています。");
      return;
    }
    if (heartRateSubRef.current || sleepSubRef.current) {
      return;
    }
    heartRateSubRef.current = subscribeToQuantitySamples(
      HEART_RATE_IDENTIFIER,
      async (args) => {
        const count = "samples" in args ? args.samples.length : 0;
        const error =
          "errorMessage" in args && args.errorMessage
            ? args.errorMessage
            : undefined;
        await logObserverFire(
          "heartRate",
          count,
          error
        );
        syncHeartRate("observer");
      }
    );
    sleepSubRef.current = subscribeToCategorySamples(
      SLEEP_IDENTIFIER,
      async (args) => {
        const count = "samples" in args ? args.samples.length : 0;
        const error =
          "errorMessage" in args && args.errorMessage
            ? args.errorMessage
            : undefined;
        await logObserverFire(
          "sleep",
          count,
          error
        );
        syncSleep("observer");
      }
    );
    const nextSubscriptions = { heartRate: true, sleep: true };
    setSubscriptions(nextSubscriptions);
    await persistSettings(bgDeliveryRef.current, nextSubscriptions);
  }, [logObserverFire, syncHeartRate, syncSleep, updateStatus]);

  const stopSubscriptions = useCallback(() => {
    heartRateSubRef.current?.remove();
    sleepSubRef.current?.remove();
    heartRateSubRef.current = null;
    sleepSubRef.current = null;
    const nextSubscriptions = { heartRate: false, sleep: false };
    setSubscriptions(nextSubscriptions);
    void persistSettings(bgDeliveryRef.current, nextSubscriptions);
  }, []);

  const restoreSettings = useCallback(async () => {
    const parsed = await loadSettings();
    if (!parsed) {
      return;
    }
    const restoredBg = {
      heartRate: Boolean(parsed.bgDelivery?.heartRate),
      sleep: Boolean(parsed.bgDelivery?.sleep),
    };
    const restoredSubs = {
      heartRate: Boolean(parsed.subscriptions?.heartRate),
      sleep: Boolean(parsed.subscriptions?.sleep),
    };
    const restoredBaseUrl =
      typeof parsed.baseUrl === "string" ? parsed.baseUrl : DEFAULT_API_BASE_URL;
    const restoredToken =
      typeof parsed.apiToken === "string" ? parsed.apiToken : DEFAULT_API_TOKEN;
    bgDeliveryRef.current = restoredBg;
    setBgDelivery(restoredBg);
    setSubscriptions(restoredSubs);
    setApiBaseUrl(restoredBaseUrl);
    setApiBaseUrlInput(restoredBaseUrl);
    setApiToken(restoredToken);
    setApiTokenInput(restoredToken);

    const failures: SampleType[] = [];
    if (restoredBg.heartRate) {
      try {
        await enableBackgroundDelivery(
          HEART_RATE_IDENTIFIER,
          UpdateFrequency.immediate
        );
      } catch {
        failures.push("heartRate");
      }
    }
    if (restoredBg.sleep) {
      try {
        await enableBackgroundDelivery(
          SLEEP_IDENTIFIER,
          UpdateFrequency.immediate
        );
      } catch {
        failures.push("sleep");
      }
    }

    if (failures.length > 0) {
      const nextBg = { ...restoredBg };
      failures.forEach((item) => {
        nextBg[item] = false;
      });
      bgDeliveryRef.current = nextBg;
      setBgDelivery(nextBg);
      await persistSettings(nextBg, restoredSubs);
      updateStatus("BackgroundDeliveryの復元に失敗した項目があります。");
    }

    if (restoredSubs.heartRate || restoredSubs.sleep) {
      await startSubscriptions();
    }
  }, [startSubscriptions, updateStatus]);

  useEffect(() => {
    void loadAuthStatus().then((stored) => {
      if (stored) {
        setAuthStatus(stored);
      }
    });
  }, []);

  useEffect(() => {
    void restoreSettings();
  }, [restoreSettings]);

  const toggleBackgroundDelivery = useCallback(
    async (sampleType: SampleType, enable: boolean) => {
      if (!isIOS) {
        updateStatus("iOS実機のみ対応しています。");
        return;
      }
      try {
        const identifier =
          sampleType === "heartRate"
            ? HEART_RATE_IDENTIFIER
            : SLEEP_IDENTIFIER;
        if (enable) {
          await enableBackgroundDelivery(identifier, UpdateFrequency.immediate);
        } else {
          await disableBackgroundDelivery(identifier);
        }
        const nextBgDelivery = {
          ...bgDeliveryRef.current,
          [sampleType]: enable,
        };
        setBgDelivery(nextBgDelivery);
        await persistSettings(nextBgDelivery, subscriptions);
        updateStatus(
          `${
            sampleType === "heartRate" ? "心拍" : "睡眠"
          }のBackgroundDeliveryを${enable ? "有効化" : "無効化"}しました`
        );
      } catch {
        updateStatus(
          `${
            sampleType === "heartRate" ? "心拍" : "睡眠"
          }のBackgroundDelivery設定に失敗しました`
        );
      }
    },
    [subscriptions, updateStatus]
  );

  const handleManualSync = useCallback(async () => {
    await logManualSync("both");
    await Promise.all([syncHeartRate("manual"), syncSleep("manual")]);
  }, [logManualSync, syncHeartRate, syncSleep]);

  const handleManualSyncHeartRate = useCallback(async () => {
    await logManualSync("heartRate");
    await syncHeartRate("manual");
  }, [logManualSync, syncHeartRate]);

  const handleManualSyncSleep = useCallback(async () => {
    await logManualSync("sleep");
    await syncSleep("manual");
  }, [logManualSync, syncSleep]);

  const handleResetAnchors = useCallback(async () => {
    if (!isIOS) {
      updateStatus("iOS実機のみ対応しています。");
      return;
    }
    await resetAnchors();
    setLastSync({ heartRate: null, sleep: null });
    await logService.appendLog({
      event: "hk_anchor_reset",
      targets: ["heartRate", "sleep"],
    });
    updateStatus("アンカーをリセットしました");
  }, [logService, updateStatus]);

  const handleClearLogs = useCallback(async () => {
    await logService.clearLogs();
    updateStatus("ログを削除しました");
  }, [logService, updateStatus]);

  return {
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
    logPath: logService.logPathLabel,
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
  };
}
