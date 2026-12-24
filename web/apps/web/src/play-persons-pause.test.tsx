// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useMemo, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { resumes, startAt } from "./router.ts";
import { LiveContext, useLive } from "./page-live.ts";
import { Play } from "./play.tsx";
import { isPausedHere, positionPlayedHere } from "./playing-here.ts";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A cast of file 2 this device receives: cast 9, from the television, at 61 s. */
const castReceived = {
  castId: 9,
  membershipCredential: "receiver",
  fileId: 2,
  itemName: "Metropolis",
  positionMs: 61_000,
  fromDeviceId: 1,
  fromDeviceName: "Television",
};

/** The page's live connection as it is, saying this device receives castReceived. */
function Receiving(props: { readonly children: JSX.Element }): JSX.Element {
  const live = useLive();
  const receiving = useMemo(() => ({ ...live, receiving: castReceived }), [live]);
  return <LiveContext value={receiving}>{props.children}</LiveContext>;
}

/**
 * File 2's Play page, played alone, opened paused at 61 s where isPaused says, or as the cast's
 * receiver where isReceived; its video.
 */
async function filmPlayedHere(
  opened: { readonly isPaused?: boolean; readonly isReceived?: boolean } = {},
): Promise<HTMLVideoElement> {
  const services = servedBy({
    "POST /playback": [200, directDecision({ resumePositionMs: 0 })],
    "GET /files/2/waits": [200, {}],
    "GET /files/2/trickplay": [404, {}],
    "GET /files/2/up-next": [200, {}],
    "POST /playback/t/report": [204, null],
    "PUT /playback/t/wants": [204, null],
    "DELETE /playback/t": [204, null],
  });
  services.session.signIn("token", { deviceId: 5 });
  services.navigation.go({ screen: "play", fileId: 2, start: resumes });
  const isPaused = opened.isPaused === true;
  const page = isPaused ? (
    <Play fileId={2} start={startAt(61_000)} isPaused shouldPlayHere />
  ) : (
    <Play fileId={2} start={resumes} />
  );
  mounted = await mount(
    withServices(opened.isReceived === true ? <Receiving>{page}</Receiving> : page, {
      ...services,
      openTogetherSocket: fakeTogetherServer().openSocket,
    }),
  );
  const shown = mounted;
  await settleUntil(() => shown.container.querySelector("video") !== null);
  const video = shown.container.querySelector("video");
  if (video === null) {
    throw new Error("no video");
  }
  return video;
}

/** The video holding media, as one that has loaded its first frame does. */
function holdsMedia(video: HTMLVideoElement): void {
  Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
}

function said(video: HTMLVideoElement, type: "play" | "pause"): void {
  act(() => {
    video.dispatchEvent(new Event(type));
  });
}

// The owner, 2026-11-08: a cast keeps the pause of the caster. A video still loading reads paused,
// and a cast made before the film started went to the TV paused though no one had paused it.
describe("the pause a cast started from the Play page keeps: the person's, and no other", () => {
  it("is none while the video is still loading, though the video reads paused", async () => {
    const video = await filmPlayedHere();
    expect(video.paused).toBe(true);
    expect(isPausedHere(2)).toBe(false);
  });

  it("is the person's pause of the film playing, until it plays again", async () => {
    const video = await filmPlayedHere();
    holdsMedia(video);
    said(video, "play");
    said(video, "pause");
    expect(isPausedHere(2)).toBe(true);
    said(video, "play");
    expect(isPausedHere(2)).toBe(false);
  });

  it("is the pause carried to a film opened paused where its cast's receiver had it (D564 §1), until it plays", async () => {
    const video = await filmPlayedHere({ isPaused: true });
    expect(isPausedHere(2)).toBe(true);
    said(video, "play");
    expect(isPausedHere(2)).toBe(false);
  });
});

// The owner's walk of VQ542 (staging, 2026-12-24): a Mac receiving a television's cast, the film
// playing there, cast it on to a Chromecast, which started it paused.
describe("the play state a cast onward from a cast's receiver carries: the receiver's own (D809)", () => {
  /** The video, holding media, standing at positionMs. */
  function standsAt(video: HTMLVideoElement, positionMs: number): void {
    holdsMedia(video);
    Object.defineProperty(video, "currentTime", { configurable: true, value: positionMs / 1000 });
  }

  it("is where the received film plays, playing, though the tab last played it itself paused", async () => {
    const own = await filmPlayedHere();
    holdsMedia(own);
    said(own, "play");
    said(own, "pause");
    mounted?.unmount(); // the tab's own play of file 2, left paused
    mounted = undefined;
    expect(isPausedHere(2)).toBe(true);
    const received = await filmPlayedHere({ isReceived: true });
    standsAt(received, 1_234_000);
    said(received, "play");
    expect(isPausedHere(2)).toBe(false);
    expect(positionPlayedHere(2)).toBe(1_234_000);
    said(received, "pause");
    expect(isPausedHere(2)).toBe(true);
  });
});
