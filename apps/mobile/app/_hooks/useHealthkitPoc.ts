import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  CategoryValueSleepAnalysis,
  disableBackgroundDelivery,
  enableBackgroundDelivery,
  queryQuantitySamples,
  queryCategorySamples,
  queryCategorySamplesWithAnchor,
  queryQuantitySamplesWithAnchor,
  requestAuthorization,
  subscribeToCategorySamples,
  subscribeToQuantitySamples,
  UpdateFrequency,
} from "@kingstinct/react-native-healthkit";
import {
  HeartRateUploadSchema,
  SleepUploadSchema,
  type DeviceInfo,
  type HeartRateSample,
  type HeartRateUpload,
  type SleepSample,
  type SleepStage,
  type SleepUpload,
} from "@health/schema";
import * as Battery from "expo-battery";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as FileSystem from "expo-file-system/legacy";
import * as Network from "expo-network";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, AppStateStatus, Platform } from "react-native";

import {
  API_BASE_URL,
  API_TOKEN,
  DEFAULT_SLEEP_LOOKBACK_DAYS,
  HEART_RATE_IDENTIFIER,
  HEART_RATE_BASELINE_HOURS,
  HEART_RATE_FALLBACK_HOURS,
  HEART_RATE_MAX_PAGES,
  HEART_RATE_PAGE_LIMIT,
  HEALTHKIT_QUERY_TIMEOUT_MS,
  LOG_MAX_BYTES_PER_FILE,
  LOG_MAX_RESPONSE_BODY_CHARS,
  LOG_RETENTION_DAYS,
  SLEEP_IDENTIFIER,
  SLEEP_MAX_PAGES,
  SLEEP_PAGE_LIMIT,
  SLEEP_OVERLAP_HOURS,
  STORAGE_KEYS,
  UPLOAD_BATCH_SIZE,
} from "../_lib/constants";

type AuthStatus = "unknown" | "authorized" | "denied" | "requesting";

type SampleType = "heartRate" | "sleep";

type SubscriptionHandle = { remove: () => void };

type LogEvent = Record<string, unknown>;

type SampleLike = {
  readonly startDate: Date;
  readonly endDate: Date;
  readonly uuid?: string;
  readonly sourceRevision?: {
    readonly source?: {
      readonly bundleIdentifier?: string;
    };
  };
};

type HeartRateSampleLike = SampleLike & {
  readonly quantity?: number;
};

type SleepSampleLike = SampleLike & {
  readonly value?: number;
};

type UseHealthkitPocResult = {
  isIOS: boolean;
  authStatus: AuthStatus;
  bgDelivery: { heartRate: boolean; sleep: boolean };
  subscriptions: { heartRate: boolean; sleep: boolean };
  lastEvent: { heartRate: Date | null; sleep: Date | null };
  lastEventCount: { heartRate: number; sleep: number };
  lastSync: { heartRate: Date | null; sleep: Date | null };
  logPath: string;
  logCount: number;
  statusMessage: string | null;
  handleRequestAuthorization: () => Promise<void>;
  toggleBackgroundDelivery: (sampleType: SampleType, enable: boolean) => Promise<void>;
  startSubscriptions: () => Promise<void>;
  stopSubscriptions: () => void;
  handleManualSync: () => Promise<void>;
  handleManualSyncHeartRate: () => Promise<void>;
  handleManualSyncSleep: () => Promise<void>;
  handleResetAnchors: () => Promise<void>;
  handleClearLogs: () => Promise<void>;
};

type PersistedSettings = {
  bgDelivery?: { heartRate?: boolean; sleep?: boolean };
  subscriptions?: { heartRate?: boolean; sleep?: boolean };
};

const LOG_DIR = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}Logs/healthkit/`
  : null;

const isIOS = Platform.OS === "ios";

const formatDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const createBatchId = () =>
  `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const createRequestId = () =>
  `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const chunkArray = <T,>(items: readonly T[], size: number) => {
  if (size <= 0) {
    return [Array.from(items)];
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const withTimeout = async <T,>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
) => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`timeout:${label}`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
};

const safeTruncate = (value: string, maxLength: number) =>
  value.length > maxLength ? value.slice(0, maxLength) : value;

const hashString = (value: string) => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash +=
      (hash << 1) +
      (hash << 4) +
      (hash << 7) +
      (hash << 8) +
      (hash << 24);
  }
  return `h${(hash >>> 0).toString(16)}`;
};

const mapBatteryState = (state: Battery.BatteryState) => {
  switch (state) {
    case Battery.BatteryState.CHARGING:
      return "charging";
    case Battery.BatteryState.FULL:
      return "full";
    case Battery.BatteryState.UNPLUGGED:
      return "unplugged";
    default:
      return "unknown";
  }
};

const mapNetwork = (state: Network.NetworkState) => {
  if (!state.isConnected) {
    return "none";
  }
  switch (state.type) {
    case Network.NetworkStateType.WIFI:
      return "wifi";
    case Network.NetworkStateType.CELLULAR:
      return "cellular";
    default:
      return "none";
  }
};

const buildDeviceInfo = (): DeviceInfo => {
  const osVersion = `${Device.osName ?? "iOS"} ${Device.osVersion ?? ""}`.trim();
  let timeZone = "UTC";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timeZone = "UTC";
  }
  return {
    model: Device.modelName ?? Device.modelId ?? "unknown",
    os_version: osVersion,
    app_version: Constants.expoConfig?.version ?? "unknown",
    tz: timeZone,
  };
};

const mapSleepStage = (value?: number): SleepStage => {
  switch (value) {
    case CategoryValueSleepAnalysis.inBed:
      return "inBed";
    case CategoryValueSleepAnalysis.asleepUnspecified:
      return "asleepUnspecified";
    case CategoryValueSleepAnalysis.awake:
      return "awake";
    case CategoryValueSleepAnalysis.asleepCore:
      return "asleepCore";
    case CategoryValueSleepAnalysis.asleepDeep:
      return "asleepDeep";
    case CategoryValueSleepAnalysis.asleepREM:
      return "asleepREM";
    default:
      return "unknown";
  }
};

const toHeartRateSample = (
  sample: HeartRateSampleLike,
  deviceInfo: DeviceInfo
): HeartRateSample | null => {
  if (!sample.uuid) {
    return null;
  }
  if (typeof sample.quantity !== "number") {
    return null;
  }
  return {
    sample_id: sample.uuid,
    start_at: sample.startDate.toISOString(),
    end_at: sample.endDate.toISOString(),
    bpm: sample.quantity,
    source_id: sample.sourceRevision?.source?.bundleIdentifier,
    device: deviceInfo,
  };
};

const toSleepSample = (
  sample: SleepSampleLike,
  deviceInfo: DeviceInfo
): SleepSample | null => {
  if (!sample.uuid) {
    return null;
  }
  return {
    sample_id: sample.uuid,
    start_at: sample.startDate.toISOString(),
    end_at: sample.endDate.toISOString(),
    stage: mapSleepStage(sample.value),
    source_id: sample.sourceRevision?.source?.bundleIdentifier,
    device: deviceInfo,
  };
};

const buildSampleSources = (samples: readonly SampleLike[]) => {
  const sources: Record<string, number> = {};
  samples.forEach((sample) => {
    const bundleId =
      sample?.sourceRevision?.source?.bundleIdentifier || "unknown";
    sources[bundleId] = (sources[bundleId] ?? 0) + 1;
  });
  return sources;
};

const getSampleRange = <T extends SampleLike>(samples: readonly T[]) => {
  if (samples.length === 0) {
    return { earliest: null, latest: null };
  }
  const earliest = samples.reduce((min: Date, sample) => {
    return sample.startDate < min ? sample.startDate : min;
  }, samples[0].startDate);
  const latest = samples.reduce((max: Date, sample) => {
    return sample.endDate > max ? sample.endDate : max;
  }, samples[0].endDate);
  return { earliest, latest };
};

const dedupeSamplesByUuid = <T extends SampleLike>(samples: readonly T[]) => {
  const seen = new Set<string>();
  return samples.filter((sample) => {
    const uuid = typeof sample.uuid === "string" ? sample.uuid : null;
    if (!uuid) {
      return true;
    }
    if (seen.has(uuid)) {
      return false;
    }
    seen.add(uuid);
    return true;
  });
};

export function useHealthkitPoc(): UseHealthkitPocResult {
  const [authStatus, setAuthStatus] = useState<AuthStatus>("unknown");
  const [bgDelivery, setBgDelivery] = useState({
    heartRate: false,
    sleep: false,
  });
  const [subscriptions, setSubscriptions] = useState({
    heartRate: false,
    sleep: false,
  });
  const [lastEvent, setLastEvent] = useState<{
    heartRate: Date | null;
    sleep: Date | null;
  }>({
    heartRate: null,
    sleep: null,
  });
  const [lastEventCount, setLastEventCount] = useState({
    heartRate: 0,
    sleep: 0,
  });
  const [lastSync, setLastSync] = useState<{
    heartRate: Date | null;
    sleep: Date | null;
  }>({
    heartRate: null,
    sleep: null,
  });
  const [logCount, setLogCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [logPath, setLogPath] = useState<string>(
    LOG_DIR ?? "(ログ保存先が未設定)"
  );

  const sessionIdRef = useRef(`session_${Date.now().toString(36)}`);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const logQueueRef = useRef(Promise.resolve());
  const logCountRef = useRef(0);
  const syncLocksRef = useRef({ heartRate: false, sleep: false });
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgDeliveryRef = useRef(bgDelivery);

  const heartRateSubRef = useRef<SubscriptionHandle | null>(null);
  const sleepSubRef = useRef<SubscriptionHandle | null>(null);

  const deviceInfo = useMemo(() => buildDeviceInfo(), []);

  const writeLogLine = useCallback(
    async (payload: LogEvent) => {
      if (!LOG_DIR) {
        return;
      }
      const line = `${JSON.stringify(payload)}\n`;
      logQueueRef.current = logQueueRef.current.then(async () => {
        await FileSystem.makeDirectoryAsync(LOG_DIR, { intermediates: true });
        const dateKey = formatDateKey(new Date());
        let filePath = `${LOG_DIR}${dateKey}.jsonl`;
        let info = await FileSystem.getInfoAsync(filePath);
        if (info.exists && info.size && info.size > LOG_MAX_BYTES_PER_FILE) {
          let index = 2;
          while (info.exists && info.size && info.size > LOG_MAX_BYTES_PER_FILE) {
            filePath = `${LOG_DIR}${dateKey}-${index}.jsonl`;
            info = await FileSystem.getInfoAsync(filePath);
            index += 1;
          }
        }
        const existing = info.exists
          ? await FileSystem.readAsStringAsync(filePath)
          : "";
        await FileSystem.writeAsStringAsync(filePath, `${existing}${line}`);
        logCountRef.current += 1;
        setLogCount(logCountRef.current);
      });
      await logQueueRef.current;
    },
    [setLogCount]
  );

  const buildCommonFields = useCallback(async () => {
    const [batteryLevel, batteryState, isLowPowerMode, networkState] =
      await Promise.all([
        Battery.getBatteryLevelAsync().catch(() => null),
        Battery.getBatteryStateAsync().catch(() => Battery.BatteryState.UNKNOWN),
        Battery.isLowPowerModeEnabledAsync().catch(() => null),
        Network.getNetworkStateAsync().catch(() => null),
      ]);

    return {
      ts: new Date().toISOString(),
      session_id: sessionIdRef.current,
      app_state: appStateRef.current,
      is_low_power_mode: isLowPowerMode,
      battery_level: batteryLevel,
      battery_state: mapBatteryState(batteryState),
      network: networkState ? mapNetwork(networkState) : "unknown",
      device_model: deviceInfo.model ?? "unknown",
      os_version: deviceInfo.os_version ?? "unknown",
      app_version: deviceInfo.app_version ?? "unknown",
      tz: deviceInfo.tz ?? "UTC",
    };
  }, [deviceInfo]);

  const appendLog = useCallback(
    async (event: LogEvent) => {
      const common = await buildCommonFields();
      await writeLogLine({ ...common, ...event });
    },
    [buildCommonFields, writeLogLine]
  );

  const pruneLogs = useCallback(async () => {
    if (!LOG_DIR) {
      return;
    }
    await FileSystem.makeDirectoryAsync(LOG_DIR, { intermediates: true });
    const entries = await FileSystem.readDirectoryAsync(LOG_DIR);
    const now = new Date();
    await Promise.all(
      entries.map(async (entry) => {
        if (!entry.endsWith(".jsonl")) {
          return;
        }
        const base = entry.replace(".jsonl", "");
        const datePart = base.split("-").slice(0, 3).join("-");
        const fileDate = new Date(`${datePart}T00:00:00`);
        if (Number.isNaN(fileDate.getTime())) {
          return;
        }
        const diffDays =
          (now.getTime() - fileDate.getTime()) / (1000 * 60 * 60 * 24);
        if (diffDays > LOG_RETENTION_DAYS) {
          await FileSystem.deleteAsync(`${LOG_DIR}${entry}`, {
            idempotent: true,
          });
        }
      })
    );
  }, []);

  const refreshLogCount = useCallback(async () => {
    if (!LOG_DIR) {
      return;
    }
    await FileSystem.makeDirectoryAsync(LOG_DIR, { intermediates: true });
    const dateKey = formatDateKey(new Date());
    const entries = await FileSystem.readDirectoryAsync(LOG_DIR);
    const todayFiles = entries.filter((entry) => entry.startsWith(dateKey));
    let total = 0;
    for (const entry of todayFiles) {
      const content = await FileSystem.readAsStringAsync(`${LOG_DIR}${entry}`);
      if (!content) {
        continue;
      }
      total += content.split("\n").filter(Boolean).length;
    }
    logCountRef.current = total;
    setLogCount(total);
  }, [setLogCount]);

  const loadLastSyncTimes = useCallback(async () => {
    const [heartRateSync, sleepSync] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.heartRateLastSync),
      AsyncStorage.getItem(STORAGE_KEYS.sleepLastSync),
    ]);
    setLastSync({
      heartRate: heartRateSync ? new Date(heartRateSync) : null,
      sleep: sleepSync ? new Date(sleepSync) : null,
    });
  }, []);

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
    if (!LOG_DIR) {
      return;
    }
    setLogPath(LOG_DIR);
    pruneLogs();
    refreshLogCount();
    loadLastSyncTimes();
  }, [loadLastSyncTimes, pruneLogs, refreshLogCount]);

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

  const persistSettings = useCallback(
    async (
      nextBgDelivery: { heartRate: boolean; sleep: boolean },
      nextSubscriptions: { heartRate: boolean; sleep: boolean }
    ) => {
      const payload: PersistedSettings = {
        bgDelivery: nextBgDelivery,
        subscriptions: nextSubscriptions,
      };
      await AsyncStorage.setItem(
        STORAGE_KEYS.settings,
        JSON.stringify(payload)
      );
    },
    []
  );

  const loadAuthStatus = useCallback(async () => {
    const stored = await AsyncStorage.getItem(STORAGE_KEYS.authStatus);
    if (stored === "authorized" || stored === "denied" || stored === "unknown") {
      setAuthStatus(stored);
    }
  }, []);

  const persistAuthStatus = useCallback(async (status: AuthStatus) => {
    await AsyncStorage.setItem(STORAGE_KEYS.authStatus, status);
  }, []);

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
  }, [persistAuthStatus, updateStatus]);

  const logObserverFire = useCallback(
    async (sampleType: SampleType, count: number, error?: string) => {
      await appendLog({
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
    [appendLog]
  );

  const logManualSync = useCallback(
    async (trigger: string) => {
      await appendLog({
        event: "manual_sync",
        trigger,
      });
    },
    [appendLog]
  );

  const uploadBatch = useCallback(
    async (
      sampleType: SampleType,
      batchId: string,
      payload: HeartRateUpload | SleepUpload,
      count: number
    ) => {
      const requestId = createRequestId();
      const endpoint =
        sampleType === "heartRate"
          ? "/api/health/heart-rate"
          : "/api/health/sleep";
      const body = JSON.stringify(payload);
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (API_TOKEN) {
        headers.Authorization = `Bearer ${API_TOKEN}`;
      }

      if (!API_BASE_URL) {
        await appendLog({
          event: "upload_attempt",
          batch_id: batchId,
          sample_type: sampleType,
          count,
          payload_bytes: body.length,
          endpoint,
          method: "POST",
          request_id: requestId,
          request_headers_redacted: {
            "Content-Type": "application/json",
          },
          request_body_hash: hashString(body),
          duration_ms: 0,
          http_status: null,
          response_headers: {},
          response_body_trunc: null,
          retry_count: 0,
          error: "upload_disabled",
        });
        return;
      }

      const url = `${API_BASE_URL}${endpoint}`;
      const started = Date.now();
      let status: number | null = null;
      let responseBody: string | null = null;
      let responseHeaders: Record<string, string> = {};
      let errorMessage: string | null = null;
      try {
        const response = await fetch(url, {
          method: "POST",
          headers,
          body,
        });
        status = response.status;
        responseBody = safeTruncate(
          await response.text(),
          LOG_MAX_RESPONSE_BODY_CHARS
        );
        response.headers.forEach((value, key) => {
          if (key === "content-type" || key === "x-request-id") {
            responseHeaders[key] = value;
          }
        });
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : String(error);
      }

      await appendLog({
        event: "upload_attempt",
        batch_id: batchId,
        sample_type: sampleType,
        count,
        payload_bytes: body.length,
        endpoint,
        method: "POST",
        request_id: requestId,
        request_headers_redacted: {
          "Content-Type": "application/json",
        },
        request_body_hash: hashString(body),
        duration_ms: Date.now() - started,
        http_status: status,
        response_headers: responseHeaders,
        response_body_trunc: responseBody,
        retry_count: 0,
        error: errorMessage,
      });
    },
    [appendLog]
  );

  const uploadInChunks = useCallback(
    async (
      sampleType: SampleType,
      batchId: string,
      samples: readonly SampleLike[],
      deletedSamples: readonly { uuid: string }[],
      trigger: "observer" | "manual"
    ) => {
      const mappedDeleted = deletedSamples
        .map((sample) =>
          sample.uuid ? { sample_id: sample.uuid } : null
        )
        .filter((sample): sample is { sample_id: string } => sample !== null);

      if (sampleType === "heartRate") {
        const mappedSamples = (samples as readonly HeartRateSampleLike[])
          .map((sample) => toHeartRateSample(sample, deviceInfo))
          .filter((sample): sample is HeartRateSample => sample !== null);

        if (mappedSamples.length === 0 && mappedDeleted.length === 0) {
          const emptyPayload = HeartRateUploadSchema.parse({
            samples: [],
            deleted_samples: [],
            trigger,
          });
          await uploadBatch(sampleType, batchId, emptyPayload, 0);
          return;
        }

        const chunks = chunkArray(mappedSamples, UPLOAD_BATCH_SIZE);
        for (let i = 0; i < chunks.length; i += 1) {
          const chunkBatchId = `${batchId}_chunk_${i + 1}`;
          const payload = HeartRateUploadSchema.parse({
            samples: chunks[i],
            deleted_samples: i === 0 ? mappedDeleted : [],
            trigger,
            chunk_index: i + 1,
            chunk_total: chunks.length,
          });
          await uploadBatch(sampleType, chunkBatchId, payload, chunks[i].length);
        }
        return;
      }

      const mappedSamples = (samples as readonly SleepSampleLike[])
        .map((sample) => toSleepSample(sample, deviceInfo))
        .filter((sample): sample is SleepSample => sample !== null);

      if (mappedSamples.length === 0 && mappedDeleted.length === 0) {
        const emptyPayload = SleepUploadSchema.parse({
          samples: [],
          deleted_samples: [],
          trigger,
        });
        await uploadBatch(sampleType, batchId, emptyPayload, 0);
        return;
      }

      const chunks = chunkArray(mappedSamples, UPLOAD_BATCH_SIZE);
      for (let i = 0; i < chunks.length; i += 1) {
        const chunkBatchId = `${batchId}_chunk_${i + 1}`;
        const payload = SleepUploadSchema.parse({
          samples: chunks[i],
          deleted_samples: i === 0 ? mappedDeleted : [],
          trigger,
          chunk_index: i + 1,
          chunk_total: chunks.length,
        });
        await uploadBatch(sampleType, chunkBatchId, payload, chunks[i].length);
      }
    },
    [deviceInfo, uploadBatch]
  );

  const syncHeartRate = useCallback(
    async (trigger: "observer" | "manual") => {
      if (!isIOS) {
        return;
      }
      if (syncLocksRef.current.heartRate) {
        await appendLog({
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
      await appendLog({
        event: "hk_sync_start",
        sample_type: "heartRate",
        batch_id: batchId,
        trigger,
      });
      try {
        const anchor = await AsyncStorage.getItem(
          STORAGE_KEYS.heartRateAnchor
        );
        anchorHash = anchor ? hashString(anchor) : null;
        const baselineRaw = await AsyncStorage.getItem(
          STORAGE_KEYS.heartRateBaseline
        );
        let baselineDate = baselineRaw ? new Date(baselineRaw) : null;
        if (!baselineDate || Number.isNaN(baselineDate.getTime())) {
          baselineDate = new Date(
            Date.now() - HEART_RATE_BASELINE_HOURS * 60 * 60 * 1000
          );
          await AsyncStorage.setItem(
            STORAGE_KEYS.heartRateBaseline,
            baselineDate.toISOString()
          );
        }
        let anchorError: string | null = null;
        let samples: readonly SampleLike[] = [];
        let deletedSamples: readonly { uuid: string }[] = [];
        let newAnchor: string | null = null;
        let pageCount = 0;
        let truncated = false;
        try {
          let pageAnchor = anchor ?? undefined;
          while (pageCount < HEART_RATE_MAX_PAGES) {
            const result = await withTimeout(
              queryQuantitySamplesWithAnchor(HEART_RATE_IDENTIFIER, {
                anchor: pageAnchor,
                limit: HEART_RATE_PAGE_LIMIT,
                unit: "count/min",
                filter: {
                  date: {
                    startDate: baselineDate,
                  },
                },
              }),
              HEALTHKIT_QUERY_TIMEOUT_MS,
              `heartRate_anchor_${pageCount + 1}`
            );
            samples = samples.concat(result.samples ?? []);
            deletedSamples = deletedSamples.concat(result.deletedSamples ?? []);
            newAnchor = result.newAnchor ?? newAnchor;
            pageCount += 1;
            if ((result.samples?.length ?? 0) < HEART_RATE_PAGE_LIMIT) {
              break;
            }
            pageAnchor = result.newAnchor;
          }
          if (pageCount >= HEART_RATE_MAX_PAGES) {
            truncated = true;
          }
        } catch (error) {
          anchorError = error instanceof Error ? error.message : String(error);
          await appendLog({
            event: "hk_query_timeout",
            sample_type: "heartRate",
            batch_id: batchId,
            query: "anchor",
            error: anchorError,
          });
        }

        let usedFallback = false;
        let queryMode: "anchor" | "fallback" = "anchor";
        if (trigger === "manual" && samples.length === 0) {
          const now = new Date();
          const fallbackStart = new Date(
            now.getTime() - HEART_RATE_FALLBACK_HOURS * 60 * 60 * 1000
          );
          try {
            const fallbackSamples = await withTimeout(
              queryQuantitySamples(HEART_RATE_IDENTIFIER, {
                limit: 0,
                unit: "count/min",
                filter: {
                  date: {
                    startDate: fallbackStart,
                    endDate: now,
                  },
                },
              }),
              HEALTHKIT_QUERY_TIMEOUT_MS,
              "heartRate_fallback"
            );
            samples = fallbackSamples;
            deletedSamples = [];
            usedFallback = true;
            queryMode = "fallback";
          } catch (error) {
            const fallbackError =
              error instanceof Error ? error.message : String(error);
            await appendLog({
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

        await appendLog({
          event: "hk_anchor_query",
          sample_type: "heartRate",
          batch_id: batchId,
          anchor_before: anchorHash,
          anchor_after: newAnchor ? hashString(newAnchor) : null,
          new_count: samples.length,
          deleted_count: deletedSamples.length,
          earliest_start: range.earliest ? range.earliest.toISOString() : null,
          latest_end: range.latest ? range.latest.toISOString() : null,
          sources,
          fallback_used: usedFallback,
          query_mode: queryMode,
          anchor_error: anchorError,
          page_count: pageCount,
          truncated,
          baseline_start: baselineDate.toISOString(),
          error: null,
        });

        if (deletedSamples.length > 0) {
          await appendLog({
            event: "hk_deleted_batch",
            batch_id: batchId,
            sample_type: "heartRate",
            deleted_count: deletedSamples.length,
          });
        }

        if (newAnchor) {
          await AsyncStorage.setItem(STORAGE_KEYS.heartRateAnchor, newAnchor);
        }
        const now = new Date().toISOString();
        await AsyncStorage.setItem(STORAGE_KEYS.heartRateLastSync, now);
        setLastSync((prev) => ({
          ...prev,
          heartRate: new Date(now),
        }));

        await uploadInChunks(
          "heartRate",
          batchId,
          samples,
          deletedSamples,
          trigger
        );
      } catch (error) {
        await appendLog({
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
    [appendLog, uploadInChunks]
  );

  const syncSleep = useCallback(
    async (trigger: "observer" | "manual") => {
      if (!isIOS) {
        return;
      }
      if (syncLocksRef.current.sleep) {
        await appendLog({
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
      await appendLog({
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
        const anchor = await AsyncStorage.getItem(STORAGE_KEYS.sleepAnchor);
        anchorHash = anchor ? hashString(anchor) : null;
        let anchorError: string | null = null;
        let samples: readonly SampleLike[] = [];
        let deletedSamples: readonly { uuid: string }[] = [];
        let newAnchor: string | null = null;
        let pageCount = 0;
        let truncated = false;
        try {
          let pageAnchor = anchor ?? undefined;
          while (pageCount < SLEEP_MAX_PAGES) {
            const result = await withTimeout(
              queryCategorySamplesWithAnchor(SLEEP_IDENTIFIER, {
                anchor: pageAnchor,
                limit: SLEEP_PAGE_LIMIT,
                filter: {
                  date: {
                    startDate,
                    endDate: now,
                  },
                },
              }),
              HEALTHKIT_QUERY_TIMEOUT_MS,
              `sleep_anchor_${pageCount + 1}`
            );
            samples = samples.concat(result.samples ?? []);
            deletedSamples = deletedSamples.concat(result.deletedSamples ?? []);
            newAnchor = result.newAnchor ?? newAnchor;
            pageCount += 1;
            if ((result.samples?.length ?? 0) < SLEEP_PAGE_LIMIT) {
              break;
            }
            pageAnchor = result.newAnchor;
          }
          if (pageCount >= SLEEP_MAX_PAGES) {
            truncated = true;
          }
        } catch (error) {
          anchorError = error instanceof Error ? error.message : String(error);
          await appendLog({
            event: "hk_query_timeout",
            sample_type: "sleep",
            batch_id: batchId,
            query: "anchor",
            error: anchorError,
          });
        }

        let usedFallback = false;
        let queryMode: "anchor" | "fallback" = "anchor";
        if (trigger === "manual" && samples.length === 0) {
          try {
            const fallbackSamples = await withTimeout(
              queryCategorySamples(SLEEP_IDENTIFIER, {
                ascending: false,
                limit: 0,
                filter: {
                  date: {
                    startDate,
                    endDate: now,
                  },
                },
              }),
              HEALTHKIT_QUERY_TIMEOUT_MS,
              "sleep_fallback"
            );
            samples = fallbackSamples;
            deletedSamples = [];
            usedFallback = true;
            queryMode = "fallback";
          } catch (error) {
            const timeoutError =
              error instanceof Error ? error.message : String(error);
            await appendLog({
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

        await appendLog({
          event: "hk_anchor_query",
          sample_type: "sleep",
          batch_id: batchId,
          anchor_before: anchorHash,
          anchor_after: newAnchor ? hashString(newAnchor) : null,
          new_count: dedupedSamples.length,
          deleted_count: deletedSamples.length,
          earliest_start: range.earliest ? range.earliest.toISOString() : null,
          latest_end: range.latest ? range.latest.toISOString() : null,
          sources,
          fallback_used: usedFallback,
          query_mode: queryMode,
          anchor_error: anchorError,
          page_count: pageCount,
          truncated,
          error: null,
        });

        const nowIso = now.toISOString();
        await AsyncStorage.setItem(STORAGE_KEYS.sleepLastSync, nowIso);
        setLastSync((prev) => ({
          ...prev,
          sleep: new Date(nowIso),
        }));

        if (newAnchor) {
          await AsyncStorage.setItem(STORAGE_KEYS.sleepAnchor, newAnchor);
        }

        await uploadInChunks("sleep", batchId, dedupedSamples, deletedSamples, trigger);
      } catch (error) {
        await appendLog({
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
    [appendLog, uploadInChunks]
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
      async (args: any) => {
        await logObserverFire(
          "heartRate",
          args?.samples?.length ?? 0,
          args?.errorMessage
        );
        syncHeartRate("observer");
      }
    );
    sleepSubRef.current = subscribeToCategorySamples(
      SLEEP_IDENTIFIER,
      async (args: any) => {
        await logObserverFire(
          "sleep",
          args?.samples?.length ?? 0,
          args?.errorMessage
        );
        syncSleep("observer");
      }
    );
    const nextSubscriptions = { heartRate: true, sleep: true };
    setSubscriptions(nextSubscriptions);
    await persistSettings(bgDeliveryRef.current, nextSubscriptions);
  }, [logObserverFire, persistSettings, syncHeartRate, syncSleep, updateStatus]);

  const stopSubscriptions = useCallback(() => {
    heartRateSubRef.current?.remove();
    sleepSubRef.current?.remove();
    heartRateSubRef.current = null;
    sleepSubRef.current = null;
    const nextSubscriptions = { heartRate: false, sleep: false };
    setSubscriptions(nextSubscriptions);
    void persistSettings(bgDeliveryRef.current, nextSubscriptions);
  }, [persistSettings]);

  const restoreSettings = useCallback(async () => {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) {
      return;
    }
    let parsed: PersistedSettings;
    try {
      parsed = JSON.parse(raw) as PersistedSettings;
    } catch {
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
    bgDeliveryRef.current = restoredBg;
    setBgDelivery(restoredBg);
    setSubscriptions(restoredSubs);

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
  }, [persistSettings, startSubscriptions, updateStatus]);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  useEffect(() => {
    restoreSettings();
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
        const nextBgDelivery = { ...bgDeliveryRef.current, [sampleType]: enable };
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
    [persistSettings, subscriptions, updateStatus]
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
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.heartRateAnchor,
      STORAGE_KEYS.sleepAnchor,
      STORAGE_KEYS.heartRateBaseline,
      STORAGE_KEYS.heartRateLastSync,
      STORAGE_KEYS.sleepLastSync,
    ]);
    setLastSync({ heartRate: null, sleep: null });
    await appendLog({
      event: "hk_anchor_reset",
      targets: ["heartRate", "sleep"],
    });
    updateStatus("アンカーをリセットしました");
  }, [appendLog, updateStatus]);

  const handleClearLogs = useCallback(async () => {
    if (!LOG_DIR) {
      return;
    }
    await FileSystem.deleteAsync(LOG_DIR, { idempotent: true });
    await FileSystem.makeDirectoryAsync(LOG_DIR, { intermediates: true });
    logCountRef.current = 0;
    setLogCount(0);
    updateStatus("ログを削除しました");
  }, [updateStatus]);

  return {
    isIOS,
    authStatus,
    bgDelivery,
    subscriptions,
    lastEvent,
    lastEventCount,
    lastSync,
    logPath,
    logCount,
    statusMessage,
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
