export const DAY_MS = 24 * 60 * 60 * 1000;
const SLEEP_DAY_START_HOUR = 18;
const SLEEP_TODAY_CUTOFF_HOUR = 6;
const DEFAULT_TIME_ZONE = "Asia/Tokyo";

export const resolveTimeZone = (value: string | undefined) => {
  if (!value) {
    return DEFAULT_TIME_ZONE;
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
};

export const getLocalParts = (date: Date, timeZone: string) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
};

export const getTimeZoneOffset = (date: Date, timeZone: string) => {
  const local = getLocalParts(date, timeZone);
  const asUTC = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  return asUTC - date.getTime();
};

export const makeDateInTimeZone = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
) => {
  const utcDate = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second),
  );
  const offset = getTimeZoneOffset(utcDate, timeZone);
  return new Date(utcDate.getTime() - offset);
};

export const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * DAY_MS);

export const formatDateKey = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

export const getSleepDayStart = (date: Date, timeZone: string) => {
  const local = getLocalParts(date, timeZone);
  const base = makeDateInTimeZone(
    local.year,
    local.month,
    local.day,
    SLEEP_DAY_START_HOUR,
    0,
    0,
    timeZone,
  );
  if (local.hour < SLEEP_DAY_START_HOUR) {
    return addDays(base, -1);
  }
  return base;
};

export const getSleepTodayStart = (date: Date, timeZone: string) => {
  const local = getLocalParts(date, timeZone);
  const dayStart = getSleepDayStart(date, timeZone);
  const shouldShiftBack =
    local.hour >= SLEEP_DAY_START_HOUR || local.hour < SLEEP_TODAY_CUTOFF_HOUR;
  return shouldShiftBack ? addDays(dayStart, -1) : dayStart;
};

export const parseIsoDate = (value: string | undefined) => {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
};
