// SPDX-License-Identifier: MPL-2.0

/**
 * The job view's jobs (jobs.tsx): the newest, every page of GET /jobs, with how the work goes as a
 * whole as its first page carries it, read again as the server's state changes, and the cancel of one (POST /jobs/{id}/cancel), after which they are read again.
 */

import type { components } from "@orpheum/sdk/gen/api";
import type { Api } from "@orpheum/sdk/client";
import { allPages } from "@orpheum/sdk/pages";

import { idempotent } from "@orpheum/sdk/idempotent";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

/** One job, as the job view shows it (cut-a §5.3). */
export type Job = components["schemas"]["JobBody"];

/** How the work goes as a whole: the queue's health, what is down, and what each machine runs. */
type JobsActivity = components["schemas"]["JobsActivityBody"];

/** The job view's jobs, and the activity their first page carried. */
export interface JobsList {
  readonly jobs: Job[];
  readonly activity: JobsActivity | undefined;
}

/** The newest jobs, newest first: every page the job view has, and the first page's activity. */
export async function listJobs(api: Api): Promise<JobsList> {
  let activity: JobsActivity | undefined;
  const jobs = await allPages(async (query) => {
    const page = dataOrThrow(await api.GET("/jobs", { params: { query } }));
    activity ??= page.activity;
    return { entries: page.jobs ?? [], nextCursor: page.nextCursor };
  });
  return { jobs, activity };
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
  readonly jobs: Resource<JobsList>;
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

/**
 * How many jobs run now on every machine, from the activity GET /jobs's first page carries: the
 * work running, not the plays (D643 §2). Overview's Running now line (K13).
 */
export function useRunningJobCount(): Resource<number> {
  const { api } = useServices();
  const [running] = useResource(
    "overview-running",
    async () => {
      const page = dataOrThrow(await api.GET("/jobs", { params: { query: { limit: 1 } } }));
      return (page.activity?.nodes ?? []).reduce((sum, node) => sum + node.runningCount, 0);
    },
    { poller: useBackgroundChangesPoller() },
  );
  return running;
}
