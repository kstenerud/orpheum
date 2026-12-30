// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { answerFreshForMs } from "./answer-freshness.ts";
import { CasteePlay } from "./play-castee.tsx";
import { castingRemote, noRungs, openedMenu, receiverSays } from "./test-castee.tsx";
import {
  buttonWithText,
  click,
  fire,
  settleAnswers,
  settleUntil,
  type Answer,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";

/** The receiver's playback, converted, as it reports it: ⚙ is drawn once it says how it plays. */
const playback = { delivery: "converted", qualityKbps: 2000, linkKbps: 12_000 };

/** The receiver's data saver on its ladder: 480p and 1080p offered, its network not limited, 480p chosen. */
const onTheLadder = {
  ...noRungs,
  limitedNetworkCapKbps: 796,
  rungs: [
    { kbps: 796, height: 480 },
    { kbps: 2096, height: 1080 },
  ],
};

/** The core's refusal of "limited" for a device it has not seen since it started (409). */
const notSeen: Answer = [
  409,
  {
    error: {
      code: "invalidRequest",
      message: "a note for developers",
      detail: {
        problems: [{ location: "body.isNetworkLimited", message: "a note for developers" }],
      },
    },
  },
];

/** Data saver's pop-up, open: its dialog. */
function dataSaver(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>('dialog[aria-label="Data saver"]');
}

/** Data saver's choices on limited networks, by their words, and which is chosen. */
function choices(): { readonly words: string; readonly isChosen: boolean }[] {
  return [...(dataSaver()?.querySelectorAll(".checkbox__row") ?? [])].map((row) => ({
    words: row.textContent,
    isChosen: row.querySelector<HTMLInputElement>("input")?.checked === true,
  }));
}

/** ⚙'s rows, as a person reads them. */
function places(page: HTMLElement): string[] {
  return [...page.querySelectorAll(".list-box__entry")].map((each) => each.textContent);
}

/** The remote casting, the receiver playing as playback says, ⚙ open with its Data saver read. */
async function remoteWithSettings(dataSavers: readonly Answer[], heard: Heard[]): Promise<Mounted> {
  const drawn = await castingRemote(
    { "GET /me/devices/2/data-saver": dataSavers, "PUT /me/devices/2": [204, {}] },
    heard,
    { remote: CasteePlay, onPlayHere: vi.fn() },
  );
  await receiverSays(drawn.sockets.session, playback);
  await openedMenu(drawn.mounted.container, "Settings");
  return drawn.mounted;
}

/** What the remote PUT on the receiver's device, in turn. */
function puts(heard: readonly Heard[]): unknown[] {
  return heard
    .filter((each) => each.methodAndPath === "PUT /me/devices/2")
    .map((each) => each.body);
}

// D850 §3: a receiver shows no ⚙ of its own, so its quality is set from the phone's remote.
describe("Data saver on the cast's remote", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    vi.useRealTimers();
  });

  it("is ⚙'s first row, and a quality chosen in it is the receiver's, read again after", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    const heard: Heard[] = [];
    const chosen = { ...onTheLadder, limitedNetworkCapKbps: 2096 };
    mounted = await remoteWithSettings(
      [
        [200, onTheLadder],
        [200, onTheLadder],
        [200, chosen],
      ],
      heard,
    );
    const page = mounted.container;
    await settleUntil(() => buttonWithText(page, "Data saver: Off") !== undefined);
    expect(places(page)[0]).toBe("Data saver: Off");
    // Opened once the row's answer is no longer fresh, so the dialog reads it again (D891 §3).
    vi.setSystemTime(Date.now() + answerFreshForMs);
    await click(buttonWithText(page, "Data saver: Off"));
    expect(choices().map((each) => each.words)).toEqual([
      "Automatic",
      expect.stringMatching(/^1080p · /u),
      expect.stringMatching(/^480p · /u),
    ]);
    expect(choices().find((each) => each.isChosen)?.words).toMatch(/^480p/u);
    const row = [...(dataSaver()?.querySelectorAll(".checkbox__row") ?? [])][1];
    await fire(row?.querySelector("input"), new MouseEvent("click", { bubbles: true }));
    expect(puts(heard)).toEqual([{ limitedNetworkCapKbps: 2096 }]);
    await settleUntil(
      () =>
        choices()
          .find((each) => each.isChosen)
          ?.words.startsWith("1080p") === true,
    );
  });

  it("says the receiver's network is limited by its switch", async () => {
    const heard: Heard[] = [];
    mounted = await remoteWithSettings([[200, onTheLadder]], heard);
    const page = mounted.container;
    await settleUntil(() => buttonWithText(page, "Data saver: Off") !== undefined);
    await click(buttonWithText(page, "Data saver: Off"));
    await fire(
      dataSaver()?.querySelector('[role="switch"]'),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(puts(heard)).toEqual([{ isNetworkLimited: true }]);
  });

  it("says why a network the core has not seen the receiver at cannot be said limited", async () => {
    const drawn = await castingRemote(
      { "GET /me/devices/2/data-saver": [200, onTheLadder], "PUT /me/devices/2": notSeen },
      [],
      { remote: CasteePlay, onPlayHere: vi.fn() },
    );
    mounted = drawn.mounted;
    const page = mounted.container;
    await receiverSays(drawn.sockets.session, playback);
    await openedMenu(page, "Settings");
    await settleUntil(() => buttonWithText(page, "Data saver: Off") !== undefined);
    await click(buttonWithText(page, "Data saver: Off"));
    await fire(
      dataSaver()?.querySelector('[role="switch"]'),
      new MouseEvent("click", { bubbles: true }),
    );
    await settleUntil(() => dataSaver()?.textContent.includes("hasn't heard from") === true);
    expect(dataSaver()?.textContent).toContain(
      "The server hasn't heard from the device cast to since it started",
    );
  });

  it("offers no row where the receiver's playback is offered no rungs", async () => {
    const heard: Heard[] = [];
    mounted = await remoteWithSettings([[200, noRungs]], heard);
    const page = mounted.container;
    await settleUntil(() =>
      heard.some((each) => each.methodAndPath === "GET /me/devices/2/data-saver"),
    );
    await settleAnswers();
    expect(buttonWithText(page, "For testers")).toBeDefined();
    expect(places(page).filter((each) => each.startsWith("Data saver"))).toEqual([]);
  });
});
