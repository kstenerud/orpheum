// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { startGateOf } from "@orpheum/sdk/start-gate";
import type { JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resumes } from "./router.ts";
import { heldUpright, soundRangesOpened } from "./test-castee.tsx";
import { choosing, opened, openedSubmenu } from "./test-player-menus.tsx";
import type { PlaybackDecision } from "./watching.ts";
import { Play } from "./play.tsx";
import { BoostBox } from "./sound.tsx";
import { useOwnChoice, type OwnChoiceWays } from "./sound-hooks.ts";
import {
  bodyField,
  click,
  mount,
  playbackCauses,
  servedBy,
  settleAnswers,
  settleUntil,
  type Heard,
  type Mounted,
  isSwitchOn,
  switchNamed,
} from "./test-dom.tsx";
import { directDecision, television, unmeasuredSound } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { followPressesOfPlay, forgetVideoPressedForPlay } from "./video-pressed-for-play.ts";
import { YourDevices } from "./your-devices.tsx";

/** A decision to play the original, its sound 5.1 where isSurround. */
function direct(isSurround = false): PlaybackDecision {
  const plain = directDecision();
  if (!isSurround) {
    return plain;
  }
  return directDecision({
    tracks: {
      ...plain.tracks,
      sounds: [
        {
          audioTrackIndex: 0,
          isBoosted: false,
          codec: "eac3",
          channelCount: 6,
          kbps: 0,
          isOriginal: true,
          ...unmeasuredSound,
        },
      ],
      fileSounds: [{ audioTrackIndex: 0, codec: "eac3", channelCount: 6 }],
    },
  });
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The dialogue boost's switch, by its name; undefined where it is not offered. */
function boostBox(): HTMLElement | undefined {
  return mounted === undefined ? undefined : switchNamed(mounted.container, "Dialogue boost");
}

/** Opens the page's 🔊, which holds the boost (R61, D774 §8), unless it is open. */
async function soundMenu(): Promise<Mounted> {
  if (mounted === undefined) {
    throw new Error("nothing mounted");
  }
  if (mounted.container.querySelector("dialog[open]") === null) {
    await opened(mounted, "Sound");
  }
  return mounted;
}

/** Chooses the audio track named text in 💬's Sound track, as a person does (R61). */
async function audioChosen(text: string): Promise<void> {
  if (mounted === undefined) {
    throw new Error("nothing mounted");
  }
  await opened(mounted, "Audio & subtitles");
  await openedSubmenu(mounted, "Sound track");
  await choosing(mounted, text);
}

describe("how a device makes sound, asked of no one (D336 §4)", () => {
  it("is not asked before a device's first playback: the film plays at once", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /playback": [200, direct(true)],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "DELETE /playback/t": [204, null],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    expect(mounted.container.querySelector("video")).not.toBeNull();
    expect(mounted.container.textContent).not.toContain("How does this device play sound?");
    expect(mounted.container.textContent).not.toContain("Built-in speakers");
    expect(playbackCauses(heard)).toEqual(["playPage"]);
    expect(heard.some((each) => each.methodAndPath.startsWith("PUT /me/devices"))).toBe(false);
  });

  it("is not chosen for one's devices in Your devices", async () => {
    mounted = await mount(
      withServices(
        <YourDevices
          canManage
          devices={{ state: "loaded", value: [television()] }}
          onChanged={() => undefined}
        />,
        servedBy({}),
      ),
    );
    expect(mounted.container.querySelector("select")).toBeNull();
    expect(mounted.container.textContent).not.toContain("Not asked yet");
  });
});

describe("the dialogue boost over the original (D336 §3)", () => {
  // Held upright, the Sound menu in the row under the film, the one place these controls are (the
  // owner, 2026-11-26: choices only in the menus).
  beforeEach(() => {
    vi.stubGlobal("matchMedia", heldUpright);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("is offered where the track has a centre to raise, and turned on asks again from where the video stands", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy(
          {
            "POST /playback": [
              [200, direct(true)],
              [200, { ...direct(true), mediaToken: "again" }],
            ],
            ...askedAgainRoutes,
            "PUT /me/preferences": [204, undefined],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "DELETE /playback/t": [204, null],
          },
          heard,
        ),
      ),
    );
    const video = mounted.container.querySelector("video");
    if (video !== null) {
      Object.defineProperty(video, "readyState", { value: 4, configurable: true });
      Object.defineProperty(video, "currentTime", { value: 1234.5, configurable: true });
      Object.defineProperty(video, "paused", { value: true, configurable: true });
    }
    // The original's own sound plays, which the device mixes down: the boost is not acting.
    await soundMenu();
    expect(isSwitchOn(boostBox())).toBe(false);
    await click(boostBox());
    expect(heard).toContainEqual({
      methodAndPath: "PUT /me/preferences",
      body: { isDialogueBoostOn: true },
    });
    expect(await askedAgain(heard)).toEqual([
      { cause: "boostChosen", at: { positionMs: 1_234_500, isPaused: true } },
    ]);
  });

  it("asks the server again with the boost's cause once it is kept, and plays what it answers", async () => {
    const heard: Heard[] = [];
    const converted = {
      codec: "aac",
      channelCount: 2,
      kbps: 128,
      isOriginal: false,
      ...unmeasuredSound,
    };
    const plain = directDecision();
    const boosted = directDecision({
      delivery: "hls",
      url: "/api/v1/bytes/media/chunks/u/master.m3u8",
      notDirectReasons: ["dialogueBoost"],
      mediaToken: "u",
      preferences: {
        subtitleOffsetMs: 0,
        isDialogueBoostOn: true,
        isAutoplayOn: true,
        soundRangeMode: "full",
      },
      onLadder: {
        url: "/api/v1/bytes/media/chunks/u/master.m3u8",
        startBitRateKbps: 1_896,
        qualityKbps: 1200,
        height: 480,
        isBelowTheLowest: false,
        isStartHeldByNodeSpeed: false,
        soundCarriedGainDb: 0,
        isReady: false,
        filmPictureKbps: 4000,
        linkSharePercent: 70,
        steadiness: 0,
      },
      tracks: {
        ...plain.tracks,
        pictures: [{ codec: "h264", width: 854, height: 480, kbps: 1200, isOriginal: false }],
        sounds: [
          { audioTrackIndex: 0, isBoosted: false, ...converted },
          { audioTrackIndex: 0, isBoosted: true, ...converted },
        ],
        fileSounds: [{ audioTrackIndex: 0, codec: "eac3", channelCount: 6 }],
      },
    });
    const services = servedBy(
      {
        "POST /playback": [
          [200, direct(true)],
          [200, boosted],
        ],
        "PUT /me/preferences": [204, undefined],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "GET /files/2/availability": [200, {}],
        "DELETE /playback/t": [204, null],
        "POST /playback/u/report": [200, {}],
        "DELETE /playback/u": [204, null],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    await soundMenu();
    await click(boostBox());
    const order = heard
      .map((each) => each.methodAndPath)
      .filter((each) => each === "POST /playback" || each === "PUT /me/preferences");
    expect(order).toEqual(["POST /playback", "PUT /me/preferences", "POST /playback"]);
    expect(playbackCauses(heard)).toEqual(["playPage", "boostChosen"]);
    // The film plays from its ladder with the boosted mix (D344 §1).
    expect(mounted.container.textContent).toContain("transcoded from E-AC-3 5.1, dialogue boost");
  });

  it("is not offered over a stereo original, which has no centre to raise", async () => {
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy({
          "POST /playback": [200, direct()],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "DELETE /playback/t": [204, null],
        }),
      ),
    );
    await soundMenu();
    expect(mounted.container.querySelector("dialog[open]")?.textContent).toContain("Dynamic range");
    expect(boostBox()).toBeUndefined();
  });
});

/** The dialogue boost's switch as the Sound menu draws it, held as the film's tracks hold it. */
function Boost(props: OwnChoiceWays): JSX.Element {
  return <BoostBox state={useOwnChoice("isDialogueBoostOn", props)} />;
}

describe("the dialogue boost's switch", () => {
  it("starts as the person left it, and switching it changes the mix and is kept for every file", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "PUT /me/preferences": [204, undefined] }, heard);
    const switched: boolean[] = [];
    mounted = await mount(
      withServices(
        <Boost
          isInitiallyOn
          onSwitched={(isOn) => {
            switched.push(isOn);
          }}
        />,
        services,
      ),
    );
    const box = mounted.container.querySelector('[role="switch"]');
    expect(isSwitchOn(box)).toBe(true);
    await click(box);
    expect(isSwitchOn(box)).toBe(false);
    expect(switched).toEqual([false]);
    expect(heard).toEqual([
      { methodAndPath: "PUT /me/preferences", body: { isDialogueBoostOn: false } },
    ]);
  });
});

describe("the dialogue boost on a film's ladder", () => {
  // Held upright, the Sound menu in the row under the film, the one place these controls are (the
  // owner, 2026-11-26: choices only in the menus).
  beforeEach(() => {
    vi.stubGlobal("matchMedia", heldUpright);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  /** A film on its ladder: its surround track's standard mix and boosted one. */
  function onLadder(isDialogueBoostOn: boolean): PlaybackDecision {
    const converted = {
      codec: "aac",
      channelCount: 2,
      kbps: 128,
      isOriginal: false,
      ...unmeasuredSound,
    };
    const plain = directDecision();
    return directDecision({
      onLadder: {
        url: "/api/v1/bytes/media/chunks/t/master.m3u8",
        startBitRateKbps: 1_896,
        qualityKbps: 1200,
        height: 480,
        isBelowTheLowest: false,
        isStartHeldByNodeSpeed: false,
        soundCarriedGainDb: 0,
        isReady: false,
        filmPictureKbps: 4000,
        linkSharePercent: 70,
        steadiness: 0,
      },
      preferences: { ...plain.preferences, isDialogueBoostOn },
      tracks: {
        ...plain.tracks,
        pictures: [{ codec: "h264", width: 854, height: 480, kbps: 1200, isOriginal: false }],
        sounds: [
          { audioTrackIndex: 0, isBoosted: false, ...converted },
          { audioTrackIndex: 0, isBoosted: true, ...converted },
        ],
        fileSounds: [{ audioTrackIndex: 0, codec: "eac3", channelCount: 6 }],
      },
    });
  }

  it("is switched under the film on its ladder, playing the other mix and kept for every file (the owner, 2026-10-24)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /playback": [200, onLadder(false)],
        "PUT /me/preferences": [204, undefined],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/availability": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "POST /playback/t/report": [200, {}],
        "DELETE /playback/t": [204, null],
      },
      heard,
    );
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    await soundMenu();
    const box = switchNamed(mounted.container, "Dialogue boost");
    expect(isSwitchOn(box)).toBe(false);
    expect(mounted.container.textContent).toContain(
      "Sound: AAC stereo, 128 kb/s (transcoded from E-AC-3 5.1)",
    );
    await click(box);
    expect(heard).toContainEqual({
      methodAndPath: "PUT /me/preferences",
      body: { isDialogueBoostOn: true },
    });
    expect(mounted.container.textContent).toContain(
      "Sound: AAC stereo, 128 kb/s (transcoded from E-AC-3 5.1, dialogue boost)",
    );
  });

  it("starts as the person left it, and is not offered for a track with no centre to raise", async () => {
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy({
          "POST /playback": [200, onLadder(true)],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/availability": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "POST /playback/t/report": [200, {}],
          "DELETE /playback/t": [204, null],
        }),
      ),
    );
    expect(mounted.container.textContent).toContain("dialogue boost)");
    const stereo = onLadder(false);
    mounted.unmount();
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy({
          "POST /playback": [
            200,
            {
              ...stereo,
              tracks: { ...stereo.tracks, sounds: stereo.tracks.sounds?.slice(0, 1) ?? [] },
            },
          ],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/availability": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "POST /playback/t/report": [200, {}],
          "DELETE /playback/t": [204, null],
        }),
      ),
    );
    await soundMenu();
    expect(mounted.container.querySelector("dialog[open]")?.textContent).toContain("Dynamic range");
    expect(mounted.container.textContent).not.toContain("Dialogue boost");
  });
});

/** What a playback asked for again (its token "again") is answered by, as it plays. */
const askedAgainRoutes = {
  "PUT /playback/again/wants": [204, null],
  "POST /playback/again/report": [200, {}],
  "DELETE /playback/again": [204, null],
} as const;

/**
 * Each playback the page asked for after its first: why, and from where, as its ask told the server,
 * and whether the one it opened was held paused, as the person had it, or played at once.
 */
async function askedAgain(
  heard: readonly Heard[],
): Promise<{ cause: unknown; at: { positionMs: unknown; isPaused: boolean } }[]> {
  await settleUntil(
    () => heard.filter((each) => each.methodAndPath === "POST /playback").length > 1,
  );
  await settleAnswers();
  // The video of the playback asked for, readied beside the one on screen; readied, it plays as
  // that one does at the hand-over (play-handover.ts).
  const videos = [...(mounted?.container.querySelectorAll("video") ?? [])];
  const video = videos.at(-1);
  video?.dispatchEvent(new Event("loadstart"));
  const shown = videos.length > 1 ? videos[0] : undefined;
  const isPaused =
    shown !== undefined ? shown.paused : video === undefined || !startGateOf(video).isWaiting();
  return heard
    .filter((each) => each.methodAndPath === "POST /playback")
    .slice(1)
    .map((each) => ({
      cause: bodyField(each, "cause"),
      at: { positionMs: bodyField(each, "startPositionMs"), isPaused },
    }));
}

/** A decision to play the original, with two audio tracks to choose between, the first chosen. */
function withTwoTracks(): PlaybackDecision {
  return directDecision({
    audioTracks: [
      { streamId: 80, audioTrackIndex: 0, language: "en", kind: "plain" },
      { streamId: 81, audioTrackIndex: 1, language: "fr", kind: "plain" },
    ],
    startingAudioStreamId: 80,
  });
}

/** Stands the page's video at positionSeconds, loaded there and playing, as one playing for a while does. */
function standVideoAt(positionSeconds: number): void {
  const video = mounted?.container.querySelector("video");
  if (video !== null && video !== undefined) {
    Object.defineProperty(video, "readyState", { value: 4, configurable: true });
    Object.defineProperty(video, "currentTime", { value: positionSeconds, configurable: true });
    Object.defineProperty(video, "paused", { value: false, configurable: true });
  }
}

describe("another audio track, chosen mid-film (D230 §5)", () => {
  // Held upright, the Sound menu in the row under the film, the one place these controls are (the
  // owner, 2026-11-26: choices only in the menus).
  beforeEach(() => {
    vi.stubGlobal("matchMedia", heldUpright);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("asks how the film plays again from where the video stands, not from its beginning", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy(
          {
            "POST /playback": [
              [200, withTwoTracks()],
              [200, { ...withTwoTracks(), mediaToken: "again" }],
            ],
            ...askedAgainRoutes,
            "PUT /files/2/preferences": [204, undefined],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "DELETE /playback/t": [204, null],
          },
          heard,
        ),
      ),
    );
    // Wraithcatchers, its track changed 2:46 in, started again at 0:00 (staging, 2026-10-26).
    standVideoAt(166.502);
    await audioChosen("French");
    expect(await askedAgain(heard)).toEqual([
      { cause: "audioChosen", at: { positionMs: 166_502, isPaused: false } },
    ]);
  });

  it("tells the server where the page goes on from, which its log says beside the cause", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /playback": [
          [200, withTwoTracks()],
          [200, withTwoTracks()],
        ],
        "PUT /files/2/preferences": [204, undefined],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "DELETE /playback/t": [204, null],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    standVideoAt(166.502);
    await audioChosen("French");
    const asks = heard.filter((each) => each.methodAndPath === "POST /playback");
    expect(playbackCauses(heard)).toEqual(["playPage", "audioChosen"]);
    expect(asks.map((each) => bodyField(each, "startPositionMs"))).toEqual([undefined, 166_502]);
  });
});

/** The routes of a page whose sound range is chosen once, asking again for "again"; heard kept. */
function rangeRoutes(heard: Heard[] = []): ReturnType<typeof servedBy> {
  return servedBy(
    {
      "POST /playback": [
        [200, direct()],
        [200, { ...direct(), mediaToken: "again" }],
      ],
      ...askedAgainRoutes,
      "PUT /me/preferences": [204, undefined],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "DELETE /playback/t": [204, null],
    },
    heard,
  );
}

/** Runs test in an iPhone's browser (the video's own full screen), its videos press-readied. */
async function asAnIphone(test: () => Promise<void>): Promise<void> {
  Object.defineProperty(HTMLVideoElement.prototype, "webkitEnterFullscreen", {
    value: () => undefined,
    configurable: true,
  });
  try {
    followPressesOfPlay(document, true);
    const link = document.createElement("a");
    link.setAttribute("href", "/play/2");
    link.addEventListener("click", (event) => {
      event.preventDefault(); // the app's Link follows it; here nothing does
    });
    document.body.append(link);
    link.click();
    link.remove();
    await test();
  } finally {
    forgetVideoPressedForPlay();
    Reflect.deleteProperty(HTMLVideoElement.prototype, "webkitEnterFullscreen");
  }
}

/** Chooses the range named text, from the one named from, in 🔊's Dynamic range (D774 §8). */
async function rangeChosen(from: string, text: string): Promise<void> {
  const on = await soundMenu();
  await soundRangesOpened(on.container);
  expect(on.container.querySelector('dialog [aria-current="true"]')?.textContent).toBe(from);
  await choosing(on, text);
}

/** The film on its ladder, its sound made by the server in night mode (D336 §5). */
function atNight(): PlaybackDecision {
  const plain = directDecision();
  const made = { codec: "aac", channelCount: 2, kbps: 128, isOriginal: false, ...unmeasuredSound };
  return directDecision({
    delivery: "hls",
    url: "/api/v1/bytes/media/chunks/u/master.m3u8",
    notDirectReasons: ["soundRangeMode"],
    mediaToken: "u",
    preferences: { ...plain.preferences, soundRangeMode: "night" },
    onLadder: {
      url: "/api/v1/bytes/media/chunks/u/master.m3u8",
      startBitRateKbps: 1_896,
      qualityKbps: 1200,
      height: 480,
      isBelowTheLowest: false,
      isStartHeldByNodeSpeed: false,
      soundCarriedGainDb: 0,
      isReady: false,
      filmPictureKbps: 4000,
      linkSharePercent: 70,
      steadiness: 0,
    },
    tracks: {
      ...plain.tracks,
      pictures: [{ codec: "h264", width: 854, height: 480, kbps: 1200, isOriginal: false }],
      sounds: [{ audioTrackIndex: 0, isBoosted: false, ...made }],
    },
  });
}

describe("the dynamic range, kept for the device (D336 §2, §5)", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", heldUpright);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("chosen over the original, is kept and asks again from where the video stands", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy(
          {
            "POST /playback": [
              [200, direct()],
              [200, { ...direct(), mediaToken: "again" }],
            ],
            ...askedAgainRoutes,
            "PUT /me/preferences": [204, undefined],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "DELETE /playback/t": [204, null],
          },
          heard,
        ),
      ),
    );
    const video = mounted.container.querySelector("video");
    if (video !== null) {
      Object.defineProperty(video, "readyState", { value: 4, configurable: true });
      Object.defineProperty(video, "currentTime", { value: 1234.5, configurable: true });
      Object.defineProperty(video, "paused", { value: true, configurable: true });
    }
    await rangeChosen("Full range", "Night mode");
    expect(heard).toContainEqual({
      methodAndPath: "PUT /me/preferences",
      body: { soundRangeMode: "night" },
    });
    expect(await askedAgain(heard)).toEqual([
      { cause: "soundRangeModeChosen", at: { positionMs: 1_234_500, isPaused: true } },
    ]);
  });

  // The test iPhone on staging, 2026-12-11: the video went from the page, then the next loaded from
  // nothing, a black picture for 1.1 s (play-handover.ts).
  it("chosen, keeps the film playing on screen while what is asked for is readied out of sight", async () => {
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy({
          "POST /playback": [
            [200, direct()],
            [200, { ...direct(), mediaToken: "again" }],
          ],
          ...askedAgainRoutes,
          "PUT /me/preferences": [204, undefined],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "DELETE /playback/t": [204, null],
        }),
      ),
    );
    const playing = mounted.container.querySelector("video");
    if (playing !== null) {
      Object.defineProperty(playing, "readyState", { value: 4, configurable: true });
    }
    await rangeChosen("Full range", "Night mode");
    await settleAnswers();
    const shown = mounted.container.querySelector(".play-layer:not(.play-layer--readied) video");
    const readied = mounted.container.querySelector(".play-layer--readied video");
    expect(shown).toBe(playing);
    expect(readied).toBeInstanceOf(HTMLVideoElement);
    expect(readied).not.toBe(playing);
  });

  // Inline, an iPhone hands over as every browser does: the owner, 2026-12-11, "Yes, build both".
  it("chosen on an iPhone, its film not in its own full screen, readies what is asked for in the second video", async () => {
    await asAnIphone(async () => {
      mounted = await mount(withServices(<Play fileId={2} start={resumes} />, rangeRoutes()));
      const playing = mounted.container.querySelector(".film-player__kept video");
      if (playing !== null) {
        Object.defineProperty(playing, "readyState", { value: 4, configurable: true });
      }
      await rangeChosen("Full range", "Night mode");
      await settleAnswers();
      const shown = mounted.container.querySelector(".play-layer:not(.play-layer--readied) video");
      const readied = mounted.container.querySelector(".play-layer--readied video");
      expect(playing).toBeInstanceOf(HTMLVideoElement);
      expect(shown).toBe(playing);
      expect(readied).toBeInstanceOf(HTMLVideoElement);
      expect(readied).not.toBe(playing);
    });
  });

  // In iOS's own full screen, which is the element's and ends once it is out of the document across a
  // task (the test iPhone, 2026-12-11): the ask is asked in that one video, kept in the document.
  it("chosen on an iPhone in its own full screen, asks again in its one video, never out of the document", async () => {
    await asAnIphone(async () => {
      const heard: Heard[] = [];
      mounted = await mount(withServices(<Play fileId={2} start={resumes} />, rangeRoutes(heard)));
      const playing = mounted.container.querySelector(".film-player__kept video");
      if (!(playing instanceof HTMLVideoElement)) {
        throw new Error("the film plays in no kept video");
      }
      Object.defineProperty(playing, "readyState", { value: 4, configurable: true });
      Object.defineProperty(playing, "webkitDisplayingFullscreen", {
        value: true,
        configurable: true,
      });
      const connected: boolean[] = [];
      const placedIn: string[] = [];
      const observer = new MutationObserver((records) => {
        connected.push(playing.isConnected);
        for (const record of records) {
          if ([...record.addedNodes].includes(playing) && record.target instanceof Element) {
            placedIn.push(record.target.className);
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      try {
        await rangeChosen("Full range", "Night mode");
        await settleUntil(() => playbackCauses(heard).length === 2);
        await settleAnswers();
        await settleUntil(() => placedIn.includes("film-player__kept"));
      } finally {
        observer.disconnect();
      }
      expect(placedIn).toEqual(["film-player__parked", "film-player__kept"]);
      expect(connected.length).toBeGreaterThan(0);
      expect(connected.every(Boolean)).toBe(true);
      expect(mounted.container.querySelector(".play-layer--readied")).toBeNull();
      expect([...mounted.container.querySelectorAll("video")]).toEqual([playing]);
    });
  });

  it("chosen on the ladder, asks again for the sound made at it, the range shown as the server made it", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /playback": [
          [200, direct()],
          [200, atNight()],
          [200, direct()],
        ],
        "PUT /me/preferences": [204, undefined],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "GET /files/2/availability": [200, {}],
        "DELETE /playback/t": [204, null],
        "POST /playback/u/report": [200, {}],
        "DELETE /playback/u": [204, null],
      },
      heard,
    );
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    await rangeChosen("Full range", "Night mode");
    await rangeChosen("Night mode", "Full range");
    const chosen = "soundRangeModeChosen";
    expect(playbackCauses(heard)).toEqual(["playPage", chosen, chosen]);
    expect(heard.filter((each) => each.methodAndPath === "PUT /me/preferences")).toEqual([
      { methodAndPath: "PUT /me/preferences", body: { soundRangeMode: "night" } },
      { methodAndPath: "PUT /me/preferences", body: { soundRangeMode: "full" } },
    ]);
  });
});
