import { and, asc, gt, inArray, lt } from "drizzle-orm";
import type { InferSelectModel } from "drizzle-orm";

import { sleepSamples } from "../db/schema";
import {
  computeBatchSize,
  MAX_SQL_VARIABLES,
  runInBatches,
  SAFE_BATCH_SIZE,
} from "../utils/batching";

const SLEEP_COLUMNS = 7;

export type SleepRow = InferSelectModel<typeof sleepSamples>;

type SleepInsert = {
  sample_id: string;
  start_at: string;
  end_at: string;
  stage: string;
  source_id?: string;
  device?: Record<string, unknown> | null;
};

export const insertSleepSamples = async (
  db: ReturnType<typeof import("drizzle-orm/d1").drizzle>,
  samples: readonly SleepInsert[],
) => {
  const now = new Date().toISOString();
  const rows = samples.map((sample) => ({
    sampleId: sample.sample_id,
    startAt: sample.start_at,
    endAt: sample.end_at,
    stage: sample.stage,
    sourceId: sample.source_id ?? null,
    device: sample.device ? JSON.stringify(sample.device) : null,
    createdAt: now,
  }));

  if (rows.length > 0) {
    const batchSize = computeBatchSize(SLEEP_COLUMNS);
    await runInBatches(rows, batchSize, async (batch) => {
      await db
        .insert(sleepSamples)
        .values([...batch])
        .onConflictDoNothing({ target: sleepSamples.sampleId });
    });
  }

  return rows.length;
};

export const deleteSleepSamples = async (
  db: ReturnType<typeof import("drizzle-orm/d1").drizzle>,
  deletedIds: readonly string[],
) => {
  if (deletedIds.length === 0) {
    return 0;
  }
  const batchSize = Math.min(MAX_SQL_VARIABLES, SAFE_BATCH_SIZE);
  await runInBatches(deletedIds, batchSize, async (batch) => {
    await db
      .delete(sleepSamples)
      .where(inArray(sleepSamples.sampleId, [...batch]));
  });
  return deletedIds.length;
};

export const fetchSleepSamplesBetween = async (
  db: ReturnType<typeof import("drizzle-orm/d1").drizzle>,
  rangeStart: Date,
  rangeEnd: Date,
) =>
  db
    .select()
    .from(sleepSamples)
    .where(
      and(
        lt(sleepSamples.startAt, rangeEnd.toISOString()),
        gt(sleepSamples.endAt, rangeStart.toISOString()),
      ),
    )
    .orderBy(asc(sleepSamples.startAt));
