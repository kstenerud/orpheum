// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { resumes } from "./router.ts";
import { tabStorage } from "./browser-storage.ts";
import { useReceiving } from "./cast-receiver-hooks.ts";
import { receivingKey } from "./cast-receiving-mark.ts";
import { LiveProvider } from "./live.tsx";
import { PlayerOverlay } from "./player-overlay.tsx";
import { currentNotice, dismissNotice } from "./notice.ts";
import {
  buttonWithText,
  click,
  mount,
  pressToStartTheCast,
  refusal,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { createNavigation } from "./navigation.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { useLive } from "./page-live.ts";

// The receiving side of the page's live connection, apart from setting a cast up (cast-to.test.tsx).

/** What the page's live connection says the receiver is handed, as a child of the provider. */
function Receiving(): JSX.Element {
  const { receiving } = useLive();
  return <p>{receiving === undefined ? "" : `receiving cast ${String(receiving.castId)}`}</p>;
}

/** The file the page's live connection says the receiver plays, as a child of the provider. */
function ReceivingFile(): JSX.Element {
  const { receiving } = useLive();
  return <p>{receiving === undefined ? "" : `receiving file ${String(receiving.fileId)}`}</p>;
}

/** What the receiver shows, and its way out, as children of the provider. */
function Leaving(): JSX.Element {
  const { receiving, leaveReceiving } = useLive();
  return (
    <>
      <p>{receiving === undefined ? "" : `receiving cast ${String(receiving.castId)}`}</p>
      <button type="button" onClick={leaveReceiving}>
        leave
      </button>
    </>
  );
}

/** The receiver of film 7's Play page, and its way out as its control is taken back (useReceiving). */
function TakingBack(): JSX.Element {
  const receiving = useReceiving(7);
  return (
    <>
      <p>{receiving === undefined ? "" : `receiving cast ${String(receiving.cast.castId)}`}</p>
      <button type="button" onClick={receiving?.onLeave}>
        take back
      </button>
    </>
  );
}

describe("the page's live connection, receiving (D364 §2, §3, §5; D337 §4; D468)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    const notice = currentNotice();
    if (notice !== undefined) {
      dismissNotice(notice);
    }
  });

  /** A cast handed to the receiver: cast 5, of film 7, from the Pixel. */
  const handed = {
    castId: 5,
    membershipCredential: "cast",
    fileId: 7,
    itemName: "",
    fromDeviceId: 2,
    fromDeviceName: "Pixel",
  };

  /** The receiver's provider over Receiving, its connection accepted, and what its server heard. */
  async function receiver(answers: Answers = { "POST /me/casts/5/accept": [200, { castId: 5 }] }) {
    const heard: Heard[] = [];
    const services = servedBy(answers, heard, "token");
    const sockets = liveAndSession();
    const server = sockets.live;
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Receiving />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await server.accept();
    const accepts = (): number =>
      heard.filter((each) => each.methodAndPath === "POST /me/casts/5/accept").length;
    return { services, server, accepts, container: mounted.container };
  }

  it("takes a cast at once on a page pressed since it loaded, asking nothing, and opens the film's Play page (D468 §1)", async () => {
    Object.defineProperty(navigator, "userActivation", {
      configurable: true,
      value: { isActive: false, hasBeenActive: true },
    });
    try {
      const { services, server, accepts, container } = await receiver();
      await server.say({ type: "receive", receive: { ...handed, positionMs: 61_000 } });
      await settleUntil(() => container.textContent.includes("receiving cast 5"));
      expect(accepts()).toBe(1);
      expect(services.navigation.route()).toEqual({ screen: "play", fileId: 7, start: resumes });
      expect(document.body.querySelector("button")).toBeNull();
    } finally {
      Reflect.deleteProperty(navigator, "userActivation");
    }
  });

  // The torture walk, 2026-12-28: an iPad cast to a Mac receiving the laptop's cast; the Mac played
  // the iPad's film untold, the iPad asked on, and the server ended the cast unanswered.
  it("takes a cast another device sends while it receives one, telling the server, as the last cast wins (D337 §6)", async () => {
    Object.defineProperty(navigator, "userActivation", {
      configurable: true,
      value: { isActive: false, hasBeenActive: true },
    });
    try {
      const { server, accepts, container } = await receiver({
        "POST /me/casts/4/accept": [200, { castId: 4 }],
        "POST /me/casts/5/accept": [200, { castId: 5 }],
      });
      await server.say({ type: "receive", receive: { ...handed, castId: 4 } });
      await settleUntil(() => container.textContent.includes("receiving cast 4"));
      await server.say({ type: "receive", receive: { ...handed, fromDeviceId: 3 } });
      await settleUntil(() => container.textContent.includes("receiving cast 5"));
      expect(accepts()).toBe(1);
    } finally {
      Reflect.deleteProperty(navigator, "userActivation");
    }
  });

  // One file's bytes filed as a film and as an episode play as the title they were opened from
  // (B0 question 20): the Play page a cast opens plays its file as the title the cast was handed.
  it("opens the Play page of a cast's film as the title it was handed as", async () => {
    Object.defineProperty(navigator, "userActivation", {
      configurable: true,
      value: { isActive: false, hasBeenActive: true },
    });
    try {
      const { services, server, container } = await receiver();
      await server.say({ type: "receive", receive: { ...handed, itemId: 70, positionMs: 0 } });
      await settleUntil(() => container.textContent.includes("receiving cast 5"));
      expect(services.navigation.route()).toEqual({
        screen: "play",
        fileId: 7,
        itemId: 70,
        start: resumes,
      });
    } finally {
      Reflect.deleteProperty(navigator, "userActivation");
    }
  });

  // The server is told only at the press, so its sender plays the film on while it waits and gives
  // the asking up unanswered after 30 s (R33, D752 §12; slice-2 brief: "playing here during the wait").
  it("holds a cast on a page never pressed, its sender untold so it plays on, and takes it at the press that starts it (D468 §2, R33)", async () => {
    const { services, server, accepts, container } = await receiver();
    const before = services.navigation.route();
    await server.say({ type: "receive", receive: { ...handed, positionMs: 61_000 } });
    await settleUntil(() => buttonWithText(document.body, "Click to start") !== undefined);
    expect(accepts()).toBe(0);
    expect(container.textContent).not.toContain("receiving");
    expect(services.navigation.route()).toEqual(before);
    await pressToStartTheCast();
    await settleUntil(() => container.textContent.includes("receiving cast 5"));
    expect(accepts()).toBe(1);
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 7, start: resumes });
    expect(buttonWithText(document.body, "Click to start")).toBeUndefined();
  });

  it("says its sender stopped where the cast is gone as it is taken, and receives nothing", async () => {
    Object.defineProperty(navigator, "userActivation", {
      configurable: true,
      value: { isActive: false, hasBeenActive: true },
    });
    try {
      const { services, server, container } = await receiver({
        "POST /me/casts/5/accept": refusal(404, "notFound"),
      });
      const before = services.navigation.route();
      await server.say({ type: "receive", receive: handed });
      await settleUntil(() => currentNotice() !== undefined);
      expect(currentNotice()?.text).toBe("Pixel stopped casting.");
      expect(container.textContent).not.toContain("receiving");
      expect(buttonWithText(document.body, "Click to start")).toBeUndefined();
      expect(services.navigation.route()).toEqual(before);
    } finally {
      Reflect.deleteProperty(navigator, "userActivation");
    }
  });

  // Its sender gave the asking up unanswered after 30 s, or stopped, while it waited for its press.
  it("says its sender stopped where the cast is gone at the press that starts it, and receives nothing", async () => {
    const { services, server, accepts, container } = await receiver({
      "POST /me/casts/5/accept": refusal(404, "notFound"),
    });
    const before = services.navigation.route();
    await server.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    await settleUntil(() => currentNotice() !== undefined);
    expect(accepts()).toBe(1);
    expect(currentNotice()?.text).toBe("Pixel stopped casting.");
    expect(container.textContent).not.toContain("receiving");
    expect(buttonWithText(document.body, "Click to start")).toBeUndefined();
    expect(services.navigation.route()).toEqual(before);
  });

  it("heads its player's overlay with Stop casting here, which a device playing its own film has not (D446 §3)", async () => {
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
    const sockets = liveAndSession();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    mounted = await mount(
      withServices(
        <LiveProvider>
          <div className="film-player__stage">
            <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
          </div>
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    const overlay = (): HTMLElement =>
      mounted?.container.querySelector<HTMLElement>(".player-overlay") ?? document.body;
    expect(buttonWithText(overlay(), "Stop casting here")).toBeUndefined();
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    expect(buttonWithText(overlay(), "Stop casting here")).toBeDefined();
  });

  // The owner, 2026-12-23: a Mac that received the television's cast, then cast the film on to a
  // Chromecast, kept Stop casting here up, though it played the television's cast no more.
  it("lets its cast go where it stands once it casts the film onward, ending it at the core as cast onward, and takes it not again as it is handed again (D809 §1)", async () => {
    const heard: Heard[] = [];
    const answers: Answers = {
      "POST /me/casts/5/accept": [200, { castId: 5 }],
      "POST /me/casts/5/end": [200, { isPlaying: false }],
    };
    const services = servedBy(answers, heard, "token");
    const sockets = liveAndSession();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Receiving />
          <div className="film-player__stage">
            <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
          </div>
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    expect(buttonWithText(document.body, "Stop casting here")).toBeDefined();
    const onward = { castId: 9, receiverDeviceId: 4, receiverName: "Chromecast", fileId: 7 };
    await sockets.live.say({
      type: "sending",
      sending: { ...onward, itemName: "", durationMs: 6_000_000, isAccepted: true },
    });
    await settleUntil(() => !(mounted?.container.textContent ?? "").includes("receiving cast 5"));
    expect(buttonWithText(document.body, "Stop casting here")).toBeUndefined();
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 7, start: resumes });
    await sockets.live.say({ type: "receive", receive: handed });
    expect(mounted.container.textContent).not.toContain("receiving cast 5");
    expect(buttonWithText(document.body, "Click to start")).toBeUndefined();
    expect(heard.filter((each) => each.methodAndPath === "POST /me/casts/5/accept")).toHaveLength(
      1,
    );
    expect(tabStorage().getItem(receivingKey)).toBeNull();
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /me/casts/5/end"));
    const ends = heard.filter((each) => each.methodAndPath === "POST /me/casts/5/end");
    expect(ends.map((each) => each.body)).toEqual([{ reason: "receiverCastOnward" }]);
  });

  it("names the device that cast before its overlay's Stop casting here, for as long as the cast lasts (D740's board 45)", async () => {
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
    const sockets = liveAndSession();
    const videoRef = createRef<HTMLVideoElement>();
    Reflect.set(videoRef, "current", document.createElement("video"));
    mounted = await mount(
      withServices(
        <LiveProvider>
          <div className="film-player__stage">
            <PlayerOverlay videoRef={videoRef} readLinkKbps={() => undefined} failure={undefined} />
          </div>
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    const stop = buttonWithText(document.body, "Stop casting here");
    const row = stop?.closest(".stop-casting-here");
    expect(row?.querySelector(".stop-casting-here__from")?.textContent).toBe("From Pixel");
  });

  it("goes full screen and ready between videos, then plays the next with no question (D364 §3, §5)", async () => {
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <ReceivingFile />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: { ...handed, fileId: 0 } });
    await pressToStartTheCast();
    expect(services.navigation.route()).toEqual({ screen: "cast-ready" });
    await sockets.live.say({ type: "receive", receive: { ...handed, fileId: 8 } });
    expect(buttonWithText(document.body, "Click to start")).toBeUndefined();
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 8, start: resumes });
    await sockets.live.say({ type: "receive", receive: { ...handed, fileId: 0 } });
    expect(services.navigation.route()).toEqual({ screen: "cast-ready" });
    expect(mounted.container.textContent).toContain("receiving file 0");
  });

  it("goes to its home page in the page's place as a cast ends there, through the cast handed again with another film (D384 §1)", async () => {
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
    const before = services.navigation.route();
    expect(before.screen).not.toBe("play");
    const sockets = liveAndSession();
    const server = sockets.live;
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Leaving />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    // The cast handed again with another film is received at once: its device is asked no more.
    await server.say({ type: "receive", receive: { ...handed, fileId: 9 } });
    expect(buttonWithText(document.body, "Click to start")).toBeUndefined();
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 9, start: resumes });
    await click(buttonWithText(mounted.container, "leave"));
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(services.navigation.behind().at(-1)).toEqual({
      screen: "play",
      fileId: 7,
      start: resumes,
    });
    expect(mounted.container.textContent).not.toContain("receiving");
    expect(tabStorage().getItem(receivingKey)).toBeNull();
  });

  // The owner's walk, 2026-12-27: a television that had received cast 16 was handed another cast 16
  // after the core started again, and left it unanswered, its sender asking on.
  it("takes a cast handed by the id of one that ended here, the core having started again since", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, heard, "token");
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Leaving />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    await click(buttonWithText(mounted.container, "leave"));
    expect(mounted.container.textContent).not.toContain("receiving cast 5");
    await sockets.live.say({ type: "receive", receive: { ...handed, fileId: 8 } });
    await pressToStartTheCast();
    expect(mounted.container.textContent).toContain("receiving cast 5");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 8, start: resumes });
    expect(heard.filter((each) => each.methodAndPath === "POST /me/casts/5/accept")).toHaveLength(
      2,
    );
  });

  // The owner's staging, 2026-10-29: casting Forward to the Summit, the person started Watch Together;
  // the cast handed again with its host's part, of the same film, was kept as it was, and the
  // receiver stayed out of the session the person's Watch Together page showed.
  it("takes the same cast handed again with its person's part in Watch Together, and takes a credential that differs for the same part, the one it held let go (D364 §11, D372 §8, D871 §3)", async () => {
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
    const sockets = liveAndSession();
    function Part(): JSX.Element {
      const { receiving, leaveReceiving } = useLive();
      return (
        <>
          <p>{`part ${receiving?.togetherCredential ?? "none"}`}</p>
          <button type="button" onClick={leaveReceiving}>
            take back
          </button>
        </>
      );
    }
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Part />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    expect(mounted.container.textContent).toContain("part none");
    await sockets.live.say({
      type: "receive",
      receive: { ...handed, membershipCredential: "cast-2", togetherCredential: "hosted" },
    });
    expect(mounted.container.textContent).toContain("part hosted");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 7, start: resumes });
    await sockets.live.say({
      type: "receive",
      receive: { ...handed, membershipCredential: "cast-3", togetherCredential: "hosted-again" },
    });
    expect(mounted.container.textContent).toContain("part hosted-again");
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 7, start: resumes });
    await click(buttonWithText(mounted.container, "take back"));
  });

  // The owner's Fire TV, 2026-10-29: a cast stopped, the TV's Back then played the cast's film.
  it("goes home as casting ends, and Back from there never plays the cast's film (D384 §1, D383 §1)", async () => {
    const place = fakePlace("/titles/3");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "play", fileId: 4, start: resumes });
    const services = {
      ...servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token"),
      navigation,
    };
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Leaving />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    expect(navigation.route()).toEqual({ screen: "play", fileId: 7, start: resumes });
    // The receiver's own entry, which a Fire TV's Back steps off to take control back.
    act(() => {
      navigation.go(navigation.route());
    });
    await click(buttonWithText(mounted.container, "leave"));
    expect(navigation.route()).toEqual({ screen: "home" });
    act(() => {
      place.history.back();
    });
    expect(navigation.route().screen).not.toBe("play");
  });

  it("goes home, forgetting it received, as its control is taken back here (D385 §1, amending D338 §6)", async () => {
    const services = servedBy({ "POST /me/casts/5/accept": [200, { castId: 5 }] }, [], "token");
    const sockets = liveAndSession();
    const server = sockets.live;
    mounted = await mount(
      withServices(
        <LiveProvider>
          <TakingBack />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "receive", receive: handed });
    await pressToStartTheCast();
    expect(mounted.container.textContent).toContain("receiving cast 5");
    await click(buttonWithText(mounted.container, "take back"));
    expect(services.navigation.route()).toEqual({ screen: "home" });
    expect(mounted.container.textContent).not.toContain("receiving");
    expect(tabStorage().getItem(receivingKey)).toBeNull();
  });
});
