// SPDX-License-Identifier: MPL-2.0

/**
 * The job view's jobs (jobs.tsx): the newest, every page of GET /jobs, read again as the server's
 * state changes, and the cancel of one (POST /jobs/{id}/cancel), after which they are read again.
 */

import type { components } from "@orpheum/sdk/gen/api";
import type { Api } from "@orpheum/sdk/client";
import { allPages } from "@orpheum/sdk/pages";

import { idempotent } from "./idempotent.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

/** One job, as the job view shows it (cut-a §5.3). */
export type Job = components["schemas"]["JobBody"];

/** The newest jobs, newest first: every page the job view has. */
export async function listJobs(api: Api): Promise<Job[]> {
  return await allPages(async (query) => {
    const page = dataOrThrow(await api.GET("/jobs", { params: { query } }));
    return { entries: page.jobs ?? [], nextCursor: page.nextCursor };
  });
}

/** Cancels a queued or running job; a node's work is stopped. */
async function cancelJob(api: Api, jobId: number, idempotencyKey: string): Promise<void> {
  throwIfRefused(
    await api.POST("/jobs/{id}/cancel", {
      params: { path: { id: jobId } },
      ...idempotent(idempotencyKey),
    }),
  );
}

/** The jobs, the cancel of one, and how the last cancel went. */
export interface JobsRead {
  readonly jobs: Resource<Job[]>;
  /** Cancels the job jobId, then reads the jobs again. */
  readonly cancel: (jobId: number) => void;
  readonly isBusy: boolean;
  /** Why the last cancel failed, in the words describe gave; undefined while none has. */
  readonly problem: string | undefined;
}

/** The job view's jobs and their cancel; describe says why a cancel failed. */
export function useJobs(describe: (cause: unknown) => string): JobsRead {
  const { api } = useServices();
  const [jobs, reloadJobs] = useResource("jobs", () => listJobs(api), {
    poller: useBackgroundChangesPoller(),
  });
  const { isBusy, problem, runRequest } = useRequest(describe);
  const cancel = (jobId: number): void => {
    runRequest(async (idempotencyKey) => {
      await cancelJob(api, jobId, idempotencyKey);
      reloadJobs();
    });
  };
  return { jobs, cancel, isBusy, problem };
}
