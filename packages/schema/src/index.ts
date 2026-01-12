import { z } from "zod";

export const UploadTriggerSchema = z.enum(["manual", "observer"]);

export const DeviceInfoSchema = z.object({
  model: z.string().optional(),
  os_version: z.string().optional(),
  app_version: z.string().optional(),
  tz: z.string().optional(),
});

export const HeartRateSampleSchema = z.object({
  sample_id: z.string(),
  start_at: z.string().datetime(),
  end_at: z.string().datetime(),
  bpm: z.number(),
  source_id: z.string().optional(),
  device: DeviceInfoSchema.optional(),
});

export const SleepStageSchema = z.enum([
  "inBed",
  "asleepUnspecified",
  "awake",
  "asleepCore",
  "asleepDeep",
  "asleepREM",
  "unknown",
]);

export const SleepSampleSchema = z.object({
  sample_id: z.string(),
  start_at: z.string().datetime(),
  end_at: z.string().datetime(),
  stage: SleepStageSchema,
  source_id: z.string().optional(),
  device: DeviceInfoSchema.optional(),
});

export const DeletedSampleSchema = z.object({
  sample_id: z.string(),
});

export const HeartRateUploadSchema = z.object({
  trigger: UploadTriggerSchema,
  samples: z.array(HeartRateSampleSchema),
  deleted_samples: z.array(DeletedSampleSchema),
  chunk_index: z.number().int().positive().optional(),
  chunk_total: z.number().int().positive().optional(),
});

export const SleepUploadSchema = z.object({
  trigger: UploadTriggerSchema,
  samples: z.array(SleepSampleSchema),
  deleted_samples: z.array(DeletedSampleSchema),
  chunk_index: z.number().int().positive().optional(),
  chunk_total: z.number().int().positive().optional(),
});

export const HeartRatePointSchema = z.object({
  start_at: z.string().datetime(),
  end_at: z.string().datetime(),
  bpm: z.number(),
});

export const HeartRateSeriesResponseSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  points: z.array(HeartRatePointSchema),
});

export const SleepIntervalSchema = z.object({
  start_at: z.string().datetime(),
  end_at: z.string().datetime(),
  stage: SleepStageSchema,
});

export const SleepDaySchema = z.object({
  date_key: z.string(),
  range_start: z.string().datetime(),
  range_end: z.string().datetime(),
  intervals: z.array(SleepIntervalSchema),
});

export const SleepWeekResponseSchema = z.object({
  days: z.array(SleepDaySchema),
});

export const SleepTodayResponseSchema = z.object({
  date_key: z.string(),
  range_start: z.string().datetime(),
  range_end: z.string().datetime(),
  total_minutes: z.number().int().nonnegative(),
  sleep_start: z.string().datetime().nullable(),
  sleep_end: z.string().datetime().nullable(),
  stage_minutes: z.object({
    inBed: z.number().int().nonnegative(),
    awake: z.number().int().nonnegative(),
    asleepCore: z.number().int().nonnegative(),
    asleepDeep: z.number().int().nonnegative(),
    asleepREM: z.number().int().nonnegative(),
    asleepUnspecified: z.number().int().nonnegative(),
    unknown: z.number().int().nonnegative(),
  }),
});

export const PruneRequestSchema = z.object({
  older_than_days: z.number().int().positive().max(36500),
});

export const PruneResponseSchema = z.object({
  cutoff: z.string().datetime(),
  deleted: z.object({
    heart_rate: z.number().int().nonnegative(),
    sleep: z.number().int().nonnegative(),
  }),
});

export type UploadTrigger = z.infer<typeof UploadTriggerSchema>;
export type DeviceInfo = z.infer<typeof DeviceInfoSchema>;
export type HeartRateSample = z.infer<typeof HeartRateSampleSchema>;
export type SleepStage = z.infer<typeof SleepStageSchema>;
export type SleepSample = z.infer<typeof SleepSampleSchema>;
export type DeletedSample = z.infer<typeof DeletedSampleSchema>;
export type HeartRateUpload = z.infer<typeof HeartRateUploadSchema>;
export type SleepUpload = z.infer<typeof SleepUploadSchema>;
export type HeartRatePoint = z.infer<typeof HeartRatePointSchema>;
export type HeartRateSeriesResponse = z.infer<
  typeof HeartRateSeriesResponseSchema
>;
export type SleepInterval = z.infer<typeof SleepIntervalSchema>;
export type SleepDay = z.infer<typeof SleepDaySchema>;
export type SleepWeekResponse = z.infer<typeof SleepWeekResponseSchema>;
export type SleepTodayResponse = z.infer<typeof SleepTodayResponseSchema>;
export type PruneRequest = z.infer<typeof PruneRequestSchema>;
export type PruneResponse = z.infer<typeof PruneResponseSchema>;
