import {
  HeartRateUploadSchema,
  SleepUploadSchema,
  type DeviceInfo,
  type HeartRateSample,
  type HeartRateUpload,
  type SleepSample,
  type SleepUpload,
} from "@health/schema";

import {
  API_BASE_URL,
  API_TOKEN,
  LOG_MAX_RESPONSE_BODY_CHARS,
  UPLOAD_BATCH_SIZE,
} from "../../../lib/constants";
import type {
  HeartRateSampleLike,
  LogEvent,
  SampleLike,
  SampleType,
  SleepSampleLike,
} from "../types";
import { chunkArray, createRequestId, hashString, safeTruncate } from "../utils/hash";
import { toHeartRateSample, toSleepSample } from "../utils/mapping";

export type UploadClient = {
  uploadInChunks: (
    sampleType: SampleType,
    batchId: string,
    samples: readonly SampleLike[],
    deletedSamples: readonly { uuid: string }[],
    trigger: "observer" | "manual"
  ) => Promise<void>;
};

type UploadClientConfig = {
  deviceInfo: DeviceInfo;
  appendLog: (event: LogEvent) => Promise<void>;
};

export const createUploadClient = ({
  deviceInfo,
  appendLog,
}: UploadClientConfig): UploadClient => {
  const uploadBatch = async (
    sampleType: SampleType,
    batchId: string,
    payload: HeartRateUpload | SleepUpload,
    count: number
  ) => {
    const requestId = createRequestId();
    const endpoint =
      sampleType === "heartRate"
        ? "/api/health/heart-rate"
        : "/api/health/sleep";
    const body = JSON.stringify(payload);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (API_TOKEN) {
      headers.Authorization = `Bearer ${API_TOKEN}`;
    }

    if (!API_BASE_URL) {
      await appendLog({
        event: "upload_attempt",
        batch_id: batchId,
        sample_type: sampleType,
        count,
        payload_bytes: body.length,
        endpoint,
        method: "POST",
        request_id: requestId,
        request_headers_redacted: {
          "Content-Type": "application/json",
        },
        request_body_hash: hashString(body),
        duration_ms: 0,
        http_status: null,
        response_headers: {},
        response_body_trunc: null,
        retry_count: 0,
        error: "upload_disabled",
      });
      return;
    }

    const url = `${API_BASE_URL}${endpoint}`;
    const started = Date.now();
    let status: number | null = null;
    let responseBody: string | null = null;
    let responseHeaders: Record<string, string> = {};
    let errorMessage: string | null = null;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body,
      });
      status = response.status;
      responseBody = safeTruncate(
        await response.text(),
        LOG_MAX_RESPONSE_BODY_CHARS
      );
      response.headers.forEach((value, key) => {
        if (key === "content-type" || key === "x-request-id") {
          responseHeaders[key] = value;
        }
      });
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
    }

    await appendLog({
      event: "upload_attempt",
      batch_id: batchId,
      sample_type: sampleType,
      count,
      payload_bytes: body.length,
      endpoint,
      method: "POST",
      request_id: requestId,
      request_headers_redacted: {
        "Content-Type": "application/json",
      },
      request_body_hash: hashString(body),
      duration_ms: Date.now() - started,
      http_status: status,
      response_headers: responseHeaders,
      response_body_trunc: responseBody,
      retry_count: 0,
      error: errorMessage,
    });
  };

  const uploadInChunks = async (
    sampleType: SampleType,
    batchId: string,
    samples: readonly SampleLike[],
    deletedSamples: readonly { uuid: string }[],
    trigger: "observer" | "manual"
  ) => {
    const mappedDeleted = deletedSamples
      .map((sample) => (sample.uuid ? { sample_id: sample.uuid } : null))
      .filter((sample): sample is { sample_id: string } => sample !== null);

    if (sampleType === "heartRate") {
      const mappedSamples = (samples as readonly HeartRateSampleLike[])
        .map((sample) => toHeartRateSample(sample, deviceInfo))
        .filter((sample): sample is HeartRateSample => sample !== null);

      if (mappedSamples.length === 0 && mappedDeleted.length === 0) {
        const emptyPayload = HeartRateUploadSchema.parse({
          samples: [],
          deleted_samples: [],
          trigger,
        });
        await uploadBatch(sampleType, batchId, emptyPayload, 0);
        return;
      }

      const chunks = chunkArray(mappedSamples, UPLOAD_BATCH_SIZE);
      for (let i = 0; i < chunks.length; i += 1) {
        const chunkBatchId = `${batchId}_chunk_${i + 1}`;
        const payload = HeartRateUploadSchema.parse({
          samples: chunks[i],
          deleted_samples: i === 0 ? mappedDeleted : [],
          trigger,
          chunk_index: i + 1,
          chunk_total: chunks.length,
        });
        await uploadBatch(sampleType, chunkBatchId, payload, chunks[i].length);
      }
      return;
    }

    const mappedSamples = (samples as readonly SleepSampleLike[])
      .map((sample) => toSleepSample(sample, deviceInfo))
      .filter((sample): sample is SleepSample => sample !== null);

    if (mappedSamples.length === 0 && mappedDeleted.length === 0) {
      const emptyPayload = SleepUploadSchema.parse({
        samples: [],
        deleted_samples: [],
        trigger,
      });
      await uploadBatch(sampleType, batchId, emptyPayload, 0);
      return;
    }

    const chunks = chunkArray(mappedSamples, UPLOAD_BATCH_SIZE);
    for (let i = 0; i < chunks.length; i += 1) {
      const chunkBatchId = `${batchId}_chunk_${i + 1}`;
      const payload = SleepUploadSchema.parse({
        samples: chunks[i],
        deleted_samples: i === 0 ? mappedDeleted : [],
        trigger,
        chunk_index: i + 1,
        chunk_total: chunks.length,
      });
      await uploadBatch(sampleType, chunkBatchId, payload, chunks[i].length);
    }
  };

  return { uploadInChunks };
};
