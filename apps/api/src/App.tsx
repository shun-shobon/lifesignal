import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  HeartRateSeriesResponse,
  PruneResponse,
  SleepTodayResponse,
  SleepWeekResponse,
} from "@health/schema";
import { PruneResponseSchema } from "@health/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

const formatDuration = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours <= 0) {
    return `${remainder}m`;
  }
  if (remainder === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${remainder}m`;
};

const formatDateLabel = (dateKey: string) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toLocaleDateString("ja-JP", {
    month: "short",
    day: "numeric",
  });
};

const formatTimeLabel = (date: Date) =>
  date.toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });

const formatTimeTick = (value: number) =>
  new Date(value).toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });

const formatSleepHourTick = (value: number) => {
  const hour = (18 + value) % 24;
  const label = String(Math.floor(hour)).padStart(2, "0");
  return `${label}:00`;
};

const fetchJson = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
};

const getTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
};

type SleepChartDatum = {
  dateKey: string;
  label: string;
  total: number;
  intervals: { start: number; end: number; stage: string }[];
};

const SleepBarShape = (props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: SleepChartDatum;
}) => {
  const x = props.x ?? 0;
  const y = props.y ?? 0;
  const width = props.width ?? 0;
  const height = props.height ?? 0;
  const payload = props.payload;

  const trackHeight = Math.min(height, 28);
  const trackY = y + (height - trackHeight) / 2;
  const radius = 0;

  if (!payload) {
    return null;
  }

  const stageColors = Object.fromEntries(
    sleepStageMeta.map((item) => [item.key, item.color])
  );
  const intervals = payload.intervals ?? [];
  return (
    <g>
      <rect
        x={x}
        y={trackY}
        width={width}
        height={trackHeight}
        rx={radius}
        fill="rgba(20, 138, 122, 0.08)"
        stroke="rgba(20, 138, 122, 0.2)"
      />
      {intervals.length === 0 ? (
        <text
          x={x + width / 2}
          y={trackY + trackHeight / 2 + 4}
          textAnchor="middle"
          fontSize={12}
          fill="#6b6b6b"
        >
          --
        </text>
      ) : (
        intervals.map((interval, index) => {
          const left = x + (interval.start / 24) * width;
          const span = Math.max(2, ((interval.end - interval.start) / 24) * width);
          const color = stageColors[interval.stage] ?? "#d4d4d8";
          return (
            <rect
              key={`${payload.dateKey}-${index}`}
              x={left}
              y={trackY + 2}
              width={span}
              height={trackHeight - 4}
              rx={0}
              fill={color}
            />
          );
        })
      )}
    </g>
  );
};

const HeartRateTooltip = (props: {
  active?: boolean;
  label?: number;
  payload?: { value?: number }[];
}) => {
  if (!props.active || !props.payload?.length) {
    return null;
  }
  const value = props.payload[0]?.value ?? 0;
  const label = props.label ? formatTimeTick(props.label) : "";
  return (
    <div className="rounded-xl border border-black/10 bg-white/90 px-3 py-2 text-sm shadow-[0_24px_60px_rgba(15,15,15,0.12)]">
      <p className="font-mono text-xs text-slate-500">{label}</p>
      <p className="font-semibold text-slate-900">{Math.round(value)} bpm</p>
    </div>
  );
};

const sleepStageMeta = [
  { key: "asleepDeep", label: "Deep", color: "#0e9488" },
  { key: "asleepCore", label: "Core", color: "#1aa59a" },
  { key: "asleepREM", label: "REM", color: "#4c7dff" },
  { key: "asleepUnspecified", label: "Unspec", color: "#9aa4b2" },
  { key: "inBed", label: "In Bed", color: "#b8b1a4" },
  { key: "awake", label: "Awake", color: "#f4b183" },
  { key: "unknown", label: "Unknown", color: "#d4d4d8" },
] as const;

export default function App() {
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

  const heartRateStats = useMemo(() => {
    if (!heartRate || heartRate.points.length === 0) {
      return null;
    }
    const bpmValues = heartRate.points.map((point) => point.bpm);
    const sum = bpmValues.reduce((acc, value) => acc + value, 0);
    const avg = sum / bpmValues.length;
    const last = bpmValues[bpmValues.length - 1];
    const min = Math.min(...bpmValues);
    const max = Math.max(...bpmValues);
    return { avg, last, min, max };
  }, [heartRate]);

  const heartRateSeries = useMemo(() => {
    if (!heartRate) {
      return [];
    }
    return heartRate.points.map((point) => ({
      time: new Date(point.start_at).getTime(),
      bpm: point.bpm,
    }));
  }, [heartRate]);

  const sleepSummary = useMemo(() => {
    if (!sleepToday) {
      return null;
    }
    const total = sleepToday.total_minutes;
    const label = sleepToday.date_key;
    const startLabel = sleepToday.sleep_start
      ? formatTimeLabel(new Date(sleepToday.sleep_start))
      : "--";
    const endLabel = sleepToday.sleep_end
      ? formatTimeLabel(new Date(sleepToday.sleep_end))
      : "--";
    return { total, label, startLabel, endLabel };
  }, [sleepToday]);

  const sleepStage = useMemo(() => {
    const stages = sleepToday?.stage_minutes;
    if (!stages) {
      return null;
    }
    const total = Object.values(stages).reduce((sum, value) => sum + value, 0);
    const items = sleepStageMeta.map((meta) => ({
      ...meta,
      minutes: stages[meta.key as keyof typeof stages] ?? 0,
    }));
    return { total, items };
  }, [sleepToday]);

  const sleepStageChart = useMemo(() => {
    if (!sleepStage) {
      return [];
    }
    const data: Record<string, number | string> = { name: "today" };
    sleepStage.items.forEach((item) => {
      data[item.key] = item.minutes;
    });
    return [data];
  }, [sleepStage]);

  const sleepWeekChartData = useMemo<SleepChartDatum[]>(() => {
    if (!sleepWeek) {
      return [];
    }
    return sleepWeek.days.map((day) => {
      const rangeStart = new Date(day.range_start).getTime();
      const rangeEnd = new Date(day.range_end).getTime();
      const rangeHours = Math.max(1, (rangeEnd - rangeStart) / 3600000);
      const intervals = day.intervals
        .map((interval) => {
          const start =
            (new Date(interval.start_at).getTime() - rangeStart) / 3600000;
          const end =
            (new Date(interval.end_at).getTime() - rangeStart) / 3600000;
          return {
            start: Math.max(0, start),
            end: Math.min(rangeHours, end),
            stage: interval.stage,
          };
        })
        .filter((interval) => interval.end > interval.start);
      return {
        dateKey: day.date_key,
        label: formatDateLabel(day.date_key),
        total: rangeHours,
        intervals,
      };
    });
  }, [sleepWeek]);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-20 top-16 h-72 w-72 rounded-full bg-[#f2cda8] opacity-40 blur-[80px]" />
        <div className="absolute right-10 top-24 h-80 w-80 rounded-full bg-[#9ad6c9] opacity-40 blur-[90px] animate-[float_12s_ease-in-out_infinite]" />
        <div className="absolute bottom-0 left-1/3 h-96 w-96 rounded-full bg-[#99b4ec] opacity-25 blur-[110px]" />
      </div>

      <div className="relative mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10">
        <header className="flex flex-col gap-6 rounded-3xl border border-black/5 bg-white/70 p-6 shadow-[0_24px_60px_rgba(15,15,15,0.12)] backdrop-blur">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-slate-500">
                HealthKit Pulse Deck
              </p>
              <h1 className="mt-2 font-display text-4xl text-slate-900 lg:text-5xl">
                心拍と睡眠の“今”を静かに可視化する
              </h1>
              <p className="mt-3 max-w-2xl text-sm text-slate-600">
                24時間の心拍数と、18:00区切りの睡眠区間をまとめたダッシュボード。
                直近の変化を滑らかに追いかけます。
              </p>
            </div>
            <div className="flex items-center gap-4">
              <span
                className={
                  loading
                    ? "rounded-full border border-amber-500/40 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-700"
                    : error
                    ? "rounded-full border border-rose-500/40 bg-rose-100 px-4 py-2 text-xs font-semibold text-rose-700"
                    : "rounded-full border border-emerald-500/40 bg-emerald-100 px-4 py-2 text-xs font-semibold text-emerald-700"
                }
              >
                {loading ? "更新中" : error ? "エラー" : "最新"}
              </span>
              <div className="text-right">
                <p className="font-mono text-xs text-slate-500">最終更新</p>
                <p className="text-sm font-semibold text-slate-800">
                  {updatedAt
                    ? updatedAt.toLocaleTimeString("ja-JP", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "--"}
                </p>
              </div>
            </div>
          </div>
          {error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          ) : null}
        </header>

        <section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div className="rounded-3xl border border-black/5 bg-white/80 p-6 shadow-[0_24px_60px_rgba(15,15,15,0.12)] backdrop-blur">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-2xl text-slate-900">
                  24時間の心拍数
                </h2>
                <p className="text-sm text-slate-500">生データを滑らかに描画</p>
              </div>
              {heartRateStats ? (
                <div className="flex flex-wrap gap-4">
                  <div className="rounded-2xl border border-black/5 bg-white px-4 py-2 text-sm">
                    <p className="font-mono text-xs text-slate-400">平均</p>
                    <p className="font-semibold text-slate-800">
                      {Math.round(heartRateStats.avg)} bpm
                    </p>
                  </div>
                  <div className="rounded-2xl border border-black/5 bg-white px-4 py-2 text-sm">
                    <p className="font-mono text-xs text-slate-400">最新</p>
                    <p className="font-semibold text-slate-800">
                      {Math.round(heartRateStats.last)} bpm
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="mt-6 h-[260px] rounded-2xl bg-gradient-to-br from-emerald-50 via-white to-sky-50 p-4">
              {heartRateSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={heartRateSeries} margin={{ left: 8, right: 20 }}>
                    <defs>
                      <linearGradient id="lineGradient" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#0e9488" />
                        <stop offset="100%" stopColor="#4c7dff" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="4 6" stroke="#e6e0d8" />
                    <XAxis
                      dataKey="time"
                      type="number"
                      domain={["dataMin", "dataMax"]}
                      tickFormatter={formatTimeTick}
                      tick={{ fill: "#6b6b6b", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#6b6b6b", fontSize: 12 }}
                      domain={["dataMin - 5", "dataMax + 5"]}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<HeartRateTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="bpm"
                      stroke="url(#lineGradient)"
                      strokeWidth={3}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  データがまだありません
                </div>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-black/5 bg-white/80 p-6 shadow-[0_24px_60px_rgba(15,15,15,0.12)] backdrop-blur">
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="font-display text-2xl text-slate-900">今日の睡眠</h2>
                <p className="text-sm text-slate-500">18:00区切りの合計</p>
              </div>
              {sleepSummary ? (
                <div className="rounded-3xl border border-black/5 bg-white px-6 py-6">
                  <p className="font-mono text-xs uppercase tracking-[0.2em] text-slate-400">
                    {formatDateLabel(sleepSummary.label)}
                  </p>
                  <p className="mt-3 font-display text-4xl text-slate-900">
                    {formatDuration(sleepSummary.total)}
                  </p>
                  <p className="mt-2 text-sm text-slate-500">
                    {sleepSummary.startLabel} から {sleepSummary.endLabel}
                  </p>
                </div>
              ) : (
                <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-200 py-12 text-sm text-slate-400">
                  睡眠データがまだありません
                </div>
              )}
              {sleepStage ? (
                <div className="rounded-2xl border border-black/5 bg-white px-4 py-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-800">睡眠ステージ</p>
                    <p className="font-mono text-xs text-slate-400">
                      合計 {formatDuration(sleepStage.total)}
                    </p>
                  </div>
                  <div className="mt-3 h-16">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={sleepStageChart} layout="vertical">
                        <XAxis type="number" hide />
                        <YAxis type="category" dataKey="name" hide />
                        {sleepStage.items.map((item) => (
                          <Bar
                            key={item.key}
                            dataKey={item.key}
                            stackId="sleep"
                            fill={item.color}
                            isAnimationActive={false}
                            radius={[8, 8, 8, 8]}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-slate-600">
                    {sleepStage.items.map((item) => (
                      <div key={item.key} className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-mono uppercase tracking-[0.1em] text-slate-400">
                          {item.label}
                        </span>
                        <span className="ml-auto text-slate-700">
                          {item.minutes}m
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="rounded-2xl border border-black/5 bg-gradient-to-r from-slate-50 to-emerald-50 px-4 py-3 text-xs text-slate-500">
                睡眠区間は同一日の 18:00〜18:00 を一日として表示しています。
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-black/5 bg-white/80 p-6 shadow-[0_24px_60px_rgba(15,15,15,0.12)] backdrop-blur">
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-2xl text-slate-900">直近1週間の睡眠区間</h2>
            <p className="text-sm text-slate-500">18:00から翌18:00の区間を横軸24時間で表示</p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-600">
            {sleepStageMeta.map((item) => (
              <div key={item.key} className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="font-mono uppercase tracking-[0.12em] text-slate-400">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-6 h-[360px] rounded-2xl bg-gradient-to-br from-emerald-50 via-white to-sky-50 p-4">
            {sleepWeekChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={sleepWeekChartData}
                  layout="vertical"
                  margin={{ left: 8, right: 16, top: 8, bottom: 8 }}
                  barCategoryGap={16}
                >
                  <XAxis
                    type="number"
                    domain={[0, 24]}
                    ticks={[0, 6, 12, 18, 24]}
                    tickFormatter={formatSleepHourTick}
                    tick={{ fill: "#6b6b6b", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    tick={{ fill: "#6b6b6b", fontSize: 12 }}
                    width={56}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Bar dataKey="total" barSize={30} shape={<SleepBarShape />} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                睡眠区間データがまだありません
              </div>
            )}
          </div>
        </section>

        <section className="rounded-3xl border border-black/5 bg-white/80 p-6 shadow-[0_24px_60px_rgba(15,15,15,0.12)] backdrop-blur">
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-2xl text-slate-900">データ管理</h2>
            <p className="text-sm text-slate-500">指定した日数より古いデータを削除します。</p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <label className="text-xs font-mono uppercase tracking-[0.2em] text-slate-400" htmlFor="pruneDays">
              削除対象（日数）
            </label>
            <input
              id="pruneDays"
              className="w-32 rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-mono text-slate-700 shadow-sm"
              type="number"
              min={1}
              max={36500}
              value={pruneDays}
              onChange={(event) => {
                const next = Number(event.target.value);
                setPruneDays(Number.isFinite(next) ? next : 1);
              }}
            />
            <button
              className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-[0_24px_60px_rgba(15,15,15,0.12)] transition hover:bg-slate-800 disabled:opacity-50"
              type="button"
              onClick={handlePrune}
              disabled={pruneBusy}
            >
              {pruneBusy ? "削除中..." : "古いデータを削除"}
            </button>
          </div>
          {pruneStatus ? (
            <p className="mt-3 text-sm text-slate-500">{pruneStatus}</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
