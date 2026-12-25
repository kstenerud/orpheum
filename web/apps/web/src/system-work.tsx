// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { camelKey } from "./catalogue-key.ts";
import { dateTimeText } from "./date-time-text.ts";
import { i18n } from "./i18n.ts";
import { problemText } from "./problem.ts";
import { useReaderLimitSetting } from "./reader-limit.ts";
import { StatusNote } from "./status-note.tsx";
import { Stepper } from "./stepper.tsx";

type QueueKind = components["schemas"]["QueueKindBody"];
type NodeWork = components["schemas"]["NodeWorkBody"];
type NodeDevice = components["schemas"]["NodeDeviceBody"];

/**
 * How the work queue is doing, by kind of job (D233 §8): how many wait, since when the oldest
 * has, and how many failed in the last day. Only the kinds with work waiting or failed, and nothing
 * when none has: what works says nothing (ruling K3, D831).
 */
export function QueueHealth(props: { readonly queue: readonly QueueKind[] }): JSX.Element | null {
  const { t } = useTranslation();
  const telling = props.queue.filter((kind) => kind.queuedCount > 0 || kind.failedLastDayCount > 0);
  if (telling.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="system-queue">
      <h2 id="system-queue">{t("system.queue.heading")}</h2>
      <ul>
        {telling.map((kind) => (
          <li key={kind.kind}>
            <strong>{t(`jobs.kind.${camelKey(kind.kind)}`)}</strong>
            {kind.queuedCount === 0
              ? null
              : ` ${t("system.queue.waiting", { count: kind.queuedCount })}`}
            {kind.oldestQueuedAtMs === undefined
              ? null
              : ` ${t("system.queue.oldest", { at: dateTimeText(kind.oldestQueuedAtMs, i18n.language) })}`}
            {kind.failedLastDayCount === 0
              ? null
              : ` ${t("system.queue.failed", { count: kind.failedLastDayCount })}`}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * What each connected machine is doing (D233 §8), as Activity shows it: its slots running work, the
 * work waiting for one where any does (the plan's answer 1.4), and when what runs last moved. A
 * machine is named only where there are two or more (ruling K7); none connected, nothing.
 */
export function NodesWork(props: { readonly nodes: readonly NodeWork[] }): JSX.Element | null {
  const { t } = useTranslation();
  if (props.nodes.length === 0) {
    return null;
  }
  const isNamed = props.nodes.length > 1;
  return (
    <section aria-labelledby="activity-work">
      <h2 id="activity-work">{t("system.work.heading")}</h2>
      {props.nodes.map((work) => (
        <p key={work.name}>
          {isNamed ? `${t("system.node", { node: work.name })} ` : null}
          {t("system.work.running", { running: work.runningCount, slots: work.slotCount })}
          {work.waitingCount === 0
            ? null
            : ` ${t("system.work.waiting", { count: work.waitingCount })}`}
          {work.lastMovedAtMs === undefined
            ? null
            : ` ${t("system.work.lastMoved", { at: dateTimeText(work.lastMovedAtMs, i18n.language) })}`}
        </p>
      ))}
    </section>
  );
}

/**
 * The faults the server saw in what a machine holds (D234 §4), and the jobs given up after it lost
 * their work five times in a row (D640); nothing when there are none (ruling K3).
 */
export function NodeFaults(props: {
  readonly brokenInvariantCount: number | undefined;
  readonly givenUpForLossesCount: number | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const brokenInvariantCount = props.brokenInvariantCount ?? 0;
  const givenUpForLossesCount = props.givenUpForLossesCount ?? 0;
  if (brokenInvariantCount === 0 && givenUpForLossesCount === 0) {
    return null;
  }
  return (
    <p>
      {brokenInvariantCount === 0 ? null : (
        <output className="needs-fixing">
          {t("system.work.broken", { count: brokenInvariantCount })}
        </output>
      )}
      {brokenInvariantCount === 0 || givenUpForLossesCount === 0 ? null : " "}
      {givenUpForLossesCount === 0 ? null : (
        <output className="needs-fixing">
          {t("system.work.givenUpForLosses", { count: givenUpForLossesCount })}
        </output>
      )}
    </p>
  );
}

/**
 * The disks a machine reads from, each with how many may read it at once, which an admin may set
 * for one disk or give back to its kind's setting (D240 §5).
 */
export function NodeDevices(props: {
  readonly nodeName: string;
  readonly devices: readonly NodeDevice[];
}): JSX.Element | null {
  const { t } = useTranslation();
  if (props.devices.length === 0) {
    return null;
  }
  return (
    <section aria-label={t("system.devices.heading")}>
      <h3>{t("system.devices.heading")}</h3>
      <ul>
        {props.devices.map((device) => (
          <li key={device.key}>
            <DeviceReaders nodeName={props.nodeName} device={device} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One disk, its readers at once, and setting them. */
function DeviceReaders(props: {
  readonly nodeName: string;
  readonly device: NodeDevice;
}): JSX.Element {
  const { t } = useTranslation();
  const { device } = props;
  const [shown, setShown] = useState({
    limit: device.readerLimit,
    isSet: device.isReaderLimitSet,
  });
  const { isBusy, problem, setReaderLimit } = useReaderLimitSetting((cause) =>
    problemText(t, cause),
  );
  const setLimit = (readerLimit: number | undefined): void => {
    setReaderLimit({ nodeName: props.nodeName, deviceKey: device.key }, readerLimit, () => {
      setShown({ limit: readerLimit ?? shown.limit, isSet: readerLimit !== undefined });
    });
  };
  return (
    <>
      <strong>{device.key}</strong> {t(`system.devices.kind.${device.kind}`)}{" "}
      {t(shown.isSet ? "system.devices.readersSet" : "system.devices.readersOfKind", {
        count: shown.limit,
      })}{" "}
      <ReaderLimitControl
        initial={device.readerLimit}
        isSet={shown.isSet}
        isBusy={isBusy}
        onSet={setLimit}
      />
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}

/** How many may read a disk at once, typed and set, or given back to its kind's setting. */
function ReaderLimitControl(props: {
  readonly initial: number;
  readonly isSet: boolean;
  readonly isBusy: boolean;
  readonly onSet: (readerLimit: number | undefined) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(props.initial);
  return (
    <>
      <Stepper
        label={t("system.devices.readersLabel")}
        fieldLabel={t("system.devices.readersField")}
        valueText={t("system.devices.readersWords", { count: draft })}
        value={draft}
        min={1}
        max={64}
        step={1}
        unit=""
        stepDownLabel={t("system.devices.readersLess")}
        stepUpLabel={t("system.devices.readersMore")}
        onChange={setDraft}
      />{" "}
      <button
        type="button"
        disabled={props.isBusy}
        onClick={() => {
          props.onSet(draft);
        }}
      >
        {t("system.devices.set")}
      </button>
      {props.isSet ? (
        <>
          {" "}
          <button
            type="button"
            disabled={props.isBusy}
            onClick={() => {
              props.onSet(undefined);
            }}
          >
            {t("system.devices.useKinds")}
          </button>
        </>
      ) : null}
    </>
  );
}
