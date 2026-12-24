// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { Screen } from "./app.tsx";
import { parseRoute } from "./router.ts";
import { System, type SystemNode, type SystemReport } from "./system.tsx";
import {
  mount,
  servedBy,
  settleUntil,
  type Answer,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** The backups section's answer when there are none (D242 §5). */
const noBackups = [200, { directory: "/srv/orpheum/backups", backups: [] }] as const;
const noResourceUse = [200, { summaries: [], hours: [] }] as const;

/** A server that keeps no network settings, as most of these tests' do not ask after (D462 §2). */
const noNetworkSettings = [
  409,
  { error: { code: "conflict", message: "no network settings" } },
] as const;
const noDiscovery = [
  200,
  {
    issuer: "",
    published: [],
    probe: [],
    claimExpiresAtMs: 0,
    lastHeartbeatAtMs: 0,
    portMapping: { isWanted: false, checkedAtMs: 0, mappings: [], problems: [] },
  },
] as const;

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const connected: SystemNode = {
  name: "local",
  connection: "connected",
  isConnected: true,
  build: {
    name: "v0.3.0",
    version: "v0.3.0",
    commit: "0f6c5cc1a2b3c4d5",
    hasUncommittedChanges: false,
  },
  isServersBuild: true,
  host: {
    distribution: "Debian GNU/Linux",
    description: "Debian GNU/Linux 13 (trixie)",
    release: "13",
    codename: "trixie",
    kernel: "6.12.107",
    platform: "linux/amd64",
  },
  ffmpegVersion: "ffmpeg version 7.1",
  ffmpegSha256: "0123456789abcdef",
  uid: 1000,
  gid: 1000,
  lastHeardAtMs: 1_790_000_000_000,
  confinement: [{ mechanism: "seccomp", isInForce: false, causeCode: "kernelWithout" }],
  hardware: {
    gpus: [{ devicePath: "/dev/dri/renderD128", driver: "i915" }],
    trials: [
      { encoder: "h264_vaapi" },
      { encoder: "h264_nvenc", failure: "Cannot load libcuda.so.1" },
    ],
    chosenEncoder: "h264_vaapi",
    chosenCard: "/dev/dri/renderD128",
    isTooSlowToConvert: false,
  },
  disks: [{ path: "/media", totalBytes: 4_000_000_000_000, availableBytes: 1_500_000_000_000 }],
  devices: [],
  stuck: [],
};

function report(node: SystemNode): SystemReport {
  return {
    server: {
      build: {
        name: "v0.3.0",
        version: "v0.3.0",
        commit: "0f6c5cc1a2b3c4d5",
        hasUncommittedChanges: false,
      },
      host: { platform: "linux/amd64", kernel: "6.12.107" },
      goVersion: "go1.26.1",
      startedAtMs: 1_790_000_000_000,
      wrongLinkSecretsLastHour: 0,
      isMultipathTcpOn: false,
      addressAtHome: { address: "", origin: "", isGuessDoubted: false },
      disks: [
        { path: "/var/lib/orpheum", totalBytes: 500_000_000_000, availableBytes: 250_000_000_000 },
      ],
      databases: [
        { name: "persistent.db", sizeBytes: 40_000_000 },
        { name: "cache.db", sizeBytes: 5_000_000 },
      ],
    },
    findings: [
      { check: "hardware encoding on node local", verdict: "ok", detail: "encodes use h264_vaapi" },
    ],
    nodes: [node],
    destinations: [],
    providers: [],
    queue: [],
    offline: [],
    waiting: [],
    unread: [],
  };
}

async function shown(
  node: SystemNode,
  network: readonly [number, object] = noNetworkSettings,
): Promise<string> {
  return await shownOf(report(node), undefined, network);
}

/** The System page drawn from a report, arrived at the check whose slug check is, if any. */
async function shownOf(
  answer: SystemReport,
  check?: string,
  network: readonly [number, object] = noNetworkSettings,
): Promise<string> {
  mounted = await mount(
    withServices(
      <System check={check} />,
      servedBy({
        "GET /system": [200, answer],
        "GET /backups": noBackups,
        "GET /problem-reports": [200, { reports: [] }],
        "GET /system/resource-use": noResourceUse,
        "GET /config/unused": [200, { unusedSettings: [] }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /system/discovery": noDiscovery,
        "GET /system/network": network,
      }),
    ),
  );
  return mounted.container.textContent;
}

it("the System page says how many links did not work in the last hour (D778 §2)", async () => {
  const counted = report(connected);
  mounted = await mount(
    withServices(
      <System />,
      servedBy({
        "GET /system": [
          200,
          { ...counted, server: { ...counted.server, wrongLinkSecretsLastHour: 7 } },
        ],
        "GET /backups": noBackups,
        "GET /problem-reports": [200, { reports: [] }],
        "GET /system/resource-use": noResourceUse,
        "GET /config/unused": [200, { unusedSettings: [] }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /system/discovery": noDiscovery,
        "GET /system/network": noNetworkSettings,
      }),
    ),
  );
  const terms = [...mounted.container.querySelectorAll("dt")];
  const term = terms.find((each) => each.textContent === "Links that didn't work in the last hour");
  expect(term?.nextElementSibling?.textContent).toBe("7");
});

/** The element the selector names on the page drawn, which must be there. */
function drawn(selector: string): HTMLElement {
  const found = mounted?.container.querySelector<HTMLElement>(selector);
  if (found === null || found === undefined) {
    throw new Error(`nothing drawn matches ${selector}`);
  }
  return found;
}

/** The fold the selector names on the page drawn, which must be one. */
function drawnFold(selector: string): HTMLDetailsElement {
  const found = drawn(selector);
  if (!(found instanceof HTMLDetailsElement)) {
    throw new Error(`${selector} is not a fold`);
  }
  return found;
}

it("the System page says nothing of what works: no empty queue, no zero, each passing check folded (ruling K3, D831)", async () => {
  const quiet = report(connected);
  const text = await shownOf({
    ...quiet,
    findings: [
      { check: "database", verdict: "ok", detail: "the schema is current" },
      { check: "hardware encoding on node local", verdict: "ok", detail: "encodes use h264_vaapi" },
    ],
    queue: [{ kind: "readThrough", queuedCount: 0, failedLastDayCount: 0 }],
  });
  expect(text).not.toContain("Work waiting");
  expect(text).not.toContain("0 waiting");
  expect(text).not.toContain("Links that didn't work in the last hour");
  const fold = drawnFold("#system-findings ~ details.system__fold");
  expect(fold.open).toBe(false);
  expect(fold.querySelector("summary")?.textContent).toBe("2 checks passed");
  const checks = [...fold.querySelectorAll("li > details")];
  expect(checks.map((each) => each.querySelector("summary")?.textContent)).toEqual([
    "OK database",
    "OK hardware encoding on node local",
  ]);
  expect(checks.every((each) => !(each as HTMLDetailsElement).open)).toBe(true);
  expect(drawn("#system-check-database").textContent).toContain("the schema is current");
});

it("the System page draws a check that warns open and before those that passed (ruling K3, D831)", async () => {
  await shownOf({
    ...report(connected),
    findings: [
      { check: "database", verdict: "ok", detail: "the schema is current" },
      {
        check: "disk space",
        verdict: "warn",
        detail: "the disk is nearly full",
        action: "free some space",
      },
    ],
  });
  const section = drawn("section[aria-labelledby='system-findings']");
  const checks = [...section.querySelectorAll<HTMLDetailsElement>("li > details")];
  expect(checks.map((each) => each.id)).toEqual([
    "system-check-disk-space",
    "system-check-database",
  ]);
  expect(checks[0]?.open).toBe(true);
  expect(checks[0]?.closest(".system__fold")).toBeNull();
  expect(checks[0]?.textContent).toContain("What to do: free some space");
  expect(drawn("#system-findings ~ details.system__fold > summary").textContent).toBe(
    "1 check passed",
  );
});

it("the System page arrived at a check opens it, its fold too, and gives it the focus (ruling K3, D831)", async () => {
  await shownOf(report(connected), "hardware-encoding-on-node-local");
  const check = drawnFold("#system-check-hardware-encoding-on-node-local");
  expect(check.open).toBe(true);
  expect(check.getAttribute("data-focus-start")).toBe("arrival");
  expect(check.closest<HTMLDetailsElement>(".system__fold")?.open).toBe(true);
  mounted?.unmount();
  await shownOf(report(connected));
  expect(mounted?.container.querySelector("[data-focus-start='arrival']")).toBeNull();
});

it("the app opens System at a check's address with that check open (ruling K3, D831)", async () => {
  mounted = await mount(
    withServices(
      <Screen route={parseRoute("/system", "?check=hardware-encoding-on-node-local")} />,
      servedBy({
        "GET /system": [200, report(connected)],
        "GET /backups": noBackups,
        "GET /problem-reports": [200, { reports: [] }],
        "GET /system/resource-use": noResourceUse,
        "GET /config/unused": [200, { unusedSettings: [] }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /system/discovery": noDiscovery,
        "GET /system/network": noNetworkSettings,
      }),
    ),
  );
  await settleUntil(
    () =>
      mounted?.container.querySelector("#system-check-hardware-encoding-on-node-local") !== null,
  );
  expect(drawnFold("#system-check-hardware-encoding-on-node-local").open).toBe(true);
});

it("the System page says the operating system in one line, and a sole machine's same system not again (ruling K3, D831)", async () => {
  const sole = report(connected);
  const host = connected.host ?? sole.server.host;
  const text = await shownOf({ ...sole, server: { ...sole.server, host } });
  expect(text.split("Debian GNU/Linux 13 (trixie), linux/amd64").length - 1).toBe(1);
  expect(drawnFold("dd > details.system__fold").open).toBe(false);
  mounted?.unmount();
  const two = await shownOf({
    ...sole,
    server: { ...sole.server, host },
    nodes: [connected, { ...connected, name: "garage" }],
  });
  expect(two.split("Debian GNU/Linux 13 (trixie), linux/amd64").length - 1).toBe(3);
});

it("the System page folds a machine's encoder trials and keeps its verdict open (ruling K3, D831)", async () => {
  await shownOf(report(connected));
  const trials = [
    ...(mounted?.container.querySelectorAll<HTMLDetailsElement>("details") ?? []),
  ].find(
    (each) => each.querySelector("summary")?.textContent.startsWith("What worked when") === true,
  );
  expect(trials?.open).toBe(false);
  expect(trials?.textContent).toContain("NVIDIA NVENC: did not work: Cannot load libcuda.so.1");
  const verdict = trials?.parentElement?.querySelector("p");
  expect(verdict?.closest("details")).toBeNull();
  expect(verdict?.textContent).toContain("Video is encoded on the GPU");
});

it("the System page has a section of what the server and each node used of their machines", async () => {
  const text = await shown(connected);
  const headings = [...(mounted?.container.querySelectorAll("h2") ?? [])].map(
    (each) => each.textContent,
  );
  expect(headings).toContain("Resource use");
  expect(text).toContain("Nothing is measured yet");
});

it("the System page has the house's network, on a server that keeps its settings (D462 §2)", async () => {
  const home = { httpsPort: 8444, webrtcPort: 8444, router: "" };
  await shown(connected, [
    200,
    { kept: home, running: home, fellBack: [], pending: false, appliedBy: "restart" },
  ]);
  const headings = (): string[] =>
    [...(mounted?.container.querySelectorAll("h2") ?? [])].map((each) => each.textContent);
  await settleUntil(() => headings().includes("The house's network"));
  expect(headings()).toContain("The house's network");
});

it("the System page says whether each machine runs FFmpeg in its sandbox (D112)", async () => {
  const text = await shown(connected);
  expect(text).toContain("local: FFmpeg runs without part of its sandbox");
  expect(text).toContain(
    "seccomp (which system calls FFmpeg may make) needs a kernel built with seccomp filtering",
  );
});

it("the System page answers whether a machine sees its GPU, may open it, and encodes on it (D225)", async () => {
  const text = await shown(connected);
  expect(text).toContain(
    "Video is encoded on the GPU, with VAAPI on the Intel card (i915, renderD128).",
  );
  expect(text).toContain(
    "/dev/dri/renderD128 (driver i915) — Orpheum on this machine may open it.",
  );
  expect(text).toContain("What worked when Orpheum started on this machine");
  expect(text).toContain("NVIDIA NVENC: did not work: Cannot load libcuda.so.1");
  expect(text).toContain("1.5 TB free of 4 TB");
  expect(text).toContain("persistent.db");
  expect(text).toContain("encodes use h264_vaapi");
});

it("the System page names a machine that encodes on an AMD card through VAAPI (D332)", async () => {
  const text = await shown({
    ...connected,
    hardware: {
      gpus: [{ devicePath: "/dev/dri/renderD128", driver: "amdgpu" }],
      trials: [
        { encoder: "h264_nvenc", failure: "Cannot load libcuda.so.1" },
        { encoder: "h264_vaapi" },
      ],
      chosenEncoder: "h264_vaapi",
      chosenCard: "/dev/dri/renderD128",
      isTooSlowToConvert: false,
    },
  });
  expect(text).toContain(
    "Video is encoded on the GPU, with VAAPI on the AMD card (amdgpu, renderD128).",
  );
  expect(text).toContain("VAAPI: works");
});

/** The System page's text for a machine whose VAAPI encodes on one card, as the machine found it. */
function shownEncodingOn(gpu: { devicePath: string; driver?: string }): Promise<string> {
  return shown({
    ...connected,
    hardware: {
      gpus: [gpu],
      trials: [{ encoder: "h264_vaapi", card: gpu.devicePath }],
      chosenEncoder: "h264_vaapi",
      chosenCard: gpu.devicePath,
      isTooSlowToConvert: false,
    },
  });
}

it("the System page names the card VAAPI encodes on by its driver where the driver names no maker", async () => {
  const text = await shownEncodingOn({ devicePath: "/dev/dri/renderD129", driver: "virtio_gpu" });
  expect(text).toContain("with VAAPI on the card renderD129 (driver virtio_gpu).");
});

it("the System page names the card VAAPI encodes on alone where its driver is not known", async () => {
  const text = await shownEncodingOn({ devicePath: "/dev/dri/renderD129" });
  expect(text).toContain("with VAAPI on renderD129.");
});

it("the System page warns when a machine has a GPU but encodes on the processor", async () => {
  const text = await shown({
    ...connected,
    hardware: {
      gpus: [
        { devicePath: "/dev/dri/renderD128", driver: "i915", noAccessReason: "permission denied" },
      ],
      trials: [{ encoder: "h264_vaapi", failure: "Failed to initialise VAAPI" }],
      chosenEncoder: "x264",
      isTooSlowToConvert: false,
    },
  });
  expect(text).toContain("This machine has a GPU, but no hardware encoder works on it");
  expect(text).toContain("Orpheum on this machine may not open it: permission denied");
  // The GPU's, and none for the sandbox's part the kernel lacks, which is a note (D454 §1).
  expect(mounted?.container.querySelectorAll('[role="alert"]').length).toBe(1);
});

it("the System page says the card named for VAAPI failed, and each card's trial (D599 §2)", async () => {
  const text = await shown({
    ...connected,
    hardware: {
      gpus: [
        { devicePath: "/dev/dri/renderD128", driver: "amdgpu" },
        { devicePath: "/dev/dri/renderD129", driver: "i915" },
      ],
      trials: [
        { encoder: "h264_vaapi", card: "/dev/dri/renderD128" },
        { encoder: "h264_vaapi", card: "/dev/dri/renderD129", failure: "No VA display found" },
      ],
      chosenEncoder: "x264",
      cardChosenBy: "/dev/dri/renderD129",
      namedCard: "/dev/dri/renderD129",
      isTooSlowToConvert: false,
    },
  });
  expect(text).toContain(
    "The card chosen for VAAPI, /dev/dri/renderD129, did not work, so video is encoded on the processor",
  );
  expect(text).not.toContain("no hardware encoder works on it");
  expect(text).toContain("VAAPI on /dev/dri/renderD128: works");
  expect(text).toContain("VAAPI on /dev/dri/renderD129: did not work: No VA display found");
});

it("the System page says how fast a machine converts (D457)", async () => {
  const fast = await shown({
    ...connected,
    hardware: {
      gpus: [],
      trials: [],
      chosenEncoder: "x264",
      encodeSpeedPercent: 450,
      isTooSlowToConvert: false,
    },
  });
  expect(fast).toContain("It converts video at 450% of the speed it plays.");
  expect(fast).not.toContain("too slow to convert");
});

it("the System page says what to do where a machine sees no GPU: a beta tester's page said only that none was found (the owner, 2026-12-02)", async () => {
  const page = await shown({
    ...connected,
    hardware: { gpus: [], trials: [], chosenEncoder: "x264", isTooSlowToConvert: false },
  });
  expect(page).toContain(
    "No GPU device. If this machine has a GPU, it has not been handed to Orpheum.",
  );
  const guide = [...(mounted?.container.querySelectorAll("a") ?? [])].find(
    (link) => link.textContent === "How to hand it over",
  );
  expect(guide?.getAttribute("href")).toBe(
    "https://github.com/kstenerud/orpheum/blob/main/docs/users/install.md#hardware-encoding",
  );
});

it("the System page warns when a machine is too slow to convert a film as it plays (D457)", async () => {
  const slow = await shown({
    ...connected,
    hardware: {
      gpus: [],
      trials: [],
      chosenEncoder: "x264",
      encodeSpeedPercent: 60,
      isTooSlowToConvert: true,
    },
  });
  expect(slow).toContain("It converts video at 60% of the speed it plays.");
  expect(slow).toContain("That is too slow to convert a film while it plays");
  expect(slow).toContain("told this server can't convert it fast enough");
  expect(mounted?.container.querySelectorAll(".needs-fixing output").length).toBe(1);
});

it("the System page shows each machine's build and system, and warns when it is not the server's (D225)", async () => {
  const same = await shown(connected);
  expect(same).toContain("v0.3.0 from commit 0f6c5cc1a2b3");
  expect(same).toContain("Debian GNU/Linux 13 (trixie)");
  expect(same).toContain("Codenametrixie");
  expect(same).toContain("Kernel6.12.107");
  expect(same).not.toContain("runs a different Orpheum build");
  mounted?.unmount();
  const other = await shown({
    ...connected,
    build: {
      name: "dev-0f6c5cc1a2b3-modified",
      version: "dev",
      commit: "0f6c5cc1a2b3",
      hasUncommittedChanges: true,
    },
    isServersBuild: false,
  });
  expect(other).toContain("This machine runs a different Orpheum build from the server's.");
  // A standing notice of how the machine is, not a failure of anything done: told politely.
  expect(mounted?.container.querySelector(".needs-fixing output")?.textContent).toContain(
    "a different Orpheum build",
  );
  expect(other).toContain("(built with uncommitted changes)");
});

it("the System page says a machine that stopped answering is silent, and when it was last heard (D231 §11)", async () => {
  const silent = await shown({
    name: "local",
    connection: "silent",
    isConnected: false,
    isServersBuild: false,
    uid: 0,
    gid: 0,
    lastHeardAtMs: 1_790_000_000_000,
    confinement: [],
    disks: [],
    devices: [],
    stuck: [],
  });
  expect(silent).toContain("Not answering. Last heard from at");
  // Where to look when it stops as it starts (N2); a kernel without Landlock or seccomp locks it
  // instead, shown by NodeUnconfinedLeave (D450 §1).
  expect(silent).toContain(
    "If it stops each time it starts, its log says why. See Setting up a server: problems seen",
  );
  expect(silent).not.toContain("FFmpeg runs");
  mounted?.unmount();
  const awaiting = await shown({
    name: "attic",
    connection: "awaitingHello",
    isConnected: false,
    isServersBuild: false,
    uid: 0,
    gid: 0,
    confinement: [],
    disks: [],
    devices: [],
    stuck: [],
  });
  expect(awaiting).toContain("Not heard from since the server started.");
});

it("the System page shows a locked machine's leave to run unconfined, not that it is not connected (D450 §1)", async () => {
  const locked = await shown({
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
  });
  expect(locked).toContain("This machine is locked");
  expect(locked).toContain("Run without confinement…");
  expect(locked).not.toContain("If it stops each time it starts, its log says why.");
});

it("the System page says a machine on another version of Orpheum needs updating (D233 §9)", async () => {
  const older = await shown({
    name: "attic",
    connection: "needsUpdate",
    isConnected: false,
    isServersBuild: false,
    uid: 0,
    gid: 0,
    confinement: [],
    disks: [],
    devices: [],
    stuck: [],
  });
  expect(older).toContain("The media machine needs updating");
  expect(older).not.toContain("Not heard from since the server started.");
});

it("the System page says what is not answering, each outside service's limits and state left to Settings (D231 §12, D836)", async () => {
  const down = {
    destination: "tmdbApi",
    name: "TMDB",
    reason: "unreachable",
    downAtMs: 1_790_000_000_000,
    nextCheckAtMs: 1_790_000_480_000,
    isChecking: false,
  };
  mounted = await mount(
    withServices(
      <System />,
      servedBy({
        "GET /backups": noBackups,
        "GET /problem-reports": [200, { reports: [] }],
        "GET /system/resource-use": noResourceUse,
        "GET /config/unused": [200, { unusedSettings: [] }],
        "GET /filing-reports": [200, { reports: [] }],
        "GET /system/discovery": noDiscovery,
        "GET /system/network": noNetworkSettings,
        "GET /system": [
          200,
          {
            ...report(connected),
            destinations: [down],
            providers: [
              {
                name: "TMDB",
                destination: "tmdbApi",
                ratePerSecond: 40,
                backgroundRatePerSecond: 32,
                credentials: "accepted",
                down,
              },
              {
                name: "OpenSubtitles",
                destination: "opensubtitles",
                ratePerSecond: 5,
                backgroundRatePerSecond: 4,
                credentials: "missing",
                quota: {
                  remaining: 12,
                  allowed: 20,
                  reservedForUsersPercent: 25,
                  reservedForUsers: 5,
                },
              },
            ],
          },
        ],
      }),
    ),
  );
  const text = mounted.container.textContent;
  expect(text).toMatch(/Not answering.*Waiting for TMDB: unreachable since .+, next check/u);
  // Each service's limits, login and count are Settings' Services' now (the plan's answer 2.4).
  expect(mounted.container.querySelector("#system-outside")).toBeNull();
  expect(text).not.toContain("times a second");
  expect(text).not.toContain("left today");
});

it("the System page says when the public name's certificate expires, or that there is none yet (D243 §6)", async () => {
  const withCertificate = async (expiresAtMs?: number): Promise<string> => {
    const shownReport = report(connected);
    shownReport.server.certificate =
      expiresAtMs === undefined
        ? { name: "media.orpheum-app.com" }
        : { name: "media.orpheum-app.com", expiresAtMs };
    mounted = await mount(
      withServices(
        <System />,
        servedBy({
          "GET /system": [200, shownReport],
          "GET /backups": noBackups,
          "GET /problem-reports": [200, { reports: [] }],
          "GET /system/resource-use": noResourceUse,
          "GET /config/unused": [200, { unusedSettings: [] }],
          "GET /filing-reports": [200, { reports: [] }],
          "GET /system/discovery": noDiscovery,
          "GET /system/network": noNetworkSettings,
        }),
      ),
    );
    return mounted.container.textContent;
  };
  const obtained = await withCertificate(1_797_000_000_000);
  expect(obtained).toContain("The certificate for media.orpheum-app.com");
  expect(obtained).toContain("it is renewed a month before.");
  mounted?.unmount();
  expect(await withCertificate()).toContain("Not obtained yet");
});

it("the System page's first read carries what its sections read, so it asks for nothing more (the client-server audit's finding 10)", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <System />,
      servedBy(
        {
          "GET /system": systemPage,
          "GET /system/discovery": noDiscovery,
        },
        heard,
      ),
    ),
  );
  await settleUntil(() => mounted?.container.textContent.includes("kept-backups") === true);
  const headings = [...mounted.container.querySelectorAll("h2")].map((each) => each.textContent);
  expect(headings).toContain("The house's network");
  expect(headings).toContain("Resource use");
  // Nor does it show what anyone plays, nor read it (D643 §2).
  expect(headings).not.toContain("Now playing");
  expect(heard.map((each) => `${each.methodAndPath}${each.query ?? ""}`)).toEqual([
    "GET /system?sections=true",
  ]);
});

/** GET /system: the System page's first read, sections=true, carries what its sections read. */
function systemPage(query: URLSearchParams): Answer {
  const home = { httpsPort: 8444, webrtcPort: 8444, router: "" };
  return query.get("sections") === "true"
    ? [
        200,
        {
          ...report(connected),
          sections: {
            resourceUse: noResourceUse[1],
            backups: { directory: "/srv/orpheum/kept-backups", backups: [] },
            unusedSettings: { unusedSettings: [] },
            filingReports: { reports: [] },
            problemReports: { reports: [] },
            network: {
              kept: home,
              running: home,
              fellBack: [],
              pending: false,
              appliedBy: "restart",
            },
          },
        },
      ]
    : [200, report(connected)];
}
