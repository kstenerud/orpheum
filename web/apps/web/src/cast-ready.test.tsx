// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CastReady } from "./cast-ready.tsx";
import { LiveProvider } from "./live.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  servedBy,
  type Heard,
  type Mounted,
  pressToStartTheCast,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { liveAndSession } from "./test-together.ts";

/** A cast handed to this device with nothing playing: ready, from the Pixel (D364 §5). */
const ready = {
  castId: 5,
  membershipCredential: "cast",
  fileId: 0,
  itemName: "",
  fromDeviceId: 2,
  fromDeviceName: "Pixel",
};

/** A key pressed on the page, as a remote's or a keyboard's. */
function press(key: string): void {
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
}

/** Stop casting here's confirm, while it is open (D822). */
function stopQuestion(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="alertdialog"]');
}

describe("a cast's receiver between videos (D364 §5, §9, §10)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** The ready page of a receiver that said Use to a cast with nothing playing, handed as given. */
  async function readyPage(
    heard: Heard[],
    handed: Readonly<Record<string, unknown>> = ready,
  ): Promise<{
    readonly services: ReturnType<typeof servedBy>;
    readonly sockets: ReturnType<typeof liveAndSession>;
  }> {
    const services = servedBy(
      {
        "POST /me/casts/5/accept": [200, { castId: 5 }],
        "POST /me/casts/5/end": [200, { positionMs: 0, isPlaying: false }],
        "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
        "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withInputLayer(
        <LiveProvider>
          <CastReady />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    await sockets.session.accept();
    return { services, sockets };
  }

  it("follows its person's Watch Together session as just another follower, where the cast hands it their guest's part (D371 §4)", async () => {
    const heard: Heard[] = [];
    const { sockets } = await readyPage(heard, {
      ...ready,
      togetherCredential: "guest",
      isTogetherFollower: true,
    });
    await sockets.session.acceptEach();
    expect(sockets.session.heard).toContainEqual(
      expect.objectContaining({ type: "hello", credential: "guest", role: "video" }),
    );
    await sockets.session.say({
      type: "welcome",
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      memberId: 4,
      deviceId: 9,
      isHost: false,
      group: { state: "playing", positionMs: 61_000, rate: 1, fileId: 7 },
      roster: [],
    });
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/playback");
    expect(mounted?.container.textContent).toContain("Metropolis");
    expect(mounted?.container.textContent).not.toContain("Ready, controlled from Pixel");
  });

  it("says nothing of who controls the group's film it follows, a guest's line kept from the receiver (D774 §7)", async () => {
    const { sockets } = await readyPage([], {
      ...ready,
      togetherCredential: "guest",
      isTogetherFollower: true,
    });
    await sockets.session.acceptEach();
    await sockets.session.say({
      type: "welcome",
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      memberId: 4,
      deviceId: 9,
      isHost: false,
      group: { state: "paused", positionMs: 61_000, rate: 1, fileId: 7 },
      roster: [],
    });
    expect(mounted?.container.querySelector("video")).not.toBeNull();
    expect(mounted?.container.querySelector(".player-overlay")).not.toBeNull();
    expect(mounted?.container.textContent).not.toContain(
      "The host controls the film for everyone.",
    );
  });

  it("says it is ready, controlled from the sender, holding no player", async () => {
    const { sockets } = await readyPage([]);
    expect(mounted?.container.textContent).toContain("Ready, controlled from Pixel");
    expect(mounted?.container.querySelector("video")).toBeNull();
    expect(sockets.session.heard[0]).toMatchObject({ credential: "cast", role: "panel" });
  });

  // The torture walk, 2026-12-28: a phone's press took a cast with nothing on, and its sender's row
  // said Waiting for OK on it as long as it stood ready, its page's one connection saying again, as
  // the ready page held it and at each connection after, the waitingForOK its press had said.
  it("tells the cast's session it runs, never that it waits for its OK, once its press took it (D555 §4)", async () => {
    const { sockets } = await readyPage([]);
    await sockets.session.say({
      type: "welcome",
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      memberId: 4,
      deviceId: 9,
      isHost: false,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 0 },
      roster: [],
    });
    const heard = sockets.session.heard;
    const lastHello = heard.findLastIndex((each) => each["type"] === "hello");
    const told = heard.slice(lastHello).filter((each) => each["type"] === "castState");
    expect(told.map((each) => each["castState"])).toEqual(["running"]);
  });

  // The owner, 2026-11-07 (the 11-20 batch, finding and answer 4): with nothing playing only Escape
  // left full screen, and it ended the cast; neither leaving full screen nor any press here ends it.
  it("leaves full screen by its ⤢ and goes back into it, ending nothing, nor at Escape or full screen left", async () => {
    const heard: Heard[] = [];
    const { services } = await readyPage(heard);
    const exitFullscreen = vi.fn(() => Promise.resolve());
    const requestFullscreen = vi.fn(() => Promise.resolve());
    let shown: Element | null = document.documentElement;
    Object.defineProperty(document, "fullscreenElement", { get: () => shown, configurable: true });
    Object.defineProperty(document, "exitFullscreen", {
      value: exitFullscreen,
      configurable: true,
    });
    document.documentElement.requestFullscreen = requestFullscreen;
    try {
      act(() => {
        document.dispatchEvent(new Event("fullscreenchange"));
      });
      await click(buttonNamed(document.body, "Leave full screen"));
      expect(exitFullscreen).toHaveBeenCalledOnce();
      shown = null;
      act(() => {
        document.dispatchEvent(new Event("fullscreenchange"));
      });
      press("Escape");
      await click(buttonNamed(document.body, "Full screen"));
      expect(requestFullscreen).toHaveBeenCalledOnce();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(heard.filter((each) => each.methodAndPath === "POST /me/casts/5/end")).toEqual([]);
      expect(services.navigation.route()).not.toEqual({ screen: "home" });
      expect(mounted?.container.textContent).toContain("Ready, controlled from Pixel");
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
      Reflect.deleteProperty(document, "exitFullscreen");
      Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    }
  });

  it("stays as the cast's own session is let go for the Watch Together part it moved to, no end of the cast (D555 §2)", async () => {
    const { services, sockets } = await readyPage([]);
    await sockets.session.say({ type: "ended", reason: "castMoved" });
    expect(services.navigation.route()).not.toEqual({ screen: "home" });
  });

  it("goes to its home page as the sender stops casting (D384 §1)", async () => {
    const { services, sockets } = await readyPage([]);
    await sockets.session.say({ type: "ended", reason: "stopped" });
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });

  it("ends the cast by its own Stop casting here, as taken back, going home as the cast ends (D446 §1)", async () => {
    const heard: Heard[] = [];
    const { services, sockets } = await readyPage(heard);
    await click(buttonWithText(document.body, "Stop casting here"));
    // Asked first (D822): its confirm's Stop casting here ends it.
    await click(buttonWithText(stopQuestion() ?? document.body, "Stop casting here"));
    const ended = heard.filter((each) => each.methodAndPath === "POST /me/casts/5/end");
    expect(ended.map((each) => each.body)).toEqual([{ reason: "takenBack" }]);
    await sockets.session.say({ type: "ended", reason: "takenBack" });
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });

  it("confirms Stop casting here by a button in the irreversible red (D822; the owner, 2026-12-24)", async () => {
    await readyPage([]);
    await click(buttonWithText(document.body, "Stop casting here"));
    const asked = stopQuestion() ?? document.body;
    expect(buttonWithText(asked, "Stop casting here")?.className).toBe("irreversible");
  });

  it("asks before Stop casting here ends the cast, focus on Cancel, which ends nothing (D822)", async () => {
    const heard: Heard[] = [];
    await readyPage(heard);
    await click(buttonWithText(document.body, "Stop casting here"));
    expect(stopQuestion()?.textContent).toContain("Stop casting here?");
    expect(stopQuestion()?.textContent).toContain(
      "The film stops playing here, and goes back to the device that cast it, where it stood.",
    );
    expect(document.activeElement?.textContent).toBe("Cancel");
    // Back and Escape close every confirm alike: confirm-button.browser.test.tsx backs out by each.
    await click(buttonWithText(stopQuestion() ?? document.body, "Cancel"));
    expect(stopQuestion()).toBeNull();
    expect(heard.some((each) => each.methodAndPath === "POST /me/casts/5/end")).toBe(false);
  });

  it("has focus arrive on its ⤢, never on Stop casting here at its top (D446 §3)", async () => {
    await readyPage([]);
    const stop = buttonWithText(document.body, "Stop casting here");
    expect(stop?.closest("[data-focus-start]")).toBeNull();
    expect(stop?.hasAttribute("data-dangerous-action")).toBe(true);
    const arrival = document.body.querySelector('[data-focus-start="arrival"]');
    expect(arrival?.contains(buttonNamed(document.body, "Full screen") ?? null)).toBe(true);
  });

  it("says it is not being cast to without a cast waiting ready", async () => {
    mounted = await mount(withInputLayer(<CastReady />, servedBy({})));
    expect(mounted.container.textContent).toContain("This device is not being cast to.");
  });
});
