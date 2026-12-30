// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { afterEach, expect, it } from "vitest";

import { IsAdminContext } from "./is-admin.ts";
import { Overview, realDisks } from "./overview.tsx";
import { routeOfHref } from "./router.ts";
import { System, type SystemReport } from "./system.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

type SystemNode = components["schemas"]["SystemNodeBody"];
type Disk = components["schemas"]["DiskBody"];

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const nothingWrong = {
  rootCount: 0,
  diskCount: 0,
  waitingRootCount: 0,
  unreadCount: 0,
  matchCount: 0,
  seriesReadWrongly: [],
  seriesReadWronglyCount: 0,
  filmsWithoutSound: [],
  filmsWithoutSoundCount: 0,
  unknownFailureAlertCount: 0,
  copyRefusedAtMs: 0,
  copyRefusedFrom: "",
  rekeyEquivocatedAtMs: 0,
  stoodAsideAtMs: 0,
};

function disk(id: string, role: Disk["role"], path: string): Disk {
  return { id, role, path, totalBytes: 4_000_000_000_000, availableBytes: 1_500_000_000_000 };
}

/** A machine that converts video on its graphics card, at three times the speed it plays. */
const converter: SystemNode = {
  name: "attic",
  connection: "connected",
  isConnected: true,
  isServersBuild: true,
  uid: 1000,
  gid: 1000,
  confinement: [],
  hardware: {
    chosenEncoder: "h264_vaapi",
    encodeSpeedPercent: 300,
    isTooSlowToConvert: false,
    gpus: [],
    trials: [],
  },
  disks: [
    disk("attic:device:2050", "media", "/srv/media"),
    disk("attic:device:2051", "prepared", "/srv/prepared"),
  ],
  devices: [],
  stuck: [],
};

/** A machine that will not run until its confinement is fixed (D450 §1). */
const locked: SystemNode = {
  name: "nas",
  connection: "locked",
  isConnected: false,
  isServersBuild: false,
  uid: 0,
  gid: 0,
  confinement: [{ mechanism: "landlock", isInForce: false, causeCode: "disabledAtBoot" }],
  disks: [],
  devices: [],
  stuck: [],
};

function reportOf(nodes: readonly SystemNode[]): SystemReport {
  return {
    server: {
      build: {
        name: "v0.4.0",
        version: "v0.4.0",
        commit: "0f6c5cc1",
        hasUncommittedChanges: false,
      },
      host: { platform: "linux/amd64", kernel: "6.12.107" },
      goVersion: "go1.26.1",
      startedAtMs: 1_790_000_000_000,
      isMultipathTcpOn: false,
      // The server's own, and the media disk again, as a machine on the same host sees it.
      disks: [
        disk("server:device:2049", "orpheum", "/var/lib/orpheum"),
        disk("attic:device:2050", "media", "/srv/media"),
      ],
      databases: [],
    },
    findings: [],
    nodes: [...nodes],
    providers: [],
    refusedNodes: [],
  };
}

/** Overview served the items given, and a server at a glance with the machines given. */
function overviewServed(items: readonly object[], nodes: readonly SystemNode[]): Answers {
  return {
    "GET /needs-attention": [
      200,
      {
        ...nothingWrong,
        pages: { diagnostics: { isProblem: true, itemCount: items.length, items } },
      },
    ],
    "GET /system": [200, reportOf(nodes)],
    "GET /backups": [
      200,
      { directory: "/srv/orpheum/backups", backups: [], lastBackupAtMs: Date.UTC(2026, 11, 24, 3) },
    ],
    "GET /jobs": [
      200,
      { jobs: [], activity: { nodes: [{ nodeName: "attic", runningCount: 2, waitingCount: 0 }] } },
    ],
  };
}

it("counts each real disk once, the media's first, then the prepared videos', then Orpheum's own (K13)", () => {
  expect(realDisks(reportOf([converter])).map((each) => each.role)).toEqual([
    "media",
    "prepared",
    "orpheum",
  ]);
});

it("says the server at a glance in its five lines, naming no path (K13, K15)", async () => {
  mounted = await mount(withServices(<Overview />, servedBy(overviewServed([], [converter]))));
  const shown = mounted;
  await settleUntil(() => shown.container.textContent.includes("2 jobs"));
  const glance = shown.container.querySelector(".overview__glance");
  expect([...(glance?.querySelectorAll("dt") ?? [])].map((each) => each.textContent)).toEqual([
    "Storage",
    "Converting video",
    "Last backup",
    "Version",
    "Running now",
  ]);
  const text = glance?.textContent ?? "";
  expect(text).toContain("Media: 1.5 TB free of 4 TB");
  expect(text).toContain("Prepared videos: 1.5 TB free of 4 TB");
  expect(text).toContain("Orpheum's own data: 1.5 TB free of 4 TB");
  // One machine converts: it is not named (K7).
  expect(text).toContain("On the graphics card, at 300% of the speed it plays");
  expect(text).not.toContain("attic");
  expect(text).toContain("v0.4.0");
  expect(text).toContain("2 jobs");
  expect(text).not.toContain("/srv");
  expect(text).not.toContain("/var");
  expect(shown.container.textContent).toContain("Nothing needs you.");
});

it("leads from a locked machine's line to that machine, where running it unconfined still asks first (D450 §1, K64)", async () => {
  const heard: Heard[] = [];
  const answers = overviewServed(
    [{ kind: "machineLocked", isProblem: true, nodeName: "nas" }],
    [converter, locked],
  );
  mounted = await mount(withServices(<Overview />, servedBy(answers)));
  const line = mounted.container.querySelector('.attention-list a[href^="/system"]');
  expect(line?.textContent).toBe("nas is locked: it will not run until its confinement is fixed.");
  const route = routeOfHref(line?.getAttribute("href") ?? "");
  expect(route).toEqual({ screen: "system", node: "nas" });
  mounted.unmount();
  mounted = await mount(
    withServices(
      <IsAdminContext value={true}>
        <System node={route.screen === "system" ? route.node : undefined} />
      </IsAdminContext>,
      servedBy({ ...answers, "PUT /nodes/nas/unconfined": [204, null] }, heard),
    ),
  );
  const machine = mounted;
  await settleUntil(() => machine.container.textContent.includes("This machine is locked"));
  // That machine alone (K64).
  expect(machine.container.textContent).not.toContain("attic");
  heard.length = 0;
  await click(buttonWithText(machine.container, "Run without confinement…"));
  expect(heard).toEqual([]);
  expect(buttonWithText(machine.container, "Accept the risk and run it")).toBeDefined();
});
