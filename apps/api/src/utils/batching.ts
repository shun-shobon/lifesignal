export const MAX_SQL_VARIABLES = 999;
export const SAFE_BATCH_SIZE = 100;

export const getChanges = (result: unknown) => {
  if (result && typeof result === "object") {
    const record = result as { rowsAffected?: number; changes?: number };
    if (typeof record.rowsAffected === "number") {
      return record.rowsAffected;
    }
    if (typeof record.changes === "number") {
      return record.changes;
    }
  }
  return 0;
};

const isSqlVariableError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("too many SQL variables");
};

export const runInBatches = async <T>(
  items: readonly T[],
  initialBatchSize: number,
  runner: (batch: T[]) => Promise<void>,
) => {
  if (items.length === 0) {
    return;
  }
  let batchSize = Math.max(1, initialBatchSize);
  let index = 0;
  while (index < items.length) {
    const batch = items.slice(index, index + batchSize);
    try {
      await runner(batch);
      index += batch.length;
    } catch (error) {
      if (isSqlVariableError(error) && batchSize > 1) {
        batchSize = Math.max(1, Math.floor(batchSize / 2));
        continue;
      }
      throw error;
    }
  }
};

export const computeBatchSize = (columnsPerRow: number) => {
  const maxRows = Math.floor(MAX_SQL_VARIABLES / columnsPerRow);
  if (!Number.isFinite(maxRows) || maxRows <= 0) {
    return SAFE_BATCH_SIZE;
  }
  return Math.min(maxRows, SAFE_BATCH_SIZE);
};
