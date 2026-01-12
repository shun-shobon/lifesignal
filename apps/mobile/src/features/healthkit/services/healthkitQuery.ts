import {
  queryCategorySamples,
  queryCategorySamplesWithAnchor,
  queryQuantitySamples,
  queryQuantitySamplesWithAnchor,
  type CategorySampleTyped,
  type CategoryTypeIdentifier,
  type DeletedSample,
  type QueryOptionsWithAnchor,
  type QueryOptionsWithAnchorAndUnit,
  type QueryOptionsWithSortOrder,
  type QueryOptionsWithSortOrderAndUnit,
  type QuantitySample,
  type QuantityTypeIdentifier,
} from "@kingstinct/react-native-healthkit";

import { withTimeout } from "../utils/date";

export type AnchorQueryResult<TSample> = {
  samples: TSample[];
  deletedSamples: DeletedSample[];
  newAnchor: string | null;
  pageCount: number;
  truncated: boolean;
  anchorError: string | null;
};

type QuantityAnchorConfig = {
  identifier: QuantityTypeIdentifier;
  initialAnchor: string | null;
  limit: number;
  maxPages: number;
  timeoutMs: number;
  labelPrefix: string;
  options: Omit<QueryOptionsWithAnchorAndUnit, "anchor" | "limit">;
};

type CategoryAnchorConfig<T extends CategoryTypeIdentifier> = {
  identifier: T;
  initialAnchor: string | null;
  limit: number;
  maxPages: number;
  timeoutMs: number;
  labelPrefix: string;
  options: Omit<QueryOptionsWithAnchor, "anchor" | "limit">;
};

const runQuantityAnchorQuery = async (
  config: QuantityAnchorConfig,
): Promise<AnchorQueryResult<QuantitySample>> => {
  let samples: QuantitySample[] = [];
  let deletedSamples: DeletedSample[] = [];
  let newAnchor: string | null = null;
  let pageCount = 0;
  let truncated = false;
  let anchorError: string | null = null;

  try {
    let pageAnchor = config.initialAnchor ?? undefined;
    while (pageCount < config.maxPages) {
      const result = await withTimeout(
        queryQuantitySamplesWithAnchor(config.identifier, {
          ...config.options,
          anchor: pageAnchor,
          limit: config.limit,
        }),
        config.timeoutMs,
        `${config.labelPrefix}_${pageCount + 1}`,
      );
      samples = samples.concat(Array.from(result.samples ?? []));
      deletedSamples = deletedSamples.concat(
        Array.from(result.deletedSamples ?? []),
      );
      newAnchor = result.newAnchor ?? newAnchor;
      pageCount += 1;
      if ((result.samples?.length ?? 0) < config.limit) {
        break;
      }
      pageAnchor = result.newAnchor ?? pageAnchor;
    }
    if (pageCount >= config.maxPages) {
      truncated = true;
    }
  } catch (error) {
    anchorError = error instanceof Error ? error.message : String(error);
  }

  return {
    samples,
    deletedSamples,
    newAnchor,
    pageCount,
    truncated,
    anchorError,
  };
};

const runCategoryAnchorQuery = async <T extends CategoryTypeIdentifier>(
  config: CategoryAnchorConfig<T>,
): Promise<AnchorQueryResult<CategorySampleTyped<T>>> => {
  let samples: CategorySampleTyped<T>[] = [];
  let deletedSamples: DeletedSample[] = [];
  let newAnchor: string | null = null;
  let pageCount = 0;
  let truncated = false;
  let anchorError: string | null = null;

  try {
    let pageAnchor = config.initialAnchor ?? undefined;
    while (pageCount < config.maxPages) {
      const result = await withTimeout(
        queryCategorySamplesWithAnchor(config.identifier, {
          ...config.options,
          anchor: pageAnchor,
          limit: config.limit,
        }),
        config.timeoutMs,
        `${config.labelPrefix}_${pageCount + 1}`,
      );
      samples = samples.concat(Array.from(result.samples ?? []));
      deletedSamples = deletedSamples.concat(
        Array.from(result.deletedSamples ?? []),
      );
      newAnchor = result.newAnchor ?? newAnchor;
      pageCount += 1;
      if ((result.samples?.length ?? 0) < config.limit) {
        break;
      }
      pageAnchor = result.newAnchor ?? pageAnchor;
    }
    if (pageCount >= config.maxPages) {
      truncated = true;
    }
  } catch (error) {
    anchorError = error instanceof Error ? error.message : String(error);
  }

  return {
    samples,
    deletedSamples,
    newAnchor,
    pageCount,
    truncated,
    anchorError,
  };
};

export const queryQuantitySamplesWithAnchorPaged = async (
  config: QuantityAnchorConfig,
) => runQuantityAnchorQuery(config);

export const queryCategorySamplesWithAnchorPaged = async <
  T extends CategoryTypeIdentifier,
>(
  config: CategoryAnchorConfig<T>,
) => runCategoryAnchorQuery(config);

export const queryQuantityFallback = async (
  identifier: QuantityTypeIdentifier,
  options: {
    startDate: Date;
    endDate: Date;
    unit: string;
    timeoutMs: number;
    label: string;
  },
) => {
  const result = await withTimeout(
    queryQuantitySamples(identifier, {
      limit: 0,
      unit: options.unit,
      filter: {
        date: {
          startDate: options.startDate,
          endDate: options.endDate,
        },
      },
    } satisfies QueryOptionsWithSortOrderAndUnit),
    options.timeoutMs,
    options.label,
  );
  return Array.from(result);
};

export const queryCategoryFallback = async <T extends CategoryTypeIdentifier>(
  identifier: T,
  options: {
    startDate: Date;
    endDate: Date;
    timeoutMs: number;
    label: string;
  },
) => {
  const result = await withTimeout(
    queryCategorySamples(identifier, {
      ascending: false,
      limit: 0,
      filter: {
        date: {
          startDate: options.startDate,
          endDate: options.endDate,
        },
      },
    } satisfies QueryOptionsWithSortOrder),
    options.timeoutMs,
    options.label,
  );
  return Array.from(result);
};
