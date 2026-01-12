import {
  index,
  integer,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const heartRateSamples = sqliteTable(
  "heart_rate_samples",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sampleId: text("sample_id").notNull().unique(),
    startAt: text("start_at").notNull(),
    endAt: text("end_at").notNull(),
    bpm: real("bpm").notNull(),
    sourceId: text("source_id"),
    device: text("device"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    startAtIdx: index("heart_rate_start_at_idx").on(table.startAt),
    sourceIdx: index("heart_rate_source_idx").on(table.sourceId),
  }),
);

export const sleepSamples = sqliteTable(
  "sleep_samples",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sampleId: text("sample_id").notNull().unique(),
    startAt: text("start_at").notNull(),
    endAt: text("end_at").notNull(),
    stage: text("stage").notNull(),
    sourceId: text("source_id"),
    device: text("device"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    startAtIdx: index("sleep_start_at_idx").on(table.startAt),
    sourceIdx: index("sleep_source_idx").on(table.sourceId),
  }),
);
