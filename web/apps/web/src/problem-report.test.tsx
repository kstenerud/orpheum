// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { reportFailure } from "@orpheum/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import { deviceFacts } from "./device-facts.ts";
import { playbackNow } from "./reported-playback.ts";
import {
  bodyField,
  buttonNamed,
  buttonWithText,
  click,
  enter,
  mount,
  refusal,
  servedBy,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.restoreAllMocks();
});

/** The shell, signed in as karl unless signedIn is false, its server answering answers. */
async function shell(answers: Answers, heard: Heard[], isSignedIn = true): Promise<Mounted> {
  mounted = await mount(
    withServices(
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={() => undefined}
        signedInAs={isSignedIn ? { name: "karl", deviceName: "Laptop" } : undefined}
      >
        <p>screen</p>
      </AppShell>,
      servedBy({ "GET /libraries": [200, { libraries: [] }], ...answers }, heard),
    ),
  );
  return mounted;
}

/** A sent fact's name, or undefined for something that is not one. */
function factName(fact: unknown): unknown {
  return typeof fact === "object" && fact !== null ? Reflect.get(fact, "name") : undefined;
}

/** The report's dialog, once open. */
function dialogOf(on: Mounted): HTMLElement | null {
  return on.container.querySelector<HTMLElement>('dialog[aria-label="Report a problem"]');
}

/** The row named name of the open Account menu. */
function accountRow(container: HTMLElement, name: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>('dialog [role="menuitem"]')].find(
    (row) => row.textContent === name,
  );
}

/** Opens the rail's Account menu, chooses Report a problem, and writes words in its dialog. */
async function reportFromTheMenu(on: Mounted, words: string): Promise<HTMLElement | null> {
  await click(buttonNamed(on.container, "Account"));
  await click(accountRow(on.container, "Report a problem"));
  const dialog = dialogOf(on);
  await enter(dialog?.querySelector("textarea"), words);
  return dialog;
}

describe("Report a problem (D524 §2)", () => {
  it("sends the person's words from the menu with the page and the device's facts, and says it went", async () => {
    const heard: Heard[] = [];
    const on = await shell({ "POST /problem-reports": [201, { id: 7 }] }, heard);
    const dialog = await reportFromTheMenu(on, "  the film stalls at the start  ");
    await click(buttonWithText(dialog ?? on.container, "Send"));
    const sent = heard.find((each) => each.methodAndPath === "POST /problem-reports");
    expect(sent).toBeDefined();
    expect(bodyField(sent!, "words")).toBe("the film stalls at the start");
    expect(bodyField(sent!, "page")).toBe("/browse?library=1");
    expect(bodyField(sent!, "playback")).toBeUndefined();
    // The device's clock, so the report says how far it is from the core's (proposals-2026-12-02 E3a).
    expect(bodyField(sent!, "deviceNowMs")).toEqual(expect.any(Number));
    const facts: unknown = bodyField(sent!, "device");
    const names = Array.isArray(facts) ? facts.map((fact: unknown) => factName(fact)) : [];
    expect(names).toEqual(expect.arrayContaining(["Screen", "Window", "Language", "Time zone"]));
    expect(dialogOf(on)?.textContent).toContain(
      "This household's admin finds it on the System page",
    );
  });

  // A report held none of the page's own errors, only the core's log of those sent to it (D590 §2).
  it("sends the page's own recent failures with their code and what failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    reportFailure(new Error("the film stopped"), "Orpheum: playback failed", {
      code: "decode",
      whatFailed: "the decoder",
    });
    const heard: Heard[] = [];
    const on = await shell({ "POST /problem-reports": [201, { id: 7 }] }, heard);
    const dialog = await reportFromTheMenu(on, "it stopped");
    await click(buttonWithText(dialog ?? on.container, "Send"));
    const sent = heard.find((each) => each.methodAndPath === "POST /problem-reports");
    expect(bodyField(sent!, "clientFailures")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: "Error: the film stopped",
          code: "decode",
          whatFailed: "the decoder",
          atMs: expect.any(Number) as unknown,
        }),
      ]),
    );
  });

  it("says why it was refused past the hour's reports, and keeps the words to send again", async () => {
    const heard: Heard[] = [];
    const on = await shell({ "POST /problem-reports": refusal(429, "rate_limited") }, heard);
    const dialog = await reportFromTheMenu(on, "no sound");
    await click(buttonWithText(dialog ?? on.container, "Send"));
    expect(dialog?.querySelector('[role="alert"]')?.textContent).toBe(
      "You have reported many problems in the last hour. Wait a while, then report again.",
    );
    expect(dialog?.querySelector("textarea")?.value).toBe("no sound");
  });

  // D538 §2 and §5: Cancel and Send at its foot, Send never disabled; sent, a StatusNote and Done.
  it("has Cancel and Send at its foot, Send never disabled, and says at the field that nothing is written", async () => {
    const heard: Heard[] = [];
    const on = await shell({ "POST /problem-reports": [201, { id: 7 }] }, heard);
    const dialog = await reportFromTheMenu(on, "   ");
    const foot = [...(dialog?.querySelectorAll(".modal-dialog__foot button") ?? [])];
    expect(foot.map((button) => button.textContent)).toEqual(["Cancel", "Send"]);
    expect(foot.some((button) => button.hasAttribute("disabled"))).toBe(false);
    await click(buttonWithText(dialog ?? on.container, "Send"));
    expect(heard.some((each) => each.methodAndPath === "POST /problem-reports")).toBe(false);
    expect(dialog?.querySelector(".field__error")?.textContent).toBe("Say what went wrong");
    expect(document.activeElement).toBe(dialog?.querySelector("textarea"));
  });

  it("once sent, says so in a StatusNote with Done alone at its foot (D538 §5)", async () => {
    const on = await shell({ "POST /problem-reports": [201, { id: 7 }] }, []);
    const dialog = await reportFromTheMenu(on, "no sound");
    await click(buttonWithText(dialog ?? on.container, "Send"));
    const sent = dialogOf(on);
    expect(sent?.querySelector("output.status-line--success")?.textContent).toContain(
      "This household's admin finds it on the System page",
    );
    expect(sent?.querySelector("textarea")).toBeNull();
    expect(
      [...(sent?.querySelectorAll(".modal-dialog__foot :is(button, [role=button])") ?? [])].map(
        (b) => b.textContent,
      ),
    ).toEqual(["Done"]);
  });

  it("is not offered to a page with no one signed in, whom the server refuses", async () => {
    const on = await shell({}, []);
    await click(buttonNamed(on.container, "Account"));
    expect(accountRow(on.container, "Report a problem")).toBeDefined();
    on.unmount();
    mounted = undefined;
    const signedOut = await shell({}, [], false);
    await click(buttonNamed(signedOut.container, "Account"));
    expect(accountRow(signedOut.container, "Report a problem")).toBeUndefined();
  });
});

describe("what a report says of the device and the player", () => {
  it("names the screen and the window by their sizes", () => {
    const facts = deviceFacts();
    expect(facts.find((fact) => fact.name === "Screen")?.value).toMatch(/^\d+×\d+$/u);
    expect(facts.find((fact) => fact.name === "Window")?.value).toBe(
      `${String(window.innerWidth)}×${String(window.innerHeight)}`,
    );
  });

  // which playback, by the number the core's log lines name it by (the owner, 2026-12-01)
  it("says which playback, where the film stands, how it plays and whether it is paused", () => {
    const video = document.createElement("video");
    video.currentTime = 90.5;
    expect(
      playbackNow({ fileId: 3, playbackId: 41 }, video, {
        delivery: "converted",
        qualityKbps: 4000,
        linkKbps: 12_000,
      }),
    ).toEqual({
      fileId: 3,
      playbackId: 41,
      positionMs: 90_500,
      quality: "converted, 4000 kb/s over 12000 kb/s",
      state: "paused",
    });
    expect(playbackNow({ fileId: 3 }, null, undefined)).toEqual({
      fileId: 3,
      positionMs: 0,
      quality: "",
      state: "",
    });
  });
});
