// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { LinkWaitWatch } from "@orpheum/player";
import { recentFailures } from "@orpheum/sdk/problem";
import { act, useRef, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Stage } from "./film-player.tsx";
import type { LadderOffer } from "./moving-down.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { tooSlowAtLowestAfterMs, tooSlowAtLowestCode } from "./too-slow-at-lowest.ts";
import { spinnerAfterMs } from "./film-waiting.ts";

/**
 * A film on its ladder that waits for data 10 s on at its lowest quality is told, once in its
 * playback, that it probably will not play on this link, and goes on trying (D506 §3).
 */

/** What the film's words say: the owner's, 2026-11-17 (D506 §3). */
const told =
  "Your connection isn't fast enough for even the lowest quality playback. The player will keep trying.";

/** A film's offer of its ladder, as the stage's ladder carries it. */
const offer: LadderOffer = {
  url: "/api/v1/bytes/media/chunks/t/master.m3u8",
  startBitRateKbps: 1_896,
  qualityKbps: 1200,
  height: 480,
  isBelowTheLowest: false,
  isStartHeldByNodeSpeed: false,
  soundCarriedGainDb: 0,
  isReady: false,
  filmPictureKbps: 9_900,
  linkSharePercent: 70,
  steadiness: 0,
};

/** Whether the film's playback loads its lowest quality, as the test says. */
const rung = { isLowest: true };

/**
 * Whether the server makes a chunk the film waits on, as the test says: its last answer a 425, the
 * wait the server's (link-wait.ts); the link's otherwise, its bytes coming slowly.
 */
const server = { isMaking: false };

/** A watch of the film's wait, the link's or, while server.isMaking, the server's (LinkWaits.watch). */
const linkWaitWatch: LinkWaitWatch = {
  read: () =>
    server.isMaking ? undefined : { arrivedBytes: 1000, neededBytes: 400_000, linksForMs: 0 },
  stop: () => undefined,
};

/** The player's stage, a film on its ladder in it, or, isOwnFile, a film playing its own file. */
function FilmStage(props: { readonly isOwnFile?: boolean }): JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null);
  const ladder = {
    offer,
    positionMs: 0,
    playing: undefined,
    cannotKeepUp: undefined,
    isAheadFull: () => false,
    isAtLowestRung: () => rung.isLowest,
    loadingKbps: () => 1896,
    watchLinkWait: () => linkWaitWatch,
    sound: undefined,
    heardLevel: undefined,
    playSound: () => false,
  };
  return (
    <Stage
      videoRef={videoRef}
      readLinkKbps={() => 640}
      askAbout={1504}
      playbackId={9}
      failure={undefined}
      hasControls={false}
      isAutoPlay={false}
      {...(props.isOwnFile === true ? {} : { ladder })}
    />
  );
}

let mounted: Mounted | undefined;

beforeEach(() => {
  // Each notice is reported (reportFailure), which writes it to the console as well.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  mounted?.unmount();
  mounted = undefined;
  rung.isLowest = true;
  server.isMaking = false;
  const notice = currentNotice();
  if (notice !== undefined) {
    dismissNotice(notice);
  }
});

/** The film's stage mounted, its video stalled, playing with nothing loaded, on the faked timers. */
async function stalled(isOwnFile = false): Promise<HTMLVideoElement> {
  mounted = await mount(<FilmStage isOwnFile={isOwnFile} />);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  const video = mounted.container.querySelector("video");
  if (video === null) {
    throw new Error("the stage has no video");
  }
  Object.defineProperty(video, "paused", { value: false, configurable: true });
  Object.defineProperty(video, "readyState", { value: 0, configurable: true });
  act(() => {
    video.dispatchEvent(new Event("waiting"));
  });
  await passMs(spinnerAfterMs);
  return video;
}

/** Lets ms pass on the faked timers, and what they start settle. */
async function passMs(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** The video plays on, enough loaded. */
function plays(video: HTMLVideoElement): void {
  Object.defineProperty(video, "readyState", { value: 4, configurable: true });
  act(() => {
    video.dispatchEvent(new Event("playing"));
  });
}

describe("a film the lowest quality cannot carry (D506 §3)", () => {
  it("is told, once it has waited 10 s at its lowest quality, that it probably won't play here, and goes on trying", async () => {
    expect(tooSlowAtLowestAfterMs).toBe(10_000);
    const video = await stalled();
    await passMs(tooSlowAtLowestAfterMs - 500);
    expect(currentNotice()).toBeUndefined();
    await passMs(500);
    expect(currentNotice()?.text).toBe(told);
    // Nothing stops: the film is still meant to play, its spinner over it.
    expect(video.paused).toBe(false);
    expect(mounted?.container.querySelector(".film-waits .spinner__ring")).not.toBeNull();
  });

  it("is kept among the page's recent problems, with its wait, its rung and the link's speed (D761 §1)", async () => {
    await stalled();
    server.isMaking = true; // the server's wait, 2 s of it, counted in all but not as the link's
    await passMs(2000);
    server.isMaking = false;
    await passMs(tooSlowAtLowestAfterMs);
    expect(currentNotice()?.text).toBe(told);
    const kept = recentFailures().at(-1);
    expect(kept?.code).toBe(tooSlowAtLowestCode);
    expect(kept?.whatFailed).toBe(
      "waited 10000 ms on the link (12000 ms in all) at the lowest rung, 1896 kb/s; the link 640 kb/s",
    );
  });

  it("offers Report a problem, the report carrying this film's playback as it stands (D761 §8)", async () => {
    await stalled();
    await passMs(tooSlowAtLowestAfterMs);
    expect(currentNotice()?.report?.()).toEqual({
      fileId: 1504,
      playbackId: 9,
      positionMs: 0,
      quality: "converted",
      state: expect.any(String) as unknown, // what happy-dom's video says of itself
    });
  });

  it("counts from nothing while a quality above the lowest loads, and while it plays", async () => {
    rung.isLowest = false;
    const video = await stalled();
    await passMs(2 * tooSlowAtLowestAfterMs);
    expect(currentNotice()).toBeUndefined(); // a lower quality is still to try
    rung.isLowest = true;
    await passMs(tooSlowAtLowestAfterMs - 2000);
    rung.isLowest = false; // a step up, its chunk asked for, then down again
    await passMs(500);
    rung.isLowest = true;
    await passMs(tooSlowAtLowestAfterMs - 2000);
    expect(currentNotice()).toBeUndefined();
    plays(video);
    await passMs(tooSlowAtLowestAfterMs);
    expect(currentNotice()).toBeUndefined(); // it played: the wait ended
    Object.defineProperty(video, "readyState", { value: 0, configurable: true });
    act(() => {
      video.dispatchEvent(new Event("waiting"));
    });
    await passMs(spinnerAfterMs); // the spinner again
    await passMs(tooSlowAtLowestAfterMs - 500);
    expect(currentNotice()).toBeUndefined();
    await passMs(500);
    expect(currentNotice()?.text).toBe(told);
  });

  it("is told once in a playback: closed with its OK, a later wait at the lowest tells nothing", async () => {
    const video = await stalled();
    await passMs(tooSlowAtLowestAfterMs);
    const notice = currentNotice();
    expect(notice?.text).toBe(told);
    if (notice !== undefined) {
      dismissNotice(notice); // its OK (notice-note.tsx)
    }
    plays(video);
    Object.defineProperty(video, "readyState", { value: 0, configurable: true });
    act(() => {
      video.dispatchEvent(new Event("waiting"));
    });
    await passMs(spinnerAfterMs); // the spinner again
    await passMs(3 * tooSlowAtLowestAfterMs);
    expect(currentNotice()).toBeUndefined();
  });

  it("is not told while every chunk waited on is answered 425, the server making it, not the link", async () => {
    server.isMaking = true; // a file of one quality, always at its lowest, after a seek (file 15497)
    await stalled();
    await passMs(3 * tooSlowAtLowestAfterMs);
    expect(currentNotice()).toBeUndefined();
    server.isMaking = false; // made: its bytes now come over a link too slow for them
    await passMs(tooSlowAtLowestAfterMs - 500);
    expect(currentNotice()).toBeUndefined(); // the link's wait counts from the chunk's making
    await passMs(500);
    expect(currentNotice()?.text).toBe(told);
  });

  it("pauses its count while the server makes a chunk in the middle of the link's wait, then goes on", async () => {
    await stalled();
    await passMs(tooSlowAtLowestAfterMs - 2000);
    server.isMaking = true;
    await passMs(5000);
    expect(currentNotice()).toBeUndefined();
    server.isMaking = false;
    await passMs(1500);
    expect(currentNotice()).toBeUndefined();
    await passMs(500);
    expect(currentNotice()?.text).toBe(told);
  });

  it("is never told of a film playing its own file, which has no qualities to step down", async () => {
    await stalled(true);
    await passMs(3 * tooSlowAtLowestAfterMs);
    expect(currentNotice()).toBeUndefined();
  });
});
