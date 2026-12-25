// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { attentionLine } from "./attention-lines.ts";
import { AttentionList } from "./attention-list.tsx";
import { attentionPageOrder, itemsOf, type AttentionItem } from "./attention-pages.ts";
import { useBackupsRead } from "./backups.ts";
import { dateTimeText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { i18n } from "./i18n.ts";
import { Loaded } from "./loaded.tsx";
import { useNeedsAttention, type NeedsAttentionCounts } from "./needs-attention-read.ts";
import { byteSizeText } from "./number-text.ts";
import { Page } from "./page.tsx";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { ProblemTitles, unnamedItems } from "./problem-titles.tsx";
import { Section } from "./section.tsx";
import { useServices } from "./services.ts";
import { StatusNote } from "./status-note.tsx";
import type { SystemReport } from "./system.tsx";
import { useSystemPageRead } from "./system-report.ts";
import { useResource } from "./use-resource.ts";

type Disk = components["schemas"]["DiskBody"];
type SystemNode = components["schemas"]["SystemNodeBody"];

/** Every item this app knows a line for, of every page, in the menu's order. */
function knownItems(value: NeedsAttentionCounts, isKnown: (item: AttentionItem) => boolean) {
  return attentionPageOrder.flatMap((page) => itemsOf(value.pages, page)).filter(isKnown);
}

/**
 * What needs the admin, in one flat list (K11): the problems first, the titles by name among them,
 * then the notices, each a link to the exact place it is fixed at (D538 §12), never a path nor raw
 * text (K15). With nothing, it says so in one line (K10). The list is the page's arrival: focus goes
 * to its first line as the page opens (input-layer-run.ts startOnEntry).
 */
function NeedsList(props: { readonly value: NeedsAttentionCounts }): JSX.Element {
  const { t, i18n } = useTranslation();
  const { value } = props;
  const items = knownItems(value, (item) => attentionLine(t, item, i18n.language) !== undefined);
  if (items.length === 0) {
    return <StatusNote told={{ kind: "success", text: t("overview.nothing") }} />;
  }
  return (
    <div {...arrivalMark}>
      <AttentionList items={unnamedItems(value, items)}>
        <ProblemTitles value={value} />
      </AttentionList>
    </div>
  );
}

/**
 * Overview (K11, K13): everything that needs the admin, which the status tray's warning sign and
 * Server's first entry lead to (D280), then the server at a glance.
 */
export function Overview(): JSX.Element {
  const { t } = useTranslation();
  // The tray's answer shows at once, read again behind it (D478).
  const [counts] = useNeedsAttention();
  return (
    <Page heading={t("nav.overview")} job={t("attention.job")}>
      <Loaded resource={counts} render={(value) => <NeedsList value={value} />} />
      <AtAGlance />
    </Page>
  );
}

/**
 * The server at a glance, five lines (K13): its storage, how it converts video, its last backup, its
 * version and the work running now. None names a path or a server's raw text (K15).
 */
function AtAGlance(): JSX.Element {
  const { t } = useTranslation();
  const { report } = useSystemPageRead();
  const [backups] = useBackupsRead();
  const running = useRunningNow();
  return (
    <Section heading={t("overview.glance")}>
      <dl className="overview__glance">
        <dt>{t("overview.storage")}</dt>
        <dd>
          <Loaded resource={report} render={(value) => <Storage report={value} />} />
        </dd>
        <dt>{t("overview.converting")}</dt>
        <dd>
          <Loaded resource={report} render={(value) => <Converting report={value} />} />
        </dd>
        <dt>{t("overview.lastBackup")}</dt>
        <dd>
          <Loaded
            resource={backups}
            render={(value) => <>{lastBackupText(t, value.lastBackupAtMs)}</>}
          />
        </dd>
        <dt>{t("overview.version")}</dt>
        <dd>
          <Loaded resource={report} render={(value) => <>{value.server.build.name}</>} />
        </dd>
        <dt>{t("overview.runningNow")}</dt>
        <dd>
          <Loaded resource={running} render={(count) => <>{runningText(t, count)}</>} />
        </dd>
      </dl>
    </Section>
  );
}

/**
 * How many jobs run now on every machine, from the activity GET /jobs's first page carries: the
 * work running, not the plays (D643 §2).
 */
function useRunningNow() {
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

function lastBackupText(t: TFunction, atMs: number | undefined): string {
  return atMs === undefined ? t("overview.noBackup") : dateTimeText(atMs, i18n.language);
}

function runningText(t: TFunction, count: number): string {
  if (count === 0) {
    return t("overview.runningNone");
  }
  return count === 1 ? t("overview.runningOne") : t("overview.running", { count });
}

/**
 * Every real disk once, the server's and each machine's, by its id, the media first, then the
 * prepared videos, then Orpheum's own data (K13).
 */
export function realDisks(report: SystemReport): readonly Disk[] {
  const all = [
    ...(report.server.disks ?? []),
    ...(report.nodes ?? []).flatMap((node) => node.disks ?? []),
  ];
  const byId = new Map<string, Disk>();
  for (const disk of all) {
    if (!byId.has(disk.id)) {
      byId.set(disk.id, disk);
    }
  }
  const order = ["media", "prepared", "orpheum"];
  return [...byId.values()].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
}

/** One line to each real disk: its role, and the room left of its size; never its path (K15). */
function Storage(props: { readonly report: SystemReport }): JSX.Element {
  const { t, i18n } = useTranslation();
  const disks = realDisks(props.report);
  if (disks.length === 0) {
    return <>{t("overview.noDisks")}</>;
  }
  return (
    <ul className="overview__lines">
      {disks.map((disk) => {
        const role = t(`overview.role.${disk.role}`);
        return (
          <li key={disk.id}>
            {disk.failure === undefined
              ? t("overview.diskRoom", {
                  role,
                  available: byteSizeText(disk.availableBytes, i18n.language),
                  total: byteSizeText(disk.totalBytes, i18n.language),
                })
              : t("overview.diskUnmeasured", { role })}
          </li>
        );
      })}
    </ul>
  );
}

/** How a machine converts video: on its graphics card or its processor, and how fast. */
function convertingText(t: TFunction, node: SystemNode): string {
  const hardware = node.hardware;
  const how = hardware?.chosenEncoder === "x264" ? t("overview.onProcessor") : t("overview.onCard");
  const percent = hardware?.encodeSpeedPercent;
  return percent === undefined ? how : t("overview.speed", { how, percent });
}

/**
 * Each connected machine's converting, named only where there are two or more (K7); none while no
 * machine that converts is connected.
 */
function Converting(props: { readonly report: SystemReport }): JSX.Element {
  const { t } = useTranslation();
  const nodes = (props.report.nodes ?? []).filter(
    (node) => node.isConnected && node.hardware !== undefined,
  );
  if (nodes.length === 0) {
    return <>{t("overview.noConverter")}</>;
  }
  return (
    <ul className="overview__lines">
      {nodes.map((node) => (
        <li key={node.name}>
          {nodes.length === 1
            ? convertingText(t, node)
            : t("overview.namedMachine", { name: node.name, how: convertingText(t, node) })}
        </li>
      ))}
    </ul>
  );
}
