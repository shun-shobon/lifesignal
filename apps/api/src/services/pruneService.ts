import { lt } from "drizzle-orm";

import type { Env } from "../types";
import { heartRateSamples, sleepSamples } from "../db/schema";
import { getDb } from "./db";
import { getChanges } from "../utils/batching";
import { DAY_MS } from "../utils/timeZone";

type PruneResult = {
  cutoff: string;
  deleted: {
    heart_rate: number;
    sleep: number;
  };
};

export const pruneOldData = async (
  env: Env,
  olderThanDays: number,
): Promise<PruneResult> => {
  const cutoff = new Date(Date.now() - olderThanDays * DAY_MS);
  const cutoffIso = cutoff.toISOString();
  const db = getDb(env);

  const heartRateResult = await db
    .delete(heartRateSamples)
    .where(lt(heartRateSamples.endAt, cutoffIso));
  const sleepResult = await db
    .delete(sleepSamples)
    .where(lt(sleepSamples.endAt, cutoffIso));

  return {
    cutoff: cutoffIso,
    deleted: {
      heart_rate: getChanges(heartRateResult),
      sleep: getChanges(sleepResult),
    },
  };
};
