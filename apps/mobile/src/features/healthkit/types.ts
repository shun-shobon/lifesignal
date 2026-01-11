export type AuthStatus = "unknown" | "authorized" | "denied" | "requesting";

export type SampleType = "heartRate" | "sleep";

export type SubscriptionHandle = { remove: () => void };

export type LogEvent = Record<string, unknown>;

export type SampleLike = {
  readonly startDate: Date;
  readonly endDate: Date;
  readonly uuid?: string;
  readonly sourceRevision?: {
    readonly source?: {
      readonly bundleIdentifier?: string;
    };
  };
};

export type HeartRateSampleLike = SampleLike & {
  readonly quantity?: number;
};

export type SleepSampleLike = SampleLike & {
  readonly value?: number;
};

export type PersistedSettings = {
  bgDelivery?: { heartRate?: boolean; sleep?: boolean };
  subscriptions?: { heartRate?: boolean; sleep?: boolean };
};

export type LastSyncTimes = {
  heartRate: Date | null;
  sleep: Date | null;
};

export type BgDeliveryState = {
  heartRate: boolean;
  sleep: boolean;
};

export type SubscriptionsState = {
  heartRate: boolean;
  sleep: boolean;
};

export type UseHealthkitPocResult = {
  isIOS: boolean;
  authStatus: AuthStatus;
  bgDelivery: BgDeliveryState;
  subscriptions: SubscriptionsState;
  lastEvent: { heartRate: Date | null; sleep: Date | null };
  lastEventCount: { heartRate: number; sleep: number };
  lastSync: LastSyncTimes;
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
