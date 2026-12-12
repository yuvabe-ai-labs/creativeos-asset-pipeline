import "server-only";
import { logger } from "@trigger.dev/sdk/v3";
import type { z } from "zod";
import { submitFalJob, getFalStatus, getFalResult, FalHttpError, type FalJob } from "@/lib/fal/client";

/**
 * D484, D635 — one video job on fal's queue: submit once, poll, read the result.
 *
 * The polling contract is Kling's native one (kling.ts): 5 s interval, a run of 10 failed checks
 * tolerated, a 30-minute deadline. fal bills the job once it is submitted, so nothing here ever
 * resubmits; a lost poll only ever ends in "it may still be running at the vendor".
 * `what` names the model in logs and errors ("Kling", "HappyWan", …).
 */
const POLL_INTERVAL_MS = 5_000;
const MAX_CONSECUTIVE_POLL_FAILURES = 10;
const POLL_DEADLINE_MS = 30 * 60_000;

function isRetryable(e: unknown): boolean {
  if (e instanceof FalHttpError) return e.status === 429 || e.status >= 500;
  // `fetch` throws a bare TypeError on a network-level failure.
  return e instanceof TypeError;
}

async function waitForFalResult<T>(job: FalJob, schema: z.ZodType<T>, what: string): Promise<T> {
  const deadline = Date.now() + POLL_DEADLINE_MS;
  let consecutiveFailures = 0;

  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    if (Date.now() > deadline) {
      throw new Error(
        `${what} job ${job.requestId} on fal did not finish within ${POLL_DEADLINE_MS / 60_000} minutes. ` +
          `It may still be running at the vendor.`,
      );
    }
    try {
      const status = await getFalStatus(job.statusUrl);
      consecutiveFailures = 0;
      logger.info(`${what} (fal) job status`, { requestId: job.requestId, status });
      if (status !== "COMPLETED") continue;
      return await getFalResult(job.responseUrl, schema, what);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (!isRetryable(e)) throw new Error(`${what} generation failed: ${message}`);
      consecutiveFailures += 1;
      logger.warn(`${what} (fal) poll failed, retrying`, { requestId: job.requestId, consecutiveFailures, error: message });
      if (consecutiveFailures >= MAX_CONSECUTIVE_POLL_FAILURES) {
        throw new Error(
          `${what} polling on fal failed ${consecutiveFailures} times in a row for job ${job.requestId} ` +
            `(last: ${message}). It may still be running at the vendor.`,
        );
      }
    }
  }
}

/** Submit `body` to `endpoint` and wait for its result, read with `schema`. */
export async function runFalJob<T>(
  endpoint: string,
  body: Record<string, unknown>,
  schema: z.ZodType<T>,
  what: string,
): Promise<T> {
  const job = await submitFalJob(endpoint, body, what);
  logger.info(`${what} job queued on fal`, { requestId: job.requestId, endpoint });
  return waitForFalResult(job, schema, what);
}
