// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { TFunction } from "i18next";
import type { components } from "@orpheum/sdk/gen/api";
import type { JSX } from "react";
import { Page } from "./page.tsx";
import { useTranslation } from "react-i18next";

import { BusyGroup } from "./busy-group.tsx";
import { InDebugDrawer } from "./debug-tools.tsx";
import { WarningIcon } from "./icons.tsx";
import { SystemVideos } from "./system-videos.tsx";
import { camelKey } from "./catalogue-key.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import { i18n } from "./i18n.ts";
import { hardwareEncodingGuideOnGitHub } from "./agent-help.ts";
import { NodeConfinementView } from "./node-confinement.tsx";
import { NodeCardChoice, chosenEncoderText, namedCardThatFailed } from "./system-card.tsx";
import { NodeStuckView } from "./node-stuck.tsx";
import { NodeUnconfinedLeave } from "./node-unconfined.tsx";
import { SystemAddressAtHome } from "./system-address-at-home.tsx";
import { SystemBackups } from "./system-backups.tsx";
import { SystemProblemReports } from "./system-problem-reports.tsx";
import { SystemResourceUse } from "./system-resource-use.tsx";
import { SystemFilingReports } from "./filing-report.tsx";
import { SystemNetwork } from "./system-network.tsx";
import { SystemReachability } from "./system-reachability.tsx";
import { NodeDevices, NodeWorkView, QueueHealth } from "./system-work.tsx";
import { DownDestinations, OutsideServices } from "./system-outside.tsx";
import { Findings } from "./system-findings.tsx";
import { byteSizeText, tenthsText } from "./number-text.ts";
import { Link } from "./link.tsx";
import { problemText } from "./problem.ts";
import { useNodeRetiring, useSystemPageRead } from "./system-report.ts";
import { WhatWaits } from "./system-waiting.tsx";
import { Loaded } from "./loaded.tsx";
import { SystemSectionsContext } from "./page-sections.ts";
import { StatusNote } from "./status-note.tsx";

/** Everything the server knows about itself and each machine, as the System page shows it (D225). */
export type SystemReport = components["schemas"]["SystemOutputBody"];
type Certificate = components["schemas"]["CertificateBody"];
/** One machine that reads media and runs FFmpeg, as it last described itself. */
export type SystemNode = components["schemas"]["SystemNodeBody"];
type Disk = components["schemas"]["DiskBody"];
type Hardware = components["schemas"]["HardwareBody"];
type Trial = components["schemas"]["EncoderTrialBody"];
type Build = components["schemas"]["BuildBody"];
type Host = components["schemas"]["HostBody"];
type Offline = components["schemas"]["OfflineBody"];

/**
 * The System page, loaded from the server, and retiring a machine from it; arrived at one of
 * doctor's checks, by its slug, where check names one.
 */
export function System(props: { readonly check?: string | undefined }): JSX.Element {
  const { t } = useTranslation();
  const { sections: read, report, reload } = useSystemPageRead();
  const retiring = useNodeRetiring((cause) => problemText(t, cause));
  const retireNode = (nodeName: string): void => {
    retiring.retireNode(nodeName, reload);
  };
  return (
    <SystemSectionsContext value={read}>
      {retiring.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: retiring.problem }} />
      )}
      <BusyGroup isBusy={retiring.isBusy}>
        <Loaded
          resource={report}
          render={(value) => (
            <SystemView
              report={value}
              check={props.check}
              onRetireNode={retireNode}
              onChanged={reload}
            />
          )}
        />
      </BusyGroup>
      <SystemNetwork />
      <SystemResourceUse />
      <SystemBackups />
      <SystemProblemReports />
      <SystemFilingReports />
      <SystemReachability />
      <InDebugDrawer>
        <SystemVideos />
      </InDebugDrawer>
    </SystemSectionsContext>
  );
}

/**
 * The one place an admin sees what the server is and how it is doing (D225): its own versions,
 * disks and databases; what doctor finds; and for each machine, its software, its sandbox,
 * whether it encodes on its GPU, and what its recent prepares used.
 */
export function SystemView(props: {
  readonly report: SystemReport;
  /** The slug of the check to open and focus as the page is drawn, if any. */
  readonly check?: string | undefined;
  readonly onRetireNode: (nodeName: string) => void;
  /** Something the admin did here changed the report: read it again. */
  readonly onChanged?: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { server } = props.report;
  const nodes = props.report.nodes ?? [];
  return (
    <Page heading={t("system.heading")}>
      <ServerFacts server={server} onChanged={props.onChanged} />
      <Findings findings={props.report.findings ?? []} arrival={props.check} />
      <QueueHealth queue={props.report.queue ?? []} />
      <DownDestinations destinations={props.report.destinations ?? []} />
      <OutsideServices providers={props.report.providers ?? []} />
      <OfflineStorage offline={props.report.offline ?? []} />
      <WhatWaits report={props.report} onChanged={props.onChanged} />
      {nodes.map((node) => (
        <NodeFacts
          key={node.name}
          node={node}
          serverHost={nodes.length === 1 ? server.host : undefined}
          onChanged={props.onChanged}
          onRetire={() => {
            props.onRetireNode(node.name);
          }}
        />
      ))}
    </Page>
  );
}

/** The server's own section: its build, its machine, its certificate, databases and disks. */
function ServerFacts(props: {
  readonly server: SystemReport["server"];
  /** Something the admin did here changed the report: read it again. */
  readonly onChanged?: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { server } = props;
  return (
    <section aria-labelledby="system-server">
      <h2 id="system-server">{t("system.server")}</h2>
      <dl>
        <BuildFacts build={server.build} />
        <dt>{t("system.goVersion")}</dt>
        <dd>{server.goVersion}</dd>
        <HostFacts host={server.host} />
        <dt>{t("system.startedAt")}</dt>
        <dd>{dateTimeText(server.startedAtMs, i18n.language)}</dd>
        {/* Each a guess, or a link that expired or was withdrawn: the server cannot tell (D778 §2);
            none says nothing (the plan's answer 1.4). */}
        {server.wrongLinkSecretsLastHour === 0 ? null : (
          <>
            <dt>{t("system.wrongLinkSecrets")}</dt>
            <dd>{tenthsText(server.wrongLinkSecretsLastHour, i18n.language)}</dd>
          </>
        )}
        {server.certificate === undefined ? null : (
          <CertificateFacts certificate={server.certificate} />
        )}
        {(server.databases ?? []).map((database) => (
          <DatabaseSize key={database.name} name={database.name} bytes={database.sizeBytes} />
        ))}
      </dl>
      <Disks disks={server.disks ?? []} />
      <SystemAddressAtHome addressAtHome={server.addressAtHome} onChanged={props.onChanged} />
    </section>
  );
}

/** The id of a machine's section heading. */
function nodeHeadingId(nodeName: string): string {
  return `system-node-${nodeName}`;
}

/** Why a node that is not connected is not, in the viewer's words. */
function notConnectedText(t: TFunction, node: SystemNode, language: string): string {
  if (node.connection === "needsUpdate") {
    return t("system.needsUpdate");
  }
  if (node.connection === "silent" && node.lastHeardAtMs !== undefined) {
    return t("system.silentSince", { at: dateTimeText(node.lastHeardAtMs, language) });
  }
  return t("system.awaitingHello");
}

/**
 * A connected machine's build, system, FFmpeg and user, and whether its build is the server's. Its
 * system is left out where the server's is the same and the machine is the only one, on the
 * server's build: the server's section has said it already (ruling K3, D831).
 */
function NodeSoftware(props: {
  readonly node: SystemNode;
  /** The server's system, while this machine is the only one; else undefined. */
  readonly serverHost: Host | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { node } = props;
  const isHostSaid =
    node.isServersBuild &&
    props.serverHost !== undefined &&
    isSameHost(node.host, props.serverHost);
  return (
    <>
      {node.isServersBuild ? null : (
        <p className="needs-fixing">
          <output>{t("system.otherBuild")}</output>
        </p>
      )}
      <dl>
        {node.build === undefined ? null : <BuildFacts build={node.build} />}
        {node.host === undefined || isHostSaid ? null : <HostFacts host={node.host} />}
        <dt>{t("system.ffmpeg")}</dt>
        <dd>
          {node.ffmpegVersion} <code>{(node.ffmpegSha256 ?? "").slice(0, 12)}</code>
        </dd>
        <dt>{t("system.runsAs")}</dt>
        <dd>{t("system.uidGid", { uid: node.uid, gid: node.gid })}</dd>
        {node.lastHeardAtMs === undefined ? null : (
          <>
            <dt>{t("system.lastHeard")}</dt>
            <dd>{dateTimeText(node.lastHeardAtMs, i18n.language)}</dd>
          </>
        )}
      </dl>
    </>
  );
}

/** The public name's HTTPS certificate: when it expires, or that there is none yet (D243 §6). */
function CertificateFacts(props: { readonly certificate: Certificate }): JSX.Element {
  const { t } = useTranslation();
  const { certificate } = props;
  return (
    <>
      <dt>{t("system.certificate.heading", { name: certificate.name })}</dt>
      <dd>
        {certificate.expiresAtMs === undefined
          ? t("system.certificate.none")
          : t("system.certificate.expires", {
              at: dateTimeText(certificate.expiresAtMs, i18n.language),
            })}
      </dd>
    </>
  );
}

/** What a binary was built from: its tag, or dev and its commit, and whether the tree was modified. */
function BuildFacts(props: { readonly build: Build }): JSX.Element {
  const { t } = useTranslation();
  const { build } = props;
  return (
    <>
      <dt>{t("system.build")}</dt>
      <dd>
        <code>{build.name}</code>
        {build.commit === undefined ? null : (
          <>
            {" "}
            {t("system.commit", { commit: build.commit.slice(0, 12) })}
            {build.committedAtMs === undefined
              ? null
              : ` ${t("system.committedAt", { when: dateTimeText(build.committedAtMs, i18n.language) })}`}
          </>
        )}
        {build.hasUncommittedChanges ? ` ${t("system.uncommittedChanges")}` : null}
      </dd>
    </>
  );
}

/** Whether a machine's system is the same as another's, in every fact of it. */
function isSameHost(host: Host | undefined, other: Host): boolean {
  return (
    host !== undefined &&
    host.distribution === other.distribution &&
    host.description === other.description &&
    host.release === other.release &&
    host.codename === other.codename &&
    host.kernel === other.kernel &&
    host.platform === other.platform
  );
}

/** A machine's operating system in one line: its distribution and release, and its platform. */
function hostLine(host: Host): string {
  const named =
    host.description ??
    [host.distribution, host.release].filter((part) => part !== undefined).join(" ");
  return [named, host.platform].filter((part) => part !== "").join(", ");
}

/**
 * A machine's operating system in one line, and in full, as lsb_release -a shows it with its kernel
 * and platform, folded beneath it (ruling K3, D831; slice 6 moves the full facts on).
 */
function HostFacts(props: { readonly host: Host }): JSX.Element {
  const { t } = useTranslation();
  const { host } = props;
  const rows: readonly (readonly [string, string | undefined])[] = [
    [t("system.distribution"), host.distribution],
    [t("system.description"), host.description],
    [t("system.release"), host.release],
    [t("system.codename"), host.codename],
    [t("system.kernel"), host.kernel],
    [t("system.platform"), host.platform],
  ];
  return (
    <>
      <dt>{t("system.operatingSystem")}</dt>
      <dd>
        {hostLine(host)}
        <details className="system__fold">
          <summary>{t("system.operatingSystemInFull")}</summary>
          <dl>
            {rows
              .filter((row) => row[1] !== undefined && row[1] !== "")
              .map(([label, value]) => (
                <HostFact key={label} label={label} value={value ?? ""} />
              ))}
          </dl>
        </details>
      </dd>
    </>
  );
}

function HostFact(props: { readonly label: string; readonly value: string }): JSX.Element {
  return (
    <>
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </>
  );
}

function DatabaseSize(props: { readonly name: string; readonly bytes: number }): JSX.Element {
  return (
    <>
      <dt>
        <code>{props.name}</code>
      </dt>
      <dd>{byteSizeText(props.bytes, i18n.language)}</dd>
    </>
  );
}

function Disks(props: { readonly disks: readonly Disk[] }): JSX.Element | null {
  const { t } = useTranslation();
  if (props.disks.length === 0) {
    return null;
  }
  return (
    <ul className="system__disks" aria-label={t("system.disks")}>
      {props.disks.map((disk) => (
        <li key={disk.path}>
          <code>{disk.path}</code>{" "}
          {disk.failure === undefined
            ? t("system.disk", {
                available: byteSizeText(disk.availableBytes, i18n.language),
                total: byteSizeText(disk.totalBytes, i18n.language),
              })
            : t("system.diskUnmeasured", { why: disk.failure })}
        </li>
      ))}
    </ul>
  );
}

/**
 * The folders and disks scans have found missing, each since the first scan that did: nothing
 * of theirs is removed until an admin retires them or a scan finds them (D41, D231 §7).
 */
function OfflineStorage(props: { readonly offline: readonly Offline[] }): JSX.Element | null {
  const { t } = useTranslation();
  if (props.offline.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="system-offline">
      <h2 id="system-offline">{t("system.offline")}</h2>
      <ul>
        {props.offline.map((missing) => {
          const since = dateTimeText(missing.offlineAtMs, i18n.language);
          const place = { library: missing.libraryName, node: missing.nodeName, since };
          return (
            <li key={`${missing.nodeName}:${missing.rootPath}:${missing.mountPath ?? ""}`}>
              <WarningIcon />
              {missing.mountPath === undefined
                ? t("system.offlineRoot", { ...place, path: missing.rootPath })
                : t("system.offlineDisk", { ...place, path: missing.mountPath })}
            </li>
          );
        })}
      </ul>
      <p>
        {t("system.offlineHelp")}{" "}
        <Link to={{ screen: "libraries" }}>{t("system.offlineWhere")}</Link>
      </p>
    </section>
  );
}

/** A machine's facts, and retiring it for good, confirmed first (D231 §7). */
function NodeFacts(props: {
  readonly node: SystemNode;
  /** The server's system, while this machine is the only one; else undefined. */
  readonly serverHost: Host | undefined;
  readonly onRetire: () => void;
  readonly onChanged?: (() => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { node } = props;
  const headingId = nodeHeadingId(node.name);
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t("system.node", { node: node.name })}</h2>
      {node.isConnected ? (
        <>
          <NodeSoftware node={node} serverHost={props.serverHost} />
          <NodeWorkView work={node.work} />
          <NodeConfinementView node={node} />
          {node.hardware === undefined ? null : (
            <HardwareEncoding nodeName={node.name} hardware={node.hardware} />
          )}
          {node.preparedUsage === undefined ? null : (
            <p>
              {t("system.preparedUsage", {
                used: byteSizeText(node.preparedUsage.usedBytes, i18n.language),
                budget: byteSizeText(node.preparedUsage.budgetBytes, i18n.language),
                percent: node.preparedUsage.diskUsedPercent,
                limit: node.preparedUsage.diskUsedLimitPercent,
              })}
            </p>
          )}
          <Disks disks={node.disks ?? []} />
          <NodeDevices nodeName={node.name} devices={node.devices ?? []} />
          <NodeStuckView stuck={node.stuck ?? []} />
        </>
      ) : null}
      {node.isConnected || node.connection === "locked" ? null : (
        <>
          <p>{notConnectedText(t, node, i18n.language)}</p>
          <p>{t("system.notConnectedHint")}</p>
        </>
      )}
      <NodeUnconfinedLeave node={node} onChanged={props.onChanged} />
      <ConfirmButton
        label={t("system.retireNode")}
        question={t("system.retireNodeQuestion")}
        consequence={t("system.retireNodeConsequence")}
        confirmLabel={t("system.retireNodeConfirm")}
        onConfirm={props.onRetire}
      />
    </section>
  );
}

/**
 * How fast the chosen encoder made the lowest quality when the node started, and whether that is
 * too slow to convert a film while it plays, so a device that needs one converted is refused (D457);
 * nothing when the node measured none.
 */
function EncodeSpeed(props: { readonly hardware: Hardware }): JSX.Element | null {
  const { t } = useTranslation();
  const { encodeSpeedPercent, isTooSlowToConvert } = props.hardware;
  if (encodeSpeedPercent === undefined) {
    return null;
  }
  return (
    <>
      <p>{t("system.encodeSpeed", { percent: encodeSpeedPercent })}</p>
      {isTooSlowToConvert ? (
        <p className="needs-fixing">
          <output>{t("system.tooSlowToEncode")}</output>
        </p>
      ) : null}
    </>
  );
}

/**
 * Does it see the GPU, may it open it, what worked, what it chose (D225 §3), and the card an admin
 * names for VAAPI (D599 §2).
 */
function HardwareEncoding(props: {
  readonly nodeName: string;
  readonly hardware: Hardware;
}): JSX.Element {
  const { t } = useTranslation();
  const { hardware } = props;
  const gpus = hardware.gpus ?? [];
  const isOnGPU = hardware.chosenEncoder !== "x264";
  const failedCard = namedCardThatFailed(hardware);
  let verdict = t("system.gpuUnused");
  if (failedCard !== undefined) {
    verdict = t("system.card.namedFailed", { card: failedCard });
  } else if (isOnGPU) {
    verdict = t("system.encodesWith", {
      encoder: chosenEncoderText(t, hardware),
    });
  } else if (gpus.length === 0) {
    verdict = t("system.noGPU");
  }
  return (
    <section aria-label={t("system.hardware")}>
      <h3>{t("system.hardware")}</h3>
      <p role={!isOnGPU && gpus.length > 0 ? "alert" : undefined}>{verdict}</p>
      <EncodeSpeed hardware={hardware} />
      <NodeCardChoice nodeName={props.nodeName} hardware={hardware} />
      <h4>{t("system.gpuDevices")}</h4>
      {gpus.length === 0 ? (
        <p>
          {t("system.seesNothing")} {t("system.seesNothingWhy")}{" "}
          <a href={hardwareEncodingGuideOnGitHub} rel="noreferrer noopener" target="_blank">
            {t("system.seesNothingGuide")}
          </a>
        </p>
      ) : (
        <ul>
          {gpus.map((gpu) => (
            <li key={gpu.devicePath}>
              <code>{gpu.devicePath}</code>{" "}
              {gpu.driver === undefined ? null : t("system.driver", { driver: gpu.driver })}{" "}
              {gpu.noAccessReason === undefined
                ? t("system.canOpen")
                : t("system.cannotOpen", { why: gpu.noAccessReason })}
            </li>
          ))}
        </ul>
      )}
      <EncoderTrials trials={hardware.trials ?? []} />
    </section>
  );
}

/**
 * Each encoder a node tried as it started, on which card, and whether it worked (D225 §3, D599 §1),
 * folded under its heading: the verdict above says what came of them (ruling K3, D831).
 */
function EncoderTrials(props: { readonly trials: readonly Trial[] }): JSX.Element {
  const { t } = useTranslation();
  return (
    <details className="system__fold">
      <summary>{t("system.trials")}</summary>
      <ul>
        {props.trials.map((trial) => (
          <li key={`${trial.encoder} ${trial.card ?? ""}`}>
            {t(`system.encoder.${camelKey(trial.encoder)}`)}
            {trial.card === undefined ? null : (
              <>
                {" "}
                {t("system.card.trialOn")} <code>{trial.card}</code>
              </>
            )}
            :{" "}
            {trial.failure === undefined
              ? t("system.trialWorked")
              : t("system.trialFailed", { why: trial.failure })}
          </li>
        ))}
      </ul>
    </details>
  );
}
