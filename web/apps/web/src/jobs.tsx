// SPDX-License-Identifier: MPL-2.0

import "./jobs.css";
import "./system-words.ts";

import { useRef, useState, type JSX } from "react";
import { Page } from "./page.tsx";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { AttentionList } from "./attention-list.tsx";
import { usePageAttention } from "./attention-list-hooks.ts";
import { Section } from "./section.tsx";
import { BusyGroup } from "./busy-group.tsx";
import { Card } from "./card.tsx";
import { camelKey } from "./catalogue-key.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { dateText, dateTimeText } from "./date-time-text.ts";
import { useFocusesTheFailuresOnArrival } from "./jobs-arrival.ts";
import { useJobs } from "./jobs-read.ts";
import { NodesWork, QueueHealth } from "./system-work.tsx";
import { problemText } from "./problem.ts";
import { Loaded } from "./loaded.tsx";
import { StatusNote } from "./status-note.tsx";
import { ValueChooser } from "./route-chooser.tsx";
import { diagnosticsCrumb } from "./upward.ts";
import type { Job } from "./jobs-read.ts";

/**
 * A job as the list names it: its kind and what it works on, "Making a film's chunks #12", or its kind
 * alone for a backup, which works on the whole server (D243 §11).
 */
function jobName(t: TFunction, job: Job): string {
  const kindText = t(`jobs.kind.${camelKey(job.kind)}`);
  if (job.groupId !== undefined) {
    return t("jobs.seasonTarget", { kind: kindText, season: job.groupId });
  }
  const target = targetId(job);
  return target === undefined ? kindText : t("jobs.target", { kind: kindText, target });
}

/** The id of what a job works on: the one field its kind sets (D227). */
export function targetId(job: Job): number | undefined {
  return (
    job.itemId ??
    job.streamId ??
    job.fetchedSubtitleId ??
    job.fileId ??
    job.scanId ??
    job.scanBatchId ??
    job.chunkStoreId ??
    job.groupId
  );
}

/** A destination that is down, which a job waits for (D231 §12). */
export type WaitingFor = NonNullable<Job["waitingFor"]>;

/**
 * What a job waits for, as the job view says it: "Waiting for TMDB: unreachable since 14:02, next
 * check 14:10", without a next check for one that only a signal brings back, such as a node's hello.
 */
export function waitingText(t: TFunction, waiting: WaitingFor, language: string): string {
  const words = {
    name: waiting.name,
    reason: waiting.reason,
    since: dateTimeText(waiting.downAtMs, language),
  };
  return waiting.nextCheckAtMs === undefined
    ? t("jobs.waitingForSignal", words)
    : t("jobs.waitingFor", { ...words, next: dateTimeText(waiting.nextCheckAtMs, language) });
}

/**
 * What work needs that is down now, each with why, since when and when it is looked at next
 * (D231 §12): an outside host, a machine, a folder, the server's own storage. Nothing while all is up.
 * Each outside provider's own state is on Settings' Services (D836).
 */
function DownDestinations(props: {
  readonly destinations: readonly WaitingFor[];
}): JSX.Element | null {
  const { t, i18n } = useTranslation();
  if (props.destinations.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="activity-down">
      <h2 id="activity-down">{t("system.down")}</h2>
      <ul>
        {props.destinations.map((destination) => (
          <li key={destination.destination}>{waitingText(t, destination, i18n.language)}</li>
        ))}
      </ul>
    </section>
  );
}

/** Whether a job can still be cancelled: it has not ended. */
export function isCancellable(job: Job): boolean {
  return job.state === "queued" || job.state === "running";
}

/**
 * Activity, the job view, for the admin, beneath Diagnostics (D837 §4): every recent job, what it works on, how far it is and why, with
 * a way to cancel one that has not ended. It asks again every few seconds, keeping what it shows
 * meanwhile. While jobs have failed in System's job health window, its Needs you says how many,
 * leading to the ended jobs with State set to Failed (pages-spec-3), where `isFailedOnly` opens it.
 */
export function Jobs(props: { readonly isFailedOnly?: boolean }): JSX.Element {
  const { t } = useTranslation();
  const failing = usePageAttention("diagnostics").filter((item) => item.kind === "workFailing");
  const isFailedOnly = props.isFailedOnly === true;
  const jobsRead = useJobs((cause) => problemText(t, cause, { conflict: t("jobs.alreadyEnded") }));
  const { jobs, isBusy, problem } = jobsRead;
  const cancel = (job: Job): void => {
    jobsRead.cancel(job.id);
  };
  return (
    <Page
      heading={t("jobs.heading")}
      upward={{ crumbs: [diagnosticsCrumb(t)], here: t("jobs.heading") }}
    >
      {failing.length === 0 ? null : (
        <Section heading={t("page.needsYou")}>
          <AttentionList items={failing} />
        </Section>
      )}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
      <BusyGroup isBusy={isBusy}>
        <Loaded
          resource={jobs}
          render={(value) => (
            <>
              <QueueHealth queue={value.activity?.queue ?? []} />
              <DownDestinations destinations={value.activity?.destinations ?? []} />
              <NodesWork nodes={value.activity?.nodes ?? []} />
              <JobsView
                key={isFailedOnly ? "failed" : "every"}
                jobs={value.jobs}
                onCancel={cancel}
                isFailedOnly={isFailedOnly}
              />
            </>
          )}
        />
      </BusyGroup>
    </Page>
  );
}

/** Which jobs to show: every one, or those of one state or one kind; "" is every one. */
export interface JobFilter {
  readonly state: Job["state"] | "";
  readonly kind: Job["kind"] | "";
}

/** The jobs a filter keeps, in the order the server sent them. */
export function filteredJobs(jobs: readonly Job[], filter: JobFilter): readonly Job[] {
  return jobs.filter(
    (job) =>
      (filter.state === "" || job.state === filter.state) &&
      (filter.kind === "" || job.kind === filter.kind),
  );
}

/** The jobs not yet ended, running before waiting, each in the order the server sent them. */
export function activeJobs(jobs: readonly Job[]): readonly Job[] {
  return [
    ...jobs.filter((job) => job.state === "running"),
    ...jobs.filter((job) => job.state === "queued"),
  ];
}

/** The ended jobs of one day, the day as the start of it, local time. */
export interface JobDay {
  readonly day: number;
  readonly jobs: readonly Job[];
}

/**
 * The ended jobs by the local day they ended (or, without an end, were queued), the newest day
 * first, each day's in the order the server sent them.
 */
export function finishedByDay(jobs: readonly Job[]): readonly JobDay[] {
  const days = new Map<number, Job[]>();
  for (const job of jobs.filter((each) => !isCancellable(each))) {
    const at = new Date(job.finishedAtMs ?? job.createdAtMs);
    const day = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
    days.set(day, [...(days.get(day) ?? []), job]);
  }
  return [...days.entries()]
    .sort(([one], [other]) => other - one)
    .map(([day, dayJobs]) => ({ day, jobs: dayJobs }));
}

/** Every state a job can be in, in the order a job passes through them. */
const jobStates = [
  "queued",
  "running",
  "done",
  "failed",
  "cancelled",
] as const satisfies readonly Job["state"][];

/**
 * The job view's list (ui-audit-2026-11-04.md §3, Jobs): a filter by state and by kind, run here on
 * the newest jobs the server sends (the owner, 2026-11-04, Option A); then the jobs running and
 * waiting; then the failed ones, open, since a failure is never behind a closed day (D837 §4); then
 * the rest of the ended ones, folded by the day they ended. Arrived at the failed jobs, it shows
 * those alone, with the focus on their heading, a place on the page (focusAPlace).
 */
export function JobsView(props: {
  readonly jobs: readonly Job[];
  readonly onCancel: (job: Job) => void;
  readonly isFailedOnly?: boolean;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const isFailedOnly = props.isFailedOnly === true;
  const [filter, setFilter] = useState<JobFilter>({
    state: isFailedOnly ? "failed" : "",
    kind: "",
  });
  const failedRef = useRef<HTMLHeadingElement>(null);
  useFocusesTheFailuresOnArrival(isFailedOnly, failedRef);
  if (props.jobs.length === 0) {
    return <p>{t("jobs.none")}</p>;
  }
  const shown = filteredJobs(props.jobs, filter);
  const active = activeJobs(shown);
  const failed = shown.filter((job) => job.state === "failed");
  const days = finishedByDay(shown.filter((job) => job.state !== "failed"));
  return (
    <>
      <JobFilters jobs={props.jobs} filter={filter} onChange={setFilter} />
      {shown.length === 0 ? <p>{t("jobs.noneShown")}</p> : null}
      {active.length === 0 ? null : (
        <>
          <h2>{t("jobs.active")}</h2>
          <JobList jobs={active} onCancel={props.onCancel} />
        </>
      )}
      {failed.length === 0 ? null : (
        <>
          <h2 id="jobs-failed" ref={failedRef} tabIndex={-1}>
            {t("jobs.failures")}
          </h2>
          <JobList jobs={failed} onCancel={props.onCancel} />
        </>
      )}
      {days.length === 0 ? null : <h2 id="jobs-ended">{t("jobs.finished")}</h2>}
      {days.map(({ day, jobs }) => (
        <details key={day} className="jobs__day">
          <summary>
            {t("jobs.day", { day: dateText(day, i18n.language), count: jobs.length })}
          </summary>
          <JobList jobs={jobs} onCancel={props.onCancel} />
        </details>
      ))}
    </>
  );
}

/** The filters: one state, or every one; one kind of those listed, or every one. */
function JobFilters(props: {
  readonly jobs: readonly Job[];
  readonly filter: JobFilter;
  readonly onChange: (filter: JobFilter) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { filter } = props;
  // The kinds listed, and one chosen that the newest jobs no longer hold, so it can be undone.
  const kinds = [
    ...new Set([
      ...props.jobs.map((job) => job.kind),
      ...(filter.kind === "" ? [] : [filter.kind]),
    ]),
  ];
  return (
    <div className="page-actions jobs__filters">
      <ValueChooser
        fieldLabel={t("jobs.filterState")}
        choices={[
          { value: "", label: t("jobs.every") },
          ...jobStates.map((state) => ({ value: state, label: t(`jobs.state.${state}`) })),
        ]}
        current={filter.state}
        onChoose={(state) => {
          props.onChange({ ...filter, state });
        }}
      />
      <ValueChooser
        fieldLabel={t("jobs.filterKind")}
        choices={[
          { value: "", label: t("jobs.every") },
          ...kinds.map((kind) => ({ value: kind, label: t(`jobs.kind.${camelKey(kind)}`) })),
        ]}
        current={filter.kind}
        onChoose={(kind) => {
          props.onChange({ ...filter, kind });
        }}
      />
    </div>
  );
}

/**
 * The jobs, each with its kind, target, state, progress, reason and last failure, and for one not yet
 * ended a Stop, which asks first in the confirm (ui.md rule 8): a running job's work is lost.
 */
export function JobList(props: {
  readonly jobs: readonly Job[];
  readonly onCancel: (job: Job) => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  if (props.jobs.length === 0) {
    return <p>{t("jobs.none")}</p>;
  }
  return (
    <ul className="jobs">
      {props.jobs.map((job) => {
        const jobText = jobName(t, job);
        return (
          <Card key={job.id} element="li" padding="normal" space="1">
            <strong>{jobText}</strong> <span>{t(`jobs.state.${job.state}`)}</span>{" "}
            {job.progressFraction === undefined ? null : (
              <progress
                value={job.progressFraction}
                max={1}
                aria-label={t("jobs.progress", { job: jobText })}
              />
            )}
            <span>{t("jobs.reason", { reason: job.reason })}</span>
            <span>{t("jobs.queuedAt", { at: dateTimeText(job.createdAtMs, i18n.language) })}</span>
            {job.waitingFor === undefined ? null : (
              <span className="jobs__waiting">{waitingText(t, job.waitingFor, i18n.language)}</span>
            )}
            {job.waitingOn === undefined || job.waitingFor !== undefined ? null : (
              <span className="jobs__waiting">{t("jobs.waitingOn", { what: job.waitingOn })}</span>
            )}
            {job.onNode === "waiting" || job.onNode === "paused" ? (
              <span className="jobs__waiting">{t(`jobs.onNode.${job.onNode}`)}</span>
            ) : null}
            {job.lastFailure === undefined ? null : (
              <span className="jobs__failure">
                {t("jobs.lastFailure", { failure: job.lastFailure })}
              </span>
            )}
            {isCancellable(job) ? (
              <ConfirmButton
                label={t("jobs.cancel")}
                labelForReader={t("jobs.cancelLabel", { job: jobText })}
                question={t("jobs.cancelQuestion", { job: jobText })}
                consequence={t("jobs.cancelConsequence")}
                confirmLabel={t("jobs.cancelConfirm")}
                onConfirm={() => {
                  props.onCancel(job);
                }}
              />
            ) : null}
          </Card>
        );
      })}
    </ul>
  );
}
