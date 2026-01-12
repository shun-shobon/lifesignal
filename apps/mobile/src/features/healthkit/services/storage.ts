import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  HEART_RATE_BASELINE_HOURS,
  STORAGE_KEYS,
} from "../../../lib/constants";
import type {
  AuthStatus,
  BgDeliveryState,
  LastSyncTimes,
  PersistedSettings,
  SampleType,
  SubscriptionsState,
} from "../types";

export const loadAuthStatus = async (): Promise<AuthStatus | null> => {
  const stored = await AsyncStorage.getItem(STORAGE_KEYS.authStatus);
  if (stored === "authorized" || stored === "denied" || stored === "unknown") {
    return stored;
  }
  return null;
};

export const persistAuthStatus = async (status: AuthStatus) => {
  await AsyncStorage.setItem(STORAGE_KEYS.authStatus, status);
};

export const persistSettings = async (
  bgDelivery: BgDeliveryState,
  subscriptions: SubscriptionsState,
  baseUrl?: string,
  apiToken?: string,
) => {
  const payload: PersistedSettings = {
    bgDelivery,
    subscriptions,
  };
  if (typeof baseUrl === "string") {
    payload.baseUrl = baseUrl;
  }
  if (typeof apiToken === "string") {
    payload.apiToken = apiToken;
  }
  if (typeof baseUrl !== "string" || typeof apiToken !== "string") {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.settings);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as PersistedSettings;
        if (typeof parsed.baseUrl === "string" && typeof baseUrl !== "string") {
          payload.baseUrl = parsed.baseUrl;
        }
        if (
          typeof parsed.apiToken === "string" &&
          typeof apiToken !== "string"
        ) {
          payload.apiToken = parsed.apiToken;
        }
      } catch {
        // ignore invalid stored settings
      }
    }
  }
  await AsyncStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(payload));
};

export const loadSettings = async (): Promise<PersistedSettings | null> => {
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.settings);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as PersistedSettings;
  } catch {
    return null;
  }
};

export const loadLastSyncTimes = async (): Promise<LastSyncTimes> => {
  const [heartRateSync, sleepSync] = await Promise.all([
    AsyncStorage.getItem(STORAGE_KEYS.heartRateLastSync),
    AsyncStorage.getItem(STORAGE_KEYS.sleepLastSync),
  ]);
  return {
    heartRate: heartRateSync ? new Date(heartRateSync) : null,
    sleep: sleepSync ? new Date(sleepSync) : null,
  };
};

export const saveLastSync = async (
  sampleType: SampleType,
  valueIso: string,
) => {
  const key =
    sampleType === "heartRate"
      ? STORAGE_KEYS.heartRateLastSync
      : STORAGE_KEYS.sleepLastSync;
  await AsyncStorage.setItem(key, valueIso);
};

export const saveAnchor = async (sampleType: SampleType, anchor: string) => {
  const key =
    sampleType === "heartRate"
      ? STORAGE_KEYS.heartRateAnchor
      : STORAGE_KEYS.sleepAnchor;
  await AsyncStorage.setItem(key, anchor);
};

export const loadAnchor = async (sampleType: SampleType) => {
  const key =
    sampleType === "heartRate"
      ? STORAGE_KEYS.heartRateAnchor
      : STORAGE_KEYS.sleepAnchor;
  return AsyncStorage.getItem(key);
};

export const getOrCreateHeartRateBaseline = async () => {
  const baselineRaw = await AsyncStorage.getItem(
    STORAGE_KEYS.heartRateBaseline,
  );
  let baselineDate = baselineRaw ? new Date(baselineRaw) : null;
  if (!baselineDate || Number.isNaN(baselineDate.getTime())) {
    baselineDate = new Date(
      Date.now() - HEART_RATE_BASELINE_HOURS * 60 * 60 * 1000,
    );
    await AsyncStorage.setItem(
      STORAGE_KEYS.heartRateBaseline,
      baselineDate.toISOString(),
    );
  }
  return baselineDate;
};

export const resetAnchors = async () => {
  await AsyncStorage.multiRemove([
    STORAGE_KEYS.heartRateAnchor,
    STORAGE_KEYS.sleepAnchor,
    STORAGE_KEYS.heartRateBaseline,
    STORAGE_KEYS.heartRateLastSync,
    STORAGE_KEYS.sleepLastSync,
  ]);
};
