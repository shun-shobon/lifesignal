import { and, asc, gte, inArray, lte } from "drizzle-orm";
import type { InferSelectModel } from "drizzle-orm";

import { heartRateSamples } from "../db/schema";
import {
  computeBatchSize,
  MAX_SQL_VARIABLES,
  runInBatches,
  SAFE_BATCH_SIZE,
} from "../utils/batching";

const HEART_RATE_COLUMNS = 7;

export type HeartRateRow = InferSelectModel<typeof heartRateSamples>;

type HeartRateInsert = {
  sample_id: string;
  start_at: string;
  end_at: string;
  bpm: number;
  source_id?: string;
  device?: Record<string, unknown> | null;
};

export const insertHeartRateSamples = async (
  db: ReturnType<typeof import("drizzle-orm/d1").drizzle>,
  samples: readonly HeartRateInsert[],
) => {
  const now = new Date().toISOString();
  const rows = samples.map((sample) => ({
    sampleId: sample.sample_id,
    startAt: sample.start_at,
    endAt: sample.end_at,
    bpm: sample.bpm,
    sourceId: sample.source_id ?? null,
    device: sample.device ? JSON.stringify(sample.device) : null,
    createdAt: now,
  }));

  if (rows.length > 0) {
    const batchSize = computeBatchSize(HEART_RATE_COLUMNS);
    await runInBatches(rows, batchSize, async (batch) => {
      await db
        .insert(heartRateSamples)
        .values([...batch])
        .onConflictDoNothing({ target: heartRateSamples.sampleId });
    });
  }

  return rows.length;
};

export const deleteHeartRateSamples = async (
  db: ReturnType<typeof import("drizzle-orm/d1").drizzle>,
  deletedIds: readonly string[],
) => {
  if (deletedIds.length === 0) {
    return 0;
  }
  const batchSize = Math.min(MAX_SQL_VARIABLES, SAFE_BATCH_SIZE);
  await runInBatches(deletedIds, batchSize, async (batch) => {
    await db
      .delete(heartRateSamples)
      .where(inArray(heartRateSamples.sampleId, [...batch]));
  });
  return deletedIds.length;
};

export const fetchHeartRateSeries = async (
  db: ReturnType<typeof import("drizzle-orm/d1").drizzle>,
  from: Date,
  to: Date,
) =>
  db
    .select()
    .from(heartRateSamples)
    .where(
      and(
        gte(heartRateSamples.startAt, from.toISOString()),
        lte(heartRateSamples.startAt, to.toISOString()),
      ),
    )
    .orderBy(asc(heartRateSamples.startAt));
