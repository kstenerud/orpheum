// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buttonWithText,
  click,
  mount,
  politeNotices,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { HowToUpdate, HowToUpdateView } from "./update-page.tsx";
import type { Update } from "./update-read.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const command = "docker run --rm ghcr.io/kstenerud/orpheum:v0.3.4 install-script | sh";
const latest: Update = { version: "v0.3.3", checkedAtMs: 1_793_000_000_000 };
const newer: Update = {
  version: "v0.3.3",
  latest: "v0.3.4",
  command,
  checkedAtMs: 1_793_000_360_000,
};

async function mountView(update: Update): Promise<HTMLElement> {
  mounted = await mount(withServices(<HowToUpdateView update={update} />));
  return mounted.container;
}

const codes = (container: HTMLElement): (string | null)[] =>
  [...container.querySelectorAll("pre code")].map((each) => each.textContent);

/** What the page's Backups part reads: no backup yet, and nothing needing the admin. */
const backupsPart = {
  "GET /backups": [200, { directory: "/srv/orpheum/backups", backups: [] }],
  "GET /needs-attention": [
    200,
    {
      rootCount: 0,
      diskCount: 0,
      waitingRootCount: 0,
      unreadCount: 0,
      matchCount: 0,
      seriesReadWronglyCount: 0,
      filmsWithoutSoundCount: 0,
      unknownFailureAlertCount: 0,
    },
  ],
} as const;

// D835 §3, K47: Updates and backups, its Updates part first with the update check's switch in it,
// then Backups; a page arrived at the Backups part has focus start on Back up now (K11).
describe("Updates and backups", () => {
  it("is headed Updates and backups, the switch in the Updates part, the Backups part after it", async () => {
    mounted = await mount(
      withServices(
        <HowToUpdate />,
        servedBy({
          ...backupsPart,
          "GET /config": [200, { settings: [] }],
          "GET /system/update": [200, latest],
        }),
      ),
    );
    const shown = mounted.container;
    await settleUntil(() => buttonWithText(shown, "Back up now") !== undefined);
    expect(shown.querySelector("h1")?.textContent).toBe("Updates and backups");
    expect([...shown.querySelectorAll("h2")].map((each) => each.textContent)).toEqual([
      "Updates",
      "Backups",
    ]);
    const updates = shown.querySelector("h2")?.closest("section");
    expect(updates?.textContent).toContain("Check now");
    expect(updates?.textContent).not.toContain("Back up now");
    expect(buttonWithText(shown, "Back up now")?.hasAttribute("data-focus-start")).toBe(false);
  });

  it("starts focus on Back up now when the address names the Backups part", async () => {
    mounted = await mount(
      withServices(
        <HowToUpdate part="backups" />,
        servedBy({
          ...backupsPart,
          "GET /config": [200, { settings: [] }],
          "GET /system/update": [200, latest],
        }),
      ),
    );
    const shown = mounted.container;
    await settleUntil(() => buttonWithText(shown, "Back up now") !== undefined);
    expect(buttonWithText(shown, "Back up now")?.getAttribute("data-focus-start")).toBe("arrival");
  });
});

// D462 §8, §10.9: the page's Check now has the server read the release record at once and shows
// what it found; one sooner than a minute after the last is told so; a failed reading says when one
// last succeeded.
describe("Check now", () => {
  it("shows what the server found", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <HowToUpdate />,
        servedBy(
          {
            ...backupsPart,
            "GET /config": [200, { settings: [] }],
            "GET /system/update": [200, latest],
            "POST /system/update/check": [200, newer],
          },
          heard,
        ),
      ),
    );
    const shown = mounted;
    await settleUntil(() => buttonWithText(shown.container, "Check now") !== undefined);
    expect(shown.container.textContent).toContain("It is the latest version");
    await click(buttonWithText(shown.container, "Check now"));
    await settleUntil(() => shown.container.textContent.includes("v0.3.4 is available."));
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /system/update/check");
    expect(shown.container.textContent).toContain("Checked ");
  });

  it("says a check sooner than a minute after the last waits, and a server with none has nothing to check", async () => {
    for (const [answer, said] of [
      [
        [429, { error: { code: "rateLimited", message: "checked just now" } }],
        "It was checked under a minute ago. Try again in a minute.",
      ],
      [
        [409, { error: { code: "conflict", message: "no release checker" } }],
        "This server reads no release record, so there is nothing to check.",
      ],
    ] as const) {
      mounted = await mount(
        withServices(
          <HowToUpdate />,
          servedBy({
            ...backupsPart,
            "GET /config": [200, { settings: [] }],
            "GET /system/update": [200, latest],
            "POST /system/update/check": answer,
          }),
        ),
      );
      const shown = mounted;
      await settleUntil(() => buttonWithText(shown.container, "Check now") !== undefined);
      await click(buttonWithText(shown.container, "Check now"));
      await settleUntil(() => shown.container.querySelector('[role="alert"]') !== null);
      expect(shown.container.querySelector('[role="alert"]')?.textContent).toBe(said);
      mounted.unmount();
      mounted = undefined;
    }
  });

  it("says a reading that failed, and when one last succeeded", async () => {
    const container = await mountView({ ...latest, problem: "no discovery answered." });
    expect(container.textContent).toContain(
      "The last check for updates failed: no discovery answered. The last one that succeeded was ",
    );
    mounted?.unmount();
    const never = await mountView({
      version: "v0.3.3",
      checkedAtMs: 0,
      problem: "no discovery answered",
    });
    expect(never.textContent).toContain("None has succeeded yet.");
  });

  it("is not offered on a development build, which hears of no updates", async () => {
    mounted = await mount(
      withServices(
        <HowToUpdate />,
        servedBy({
          ...backupsPart,
          "GET /config": [200, { settings: [] }],
          "GET /system/update": [200, { version: "dev", checkedAtMs: 0 }],
        }),
      ),
    );
    const shown = mounted;
    await settleUntil(() => shown.container.textContent.includes("development build"));
    expect(buttonWithText(shown.container, "Check now")).toBeUndefined();
  });
});

// D462 §3, §9, §10.1, §10.4: each way's own steps, Synology's Stop then Build with what to do while the
// old version still runs, and before an update, that it may bring a new file to paste after it.
describe("the steps of each way", () => {
  it("gives Synology's Stop then Build, and Image › Update while the old version still runs", async () => {
    const container = await mountView({ ...newer, installRoute: "synology" });
    expect(container.textContent).toContain(
      "under Project: select orpheum, press Stop, then Build.",
    );
    expect(container.textContent).toContain(
      "if this page still says the server runs v0.3.3 after that, Container Manager kept the old image: under Image, select orpheum, press Update, then Build the project again.",
    );
    expect(codes(container)).toEqual([]);
    expect(container.textContent).not.toContain("press Pull, then Up.");
  });

  it("gives Portainer, CasaOS, a household's own file and a Mac's the docker compose command, and Windows's as two lines", async () => {
    for (const installRoute of ["portainer", "casaos", "docker", "mac", "windows"] as const) {
      const container = await mountView({ ...newer, installRoute });
      // Windows PowerShell 5.1 does not read &&, so Windows's are two lines, one after the other (D594).
      expect(codes(container)).toEqual([
        installRoute === "windows"
          ? "docker compose pull\ndocker compose up -d"
          : "docker compose pull && docker compose up -d",
      ]);
      expect(container.textContent.includes("one after the other")).toBe(
        installRoute === "windows",
      );
      expect(container.textContent).not.toContain("Container Manager");
      mounted?.unmount();
      mounted = undefined;
    }
  });

  it("says before a compose file's update that it may bring a new file, but not on the script's way", async () => {
    const omv = await mountView({ ...newer, installRoute: "omv" });
    expect(omv.textContent).toContain("The update may bring a new compose file.");
    mounted?.unmount();
    const script = await mountView({ ...newer, installRoute: "script" });
    expect(script.textContent).not.toContain("new compose file");
  });

  it("gives every way's steps while the server does not know its own, Synology's among them", async () => {
    const container = await mountView(newer);
    expect(container.textContent).toContain("press Pull, then Up.");
    expect(container.textContent).toContain("press Stop, then Build.");
    expect(codes(container)).toEqual([
      command,
      `${command} -s -- --dir /srv/orpheum`,
      "docker compose pull && docker compose up -d",
    ]);
  });

  // The owner, 2026-11-17: the step said in words where --dir goes; it shows the command with it.
  it("gives the script's command, and the same with --dir for a server in another folder", async () => {
    const container = await mountView({ ...newer, installRoute: "script" });
    expect(container.textContent).toContain(
      "add -s -- --dir and that folder after sh. For a server in /srv/orpheum:",
    );
    expect(codes(container)).toEqual([command, `${command} -s -- --dir /srv/orpheum`]);
  });

  // The owner, 2026-11-17: a server that knows its folder gives the command exact, with no step to
  // change it.
  it("gives a server that knows its folder the command as the server says it, and no step to name one", async () => {
    const exact = `${command} -s -- --dir '/volume1/my server'`;
    const container = await mountView({
      ...newer,
      command: exact,
      installDirectory: "/volume1/my server",
      installRoute: "script",
    });
    expect(codes(container)).toEqual([exact]);
    expect(container.textContent).not.toContain("--dir and that folder");
  });
});

// D462 §10.7: a compose file pinning a version, which the NAS's update keeps pulling, is said with
// how to follow the releases again.
describe("a pinned version", () => {
  it("is said, with ORPHEUM_TAG to change, or on Synology the image lines", async () => {
    const omv = await mountView({ ...latest, installRoute: "omv", pinnedTag: "v0.3.2" });
    expect(omv.textContent).toContain(
      "Your compose file pins version v0.3.2 in place of latest, so pulling takes nothing newer. To follow each release again, set ORPHEUM_TAG to latest, then update.",
    );
    // How the install stands as the page opens, not a failure of anything done: told politely.
    expect(politeNotices(omv).join(" ")).toContain("Your compose file pins version v0.3.2");
    expect(omv.querySelector('[role="alert"]')).toBeNull();
    mounted?.unmount();
    const synology = await mountView({ ...latest, installRoute: "synology", pinnedTag: "v0.3.2" });
    expect(synology.textContent).toContain(
      "put latest back in place of v0.3.2 wherever the file has it, its image lines and the line after --image-tag",
    );
    mounted?.unmount();
    expect((await mountView(latest)).textContent).not.toContain("pins version");
  });
});

// security-updates.md: a version lacking a security fix is said with the version that has it, as
// how the server stands when the page opens, told politely rather than as an alert.
describe("a security fix the version lacks", () => {
  it("is said politely, with the version that has it", async () => {
    const shown = await mountView({
      ...latest,
      security: { fixedIn: "v0.3.4", summary: "A file name could reach the shell." },
    });
    expect(politeNotices(shown)).toEqual([
      "Your version lacks a security fix, which v0.3.4 has: A file name could reach the shell.",
    ]);
    expect(shown.querySelector('[role="alert"]')).toBeNull();
  });
});

// D586 §4, §8: a release the discovery cannot serve yet is said as waiting on it, with nothing to
// install: on the suggested service the project updates it; on a household's own, its admin does.
describe("a release held back until the discovery is updated", () => {
  const heldBack = {
    version: "v0.4.0",
    needs: ["discovery-core=2"],
    issuer: "https://discovery.example",
    isSuggested: true,
  };
  it("says the suggested service is the project's to update, and offers no command", async () => {
    const shown = await mountView({ ...latest, heldBack });
    expect(shown.textContent).toContain(
      "v0.4.0 is out, but discovery.example must be upgraded first. The Orpheum project does that, and this clears by itself once it has.",
    );
    expect(shown.textContent).not.toContain("is available");
    expect(codes(shown)).toEqual([]);
  });
  it("says a household's own discovery is updated first, then this server", async () => {
    const shown = await mountView({
      ...latest,
      heldBack: { ...heldBack, issuer: "https://home.example:8443", isSuggested: false },
    });
    expect(shown.textContent).toContain(
      "v0.4.0 is out, but it needs a newer discovery server than home.example:8443 runs. Update the discovery server on its own machine first, then update this server.",
    );
    expect(codes(shown)).toEqual([]);
  });
});

// D462 §4, §10.5: a newer compose file is handed over filled in, with Copy, the step that takes it on
// the server's way, and to keep a copy of the old one.
describe("a newer compose file", () => {
  const filled = "services:\n  orpheum-core:\n    # Yours\n    user: 1030:100\n";
  const withFile = (installRoute: Update["installRoute"]): Update => ({
    ...latest,
    ...(installRoute === undefined ? {} : { installRoute }),
    composeFile: {
      version: 1,
      newest: 2,
      brings: ["Subtitles from the media folders."],
      file: filled,
    },
  });

  it("is handed over filled in, to copy, with the step and the copy of the old one to keep", async () => {
    const writes: string[] = [];
    vi.stubGlobal("isSecureContext", true);
    vi.spyOn(globalThis.navigator.clipboard, "writeText").mockImplementation((text: string) =>
      Promise.resolve(void writes.push(text)),
    );
    const container = await mountView(withFile("synology"));
    expect(codes(container)).toEqual([filled]);
    expect(container.textContent).toContain("Keep a copy of your old compose file first");
    expect(container.textContent).toContain(
      "under Project: stop orpheum, open its YAML, paste this over it, save, then press Build.",
    );
    await click(buttonWithText(container, "Copy"));
    expect(writes).toEqual([filled]);
    expect(container.textContent).toContain("Copied.");
  });

  it("names the step of each way", async () => {
    expect((await mountView(withFile("omv"))).textContent).toContain(
      "edit the server's file, paste this over it, save, then press Up.",
    );
    mounted?.unmount();
    expect((await mountView(withFile("docker"))).textContent).toContain(
      "Paste this over your compose file, then, in its folder, run docker compose up -d.",
    );
  });

  it("says a copy the browser refused, the file still there to select", async () => {
    vi.stubGlobal("isSecureContext", false);
    const container = await mountView(withFile("omv"));
    await click(buttonWithText(container, "Copy"));
    await settleUntil(() => container.textContent.includes("would not copy it"));
    expect(codes(container)).toEqual([filled]);
  });
});
