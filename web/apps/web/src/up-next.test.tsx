// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { CastToReceive } from "@orpheum/sdk/live-messages";
import { act, createRef, Profiler, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fromTheStart } from "./router.ts";
import type { Command } from "./input-buttons.ts";
import { commandEventName } from "./input-commands.ts";
import {
  bodyField,
  mount,
  playbackCauses,
  servedBy,
  settleUntil,
  type Answer,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { PlayerControls } from "./player-controls.tsx";
import { useVideoTarget } from "./video-target.ts";
import { OpenedAsContext, useAroundFile, type Previous, type UpNext } from "./around-file.ts";
import type { Services } from "./services.ts";
import { SegmentsContext } from "./segments.tsx";
import { forgetAutoplays, stillWatchingAfterAutoplays } from "./still-watching-run.ts";
import { testServices, withServices } from "./test-services.tsx";
import { UpNextContext, UpNextOffer, UpNextOver } from "./up-next.tsx";
import { useSequenceCommands, useUpNextOffered, type UpNextOffered } from "./up-next-hooks.ts";
import { rememberAnswer } from "./use-resource.ts";
import { titleKey } from "./item-detail.ts";
import { watchingOf } from "./watching.ts";
import type { OfferPlace } from "./offer-place.ts";
import { upNextCountdownMs } from "./up-next-offer.ts";
import { overlayUpClass } from "./overlay-up.ts";

/** S1E3, "Bag", which plays file 4. */
const bag: UpNext = {
  episode: {
    itemId: 23,
    name: "Bag",
    groupNumber: 1,
    numberInGroup: 3,
    fileId: 4,
    isPartway: false,
  },
  ordering: "aired",
};

/** A video the offer reads: where it stands, its length and whether it ended, told by its events. */
function fakeVideo(): HTMLVideoElement & {
  stand: (positionSeconds: number, isAtTheEnd?: boolean) => void;
} {
  const video = document.createElement("video");
  let currentTime = 0;
  let hasEnded = false;
  Object.defineProperties(video, {
    currentTime: { get: () => currentTime },
    duration: { get: () => 1200 },
    ended: { get: () => hasEnded },
  });
  return Object.assign(video, {
    stand: (positionSeconds: number, isAtTheEnd = false): void => {
      currentTime = positionSeconds;
      hasEnded = isAtTheEnd;
      act(() => void video.dispatchEvent(new Event(isAtTheEnd ? "ended" : "timeupdate")));
    },
  });
}

/** Offers command where focus is, as the input layer does. */
function press(command: Command): void {
  const at = document.activeElement ?? document.body;
  act(() => {
    at.dispatchEvent(
      new CustomEvent(commandEventName, {
        detail: { command, source: "key" },
        bubbles: true,
        cancelable: true,
      }),
    );
  });
}

describe("what the Play page asks for what plays next", () => {
  it("asks once its video has played, not beside the film's first chunks (the efficiency audit, finding 4)", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "GET /files/3/up-next": [200, { upNext: bag }] }, heard);
    const video = document.createElement("video");
    let isPaused = true;
    Object.defineProperty(video, "paused", { get: () => isPaused });
    function Offered(): JSX.Element {
      const offered = useUpNextOffered(3, video, { isAutoplayOn: true, receiving: undefined });
      return <p>{offered.upNext?.episode.name ?? "nothing yet"}</p>;
    }
    const page = await mount(withServices(<Offered />, services));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(heard).toEqual([]);
    isPaused = false;
    act(() => {
      video.dispatchEvent(new Event("playing"));
    });
    await settleUntil(() => page.container.textContent === "Bag");
    expect(heard.map((request) => request.methodAndPath)).toEqual(["GET /files/3/up-next"]);
    page.unmount();
  });
});

describe("what plays around a file opened as a title", () => {
  // One file's bytes filed both as a film and as an episode play as the title they were opened
  // from, so what plays around them is asked of that title (B0 question 20).
  it("asks what plays next as the title the file was opened from", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "GET /files/3/up-next": [200, { upNext: bag }] }, heard);
    function Around(): JSX.Element {
      const around = useAroundFile(3, true);
      return <p>{around?.upNext?.episode.name ?? "nothing yet"}</p>;
    }
    const page = await mount(
      withServices(
        <OpenedAsContext value={31}>
          <Around />
        </OpenedAsContext>,
        services,
      ),
    );
    await settleUntil(() => page.container.textContent === "Bag");
    expect(heard.map((request) => [request.methodAndPath, request.query])).toEqual([
      ["GET /files/3/up-next", "?item=31"],
    ]);
    page.unmount();
  });

  it("knows it from its first draw where the tab holds the episode's read and the file is its first (the owner, 2026-11-28)", async () => {
    const heard: Heard[] = [];
    const services = servedBy({}, heard);
    // The episode's page left its read held, which carries what plays around its first file.
    const episode = { id: 31, kind: "episode", episode: {}, versions: [{ files: [{ id: 3 }] }] };
    function HeldByItsPage(): null {
      rememberAnswer(titleKey(31), { ...episode, upNext: bag });
      return null;
    }
    const drawn: string[] = [];
    function Around(props: { readonly fileId: number }): JSX.Element {
      const around = useAroundFile(props.fileId, false);
      drawn.push(around?.upNext?.episode.name ?? "nothing yet");
      return <p />;
    }
    const page = await mount(
      withServices(
        <OpenedAsContext value={31}>
          <HeldByItsPage />
          <Around fileId={3} />
          <Around fileId={4} />
        </OpenedAsContext>,
        services,
      ),
    );
    expect(drawn.slice(0, 2)).toEqual(["Bag", "nothing yet"]); // file 4 is not its first
    expect(heard).toEqual([]);
    page.unmount();
  });
});

/** S1E1, "Pilot", which plays file 2: the episode before the one playing. */
const pilot: Previous = {
  itemId: 21,
  name: "Pilot",
  groupNumber: 1,
  numberInGroup: 1,
  fileId: 2,
  isPartway: false,
};

describe("previous and next in a sequence (D407 §2, §10)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** Mounts the Play page's hearing of previous and next for offered; returns what it says there is. */
  async function hearing(
    offered: Omit<UpNextOffered, "isAutoplayOn">,
    services = testServices(),
  ): Promise<() => string> {
    function Hearing(): JSX.Element {
      const tracks = useSequenceCommands({ ...offered, isAutoplayOn: false });
      return <p>{JSON.stringify(tracks)}</p>;
    }
    mounted = await mount(withServices(<Hearing />, services));
    return () => mounted?.container.textContent ?? "";
  }

  it("plays the episode before or after at the previous and next commands, the way Up next plays", async () => {
    const services = testServices();
    const replace = vi.spyOn(services.navigation, "replace");
    const said = await hearing({ upNext: bag, previous: pilot }, services);
    expect(JSON.parse(said())).toEqual({ hasPrevious: true, hasNext: true });
    press("next");
    press("previous");
    // Each as the episode it is, which a file filed as a film too plays as (B0 question 20), from
    // its start, never where the person left it (the owner, 2026-12-04: "It should have started at
    // the beginning").
    expect(replace.mock.calls).toEqual([
      [{ screen: "play", fileId: 4, itemId: 23, start: fromTheStart }],
      [{ screen: "play", fileId: 2, itemId: 21, start: fromTheStart }],
    ]);
  });

  it("leaves the commands alone, and says there is none, where the sequence has no such episode", async () => {
    const services = testServices();
    const replace = vi.spyOn(services.navigation, "replace");
    const away = { reason: "nodeAway", nodeName: "devnas" } as const;
    const unreadable: UpNext = { ...bag, episode: { ...bag.episode, unavailable: away } };
    const said = await hearing({ upNext: unreadable, previous: undefined }, services);
    expect(JSON.parse(said())).toEqual({ hasPrevious: false, hasNext: false });
    press("next");
    press("previous");
    expect(replace).not.toHaveBeenCalled();
  });

  it("on a cast's receiver, moves the cast on at next and back at previous, as its caster does (D471 §1)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /me/casts/5/next": [200, { castId: 5, fileId: 4 }],
        "POST /me/casts/5/previous": [200, { castId: 5, fileId: 2 }],
      },
      heard,
    );
    const replace = vi.spyOn(services.navigation, "replace");
    const receiving = { cast: castHere, onLeave: () => undefined };
    const said = await hearing({ upNext: bag, previous: pilot, receiving }, services);
    expect(JSON.parse(said())).toEqual({ hasPrevious: true, hasNext: true });
    press("previous");
    press("next");
    await settleUntil(() => heard.length > 1);
    expect(heard.map((request) => request.methodAndPath)).toEqual([
      "POST /me/casts/5/previous",
      "POST /me/casts/5/next",
    ]);
    expect(replace).not.toHaveBeenCalled();
  });

  it("on a cast's receiver, has no previous where none can be read now", async () => {
    const away = { reason: "nodeAway", nodeName: "devnas" } as const;
    const receiving = { cast: castHere, onLeave: () => undefined };
    const said = await hearing({
      upNext: bag,
      previous: { ...pilot, unavailable: away },
      receiving,
    });
    expect(JSON.parse(said())).toEqual({ hasPrevious: false, hasNext: true });
  });
});

/** A cast this device receives: Metropolis, from the Pixel. */
const castHere: CastToReceive = {
  castId: 5,
  membershipCredential: "receiver",
  fileId: 3,
  itemName: "Metropolis",
  positionMs: 61_000,
  fromDeviceId: 2,
  fromDeviceName: "Pixel",
};

describe("the Up next offer over the film", () => {
  let mounted: Mounted | undefined;
  let played = 0;
  let video: ReturnType<typeof fakeVideo>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    played = 0;
    video = fakeVideo();
    forgetAutoplays();
  });

  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.useRealTimers();
  });

  async function offer(
    isAutoplayOn: boolean,
    isPressable = true,
    {
      services = testServices(),
      ...place
    }: OfferPlace & {
      readonly services?: ReturnType<typeof testServices>;
    } = {},
  ): Promise<HTMLElement> {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        <UpNextOffer
          upNext={bag}
          isAutoplayOn={isAutoplayOn}
          isPressable={isPressable}
          videoRef={videoRef}
          isOverlayFull={place.isOverlayFull}
          onOffered={place.onOffered}
          onPlay={() => {
            played += 1;
          }}
        />,
        services,
      ),
    );
    return mounted.container;
  }

  /** Plays an episode to its end and lets autoplay play the next, as count runs. */
  async function autoplayThrough(count: number): Promise<void> {
    for (let each = 0; each < count; each += 1) {
      mounted?.unmount();
      video = fakeVideo();
      await offer(true);
      video.stand(1200, true);
      waitMs(upNextCountdownMs);
    }
    mounted?.unmount();
    mounted = undefined;
    video = fakeVideo();
  }

  function waitMs(ms: number): void {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  it("takes where the film stands from the bar's one reading: one timeupdate listener for both", async () => {
    const added = vi.spyOn(video, "addEventListener");
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    function BarAndOffer(): JSX.Element {
      const source = useVideoTarget(videoRef);
      return (
        <div data-at-ms={source.positionMs}>
          <PlayerControls source={source} controls={["play"]} />
          <UpNextOffer upNext={bag} isAutoplayOn videoRef={videoRef} onPlay={() => undefined} />
        </div>
      );
    }
    mounted = await mount(withServices(<BarAndOffer />));
    video.stand(1185);
    const timeupdates = added.mock.calls.filter(([event]) => event === "timeupdate");
    expect(timeupdates).toHaveLength(1);
    expect(mounted.container.querySelector("[data-at-ms]")?.getAttribute("data-at-ms")).toBe(
      "1185000",
    );
    expect(mounted.container.textContent).toContain("Up next: S1E3 · Bag");
  });

  it("shows and counts down from the credits' start where a segment says it, playing the next as the count ends (D139)", async () => {
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        <UpNextOffer
          upNext={bag}
          isAutoplayOn
          creditsStartMs={900_000}
          videoRef={videoRef}
          onPlay={() => {
            played += 1;
          }}
        />,
      ),
    );
    video.stand(899);
    expect(mounted.container.textContent).not.toContain("Up next");
    video.stand(900);
    expect(mounted.container.textContent).toContain("Up next: S1E3 · Bag");
    expect(mounted.container.textContent).toContain("Plays in 10 s");
    waitMs(upNextCountdownMs);
    expect(played).toBe(1);
  });

  it("keeps the fixed lead where the file has no credits segment, counting only at the end", async () => {
    const container = await offer(true);
    video.stand(900);
    expect(container.textContent).not.toContain("Up next");
    video.stand(1185);
    expect(container.textContent).toContain("Up next: S1E3 · Bag");
    expect(container.textContent).not.toContain("Plays in");
    waitMs(upNextCountdownMs);
    expect(played).toBe(0);
  });

  it("shows the No poster card in a screenshot's shape where the next episode has no still (D497 §2)", async () => {
    const container = await offer(true);
    video.stand(1185);
    const still = container.querySelector(".up-next__still");
    expect(still?.classList.contains("poster--wide")).toBe(true);
    expect(still?.textContent).toContain("No poster");
  });

  it("draws nothing again while the film plays far from its end (the web client's architecture audit of 2026-11-10, Playback 8)", async () => {
    let renders = 0;
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    mounted = await mount(
      withServices(
        <Profiler
          id="offer"
          onRender={() => {
            renders += 1;
          }}
        >
          <UpNextOffer upNext={bag} isAutoplayOn videoRef={videoRef} onPlay={() => undefined} />
        </Profiler>,
      ),
    );
    video.stand(1);
    const before = renders;
    for (let positionSeconds = 2; positionSeconds < 600; positionSeconds += 1) {
      video.stand(positionSeconds);
    }
    expect(renders).toBe(before);
    video.stand(1185);
    expect(renders).toBeGreaterThan(before);
    expect(mounted.container.textContent).toContain("Up next: S1E3 · Bag");
  });

  it("offers the next episode near the end, counts down at the end with autoplay, and plays it", async () => {
    const page = await offer(true);
    video.stand(600);
    expect(page.textContent).toBe("");
    video.stand(1185);
    expect(page.textContent).toContain("Up next: S1E3 · Bag");
    expect(page.textContent).not.toContain("Plays in");
    video.stand(1200, true);
    expect(page.textContent).toContain("Plays in 10 s");
    expect(document.activeElement?.classList.contains("offer-card__take")).toBe(true);
    press("select"); // OK on the offer is the browser's press of its button, no stop of the count
    waitMs(upNextCountdownMs - 1000);
    expect(page.textContent).toContain("Plays in 1 s");
    expect(played).toBe(0);
    waitMs(1000);
    expect(played).toBe(1);
  });

  it("with autoplay off, stays at the end without counting, focused, and plays the next pressed", async () => {
    const page = await offer(false);
    video.stand(1200, true);
    expect(page.textContent).toContain("Up next: S1E3 · Bag");
    waitMs(upNextCountdownMs * 2);
    expect(page.textContent).not.toContain("Plays in");
    expect(played).toBe(0);
    const focused = document.activeElement;
    expect(focused?.classList.contains("offer-card__take")).toBe(true);
    act(() => {
      (focused as HTMLButtonElement).click();
    });
    expect(played).toBe(1);
  });

  it("stops counting at any press, leaving the offer, and goes at Back", async () => {
    const page = await offer(true);
    video.stand(1200, true);
    press("down");
    waitMs(upNextCountdownMs * 2);
    expect(played).toBe(0);
    expect(page.textContent).toContain("Up next: S1E3 · Bag");
    expect(page.textContent).not.toContain("Plays in");
    press("back");
    expect(page.textContent).toBe("");
  });

  // D538 §1: the card's said words, its live region, carry the count once as it starts; the count
  // shown under them is outside it, so a reader is not told each second; a stopped count says Play now.
  it("says the count once as it starts, not at each second, and says Play now once a press stops it (D538 §1)", async () => {
    const page = await offer(true);
    video.stand(1200, true);
    const said = (): string | null | undefined =>
      page.querySelector(".offer-card output")?.textContent;
    expect(said()).toBe("Up next: S1E3 · BagPlays in 10 seconds");
    waitMs(3000);
    expect(page.textContent).toContain("Plays in 7 s");
    expect(said()).toBe("Up next: S1E3 · BagPlays in 10 seconds");
    press("down");
    expect(said()).toBe("Up next: S1E3 · Bag");
    expect(page.querySelector(".offer-card__detail")?.textContent).toBe("Play now");
  });

  // D407 §3: in all of the overlay, its first Back hides it, the offer staying; the overlay is told
  // whether the offer shows, so it shows it alone while hidden.
  it("leaves Back to the overlay while all of it shows, and tells it whether the offer shows (D407 §3)", async () => {
    const offered: boolean[] = [];
    const page = await offer(true, true, {
      isOverlayFull: true,
      onOffered: (isOffered) => {
        offered.push(isOffered);
      },
    });
    expect(offered).toEqual([]);
    video.stand(1200, true);
    expect(offered).toEqual([true]);
    press("back");
    expect(page.textContent).toContain("Up next: S1E3 · Bag");
    mounted?.unmount();
    mounted = undefined;
    expect(offered).toEqual([true, false]);
  });

  it("stops counting at a click elsewhere, and plays at a click on it", async () => {
    const page = await offer(true);
    video.stand(1200, true);
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    waitMs(upNextCountdownMs * 2);
    expect(played).toBe(0);
    act(() => {
      page.querySelector<HTMLButtonElement>(".offer-card__take")?.click();
    });
    expect(played).toBe(1);
  });

  // It has no ✕: the player's own Back puts it away, then leaves at its next press (the owner,
  // 2026-11-23), for a device with no Back key.
  it("has no ✕, is put away by the player's own Back, whose next press leaves, and comes again once the film is moved back from the end", async () => {
    const page = await offer(true, true, { isOverlayFull: true });
    const up = document.createElement("a");
    up.className = overlayUpClass;
    up.href = "#up";
    const left: string[] = [];
    up.addEventListener("click", (event) => {
      event.preventDefault();
      left.push("left");
    });
    document.body.append(up);
    try {
      video.stand(1185);
      expect(page.querySelectorAll(".offer-card button")).toHaveLength(1);
      act(() => {
        up.click();
      });
      expect(page.textContent).toBe("");
      expect(left).toEqual([]);
      act(() => {
        up.click();
      });
      expect(left).toEqual(["left"]);
      video.stand(600);
      video.stand(1190);
      expect(page.textContent).toContain("Up next: S1E3 · Bag");
    } finally {
      up.remove();
    }
  });

  it("after three episodes autoplayed with no press, asks Still watching? instead of counting (D339)", async () => {
    await autoplayThrough(stillWatchingAfterAutoplays);
    expect(played).toBe(3);
    const page = await offer(true);
    video.stand(1200, true);
    expect(page.textContent).toContain("Still watching?");
    expect(page.textContent).not.toContain("Plays in");
    waitMs(upNextCountdownMs * 2);
    expect(played).toBe(3);
    expect(document.activeElement?.textContent).toBe("Continue");
    act(() => {
      (document.activeElement as HTMLButtonElement).click();
    });
    expect(played).toBe(4);
  });

  it("starts the run of autoplays again at any press while an episode plays (D339)", async () => {
    await autoplayThrough(2);
    await offer(true);
    video.stand(600);
    press("down");
    video.stand(1200, true);
    waitMs(upNextCountdownMs);
    expect(played).toBe(3);
    mounted?.unmount();
    // Two autoplays since the press, one short of the run that asks.
    await autoplayThrough(1);
    const page = await offer(true);
    video.stand(1200, true);
    expect(page.textContent).toContain("Plays in 10 s");
  });

  it("leaves the film at Still watching?'s Stop, playing nothing (D339)", async () => {
    await autoplayThrough(stillWatchingAfterAutoplays);
    const services = testServices();
    const back = vi.spyOn(services.navigation, "back");
    const page = await offer(true, true, { services });
    video.stand(1200, true);
    act(() => {
      [...page.querySelectorAll("button")].find((button) => button.textContent === "Stop")?.click();
    });
    expect(back).toHaveBeenCalledOnce();
    expect(played).toBe(3);
    expect(page.textContent).toBe("");
  });

  it("on a cast's receiver, shows and counts with nothing to press, its presses left to take-back", async () => {
    const page = await offer(true, false);
    video.stand(1200, true);
    expect(page.textContent).toContain("Up next: S1E3 · Bag");
    expect(page.querySelector("button")).toBeNull();
    press("down");
    press("back");
    expect(page.textContent).toContain("Plays in 10 s");
    waitMs(upNextCountdownMs);
    expect(played).toBe(1);
  });
});

/** A decision naming its media token, on its film's ladder, as POST /playback answers. */
function decidedOnLadder(mediaToken: string): Answer {
  return [
    200,
    {
      delivery: "direct",
      url: "/u",
      notDirectReasons: [],
      mediaToken,
      resumePositionMs: 0,
      onLadder: {
        url: `/api/v1/bytes/media/chunks/${mediaToken}/master.m3u8`,
        startBitRateKbps: 4_000,
        qualityKbps: 2400,
        height: 1080,
        isBelowTheLowest: false,
        soundCarriedGainDb: 0,
        isReady: false,
        filmPictureKbps: 2400,
      },
    },
  ];
}

describe("the next episode warmed up as Up next shows (the owner's request, 2026-11-11)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** Services answering the playing film's decision, a, and then the next episode's, n. */
  function served(heard: Heard[]): Services {
    return servedBy(
      {
        "POST /playback": [decidedOnLadder("a"), decidedOnLadder("n")],
        "DELETE /playback/a": [204, undefined],
      },
      heard,
    );
  }

  /**
   * Plays file 3, its Up next offering file 4, here or on a cast's receiver; its person partway
   * through file 4 at partwayAtMs, where given.
   */
  async function playingThree(
    services: Services,
    receiving?: UpNextOffered["receiving"],
    partwayAtMs?: number,
  ): Promise<ReturnType<typeof fakeVideo>> {
    await watchingOf(services.api).decide(3, services.playableFormats());
    const video = fakeVideo();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    const upNext: UpNext =
      partwayAtMs === undefined
        ? bag
        : { ...bag, episode: { ...bag.episode, isPartway: true, positionMs: partwayAtMs } };
    mounted = await mount(
      withServices(
        <UpNextContext value={{ upNext, isAutoplayOn: true, receiving }}>
          <UpNextOver videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
        </UpNextContext>,
        services,
      ),
    );
    return video;
  }

  /** The requests heard, by method and path, once every one sent so far has been answered. */
  async function settled(heard: readonly Heard[]): Promise<string[]> {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return heard.map((request) => request.methodAndPath);
  }

  it("is asked for once as it shows, the playing film keeping its playback, and the next Play takes it", async () => {
    const heard: Heard[] = [];
    const services = served(heard);
    const video = await playingThree(services);
    video.stand(600);
    expect(await settled(heard)).toEqual(["POST /playback"]);
    video.stand(1185);
    expect(await settled(heard)).toEqual(["POST /playback", "POST /playback"]);
    expect(heard.map((request) => bodyField(request, "fileId"))).toEqual([3, 4]);
    expect(playbackCauses(heard)).toEqual(["playPage", "upNext"]);
    // Moved back from the end and on to it again: the warm-up already held is asked for no more.
    video.stand(1190);
    video.stand(600);
    video.stand(1185);
    expect(await settled(heard)).toEqual(["POST /playback", "POST /playback"]);
    // Autoplay's Play of the next episode, as the episode it is (B0 question 20), starts on the
    // warmed decision, and only then lets go of the film played.
    expect(heard.map((request) => bodyField(request, "itemId"))).toEqual([undefined, 23]);
    const decision = await watchingOf(services.api).decide(4, services.playableFormats(), {
      cause: "playPage",
      itemId: 23,
    });
    expect(decision.mediaToken).toBe("n");
    expect(await settled(heard)).toEqual([
      "POST /playback",
      "POST /playback",
      "DELETE /playback/a",
    ]);
  });

  // An episode reached from the one before it starts at its beginning, wherever its person left it,
  // nearly finished too (the owner, 2026-12-04: "It should have started at the beginning").
  it("is asked from 0:00, where the count run out opens it, though its person is nearly through it, and taken there", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    forgetAutoplays();
    const heard: Heard[] = [];
    const services = served(heard);
    const replace = vi.spyOn(services.navigation, "replace");
    const video = await playingThree(services, undefined, 1_150_000);
    video.stand(1185);
    expect(await settled(heard)).toEqual(["POST /playback", "POST /playback"]);
    expect(heard.map((request) => bodyField(request, "startPositionMs"))).toEqual([undefined, 0]);
    video.stand(1200, true);
    act(() => {
      vi.advanceTimersByTime(upNextCountdownMs);
    });
    vi.useRealTimers();
    expect(replace.mock.calls).toEqual([
      [{ screen: "play", fileId: 4, itemId: 23, start: fromTheStart }],
    ]);
    // The Play page opened at 0:00 (firstAskOf) asks saying so, and plays on the warm-up's decision.
    const decision = await watchingOf(services.api).decide(4, services.playableFormats(), {
      cause: "castOver",
      startPositionMs: 0,
      itemId: 23,
    });
    expect(decision.mediaToken).toBe("n");
    expect(await settled(heard)).toEqual([
      "POST /playback",
      "POST /playback",
      "DELETE /playback/a",
    ]);
  });

  it("is not asked for on a cast's receiver, whose cast moves on to the next episode instead", async () => {
    const heard: Heard[] = [];
    const services = served(heard);
    const video = await playingThree(services, { cast: castHere, onLeave: () => undefined });
    video.stand(1185);
    expect(mounted?.container.textContent).toContain("Up next: S1E3 · Bag");
    expect(await settled(heard)).toEqual(["POST /playback"]);
  });

  it("on a cast's receiver, shows from the credits of its film, as here, so its remote and Chromecast go with it (D546)", async () => {
    const video = fakeVideo();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", video);
    const receiving = { cast: castHere, onLeave: () => undefined };
    mounted = await mount(
      withServices(
        <SegmentsContext value={[{ type: "credits", startMs: 900_000, endMs: 1_000_000 }]}>
          <UpNextContext value={{ upNext: bag, isAutoplayOn: true, receiving }}>
            <UpNextOver videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
          </UpNextContext>
        </SegmentsContext>,
        served([]),
      ),
    );
    video.stand(899);
    expect(mounted.container.textContent).not.toContain("Up next");
    video.stand(900);
    expect(mounted.container.textContent).toContain("Up next: S1E3 · Bag");
  });
});
