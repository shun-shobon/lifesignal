export const createBatchId = () =>
  `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export const createRequestId = () =>
  `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export const chunkArray = <T,>(items: readonly T[], size: number) => {
  if (size <= 0) {
    return [Array.from(items)];
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

export const safeTruncate = (value: string, maxLength: number) =>
  value.length > maxLength ? value.slice(0, maxLength) : value;

export const hashString = (value: string) => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash +=
      (hash << 1) +
      (hash << 4) +
      (hash << 7) +
      (hash << 8) +
      (hash << 24);
  }
  return `h${(hash >>> 0).toString(16)}`;
};
