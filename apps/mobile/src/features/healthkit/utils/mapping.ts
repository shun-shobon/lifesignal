import { CategoryValueSleepAnalysis } from "@kingstinct/react-native-healthkit";
import type {
  DeviceInfo,
  HeartRateSample,
  SleepSample,
  SleepStage,
} from "@health/schema";
import * as Battery from "expo-battery";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Network from "expo-network";

import type {
  HeartRateSampleLike,
  SampleLike,
  SleepSampleLike,
} from "../types";

export const mapBatteryState = (state: Battery.BatteryState) => {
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

export const mapNetwork = (state: Network.NetworkState) => {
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

export const buildDeviceInfo = (): DeviceInfo => {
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

export const mapSleepStage = (value?: number): SleepStage => {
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

export const toHeartRateSample = (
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

export const toSleepSample = (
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

export const buildSampleSources = (samples: readonly SampleLike[]) => {
  const sources: Record<string, number> = {};
  samples.forEach((sample) => {
    const bundleId =
      sample?.sourceRevision?.source?.bundleIdentifier || "unknown";
    sources[bundleId] = (sources[bundleId] ?? 0) + 1;
  });
  return sources;
};

export const getSampleRange = <T extends SampleLike>(samples: readonly T[]) => {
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

export const dedupeSamplesByUuid = <T extends SampleLike>(samples: readonly T[]) => {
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
