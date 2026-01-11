import type {
  CategoryTypeIdentifier,
  QuantityTypeIdentifier,
} from "@kingstinct/react-native-healthkit";

export const HEART_RATE_IDENTIFIER =
  "HKQuantityTypeIdentifierHeartRate" as const satisfies QuantityTypeIdentifier;
export const SLEEP_IDENTIFIER =
  "HKCategoryTypeIdentifierSleepAnalysis" as const satisfies CategoryTypeIdentifier;

export const LOG_RETENTION_DAYS = 14;
export const LOG_MAX_BYTES_PER_FILE = 5 * 1024 * 1024;
export const LOG_MAX_RESPONSE_BODY_CHARS = 2048;
export const HEALTHKIT_QUERY_TIMEOUT_MS = 15000;
export const HEART_RATE_PAGE_LIMIT = 200;
export const HEART_RATE_MAX_PAGES = 10;
export const HEART_RATE_BASELINE_HOURS = 24;
export const HEART_RATE_FALLBACK_HOURS = 24;
export const UPLOAD_BATCH_SIZE = 200;
export const SLEEP_PAGE_LIMIT = 200;
export const SLEEP_MAX_PAGES = 10;

export const SLEEP_OVERLAP_HOURS = 12;
export const DEFAULT_SLEEP_LOOKBACK_DAYS = 7;

export const STORAGE_KEYS = {
  heartRateAnchor: "hk_anchor_heartRate",
  heartRateLastSync: "hk_last_sync_heartRate",
  sleepLastSync: "hk_last_sync_sleep",
  authStatus: "hk_auth_status",
  settings: "hk_poc_settings",
  heartRateBaseline: "hk_baseline_heartRate",
  sleepAnchor: "hk_anchor_sleep",
};

export const API_BASE_URL = "https://dev.s2n.tech";
export const API_TOKEN = "";
