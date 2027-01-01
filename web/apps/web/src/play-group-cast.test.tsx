// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { SessionSheet } from "./session-sheet.tsx";
import { MeContext } from "./signed-in-me.ts";
import { castToDevice, idleDevice, localDevicesAnswer, signedIn } from "./test-local-devices.tsx";
import { heldUpright, openedMenu, soundOpened, soundRangesOpened } from "./test-castee.tsx";
import { DebugToolsContext } from "./debug-tools-hooks.ts";
import { LiveProvider } from "./live.tsx";
import { createNavigation } from "./navigation.ts";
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
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { liveAndSession, iceOfSessionOne } from "./test-together.ts";
import { GroupFilmPage } from "./play-group.tsx";

/** The guest's membership of session 1, as their browser keeps it. */
const viewer = { membership: { sessionId: 1, credential: "viewer-credential" } };

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 8,
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video", isLeader: true }] },
    { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }] },
  ],
};

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("a signed-in guest's Play page of the group's film while their device casts (D371 §4, D384 §2)", () => {
  it("leaves the film to the device it casts to, which follows the group in its place, holding the group's controls (D371 §4)", async () => {
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
          "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
          "GET /me/together": [200, { sessions: [] }],
          "GET /files/5/trickplay": [404, {}],
        },
        [],
        "token",
      ),
      navigation: createNavigation(fakePlace("/play/5")),
    };
    const sockets = liveAndSession(1); // the live connection opens first, the session its page holds after
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <GroupFilmPage {...viewer} />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await sockets.live.accept();
    await sockets.session.acceptEach();
    await sockets.session.say(welcome);
    const playing = { state: "playing", positionMs: 70_000, rate: 1, fileId: 5 };
    await sockets.session.say({ type: "group", seq: 2, group: playing });
    expect(mounted.container.querySelector("video")).not.toBeNull();
    await sockets.live.say({
      type: "sending",
      sending: {
        castId: 9,
        receiverDeviceId: 2,
        receiverName: "Fire TV",
        fileId: 0,
        itemName: "",
        durationMs: 0,
        isAccepted: true,
      },
    });
    expect(mounted.container.querySelector("video")).toBeNull();
    // The cast page every cast draws, named for the device (D797 §1).
    expect(
      mounted.container.querySelector('.castee-play[aria-label="On: Fire TV"]'),
    ).not.toBeNull();
    // Its session is told it plays no film, so it never leads in its receiver's place (D374 §1).
    const states = sockets.session.heard.filter((each) => each["type"] === "state");
    expect(states.at(-1)).toMatchObject({ fileId: 0, isPlaying: false });
    expect(states.some((each) => each["fileId"] === 5)).toBe(true);
    mounted.unmount();
  });

  it("carries no Watch Together of its own on the cast's controls, its panel off the page, the session sheet its one place (D440 §5, D752 §4)", async () => {
    const services = servedBy(
      {
        ...iceOfSessionOne,
        "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
        "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
        "GET /me/together": [200, { sessions: [] }],
        "GET /files/5/trickplay": [404, {}],
      },
      [],
      "token",
    );
    const sockets = liveAndSession(1);
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <GroupFilmPage {...viewer} />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await sockets.live.accept();
    await sockets.session.acceptEach();
    await sockets.session.say(welcome);
    const playing = { state: "playing", positionMs: 70_000, rate: 1, fileId: 5 };
    await sockets.session.say({ type: "group", seq: 2, group: playing });
    // No session panel beside the film, playing here or cast (the owner, 2026-12-21; D782 §2).
    expect(mounted.container.querySelector(".together-panel")).toBeNull();
    await sockets.live.say({
      type: "sending",
      sending: {
        castId: 9,
        receiverDeviceId: 2,
        receiverName: "Fire TV",
        fileId: 0,
        itemName: "",
        durationMs: 0,
        isAccepted: true,
      },
    });
    // The cast's controls hold no Watch Together of their own: the bar's pill opens the session
    // sheet, which holds Leave (now-playing.test.tsx).
    await settleUntil(() => mounted.container.querySelector(".castee-play") !== null);
    expect(mounted.container.querySelector(".together-panel")).toBeNull();
    const stage = mounted.container.querySelector(".castee-play");
    expect(stage).not.toBeNull();
    expect(stage?.querySelector('[aria-label^="Watch Together"]')).toBeNull();
    mounted.unmount();
  });

  it("draws the cast page every cast draws: the pad, and the timeline the group's film's length (D797 §1)", async () => {
    const mounted = await castingTheGroupsFilm(everyRight);
    const page = mounted.container.querySelector<HTMLElement>(".castee-play__window");
    expect(buttonNamed(page!, "Pause")).not.toBeUndefined();
    expect(page?.querySelector<HTMLInputElement>(".timeline__range")?.max).toBe("5400000");
    // None of the old stack's words over it: the page is the device's name and its controls.
    expect(mounted.container.textContent).not.toContain("Playing on");
    mounted.unmount();
  });

  it("draws none of the controls the guest's link does not give, its timeline taking no seek (R24)", async () => {
    const mounted = await castingTheGroupsFilm(noRight);
    const page = mounted.container.querySelector<HTMLElement>(".castee-play__window");
    for (const name of [
      "Pause",
      "Play",
      "Back 10 s",
      "Forward 10 s",
      "Previous episode",
      "Next episode",
    ]) {
      expect(buttonNamed(page!, name), name).toBeUndefined();
    }
    expect(page?.querySelector<HTMLInputElement>(".timeline__range")?.disabled).toBe(true);
    mounted.unmount();
  });

  // The cast page's parts draw what lies over the picture and End cast themselves, so no cast page
  // leaves them out (ui-duplicates-audit-2026-12-23): the guest's had neither.
  it("offers End cast where full screen stands in the overlay's row (D803)", async () => {
    const mounted = await castingTheGroupsFilm(everyRight);
    const trailing = mounted.container.querySelector<HTMLElement>(
      ".castee-play__stage > .player-overlay .player-controls__trailing",
    );
    expect(buttonNamed(trailing!, "End the cast")).not.toBeUndefined();
    mounted.unmount();
  });

  it("held upright, draws the talking face's and the offers' place over the picture, and End cast in ⤢'s cell (R57, D803)", async () => {
    vi.stubGlobal("matchMedia", heldUpright);
    try {
      const mounted = await castingTheGroupsFilm(everyRight, ".castee-play__page");
      const stage = mounted.container.querySelector<HTMLElement>(".castee-play__stage");
      expect(stage?.querySelector(":scope > .phone-player__offers")).not.toBeNull();
      const cell = mounted.container.querySelector<HTMLElement>(".remote-pad__end");
      expect(buttonNamed(cell!, "End the cast")).not.toBeUndefined();
      mounted.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/** Every right a host gives a guest but the episode after's. */
const everyRight = { canPlayPause: true, canSeek: true, canNext: false };

/**
 * A signed-in guest given rights on the group's film, an hour and a half long, playing, their device
 * casting it to a Fire TV: their page once the cast page's part drawn is there, by default the one
 * over the window (CasteeWindow), as the test's wide window draws it.
 */
async function castingTheGroupsFilm(
  rights: typeof everyRight,
  drawn = ".castee-play__window",
): Promise<Mounted> {
  const services = servedBy(
    {
      ...iceOfSessionOne,
      "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
      "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
      "GET /me/together": [200, { sessions: [] }],
      "GET /files/5/trickplay": [404, {}],
    },
    [],
    "token",
  );
  const sockets = liveAndSession(1);
  const mounted = await mount(
    withServices(
      <LiveProvider>
        <GroupFilmPage {...viewer} />
      </LiveProvider>,
      { ...services, openTogetherSocket: sockets.openSocket },
    ),
  );
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await sockets.live.accept();
  await sockets.session.acceptEach();
  await sockets.session.say({ ...welcome, rights });
  const playing = {
    state: "playing",
    positionMs: 70_000,
    rate: 1,
    fileId: 5,
    durationMs: 5_400_000,
  };
  await sockets.session.say({ type: "group", seq: 2, group: playing });
  await sockets.live.say({
    type: "sending",
    sending: {
      castId: 9,
      receiverDeviceId: 2,
      receiverName: "Fire TV",
      fileId: 0,
      itemName: "",
      durationMs: 0,
      isAccepted: true,
    },
  });
  await settleUntil(() => mounted.container.querySelector(drawn) !== null);
  return mounted;
}

/** The entries the open menu shows, as a person sees them. */
function shown(page: Element): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>('dialog .list-box [role="button"]')].filter(
    (each) => each.closest("[hidden]") === null,
  );
}

describe("a signed-in guest's Chromecast's dynamic range, from their remote (D598 §3, D602 §1)", () => {
  /**
   * A signed-in guest's page casting the group's film to their Chromecast (the core's device 2, a
   * guest receiver), the Chromecast in the session as Gran's device 20, saying the range said
   * says, or none, and the picture said says, or none: what the page asked, and the session's server.
   */
  async function castingToTheChromecast(
    heard: Heard[],
    said: { readonly soundRangeMode?: string; readonly picture?: object },
    keeping: readonly [number, unknown] = [204, null],
  ): Promise<{
    readonly mounted: Mounted;
    readonly session: ReturnType<typeof liveAndSession>["session"];
  }> {
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
          "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
          "GET /me/together": [200, { sessions: [] }],
          "GET /files/5/trickplay": [404, {}],
          "PUT /me/devices/2": keeping,
        },
        heard,
        "token",
      ),
      navigation: createNavigation(fakePlace("/play/5")),
    };
    const sockets = liveAndSession(1);
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <GroupFilmPage {...viewer} />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await sockets.live.accept();
    await sockets.session.acceptEach();
    const { soundRangeMode, picture } = said;
    const sound = soundRangeMode === undefined ? {} : { soundRangeMode };
    const playback = {
      delivery: "converted",
      playbackId: 30,
      sound,
      ...(picture === undefined ? {} : { picture }),
    };
    const chromecast = { id: 20, role: "video", isCastee: true, playback };
    await sockets.session.say({
      ...welcome,
      roster: [
        welcome.roster[0],
        { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }, chromecast] },
      ],
    });
    const playing = { state: "playing", positionMs: 70_000, rate: 1, fileId: 5 };
    await sockets.session.say({ type: "group", seq: 2, group: playing });
    await sockets.live.say({
      type: "sending",
      sending: {
        castId: 9,
        receiverDeviceId: 2,
        receiverName: "Lounge TV",
        fileId: 0,
        itemName: "",
        durationMs: 0,
        isAccepted: true,
        isGuestReceiver: true,
      },
    });
    await settleUntil(
      () => mounted.container.querySelector('.castee-play[aria-label="On: Lounge TV"]') !== null,
    );
    return { mounted, session: sockets.session };
  }

  it("offers the Chromecast's range on the cast's controls, keeps the range chosen for it, then sends it", async () => {
    const heard: Heard[] = [];
    const { mounted, session } = await castingToTheChromecast(heard, { soundRangeMode: "full" });
    const page = mounted.container;
    await soundRangesOpened(page);
    expect(shown(page).map((each) => each.textContent)).toEqual(
      expect.arrayContaining(["Full range", "Light compression", "Night mode"]),
    );
    await click(shown(page).find((each) => each.textContent === "Night mode"));
    await settleUntil(() => session.heard.some((each) => each["type"] === "sound"));
    expect(heard.filter((each) => each.methodAndPath === "PUT /me/devices/2")).toEqual([
      { methodAndPath: "PUT /me/devices/2", body: { soundRangeMode: "night" } },
    ]);
    expect(session.heard.filter((each) => each["type"] === "sound")).toEqual([
      { type: "sound", sound: { kind: "soundRangeMode", mode: "night" } },
    ]);
    mounted.unmount();
  });

  it("sends no range it could not keep", async () => {
    const heard: Heard[] = [];
    const refused = [503, { title: "unavailable" }] as const;
    const { mounted, session } = await castingToTheChromecast(
      heard,
      { soundRangeMode: "full" },
      refused,
    );
    const page = mounted.container;
    await soundRangesOpened(page);
    await click(shown(page).find((each) => each.textContent === "Night mode"));
    await settleUntil(() => heard.some((each) => each.methodAndPath === "PUT /me/devices/2"));
    await new Promise((resolve) => setTimeout(resolve, 50)); // a sound message would go by now
    expect(session.heard.some((each) => each["type"] === "sound")).toBe(false);
    mounted.unmount();
  });

  it("offers no Sound while the Chromecast says no range", async () => {
    const { mounted } = await castingToTheChromecast([], {});
    await soundOpened(mounted.container);
    expect(shown(mounted.container).some((each) => each.textContent === "Night mode")).toBe(false);
    expect(mounted.container.textContent).not.toContain("Sound:");
    mounted.unmount();
  });

  it("offers the Chromecast's subtitles on the cast's controls, and sends the one chosen, keeping nothing (§4 B4)", async () => {
    const heard: Heard[] = [];
    const picture = { canPlayOriginal: false };
    const { mounted, session } = await castingToTheChromecast(heard, { picture });
    const page = mounted.container;
    // The core sends the Chromecast's playback's subtitles once (D905 §1).
    await session.say({
      type: "tracks",
      tracks: {
        playbackId: 30,
        subtitles: [
          { streamId: 4, language: "en" },
          { streamId: 5, language: "fr" },
        ],
      },
    });
    await openedMenu(page, "Audio & subtitles");
    await click(shown(page).find((each) => each.textContent.startsWith("Subtitles")));
    expect(shown(page).map((each) => each.textContent)).toEqual([
      "‹Subtitles",
      "Off",
      "English",
      "French",
    ]);
    await click(shown(page).find((each) => each.textContent === "French"));
    await settleUntil(() => session.heard.some((each) => each["type"] === "picture"));
    expect(session.heard.filter((each) => each["type"] === "picture")).toEqual([
      { type: "picture", picture: { kind: "subtitles", key: "s5" } },
    ]);
    expect(heard.filter((each) => each.methodAndPath.startsWith("PUT"))).toEqual([]);
    mounted.unmount();
  });

  it("offers no Subtitles while the Chromecast says no picture", async () => {
    const { mounted } = await castingToTheChromecast([], { soundRangeMode: "full" });
    const openers = [...mounted.container.querySelectorAll("[aria-haspopup]")];
    expect(
      openers.some((each) => each.getAttribute("aria-label")?.startsWith("Audio") === true),
    ).toBe(false);
    mounted.unmount();
  });
});

describe("a cast from over a guest's Play page of the group's film (D371 §4, VQ193)", () => {
  it("carries no film of its own, and says the guest's membership, so its receiver follows the group in the guest's part", async () => {
    window.localStorage.setItem("orpheum.together.viewer", JSON.stringify(viewer.membership));
    const heard: Heard[] = [];
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "POST /together/playback": [200, directDecision({})],
          "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
          ...localDevicesAnswer([
            { ...idleDevice(1, "Phone"), isThisDevice: true },
            idleDevice(2, "Fire TV"),
          ]),
          "POST /me/casts": [201, { castId: 9, isSender: true, membershipCredential: "sender" }],
        },
        heard,
        "token",
      ),
      navigation: createNavigation(fakePlace("/play/5")),
    };
    const sockets = liveAndSession(1); // the live connection opens first, the session its page holds after
    const mounted = await mount(
      withServices(
        <LiveProvider>
          <GroupFilmPage {...viewer} />
          <MeContext value={signedIn}>
            <SessionSheet section="playingOn" onClose={() => undefined} />
          </MeContext>
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await sockets.live.accept();
    await sockets.live.say({ type: "sending" });
    await sockets.live.say({ type: "devices", deviceIds: [1, 2], inFrontDeviceIds: [1, 2] });
    await sockets.session.acceptEach();
    await sockets.session.say({
      ...welcome,
      group: { state: "playing", positionMs: 70_000, rate: 1, fileId: 5 },
    });
    await castToDevice("Fire TV");
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts")?.body).toEqual({
      toDeviceId: 2,
      togetherCredential: "viewer-credential",
    });
    mounted.unmount();
  });
});

describe("a signed-in guest's leader debug view (the owner, 2026-10-29)", () => {
  it("marks the device leading and this one on the guest's page, by their own Show debug tools", async () => {
    for (const showsDebugTools of [false, true]) {
      const services = {
        ...servedBy({ ...iceOfSessionOne }, [], "token"),
        navigation: createNavigation(fakePlace("/play/5")),
      };
      const sockets = liveAndSession(1); // the live connection opens first
      const mounted = await mount(
        withServices(
          <DebugToolsContext value={debugPanelIf(showsDebugTools)}>
            <LiveProvider>
              <GroupFilmPage {...viewer} />
            </LiveProvider>
          </DebugToolsContext>,
          { ...services, openTogetherSocket: sockets.openSocket },
        ),
      );
      await click(buttonWithText(mounted.container, "Tap to continue"));
      await sockets.live.accept();
      await sockets.session.acceptEach();
      await sockets.session.say(welcome);
      const lines = [
        ...document.querySelectorAll(
          ".debug-drawer .together-debug li, .debug-drawer .together-debug p",
        ),
      ];
      expect(lines.map((line) => line.textContent)).toEqual(
        showsDebugTools
          ? [
              "Karl: device 3 (video) · ▶ leading",
              "Gran: device 8 (video) · this device",
              "idle · leader device 3 (Karl) · why none · this device 8",
            ]
          : [],
      );
      mounted.unmount();
    }
  });
});
