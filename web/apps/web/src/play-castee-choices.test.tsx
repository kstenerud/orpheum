// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { CasteePlay } from "./play-castee.tsx";
import { DebugToolsContext } from "./debug-tools-hooks.ts";
import { LiveProvider } from "./live.tsx";
import {
  debugPanelIf,
  buttonNamed,
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { noRungs } from "./test-castee.tsx";
import { liveAndSession } from "./test-together.ts";

/** The cast this device sends, as GET /me/casts lists it. */
const cast = {
  castId: 9,
  isSender: true,
  fileId: 4,
  itemId: 2,
  itemName: "Metropolis",
  durationMs: 600_000,
  senderDeviceId: 1,
  senderName: "Pixel",
  receiverDeviceId: 2,
  receiverName: "Fire TV",
  membershipCredential: "remote",
};

/** Item 2, the cast's film, as GET /items/2 has it: the remote's way up leads to its page. */
const metropolis = {
  id: 2,
  kind: "film",
  name: "Metropolis",
  identificationState: "identified",
  art: {},
  versions: [],
  extras: [],
};

/** The remote's welcome, the receiver's film paused at a minute. */
const welcome = {
  type: "welcome",
  tuning: startingTuning,
  seq: 3,
  sessionId: 9,
  memberId: 2,
  deviceId: 5,
  isHost: true,
  rights: { canPlayPause: true, canSeek: true, canNext: false },
  group: { state: "paused", positionMs: 61_000, rate: 1, fileId: 4 },
  roster: [],
};

/** The cast this device sends, as the live connection says it, its receiver having said Use. */
const sending = {
  castId: 9,
  receiverDeviceId: 2,
  receiverName: "Fire TV",
  fileId: 4,
  itemName: "Metropolis",
  durationMs: 600_000,
  isAccepted: true,
};

/** The cast's roster, its receiver leading and saying what it shows. */
function shows(picture: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return says({ picture });
}

/** The cast's roster, its receiver leading and saying how it plays, converted. */
function says(playback: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return {
    type: "roster",
    roster: [
      {
        id: 2,
        name: "owner",
        isHost: true,
        devices: [
          { id: 5, role: "panel" },
          {
            id: 7,
            role: "video",
            isLeader: true,
            isCastee: true,
            playback: { delivery: "converted", playbackId: 30, ...playback },
          },
        ],
      },
    ],
  };
}

describe("the cast's remote choosing what the receiver shows, and its ⏮ (D440 §5)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
  });

  /**
   * The remote on film 4's Play page, its person's debug tools shown or not, its session joined.
   */
  async function casting(
    answers: Parameters<typeof servedBy>[0],
    heard: Heard[] = [],
    person: { readonly showsDebugTools?: boolean; readonly isGuestReceiver?: boolean } = {},
  ): Promise<ReturnType<typeof liveAndSession>> {
    const { showsDebugTools = false, isGuestReceiver = false } = person;
    const services = servedBy(
      {
        "GET /me/casts": [200, { casts: [cast] }],
        "GET /files/4/up-next": [200, {}],
        "GET /files/4/trickplay": [404, {}],
        "GET /items/2": [200, metropolis],
        "GET /files/4/segments": [200, { segments: [] }],
        "GET /me/devices/2/data-saver": [200, noRungs],
        // ⚙ reads the person's devices for Rename this screen… (D817 §1): the receiver not among them.
        "GET /me/devices": [200, { devices: [] }],
        ...answers,
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <DebugToolsContext value={debugPanelIf(showsDebugTools)}>
          <LiveProvider>
            <CasteePlay castId={9} fileId={4} onPlayHere={vi.fn()} />
          </LiveProvider>
        </DebugToolsContext>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "sending", sending: { ...sending, isGuestReceiver } });
    await sockets.session.accept();
    await sockets.session.say(welcome);
    return sockets;
  }

  it("shows the receiver's subtitles in the overlay's Subtitles menu as it says them, and sends the person's choice of them to the receiver (D444)", async () => {
    const { session } = await casting({});
    const page = mounted!.container;
    const opener = (): Element | undefined =>
      [...page.querySelectorAll("[aria-haspopup]")].find(
        (button) => button.getAttribute("aria-label")?.startsWith("Audio") === true,
      );
    const choice = (text: string): Element | undefined =>
      [...page.querySelectorAll('dialog .list-box [role="button"]')].find(
        (button) => button.textContent === text,
      );
    await session.say(shows({}));
    // No track, yet Find subtitles, as the player's 💬 offers it with none (the plan's "The cast
    // remote's harder parts", item 3).
    expect(opener()?.getAttribute("aria-label")).toBe("Audio & subtitles");
    // The core sends the playback's subtitles once, each named here (D905 §1, §2).
    await session.say({
      type: "tracks",
      tracks: {
        playbackId: 30,
        subtitles: [
          { streamId: 5, language: "en" },
          { streamId: 7, language: "fr" },
        ],
      },
    });
    // Named Subtitles, its choice named in its menu, as the player's (the owner, 2026-11-23).
    expect(opener()?.getAttribute("aria-label")).toBe("Audio & subtitles");
    const shown = (): string[] =>
      [...page.querySelectorAll("dialog .list-box .list-box__option")]
        .filter((b) => b.closest("[hidden]") === null)
        .map((b) => b.textContent);
    await click(opener());
    expect(shown()).toEqual(["Subtitles: Off›", "Find subtitles…"]);
    await click(choice("Subtitles: Off›"));
    expect(shown()).toEqual(["‹Subtitles", "Off", "English", "French"]);

    await click(choice("French"));
    await session.say(shows({ subtitleKey: "s7" })); // the receiver says it shows it
    await click(opener());
    expect(shown()).toEqual(["Subtitles: French›", "Find subtitles…"]);
    await click(choice("Subtitles: French›"));
    await click(choice("Off"));
    expect(session.heard.filter((each) => each["type"] === "picture")).toEqual([
      { type: "picture", picture: { kind: "subtitles", key: "s7" } },
      { type: "picture", picture: { kind: "subtitles" } },
    ]);
  });

  it("offers the receiver's original in the Debug drawer, as the player does, to a person who shows debug tools (R72; D418 §4)", async () => {
    const hidden = await casting({});
    await hidden.session.say(shows({ canPlayOriginal: true }));
    expect(buttonWithText(document.body, "Play the original file")).toBeUndefined();
    mounted?.unmount();

    const { session } = await casting({}, [], { showsDebugTools: true });
    await session.say(shows({ canPlayOriginal: false }));
    expect(buttonWithText(document.body, "Play the original file")).toBeUndefined();
    await session.say(shows({ canPlayOriginal: true }));
    // In the drawer, as the player's, never ⚙ (R72).
    const settings = [...mounted!.container.querySelectorAll("[aria-haspopup]")].find(
      (button) => button.getAttribute("aria-label") === "Settings",
    );
    await click(settings);
    expect(buttonWithText(mounted!.container, "Play the original file")).toBeUndefined();
    const drawer = document.querySelector<HTMLElement>(".debug-drawer");
    await click(drawer === null ? undefined : buttonWithText(drawer, "Play the original file"));
    expect(session.heard.filter((each) => each["type"] === "picture")).toEqual([
      { type: "picture", picture: { kind: "original" } },
    ]);
  });

  /** The overlay's menu button named name, its menu opened by a click. */
  function opener(name: string): Element | undefined {
    return [...mounted!.container.querySelectorAll("[aria-haspopup]")].find(
      (button) => button.getAttribute("aria-label") === name,
    );
  }

  // The plan's "The cast remote's harder parts", item 2: the player's 💬 stepper, on the remote.
  it("moves the receiver's subtitle timing from where it says it stands, as the player's Subtitles menu does", async () => {
    const { session } = await casting({});
    const subtitles = [{ key: "s5", label: "English" }];
    await session.say(shows({ subtitles, subtitleKey: "s5", subtitleOffsetMs: 1500 }));
    await click(opener("Audio & subtitles"));
    expect(mounted!.container.textContent).toContain("Subtitles show 1.5 s later");
    await click(buttonNamed(mounted!.container, "Subtitles later"));
    await session.say(shows({ subtitles, subtitleKey: "s5", subtitleOffsetMs: 1600 })); // it took the step
    await session.say(shows({ subtitles, subtitleKey: "s5" })); // then says it is in step
    await click(buttonNamed(mounted!.container, "Subtitles earlier"));
    expect(session.heard.filter((each) => each["type"] === "picture")).toEqual([
      { type: "picture", picture: { kind: "subtitleOffset", ms: 1600 } },
      { type: "picture", picture: { kind: "subtitleOffset", ms: -100 } },
    ]);
  });

  it("steps the receiver's subtitle timing from the value last pressed for two quick presses, the receiver's earlier word not snapping it back", async () => {
    const { session } = await casting({});
    const subtitles = [{ key: "s5", label: "English" }];
    await session.say(shows({ subtitles, subtitleKey: "s5", subtitleOffsetMs: 1500 }));
    await click(opener("Audio & subtitles"));
    await click(buttonNamed(mounted!.container, "Subtitles later"));
    await click(buttonNamed(mounted!.container, "Subtitles later"));
    await session.say(shows({ subtitles, subtitleKey: "s5", subtitleOffsetMs: 1600 })); // the first step, late
    expect(mounted!.container.textContent).toContain("Subtitles show 1.7 s later");
    expect(session.heard.filter((each) => each["type"] === "picture")).toEqual([
      { type: "picture", picture: { kind: "subtitleOffset", ms: 1600 } },
      { type: "picture", picture: { kind: "subtitleOffset", ms: 1700 } },
    ]);
  });

  it("puts the receiver's subtitle timing in step with Reset, the menu kept open, as the player's 💬 does", async () => {
    const { session } = await casting({});
    const subtitles = [{ key: "s5", label: "English" }];
    await session.say(shows({ subtitles, subtitleKey: "s5", subtitleOffsetMs: 1500 }));
    await click(opener("Audio & subtitles"));
    await click(buttonWithText(mounted!.container, "Reset subtitle timing"));
    expect(session.heard.filter((each) => each["type"] === "picture")).toEqual([
      { type: "picture", picture: { kind: "subtitleOffset" } }, // in step: the wire leaves out a 0
    ]);
    expect(mounted!.container.querySelector("dialog")).not.toBeNull();
  });

  // The plan's "The cast remote's harder parts", item 3: the player's Find subtitles, on the remote.
  it("finds a subtitle for the receiver's file, even where it has none, and tells the receiver one was fetched", async () => {
    const heard: Heard[] = [];
    const { session } = await casting(
      {
        "GET /files/4/subtitle-candidates": [
          200,
          {
            allowance: {
              remainingDownloads: 19,
              allowedDownloads: 20,
              isVip: false,
              hasAccount: true,
              isCountKnown: true,
            },
            didAskByIds: true,
            didAskByOpensubtitlesHash: true,
            candidates: [
              {
                providerFileId: 7,
                releaseName: "Film.2002.1080p",
                language: "en",
                isOpensubtitlesHashMatch: true,
                isHearingImpaired: false,
                isMachineTranslated: false,
                downloadCount: 120,
              },
            ],
          },
        ],
        "POST /files/4/subtitles": [200, { fetchedSubtitleId: 3, remainingDownloads: 18 }],
      },
      heard,
    );
    await session.say(shows({ subtitles: [] }));
    await click(opener("Audio & subtitles"));
    await click(buttonWithText(mounted!.container, "Find subtitles…"));
    await click(buttonWithText(document.body, "Search OpenSubtitles"));
    await click(document.body.querySelector(".subtitle-search li button") ?? undefined);
    expect(heard.at(-1)).toEqual({
      methodAndPath: "POST /files/4/subtitles",
      body: { providerFileId: 7, language: "en" },
    });
    expect(document.body.querySelector(".subtitle-search")).toBeNull(); // the dialog closed
    expect(session.heard.filter((each) => each["type"] === "picture")).toEqual([
      { type: "picture", picture: { kind: "subtitleFetched" } },
    ]);
  });

  it("offers Find subtitles over a Chromecast's film before it says what it shows (the owner, 2027-01-01)", async () => {
    const { session } = await casting({}, [], { isGuestReceiver: true });
    // Before the receiver says what it shows, as a Chromecast's film loading.
    await session.say(says({}));
    // Drawn a render or more after the roster is said, later on a loaded machine (F52).
    await settleUntil(() => opener("Audio & subtitles") !== undefined);
    await click(opener("Audio & subtitles"));
    expect(buttonWithText(document.body, "Find subtitles…")).toBeDefined();
  });

  it("plays the episode before on the receiver at ⏮, from 0:00 where its person left it partway", async () => {
    const heard: Heard[] = [];
    const pilot = {
      itemId: 3,
      name: "Pilot",
      groupNumber: 1,
      numberInGroup: 1,
      fileId: 3,
      isPartway: true,
    };
    await casting(
      {
        "GET /files/4/up-next": [200, { previous: pilot }],
        "GET /files/4/trickplay": [404, {}],
        "POST /me/casts/9/play": [200, { ...cast, fileId: 3, itemName: "Pilot" }],
      },
      heard,
    );
    await click(buttonNamed(mounted!.container, "Previous episode"));
    expect(heard).toContainEqual(
      expect.objectContaining({
        methodAndPath: "POST /me/casts/9/play",
        body: { fileId: 3, itemId: 3, positionMs: 0 },
      }),
    );
  });

  it("offers no ⏮ where nothing plays before the film, as the player offers none", async () => {
    await casting({});
    expect(buttonNamed(mounted!.container, "Previous episode")).toBeUndefined();
  });
});
