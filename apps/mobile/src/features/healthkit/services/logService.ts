import type { DeviceInfo } from "@lifesignal/schema";
import * as Battery from "expo-battery";
import * as FileSystem from "expo-file-system/legacy";
import * as Network from "expo-network";
import type { AppStateStatus } from "react-native";

import {
  LOG_MAX_BYTES_PER_FILE,
  LOG_RETENTION_DAYS,
} from "../../../lib/constants";
import type { LogEvent } from "../types";
import { formatDateKey } from "../utils/date";
import { mapBatteryState, mapNetwork } from "../utils/mapping";

const LOG_DIR = FileSystem.documentDirectory
  ? `${FileSystem.documentDirectory}Logs/lifesignal/`
  : null;

type LogServiceConfig = {
  sessionId: string;
  deviceInfo: DeviceInfo;
  getAppState: () => AppStateStatus;
  onCountChange: (count: number) => void;
};

export type LogService = {
  logDir: string | null;
  logPathLabel: string;
  appendLog: (event: LogEvent) => Promise<void>;
  pruneLogs: () => Promise<void>;
  refreshLogCount: () => Promise<number>;
  clearLogs: () => Promise<number>;
};

export const createLogService = ({
  sessionId,
  deviceInfo,
  getAppState,
  onCountChange,
}: LogServiceConfig): LogService => {
  let logQueue = Promise.resolve();
  let logCount = 0;

  const setCount = (next: number) => {
    logCount = next;
    onCountChange(next);
  };

  const writeLogLine = async (payload: LogEvent) => {
    if (!LOG_DIR) {
      return;
    }
    const line = `${JSON.stringify(payload)}\n`;
    logQueue = logQueue.then(async () => {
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
      setCount(logCount + 1);
    });
    await logQueue;
  };

  const buildCommonFields = async () => {
    const [batteryLevel, batteryState, isLowPowerMode, networkState] =
      await Promise.all([
        Battery.getBatteryLevelAsync().catch(() => null),
        Battery.getBatteryStateAsync().catch(
          () => Battery.BatteryState.UNKNOWN,
        ),
        Battery.isLowPowerModeEnabledAsync().catch(() => null),
        Network.getNetworkStateAsync().catch(() => null),
      ]);

    return {
      ts: new Date().toISOString(),
      session_id: sessionId,
      app_state: getAppState(),
      is_low_power_mode: isLowPowerMode,
      battery_level: batteryLevel,
      battery_state: mapBatteryState(batteryState),
      network: networkState ? mapNetwork(networkState) : "unknown",
      device_model: deviceInfo.model ?? "unknown",
      os_version: deviceInfo.os_version ?? "unknown",
      app_version: deviceInfo.app_version ?? "unknown",
      tz: deviceInfo.tz ?? "UTC",
    };
  };

  const appendLog = async (event: LogEvent) => {
    const common = await buildCommonFields();
    await writeLogLine({ ...common, ...event });
  };

  const pruneLogs = async () => {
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
      }),
    );
  };

  const refreshLogCount = async () => {
    if (!LOG_DIR) {
      return logCount;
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
    setCount(total);
    return total;
  };

  const clearLogs = async () => {
    if (!LOG_DIR) {
      return logCount;
    }
    await FileSystem.deleteAsync(LOG_DIR, { idempotent: true });
    await FileSystem.makeDirectoryAsync(LOG_DIR, { intermediates: true });
    setCount(0);
    return 0;
  };

  return {
    logDir: LOG_DIR,
    logPathLabel: LOG_DIR ?? "(ログ保存先が未設定)",
    appendLog,
    pruneLogs,
    refreshLogCount,
    clearLogs,
  };
};
