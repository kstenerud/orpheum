// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { DebugToolsContext } from "./debug-tools-hooks.ts";
import { Diagnostics } from "./diagnostics.tsx";
import { IsAdminContext } from "./is-admin.ts";
import { SystemVideos } from "./system-videos.tsx";
import {
  debugPanelIf,
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const made = {
  nodeName: "nas",
  folder: "/var/orpheum/system-videos",
  videos: [
    {
      purpose: "soundTiming",
      codec: "h264-aac",
      fileName: "soundTiming.h264-aac.mp4",
      isReady: true,
      fileId: 77,
      sizeBytes: 2048,
    },
  ],
};

describe("the server's own videos, a debug tool (D435 §7, K65)", () => {
  it("lists each video and where it is kept, and makes them again on the admin's word", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <SystemVideos />,
        servedBy(
          { "GET /system/videos": [200, made], "POST /system/videos/rebuild": [204, undefined] },
          heard,
        ),
      ),
    );
    const page = mounted;
    await settleUntil(() => page.container.textContent.includes("soundTiming.h264-aac.mp4"));
    expect(page.container.textContent).toContain("Kept on nas in /var/orpheum/system-videos.");
    expect(page.container.textContent).toContain("soundTiming.h264-aac.mp4: made");
    await click(buttonWithText(page.container, "Make them again"));
    await settleUntil(() =>
      heard.some((request) => request.methodAndPath === "POST /system/videos/rebuild"),
    );
    await settleUntil(
      () => heard.filter((request) => request.methodAndPath === "GET /system/videos").length === 2,
    );
  });

  it("is a debug tool: Diagnostics' Debug tools shows it in the Debug drawer only while Show debug tools is on (R72, K65)", async () => {
    mounted = await mount(
      withServices(
        <IsAdminContext value={true}>
          <DebugToolsContext value={debugPanelIf(true)}>
            <Diagnostics page="debug-tools" />
          </DebugToolsContext>
        </IsAdminContext>,
        servedBy({
          "GET /system": [500, { title: "down" }],
          "GET /backups": [500, { title: "down" }],
          "GET /problem-reports": [200, { reports: [] }],
          "GET /diagnostics": [200, {}],
          "GET /system/resource-use": [500, { title: "down" }],
          "GET /config/unused": [200, { unusedSettings: [] }],
          "GET /system/discovery": [500, { title: "down" }],
          "GET /system/update": [200, { version: "dev", checkedAtMs: 0 }],
          "GET /system/network": [
            409,
            { error: { code: "conflict", message: "no network settings" } },
          ],
          "GET /system/reachability": [500, { title: "down" }],
          "GET /system/videos": [200, made],
        }),
      ),
    );
    const page = mounted;
    await settleUntil(() => document.body.textContent.includes("The server's own videos"));
    expect(page.container.textContent).not.toContain("The server's own videos");
    expect(document.querySelector(".debug-drawer")?.textContent).toContain(
      "The server's own videos",
    );
  });
});
