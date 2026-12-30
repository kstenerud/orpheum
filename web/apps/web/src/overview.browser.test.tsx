// SPDX-License-Identifier: MPL-2.0

/**
 * Overview with nothing wrong, laid out by a real browser in the shell on an upright phone: it says
 * so, and the server at a glance ends above the bar of tabs, so the admin reads the whole page
 * without scrolling (the slice 6 brief: "fits 390 × 844 without scrolling"; D831).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import { Overview } from "./overview.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import type { SystemReport } from "./system.tsx";
import { mount, servedBy, settleUntil, type Answers, type Mounted } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

type SystemNode = components["schemas"]["SystemNodeBody"];

let mounted: Mounted | undefined;

afterEach(async () => {
  mounted?.unmount();
  mounted = undefined;
  window.scrollTo(0, 0);
  await page.viewport(1280, 720);
});

/** A machine that converts video, connected, its two disks the server's own. */
const machine: SystemNode = {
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
  disks: [],
  devices: [],
  stuck: [],
};

const report: SystemReport = {
  server: {
    build: { name: "v0.9.1", version: "v0.9.1", commit: "0f6c5cc1", hasUncommittedChanges: false },
    host: { platform: "linux/amd64", kernel: "6.12.107" },
    goVersion: "go1.26.1",
    startedAtMs: 1_790_000_000_000,
    isMultipathTcpOn: false,
    disks: [
      {
        id: "server:device:2049",
        role: "orpheum",
        path: "/var/lib/orpheum",
        totalBytes: 4_000_000_000_000,
        availableBytes: 1_500_000_000_000,
      },
    ],
    databases: [],
  },
  findings: [],
  nodes: [machine],
  providers: [],
  refusedNodes: [],
};

/** A server with nothing that needs the admin: no problem, no notice. */
const nothingWrong: Answers = {
  "GET /needs-attention": [
    200,
    {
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
      pages: {},
    },
  ],
  "GET /system": [200, report],
  "GET /system/update": [200, { version: "v0.9.1", checkedAtMs: 0 }],
  "GET /backups": [
    200,
    { directory: "/srv/orpheum/backups", backups: [], lastBackupAtMs: Date.UTC(2026, 11, 24, 3) },
  ],
  "GET /jobs": [
    200,
    { jobs: [], activity: { nodes: [{ nodeName: "attic", runningCount: 0, waitingCount: 0 }] } },
  ],
};

/** Where what selector finds is drawn; it fails the test when there is none. */
function boxOf(selector: string): DOMRect {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new Error(`${selector} is not drawn`);
  }
  return element.getBoundingClientRect();
}

it("says nothing needs the admin and ends above the phone's bar of tabs, unscrolled, at 390 × 844", async () => {
  await page.viewport(390, 844);
  mounted = await mount(
    withInputLayer(
      <ShellReadContext value={{ state: "read", shell: { libraries: [] } as unknown as ShellBody }}>
        <AppShell
          isAdmin
          currentScreen="overview"
          onSignOut={() => undefined}
          signedInAs={{ name: "partner", deviceName: undefined }}
          realm="lakehouse"
        >
          <Overview />
        </AppShell>
      </ShellReadContext>,
      servedBy(nothingWrong),
    ),
  );
  const shown = mounted;
  await settleUntil(() => shown.container.textContent.includes("Nothing needs you."));
  await settleUntil(
    () => shown.container.querySelector(".overview__glance dd:last-of-type") !== null,
  );
  expect(window.scrollY).toBe(0);
  expect(boxOf(".overview__glance").bottom).toBeLessThanOrEqual(boxOf(".navigation__tabs").top);
});
