import { useCallback, useEffect, useState } from "react";
import type {
  HeartRateSeriesResponse,
  SleepTodayResponse,
  SleepWeekResponse,
} from "@lifesignal/schema";

import { getTimeZone } from "../utils/format";

const DAY_MS = 24 * 60 * 60 * 1000;

const fetchJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
};

export const useDashboardData = () => {
  const [heartRate, setHeartRate] = useState<HeartRateSeriesResponse | null>(
    null,
  );
  const [sleepToday, setSleepToday] = useState<SleepTodayResponse | null>(null);
  const [sleepWeek, setSleepWeek] = useState<SleepWeekResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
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
            from.toISOString(),
          )}&to=${encodeURIComponent(now.toISOString())}`,
        ),
        fetchJson<SleepTodayResponse>(
          `/api/dashboard/sleep/today?tz=${encodeURIComponent(tz)}`,
        ),
        fetchJson<SleepWeekResponse>(
          `/api/dashboard/sleep/week?tz=${encodeURIComponent(tz)}`,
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
          : "データ取得に失敗しました",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  return {
    heartRate,
    sleepToday,
    sleepWeek,
    error,
    loading,
    updatedAt,
    refresh: fetchData,
  };
};
