import { useCallback, useEffect, useState } from "react";
import type {
  HeartRateSeriesResponse,
  PruneResponse,
  SleepTodayResponse,
  SleepWeekResponse,
} from "@lifesignal/schema";
import { PruneResponseSchema } from "@lifesignal/schema";

import { getTimeZone } from "../utils/format";

const DAY_MS = 24 * 60 * 60 * 1000;

const fetchJson = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
};

export const useDashboardData = () => {
  const [heartRate, setHeartRate] = useState<HeartRateSeriesResponse | null>(
    null
  );
  const [sleepToday, setSleepToday] = useState<SleepTodayResponse | null>(null);
  const [sleepWeek, setSleepWeek] = useState<SleepWeekResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [pruneDays, setPruneDays] = useState(30);
  const [pruneStatus, setPruneStatus] = useState<string | null>(null);
  const [pruneBusy, setPruneBusy] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const now = new Date();
      const from = new Date(now.getTime() - DAY_MS);
      const tz = getTimeZone();
      const [heartRateData, sleepTodayData, sleepWeekData] = await Promise.all([
        fetchJson<HeartRateSeriesResponse>(
          `/api/dashboard/heart-rate?from=${encodeURIComponent(
            from.toISOString()
          )}&to=${encodeURIComponent(now.toISOString())}`
        ),
        fetchJson<SleepTodayResponse>(
          `/api/dashboard/sleep/today?tz=${encodeURIComponent(tz)}`
        ),
        fetchJson<SleepWeekResponse>(
          `/api/dashboard/sleep/week?tz=${encodeURIComponent(tz)}`
        ),
      ]);
      setHeartRate(heartRateData);
      setSleepToday(sleepTodayData);
      setSleepWeek(sleepWeekData);
      setUpdatedAt(new Date());
    } catch (fetchError) {
      setError(
        fetchError instanceof Error
          ? fetchError.message
          : "データ取得に失敗しました"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handlePrune = useCallback(async () => {
    setPruneStatus(null);
    setPruneBusy(true);
    try {
      const response = await fetch("/api/admin/prune", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ older_than_days: pruneDays }),
      });
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      const data = PruneResponseSchema.parse(
        (await response.json()) as PruneResponse
      );
      setPruneStatus(
        `削除完了: 心拍 ${data.deleted.heart_rate} / 睡眠 ${data.deleted.sleep}`
      );
      await fetchData();
    } catch (pruneError) {
      setPruneStatus(
        pruneError instanceof Error
          ? `削除失敗: ${pruneError.message}`
          : "削除に失敗しました"
      );
    } finally {
      setPruneBusy(false);
    }
  }, [fetchData, pruneDays]);

  return {
    heartRate,
    sleepToday,
    sleepWeek,
    error,
    loading,
    updatedAt,
    pruneDays,
    setPruneDays,
    pruneStatus,
    pruneBusy,
    handlePrune,
    refresh: fetchData,
  };
};
