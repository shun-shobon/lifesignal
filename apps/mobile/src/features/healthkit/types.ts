import type {
  CategorySampleTyped,
  QuantitySample,
} from "@kingstinct/react-native-healthkit";

export type AuthStatus = "unknown" | "authorized" | "denied" | "requesting";

export type SampleType = "heartRate" | "sleep";

export type SubscriptionHandle = { remove: () => void };

export type LogEvent = Record<string, unknown>;

export type HeartRateQuantitySample = QuantitySample;
export type SleepCategorySample =
  CategorySampleTyped<"HKCategoryTypeIdentifierSleepAnalysis">;

export type BySampleType<T> = Record<SampleType, T>;

export type PersistedSettings = {
  bgDelivery?: { heartRate?: boolean; sleep?: boolean };
  subscriptions?: { heartRate?: boolean; sleep?: boolean };
  baseUrl?: string;
  apiToken?: string;
};

export type LastSyncTimes = BySampleType<Date | null>;

export type LastEventState = BySampleType<Date | null>;

export type LastEventCountState = BySampleType<number>;

export type BgDeliveryState = BySampleType<boolean>;

export type SubscriptionsState = BySampleType<boolean>;

export type UseHealthkitPocResult = {
  isIOS: boolean;
  authStatus: AuthStatus;
  bgDelivery: BgDeliveryState;
  subscriptions: SubscriptionsState;
  apiBaseUrl: string;
  apiBaseUrlInput: string;
  apiToken: string;
  apiTokenInput: string;
  lastEvent: LastEventState;
  lastEventCount: LastEventCountState;
  lastSync: LastSyncTimes;
  logPath: string;
  logCount: number;
  statusMessage: string | null;
  setApiBaseUrlInput: (value: string) => void;
  saveApiBaseUrl: () => Promise<void>;
  setApiTokenInput: (value: string) => void;
  saveApiToken: () => Promise<void>;
  handleRequestAuthorization: () => Promise<void>;
  toggleBackgroundDelivery: (
    sampleType: SampleType,
    enable: boolean,
  ) => Promise<void>;
  startSubscriptions: () => Promise<void>;
  stopSubscriptions: () => void;
  handleManualSync: () => Promise<void>;
  handleManualSyncHeartRate: () => Promise<void>;
  handleManualSyncSleep: () => Promise<void>;
  handleResetAnchors: () => Promise<void>;
  handleClearLogs: () => Promise<void>;
};
